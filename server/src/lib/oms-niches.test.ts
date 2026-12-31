import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { OMS_CATEGORY_IDS } from './oms-draw.js';
import {
    OMS_FOCUS_CATALOGUE,
    getFocusById,
    getSubNicheById,
    isValidFocusId,
    isValidSubNicheForFocus,
    parseMemberNicheChoices,
    scoreNicheCompatibility,
} from './oms-niches.js';

describe('OMS Focus & Sub-Niche taxonomy', () => {
    it('aligns all 6 parent Focus IDs with OMS_CATEGORIES and has globally unique sub-niche IDs', () => {
        const focusIds = OMS_FOCUS_CATALOGUE.map((f) => f.id);
        assert.deepEqual(focusIds, OMS_CATEGORY_IDS);

        const seenSubNiches = new Set<string>();
        for (const focus of OMS_FOCUS_CATALOGUE) {
            assert.ok(focus.subNiches.length > 0, `${focus.id} must have sub-niches`);
            for (const sub of focus.subNiches) {
                assert.equal(
                    seenSubNiches.has(sub.id),
                    false,
                    `Duplicate sub-niche id: ${sub.id}`
                );
                seenSubNiches.add(sub.id);
                assert.equal(isValidFocusId(focus.id), true);
                assert.equal(isValidSubNicheForFocus(focus.id, sub.id), true);
                assert.equal(getFocusById(focus.id)?.id, focus.id);
                assert.equal(getSubNicheById(sub.id)?.focusId, focus.id);
            }
        }

        assert.equal(isValidSubNicheForFocus('tech_innovation', 'finance_economics'), false);
    });

    it('parseMemberNicheChoices sorts valid 1-10 choices and rejects invalid inputs', () => {
        const ok = parseMemberNicheChoices([
            { focusId: 'business_entrepreneurship', subNicheId: 'startups_strategy', priority: 5 },
            { focusId: 'tech_innovation', subNicheId: 'backend_systems', priority: 1 },
            { focusId: 'tech_innovation', subNicheId: 'ai_data', priority: 2 },
            { focusId: 'tech_innovation', subNicheId: 'security', priority: 3 },
            { focusId: 'culture_creativity', subNicheId: 'design_visual_arts', priority: 4 },
        ]);
        assert.equal(ok.ok, true);
        if (ok.ok) {
            assert.deepEqual(
                ok.choices.map((c) => c.priority),
                [1, 2, 3, 4, 5]
            );
            assert.equal(ok.choices[0].subNicheId, 'backend_systems');
        }

        assert.equal(parseMemberNicheChoices([]).ok, false);
        assert.equal(parseMemberNicheChoices('nope').ok, false);
        // Priority out of bounds (> 10)
        assert.equal(
            parseMemberNicheChoices([
                { focusId: 'tech_innovation', subNicheId: 'backend_systems', priority: 11 },
            ]).ok,
            false
        );
        // More than 10 choices
        assert.equal(
            parseMemberNicheChoices([
                { focusId: 'tech_innovation', subNicheId: 'backend_systems', priority: 1 },
                { focusId: 'tech_innovation', subNicheId: 'frontend_ui', priority: 2 },
                { focusId: 'tech_innovation', subNicheId: 'mobile', priority: 3 },
                { focusId: 'tech_innovation', subNicheId: 'ai_data', priority: 4 },
                { focusId: 'tech_innovation', subNicheId: 'devops_cloud', priority: 5 },
                { focusId: 'tech_innovation', subNicheId: 'security', priority: 6 },
                { focusId: 'business_entrepreneurship', subNicheId: 'startups_strategy', priority: 7 },
                { focusId: 'business_entrepreneurship', subNicheId: 'product_management', priority: 8 },
                { focusId: 'business_entrepreneurship', subNicheId: 'marketing_growth', priority: 9 },
                { focusId: 'business_entrepreneurship', subNicheId: 'finance_economics', priority: 10 },
                { focusId: 'culture_creativity', subNicheId: 'media_film', priority: 11 },
            ]).ok,
            false
        );
        // Mismatched focus -> sub-niche
        assert.equal(
            parseMemberNicheChoices([
                { focusId: 'tech_innovation', subNicheId: 'finance_economics', priority: 1 },
            ]).ok,
            false
        );
        // Duplicate priority
        assert.equal(
            parseMemberNicheChoices([
                { focusId: 'tech_innovation', subNicheId: 'backend_systems', priority: 1 },
                { focusId: 'tech_innovation', subNicheId: 'ai_data', priority: 1 },
            ]).ok,
            false
        );
        // Duplicate sub-niche
        assert.equal(
            parseMemberNicheChoices([
                { focusId: 'tech_innovation', subNicheId: 'backend_systems', priority: 1 },
                { focusId: 'tech_innovation', subNicheId: 'backend_systems', priority: 2 },
            ]).ok,
            false
        );
        // Non-integer priority
        assert.equal(
            parseMemberNicheChoices([
                { focusId: 'tech_innovation', subNicheId: 'backend_systems', priority: 1.5 },
            ]).ok,
            false
        );
    });

    it('scoreNicheCompatibility prefers Tier 1 exact sub-niche over Tier 2 focus and breaks ties properly', () => {
        // Tier 1 exact sub-niche at #2+#3 beats Tier 2 parent focus at #1+#1
        const subNicheWins = scoreNicheCompatibility(
            [
                { focusId: 'tech_innovation', subNicheId: 'backend_systems', priority: 1 },
                { focusId: 'business_entrepreneurship', subNicheId: 'startups_strategy', priority: 2 },
            ],
            [
                { focusId: 'tech_innovation', subNicheId: 'frontend_ui', priority: 1 },
                { focusId: 'business_entrepreneurship', subNicheId: 'startups_strategy', priority: 3 },
            ]
        );
        assert.deepEqual(subNicheWins, {
            tier: 'sub_niche',
            focusId: 'business_entrepreneurship',
            subNicheId: 'startups_strategy',
            prioritySum: 5,
            maxPriority: 3,
        });

        // Tie-break by maxPriority when prioritySum is equal (#2+#2 beats #1+#3)
        const tieBreak = scoreNicheCompatibility(
            [
                { focusId: 'tech_innovation', subNicheId: 'backend_systems', priority: 1 },
                { focusId: 'tech_innovation', subNicheId: 'ai_data', priority: 2 },
            ],
            [
                { focusId: 'tech_innovation', subNicheId: 'backend_systems', priority: 3 },
                { focusId: 'tech_innovation', subNicheId: 'ai_data', priority: 2 },
            ]
        );
        assert.deepEqual(tieBreak, {
            tier: 'sub_niche',
            focusId: 'tech_innovation',
            subNicheId: 'ai_data',
            prioritySum: 4,
            maxPriority: 2,
        });

        // Tier 2 parent focus fallback when sub-niches differ
        const focusFallback = scoreNicheCompatibility(
            [{ focusId: 'tech_innovation', subNicheId: 'backend_systems', priority: 1 }],
            [{ focusId: 'tech_innovation', subNicheId: 'security', priority: 2 }]
        );
        assert.deepEqual(focusFallback, {
            tier: 'focus',
            focusId: 'tech_innovation',
            subNicheId: null,
            prioritySum: 3,
            maxPriority: 2,
        });

        // Disjoint niches return null
        const disjoint = scoreNicheCompatibility(
            [{ focusId: 'tech_innovation', subNicheId: 'backend_systems', priority: 1 }],
            [{ focusId: 'culture_creativity', subNicheId: 'media_film', priority: 1 }]
        );
        assert.equal(disjoint, null);
    });
});
