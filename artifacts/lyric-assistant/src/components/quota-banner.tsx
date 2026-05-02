import { Link } from "wouter";
import { Lock, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

interface QuotaBannerProps {
  feature: string;
  message?: string;
  planRequired?: "creator" | "pro";
  className?: string;
}

export function QuotaBanner({
  feature,
  message,
  planRequired = "creator",
  className,
}: QuotaBannerProps) {
  const planName = planRequired === "pro" ? "Pro" : "Creator";
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-md border border-primary/30 bg-primary/5 px-4 py-3 text-sm",
        className,
      )}
      data-testid={`quota-banner-${feature}`}
    >
      <div className="mt-0.5 rounded-full bg-primary/15 p-1.5 text-primary">
        <Lock className="w-3.5 h-3.5" />
      </div>
      <div className="flex-1">
        <div className="font-medium text-foreground">
          {message ?? `${feature.replace(/_/g, " ")} is included on the ${planName} plan.`}
        </div>
        <div className="text-muted-foreground text-xs mt-0.5">
          Free plans get a generous monthly allowance — upgrade any time to remove the cap.
        </div>
      </div>
      <Link
        href="/pricing"
        className="inline-flex items-center gap-1 rounded-md bg-primary text-primary-foreground px-3 py-1.5 text-xs font-medium hover:opacity-90"
      >
        <Sparkles className="w-3 h-3" /> Upgrade
      </Link>
    </div>
  );
}
