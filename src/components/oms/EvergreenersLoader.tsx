import { motion } from 'framer-motion';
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
                <motion.div
                    initial={{ opacity: 0.75, scale: 0.97 }}
                    animate={{ opacity: [0.75, 1, 0.75], scale: [0.97, 1, 0.97] }}
                    transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                    className="relative"
                >
                    <OmsLogo size="lg" showFullName />
                </motion.div>
            </div>

            <div className="relative h-0.5 w-36 overflow-hidden rounded-full bg-current/15">
                <motion.div
                    aria-hidden="true"
                    initial={{ x: '-100%' }}
                    animate={{ x: '200%' }}
                    transition={{ duration: 1.3, repeat: Infinity, ease: 'easeInOut' }}
                    className="h-full w-1/2 rounded-full bg-primary"
                />
            </div>

            {label && (
                <p className="text-xs font-medium text-muted-foreground tracking-wide">{label}</p>
            )}
        </div>
    );
}
