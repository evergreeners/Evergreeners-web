export const OMS_REWARD_CATEGORY_LABELS = {
    digital: 'Digital Reward',
    small: 'Small Reward',
    mid: 'Mid-Level Reward',
    premium: 'Premium Reward',
} as const;

export type OmsRewardCategory = keyof typeof OMS_REWARD_CATEGORY_LABELS;

export const OMS_REWARD_CATEGORIES = Object.keys(OMS_REWARD_CATEGORY_LABELS) as OmsRewardCategory[];

export const OMS_REWARD_AVAILABILITIES = ['available', 'limited', 'coming_soon'] as const;

export type OmsRewardAvailability = (typeof OMS_REWARD_AVAILABILITIES)[number];

export interface OmsPositionTierPreset {
    id: string;
    label: string;
    positionMin: number;
    positionMax: number | null;
}

export const OMS_POSITION_TIER_PRESETS: ReadonlyArray<OmsPositionTierPreset> = [
    { id: 'pos-1', label: '1st Place', positionMin: 1, positionMax: 1 },
    { id: 'pos-2', label: '2nd Place', positionMin: 2, positionMax: 2 },
    { id: 'pos-3', label: '3rd Place', positionMin: 3, positionMax: 3 },
    { id: 'pos-4-6', label: '4th – 6th Place', positionMin: 4, positionMax: 6 },
    { id: 'pos-7-plus', label: 'All Finishers (7th+)', positionMin: 7, positionMax: null },
];

export interface ResolvedRewardPosition {
    positionMin: number;
    positionMax: number | null;
    positionLabel: string;
}

function ordinal(n: number): string {
    const mod100 = n % 100;
    if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
    const mod10 = n % 10;
    if (mod10 === 1) return `${n}st`;
    if (mod10 === 2) return `${n}nd`;
    if (mod10 === 3) return `${n}rd`;
    return `${n}th`;
}

export function formatPositionRange(positionMin: number, positionMax: number | null | undefined): string {
    if (positionMax === null || positionMax === undefined) {
        return `All Finishers (${ordinal(positionMin)}+)`;
    }
    if (positionMin === positionMax) {
        return `${ordinal(positionMin)} Place`;
    }
    return `${ordinal(positionMin)} – ${ordinal(positionMax)} Place`;
}

export function resolveRewardPosition(item: {
    category: string;
    pointsCost: number;
    positionMin?: number | null;
    positionMax?: number | null;
    positionLabel?: string | null;
}): ResolvedRewardPosition {
    if (typeof item.positionMin === 'number' && Number.isInteger(item.positionMin) && item.positionMin >= 1) {
        const positionMax =
            typeof item.positionMax === 'number' &&
            Number.isInteger(item.positionMax) &&
            item.positionMax >= item.positionMin
                ? item.positionMax
                : null;
        const positionLabel =
            typeof item.positionLabel === 'string' && item.positionLabel.trim().length > 0
                ? item.positionLabel.trim().slice(0, 60)
                : formatPositionRange(item.positionMin, positionMax);
        return { positionMin: item.positionMin, positionMax, positionLabel };
    }

    if (item.category === 'premium') {
        if (item.pointsCost >= 1800) {
            return { positionMin: 1, positionMax: 1, positionLabel: '1st Place' };
        }
        if (item.pointsCost >= 1200) {
            return { positionMin: 2, positionMax: 2, positionLabel: '2nd Place' };
        }
        return { positionMin: 3, positionMax: 3, positionLabel: '3rd Place' };
    }
    if (item.category === 'mid') {
        return { positionMin: 4, positionMax: 6, positionLabel: '4th – 6th Place' };
    }
    return { positionMin: 7, positionMax: null, positionLabel: 'All Finishers (7th+)' };
}

export function getPrizeTierForRank<
    T extends {
        name: string;
        category: string;
        pointsCost: number;
        positionMin?: number | null;
        positionMax?: number | null;
        positionLabel?: string | null;
    }
>(rank: number, items: ReadonlyArray<T>): { positionLabel: string; prizeNames: string[] } {
    const safeRank = Math.max(1, Math.floor(rank));
    const matches = items
        .map((item) => ({ item, pos: resolveRewardPosition(item) }))
        .filter(({ pos }) => safeRank >= pos.positionMin && (pos.positionMax === null || safeRank <= pos.positionMax));

    if (matches.length === 0) {
        const preset =
            OMS_POSITION_TIER_PRESETS.find(
                (p) => safeRank >= p.positionMin && (p.positionMax === null || safeRank <= p.positionMax)
            ) ?? OMS_POSITION_TIER_PRESETS[OMS_POSITION_TIER_PRESETS.length - 1];
        return { positionLabel: preset.label, prizeNames: [] };
    }

    return {
        positionLabel: matches[0].pos.positionLabel,
        prizeNames: matches.map((m) => m.item.name),
    };
}

export interface ParsedCreateRewardInput {
    id?: string;
    name: string;
    description: string;
    category: OmsRewardCategory;
    categoryLabel: string;
    pointsCost: number;
    availability: OmsRewardAvailability;
    image: string;
    featured: boolean;
    spec: string | null;
    sortOrder?: number;
    positionMin?: number | null;
    positionMax?: number | null;
    positionLabel?: string | null;
}

export interface ParsedUpdateRewardInput {
    name?: string;
    description?: string;
    category?: OmsRewardCategory;
    categoryLabel?: string;
    pointsCost?: number;
    availability?: OmsRewardAvailability;
    image?: string;
    featured?: boolean;
    spec?: string | null;
    sortOrder?: number;
    positionMin?: number | null;
    positionMax?: number | null;
    positionLabel?: string | null;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

const MAX_POINTS_COST = 1_000_000;

export function isValidRewardCategory(value: unknown): value is OmsRewardCategory {
    return typeof value === 'string' && value in OMS_REWARD_CATEGORY_LABELS;
}

export function isValidRewardAvailability(value: unknown): value is OmsRewardAvailability {
    return (
        typeof value === 'string' &&
        (OMS_REWARD_AVAILABILITIES as readonly string[]).includes(value)
    );
}

export function buildRewardSlug(name: string, suffix: string = Date.now().toString(36)): string {
    const base = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')
        .slice(0, 48);
    return `oms-${base || 'reward'}-${suffix}`;
}

const MAX_IMAGE_LENGTH = 500_000;

export function isValidRewardImage(image: string): boolean {
    if (!image || image.length > MAX_IMAGE_LENGTH) return false;
    if (image.startsWith('/')) {
        return !image.startsWith('//');
    }
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(image)) {
        return true;
    }
    try {
        const parsed = new URL(image);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
        return false;
    }
}

export function parseCreateRewardInput(raw: unknown): ParseResult<ParsedCreateRewardInput> {
    if (!raw || typeof raw !== 'object') {
        return { ok: false, error: 'Invalid reward payload.' };
    }
    const body = raw as Record<string, unknown>;

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 120) {
        return { ok: false, error: 'Name is required (1–120 characters).' };
    }

    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (!description || description.length > 500) {
        return { ok: false, error: 'Description is required (1–500 characters).' };
    }

    if (!isValidRewardCategory(body.category)) {
        return {
            ok: false,
            error: `Category must be one of: ${OMS_REWARD_CATEGORIES.join(', ')}.`,
        };
    }

    const pointsCost = Number(body.pointsCost);
    if (!Number.isInteger(pointsCost) || pointsCost < 1 || pointsCost > MAX_POINTS_COST) {
        return {
            ok: false,
            error: `pointsCost must be an integer between 1 and ${MAX_POINTS_COST}.`,
        };
    }

    const availability = body.availability ?? 'available';
    if (!isValidRewardAvailability(availability)) {
        return {
            ok: false,
            error: `Availability must be one of: ${OMS_REWARD_AVAILABILITIES.join(', ')}.`,
        };
    }

    const image = typeof body.image === 'string' ? body.image.trim() : '';
    if (!isValidRewardImage(image)) {
        return {
            ok: false,
            error: 'Product image must be a valid http(s) URL, relative path, or raster image data URL.',
        };
    }

    const categoryLabel =
        typeof body.categoryLabel === 'string' && body.categoryLabel.trim()
            ? body.categoryLabel.trim().slice(0, 60)
            : OMS_REWARD_CATEGORY_LABELS[body.category];

    const spec =
        typeof body.spec === 'string' && body.spec.trim() ? body.spec.trim().slice(0, 120) : null;

    const featured = Boolean(body.featured);

    let sortOrder: number | undefined;
    if (body.sortOrder !== undefined && body.sortOrder !== null) {
        const parsedSort = Number(body.sortOrder);
        if (!Number.isInteger(parsedSort)) {
            return { ok: false, error: 'sortOrder must be an integer.' };
        }
        sortOrder = parsedSort;
    }

    let positionMin: number | null | undefined;
    let positionMax: number | null | undefined;
    let positionLabel: string | null | undefined;
    if (body.positionMin !== undefined) {
        if (body.positionMin === null || body.positionMin === '') {
            positionMin = null;
        } else {
            const pMin = Number(body.positionMin);
            if (!Number.isInteger(pMin) || pMin < 1 || pMin > 1000) {
                return { ok: false, error: 'positionMin must be a positive integer.' };
            }
            positionMin = pMin;
        }
    }
    if (body.positionMax !== undefined) {
        if (body.positionMax === null || body.positionMax === '') {
            positionMax = null;
        } else {
            const pMax = Number(body.positionMax);
            if (!Number.isInteger(pMax) || pMax < 1 || pMax > 1000) {
                return { ok: false, error: 'positionMax must be a positive integer.' };
            }
            positionMax = pMax;
        }
    }
    if (typeof positionMin === 'number' && typeof positionMax === 'number' && positionMax < positionMin) {
        return { ok: false, error: 'positionMax must be greater than or equal to positionMin.' };
    }
    if (body.positionLabel !== undefined) {
        positionLabel =
            typeof body.positionLabel === 'string' && body.positionLabel.trim()
                ? body.positionLabel.trim().slice(0, 60)
                : null;
    }

    let id: string | undefined;
    if (typeof body.id === 'string' && body.id.trim()) {
        const cleaned = body.id.trim().toLowerCase();
        if (!/^[a-z0-9][a-z0-9-]{1,63}$/.test(cleaned)) {
            return {
                ok: false,
                error: 'id must be 2–64 lowercase alphanumeric characters or hyphens.',
            };
        }
        id = cleaned;
    }

    return {
        ok: true,
        value: {
            ...(id ? { id } : {}),
            name,
            description,
            category: body.category,
            categoryLabel,
            pointsCost,
            availability,
            image,
            featured,
            spec,
            ...(sortOrder !== undefined ? { sortOrder } : {}),
            ...(positionMin !== undefined ? { positionMin } : {}),
            ...(positionMax !== undefined ? { positionMax } : {}),
            ...(positionLabel !== undefined ? { positionLabel } : {}),
        },
    };
}

export function parseUpdateRewardInput(raw: unknown): ParseResult<ParsedUpdateRewardInput> {
    if (!raw || typeof raw !== 'object') {
        return { ok: false, error: 'Invalid reward update payload.' };
    }
    const body = raw as Record<string, unknown>;
    const updates: ParsedUpdateRewardInput = {};

    if (body.name !== undefined) {
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        if (!name || name.length > 120) {
            return { ok: false, error: 'Name must be 1–120 characters.' };
        }
        updates.name = name;
    }

    if (body.description !== undefined) {
        const description = typeof body.description === 'string' ? body.description.trim() : '';
        if (!description || description.length > 500) {
            return { ok: false, error: 'Description must be 1–500 characters.' };
        }
        updates.description = description;
    }

    if (body.category !== undefined) {
        if (!isValidRewardCategory(body.category)) {
            return {
                ok: false,
                error: `Category must be one of: ${OMS_REWARD_CATEGORIES.join(', ')}.`,
            };
        }
        updates.category = body.category;
        if (body.categoryLabel === undefined) {
            updates.categoryLabel = OMS_REWARD_CATEGORY_LABELS[body.category];
        }
    }

    if (body.categoryLabel !== undefined) {
        const label = typeof body.categoryLabel === 'string' ? body.categoryLabel.trim() : '';
        if (!label || label.length > 60) {
            return { ok: false, error: 'categoryLabel must be 1–60 characters.' };
        }
        updates.categoryLabel = label;
    }

    if (body.pointsCost !== undefined) {
        const pointsCost = Number(body.pointsCost);
        if (!Number.isInteger(pointsCost) || pointsCost < 1 || pointsCost > MAX_POINTS_COST) {
            return {
                ok: false,
                error: `pointsCost must be an integer between 1 and ${MAX_POINTS_COST}.`,
            };
        }
        updates.pointsCost = pointsCost;
    }

    if (body.availability !== undefined) {
        if (!isValidRewardAvailability(body.availability)) {
            return {
                ok: false,
                error: `Availability must be one of: ${OMS_REWARD_AVAILABILITIES.join(', ')}.`,
            };
        }
        updates.availability = body.availability;
    }

    if (body.image !== undefined) {
        const image = typeof body.image === 'string' ? body.image.trim() : '';
        if (!isValidRewardImage(image)) {
            return {
                ok: false,
                error: 'Image must be a valid http(s) URL, relative path, or raster image data URL.',
            };
        }
        updates.image = image;
    }

    if (body.featured !== undefined) {
        updates.featured = Boolean(body.featured);
    }

    if (body.spec !== undefined) {
        updates.spec =
            typeof body.spec === 'string' && body.spec.trim()
                ? body.spec.trim().slice(0, 120)
                : null;
    }

    if (body.sortOrder !== undefined) {
        const sortOrder = Number(body.sortOrder);
        if (!Number.isInteger(sortOrder)) {
            return { ok: false, error: 'sortOrder must be an integer.' };
        }
        updates.sortOrder = sortOrder;
    }

    if (body.positionMin !== undefined) {
        if (body.positionMin === null || body.positionMin === '') {
            updates.positionMin = null;
        } else {
            const pMin = Number(body.positionMin);
            if (!Number.isInteger(pMin) || pMin < 1 || pMin > 1000) {
                return { ok: false, error: 'positionMin must be a positive integer.' };
            }
            updates.positionMin = pMin;
        }
    }

    if (body.positionMax !== undefined) {
        if (body.positionMax === null || body.positionMax === '') {
            updates.positionMax = null;
        } else {
            const pMax = Number(body.positionMax);
            if (!Number.isInteger(pMax) || pMax < 1 || pMax > 1000) {
                return { ok: false, error: 'positionMax must be a positive integer.' };
            }
            updates.positionMax = pMax;
        }
    }

    if (
        typeof updates.positionMin === 'number' &&
        typeof updates.positionMax === 'number' &&
        updates.positionMax < updates.positionMin
    ) {
        return { ok: false, error: 'positionMax must be greater than or equal to positionMin.' };
    }

    if (body.positionLabel !== undefined) {
        updates.positionLabel =
            typeof body.positionLabel === 'string' && body.positionLabel.trim()
                ? body.positionLabel.trim().slice(0, 60)
                : null;
    }

    if (Object.keys(updates).length === 0) {
        return { ok: false, error: 'At least one updatable field is required.' };
    }

    return { ok: true, value: updates };
}

export function computeAvailableXp(xpBalance: number, pendingXp: number): number {
    return Math.max(0, xpBalance - pendingXp);
}

export function getRedemptionRequestError(
    availability: string,
    pointsCost: number,
    xpBalance: number,
    pendingXp: number
): string | null {
    if (availability === 'coming_soon') {
        return 'This reward is not available yet.';
    }
    const available = computeAvailableXp(xpBalance, pendingXp);
    if (available < pointsCost) {
        return `Insufficient available XP (need ${pointsCost} XP, available ${available} XP).`;
    }
    return null;
}

export function getRedemptionApprovalError(
    status: string,
    currentBalance: number,
    xpCost: number
): string | null {
    if (status !== 'pending') {
        return 'Redemption has already been reviewed.';
    }
    if (currentBalance < xpCost) {
        return 'User no longer has enough XP for this redemption.';
    }
    return null;
}
