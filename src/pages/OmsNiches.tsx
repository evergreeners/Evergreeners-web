import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Compass, Lock, RefreshCw, ShieldAlert } from 'lucide-react';
import { OmsNav } from '@/components/oms/OmsNav';
import { EvergreenersLoader } from '@/components/oms/EvergreenersLoader';
import { OmsNichePickerCard } from '@/components/oms/OmsNichePickerCard';
import { Button } from '@/components/ui/button';
import { useSession } from '@/lib/auth-client';
import { omsApi, type OmsNichesPayload, type OmsSeasonPayload } from '@/lib/omsApi';
import { omsKeys, useOmsRealtimeSync } from '@/lib/omsQuery';
import { setCachedOmsIdentity } from '@/lib/omsSessionCache';
import { getOmsRoutePath } from '@/lib/omsSubdomain';

export default function OmsNiches() {
    const { data: session, isPending } = useSession();
    const queryClient = useQueryClient();
    const [selectedSeasonId, setSelectedSeasonId] = useState<number | undefined>(undefined);

    const user = session?.user;
    const seasonQuery = useQuery({
        queryKey: omsKeys.niches(selectedSeasonId),
        queryFn: () => omsApi.getNiches(selectedSeasonId),
        enabled: Boolean(user),
        staleTime: 60_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, err: unknown) => {
            const status = (err as { status?: number } | null)?.status;
            if (status === 401 || status === 403) return false;
            return failureCount < 1;
        },
    });

    const data = seasonQuery.data;
    const currentUser = data?.currentUser ?? null;
    const isAdmin = Boolean(currentUser?.isOmsAdmin || currentUser?.role === 'admin');
    const activeSeason = data?.activeSeason ?? null;

    useEffect(() => {
        if (!currentUser) return;
        setCachedOmsIdentity({
            xpBalance: currentUser.xpBalance,
            isAdmin,
        });
    }, [currentUser, isAdmin]);

    useOmsRealtimeSync(Boolean(user && seasonQuery.isSuccess));

    const apiError = seasonQuery.error as { status?: number; message?: string } | null;
    const accessError =
        apiError?.status === 401
            ? 'unauthenticated'
            : apiError?.status === 403
              ? 'forbidden'
              : null;
    const isLocked = Boolean(activeSeason?.lockedAt || activeSeason?.status !== 'draft');

    const handleSaved = (choices: NonNullable<OmsNichesPayload['myNiches']>) => {
        const nichesUpdater = (prev: OmsNichesPayload | undefined) => {
            if (!prev) return prev;
            return {
                ...prev,
                myNiches: choices,
            };
        };
        const seasonUpdater = (prev: OmsSeasonPayload | undefined) => {
            if (!prev) return prev;
            const userId = prev.currentUser?.id;
            return {
                ...prev,
                myNiches: choices,
                ...(userId && prev.memberNichesByUserId
                    ? {
                          memberNichesByUserId: {
                              ...prev.memberNichesByUserId,
                              [userId]: choices,
                          },
                      }
                    : {}),
            };
        };
        queryClient.setQueryData<OmsNichesPayload>(omsKeys.niches(selectedSeasonId), nichesUpdater);
        queryClient.setQueryData<OmsNichesPayload>(omsKeys.niches(undefined), (prev) =>
            prev && (!activeSeason || prev.activeSeason?.id === activeSeason.id)
                ? nichesUpdater(prev)
                : prev
        );
        queryClient.setQueryData<OmsSeasonPayload>(omsKeys.season(selectedSeasonId), seasonUpdater);
        queryClient.setQueryData<OmsSeasonPayload>(omsKeys.season(undefined), (prev) =>
            prev && (!activeSeason || prev.activeSeason?.id === activeSeason.id)
                ? seasonUpdater(prev)
                : prev
        );
        if (activeSeason?.id !== undefined) {
            queryClient.setQueryData<OmsNichesPayload>(omsKeys.niches(activeSeason.id), nichesUpdater);
            queryClient.setQueryData<OmsSeasonPayload>(omsKeys.season(activeSeason.id), seasonUpdater);
        }
        void queryClient.invalidateQueries({ queryKey: omsKeys.me() });
    };

    return (
        <div className="font-oms min-h-screen bg-black text-zinc-100 overflow-x-hidden">
            <div className="mx-auto w-full max-w-[1440px] px-3 py-4 sm:px-8 sm:py-8 lg:px-10 pb-28 md:pb-16 space-y-6">
                <OmsNav
                    xpBalance={currentUser?.xpBalance ?? null}
                    isAdmin={isAdmin}
                    hideNav={accessError === 'forbidden'}
                />

                {user && (
                    <header className="flex flex-col gap-4 border-b border-primary/25 pb-6 sm:flex-row sm:items-center sm:justify-between">
                        <div className="space-y-1">
                            <div className="flex items-center gap-2">
                                <Compass className="h-5 w-5 text-primary" />
                                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                                    Focus &amp; Sub-Niche Priorities
                                </h1>
                            </div>
                            <p className="text-sm font-medium text-zinc-400 max-w-2xl">
                                Choose the areas you want to compete in and rank them in priority
                                order. Your picks guide the OMS v2 niche-matched draw.
                            </p>
                        </div>

                        {data && data.seasons.length > 1 && activeSeason && (
                            <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400 shrink-0">
                                Season
                                <select
                                    aria-label="Select OMS season"
                                    value={activeSeason.id}
                                    onChange={(e) => setSelectedSeasonId(Number(e.target.value))}
                                    className="h-9 rounded-lg border border-primary/25 bg-black px-3 text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                >
                                    {data.seasons.map((season) => (
                                        <option key={season.id} value={season.id}>
                                            {season.name} ({season.status}
                                            {season.isClosedTest ? ' · Closed Test' : ''})
                                        </option>
                                    ))}
                                </select>
                            </label>
                        )}
                    </header>
                )}

                {isPending || (user && seasonQuery.isLoading) ? (
                    <EvergreenersLoader className="py-24" />
                ) : !user ? (
                    <div className="mx-auto max-w-xl rounded-2xl border border-primary/25 bg-black p-8 sm:p-10 text-center space-y-5">
                        <ShieldAlert className="mx-auto h-9 w-9 text-primary" />
                        <div className="space-y-2">
                            <h2 className="text-2xl font-bold text-white">Sign in required</h2>
                            <p className="text-sm text-zinc-400">
                                Sign in with your Evergreeners account to choose your Focus &amp;
                                Sub-Niche priorities.
                            </p>
                        </div>
                        <Link
                            to={`/login?redirect=${encodeURIComponent(getOmsRoutePath('/oms/niches'))}`}
                            className="inline-block"
                        >
                            <Button className="font-semibold">Sign In to Evergreeners</Button>
                        </Link>
                    </div>
                ) : accessError === 'forbidden' ? (
                    <div className="mx-auto max-w-xl rounded-2xl border border-portrait border-amber-500/30 bg-black p-8 sm:p-10 text-center space-y-5">
                        <Lock className="mx-auto h-9 w-9 text-amber-400" />
                        <div className="space-y-2">
                            <h2 className="text-2xl font-bold text-white">Invite-Only Circle</h2>
                            <p className="text-sm text-zinc-400">
                                Your Evergreeners account is signed in, but an OMS admin must
                                invite or assign you to a Season before you can pick your niches.
                            </p>
                        </div>
                        <Link to={getOmsRoutePath('/oms')}>
                            <Button variant="outline" className="border-primary/25 font-semibold">
                                Back to OMS
                            </Button>
                        </Link>
                    </div>
                ) : accessError === 'unauthenticated' ? (
                    <div className="mx-auto max-w-xl rounded-2xl border border-primary/25 bg-black p-8 sm:p-10 text-center space-y-5">
                        <ShieldAlert className="mx-auto h-9 w-9 text-primary" />
                        <div className="space-y-2">
                            <h2 className="text-2xl font-bold text-white">Sign in required</h2>
                            <p className="text-sm text-zinc-400">
                                Your session expired. Sign in again to manage your niches.
                            </p>
                        </div>
                        <Link
                            to={`/login?redirect=${encodeURIComponent(getOmsRoutePath('/oms/niches'))}`}
                            className="inline-block"
                        >
                            <Button className="font-semibold">Sign In to Evergreeners</Button>
                        </Link>
                    </div>
                ) : seasonQuery.isError ? (
                    <div className="mx-auto max-w-xl rounded-2xl border border-primary/25 bg-black p-8 sm:p-10 text-center space-y-5">
                        <ShieldAlert className="mx-auto h-9 w-9 text-primary" />
                        <div className="space-y-2">
                            <h2 className="text-2xl font-bold text-white">
                                Unable to load niche priorities
                            </h2>
                            <p className="text-sm text-zinc-400">
                                {apiError?.message ||
                                    'Could not reach the OMS server. Please try again.'}
                            </p>
                        </div>
                        <Button onClick={() => void seasonQuery.refetch()} className="font-semibold">
                            <RefreshCw className="h-4 w-4 mr-1.5" />
                            Retry
                        </Button>
                    </div>
                ) : !activeSeason ? (
                    <div className="mx-auto max-w-xl rounded-2xl border border-primary/25 bg-black p-8 sm:p-10 text-center space-y-5">
                        <Compass className="mx-auto h-9 w-9 text-primary" />
                        <div className="space-y-2">
                            <h2 className="text-2xl font-bold text-white">No Season Available</h2>
                            <p className="text-sm text-zinc-400">
                                There is no OMS season visible to your account yet. Once an admin
                                adds you to a season roster, your niche editor will appear here.
                            </p>
                        </div>
                        <Link to={getOmsRoutePath('/oms/season')}>
                            <Button variant="outline" className="border-primary/25 font-semibold">
                                Open Season Hub
                            </Button>
                        </Link>
                    </div>
                ) : (
                    <div className="space-y-5">
                        {activeSeason.isClosedTest && (
                            <div className="rounded-2xl border border-amber-500/35 bg-amber-500/[0.05] px-4 py-3 text-sm text-amber-200">
                                <strong className="font-semibold text-amber-100">
                                    Closed Testing Mode:
                                </strong>{' '}
                                {activeSeason.name} is visible only to admins and seated testers.
                                Outbound email is suppressed while in-app notifications remain active.
                            </div>
                        )}

                        {activeSeason.flowVersion !== 2 && (
                            <div className="rounded-2xl border border-primary/25 bg-primary/[0.04] px-4 py-3 text-sm text-zinc-300">
                                <strong className="font-semibold text-white">
                                    Legacy v1 season:
                                </strong>{' '}
                                Focus &amp; Sub-Niche priorities are used by OMS v2 seasons. You
                                can save them now; an admin can switch this season to v2 before
                                the draw locks.
                            </div>
                        )}

                        {isLocked && (
                            <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-zinc-300">
                                <Lock className="h-4 w-4 text-zinc-400 shrink-0" />
                                {activeSeason.name} is locked. Your saved niche priorities are
                                read-only for the draw.
                            </div>
                        )}

                        <OmsNichePickerCard
                            key={activeSeason.id}
                            seasonId={activeSeason.id}
                            seasonName={activeSeason.name}
                            locked={isLocked}
                            initialChoices={data?.myNiches ?? []}
                            focusCatalogue={data?.focusCatalogue}
                            onSaved={handleSaved}
                        />
                    </div>
                )}
            </div>
        </div>
    );
}
