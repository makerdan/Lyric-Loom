import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { AppErrorBoundary, RouteErrorFallback } from "@/components/app-error-boundary";
import { Switch, Route, Redirect, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  ClerkProvider,
  ClerkLoading,
  ClerkLoaded,
  SignIn,
  SignUp,
  Show,
  useClerk,
  useAuth,
} from "@clerk/react";
import { shadcn } from "@clerk/themes";
import { setAuthTokenGetter, useGetSettings } from "@workspace/api-client-react";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Layout } from "@/components/layout";
import { HelpWindow, defaultHelpGeometry, type HelpGeometry } from "@/components/help-window";
import { UserPreferencesProvider } from "@/contexts/UserPreferencesContext";
import { NavigationGuardProvider } from "@/contexts/NavigationGuardContext";
import { SidebarStateProvider } from "@/contexts/SidebarStateContext";
import { RateLimitProvider } from "@/contexts/RateLimitContext";
import { PaywallProvider } from "@/contexts/PaywallContext";
import { PaywallRegistrar } from "@/components/paywall-registrar";
import { UpgradeRequiredModal } from "@/components/upgrade-required-modal";
import { PROTECTED_ROUTE_CONFIG } from "@/lib/app-routes";
import { HelpCenterEngine, type SectionId } from "@/lib/help-center-engine";
import { SplashScreen, AuthErrorScreen } from "@/components/auth-screens";

const LandingPage = lazy(() => import("@/pages/landing"));
const NotFound = lazy(() => import("@/pages/not-found"));
const PricingPage = lazy(() => import("@/pages/pricing"));
const AboutPage = lazy(() => import("@/pages/about"));
const ContactPage = lazy(() => import("@/pages/contact"));
const PrivacyPage = lazy(() => import("@/pages/privacy"));

/* ------------------------------------------------------------------ */
/* Route progress bar                                                   */
/* ------------------------------------------------------------------ */

function RouteProgressBar({ active }: { active: boolean }) {
  const [width, setWidth] = useState(0);
  const [visible, setVisible] = useState(false);
  const ticksRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clearTicks = () => {
    ticksRef.current.forEach(clearTimeout);
    ticksRef.current = [];
  };

  const tick = (delay: number, cb: () => void) => {
    const id = setTimeout(cb, delay);
    ticksRef.current.push(id);
  };

  useEffect(() => {
    clearTicks();
    if (active) {
      setVisible(true);
      setWidth(0);
      tick(20, () => setWidth(25));
      tick(200, () => setWidth(50));
      tick(600, () => setWidth(72));
      tick(1400, () => setWidth(85));
    } else {
      setWidth(100);
      tick(300, () => {
        setVisible(false);
        setWidth(0);
      });
    }
    return clearTicks;
  }, [active]);

  if (!visible) return null;

  return (
    <div
      aria-hidden
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        width: `${width}%`,
        height: "2px",
        background: "hsl(250 100% 65%)",
        transition: active ? "width 0.4s ease-out" : "width 0.2s ease-out",
        zIndex: 9999,
        boxShadow: "0 0 8px hsl(250 100% 65% / 0.7)",
        borderRadius: "0 1px 1px 0",
        pointerEvents: "none",
      }}
    />
  );
}

/**
 * Placed inside the Suspense tree. Fires `onResolved` after every mount
 * (i.e. after the Suspense boundary resolves). Keyed by location in the
 * parent so it remounts on every navigation, even for already-cached routes.
 */
function SuspenseResolved({ onResolved }: { onResolved: () => void }) {
  useEffect(() => {
    onResolved();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/**
 * Mounted inside <ClerkLoading>. On mount it marks the splash as visible;
 * its cleanup (which runs when ClerkLoading unmounts, i.e. Clerk finishes)
 * triggers the fade-out. If Clerk resolves before the first paint this
 * component never mounts and splashPhase stays "gone", so no splash is shown.
 */
function ClerkLoadingSignal({
  onLoadingStart,
  onLoadingEnd,
}: {
  onLoadingStart: () => void;
  onLoadingEnd: () => void;
}) {
  useEffect(() => {
    onLoadingStart();
    return onLoadingEnd;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** Minimal blank-screen placeholder shown during Suspense fallback. */
function SuspensePlaceholder() {
  return <div className="min-h-[100dvh] bg-background" />;
}

/* ------------------------------------------------------------------ */

const queryClient = new QueryClient();

const clerkPubKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL;
const basePath = import.meta.env.BASE_URL.replace(/\/$/, "");

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath) ? path.slice(basePath.length) || "/" : path;
}

const clerkAppearance = {
  theme: shadcn,
  cssLayerName: "clerk",
  options: {
    logoPlacement: "inside" as const,
    logoLinkUrl: basePath || "/",
    logoImageUrl: `${window.location.origin}${basePath}/lyre-icon.png`,
  },
  variables: {
    colorPrimary: "hsl(250 100% 65%)",
    colorForeground: "hsl(0 0% 98%)",
    colorMutedForeground: "hsl(240 5% 65%)",
    colorDanger: "hsl(0 84% 60%)",
    colorBackground: "hsl(240 10% 6%)",
    colorInput: "hsl(240 10% 16%)",
    colorInputForeground: "hsl(0 0% 98%)",
    colorNeutral: "hsl(240 10% 20%)",
    fontFamily: "Inter, sans-serif",
    borderRadius: "0.5rem",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox:
      "bg-[hsl(240_10%_8%)] rounded-2xl w-[440px] max-w-full overflow-hidden border border-[hsl(240_10%_15%)] shadow-2xl",
    card: "!shadow-none !border-0 !bg-transparent !rounded-none",
    footer: "!shadow-none !border-0 !bg-transparent !rounded-none",
    headerTitle: "text-white font-bold",
    headerSubtitle: "text-[hsl(240_5%_65%)]",
    socialButtonsBlockButtonText: "text-white",
    formFieldLabel: "text-[hsl(0_0%_85%)]",
    footerActionLink: "text-[hsl(250_100%_75%)] hover:text-[hsl(250_100%_85%)]",
    footerActionText: "text-[hsl(240_5%_65%)]",
    dividerText: "text-[hsl(240_5%_65%)]",
    identityPreviewEditButton: "text-[hsl(250_100%_75%)]",
    formFieldSuccessText: "text-green-400",
    alertText: "text-[hsl(0_84%_70%)]",
    logoBox: "mb-2",
    logoImage: "rounded-lg",
    socialButtonsBlockButton:
      "border-[hsl(240_10%_20%)] bg-[hsl(240_10%_10%)] hover:bg-[hsl(240_10%_14%)] text-white",
    formButtonPrimary: "bg-[hsl(250_100%_65%)] hover:bg-[hsl(250_100%_55%)] text-white",
    formFieldInput: "bg-[hsl(240_10%_16%)] border-[hsl(240_10%_20%)] text-white",
    footerAction: "border-t border-[hsl(240_10%_15%)]",
    dividerLine: "bg-[hsl(240_10%_18%)]",
    alert: "bg-[hsl(0_84%_10%)] border-[hsl(0_84%_25%)]",
    otpCodeFieldInput: "bg-[hsl(240_10%_16%)] border-[hsl(240_10%_20%)] text-white",
    formFieldRow: "gap-3",
    main: "gap-4",
  },
};

function ClerkAuthTokenSetup() {
  const { getToken, isSignedIn } = useAuth();

  useEffect(() => {
    setAuthTokenGetter(async () => {
      if (!isSignedIn) return null;
      try {
        return await getToken();
      } catch {
        return null;
      }
    });
    return () => {
      setAuthTokenGetter(null);
    };
  }, [getToken, isSignedIn]);

  return null;
}

function ClerkQueryClientCacheInvalidator() {
  const { addListener } = useClerk();
  const prevUserIdRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = addListener(({ user }) => {
      const userId = user?.id ?? null;
      if (prevUserIdRef.current !== undefined && prevUserIdRef.current !== userId) {
        queryClient.clear();
      }
      prevUserIdRef.current = userId;
    });
    return unsubscribe;
  }, [addListener]);

  return null;
}

function SignInPage() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background px-4">
      <SignIn
        routing="path"
        path={`${basePath}/sign-in`}
        signUpUrl={`${basePath}/sign-up`}
        fallbackRedirectUrl={`${basePath}/studio`}
      />
    </div>
  );
}

function SignUpPage() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background px-4">
      <SignUp
        routing="path"
        path={`${basePath}/sign-up`}
        signInUrl={`${basePath}/sign-in`}
        fallbackRedirectUrl={`${basePath}/studio`}
      />
    </div>
  );
}

function HomeRedirect() {
  return (
    <>
      <Show when="signed-in">
        <Redirect to="/studio" />
      </Show>
      <Show when="signed-out">
        <LandingPage />
      </Show>
    </>
  );
}

function AdminGuard({ children }: { children: React.ReactNode }) {
  const { data: settings, isLoading } = useGetSettings();

  if (isLoading) return <div className="min-h-[100dvh] bg-background" />;
  if (!settings?.isAdmin) return <Redirect to="/studio" />;
  return <>{children}</>;
}

function ProtectedRoute({
  component: Component,
  adminOnly,
  onHelpOpen,
  onHelpOpenToSection,
}: {
  component: React.ComponentType;
  adminOnly?: boolean;
  onHelpOpen: () => void;
  onHelpOpenToSection: (section: SectionId) => void;
}) {
  const inner = (
    <Layout onHelpOpen={onHelpOpen} onHelpOpenToSection={onHelpOpenToSection}>
      <AppErrorBoundary fallback={(reset) => <RouteErrorFallback onReset={reset} />}>
        {adminOnly ? (
          <AdminGuard>
            <Component />
          </AdminGuard>
        ) : (
          <Component />
        )}
      </AppErrorBoundary>
    </Layout>
  );

  return (
    <>
      <Show when="signed-in">{inner}</Show>
      <Show when="signed-out">
        <Redirect to="/" />
      </Show>
    </>
  );
}

type SectionControl = { section: SectionId; v: number; targeted: boolean };

function Router() {
  const [helpOpen, setHelpOpen] = useState(false);
  const [helpGeometry, setHelpGeometry] = useState<HelpGeometry>(defaultHelpGeometry);
  const [helpSectionControl, setHelpSectionControl] = useState<SectionControl | undefined>(
    undefined,
  );
  const [location] = useLocation();
  const engineRef = useRef(new HelpCenterEngine());

  /* ---- Route progress bar ---- */
  const [isNavigating, setIsNavigating] = useState(false);
  const prevLocationRef = useRef(location);
  const isInitialMount = useRef(true);

  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    if (prevLocationRef.current !== location) {
      prevLocationRef.current = location;
      setIsNavigating(true);
    }
  }, [location]);

  const handleSuspenseResolved = useCallback(() => {
    setIsNavigating(false);
  }, []);
  /* ---------------------------- */

  const openHelp = () => {
    if (!helpOpen) {
      const section = engineRef.current.searchSection(location);
      setHelpSectionControl((prev) => ({ section, v: (prev?.v ?? 0) + 1, targeted: false }));
    }
    setHelpOpen(true);
  };

  const openHelpToSection = (section: SectionId) => {
    setHelpSectionControl((prev) => ({ section, v: (prev?.v ?? 0) + 1, targeted: true }));
    setHelpOpen(true);
  };

  return (
    <>
      <RouteProgressBar active={isNavigating} />
      <Suspense fallback={<SuspensePlaceholder />}>
        <SuspenseResolved key={location} onResolved={handleSuspenseResolved} />
        <Switch>
          <Route path="/" component={HomeRedirect} />
          <Route path="/pricing" component={PricingPage} />
          <Route path="/about" component={AboutPage} />
          <Route path="/contact" component={ContactPage} />
          <Route path="/privacy" component={PrivacyPage} />
          <Route path="/sign-in/*?" component={SignInPage} />
          <Route path="/sign-up/*?" component={SignUpPage} />
          {PROTECTED_ROUTE_CONFIG.map(({ path, component, adminOnly }) => (
            <Route key={path} path={path}>
              <ProtectedRoute
                component={component}
                adminOnly={adminOnly}
                onHelpOpen={openHelp}
                onHelpOpenToSection={openHelpToSection}
              />
            </Route>
          ))}
          <Route component={NotFound} />
        </Switch>
        {helpOpen && (
          <HelpWindow
            onClose={() => setHelpOpen(false)}
            geometry={helpGeometry}
            onGeometryChange={setHelpGeometry}
            sectionControl={helpSectionControl}
          />
        )}
      </Suspense>
    </>
  );
}

type SplashPhase = "gone" | "visible" | "fading";
const SPLASH_FADE_MS = 300;

/**
 * Synchronously detects whether Clerk has a cached signed-in session for this
 * browser. Clerk sets the `__client_uat` cookie to a positive Unix timestamp
 * whenever a user is signed in (and to `0` when signed out). When present and
 * positive, Clerk will resolve to a signed-in state without a network round
 * trip, so the splash is just a flash and we can skip it entirely.
 *
 * Cheap (one cookie read), runs once at module/component init — does not
 * delay cold loads where the cookie is absent.
 */
export function hasCachedClerkSession(): boolean {
  if (typeof document === "undefined") return false;
  const match = document.cookie.match(/(?:^|;\s*)__client_uat=([^;]+)/);
  if (!match) return false;
  const value = parseInt(decodeURIComponent(match[1]), 10);
  return Number.isFinite(value) && value > 0;
}

export function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();
  // Start at "gone" — the splash is only shown if <ClerkLoading> actually
  // renders (i.e. Clerk was still initialising on first paint).
  const [splashPhase, setSplashPhase] = useState<SplashPhase>("gone");
  const fadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Captured once on mount so the decision is stable across re-renders.
  const skipSplashRef = useRef(hasCachedClerkSession());

  const handleLoadingStart = useCallback(() => {
    if (skipSplashRef.current) return;
    // Cancel any pending fade timer (handles React StrictMode double-invoke)
    if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
    fadeTimerRef.current = null;
    setSplashPhase("visible");
  }, []);

  const handleLoadingEnd = useCallback(() => {
    if (skipSplashRef.current) return;
    setSplashPhase("fading");
    fadeTimerRef.current = setTimeout(() => setSplashPhase("gone"), SPLASH_FADE_MS);
  }, []);

  useEffect(() => {
    return () => {
      if (fadeTimerRef.current) clearTimeout(fadeTimerRef.current);
    };
  }, []);

  return (
    <ClerkProvider
      publishableKey={clerkPubKey}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      localization={{
        signIn: {
          start: {
            title: "Welcome back",
            subtitle: "Sign in to your Lyric Loom account",
          },
        },
        signUp: {
          start: {
            title: "Create your account",
            subtitle: "Start creating music with Lyric Loom",
          },
        },
      }}
      routerPush={(to) => setLocation(stripBase(to))}
      routerReplace={(to) => setLocation(stripBase(to), { replace: true })}
    >
      {splashPhase !== "gone" && <SplashScreen fading={splashPhase === "fading"} />}
      <ClerkLoading>
        <ClerkLoadingSignal onLoadingStart={handleLoadingStart} onLoadingEnd={handleLoadingEnd} />
      </ClerkLoading>
      <ClerkLoaded>
        <QueryClientProvider client={queryClient}>
          <ClerkAuthTokenSetup />
          <ClerkQueryClientCacheInvalidator />
          <SidebarStateProvider>
            <UserPreferencesProvider>
              <NavigationGuardProvider>
                <RateLimitProvider>
                  <PaywallProvider>
                    <PaywallRegistrar />
                    <TooltipProvider>
                      <Router />
                      <UpgradeRequiredModal />
                      <Toaster />
                    </TooltipProvider>
                  </PaywallProvider>
                </RateLimitProvider>
              </NavigationGuardProvider>
            </UserPreferencesProvider>
          </SidebarStateProvider>
        </QueryClientProvider>
      </ClerkLoaded>
    </ClerkProvider>
  );
}

function App() {
  if (!clerkPubKey) {
    return <AuthErrorScreen />;
  }

  return (
    <AppErrorBoundary>
      <WouterRouter base={basePath}>
        <ClerkProviderWithRoutes />
      </WouterRouter>
    </AppErrorBoundary>
  );
}

export default App;
