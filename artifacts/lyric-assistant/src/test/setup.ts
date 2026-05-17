import "@testing-library/jest-dom";

// ── Suppress Radix UI DialogContent accessibility warnings ───────────────────
// These are known, non-actionable warnings that fire whenever a DialogContent
// is mounted without an explicit description. They do not indicate test
// failures and only add noise to the output. Other console.error / console.warn
// calls are forwarded to the original handler unchanged.
const RADIX_DIALOG_PATTERNS = [
  "Missing `Description` or `aria-describedby",
  "`DialogContent` requires a `DialogTitle`",
  "If you want to hide the `DialogTitle`",
  "https://radix-ui.com/primitives/docs/components/dialog",
];

function isRadixDialogWarning(args: unknown[]): boolean {
  const msg = typeof args[0] === "string" ? args[0] : "";
  return RADIX_DIALOG_PATTERNS.some((p) => msg.includes(p));
}

const _origError = console.error.bind(console);
const _origWarn = console.warn.bind(console);

console.error = (...args: unknown[]) => {
  if (!isRadixDialogWarning(args)) _origError(...args);
};

console.warn = (...args: unknown[]) => {
  if (!isRadixDialogWarning(args)) _origWarn(...args);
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
