import type { OmsXpEntry, OmsXpEntryReason } from './omsApi';

export interface OmsXpReasonMeta {
    label: string;
    badgeClass: string;
}

const XP_REASON_META: Record<OmsXpEntryReason, OmsXpReasonMeta> = {
    battle_finish: {
        label: 'Battle Completed',
        badgeClass: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
    },
    battle_win: {
        label: 'Battle Won',
        badgeClass: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    },
    battle_judge: {
        label: 'Battle Judging',
        badgeClass: 'border-violet-500/30 bg-violet-500/10 text-violet-300',
    },
    battle_peer: {
        label: 'Battle Peer Votes',
        badgeClass: 'border-teal-500/30 bg-teal-500/10 text-teal-300',
    },
    episode: {
        label: 'Episode Activity',
        badgeClass: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
    },
    reward_redemption: {
        label: 'Reward Redemption',
        badgeClass: 'border-red-500/30 bg-red-500/10 text-red-300',
    },
};

function humanizeXpReason(reason: string): string {
    const readable = reason
        .trim()
        .replace(/[_-]+/g, ' ')
        .replace(/\b\w/g, (char) => char.toUpperCase());
    return readable || 'XP Activity';
}

export function getXpReasonMeta(reason: string | null | undefined): OmsXpReasonMeta {
    if (typeof reason === 'string' && Object.prototype.hasOwnProperty.call(XP_REASON_META, reason)) {
        return XP_REASON_META[reason as OmsXpEntryReason];
    }
    return {
        label: humanizeXpReason(typeof reason === 'string' ? reason : ''),
        badgeClass: 'border-zinc-700 bg-zinc-900/60 text-zinc-300',
    };
}

export function formatXpAmount(amount: number): string {
    const absolute = Math.abs(amount).toLocaleString();
    if (amount > 0) return `+${absolute} XP`;
    if (amount < 0) return `-${absolute} XP`;
    return `${absolute} XP`;
}

function parseXpDate(createdAt: string | null | undefined): Date | null {
    if (typeof createdAt !== 'string' || !createdAt.trim()) return null;
    const date = new Date(createdAt);
    return Number.isNaN(date.getTime()) ? null : date;
}

export function formatXpEntryDate(createdAt: string | null | undefined): string {
    const date = parseXpDate(createdAt);
    return date ? date.toLocaleDateString() : 'Date unavailable';
}

export function sortXpEntries(entries: readonly OmsXpEntry[]): OmsXpEntry[] {
    return [...entries].sort((a, b) => {
        const timeA = parseXpDate(a.createdAt)?.getTime() ?? Number.NEGATIVE_INFINITY;
        const timeB = parseXpDate(b.createdAt)?.getTime() ?? Number.NEGATIVE_INFINITY;
        if (timeA !== timeB) return timeB - timeA;
        return b.id - a.id;
    });
}
