// 7-row pixel matrix generator for GitHub commit heatmap art

export const BITMAP_FONT_7X4: Record<string, number[][]> = {
    '0': [
        [1, 1, 1, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 1, 1, 1],
    ],
    '1': [
        [0, 1],
        [1, 1],
        [0, 1],
        [0, 1],
        [0, 1],
        [0, 1],
        [1, 1],
    ],
    '2': [
        [1, 1, 1, 1],
        [0, 0, 0, 1],
        [0, 0, 0, 1],
        [1, 1, 1, 1],
        [1, 0, 0, 0],
        [1, 0, 0, 0],
        [1, 1, 1, 1],
    ],
    '3': [
        [1, 1, 1, 1],
        [0, 0, 0, 1],
        [0, 0, 0, 1],
        [1, 1, 1, 1],
        [0, 0, 0, 1],
        [0, 0, 0, 1],
        [1, 1, 1, 1],
    ],
    '4': [
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 1, 1, 1],
        [0, 0, 0, 1],
        [0, 0, 0, 1],
        [0, 0, 0, 1],
    ],
    '5': [
        [1, 1, 1, 1],
        [1, 0, 0, 0],
        [1, 0, 0, 0],
        [1, 1, 1, 1],
        [0, 0, 0, 1],
        [0, 0, 0, 1],
        [1, 1, 1, 1],
    ],
    '6': [
        [1, 1, 1, 1],
        [1, 0, 0, 0],
        [1, 0, 0, 0],
        [1, 1, 1, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 1, 1, 1],
    ],
    '7': [
        [1, 1, 1, 1],
        [0, 0, 0, 1],
        [0, 0, 0, 1],
        [0, 0, 1, 0],
        [0, 1, 0, 0],
        [0, 1, 0, 0],
        [0, 1, 0, 0],
    ],
    '8': [
        [1, 1, 1, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 1, 1, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 1, 1, 1],
    ],
    '9': [
        [1, 1, 1, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 1, 1, 1],
        [0, 0, 0, 1],
        [0, 0, 0, 1],
        [1, 1, 1, 1],
    ],
    'A': [
        [0, 1, 1, 0],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 1, 1, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
    ],
    'B': [
        [1, 1, 1, 0],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 1, 1, 0],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 1, 1, 0],
    ],
    'C': [
        [1, 1, 1, 1],
        [1, 0, 0, 0],
        [1, 0, 0, 0],
        [1, 0, 0, 0],
        [1, 0, 0, 0],
        [1, 0, 0, 0],
        [1, 1, 1, 1],
    ],
    'D': [
        [1, 1, 1, 0],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 1, 1, 0],
    ],
    'E': [
        [1, 1, 1, 1],
        [1, 0, 0, 0],
        [1, 0, 0, 0],
        [1, 1, 1, 0],
        [1, 0, 0, 0],
        [1, 0, 0, 0],
        [1, 1, 1, 1],
    ],
    'F': [
        [1, 1, 1, 1],
        [1, 0, 0, 0],
        [1, 0, 0, 0],
        [1, 1, 1, 0],
        [1, 0, 0, 0],
        [1, 0, 0, 0],
        [1, 0, 0, 0],
    ],
    'G': [
        [1, 1, 1, 1],
        [1, 0, 0, 0],
        [1, 0, 0, 0],
        [1, 0, 1, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 1, 1, 1],
    ],
    'H': [
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 1, 1, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
    ],
    'I': [
        [1, 1, 1],
        [0, 1, 0],
        [0, 1, 0],
        [0, 1, 0],
        [0, 1, 0],
        [0, 1, 0],
        [1, 1, 1],
    ],
    'L': [
        [1, 0, 0],
        [1, 0, 0],
        [1, 0, 0],
        [1, 0, 0],
        [1, 0, 0],
        [1, 0, 0],
        [1, 1, 1],
    ],
    'M': [
        [1, 0, 0, 0, 1],
        [1, 1, 0, 1, 1],
        [1, 0, 1, 0, 1],
        [1, 0, 0, 0, 1],
        [1, 0, 0, 0, 1],
        [1, 0, 0, 0, 1],
        [1, 0, 0, 0, 1],
    ],
    'N': [
        [1, 0, 0, 1],
        [1, 1, 0, 1],
        [1, 0, 1, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
    ],
    'O': [
        [1, 1, 1, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 1, 1, 1],
    ],
    'P': [
        [1, 1, 1, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 1, 1, 1],
        [1, 0, 0, 0],
        [1, 0, 0, 0],
        [1, 0, 0, 0],
    ],
    'R': [
        [1, 1, 1, 0],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 1, 1, 0],
        [1, 0, 1, 0],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
    ],
    'S': [
        [1, 1, 1, 1],
        [1, 0, 0, 0],
        [1, 0, 0, 0],
        [1, 1, 1, 1],
        [0, 0, 0, 1],
        [0, 0, 0, 1],
        [1, 1, 1, 1],
    ],
    'T': [
        [1, 1, 1],
        [0, 1, 0],
        [0, 1, 0],
        [0, 1, 0],
        [0, 1, 0],
        [0, 1, 0],
        [0, 1, 0],
    ],
    'U': [
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 0, 0, 1],
        [1, 1, 1, 1],
    ],
    'V': [
        [1, 0, 0, 0, 1],
        [1, 0, 0, 0, 1],
        [1, 0, 0, 0, 1],
        [0, 1, 0, 1, 0],
        [0, 1, 0, 1, 0],
        [0, 0, 1, 0, 0],
        [0, 0, 1, 0, 0],
    ],
    'W': [
        [1, 0, 0, 0, 1],
        [1, 0, 0, 0, 1],
        [1, 0, 0, 0, 1],
        [1, 0, 1, 0, 1],
        [1, 0, 1, 0, 1],
        [1, 1, 0, 1, 1],
        [1, 0, 0, 0, 1],
    ],
    'Y': [
        [1, 0, 1],
        [1, 0, 1],
        [0, 1, 0],
        [0, 1, 0],
        [0, 1, 0],
        [0, 1, 0],
        [0, 1, 0],
    ],
    '!': [
        [1],
        [1],
        [1],
        [1],
        [1],
        [0],
        [1],
    ],
    ' ': [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0],
    ],
};

export interface CommitGridConfig {
    enabled: boolean;
    text: string;
    repoTag?: string;
    subBadge?: string;
    footerNote?: string;
}

export function buildCommitGridMatrix(text: string, totalCols: number = 24): number[][] {
    const cleanText = (text || '256').trim().toUpperCase();

    // Exact match for 256 to mirror the canonical Programmer's Day spacing
    if (cleanText === '256') {
        const grid: number[][] = Array.from({ length: 7 }, () => Array(totalCols).fill(0));
        const d2 = BITMAP_FONT_7X4['2'];
        const d5 = BITMAP_FONT_7X4['5'];
        const d6 = BITMAP_FONT_7X4['6'];

        for (let r = 0; r < 7; r++) {
            for (let c = 0; c < 4; c++) {
                if (d2[r][c]) grid[r][3 + c] = 4;
                if (d5[r][c]) grid[r][10 + c] = 4;
                if (d6[r][c]) grid[r][17 + c] = 4;
            }
        }

        const faintCoords: [number, number][] = [
            [0, 0], [1, 1], [3, 0], [5, 1], [6, 0],
            [0, 8], [2, 7], [4, 9], [6, 8],
            [1, 14], [3, 15], [5, 16],
            [0, 22], [2, 21], [3, 23], [5, 22], [6, 23]
        ];
        for (const [r, c] of faintCoords) {
            if (c < totalCols && grid[r][c] === 0) grid[r][c] = (r + c) % 2 === 0 ? 2 : 1;
        }
        return grid;
    }

    // Word-wrap into lines of <= 28 cols so long phrases never overflow horizontally
    const words = cleanText.split(/\s+/).filter(Boolean);
    const measureLine = (s: string) =>
        s.split('').reduce((acc, ch, idx) => {
            const g = BITMAP_FONT_7X4[ch] || BITMAP_FONT_7X4[' '];
            return acc + g[0].length + (idx > 0 ? 1 : 0);
        }, 0);

    const lines: string[] = [];
    let current = '';
    for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (measureLine(candidate) <= 26) {
            current = candidate;
        } else {
            if (current) lines.push(current);
            current = word;
        }
    }
    if (current) lines.push(current);
    if (lines.length === 0) lines.push('2026');

    const lineGlyphs = lines.map(line => {
        const glyphs = line.split('').map(char => BITMAP_FONT_7X4[char] || BITMAP_FONT_7X4[' ']);
        const width = glyphs.reduce((sum, g) => sum + g[0].length, 0) + Math.max(0, glyphs.length - 1);
        return { glyphs, width };
    });

    const dynamicCols = Math.max(totalCols, ...lineGlyphs.map(l => l.width + 2));
    const dynamicRows = lines.length * 7 + Math.max(0, lines.length - 1) * 2;
    const grid: number[][] = Array.from({ length: dynamicRows }, () => Array(dynamicCols).fill(0));

    lineGlyphs.forEach(({ glyphs, width }, lineIdx) => {
        const baseRow = lineIdx * 9;
        let startCol = Math.max(1, Math.floor((dynamicCols - width) / 2));
        for (const glyph of glyphs) {
            const charWidth = glyph[0].length;
            for (let r = 0; r < 7; r++) {
                for (let c = 0; c < charWidth; c++) {
                    if (startCol + c < dynamicCols && glyph[r][c]) {
                        grid[baseRow + r][startCol + c] = 4;
                    }
                }
            }
            startCol += charWidth + 1;
        }
    });

    // Add subtle background commit scatter in outer unused columns
    for (let c = 0; c < dynamicCols; c++) {
        for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
            const baseRow = lineIdx * 9;
            const r = baseRow + ((c * 3 + lineIdx * 2) % 7);
            if (grid[r][c] === 0 && (c < 2 || c >= dynamicCols - 2 || c % 5 === 0)) {
                grid[r][c] = c % 2 === 0 ? 2 : 1;
            }
        }
    }

    return grid;
}
