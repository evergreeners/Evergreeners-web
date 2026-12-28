import { useEffect, useState } from 'react';
import { HolidaySnowOverlay } from './HolidaySnowOverlay';
import { getApiUrl } from '@/lib/api-config';

interface SnowmanItem {
    id: number;
    text: string;
    xPct: number;
    scale: number;
    scarfColor: string;
    hat: 'none' | 'tophat' | 'beanie';
    cheers: number;
}

export function OmsHolidayBackdrop({ isLight = false }: { isLight?: boolean }) {
    const [snowmen, setSnowmen] = useState<SnowmanItem[]>([]);
    const [selectedId, setSelectedId] = useState<number | null>(null);

    useEffect(() => {
        let cancelled = false;
        fetch(getApiUrl('/api/oms/snowmen'))
            .then((res) => (res.ok ? res.json() : { snowmen: [] }))
            .then((data) => {
                if (!cancelled && Array.isArray(data.snowmen)) {
                    setSnowmen(data.snowmen.slice(0, 12));
                }
            })
            .catch(() => {});

        return () => {
            cancelled = true;
        };
    }, []);

    return (
        <>
            <HolidaySnowOverlay isLight={isLight} />
            {snowmen.length > 0 && (
                <div
                    aria-hidden="true"
                    className="pointer-events-none fixed inset-x-0 bottom-0 z-10 h-24 overflow-hidden select-none"
                >
                    <div className="absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-white/15 to-transparent" />
                    {snowmen.map((man, idx) => (
                        <button
                            key={man.id}
                            type="button"
                            onClick={() => setSelectedId((prev) => (prev === man.id ? null : man.id))}
                            style={{
                                left: `${Math.min(92, Math.max(6, man.xPct || 12 + idx * 7))}%`,
                                transform: `scale(${Math.min(1.05, Math.max(0.75, man.scale || 0.9))})`,
                            }}
                            className="pointer-events-auto absolute bottom-1 -translate-x-1/2 origin-bottom opacity-80 hover:opacity-100 transition-opacity"
                            title={man.text}
                        >
                            {selectedId === man.id && (
                                <span className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 whitespace-nowrap max-w-[200px] truncate rounded-lg border border-zinc-700 bg-zinc-900/95 px-2.5 py-1 text-[11px] text-zinc-100 shadow-lg">
                                    {man.text}
                                </span>
                            )}
                            <svg width="36" height="48" viewBox="0 0 36 48" fill="none">
                                {man.hat === 'tophat' && (
                                    <g>
                                        <rect x="10" y="3" width="16" height="3" rx="1" fill="#18181b" />
                                        <rect x="12" y="0" width="12" height="4" rx="1" fill="#27272a" />
                                    </g>
                                )}
                                {man.hat === 'beanie' && (
                                    <path d="M12 7 C12 2, 24 2, 24 7 Z" fill={man.scarfColor || '#22c55e'} />
                                )}
                                <circle cx="18" cy="14" r="6.5" fill="#f4f4f5" />
                                <circle cx="15.8" cy="13" r="1" fill="#18181b" />
                                <circle cx="20.2" cy="13" r="1" fill="#18181b" />
                                <polygon points="18,14.5 22,15.5 18,16" fill="#f97316" />
                                <rect x="12.5" y="19.5" width="11" height="2.6" rx="1.3" fill={man.scarfColor || '#22c55e'} />
                                <circle cx="18" cy="28" r="8.5" fill="#f4f4f5" />
                                <circle cx="18" cy="40" r="10.5" fill="#e4e4e7" />
                            </svg>
                        </button>
                    ))}
                </div>
            )}
        </>
    );
}
