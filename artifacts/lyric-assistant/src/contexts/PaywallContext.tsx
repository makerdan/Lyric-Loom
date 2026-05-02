import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import type { QuotaErrorBody } from "@/lib/billing-client";

interface PaywallContextValue {
  current: QuotaErrorBody | null;
  open: (err: QuotaErrorBody) => void;
  close: () => void;
}

const Ctx = createContext<PaywallContextValue | null>(null);

export function PaywallProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<QuotaErrorBody | null>(null);
  const open = useCallback((err: QuotaErrorBody) => setCurrent(err), []);
  const close = useCallback(() => setCurrent(null), []);
  return <Ctx.Provider value={{ current, open, close }}>{children}</Ctx.Provider>;
}

export function usePaywall(): PaywallContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("usePaywall must be used inside <PaywallProvider>");
  return v;
}

let externalOpen: ((err: QuotaErrorBody) => void) | null = null;

export function registerExternalPaywallOpener(fn: ((err: QuotaErrorBody) => void) | null): void {
  externalOpen = fn;
}

export function triggerPaywall(err: QuotaErrorBody): void {
  externalOpen?.(err);
}
