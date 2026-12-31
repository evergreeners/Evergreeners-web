import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
    ArrowRight,
    BookOpen,
    Calendar,
    Check,
    Compass,
    Fingerprint,
    Layers,
    MessageSquare,
    ShieldCheck,
    Swords,
    Users,
    X,
} from 'lucide-react';
import { toast } from 'sonner';
import { OmsNav } from '@/components/oms/OmsNav';
import { OmsLogo } from '@/components/oms/OmsLogo';
import { Button } from '@/components/ui/button';
import { CosmicButton } from '@/components/ui/cosmic-button';
import { useSession } from '@/lib/auth-client';
import {
    omsApi,
    type OmsMyInviteDto,
    type OmsPublicLeaderboardPayload,
    type OmsSeasonPayload,
} from '@/lib/omsApi';
import { setCachedOmsIdentity } from '@/lib/omsSessionCache';
import { getMainSiteUrl, getOmsRoutePath } from '@/lib/omsSubdomain';
import { cn } from '@/lib/utils';

const AREAS_OF_INQUIRY = [
    {
        title: 'Tech & Innovation',
        note: 'Engineering, AI, systems, and product craft',
    },
    {
        title: 'Business & Entrepreneurship',
        note: 'Markets, strategy, startups, and execution',
    },
    {
        title: 'Knowledge & Current Affairs',
        note: 'History, policy, economics, and world events',
    },
    {
        title: 'Psychology & Relationships',
        note: 'Behavior, communication, and human dynamics',
    },
    {
        title: 'Personal Development & Lifestyle',
        note: 'Habits, health, focus, and longevity',
    },
    {
        title: 'Culture & Creativity',
        note: 'Design, media, writing, and art',
    },
] as const;

const CIRCLE_CHARTER = [
    'Challenge the idea, never the person.',
    'Stay curious across disciplines.',
    'Never judge your own work.',
    'Teach what you study and master.',
    'The friendship always comes first.',
] as const;

const STARTED_SEASON_STATUSES = new Set(['drawn', 'active', 'completed']);

const STANDING_PILLARS = [
    {
        title: 'Head-to-Head Battles',
        description: 'Compete in peer-judged matches inside shared areas of focus.',
    },
    {
        title: 'Open Sessions',
        description: 'Teach the circle something you build, study, or practice.',
    },
    {
        title: 'Open Dialogues',
        description: 'Hold a candid conversation with a fellow member and share it with the society.',
    },
] as const;

export default function OmsLanding() {
    const { data: session, isPending } = useSession();
    const [seasonData, setSeasonData] = useState<OmsSeasonPayload | null>(null);
    const [publicLeaderboard, setPublicLeaderboard] =
        useState<OmsPublicLeaderboardPayload | null>(null);
    const [accessState, setAccessState] = useState<'loading' | 'member' | 'restricted' | 'guest'>(
        'loading'
    );
    const [pendingInvites, setPendingInvites] = useState<OmsMyInviteDto[]>([]);
    const [accepting, setAccepting] = useState(false);

    useEffect(() => {
        let cancelled = false;
        omsApi
            .getPublicLeaderboard()
            .then((payload) => {
                if (!cancelled) {
                    setPublicLeaderboard(payload);
                }
            })
            .catch(() => {
                // Keep fallback cleanly without surfacing errors on public preview
            });
        return () => {
            cancelled = true;
        };
    }, []);

    useEffect(() => {
        if (isPending) return;
        if (!session?.user) {
            setAccessState('guest');
            setSeasonData(null);
            return;
        }

        let cancelled = false;
        setAccessState('loading');
        omsApi
            .getSeason()
            .then((payload) => {
                if (cancelled) return;
                setSeasonData(payload);
                setAccessState('member');
                if (payload.currentUser) {
                    setCachedOmsIdentity({
                        xpBalance: payload.currentUser.xpBalance,
                        isAdmin: Boolean(
                            payload.currentUser.isOmsAdmin ||
                                payload.currentUser.role === 'admin'
                        ),
                    });
                }
            })
            .catch((err: unknown) => {
                if (cancelled) return;
                const status = (err as { status?: number })?.status;
                if (status === 403) {
                    setAccessState('restricted');
                    omsApi
                        .getMyInvites()
                        .then((res) => {
                            if (!cancelled) setPendingInvites(res.invites);
                        })
                        .catch(() => {});
                } else if (status === 401) {
                    setAccessState('guest');
                } else {
                    setAccessState('restricted');
                }
            });

        return () => {
            cancelled = true;
        };
    }, [session?.user, isPending]);

    const handleAcceptInvite = async (inviteId: number) => {
        setAccepting(true);
        try {
            await omsApi.acceptInvite({ inviteId });
            toast.success('Evergreeners account linked to OMS');
            const payload = await omsApi.getSeason();
            setSeasonData(payload);
            setPendingInvites([]);
            setAccessState('member');
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed to accept invite');
        } finally {
            setAccepting(false);
        }
    };

    const currentUser = seasonData?.currentUser ?? null;
    const isAdmin = Boolean(currentUser?.isOmsAdmin || currentUser?.role === 'admin');
    const seasonHref = getOmsRoutePath('/oms/season');
    const rewardsHref = getOmsRoutePath('/oms/rewards');
    const loginHref = `/login?redirect=${encodeURIComponent(seasonHref)}`;
    const primaryCtaHref = accessState === 'member' ? seasonHref : loginHref;
    const primaryCtaLabel =
        accessState === 'member' ? 'Open Season Hub' : 'Sign in with Evergreeners';

    const fallbackFromSession: OmsPublicLeaderboardPayload | null =
        seasonData?.activeSeason &&
        STARTED_SEASON_STATUSES.has(seasonData.activeSeason.status) &&
        seasonData.leaderboard.length > 0
            ? {
                  started: true,
                  season: {
                      id: seasonData.activeSeason.id,
                      number: seasonData.activeSeason.number,
                      name: seasonData.activeSeason.name,
                      status: seasonData.activeSeason.status,
                      memberCount: seasonData.leaderboard.length,
                      startsAt: seasonData.activeSeason.startsAt ?? null,
                      endsAt: seasonData.activeSeason.endsAt ?? null,
                  },
                  leaderboard: seasonData.leaderboard.map((row, idx) => ({
                      rank: idx + 1,
                      name: row.name,
                      username: row.username,
                      image: row.image,
                      points: row.totalXp,
                      seasonXp: row.seasonXp ?? row.totalXp,
                      wins: row.wins,
                      battlesCompleted: row.battlesCompleted,
                  })),
              }
            : null;

    const standings =
        publicLeaderboard?.started && publicLeaderboard.leaderboard.length > 0
            ? publicLeaderboard
            : fallbackFromSession ?? publicLeaderboard;

    const visibleStandings = standings?.started ? standings.leaderboard.slice(0, 10) : [];
    const standingsCtaLabel =
        accessState === 'member' ? 'Open Season Hub' : 'Sign in to compete';
    const fallbackCtaLabel =
        accessState === 'member' ? 'Open Season Hub' : 'Sign in with Evergreeners';

    return (
        <div className="min-h-screen bg-black text-foreground font-sans selection:bg-primary/30 overflow-x-hidden relative">
            {/* Soft ambient radial washes (matches smooth .glass-nav aesthetic) */}
            <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
                <div className="absolute -top-40 right-[-10%] h-[520px] w-[520px] rounded-full bg-primary/[0.08] blur-[140px]" />
                <div className="absolute top-[42%] -left-48 h-[480px] w-[480px] rounded-full bg-emerald-500/[0.05] blur-[160px]" />
                <div className="absolute bottom-[-120px] right-[18%] h-[420px] w-[420px] rounded-full bg-primary/[0.06] blur-[150px]" />
            </div>

            <div className="relative z-20">
                <div className="container mx-auto px-4 max-w-7xl pt-6">
                    <OmsNav xpBalance={currentUser?.xpBalance ?? null} isAdmin={isAdmin} />
                </div>

                <main className="pt-20 md:pt-28 pb-24 md:pb-0">
                    {/* --- Hero Section --- */}
                    <section className="container mx-auto px-4 max-w-7xl mb-28 lg:mb-36 relative">
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-20 items-center">
                            {/* Left Column */}
                            <div className="space-y-8 relative z-20">
                                <div className="flex items-center gap-4">
                                    <OmsLogo size="md" className="text-white" />
                                    <div className="h-8 w-px bg-white/15" aria-hidden="true" />
                                    <div className="space-y-0.5">
                                        <div className="text-xs font-mono uppercase tracking-[0.22em] text-primary">
                                            Open Minds Society
                                        </div>
                                        <div className="text-xs text-muted-foreground">
                                            An Evergreeners Circle
                                        </div>
                                    </div>
                                </div>

                                <h1 className="text-5xl md:text-7xl font-bold tracking-tighter leading-[1.08]">
                                    Open Minds.
                                    <span className="text-primary block">Sharper Craft.</span>
                                </h1>

                                <p className="text-xl text-muted-foreground/80 leading-relaxed max-w-xl">
                                    A private intellectual and craft society hosted under
                                    Evergreeners. We bring builders and thinkers together to
                                    challenge ideas, teach what we learn, and grow through honest
                                    conversation.
                                </p>

                                <div className="flex flex-col sm:flex-row sm:items-center gap-6">
                                    <Link to={primaryCtaHref}>
                                        <CosmicButton>{primaryCtaLabel}</CosmicButton>
                                    </Link>
                                    <a
                                        href={getMainSiteUrl('/')}
                                        className="flex items-center gap-2 text-muted-foreground hover:text-white transition-colors group text-sm font-medium"
                                    >
                                        About Evergreeners
                                        <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                                    </a>
                                </div>

                                {accessState === 'restricted' && pendingInvites.length > 0 && (
                                    <div className="glass-nav rounded-2xl border border-primary/25 bg-primary/[0.06] p-5 max-w-md space-y-3 shadow-xl shadow-black/40">
                                        <p className="text-sm text-white font-medium">
                                            You have a pending invitation to join Open Minds
                                            Society.
                                        </p>
                                        <Button
                                            disabled={accepting}
                                            onClick={() => handleAcceptInvite(pendingInvites[0].id)}
                                            className="font-semibold"
                                        >
                                            {accepting
                                                ? 'Linking account...'
                                                : 'Accept Invite & Enter'}
                                        </Button>
                                    </div>
                                )}
                            </div>

                            {/* Right Column: Circle Charter Card */}
                            <div className="relative z-10">
                                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[320px] h-[320px] bg-primary/15 blur-[100px] rounded-full opacity-45 pointer-events-none" />
                                <div className="glass-nav relative rounded-3xl border border-primary/20 bg-primary/[0.04] p-8 md:p-10 shadow-2xl shadow-black/50 overflow-hidden">
                                    <div className="relative z-10 space-y-6">
                                        <div className="space-y-1.5 pb-2">
                                            <div className="text-xs font-mono uppercase tracking-[0.2em] text-primary">
                                                Circle Charter
                                            </div>
                                            <h2 className="text-2xl font-bold text-white tracking-tight">
                                                Principles that guide every gathering
                                            </h2>
                                        </div>

                                        <ol className="space-y-3">
                                            {CIRCLE_CHARTER.map((rule, idx) => (
                                                <li
                                                    key={rule}
                                                    className="rounded-2xl bg-white/[0.03] border border-white/[0.06] px-4 py-3.5 flex items-start gap-4 text-base text-zinc-200 transition-colors hover:border-primary/25 hover:bg-primary/[0.04]"
                                                >
                                                    <span className="font-mono text-xs text-primary pt-1 shrink-0">
                                                        0{idx + 1}
                                                    </span>
                                                    <span>{rule}</span>
                                                </li>
                                            ))}
                                        </ol>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* --- Contrast Section ("Why the Society Exists") --- */}
                    <section className="relative overflow-hidden py-24">
                        <div className="container mx-auto px-4 max-w-7xl relative z-10">
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 lg:gap-24 items-center">
                                <div className="space-y-8">
                                    <h2 className="text-4xl md:text-5xl font-bold tracking-tight">
                                        Depth is the new <br />
                                        <span className="text-primary/50 line-through decoration-primary">
                                            noise
                                        </span>{' '}
                                        <span className="text-white">superpower.</span>
                                    </h2>
                                    <p className="text-xl text-muted-foreground leading-relaxed">
                                        Most online spaces reward speed and shallow takes. Open
                                        Minds Society is built for slow thinking, honest inquiry,
                                        and learning alongside people who push you to be sharper.
                                    </p>
                                    <ul className="space-y-4">
                                        <li className="flex items-center gap-3 text-lg">
                                            <X className="w-6 h-6 text-red-500/50 shrink-0" />
                                            <span className="text-muted-foreground line-through decoration-white/20">
                                                Noisy, surface-level group chats
                                            </span>
                                        </li>
                                        <li className="flex items-center gap-3 text-lg">
                                            <X className="w-6 h-6 text-red-500/50 shrink-0" />
                                            <span className="text-muted-foreground line-through decoration-white/20">
                                                Passive reading without accountability
                                            </span>
                                        </li>
                                        <li className="flex items-center gap-3 text-lg">
                                            <X className="w-6 h-6 text-red-500/50 shrink-0" />
                                            <span className="text-muted-foreground line-through decoration-white/20">
                                                Echo chambers where ideas go untested
                                            </span>
                                        </li>
                                        <li className="flex items-center gap-3 text-lg">
                                            <Check className="w-6 h-6 text-primary shrink-0" />
                                            <span className="text-white font-medium">
                                                Structured inquiry, peer teaching, and honest craft
                                            </span>
                                        </li>
                                    </ul>
                                </div>

                                <div className="space-y-4">
                                    <div className="text-xs font-mono uppercase tracking-[0.2em] text-primary">
                                        Six Areas of Inquiry
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                                        {AREAS_OF_INQUIRY.map((area) => (
                                            <div
                                                key={area.title}
                                                className="glass-nav rounded-2xl border border-white/10 bg-white/[0.03] px-5 py-4 transition-all duration-300 hover:border-primary/30 hover:bg-primary/[0.05] space-y-1.5"
                                            >
                                                <h3 className="text-base font-bold text-white">
                                                    {area.title}
                                                </h3>
                                                <p className="text-sm text-muted-foreground leading-relaxed">
                                                    {area.note}
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* --- Workflow Section ("What the Society Does") --- */}
                    <section className="py-24 lg:py-28 container mx-auto px-4 max-w-7xl relative">
                        <h2 className="text-center text-4xl font-bold mb-14 tracking-tight">
                            What the Society Does
                        </h2>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            <WorkflowStep
                                icon={<Swords />}
                                number={1}
                                title="Debate"
                                description="Test ideas head-to-head inside shared areas of craft with impartial peer feedback."
                            />
                            <WorkflowStep
                                icon={<BookOpen />}
                                number={2}
                                title="Teach"
                                description="Share what you build, study, or master directly with the rest of the circle."
                            />
                            <WorkflowStep
                                icon={<MessageSquare />}
                                number={3}
                                title="Converse"
                                description="Hold candid discussions and dialogues that deepen perspective and friendship."
                            />
                        </div>
                    </section>

                    {/* --- Season Standings / Between Seasons Section --- */}
                    <section className="py-16 container mx-auto px-4 max-w-7xl relative">
                        <div className="glass-nav rounded-3xl border border-primary/20 bg-primary/[0.04] p-6 sm:p-8 md:p-10 shadow-2xl shadow-black/50">
                            {standings?.started && visibleStandings.length > 0 ? (
                                <div className="space-y-8">
                                    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                                        <div className="space-y-2">
                                            <div className="text-xs font-mono uppercase tracking-[0.2em] text-primary">
                                                {standings.season?.status === 'completed'
                                                    ? 'Final Standings'
                                                    : 'Season Standings'}
                                            </div>
                                            <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-white">
                                                {standings.season?.name ?? 'Season Standings'}
                                            </h2>
                                            <p className="text-sm text-muted-foreground">
                                                {standings.leaderboard.length}{' '}
                                                {standings.leaderboard.length === 1
                                                    ? 'member'
                                                    : 'members'}{' '}
                                                on the board · Prizes run by final position (ties share the same prize)
                                                {standings.prizesFinalized === false
                                                    ? ' · Prizes yet to be finalized'
                                                    : ''}
                                            </p>
                                        </div>

                                        <Link
                                            to={primaryCtaHref}
                                            className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:text-white transition-colors group shrink-0"
                                        >
                                            {standingsCtaLabel}
                                            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                                        </Link>
                                    </div>

                                    <ol className="space-y-2.5">
                                        {visibleStandings.map((entry) => {
                                            const initials = entry.name
                                                .split(/\s+/)
                                                .filter(Boolean)
                                                .slice(0, 2)
                                                .map((part) => part[0]?.toUpperCase() ?? '')
                                                .join('');
                                            const rowTone =
                                                entry.rank === 1
                                                    ? 'border-primary/30 bg-primary/[0.08]'
                                                    : entry.rank <= 3
                                                      ? 'border-white/12 bg-white/[0.04]'
                                                      : 'border-white/[0.06] bg-white/[0.02] hover:border-primary/20 hover:bg-primary/[0.03]';
                                            return (
                                                <li
                                                    key={`${entry.rank}-${entry.username ?? entry.name}`}
                                                    className={cn(
                                                        'rounded-2xl border px-4 py-3.5 flex items-center justify-between gap-4 transition-colors',
                                                        rowTone
                                                    )}
                                                >
                                                    <div className="flex items-center gap-3.5 min-w-0">
                                                        <span
                                                            className={cn(
                                                                'font-mono text-sm w-12 shrink-0',
                                                                entry.rank <= 3
                                                                    ? 'text-primary font-semibold'
                                                                    : 'text-muted-foreground'
                                                            )}
                                                        >
                                                            {String(entry.rank).padStart(2, '0')}
                                                            {entry.tied ? ' =' : ''}
                                                        </span>
                                                        {entry.image ? (
                                                            <img
                                                                src={entry.image}
                                                                alt={entry.name}
                                                                className="h-9 w-9 rounded-full object-cover border border-primary/25 shrink-0"
                                                            />
                                                        ) : (
                                                            <div
                                                                aria-hidden="true"
                                                                className="h-9 w-9 rounded-full border border-primary/25 bg-primary/10 text-primary text-xs font-semibold flex items-center justify-center shrink-0"
                                                            >
                                                                {initials || 'OM'}
                                                            </div>
                                                        )}
                                                        <div className="min-w-0">
                                                            <div className="text-sm sm:text-base font-semibold text-white truncate">
                                                                {entry.name}
                                                            </div>
                                                            {entry.username && (
                                                                <div className="text-xs text-muted-foreground truncate">
                                                                    @{entry.username}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>

                                                    <div className="flex items-center gap-4 shrink-0">
                                                        {entry.prizeLabel && (
                                                            <span className="hidden md:block text-xs text-muted-foreground">
                                                                {entry.prizeLabel}
                                                            </span>
                                                        )}
                                                        {entry.battlesCompleted > 0 && (
                                                            <span className="hidden sm:block text-xs text-muted-foreground tabular-nums">
                                                                {entry.wins}{' '}
                                                                {entry.wins === 1 ? 'win' : 'wins'}
                                                            </span>
                                                        )}
                                                        <span className="text-sm sm:text-base font-semibold text-white tabular-nums">
                                                            {entry.points.toLocaleString()} XP
                                                        </span>
                                                    </div>
                                                </li>
                                            );
                                        })}
                                    </ol>

                                    {standings.leaderboard.length > 10 && (
                                        <p className="text-xs text-muted-foreground text-center">
                                            Showing top 10 of {standings.leaderboard.length} members
                                        </p>
                                    )}
                                </div>
                            ) : (
                                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
                                    <div className="lg:col-span-5 space-y-5">
                                        <div className="text-xs font-mono uppercase tracking-[0.2em] text-primary">
                                            Standings
                                        </div>
                                        <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-white">
                                            {standings?.season
                                                ? 'Next Season Forming'
                                                : 'Between Seasons'}
                                        </h2>
                                        <p className="text-muted-foreground leading-relaxed">
                                            {standings?.season
                                                ? `${standings.season.name} is preparing its roster${
                                                      standings.season.memberCount > 0
                                                          ? ` with ${standings.season.memberCount} ${
                                                                standings.season.memberCount === 1
                                                                    ? 'member'
                                                                    : 'members'
                                                            } seated`
                                                          : ''
                                                  }. Member standings and points will appear here the moment the Season begins.`
                                                : 'No Season is underway right now. The moment the circle locks its roster and starts the next Season, member names and standings will appear right here.'}
                                        </p>
                                        <Link
                                            to={primaryCtaHref}
                                            className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:text-white transition-colors group"
                                        >
                                            {fallbackCtaLabel}
                                            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                                        </Link>
                                    </div>

                                    <ol className="lg:col-span-7 space-y-3">
                                        {STANDING_PILLARS.map((pillar, idx) => (
                                            <li
                                                key={pillar.title}
                                                className="rounded-2xl bg-white/[0.03] border border-white/[0.06] px-4 py-3.5 flex items-start gap-4 transition-colors hover:border-primary/25 hover:bg-primary/[0.04]"
                                            >
                                                <span className="font-mono text-xs text-primary pt-1 shrink-0">
                                                    0{idx + 1}
                                                </span>
                                                <div className="space-y-0.5">
                                                    <h3 className="text-sm sm:text-base font-semibold text-white">
                                                        {pillar.title}
                                                    </h3>
                                                    <p className="text-sm text-muted-foreground leading-relaxed">
                                                        {pillar.description}
                                                    </p>
                                                </div>
                                            </li>
                                        ))}
                                    </ol>
                                </div>
                            )}
                        </div>
                    </section>

                    {/* --- Bento Grid Section --- */}
                    <section className="py-24 container mx-auto px-4 max-w-7xl">
                        <div className="flex items-end justify-between mb-12">
                            <h2 className="text-4xl md:text-5xl font-bold tracking-tight">
                                Built for <span className="text-white">Real Growth</span>
                            </h2>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                            <BentoItem
                                icon={<Users className="w-5 h-5 text-primary" />}
                                title="Private Circle"
                                description="Invite-only membership hosted under Evergreeners so every conversation stays focused, respectful, and high-trust."
                            />
                            <BentoItem
                                icon={<Compass className="w-5 h-5 text-primary" />}
                                title="Mutual Focus"
                                description="Members choose the disciplines they care about most so challenges stay grounded in genuine interest and craft."
                            />
                            <BentoItem
                                icon={<ShieldCheck className="w-5 h-5 text-primary" />}
                                title="Peer Accountability"
                                description="Show up prepared, evaluate work fairly, and follow through on commitments made to the circle."
                            />
                            <BentoItem
                                icon={<Layers className="w-5 h-5 text-primary" />}
                                title="Cross-Disciplinary Craft"
                                description="Engineers, founders, writers, and curious thinkers trading perspective across six broad domains."
                            />
                            <BentoItem
                                icon={<Calendar className="w-5 h-5 text-primary" />}
                                title="Periodic Seasons"
                                description="The society runs invite-only Seasons with structured battles, teaching sessions, open dialogues, and community swag."
                            />
                            <BentoItem
                                icon={<Fingerprint className="w-5 h-5 text-primary" />}
                                title="One Evergreeners Identity"
                                description="Sign in with your existing Evergreeners account—no separate signup or fragmented profile to manage."
                            />
                        </div>
                    </section>

                    {/* --- Closing CTA & Footer --- */}
                    <section className="relative overflow-hidden mt-12">
                        <div className="container mx-auto px-4 max-w-5xl">
                            <div className="glass-nav relative overflow-hidden rounded-[2rem] border border-primary/20 bg-primary/[0.05] px-6 py-16 md:px-14 md:py-20 text-center shadow-2xl shadow-black/50">
                                <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,hsl(var(--primary)/0.16),transparent_65%)]" />
                                <div className="relative z-10">
                                    <h2 className="text-5xl md:text-7xl font-bold tracking-tight mb-8">
                                        Ready to think <span className="text-primary">deeper?</span>
                                    </h2>
                                    <p className="text-xl text-muted-foreground mb-12 max-w-2xl mx-auto">
                                        Open Minds Society is invite-only under Evergreeners. Sign
                                        in with your existing account to step inside the circle.
                                    </p>
                                    <div className="flex justify-center">
                                        <Link to={primaryCtaHref}>
                                            <CosmicButton>{primaryCtaLabel}</CosmicButton>
                                        </Link>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <footer className="py-12 mt-20 bg-transparent relative z-20 border-t border-white/10">
                            <div className="container mx-auto px-4 flex flex-col md:flex-row justify-between items-center gap-4 text-sm text-white/60">
                                <div>© 2026 Evergreeners · Open Minds Society</div>
                                <div className="flex flex-wrap justify-center gap-8">
                                    <Link
                                        to={seasonHref}
                                        className="hover:text-primary transition-colors"
                                    >
                                        Season Hub
                                    </Link>
                                    <Link
                                        to={rewardsHref}
                                        className="hover:text-primary transition-colors"
                                    >
                                        Swag
                                    </Link>
                                    <a
                                        href={getMainSiteUrl('/')}
                                        className="hover:text-primary transition-colors"
                                    >
                                        Evergreeners
                                    </a>
                                    <a
                                        href="https://docs.evergreeners.dev"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="hover:text-primary transition-colors"
                                    >
                                        Documentation
                                    </a>
                                    <a
                                        href="https://github.com/evergreeners"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="hover:text-primary transition-colors"
                                    >
                                        GitHub
                                    </a>
                                </div>
                            </div>
                        </footer>
                    </section>
                </main>
            </div>
        </div>
    );
}

function WorkflowStep({
    icon,
    number,
    title,
    description,
}: {
    icon: ReactNode;
    number: number;
    title: string;
    description: string;
}) {
    return (
        <div className="glass-nav rounded-3xl border border-white/10 bg-white/[0.03] p-8 text-left space-y-5 transition-all duration-300 hover:border-primary/35 hover:bg-primary/[0.05] shadow-xl shadow-black/40 group">
            <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-2xl border border-primary/25 bg-primary/10 text-primary flex items-center justify-center transition-colors group-hover:border-primary/40 group-hover:bg-primary/15 [&>svg]:w-6 [&>svg]:h-6">
                    {icon}
                </div>
                <span className="font-mono text-sm text-primary/70">0{number}</span>
            </div>
            <h3 className="text-xl font-bold text-white">{title}</h3>
            <p className="text-muted-foreground leading-relaxed">{description}</p>
        </div>
    );
}

function BentoItem({
    icon,
    title,
    description,
    className,
}: {
    icon: ReactNode;
    title: string;
    description: string;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'glass-nav rounded-3xl border border-white/10 bg-white/[0.03] p-8 transition-all duration-300 hover:border-primary/35 hover:bg-primary/[0.05] shadow-xl shadow-black/30 group flex flex-col',
                className
            )}
        >
            <div className="mb-6 inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary transition-colors group-hover:border-primary/40 group-hover:bg-primary/15">
                {icon}
            </div>
            <h3 className="text-2xl font-bold text-foreground mb-4">{title}</h3>
            <p className="text-muted-foreground leading-relaxed text-base flex-grow">
                {description}
            </p>
        </div>
    );
}
