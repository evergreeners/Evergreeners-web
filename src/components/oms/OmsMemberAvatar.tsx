import { cn } from '@/lib/utils';

interface OmsMemberAvatarProps {
    name?: string | null;
    image?: string | null;
    size?: 'xs' | 'sm' | 'md';
    className?: string;
}

const SIZE_MAP = {
    xs: 'h-5 w-5 text-[9px]',
    sm: 'h-7 w-7 text-[10px]',
    md: 'h-10 w-10 text-xs',
} as const;

function getInitials(name: string | null | undefined): string {
    if (!name) return 'OM';
    return (
        name
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((p) => p[0]?.toUpperCase() ?? '')
            .join('') || 'OM'
    );
}

export function OmsMemberAvatar({
    name,
    image,
    size = 'sm',
    className,
}: OmsMemberAvatarProps) {
    if (image) {
        return (
            <img
                src={image}
                alt={name ?? 'OMS Member'}
                loading="lazy"
                className={cn(
                    'rounded-full object-cover border border-white/15 shrink-0',
                    SIZE_MAP[size],
                    className
                )}
            />
        );
    }

    return (
        <div
            aria-hidden="true"
            className={cn(
                'rounded-full border border-primary/40 bg-zinc-900 text-primary font-bold flex items-center justify-center shrink-0',
                SIZE_MAP[size],
                className
            )}
        >
            {getInitials(name)}
        </div>
    );
}
