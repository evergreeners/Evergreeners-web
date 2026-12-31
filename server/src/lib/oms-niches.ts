export const OMS_FOCUS_CATALOGUE = [
    {
        id: 'tech_innovation',
        label: 'Tech & Innovation',
        subNiches: [
            { id: 'backend_systems', label: 'Backend & Systems' },
            { id: 'frontend_ui', label: 'Frontend & UI' },
            { id: 'mobile', label: 'Mobile' },
            { id: 'ai_data', label: 'AI & Data' },
            { id: 'devops_cloud', label: 'DevOps & Cloud' },
            { id: 'security', label: 'Security' },
        ],
    },
    {
        id: 'business_entrepreneurship',
        label: 'Business & Entrepreneurship',
        subNiches: [
            { id: 'startups_strategy', label: 'Startups & Strategy' },
            { id: 'product_management', label: 'Product Management' },
            { id: 'marketing_growth', label: 'Marketing & Growth' },
            { id: 'finance_economics', label: 'Finance & Economics' },
        ],
    },
    {
        id: 'knowledge_current_affairs',
        label: 'Knowledge & Current Affairs',
        subNiches: [
            { id: 'world_events_geopolitics', label: 'World Events & Geopolitics' },
            { id: 'history_society', label: 'History & Society' },
            { id: 'science_future', label: 'Science & Future' },
            { id: 'policy_law', label: 'Policy & Law' },
        ],
    },
    {
        id: 'psychology_relationships',
        label: 'Psychology & Relationships',
        subNiches: [
            { id: 'cognitive_behavioral', label: 'Cognitive & Behavioral' },
            { id: 'communication_leadership', label: 'Communication & Leadership' },
            { id: 'relationships_community', label: 'Relationships & Community' },
        ],
    },
    {
        id: 'personal_development_lifestyle',
        label: 'Personal Development & Lifestyle',
        subNiches: [
            { id: 'productivity_habits', label: 'Productivity & Habits' },
            { id: 'health_fitness', label: 'Health & Fitness' },
            { id: 'career_craft', label: 'Career & Craft' },
            { id: 'philosophy_mindset', label: 'Philosophy & Mindset' },
        ],
    },
    {
        id: 'culture_creativity',
        label: 'Culture & Creativity',
        subNiches: [
            { id: 'design_visual_arts', label: 'Design & Visual Arts' },
            { id: 'writing_storytelling', label: 'Writing & Storytelling' },
            { id: 'media_film', label: 'Media & Film' },
            { id: 'music_pop_culture', label: 'Music & Pop Culture' },
        ],
    },
] as const;

export const OMS_MAX_NICHE_PRIORITIES = OMS_FOCUS_CATALOGUE.reduce(
    (sum, focus) => sum + focus.subNiches.length,
    0
);

export type OmsFocusDefinition = (typeof OMS_FOCUS_CATALOGUE)[number];
export type OmsFocusId = OmsFocusDefinition['id'];
export type OmsSubNicheId = OmsFocusDefinition['subNiches'][number]['id'];
export type OmsNichePriority = number;
export type OmsMatchTier = 'sub_niche' | 'focus' | 'manual_override';

export interface OmsNicheChoice {
    focusId: OmsFocusId;
    subNicheId: OmsSubNicheId;
    priority: OmsNichePriority;
}

export interface OmsNicheCompatibility {
    tier: 'sub_niche' | 'focus';
    focusId: OmsFocusId;
    subNicheId: OmsSubNicheId | null;
    prioritySum: number;
    maxPriority: number;
}

const focusById = new Map<string, OmsFocusDefinition>(
    OMS_FOCUS_CATALOGUE.map((focus) => [focus.id, focus])
);

const subNicheById = new Map<
    string,
    { id: OmsSubNicheId; label: string; focusId: OmsFocusId }
>();
for (const focus of OMS_FOCUS_CATALOGUE) {
    for (const sub of focus.subNiches) {
        subNicheById.set(sub.id, { id: sub.id, label: sub.label, focusId: focus.id });
    }
}

export function isValidFocusId(focusId: string): focusId is OmsFocusId {
    return focusById.has(focusId);
}

export function isValidSubNicheForFocus(focusId: string, subNicheId: string): boolean {
    const entry = subNicheById.get(subNicheId);
    return Boolean(entry && entry.focusId === focusId);
}

export function getFocusById(focusId: string): OmsFocusDefinition | null {
    return focusById.get(focusId) ?? null;
}

export function getSubNicheById(
    subNicheId: string
): { id: OmsSubNicheId; label: string; focusId: OmsFocusId } | null {
    return subNicheById.get(subNicheId) ?? null;
}

export type ParseMemberNicheChoicesResult =
    | { ok: true; choices: OmsNicheChoice[] }
    | { ok: false; error: string };

/**
 * Validates and normalizes a member's ranked #1–#10 Focus → Sub-Niche choices.
 */
export function parseMemberNicheChoices(raw: unknown): ParseMemberNicheChoicesResult {
    if (!Array.isArray(raw)) {
        return { ok: false, error: 'choices must be an array.' };
    }
    if (raw.length < 1 || raw.length > OMS_MAX_NICHE_PRIORITIES) {
        return {
            ok: false,
            error: `Select between 1 and ${OMS_MAX_NICHE_PRIORITIES} Focus/Sub-Niche priorities.`,
        };
    }

    const seenPriorities = new Set<number>();
    const seenNiches = new Set<string>();
    const parsed: OmsNicheChoice[] = [];

    for (const item of raw) {
        if (!item || typeof item !== 'object') {
            return { ok: false, error: 'Each niche choice must be an object.' };
        }
        const candidate = item as {
            focusId?: unknown;
            subNicheId?: unknown;
            priority?: unknown;
        };
        const focusId = typeof candidate.focusId === 'string' ? candidate.focusId.trim() : '';
        const subNicheId =
            typeof candidate.subNicheId === 'string' ? candidate.subNicheId.trim() : '';
        const priority = Number(candidate.priority);

        if (!isValidFocusId(focusId)) {
            return { ok: false, error: `Invalid focusId: "${focusId}".` };
        }
        if (!isValidSubNicheForFocus(focusId, subNicheId)) {
            return {
                ok: false,
                error: `Sub-niche "${subNicheId}" does not belong to focus "${focusId}".`,
            };
        }
        if (!Number.isInteger(priority) || priority < 1 || priority > OMS_MAX_NICHE_PRIORITIES) {
            return {
                ok: false,
                error: `Priority must be an integer between 1 and ${OMS_MAX_NICHE_PRIORITIES}.`,
            };
        }
        if (seenPriorities.has(priority)) {
            return { ok: false, error: `Duplicate priority: ${priority}.` };
        }
        const nicheKey = `${focusId}:${subNicheId}`;
        if (seenNiches.has(nicheKey)) {
            return { ok: false, error: `Duplicate sub-niche selection: "${subNicheId}".` };
        }

        seenPriorities.add(priority);
        seenNiches.add(nicheKey);
        parsed.push({
            focusId,
            subNicheId: subNicheId as OmsSubNicheId,
            priority: priority as OmsNichePriority,
        });
    }

    parsed.sort((a, b) => a.priority - b.priority);
    return { ok: true, choices: parsed };
}

function isBetterRank(
    candidate: { prioritySum: number; maxPriority: number },
    best: { prioritySum: number; maxPriority: number } | null
): boolean {
    if (!best) return true;
    if (candidate.prioritySum !== best.prioritySum) {
        return candidate.prioritySum < best.prioritySum;
    }
    return candidate.maxPriority < best.maxPriority;
}

/**
 * Scores niche compatibility between two members:
 * - Tier 1 ('sub_niche'): exact shared subNicheId (always beats Tier 2).
 * - Tier 2 ('focus'): shared parent focusId when no exact sub-niche matches.
 * - Returns null when the two members have no mutual Focus or Sub-Niche.
 */
export function scoreNicheCompatibility(
    choicesA: ReadonlyArray<OmsNicheChoice>,
    choicesB: ReadonlyArray<OmsNicheChoice>
): OmsNicheCompatibility | null {
    let bestSubNiche: OmsNicheCompatibility | null = null;
    let bestFocus: OmsNicheCompatibility | null = null;

    for (const a of choicesA) {
        for (const b of choicesB) {
            const prioritySum = a.priority + b.priority;
            const maxPriority = Math.max(a.priority, b.priority);

            if (a.subNicheId === b.subNicheId && a.focusId === b.focusId) {
                const candidate: OmsNicheCompatibility = {
                    tier: 'sub_niche',
                    focusId: a.focusId,
                    subNicheId: a.subNicheId,
                    prioritySum,
                    maxPriority,
                };
                if (isBetterRank(candidate, bestSubNiche)) {
                    bestSubNiche = candidate;
                }
            } else if (a.focusId === b.focusId) {
                const candidate: OmsNicheCompatibility = {
                    tier: 'focus',
                    focusId: a.focusId,
                    subNicheId: null,
                    prioritySum,
                    maxPriority,
                };
                if (isBetterRank(candidate, bestFocus)) {
                    bestFocus = candidate;
                }
            }
        }
    }

    return bestSubNiche ?? bestFocus;
}

/**
 * Given a user's saved niche rows across multiple seasons, returns the ordered
 * choices from the most recent (highest seasonId) season that has selections.
 */
export function extractLatestSeasonNiches(
    rows: ReadonlyArray<{
        seasonId: number;
        focusId: string;
        subNicheId: string;
        priority: number;
    }>
): OmsNicheChoice[] {
    if (rows.length === 0) return [];
    let latestSeasonId = -Infinity;
    for (const row of rows) {
        if (row.seasonId > latestSeasonId) {
            latestSeasonId = row.seasonId;
        }
    }
    return rows
        .filter((row) => row.seasonId === latestSeasonId)
        .sort((a, b) => a.priority - b.priority)
        .map((row) => ({
            focusId: row.focusId as OmsFocusId,
            subNicheId: row.subNicheId as OmsSubNicheId,
            priority: row.priority as OmsNichePriority,
        }));
}
