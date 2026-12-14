// ─── Year Wrap share card renderer (Canvas, no external service) ─────────────

import { compactNumber, formatDateRange, formatNumber } from './format';
import { shareTheme, type ShareTheme } from './theme';
import type { WrapSnapshotData } from './types';

export type ShareFormat = 'story' | 'post';

const DIMENSIONS: Record<ShareFormat, { width: number; height: number }> = {
    story: { width: 1080, height: 1920 },
    post: { width: 1200, height: 630 },
};

function roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    width: number,
    height: number,
    radius: number,
): void {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
}

/**
 * The Evergreeners mark: a 6×6 pixel grid with a green gradient, the same
 * geometry as the app logo. Never a tree, never a star.
 */
function drawGardenMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string): void {
    const cells = 6;
    const unit = size / cells;
    const shades = [0.28, 0.42, 0.62, 0.82, 1, 0.7];
    for (let row = 0; row < cells; row += 1) {
        for (let col = 0; col < cells; col += 1) {
            const distance = Math.abs(row - col);
            ctx.globalAlpha = distance <= 1 ? 1 : 0.55;
            ctx.fillStyle = color;
            ctx.globalAlpha *= shades[(row + col) % shades.length];
            roundRect(
                ctx,
                x + col * unit,
                y + row * unit,
                unit * 0.82,
                unit * 0.82,
                unit * 0.14,
            );
            ctx.fill();
        }
    }
    ctx.globalAlpha = 1;
}

function drawStory(ctx: CanvasRenderingContext2D, data: WrapSnapshotData, theme: ShareTheme): void {
    const { width, height } = DIMENSIONS.story;
    const hover = ctx.createLinearGradient(0, 0, width, height);
    hover.addColorStop(0, theme.from);
    hover.addColorStop(1, theme.to);
    ctx.fillStyle = hover;
    ctx.fillRect(0, 0, width, height);

    const halo = ctx.createRadialGradient(width * 0.8, height * 0.18, 0, width * 0.8, height * 0.18, width * 0.8);
    halo.addColorStop(0, `${theme.accent}44`);
    halo.addColorStop(1, `${theme.accent}00`);
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = `${theme.accent}55`;
    ctx.lineWidth = 2;
    roundRect(ctx, 48, 48, width - 96, height - 96, 48);
    ctx.stroke();

    drawGardenMark(ctx, 88, 100, 54, theme.accent);
    ctx.fillStyle = theme.ink;
    ctx.font = '700 26px "Courier New", monospace';
    ctx.fillText('EVERGREENERS', 168, 132);
    ctx.fillStyle = theme.muted;
    ctx.font = '400 20px "Courier New", monospace';
    ctx.fillText('WRAPPED', 168, 160);
    ctx.textAlign = 'right';
    ctx.fillStyle = theme.accent;
    ctx.font = '700 30px "Courier New", monospace';
    ctx.fillText(String(data.year), width - 88, 146);
    ctx.textAlign = 'left';

    // Headline number
    ctx.fillStyle = theme.ink;
    ctx.font = '900 210px Arial, Helvetica, sans-serif';
    ctx.fillText(formatNumber(data.headline.totalContributions), 84, 720);
    ctx.fillStyle = theme.muted;
    ctx.font = '700 28px "Courier New", monospace';
    ctx.fillText('CONTRIBUTIONS', 92, 776);

    // Stat row
    const stats = [
        { label: 'ACTIVE DAYS', value: String(data.headline.activeDays) },
        { label: 'LONGEST STREAK', value: `${data.streaks.longest}d` },
        { label: 'CONSISTENCY', value: `${data.headline.consistency}%` },
        { label: 'EVERGREEN', value: String(data.headline.evergreenScore) },
    ];
    const colWidth = (width - 168) / 4;
    stats.forEach((stat, index) => {
        const x = 88 + index * colWidth;
        ctx.fillStyle = theme.accent;
        ctx.font = '700 18px "Courier New", monospace';
        ctx.fillText(stat.label, x, 872);
        ctx.fillStyle = theme.ink;
        ctx.font = '800 54px Arial, Helvetica, sans-serif';
        ctx.fillText(stat.value, x, 936);
    });

    // Monthly bars
    const monthly = data.calendar.monthly;
    const maxMonth = Math.max(1, ...monthly.map((month) => month.total));
    const chartX = 88;
    const chartY = 1080;
    const chartW = width - 176;
    const chartH = 220;
    const gap = 14;
    const barW = monthly.length > 0 ? (chartW - gap * (monthly.length - 1)) / monthly.length : 0;

    ctx.fillStyle = theme.muted;
    ctx.font = '700 18px "Courier New", monospace';
    ctx.fillText('THE YEAR, MONTH BY MONTH', chartX, chartY - 24);

    monthly.forEach((month, index) => {
        const h = Math.max(6, (month.total / maxMonth) * chartH);
        const x = chartX + index * (barW + gap);
        const y = chartY + chartH - h;
        ctx.fillStyle = month.total === maxMonth ? theme.accent : `${theme.accent}66`;
        roundRect(ctx, x, y, barW, h, 8);
        ctx.fill();
        if (index % 2 === 0) {
            ctx.fillStyle = theme.muted;
            ctx.font = '500 16px "Courier New", monospace';
            ctx.fillText(month.label.slice(0, 3).toUpperCase(), x, chartY + chartH + 28);
        }
    });

    // Identity
    ctx.fillStyle = theme.accent;
    ctx.font = '700 22px "Courier New", monospace';
    ctx.fillText('THE VERDICT', 88, 1420);
    ctx.fillStyle = theme.ink;
    ctx.font = '800 68px Arial, Helvetica, sans-serif';
    ctx.fillText(data.identity.archetype.title, 84, 1496);

    ctx.fillStyle = theme.muted;
    ctx.font = '400 30px Arial, Helvetica, sans-serif';
    wrapText(ctx, data.identity.narrative, 88, 1560, width - 176, 44, 4);

    // Top language / repo
    const topLanguage = data.languages[0]?.name;
    const topRepo = data.repositories[0]?.nameWithOwner;
    ctx.fillStyle = theme.ink;
    ctx.font = '700 28px Arial, Helvetica, sans-serif';
    const craft = [topLanguage, topRepo].filter(Boolean).join('  ·  ');
    if (craft) ctx.fillText(craft, 88, 1750);

    // Footer
    ctx.fillStyle = theme.accent;
    ctx.font = '700 24px "Courier New", monospace';
    ctx.fillText(data.gardener.name, 88, 1810);
    ctx.fillStyle = theme.muted;
    ctx.font = '400 22px "Courier New", monospace';
    ctx.fillText(`@${data.gardener.username}`, 88, 1844);
    ctx.textAlign = 'right';
    ctx.fillStyle = theme.muted;
    ctx.fillText('evergreeners.dev', width - 88, 1844);
    ctx.textAlign = 'left';
}

function drawPost(ctx: CanvasRenderingContext2D, data: WrapSnapshotData, theme: ShareTheme): void {
    const { width, height } = DIMENSIONS.post;
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, theme.from);
    bg.addColorStop(1, theme.to);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const halo = ctx.createRadialGradient(width * 0.82, height * 0.15, 0, width * 0.82, height * 0.15, width * 0.6);
    halo.addColorStop(0, `${theme.accent}44`);
    halo.addColorStop(1, `${theme.accent}00`);
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = `${theme.accent}55`;
    ctx.lineWidth = 2;
    roundRect(ctx, 28, 28, width - 56, height - 56, 28);
    ctx.stroke();

    drawGardenMark(ctx, 56, 54, 32, theme.accent);
    ctx.fillStyle = theme.ink;
    ctx.font = '700 19px "Courier New", monospace';
    ctx.fillText('EVERGREENERS WRAPPED', 106, 80);
    ctx.textAlign = 'right';
    ctx.fillStyle = theme.accent;
    ctx.font = '700 22px "Courier New", monospace';
    ctx.fillText(String(data.year), width - 56, 80);
    ctx.textAlign = 'left';

    ctx.fillStyle = theme.ink;
    ctx.font = '900 132px Arial, Helvetica, sans-serif';
    ctx.fillText(formatNumber(data.headline.totalContributions), 56, 260);
    ctx.fillStyle = theme.muted;
    ctx.font = '700 20px "Courier New", monospace';
    ctx.fillText('CONTRIBUTIONS', 60, 300);

    ctx.fillStyle = theme.ink;
    ctx.font = '800 38px Arial, Helvetica, sans-serif';
    ctx.fillText(data.gardener.name, 58, 378);
    ctx.fillStyle = theme.muted;
    ctx.font = '400 20px "Courier New", monospace';
    ctx.fillText(`@${data.gardener.username}  ·  ${data.identity.archetype.title}`, 58, 410);

    const stats = [
        ['ACTIVE DAYS', String(data.headline.activeDays)],
        ['LONGEST STREAK', `${data.streaks.longest}d`],
        ['CONSISTENCY', `${data.headline.consistency}%`],
        ['TOP LANGUAGE', data.languages[0]?.name || '—'],
    ] as const;
    stats.forEach(([label, value], index) => {
        const x = 58 + index * 230;
        ctx.fillStyle = theme.muted;
        ctx.font = '700 15px "Courier New", monospace';
        ctx.fillText(label, x, 486);
        ctx.fillStyle = theme.ink;
        ctx.font = '800 30px Arial, Helvetica, sans-serif';
        ctx.fillText(value, x, 524);
    });

    ctx.fillStyle = theme.muted;
    ctx.font = '400 16px "Courier New", monospace';
    ctx.textAlign = 'right';
    ctx.fillText('evergreeners.dev', width - 56, 572);
    ctx.textAlign = 'left';
}

function wrapText(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    y: number,
    maxWidth: number,
    lineHeight: number,
    maxLines: number,
): void {
    const words = text.split(/\s+/).filter(Boolean);
    let line = '';
    let currentY = y;
    let lines = 0;

    for (let i = 0; i < words.length; i += 1) {
        const candidate = line ? `${line} ${words[i]}` : words[i];
        if (ctx.measureText(candidate).width > maxWidth && line) {
            ctx.fillText(line, x, currentY);
            lines += 1;
            if (lines >= maxLines) return;
            line = words[i];
            currentY += lineHeight;
        } else {
            line = candidate;
        }
    }
    if (line && lines < maxLines) ctx.fillText(line, x, currentY);
}

export async function renderShareCard(
    data: WrapSnapshotData,
    themeId: string,
    format: ShareFormat,
): Promise<string> {
    const theme = shareTheme(themeId);
    const { width, height } = DIMENSIONS[format];

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available in this browser');

    if (format === 'story') drawStory(ctx, data, theme);
    else drawPost(ctx, data, theme);

    return canvas.toDataURL('image/png');
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
}

export function dataUrlToFile(dataUrl: string, filename: string): File | null {
    try {
        const [header, base64] = dataUrl.split(',');
        const mime = /data:(.*?);base64/.exec(header)?.[1] || 'image/png';
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        return new File([bytes], filename, { type: mime });
    } catch {
        return null;
    }
}

export function shareFilename(data: WrapSnapshotData, format: ShareFormat): string {
    return `evergreeners-wrapped-${data.gardener.username}-${data.year}-${format}.png`;
}

/** Small helper for the archive cards: a heat-grid summary from the snapshot. */
export function wrappedStreakLabel(data: WrapSnapshotData): string {
    if (!data.streaks.longest) return 'No streak recorded';
    return `${data.streaks.longest}-day streak · ${formatDateRange(data.streaks.longestStart, data.streaks.longestEnd)}`;
}

export function wrappedCompactTotal(data: WrapSnapshotData): string {
    return compactNumber(data.headline.totalContributions);
}
