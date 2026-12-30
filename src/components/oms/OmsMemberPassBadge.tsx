import { useEffect, useState, type RefObject } from 'react';
import { toPng } from 'html-to-image';
import { toast } from 'sonner';
import LanyardBadge from '@/components/ui/lanyard-badge';

export interface OmsBadgeUser {
    name?: string;
    email?: string;
    image?: string | null;
    username?: string | null;
}

export function getInitials(name?: string): string {
    return (name || 'OM')
        .split(' ')
        .map((p) => p[0])
        .join('')
        .slice(0, 2)
        .toUpperCase();
}

export async function exportOmsBadgePng(
    badgeEl: HTMLDivElement | null,
    user?: OmsBadgeUser,
): Promise<boolean> {
    if (!badgeEl) return false;
    try {
        const dataUrl = await toPng(badgeEl, {
            pixelRatio: 3,
            backgroundColor: '#090b0a',
            cacheBust: true,
        });
        const a = document.createElement('a');
        a.href = dataUrl;
        const slug = (user?.username || user?.name || 'member')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-');
        a.download = `oms-pass-${slug}.png`;
        a.click();
        toast.success('OMS Member Pass downloaded!');
        return true;
    } catch {
        toast.error('Could not export badge image.');
        return false;
    }
}

interface OmsMemberPassBadgeProps {
    user: OmsBadgeUser;
    badgeFrontRef: RefObject<HTMLDivElement | null>;
    desktopHeight?: string;
    mobileHeight?: string;
}

export function OmsMemberPassBadge({
    user,
    badgeFrontRef,
    desktopHeight = 'max(580px, calc(100svh - 110px))',
    mobileHeight = '410px',
}: OmsMemberPassBadgeProps) {
    const [isMobile, setIsMobile] = useState(() =>
        typeof window !== 'undefined' ? window.innerWidth < 640 : false,
    );
    const [imgError, setImgError] = useState(false);

    useEffect(() => {
        setImgError(false);
    }, [user.image]);

    useEffect(() => {
        const updateViewport = () => setIsMobile(window.innerWidth < 640);
        window.addEventListener('resize', updateViewport);
        return () => window.removeEventListener('resize', updateViewport);
    }, []);

    const initials = getInitials(user.name);

    return (
        <LanyardBadge
            height={isMobile ? mobileHeight : desktopHeight}
            cardWidth={isMobile ? 205 : 245}
            strapColor="#0d0f0e"
            inkColor="#22c55e"
            strapText="open minds society"
            strapLabel="MEMBER PASS"
            front={
                <div
                    ref={badgeFrontRef}
                    className="relative h-full w-full bg-[#090b0a] border border-primary/40 text-white p-4 sm:p-5 flex flex-col justify-between"
                >
                    <div className="pt-3 sm:pt-4 space-y-1">
                        <div
                            style={{ fontFamily: "'Caveat', cursive" }}
                            className="text-xl sm:text-2xl font-bold text-white leading-none"
                        >
                            Open Minds <span className="text-primary">Society</span>
                        </div>
                        <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-400">
                            Evergreeners Circle
                        </div>
                    </div>

                    <div className="flex flex-col items-center text-center gap-3 my-auto">
                        {user.image && !imgError ? (
                            <img
                                src={user.image}
                                alt={user.name || 'Member'}
                                onError={() => setImgError(true)}
                                className="h-20 w-20 rounded-full border-2 border-primary object-cover shadow-lg"
                            />
                        ) : (
                            <div className="h-20 w-20 rounded-full border-2 border-primary bg-primary/15 flex items-center justify-center text-2xl font-bold text-primary">
                                {initials}
                            </div>
                        )}
                        <div className="space-y-0.5">
                            <div className="text-lg font-bold text-white leading-tight">
                                {user.name}
                            </div>
                            {user.username && (
                                <div className="text-xs font-semibold text-primary">
                                    @{user.username}
                                </div>
                            )}
                            <div className="text-[11px] text-zinc-400 truncate max-w-[200px]">
                                {user.email}
                            </div>
                        </div>
                    </div>

                    <div className="border-t border-white/15 pt-2.5 flex items-center justify-between text-[10px] uppercase tracking-wider text-zinc-400">
                        <span>Verified Member</span>
                        <span className="text-primary font-bold">OMS · 2027</span>
                    </div>
                </div>
            }
            back={
                <div className="relative h-full w-full bg-[#090b0a] border border-white/20 text-zinc-200 p-4 sm:p-5 flex flex-col justify-between">
                    <div className="pt-4 space-y-1">
                        <div className="text-xs font-bold uppercase tracking-widest text-primary">
                            House Rules
                        </div>
                        <div className="text-sm font-semibold text-white">
                            Open Minds Society
                        </div>
                    </div>

                    <ul className="space-y-1.5 text-[10.5px] text-zinc-300 leading-snug">
                        <li>• Challenge the idea, never the person.</li>
                        <li>• Never judge your own battle.</li>
                        <li>• Cover at least 3 disciplines per season.</li>
                        <li>• Friendship always comes first.</li>
                    </ul>

                    <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-black/60 p-2.5">
                        <svg
                            viewBox="0 0 21 21"
                            className="h-12 w-12 shrink-0 rounded bg-white p-1 text-black"
                            aria-label="QR Code for oms.evergreeners.dev"
                        >
                            <rect x="0" y="0" width="7" height="7" fill="currentColor" />
                            <rect x="1" y="1" width="5" height="5" fill="#fff" />
                            <rect x="2" y="2" width="3" height="3" fill="currentColor" />
                            <rect x="14" y="0" width="7" height="7" fill="currentColor" />
                            <rect x="15" y="1" width="5" height="5" fill="#fff" />
                            <rect x="16" y="2" width="3" height="3" fill="currentColor" />
                            <rect x="0" y="14" width="7" height="7" fill="currentColor" />
                            <rect x="1" y="15" width="5" height="5" fill="#fff" />
                            <rect x="2" y="16" width="3" height="3" fill="currentColor" />
                            <rect x="9" y="1" width="2" height="2" fill="currentColor" />
                            <rect x="12" y="3" width="1" height="3" fill="currentColor" />
                            <rect x="8" y="6" width="3" height="2" fill="currentColor" />
                            <rect x="1" y="9" width="3" height="2" fill="currentColor" />
                            <rect x="6" y="9" width="4" height="2" fill="currentColor" />
                            <rect x="12" y="9" width="3" height="2" fill="currentColor" />
                            <rect x="17" y="9" width="3" height="3" fill="currentColor" />
                            <rect x="9" y="13" width="2" height="4" fill="currentColor" />
                            <rect x="13" y="13" width="4" height="2" fill="currentColor" />
                            <rect x="12" y="17" width="3" height="3" fill="currentColor" />
                            <rect x="17" y="16" width="3" height="4" fill="currentColor" />
                        </svg>
                        <div className="min-w-0">
                            <div className="text-[10px] font-bold text-primary truncate">
                                oms.evergreeners.dev
                            </div>
                            <div className="text-[9.5px] text-zinc-400">
                                Scan to open Season Hub
                            </div>
                        </div>
                    </div>
                </div>
            }
        />
    );
}
