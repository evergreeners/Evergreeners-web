import { lazy, Suspense, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { toast } from 'sonner';
import { OmsNav } from '@/components/oms/OmsNav';
import { Button } from '@/components/ui/button';
import { useSession } from '@/lib/auth-client';
import { omsApi, type OmsMyInviteDto, type OmsSeasonPayload } from '@/lib/omsApi';
import { getOmsHolidayEnabled, setOmsHolidayEnabled } from '@/lib/omsHoliday';
import { getOmsRoutePath } from '@/lib/omsSubdomain';

const OmsWinterCanvas = lazy(() =>
    import('@/components/oms/OmsWinterCanvas').then((m) => ({ default: m.OmsWinterCanvas }))
);

const TOPIC_DISCIPLINES = [
    { name: 'Tech & Innovation', note: 'Engineering, AI, systems, and product craft' },
    { name: 'Business & Entrepreneurship', note: 'Markets, strategy, startups, and execution' },
    { name: 'Knowledge & Current Affairs', note: 'History, policy, economics, and world events' },
    { name: 'Psychology & Relationships', note: 'Behavior, communication, and human dynamics' },
    { name: 'Personal Development & Lifestyle', note: 'Habits, health, focus, and longevity' },
    { name: 'Culture & Creativity', note: 'Design, media, writing, and art' },
];

const XP_LEDGER_RULES = [
    { activity: 'Finish a battle', xp: '+40 XP' },
    { activity: 'Win a battle (ties grant no bonus)', xp: '+100 XP' },
    { activity: 'Judge an assigned battle', xp: '+30 XP' },
    { activity: 'Record an end-of-season Episode', xp: '+50 XP' },
];

const SEASON_CADENCE = [
    {
        step: 'I',
        title: 'Locked Roster & Draw',
        detail: 'Admins confirm the circle and lock the roster before generating random pairings, judges, and topic pickers.',
    },
    {
        step: 'II',
        title: 'Topic & Preparation',
        detail: 'The designated Topic Picker proposes a topic across six disciplines; assigned judges approve before preparation begins.',
    },
    {
        step: 'III',
        title: 'Judged Battles',
        detail: 'Two non-participating judges score each challenger out of 100 independently and leave written feedback.',
    },
    {
        step: 'IV',
        title: 'Finale Episodes & Swag XP',
        detail: 'Members pair up for end-of-season debates or podcasts and redeem carry-over XP for physical OMS rewards.',
    },
];

const CIRCLE_PRINCIPLES = [
    'Challenge the idea, never the person.',
    'Never judge your own battle.',
    'Cover at least 3 of the 6 disciplines each Season.',
    'If you cannot make a scheduled date, say so early.',
    'The friendship always comes first.',
];

export default function OmsLanding() {
    const { data: session, isPending } = useSession();
    const [seasonData, setSeasonData] = useState<OmsSeasonPayload | null>(null);
    const [accessState, setAccessState] = useState<'loading' | 'member' | 'restricted' | 'guest'>('loading');
    const [pendingInvites, setPendingInvites] = useState<OmsMyInviteDto[]>([]);
    const [accepting, setAccepting] = useState(false);
    const [holidayEnabled, setHolidayEnabled] = useState(() => getOmsHolidayEnabled());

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
            })
            .catch((err: any) => {
                if (cancelled) return;
                if (err?.status === 403) {
                    setAccessState('restricted');
                    omsApi
                        .getMyInvites()
                        .then((res) => {
                            if (!cancelled) setPendingInvites(res.invites);
                        })
                        .catch(() => {});
                } else if (err?.status === 401) {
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
        } catch (err: any) {
            toast.error(err?.message || 'Failed to accept invite');
        } finally {
            setAccepting(false);
        }
    };

    const currentUser = seasonData?.currentUser ?? null;
    const isAdmin = Boolean(currentUser?.isOmsAdmin || currentUser?.role === 'admin');
    const activeSeason = seasonData?.activeSeason ?? null;

    return (
        <div className="font-oms relative min-h-screen bg-[#141413] text-[#F4F1EA]">
            {holidayEnabled && (
                <Suspense fallback={null}>
                    <OmsWinterCanvas />
                </Suspense>
            )}

            <div className="relative z-20 mx-auto max-w-5xl px-5 py-8 sm:px-8 space-y-14 pb-24">
                <OmsNav xpBalance={currentUser?.xpBalance ?? null} isAdmin={isAdmin} />

                {/* Editorial Masthead */}
                <header className="space-y-7 pt-2">
                    <div className="space-y-4 max-w-2xl">
                        <p className="text-xs font-medium uppercase tracking-[0.18em] text-stone-400">
                            Private Circle · Hosted under Evergreeners
                            {activeSeason ? ` · ${activeSeason.name}` : ''}
                        </p>
                        <h1 className="font-serif text-4xl sm:text-5xl font-normal tracking-tight text-[#F4F1EA] leading-[1.08]">
                            A quiet arena for sharp ideas and honest craft.
                        </h1>
                        <p className="text-[15px] sm:text-base text-stone-300/90 leading-relaxed">
                            Open Minds Society is a closed circle of builders and thinkers. Each season, members face off in judged battles across six disciplines, record end-of-season episodes, and earn carry-over OMS XP.
                        </p>
                    </div>

                    {/* Member / Guest Status Strip */}
                    {accessState === 'member' && currentUser ? (
                        <div className="rounded-xl border border-white/[0.09] bg-[#1C1C1A]/90 backdrop-blur-md px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                            <div className="space-y-0.5">
                                <p className="text-xs text-stone-400">
                                    Signed in as <span className="text-[#F4F1EA] font-medium">{currentUser.name}</span>
                                </p>
                                <p className="text-sm font-medium text-[#F4F1EA]">
                                    {activeSeason
                                        ? `${activeSeason.name} — ${seasonData?.members.length ?? 0} members, ${seasonData?.battles.length ?? 0} battles (${activeSeason.status})`
                                        : 'No active season created yet'}
                                </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-3">
                                <Link to={getOmsRoutePath('/oms/season')}>
                                    <Button className="bg-[#F4F1EA] text-[#141413] hover:bg-stone-200 font-medium text-[13px] h-9 px-4">
                                        Enter Season Hub
                                        <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                                    </Button>
                                </Link>
                                <Link to={getOmsRoutePath('/oms/rewards')}>
                                    <Button
                                        variant="outline"
                                        className="border-white/15 bg-transparent text-[#F4F1EA] hover:bg-white/[0.06] font-medium text-[13px] h-9 px-4"
                                    >
                                        Rewards · {currentUser.xpBalance.toLocaleString()} XP
                                    </Button>
                                </Link>
                            </div>
                        </div>
                    ) : accessState === 'restricted' ? (
                        <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                            <div className="space-y-1">
                                <p className="text-xs font-medium uppercase tracking-wider text-amber-300">
                                    Invite-Only Circle
                                </p>
                                <p className="text-sm text-stone-300">
                                    {pendingInvites.length > 0
                                        ? `You have a pending invitation${pendingInvites[0].seasonName ? ` for ${pendingInvites[0].seasonName}` : ''}.`
                                        : 'Your Evergreeners account is signed in, but an OMS admin must invite or assign you to a Season.'}
                                </p>
                            </div>
                            {pendingInvites.length > 0 && (
                                <Button
                                    disabled={accepting}
                                    onClick={() => handleAcceptInvite(pendingInvites[0].id)}
                                    className="bg-[#F4F1EA] text-[#141413] hover:bg-stone-200 font-medium text-[13px] shrink-0"
                                >
                                    {accepting ? 'Linking...' : 'Accept Invite & Enter'}
                                </Button>
                            )}
                        </div>
                    ) : accessState === 'guest' ? (
                        <div className="flex flex-wrap items-center gap-3">
                            <Link to={`/login?redirect=${encodeURIComponent(getOmsRoutePath('/oms'))}`}>
                                <Button className="bg-[#F4F1EA] text-[#141413] hover:bg-stone-200 font-medium text-[13px] h-9 px-5">
                                    Sign In with Evergreeners
                                    <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                                </Button>
                            </Link>
                            <Link to={getOmsRoutePath('/oms/season')}>
                                <Button
                                    variant="ghost"
                                    className="text-stone-300 hover:text-[#F4F1EA] hover:bg-white/[0.05] text-[13px] h-9 px-4"
                                >
                                    Season Hub
                                </Button>
                            </Link>
                        </div>
                    ) : null}
                </header>

                {/* Two-Column Editorial Structure */}
                <div className="grid gap-12 lg:grid-cols-12 border-t border-white/[0.08] pt-10">
                    {/* Left Column: Cadence + Principles */}
                    <div className="lg:col-span-7 space-y-10">
                        <section className="space-y-4">
                            <h2 className="font-serif text-2xl font-normal text-[#F4F1EA]">
                                How a Season Unfolds
                            </h2>
                            <ol className="divide-y divide-white/[0.07] border-y border-white/[0.07]">
                                {SEASON_CADENCE.map((item) => (
                                    <li key={item.step} className="py-4 flex gap-4 sm:gap-6">
                                        <span className="font-serif text-lg text-stone-500 w-7 shrink-0">
                                            {item.step}.
                                        </span>
                                        <div className="space-y-1">
                                            <h3 className="text-sm font-semibold text-[#F4F1EA]">
                                                {item.title}
                                            </h3>
                                            <p className="text-[13.5px] text-stone-400 leading-relaxed">
                                                {item.detail}
                                            </p>
                                        </div>
                                    </li>
                                ))}
                            </ol>
                        </section>

                        <section className="space-y-3">
                            <h2 className="font-serif text-2xl font-normal text-[#F4F1EA]">
                                The Charter
                            </h2>
                            <ul className="space-y-2.5 text-[14px] text-stone-300">
                                {CIRCLE_PRINCIPLES.map((rule) => (
                                    <li key={rule} className="flex items-start gap-3">
                                        <span className="mt-2 h-1 w-1 rounded-full bg-emerald-400 shrink-0" />
                                        <span>{rule}</span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    </div>

                    {/* Right Column: Disciplines + XP */}
                    <div className="lg:col-span-5 space-y-10">
                        <section className="space-y-4">
                            <div className="flex items-baseline justify-between">
                                <h2 className="font-serif text-2xl font-normal text-[#F4F1EA]">
                                    Six Disciplines
                                </h2>
                                <span className="text-xs text-stone-400">Min. 3 per Season</span>
                            </div>
                            <div className="divide-y divide-white/[0.07] rounded-xl border border-white/[0.08] bg-[#1C1C1A]/60">
                                {TOPIC_DISCIPLINES.map((cat) => (
                                    <div key={cat.name} className="px-4 py-3 space-y-0.5">
                                        <div className="text-[13.5px] font-medium text-[#F4F1EA]">
                                            {cat.name}
                                        </div>
                                        <div className="text-xs text-stone-400">{cat.note}</div>
                                    </div>
                                ))}
                            </div>
                        </section>

                        <section className="space-y-4">
                            <div className="flex items-baseline justify-between">
                                <h2 className="font-serif text-2xl font-normal text-[#F4F1EA]">
                                    OMS XP
                                </h2>
                                <span className="text-xs text-stone-400">Non-monetary · Carries over</span>
                            </div>
                            <div className="divide-y divide-white/[0.07] rounded-xl border border-white/[0.08] bg-[#1C1C1A]/60">
                                {XP_LEDGER_RULES.map((rule) => (
                                    <div
                                        key={rule.activity}
                                        className="flex items-center justify-between gap-3 px-4 py-3 text-[13px]"
                                    >
                                        <span className="text-stone-300">{rule.activity}</span>
                                        <span className="font-mono font-medium text-emerald-400 shrink-0">
                                            {rule.xp}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </section>
                    </div>
                </div>
            </div>
        </div>
    );
}
