import { lazy, Suspense, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Gift, Lock, Shield, Sparkles, Swords } from 'lucide-react';
import { toast } from 'sonner';
import { OmsNav } from '@/components/oms/OmsNav';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useSession } from '@/lib/auth-client';
import { omsApi, type OmsMyInviteDto, type OmsSeasonPayload } from '@/lib/omsApi';
import { getOmsHolidayEnabled, setOmsHolidayEnabled } from '@/lib/omsHoliday';

const OmsHolidayBackdrop = lazy(() =>
    import('@/components/oms/OmsHolidayBackdrop').then((m) => ({ default: m.OmsHolidayBackdrop }))
);

const TOPIC_CATEGORIES = [
    { name: 'Tech & Innovation', note: 'Engineering, AI, systems, and product craft' },
    { name: 'Business & Entrepreneurship', note: 'Markets, strategy, startups, and execution' },
    { name: 'Knowledge & Current Affairs', note: 'History, policy, economics, and world events' },
    { name: 'Psychology & Relationships', note: 'Behavior, communication, and human dynamics' },
    { name: 'Personal Development & Lifestyle', note: 'Habits, health, focus, and longevity' },
    { name: 'Culture & Creativity', note: 'Design, media, writing, and art' },
];

const XP_RULES = [
    { activity: 'Finish a battle', xp: '+40 XP' },
    { activity: 'Win a battle (bonus; ties grant no bonus)', xp: '+100 XP' },
    { activity: 'Judge an assigned battle', xp: '+30 XP' },
    { activity: 'Record end-of-season Episode', xp: '+50 XP' },
];

const SEASON_STEPS = [
    { step: '01', title: 'Locked Roster & Draw', detail: 'Admins lock the circle roster and run a randomized pairing, judge, and topic-picker draw.' },
    { step: '02', title: 'Topic & Preparation', detail: 'The designated Topic Picker proposes a topic across 6 categories; assigned judges approve before prep.' },
    { step: '03', title: 'Judged Battles', detail: 'Two non-participating judges score each challenger out of 100 with constructive feedback.' },
    { step: '04', title: 'Episodes & Swag XP', detail: 'Pairs record end-of-season debates or podcasts and redeem carry-over XP for OMS swag.' },
];

const CIRCLE_RULES = [
    'Challenge the idea, not the person.',
    'Never judge your own battle.',
    'Cover at least 3 of the 6 categories each Season.',
    'If you cannot make a date, say so early.',
    'The friendship comes first.',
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
        <div className="relative min-h-screen bg-[#07090b] text-zinc-100">
            {holidayEnabled && (
                <Suspense fallback={null}>
                    <OmsHolidayBackdrop />
                </Suspense>
            )}
            <div className="relative z-20 mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-12">
                <OmsNav xpBalance={currentUser?.xpBalance ?? null} isAdmin={isAdmin} />

                {/* Hero */}
                <header className="space-y-6 pt-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                        <Badge
                            variant="outline"
                            className="border-emerald-500/30 bg-emerald-500/10 text-emerald-300 text-[11px] font-medium"
                        >
                            Private Circle · Hosted on Evergreeners
                        </Badge>
                        {activeSeason && (
                            <Badge
                                variant="outline"
                                className="border-zinc-800 bg-zinc-900/70 text-zinc-300 text-[11px] capitalize"
                            >
                                {activeSeason.name} · {activeSeason.status}
                            </Badge>
                        )}
                    </div>

                    <div className="space-y-3 max-w-2xl">
                        <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-white">
                            Open Minds Society
                        </h1>
                        <p className="text-sm sm:text-base text-zinc-400 leading-relaxed">
                            A private learning and challenge circle where members compete in judged battles across six disciplines, record end-of-season episodes, and earn carry-over OMS XP.
                        </p>
                    </div>

                    {/* Contextual Action Bar */}
                    {accessState === 'member' && currentUser ? (
                        <div className="rounded-2xl border border-zinc-800/90 bg-zinc-950/70 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                            <div className="space-y-1">
                                <div className="flex items-center gap-2 text-xs text-zinc-400">
                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                                    <span>Signed in as {currentUser.name}</span>
                                </div>
                                <div className="text-sm font-medium text-white">
                                    {activeSeason
                                        ? `${activeSeason.name} (${seasonData?.members.length ?? 0} members · ${seasonData?.battles.length ?? 0} battles)`
                                        : 'No active season yet'}
                                </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2.5">
                                <Link to="/oms/season">
                                    <Button className="bg-emerald-500 text-black hover:bg-emerald-400">
                                        <Swords className="h-4 w-4 mr-1.5" />
                                        Open Season Hub
                                    </Button>
                                </Link>
                                <Link to="/oms/rewards">
                                    <Button variant="outline" className="border-zinc-800 bg-zinc-900/60 text-zinc-200 hover:bg-zinc-900">
                                        <Gift className="h-4 w-4 mr-1.5" />
                                        Rewards ({currentUser.xpBalance.toLocaleString()} XP)
                                    </Button>
                                </Link>
                            </div>
                        </div>
                    ) : accessState === 'restricted' ? (
                        <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                            <div className="space-y-1">
                                <div className="flex items-center gap-2 text-xs font-medium text-amber-300">
                                    <Shield className="h-3.5 w-3.5" />
                                    <span>Closed Circle · Invite Only</span>
                                </div>
                                <p className="text-xs text-zinc-400">
                                    {pendingInvites.length > 0
                                        ? `You have a pending OMS invitation${pendingInvites[0].seasonName ? ` for ${pendingInvites[0].seasonName}` : ''}.`
                                        : 'Your Evergreeners account is signed in, but an OMS admin must invite or assign you to a Season.'}
                                </p>
                            </div>
                            {pendingInvites.length > 0 && (
                                <Button
                                    disabled={accepting}
                                    onClick={() => handleAcceptInvite(pendingInvites[0].id)}
                                    className="bg-emerald-500 text-black hover:bg-emerald-400 shrink-0"
                                >
                                    {accepting ? 'Linking...' : 'Accept Invite & Enter OMS'}
                                </Button>
                            )}
                        </div>
                    ) : accessState === 'guest' ? (
                        <div className="flex flex-wrap items-center gap-3">
                            <Link to="/login?redirect=%2Foms">
                                <Button className="bg-emerald-500 text-black hover:bg-emerald-400">
                                    <Lock className="h-4 w-4 mr-1.5" />
                                    Sign In with Evergreeners
                                </Button>
                            </Link>
                            <Link to="/oms/season">
                                <Button variant="outline" className="border-zinc-800 text-zinc-300 hover:bg-zinc-900">
                                    Season Hub
                                    <ArrowRight className="h-4 w-4 ml-1.5" />
                                </Button>
                            </Link>
                        </div>
                    ) : null}
                </header>

                {/* How a Season Works */}
                <section className="space-y-4">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                        How a Season Works
                    </h2>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        {SEASON_STEPS.map((item) => (
                            <div
                                key={item.step}
                                className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 p-4 space-y-2"
                            >
                                <span className="font-mono text-[11px] text-emerald-400">{item.step}</span>
                                <h3 className="text-sm font-medium text-white">{item.title}</h3>
                                <p className="text-xs text-zinc-400 leading-relaxed">{item.detail}</p>
                            </div>
                        ))}
                    </div>
                </section>

                {/* Topic Categories & XP Economy */}
                <section className="grid gap-6 lg:grid-cols-5">
                    <div className="lg:col-span-3 space-y-4">
                        <div className="flex items-baseline justify-between">
                            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                                Six Topic Categories
                            </h2>
                            <span className="text-[11px] text-zinc-500">Min. 3 per Season</span>
                        </div>
                        <div className="grid gap-2.5 sm:grid-cols-2">
                            {TOPIC_CATEGORIES.map((cat) => (
                                <div
                                    key={cat.name}
                                    className="rounded-xl border border-zinc-800/80 bg-zinc-950/50 p-3.5 space-y-1"
                                >
                                    <div className="text-xs font-medium text-zinc-100">{cat.name}</div>
                                    <div className="text-[11px] text-zinc-500">{cat.note}</div>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="lg:col-span-2 space-y-4">
                        <div className="flex items-baseline justify-between">
                            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                                OMS XP
                            </h2>
                            <span className="text-[11px] text-zinc-500">Non-monetary · Carries over</span>
                        </div>
                        <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 divide-y divide-zinc-800/70">
                            {XP_RULES.map((rule) => (
                                <div
                                    key={rule.activity}
                                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                                >
                                    <span className="text-zinc-300">{rule.activity}</span>
                                    <span className="font-mono font-semibold text-emerald-400 shrink-0">
                                        {rule.xp}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>

                {/* Circle Principles */}
                <section className="rounded-2xl border border-zinc-800/80 bg-zinc-950/50 p-5 sm:p-6 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                        <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
                        <span>The Rules That Matter</span>
                    </div>
                    <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs text-zinc-300">
                        {CIRCLE_RULES.map((rule) => (
                            <li key={rule} className="flex items-start gap-2">
                                <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
                                <span>{rule}</span>
                            </li>
                        ))}
                    </ul>
                </section>
            </div>
        </div>
    );
}
