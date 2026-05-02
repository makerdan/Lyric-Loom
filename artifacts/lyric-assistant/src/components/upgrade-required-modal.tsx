import { useLocation } from "wouter";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Sparkles, Lock, Gauge } from "lucide-react";
import { usePaywall } from "@/contexts/PaywallContext";

const TIER_NAMES: Record<string, string> = {
  free: "Free",
  creator: "Creator",
  pro: "Pro",
};

export function UpgradeRequiredModal() {
  const { current, close } = usePaywall();
  const [, navigate] = useLocation();
  if (!current) return null;

  const planName = TIER_NAMES[current.planRequired ?? "creator"] ?? "Creator";
  const isQuota = current.code === "quota_exceeded";
  const isModel = current.code === "model_not_allowed";

  const Icon = isQuota ? Gauge : isModel ? Sparkles : Lock;
  const title = isQuota
    ? "You've hit this month's limit"
    : isModel
      ? "This model needs a higher plan"
      : "This feature is locked";

  return (
    <Dialog open={!!current} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-md bg-card border-t-2 border-t-primary/60">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="rounded-full bg-primary/10 p-2 text-primary">
              <Icon className="w-5 h-5" />
            </div>
            <DialogTitle className="text-xl">{title}</DialogTitle>
          </div>
          <DialogDescription className="pt-2 text-base">{current.message}</DialogDescription>
        </DialogHeader>

        {isQuota && current.limit !== undefined && current.used !== undefined ? (
          <div className="rounded-md border border-border/60 bg-background/40 p-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Used this month</span>
              <span className="font-medium">
                {current.used} / {current.limit}
              </span>
            </div>
          </div>
        ) : null}

        <div className="text-sm text-muted-foreground">
          Upgrade to <span className="font-semibold text-foreground">{planName}</span> to keep
          going, or buy a top-up pack from the Billing tab.
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="ghost" onClick={close}>
            Not now
          </Button>
          <Button
            onClick={() => {
              close();
              navigate("/pricing");
            }}
            data-testid="upgrade-required-cta"
          >
            View pricing
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
