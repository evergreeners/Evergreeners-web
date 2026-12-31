import { OmsLogo } from '@/components/oms/OmsLogo';
import { cn } from '@/lib/utils';

interface EvergreenersLoaderProps {
    label?: string;
    className?: string;
}

export function EvergreenersLoader({ label, className }: EvergreenersLoaderProps) {
    return (
        <div
            role="status"
            aria-label={label || 'Loading Open Minds Society'}
            className={cn(
                'relative flex flex-col items-center justify-center gap-5 py-16 text-foreground',
                className
            )}
        >
            <div className="relative flex flex-col items-center">
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-8 rounded-full bg-primary/15 blur-2xl animate-pulse"
                />
                <div className="relative animate-[oms-breathe_2s_ease-in-out_infinite]">
                    <OmsLogo size="lg" showFullName />
                </div>
            </div>

            <div className="relative h-0.5 w-36 overflow-hidden rounded-full bg-current/15">
                <div
                    aria-hidden="true"
                    className="h-full w-1/2 rounded-full bg-primary animate-[oms-shimmer_1.3s_ease-in-out_infinite]"
                />
            </div>

            {label && (
                <p className="text-xs font-medium text-muted-foreground tracking-wide">{label}</p>
            )}
        </div>
    );
}
