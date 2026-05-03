import type { ConsumedReceipt } from "./lib/billing-service";

declare global {
  namespace Express {
    interface Request {
      userId: string;
      /**
       * Receipt of quota charged by `planGate` for this request. Set when
       * the gate consumed a counter; used by routes to refund the exact
       * charge if the AI-gated work later fails. Cleared by
       * `refundQuotaIfConsumed` after a successful refund.
       */
      aiQuotaConsumed?: ConsumedReceipt;
    }
  }
}

export {};
