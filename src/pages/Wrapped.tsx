import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
    ArrowRight,
    Copy,
    ExternalLink,
    Gift,
    Globe,
    Lock,
    RefreshCw,
    Sparkles,
    Trash2,
    Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { Header } from '@/components/Header';
import { FloatingNav } from '@/components/FloatingNav';
import { Section } from '@/components/Section';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/lib/auth-client';
import {
    fetchCommunityWrapped,
    fetchWrappedArchive,
    revokeWrappedShare,
} from '@/lib/wrapped/api';
import { formatNumber, formatShortDate } from '@/lib/wrapped/format';
import { accentForArchetype } from '@/lib/wrapped/theme';
import { EvergreenSeal } from '@/components/wrapped/EvergreenSeal';
import { useWrappedStatus } from '@/lib/wrapped/use-wrapped-status';
import type { WrappedYearEntry } from '@/lib/wrapped/types';
import { cn } from '@/lib/utils';

function YearCard({ entry, token, onRevoked }: { entry: WrappedYearEntry; token?: string; onRevoked: () => void }) {
    const [busy, setBusy] = useState(false);
    const summary = entry.summary;
    const accent = accentForArchetype(summary?.archetype.id);
    const isQuiet = summary && summary.totalContributions === 0;

    async function copyLink() {
        if (!entry.shareSlug) return;
        try {
            await navigator.clipboard.writeText(`${window.location.origin}/w/${entry.shareSlug}`);
            toast.success('Public link copied');
        } catch {
            toast.error('Could not copy the link');
        }
    }

    async function revoke() {
        if (!token) return;
        setBusy(true);
        try {
            await revokeWrappedShare(entry.year, token);
            toast.success('Public link revoked');
            onRevoked();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Could not revoke the link');
        } finally {
            setBusy(false);
        }
    }

    return (
        <div
            className="group relative overflow-hidden rounded-3xl border border-white/10 p-5 transition-transform duration-300 hover:-translate-y-0.5"
            style={{
                background: `linear-gradient(155deg, ${accent.secondary}55, #050505 62%)`,
                boxShadow: `inset 0 1px 0 rgba(255,255,255,0.04)`,
            }}
        >
            <div
                className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full blur-3xl"
                style={{ backgroundColor: accent.glow }}
            />

            <div className="relative flex items-start justify-between">
                <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-white/45">
                        {entry.inProgress ? 'In progress' : 'Year Wrap'}
                    </p>
                    <p className="mt-1 text-4xl font-black tracking-tight text-white">{entry.year}</p>
                </div>
                <EvergreenSeal size={34} color={accent.primary} />
            </div>

            {summary ? (
                <>
                    <div className="relative mt-5 grid grid-cols-3 gap-3 border-t border-white/10 pt-4">
                        <div>
                            <p className="text-xl font-black text-white">{formatNumber(summary.totalContributions)}</p>
                            <p className="text-[9px] uppercase tracking-wider text-white/35">contributions</p>
                        </div>
                        <div>
                            <p className="text-xl font-black text-white">{summary.activeDays}</p>
                            <p className="text-[9px] uppercase tracking-wider text-white/35">active days</p>
                        </div>
                        <div>
                            <p className="text-xl font-black text-white">{summary.longestStreak}d</p>
                            <p className="text-[9px] uppercase tracking-wider text-white/35">streak</p>
                        </div>
                    </div>

                    <div className="relative mt-4 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                            <p className="truncate text-sm font-semibold" style={{ color: accent.primary }}>
                                {summary.archetype.title}
                            </p>
                            <p className="truncate text-[11px] text-white/35">
                                {summary.topLanguage ? `Mostly ${summary.topLanguage}` : isQuiet ? 'A quiet year' : 'Your year, grown'}
                            </p>
                        </div>
                        <Link
                            to={`/wrapped/${entry.year}`}
                            className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 px-3 py-1.5 text-[11px] font-medium text-white/75 transition-colors hover:bg-white/10"
                        >
                            Open <ArrowRight className="h-3 w-3" />
                        </Link>
                    </div>

                    <div className="relative mt-3 flex flex-wrap items-center gap-2">
                        {entry.shared ? (
                            <>
                                <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.05] px-2 py-1 font-mono text-[9px] uppercase tracking-wider text-white/40">
                                    <Globe className="h-2.5 w-2.5" /> Public
                                </span>
                                <span className="font-mono text-[9px] text-white/30">{formatNumber(entry.views)} views</span>
                                <button
                                    type="button"
                                    onClick={copyLink}
                                    className="ml-auto inline-flex items-center gap-1 rounded-full border border-white/10 px-2 py-1 text-[9px] text-white/45 transition-colors hover:text-white"
                                >
                                    <Copy className="h-2.5 w-2.5" /> Copy
                                </button>
                                <button
                                    type="button"
                                    onClick={revoke}
                                    disabled={busy}
                                    className="inline-flex items-center gap-1 rounded-full border border-white/10 px-2 py-1 text-[9px] text-white/45 transition-colors hover:text-red-300 disabled:opacity-50"
                                >
                                    <Trash2 className="h-2.5 w-2.5" /> Revoke
                                </button>
                            </>
                        ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.05] px-2 py-1 font-mono text-[9px] uppercase tracking-wider text-white/30">
                                <Lock className="h-2.5 w-2.5" /> Private
                            </span>
                        )}
                    </div>
                </>
            ) : (
                <div className="relative mt-5 border-t border-white/10 pt-4">
                    <p className="text-sm text-white/55">
                        {entry.inProgress
                            ? 'Your year is still being written. Unwrap it now for a look at how it is going.'
                            : 'This year has not been unwrapped yet.'}
                    </p>
                    <Link
                        to={`/wrapped/${entry.year}`}
                        className="mt-3 inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold text-black"
                        style={{ backgroundColor: accent.primary }}
                    >
                        <Sparkles className="h-3.5 w-3.5" /> Unwrap {entry.year}
                    </Link>
                </div>
            )}
        </div>
    );
}

export default function Wrapped() {
    const { data: session } = useSession();
    const token = session?.session?.token;
    const queryClient = useQueryClient();
    const [communityYear, setCommunityYear] = useState<number | null>(null);
    const wrappedStatus = useWrappedStatus();

    const { data, isLoading, error } = useQuery({
        queryKey: ['wrappedArchive', token],
        queryFn: () => fetchWrappedArchive(token!),
        enabled: Boolean(token) && wrappedStatus.canView,
        staleTime: 60 * 1000,
    });

    const latestYear = useMemo(() => {
        const generated = data?.years.find((year) => year.generated && year.summary);
        return generated?.year || data?.currentYear || new Date().getUTCFullYear();
    }, [data]);

    const activeCommunityYear = communityYear ?? latestYear;

    const { data: community } = useQuery({
        queryKey: ['wrappedCommunity', activeCommunityYear],
        queryFn: () => fetchCommunityWrapped(activeCommunityYear),
        staleTime: 5 * 60 * 1000,
    });

    const generatedCount = data?.years.filter((year) => year.generated).length || 0;

    function refresh() {
        queryClient.invalidateQueries({ queryKey: ['wrappedArchive'] });
        queryClient.invalidateQueries({ queryKey: ['wrappedCommunity'] });
    }

    if (!wrappedStatus.isLoading && !wrappedStatus.canView) {
        return (
            <div className="min-h-screen bg-background custom-scrollbar">
                <Header />
                <main className="container flex max-w-2xl flex-col items-center justify-center pb-32 pt-32 text-center">
                    <EvergreenSeal size={60} color="#4ade80" />
                    <p className="mt-6 font-mono text-[10px] uppercase tracking-[0.28em] text-primary">
                        Evergreeners Wrapped · {wrappedStatus.year}
                    </p>
                    <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">
                        Your Year Wrap isn&apos;t live yet.
                    </h1>
                    <p className="mt-3 max-w-md text-sm text-muted-foreground">
                        We&apos;re getting everything ready. As soon as it&apos;s released, this page unlocks automatically.
                    </p>
                    <Link
                        to="/"
                        className="mt-6 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-black"
                    >
                        Back to Dashboard <ArrowRight className="h-4 w-4" />
                    </Link>
                </main>
                <FloatingNav />
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-background custom-scrollbar">
            <Header />
            <main className="container max-w-5xl pb-32 pt-24 md:pb-16">
                <div className="animate-fade-up">
                    <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.28em] text-primary">
                        <Sparkles className="h-3.5 w-3.5" />
                        Evergreeners Wrapped
                    </div>
                    <h1 className="mt-3 text-4xl font-black tracking-tight text-white sm:text-5xl">
                        Your years,<br />
                        <span className="text-primary">grown.</span>
                    </h1>
                    <p className="mt-4 max-w-xl text-sm leading-relaxed text-muted-foreground">
                        One story per year. Contributions, streaks, the rooms you worked in, and the
                        version of you that kept showing up. Kept forever, shareable in one tap.
                    </p>
                </div>

                {data?.wrapSeason ? (
                    <div className="mt-8 flex flex-col gap-3 rounded-2xl border border-primary/25 bg-primary/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-center gap-3">
                            <Gift className="h-5 w-5 text-primary" />
                            <div>
                                <p className="text-sm font-semibold text-white">It&apos;s wrap season.</p>
                                <p className="text-xs text-muted-foreground">
                                    Your {data.currentYear} story is ready for a look — and a share.
                                </p>
                            </div>
                        </div>
                        <Link
                            to={`/wrapped/${data.currentYear}`}
                            className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-4 py-2 text-xs font-bold text-black"
                        >
                            Open {data.currentYear} <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                    </div>
                ) : null}

                <Section className="mt-10 animate-fade-up" style={{ animationDelay: '0.05s' }}>
                    {isLoading ? (
                        <div className="grid gap-4 md:grid-cols-2">
                            {[1, 2, 3, 4].map((index) => (
                                <Skeleton key={index} className="h-60 w-full rounded-3xl" />
                            ))}
                        </div>
                    ) : error ? (
                        <div className="rounded-3xl border border-dashed border-white/15 p-10 text-center">
                            <p className="text-sm text-white/60">
                                {error instanceof Error ? error.message : 'Could not load your wraps.'}
                            </p>
                            <Button variant="outline" size="sm" className="mt-4 gap-2" onClick={refresh}>
                                <RefreshCw className="h-3.5 w-3.5" /> Try again
                            </Button>
                        </div>
                    ) : data && data.years.length > 0 ? (
                        <div className="grid gap-4 md:grid-cols-2">
                            {data.years.map((entry) => (
                                <YearCard key={entry.year} entry={entry} token={token} onRevoked={refresh} />
                            ))}
                        </div>
                    ) : (
                        <div className="rounded-3xl border border-dashed border-white/15 p-10 text-center">
                            <p className="text-sm text-white/60">No wrap years available yet.</p>
                            <p className="mt-1 text-xs text-white/35">
                                Connect GitHub and open a year to grow your first wrap.
                            </p>
                        </div>
                    )}
                </Section>

                {community && community.gardeners > 0 ? (
                    <Section
                        className="mt-14 animate-fade-up"
                        style={{ animationDelay: '0.1s' }}
                    >
                        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                            <div>
                                <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.24em] text-primary">
                                    <Users className="h-3.5 w-3.5" /> The Community Garden
                                </div>
                                <h2 className="mt-2 text-2xl font-black tracking-tight text-white">
                                    {community.year} was not grown alone.
                                </h2>
                            </div>
                            {data ? (
                                <div className="flex flex-wrap gap-1.5">
                                    {data.years.filter((year) => year.generated).slice(0, 4).map((year) => (
                                        <button
                                            key={year.year}
                                            type="button"
                                            onClick={() => setCommunityYear(year.year)}
                                            className={cn(
                                                'rounded-full border px-2.5 py-1 font-mono text-[10px] transition-colors',
                                                activeCommunityYear === year.year
                                                    ? 'border-primary/50 bg-primary/10 text-primary'
                                                    : 'border-white/10 text-white/40 hover:text-white',
                                            )}
                                        >
                                            {year.year}
                                        </button>
                                    ))}
                                </div>
                            ) : null}
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                                <p className="text-2xl font-black text-white">{formatNumber(community.gardeners)}</p>
                                <p className="text-[10px] uppercase tracking-wider text-white/35">evergreeners unwrapped</p>
                            </div>
                            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                                <p className="text-2xl font-black text-white">{formatNumber(community.totalContributions)}</p>
                                <p className="text-[10px] uppercase tracking-wider text-white/35">contributions</p>
                            </div>
                            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                                <p className="text-2xl font-black text-white">{community.averageConsistency}%</p>
                                <p className="text-[10px] uppercase tracking-wider text-white/35">avg. consistency</p>
                            </div>
                            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                                <p className="text-2xl font-black text-white">
                                    {community.longestStreak ? `${community.longestStreak.value}d` : '—'}
                                </p>
                                <p className="text-[10px] uppercase tracking-wider text-white/35">
                                    {community.longestStreak ? `@${community.longestStreak.username}` : 'longest streak'}
                                </p>
                            </div>
                        </div>

                        <div className="mt-3 grid gap-3 md:grid-cols-3">
                            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 md:col-span-2">
                                <p className="font-mono text-[10px] uppercase tracking-wider text-white/35">Top languages</p>
                                <div className="mt-3 space-y-2.5">
                                    {community.topLanguages.map((language) => (
                                        <div key={language.name}>
                                            <div className="mb-1 flex items-center justify-between text-[11px]">
                                                <span className="text-white/70">{language.name}</span>
                                                <span className="font-mono text-white/30">{language.percent}%</span>
                                            </div>
                                            <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                                                <div
                                                    className="h-full rounded-full"
                                                    style={{ width: `${language.percent}%`, backgroundColor: language.color }}
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                                <p className="font-mono text-[10px] uppercase tracking-wider text-white/35">Busiest day</p>
                                <p className="mt-2 text-xl font-black text-white">
                                    {community.busiestDay ? formatNumber(community.busiestDay.count) : '—'}
                                </p>
                                <p className="text-[11px] text-white/40">
                                    {community.busiestDay ? formatShortDate(community.busiestDay.date) : 'No data yet'}
                                </p>
                                <div className="mt-4 border-t border-white/10 pt-3">
                                    <p className="font-mono text-[10px] uppercase tracking-wider text-white/35">Top archetype</p>
                                    <p className="mt-1 text-sm font-semibold text-white">
                                        {community.archetypes[0] ? community.archetypes[0].title : '—'}
                                    </p>
                                </div>
                            </div>
                        </div>
                    </Section>
                ) : null}

                <Section className="mt-14 animate-fade-up" style={{ animationDelay: '0.15s' }}>
                    <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-6">
                        <h2 className="text-lg font-bold text-white">How your wrap is built</h2>
                        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                            {[
                                {
                                    title: 'A year, captured once',
                                    body: 'We query GitHub for January 1 to December 31 and store the snapshot. Past years stay exactly as you lived them.',
                                },
                                {
                                    title: 'Your Garden, your language',
                                    body: 'Streaks, active days, languages, repositories, badges and goals — plus your GitHub twin, your people and where you stand in the Garden.',
                                },
                                {
                                    title: 'Loud when it should be',
                                    body: 'Twenty-two scenes, each with its own mood and motion, and a generated score you can mute. Built to be watched, not skimmed.',
                                },
                                {
                                    title: 'Share on your terms',
                                    body: 'Generate a card and a public link. The link is unguessable, respects your private profile, and can be revoked any time.',
                                },
                            ].map((item) => (
                                <div key={item.title}>
                                    <p className="text-sm font-semibold text-white">{item.title}</p>
                                    <p className="mt-1 text-xs leading-relaxed text-white/45">{item.body}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                </Section>

                {generatedCount > 0 ? (
                    <p className="mt-8 text-center font-mono text-[10px] uppercase tracking-[0.2em] text-white/25">
                        {generatedCount} {generatedCount === 1 ? 'year' : 'years'} kept evergreen
                    </p>
                ) : null}
            </main>
            <FloatingNav />
        </div>
    );
}
