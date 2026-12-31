import { OMS_FOCUS_CATALOGUE, type OmsNicheChoice } from './oms-niches.js';

export interface OmsSeasonVisibilityShape {
    id: number;
    isClosedTest?: boolean;
}

export interface OmsSeasonClosedTestStateShape {
    isClosedTest?: boolean;
    lockedAt?: Date | string | null;
    status?: string;
    flowVersion?: number;
}

/**
 * Returns the seasons visible to the requesting user.
 * Admins always see all seasons (including closed-test seasons).
 * Non-admins see live seasons plus any closed-test season where they are explicitly seated.
 */
export function filterVisibleOmsSeasons<T extends OmsSeasonVisibilityShape>(
    seasons: ReadonlyArray<T>,
    options: { isAdmin: boolean; memberSeasonIds: ReadonlySet<number> }
): T[] {
    if (options.isAdmin) {
        return [...seasons];
    }
    return seasons.filter((s) => !s.isClosedTest || options.memberSeasonIds.has(s.id));
}

/**
 * Strictly guards destructive closed-test resets so live seasons can never be wiped.
 */
export function getClosedTestResetError(
    season: { isClosedTest?: boolean } | null | undefined
): string | null {
    if (!season) {
        return 'Season not found.';
    }
    if (!season.isClosedTest) {
        return 'Only seasons in Closed Testing Mode can be reset. Live seasons are protected.';
    }
    return null;
}

/**
 * Guards automatic test-niche filling so it only runs on unlocked v2 closed-test drafts.
 */
export function getClosedTestAutofillError(
    season: OmsSeasonClosedTestStateShape | null | undefined
): string | null {
    if (!season) {
        return 'Season not found.';
    }
    if (!season.isClosedTest) {
        return 'Auto-filling test niches is only allowed in Closed Testing Mode.';
    }
    if (season.flowVersion !== 2) {
        return 'Auto-filling test niches requires an OMS v2 season.';
    }
    if (season.lockedAt !== null || season.status !== 'draft') {
        return 'Cannot auto-fill test niches after the season roster is locked.';
    }
    return null;
}

/**
 * Allows an OMS admin to score a v2 battle on behalf of the assigned anonymous judge
 * ONLY when the season is in Closed Testing Mode.
 */
export function canAdminScoreV2BattleInClosedTest(params: {
    isClosedTest?: boolean;
    isAdmin: boolean;
    isAssignedJudge: boolean;
}): boolean {
    if (params.isAssignedJudge) return true;
    return Boolean(params.isClosedTest) && params.isAdmin;
}

/**
 * Builds 3 deterministic, valid, overlapping niche priorities for a test roster member.
 * Pairs members into overlapping sub-niches across a rotating window so the v2 matcher
 * reliably finds Tier 1/2 matches across both small and large test cohorts.
 */
export function buildDeterministicTestNiches(memberIndex: number): OmsNicheChoice[] {
    const allNiches = OMS_FOCUS_CATALOGUE.flatMap((focus) =>
        focus.subNiches.map((sub) => ({
            focusId: focus.id,
            subNicheId: sub.id,
        }))
    );

    const total = allNiches.length;
    const safeIndex = Math.max(0, Math.floor(memberIndex));
    // Group pairs of consecutive members on the same primary focus/sub-niche while
    // rotating across a compact pool so every cohort gets dense Tier 1/2 overlap.
    const poolSize = Math.min(total, 6);
    const base = Math.floor(safeIndex / 2) % poolSize;
    const chosen: OmsNicheChoice[] = [];
    const seen = new Set<string>();

    let offset = 0;
    while (chosen.length < 3 && offset < total) {
        const candidate = allNiches[(base + offset) % total];
        const key = `${candidate.focusId}:${candidate.subNicheId}`;
        if (!seen.has(key)) {
            seen.add(key);
            chosen.push({
                focusId: candidate.focusId,
                subNicheId: candidate.subNicheId,
                priority: chosen.length + 1,
            });
        }
        offset += 1;
    }

    return chosen;
}
