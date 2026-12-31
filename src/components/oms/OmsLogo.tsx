import { cn } from '@/lib/utils';

export type OmsLogoSize = 'sm' | 'md' | 'lg' | 'xl';

export interface OmsLogoProps {
    size?: OmsLogoSize;
    showFullName?: boolean;
    subtitle?: string;
    className?: string;
    markClassName?: string;
    fullNameClassName?: string;
}

const SIZE_CLASSES: Record<OmsLogoSize, string> = {
    sm: 'h-7',
    md: 'h-10',
    lg: 'h-14',
    xl: 'h-20 sm:h-24',
};

const LABEL_CLASSES: Record<OmsLogoSize, string> = {
    sm: 'text-[9px] tracking-[0.26em]',
    md: 'text-[10px] tracking-[0.28em]',
    lg: 'text-[11px] tracking-[0.32em]',
    xl: 'text-xs sm:text-[13px] tracking-[0.34em]',
};

/**
 * Adaptive transparent OMS logo mark rendered via CSS mask + currentColor
 * so it automatically adapts to any light, dark, or tinted background.
 * Asset aspect ratio matches public/images/oms/oms-logo-mask.png (640x251).
 */
export function OmsLogo({
    size = 'md',
    showFullName = false,
    subtitle,
    className,
    markClassName,
    fullNameClassName,
}: OmsLogoProps) {
    return (
        <div
            className={cn(
                'inline-flex flex-col items-center justify-center text-foreground select-none',
                className
            )}
        >
            <div
                role="img"
                aria-label="OMS"
                style={{
                    aspectRatio: '640 / 251',
                    backgroundColor: 'currentColor',
                    maskImage: "url('/images/oms/oms-logo-mask.png')",
                    WebkitMaskImage: "url('/images/oms/oms-logo-mask.png')",
                    maskSize: 'contain',
                    WebkitMaskSize: 'contain',
                    maskRepeat: 'no-repeat',
                    WebkitMaskRepeat: 'no-repeat',
                    maskPosition: 'center',
                    WebkitMaskPosition: 'center',
                }}
                className={cn(SIZE_CLASSES[size], 'w-auto shrink-0', markClassName)}
            />
            {showFullName && (
                <span
                    className={cn(
                        'mt-3 font-sans font-semibold uppercase opacity-85 whitespace-nowrap',
                        LABEL_CLASSES[size],
                        fullNameClassName
                    )}
                >
                    Open Minds Society
                </span>
            )}
            {subtitle && (
                <span className="mt-1.5 text-xs text-muted-foreground tracking-wide">
                    {subtitle}
                </span>
            )}
        </div>
    );
}
