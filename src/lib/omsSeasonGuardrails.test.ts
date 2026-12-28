import { describe, expect, it } from 'vitest';
import type { OmsBattleInfo, OmsCategoryMeta } from './omsApi';
import { computeTopicCategoryGuardrail } from './omsSeasonGuardrails';

const CATEGORIES: OmsCategoryMeta[] = [
    { id: 'tech_innovation', label: 'Technology & Innovation' },
    { id: 'business_entrepreneurship', label: 'Business & Entrepreneurship' },
    { id: 'knowledge_current_affairs', label: 'Knowledge & Current Affairs' },
    { id: 'psychology_relationships', label: 'Psychology & Relationships' },
    { id: 'personal_development_lifestyle', label: 'Personal Development & Lifestyle' },
    { id: 'culture_creativity', label: 'Culture & Creativity' },
];

function makeBattle(overrides: Partial<OmsBattleInfo> & { id: number }): OmsBattleInfo {
    return {
        seasonId: 1,
        pairingId: overrides.id,
        topic: null,
        category: null,
        topicStatus: 'pending',
        topicApprovedBy: null,
        scheduledAt: null,
        rescheduleCount: 0,
        status: 'scheduled',
        forfeitedByMemberId: null,
        winnerMemberId: null,
        memberAAvgScore: null,
        memberBAvgScore: null,
        completedAt: null,
        memberAId: 1,
        memberBId: 2,
        topicPickerId: 1,
        memberA: null,
        memberB: null,
        topicPicker: null,
        judges: [],
        scores: [],
        ...overrides,
    };
}

describe('computeTopicCategoryGuardrail', () => {
    it('flags critical warning when remaining picks <= categories still needed', () => {
        const battles = [
            makeBattle({
                id: 1,
                category: 'tech_innovation',
                topicStatus: 'approved',
                status: 'completed',
            }),
            makeBattle({
                id: 2,
                topicStatus: 'pending',
                status: 'scheduled',
                topicPickerId: 1,
            }),
            makeBattle({
                id: 3,
                topicStatus: 'pending',
                status: 'scheduled',
                topicPickerId: 1,
            }),
        ];

        const result = computeTopicCategoryGuardrail({
            pickerMemberId: 1,
            currentBattleId: 2,
            battles,
            categories: CATEGORIES,
        });

        expect(result.coveredCategoryIds).toEqual(['tech_innovation']);
        expect(result.uncoveredCategoryIds).toHaveLength(5);
        expect(result.categoriesNeeded).toBe(2);
        expect(result.remainingPicksCount).toBe(2);
        expect(result.level).toBe('critical');
        expect(result.warningMessage).toContain('Only 2 topic picks left');
        expect(result.recommendedCategoryId).toBe('business_entrepreneurship');
    });

    it('flags low warning when remaining picks equals categories needed + 1', () => {
        const battles = [
            makeBattle({
                id: 1,
                category: 'tech_innovation',
                topicStatus: 'approved',
            }),
            makeBattle({ id: 2, topicStatus: 'pending', topicPickerId: 1 }),
            makeBattle({ id: 3, topicStatus: 'pending', topicPickerId: 1 }),
            makeBattle({ id: 4, topicStatus: 'pending', topicPickerId: 1 }),
        ];

        const result = computeTopicCategoryGuardrail({
            pickerMemberId: 1,
            currentBattleId: 2,
            battles,
            categories: CATEGORIES,
        });

        expect(result.level).toBe('low');
        expect(result.warningMessage).toContain('1/3 categories');
    });

    it('marks guardrail as met once 3 distinct categories are covered', () => {
        const battles = [
            makeBattle({ id: 1, category: 'tech_innovation', topicStatus: 'approved' }),
            makeBattle({ id: 2, category: 'business_entrepreneurship', topicStatus: 'approved' }),
            makeBattle({ id: 3, category: 'culture_creativity', status: 'completed' }),
            makeBattle({ id: 4, topicStatus: 'pending', topicPickerId: 1 }),
        ];

        const result = computeTopicCategoryGuardrail({
            pickerMemberId: 1,
            currentBattleId: 4,
            battles,
            categories: CATEGORIES,
        });

        expect(result.coveredCount).toBe(3);
        expect(result.categoriesNeeded).toBe(0);
        expect(result.level).toBe('met');
        expect(result.warningMessage).toBeNull();
    });
});
