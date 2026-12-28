import { Header } from "@/components/Header";
import { FloatingNav } from "@/components/FloatingNav";
import { Section } from "@/components/Section";
import { ActivityGrid } from "@/components/ActivityGrid";
import {
  Github, MapPin, Calendar, Link as LinkIcon,
  Edit2, Share2, Check, Trophy, Flame, Target, GitCommit,
  Eye, EyeOff, ExternalLink, RefreshCw, Leaf, ArrowRight
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useState, useEffect } from "react";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerDescription } from "@/components/ui/drawer";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { ProfileEditForm } from "@/components/ProfileEditForm";
import { useIsMobile } from "@/hooks/use-mobile";
import { Button } from "@/components/ui/button";
import { useNavigate, useParams, Link } from "react-router-dom";
import { toast } from "sonner";
import { getApiUrl } from "@/lib/api-config";
import { safeHttpUrl } from "@/lib/url";
import NotFound from "./NotFound";
import { useSession, signIn, authClient } from "@/lib/auth-client";
import { Logo } from "@/components/Logo";
import { BadgeWall } from "@/components/badges/BadgeWall";
import { BadgeToast } from "@/components/badges/BadgeToast";
import { useBadges } from "@/hooks/useBadges";
import { Loader } from "@/components/ui/loader";
import { useQuery, useQueryClient } from "@tanstack/react-query";

// ─── Static data (legacy — now replaced by live badge system) ────────────────
// Kept only for reference; BadgeWall renders the real data below.

// ─── Public minimal header (for unauthenticated visitors) ────────────────────

function PublicHeader() {
  return (
    <header className="fixed top-0 left-0 right-0 z-50 px-4 md:px-0">
      <div className="glass-nav mt-4 rounded-2xl mx-auto max-w-5xl border border-primary/20 bg-primary/10">
        <div className="flex items-center justify-between py-3 px-4">
          <Link to="/" className="flex items-center gap-2">
            <Logo className="w-6 h-6" />
            <span className="font-semibold text-foreground hidden md:block">Evergreeners</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link to="/login">
              <Button variant="ghost" size="sm" className="text-sm">Log In</Button>
            </Link>
            <Link to="/signup">
              <Button size="sm" className="text-sm bg-primary text-primary-foreground hover:bg-primary/90">
                Sign Up Free
              </Button>
            </Link>
          </div>
        </div>
      </div>
    </header>
  );
}

export const RESERVED_USERNAMES = new Set([
  'dashboard', 'analytics', 'quests', 'goals', 'profile', 'settings',
  'leaderboard', 'generator', 'admin', 'academy', 'community', 'login',
  'signup', 'repo', 'learn-git-branching', 'api', 'null', 'undefined',
  'oms', 'rewards', 'merchandise', 'wrapped', 'w',
]);

// ─── Main component ───────────────────────────────────────────────────────────

export default function Profile() {
  const navigate = useNavigate();
  const { username: urlUsername } = useParams();
  const isReservedUsername = !!urlUsername && RESERVED_USERNAMES.has(urlUsername.toLowerCase());
  const { data: session, isPending: sessionLoading } = useSession();
  const isMobile = useIsMobile();

  // ── State ──────────────────────────────────────────────────────────────────
  const [isPublic, setIsPublic] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isGithubConnected, setIsGithubConnected] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [isPrivate, setIsPrivate] = useState(false);
  // New: tracks newly-awarded badges to show toast notifications
  const [pendingToasts, setPendingToasts] = useState<{ id: string; name: string; rarity: 'common' | 'rare' | 'epic' | 'legendary'; category: string }[]>([]);

  const [profile, setProfile] = useState({
    name: "Loading...",
    username: "...",
    bio: "",
    location: "",
    website: "",
    joinDate: "Joined recently",
    image: "",
    anonymousName: "",
    streak: 0,
    totalCommits: 0,
    todayCommits: 0,
    bestRank: null as number | null,
    contributionData: [] as any[]
  });

  const [editedProfile, setEditedProfile] = useState(profile);

  // ── Derived state ──────────────────────────────────────────────────────────
  // isOwnProfile: true when viewing /profile (no urlUsername) AND logged in,
  //               OR when the urlUsername matches the logged-in user's username.
  const isAuthenticated = !!session?.user && !sessionLoading;
  const loggedInUsername = (session?.user as any)?.username;
  const isOwnProfile = isAuthenticated && (
    !urlUsername || loggedInUsername === urlUsername
  );
  // Viewing someone else while logged in
  const isAuthenticatedGuest = isAuthenticated && !isOwnProfile;
  // Completely unauthenticated visitor
  const isUnauthenticatedGuest = !session?.user && !sessionLoading;

  // ── Badge data ───────────────────────────────────────────────────────────────
  // Fetch from /api/users/:username/badges once we know the profile username
  const badgeUsername = !isReservedUsername ? (urlUsername || (isOwnProfile ? loggedInUsername : null)) : null;
  const {
    badges: badgeData,
    earnedCount,
    totalCount,
    isLoading: badgesLoading,
    refetch: badgesRefetch
  } = useBadges(badgeUsername ?? null);

  const isGoat = badgeData.some(b => b.id === 'the_goat' && b.earned);

  const stats = [
    { label: "Current Streak", value: profile.streak?.toString() || "0", icon: Flame },
    { label: "Commits Today", value: (profile.todayCommits || 0).toString(), icon: GitCommit },
    { label: "Total Commits", value: (profile.totalCommits || 0).toLocaleString(), icon: Trophy },
    { label: "Best Rank", value: profile.bestRank ? `#${profile.bestRank}` : "—", icon: Target },
  ];

  // ── Data fetching ──────────────────────────────────────────────────────────

  // Use React Query for caching — hits the prefetch cache on /profile 
  const { data: qProfile, isLoading: qLoading, isFetching } = useQuery({
    queryKey: ['userProfile', urlUsername || 'me'],
    queryFn: async () => {
      const url = urlUsername
        ? getApiUrl(`/api/user/profile/${urlUsername}`)
        : getApiUrl("/api/user/profile");

      const res = await fetch(url, {
        credentials: "include",
        headers: {
          ...(session?.session?.token ? { Authorization: `Bearer ${session.session.token}` } : {})
        }
      });

      if (res.status === 404) { setNotFound(true); throw new Error("Not Found"); }
      if (res.status === 403) { setIsPrivate(true); throw new Error("Private"); }
      if (!res.ok) throw new Error("Fetch failed");

      const data = await res.json();
      return data.user;
    },
    // Use session user as initial data for own profile to render instantly
    // Set initialDataUpdatedAt: 0 so React Query knows this partial data is "stale"
    // and immediately fetches the full rich profile (like contribution arrays) in the background.
    initialData: isOwnProfile && !urlUsername && session?.user ? {
      ...session.user,
      contributionData: (session.user as any).contributionData || []
    } : undefined,
    initialDataUpdatedAt: 0,

    // Keep data fresh but allow prefetch to work
    staleTime: 5 * 60 * 1000,
    enabled: !sessionLoading && !isReservedUsername && (!!urlUsername || isOwnProfile),
  });

  // Sync React Query data to local state for compatibility with legacy handlers
  useEffect(() => {
    if (qProfile) {
      setProfile({
        name: qProfile.name || "Tree Planter",
        username: qProfile.username || "user",
        bio: qProfile.bio || "",
        location: qProfile.location || "",
        website: qProfile.website || "",
        joinDate: "Joined " + new Date(qProfile.createdAt || Date.now()).toLocaleDateString(),
        image: qProfile.image || "",
        anonymousName: qProfile.anonymousName || "",
        streak: qProfile.streak || 0,
        totalCommits: qProfile.totalCommits || 0,
        todayCommits: qProfile.todayCommits || 0,
        bestRank: qProfile.bestRank || null,
        contributionData: qProfile.contributionData || []
      });
      setEditedProfile(qProfile);
      setIsPublic(qProfile.isPublic !== false);
      setIsLoading(false);

      if (isOwnProfile && !urlUsername) {
        // Auth check connection status
        refreshConnection();
      } else if (urlUsername) {
        triggerPublicSync(urlUsername);
      }
    }
  }, [qProfile, urlUsername, isOwnProfile]);

  const refreshConnection = async () => {
    let githubConnected = !!qProfile?.isGithubConnected;
    try {
      const accounts = await authClient.listAccounts();
      if (accounts.data) {
        githubConnected = accounts.data.some((acc) => acc.providerId === "github");
      }
    } catch { /* sink */ }
    setIsGithubConnected(githubConnected);
    if (githubConnected) syncGithubData(true);
  };

  const triggerPublicSync = async (username: string) => {
    try {
      await fetch(getApiUrl(`/api/user/sync-github/${username}`), { method: "POST" });
      // Server responds immediately (fire-and-forget internally).
      // Wait a moment then re-fetch the profile so updated stats show.
      setTimeout(async () => {
        try {
          const res = await fetch(getApiUrl(`/api/user/profile/${username}`), { credentials: "include" });
          if (res.ok) {
            const { user } = await res.json();
            setProfile(prev => ({
              ...prev,
              streak: user.streak ?? prev.streak,
              totalCommits: user.totalCommits ?? prev.totalCommits,
              todayCommits: user.todayCommits ?? prev.todayCommits,
              bestRank: user.bestRank ?? prev.bestRank,
              contributionData: user.contributionData ?? prev.contributionData
            }));
          }
        } catch { /* silent — not critical */ }
      }, 3000);
    } catch { /* silent — sync is best-effort */ }
  };

  // ── Handlers ───────────────────────────────────────────────────────────────
  const syncGithubData = async (silent = false) => {
    try {
      if (!silent) toast.info("Syncing GitHub data...");
      const res = await fetch(getApiUrl("/api/user/sync-github"), {
        method: "POST",
        credentials: "include",
        headers: {
          ...(session?.session?.token ? { Authorization: `Bearer ${session.session.token}` } : {})
        }
      });
      if (res.ok) {
        const data = await res.json();
        setProfile(prev => ({
          ...prev,
          username: data.username || prev.username,
          streak: data.streak,
          totalCommits: data.totalCommits,
          todayCommits: data.todayCommits,
          bestRank: data.bestRank || prev.bestRank,
          contributionData: data.contributionData || []
        }));
        if (!silent) toast.success("GitHub data synced!");
        // Show badge toast notifications for newly earned badges
        if (data.newBadges?.length > 0) {
          setPendingToasts(prev => [...prev, ...data.newBadges]);
          badgesRefetch();
        }
      }
    } catch (e) {
      console.error("Sync failed", e);
    }
  };

  const publicUrl = `evergreeners.dev/${profile.username}`;

  const handleCopyLink = () => {
    navigator.clipboard.writeText(`https://${publicUrl}`);
    setCopied(true);
    toast.success("Profile link copied!");
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveProfile = async () => {
    setIsSaving(true);
    try {
      const res = await fetch(getApiUrl("/api/user/profile"), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ ...editedProfile, isPublic })
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.message || "Failed to update profile");
      }
      setProfile(prev => ({ ...prev, ...editedProfile }));
      setIsEditing(false);
      toast.success("Profile updated!");
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTogglePublic = async () => {
    const newStatus = !isPublic;
    setIsPublic(newStatus);
    try {
      const res = await fetch(getApiUrl("/api/user/profile"), {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ isPublic: newStatus })
      });
      const data = await res.json();
      if (data.anonymousName) {
        setProfile(prev => ({ ...prev, anonymousName: data.anonymousName }));
      }
      toast.success(newStatus ? "Profile is now public" : "Profile is now private");
    } catch {
      setIsPublic(!newStatus);
      toast.error("Failed to update visibility");
    }
  };

  const handleConnectGithub = async () => {
    try {
      await authClient.linkSocial({
        provider: "github",
        callbackURL: `${window.location.origin}/profile?gh=1`
      });
    } catch {
      try {
        await signIn.social({
          provider: "github",
          callbackURL: `${window.location.origin}/profile?gh=1`
        });
      } catch {
        toast.error("Failed to initiate GitHub connection");
      }
    }
  };

  // ── Early returns ──────────────────────────────────────────────────────────
  if (sessionLoading || (isLoading && !qProfile)) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4">
        <Loader />
      </div>
    );
  }

  if (notFound || isReservedUsername) return <NotFound />;

  if (isPrivate) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center p-4 gap-4">
        {isUnauthenticatedGuest ? <PublicHeader /> : <Header />}
        <EyeOff className="w-12 h-12 text-muted-foreground mt-20" />
        <h1 className="text-2xl font-bold">Private Profile</h1>
        <p className="text-muted-foreground text-center max-w-sm">
          This adventurer has chosen to keep their progress private.
        </p>
        <Button onClick={() => navigate(isAuthenticated ? "/dashboard" : "/")}>
          Go Home
        </Button>
      </div>
    );
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-background custom-scrollbar">

      {/* Header: show minimal public one for guests, full app header for logged-in */}
      {isUnauthenticatedGuest ? <PublicHeader /> : <Header />}

      <main className="container pt-32 pb-32 md:pb-12 space-y-8">

        {/* ── Profile Hero ──────────────────────────────────────────────────── */}
        <section className="animate-fade-in relative py-12">
          {/* Watermark Background Name */}
          <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 flex items-center justify-center pointer-events-none select-none overflow-hidden -z-10 opacity-[0.03] dark:opacity-[0.05]">
            <span className="text-[14vw] font-black uppercase tracking-tighter whitespace-nowrap">
              {profile.name}
            </span>
          </div>

          {/* Action Buttons - Restored to top right */}
          <div className="absolute top-0 right-0 flex items-center gap-2">
            {isOwnProfile && (
              <button
                className="p-2 rounded-xl border border-border hover:bg-secondary transition-colors"
                onClick={() => setIsEditing(true)}
                title="Edit profile"
              >
                <Edit2 className="w-4 h-4" />
              </button>
            )}
            <button
              className="p-2 rounded-xl border border-border hover:bg-secondary transition-colors"
              onClick={handleCopyLink}
              title="Copy profile link"
            >
              {copied ? <Check className="w-4 h-4 text-primary" /> : <Share2 className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex flex-col items-center text-center gap-6">

            {/* Avatar */}
            <div className="relative group">
              <div className={cn(
                "w-24 h-24 rounded-2xl bg-secondary border overflow-hidden transition-all duration-500",
                isGoat ? "border-yellow-500/50 shadow-[0_0_15px_rgba(234,179,8,0.3)]" : "border-border"
              )}>
                <img
                  src={profile.image || `https://ui-avatars.com/api/?name=${encodeURIComponent(profile.name)}&background=random`}
                  alt={profile.name}
                  className="w-full h-full object-cover"
                />
              </div>

              {/* The GOAT Seal */}
              {isGoat && (
                <div
                  className="absolute -top-3 -right-3 w-8 h-8 bg-gradient-to-br from-yellow-300 via-amber-500 to-yellow-600 rounded-full flex items-center justify-center shadow-lg border-2 border-background z-10 animate-pulse-slow"
                  title="The GOAT - Absolute Legend"
                >
                  <span className="text-sm shadow-black drop-shadow-md">🐐</span>
                </div>
              )}
            </div>

            {/* Info */}
            <div className="flex-1 w-full flex flex-col items-center">
              <div className="flex flex-col items-center justify-center gap-2">
                <div className="text-center">
                  <p className="text-lg font-medium text-muted-foreground tracking-wide">@{profile.username}</p>
                  {isOwnProfile && !isPublic && (
                    <p className="text-xs text-primary mt-1 font-semibold uppercase tracking-widest">
                      (Private • Playing as {profile.anonymousName || "..."})
                    </p>
                  )}
                </div>
              </div>

              {profile.bio && (
                <p className="text-base text-muted-foreground mt-4 max-w-lg text-center mx-auto">
                  {profile.bio}
                </p>
              )}

              <div className="flex flex-wrap justify-center gap-6 mt-6 text-sm text-muted-foreground">
                {profile.location && (
                  <span className="flex items-center gap-1.5">
                    <MapPin className="w-4 h-4" /> {profile.location}
                  </span>
                )}
                {safeHttpUrl(profile.website) && (
                  <a
                    href={safeHttpUrl(profile.website)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 hover:text-primary transition-colors"
                  >
                    <LinkIcon className="w-4 h-4" />
                    {safeHttpUrl(profile.website)!.replace("https://", "").replace("http://", "")}
                  </a>
                )}
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-4 h-4" /> {profile.joinDate}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* ── Stats Grid ────────────────────────────────────────────────────── */}
        <Section className="animate-fade-up" style={{ animationDelay: "0.1s" }}>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {stats.map((stat) => (
              <div
                key={stat.label}
                className="p-4 rounded-xl border border-border bg-secondary/30 text-center hover:bg-secondary/50 transition-all duration-300 relative group"
              >
                <stat.icon className="w-5 h-5 text-primary mx-auto mb-2" />
                <p className="text-2xl font-bold">{stat.value}</p>
                <p className="text-xs text-muted-foreground mt-1">{stat.label}</p>

                {/* Sync button — own profile only */}
                {isOwnProfile && (stat.label === "Total Commits" || stat.label === "Commits Today") && isGithubConnected && (
                  <button
                    onClick={(e) => { e.stopPropagation(); syncGithubData(); }}
                    className="absolute top-2 right-2 p-1 rounded-full hover:bg-background/50 opacity-0 group-hover:opacity-100 transition-opacity"
                    title="Refresh Data"
                  >
                    <RefreshCw className="w-3 h-3 text-muted-foreground" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </Section>

        {/* ── Visibility Toggle — OWN PROFILE ONLY ─────────────────────────── */}
        {isOwnProfile && (
          <Section className="animate-fade-up" style={{ animationDelay: "0.15s" }}>
            <div className="flex items-center justify-between p-4 rounded-xl border border-border bg-secondary/30">
              <div className="flex items-center gap-3">
                {isPublic
                  ? <Eye className="w-5 h-5 text-primary" />
                  : <EyeOff className="w-5 h-5 text-muted-foreground" />}
                <div>
                  <p className="font-medium">{isPublic ? "Public Profile" : "Private Profile"}</p>
                  <p className="text-sm text-muted-foreground">
                    {isPublic
                      ? "Others can see your progress"
                      : `You appear as "${profile.anonymousName || "..."}" on leaderboards`}
                  </p>
                </div>
              </div>
              <button
                onClick={handleTogglePublic}
                className={cn(
                  "w-12 h-6 rounded-full p-1 transition-colors duration-300",
                  isPublic ? "bg-primary" : "bg-secondary"
                )}
              >
                <div className={cn(
                  "w-4 h-4 rounded-full bg-white transition-transform duration-300",
                  isPublic ? "translate-x-6" : "translate-x-0"
                )} />
              </button>
            </div>
          </Section>
        )}

        {/* ── GitHub Connection — OWN PROFILE ONLY ─────────────────────────── */}
        {isOwnProfile && (
          <Section className="animate-fade-up" style={{ animationDelay: "0.2s" }}>
            <div className={`flex items-center justify-between p-4 rounded-xl border ${isGithubConnected ? "border-primary/30 bg-primary/10" : "border-zinc-800 bg-zinc-900/50"}`}>
              <div className="flex items-center gap-3">
                <Github className={`w-6 h-6 ${isGithubConnected ? "text-primary" : "text-zinc-400"}`} />
                <div>
                  <p className="font-medium">{isGithubConnected ? "GitHub Connected" : "Connect GitHub"}</p>
                  <p className="text-sm text-muted-foreground">
                    {isGithubConnected ? `@${profile.username}` : "Link your account to track contributions"}
                  </p>
                </div>
              </div>
              {isGithubConnected ? (
                <a
                  href={`https://github.com/${profile.username}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2 rounded-xl hover:bg-primary/20 transition-colors"
                  title="View GitHub Profile"
                >
                  <ExternalLink className="w-4 h-4 text-primary" />
                </a>
              ) : (
                <Button variant="outline" size="sm" onClick={handleConnectGithub}>Connect</Button>
              )}
            </div>
          </Section>
        )}

        {/* ── Activity Grid ─────────────────────────────────────────────────── */}
        <Section title="Recent Activity" className="animate-fade-up" style={{ animationDelay: "0.25s" }}>
          <ActivityGrid
            data={qProfile?.contributionData || profile.contributionData}
            loading={(qLoading || isFetching) && !qProfile}
            weeks={57}
          />
        </Section>

        {/* ── Badges ────────────────────────────────────────────────────────── */}
        <Section title="Badges" className="animate-fade-up" style={{ animationDelay: "0.3s" }}>
          {badgesLoading ? (
            <div className="flex items-center justify-center py-12">
              <div className="scale-75">
                <Loader />
              </div>
            </div>
          ) : (
            <BadgeWall
              badges={badgeData}
              earnedCount={earnedCount}
              totalCount={totalCount}
            />
          )}
        </Section>


        {/* ── Join CTA — UNAUTHENTICATED GUESTS ONLY ───────────────────────── */}
        {isUnauthenticatedGuest && (
          <div className="animate-fade-up rounded-2xl border border-primary/30 bg-primary/5 p-6 flex flex-col sm:flex-row items-center gap-4 text-center sm:text-left">
            <div className="w-12 h-12 rounded-full bg-primary/20 flex items-center justify-center shrink-0">
              <Leaf className="w-6 h-6 text-primary" />
            </div>
            <div className="flex-1">
              <h3 className="font-semibold text-lg">Track your own consistency</h3>
              <p className="text-sm text-muted-foreground mt-1">
                Join Evergreeners to build streaks, track commits, and climb the leaderboard — for free.
              </p>
            </div>
            <Link to="/signup">
              <Button className="shrink-0 gap-2">
                Get Started <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
          </div>
        )}

      </main>

      {/* Edit profile — own profile only */}
      {isOwnProfile && (
        isMobile ? (
          <Drawer open={isEditing} onOpenChange={setIsEditing}>
            <DrawerContent>
              <DrawerHeader className="text-left">
                <DrawerTitle>Edit Profile</DrawerTitle>
                <DrawerDescription>Update your public profile details.</DrawerDescription>
              </DrawerHeader>
              <div className="px-4 pb-4">
                <ProfileEditForm
                  editedProfile={editedProfile}
                  setEditedProfile={setEditedProfile}
                  handleSaveProfile={handleSaveProfile}
                  handleCopyLink={handleCopyLink}
                  copied={copied}
                  isSaving={isSaving}
                />
                <Button variant="outline" className="w-full mt-2" onClick={() => setIsEditing(false)}>
                  Cancel
                </Button>
              </div>
            </DrawerContent>
          </Drawer>
        ) : (
          <Sheet open={isEditing} onOpenChange={setIsEditing}>
            <SheetContent side="right" className="overflow-y-auto mb-16 sm:mb-0">
              <SheetHeader>
                <SheetTitle>Edit Profile</SheetTitle>
                <SheetDescription>Update your public profile details.</SheetDescription>
              </SheetHeader>
              <ProfileEditForm
                editedProfile={editedProfile}
                setEditedProfile={setEditedProfile}
                handleSaveProfile={handleSaveProfile}
                handleCopyLink={handleCopyLink}
                copied={copied}
                isSaving={isSaving}
              />
            </SheetContent>
          </Sheet>
        )
      )}

      {/* Floating nav — authenticated users only */}
      {isAuthenticated && <FloatingNav />}

      {/* Badge toast notifications for newly awarded badges */}
      <BadgeToast
        badges={pendingToasts}
        onDismiss={(id) => setPendingToasts(prev => prev.filter(b => b.id !== id))}
      />
    </div>
  );
}
