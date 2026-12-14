// ─── Year Wrap formatting helpers ────────────────────────────────────────────

export function formatNumber(value: number | null | undefined): string {
    if (value === null || value === undefined || Number.isNaN(value)) return '0';
    return Math.round(value).toLocaleString('en-US');
}

export function compactNumber(value: number | null | undefined): string {
    if (value === null || value === undefined || Number.isNaN(value)) return '0';
    if (Math.abs(value) < 1000) return String(Math.round(value));
    if (Math.abs(value) < 1000000) {
        const short = value / 1000;
        return `${short >= 100 ? Math.round(short) : short.toFixed(1).replace(/\.0$/, '')}k`;
    }
    const short = value / 1000000;
    return `${short.toFixed(1).replace(/\.0$/, '')}m`;
}

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseDate(iso: string): Date | null {
    const date = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? null : date;
}

export function formatShortDate(iso: string | null | undefined): string {
    if (!iso) return '';
    const date = parseDate(iso);
    if (!date) return '';
    return `${MONTHS_SHORT[date.getUTCMonth()]} ${date.getUTCDate()}`;
}

export function formatLongDate(iso: string | null | undefined): string {
    if (!iso) return '';
    const date = parseDate(iso);
    if (!date) return '';
    return `${MONTHS_SHORT[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

export function formatDateRange(start: string | null, end: string | null): string {
    if (!start || !end) return '';
    return `${formatShortDate(start)} – ${formatShortDate(end)}`;
}

export function monthAbbr(index: number): string {
    return MONTHS_SHORT[index] || '';
}

export function weekdayAbbr(index: number): string {
    return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][index] || '';
}

export function ordinal(value: number): string {
    const mod100 = value % 100;
    if (mod100 >= 11 && mod100 <= 13) return `${value}th`;
    switch (value % 10) {
        case 1: return `${value}st`;
        case 2: return `${value}nd`;
        case 3: return `${value}rd`;
        default: return `${value}th`;
    }
}

export function shareText(name: string, year: number, total: number, url: string): string {
    return `${name}'s ${year} in code: ${formatNumber(total)} contributions. My Evergreeners Wrapped is out 🌲\n${url}`;
}

/** Human sentence for the year-over-year comparison slide. */
export function comparisonSentence(data: {
    year: number;
    headline?: { totalContributions: number };
    comparison: { direction: string; previousTotal: number | null; deltaPercent: number | null };
}): string {
    const { comparison } = data;
    const total = data.headline?.totalContributions ?? 0;

    if (comparison.previousTotal === null) {
        return `${data.year} was a fresh chapter.`;
    }
    if (comparison.previousTotal === 0) {
        return total > 0
            ? `You went from a quiet ${data.year - 1} to a year in motion.`
            : `A quiet ${data.year}. Rest is part of the practice.`;
    }
    if (comparison.direction === 'flat') {
        return `You held the line with ${formatNumber(comparison.previousTotal)} last year.`;
    }
    if (comparison.direction === 'up') {
        return `${Math.abs(comparison.deltaPercent || 0)}% more than ${data.year - 1}. The garden got bigger.`;
    }
    return `${Math.abs(comparison.deltaPercent || 0)}% less than ${data.year - 1}. A quieter season — not a lesser one.`;
}
