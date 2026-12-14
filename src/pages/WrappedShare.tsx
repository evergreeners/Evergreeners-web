import { useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Loader2, LockKeyhole, Sparkles } from 'lucide-react';
import { fetchPublicWrapped } from '@/lib/wrapped/api';
import { WrappedStoryPlayer } from '@/components/wrapped/WrappedStoryPlayer';

function setMeta(attribute: 'name' | 'property', key: string, content: string): void {
    let tag = document.head.querySelector(`meta[${attribute}="${key}"]`) as HTMLMetaElement | null;
    if (!tag) {
        tag = document.createElement('meta');
        tag.setAttribute(attribute, key);
        document.head.appendChild(tag);
    }
    tag.setAttribute('content', content);
}

export default function WrappedShare() {
    const { slug = '' } = useParams<{ slug: string }>();
    const navigate = useNavigate();

    const { data, isLoading, error } = useQuery({
        queryKey: ['wrappedPublic', slug],
        queryFn: () => fetchPublicWrapped(slug),
        enabled: Boolean(slug),
        staleTime: 60 * 1000,
        retry: 0,
    });

    useEffect(() => {
        if (!data) return;
        const year = data.wrapped.year;
        const title = `${data.owner.name} (@${data.owner.username}) — ${year} Wrapped`;
        const description = `${data.wrapped.headline.totalContributions.toLocaleString()} contributions, a ${data.wrapped.streaks.longest}-day streak, and ${data.wrapped.headline.activeDays} active days. ${data.wrapped.identity.archetype.title}.`;
        document.title = `${title} · Evergreeners`;
        setMeta('property', 'og:title', title);
        setMeta('property', 'og:description', description);
        setMeta('property', 'og:type', 'website');
        setMeta('property', 'og:url', window.location.href);
        setMeta('property', 'og:image', `${window.location.origin}/api/wrapped/share/${slug}/og-image`);
        setMeta('name', 'twitter:card', 'summary_large_image');
        setMeta('name', 'twitter:title', title);
        setMeta('name', 'twitter:description', description);
        setMeta('name', 'twitter:image', `${window.location.origin}/api/wrapped/share/${slug}/og-image`);
        setMeta('name', 'description', description);

        let canonical = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
        if (!canonical) {
            canonical = document.createElement('link');
            canonical.rel = 'canonical';
            document.head.appendChild(canonical);
        }
        canonical.href = window.location.href;
    }, [data, slug]);

    if (isLoading) {
        return (
            <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black">
                <Loader2 className="h-7 w-7 animate-spin text-primary" />
                <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.24em] text-white/40">
                    Opening the wrap
                </p>
            </div>
        );
    }

    if (error || !data) {
        return (
            <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black px-6">
                <div className="w-full max-w-sm text-center">
                    <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03]">
                        <LockKeyhole className="h-6 w-6 text-white/50" />
                    </div>
                    <h1 className="text-2xl font-black tracking-tight text-white">
                        This wrap is private.
                    </h1>
                    <p className="mt-2 text-sm leading-relaxed text-white/50">
                        The link may have been revoked, or the Gardener made their profile private.
                    </p>
                    <Link
                        to="/"
                        className="mt-6 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-bold text-black"
                    >
                        <Sparkles className="h-4 w-4" /> Grow your own
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <>
            <WrappedStoryPlayer
                data={data.wrapped}
                mode="public"
                views={data.meta.views}
                onClose={() => navigate('/')}
            />
            <div className="pointer-events-none fixed inset-x-0 bottom-2 z-[101] flex justify-center">
                <Link
                    to="/signup"
                    className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.2em] text-white/45 backdrop-blur transition-colors hover:text-white"
                >
                    Evergreeners <ArrowRight className="h-3 w-3" />
                </Link>
            </div>
        </>
    );
}
