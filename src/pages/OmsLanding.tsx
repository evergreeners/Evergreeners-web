import { lazy, Suspense, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { OmsNav } from '@/components/oms/OmsNav';
import { Button } from '@/components/ui/button';
import { useSession } from '@/lib/auth-client';
import { omsApi, type OmsMyInviteDto, type OmsSeasonPayload } from '@/lib/omsApi';
import { getOmsHolidayEnabled, setOmsHolidayEnabled } from '@/lib/omsHoliday';
import { setCachedOmsIdentity } from '@/lib/omsSessionCache';
import { getOmsRoutePath } from '@/lib/omsSubdomain';

const OmsWinterCanvas = lazy(() =>
    import('@/components/oms/OmsWinterCanvas').then((m) => ({ default: m.OmsWinterCanvas }))
);

const DISCIPLINES = [
    { name: 'Tech & Innovation', note: 'Engineering, AI, systems, and product craft' },
    { name: 'Business & Entrepreneurship', note: 'Markets, strategy, startups, and execution' },
    { name: 'Knowledge & Current Affairs', note: 'History, policy, economics, and world events' },
    { name: 'Psychology & Relationships', note: 'Behavior, communication, and human dynamics' },
    { name: 'Personal Development & Lifestyle', note: 'Habits, health, focus, and longevity' },
    { name: 'Culture & Creativity', note: 'Design, media, writing, and art' },
];

const XP_RATES = [
    { activity: 'Finish a battle', xp: '+40 XP' },
    { activity: 'Win a battle (no bonus on ties)', xp: '+100 XP' },
    { activity: 'Judge an assigned battle', xp: '+30 XP' },
    { activity: 'Record an end-of-season Episode', xp: '+50 XP' },
];

const SEASON_FLOW = [
    {
        step: '1',
        title: 'Confirm the roster and draw pairings',
        detail: 'Stewards lock the season roster and run a randomized draw for opponents, two non-participating judges, and a Topic Picker.',
    },
    {
        step: '2',
        title: 'Propose a topic and prepare',
        detail: 'The Topic Picker proposes a question within one of six disciplines. Both assigned judges approve it before preparation begins.',
    },
    {
        step: '3',
        title: 'Debate and score independently',
        detail: 'Challengers meet live via voice, video, or code. Each judge scores both speakers out of 100 and leaves written feedback.',
    },
    {
        step: '4',
        title: 'Record finale episodes and claim swag',
        detail: 'Members pair up for end-of-season debates or podcasts, and carry-over OMS XP can be redeemed for physical swag.',
    },
];

const HOUSE_RULES = [
    'Challenge the idea, never the person.',
    'Never judge your own battle.',
    'Cover at least three of the six disciplines each season.',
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
        <div className="font-oms relative min-h-screen bg-black text-zinc-100">
            {holidayEnabled && (
                <Suspense fallback={null}>
                    <OmsWinterCanvas />
                </Suspense>
            )}

            <div className="relative z-20 mx-auto max-w-5xl px-6 py-9 sm:px-10 space-y-16 pb-28">
                <OmsNav xpBalance={currentUser?.xpBalance ?? null} isAdmin={isAdmin} />

                {/* Opening Statement & Member Status */}
                <section className="grid gap-10 lg:grid-cols-12 lg:items-end">
                    <div className="lg:col-span-7 space-y-5">
                        <h1 className="font-serif text-4xl sm:text-[3.25rem] font-semibold tracking-tight text-white leading-[1.08]">
                            A private circle for sharp arguments and honest craft.
                        </h1>
                        <p className="text-base font-medium text-zinc-300 leading-relaxed max-w-xl">
                            Hosted under Evergreeners, Open Minds Society brings a small group of builders and thinkers together for judged battles, end-of-season episodes, and friendly accountability.
                        </p>
                    </div>

                    <div className="lg:col-span-5">
                        {accessState === 'member' && currentUser ? (
                            <div className="rounded-2xl border border-white/15 bg-[#0B0B0B] p-6 space-y-5">
                                <div className="space-y-1.5">
                                    <p className="text-sm font-medium text-zinc-400">
                                        Welcome back, <span className="text-white font-semibold">{currentUser.name}</span>
                                    </p>
                                    <p className="font-serif text-2xl font-semibold text-white">
                                        {activeSeason
                                            ? `${activeSeason.name} is ${activeSeason.status}`
                                            : 'Waiting for Season 1'}
                                    </p>
                                    {activeSeason && (
                                        <p className="text-sm font-medium text-zinc-400">
                                            {seasonData?.members.length ?? 0} members on roster, {seasonData?.battles.length ?? 0} scheduled battles
                                        </p>
                                    )}
                                </div>
                                <div className="flex flex-wrap items-center gap-3">
                                    <Link to={getOmsRoutePath('/oms/season')}>
                                        <Button className="bg-emerald-500 text-black hover:bg-emerald-400 font-semibold text-sm h-10 px-5 rounded-lg">
                                            Open Season Hub
                                        </Button>
                                    </Link>
                                    <Link to={getOmsRoutePath('/oms/rewards')}>
                                        <Button
                                            variant="outline"
                                            className="border-white/20 bg-transparent text-white hover:bg-white/10 font-semibold text-sm h-10 px-4 rounded-lg"
                                        >
                                            Swag ({currentUser.xpBalance.toLocaleString()} XP)
                                        </Button>
                                    </Link>
                                </div>
                            </div>
                        ) : accessState === 'restricted' ? (
                            <div className="rounded-2xl border border-amber-500/40 bg-[#0B0B0B] p-6 space-y-4">
                                <div className="space-y-1.5">
                                    <p className="font-serif text-2xl font-semibold text-white">Closed circle</p>
                                    <p className="text-sm font-medium text-zinc-300 leading-relaxed">
                                        {pendingInvites.length > 0
                                            ? `You have an invitation${pendingInvites[0].seasonName ? ` for ${pendingInvites[0].seasonName}` : ''}. Link your Evergreeners account to join.`
                                            : 'Your Evergreeners account is signed in, but an OMS admin must invite or add you to a season.'}
                                    </p>
                                </div>
                                {pendingInvites.length > 0 && (
                                    <Button
                                        disabled={accepting}
                                        onClick={() => handleAcceptInvite(pendingInvites[0].id)}
                                        className="bg-emerald-500 text-black hover:bg-emerald-400 font-semibold text-sm h-10 px-5 rounded-lg"
                                    >
                                        {accepting ? 'Linking account...' : 'Accept invite and enter'}
                                    </Button>
                                )}
                            </div>
                        ) : accessState === 'guest' ? (
                            <div className="rounded-2xl border border-white/15 bg-[#0B0B0B] p-6 space-y-4">
                                <div className="space-y-1.5">
                                    <p className="font-serif text-2xl font-semibold text-white">Members sign in with Evergreeners</p>
                                    <p className="text-sm font-medium text-zinc-300 leading-relaxed">
                                        There is no separate OMS account. Use your Evergreeners login to view fixtures, judge battles, or accept an invite.
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-3">
                                    <Link to={`/login?redirect=${encodeURIComponent(getOmsRoutePath('/oms'))}`}>
                                        <Button className="bg-emerald-500 text-black hover:bg-emerald-400 font-semibold text-sm h-10 px-5 rounded-lg">
                                            Sign in with Evergreeners
                                        </Button>
                                    </Link>
                                    <Link to={getOmsRoutePath('/oms/season')}>
                                        <Button
                                            variant="ghost"
                                            className="text-zinc-300 hover:text-white hover:bg-white/10 font-semibold text-sm h-10 px-4"
                                        >
                                            View Season Hub
                                        </Button>
                                    </Link>
                                </div>
                            </div>
                        ) : null}
                    </div>
                </section>

                {/* Main Content */}
                <div className="grid gap-14 lg:grid-cols-12 border-t border-white/15 pt-12">
                    <div className="lg:col-span-7 space-y-12">
                        <section className="space-y-5">
                            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-white">
                                How a season runs
                            </h2>
                            <ol className="divide-y divide-white/10">
                                {SEASON_FLOW.map((item) => (
                                    <li key={item.step} className="py-5 first:pt-2 flex gap-5">
                                        <span className="font-serif text-xl font-bold text-emerald-400 w-5 shrink-0">
                                            {item.step}.
                                        </span>
                                        <div className="space-y-1.5">
                                            <h3 className="text-base font-bold text-white">
                                                {item.title}
                                            </h3>
                                            <p className="text-[15px] text-zinc-300 leading-relaxed">
                                                {item.detail}
                                            </p>
                                        </div>
                                    </li>
                                ))}
                            </ol>
                        </section>

                        <section className="space-y-4">
                            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-white">
                                House rules
                            </h2>
                            <ul className="space-y-3 text-[15px] font-medium text-zinc-200">
                                {HOUSE_RULES.map((rule) => (
                                    <li key={rule} className="flex items-start gap-3">
                                        <span className="mt-2 h-2 w-2 rounded-full bg-emerald-400 shrink-0" />
                                        <span>{rule}</span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    </div>

                    <aside className="lg:col-span-5 space-y-10">
                        <section className="space-y-4">
                            <div className="flex items-baseline justify-between">
                                <h2 className="font-serif text-2xl font-semibold text-white">
                                    Six disciplines
                                </h2>
                                <span className="text-sm font-medium text-zinc-400">At least 3 per season</span>
                            </div>
                            <div className="divide-y divide-white/10 rounded-2xl border border-white/15 bg-[#0B0B0B]">
                                {DISCIPLINES.map((cat) => (
                                    <div key={cat.name} className="px-5 py-4 space-y-1">
                                        <div className="text-[15px] font-semibold text-white">
                                            {cat.name}
                                        </div>
                                        <div className="text-sm text-zinc-400">{cat.note}</div>
                                    </div>
                                ))}
                            </div>
                        </section>

                        <section className="space-y-4">
                            <div className="flex items-baseline justify-between">
                                <h2 className="font-serif text-2xl font-semibold text-white">
                                    OMS XP
                                </h2>
                                <span className="text-sm font-medium text-zinc-400">Carries across seasons</span>
                            </div>
                            <div className="divide-y divide-white/10 rounded-2xl border border-white/15 bg-[#0B0B0B]">
                                {XP_RATES.map((rule) => (
                                    <div
                                        key={rule.activity}
                                        className="flex items-center justify-between gap-4 px-5 py-4 text-[15px]"
                                    >
                                        <span className="font-medium text-zinc-200">{rule.activity}</span>
                                        <span className="font-bold tabular-nums text-emerald-400 shrink-0">
                                            {rule.xp}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </section>
                    </aside>
                </div>
            </div>
        </div>
    );
}
