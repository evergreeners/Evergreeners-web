export const OMS_EPISODE_FORMATS = ['debate', 'podcast'] as const;
export type OmsEpisodeFormat = (typeof OMS_EPISODE_FORMATS)[number];

export const OMS_EPISODE_TITLE_MAX_LENGTH = 160;
export const OMS_EPISODE_URL_MAX_LENGTH = 500;

export interface ParsedEpisodeInput {
    memberAId: number;
    memberBId: number;
    title: string;
    format: OmsEpisodeFormat;
    recordingUrl: string | null;
}

export type ParseEpisodeResult =
    | { ok: true; value: ParsedEpisodeInput }
    | { ok: false; error: string };

function parseMemberId(value: unknown): number | null {
    if (typeof value === 'number') {
        return Number.isInteger(value) && value > 0 ? value : null;
    }
    if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
        const parsed = Number(value.trim());
        return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
    }
    return null;
}

export function parseEpisodeInput(raw: unknown): ParseEpisodeResult {
    if (!raw || typeof raw !== 'object') {
        return { ok: false, error: 'Invalid episode payload.' };
    }
    const body = raw as Record<string, unknown>;

    const memberAId = parseMemberId(body.memberAId);
    const memberBId = parseMemberId(body.memberBId);
    if (memberAId === null || memberBId === null) {
        return { ok: false, error: 'Two valid season members are required.' };
    }
    if (memberAId === memberBId) {
        return { ok: false, error: 'Episode members must be two different members.' };
    }

    const title = typeof body.title === 'string' ? body.title.trim().replace(/\s+/g, ' ') : '';
    if (!title) {
        return { ok: false, error: 'Episode title/topic is required.' };
    }
    if (title.length > OMS_EPISODE_TITLE_MAX_LENGTH) {
        return {
            ok: false,
            error: `Episode title must be ${OMS_EPISODE_TITLE_MAX_LENGTH} characters or fewer.`,
        };
    }

    const formatRaw = body.format ?? 'podcast';
    if (
        typeof formatRaw !== 'string' ||
        !(OMS_EPISODE_FORMATS as readonly string[]).includes(formatRaw)
    ) {
        return { ok: false, error: `Format must be one of: ${OMS_EPISODE_FORMATS.join(', ')}.` };
    }
    const format = formatRaw as OmsEpisodeFormat;

    let recordingUrl: string | null = null;
    if (body.recordingUrl !== undefined && body.recordingUrl !== null) {
        if (typeof body.recordingUrl !== 'string') {
            return { ok: false, error: 'Recording link must be a URL string.' };
        }
        const trimmed = body.recordingUrl.trim();
        if (trimmed) {
            if (trimmed.length > OMS_EPISODE_URL_MAX_LENGTH) {
                return {
                    ok: false,
                    error: `Recording link must be ${OMS_EPISODE_URL_MAX_LENGTH} characters or fewer.`,
                };
            }
            try {
                const parsed = new URL(trimmed);
                if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
                    return { ok: false, error: 'Recording link must start with http:// or https://.' };
                }
            } catch {
                return { ok: false, error: 'Recording link must be a valid http:// or https:// URL.' };
            }
            recordingUrl = trimmed;
        }
    }

    return {
        ok: true,
        value: { memberAId, memberBId, title, format, recordingUrl },
    };
}

export interface EpisodeDedupeKeyInput {
    seasonId: number;
    memberAId: number;
    memberBId: number;
    format: OmsEpisodeFormat;
    title: string;
}

/**
 * Content identity used to make episode recording retry-safe. Swapping the
 * member order or changing title casing/whitespace maps to the same key.
 */
export function getEpisodeDedupeKey(input: EpisodeDedupeKeyInput): string {
    const [firstMemberId, secondMemberId] = [input.memberAId, input.memberBId].sort(
        (a, b) => a - b
    );
    const normalizedTitle = input.title.trim().replace(/\s+/g, ' ').toLowerCase();
    return `season:${input.seasonId}:pair:${firstMemberId}-${secondMemberId}:format:${input.format}:title:${normalizedTitle}`;
}

export interface EpisodeDedupeCandidate {
    id: number;
    seasonId: number;
    memberAId: number;
    memberBId: number;
    format: string;
    title: string;
}

/**
 * Finds an existing episode matching the same season, member pair, format,
 * and normalized topic. Used so saving/retrying an episode never creates a
 * second episode row or pays XP twice.
 */
export function findDuplicateEpisode<T extends EpisodeDedupeCandidate>(
    episodes: T[],
    input: EpisodeDedupeKeyInput
): T | null {
    const targetKey = getEpisodeDedupeKey(input);
    return (
        episodes.find(
            (episode) =>
                getEpisodeDedupeKey({
                    seasonId: episode.seasonId,
                    memberAId: episode.memberAId,
                    memberBId: episode.memberBId,
                    format: episode.format as OmsEpisodeFormat,
                    title: episode.title,
                }) === targetKey
        ) ?? null
    );
}
