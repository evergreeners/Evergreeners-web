import test from 'node:test';
import assert from 'node:assert/strict';
import {
    generateReturnMatchesDraw,
    generateSeasonDraw,
    getReturnMatchSourceSeasonNumber,
    type DrawnPairing,
    type PriorSeasonPairing,
} from './oms-draw.js';

function toPriorPairings(
    pairings: DrawnPairing[],
    idToUser: Map<number, string>
): PriorSeasonPairing[] {
    return pairings.map((p) => ({
        userAId: idToUser.get(p.memberAId)!,
        userBId: idToUser.get(p.memberBId)!,
        topicPickerUserId: idToUser.get(p.topicPickerId)!,
    }));
}

function pairKey(uA: string, uB: string): string {
    return uA < uB ? `${uA}:${uB}` : `${uB}:${uA}`;
}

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


test('getReturnMatchSourceSeasonNumber maps Seasons 3+ to two seasons earlier', () => {
    assert.equal(getReturnMatchSourceSeasonNumber(1), null);
    assert.equal(getReturnMatchSourceSeasonNumber(2), null);
    assert.equal(getReturnMatchSourceSeasonNumber(3), 1);
    assert.equal(getReturnMatchSourceSeasonNumber(4), 2);
    assert.equal(getReturnMatchSourceSeasonNumber(5), 3);
    assert.equal(getReturnMatchSourceSeasonNumber(6), 4);
});

test('11-member Season 3 & Season 4 return matches reuse S1/S2 pairs with flipped topic pickers and balanced fresh judges', () => {
    const s1Members = Array.from({ length: 11 }, (_, i) => ({
        memberId: i + 1,
        userId: `user_${String(i + 1).padStart(2, '0')}`,
    }));
    const s3Members = s1Members.map((m, i) => ({ memberId: 101 + i, userId: m.userId }));
    const s4Members = s1Members.map((m, i) => ({ memberId: 201 + i, userId: m.userId }));

    const s1IdToUser = new Map(s1Members.map((m) => [m.memberId, m.userId]));
    const s3IdToUser = new Map(s3Members.map((m) => [m.memberId, m.userId]));
    const s4IdToUser = new Map(s4Members.map((m) => [m.memberId, m.userId]));

    for (let run = 0; run < 20; run++) {
        const s1 = generateSeasonDraw(s1Members, new Set(), true);
        const s1Keys = new Set(s1.map((b) => pairKey(s1IdToUser.get(b.memberAId)!, s1IdToUser.get(b.memberBId)!)));
        const s2 = generateSeasonDraw(s1Members, s1Keys, false);

        // Season 3 mirrors Season 1 (33 pairs, 6 judge duties each)
        const s1Prior = toPriorPairings(s1, s1IdToUser);
        const s1PickerByPair = new Map(
            s1Prior.map((p) => [pairKey(p.userAId, p.userBId), p.topicPickerUserId])
        );
        const s3 = generateReturnMatchesDraw(s3Members, s1Prior);

        assert.equal(s3.length, 33, 'Season 3 must have 33 return-match battles');
        const s3SeenPairs = new Set<string>();
        const s3JudgeCounts = new Map<number, number>();
        const s3PickCounts = new Map<number, number>();

        for (const b of s3) {
            assert.ok(b.memberAId < b.memberBId, 'Canonical ordering required in S3');
            assert.ok(
                b.topicPickerId === b.memberAId || b.topicPickerId === b.memberBId,
                'Topic picker must be in the battle pair'
            );
            assert.notEqual(b.judgeMemberIds[0], b.judgeMemberIds[1], 'Judges must be distinct');

            const uA = s3IdToUser.get(b.memberAId)!;
            const uB = s3IdToUser.get(b.memberBId)!;
            const pickerUser = s3IdToUser.get(b.topicPickerId)!;
            const key = pairKey(uA, uB);

            assert.ok(s1PickerByPair.has(key), 'S3 pair must exist in S1');
            assert.notEqual(
                pickerUser,
                s1PickerByPair.get(key),
                'S3 topicPickerId must be flipped from S1'
            );
            assert.ok(!s3SeenPairs.has(key), 'No duplicate pairs in S3');
            s3SeenPairs.add(key);

            for (const j of b.judgeMemberIds) {
                assert.notEqual(j, b.memberAId, 'Judge cannot judge own battle in S3');
                assert.notEqual(j, b.memberBId, 'Judge cannot judge own battle in S3');
                s3JudgeCounts.set(j, (s3JudgeCounts.get(j) ?? 0) + 1);
            }
            s3PickCounts.set(b.topicPickerId, (s3PickCounts.get(b.topicPickerId) ?? 0) + 1);
        }

        assert.equal(s3SeenPairs.size, 33, 'S3 must cover all 33 pairs from S1');
        for (const m of s3Members) {
            assert.equal(s3JudgeCounts.get(m.memberId), 6, 'Every member must judge 6 battles in S3');
            assert.equal(s3PickCounts.get(m.memberId), 3, 'Every member must pick 3 topics in S3');
        }

        // Season 4 mirrors Season 2 (22 pairs, 4 judge duties each)
        const s2Prior = toPriorPairings(s2, s1IdToUser);
        const s2PickerByPair = new Map(
            s2Prior.map((p) => [pairKey(p.userAId, p.userBId), p.topicPickerUserId])
        );
        const s4 = generateReturnMatchesDraw(s4Members, s2Prior);

        assert.equal(s4.length, 22, 'Season 4 must have 22 return-match battles');
        const s4SeenPairs = new Set<string>();
        const s4JudgeCounts = new Map<number, number>();
        const s4PickCounts = new Map<number, number>();

        for (const b of s4) {
            assert.ok(b.memberAId < b.memberBId, 'Canonical ordering required in S4');
            assert.notEqual(b.judgeMemberIds[0], b.judgeMemberIds[1], 'Judges must be distinct');

            const uA = s4IdToUser.get(b.memberAId)!;
            const uB = s4IdToUser.get(b.memberBId)!;
            const pickerUser = s4IdToUser.get(b.topicPickerId)!;
            const key = pairKey(uA, uB);

            assert.ok(s2PickerByPair.has(key), 'S4 pair must exist in S2');
            assert.notEqual(
                pickerUser,
                s2PickerByPair.get(key),
                'S4 topicPickerId must be flipped from S2'
            );
            assert.ok(!s4SeenPairs.has(key), 'No duplicate pairs in S4');
            s4SeenPairs.add(key);

            for (const j of b.judgeMemberIds) {
                assert.notEqual(j, b.memberAId, 'Judge cannot judge own battle in S4');
                assert.notEqual(j, b.memberBId, 'Judge cannot judge own battle in S4');
                s4JudgeCounts.set(j, (s4JudgeCounts.get(j) ?? 0) + 1);
            }
            s4PickCounts.set(b.topicPickerId, (s4PickCounts.get(b.topicPickerId) ?? 0) + 1);
        }

        assert.equal(s4SeenPairs.size, 22, 'S4 must cover all 22 pairs from S2');
        for (const m of s4Members) {
            assert.equal(s4JudgeCounts.get(m.memberId), 4, 'Every member must judge 4 battles in S4');
            assert.equal(s4PickCounts.get(m.memberId), 2, 'Every member must pick 2 topics in S4');
        }
    }
});

test('10-member Season 3 & Season 4 return matches satisfy 25/20 pair and 5/4 judge invariants', () => {
    const s1Members = Array.from({ length: 10 }, (_, i) => ({
        memberId: i + 1,
        userId: `ten_${String(i + 1).padStart(2, '0')}`,
    }));
    const s3Members = s1Members.map((m, i) => ({ memberId: 301 + i, userId: m.userId }));
    const s4Members = s1Members.map((m, i) => ({ memberId: 401 + i, userId: m.userId }));

    const s1IdToUser = new Map(s1Members.map((m) => [m.memberId, m.userId]));
    const s3IdToUser = new Map(s3Members.map((m) => [m.memberId, m.userId]));
    const s4IdToUser = new Map(s4Members.map((m) => [m.memberId, m.userId]));

    const s1 = generateSeasonDraw(s1Members, new Set(), true);
    const s1Keys = new Set(s1.map((b) => pairKey(s1IdToUser.get(b.memberAId)!, s1IdToUser.get(b.memberBId)!)));
    const s2 = generateSeasonDraw(s1Members, s1Keys, false);

    const s3 = generateReturnMatchesDraw(s3Members, toPriorPairings(s1, s1IdToUser));
    assert.equal(s3.length, 25);
    const s3Judges = new Map<number, number>();
    for (const b of s3) {
        assert.notEqual(b.judgeMemberIds[0], b.judgeMemberIds[1]);
        for (const j of b.judgeMemberIds) {
            assert.notEqual(j, b.memberAId);
            assert.notEqual(j, b.memberBId);
            s3Judges.set(j, (s3Judges.get(j) ?? 0) + 1);
        }
        assert.ok(s1Keys.has(pairKey(s3IdToUser.get(b.memberAId)!, s3IdToUser.get(b.memberBId)!)));
    }
    for (const m of s3Members) {
        assert.equal(s3Judges.get(m.memberId), 5);
    }

    const s4 = generateReturnMatchesDraw(s4Members, toPriorPairings(s2, s1IdToUser));
    assert.equal(s4.length, 20);
    const s4Judges = new Map<number, number>();
    for (const b of s4) {
        assert.notEqual(b.judgeMemberIds[0], b.judgeMemberIds[1]);
        for (const j of b.judgeMemberIds) {
            assert.notEqual(j, b.memberAId);
            assert.notEqual(j, b.memberBId);
            s4Judges.set(j, (s4Judges.get(j) ?? 0) + 1);
        }
        assert.ok(!s1Keys.has(pairKey(s4IdToUser.get(b.memberAId)!, s4IdToUser.get(b.memberBId)!)));
    }
    for (const m of s4Members) {
        assert.equal(s4Judges.get(m.memberId), 4);
    }
});

test('generateReturnMatchesDraw rejects mismatched rosters and empty prior pairings', () => {
    const s1Members = Array.from({ length: 11 }, (_, i) => ({
        memberId: i + 1,
        userId: `u_${i + 1}`,
    }));
    const s1IdToUser = new Map(s1Members.map((m) => [m.memberId, m.userId]));
    const s1 = generateSeasonDraw(s1Members, new Set(), true);
    const s1Prior = toPriorPairings(s1, s1IdToUser);

    assert.throws(
        () => generateReturnMatchesDraw(s1Members, []),
        /no pairings/i
    );

    const mismatchedRoster = s1Members.map((m, idx) =>
        idx === 0 ? { memberId: 99, userId: 'replacement_user' } : { memberId: 50 + idx, userId: m.userId }
    );
    assert.throws(
        () => generateReturnMatchesDraw(mismatchedRoster, s1Prior),
        /same|every member/i
    );
});
