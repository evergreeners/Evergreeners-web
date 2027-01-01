import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';

export interface OmsIconProps {
    name: string;
    className?: string;
    filled?: boolean;
    label?: string;
}

/**
 * Material Symbols Rounded icon wrapper for OMS UI.
 * Keeps sizing and alignment consistent without generic icon packs.
 */
export function OmsIcon({ name, className, filled = false, label }: OmsIconProps) {
    const style: CSSProperties = {
        fontVariationSettings: `'FILL' ${filled ? 1 : 0}, 'wght' 500, 'GRAD' 0, 'opsz' 24`,
    };

    return (
        <span
            aria-hidden={label ? undefined : true}
            aria-label={label}
            role={label ? 'img' : undefined}
            style={style}
            className={cn(
                'material-symbols-rounded inline-flex items-center justify-center select-none leading-none shrink-0 text-[18px]',
                className
            )}
        >
            {name}
        </span>
    );
}
