import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { AppErrorBoundary, RouteErrorFallback } from "@/components/app-error-boundary";
import { Switch, Route, Redirect, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ClerkProvider, SignIn, SignUp, Show, useClerk, useAuth } from "@clerk/react";
import { shadcn } from "@clerk/themes";
import { setAuthTokenGetter } from "@workspace/api-client-react";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Layout } from "@/components/layout";
import { HelpWindow, defaultHelpGeometry, type HelpGeometry } from "@/components/help-window";
import { UserPreferencesProvider } from "@/contexts/UserPreferencesContext";
import { NavigationGuardProvider } from "@/contexts/NavigationGuardContext";
import { PROTECTED_ROUTE_CONFIG } from "@/lib/app-routes";
import { HelpCenterEngine, type SectionId } from "@/lib/help-center-engine";

const LandingPage = lazy(() => import("@/pages/landing"));
const NotFound = lazy(() => import("@/pages/not-found"));

function PageLoader() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background">
      <div className="w-8 h-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
    </div>
  );
}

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

function ProtectedRoute({
  component: Component,
  onHelpOpen,
  onHelpOpenToSection,
  showHelpBadge,
}: {
  component: React.ComponentType;
  onHelpOpen: () => void;
  onHelpOpenToSection: (section: SectionId) => void;
  showHelpBadge: boolean;
}) {
  return (
    <>
      <Show when="signed-in">
        <Layout
          onHelpOpen={onHelpOpen}
          onHelpOpenToSection={onHelpOpenToSection}
          showHelpBadge={showHelpBadge}
        >
          <AppErrorBoundary fallback={<RouteErrorFallback />}>
            <Component />
          </AppErrorBoundary>
        </Layout>
      </Show>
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
  const [showHelpBadge, setShowHelpBadge] = useState(() => !HelpCenterEngine.hasEverOpened());
  const [location] = useLocation();
  const engineRef = useRef(new HelpCenterEngine());

  const markFirstOpen = () => {
    if (!HelpCenterEngine.hasEverOpened()) {
      HelpCenterEngine.markOpened();
      setShowHelpBadge(false);
    }
  };

  // Context-aware open: only picks the section when the window is not already open.
  // Routes to the page's relevant section, or "welcome" as the default.
  const openHelp = () => {
    if (!helpOpen) {
      const section = engineRef.current.searchSection(location);
      setHelpSectionControl((prev) => ({ section, v: (prev?.v ?? 0) + 1, targeted: false }));
    }
    setHelpOpen(true);
    markFirstOpen();
  };

  // Explicit section open (from Command Palette): always switches to the target section,
  // even if the help window is already open.
  const openHelpToSection = (section: SectionId) => {
    setHelpSectionControl((prev) => ({ section, v: (prev?.v ?? 0) + 1, targeted: true }));
    setHelpOpen(true);
    markFirstOpen();
  };

  return (
    <Suspense fallback={<PageLoader />}>
      <Switch>
        <Route path="/" component={HomeRedirect} />
        <Route path="/sign-in/*?" component={SignInPage} />
        <Route path="/sign-up/*?" component={SignUpPage} />
        {PROTECTED_ROUTE_CONFIG.map(({ path, component }) => (
          <Route key={path} path={path}>
            <ProtectedRoute
              component={component}
              onHelpOpen={openHelp}
              onHelpOpenToSection={openHelpToSection}
              showHelpBadge={showHelpBadge}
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
  );
}

function ClerkProviderWithRoutes() {
  const [, setLocation] = useLocation();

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
      <QueryClientProvider client={queryClient}>
        <ClerkAuthTokenSetup />
        <ClerkQueryClientCacheInvalidator />
        <UserPreferencesProvider>
          <NavigationGuardProvider>
            <TooltipProvider>
              <Router />
              <Toaster />
            </TooltipProvider>
          </NavigationGuardProvider>
        </UserPreferencesProvider>
      </QueryClientProvider>
    </ClerkProvider>
  );
}

function App() {
  if (!clerkPubKey) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-foreground">
        <p className="text-muted-foreground">Authentication is not configured.</p>
      </div>
    );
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
