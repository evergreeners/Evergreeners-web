import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
    ArrowRight,
    ArrowUpRight,
    GitCommit,
    GitPullRequest,
    Github,
    MessageSquare,
    Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Logo } from '@/components/Logo';
import type { WrapSnapshotData } from '@/lib/wrapped/types';
import type { SceneId, ScenePalette } from '@/lib/wrapped/theme';
import { scenePalette } from '@/lib/wrapped/theme';
import {
    compactNumber,
    comparisonSentence,
    formatDateRange,
    formatLongDate,
    formatNumber,
    formatShortDate,
    monthAbbr,
    weekdayAbbr,
} from '@/lib/wrapped/format';
import { SceneBackdrop } from './scenes';
import { EvergreenSeal } from './EvergreenSeal';

export interface SlideProps {
    data: WrapSnapshotData;
    palette: ScenePalette;
    mode: 'owner' | 'public';
    views?: number;
    onShare?: () => void;
    onReplay?: () => void;
    archiveHref?: string;
}

export type SlideViewProps = Omit<SlideProps, 'palette'>;

export interface SlideDefinition {
    id: string;
    title: string;
    scene: SceneId;
    Component: (props: SlideViewProps) => JSX.Element;
}

// ─── Layout primitives ────────────────────────────────────────────────────────

function Frame({
    children,
    palette,
    scene,
    className,
    align = 'stretch',
    seed,
}: {
    children: ReactNode;
    palette: ScenePalette;
    scene: SceneId;
    className?: string;
    align?: 'center' | 'stretch';
    seed?: number;
}) {
    return (
        <section className="relative h-full w-full overflow-hidden" style={{ color: palette.ink }}>
            <SceneBackdrop scene={scene} palette={palette} seed={seed} />
            <div
                className={cn(
                    'relative z-10 flex h-full w-full flex-col overflow-y-auto no-scrollbar px-5 pb-16 pt-[74px] sm:px-8 lg:px-14 lg:pb-12 lg:pt-16',
                    align === 'center' && 'justify-center',
                    className,
                )}
            >
                <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col lg:justify-center">
                    {children}
                </div>
            </div>
        </section>
    );
}

function Eyebrow({ children, palette }: { children: ReactNode; palette: ScenePalette }) {
    return (
        <p
            className="mb-3 font-mono text-[10px] font-bold uppercase tracking-[0.3em] lg:mb-4 lg:text-[11px]"
            style={{ color: palette.accent }}
        >
            {children}
        </p>
    );
}

function Big({ children, className, style }: { children: ReactNode; className?: string; style?: React.CSSProperties }) {
    return (
        <div
            className={cn(
                'font-black leading-[0.85] tracking-[-0.055em] tabular-nums',
                className,
            )}
            style={style}
        >
            {children}
        </div>
    );
}

function Muted({ children, palette, className }: { children: ReactNode; palette: ScenePalette; className?: string }) {
    return <p className={cn('text-sm leading-relaxed lg:text-base', className)} style={{ color: palette.muted }}>{children}</p>;
}

function BrandBar({ palette, year, label }: { palette: ScenePalette; year: number; label?: string }) {
    return (
        <div className="mb-6 flex items-center justify-between gap-4 lg:mb-8">
            <div className="flex items-center gap-2.5">
                <span
                    className="flex h-8 w-8 items-center justify-center rounded-md border bg-black/30 lg:h-9 lg:w-9"
                    style={{ borderColor: `${palette.accent}44` }}
                >
                    <Logo className="h-5 w-5 lg:h-6 lg:w-6" />
                </span>
                <span className="font-mono text-[9px] font-bold uppercase tracking-[0.26em] lg:text-[10px]" style={{ color: palette.muted }}>
                    Evergreeners {label || 'Wrapped'}
                </span>
            </div>
            <span className="font-mono text-[10px] font-bold tracking-[0.22em]" style={{ color: palette.accent }}>
                {year}
            </span>
        </div>
    );
}

function useCountUp(value: number, duration = 1200): number {
    const reduced = useReducedMotion();
    const [shown, setShown] = useState(reduced ? value : 0);

    useEffect(() => {
        if (reduced) {
            setShown(value);
            return;
        }
        let frame = 0;
        const start = performance.now();
        const tick = (now: number) => {
            const progress = Math.min(1, (now - start) / duration);
            setShown(Math.round(value * (1 - (1 - progress) ** 3)));
            if (progress < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frame);
    }, [duration, reduced, value]);

    return shown;
}

function Avatar({
    src,
    name,
    size = 44,
    ring,
}: {
    src: string | null | undefined;
    name: string;
    size?: number;
    ring: string;
}) {
    return src ? (
        <img
            src={src}
            alt={name}
            width={size}
            height={size}
            loading="lazy"
            className="shrink-0 rounded-full object-cover"
            style={{ width: size, height: size, boxShadow: `0 0 0 2px ${ring}` }}
        />
    ) : (
        <span
            className="grid shrink-0 place-items-center rounded-full font-mono text-xs font-bold uppercase"
            style={{
                width: size,
                height: size,
                backgroundColor: `${ring}22`,
                color: ring,
                boxShadow: `0 0 0 2px ${ring}55`,
            }}
        >
            {name.slice(0, 1)}
        </span>
    );
}

function StatPill({ label, value, palette }: { label: string; value: string; palette: ScenePalette }) {
    return (
        <div
            className="rounded-lg border px-3 py-2.5 backdrop-blur-sm lg:px-4 lg:py-3"
            style={{ borderColor: `${palette.accent}26`, backgroundColor: 'rgba(0,0,0,0.28)' }}
        >
            <p className="font-mono text-[8px] font-bold uppercase tracking-[0.2em] lg:text-[9px]" style={{ color: palette.muted }}>
                {label}
            </p>
            <p className="mt-1 text-lg font-black tabular-nums lg:text-2xl" style={{ color: palette.ink }}>{value}</p>
        </div>
    );
}

// ─── 01 · Cover ───────────────────────────────────────────────────────────────

function CoverSlide({ data, palette }: SlideProps) {
    return (
        <Frame palette={palette} scene="dawn" align="center" seed={data.year}>
            <div className="flex flex-col items-center text-center">
                <span
                    className="mb-8 flex h-20 w-20 items-center justify-center rounded-2xl border bg-black/30 lg:h-24 lg:w-24"
                    style={{ borderColor: `${palette.accent}55`, boxShadow: `0 0 70px ${palette.accent}33` }}
                >
                    <Logo className="h-12 w-12 lg:h-14 lg:w-14" />
                </span>
                <Eyebrow palette={palette}>Evergreeners Wrapped</Eyebrow>
                <h1 className="text-[clamp(2.4rem,10vw,5.5rem)] font-black leading-[0.88] tracking-[-0.055em]">
                    Your year,
                    <br />
                    <span style={{ color: palette.accent }}>grown.</span>
                </h1>
                <Big className="mt-6 text-[clamp(3.4rem,17vw,9rem)] lg:mt-8" style={{ color: palette.ink }}>
                    {data.year}
                </Big>
                <div className="mt-7 flex items-center gap-3 rounded-full border bg-black/30 py-2 pl-2 pr-5" style={{ borderColor: `${palette.accent}30` }}>
                    <Avatar src={data.gardener.avatarUrl} name={data.gardener.name} size={38} ring={palette.accent} />
                    <div className="text-left">
                        <p className="text-sm font-bold leading-tight">{data.gardener.name}</p>
                        <p className="font-mono text-[10px] leading-tight" style={{ color: palette.muted }}>
                            @{data.gardener.username} · Evergreener since {data.gardener.joinedYear}
                        </p>
                    </div>
                </div>
                <p className="mt-8 font-mono text-[9px] uppercase tracking-[0.3em]" style={{ color: palette.muted }}>
                    23 moments · your Garden and your GitHub
                </p>
            </div>
        </Frame>
    );
}

// ─── 02 · Headline ────────────────────────────────────────────────────────────

function HeadlineSlide({ data, palette }: SlideProps) {
    const total = useCountUp(data.headline.totalContributions);
    const source = data.source === 'github' ? 'GitHub contribution graph' : 'your synced Garden calendar';

    return (
        <Frame palette={palette} scene="signal" align="center">
            <BrandBar palette={palette} year={data.year} />
            <Eyebrow palette={palette}>The headline</Eyebrow>
            <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-end lg:gap-14">
                <div>
                    <Big className="text-[clamp(4.5rem,26vw,15rem)]" style={{ color: palette.ink }}>
                        {formatNumber(total)}
                    </Big>
                    <p className="mt-2 text-2xl font-black tracking-tight lg:text-4xl" style={{ color: palette.accent }}>
                        contributions.
                    </p>
                </div>
                <div className="space-y-3">
                    <Muted palette={palette}>
                        Counted from {source}. Every commit, pull request, issue and review that touched a repository in {data.year}.
                    </Muted>
                    <div className="grid grid-cols-2 gap-2.5">
                        <StatPill label="Active days" value={`${data.headline.activeDays}`} palette={palette} />
                        <StatPill label="Days in scope" value={`${data.headline.daysInScope}`} palette={palette} />
                        <StatPill label="Consistency" value={`${data.headline.consistency}%`} palette={palette} />
                        <StatPill label="Garden score" value={`${data.headline.evergreenScore}`} palette={palette} />
                    </div>
                </div>
            </div>
        </Frame>
    );
}

// ─── 03 · Consistency ring ────────────────────────────────────────────────────

function ConsistencySlide({ data, palette }: SlideProps) {
    const value = useCountUp(data.headline.consistency);
    const circumference = 2 * Math.PI * 62;
    const offset = circumference - (Math.min(100, data.headline.consistency) / 100) * circumference;

    return (
        <Frame palette={palette} scene="orbit" align="center">
            <BrandBar palette={palette} year={data.year} />
            <div className="grid gap-8 lg:grid-cols-2 lg:items-center lg:gap-16">
                <div className="relative mx-auto h-56 w-56 shrink-0 lg:h-72 lg:w-72">
                    <svg viewBox="0 0 160 160" className="h-full w-full -rotate-90">
                        <circle cx="80" cy="80" r="62" fill="none" stroke={`${palette.accent}22`} strokeWidth="9" />
                        <circle
                            cx="80"
                            cy="80"
                            r="62"
                            fill="none"
                            stroke={palette.accent}
                            strokeWidth="9"
                            strokeLinecap="round"
                            strokeDasharray={circumference}
                            strokeDashoffset={offset}
                            style={{ transition: 'stroke-dashoffset 1.4s cubic-bezier(0.22,1,0.36,1)' }}
                        />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <Big className="text-6xl lg:text-7xl">{value}%</Big>
                        <span className="font-mono text-[9px] uppercase tracking-[0.24em]" style={{ color: palette.muted }}>of the year</span>
                    </div>
                </div>
                <div>
                    <Eyebrow palette={palette}>Your rhythm</Eyebrow>
                    <h2 className="text-[clamp(1.9rem,6vw,3.4rem)] font-black leading-[0.95] tracking-[-0.04em]">
                        {data.headline.activeDays} days you showed up.
                    </h2>
                    <Muted palette={palette} className="mt-4 max-w-md">
                        Out of {data.headline.daysInScope} days in scope. Consistency is not about the size of a day; it is about the return.
                    </Muted>
                    <div className="mt-6 grid grid-cols-2 gap-2.5">
                        <StatPill label="Best month" value={data.headline.bestMonth.label} palette={palette} />
                        <StatPill label="Favourite day" value={weekdayAbbr(data.headline.favouriteWeekday.weekday)} palette={palette} />
                    </div>
                </div>
            </div>
        </Frame>
    );
}

// ─── 04 · Longest streak ──────────────────────────────────────────────────────

function StreakSlide({ data, palette }: SlideProps) {
    const streak = data.streaks.longest;
    const range = formatDateRange(data.streaks.longestStart, data.streaks.longestEnd);

    return (
        <Frame palette={palette} scene="ember" align="center">
            <BrandBar palette={palette} year={data.year} />
            <Eyebrow palette={palette}>The long run</Eyebrow>
            <div className="grid gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:gap-14">
                <div>
                    <div className="flex items-end gap-3">
                        <Big className="text-[clamp(5rem,25vw,12rem)]" style={{ color: palette.accent }}>
                            {streak}
                        </Big>
                        <p className="pb-3 text-2xl font-black lg:pb-6 lg:text-4xl">days</p>
                    </div>
                    <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.24em]" style={{ color: palette.muted }}>
                        {range || 'No active run recorded'}
                    </p>
                </div>
                <div className="space-y-3">
                    <Muted palette={palette}>
                        {streak >= 30
                            ? `${streak} days in a row is not luck. Something kept pulling you back to the work.`
                            : streak > 0
                                ? 'Short runs still count. The return is the habit.'
                                : 'No streak this year — the calendar is still yours to fill.'}
                    </Muted>
                    <div className="grid grid-cols-2 gap-2.5">
                        <StatPill label="Streak at year end" value={`${data.streaks.yearEnd}d`} palette={palette} />
                        <StatPill label="Longest pause" value={`${data.streaks.longestGapDays}d`} palette={palette} />
                    </div>
                    <p className="font-mono text-[9px] leading-relaxed tracking-wide" style={{ color: palette.muted }}>
                        Counted inside {data.year} only, from your GitHub history start — so a January run is never cut short.
                    </p>
                </div>
            </div>
        </Frame>
    );
}

// ─── 05 · Calendar heatmap ────────────────────────────────────────────────────

function CalendarSlide({ data, palette }: SlideProps) {
    const [selected, setSelected] = useState<{ date: string; count: number } | null>(null);
    const year = data.year;
    const counts = useMemo(() => new Map(data.calendar.days.map((day) => [day.date, day.count])), [data.calendar.days]);
    const max = Math.max(1, ...data.calendar.days.map((day) => day.count));

    const weeks = useMemo(() => {
        const first = new Date(Date.UTC(year, 0, 1));
        const startOffset = first.getUTCDay();
        const cells: ({ date: string; count: number } | null)[][] = [];
        let current: ({ date: string; count: number } | null)[] = Array.from({ length: startOffset }, () => null);
        for (let day = 0; day < 366; day += 1) {
            const date = new Date(Date.UTC(year, 0, 1 + day));
            if (date.getUTCFullYear() !== year) break;
            const iso = date.toISOString().slice(0, 10);
            current.push({ date: iso, count: counts.get(iso) || 0 });
            if (current.length === 7) {
                cells.push(current);
                current = [];
            }
        }
        if (current.length) cells.push([...current, ...Array.from({ length: 7 - current.length }, () => null)]);
        return cells;
    }, [counts, year]);

    const shade = (count: number) => {
        if (count <= 0) return `${palette.accent}14`;
        const ratio = count / max;
        return `${palette.accent}${Math.round(40 + ratio * 200).toString(16).padStart(2, '0')}`;
    };

    return (
        <Frame palette={palette} scene="constellation" align="center">
            <BrandBar palette={palette} year={data.year} />
            <Eyebrow palette={palette}>The whole year at once</Eyebrow>
            <div className="grid gap-6 lg:grid-cols-[1.35fr_0.65fr] lg:items-center lg:gap-12">
                <div>
                    <div
                        className="flex gap-[3px] overflow-hidden rounded-md border p-2 lg:gap-1 lg:p-3"
                        style={{ borderColor: `${palette.accent}22`, backgroundColor: 'rgba(0,0,0,0.35)' }}
                    >
                        {weeks.map((week, weekIndex) => (
                            <motion.div
                                key={weekIndex}
                                initial={{ opacity: 0, scaleY: 0.4 }}
                                animate={{ opacity: 1, scaleY: 1 }}
                                transition={{ duration: 0.35, delay: Math.min(0.45, weekIndex * 0.008), ease: [0.22, 1, 0.36, 1] }}
                                className="grid flex-1 grid-rows-7 gap-[3px] lg:gap-1"
                            >
                                {week.map((day, dayIndex) =>
                                    day ? (
                                        <button
                                            key={day.date}
                                            type="button"
                                            onClick={() => setSelected(day)}
                                            onMouseEnter={() => setSelected(day)}
                                            aria-label={`${day.date}: ${day.count} contributions`}
                                            className="aspect-[1/1.35] w-full rounded-[1px] transition-transform hover:scale-[1.25]"
                                            style={{ backgroundColor: shade(day.count) }}
                                        />
                                    ) : (
                                        <span key={`empty-${dayIndex}`} className="aspect-square w-full" />
                                    ),
                                )}
                            </motion.div>
                        ))}
                    </div>
                    <div className="mt-3 flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.18em]" style={{ color: palette.muted }}>
                        <span>Jan</span>
                        <span>Apr</span>
                        <span>Jul</span>
                        <span>Oct</span>
                        <span>Dec</span>
                    </div>
                </div>
                <div className="rounded-xl border p-4 backdrop-blur-sm lg:p-5" style={{ borderColor: `${palette.accent}26`, backgroundColor: 'rgba(0,0,0,0.3)' }}>
                    <p className="font-mono text-[9px] uppercase tracking-[0.22em]" style={{ color: palette.accent }}>
                        {selected ? formatLongDate(selected.date) : 'Hover a square'}
                    </p>
                    <Big className="mt-2 text-4xl lg:text-5xl">
                        {selected ? formatNumber(selected.count) : data.headline.activeDays}
                    </Big>
                    <p className="mt-1 text-xs" style={{ color: palette.muted }}>
                        {selected ? 'contributions on that day' : 'active days this year'}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center gap-1.5">
                        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => (
                            <span
                                key={ratio}
                                className="h-2.5 w-2.5 rounded-[1px]"
                                style={{ backgroundColor: shade(ratio * max) }}
                            />
                        ))}
                        <span className="ml-1 font-mono text-[9px]" style={{ color: palette.muted }}>quiet → loud</span>
                    </div>
                </div>
            </div>
        </Frame>
    );
}

// ─── 06 · Months ──────────────────────────────────────────────────────────────

function MonthsSlide({ data, palette }: SlideProps) {
    const [selected, setSelected] = useState<number | null>(null);
    const monthly = data.calendar.monthly;
    const max = Math.max(1, ...monthly.map((month) => month.total));
    const active = selected !== null ? monthly[selected] : null;

    return (
        <Frame palette={palette} scene="terrace">
            <BrandBar palette={palette} year={data.year} />
            <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
                <div>
                    <Eyebrow palette={palette}>Month by month</Eyebrow>
                    <h2 className="text-[clamp(1.7rem,5.5vw,3rem)] font-black leading-[0.95] tracking-[-0.04em]">
                        {active ? `${active.label} had ${formatNumber(active.total)}.` : `Your loudest month was ${data.headline.bestMonth.label}.`}
                    </h2>
                </div>
                <p className="font-mono text-[10px] uppercase tracking-[0.2em]" style={{ color: palette.muted }}>
                    {formatNumber(data.headline.bestMonth.total)} peak
                </p>
            </div>
            <div className="flex flex-1 items-end gap-1.5 lg:gap-2.5" style={{ minHeight: 180 }}>
                {monthly.map((month, index) => {
                    const height = Math.max(4, (month.total / max) * 100);
                    const isBest = month.month === data.headline.bestMonth.month;
                    return (
                        <button
                            key={month.month}
                            type="button"
                            onClick={() => setSelected(index === selected ? null : index)}
                            onMouseEnter={() => setSelected(index)}
                            className="group flex h-full flex-1 flex-col justify-end gap-2"
                            aria-label={`${month.label}: ${month.total} contributions`}
                        >
                            <motion.span
                                initial={{ scaleY: 0 }}
                                animate={{ scaleY: 1 }}
                                transition={{ duration: 0.65, delay: 0.08 + index * 0.04, ease: [0.22, 1, 0.36, 1] }}
                                className="w-full origin-bottom rounded-t-[3px] transition-colors duration-300"
                                style={{
                                    height: `${height}%`,
                                    minHeight: 6,
                                    backgroundColor: isBest ? palette.accent : `${palette.accent}55`,
                                    boxShadow: selected === index ? `0 0 0 1px ${palette.ink}` : undefined,
                                }}
                            />
                            <span className="font-mono text-[8px] uppercase tracking-wider lg:text-[10px]" style={{ color: isBest ? palette.accent : palette.muted }}>
                                {monthAbbr(month.month).slice(0, 1)}
                                <span className="hidden lg:inline">{monthAbbr(month.month).slice(1)}</span>
                            </span>
                        </button>
                    );
                })}
            </div>
            <p className="mt-4 font-mono text-[9px] uppercase tracking-[0.2em]" style={{ color: palette.muted }}>
                Tap a month · {active ? `${formatNumber(active.total)} contributions` : 'the shape of your year'}
            </p>
        </Frame>
    );
}

// ─── 07 · Weekday rhythm ──────────────────────────────────────────────────────

function RhythmSlide({ data, palette }: SlideProps) {
    const weekdays = data.calendar.weekdays;
    const max = Math.max(1, ...weekdays.map((day) => day.total));
    const favourite = data.headline.favouriteWeekday;

    return (
        <Frame palette={palette} scene="rhythm" align="center">
            <BrandBar palette={palette} year={data.year} />
            <div className="grid gap-7 lg:grid-cols-[0.9fr_1.1fr] lg:items-center lg:gap-14">
                <div>
                    <Eyebrow palette={palette}>Your week has a shape</Eyebrow>
                    <h2 className="text-[clamp(1.9rem,6vw,3.4rem)] font-black leading-[0.95] tracking-[-0.04em]">
                        {favourite.label} is your day.
                    </h2>
                    <Muted palette={palette} className="mt-3">
                        {formatNumber(favourite.total)} contributions landed on {favourite.label}s — your most reliable slot in the week.
                    </Muted>
                </div>
                <div className="space-y-2.5">
                    {weekdays.map((day, index) => (
                        <div key={day.weekday} className="flex items-center gap-3">
                            <span className="w-9 font-mono text-[10px] uppercase tracking-wider" style={{ color: palette.muted }}>
                                {weekdayAbbr(day.weekday)}
                            </span>
                            <div className="h-3.5 flex-1 overflow-hidden rounded-[2px]" style={{ backgroundColor: `${palette.accent}14` }}>
                                <motion.div
                                    initial={{ scaleX: 0 }}
                                    animate={{ scaleX: 1 }}
                                    transition={{ duration: 0.65, delay: 0.1 + index * 0.055, ease: [0.22, 1, 0.36, 1] }}
                                    className="h-full origin-left rounded-[2px]"
                                    style={{
                                        width: `${Math.max(3, (day.total / max) * 100)}%`,
                                        backgroundColor: day.weekday === favourite.weekday ? palette.accent : `${palette.accent}66`,
                                    }}
                                />
                            </div>
                            <span className="w-12 text-right font-mono text-[10px] tabular-nums" style={{ color: palette.muted }}>
                                {compactNumber(day.total)}
                            </span>
                        </div>
                    ))}
                </div>
            </div>
        </Frame>
    );
}

// ─── 08 · Peaks ───────────────────────────────────────────────────────────────

function PeaksSlide({ data, palette }: SlideProps) {
    const records = data.records;
    const topDays = records?.topDays || [];
    const busiest = data.headline.busiestDay;

    return (
        <Frame palette={palette} scene="peak" align="center">
            <BrandBar palette={palette} year={data.year} />
            <Eyebrow palette={palette}>The peaks</Eyebrow>
            <div className="grid gap-8 lg:grid-cols-[1fr_1fr] lg:items-center lg:gap-14">
                <div>
                    <Big className="text-[clamp(3.6rem,15vw,7rem)]">{formatNumber(busiest.count)}</Big>
                    <p className="mt-1 text-lg font-bold lg:text-2xl">on {formatLongDate(busiest.date)}</p>
                    <Muted palette={palette} className="mt-3 max-w-sm">
                        Your single busiest day. {records?.busiestWeek ? `The week of ${formatShortDate(records.busiestWeek.start)} carried ${formatNumber(records.busiestWeek.total)} in total.` : ''}
                    </Muted>
                </div>
                <div className="space-y-2">
                    {topDays.map((day, index) => (
                        <div
                            key={day.date}
                            className="flex items-center gap-3 rounded-lg border px-3 py-2.5"
                            style={{ borderColor: `${palette.accent}1f`, backgroundColor: 'rgba(0,0,0,0.25)' }}
                        >
                            <span className="font-mono text-[10px]" style={{ color: palette.accent }}>{String(index + 1).padStart(2, '0')}</span>
                            <span className="flex-1 text-sm font-semibold">{formatLongDate(day.date)}</span>
                            <span className="font-mono text-sm tabular-nums" style={{ color: palette.accent }}>{formatNumber(day.count)}</span>
                        </div>
                    ))}
                </div>
            </div>
        </Frame>
    );
}

// ─── 09 · Languages ───────────────────────────────────────────────────────────

function LanguagesSlide({ data, palette }: SlideProps) {
    const languages = data.languages.slice(0, 6);
    if (languages.length === 0) {
        return (
            <Frame palette={palette} scene="prism" align="center">
                <BrandBar palette={palette} year={data.year} />
                <Eyebrow palette={palette}>The craft</Eyebrow>
                <h2 className="text-3xl font-black">No language data recorded.</h2>
                <Muted palette={palette} className="mt-3">Reconnect GitHub and regenerate to fill this room.</Muted>
            </Frame>
        );
    }

    return (
        <Frame palette={palette} scene="prism" align="center">
            <BrandBar palette={palette} year={data.year} />
            <Eyebrow palette={palette}>The craft</Eyebrow>
            <div className="grid gap-8 lg:grid-cols-[0.85fr_1.15fr] lg:items-center lg:gap-14">
                <div>
                    <Big className="text-[clamp(2.6rem,9vw,4.6rem)] leading-[0.9]">{languages[0].name}</Big>
                    <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.22em]" style={{ color: palette.accent }}>
                        carried {languages[0].percent}% of your year
                    </p>
                    <motion.div
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: 0.75, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
                        className="mt-5 flex h-3 origin-left overflow-hidden rounded-[2px]"
                    >
                        {languages.map((language) => (
                            <span
                                key={language.name}
                                style={{ width: `${Math.max(3, language.percent)}%`, backgroundColor: language.color }}
                                title={`${language.name} ${language.percent}%`}
                            />
                        ))}
                    </motion.div>
                </div>
                <div className="space-y-3">
                    {languages.map((language) => (
                        <div key={language.name}>
                            <div className="flex items-center justify-between text-sm">
                                <span className="flex items-center gap-2 font-semibold">
                                    <span className="h-2.5 w-2.5 rounded-[1px]" style={{ backgroundColor: language.color }} />
                                    {language.name}
                                </span>
                                <span className="font-mono text-xs tabular-nums" style={{ color: palette.muted }}>{language.percent}%</span>
                            </div>
                            <div className="mt-1 h-1.5 overflow-hidden rounded-[1px]" style={{ backgroundColor: `${palette.accent}12` }}>
                                <div
                                    className="h-full rounded-[1px]"
                                    style={{ width: `${Math.max(2, (language.percent / (languages[0].percent || 1)) * 100)}%`, backgroundColor: language.color }}
                                />
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </Frame>
    );
}

// ─── 10 · Repositories ────────────────────────────────────────────────────────

function RepositoriesSlide({ data, palette }: SlideProps) {
    const repositories = data.repositories.slice(0, 5);
    return (
        <Frame palette={palette} scene="archive">
            <BrandBar palette={palette} year={data.year} />
            <Eyebrow palette={palette}>The rooms you worked in</Eyebrow>
            <h2 className="mb-5 text-[clamp(1.7rem,5.5vw,3rem)] font-black leading-[0.95] tracking-[-0.04em]">
                {repositories.length} repositories carried the year.
            </h2>
            <div className="grid gap-2.5 lg:grid-cols-2 lg:gap-3">
                {repositories.map((repo, index) => (
                    <a
                        key={repo.nameWithOwner}
                        href={repo.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="group flex items-center gap-3 rounded-xl border px-3.5 py-3 transition-colors lg:px-4 lg:py-4"
                        style={{ borderColor: `${palette.accent}1f`, backgroundColor: 'rgba(0,0,0,0.28)' }}
                    >
                        <span className="font-mono text-[10px]" style={{ color: palette.accent }}>{String(index + 1).padStart(2, '0')}</span>
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold lg:text-base">{repo.nameWithOwner}</p>
                            <p className="mt-0.5 flex items-center gap-2 font-mono text-[9px]" style={{ color: palette.muted }}>
                                {repo.language ? (
                                    <span className="flex items-center gap-1">
                                        <span className="h-2 w-2 rounded-[1px]" style={{ backgroundColor: repo.color || palette.accent }} />
                                        {repo.language}
                                    </span>
                                ) : null}
                                {repo.stars > 0 ? <span>{compactNumber(repo.stars)} stars</span> : null}
                            </p>
                        </div>
                        <span className="font-mono text-xs tabular-nums" style={{ color: palette.accent }}>
                            {repo.contributions > 0 ? formatNumber(repo.contributions) : 'synced'}
                        </span>
                        <ArrowUpRight className="h-3.5 w-3.5 opacity-40 transition-opacity group-hover:opacity-100" />
                    </a>
                ))}
            </div>
        </Frame>
    );
}

// ─── 11 · Collaboration mix ───────────────────────────────────────────────────

function CollaborationSlide({ data, palette }: SlideProps) {
    const { breakdown } = data;
    const stats = [
        { label: 'Commits', value: breakdown.commits, icon: GitCommit },
        { label: 'Pull requests', value: breakdown.pullRequests, icon: GitPullRequest },
        { label: 'Issues', value: breakdown.issues, icon: MessageSquare },
        { label: 'Reviews', value: breakdown.reviews, icon: Users },
    ];
    const social = breakdown.pullRequests + breakdown.issues + breakdown.reviews;

    return (
        <Frame palette={palette} scene="flow" align="center">
            <BrandBar palette={palette} year={data.year} />
            <Eyebrow palette={palette}>Beyond the commit</Eyebrow>
            <h2 className="mb-6 text-[clamp(1.8rem,6vw,3.2rem)] font-black leading-[0.95] tracking-[-0.04em]">
                {social > 0 ? `${formatNumber(social)} moments of working with people.` : 'A year of deep, solo craft.'}
            </h2>
            <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3">
                {stats.map((stat) => (
                    <div
                        key={stat.label}
                        className="rounded-xl border p-3.5 lg:p-5"
                        style={{ borderColor: `${palette.accent}22`, backgroundColor: 'rgba(0,0,0,0.28)' }}
                    >
                        <stat.icon className="h-4 w-4" style={{ color: palette.accent }} />
                        <Big className="mt-3 text-3xl lg:text-5xl">{formatNumber(stat.value)}</Big>
                        <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.18em]" style={{ color: palette.muted }}>{stat.label}</p>
                    </div>
                ))}
            </div>
            <p className="mt-5 font-mono text-[9px] uppercase tracking-[0.2em]" style={{ color: palette.muted }}>
                {breakdown.restricted > 0 ? `${formatNumber(breakdown.restricted)} private contributions included` : 'All contributions counted'}
            </p>
        </Frame>
    );
}

// ─── 12 · Signature work ──────────────────────────────────────────────────────

function SignatureSlide({ data, palette }: SlideProps) {
    const { popularIssue, popularPullRequest } = data.highlights;
    return (
        <Frame palette={palette} scene="spotlight" align="center">
            <BrandBar palette={palette} year={data.year} />
            <Eyebrow palette={palette}>The ones that mattered</Eyebrow>
            <div className="grid gap-3 lg:grid-cols-2 lg:gap-4">
                {[
                    { label: 'Signature pull request', item: popularPullRequest, icon: GitPullRequest },
                    { label: 'Signature issue', item: popularIssue, icon: MessageSquare },
                ].map(({ label, item, icon: Icon }) => (
                    <a
                        key={label}
                        href={item?.url || '#'}
                        target="_blank"
                        rel="noreferrer noopener"
                        className={cn(
                            'flex flex-col rounded-2xl border p-4 transition-colors lg:p-5',
                            !item && 'pointer-events-none opacity-60',
                        )}
                        style={{ borderColor: `${palette.accent}26`, backgroundColor: 'rgba(0,0,0,0.32)' }}
                    >
                        <div className="mb-3 flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.2em]" style={{ color: palette.accent }}>
                            <Icon className="h-3.5 w-3.5" />
                            {label}
                        </div>
                        <p className="line-clamp-3 text-base font-bold leading-snug lg:text-xl">
                            {item?.title || 'No standout activity recorded for this year.'}
                        </p>
                        <p className="mt-auto pt-3 font-mono text-[9px]" style={{ color: palette.muted }}>
                            {item?.repo || 'GitHub'}
                        </p>
                    </a>
                ))}
            </div>
            <Muted palette={palette} className="mt-5 max-w-2xl">
                GitHub picks these from the most-discussed work you touched this year — the threads where your name carried furthest.
            </Muted>
        </Frame>
    );
}

// ─── 13 · GitHub twin ─────────────────────────────────────────────────────────

function TwinSlide({ data, palette }: SlideProps) {
    const profile = data.profile;
    if (!profile) {
        return (
            <Frame palette={palette} scene="twin" align="center">
                <BrandBar palette={palette} year={data.year} />
                <Eyebrow palette={palette}>The GitHub twin</Eyebrow>
                <h2 className="text-[clamp(1.9rem,6vw,3.2rem)] font-black leading-[0.95] tracking-[-0.04em]">
                    This wrap came from your synced Garden, not GitHub.
                </h2>
                <Muted palette={palette} className="mt-4 max-w-lg">
                    Reconnect GitHub and regenerate {data.year} to unlock the twin profile: account age, stars, followers, organizations and lifetime merged work.
                </Muted>
                <Link
                    to="/settings"
                    className="mt-6 inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold"
                    style={{ backgroundColor: palette.accent, color: '#04120c' }}
                >
                    <Github className="h-4 w-4" /> Connect GitHub
                </Link>
            </Frame>
        );
    }

    const facts = [
        { label: 'Account age', value: profile.accountAgeYears !== null ? `${profile.accountAgeYears}y` : '—' },
        { label: 'Public repos', value: formatNumber(profile.publicRepos) },
        { label: 'Followers', value: formatNumber(profile.followers) },
        { label: 'Following', value: formatNumber(profile.following) },
        { label: 'Stars earned', value: formatNumber(profile.totalStars) },
        { label: 'Top repo stars', value: profile.topStarredRepos[0] ? formatNumber(profile.topStarredRepos[0].stars) : '—' },
    ];

    return (
        <Frame palette={palette} scene="twin">
            <BrandBar palette={palette} year={data.year} label="Twin" />
            <div className="grid gap-7 lg:grid-cols-[0.85fr_1.15fr] lg:items-center lg:gap-12">
                <div>
                    <Eyebrow palette={palette}>The GitHub twin</Eyebrow>
                    <h2 className="text-[clamp(1.9rem,6vw,3.4rem)] font-black leading-[0.95] tracking-[-0.04em]">
                        @{profile.login}
                    </h2>
                    <p className="mt-2 font-mono text-[10px] uppercase tracking-[0.2em]" style={{ color: palette.muted }}>
                        {profile.createdAt ? `on GitHub since ${formatLongDate(profile.createdAt)}` : 'GitHub identity'}
                    </p>
                    <div className="mt-4 flex flex-wrap gap-1.5">
                        {profile.organizations.slice(0, 6).map((org) => (
                            <span
                                key={org.login}
                                className="flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold"
                                style={{ borderColor: `${palette.accent}33`, color: palette.muted }}
                            >
                                {org.avatarUrl ? (
                                    <img src={org.avatarUrl} alt="" className="h-4 w-4 rounded-sm" loading="lazy" />
                                ) : null}
                                {org.login}
                            </span>
                        ))}
                    </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-3 lg:gap-3">
                    {facts.map((fact) => (
                        <StatPill key={fact.label} label={fact.label} value={fact.value} palette={palette} />
                    ))}
                </div>
            </div>
            {profile.topStarredRepos.length > 0 ? (
                <div className="mt-6">
                    <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.24em]" style={{ color: palette.accent }}>Most starred work</p>
                    <div className="flex flex-wrap gap-2">
                        {profile.topStarredRepos.slice(0, 4).map((repo) => (
                            <a
                                key={repo.nameWithOwner}
                                href={repo.url}
                                target="_blank"
                                rel="noreferrer noopener"
                                className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold"
                                style={{ borderColor: `${palette.accent}26`, backgroundColor: 'rgba(0,0,0,0.28)' }}
                            >
                                {repo.nameWithOwner}
                                <span className="font-mono text-[10px]" style={{ color: palette.accent }}>{compactNumber(repo.stars)}</span>
                            </a>
                        ))}
                    </div>
                </div>
            ) : null}
        </Frame>
    );
}

// ─── 14 · Twin contrast ───────────────────────────────────────────────────────

function MirrorSlide({ data, palette }: SlideProps) {
    const profile = data.profile;
    const lifetime = profile?.lifetime;
    const here = [
        { label: 'Contributions', value: formatNumber(data.headline.totalContributions) },
        { label: 'Active days', value: formatNumber(data.headline.activeDays) },
        { label: 'Garden score', value: formatNumber(data.headline.evergreenScore) },
        { label: 'Longest streak', value: `${data.streaks.longest}d` },
    ];
    const there = [
        { label: 'Merged PRs', value: lifetime ? formatNumber(lifetime.mergedPullRequests) : '—' },
        { label: 'Issues opened', value: lifetime ? formatNumber(lifetime.issues) : '—' },
        { label: 'PRs reviewed', value: lifetime ? formatNumber(lifetime.reviews) : '—' },
        { label: 'Stars earned', value: profile ? formatNumber(profile.totalStars) : '—' },
    ];

    return (
        <Frame palette={palette} scene="mirror" align="center">
            <BrandBar palette={palette} year={data.year} label="Twin" />
            <Eyebrow palette={palette}>Two sides of the same Evergreener</Eyebrow>
            <div className="grid gap-3 lg:grid-cols-2 lg:gap-5">
                {[
                    { title: 'Here, in the Garden', sub: `${data.year} inside Evergreeners`, rows: here, accent: palette.accent },
                    { title: 'There, on GitHub', sub: 'lifetime public footprint', rows: there, accent: palette.secondary },
                ].map((side) => (
                    <div
                        key={side.title}
                        className="rounded-2xl border p-4 lg:p-5"
                        style={{ borderColor: `${palette.accent}26`, backgroundColor: 'rgba(0,0,0,0.3)' }}
                    >
                        <p className="text-sm font-black lg:text-base">{side.title}</p>
                        <p className="mb-3 font-mono text-[9px] uppercase tracking-[0.18em]" style={{ color: palette.muted }}>{side.sub}</p>
                        <div className="space-y-2">
                            {side.rows.map((row) => (
                                <div key={row.label} className="flex items-center justify-between border-b pb-1.5 text-sm" style={{ borderColor: `${palette.accent}14` }}>
                                    <span style={{ color: palette.muted }}>{row.label}</span>
                                    <span className="font-mono text-sm font-bold tabular-nums">{row.value}</span>
                                </div>
                            ))}
                        </div>
                    </div>
                ))}
            </div>
            <Muted palette={palette} className="mt-4 text-center">
                {profile
                    ? 'The Garden measures this year. GitHub keeps the lifetime ledger.'
                    : 'Connect GitHub to complete the other half of this mirror.'}
            </Muted>
        </Frame>
    );
}

// ─── 15 · People ──────────────────────────────────────────────────────────────

const FLOAT_ANCHORS: { x: number; y: number; float: string; duration: string }[] = [
    { x: 50, y: 46, float: 'wrap-float-c', duration: '7s' },
    { x: 25, y: 24, float: 'wrap-float-a', duration: '8s' },
    { x: 75, y: 22, float: 'wrap-float-b', duration: '9s' },
    { x: 24, y: 70, float: 'wrap-float-b', duration: '7.8s' },
    { x: 75, y: 72, float: 'wrap-float-a', duration: '8.6s' },
    { x: 50, y: 14, float: 'wrap-float-c', duration: '6.8s' },
    { x: 50, y: 84, float: 'wrap-float-a', duration: '9.2s' },
    { x: 34, y: 48, float: 'wrap-float-b', duration: '7.4s' },
];

function PeopleSlide({ data, palette }: SlideProps) {
    const collaborators = (data.collaborators || []).slice(0, 8);

    if (collaborators.length === 0) {
        return (
            <Frame palette={palette} scene="chorus" align="center">
                <BrandBar palette={palette} year={data.year} />
                <Eyebrow palette={palette}>The people</Eyebrow>
                <h2 className="text-[clamp(1.9rem,6vw,3.2rem)] font-black leading-[0.95] tracking-[-0.04em]">
                    No review threads to trace this year.
                </h2>
                <Muted palette={palette} className="mt-4 max-w-lg">
                    Collaborators appear when you share commits, reviews, or PR threads on GitHub.
                </Muted>
            </Frame>
        );
    }

    return (
        <Frame palette={palette} scene="chorus">
            <BrandBar palette={palette} year={data.year} />
            <Eyebrow palette={palette}>The people in your year</Eyebrow>
            <h2 className="mb-3 text-[clamp(1.7rem,5vw,2.7rem)] font-black leading-[0.95] tracking-[-0.04em]">
                {collaborators.length === 1 ? 'One name kept showing up.' : `${collaborators.length} names floated through your year.`}
            </h2>
            <div className="relative mt-2 flex-1 min-h-[340px] lg:min-h-[380px]">
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
                    <circle cx="50" cy="48" r="24" fill="none" stroke={palette.accent} strokeOpacity="0.14" strokeWidth="0.3" strokeDasharray="1.5 1.5" />
                    <circle cx="50" cy="48" r="40" fill="none" stroke={palette.accent} strokeOpacity="0.09" strokeWidth="0.3" />
                    {collaborators.map((person, index) => {
                        const pos = FLOAT_ANCHORS[index % FLOAT_ANCHORS.length];
                        return (
                            <line
                                key={person.login}
                                x1="50"
                                y1="48"
                                x2={pos.x}
                                y2={pos.y}
                                stroke={palette.accent}
                                strokeOpacity="0.18"
                                strokeWidth="0.3"
                                strokeDasharray="1 1.2"
                            />
                        );
                    })}
                </svg>
                {collaborators.map((person, index) => {
                    const pos = FLOAT_ANCHORS[index % FLOAT_ANCHORS.length];
                    const isLead = index === 0;
                    return (
                        <motion.a
                            key={person.login}
                            href={person.url}
                            target="_blank"
                            rel="noreferrer noopener"
                            initial={{ opacity: 0, scale: 0.45 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ duration: 0.55, delay: 0.1 + index * 0.07, ease: [0.22, 1, 0.36, 1] }}
                            className="absolute -translate-x-1/2 -translate-y-1/2"
                            style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                        >
                            <div
                                className={cn(
                                    pos.float,
                                    'flex items-center gap-1.5 rounded-full border px-2 py-1 backdrop-blur-md transition hover:scale-105 sm:gap-2.5 sm:px-3 sm:py-1.5',
                                    isLead ? 'px-3 py-1.5 shadow-[0_0_28px_rgba(0,0,0,0.45)] sm:px-4 sm:py-2' : '',
                                )}
                                style={{
                                    animationDuration: pos.duration,
                                    animationDelay: `${index * 0.4}s`,
                                    borderColor: isLead ? `${palette.accent}66` : `${palette.accent}2e`,
                                    backgroundColor: isLead ? 'rgba(0,0,0,0.58)' : 'rgba(0,0,0,0.42)',
                                }}
                            >
                                <Avatar
                                    src={person.avatarUrl}
                                    name={person.name || person.login}
                                    size={isLead ? 42 : 30}
                                    ring={palette.accent}
                                />
                                <div className="min-w-0">
                                    <p className="max-w-[82px] truncate text-[11px] font-bold leading-tight sm:max-w-[120px] sm:text-xs lg:max-w-[140px]">
                                        {person.name || person.login}
                                    </p>
                                    <p className="max-w-[82px] truncate font-mono text-[8px] sm:max-w-none sm:text-[9px]" style={{ color: palette.accent }}>
                                        @{person.login} · {person.interactions}
                                    </p>
                                </div>
                            </div>
                        </motion.a>
                    );
                })}
            </div>
        </Frame>
    );
}

// ─── 15b · Close friends ──────────────────────────────────────────────────────

function friendLabel(kind: 'close-friend' | 'mutual' | 'watchlist' | 'collaborator'): string {
    switch (kind) {
        case 'close-friend': return 'Close friend';
        case 'mutual': return 'Mutual';
        case 'watchlist': return 'Watchlist';
        default: return 'Collaborator';
    }
}

function FriendsSlide({ data, palette }: SlideProps) {
    const friends = (data.friends && data.friends.length > 0
        ? data.friends
        : (data.collaborators || []).map((c) => ({
            login: c.login,
            name: c.name,
            avatarUrl: c.avatarUrl,
            url: c.url,
            kind: (c.mutual ? 'mutual' : 'collaborator') as 'mutual' | 'collaborator',
            interactions: c.interactions,
            onEvergreeners: c.onEvergreeners,
        }))
    ).slice(0, 6);

    if (friends.length === 0) {
        return (
            <Frame palette={palette} scene="friends" align="center">
                <BrandBar palette={palette} year={data.year} />
                <Eyebrow palette={palette}>Close friends</Eyebrow>
                <h2 className="text-[clamp(1.9rem,6vw,3.2rem)] font-black leading-[0.95] tracking-[-0.04em]">
                    Your inner circle is waiting to be grown.
                </h2>
                <Muted palette={palette} className="mt-4 max-w-lg">
                    Follow Evergreeners on The Eye or build together on GitHub to surface your close friends here next year.
                </Muted>
            </Frame>
        );
    }

    const strongSignalCount = friends.filter((f) => f.kind === 'close-friend' || f.kind === 'mutual' || f.interactions >= 2).length;
    const hasHeroCenter = strongSignalCount > 0;
    const heading = hasHeroCenter ? 'The ones who built beside you.' : 'The circle you kept close.';

    return (
        <Frame palette={palette} scene="friends">
            <BrandBar palette={palette} year={data.year} />
            <Eyebrow palette={palette}>Close friends</Eyebrow>
            <h2 className="mb-3 text-[clamp(1.7rem,5vw,2.7rem)] font-black leading-[0.95] tracking-[-0.04em]">
                {heading}
            </h2>
            <div className="relative mt-2 flex-1 min-h-[340px] lg:min-h-[380px]">
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
                    <circle cx="50" cy="48" r="22" fill="none" stroke={palette.accent} strokeOpacity="0.16" strokeWidth="0.3" />
                    <circle cx="50" cy="48" r="38" fill="none" stroke={palette.accent} strokeOpacity="0.1" strokeWidth="0.3" strokeDasharray="1.4 1.4" />
                    {friends.map((friend, index) => {
                        const pos = FLOAT_ANCHORS[(hasHeroCenter ? index : index + 1) % FLOAT_ANCHORS.length];
                        return (
                            <line
                                key={friend.login}
                                x1="50"
                                y1="48"
                                x2={pos.x}
                                y2={pos.y}
                                stroke={palette.accent}
                                strokeOpacity="0.2"
                                strokeWidth="0.3"
                            />
                        );
                    })}
                </svg>
                {friends.map((friend, index) => {
                    const pos = FLOAT_ANCHORS[(hasHeroCenter ? index : index + 1) % FLOAT_ANCHORS.length];
                    const isHero = hasHeroCenter && index === 0;
                    return (
                        <motion.a
                            key={friend.login}
                            href={friend.url}
                            target="_blank"
                            rel="noreferrer noopener"
                            initial={{ opacity: 0, scale: 0.4 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={{ duration: 0.55, delay: 0.1 + index * 0.08, ease: [0.22, 1, 0.36, 1] }}
                            className="absolute -translate-x-1/2 -translate-y-1/2"
                            style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                        >
                            <div
                                className={cn(
                                    pos.float,
                                    'flex items-center gap-1.5 rounded-full border backdrop-blur-md transition hover:scale-105 sm:gap-2.5',
                                    isHero ? 'px-3 py-1.5 shadow-[0_0_36px_rgba(0,0,0,0.55)] sm:px-4 sm:py-2.5' : 'px-2 py-1 sm:px-3 sm:py-1.5',
                                )}
                                style={{
                                    animationDuration: pos.duration,
                                    animationDelay: `${index * 0.35}s`,
                                    borderColor: isHero ? `${palette.accent}77` : `${palette.accent}33`,
                                    backgroundColor: isHero ? 'rgba(0,0,0,0.62)' : 'rgba(0,0,0,0.44)',
                                }}
                            >
                                <Avatar
                                    src={friend.avatarUrl}
                                    name={friend.name || friend.login}
                                    size={isHero ? 48 : 32}
                                    ring={palette.accent}
                                />
                                <div className="min-w-0">
                                    <p className="max-w-[84px] truncate text-[11px] font-bold leading-tight sm:max-w-[125px] sm:text-xs lg:max-w-[155px]">
                                        {friend.name || friend.login}
                                    </p>
                                    <p className="max-w-[84px] truncate font-mono text-[8px] sm:max-w-none sm:text-[9px]" style={{ color: palette.accent }}>
                                        @{friend.login} · {friendLabel(friend.kind)}
                                        {friend.onEvergreeners ? ' · EG' : ''}
                                    </p>
                                </div>
                            </div>
                        </motion.a>
                    );
                })}
            </div>
        </Frame>
    );
}

// ─── 16 · Standing ────────────────────────────────────────────────────────────

function StandingSlide({ data, palette }: SlideProps) {
    const standing = data.standing;

    if (!standing) {
        return (
            <Frame palette={palette} scene="arena" align="center">
                <BrandBar palette={palette} year={data.year} />
                <Eyebrow palette={palette}>Garden standings</Eyebrow>
                <h2 className="text-[clamp(1.9rem,6vw,3.2rem)] font-black leading-[0.95] tracking-[-0.04em]">
                    Not enough wraps yet to rank {data.year}.
                </h2>
                <Muted palette={palette} className="mt-4 max-w-lg">
                    Standings appear once other Evergreeners generate their {data.year} wrap. Yours is already counted.
                </Muted>
            </Frame>
        );
    }

    return (
        <Frame palette={palette} scene="arena">
            <BrandBar palette={palette} year={data.year} />
            <div className="grid gap-7 lg:grid-cols-[0.9fr_1.1fr] lg:items-center lg:gap-12">
                <div>
                    <Eyebrow palette={palette}>
                        {standing.basis === 'year' ? `Garden standings · ${data.year}` : 'All-time Garden standings'}
                    </Eyebrow>
                    <div className="flex items-end gap-3">
                        <Big className="text-[clamp(4rem,16vw,8rem)]" style={{ color: palette.accent }}>#{standing.rank}</Big>
                        <p className="pb-2 text-sm font-bold lg:pb-4 lg:text-base" style={{ color: palette.muted }}>
                            of {standing.totalRanked}
                        </p>
                    </div>
                    <p className="mt-2 text-lg font-bold lg:text-2xl">
                        Ahead of {standing.percentile}% of wrapped Evergreeners.
                    </p>
                    {standing.basis === 'lifetime' ? (
                        <p className="mt-2 font-mono text-[9px] uppercase tracking-[0.18em]" style={{ color: palette.muted }}>
                            All-time public contributions · {data.year} wraps are still filling in
                        </p>
                    ) : null}
                    {standing.leader ? (
                        <div className="mt-5 flex items-center gap-3 rounded-xl border p-3" style={{ borderColor: `${palette.accent}26`, backgroundColor: 'rgba(0,0,0,0.3)' }}>
                            <Avatar src={standing.leader.avatarUrl} name={standing.leader.name} size={38} ring={palette.accent} />
                            <div>
                                <p className="font-mono text-[9px] uppercase tracking-[0.2em]" style={{ color: palette.muted }}>Leading the Garden</p>
                                <p className="text-sm font-bold">{standing.leader.name} · {formatNumber(standing.leader.total)}</p>
                            </div>
                        </div>
                    ) : null}
                </div>
                <div>
                    <p className="mb-2 font-mono text-[9px] uppercase tracking-[0.24em]" style={{ color: palette.accent }}>Closest rivals</p>
                    <div className="space-y-1.5">
                        {standing.rivals.map((rival) => (
                            <div
                                key={rival.username}
                                className="flex items-center gap-3 rounded-lg border px-3 py-2"
                                style={{ borderColor: `${palette.accent}1a`, backgroundColor: 'rgba(0,0,0,0.24)' }}
                            >
                                <Avatar src={rival.avatarUrl} name={rival.name} size={28} ring={palette.muted} />
                                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{rival.name}</span>
                                <span className="font-mono text-[10px] tabular-nums" style={{ color: palette.muted }}>{formatNumber(rival.total)}</span>
                                <span
                                    className="w-16 text-right font-mono text-[10px] font-bold tabular-nums"
                                    style={{ color: rival.delta >= 0 ? palette.accent : palette.muted }}
                                >
                                    {rival.delta >= 0 ? '+' : ''}{formatNumber(rival.delta)}
                                </span>
                            </div>
                        ))}
                        {standing.rivals.length === 0 ? (
                            <Muted palette={palette}>No rivals inside reach this year.</Muted>
                        ) : null}
                    </div>
                </div>
            </div>
        </Frame>
    );
}

// ─── 17 · Community ───────────────────────────────────────────────────────────

function CommunitySlide({ data, palette }: SlideProps) {
    const community = data.standing?.community;
    return (
        <Frame palette={palette} scene="garden" align="center">
            <BrandBar palette={palette} year={data.year} />
            <Eyebrow palette={palette}>The whole Garden</Eyebrow>
            <h2 className="text-[clamp(1.9rem,6vw,3.4rem)] font-black leading-[0.95] tracking-[-0.04em]">
                You were not growing alone.
            </h2>
            <div className="mt-6 grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3">
                <StatPill label="Evergreeners wrapped" value={community ? formatNumber(community.gardeners) : '—'} palette={palette} />
                <StatPill label="Garden contributions" value={community ? compactNumber(community.totalContributions) : '—'} palette={palette} />
                <StatPill label="Avg active days" value={community && community.averageActiveDays > 0 ? String(community.averageActiveDays) : '—'} palette={palette} />
                <StatPill label="Your share" value={community && community.totalContributions > 0 ? `${Math.max(1, Math.round((data.headline.totalContributions / community.totalContributions) * 100))}%` : '—'} palette={palette} />
            </div>
            <Muted palette={palette} className="mt-5 max-w-xl">
                Every public {data.year} wrap adds to this garden. {community ? `Together you logged ${formatNumber(community.totalContributions)} contributions across ${community.gardeners} Evergreeners.` : 'Generate your wrap to plant your square.'}
            </Muted>
        </Frame>
    );
}

// ─── 18 · Records / comeback ──────────────────────────────────────────────────

function RecordsSlide({ data, palette }: SlideProps) {
    const records = data.records;
    const gap = records?.longestGap;
    return (
        <Frame palette={palette} scene="tunnel" align="center">
            <BrandBar palette={palette} year={data.year} />
            <Eyebrow palette={palette}>The honest bits</Eyebrow>
            <div className="grid gap-8 lg:grid-cols-[1fr_1fr] lg:items-center lg:gap-14">
                <div>
                    <h2 className="text-[clamp(1.8rem,6vw,3.2rem)] font-black leading-[0.95] tracking-[-0.04em]">
                        {gap ? `${gap.days} quiet days, then you came back.` : 'You never really stopped.'}
                    </h2>
                    <Muted palette={palette} className="mt-3">
                        {gap
                            ? `The longest pause ran ${formatDateRange(gap.start, gap.end)}. The garden does not remember the gap — it remembers the return.`
                            : 'No long gaps recorded. The rhythm held from start to finish.'}
                    </Muted>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                    <StatPill label="First active day" value={formatShortDate(records?.firstActive) || '—'} palette={palette} />
                    <StatPill label="Last active day" value={formatShortDate(records?.lastActive) || '—'} palette={palette} />
                    <StatPill label="Longest pause" value={gap ? `${gap.days}d` : '0d'} palette={palette} />
                    <StatPill label="Busiest week" value={records?.busiestWeek ? compactNumber(records.busiestWeek.total) : '—'} palette={palette} />
                </div>
            </div>
        </Frame>
    );
}

// ─── 19 · Year over year ──────────────────────────────────────────────────────

function ComparisonSlide({ data, palette }: SlideProps) {
    const { comparison } = data;
    const previous = comparison.previousTotal;
    const current = data.headline.totalContributions;
    const max = Math.max(1, previous || 0, current);

    return (
        <Frame palette={palette} scene="rise" align="center">
            <BrandBar palette={palette} year={data.year} />
            <Eyebrow palette={palette}>Against last year</Eyebrow>
            <h2 className="text-[clamp(1.8rem,6vw,3.2rem)] font-black leading-[0.95] tracking-[-0.04em]">
                {comparison.direction === 'new' && previous === null
                    ? 'Your first wrap. No baseline yet.'
                    : comparisonSentence(data)}
            </h2>
            <div className="mt-6 grid gap-3 lg:grid-cols-2 lg:gap-5">
                {[
                    { label: String(data.year - 1), value: previous ?? 0, muted: true },
                    { label: String(data.year), value: current, muted: false },
                ].map((bar) => (
                    <div key={bar.label} className="rounded-xl border p-4" style={{ borderColor: `${palette.accent}22`, backgroundColor: 'rgba(0,0,0,0.26)' }}>
                        <div className="flex items-end justify-between">
                            <span className="font-mono text-[10px] uppercase tracking-[0.2em]" style={{ color: palette.muted }}>{bar.label}</span>
                            <span className="font-mono text-sm font-bold tabular-nums">{previous === null && bar.muted ? '—' : formatNumber(bar.value)}</span>
                        </div>
                        <div className="mt-3 h-3 overflow-hidden rounded-[2px]" style={{ backgroundColor: `${palette.accent}12` }}>
                            <div
                                className="h-full rounded-[2px] transition-[width] duration-700"
                                style={{
                                    width: `${previous === null && bar.muted ? 0 : Math.max(2, (bar.value / max) * 100)}%`,
                                    backgroundColor: bar.muted ? `${palette.accent}55` : palette.accent,
                                }}
                            />
                        </div>
                    </div>
                ))}
            </div>
            {comparison.deltaPercent !== null ? (
                <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.24em]" style={{ color: palette.accent }}>
                    {comparison.deltaPercent >= 0 ? '+' : ''}{comparison.deltaPercent}% year over year
                </p>
            ) : null}
        </Frame>
    );
}

// ─── 20 · Identity ────────────────────────────────────────────────────────────

function IdentitySlide({ data, palette }: SlideProps) {
    const archetype = data.identity.archetype;
    return (
        <Frame palette={palette} scene="crest" align="center">
            <BrandBar palette={palette} year={data.year} />
            <div className="flex flex-col items-center text-center">
                <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl border lg:h-20 lg:w-20" style={{ borderColor: `${palette.accent}44`, backgroundColor: 'rgba(0,0,0,0.3)' }}>
                    <EvergreenSeal size={44} color={palette.accent} />
                </div>
                <Eyebrow palette={palette}>Your {data.year} archetype</Eyebrow>
                <h2 className="text-[clamp(2.2rem,9vw,4.8rem)] font-black leading-[0.92] tracking-[-0.05em]">
                    {archetype.title}
                </h2>
                <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                    {archetype.traits.map((trait) => (
                        <span
                            key={trait}
                            className="rounded-full border px-2.5 py-1 font-mono text-[9px] uppercase tracking-[0.18em]"
                            style={{ borderColor: `${palette.accent}44`, color: palette.muted }}
                        >
                            {trait}
                        </span>
                    ))}
                </div>
                <p className="mt-6 max-w-2xl text-sm leading-relaxed lg:text-lg" style={{ color: palette.muted }}>
                    {data.identity.narrative}
                </p>
                <p className="mt-5 font-mono text-[9px] uppercase tracking-[0.24em]" style={{ color: `${palette.muted}aa` }}>
                    Garden score {data.headline.evergreenScore} · {data.identity.narrativeSource === 'ai' ? 'written from your year' : 'built from your numbers'}
                </p>
            </div>
        </Frame>
    );
}

// ─── 21 · Honours ─────────────────────────────────────────────────────────────

function HonoursSlide({ data, palette }: SlideProps) {
    const { badges, goalsCompleted, questsCompleted } = data.honours;
    return (
        <Frame palette={palette} scene="vault">
            <BrandBar palette={palette} year={data.year} />
            <Eyebrow palette={palette}>The vault</Eyebrow>
            <h2 className="mb-5 text-[clamp(1.7rem,5.5vw,2.9rem)] font-black leading-[0.95] tracking-[-0.04em]">
                {badges.length > 0 ? `${badges.length} badges earned this year.` : 'No badges this year — the work still counts.'}
            </h2>
            <div className="grid grid-cols-3 gap-2 lg:grid-cols-4 lg:gap-3">
                {badges.slice(0, 8).map((badge) => (
                    <div
                        key={badge.id}
                        className="flex flex-col items-center gap-2 rounded-xl border p-2.5 text-center lg:p-3"
                        style={{ borderColor: `${palette.accent}22`, backgroundColor: 'rgba(0,0,0,0.3)' }}
                    >
                        <EvergreenSeal size={30} color={palette.accent} />
                        <p className="line-clamp-2 text-[10px] font-bold leading-tight lg:text-xs">{badge.name}</p>
                        <p className="font-mono text-[8px] uppercase tracking-wider" style={{ color: palette.muted }}>{badge.rarity}</p>
                    </div>
                ))}
                {badges.length === 0 ? (
                    <div className="col-span-3 rounded-xl border p-4 text-center lg:col-span-4" style={{ borderColor: `${palette.accent}22` }}>
                        <Muted palette={palette}>Badges unlock from streaks, quests and Garden milestones. Yours start whenever you do.</Muted>
                    </div>
                ) : null}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
                <StatPill label="Goals completed" value={String(goalsCompleted)} palette={palette} />
                <StatPill label="Quests completed" value={String(questsCompleted)} palette={palette} />
            </div>
        </Frame>
    );
}

// ─── 22 · Finale ──────────────────────────────────────────────────────────────

function FinaleSlide({ data, palette, mode, views, onShare, onReplay, archiveHref = '/wrapped' }: SlideProps) {
    const stats = [
        { label: 'Contributions', value: compactNumber(data.headline.totalContributions) },
        { label: 'Active days', value: String(data.headline.activeDays) },
        { label: 'Longest streak', value: `${data.streaks.longest}d` },
        { label: 'Garden score', value: String(data.headline.evergreenScore) },
    ];

    return (
        <Frame palette={palette} scene="finale" align="center">
            <div className="flex flex-col items-center text-center">
                <span className="mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border bg-black/30" style={{ borderColor: `${palette.accent}55` }}>
                    <Logo className="h-10 w-10" />
                </span>
                <Eyebrow palette={palette}>{mode === 'public' ? `Shared by @${data.gardener.username}` : 'That was your year'}</Eyebrow>
                <h2 className="text-[clamp(2.1rem,8vw,4.2rem)] font-black leading-[0.92] tracking-[-0.05em]">
                    {data.identity.archetype.title}, <span style={{ color: palette.accent }}>{data.year}</span>.
                </h2>
                <div className="mt-6 grid w-full max-w-xl grid-cols-2 gap-2 lg:grid-cols-4">
                    {stats.map((stat) => (
                        <div key={stat.label} className="rounded-lg border px-2 py-2.5" style={{ borderColor: `${palette.accent}22`, backgroundColor: 'rgba(0,0,0,0.28)' }}>
                            <p className="font-mono text-[8px] uppercase tracking-[0.16em]" style={{ color: palette.muted }}>{stat.label}</p>
                            <p className="mt-0.5 font-mono text-base font-bold tabular-nums lg:text-lg">{stat.value}</p>
                        </div>
                    ))}
                </div>
                <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
                    {mode === 'owner' ? (
                        <>
                            <button
                                type="button"
                                onClick={onShare}
                                className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold transition-transform active:scale-95"
                                style={{ backgroundColor: palette.accent, color: '#06120b' }}
                            >
                                Share this year <ArrowRight className="h-4 w-4" />
                            </button>
                            <button
                                type="button"
                                onClick={onReplay}
                                className="inline-flex items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-bold transition-colors"
                                style={{ borderColor: `${palette.accent}55`, color: palette.ink }}
                            >
                                Watch again
                            </button>
                            <Link
                                to={archiveHref}
                                className="inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold"
                                style={{ color: palette.muted }}
                            >
                                All years <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>
                        </>
                    ) : (
                        <Link
                            to="/signup"
                            className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold"
                            style={{ backgroundColor: palette.accent, color: '#06120b' }}
                        >
                            Grow your own Wrapped <ArrowRight className="h-4 w-4" />
                        </Link>
                    )}
                </div>
                <p className="mt-5 font-mono text-[9px] uppercase tracking-[0.24em]" style={{ color: `${palette.muted}aa` }}>
                    {mode === 'public' && views ? `${formatNumber(views)} ${views === 1 ? 'view' : 'views'} · ` : ''}evergreeners.dev
                </p>
            </div>
        </Frame>
    );
}

// ─── Registry ─────────────────────────────────────────────────────────────────

function withScene(scene: SceneId, Component: (props: SlideProps) => JSX.Element) {
    function SceneSlide(props: SlideViewProps) {
        return <Component {...props} palette={scenePalette(scene)} />;
    }
    return SceneSlide;
}

export const SLIDES: SlideDefinition[] = [
    { id: 'cover', title: 'Your year, grown', scene: 'dawn', Component: withScene('dawn', CoverSlide) },
    { id: 'headline', title: 'The headline', scene: 'signal', Component: withScene('signal', HeadlineSlide) },
    { id: 'consistency', title: 'Your rhythm', scene: 'orbit', Component: withScene('orbit', ConsistencySlide) },
    { id: 'streak', title: 'The long run', scene: 'ember', Component: withScene('ember', StreakSlide) },
    { id: 'calendar', title: 'The year at once', scene: 'constellation', Component: withScene('constellation', CalendarSlide) },
    { id: 'months', title: 'Month by month', scene: 'terrace', Component: withScene('terrace', MonthsSlide) },
    { id: 'rhythm', title: 'Your week', scene: 'rhythm', Component: withScene('rhythm', RhythmSlide) },
    { id: 'peaks', title: 'The peaks', scene: 'peak', Component: withScene('peak', PeaksSlide) },
    { id: 'languages', title: 'The craft', scene: 'prism', Component: withScene('prism', LanguagesSlide) },
    { id: 'repositories', title: 'The rooms', scene: 'archive', Component: withScene('archive', RepositoriesSlide) },
    { id: 'collaboration', title: 'Beyond the commit', scene: 'flow', Component: withScene('flow', CollaborationSlide) },
    { id: 'signature', title: 'The ones that mattered', scene: 'spotlight', Component: withScene('spotlight', SignatureSlide) },
    { id: 'twin', title: 'Your GitHub twin', scene: 'twin', Component: withScene('twin', TwinSlide) },
    { id: 'mirror', title: 'Two sides', scene: 'mirror', Component: withScene('mirror', MirrorSlide) },
    { id: 'people', title: 'Your people', scene: 'chorus', Component: withScene('chorus', PeopleSlide) },
    { id: 'friends', title: 'Close friends', scene: 'friends', Component: withScene('friends', FriendsSlide) },
    { id: 'standing', title: 'Garden standings', scene: 'arena', Component: withScene('arena', StandingSlide) },
    { id: 'community', title: 'The whole Garden', scene: 'garden', Component: withScene('garden', CommunitySlide) },
    { id: 'records', title: 'The honest bits', scene: 'tunnel', Component: withScene('tunnel', RecordsSlide) },
    { id: 'comparison', title: 'Against last year', scene: 'rise', Component: withScene('rise', ComparisonSlide) },
    { id: 'identity', title: 'Your archetype', scene: 'crest', Component: withScene('crest', IdentitySlide) },
    { id: 'honours', title: 'The vault', scene: 'vault', Component: withScene('vault', HonoursSlide) },
    { id: 'finale', title: 'Your year, grown', scene: 'finale', Component: withScene('finale', FinaleSlide) },
];
