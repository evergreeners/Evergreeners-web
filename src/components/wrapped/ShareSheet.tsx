import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, ExternalLink, Link2, Loader2, Share2, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { WrapSnapshotData } from '@/lib/wrapped/types';
import { SHARE_THEMES, shareTheme } from '@/lib/wrapped/theme';
import {
    dataUrlToFile,
    downloadDataUrl,
    renderShareCard,
    shareFilename,
    type ShareFormat,
} from '@/lib/wrapped/share-card';
import { createWrappedShare } from '@/lib/wrapped/api';
import { shareText } from '@/lib/wrapped/format';

interface ShareSheetProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    data: WrapSnapshotData;
    token?: string;
    slug: string | null;
    onSlugChange: (slug: string) => void;
}

const THEME_KEY = 'evergreeners-wrapped-theme';

export function ShareSheet({ open, onOpenChange, data, token, slug, onSlugChange }: ShareSheetProps) {
    const [themeId, setThemeId] = useState<string>(() => {
        try {
            return localStorage.getItem(THEME_KEY) || 'forest';
        } catch {
            return 'forest';
        }
    });
    const [format, setFormat] = useState<ShareFormat>('story');
    const [preview, setPreview] = useState<string | null>(null);
    const [building, setBuilding] = useState(false);
    const [sharing, setSharing] = useState(false);
    const [copied, setCopied] = useState(false);
    const [publicUrl, setPublicUrl] = useState<string | null>(null);

    const theme = useMemo(() => shareTheme(themeId), [themeId]);

    useEffect(() => {
        try {
            localStorage.setItem(THEME_KEY, themeId);
        } catch {
            // localStorage can be unavailable in private mode; theming still works.
        }
    }, [themeId]);

    useEffect(() => {
        if (!open) return;
        let cancelled = false;
        setBuilding(true);
        renderShareCard(data, themeId, format)
            .then((url) => {
                if (!cancelled) setPreview(url);
            })
            .catch((error) => {
                console.error('Share card render failed', error);
                if (!cancelled) toast.error('Could not render the share card');
            })
            .finally(() => {
                if (!cancelled) setBuilding(false);
            });
        return () => {
            cancelled = true;
        };
    }, [open, data, themeId, format]);

    async function ensureLink(): Promise<string | null> {
        if (publicUrl) return publicUrl;
        if (!token) {
            toast.error('Sign in again to create a public link');
            return null;
        }
        try {
            const share = await createWrappedShare(data.year, token);
            // Build the URL against the current origin so dev and production both
            // point at the host the reader is actually on.
            const url = `${window.location.origin}/w/${share.slug}`;
            setPublicUrl(url);
            onSlugChange(share.slug);
            return url;
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Could not create the link');
            return null;
        }
    }

    async function handleDownload() {
        try {
            const url = preview || await renderShareCard(data, themeId, format);
            downloadDataUrl(url, shareFilename(data, format));
            toast.success('Card downloaded');
        } catch {
            toast.error('Could not download the card');
        }
    }

    async function handleCopyLink() {
        const url = await ensureLink();
        if (!url) return;
        try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            toast.success('Link copied');
            setTimeout(() => setCopied(false), 2200);
        } catch {
            toast.error('Could not copy the link');
        }
    }

    async function handleNativeShare() {
        setSharing(true);
        try {
            const url = await renderShareCard(data, themeId, format);
            const file = dataUrlToFile(url, shareFilename(data, format));
            const link = await ensureLink();
            const text = shareText(data.gardener.name, data.year, data.headline.totalContributions, link || '');
            if (file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
                await navigator.share({
                    files: [file],
                    title: `My ${data.year} Wrapped`,
                    text,
                });
            } else if (link && typeof navigator.share === 'function') {
                await navigator.share({ title: `My ${data.year} Wrapped`, text, url: link });
            } else {
                await handleCopyLink();
            }
        } catch (error) {
            if ((error as Error)?.name !== 'AbortError') {
                toast.error('Could not open the share sheet');
            }
        } finally {
            setSharing(false);
        }
    }

    async function handleX() {
        const url = await ensureLink();
        if (!url) return;
        const text = shareText(data.gardener.name, data.year, data.headline.totalContributions, url);
        window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    }

    async function handleOpenLink() {
        const url = await ensureLink();
        if (url) window.open(url, '_blank', 'noopener,noreferrer');
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[92dvh] overflow-y-auto border-white/10 bg-zinc-950 p-0 sm:max-w-md">
                <div className="p-5 pb-0">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-base">
                            <Sparkles className="h-4 w-4 text-primary" />
                            Share your {data.year}
                        </DialogTitle>
                        <DialogDescription>
                            A ready-to-post card, plus a public link to the full story.
                        </DialogDescription>
                    </DialogHeader>
                </div>

                <div className="px-5 pt-4">
                    <div
                        className="relative flex items-center justify-center overflow-hidden rounded-2xl border border-white/10 p-3"
                        style={{ background: `linear-gradient(160deg, ${theme.from}, ${theme.to})` }}
                    >
                        {building || !preview ? (
                            <div className="flex h-[260px] items-center justify-center">
                                <Loader2 className="h-6 w-6 animate-spin text-white/60" />
                            </div>
                        ) : (
                            <img
                                src={preview}
                                alt={`Wrapped share card, ${format}`}
                                className={cn(
                                    'rounded-lg shadow-2xl',
                                    format === 'story' ? 'max-h-[320px] w-auto' : 'w-full',
                                )}
                            />
                        )}
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-3">
                        <div className="flex rounded-full border border-white/10 bg-white/[0.03] p-0.5">
                            {(['story', 'post'] as ShareFormat[]).map((option) => (
                                <button
                                    key={option}
                                    type="button"
                                    onClick={() => setFormat(option)}
                                    className={cn(
                                        'rounded-full px-3 py-1.5 text-[11px] font-medium capitalize transition-colors',
                                        format === option ? 'bg-white text-black' : 'text-white/50 hover:text-white',
                                    )}
                                >
                                    {option === 'story' ? 'Story 9:16' : 'Post 16:9'}
                                </button>
                            ))}
                        </div>
                        <div className="flex gap-1.5">
                            {SHARE_THEMES.map((option) => (
                                <button
                                    key={option.id}
                                    type="button"
                                    aria-label={`${option.name} theme`}
                                    onClick={() => setThemeId(option.id)}
                                    className={cn(
                                        'h-6 w-6 rounded-full border transition-transform',
                                        themeId === option.id
                                            ? 'scale-110 border-white'
                                            : 'border-white/20 hover:scale-105',
                                    )}
                                    style={{ background: `linear-gradient(135deg, ${option.from}, ${option.accent})` }}
                                />
                            ))}
                        </div>
                    </div>
                </div>

                <div className="space-y-2.5 p-5 pt-4">
                    <button
                        type="button"
                        onClick={handleNativeShare}
                        disabled={sharing}
                        className="flex w-full items-center justify-center gap-2 rounded-full bg-primary px-4 py-3 text-sm font-bold text-black transition-transform active:scale-[0.99] disabled:opacity-60"
                    >
                        {sharing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
                        Share card
                    </button>

                    <div className="grid grid-cols-2 gap-2.5">
                        <button
                            type="button"
                            onClick={handleDownload}
                            className="flex items-center justify-center gap-2 rounded-full border border-white/12 px-3 py-2.5 text-xs font-medium text-white/75 transition-colors hover:bg-white/[0.06]"
                        >
                            <Download className="h-3.5 w-3.5" /> Download PNG
                        </button>
                        <button
                            type="button"
                            onClick={handleCopyLink}
                            className="flex items-center justify-center gap-2 rounded-full border border-white/12 px-3 py-2.5 text-xs font-medium text-white/75 transition-colors hover:bg-white/[0.06]"
                        >
                            {copied ? <Check className="h-3.5 w-3.5 text-primary" /> : <Copy className="h-3.5 w-3.5" />}
                            {copied ? 'Copied' : 'Copy link'}
                        </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                        <button
                            type="button"
                            onClick={handleX}
                            className="flex items-center justify-center gap-2 rounded-full border border-white/12 px-3 py-2.5 text-xs font-medium text-white/75 transition-colors hover:bg-white/[0.06]"
                        >
                            <ExternalLink className="h-3.5 w-3.5" /> Post on X
                        </button>
                        <button
                            type="button"
                            onClick={handleOpenLink}
                            className="flex items-center justify-center gap-2 rounded-full border border-white/12 px-3 py-2.5 text-xs font-medium text-white/75 transition-colors hover:bg-white/[0.06]"
                        >
                            <Link2 className="h-3.5 w-3.5" /> Open link
                        </button>
                    </div>

                    <p className="pt-1 text-center text-[10px] leading-relaxed text-white/30">
                        The link is public but unguessable. Revoke it any time from your archive.
                    </p>
                </div>
            </DialogContent>
        </Dialog>
    );
}
