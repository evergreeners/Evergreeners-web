import { cn } from '@/lib/utils';

interface EvergreenersLoaderProps {
    label?: string;
    className?: string;
}

export function EvergreenersLoader({ label, className }: EvergreenersLoaderProps) {
    return (
        <div className={cn('flex flex-col items-center justify-center gap-4 py-16', className)}>
            <div className="loader-logo" role="status" aria-label={label || 'Loading'}>
                <div className="loader-ring" />
                <div className="loader-ring" />
                <div className="loader-ring" />
                <div className="loader-dot" />
            </div>
            {label && (
                <p className="text-sm font-medium text-zinc-400 tracking-wide">{label}</p>
            )}
        </div>
    );
}
