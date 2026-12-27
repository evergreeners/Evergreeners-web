import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { useSession } from "@/lib/auth-client";
import Index from "./pages/Index";
import Landing from "./pages/Landing";
import Login from "./pages/auth/Login";
import Signup from "./pages/auth/Signup";
import Analytics from "./pages/Analytics";
import Quests from "./pages/Quests";
import Goals from "./pages/Goals";
import Profile from "./pages/Profile";
import Settings from "./pages/Settings";
import Leaderboard from "./pages/Leaderboard";
import Generator from "./pages/Generator";
import RepoDetail from "./pages/RepoDetail";
import NotFound from "./pages/NotFound";
import Community from "./pages/Community";
import AdminDashboard from "./pages/AdminDashboard";
import Academy from "./pages/Academy";
import AcademyDashboard from "./pages/AcademyDashboard";
import AcademyVerify from "./pages/AcademyVerify";
import AcademyLeaderboard from "./pages/AcademyLeaderboard";
import Wrapped from "./pages/Wrapped";
import WrappedStory from "./pages/WrappedStory";
import WrappedShare from "./pages/WrappedShare";
import OmsLanding from "./pages/OmsLanding";
import OmsRewards from "./pages/OmsRewards";
import OmsInvite from "./pages/OmsInvite";
import OmsAdmin from "./pages/OmsAdmin";
import OmsProfile from "./pages/OmsProfile";
import { isMainEvergreenersHost, isOmsSubdomainHost } from "./lib/omsSubdomain";
import OmsSeason from "./pages/OmsSeason";
import ScrollToTop from "./components/ScrollToTop";
import ProtectedRoute from "./components/ProtectedRoute";
import { PWAInstallPrompt } from "./components/PWAInstallPrompt";

import { useEffect } from "react";
import { getApiUrl } from "@/lib/api-config";
import { usePrefetchAppData } from "@/hooks/usePrefetchAppData";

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
  const { data: session } = useSession();

  useEffect(() => {
    console.log(`[FRONTEND ROUTING] Current URL: ${window.location.href}`);
    console.log(`[FRONTEND ROUTING] Pathname: ${window.location.pathname}`);
  }, []);

  // Prefetch all app data immediately when user logs in
  usePrefetchAppData(session?.session?.token);


  // Background sync effect - runs silently after login without blocking UI
  useEffect(() => {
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
  }, [session?.session?.token]);

function OmsMainDomainRedirect({ subPath }: { subPath: string }) {
  if (isMainEvergreenersHost() && typeof window !== "undefined") {
    window.location.replace(`https://oms.evergreeners.dev${subPath}${window.location.search}`);
  }
  return null;
}

  if (isOmsSubdomainHost()) {
    return (
      <BrowserRouter>
        <ScrollToTop />
        <Routes>
          <Route path="/" element={<OmsSeason />} />
          <Route path="/season" element={<OmsSeason />} />
          <Route path="/rewards" element={<OmsRewards />} />
          <Route path="/help" element={<OmsLanding />} />
          <Route path="/invite" element={<OmsInvite />} />
          <Route path="/profile" element={<OmsProfile />} />
          <Route path="/admin" element={<OmsAdmin />} />
          <Route path="/oms" element={<Navigate to="/" replace />} />
          <Route path="/oms/season" element={<Navigate to="/season" replace />} />
          <Route path="/oms/rewards" element={<Navigate to="/rewards" replace />} />
          <Route path="/oms/help" element={<Navigate to="/help" replace />} />
          <Route path="/oms/invite" element={<Navigate to="/invite" replace />} />
          <Route path="/oms/profile" element={<Navigate to="/profile" replace />} />
          <Route path="/oms/admin" element={<Navigate to="/admin" replace />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    );
  }

  return (
    <BrowserRouter>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={session ? <Navigate to="/dashboard" replace /> : <Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/community" element={<Community />} />
        <Route
          path="/oms"
          element={isMainEvergreenersHost() ? <OmsMainDomainRedirect subPath="/" /> : <OmsSeason />}
        />
        <Route
          path="/oms/season"
          element={isMainEvergreenersHost() ? <OmsMainDomainRedirect subPath="/season" /> : <OmsSeason />}
        />
        <Route
          path="/oms/rewards"
          element={isMainEvergreenersHost() ? <OmsMainDomainRedirect subPath="/rewards" /> : <OmsRewards />}
        />
        <Route
          path="/oms/help"
          element={isMainEvergreenersHost() ? <OmsMainDomainRedirect subPath="/help" /> : <OmsLanding />}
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
    </BrowserRouter>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <PWAInstallPrompt />
      <AppContents />
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
