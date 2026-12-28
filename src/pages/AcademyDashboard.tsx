import { AcademyHeader } from "@/components/AcademyHeader";
import { FloatingNav } from "@/components/FloatingNav";
import { Section } from "@/components/Section";
import { GraduationCap, BookOpen, Terminal, CheckCircle, ExternalLink, GitPullRequest, Trophy, MessageSquare, Disc, Award, ArrowRight, Loader2, Maximize2, Lock, ShieldCheck } from "lucide-react";
import { useState, useEffect } from "react";
import { useNavigate, Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/lib/auth-client";
import { getApiUrl } from "@/lib/api-config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { toast } from "sonner";
import { ACADEMY_LAUNCH_DATE_LABEL } from "@/lib/academy-launch";

interface Lesson {
  id: string;
  title: string;
  duration: string;
  description: string;
  content: string;
  lab: string;
}

interface Week {
  number: number;
  title: string;
  lessons: Lesson[];
}


export default function AcademyDashboard() {
  const { data: session } = useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [activeLesson, setActiveLesson] = useState<Lesson | null>(null);
  const [completedLessons, setCompletedLessons] = useState<Set<string>>(new Set());

  // Capstone PR verification state
  const [prUrl, setPrUrl] = useState("");
  const [isVerifyingPr, setIsVerifyingPr] = useState(false);

  // Fetch curriculum from the database, falling back to the bundled syllabus
  const { data: lessonsData } = useQuery<{ success: boolean; weeks: Week[] }>({
    queryKey: ['academyLessons'],
    queryFn: async () => {
      const res = await fetch(getApiUrl('/api/academy/lessons'), {
        credentials: "include",
        headers: {
          ...(session?.session?.token ? { Authorization: `Bearer ${session.session.token}` } : {})
        }
      });
      if (!res.ok) throw new Error("Failed to fetch lessons");
      return res.json();
    },
    enabled: !!session,
    staleTime: 5 * 60 * 1000,
  });

  const curriculum: Week[] = lessonsData?.weeks ?? [];

  // Fetch academy status
  const { data: statusData, isLoading: isLoadingStatus } = useQuery({
    queryKey: ['academyStatus'],
    queryFn: async () => {
      const res = await fetch(getApiUrl('/api/academy/status'), {
        credentials: "include",
        headers: {
          ...(session?.session?.token ? { Authorization: `Bearer ${session.session.token}` } : {})
        }
      });
      if (!res.ok) throw new Error("Failed to fetch status");
      return res.json();
    },
    enabled: !!session,
  });

  // Fetch server-backed lesson progress
  const { data: progressData } = useQuery({
    queryKey: ['academyProgress', session?.user?.id],
    queryFn: async () => {
      const res = await fetch(getApiUrl('/api/academy/progress'), {
        credentials: "include",
        headers: {
          ...(session?.session?.token ? { Authorization: `Bearer ${session.session.token}` } : {})
        }
      });
      if (!res.ok) throw new Error("Failed to fetch progress");
      return res.json();
    },
    enabled: !!session,
  });

  // Load completed lessons from server, falling back to legacy localStorage
  useEffect(() => {
    if (progressData?.completed?.length) {
      setCompletedLessons(new Set(progressData.completed));
    } else if (session?.user?.id) {
      const saved = localStorage.getItem(`academy_completed_${session.user.id}`);
      if (saved) {
        setCompletedLessons(new Set(JSON.parse(saved)));
      }
    }
  }, [progressData, session?.user?.id]);

  const isAdmin = (session?.user as any)?.role === 'admin' || statusData?.isAdmin;
  const academyOpen = Boolean(statusData?.isLaunchOpen);

  // Protect route
  useEffect(() => {
    if (!isLoadingStatus && statusData) {
      if (!academyOpen && !isAdmin) {
        toast.warning(`Evergreen Academy opens on ${ACADEMY_LAUNCH_DATE_LABEL}.`);
        navigate("/academy");
      } else if (statusData.status === 'none' && !isAdmin) {
        toast.warning("You must enroll to access the student portal.");
        navigate("/academy");
      }
    }
  }, [statusData, isLoadingStatus, isAdmin, academyOpen, navigate]);

  const handleMarkComplete = async (lessonId: string, forceState?: boolean) => {
    if (isLessonLocked(lessonId)) return;

    const completed = new Set(completedLessons);
    const targetState = forceState !== undefined ? forceState : !completed.has(lessonId);

    if (targetState) {
      completed.add(lessonId);
    } else {
      completed.delete(lessonId);
    }

    setCompletedLessons(completed);
    if (session?.user?.id) {
      localStorage.setItem(`academy_completed_${session.user.id}`, JSON.stringify(Array.from(completed)));
    }

    try {
      const res = await fetch(getApiUrl('/api/academy/lessons/complete'), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(session?.session?.token ? { Authorization: `Bearer ${session.session.token}` } : {})
        },
        body: JSON.stringify({ lessonId, completed: targetState }),
        credentials: "include"
      });
      if (!res.ok) throw new Error("Failed to sync");
      queryClient.invalidateQueries({ queryKey: ['academyProgress'] });
    } catch {
      // Keep local state; server sync will retry on next change
    }

    if (targetState) {
      toast.success("Lesson marked complete!", {
        description: `Great job on finishing lesson ${lessonId}.`
      });
    }
  };

  const handleVerifyPr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prUrl.trim()) return;

    setIsVerifyingPr(true);
    toast.info("Connecting to GitHub to verify pull request...");

    try {
      const res = await fetch(getApiUrl('/api/academy/submit-pr'), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(session?.session?.token ? { Authorization: `Bearer ${session.session.token}` } : {})
        },
        body: JSON.stringify({ prUrl }),
        credentials: "include"
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || "Failed to verify pull request");
      }

      const data = await res.json();
      toast.success("PR Verified! Congratulations!", {
        description: "You have graduated from Evergreeners Academy!"
      });
      queryClient.invalidateQueries({ queryKey: ['academyStatus'] });
      // Redirect to verification view
      navigate(`/academy/verify/${data.certId}`);
    } catch (e: any) {
      toast.error(e.message || "Could not verify PR. Ensure it is merged and external.");
    } finally {
      setIsVerifyingPr(false);
    }
  };

  // Calculations
  const allLessons = curriculum.flatMap(w => w.lessons);
  const totalLessons = allLessons.length;
  const completionPercentage = Math.round((completedLessons.size / totalLessons) * 100);
  const labUrl = activeLesson?.lab
    ? (activeLesson.lab.startsWith("http://") || activeLesson.lab.startsWith("https://")
        ? activeLesson.lab
        : (import.meta.env.VITE_LGB_URL
            ? `${import.meta.env.VITE_LGB_URL}/?NODEMO&level=${encodeURIComponent(activeLesson.lab)}`
            : `https://learngitbranching.js.org/?NODEMO&level=${encodeURIComponent(activeLesson.lab)}`))
    : "";

  // Set the first lesson as active once the curriculum is available
  useEffect(() => {
    if (!activeLesson && allLessons.length > 0) {
      setActiveLesson(allLessons[0]);
    }
  }, [allLessons.length, activeLesson]);

  if (isLoadingStatus || !statusData || (statusData.status === 'none' && !isAdmin) || !activeLesson) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
        <span className="text-sm text-muted-foreground mt-2">
          {statusData?.status === 'none' && !isAdmin ? "Checking enrollment status..." : "Loading your lesson..."}
        </span>
      </div>
    );
  }

  const isGraduated = statusData.status === 'graduated';

  // Daily lesson unlock — one new module per day since enrollment (Admins get all lessons unlocked)
  const daysSinceJoin = statusData.joinedAt
    ? Math.max(0, Math.floor((Date.now() - new Date(statusData.joinedAt).getTime()) / 86400000))
    : 0;
  const unlockedCount = (isGraduated || isAdmin) ? totalLessons : Math.max(1, Math.min(totalLessons, daysSinceJoin + 1));
  const isLessonLocked = (lessonId: string) => {
    if (isGraduated || isAdmin) return false;
    const idx = allLessons.findIndex(l => l.id === lessonId);
    return idx === -1 || idx >= unlockedCount;
  };

  return (
    <div className="min-h-screen bg-background overflow-x-hidden custom-scrollbar relative">
      <style>{`
        .cyber-background {
          position: absolute;
          inset: 0;
          width: 100%;
          height: 100%;
          background-color: #050505;
          background-image:
            radial-gradient(circle at center, transparent 30%, #000 90%),
            linear-gradient(rgba(74, 222, 128, 0.07) 1px, transparent 1px),
            linear-gradient(90deg, rgba(74, 222, 128, 0.07) 1px, transparent 1px),
            linear-gradient(rgba(255, 255, 255, 0.03) 1px, transparent 1px),
            linear-gradient(90deg, rgba(255, 255, 255, 0.03) 1px, transparent 1px);
          background-size:
            100% 100%,
            60px 60px,
            60px 60px,
            20px 20px,
            20px 20px;
          animation: cyber-move 20s linear infinite;
          z-index: 0;
          pointer-events: none;
        }

        @keyframes cyber-move {
          0%   { background-position: 0 0, 0 0, 0 0, 0 0, 0 0; }
          100% { background-position: 0 0, 60px 60px, 60px 60px, 40px 40px, 40px 40px; }
        }
      `}</style>

      <div className="cyber-background" />
      <AcademyHeader />

      <main className="w-full max-w-[1600px] mx-auto px-4 md:px-8 pt-24 pb-32 md:pb-12 space-y-8 relative z-10">
        
        {isAdmin && !academyOpen && (
          <div className="w-full p-4 rounded-xl border border-amber-500/40 bg-amber-500/10 backdrop-blur-md flex flex-col sm:flex-row items-center justify-between gap-3 text-amber-300 text-sm shadow-lg shadow-amber-500/5">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-amber-400 shrink-0" />
              <div>
                <span className="font-bold text-amber-200">Admin Preview Mode:</span> You are viewing the Student Portal pre-launch (Public launch date: {ACADEMY_LAUNCH_DATE_LABEL}).
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                to="/academy"
                className="px-3 py-1.5 rounded-lg bg-secondary text-secondary-foreground text-xs font-semibold hover:bg-secondary/80 transition-colors"
              >
                Academy Page
              </Link>
              <Link
                to="/admin"
                className="px-3 py-1.5 rounded-lg bg-amber-500 text-black text-xs font-bold hover:bg-amber-400 transition-colors"
              >
                Admin Dashboard
              </Link>
            </div>
          </div>
        )}

        {/* Top Header Card */}
        <div className="rounded-xl border border-primary/20 bg-primary/5 p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1 text-primary text-xs font-bold uppercase tracking-wider">
              <GraduationCap className="w-4 h-4" /> Cohort Portal
            </div>
            <h2 className="text-2xl font-bold">Welcome back, {statusData?.name || (session?.user as any)?.name || "Student"}!</h2>
            <p className="text-xs text-muted-foreground">
              Tier: <strong className="text-primary capitalize">{isAdmin && statusData?.status === 'none' ? 'Admin Preview' : statusData?.status}</strong> • Pod: 
              <a href="https://discord.gg/evergreeners" target="_blank" rel="noopener noreferrer" className="ml-1 text-primary hover:underline inline-flex items-center gap-0.5">
                <Disc className="w-3.5 h-3.5" /> Pod-Delta (Discord) <ExternalLink className="w-2.5 h-2.5" />
              </a>
              <Link to="/academy/leaderboard" className="ml-3 text-primary hover:underline inline-flex items-center gap-1">
                <Trophy className="w-3.5 h-3.5" /> Cohort Leaderboard
              </Link>
            </p>
          </div>

          <div className="w-full md:max-w-xs space-y-2">
            <div className="flex justify-between text-xs font-medium">
              <span>Syllabus Progress</span>
              <span>{completedLessons.size} / {totalLessons} Lessons ({completionPercentage}%)</span>
            </div>
            <Progress value={completionPercentage} className="h-2.5" />
            {!isGraduated && unlockedCount < totalLessons && (
              <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                <Lock className="w-3 h-3" /> {unlockedCount} of {totalLessons} unlocked — a new lesson unlocks daily.
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          {/* Left Sidebar Curriculum Selector */}
          <div className="lg:col-span-4 space-y-6">
            <h3 className="text-lg font-bold flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-primary" /> Curriculum Modules
            </h3>
            
            <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-2 custom-scrollbar">
              {curriculum.map((week) => (
                <div key={week.number} className="space-y-2">
                  <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider px-2">
                    Week {week.number} — {week.title}
                  </div>
                  
                  <div className="space-y-1">
                    {week.lessons.map((lesson) => {
                      const isActive = activeLesson.id === lesson.id;
                      const isComplete = completedLessons.has(lesson.id);
                      const locked = isLessonLocked(lesson.id);
                      const nextUnlock = !locked ? false : unlockedCount === allLessons.findIndex(l => l.id === lesson.id);
                      return (
                        <button
                          key={lesson.id}
                          disabled={locked}
                          onClick={() => setActiveLesson(lesson)}
                          className={`w-full text-left p-3 rounded-lg text-xs font-medium border transition-all flex items-center justify-between gap-3 ${
                            locked
                              ? "opacity-45 cursor-not-allowed bg-secondary/10 border-transparent text-muted-foreground"
                              : isActive
                              ? "bg-primary/10 border-primary/40 text-foreground"
                              : "bg-secondary/20 border-transparent text-muted-foreground hover:bg-secondary/40 hover:text-foreground"
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {locked ? (
                              <Lock className="w-4 h-4 text-muted-foreground shrink-0" />
                            ) : isComplete ? (
                              <CheckCircle className="w-4 h-4 text-primary shrink-0" />
                            ) : (
                              <Terminal className="w-4 h-4 text-muted-foreground shrink-0" />
                            )}
                            <span className="truncate">{lesson.id} {lesson.title}</span>
                          </div>
                          <span className="text-[10px] shrink-0 font-mono text-muted-foreground">
                            {locked ? (nextUnlock ? "Unlocks next" : "Locked") : lesson.duration}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Capstone PR Card */}
            <Card className="border-primary/30 bg-primary/5">
              <CardHeader className="p-4">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Trophy className="w-4 h-4 text-primary" /> Capstone Graduation
                </CardTitle>
                <CardDescription className="text-xs">
                  Merge one real PR to an external repo to unlock graduation & badge.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4 pt-0 space-y-4">
                {isGraduated ? (
                  <div className="space-y-3">
                    <div className="p-2.5 rounded-lg border border-primary/20 bg-primary/10 flex items-center gap-2 text-xs font-semibold text-primary">
                      <Award className="w-4 h-4" /> You are Graduated!
                    </div>
                    <Button 
                      className="w-full text-xs gap-1"
                      onClick={() => navigate(`/academy/verify/${statusData.certId}`)}
                    >
                      View Certificate <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                ) : (
                  <form onSubmit={handleVerifyPr} className="space-y-3">
                    <Input 
                      placeholder="https://github.com/owner/repo/pull/1" 
                      value={prUrl}
                      onChange={(e) => setPrUrl(e.target.value)}
                      className="h-9 text-xs"
                      required
                    />
                    <Button type="submit" size="sm" className="w-full text-xs font-bold gap-2" disabled={isVerifyingPr}>
                      {isVerifyingPr ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Verifying PR...
                        </>
                      ) : (
                        <>
                          <GitPullRequest className="w-3.5 h-3.5" /> Submit & Graduate
                        </>
                      )}
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right Main Content Lesson Player */}
          <div className="lg:col-span-8 space-y-6">
            
            {/* Interactive Git Lab */}
            <div className="rounded-xl border border-primary/20 bg-black overflow-hidden shadow-2xl">
              <div className="flex items-center justify-between gap-3 px-4 py-2.5 bg-zinc-900/60 border-b border-border">
                <div className="flex items-center gap-2 text-xs text-muted-foreground min-w-0">
                  <Terminal className="w-4 h-4 text-primary shrink-0" />
                  <span className="font-mono truncate">Lab {activeLesson.id} · {activeLesson.title}</span>
                </div>
                <a
                  href={labUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:text-[#5aff94] transition-colors shrink-0"
                >
                  <Maximize2 className="w-3.5 h-3.5" /> Fullscreen
                </a>
              </div>
              <iframe
                key={activeLesson.id}
                src={labUrl}
                title={`${activeLesson.id} — ${activeLesson.title}`}
                className="w-full aspect-video bg-[#0b0b0b]"
                loading="lazy"
              />
            </div>

            {/* Lesson Text Content */}
            <Section title={`Module Notes — ${activeLesson.title}`}>
              <div className="prose prose-sm dark:prose-invert max-w-none 
                prose-h3:text-lg prose-h3:font-bold prose-h3:text-foreground prose-h3:mt-4 prose-h3:mb-2
                prose-p:text-muted-foreground prose-p:leading-relaxed prose-p:my-2
                prose-li:my-1 prose-li:text-muted-foreground
                prose-strong:text-foreground
                prose-code:text-primary prose-code:bg-primary/10 prose-code:px-1 prose-code:py-0.5 prose-code:rounded prose-code:text-xs">
                {/* Splitting content to render basic markdown structures */}
                {activeLesson.content.split('\n\n').map((block, i) => {
                  if (block.startsWith('###')) {
                    return <h3 key={i} className="text-lg font-bold text-foreground mt-4 mb-2">{block.replace('###', '').trim()}</h3>;
                  }
                  if (block.startsWith('-')) {
                    return (
                      <ul key={i} className="list-disc pl-5 my-2 text-muted-foreground space-y-1">
                        {block.split('\n').map((li, j) => (
                          <li key={j}>{li.replace('-', '').trim()}</li>
                        ))}
                      </ul>
                    );
                  }
                  return <p key={i} className="text-muted-foreground leading-relaxed my-2">{block}</p>;
                })}
              </div>

              {/* Mark Complete Checkbox */}
              <div className="mt-8 pt-6 border-t border-border flex items-center justify-between gap-4">
                <div>
                  <h4 className="font-bold text-sm">Completed this lesson?</h4>
                  <p className="text-xs text-muted-foreground">Mark it finished to track your cohort stats.</p>
                </div>
                <Button
                  variant={completedLessons.has(activeLesson.id) ? "outline" : "default"}
                  className="font-semibold"
                  onClick={() => handleMarkComplete(activeLesson.id)}
                >
                  {completedLessons.has(activeLesson.id) ? "Mark Incomplete" : "Mark as Complete ✓"}
                </Button>
              </div>
            </Section>

          </div>

        </div>

      </main>

      <FloatingNav />
    </div>
  );
}
