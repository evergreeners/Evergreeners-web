import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    buildDeterministicTestNiches,
    canAdminScoreV2BattleInClosedTest,
    filterVisibleOmsSeasons,
    getClosedTestAutofillError,
    getClosedTestResetError,
} from './oms-closed-test.js';
import { extractLatestSeasonNiches, parseMemberNicheChoices } from './oms-niches.js';
import { generateV2SeasonDraw } from './oms-draw-v2.js';

describe('oms-closed-test helpers', () => {
    describe('filterVisibleOmsSeasons', () => {
        const seasons = [
            { id: 1, isClosedTest: false },
            { id: 2, isClosedTest: true },
            { id: 3, isClosedTest: true },
            { id: 4 },
        ];

        it('shows all seasons to admins', () => {
            const visible = filterVisibleOmsSeasons(seasons, {
                isAdmin: true,
                memberSeasonIds: new Set(),
            });
            assert.deepEqual(
                visible.map((s) => s.id),
                [1, 2, 3, 4]
            );
        });

        it('hides closed-test seasons from non-admin non-testers', () => {
            const visible = filterVisibleOmsSeasons(seasons, {
                isAdmin: false,
                memberSeasonIds: new Set([1]),
            });
            assert.deepEqual(
                visible.map((s) => s.id),
                [1, 4]
            );
        });

        it('shows closed-test seasons to seated testers only for seasons they belong to', () => {
            const visible = filterVisibleOmsSeasons(seasons, {
                isAdmin: false,
                memberSeasonIds: new Set([2]),
            });
            assert.deepEqual(
                visible.map((s) => s.id),
                [1, 2, 4]
            );
        });
    });

    describe('getClosedTestResetError', () => {
        it('rejects missing season', () => {
            assert.match(getClosedTestResetError(null) ?? '', /not found/i);
        });

        it('strictly blocks resetting live seasons', () => {
            assert.match(getClosedTestResetError({ isClosedTest: false }) ?? '', /protected/i);
            assert.match(getClosedTestResetError({}) ?? '', /protected/i);
        });

        it('allows resetting closed-test seasons', () => {
            assert.equal(getClosedTestResetError({ isClosedTest: true }), null);
        });
    });

    describe('getClosedTestAutofillError', () => {
        it('rejects missing, live, v1, and locked seasons', () => {
            assert.ok(getClosedTestAutofillError(null));
            assert.ok(
                getClosedTestAutofillError({
                    isClosedTest: false,
                    flowVersion: 2,
                    lockedAt: null,
                    status: 'draft',
                })
            );
            assert.ok(
                getClosedTestAutofillError({
                    isClosedTest: true,
                    flowVersion: 1,
                    lockedAt: null,
                    status: 'draft',
                })
            );
            assert.ok(
                getClosedTestAutofillError({
                    isClosedTest: true,
                    flowVersion: 2,
                    lockedAt: new Date(),
                    status: 'drawn',
                })
            );
            assert.ok(
                getClosedTestAutofillError({
                    isClosedTest: true,
                    flowVersion: 2,
                    lockedAt: null,
                    status: 'active',
                })
            );
        });

        it('allows unlocked v2 closed-test draft seasons', () => {
            assert.equal(
                getClosedTestAutofillError({
                    isClosedTest: true,
                    flowVersion: 2,
                    lockedAt: null,
                    status: 'draft',
                }),
                null
            );
        });
    });

    describe('canAdminScoreV2BattleInClosedTest', () => {
        it('always allows the assigned judge', () => {
            assert.equal(
                canAdminScoreV2BattleInClosedTest({
                    isClosedTest: false,
                    isAdmin: false,
                    isAssignedJudge: true,
                }),
                true
            );
        });

        it('allows admins only in closed testing mode', () => {
            assert.equal(
                canAdminScoreV2BattleInClosedTest({
                    isClosedTest: true,
                    isAdmin: true,
                    isAssignedJudge: false,
                }),
                true
            );
            assert.equal(
                canAdminScoreV2BattleInClosedTest({
                    isClosedTest: false,
                    isAdmin: true,
                    isAssignedJudge: false,
                }),
                false
            );
            assert.equal(
                canAdminScoreV2BattleInClosedTest({
                    isClosedTest: true,
                    isAdmin: false,
                    isAssignedJudge: false,
                }),
                false
            );
        });
    });

    describe('buildDeterministicTestNiches', () => {
        it('returns 3 valid distinct choices that pass parseMemberNicheChoices', () => {
            for (let i = 0; i < 15; i += 1) {
                const choices = buildDeterministicTestNiches(i);
                assert.equal(choices.length, 3);
                const parsed = parseMemberNicheChoices(choices);
                assert.equal(parsed.ok, true);
            }
        });

        it('generates overlapping niches that succeed in generateV2SeasonDraw for 6 members', () => {
            const members = Array.from({ length: 6 }, (_, i) => ({
                memberId: i + 1,
                userId: `user-${i + 1}`,
                displayName: `Tester ${i + 1}`,
                niches: buildDeterministicTestNiches(i),
            }));
            const result = generateV2SeasonDraw(members, { stage1Start: new Date('2027-01-01') });
            assert.ok(result.battles.length > 0);
            assert.equal(result.stats.manualOverrides, 0);
            assert.ok(result.stats.subNicheMatches + result.stats.focusMatches > 0);
            assert.equal(
                result.memberSummaries.filter((m) => m.shortfall > 0).length,
                0
            );
        });
    });

    describe('extractLatestSeasonNiches', () => {
        it('returns empty array when no rows exist', () => {
            assert.deepEqual(extractLatestSeasonNiches([]), []);
        });

        it('returns only the highest seasonId rows sorted by priority ascending', () => {
            const choices = extractLatestSeasonNiches([
                { seasonId: 1, focusId: 'tech_innovation', subNicheId: 'frontend_ui', priority: 1 },
                { seasonId: 3, focusId: 'tech_innovation', subNicheId: 'security', priority: 2 },
                { seasonId: 2, focusId: 'culture_creativity', subNicheId: 'media_film', priority: 1 },
                { seasonId: 3, focusId: 'tech_innovation', subNicheId: 'backend_systems', priority: 1 },
            ]);
            assert.deepEqual(choices, [
                { focusId: 'tech_innovation', subNicheId: 'backend_systems', priority: 1 },
                { focusId: 'tech_innovation', subNicheId: 'security', priority: 2 },
            ]);
        });
    });
});
