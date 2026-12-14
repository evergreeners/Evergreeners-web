import { useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Github, RefreshCw, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useSession } from '@/lib/auth-client';
import { fetchWrapped } from '@/lib/wrapped/api';
import { WrappedStoryPlayer } from '@/components/wrapped/WrappedStoryPlayer';
import { WrappedLoader } from '@/components/wrapped/WrappedLoader';
import { useWrappedStatus } from '@/lib/wrapped/use-wrapped-status';

export default function WrappedStory() {
    const { year: yearParam } = useParams<{ year: string }>();
    const year = Number(yearParam);
    const navigate = useNavigate();
    const { data: session } = useSession();
    const token = session?.session?.token;
    const wrappedStatus = useWrappedStatus();

    const { data, isLoading, error, refetch, isRefetching } = useQuery({
        queryKey: ['wrapped', year, token],
        queryFn: () => fetchWrapped(year, token!),
        enabled: Boolean(token) && Number.isInteger(year) && wrappedStatus.canView,
        staleTime: 5 * 60 * 1000,
        retry: 0,
    });

    useEffect(() => {
        if (data?.meta.stale) {
            toast.warning('Showing your last saved snapshot — GitHub could not be refreshed.');
        }
    }, [data?.meta.stale]);

    if (!Number.isInteger(year) || year < 2008) {
        return <WrappedError title="That year does not exist." message="Pick a year from your wrap archive." />;
    }

    if (!wrappedStatus.isLoading && !wrappedStatus.canView) {
        return (
            <WrappedError
                title="Year Wrap isn't live yet."
                message="Check back soon — as soon as it goes live, this page unlocks automatically."
            />
        );
    }

    if (isLoading || wrappedStatus.isLoading) {
        return <WrappedLoader year={year} />;
    }

    if (error || !data) {
        const message = error instanceof Error ? error.message : 'Could not load this wrap.';
        const needsGithub = /github|connect/i.test(message);
        return (
            <WrappedError
                title={needsGithub ? 'Connect GitHub to unwrap this year.' : 'This year is out of reach.'}
                message={message}
                action={needsGithub ? (
                    <Link
                        to="/settings"
                        className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-bold text-black"
                    >
                        <Github className="h-4 w-4" /> Open Settings
                    </Link>
                ) : (
                    <button
                        type="button"
                        onClick={() => refetch()}
                        className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-bold text-black"
                    >
                        <RefreshCw className={isRefetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} /> Try again
                    </button>
                )}
            />
        );
    }

    return (
        <WrappedStoryPlayer
            data={data.wrapped}
            mode="owner"
            token={token}
            initialSlug={data.meta.shareSlug}
            views={data.meta.views}
            archiveHref="/wrapped"
            onClose={() => navigate('/wrapped')}
        />
    );
}

function WrappedError({ title, message, action }: { title: string; message: string; action?: React.ReactNode }) {
    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black px-6">
            <div className="w-full max-w-sm text-center">
                <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/25 bg-primary/10">
                    <Sparkles className="h-6 w-6 text-primary" />
                </div>
                <h1 className="text-2xl font-black tracking-tight text-white">{title}</h1>
                <p className="mt-2 text-sm leading-relaxed text-white/50">{message}</p>
                <div className="mt-6 flex flex-col items-center gap-3">
                    {action}
                    <Link
                        to="/wrapped"
                        className="inline-flex items-center gap-2 text-xs font-medium text-white/45 transition-colors hover:text-white"
                    >
                        <ArrowLeft className="h-3.5 w-3.5" /> Back to your years
                    </Link>
                </div>
            </div>
        </div>
    );
}
