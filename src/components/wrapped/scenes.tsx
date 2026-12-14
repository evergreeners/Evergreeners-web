// ─── Year Wrap backdrops ──────────────────────────────────────────────────────
// Each slide renders a different scene. Everything is CSS/SVG so it stays
// weightless, themeable, and works in the share flow without extra assets.

import type { CSSProperties, ReactNode } from 'react';
import { cn } from '@/lib/utils';
import type { SceneId, ScenePalette } from '@/lib/wrapped/theme';

interface SceneProps {
    scene: SceneId;
    palette: ScenePalette;
    seed?: number;
}

/** Deterministic RNG so a Gardener's layout never shuffles between renders. */
function rng(seed: number) {
    let state = (seed || 1) >>> 0;
    return () => {
        state += 0x6d2b79f5;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function Layer({ className, style, children }: { className?: string; style?: CSSProperties; children?: ReactNode }) {
    return (
        <div className={cn('pointer-events-none absolute inset-0', className)} style={style} aria-hidden>
            {children}
        </div>
    );
}

function PixelSun({ accent }: { accent: string }) {
    return (
        <svg viewBox="0 0 120 120" className="mx-auto h-full w-full">
            {Array.from({ length: 8 }).map((_, row) =>
                Array.from({ length: 8 }).map((__, col) => {
                    const inCircle = (row - 3.5) ** 2 + (col - 3.5) ** 2 < 13;
                    const cut = row > 4 && (row + col) % 2 === 0;
                    if (!inCircle || cut) return null;
                    return (
                        <rect
                            key={`${row}-${col}`}
                            x={15 + col * 11}
                            y={15 + row * 11}
                            width={8.6}
                            height={8.6}
                            rx={1.2}
                            fill={accent}
                            opacity={0.25 + (7 - row) * 0.1}
                            className="wrap-pulse-soft"
                            style={{ animationDelay: `${(row + col) * 90}ms` }}
                        />
                    );
                }),
            )}
        </svg>
    );
}

function EmberStreaks({ accent, seed }: { accent: string; seed: number }) {
    const random = rng(seed);
    return (
        <div className="absolute inset-0">
            {Array.from({ length: 26 }).map((_, index) => {
                const left = random() * 100;
                const size = 2 + random() * 5;
                const delay = random() * 8;
                const duration = 7 + random() * 9;
                return (
                    <span
                        key={index}
                        className="wrap-rise absolute bottom-[-10%] rounded-[1px]"
                        style={{
                            left: `${left}%`,
                            width: size,
                            height: size * (1.5 + random() * 2),
                            backgroundColor: accent,
                            opacity: 0.12 + random() * 0.45,
                            animationDelay: `${delay}s`,
                            animationDuration: `${duration}s`,
                        }}
                    />
                );
            })}
        </div>
    );
}

function Constellation({ accent, seed }: { accent: string; seed: number }) {
    const random = rng(seed);
    const points = Array.from({ length: 34 }).map(() => ({
        x: random() * 100,
        y: random() * 100,
        r: 0.22 + random() * 0.6,
        delay: random() * 4,
    }));
    const lines = Array.from({ length: 9 }).map(() => {
        const from = points[Math.floor(random() * points.length)];
        const to = points[Math.floor(random() * points.length)];
        return { from, to, opacity: 0.08 + random() * 0.16 };
    });
    return (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="h-full w-full">
            {lines.map((line, index) => (
                <line
                    key={index}
                    x1={line.from.x}
                    y1={line.from.y}
                    x2={line.to.x}
                    y2={line.to.y}
                    stroke={accent}
                    strokeWidth={0.13}
                    opacity={line.opacity}
                />
            ))}
            {points.map((point, index) => (
                <circle
                    key={index}
                    cx={point.x}
                    cy={point.y}
                    r={point.r}
                    fill={accent}
                    opacity={0.45}
                    className="wrap-twinkle"
                    style={{ animationDelay: `${point.delay}s` }}
                />
            ))}
        </svg>
    );
}

function Terrace({ accent, secondary }: { accent: string; secondary: string }) {
    return (
        <svg viewBox="0 0 400 400" preserveAspectRatio="none" className="h-full w-full opacity-70">
            {Array.from({ length: 7 }).map((_, index) => {
                const y = 240 + index * 26;
                const inset = index * 22;
                return (
                    <path
                        key={index}
                        d={`M${-40 + inset} ${y} H${440 - inset} V${y + 26} H${-40 + inset} Z`}
                        fill={index % 2 ? accent : secondary}
                        opacity={0.08 + index * 0.025}
                    />
                );
            })}
            <circle cx={330} cy={80} r={34} fill={accent} opacity={0.14} className="wrap-drift-slow" />
        </svg>
    );
}

function BeatBars({ accent, seed }: { accent: string; seed: number }) {
    const random = rng(seed);
    return (
        <div className="absolute inset-x-0 bottom-0 flex h-[46%] items-end gap-[2px] px-2 opacity-40">
            {Array.from({ length: 48 }).map((_, index) => {
                const height = 8 + random() * 92;
                return (
                    <span
                        key={index}
                        className="wrap-beat flex-1 rounded-t-[1px]"
                        style={{
                            height: `${height}%`,
                            backgroundColor: accent,
                            opacity: 0.15 + (height / 100) * 0.45,
                            animationDelay: `${index * 0.08}s`,
                        }}
                    />
                );
            })}
        </div>
    );
}

function PeakRange({ accent, secondary }: { accent: string; secondary: string }) {
    return (
        <svg viewBox="0 0 400 260" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-[62%] w-full">
            <path d="M0 210 L70 120 L120 172 L190 60 L250 150 L310 96 L400 200 V260 H0 Z" fill={secondary} opacity={0.35} />
            <path d="M0 240 L60 180 L130 222 L200 140 L268 210 L330 168 L400 238 V260 H0 Z" fill={accent} opacity={0.16} />
            <circle cx={322} cy={54} r={22} fill={accent} opacity={0.5} className="wrap-pulse-soft" />
        </svg>
    );
}

function PrismShards({ palette, seed }: { palette: ScenePalette; seed: number }) {
    const random = rng(seed);
    return (
        <div className="absolute inset-0 overflow-hidden">
            {Array.from({ length: 9 }).map((_, index) => {
                const left = random() * 92;
                const top = random() * 82;
                const size = 90 + random() * 180;
                const rotation = random() * 70 - 35;
                return (
                    <span
                        key={index}
                        className="wrap-drift absolute block"
                        style={{
                            left: `${left}%`,
                            top: `${top}%`,
                            width: size,
                            height: size * 1.8,
                            background: index % 2 ? palette.accent : palette.secondary,
                            opacity: 0.1 + random() * 0.1,
                            transform: `rotate(${rotation}deg)`,
                            clipPath: 'polygon(50% 0, 100% 100%, 0 100%)',
                            animationDelay: `${index * 0.9}s`,
                        }}
                    />
                );
            })}
        </div>
    );
}

function Shelves({ accent }: { accent: string }) {
    return (
        <div className="absolute inset-0 flex flex-col justify-end gap-6 pb-8">
            {Array.from({ length: 6 }).map((_, row) => (
                <div key={row} className="relative flex items-end gap-1.5 px-3" style={{ opacity: 0.16 + row * 0.02 }}>
                    {Array.from({ length: 22 }).map((__, cell) => (
                        <span
                            key={cell}
                            className="rounded-[1px]"
                            style={{
                                height: 10 + ((row * 7 + cell * 5) % 26),
                                flex: 1,
                                backgroundColor: accent,
                                opacity: 0.25 + ((cell + row) % 4) * 0.18,
                            }}
                        />
                    ))}
                </div>
            ))}
            <div className="h-px w-full" style={{ backgroundColor: accent, opacity: 0.2 }} />
        </div>
    );
}

function Streams({ accent, secondary }: { accent: string; secondary: string }) {
    return (
        <svg viewBox="0 0 400 400" preserveAspectRatio="none" className="h-full w-full opacity-60">
            {Array.from({ length: 5 }).map((_, index) => (
                <path
                    key={index}
                    d={`M-20 ${60 + index * 62} C 120 ${10 + index * 60}, 240 ${150 + index * 40}, 420 ${40 + index * 70}`}
                    fill="none"
                    stroke={index % 2 ? accent : secondary}
                    strokeWidth={1.1}
                    strokeDasharray="6 9"
                    opacity={0.35}
                    className="wrap-flow"
                    style={{ animationDelay: `${index * 0.8}s` }}
                />
            ))}
        </svg>
    );
}

function Spotlight({ accent }: { accent: string }) {
    return (
        <div className="absolute inset-0 overflow-hidden">
            <div
                className="absolute -top-[35%] left-[12%] h-[150%] w-[46%] wrap-sway"
                style={{
                    background: `linear-gradient(to bottom, ${accent}33, transparent 72%)`,
                    clipPath: 'polygon(42% 0, 58% 0, 100% 100%, 0 100%)',
                    filter: 'blur(2px)',
                }}
            />
            <div
                className="absolute -top-[35%] right-[8%] h-[140%] w-[38%] wrap-sway"
                style={{
                    background: `linear-gradient(to bottom, ${accent}22, transparent 70%)`,
                    clipPath: 'polygon(44% 0, 56% 0, 100% 100%, 0 100%)',
                    animationDelay: '1.4s',
                    filter: 'blur(3px)',
                }}
            />
        </div>
    );
}

function SplitPanels({ palette }: { palette: ScenePalette }) {
    return (
        <div className="absolute inset-0 grid grid-cols-2">
            <div style={{ background: `linear-gradient(160deg, ${palette.secondary}44, transparent)` }} />
            <div style={{ background: `linear-gradient(200deg, ${palette.accent}22, transparent)` }} />
            <div
                className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2"
                style={{ backgroundColor: palette.accent, opacity: 0.35 }}
            />
            <div
                className="absolute inset-0 opacity-[0.14]"
                style={{
                    backgroundImage: `linear-gradient(${palette.accent} 1px, transparent 1px), linear-gradient(90deg, ${palette.accent} 1px, transparent 1px)`,
                    backgroundSize: '38px 38px',
                }}
            />
        </div>
    );
}

function MirroredStripes({ accent }: { accent: string }) {
    return (
        <div className="absolute inset-0 overflow-hidden">
            {Array.from({ length: 12 }).map((_, index) => (
                <span
                    key={index}
                    className="absolute left-1/2 h-[3px] w-[160%] -translate-x-1/2"
                    style={{
                        top: `${index * 9}%`,
                        background: `linear-gradient(90deg, transparent, ${accent}55, transparent)`,
                        transform: `translateX(-50%) rotate(${index % 2 ? 18 : -18}deg)`,
                        opacity: 0.12 + (index % 3) * 0.05,
                    }}
                />
            ))}
        </div>
    );
}

function ChorusRing({ accent, seed }: { accent: string; seed: number }) {
    const random = rng(seed);
    return (
        <div className="absolute inset-0">
            {Array.from({ length: 16 }).map((_, index) => {
                const angle = (index / 16) * Math.PI * 2;
                const radius = 33 + random() * 6;
                return (
                    <span
                        key={index}
                        className="wrap-pulse-soft absolute rounded-full border"
                        style={{
                            left: `${50 + Math.cos(angle) * radius}%`,
                            top: `${50 + Math.sin(angle) * radius}%`,
                            width: 14 + random() * 22,
                            height: 14 + random() * 22,
                            marginLeft: -14,
                            marginTop: -14,
                            borderColor: `${accent}66`,
                            backgroundColor: `${accent}${index % 3 === 0 ? '33' : '14'}`,
                            animationDelay: `${index * 0.22}s`,
                        }}
                    />
                );
            })}
            <span
                className="absolute left-1/2 top-1/2 h-[46%] w-[46%] -translate-x-1/2 -translate-y-1/2 rounded-full border wrap-spin-slow"
                style={{ borderColor: `${accent}22`, borderStyle: 'dashed' }}
            />
        </div>
    );
}

function Podium({ accent }: { accent: string }) {
    return (
        <svg viewBox="0 0 400 220" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-[36%] w-full">
            <rect x="40" y="140" width="110" height="80" fill={accent} opacity={0.06} />
            <rect x="150" y="90" width="100" height="130" fill={accent} opacity={0.09} />
            <rect x="250" y="160" width="110" height="60" fill={accent} opacity={0.05} />
            <rect x="40" y="140" width="110" height="2" fill={accent} opacity={0.35} />
            <rect x="150" y="90" width="100" height="2" fill={accent} opacity={0.5} />
            <rect x="250" y="160" width="110" height="2" fill={accent} opacity={0.3} />
        </svg>
    );
}

function GardenTiles({ accent, seed }: { accent: string; seed: number }) {
    const random = rng(seed);
    return (
        <div
            className="absolute inset-0 opacity-70"
            style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(14, 1fr)',
                gap: 5,
                padding: '18px 10px',
            }}
        >
            {Array.from({ length: 14 * 12 }).map((_, index) => {
                const lit = random();
                return (
                    <span
                        key={index}
                        className="wrap-twinkle aspect-square rounded-[1px]"
                        style={{
                            backgroundColor: accent,
                            opacity: lit > 0.72 ? 0.4 + lit * 0.4 : 0.05 + lit * 0.1,
                            animationDelay: `${(index % 24) * 0.18}s`,
                        }}
                    />
                );
            })}
        </div>
    );
}

function Tunnel({ accent }: { accent: string }) {
    return (
        <div className="absolute inset-0 flex items-center justify-center">
            {Array.from({ length: 9 }).map((_, index) => (
                <span
                    key={index}
                    className="absolute rounded-[4px] border"
                    style={{
                        width: `${18 + index * 11}%`,
                        height: `${18 + index * 11}%`,
                        borderColor: accent,
                        opacity: 0.06 + index * 0.028,
                        transform: `rotate(${index * 3}deg)`,
                    }}
                />
            ))}
            <span
                className="absolute h-10 w-10 rounded-full wrap-pulse-soft"
                style={{ backgroundColor: accent, opacity: 0.35, filter: 'blur(8px)' }}
            />
        </div>
    );
}

function RisingLine({ accent }: { accent: string }) {
    return (
        <svg viewBox="0 0 400 200" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-[58%] w-full">
            <defs>
                <linearGradient id="wrap-rise-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={accent} stopOpacity="0.28" />
                    <stop offset="100%" stopColor={accent} stopOpacity="0" />
                </linearGradient>
            </defs>
            <path d="M0 160 L52 150 L104 128 L156 132 L208 96 L260 74 L312 68 L364 36 L400 20 V200 H0 Z" fill="url(#wrap-rise-fill)" />
            <path
                d="M0 160 L52 150 L104 128 L156 132 L208 96 L260 74 L312 68 L364 36 L400 20"
                fill="none"
                stroke={accent}
                strokeWidth={1.6}
                strokeLinecap="square"
                className="wrap-draw"
            />
        </svg>
    );
}

function CrestRays({ accent, secondary }: { accent: string; secondary: string }) {
    return (
        <div className="absolute inset-0 flex items-center justify-center">
            {Array.from({ length: 24 }).map((_, index) => (
                <span
                    key={index}
                    className="absolute h-[80%] w-[1.5px] origin-center"
                    style={{
                        background: index % 2 ? accent : secondary,
                        opacity: 0.1,
                        transform: `rotate(${index * 15}deg)`,
                    }}
                />
            ))}
            <span
                className="wrap-spin-slow absolute h-[62%] w-[62%] rounded-full border"
                style={{ borderColor: `${accent}33`, borderStyle: 'dashed' }}
            />
        </div>
    );
}

function VaultGrid({ accent, seed }: { accent: string; seed: number }) {
    const random = rng(seed);
    return (
        <div className="absolute inset-0 grid place-items-center">
            <div className="grid w-[86%] grid-cols-4 gap-3 sm:gap-4">
                {Array.from({ length: 12 }).map((_, index) => (
                    <span
                        key={index}
                        className="wrap-shimmer aspect-square rounded-md border"
                        style={{
                            borderColor: `${accent}33`,
                            backgroundColor: `${accent}${random() > 0.6 ? '22' : '0d'}`,
                            animationDelay: `${index * 0.35}s`,
                        }}
                    />
                ))}
            </div>
        </div>
    );
}

function Confetti({ accent, seed }: { accent: string; seed: number }) {
    const random = rng(seed);
    return (
        <div className="absolute inset-0 overflow-hidden">
            {Array.from({ length: 40 }).map((_, index) => {
                const size = 3 + random() * 5;
                return (
                    <span
                        key={index}
                        className="wrap-fall absolute rounded-[1px]"
                        style={{
                            left: `${random() * 100}%`,
                            top: `-${random() * 40}%`,
                            width: size,
                            height: size * (1 + (index % 3)),
                            backgroundColor: accent,
                            opacity: 0.15 + random() * 0.5,
                            animationDelay: `${random() * 7}s`,
                            animationDuration: `${7 + random() * 8}s`,
                        }}
                    />
                );
            })}
        </div>
    );
}

const SCENE_IMAGES: Partial<Record<SceneId, string>> = {
    dawn: '/images/wrapped/dawn.jpg',
    rise: '/images/wrapped/dawn.jpg',
    finale: '/images/wrapped/dawn.jpg',
    ember: '/images/wrapped/ember.jpg',
    constellation: '/images/wrapped/constellation.jpg',
    peak: '/images/wrapped/peak.jpg',
    prism: '/images/wrapped/prism.jpg',
    twin: '/images/wrapped/twin.jpg',
    mirror: '/images/wrapped/twin.jpg',
    friends: '/images/wrapped/friends.jpg',
    chorus: '/images/wrapped/friends.jpg',
    arena: '/images/wrapped/arena.jpg',
    garden: '/images/wrapped/garden.jpg',
    terrace: '/images/wrapped/garden.jpg',
    crest: '/images/wrapped/crest.jpg',
    vault: '/images/wrapped/vault.jpg',
};

export function SceneBackdrop({ scene, palette, seed = 7 }: SceneProps) {
    const bgImage = SCENE_IMAGES[scene];
    const common = (
        <>
            <Layer
                className="opacity-[0.5]"
                style={{
                    backgroundImage: `linear-gradient(${palette.accent}0f 1px, transparent 1px), linear-gradient(90deg, ${palette.accent}0f 1px, transparent 1px)`,
                    backgroundSize: '44px 44px',
                }}
            />
            <Layer
                style={{
                    background: `radial-gradient(120% 80% at 50% -10%, ${palette.accent}1f, transparent 60%), radial-gradient(100% 70% at 50% 110%, #000 10%, transparent 68%)`,
                }}
            />
            <Layer
                className="opacity-[0.16] mix-blend-overlay"
                style={{
                    backgroundImage: 'repeating-linear-gradient(0deg, rgba(255,255,255,0.16) 0px, rgba(255,255,255,0.16) 1px, transparent 1px, transparent 3px)',
                }}
            />
        </>
    );

    return (
        <div
            className="pointer-events-none absolute inset-0 overflow-hidden"
            style={{ background: `linear-gradient(155deg, ${palette.from}, ${palette.to})` }}
            aria-hidden
        >
            {bgImage && (
                <>
                    <Layer
                        className="bg-cover bg-center opacity-75 transition-opacity duration-700"
                        style={{ backgroundImage: `url(${bgImage})` }}
                    />
                    <Layer
                        style={{
                            background:
                                'radial-gradient(circle at 50% 45%, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.62) 100%)',
                        }}
                    />
                </>
            )}
            {common}
            {scene === 'dawn' && (
                <Layer className="flex items-end justify-center overflow-hidden">
                    <div className="h-[42%] w-[130%] translate-y-[36%] opacity-30">
                        <PixelSun accent={palette.accent} />
                    </div>
                    <span
                        className="absolute inset-x-0 bottom-[18%] h-px"
                        style={{ backgroundColor: palette.accent, opacity: 0.2 }}
                    />
                </Layer>
            )}
            {scene === 'signal' && (
                <>
                    <Layer className="flex items-center justify-center">
                        {[0, 1, 2, 3].map((index) => (
                            <span
                                key={index}
                                className="absolute rounded-full border wrap-breathe"
                                style={{
                                    width: `${34 + index * 17}%`,
                                    height: `${34 + index * 17}%`,
                                    borderColor: palette.accent,
                                    opacity: 0.05 + index * 0.03,
                                    animationDelay: `${index * 0.6}s`,
                                }}
                            />
                        ))}
                    </Layer>
                    <Layer
                        className="wrap-scan"
                        style={{
                            background: `linear-gradient(180deg, transparent, ${palette.accent}14, transparent)`,
                            height: '38%',
                        }}
                    />
                </>
            )}
            {scene === 'orbit' && (
                <Layer className="flex items-center justify-center">
                    {[0, 1, 2].map((index) => (
                        <span
                            key={index}
                            className="absolute rounded-full border wrap-spin-slow"
                            style={{
                                width: `${46 + index * 20}%`,
                                height: `${20 + index * 12}%`,
                                borderColor: palette.accent,
                                opacity: 0.14 - index * 0.025,
                                transform: `rotate(${index * 34}deg)`,
                                animationDuration: `${28 + index * 16}s`,
                            }}
                        />
                    ))}
                </Layer>
            )}
            {scene === 'ember' && <EmberStreaks accent={palette.accent} seed={seed} />}
            {scene === 'constellation' && <Constellation accent={palette.accent} seed={seed} />}
            {scene === 'terrace' && <Terrace accent={palette.accent} secondary={palette.secondary} />}
            {scene === 'rhythm' && <BeatBars accent={palette.accent} seed={seed} />}
            {scene === 'peak' && <PeakRange accent={palette.accent} secondary={palette.secondary} />}
            {scene === 'prism' && <PrismShards palette={palette} seed={seed} />}
            {scene === 'archive' && <Shelves accent={palette.accent} />}
            {scene === 'flow' && <Streams accent={palette.accent} secondary={palette.secondary} />}
            {scene === 'spotlight' && <Spotlight accent={palette.accent} />}
            {scene === 'twin' && <SplitPanels palette={palette} />}
            {scene === 'mirror' && <MirroredStripes accent={palette.accent} />}
            {scene === 'chorus' && <ChorusRing accent={palette.accent} seed={seed} />}
            {scene === 'friends' && <ChorusRing accent={palette.accent} seed={seed + 7} />}
            {scene === 'arena' && <Podium accent={palette.accent} />}
            {scene === 'garden' && <GardenTiles accent={palette.accent} seed={seed} />}
            {scene === 'tunnel' && <Tunnel accent={palette.accent} />}
            {scene === 'rise' && <RisingLine accent={palette.accent} />}
            {scene === 'crest' && <CrestRays accent={palette.accent} secondary={palette.secondary} />}
            {scene === 'vault' && <VaultGrid accent={palette.accent} seed={seed} />}
            {scene === 'finale' && <Confetti accent={palette.accent} seed={seed} />}
        </div>
    );
}
