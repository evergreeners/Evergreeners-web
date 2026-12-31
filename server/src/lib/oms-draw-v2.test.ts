import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    generateOpenDialogueGroups,
    generateV2SeasonDraw,
    type V2DrawMemberInput,
} from './oms-draw-v2.js';
import type { OmsNicheChoice } from './oms-niches.js';

function makeMembers(count: number, nichesFactory: (idx: number) => OmsNicheChoice[]): V2DrawMemberInput[] {
    return Array.from({ length: count }, (_, idx) => ({
        memberId: idx + 1,
        userId: `user-${idx + 1}`,
        displayName: `Member ${idx + 1}`,
        niches: nichesFactory(idx),
    }));
}

describe('generateV2SeasonDraw', () => {
    it('assigns exact 4 Challenger + 4 Host = 8 battles with balanced single non-participating judges for N=10 and N=11', () => {
        for (const n of [10, 11]) {
            const members = makeMembers(n, (i) => [
                {
                    focusId: 'tech_innovation',
                    subNicheId: i % 2 === 0 ? 'backend_systems' : 'frontend_ui',
                    priority: 1,
                },
                {
                    focusId: 'business_entrepreneurship',
                    subNicheId: 'startups_strategy',
                    priority: 2,
                },
            ]);
            const start = new Date('2027-01-05T10:00:00.000Z');
            const end = new Date('2027-03-05T10:00:00.000Z');
            const result = generateV2SeasonDraw(members, { stage1Start: start, stage1End: end });

            assert.equal(result.battles.length, n * 4);
            assert.equal(result.warnings.length, 0);

            for (const summary of result.memberSummaries) {
                assert.equal(summary.challengerCount, 4, `N=${n} ${summary.displayName} challenger`);
                assert.equal(summary.hostCount, 4, `N=${n} ${summary.displayName} host`);
                assert.equal(summary.shortfall, 0);
            }

            const judgeCounts = result.memberSummaries.map((s) => s.judgeCount);
            const spread = Math.max(...judgeCounts) - Math.min(...judgeCounts);
            assert.ok(spread <= 1, `Judge load should stay balanced (spread=${spread})`);

            for (const b of result.battles) {
                assert.notEqual(b.challengerMemberId, b.hostMemberId);
                assert.ok(b.judgeMemberId !== null);
                assert.notEqual(b.judgeMemberId, b.challengerMemberId);
                assert.notEqual(b.judgeMemberId, b.hostMemberId);
                assert.ok(b.suggestedAt instanceof Date);
                assert.ok(b.suggestedAt.getTime() >= start.getTime());
                assert.ok(b.suggestedAt.getTime() <= end.getTime());
            }
        }
    });

    it('handles small niche pools (N=2 and N=3) using return/repeat legs and warns when admin judge is needed', () => {
        const twoMembers = makeMembers(2, () => [
            { focusId: 'tech_innovation', subNicheId: 'backend_systems', priority: 1 },
        ]);
        const res2 = generateV2SeasonDraw(twoMembers);
        assert.equal(res2.battles.length, 8);
        assert.ok(res2.warnings.some((w) => w.code === 'needs_admin_judge'));
        assert.ok(res2.battles.every((b) => b.judgeMemberId === null));
        assert.ok(res2.battles.some((b) => b.legNumber > 1));

        const threeMembers = makeMembers(3, () => [
            { focusId: 'tech_innovation', subNicheId: 'backend_systems', priority: 1 },
        ]);
        const res3 = generateV2SeasonDraw(threeMembers);
        assert.equal(res3.battles.length, 12);
        assert.equal(res3.warnings.length, 0);
        for (const s of res3.memberSummaries) {
            assert.equal(s.challengerCount, 4);
            assert.equal(s.hostCount, 4);
            assert.equal(s.judgeCount, 4);
        }
    });

    it('flags lone-wolf members without matching out-of-niche unless allowManualOverrides is true', () => {
        const members: V2DrawMemberInput[] = [
            ...makeMembers(5, () => [
                { focusId: 'tech_innovation', subNicheId: 'backend_systems', priority: 1 },
            ]),
            {
                memberId: 6,
                userId: 'user-6',
                displayName: 'Lone Wolf',
                niches: [{ focusId: 'culture_creativity', subNicheId: 'media_film', priority: 1 }],
            },
        ];

        const strict = generateV2SeasonDraw(members, { allowManualOverrides: false });
        assert.ok(strict.warnings.some((w) => w.code === 'lone_wolf' && w.memberId === 6));
        assert.equal(
            strict.battles.filter((b) => b.challengerMemberId === 6 || b.hostMemberId === 6).length,
            0
        );
        assert.equal(strict.stats.manualOverrides, 0);

        const overridden = generateV2SeasonDraw(members, { allowManualOverrides: true });
        assert.ok(overridden.stats.manualOverrides > 0);
        const lwSummary = overridden.memberSummaries.find((s) => s.memberId === 6)!;
        assert.equal(lwSummary.challengerCount, 4);
        assert.equal(lwSummary.hostCount, 4);
    });

    it('prefers Tier 1 exact sub-niche matches over Tier 2 parent focus matches', () => {
        const members: V2DrawMemberInput[] = [
            {
                memberId: 1,
                userId: 'u1',
                displayName: 'A',
                niches: [
                    { focusId: 'tech_innovation', subNicheId: 'backend_systems', priority: 1 },
                    { focusId: 'tech_innovation', subNicheId: 'security', priority: 2 },
                ],
            },
            {
                memberId: 2,
                userId: 'u2',
                displayName: 'B',
                niches: [{ focusId: 'tech_innovation', subNicheId: 'backend_systems', priority: 1 }],
            },
            {
                memberId: 3,
                userId: 'u3',
                displayName: 'C',
                niches: [{ focusId: 'tech_innovation', subNicheId: 'frontend_ui', priority: 1 }],
            },
        ];

        const res = generateV2SeasonDraw(members, { challengerTarget: 1, hostTarget: 1 });
        assert.ok(res.stats.subNicheMatches >= 1);
        const pairAB = res.battles.find(
            (b) =>
                (b.challengerMemberId === 1 && b.hostMemberId === 2) ||
                (b.challengerMemberId === 2 && b.hostMemberId === 1)
        );
        assert.ok(pairAB);
        assert.equal(pairAB.matchTier, 'sub_niche');
        assert.equal(pairAB.matchedSubNicheId, 'backend_systems');
    });
});

describe('generateOpenDialogueGroups', () => {
    it('pairs even rosters and creates one trio for odd rosters while preferring fresh partners', () => {
        const evenGroups = generateOpenDialogueGroups(
            [1, 2, 3, 4],
            new Map([
                ['1:2', 2],
                ['3:4', 2],
            ])
        );
        assert.equal(evenGroups.length, 2);
        assert.deepEqual(evenGroups, [
            [1, 3],
            [2, 4],
        ]);

        const oddGroups = generateOpenDialogueGroups([1, 2, 3, 4, 5], new Map());
        assert.equal(oddGroups.length, 2);
        assert.deepEqual(
            oddGroups.map((g) => g.length).sort(),
            [2, 3]
        );
        assert.deepEqual(oddGroups.flat().sort((a, b) => a - b), [1, 2, 3, 4, 5]);
    });
});
