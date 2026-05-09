import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import "@testing-library/jest-dom";

/* ------------------------------------------------------------------ */
/* Module mocks (hoisted before component imports)                      */
/* ------------------------------------------------------------------ */

vi.mock("@clerk/themes", () => ({ shadcn: {} }));

vi.mock("@workspace/api-client-react", () => ({
  setAuthTokenGetter: vi.fn(),
  useGetSettings: () => ({ data: undefined, isLoading: false }),
}));

vi.mock("@/contexts/UserPreferencesContext", () => ({
  UserPreferencesProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/contexts/NavigationGuardContext", () => ({
  NavigationGuardProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/contexts/SidebarStateContext", () => ({
  SidebarStateProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/contexts/RateLimitContext", () => ({
  RateLimitProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/contexts/PaywallContext", () => ({
  PaywallProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/paywall-registrar", () => ({ PaywallRegistrar: () => null }));
vi.mock("@/components/upgrade-required-modal", () => ({ UpgradeRequiredModal: () => null }));
vi.mock("@/components/ui/toaster", () => ({ Toaster: () => null }));
vi.mock("@/components/ui/tooltip", () => ({
  TooltipProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/app-error-boundary", () => ({
  AppErrorBoundary: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  RouteErrorFallback: () => null,
}));
vi.mock("@/components/layout", () => ({
  Layout: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/help-window", () => ({
  HelpWindow: () => null,
  defaultHelpGeometry: {},
}));
vi.mock("@/lib/app-routes", () => ({ PROTECTED_ROUTE_CONFIG: [] }));
vi.mock("@/lib/help-center-engine", () => ({
  HelpCenterEngine: class {
    searchSection() {
      return "overview";
    }
  },
}));
vi.mock("@tanstack/react-query", () => ({
  QueryClient: class {
    clear() {}
  },
  QueryClientProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

let clerkLoadingRenderChildren = true;
let clerkLoadedRenderChildren = false;

vi.mock("@clerk/react", () => ({
  ClerkProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  ClerkLoading: ({ children }: { children: React.ReactNode }) =>
    clerkLoadingRenderChildren ? <>{children}</> : null,
  ClerkLoaded: ({ children }: { children: React.ReactNode }) =>
    clerkLoadedRenderChildren ? <>{children}</> : null,
  SignIn: () => null,
  SignUp: () => null,
  Show: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useClerk: () => ({ addListener: () => () => {} }),
  useAuth: () => ({ getToken: vi.fn(), isSignedIn: false }),
}));

vi.mock("wouter", () => ({
  useLocation: () => ["/", vi.fn()],
  Switch: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  Route: () => null,
  Redirect: () => null,
  Router: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

/* Import components after mocks */
import { SplashScreen } from "@/components/auth-screens";
import { hasCachedClerkSession, ClerkProviderWithRoutes } from "@/App";

/* ------------------------------------------------------------------ */
/* Cookie helpers                                                        */
/* ------------------------------------------------------------------ */

function setCookie(name: string, value: string) {
  Object.defineProperty(document, "cookie", {
    writable: true,
    configurable: true,
    value: `${name}=${value}`,
  });
}

function clearCookie() {
  Object.defineProperty(document, "cookie", {
    writable: true,
    configurable: true,
    value: "",
  });
}

/* ------------------------------------------------------------------ */
/* SplashScreen — visual tests                                          */
/* ------------------------------------------------------------------ */

describe("SplashScreen", () => {
  it("renders the logo with the animate-splash-pulse class", () => {
    render(<SplashScreen />);
    const logo = document.querySelector("img[src='/lyre-icon.png']");
    expect(logo).not.toBeNull();
    expect(logo).toHaveClass("animate-splash-pulse");
  });

  it("renders with opacity-100 when not fading", () => {
    render(<SplashScreen fading={false} />);
    const status = screen.getByRole("status");
    expect(status).toHaveClass("opacity-100");
    expect(status).not.toHaveClass("opacity-0");
  });

  it("applies opacity-0 when fading=true", () => {
    render(<SplashScreen fading={true} />);
    const status = screen.getByRole("status", { hidden: true });
    expect(status).toHaveClass("opacity-0");
  });

  it("has role=status for screen readers", () => {
    render(<SplashScreen />);
    expect(screen.getByRole("status")).toBeInTheDocument();
  });
});

/* ------------------------------------------------------------------ */
/* hasCachedClerkSession — cookie parsing                               */
/* ------------------------------------------------------------------ */

describe("hasCachedClerkSession", () => {
  afterEach(() => {
    clearCookie();
  });

  it("returns false when no __client_uat cookie is present", () => {
    clearCookie();
    expect(hasCachedClerkSession()).toBe(false);
  });

  it("returns true when __client_uat has a positive value", () => {
    setCookie("__client_uat", "1700000000");
    expect(hasCachedClerkSession()).toBe(true);
  });

  it("returns false when __client_uat is 0 (signed-out sentinel)", () => {
    setCookie("__client_uat", "0");
    expect(hasCachedClerkSession()).toBe(false);
  });

  it("returns false when __client_uat is a negative number", () => {
    setCookie("__client_uat", "-1");
    expect(hasCachedClerkSession()).toBe(false);
  });

  it("returns false when __client_uat is NaN", () => {
    setCookie("__client_uat", "invalid");
    expect(hasCachedClerkSession()).toBe(false);
  });

  it("extracts __client_uat correctly when multiple cookies are present", () => {
    Object.defineProperty(document, "cookie", {
      writable: true,
      configurable: true,
      value: "session_id=abc123; __client_uat=1700000000; theme=dark",
    });
    expect(hasCachedClerkSession()).toBe(true);
  });

  it("returns false when a similar-but-different cookie name is present", () => {
    setCookie("_client_uat", "1700000000");
    expect(hasCachedClerkSession()).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* ClerkProviderWithRoutes — splash skip integration                    */
/* ------------------------------------------------------------------ */

describe("ClerkProviderWithRoutes — splash skip integration", () => {
  beforeEach(() => {
    clerkLoadingRenderChildren = true;
    clerkLoadedRenderChildren = false;
  });

  afterEach(() => {
    clearCookie();
    vi.useRealTimers();
  });

  it("does NOT render SplashScreen when __client_uat cookie has a positive value, even while ClerkLoading is active", async () => {
    setCookie("__client_uat", "1700000000");

    await act(async () => {
      render(<ClerkProviderWithRoutes />);
    });

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("renders SplashScreen when there is no __client_uat cookie and ClerkLoading is active", async () => {
    clearCookie();

    await act(async () => {
      render(<ClerkProviderWithRoutes />);
    });

    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("renders SplashScreen when __client_uat is 0 (signed-out) and ClerkLoading is active", async () => {
    setCookie("__client_uat", "0");

    await act(async () => {
      render(<ClerkProviderWithRoutes />);
    });

    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("does NOT render SplashScreen when ClerkLoading never mounts (Clerk resolved instantly), regardless of cookie", async () => {
    clerkLoadingRenderChildren = false;
    clearCookie();

    await act(async () => {
      render(<ClerkProviderWithRoutes />);
    });

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
