import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
    ArrowDownRight,
    ArrowRight,
    ArrowUpRight,
    Boxes,
    CalendarDays,
    Flame,
    GitCommit,
    GitPullRequest,
    Github,
    Layers,
    MessageSquare,
    Minus,
    Sparkles,
    Star,
    Trophy,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { WrapSnapshotData } from '@/lib/wrapped/types';
import type { ArchetypeAccent } from '@/lib/wrapped/theme';
import {
    comparisonSentence,
    formatDateRange,
    formatLongDate,
    formatNumber,
    monthAbbr,
} from '@/lib/wrapped/format';

export interface SlideProps {
    data: WrapSnapshotData;
    accent: ArchetypeAccent;
    mode: 'owner' | 'public';
    views?: number;
    onShare?: () => void;
    onReplay?: () => void;
    archiveHref?: string;
}

export interface SlideDefinition {
    id: string;
    title: string;
    Component: (props: SlideProps) => JSX.Element;
}

function Shell({
    children,
    className,
    accent,
    eyebrow,
}: {
    children: ReactNode;
    className?: string;
    accent: ArchetypeAccent;
    eyebrow?: string;
}) {
    return (
        <div
            className={cn(
                'relative flex h-full w-full flex-col overflow-y-auto no-scrollbar px-6 pb-24 pt-16 sm:px-8',
                className,
            )}
        >
            {eyebrow ? (
                <p
                    className="mb-4 font-mono text-[10px] font-bold uppercase tracking-[0.28em]"
                    style={{ color: accent.primary }}
                >
                    {eyebrow}
                </p>
            ) : null}
            {children}
        </div>
    );
}

function Big({ children, className }: { children: ReactNode; className?: string }) {
    return (
        <div className={cn('font-black leading-[0.82] tracking-[-0.06em] text-white', className)}>
            {children}
        </div>
    );
}

function Label({ children, color }: { children: ReactNode; color?: string }) {
    return (
        <p className="font-mono text-[10px] font-bold uppercase tracking-[0.24em]" style={{ color: color || '#71717a' }}>
            {children}
        </p>
    );
}

function CoverSlide({ data, accent }: SlideProps) {
    return (
        <Shell accent={accent} className="justify-between">
            <div className="flex items-center justify-between">
                <Label color={accent.primary}>Evergreeners Wrapped</Label>
                <span className="font-mono text-[10px] tracking-[0.2em] text-white/40">UTC</span>
            </div>

            <div className="flex flex-col items-center text-center">
                <div
                    className="mb-7 flex h-24 w-24 items-center justify-center rounded-full border text-4xl"
                    style={{
                        borderColor: `${accent.primary}55`,
                        background: `radial-gradient(circle at 35% 30%, ${accent.primary}33, transparent 70%)`,
                        boxShadow: `0 0 60px ${accent.glow}`,
                    }}
                >
                    {data.gardener.avatarUrl ? (
                        <img
                            src={data.gardener.avatarUrl}
                            alt={data.gardener.name}
                            className="h-full w-full rounded-full object-cover"
                        />
                    ) : (
                        <span>{data.identity.archetype.emoji}</span>
                    )}
                </div>
                <p className="mb-2 font-mono text-xs uppercase tracking-[0.3em] text-white/50">
                    {data.gardener.name}
                </p>
                <Big className="text-[7.5rem] sm:text-[8.5rem]" >{data.year}</Big>
                <p
                    className="mt-3 font-handwritten text-3xl"
                    style={{ color: accent.primary }}
                >
                    your year, grown.
                </p>
            </div>

            <div className="flex flex-col items-center gap-2 text-center">
                <p className="max-w-[16rem] text-sm leading-relaxed text-white/55">
                    {data.headline.totalContributions > 0
                        ? 'A year of showing up, kept in one place. Tap through it.'
                        : 'A quiet year in the garden. Tap through what still grew.'}
                </p>
                <span className="mt-3 flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.2em] text-white/35">
                    Tap to begin <ArrowRight className="h-3 w-3" />
                </span>
            </div>
        </Shell>
    );
}

function BigNumberSlide({ data, accent }: SlideProps) {
    const avg = data.headline.activeDays > 0
        ? Math.round(data.headline.totalContributions / data.headline.activeDays)
        : 0;

    return (
        <Shell accent={accent} eyebrow="The big number">
            <div className="flex flex-1 flex-col justify-center">
                <Big className="text-[5.2rem] sm:text-[6.4rem]">
                    {formatNumber(data.headline.totalContributions)}
                </Big>
                <p className="mt-2 font-mono text-xs uppercase tracking-[0.28em] text-white/45">
                    contributions
                </p>
                <p className="mt-6 max-w-[18rem] text-[15px] leading-relaxed text-white/70">
                    {avg > 0
                        ? `That is about ${avg} contributions every day you showed up.`
                        : 'No contributions recorded. Rest is part of the practice.'}
                </p>

                {data.breakdown.restricted > 0 ? (
                    <p className="mt-4 inline-flex w-fit rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] text-white/50">
                        + {formatNumber(data.breakdown.restricted)} private contributions
                    </p>
                ) : null}
            </div>

            <div className="grid grid-cols-2 gap-4 border-t border-white/10 pt-5">
                <div>
                    <Label color={accent.primary}>Active days</Label>
                    <p className="mt-1 text-3xl font-black text-white">{data.headline.activeDays}</p>
                    <p className="text-[11px] text-white/40">of {data.headline.daysInScope} in scope</p>
                </div>
                <div>
                    <Label color={accent.primary}>Consistency</Label>
                    <p className="mt-1 text-3xl font-black text-white">{data.headline.consistency}%</p>
                    <p className="text-[11px] text-white/40">days you showed up</p>
                </div>
            </div>
        </Shell>
    );
}

function HeatmapSlide({ data, accent }: SlideProps) {
    const counts = new Map(data.calendar.days.map((day) => [day.date, day.count]));
    const year = data.year;
    const first = new Date(Date.UTC(year, 0, 1));
    const lastDay = data.calendar.days.length
        ? new Date(`${data.calendar.days[data.calendar.days.length - 1].date}T00:00:00Z`)
        : new Date(Date.UTC(year, 11, 31));
    const offset = first.getUTCDay();
    const totalDays = Math.floor((Date.UTC(lastDay.getUTCFullYear(), lastDay.getUTCMonth(), lastDay.getUTCDate()) - first.getTime()) / 86400000) + 1;
    const cells: { date: string; count: number }[] = [];
    for (let i = 0; i < offset; i += 1) cells.push({ date: '', count: -1 });
    for (let i = 0; i < totalDays; i += 1) {
        const date = new Date(first.getTime() + i * 86400000).toISOString().slice(0, 10);
        cells.push({ date, count: counts.get(date) || 0 });
    }
    const max = Math.max(1, ...data.calendar.days.map((day) => day.count));

    const level = (count: number) => {
        if (count <= 0) return 'rgba(255,255,255,0.05)';
        const ratio = count / max;
        if (ratio < 0.25) return `${accent.primary}44`;
        if (ratio < 0.5) return `${accent.primary}77`;
        if (ratio < 0.75) return `${accent.primary}aa`;
        return accent.primary;
    };

    return (
        <Shell accent={accent} eyebrow="The garden">
            <h2 className="text-3xl font-black leading-tight tracking-tight text-white">
                Every square is a day<br />you kept going.
            </h2>
            <p className="mt-2 text-sm text-white/55">
                {formatNumber(data.headline.totalContributions)} contributions across {data.headline.activeDays} active days.
            </p>

            <div className="mt-8 overflow-hidden rounded-2xl border border-white/10 bg-black/30 p-4">
                <div
                    className="grid grid-flow-col grid-rows-7 gap-[3px]"
                    aria-label={`Contribution heatmap for ${year}`}
                >
                    {cells.map((cell, index) => (
                        <div
                            key={`${cell.date}-${index}`}
                            title={cell.date ? `${cell.date}: ${cell.count} contributions` : undefined}
                            className="h-[9px] w-[9px] rounded-[2px] sm:h-[10px] sm:w-[10px]"
                            style={{ backgroundColor: cell.count < 0 ? 'transparent' : level(cell.count) }}
                        />
                    ))}
                </div>
                <div className="mt-4 flex items-center justify-between">
                    <div className="flex gap-1">
                        {['Jan', 'Mar', 'May', 'Jul', 'Sep', 'Nov'].map((month) => (
                            <span key={month} className="w-9 font-mono text-[8px] uppercase tracking-wider text-white/30">
                                {month}
                            </span>
                        ))}
                    </div>
                    <div className="flex items-center gap-1.5 text-[9px] text-white/30">
                        Less
                        {[0.05, 0.25, 0.5, 0.75, 1].map((opacity, index) => (
                            <span
                                key={index}
                                className="h-2 w-2 rounded-[1px]"
                                style={{ backgroundColor: index === 0 ? 'rgba(255,255,255,0.05)' : `${accent.primary}${['44', '77', 'aa', 'ff'][index - 1]}` }}
                            />
                        ))}
                        More
                    </div>
                </div>
            </div>

            <div className="mt-6 flex items-center gap-2 text-sm text-white/60">
                <CalendarDays className="h-4 w-4" style={{ color: accent.primary }} />
                <span>
                    First contribution {data.calendar.days.find((day) => day.count > 0)?.date
                        ? formatLongDate(data.calendar.days.find((day) => day.count > 0)!.date)
                        : '— not recorded'}
                </span>
            </div>
        </Shell>
    );
}

function StreakSlide({ data, accent }: SlideProps) {
    return (
        <Shell accent={accent} eyebrow="The streak" className="justify-between">
            <div className="flex flex-1 flex-col justify-center">
                <Flame
                    className="mb-6 h-10 w-10"
                    style={{ color: accent.primary, filter: `drop-shadow(0 0 24px ${accent.glow})` }}
                />
                <Big className="text-[6rem] sm:text-[7rem]">
                    {data.streaks.longest}
                    <span className="text-[2rem] font-bold text-white/40">d</span>
                </Big>
                <p className="mt-2 font-mono text-xs uppercase tracking-[0.28em] text-white/45">
                    longest streak
                </p>
                <p className="mt-5 max-w-[18rem] text-[15px] leading-relaxed text-white/70">
                    {data.streaks.longest > 0
                        ? `${formatDateRange(data.streaks.longestStart, data.streaks.longestEnd)}. Not a sprint — a rhythm.`
                        : 'No streak this year. The next one starts the day you return.'}
                </p>
            </div>

            <div className="space-y-3 border-t border-white/10 pt-5">
                <div className="flex items-center justify-between">
                    <span className="text-sm text-white/50">Streak at year end</span>
                    <span className="font-mono text-sm font-bold text-white">{data.streaks.yearEnd} days</span>
                </div>
                <div className="flex items-center justify-between">
                    <span className="text-sm text-white/50">Longest break</span>
                    <span className="font-mono text-sm font-bold text-white">{data.streaks.longestGapDays} days</span>
                </div>
                <div className="flex items-center justify-between">
                    <span className="text-sm text-white/50">Active days</span>
                    <span className="font-mono text-sm font-bold text-white">{data.streaks.activeDays}</span>
                </div>
            </div>
        </Shell>
    );
}

function PeakSlide({ data, accent }: SlideProps) {
    const maxMonth = Math.max(1, ...data.calendar.monthly.map((month) => month.total));

    return (
        <Shell accent={accent} eyebrow="The peak">
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5">
                <Label color={accent.primary}>Busiest day</Label>
                <p className="mt-2 text-5xl font-black text-white">
                    {data.headline.busiestDay.count}
                </p>
                <p className="mt-1 text-sm text-white/55">
                    contributions on {formatLongDate(data.headline.busiestDay.date)}
                </p>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <Label>Best month</Label>
                    <p className="mt-2 text-xl font-black text-white">{data.headline.bestMonth.label}</p>
                    <p className="text-xs text-white/45">{formatNumber(data.headline.bestMonth.total)} contributions</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <Label>Your day</Label>
                    <p className="mt-2 text-xl font-black text-white">
                        {data.headline.favouriteWeekday.label}
                    </p>
                    <p className="text-xs text-white/45">{formatNumber(data.headline.favouriteWeekday.total)} contributions</p>
                </div>
            </div>

            <div className="mt-6">
                <Label color={accent.primary}>The year in months</Label>
                <div className="mt-3 flex h-28 items-end gap-1.5">
                    {data.calendar.monthly.map((month) => (
                        <div key={month.month} className="flex flex-1 flex-col items-center gap-1.5">
                            <div
                                className="w-full rounded-t-[3px]"
                                style={{
                                    height: `${Math.max(4, (month.total / maxMonth) * 88)}px`,
                                    backgroundColor: month.total === maxMonth ? accent.primary : `${accent.primary}55`,
                                }}
                                title={`${month.label}: ${month.total}`}
                            />
                            <span className="font-mono text-[8px] uppercase text-white/30">
                                {monthAbbr(month.month).slice(0, 1)}
                            </span>
                        </div>
                    ))}
                </div>
            </div>
        </Shell>
    );
}

function CraftSlide({ data, accent }: SlideProps) {
    return (
        <Shell accent={accent} eyebrow="The craft">
            <h2 className="text-3xl font-black leading-tight tracking-tight text-white">
                What you reached for<br />most often.
            </h2>

            {data.languages.length === 0 ? (
                <div className="mt-10 rounded-2xl border border-dashed border-white/15 p-6 text-sm text-white/50">
                    No language breakdown was recorded for this year. Your repositories still know.
                </div>
            ) : (
                <div className="mt-8 space-y-5">
                    {data.languages.map((language, index) => (
                        <div key={language.name}>
                            <div className="mb-2 flex items-baseline justify-between">
                                <div className="flex items-center gap-2">
                                    <span
                                        className="h-2.5 w-2.5 rounded-full"
                                        style={{ backgroundColor: language.color }}
                                    />
                                    <span className={cn('text-sm', index === 0 ? 'font-bold text-white' : 'text-white/70')}>
                                        {language.name}
                                    </span>
                                </div>
                                <span className="font-mono text-xs text-white/40">{language.percent}%</span>
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-white/[0.06]">
                                <div
                                    className="h-full rounded-full"
                                    style={{
                                        width: `${Math.max(3, language.percent)}%`,
                                        backgroundColor: language.color,
                                        boxShadow: index === 0 ? `0 0 18px ${accent.glow}` : undefined,
                                    }}
                                />
                            </div>
                        </div>
                    ))}
                </div>
            )}

            <p className="mt-8 text-xs leading-relaxed text-white/35">
                Weighted by the repositories you contributed to, not raw bytes.
            </p>
        </Shell>
    );
}

function WorkSlide({ data, accent }: SlideProps) {
    return (
        <Shell accent={accent} eyebrow="The work">
            <h2 className="text-3xl font-black leading-tight tracking-tight text-white">
                The rooms where<br />the year happened.
            </h2>

            {data.repositories.length === 0 ? (
                <div className="mt-10 rounded-2xl border border-dashed border-white/15 p-6 text-sm text-white/50">
                    No repository breakdown for this year. Private work stays private.
                </div>
            ) : (
                <div className="mt-7 space-y-3">
                    {data.repositories.map((repo, index) => (
                        <a
                            key={repo.nameWithOwner}
                            href={repo.url}
                            target="_blank"
                            rel="noreferrer"
                            className="group flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 transition-colors hover:border-white/25 hover:bg-white/[0.06]"
                        >
                            <span
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-bold"
                                style={{
                                    backgroundColor: index === 0 ? `${accent.primary}22` : 'rgba(255,255,255,0.05)',
                                    color: index === 0 ? accent.primary : 'rgba(255,255,255,0.45)',
                                }}
                            >
                                {String(index + 1).padStart(2, '0')}
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold text-white">{repo.nameWithOwner}</p>
                                <div className="mt-0.5 flex items-center gap-3 text-[11px] text-white/40">
                                    {repo.contributions > 0 ? (
                                        <span className="flex items-center gap-1">
                                            <GitCommit className="h-3 w-3" /> {formatNumber(repo.contributions)}
                                        </span>
                                    ) : null}
                                    {repo.stars > 0 ? (
                                        <span className="flex items-center gap-1">
                                            <Star className="h-3 w-3" /> {formatNumber(repo.stars)}
                                        </span>
                                    ) : null}
                                    {repo.language ? (
                                        <span className="flex items-center gap-1">
                                            <span
                                                className="h-1.5 w-1.5 rounded-full"
                                                style={{ backgroundColor: repo.color || accent.primary }}
                                            />
                                            {repo.language}
                                        </span>
                                    ) : null}
                                </div>
                            </div>
                            <ArrowUpRight className="h-4 w-4 shrink-0 text-white/20 transition-colors group-hover:text-white/60" />
                        </a>
                    ))}
                </div>
            )}
        </Shell>
    );
}

function CollaborationSlide({ data, accent }: SlideProps) {
    const total = data.breakdown.pullRequests + data.breakdown.issues + data.breakdown.reviews;

    return (
        <Shell accent={accent} eyebrow="The collaboration">
            <h2 className="text-3xl font-black leading-tight tracking-tight text-white">
                Code is a team sport.
            </h2>

            <div className="mt-8 grid grid-cols-3 gap-2">
                {[
                    { label: 'Pull requests', value: data.breakdown.pullRequests, icon: GitPullRequest },
                    { label: 'Issues', value: data.breakdown.issues, icon: MessageSquare },
                    { label: 'Reviews', value: data.breakdown.reviews, icon: Layers },
                ].map((item) => (
                    <div key={item.label} className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-center">
                        <item.icon className="mx-auto mb-2 h-4 w-4" style={{ color: accent.primary }} />
                        <p className="text-2xl font-black text-white">{formatNumber(item.value)}</p>
                        <p className="mt-1 text-[9px] uppercase tracking-wider text-white/40">{item.label}</p>
                    </div>
                ))}
            </div>

            <p className="mt-5 text-sm leading-relaxed text-white/60">
                {total > 0
                    ? `${formatNumber(total)} moments of opening a door for someone else, or asking someone to open one for you.`
                    : 'A solo season. You kept the work moving on your own terms.'}
            </p>

            <div className="mt-7 space-y-3">
                {data.highlights.popularPullRequest ? (
                    <a
                        href={data.highlights.popularPullRequest.url}
                        target="_blank"
                        rel="noreferrer"
                        className="block rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition-colors hover:bg-white/[0.06]"
                    >
                        <Label color={accent.primary}>A pull request that mattered</Label>
                        <p className="mt-1 line-clamp-2 text-sm font-medium text-white">
                            {data.highlights.popularPullRequest.title}
                        </p>
                        <p className="mt-1 font-mono text-[10px] text-white/35">
                            {data.highlights.popularPullRequest.repo}
                        </p>
                    </a>
                ) : null}
                {data.highlights.popularIssue ? (
                    <a
                        href={data.highlights.popularIssue.url}
                        target="_blank"
                        rel="noreferrer"
                        className="block rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition-colors hover:bg-white/[0.06]"
                    >
                        <Label color={accent.primary}>An issue worth remembering</Label>
                        <p className="mt-1 line-clamp-2 text-sm font-medium text-white">
                            {data.highlights.popularIssue.title}
                        </p>
                        <p className="mt-1 font-mono text-[10px] text-white/35">
                            {data.highlights.popularIssue.repo}
                        </p>
                    </a>
                ) : null}
            </div>
        </Shell>
    );
}

function DeltaSlide({ data, accent }: SlideProps) {
    const previous = data.comparison.previousTotal || 0;
    const current = data.headline.totalContributions;
    const max = Math.max(previous, current, 1);
    const direction = data.comparison.direction;
    const isFirstYear = direction === 'new' || data.comparison.previousTotal === null;
    const DirectionIcon = direction === 'up'
        ? ArrowUpRight
        : direction === 'down'
            ? ArrowDownRight
            : Minus;
    const heading = isFirstYear
        ? 'Your first year in the garden.'
        : direction === 'down'
            ? 'A quieter season.'
            : direction === 'flat'
                ? 'A steady season.'
                : 'Bigger than last year.';

    return (
        <Shell accent={accent} eyebrow="The delta">
            <h2 className="text-3xl font-black leading-tight tracking-tight text-white">
                {heading}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-white/60">
                {comparisonSentence(data)}
            </p>

            <div className="mt-9 space-y-6">
                {!isFirstYear ? (
                    <div>
                        <div className="mb-2 flex items-center justify-between">
                            <Label>{data.year - 1}</Label>
                            <span className="font-mono text-xs text-white/50">{formatNumber(previous)}</span>
                        </div>
                        <div className="h-3 overflow-hidden rounded-full bg-white/[0.06]">
                            <div
                                className="h-full rounded-full bg-white/25"
                                style={{ width: `${Math.max(2, (previous / max) * 100)}%` }}
                            />
                        </div>
                    </div>
                ) : null}
                <div>
                    <div className="mb-2 flex items-center justify-between">
                        <Label color={accent.primary}>{data.year}</Label>
                        <span className="font-mono text-xs" style={{ color: accent.primary }}>
                            {formatNumber(current)}
                        </span>
                    </div>
                    <div className="h-3 overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                            className="h-full rounded-full"
                            style={{
                                width: `${Math.max(2, (current / max) * 100)}%`,
                                backgroundColor: accent.primary,
                                boxShadow: `0 0 24px ${accent.glow}`,
                            }}
                        />
                    </div>
                </div>
            </div>

            {data.comparison.deltaPercent !== null ? (
                <div
                    className="mt-8 inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1.5 font-mono text-xs"
                    style={{ borderColor: `${accent.primary}44`, color: accent.primary }}
                >
                    <DirectionIcon className="h-3.5 w-3.5" />
                    {data.comparison.deltaPercent > 0 ? '+' : ''}{data.comparison.deltaPercent}% vs {data.year - 1}
                </div>
            ) : null}
        </Shell>
    );
}

function IdentitySlide({ data, accent }: SlideProps) {
    return (
        <Shell accent={accent} eyebrow="The verdict">
            <div className="flex flex-1 flex-col justify-center">
                <div
                    className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border text-3xl"
                    style={{
                        borderColor: `${accent.primary}44`,
                        backgroundColor: `${accent.primary}12`,
                    }}
                >
                    {data.identity.archetype.emoji}
                </div>
                <Big className="text-[3.6rem] sm:text-[4.2rem]">
                    {data.identity.archetype.title}
                </Big>
                <p className="mt-4 max-w-[19rem] text-[15px] leading-relaxed text-white/70">
                    {data.identity.narrative}
                </p>

                <div className="mt-6 flex flex-wrap gap-2">
                    {data.identity.archetype.traits.map((trait) => (
                        <span
                            key={trait}
                            className="rounded-full border px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider"
                            style={{ borderColor: `${accent.primary}33`, color: accent.primary }}
                        >
                            {trait}
                        </span>
                    ))}
                </div>
            </div>

            <p className="border-t border-white/10 pt-4 text-[11px] leading-relaxed text-white/35">
                {data.identity.narrativeSource === 'ai'
                    ? 'Narrative written by AI from your year\'s stats.'
                    : 'Narrative generated from your year\'s stats.'}
            </p>
        </Shell>
    );
}

function HonoursSlide({ data, accent }: SlideProps) {
    return (
        <Shell accent={accent} eyebrow="The honours">
            <h2 className="text-3xl font-black leading-tight tracking-tight text-white">
                What you earned<br />along the way.
            </h2>

            <div className="mt-6 grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <Trophy className="mb-2 h-4 w-4" style={{ color: accent.primary }} />
                    <p className="text-3xl font-black text-white">{data.honours.badges.length}</p>
                    <p className="text-[10px] uppercase tracking-wider text-white/40">Badges earned</p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                    <Boxes className="mb-2 h-4 w-4" style={{ color: accent.primary }} />
                    <p className="text-3xl font-black text-white">
                        {data.honours.goalsCompleted + data.honours.questsCompleted}
                    </p>
                    <p className="text-[10px] uppercase tracking-wider text-white/40">Goals & quests</p>
                </div>
            </div>

            {data.honours.badges.length > 0 ? (
                <div className="mt-5 space-y-2">
                    {data.honours.badges.slice(0, 6).map((badge) => (
                        <div
                            key={badge.id}
                            className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5"
                        >
                            <Sparkles className="h-3.5 w-3.5 shrink-0" style={{ color: accent.primary }} />
                            <span className="flex-1 truncate text-sm text-white/80">{badge.name}</span>
                            <span className="font-mono text-[9px] uppercase tracking-wider text-white/30">
                                {badge.rarity}
                            </span>
                        </div>
                    ))}
                    {data.honours.badges.length > 6 ? (
                        <p className="pl-1 text-[11px] text-white/35">
                            +{data.honours.badges.length - 6} more on your badge wall
                        </p>
                    ) : null}
                </div>
            ) : (
                <div className="mt-6 rounded-2xl border border-dashed border-white/15 p-5 text-sm text-white/50">
                    A quiet shelf this year. Next year's has room.
                </div>
            )}

            {data.breakdown.restricted > 0 ? (
                <p className="mt-5 text-[11px] leading-relaxed text-white/35">
                    Includes {formatNumber(data.breakdown.restricted)} private contributions that GitHub counts without revealing.
                </p>
            ) : null}
        </Shell>
    );
}

function FinalSlide({ data, accent, mode, views, onShare, onReplay, archiveHref }: SlideProps) {
    return (
        <Shell accent={accent} eyebrow="The card" className="justify-between">
            <div className="flex flex-1 flex-col justify-center">
                <div
                    className="relative overflow-hidden rounded-3xl border p-5"
                    style={{
                        borderColor: `${accent.primary}55`,
                        background: `linear-gradient(155deg, ${accent.secondary}66, #050505 65%)`,
                        boxShadow: `0 24px 80px ${accent.glow}`,
                    }}
                >
                    <div className="flex items-start justify-between">
                        <span className="font-mono text-[9px] uppercase tracking-[0.24em] text-white/50">
                            Evergreeners Wrapped
                        </span>
                        <span className="font-mono text-xs font-bold" style={{ color: accent.primary }}>
                            {data.year}
                        </span>
                    </div>
                    <p className="mt-8 text-5xl font-black tracking-tight text-white">
                        {formatNumber(data.headline.totalContributions)}
                    </p>
                    <p className="font-mono text-[9px] uppercase tracking-[0.24em] text-white/40">
                        contributions
                    </p>
                    <div className="mt-5 grid grid-cols-3 gap-2 border-t border-white/10 pt-3">
                        <div>
                            <p className="text-sm font-bold text-white">{data.headline.activeDays}</p>
                            <p className="text-[8px] uppercase tracking-wider text-white/35">active days</p>
                        </div>
                        <div>
                            <p className="text-sm font-bold text-white">{data.streaks.longest}d</p>
                            <p className="text-[8px] uppercase tracking-wider text-white/35">streak</p>
                        </div>
                        <div>
                            <p className="text-sm font-bold text-white">{data.headline.evergreenScore}</p>
                            <p className="text-[8px] uppercase tracking-wider text-white/35">evergreen</p>
                        </div>
                    </div>
                    <div className="mt-4 flex items-end justify-between">
                        <div>
                            <p className="text-sm font-bold text-white">{data.identity.archetype.title}</p>
                            <p className="font-mono text-[9px] text-white/40">@{data.gardener.username}</p>
                        </div>
                        <span className="text-xl">{data.identity.archetype.emoji}</span>
                    </div>
                </div>

                <p className="mt-5 text-center text-sm text-white/45">
                    {mode === 'owner'
                        ? 'One tap to make it yours to post.'
                        : `${data.gardener.name}'s year, kept evergreen.`}
                </p>
                {mode === 'public' && views ? (
                    <p className="mt-1 text-center font-mono text-[10px] uppercase tracking-wider text-white/25">
                        {formatNumber(views)} views
                    </p>
                ) : null}
            </div>

            <div className="space-y-2.5">
                {mode === 'owner' ? (
                    <button
                        type="button"
                        onClick={onShare}
                        className="flex w-full items-center justify-center gap-2 rounded-full px-5 py-3.5 text-sm font-bold text-black transition-transform active:scale-[0.98]"
                        style={{ backgroundColor: accent.primary, boxShadow: `0 12px 40px ${accent.glow}` }}
                    >
                        <Sparkles className="h-4 w-4" /> Share this year
                    </button>
                ) : (
                    <Link
                        to="/signup"
                        className="flex w-full items-center justify-center gap-2 rounded-full px-5 py-3.5 text-sm font-bold text-black transition-transform active:scale-[0.98]"
                        style={{ backgroundColor: accent.primary, boxShadow: `0 12px 40px ${accent.glow}` }}
                    >
                        <Sparkles className="h-4 w-4" /> Make your own Wrapped
                    </Link>
                )}
                <div className="flex gap-2.5">
                    <button
                        type="button"
                        onClick={onReplay}
                        className="flex flex-1 items-center justify-center gap-2 rounded-full border border-white/15 px-4 py-2.5 text-xs font-medium text-white/70 transition-colors hover:bg-white/[0.06]"
                    >
                        <Flame className="h-3.5 w-3.5" /> Replay
                    </button>
                    {mode === 'owner' && archiveHref ? (
                        <Link
                            to={archiveHref}
                            className="flex flex-1 items-center justify-center gap-2 rounded-full border border-white/15 px-4 py-2.5 text-xs font-medium text-white/70 transition-colors hover:bg-white/[0.06]"
                        >
                            <Github className="h-3.5 w-3.5" /> All years
                        </Link>
                    ) : null}
                </div>
            </div>
        </Shell>
    );
}

export const SLIDES: SlideDefinition[] = [
    { id: 'cover', title: 'Cover', Component: CoverSlide },
    { id: 'number', title: 'The big number', Component: BigNumberSlide },
    { id: 'garden', title: 'The garden', Component: HeatmapSlide },
    { id: 'streak', title: 'The streak', Component: StreakSlide },
    { id: 'peak', title: 'The peak', Component: PeakSlide },
    { id: 'craft', title: 'The craft', Component: CraftSlide },
    { id: 'work', title: 'The work', Component: WorkSlide },
    { id: 'collaboration', title: 'The collaboration', Component: CollaborationSlide },
    { id: 'delta', title: 'The delta', Component: DeltaSlide },
    { id: 'identity', title: 'The verdict', Component: IdentitySlide },
    { id: 'honours', title: 'The honours', Component: HonoursSlide },
    { id: 'final', title: 'The card', Component: FinalSlide },
];
