import "@testing-library/jest-dom";

// ── Suppress Radix UI DialogContent aria-describedby warning ─────────────────
// Radix emits "Warning: Missing `Description` or `aria-describedby={undefined}`
// for {DialogContent}" for every test that mounts a DialogContent without an
// explicit description. This is a known, non-actionable noise warning — tests
// all pass. Filter only this exact message; everything else is forwarded to the
// original handler unchanged.
const RADIX_ARIA_WARN = "Missing `Description` or `aria-describedby";

// eslint-disable-next-line no-console
const _origError = console.error.bind(console);
// eslint-disable-next-line no-console
const _origWarn = console.warn.bind(console);

// eslint-disable-next-line no-console
console.error = (...args: unknown[]) => {
  if (typeof args[0] === "string" && args[0].includes(RADIX_ARIA_WARN)) return;
  _origError(...args);
};

// eslint-disable-next-line no-console
console.warn = (...args: unknown[]) => {
  if (typeof args[0] === "string" && args[0].includes(RADIX_ARIA_WARN)) return;
  _origWarn(...args);
};
// ─────────────────────────────────────────────────────────────────────────────

// jsdom doesn't implement ResizeObserver — stub it so Radix UI components mount cleanly.
global.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});
