import { useEffect, useState } from 'react';

const STEPS = [
    'Tracing 365 days of commits',
    'Measuring your longest streak',
    'Connecting your GitHub twin',
    'Mapping your inner circle',
    'Sequencing 23 moments',
];

const SEAL_CELLS = [
    [0, 1, 1, 1, 0],
    [1, 1, 0, 1, 1],
    [1, 0, 1, 0, 1],
    [1, 1, 1, 1, 1],
    [0, 1, 0, 1, 0],
];

const HEAT_SHADES = ['#0b1e13', '#14532d', '#16a34a', '#4ade80', '#86efac'];

interface WrappedLoaderProps {
    year?: number;
    label?: string;
}

/** Bespoke loading stage for the Year Wrap story player (owner & public). */
export function WrappedLoader({ year, label }: WrappedLoaderProps) {
    const [tick, setTick] = useState(0);

    useEffect(() => {
        const id = window.setInterval(() => {
            setTick((prev) => prev + 1);
        }, 180);
        return () => window.clearInterval(id);
    }, []);

    const stepIndex = Math.floor(tick / 10) % STEPS.length;
    const statusText = label || STEPS[stepIndex];

    return (
        <div
            className="fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-[#030704] text-white"
            role="status"
            aria-live="polite"
        >
            {/* Subtle 44px architectural grid */}
            <div
                className="pointer-events-none absolute inset-0 opacity-40"
                style={{
                    backgroundImage:
                        'linear-gradient(rgba(74,222,128,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(74,222,128,0.06) 1px, transparent 1px)',
                    backgroundSize: '44px 44px',
                }}
                aria-hidden
            />

            {/* Radial emerald aura */}
            <div
                className="pointer-events-none absolute inset-0"
                style={{
                    background:
                        'radial-gradient(65% 55% at 50% 45%, rgba(74,222,128,0.16), transparent 65%), radial-gradient(80% 60% at 50% 100%, rgba(20,83,45,0.22), transparent 70%)',
                }}
                aria-hidden
            />

            {/* Giant subtle year watermark */}
            {year && (
                <div
                    className="pointer-events-none absolute select-none font-black tracking-[-0.06em] text-white/[0.03]"
                    style={{ fontSize: 'clamp(7rem, 28vw, 18rem)' }}
                    aria-hidden
                >
                    {year}
                </div>
            )}

            <div className="relative z-10 flex w-full max-w-sm flex-col items-center px-6 text-center">
                <p className="mb-6 font-mono text-[10px] uppercase tracking-[0.28em] text-[#86efac]/70">
                    Evergreeners · {year ? `${year} Wrap` : 'Year Wrap'}
                </p>

                {/* Animated 5x5 pixel seal */}
                <div className="relative mb-7 flex items-center justify-center">
                    <div
                        className="absolute h-24 w-24 rounded-2xl blur-2xl"
                        style={{ backgroundColor: 'rgba(74,222,128,0.22)' }}
                        aria-hidden
                    />
                    <svg width={76} height={76} viewBox="0 0 50 50" className="relative" aria-hidden>
                        <rect
                            x="1"
                            y="1"
                            width="48"
                            height="48"
                            rx="11"
                            fill="rgba(7,19,12,0.75)"
                            stroke="#4ade80"
                            strokeOpacity="0.35"
                        />
                        {SEAL_CELLS.map((row, r) =>
                            row.map((filled, c) => {
                                if (!filled) return null;
                                const wave = (Math.sin((tick * 0.55) - (r + c) * 0.65) + 1) / 2;
                                return (
                                    <rect
                                        key={`${r}-${c}`}
                                        x={9 + c * 7}
                                        y={9 + r * 7}
                                        width={5.6}
                                        height={5.6}
                                        rx={1.2}
                                        fill="#4ade80"
                                        opacity={0.28 + wave * 0.72}
                                    />
                                );
                            }),
                        )}
                    </svg>
                </div>

                {/* Live cascading 14x3 contribution strip */}
                <div
                    className="mb-6 grid grid-cols-14 gap-1.5 rounded-xl border border-[#4ade80]/15 bg-black/45 p-3"
                    style={{ gridTemplateColumns: 'repeat(14, minmax(0, 1fr))' }}
                    aria-hidden
                >
                    {Array.from({ length: 42 }).map((_, index) => {
                        const col = index % 14;
                        const row = Math.floor(index / 14);
                        const phase = (tick - col + row * 2) % 16;
                        const level =
                            phase < 0
                                ? 0
                                : phase < 3
                                    ? 4
                                    : phase < 6
                                        ? 3
                                        : phase < 9
                                            ? 2
                                            : phase < 12
                                                ? 1
                                                : 0;
                        return (
                            <span
                                key={index}
                                className="h-2.5 w-2.5 rounded-[3px] transition-colors duration-300"
                                style={{
                                    backgroundColor: HEAT_SHADES[level],
                                    boxShadow: level >= 3 ? '0 0 8px rgba(74,222,128,0.45)' : 'none',
                                }}
                            />
                        );
                    })}
                </div>

                {/* Cycling status line */}
                <p className="min-h-[1.25rem] font-mono text-[11px] uppercase tracking-[0.2em] text-[#86efac]">
                    {statusText}
                </p>

                {/* Sleek progress rail */}
                <div className="mt-4 h-[3px] w-48 overflow-hidden rounded-full bg-white/10">
                    <div
                        className="h-full rounded-full bg-[#4ade80] transition-all duration-300"
                        style={{
                            width: `${35 + ((tick * 7) % 65)}%`,
                            boxShadow: '0 0 12px rgba(74,222,128,0.7)',
                        }}
                    />
                </div>
            </div>
        </div>
    );
}
