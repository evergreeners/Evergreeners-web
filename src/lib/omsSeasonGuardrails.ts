import type { OmsBattleInfo, OmsCategoryMeta } from './omsApi';

export const OMS_MIN_CATEGORIES_PER_SEASON = 3;

export type CategoryGuardrailLevel = 'met' | 'progress' | 'low' | 'critical';

export interface TopicCategoryGuardrail {
    coveredCategoryIds: string[];
    uncoveredCategoryIds: string[];
    coveredCount: number;
    minRequired: number;
    categoriesNeeded: number;
    remainingPicksCount: number;
    level: CategoryGuardrailLevel;
    recommendedCategoryId: string | null;
    warningMessage: string | null;
}

/**
 * Computes a Topic Picker's 3-category diversity guardrail for a given battle.
 * Matches backend coverage rules: a category counts as covered if the member
 * participated in another battle in the season whose topic is approved or completed.
 */
export function computeTopicCategoryGuardrail(params: {
    pickerMemberId: number;
    currentBattleId: number;
    battles: OmsBattleInfo[];
    categories: OmsCategoryMeta[];
    minRequired?: number;
}): TopicCategoryGuardrail {
    const {
        pickerMemberId,
        currentBattleId,
        battles,
        categories,
        minRequired = OMS_MIN_CATEGORIES_PER_SEASON,
    } = params;

    const coveredSet = new Set<string>();
    let remainingPicksCount = 0;

    for (const battle of battles) {
        const isParticipant =
            battle.memberAId === pickerMemberId || battle.memberBId === pickerMemberId;

        if (
            battle.id !== currentBattleId &&
            isParticipant &&
            battle.category &&
            (battle.topicStatus === 'approved' || battle.status === 'completed')
        ) {
            coveredSet.add(battle.category);
        }

        if (
            battle.topicPickerId === pickerMemberId &&
            battle.status !== 'completed' &&
            battle.status !== 'forfeit' &&
            battle.topicStatus !== 'approved'
        ) {
            remainingPicksCount += 1;
        }
    }

    const coveredCategoryIds = categories
        .map((c) => c.id)
        .filter((id) => coveredSet.has(id));
    const uncoveredCategoryIds = categories
        .map((c) => c.id)
        .filter((id) => !coveredSet.has(id));

    const coveredCount = coveredCategoryIds.length;
    const categoriesNeeded = Math.max(0, minRequired - coveredCount);

    let level: CategoryGuardrailLevel = 'progress';
    let warningMessage: string | null = null;

    if (categoriesNeeded === 0) {
        level = 'met';
    } else if (remainingPicksCount <= categoriesNeeded) {
        level = 'critical';
        const pickWord = remainingPicksCount === 1 ? 'pick' : 'picks';
        const catWord = categoriesNeeded === 1 ? 'category' : 'categories';
        warningMessage = `Only ${remainingPicksCount} topic ${pickWord} left and you still need ${categoriesNeeded} more ${catWord} to reach the ${minRequired}-category minimum. Choose an uncovered category.`;
    } else if (remainingPicksCount === categoriesNeeded + 1) {
        level = 'low';
        warningMessage = `You have covered ${coveredCount}/${minRequired} categories with ${remainingPicksCount} topic picks remaining. Picking an uncovered category now keeps you on track.`;
    }

    return {
        coveredCategoryIds,
        uncoveredCategoryIds,
        coveredCount,
        minRequired,
        categoriesNeeded,
        remainingPicksCount,
        level,
        recommendedCategoryId: uncoveredCategoryIds[0] ?? categories[0]?.id ?? null,
        warningMessage,
    };
}
