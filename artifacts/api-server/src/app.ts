import express, { type Express } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import { clerkMiddleware } from "@clerk/express";
import { CLERK_PROXY_PATH, clerkProxyMiddleware } from "./middlewares/clerkProxyMiddleware";
import { sanitizeBody } from "./middleware/sanitizeBody";
import router from "./routes";
import { processStripeWebhook, checkStripePriceConfig } from "./routes/billing";
import { getWebhookSecret } from "./lib/stripe-client";
import { logger } from "./lib/logger";

const app: Express = express();

// Stripe webhook MUST be registered with raw body BEFORE express.json() runs.
app.post("/api/billing/webhook", express.raw({ type: "application/json" }), async (req, res) => {
  const signature = req.headers["stripe-signature"];
  if (!signature) {
    res.status(400).json({ error: "Missing stripe-signature header" });
    return;
  }
  const sig = Array.isArray(signature) ? signature[0] : signature;
  if (!Buffer.isBuffer(req.body)) {
    logger.error("Stripe webhook body is not a Buffer (express.json ran first?)");
    res.status(500).json({ error: "Webhook payload misconfigured" });
    return;
  }
  const webhookSecret = await getWebhookSecret();
  if (!webhookSecret) {
    logger.error("STRIPE_WEBHOOK_SECRET not configured — rejecting webhook");
    res.status(500).json({ error: "Webhook not configured" });
    return;
  }
  try {
    await processStripeWebhook(req.body, sig!);
    res.status(200).json({ received: true });
  } catch (err) {
    logger.error({ err }, "Stripe webhook processing failed");
    res.status(400).json({ error: "Webhook error" });
  }
});

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());

app.use(cors({ credentials: true, origin: true }));

// Studio autosave drafts can be up to 256 KB.  Body-parser stops at the
// first matching middleware (it sets `req._body`), so mounting a larger
// JSON parser scoped to this route BEFORE the default 100 KB parser lets
// the autosave handler enforce its own logical cap and return a clean 413.
app.use("/api/autosave/studio", express.json({ limit: "1mb" }));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(clerkMiddleware());

// Boundary defence: strip prompt-injection patterns from every text field on
// the parsed body BEFORE any route handler runs, and flag repeat offenders.
// Mounted after clerkMiddleware so we can key offenders by Clerk userId when
// available, and after body parsing so req.body is the parsed object.
app.use(sanitizeBody);

app.use("/api", router);

// Warn at startup for any unconfigured Stripe price env vars so
// misconfiguration surfaces in logs immediately rather than as a 503
// on the first checkout attempt.
checkStripePriceConfig();

export default app;
