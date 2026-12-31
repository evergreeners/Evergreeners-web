import { lazy, Suspense, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
    ArrowRight,
    BookOpen,
    CheckCircle2,
    Compass,
    Gift,
    Layers,
    Lock,
    MessageSquare,
    ShieldCheck,
    Sparkles,
    Swords,
    Trophy,
} from 'lucide-react';
import { toast } from 'sonner';
import { OmsNav } from '@/components/oms/OmsNav';
import {
    OmsV2AnnouncementModal,
    OmsV2GuideButton,
} from '@/components/oms/OmsV2AnnouncementModal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useSession } from '@/lib/auth-client';
import { omsApi, type OmsMyInviteDto, type OmsSeasonPayload } from '@/lib/omsApi';
import { getOmsHolidayEnabled, setOmsHolidayEnabled } from '@/lib/omsHoliday';
import { OMS_FOCUS_CATALOGUE } from '@/lib/omsNiches';
import { setCachedOmsIdentity } from '@/lib/omsSessionCache';
import { getOmsRoutePath } from '@/lib/omsSubdomain';
import { cn } from '@/lib/utils';

const OmsWinterCanvas = lazy(() =>
    import('@/components/oms/OmsWinterCanvas').then((m) => ({ default: m.OmsWinterCanvas }))
);

const SEASON_STAGES = [
    {
        step: 'Stage 1',
        window: 'Months 1–2',
        title: 'Battles',
        summary:
            'Every member fights 8 niche-matched battles: 4 as Challenger (picking the topic inside the shared niche) and 4 as Host (defending).',
        detail: 'Scored by 1 single non-participating Judge. No rigid deadline — participants choose their own date within the Season timeframe.',
        icon: Swords,
        borderClass: 'border-amber-500/30 hover:border-amber-400/50',
        glowClass: 'from-amber-500/15 via-orange-500/5 to-transparent',
        pillClass: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
        iconClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    },
    {
        step: 'Stage 2',
        window: 'Month 3',
        title: 'Open Session',
        summary:
            'Every member teaches the entire circle something from their discipline or chosen topic during the third month.',
        detail: 'Pick your preferred session day, share slides or a recording link if you wish, and earn points after admin check.',
        icon: BookOpen,
        borderClass: 'border-sky-500/30 hover:border-sky-400/50',
        glowClass: 'from-sky-500/15 via-cyan-500/5 to-transparent',
        pillClass: 'border-sky-500/35 bg-sky-500/10 text-sky-300',
        iconClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    },
    {
        step: 'Stage 3',
        window: 'Month 4',
        title: 'Open Dialogue',
        summary:
            'The system auto-pairs everyone (creating one trio if the roster is odd) for a free-form talk, debate, or podcast.',
        detail: 'Upload the discussion link in the app. Everyone who participates and clears admin verification earns points.',
        icon: MessageSquare,
        borderClass: 'border-violet-500/30 hover:border-violet-400/50',
        glowClass: 'from-violet-500/15 via-fuchsia-500/5 to-transparent',
        pillClass: 'border-violet-500/35 bg-violet-500/10 text-violet-300',
        iconClass: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    },
] as const;

const MATCHING_TIERS = [
    {
        rank: 'Tier 1',
        title: 'Exact Sub-Niche Overlap',
        description:
            'Members sharing the exact same Sub-Niche (ranked #1 to #3) are paired first so battles stay deep and fair.',
        badgeClass: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
    },
    {
        rank: 'Tier 2',
        title: 'Shared Parent Focus Fallback',
        description:
            'When a Sub-Niche pool is small, the matcher pairs members within the same parent Focus discipline.',
        badgeClass: 'border-sky-500/35 bg-sky-500/10 text-sky-300',
    },
    {
        rank: 'Tier 3',
        title: 'Admin Draw Preview Safety Net',
        description:
            'Lone-wolf niches are flagged before lock so members can expand priorities or admins can approve an override.',
        badgeClass: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
    },
] as const;

const PRIORITY_XP_ROWS = [
    {
        priority: 'P1',
        stage: 'Stage 1 · Battles',
        activity: 'Battle completion (Challenger & Host)',
        xp: '+30 XP',
        tone: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
    },
    {
        priority: 'P1',
        stage: 'Stage 1 · Battles',
        activity: 'Battle win bonus (0 on ties)',
        xp: '+60 XP',
        tone: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
    },
    {
        priority: 'P1',
        stage: 'Stage 1 · Battles',
        activity: 'Single-Judge duty & written feedback',
        xp: '+25 XP',
        tone: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
    },
    {
        priority: 'P2',
        stage: 'Stage 2 · Open Session',
        activity: 'Teach the entire circle (verified)',
        xp: '+120 XP',
        tone: 'border-sky-500/35 bg-sky-500/10 text-sky-300',
    },
    {
        priority: 'P3',
        stage: 'Stage 3 · Open Dialogue',
        activity: 'Verified discussion link upload (each member)',
        xp: '+80 XP',
        tone: 'border-violet-500/35 bg-violet-500/10 text-violet-300',
    },
] as const;

const HOUSE_RULES = [
    'Challenge the idea, never the person.',
    'Never judge your own battle.',
    'Every member competes inside their chosen Focus & Sub-Niche.',
    'Agree on dates early and stay within the Season timeframe.',
    'The friendship always comes first.',
] as const;

export default function OmsLanding() {
    const { data: session, isPending } = useSession();
    const [seasonData, setSeasonData] = useState<OmsSeasonPayload | null>(null);
    const [accessState, setAccessState] = useState<'loading' | 'member' | 'restricted' | 'guest'>(
        'loading'
    );
    const [pendingInvites, setPendingInvites] = useState<OmsMyInviteDto[]>([]);
    const [accepting, setAccepting] = useState(false);
    const [holidayEnabled, setHolidayEnabled] = useState(() => getOmsHolidayEnabled());
    const [selectedFocusId, setSelectedFocusId] = useState<string>(OMS_FOCUS_CATALOGUE[0].id);
    const [guideOpen, setGuideOpen] = useState(false);

    useEffect(() => {
        omsApi
            .getHolidayMode()
            .then((res) => {
                setHolidayEnabled(res.holidayEnabled);
                setOmsHolidayEnabled(res.holidayEnabled);
            })
            .catch(() => {});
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
    const activeSeason = seasonData?.activeSeason ?? null;
    const selectedFocus =
        OMS_FOCUS_CATALOGUE.find((f) => f.id === selectedFocusId) ?? OMS_FOCUS_CATALOGUE[0];

    const loginRedirect = `/login?redirect=${encodeURIComponent(getOmsRoutePath('/oms/season'))}`;
    const seasonHref = getOmsRoutePath('/oms/season');
    const rewardsHref = getOmsRoutePath('/oms/rewards');
    const adminHref = getOmsRoutePath('/oms/admin');

    return (
        <div className="font-oms relative min-h-screen bg-black text-zinc-100 overflow-x-hidden">
            {/* Ambient radial spotlight */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-[560px] bg-[radial-gradient(ellipse_65%_50%_at_50%_-10%,rgba(34,197,94,0.18),transparent_70%)]"
            />

            {holidayEnabled && (
                <Suspense fallback={null}>
                    <OmsWinterCanvas />
                </Suspense>
            )}

            <div className="relative z-20 mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-8 lg:px-10 space-y-16 sm:space-y-20 pb-28 md:pb-20">
                <OmsNav xpBalance={currentUser?.xpBalance ?? null} isAdmin={isAdmin} />

                {/* Hero + Live Access Card */}
                <section className="grid gap-10 lg:grid-cols-12 lg:items-center pt-2 sm:pt-4">
                    <motion.div
                        initial={{ opacity: 0, y: 14 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                        className="lg:col-span-7 space-y-6"
                    >
                        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-semibold text-emerald-300">
                            <Sparkles className="h-3.5 w-3.5" />
                            Open Minds Society · Invite-Only Circle
                        </div>

                        <div className="space-y-4">
                            <h1 className="font-serif text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold tracking-tight text-white leading-[1.06]">
                                A private circle for sharp arguments and honest craft.
                            </h1>
                            <p className="text-base sm:text-lg text-zinc-300 leading-relaxed max-w-2xl">
                                Hosted under Evergreeners, OMS brings builders and thinkers together for niche-matched battles, circle-wide Open Sessions, and closing Open Dialogues — all backed by verified XP and real swag.
                            </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 pt-1">
                            {accessState === 'member' ? (
                                <Link to={seasonHref}>
                                    <Button className="h-11 px-6 rounded-full bg-emerald-500 text-black hover:bg-emerald-400 font-semibold gap-2">
                                        Open Season Hub
                                        <ArrowRight className="h-4 w-4" />
                                    </Button>
                                </Link>
                            ) : (
                                <Link to={loginRedirect}>
                                    <Button className="h-11 px-6 rounded-full bg-emerald-500 text-black hover:bg-emerald-400 font-semibold gap-2">
                                        Sign in with Evergreeners
                                        <ArrowRight className="h-4 w-4" />
                                    </Button>
                                </Link>
                            )}
                            <OmsV2GuideButton
                                onClick={() => setGuideOpen(true)}
                                className="h-11 px-5 text-sm"
                            />
                        </div>

                        {/* Proof strip */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 max-w-2xl">
                            {[
                                { label: '4 Months', sub: '3 structured stages' },
                                { label: '8 Battles', sub: '4 Challenger · 4 Host · 1 Judge' },
                                { label: 'Dynamic Roster', sub: 'Auto-handles any group size' },
                            ].map((item) => (
                                <div
                                    key={item.label}
                                    className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3"
                                >
                                    <div className="text-sm font-bold text-white">{item.label}</div>
                                    <div className="text-xs text-zinc-400 mt-0.5">{item.sub}</div>
                                </div>
                            ))}
                        </div>
                    </motion.div>

                    <motion.div
                        initial={{ opacity: 0, y: 18 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.5, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                        className="lg:col-span-5"
                    >
                        {accessState === 'loading' ? (
                            <div className="rounded-3xl border border-white/10 bg-zinc-950/90 p-7 space-y-4 animate-pulse">
                                <div className="h-4 w-32 rounded bg-white/10" />
                                <div className="h-8 w-3/4 rounded bg-white/10" />
                                <div className="h-4 w-full rounded bg-white/10" />
                                <div className="h-10 w-44 rounded-full bg-white/10" />
                            </div>
                        ) : accessState === 'member' && currentUser ? (
                            <div className="rounded-3xl border border-emerald-500/30 bg-gradient-to-b from-emerald-500/[0.08] via-zinc-950 to-black p-7 space-y-5 shadow-2xl shadow-emerald-950/30">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                                        Verified Member
                                    </span>
                                    {activeSeason && (
                                        <Badge
                                            variant="outline"
                                            className="border-emerald-500/40 bg-emerald-500/10 text-emerald-300 capitalize"
                                        >
                                            {activeSeason.status}
                                        </Badge>
                                    )}
                                </div>
                                <div className="space-y-1.5">
                                    <p className="text-sm text-zinc-400">
                                        Welcome back,{' '}
                                        <span className="text-white font-semibold">
                                            {currentUser.name}
                                        </span>
                                    </p>
                                    <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-white">
                                        {activeSeason
                                            ? `${activeSeason.name} is live`
                                            : 'Ready for Season 1'}
                                    </h2>
                                    {activeSeason && (
                                        <p className="text-sm text-zinc-400">
                                            {seasonData?.members.length ?? 0} member
                                            {(seasonData?.members.length ?? 0) === 1 ? '' : 's'} on
                                            roster · {seasonData?.battles.length ?? 0} battles drawn
                                        </p>
                                    )}
                                </div>
                                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                                    <Link to={seasonHref}>
                                        <Button className="h-10 px-5 rounded-full font-semibold">
                                            Open Season Hub
                                        </Button>
                                    </Link>
                                    <Link to={rewardsHref}>
                                        <Button
                                            variant="outline"
                                            className="h-10 px-4 rounded-full border-white/20 bg-transparent text-white hover:bg-white/10 font-semibold"
                                        >
                                            <Gift className="h-4 w-4 mr-1.5 text-primary" />
                                            {currentUser.xpBalance.toLocaleString()} XP
                                        </Button>
                                    </Link>
                                    {isAdmin && (
                                        <Link to={adminHref}>
                                            <Button
                                                variant="ghost"
                                                className="h-10 px-3.5 rounded-full text-zinc-300 hover:text-white hover:bg-white/10 font-semibold"
                                            >
                                                Admin
                                            </Button>
                                        </Link>
                                    )}
                                </div>
                            </div>
                        ) : accessState === 'restricted' ? (
                            <div className="rounded-3xl border border-amber-500/35 bg-gradient-to-b from-amber-500/[0.08] via-zinc-950 to-black p-7 space-y-5 shadow-2xl shadow-black/40">
                                <div className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-amber-500/35 bg-amber-500/15 text-amber-300">
                                    <Lock className="h-5 w-5" />
                                </div>
                                <div className="space-y-1.5">
                                    <h2 className="font-serif text-2xl font-semibold text-white">
                                        {pendingInvites.length > 0
                                            ? 'You have an OMS invite'
                                            : 'Invite-only circle'}
                                    </h2>
                                    <p className="text-sm text-zinc-300 leading-relaxed">
                                        {pendingInvites.length > 0
                                            ? `Link your Evergreeners account to join${
                                                  pendingInvites[0].seasonName
                                                      ? ` ${pendingInvites[0].seasonName}`
                                                      : ''
                                              } and pick your Focus & Sub-Niches.`
                                            : 'Your Evergreeners account is signed in, but an OMS admin must invite you before you can enter the Season Hub.'}
                                    </p>
                                </div>
                                {pendingInvites.length > 0 && (
                                    <Button
                                        disabled={accepting}
                                        onClick={() => handleAcceptInvite(pendingInvites[0].id)}
                                        className="h-10 px-5 rounded-full bg-amber-500 text-black hover:bg-amber-400 font-semibold"
                                    >
                                        {accepting
                                            ? 'Linking account...'
                                            : 'Accept Invite & Enter OMS'}
                                    </Button>
                                )}
                            </div>
                        ) : (
                            <div className="rounded-3xl border border-primary/25 bg-gradient-to-b from-primary/[0.07] via-zinc-950 to-black p-7 space-y-5 shadow-2xl shadow-black/40">
                                <div className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-primary/35 bg-primary/15 text-primary">
                                    <ShieldCheck className="h-5 w-5" />
                                </div>
                                <div className="space-y-1.5">
                                    <h2 className="font-serif text-2xl font-semibold text-white">
                                        Members sign in with Evergreeners
                                    </h2>
                                    <p className="text-sm text-zinc-300 leading-relaxed">
                                        There is no separate OMS account. Sign in with your Evergreeners login to accept an invite, pick your niches, battle, or check the leaderboard.
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-3">
                                    <Link to={loginRedirect}>
                                        <Button className="h-10 px-5 rounded-full font-semibold">
                                            Sign in
                                        </Button>
                                    </Link>
                                    <Link to={seasonHref}>
                                        <Button
                                            variant="ghost"
                                            className="h-10 px-4 rounded-full text-zinc-300 hover:text-white hover:bg-white/10 font-semibold"
                                        >
                                            View Season Hub
                                        </Button>
                                    </Link>
                                </div>
                            </div>
                        )}
                    </motion.div>
                </section>

                {/* Section 2: 4-Month, 3-Stage Season Arc */}
                <section className="space-y-7 border-t border-white/10 pt-14">
                    <div className="flex flex-wrap items-end justify-between gap-4">
                        <div className="space-y-2 max-w-2xl">
                            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-emerald-400">
                                <Layers className="h-3.5 w-3.5" />
                                How a Season Runs
                            </div>
                            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-white tracking-tight">
                                Three distinct stages over four months.
                            </h2>
                        </div>
                        <p className="text-sm text-zinc-400 max-w-sm">
                            Admin adds any number of members — the system handles matching, judging load, and Open Dialogue pairing automatically.
                        </p>
                    </div>

                    <div className="grid gap-5 lg:grid-cols-3">
                        {SEASON_STAGES.map((stage) => {
                            const Icon = stage.icon;
                            return (
                                <article
                                    key={stage.step}
                                    className={cn(
                                        'group relative overflow-hidden rounded-3xl border bg-zinc-950/90 p-6 sm:p-7 space-y-5 transition-colors',
                                        stage.borderClass
                                    )}
                                >
                                    <div
                                        aria-hidden="true"
                                        className={cn(
                                            'pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-b',
                                            stage.glowClass
                                        )}
                                    />
                                    <div className="relative flex items-center justify-between gap-2">
                                        <span
                                            className={cn(
                                                'inline-flex h-10 w-10 items-center justify-center rounded-2xl border',
                                                stage.iconClass
                                            )}
                                        >
                                            <Icon className="h-5 w-5" />
                                        </span>
                                        <span
                                            className={cn(
                                                'rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-wider',
                                                stage.pillClass
                                            )}
                                        >
                                            {stage.step} · {stage.window}
                                        </span>
                                    </div>
                                    <div className="relative space-y-2.5">
                                        <h3 className="font-serif text-2xl font-semibold text-white">
                                            {stage.title}
                                        </h3>
                                        <p className="text-sm text-zinc-200 leading-relaxed">
                                            {stage.summary}
                                        </p>
                                        <p className="text-xs text-zinc-400 leading-relaxed pt-1 border-t border-white/10">
                                            {stage.detail}
                                        </p>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                </section>

                {/* Section 3: Interactive Focus & Sub-Niche Explorer */}
                <section className="space-y-7 border-t border-white/10 pt-14">
                    <div className="space-y-2 max-w-2xl">
                        <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-sky-400">
                            <Compass className="h-3.5 w-3.5" />
                            Focus &amp; Sub-Niche Matching
                        </div>
                        <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-white tracking-tight">
                            Compete inside your lane. Never outside it.
                        </h2>
                        <p className="text-sm sm:text-base text-zinc-400">
                            Before the Season locks, every member ranks their top 3 Focus → Sub-Niche priorities. Explore the six disciplines below.
                        </p>
                    </div>

                    <div className="grid gap-6 lg:grid-cols-12">
                        <div className="lg:col-span-7 rounded-3xl border border-white/10 bg-zinc-950/90 p-6 space-y-5">
                            <div
                                role="tablist"
                                aria-label="OMS Focus disciplines"
                                className="flex flex-wrap gap-2"
                            >
                                {OMS_FOCUS_CATALOGUE.map((focus) => {
                                    const active = focus.id === selectedFocus.id;
                                    return (
                                        <button
                                            key={focus.id}
                                            type="button"
                                            role="tab"
                                            aria-selected={active}
                                            onClick={() => setSelectedFocusId(focus.id)}
                                            className={cn(
                                                'rounded-full border px-3.5 py-1.5 text-xs sm:text-sm font-semibold transition-all',
                                                active
                                                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                                                    : 'border-white/10 bg-white/[0.03] text-zinc-400 hover:border-white/25 hover:text-white'
                                            )}
                                        >
                                            {focus.label}
                                        </button>
                                    );
                                })}
                            </div>

                            <div className="rounded-2xl border border-white/10 bg-black/70 p-5 space-y-3">
                                <div className="flex items-center justify-between gap-2">
                                    <h3 className="text-base font-bold text-white">
                                        {selectedFocus.label}
                                    </h3>
                                    <span className="text-xs text-zinc-500">
                                        {selectedFocus.subNiches.length} Sub-Niches
                                    </span>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {selectedFocus.subNiches.map((sub) => (
                                        <span
                                            key={sub.id}
                                            className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3 py-1.5 text-xs sm:text-sm font-medium text-emerald-100"
                                        >
                                            {sub.label}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        </div>

                        <div className="lg:col-span-5 rounded-3xl border border-white/10 bg-zinc-950/90 p-6 space-y-3.5">
                            <h3 className="text-sm font-bold uppercase tracking-wider text-zinc-400">
                                Priority Matching Order
                            </h3>
                            <div className="space-y-2.5">
                                {MATCHING_TIERS.map((tier) => (
                                    <div
                                        key={tier.rank}
                                        className="rounded-2xl border border-white/10 bg-black/70 p-4 space-y-1.5"
                                    >
                                        <div className="flex items-center gap-2">
                                            <span
                                                className={cn(
                                                    'rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                                                    tier.badgeClass
                                                )}
                                            >
                                                {tier.rank}
                                            </span>
                                            <span className="text-sm font-bold text-white">
                                                {tier.title}
                                            </span>
                                        </div>
                                        <p className="text-xs text-zinc-400 leading-relaxed">
                                            {tier.description}
                                        </p>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                </section>

                {/* Section 4: Priority XP & House Rules */}
                <section className="grid gap-8 lg:grid-cols-12 border-t border-white/10 pt-14">
                    <div className="lg:col-span-7 space-y-5">
                        <div className="space-y-2">
                            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.18em] text-emerald-400">
                                <Trophy className="h-3.5 w-3.5" />
                                Priority Points &amp; Leaderboard
                            </div>
                            <h2 className="font-serif text-3xl font-semibold text-white tracking-tight">
                                Admin-verified XP that carries across seasons.
                            </h2>
                            <p className="text-sm text-zinc-400 max-w-xl">
                                Every point is verified by an admin before entering the append-only ledger. Track everyone live on the Season leaderboard and swap XP for swag.
                            </p>
                        </div>

                        <div className="divide-y divide-white/10 rounded-3xl border border-white/10 bg-zinc-950/90 overflow-hidden">
                            {PRIORITY_XP_ROWS.map((row) => (
                                <div
                                    key={row.activity}
                                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
                                >
                                    <div className="flex items-center gap-3 min-w-0">
                                        <span
                                            className={cn(
                                                'rounded-lg border px-2 py-0.5 text-[11px] font-bold shrink-0',
                                                row.tone
                                            )}
                                        >
                                            {row.priority}
                                        </span>
                                        <div className="min-w-0">
                                            <div className="text-sm font-semibold text-white">
                                                {row.activity}
                                            </div>
                                            <div className="text-xs text-zinc-500">{row.stage}</div>
                                        </div>
                                    </div>
                                    <span className="font-bold tabular-nums text-emerald-400 text-sm shrink-0">
                                        {row.xp}
                                    </span>
                                </div>
                            ))}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] px-5 py-4 text-xs sm:text-sm text-emerald-100">
                            <span className="flex items-center gap-2">
                                <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                                Non-monetary, non-transferable XP redeemable on /oms/rewards.
                            </span>
                            <Link
                                to={rewardsHref}
                                className="font-semibold text-emerald-300 hover:text-white inline-flex items-center gap-1 whitespace-nowrap"
                            >
                                Browse Swag
                                <ArrowRight className="h-3.5 w-3.5" />
                            </Link>
                        </div>
                    </div>

                    <aside className="lg:col-span-5 flex flex-col gap-6">
                        <div className="rounded-3xl border border-white/10 bg-zinc-950/90 p-6 space-y-4">
                            <h2 className="font-serif text-2xl font-semibold text-white">
                                House rules
                            </h2>
                            <ul className="space-y-3 text-sm text-zinc-200">
                                {HOUSE_RULES.map((rule) => (
                                    <li key={rule} className="flex items-start gap-3">
                                        <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-400 shrink-0" />
                                        <span>{rule}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>

                        <div className="rounded-3xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/15 via-zinc-950 to-black p-6 space-y-4 mt-auto">
                            <div className="space-y-1.5">
                                <h3 className="font-serif text-2xl font-semibold text-white">
                                    Ready for Season 1?
                                </h3>
                                <p className="text-sm text-zinc-300">
                                    Pick your three ranked niches before the roster locks, or flip through the 5-card guide.
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2.5">
                                <Link to={accessState === 'member' ? seasonHref : loginRedirect}>
                                    <Button className="h-10 px-5 rounded-full bg-emerald-500 text-black hover:bg-emerald-400 font-semibold">
                                        {accessState === 'member'
                                            ? 'Go to Season Hub'
                                            : 'Sign in to Join'}
                                    </Button>
                                </Link>
                                <OmsV2GuideButton onClick={() => setGuideOpen(true)} />
                            </div>
                        </div>
                    </aside>
                </section>
            </div>

            <OmsV2AnnouncementModal
                userId={session?.user?.id ?? currentUser?.id}
                eligible={accessState === 'member' || pendingInvites.length > 0}
                seasonName={activeSeason?.name ?? pendingInvites[0]?.seasonName}
                isAdmin={isAdmin}
                open={guideOpen}
                onOpenChange={setGuideOpen}
            />
        </div>
    );
}
