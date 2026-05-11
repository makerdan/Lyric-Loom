// Unit tests for the stripe-client credential-fetch path.
// Mocks `fetch` (not the whole module) so the real getCredentials() logic runs.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import Stripe from "stripe";

vi.mock("stripe", () => ({
  default: vi.fn().mockImplementation((key: string) => ({ __tag: "stripe-instance", key })),
}));

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

const ENV_KEYS = [
  "REPLIT_CONNECTORS_HOSTNAME",
  "REPL_IDENTITY",
  "WEB_REPL_RENEWAL",
  "REPLIT_DEPLOYMENT",
  "STRIPE_SECRET_KEY",
  "STRIPE_PUBLISHABLE_KEY",
  "STRIPE_WEBHOOK_SECRET",
] as const;

const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string | undefined>> = {};

beforeEach(() => {
  for (const key of ENV_KEYS) {
    savedEnv[key] = process.env[key];
    delete process.env[key];
  }
  mockFetch.mockReset();
  vi.mocked(Stripe).mockClear();
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    const saved = savedEnv[key];
    if (saved === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = saved;
    }
  }
});

const { getUncachableStripeClient, getStripePublishableKey, getWebhookSecret, isStripeConfigured } =
  await import("./stripe-client.js");

// ---------------------------------------------------------------------------
// Connector success path
// ---------------------------------------------------------------------------
describe("connector success path", () => {
  beforeEach(() => {
    process.env.REPLIT_CONNECTORS_HOSTNAME = "connectors.example.internal";
    process.env.REPL_IDENTITY = "test-identity-token";
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          {
            settings: {
              secret: "sk_test_connector",
              publishable: "pk_test_connector",
              webhook_secret: "wh_test_connector",
            },
          },
        ],
      }),
    });
  });

  it("isStripeConfigured returns true", async () => {
    expect(await isStripeConfigured()).toBe(true);
  });

  it("getUncachableStripeClient returns a non-null client built from the `secret` field", async () => {
    const client = await getUncachableStripeClient();
    expect(client).not.toBeNull();
  });

  it("passes the `secret` field value verbatim to the Stripe constructor", async () => {
    await getUncachableStripeClient();
    expect(vi.mocked(Stripe)).toHaveBeenCalledOnce();
    expect(vi.mocked(Stripe)).toHaveBeenCalledWith("sk_test_connector");
  });

  it("getStripePublishableKey returns the `publishable` field value", async () => {
    expect(await getStripePublishableKey()).toBe("pk_test_connector");
  });

  it("getWebhookSecret returns the `webhook_secret` field value", async () => {
    expect(await getWebhookSecret()).toBe("wh_test_connector");
  });

  it("round-trips all three connector credentials to their callers without mutation", async () => {
    const [client, publishable, webhook] = await Promise.all([
      getUncachableStripeClient(),
      getStripePublishableKey(),
      getWebhookSecret(),
    ]);
    expect(vi.mocked(Stripe)).toHaveBeenLastCalledWith("sk_test_connector");
    expect((client as unknown as { key: string }).key).toBe("sk_test_connector");
    expect(publishable).toBe("pk_test_connector");
    expect(webhook).toBe("wh_test_connector");
  });

  it("fetches from the connector URL with include_secrets=true and connector_names=stripe", async () => {
    await isStripeConfigured();
    expect(mockFetch).toHaveBeenCalledOnce();
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("include_secrets=true");
    expect(url).toContain("connector_names=stripe");
  });

  it("sends the X-Replit-Token header prefixed with 'repl '", async () => {
    await isStripeConfigured();
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)["X-Replit-Token"]).toBe(
      "repl test-identity-token",
    );
  });

  it("uses WEB_REPL_RENEWAL token when REPL_IDENTITY is absent", async () => {
    delete process.env.REPL_IDENTITY;
    process.env.WEB_REPL_RENEWAL = "renewal-token";
    await isStripeConfigured();
    const [, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)["X-Replit-Token"]).toBe("depl renewal-token");
  });

  it("requests the 'production' environment when REPLIT_DEPLOYMENT=1", async () => {
    process.env.REPLIT_DEPLOYMENT = "1";
    await isStripeConfigured();
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("environment=production");
  });

  it("requests the 'development' environment when REPLIT_DEPLOYMENT is unset", async () => {
    await isStripeConfigured();
    const url = mockFetch.mock.calls[0][0] as string;
    expect(url).toContain("environment=development");
  });
});

// ---------------------------------------------------------------------------
// Connector has API key but no webhook_secret → env-var fallback for webhook
// ---------------------------------------------------------------------------
describe("connector has secret key but no webhook_secret", () => {
  beforeEach(() => {
    process.env.REPLIT_CONNECTORS_HOSTNAME = "connectors.example.internal";
    process.env.REPL_IDENTITY = "test-identity-token";
    process.env.STRIPE_WEBHOOK_SECRET = "wh_env_only";
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          {
            settings: {
              secret: "sk_test_connector",
              publishable: "pk_test_connector",
              // webhook_secret intentionally absent (mirrors real Replit connector)
            },
          },
        ],
      }),
    });
  });

  it("getWebhookSecret falls back to STRIPE_WEBHOOK_SECRET env var", async () => {
    expect(await getWebhookSecret()).toBe("wh_env_only");
  });

  it("getUncachableStripeClient still returns a valid client", async () => {
    expect(await getUncachableStripeClient()).not.toBeNull();
  });

  it("getStripePublishableKey still returns the connector value", async () => {
    expect(await getStripePublishableKey()).toBe("pk_test_connector");
  });
});

// ---------------------------------------------------------------------------
// Connector failure → env-var fallback
// ---------------------------------------------------------------------------
describe("connector failure falls back to env vars", () => {
  beforeEach(() => {
    process.env.REPLIT_CONNECTORS_HOSTNAME = "connectors.example.internal";
    process.env.REPL_IDENTITY = "test-identity-token";
    process.env.STRIPE_SECRET_KEY = "sk_env_fallback";
    process.env.STRIPE_PUBLISHABLE_KEY = "pk_env_fallback";
    process.env.STRIPE_WEBHOOK_SECRET = "wh_env_fallback";
  });

  it("falls back when fetch throws a network error", async () => {
    mockFetch.mockRejectedValue(new Error("network error"));
    expect(await isStripeConfigured()).toBe(true);
    expect(await getStripePublishableKey()).toBe("pk_env_fallback");
  });

  it("passes STRIPE_SECRET_KEY env var verbatim to the Stripe constructor on fallback", async () => {
    mockFetch.mockRejectedValue(new Error("network error"));
    await getUncachableStripeClient();
    expect(vi.mocked(Stripe)).toHaveBeenCalledOnce();
    expect(vi.mocked(Stripe)).toHaveBeenCalledWith("sk_env_fallback");
  });

  it("falls back when fetch returns a non-ok HTTP response", async () => {
    mockFetch.mockResolvedValue({ ok: false, json: async () => ({}) });
    expect(await getStripePublishableKey()).toBe("pk_env_fallback");
  });

  it("falls back when connector response has an empty items array", async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ items: [] }) });
    expect(await getStripePublishableKey()).toBe("pk_env_fallback");
  });

  it("falls back when connector response item has no `secret` field", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ items: [{ settings: { publishable: "pk_no_secret" } }] }),
    });
    expect(await getStripePublishableKey()).toBe("pk_env_fallback");
  });

  it("returns the webhook secret from env vars on fallback", async () => {
    mockFetch.mockRejectedValue(new Error("timeout"));
    expect(await getWebhookSecret()).toBe("wh_env_fallback");
  });
});

// ---------------------------------------------------------------------------
// Neither connector nor env vars available → null
// ---------------------------------------------------------------------------
describe("neither connector nor env vars available", () => {
  it("isStripeConfigured returns false", async () => {
    expect(await isStripeConfigured()).toBe(false);
  });

  it("getUncachableStripeClient returns null", async () => {
    expect(await getUncachableStripeClient()).toBeNull();
  });

  it("getStripePublishableKey returns null", async () => {
    expect(await getStripePublishableKey()).toBeNull();
  });

  it("getWebhookSecret returns null", async () => {
    expect(await getWebhookSecret()).toBeNull();
  });

  it("does not call fetch when connector env vars are absent", async () => {
    await isStripeConfigured();
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
