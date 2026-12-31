import { Component, lazy, Suspense, useEffect, useLayoutEffect, type ReactNode } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { useSession } from "@/lib/auth-client";
import { isMainEvergreenersHost, isOmsSubdomainHost } from "./lib/omsSubdomain";
import { setOmsAuthToken } from "@/lib/omsApi";
import ScrollToTop from "./components/ScrollToTop";
import ProtectedRoute from "./components/ProtectedRoute";
import { PWAInstallPrompt } from "./components/PWAInstallPrompt";
import { OmsEntryOverlay } from "./components/oms/OmsEntryOverlay";
import { EvergreenersLoader } from "./components/oms/EvergreenersLoader";
import { getApiUrl } from "@/lib/api-config";
import { usePrefetchAppData } from "@/hooks/usePrefetchAppData";

const Index = lazy(() => import("./pages/Index"));
const Landing = lazy(() => import("./pages/Landing"));
const Login = lazy(() => import("./pages/auth/Login"));
const Signup = lazy(() => import("./pages/auth/Signup"));
const Analytics = lazy(() => import("./pages/Analytics"));
const Quests = lazy(() => import("./pages/Quests"));
const Goals = lazy(() => import("./pages/Goals"));
const Profile = lazy(() => import("./pages/Profile"));
const Settings = lazy(() => import("./pages/Settings"));
const Leaderboard = lazy(() => import("./pages/Leaderboard"));
const Generator = lazy(() => import("./pages/Generator"));
const RepoDetail = lazy(() => import("./pages/RepoDetail"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Community = lazy(() => import("./pages/Community"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const Academy = lazy(() => import("./pages/Academy"));
const AcademyDashboard = lazy(() => import("./pages/AcademyDashboard"));
const AcademyVerify = lazy(() => import("./pages/AcademyVerify"));
const AcademyLeaderboard = lazy(() => import("./pages/AcademyLeaderboard"));
const Wrapped = lazy(() => import("./pages/Wrapped"));
const WrappedStory = lazy(() => import("./pages/WrappedStory"));
const WrappedShare = lazy(() => import("./pages/WrappedShare"));
const OmsLanding = lazy(() => import("./pages/OmsLanding"));
const OmsRewards = lazy(() => import("./pages/OmsRewards"));
const OmsInvite = lazy(() => import("./pages/OmsInvite"));
const OmsAdmin = lazy(() => import("./pages/OmsAdmin"));
const OmsProfile = lazy(() => import("./pages/OmsProfile"));
const OmsSeason = lazy(() => import("./pages/OmsSeason"));
const OmsNiches = lazy(() => import("./pages/OmsNiches"));

const RouteFallback = () => (
  <div className="min-h-screen bg-black" aria-busy="true" />
);

const OmsRouteFallback = () => (
  <div className="min-h-screen bg-black flex items-center justify-center" aria-busy="true">
    <EvergreenersLoader />
  </div>
);

function OmsEntryOverlayGate({ isOmsHost }: { isOmsHost: boolean }) {
  const { pathname } = useLocation();
  const isOmsRoute = isOmsHost || pathname === "/oms" || pathname.startsWith("/oms/");
  return isOmsRoute ? <OmsEntryOverlay /> : null;
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Keep data fresh for 5 minutes
      staleTime: 5 * 60 * 1000,
      // Cache data for 10 minutes  
      gcTime: 10 * 60 * 1000,
      // Retry failed requests
      retry: 1,
      // Prefetch on window focus
      refetchOnWindowFocus: true,
    },
  },
});

const AppContents = () => {
  const { data: session, isPending: isSessionPending } = useSession();
  const isOmsHost = isOmsSubdomainHost();
  const isOmsContext =
    isOmsHost ||
    (typeof window !== "undefined" && window.location.pathname.startsWith("/oms"));

  // Sync resolved session token into omsApi before child effects fire
  useLayoutEffect(() => {
    if (!isSessionPending) {
      setOmsAuthToken(session?.session?.token ?? null);
    }
  }, [isSessionPending, session?.session?.token]);

  useEffect(() => {
    console.log(`[FRONTEND ROUTING] Pathname: ${window.location.pathname}`);
  }, []);

  // Prefetch main Evergreeners app data only outside OMS so OMS traffic isn't starved
  usePrefetchAppData(isOmsContext ? undefined : session?.session?.token);


  // Background sync effect - runs silently after login without blocking UI (main app only)
  useEffect(() => {
    if (isOmsContext) return;
    if (session?.session?.token) {
      // Run sync in background - does NOT block UI rendering
      const syncGithub = async () => {
        try {
          const res = await fetch(getApiUrl("/api/user/sync-github"), {
            method: "POST",
            credentials: "include",
            headers: {
              ...(session?.session?.token ? { Authorization: `Bearer ${session.session.token}` } : {})
            }
          });

          if (res.ok) {
            console.log("Background GitHub sync completed successfully");
            // Invalidate user profile and goals so dashboard and analytics update with fresh stats
            queryClient.invalidateQueries({ queryKey: ['userProfile', 'me'] });
            queryClient.invalidateQueries({ queryKey: ['goals'] });
            queryClient.invalidateQueries({ queryKey: ['leaderboard'] });
          }
        } catch (err) {
          // Silent fail - sync is not critical for page load
          console.debug("Background sync skipped:", err);
        }
      };

      // Fire and forget - don't await, let UI render immediately
      syncGithub();
    }
  }, [isOmsContext, session?.session?.token]);

function OmsMainDomainRedirect({ subPath }: { subPath: string }) {
  if (isMainEvergreenersHost() && typeof window !== "undefined") {
    window.location.replace(`https://oms.evergreeners.dev${subPath}${window.location.search}`);
  }
  return null;
}

  if (isOmsHost) {
    return (
      <BrowserRouter>
        <ScrollToTop />
        <OmsEntryOverlayGate isOmsHost />
        <Suspense fallback={<OmsRouteFallback />}>
          <Routes>
            <Route path="/" element={<OmsLanding />} />
            <Route path="/season" element={<OmsSeason />} />
            <Route path="/niches" element={<OmsNiches />} />
            <Route path="/rewards" element={<OmsRewards />} />
            <Route path="/help" element={<Navigate to="/" replace />} />
            <Route path="/invite" element={<OmsInvite />} />
            <Route path="/profile" element={<OmsProfile />} />
            <Route path="/admin" element={<OmsAdmin />} />
            <Route path="/oms" element={<Navigate to="/" replace />} />
            <Route path="/oms/season" element={<Navigate to="/season" replace />} />
            <Route path="/oms/niches" element={<Navigate to="/niches" replace />} />
            <Route path="/oms/oms/niches" element={<Navigate to="/niches" replace />} />
            <Route path="/oms/oms/season" element={<Navigate to="/season" replace />} />
            <Route path="/oms/oms/invite" element={<Navigate to="/invite" replace />} />
            <Route path="/oms/rewards" element={<Navigate to="/rewards" replace />} />
            <Route path="/oms/help" element={<Navigate to="/" replace />} />
            <Route path="/oms/invite" element={<Navigate to="/invite" replace />} />
            <Route path="/oms/profile" element={<Navigate to="/profile" replace />} />
            <Route path="/oms/admin" element={<Navigate to="/admin" replace />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    );
  }

  return (
    <BrowserRouter>
      <ScrollToTop />
      <OmsEntryOverlayGate isOmsHost={false} />
      <Suspense fallback={isOmsContext ? <OmsRouteFallback /> : <RouteFallback />}>
      <Routes>
        <Route path="/" element={session ? <Navigate to="/dashboard" replace /> : <Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/community" element={<Community />} />
        <Route
          path="/oms"
          element={isMainEvergreenersHost() ? <OmsMainDomainRedirect subPath="/" /> : <OmsLanding />}
        />
        <Route
          path="/oms/season"
          element={isMainEvergreenersHost() ? <OmsMainDomainRedirect subPath="/season" /> : <OmsSeason />}
        />
        <Route
          path="/oms/niches"
          element={isMainEvergreenersHost() ? <OmsMainDomainRedirect subPath="/niches" /> : <OmsNiches />}
        />
        <Route
          path="/niches"
          element={isMainEvergreenersHost() ? <OmsMainDomainRedirect subPath="/niches" /> : <Navigate to="/oms/niches" replace />}
        />
        <Route
          path="/oms/oms/niches"
          element={isMainEvergreenersHost() ? <OmsMainDomainRedirect subPath="/niches" /> : <Navigate to="/oms/niches" replace />}
        />
        <Route
          path="/oms/oms/season"
          element={isMainEvergreenersHost() ? <OmsMainDomainRedirect subPath="/season" /> : <Navigate to="/oms/season" replace />}
        />
        <Route
          path="/oms/oms/invite"
          element={isMainEvergreenersHost() ? <OmsMainDomainRedirect subPath="/invite" /> : <Navigate to="/oms/invite" replace />}
        />
        <Route
          path="/oms/rewards"
          element={isMainEvergreenersHost() ? <OmsMainDomainRedirect subPath="/rewards" /> : <OmsRewards />}
        />
        <Route
          path="/oms/help"
          element={isMainEvergreenersHost() ? <OmsMainDomainRedirect subPath="/" /> : <Navigate to="/oms" replace />}
        />
        <Route
          path="/oms/invite"
          element={isMainEvergreenersHost() ? <OmsMainDomainRedirect subPath="/invite" /> : <OmsInvite />}
        />
        <Route
          path="/oms/admin"
          element={isMainEvergreenersHost() ? <OmsMainDomainRedirect subPath="/admin" /> : <OmsAdmin />}
        />
        <Route
          path="/oms/profile"
          element={isMainEvergreenersHost() ? <OmsMainDomainRedirect subPath="/profile" /> : <OmsProfile />}
        />
        <Route path="/rewards" element={<Navigate to="/oms/rewards" replace />} />
        <Route path="/merchandise" element={<Navigate to="/oms/rewards" replace />} />
        <Route path="/academy" element={<Academy />} />
        <Route path="/academy/verify/:certId" element={<AcademyVerify />} />

        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<Index />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/quests" element={<Quests />} />
          <Route path="/goals" element={<Goals />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/leaderboard" element={<Leaderboard />} />
          <Route path="/generator" element={<Generator />} />
          <Route path="/admin" element={<AdminDashboard />} />
          <Route path="/academy/dashboard" element={<AcademyDashboard />} />
          <Route path="/academy/leaderboard" element={<AcademyLeaderboard />} />
          <Route path="/wrapped" element={<Wrapped />} />
          <Route path="/wrapped/:year" element={<WrappedStory />} />
          <Route path="/repo/:owner/:repo" element={<RepoDetail />} />
        </Route>

        <Route path="/wrapped/share/:slug" element={<WrappedShare />} />

        <Route path="/learn-git-branching" element={<Navigate to="/academy/dashboard" replace />} />
        <Route path="/learn-git-branching/*" element={<Navigate to="/academy/dashboard" replace />} />
        <Route path="/:username" element={<Profile />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      </Suspense>
    </BrowserRouter>
  );
};

interface AppErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
  errorMessage: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, AppErrorBoundaryState> {
  state: AppErrorBoundaryState = { hasError: false, isChunkError: false, errorMessage: "" };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    const msg = error?.message || "";
    const isChunkError =
      /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk/i.test(
        msg
      );
    return { hasError: true, isChunkError, errorMessage: msg };
  }

  componentDidCatch(error: Error) {
    const msg = error?.message || "";
    const isChunkError =
      /Failed to fetch dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk/i.test(
        msg
      );
    if (isChunkError && typeof window !== "undefined") {
      const guardKey = `app_chunk_reloaded:${window.location.pathname}`;
      try {
        const last = Number(window.sessionStorage.getItem(guardKey) || "0");
        if (Date.now() - last > 15_000) {
          window.sessionStorage.setItem(guardKey, String(Date.now()));
          window.location.reload();
          return;
        }
      } catch {
        window.location.reload();
        return;
      }
    }
    console.error("[AppErrorBoundary]", error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-black text-zinc-100 flex items-center justify-center p-6">
          <div className="max-w-sm w-full rounded-2xl border border-primary/30 bg-zinc-950 p-6 text-center space-y-4">
            <h1 className="text-lg font-bold text-white">
              {this.state.isChunkError ? "New version available" : "Something went wrong"}
            </h1>
            <p className="text-xs text-zinc-400">
              {this.state.isChunkError
                ? "A fresh version of Evergreeners was deployed. Reload to load the latest view."
                : this.state.errorMessage || "An unexpected error occurred while rendering this view."}
            </p>
            <div className="flex items-center justify-center gap-2.5">
              {!this.state.isChunkError && (
                <button
                  type="button"
                  onClick={() => this.setState({ hasError: false, isChunkError: false, errorMessage: "" })}
                  className="inline-flex items-center justify-center rounded-full border border-primary/40 px-4 py-2 text-xs font-semibold text-white hover:bg-primary/10 transition-colors"
                >
                  Try Again
                </button>
              )}
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex items-center justify-center rounded-full bg-primary px-5 py-2 text-xs font-semibold text-black hover:bg-primary/90 transition-colors"
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <PWAInstallPrompt />
      <AppErrorBoundary>
        <AppContents />
      </AppErrorBoundary>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
