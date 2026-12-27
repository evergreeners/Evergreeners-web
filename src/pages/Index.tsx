
import { Header } from "@/components/Header";
import { FloatingNav } from "@/components/FloatingNav";
import { StreakDisplay } from "@/components/StreakDisplay";
import { TodayStatus } from "@/components/TodayStatus";
import { WeeklyChart } from "@/components/WeeklyChart";
import ContributionSkyline from "@/components/ui/contribution-skyline";
import { GoalProgress } from "@/components/GoalProgress";
import { InsightCard } from "@/components/InsightCard";
import { StatItem } from "@/components/StatItem";
import { Section } from "@/components/Section";
import { EyeSection } from "@/components/EyeSection";
import { WatchlistSuggestions } from "@/components/WatchlistSuggestions";
import { OrgInviteBanner } from "@/components/OrgInviteBanner";
import { useEffect, useState, useMemo } from "react";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/lib/auth-client";
import { getApiUrl } from "@/lib/api-config";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Plus, Eye, ArrowRight } from "lucide-react";
import { Logo } from "@/components/Logo";
import { useWrappedStatus } from "@/lib/wrapped/use-wrapped-status";

interface Goal {
  id: number;
  title: string;
  type: string;
  current: number;
  target: number;
  completed: boolean;
  dueDate?: string;
}

export default function Index() {
  const { data: session } = useSession();
  const wrappedStatus = useWrappedStatus();
  const sessionUser = session?.user as any;
  const authToken = (session?.session as any)?.token;

  // Use React Query for caching and instant data on navigation
  const { data: profile } = useQuery({
    queryKey: ['userProfile', 'me'],
    queryFn: async () => {
      const url = getApiUrl('/api/user/profile');
      const res = await fetch(url, { 
        credentials: "include",
        headers: {
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {})
        }
      });
      if (!res.ok) throw new Error("Failed to fetch fresh profile");
      const data = await res.json();
      return data.user;
    },
    staleTime: 60 * 1000, // 1 minute
    gcTime: 10 * 60 * 1000,
    refetchOnMount: true, // Always verify profile on mount
    enabled: !!session, // Fetch as soon as we have a session
  });

  const { data: goals = [], isLoading: isLoadingGoals } = useQuery<Goal[]>({
    queryKey: ['goals', sessionUser?.id],
    queryFn: async () => {
      const res = await fetch(getApiUrl("/api/goals"), {
        credentials: "include",
        headers: {
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {})
        }
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.goals || [];
    },
    enabled: !!sessionUser?.id,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  });

  const [watchlistRefreshTrigger, setWatchlistRefreshTrigger] = useState(0);

  // Handle welcome toasts
  useEffect(() => {
    if (localStorage.getItem("login_success") === "true") {
      toast.success("Welcome back!", {
        description: "Let's keep that streak alive.",
      });
      localStorage.removeItem("login_success");
    } else if (localStorage.getItem("signup_success") === "true") {
      toast.success("Welcome to Evergreeners!", {
        description: "Your journey starts now.",
      });
      localStorage.removeItem("signup_success");
    }
  }, []);

  // Parse contribution data for weekly chart
  const weeklyChartData = useMemo(() => {
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const now = new Date();
    const todayDay = now.getDay(); // 0 = Sun
    const contribs = Array.isArray(profile?.contributionData) ? profile.contributionData : [];

    // Map each item's date YYYY-MM-DD -> contributionCount for fast exact lookup
    const dateMap = new Map<string, number>();
    for (const item of contribs) {
      if (item && item.date) {
        const key = item.date.slice(0, 10);
        dateMap.set(key, item.contributionCount || 0);
      }
    }

    // We want last 7 days ending today (index 0 = 6 days ago, index 6 = today)
    const result = [];
    for (let i = 6; i >= 0; i--) {
      const d = (todayDay - i + 7) % 7;
      const targetDate = new Date(now.getTime() - i * 86400000);
      const dateStr = targetDate.toISOString().split("T")[0];
      const isToday = i === 0;

      let count = dateMap.get(dateStr) ?? 0;
      // If today has commits recorded in todayCommits but not yet in calendar, use todayCommits
      if (isToday && count === 0 && (profile?.todayCommits || 0) > 0) {
        count = profile.todayCommits;
      }

      result.push({
        day: days[d],
        value: count,
        date: dateStr,
        fullDate: targetDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        dayNumber: targetDate.getDate(),
        isToday,
      });
    }
    return result;
  }, [profile?.contributionData, profile?.todayCommits]);

  const skylineData = useMemo(() => {
    const contribs = Array.isArray(profile?.contributionData) ? profile.contributionData : [];
    const todayStr = new Date().toISOString().slice(0, 10);
    let hasToday = false;
    const mapped = contribs
      .filter((item: any) => item && typeof item.date === "string")
      .map((item: any) => {
        const d = item.date.slice(0, 10);
        let count = Number(item.contributionCount ?? item.count ?? 0);
        if (d === todayStr) {
          hasToday = true;
          if (count === 0 && (profile?.todayCommits || 0) > 0) {
            count = profile.todayCommits;
          }
        }
        return { date: d, count };
      });
    if (!hasToday && (profile?.todayCommits || 0) > 0) {
      mapped.push({ date: todayStr, count: profile.todayCommits });
    }
    return mapped;
  }, [profile?.contributionData, profile?.todayCommits]);

  const calculatedWeeklyTotal = useMemo(() => {
    return weeklyChartData.reduce((sum, item) => sum + (item.value || 0), 0);
  }, [weeklyChartData]);

  const effectiveWeeklyCommits = useMemo(() => {
    if (profile?.weeklyCommits !== undefined && profile.weeklyCommits > 0) {
      return profile.weeklyCommits;
    }
    return calculatedWeeklyTotal;
  }, [profile?.weeklyCommits, calculatedWeeklyTotal]);

  const activeDaysCount = useMemo(() => {
    if (profile?.activeDays !== undefined && profile.activeDays > 0) {
      return profile.activeDays;
    }
    return weeklyChartData.filter((item) => (item.value || 0) > 0).length;
  }, [profile?.activeDays, weeklyChartData]);

  const currentGoal = goals.find(g => !g.completed);

  // Generate dynamic insights
  const insights = useMemo(() => {
    if (!profile) return [];

    const arr = [];
    if (profile.streak > 5) {
      arr.push(`You're on a ${profile.streak}-day streak! Consistency is key.`);
    }
    if (effectiveWeeklyCommits > 10) {
      arr.push(`You've made ${effectiveWeeklyCommits} commits this week. Great work!`);
    } else if (effectiveWeeklyCommits === 0) {
      arr.push("No commits this week yet. Ready to start?");
    }

    if (currentGoal) {
      const percent = Math.round((currentGoal.current / currentGoal.target) * 100);
      if (percent >= 50) {
        arr.push(`You're halfway through your '${currentGoal.title}' goal!`);
      }
    }

    // Fallback insight
    if (arr.length === 0) {
      arr.push("Connect GitHub to see personalized insights about your coding habits.");
      arr.push("Start a new goal to track your progress.");
    }

    return arr.slice(0, 2); // Return top 2
  }, [profile, currentGoal, effectiveWeeklyCommits]);

  const myAvatar = sessionUser?.image ||
    `https://ui-avatars.com/api/?name=${encodeURIComponent(sessionUser?.name || "You")}&background=random`;

  return (
    <div className="min-h-screen bg-background overflow-x-hidden custom-scrollbar">
      <Header />

      <main className="w-full max-w-[1600px] mx-auto px-4 md:px-8 pt-24 pb-32 md:pb-12 space-y-8">
        {/* Organization Invitation Banner for New/Existing Gardeners */}
        <OrgInviteBanner username={profile?.username || (sessionUser as { username?: string })?.username} />

        {/* Hero Streak Section */}
        <section className="animate-fade-in">
          <StreakDisplay current={profile?.streak || 0} longest={Math.max(profile?.streak || 0, profile?.longestStreak || 0)} />
        </section>

        <div className="flex flex-col md:grid md:grid-cols-3 gap-8 md:items-start">
          {/* Main Content Column - Charts & History */}
          <div className="md:col-span-2 space-y-8 order-2 md:order-1">
            {/* Weekly Activity Chart */}
            <Section
              title="This Week"
              className="animate-fade-up"
              style={{ animationDelay: "0.2s" }}
            >
              <WeeklyChart
                data={weeklyChartData}
                weeklyTotal={effectiveWeeklyCommits}
                activeDays={activeDaysCount}
              />
            </Section>

            {/* Contribution Grid */}
            <Section
              title="Activity History"
              className="animate-fade-up"
              style={{ animationDelay: "0.25s" }}
            >
              {!profile ? (
                <div className="h-[260px] w-full rounded-xl border border-white/10 bg-card/40 animate-pulse" />
              ) : (
                <ContributionSkyline
                  data={skylineData}
                  defaultView="3d"
                  palette="github"
                  unit="commit"
                  showStats={false}
                  footer={null}
                />
              )}
            </Section>

            {/* ── The Eye ────────────────────────────────── */}
            <Section className="animate-fade-up" style={{ animationDelay: "0.3s" }}>
              <div className="flex flex-col items-center sm:flex-row sm:items-center gap-3 mb-5 text-center sm:text-left">
                <div className="flex items-center justify-center w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 shrink-0">
                  <Eye className="w-5 h-5 text-primary animate-pulse-primary" />
                </div>
                <div>
                  <h3 className="font-bold text-lg leading-tight">The Eye</h3>
                  <p className="text-xs text-muted-foreground">Watch the competition. Get AI intel.</p>
                </div>
              </div>
              <EyeSection
                myWeekly={profile?.weeklyCommits || 0}
                myStreak={profile?.streak || 0}
                myTodayCommits={profile?.todayCommits || 0}
                myTotalCommits={profile?.totalCommits || 0}
                myTotalPRs={profile?.totalPullRequests || 0}
                myUsername={sessionUser?.username || sessionUser?.name || "you"}
                myAvatar={myAvatar}
                authToken={authToken}
                refreshTrigger={watchlistRefreshTrigger}
              />
            </Section>
          </div>

          {/* Sidebar Column - Stats & Goals */}
          <div className="space-y-8 md:sticky md:top-24 text-left order-1 md:order-2">
            {/* Today's Status */}
            <Section className="animate-fade-up" style={{ animationDelay: "0.1s" }}>
              <TodayStatus
                active={(profile?.todayCommits || 0) > 0}
                commits={profile?.todayCommits || 0}
                lastActivity="Recently"
              />
            </Section>

            {/* Stats Row */}
            <Section className="animate-fade-up" style={{ animationDelay: "0.15s" }}>
              <div className="grid grid-cols-3 gap-4">
                <StatItem
                  label="This Week"
                  value={effectiveWeeklyCommits}
                  subtext="commits"
                  className="items-center text-center md:items-start md:text-left"
                />
                <StatItem
                  label="Active Days"
                  value={`${activeDaysCount}/7`}
                  subtext="this week"
                  className="items-center text-center md:items-start md:text-left"
                />
                <StatItem
                  label="Repos"
                  value={profile?.totalProjects || 0}
                  subtext="touched"
                  className="items-center text-center md:items-start md:text-left"
                />
              </div>
            </Section>

            {/* Year Wrap teaser — hidden until admin enables or launches */}
            {wrappedStatus.canView && (
              <Section className="animate-fade-up" style={{ animationDelay: "0.18s" }}>
                <Link
                  to="/wrapped"
                  className="group relative block overflow-hidden rounded-2xl border border-primary/25 bg-primary/[0.06] p-4 transition-colors hover:bg-primary/[0.1]"
                >
                  <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-primary/20 blur-2xl" />
                  <div className="relative flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-primary/10">
                      <Logo className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-bold leading-tight text-foreground">
                          Evergreeners Wrapped
                        </p>
                        {!wrappedStatus.isLive && wrappedStatus.isAdmin && (
                          <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-amber-300">
                            Preview
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] leading-relaxed text-muted-foreground">
                        23 moments, your Garden and your GitHub.
                      </p>
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" />
                  </div>
                </Link>
              </Section>
            )}

            {/* Current Goal */}
            <Section
              title="Current Goal"
              className="animate-fade-up"
              style={{ animationDelay: "0.3s" }}
            >
              {currentGoal ? (
                <div onClick={() => window.location.href = '/goals'} className="cursor-pointer hover:opacity-80 transition-opacity">
                  <GoalProgress
                    title={currentGoal.title}
                    current={currentGoal.current}
                    target={currentGoal.target}
                  />
                  <p className="text-xs text-muted-foreground mt-2 text-right">View all goals &rarr;</p>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center p-6 text-center text-muted-foreground border border-dashed border-border rounded-xl">
                  <p className="mb-3 text-sm">No active goals</p>
                  <Link to="/goals">
                    <Button size="sm" variant="outline" className="gap-2">
                      <Plus className="w-4 h-4" /> Set a Goal
                    </Button>
                  </Link>
                </div>
              )}
            </Section>

            {/* Insights */}
            <Section
              title="Insights"
              className="animate-fade-up space-y-3"
              style={{ animationDelay: "0.35s" }}
            >
              {insights.map((text, i) => (
                <InsightCard key={i} text={text} type={i === 0 ? "trend" : "achievement"} />
              ))}
            </Section>

            {/* Watchlist Suggestions — desktop only (on mobile, shown in Manage sheet) */}
            <div className="hidden md:block">
              <Section
                title="Suggested to Watch"
                className="animate-fade-up"
                style={{ animationDelay: "0.4s" }}
              >
                <WatchlistSuggestions 
                  authToken={authToken} 
                  onAdded={() => setWatchlistRefreshTrigger(prev => prev + 1)}
                />
              </Section>
            </div>
          </div>
        </div>
      </main>

      <FloatingNav />
    </div>
  );
}
