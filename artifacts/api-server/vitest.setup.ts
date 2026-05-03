// Test-only setup. Pairs with the planGate bypass branch
// (`NODE_ENV === "test" && SKIP_PLAN_GATE === "1"`) so api-server route tests
// don't hit the real quota check. Do NOT replicate this in production.
process.env.NODE_ENV = "test";
process.env.SKIP_PLAN_GATE = "1";
