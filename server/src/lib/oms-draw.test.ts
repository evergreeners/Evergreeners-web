import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSeasonDraw } from './oms-draw.js';

test('11-member Option 1 draw satisfies Season 1 (6/33) and Season 2 (4/22) invariants', () => {
    const members = Array.from({ length: 11 }, (_, i) => ({
        memberId: i + 1,
        userId: `user_${String(i + 1).padStart(2, '0')}`,
    }));
    const idToUser = new Map(members.map((m) => [m.memberId, m.userId]));

    for (let run = 0; run < 20; run++) {
        const s1 = generateSeasonDraw(members, new Set(), true);
        assert.equal(s1.length, 33, 'Season 1 must have 33 battles');

        const usedKeys = new Set<string>();
        const opp1 = new Map<number, number>();
        const judge1 = new Map<number, number>();
        const pick1 = new Map<number, number>();

        for (const b of s1) {
            assert.ok(b.memberAId < b.memberBId, 'Canonical pair ordering violated');
            assert.ok(
                b.topicPickerId === b.memberAId || b.topicPickerId === b.memberBId,
                'Topic picker must be in the pair'
            );
            assert.notEqual(b.judgeMemberIds[0], b.judgeMemberIds[1], 'Judges must be distinct');
            for (const j of b.judgeMemberIds) {
                assert.notEqual(j, b.memberAId, 'Judge cannot judge own battle');
                assert.notEqual(j, b.memberBId, 'Judge cannot judge own battle');
                judge1.set(j, (judge1.get(j) ?? 0) + 1);
            }
            opp1.set(b.memberAId, (opp1.get(b.memberAId) ?? 0) + 1);
            opp1.set(b.memberBId, (opp1.get(b.memberBId) ?? 0) + 1);
            pick1.set(b.topicPickerId, (pick1.get(b.topicPickerId) ?? 0) + 1);

            const uA = idToUser.get(b.memberAId)!;
            const uB = idToUser.get(b.memberBId)!;
            const key = uA < uB ? `${uA}:${uB}` : `${uB}:${uA}`;
            assert.ok(!usedKeys.has(key), 'Duplicate pair in Season 1');
            usedKeys.add(key);
        }

        for (const m of members) {
            assert.equal(opp1.get(m.memberId), 6, 'Every member must have 6 opponents in S1');
            assert.equal(judge1.get(m.memberId), 6, 'Every member must judge 6 battles in S1');
            assert.equal(pick1.get(m.memberId), 3, 'Every member must pick 3 topics in S1');
        }

        const s2 = generateSeasonDraw(members, usedKeys, false);
        assert.equal(s2.length, 22, 'Season 2 must have 22 battles');

        const opp2 = new Map<number, number>();
        const judge2 = new Map<number, number>();
        const pick2 = new Map<number, number>();

        for (const b of s2) {
            const uA = idToUser.get(b.memberAId)!;
            const uB = idToUser.get(b.memberBId)!;
            const key = uA < uB ? `${uA}:${uB}` : `${uB}:${uA}`;
            assert.ok(!usedKeys.has(key), 'Season 2 must not reuse Season 1 pairs');
            usedKeys.add(key);

            for (const j of b.judgeMemberIds) {
                assert.notEqual(j, b.memberAId);
                assert.notEqual(j, b.memberBId);
                judge2.set(j, (judge2.get(j) ?? 0) + 1);
            }
            opp2.set(b.memberAId, (opp2.get(b.memberAId) ?? 0) + 1);
            opp2.set(b.memberBId, (opp2.get(b.memberBId) ?? 0) + 1);
            pick2.set(b.topicPickerId, (pick2.get(b.topicPickerId) ?? 0) + 1);
        }

        assert.equal(usedKeys.size, 55, 'All 55 pairs of K_11 must be covered across S1 + S2');
        for (const m of members) {
            assert.equal(opp2.get(m.memberId), 4, 'Every member must have 4 opponents in S2');
            assert.equal(judge2.get(m.memberId), 4, 'Every member must judge 4 battles in S2');
            assert.equal(pick2.get(m.memberId), 2, 'Every member must pick 2 topics in S2');
        }
    }
});

