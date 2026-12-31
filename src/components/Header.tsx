import { Settings, Menu, Home, BarChart3, Compass, Target, Trophy, LogOut, Wand2, ShieldCheck, GraduationCap } from "lucide-react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { getApiUrl } from "@/lib/api-config";
import { githubService } from "@/lib/githubService";
import { Logo } from "@/components/Logo";
import { NotificationCenter } from "@/components/NotificationCenter";
import { useState } from "react";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { cn, triggerHaptic } from "@/lib/utils";
import { signOut, useSession } from "@/lib/auth-client";
import { useBadges } from "@/hooks/useBadges";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const navItems = [
  { icon: Home, label: "Home", href: "/dashboard" },
  { icon: BarChart3, label: "Analytics", href: "/analytics" },
  { icon: Compass, label: "Quests", href: "/quests" },
  { icon: Target, label: "Goals", href: "/goals" },
  { icon: Trophy, label: "Ranks", href: "/leaderboard" },
  { icon: Wand2, label: "Generator", href: "/generator" },
];

export function Header() {
  const navigate = useNavigate();
  const location = useLocation();
  const currentPath = location.pathname;
  const { data: session } = useSession();
  const queryClient = useQueryClient();
  const loggedInUsername = (session?.user as any)?.username;
  const { badges } = useBadges(loggedInUsername ?? null);
  const isGoat = badges?.some((b) => b.id === 'the_goat' && b.earned);
  
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);

  const prefetchAnalytics = () => {
    const token = session?.session?.token;
    if (!token) return;
    queryClient.prefetchQuery({
      queryKey: ['userProfile', 'me'],
      queryFn: async () => {
        const res = await fetch(getApiUrl('/api/user/profile'), {
          credentials: "include",
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!res.ok) throw new Error('Failed to fetch profile');
        const data = await res.json();
        return data.user;
      },
      staleTime: 5 * 60 * 1000,
    });
    queryClient.prefetchQuery({
      queryKey: ['userRepos', token],
      queryFn: async () => {
        const repos = await githubService.getUserRepos(token);
        return Array.isArray(repos) ? repos : [];
      },
      staleTime: 5 * 60 * 1000,
    });
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-50 px-4 md:px-0">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Caveat:wght@600;700&display=swap');
        .font-handwritten {
          font-family: 'Caveat', cursive;
          font-weight: 700;
          transform: rotate(-2deg);
        }
      `}</style>
      <div className="glass-nav mt-4 rounded-2xl mx-auto max-w-5xl border border-primary/20 bg-primary/10">
        <div className="flex items-center justify-between py-3 px-4">
          <Link to={session?.user ? "/dashboard" : "/"} onClick={() => triggerHaptic()} className="flex items-center gap-2 group">
            {!session && (
              <div className="hidden md:flex items-center justify-center w-10 h-10 -ml-1">
                <Logo className="w-6 h-6" />
              </div>
            )}
            <span className="font-handwritten text-2xl text-primary hidden md:block">Evergreeners</span>
            <div className={cn(
              "md:hidden flex items-center justify-center w-9 h-9 rounded-xl transition-all duration-300 bg-transparent",
              currentPath === '/dashboard'
                ? "border border-primary text-primary scale-105"
                : "border border-transparent text-muted-foreground hover:text-foreground hover:bg-secondary"
            )}>
              <Home className="w-4 h-4" />
            </div>
          </Link>

          {/* Desktop Navigation (only when signed in) */}
          {session?.user && (
            <nav className="hidden md:flex items-center gap-1">
              {navItems.map((item) => {
                const isActive = currentPath === item.href;
                return (
                  <Link
                    key={item.label}
                    to={item.href}
                    onClick={() => triggerHaptic()}
                    onMouseEnter={() => {
                      if (item.href === "/analytics") prefetchAnalytics();
                    }}
                    onFocus={() => {
                      if (item.href === "/analytics") prefetchAnalytics();
                    }}
                    className={cn(
                      "flex items-center gap-2 px-4 py-2 rounded-xl transition-all duration-300 text-sm font-medium",
                      isActive
                        ? "border border-primary text-primary bg-transparent"
                        : "text-muted-foreground hover:text-foreground hover:bg-secondary border border-transparent"
                    )}
                  >
                    <item.icon className={cn("w-4 h-4", isActive && "text-primary")} />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          )}

          <div className="flex items-center gap-2">
            {session?.user ? (
              <>
                {/* Notifications */}
                <NotificationCenter />

                {/* Profile Dropdown */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <div className="relative ml-2 cursor-pointer">
                  <button
                    onClick={() => triggerHaptic()}
                    className={cn(
                      "w-8 h-8 rounded-full bg-secondary border overflow-hidden transition-colors focus:outline-none focus:ring-2 focus:ring-primary/50 block",
                      isGoat ? "border-yellow-500/50 shadow-[0_0_10px_rgba(234,179,8,0.4)]" : "border-primary hover:border-primary"
                    )}
                  >
                    <img
                      src={session?.user?.image || `https://ui-avatars.com/api/?name=${encodeURIComponent(session?.user?.name || "User")}&background=random`}
                      alt="User"
                      className="w-full h-full object-cover"
                    />
                  </button>
                  {isGoat && (
                    <div 
                      className="absolute -top-1 -right-1 w-[14px] h-[14px] bg-gradient-to-br from-yellow-300 via-amber-500 to-yellow-600 rounded-full flex items-center justify-center shadow-lg border border-background z-10 pointer-events-none animate-pulse-slow"
                    >
                      <span className="text-[7px]">🐐</span>
                    </div>
                  )}
                </div>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                sideOffset={16}
                className="w-48 p-0 bg-background/30 backdrop-blur-2xl border border-green-500/10 shadow-2xl mt-2 relative rounded-2xl"
              >
                {/* Arrow pointer to profile icon */}
                <div className="absolute -top-[18px] right-2 w-5 h-5 rotate-45 bg-black border-l-2 border-t-2 border-green-500/40 -z-10" />

                <div className="flex items-center justify-between p-3 border-b border-primary/5 bg-gradient-to-r from-primary/3 to-transparent backdrop-blur-sm relative rounded-t-2xl">
                  <h3 className="font-semibold text-sm">My Account</h3>
                </div>

                <div className="p-1.5 space-y-0.5 relative bg-transparent z-10">
                  <DropdownMenuItem
                    onClick={() => navigate('/profile')}
                    className="w-full p-2 cursor-pointer rounded-xl transition-all duration-200 hover:bg-primary/5 focus:bg-primary/5 focus:outline-none flex items-center gap-3"
                  >
                    <div className="w-8 h-8 rounded-full bg-secondary overflow-hidden border border-primary/20 shrink-0">
                      <img
                        src={session?.user?.image || `https://ui-avatars.com/api/?name=${encodeURIComponent(session?.user?.name || "User")}&background=random`}
                        alt="User"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <span className="font-medium text-sm">Profile</span>
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={() => navigate('/settings')}
                    className="w-full p-2 cursor-pointer rounded-xl transition-all duration-200 hover:bg-primary/5 focus:bg-primary/5 focus:outline-none flex items-center gap-3"
                  >
                    <div className="w-8 h-8 flex items-center justify-center shrink-0">
                      <Settings className="w-4 h-4 text-muted-foreground" />
                    </div>
                    <span className="font-medium text-sm">Settings</span>
                  </DropdownMenuItem>

                  <DropdownMenuItem
                    onClick={() => navigate('/academy')}
                    className="w-full p-2 cursor-pointer rounded-xl transition-all duration-200 hover:bg-primary/5 focus:bg-primary/5 focus:outline-none flex items-center gap-3"
                  >
                    <div className="w-8 h-8 flex items-center justify-center shrink-0">
                      <GraduationCap className="w-4 h-4 text-muted-foreground" />
                    </div>
                    <span className="font-medium text-sm">Academy</span>
                  </DropdownMenuItem>

                  {(session?.user as any)?.role === 'admin' && (
                    <DropdownMenuItem
                      onClick={() => navigate('/admin')}
                      className="w-full p-2 cursor-pointer rounded-xl transition-all duration-200 hover:bg-primary/5 focus:bg-primary/5 focus:outline-none flex items-center gap-3"
                    >
                      <div className="w-8 h-8 flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-4 h-4 text-primary" />
                      </div>
                      <span className="font-medium text-sm text-primary">Admin Panel</span>
                    </DropdownMenuItem>
                  )}
                </div>

                <div className="p-1.5 border-t border-primary/5 bg-gradient-to-r from-transparent to-primary/3 backdrop-blur-sm relative rounded-b-2xl z-10">
                  {/* Logout with Alert Dialog Trigger logic needs to be handled carefully inside Dropdown */}
                  {/* Since nesting Dialog trigger inside MenuItem can be tricky, we can use a state or handle it via a separate hidden trigger or just simpler confirm */}
                  {/* For better UX inside dropdown, standard logout is often direct or uses a state-driven dialog. 
                      Let's use the AlertDialog separately controlled by state? 
                      Actually, we can put the Trigger inside the Item with `asChild` but styling can be odd.
                      Let's just toggle a state or use the existing AlertDialog but separate from the dropdown trigger.
                  */}
                  <DropdownMenuItem
                    className="w-full p-2 cursor-pointer rounded-xl transition-all duration-200 hover:bg-destructive/10 focus:bg-destructive/10 text-destructive focus:text-destructive focus:outline-none flex items-center gap-3"
                    onSelect={(e) => {
                      e.preventDefault();
                      setLogoutDialogOpen(true);
                    }}
                  >
                    <div className="w-8 h-8 flex items-center justify-center shrink-0">
                      <LogOut className="w-4 h-4" />
                    </div>
                    <span className="font-medium text-sm">Log Out</span>
                  </DropdownMenuItem>
                </div>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Hidden Logout Alert Dialog (Controlled) */}
            <AlertDialog open={logoutDialogOpen} onOpenChange={setLogoutDialogOpen}>
              <AlertDialogContent className="bg-background border-border">
                <AlertDialogHeader>
                  <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                  <AlertDialogDescription>
                    You will be redirected to the landing page.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={async () => {
                      await signOut();
                      localStorage.setItem("logout_success", "true");
                      window.location.href = "/";
                    }}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  >
                    Log Out
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
              </>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-2 px-4 py-1.5 rounded-xl border border-primary/40 bg-primary/15 text-primary text-sm font-semibold hover:bg-primary/25 transition-colors"
              >
                Sign In
              </Link>
            )}

          </div>
        </div>
      </div>
    </header>
  );
}
