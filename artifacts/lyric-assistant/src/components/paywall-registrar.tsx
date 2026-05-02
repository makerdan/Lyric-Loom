import { useEffect } from "react";
import { setQuotaErrorHandler } from "@workspace/api-client-react";
import { registerExternalPaywallOpener, usePaywall } from "@/contexts/PaywallContext";
import type { QuotaErrorBody } from "@/lib/billing-client";

function looksLikeQuotaError(body: unknown): body is QuotaErrorBody {
  if (!body || typeof body !== "object") return false;
  const b = body as Record<string, unknown>;
  return (
    typeof b.code === "string" &&
    (b.code === "quota_exceeded" || b.code === "feature_locked" || b.code === "model_not_allowed")
  );
}

/**
 * Bridges `<PaywallProvider>` to the module-level `triggerPaywall()` helper
 * used by `customFetch` (which lives outside React). Mount once near the top
 * of the tree.
 */
export function PaywallRegistrar() {
  const { open } = usePaywall();
  useEffect(() => {
    registerExternalPaywallOpener(open);
    setQuotaErrorHandler((body) => {
      if (looksLikeQuotaError(body)) open(body);
    });
    return () => {
      registerExternalPaywallOpener(null);
      setQuotaErrorHandler(null);
    };
  }, [open]);
  return null;
}
