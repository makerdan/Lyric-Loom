import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { useUser } from "@clerk/react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Check, Sparkles, ArrowRight, Loader2, Tag, X, ChevronDown } from "lucide-react";
import {
  fetchBillingPlans,
  startSubscriptionCheckout,
  validatePromoCode,
  type BillingPlans,
  type TierConfig,
  type PromoCodeResult,
} from "@/lib/billing-client";
import { cn } from "@/lib/utils";

type Interval = "month" | "year";
type TierId = "free" | "creator" | "pro";

const TIER_ORDER: TierId[] = ["free", "creator", "pro"];

// Returns the monthly-equivalent display price after applying the promo.
// billedAmount is the actual Stripe invoice total (annualPriceUsd for yearly
// plans, monthlyPriceUsd for monthly plans). For amount-off coupons the
// discount must be applied to the billed invoice, not to the monthly-equivalent
// slice — otherwise annual plans show an ~12x over-discount in the preview.
function applyDiscount(
  monthlyDisplay: number,
  billedAmount: number,
  interval: Interval,
  promo: PromoCodeResult,
): number {
  if (monthlyDisplay <= 0) return 0;
  if (promo.discountType === "percent" && promo.percentOff != null) {
    return Math.max(0, Math.round(monthlyDisplay * (1 - promo.percentOff / 100) * 100) / 100);
  }
  if (promo.discountType === "amount" && promo.amountOffCents != null) {
    const amountOff = promo.amountOffCents / 100;
    if (interval === "year") {
      const discountedAnnual = Math.max(0, billedAmount - amountOff);
      return Math.round((discountedAnnual / 12) * 100) / 100;
    }
    return Math.max(0, Math.round((monthlyDisplay - amountOff) * 100) / 100);
  }
  return monthlyDisplay;
}

export default function PricingPage() {
  const { isSignedIn } = useUser();
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const [interval, setInterval] = useState<Interval>("year");
  const [plans, setPlans] = useState<BillingPlans | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkoutFor, setCheckoutFor] = useState<TierId | null>(null);

  const [promoOpen, setPromoOpen] = useState(false);
  const [promoInput, setPromoInput] = useState("");
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [appliedPromo, setAppliedPromo] = useState<PromoCodeResult | null>(null);
  const promoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchBillingPlans()
      .then(setPlans)
      .catch((err) => {
        toast({ title: "Couldn't load pricing", description: String(err), variant: "destructive" });
      })
      .finally(() => setLoading(false));
  }, [toast]);

  useEffect(() => {
    if (promoOpen) {
      setTimeout(() => promoInputRef.current?.focus(), 50);
    }
  }, [promoOpen]);

  async function handleApplyPromo() {
    const code = promoInput.trim().toUpperCase();
    if (!code) return;
    setPromoLoading(true);
    setPromoError(null);
    try {
      const result = await validatePromoCode(code);
      setAppliedPromo(result);
      setPromoError(null);
    } catch (err) {
      setPromoError(err instanceof Error ? err.message : "Invalid promo code.");
      setAppliedPromo(null);
    } finally {
      setPromoLoading(false);
    }
  }

  function handleClearPromo() {
    setAppliedPromo(null);
    setPromoInput("");
    setPromoError(null);
    promoInputRef.current?.focus();
  }

  async function handleSubscribe(tier: TierId) {
    if (tier === "free") {
      navigate(isSignedIn ? "/studio" : "/sign-up");
      return;
    }
    if (!isSignedIn) {
      navigate(`/sign-up?intent=upgrade&plan=${tier}&interval=${interval}`);
      return;
    }
    setCheckoutFor(tier);
    // Only pre-apply the promo code when it actually applies to the selected
    // tier+interval. Otherwise let Stripe open a normal checkout (the user
    // can still enter a code there manually via allow_promotion_codes).
    const applicablePromoId =
      appliedPromo != null && isPromoApplicable(appliedPromo, tier, interval)
        ? appliedPromo.promotionCodeId
        : undefined;
    try {
      const { url } = await startSubscriptionCheckout({
        tier,
        interval,
        promotionCodeId: applicablePromoId,
      });
      window.location.href = url;
    } catch (err) {
      toast({
        title: "Checkout unavailable",
        description: String(err instanceof Error ? err.message : err),
        variant: "destructive",
      });
      setCheckoutFor(null);
    }
  }

  return (
    <div className="min-h-[100dvh] bg-background text-foreground">
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[900px] h-[500px] bg-primary/5 rounded-full blur-[150px] pointer-events-none" />

      <header className="relative z-10 flex items-center justify-between px-8 py-5 border-b border-border">
        <Link href={isSignedIn ? "/studio" : "/"} className="flex items-center gap-2 text-primary">
          <img src="/lyre-icon.png" alt="Lyric Loom" className="w-9 h-9 object-contain" />
          <span className="font-bold tracking-tight text-2xl text-transparent bg-clip-text bg-gradient-to-r from-primary to-accent">
            Lyric Loom
          </span>
        </Link>
        <div className="flex items-center gap-3">
          {isSignedIn ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (window.history.length > 1) {
                  window.history.back();
                } else {
                  window.location.href = "/studio";
                }
              }}
            >
              Back to Lyric Loom
            </Button>
          ) : (
            <>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/sign-in">Sign in</Link>
              </Button>
              <Button size="sm" asChild>
                <Link href="/sign-up">Sign up</Link>
              </Button>
            </>
          )}
        </div>
      </header>

      <main id="main-content" className="relative z-10 max-w-6xl mx-auto px-6 py-16">
        <div className="text-center max-w-2xl mx-auto space-y-4">
          <h1 className="text-4xl md:text-5xl font-bold tracking-tight">
            Pricing built for{" "}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary to-accent">
              songwriters
            </span>
          </h1>
          <p className="text-lg text-muted-foreground">
            Start free. Upgrade only when you need more horsepower. Cancel any time, no contracts.
          </p>

          <div className="inline-flex items-center gap-1 p-1 rounded-full border border-border bg-card/60 text-sm">
            <button
              onClick={() => setInterval("month")}
              className={cn(
                "px-4 py-1.5 rounded-full transition-colors",
                interval === "month"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
              data-testid="pricing-monthly-toggle"
            >
              Monthly
            </button>
            <button
              onClick={() => setInterval("year")}
              className={cn(
                "px-4 py-1.5 rounded-full transition-colors flex items-center gap-2",
                interval === "year"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
              data-testid="pricing-yearly-toggle"
            >
              Annual{" "}
              <span className="text-[10px] uppercase tracking-wider rounded-full bg-emerald-500/20 text-emerald-400 px-2 py-0.5 font-semibold">
                Save 17%
              </span>
            </button>
          </div>
        </div>

        {loading || !plans ? (
          <div className="flex items-center justify-center py-24 text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading plans…
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mt-12">
            {TIER_ORDER.map((tierId) => (
              <PlanCard
                key={tierId}
                tier={plans.tiers[tierId]}
                interval={interval}
                isCheckingOut={checkoutFor === tierId}
                appliedPromo={appliedPromo}
                onSubscribe={() => handleSubscribe(tierId)}
              />
            ))}
          </div>
        )}

        <div className="mt-10 flex flex-col items-center gap-3">
          {appliedPromo ? (
            <div className="flex items-center gap-2 text-sm">
              <Badge
                variant="outline"
                className="border-emerald-500/50 text-emerald-400 bg-emerald-500/10 gap-1.5 py-1 px-3"
              >
                <Tag className="w-3 h-3" />
                {appliedPromo.code} — {appliedPromo.description}
              </Badge>
              <button
                onClick={handleClearPromo}
                className="text-muted-foreground hover:text-foreground transition-colors"
                aria-label="Remove promo code"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="w-full max-w-sm">
              <button
                onClick={() => setPromoOpen((o) => !o)}
                className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mx-auto"
                data-testid="promo-toggle"
              >
                <Tag className="w-3.5 h-3.5" />
                Have a promo code?
                <ChevronDown
                  className={cn("w-3.5 h-3.5 transition-transform", promoOpen && "rotate-180")}
                />
              </button>

              {promoOpen && (
                <div className="mt-3 flex flex-col gap-2">
                  <div className="flex gap-2">
                    <Input
                      ref={promoInputRef}
                      value={promoInput}
                      onChange={(e) => {
                        setPromoInput(e.target.value.toUpperCase());
                        setPromoError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleApplyPromo();
                      }}
                      placeholder="Enter promo code"
                      className="uppercase placeholder:normal-case text-sm h-9"
                      data-testid="promo-input"
                      disabled={promoLoading}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleApplyPromo}
                      disabled={promoLoading || !promoInput.trim()}
                      data-testid="promo-apply"
                      className="shrink-0"
                    >
                      {promoLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : "Apply"}
                    </Button>
                  </div>
                  {promoError && (
                    <p className="text-xs text-destructive" data-testid="promo-error">
                      {promoError}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="mt-10 max-w-3xl mx-auto text-center text-sm text-muted-foreground space-y-2">
          <p>
            Bring your own OpenAI or Poe API key on Creator/Pro and we&apos;ll automatically apply a
            discount —{" "}
            <span className="font-medium text-foreground">−$3/mo on Creator, −$8/mo on Pro</span>.{" "}
            Add your key(s) in your{" "}
            <Link
              href="/settings#byok-keys"
              className="font-medium text-foreground hover:text-primary underline underline-offset-2 transition-colors"
            >
              profile Settings
            </Link>{" "}
            to receive the discount automatically.
          </p>
          <p>
            All plans are billed in USD via Stripe. Cancel any time and keep access through the end
            of your current period.
          </p>
        </div>
      </main>

      <footer className="relative z-10 border-t border-border py-6 px-8 text-sm text-muted-foreground">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <span>© {new Date().getFullYear()} Lyric Loom. Powered by AI.</span>
          <nav className="flex items-center gap-4 flex-wrap justify-center">
            <Link href="/about" className="hover:text-foreground transition-colors">
              About
            </Link>
            <Link href="/pricing" className="hover:text-foreground transition-colors">
              Pricing
            </Link>
            <Link href="/contact" className="hover:text-foreground transition-colors">
              Contact
            </Link>
            <Link href="/privacy" className="hover:text-foreground transition-colors">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-foreground transition-colors">
              Terms
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

function isPromoApplicable(promo: PromoCodeResult, tierId: string, interval: Interval): boolean {
  if (promo.applicableTiers === "all") return true;
  return promo.applicableTiers.some((a) => a.tier === tierId && a.interval === interval);
}

function PlanCard({
  tier,
  interval,
  isCheckingOut,
  appliedPromo,
  onSubscribe,
}: {
  tier: TierConfig;
  interval: Interval;
  isCheckingOut: boolean;
  appliedPromo: PromoCodeResult | null;
  onSubscribe: () => void;
}) {
  const isFree = tier.id === "free";
  const rawMonthly =
    interval === "year" && tier.annualPriceUsd > 0
      ? Math.round((tier.annualPriceUsd / 12) * 100) / 100
      : tier.monthlyPriceUsd;
  const billedAnnually =
    interval === "year" && tier.annualPriceUsd > 0 ? `Billed $${tier.annualPriceUsd}/year` : null;

  const billedAmount =
    interval === "year" && tier.annualPriceUsd > 0 ? tier.annualPriceUsd : tier.monthlyPriceUsd;

  const promoApplies =
    !isFree && appliedPromo != null && isPromoApplicable(appliedPromo, tier.id, interval);
  const discountedMonthly = promoApplies
    ? applyDiscount(rawMonthly, billedAmount, interval, appliedPromo!)
    : null;
  const hasDiscount = discountedMonthly !== null && discountedMonthly !== rawMonthly;
  const promoNotApplicable =
    !isFree && appliedPromo != null && !promoApplies && appliedPromo.applicableTiers !== "all";

  const isHighlight = !!tier.badge;

  return (
    <Card
      className={cn(
        "relative flex flex-col bg-card border-t-2",
        isHighlight ? "border-t-primary shadow-lg shadow-primary/10" : "border-t-primary/40",
      )}
    >
      {tier.badge ? (
        <div className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-primary text-primary-foreground text-xs font-semibold px-3 py-1 shadow">
          {tier.badge}
        </div>
      ) : null}
      <CardHeader>
        <CardTitle className="text-2xl">{tier.name}</CardTitle>
        <CardDescription>{tier.tagline}</CardDescription>
        <div className="pt-4 flex items-baseline gap-1">
          {hasDiscount ? (
            <>
              <span className="text-4xl font-bold">${discountedMonthly}</span>
              <span className="text-muted-foreground text-sm">/mo</span>
              <span className="ml-2 text-lg text-muted-foreground line-through">${rawMonthly}</span>
            </>
          ) : (
            <>
              <span className="text-4xl font-bold">${rawMonthly}</span>
              <span className="text-muted-foreground text-sm">/mo</span>
            </>
          )}
        </div>
        {billedAnnually ? (
          <div className="text-xs text-muted-foreground">{billedAnnually}</div>
        ) : isFree ? (
          <div className="text-xs text-muted-foreground">Free forever — no card required</div>
        ) : (
          <div className="text-xs text-muted-foreground">Billed monthly</div>
        )}
      </CardHeader>
      <CardContent className="flex flex-col flex-1 gap-4">
        <ul className="space-y-2 text-sm flex-1">
          {tier.highlights.map((h, i) => (
            <li key={i} className="flex items-start gap-2">
              <Check className="w-4 h-4 mt-0.5 text-primary shrink-0" />
              <span>{h}</span>
            </li>
          ))}
        </ul>
        <Button
          onClick={onSubscribe}
          disabled={isCheckingOut}
          variant={isHighlight ? "default" : isFree ? "outline" : "default"}
          className="w-full"
          data-testid={`pricing-cta-${tier.id}`}
        >
          {isCheckingOut ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : isFree ? (
            <>
              Get started <ArrowRight className="w-4 h-4 ml-1" />
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 mr-1" />
              Upgrade to {tier.name}
            </>
          )}
        </Button>
        {promoNotApplicable && (
          <p className="text-xs text-muted-foreground text-center">
            Code doesn&apos;t apply to this plan
          </p>
        )}
      </CardContent>
    </Card>
  );
}
