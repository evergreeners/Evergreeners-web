export interface DrawnPairing {
    memberAId: number;
    memberBId: number;
    topicPickerId: number;
    judgeMemberIds: [number, number];
}

export interface PriorSeasonPairing {
    userAId: string;
    userBId: string;
    topicPickerUserId: string;
}

/**
 * Seasons 3+ are return matches of two seasons earlier (S3 -> S1, S4 -> S2, etc.).
 * Returns null for first-cycle seasons (Season 1 and Season 2).
 */
export function getReturnMatchSourceSeasonNumber(seasonNumber: number): number | null {
    return seasonNumber >= 3 ? seasonNumber - 2 : null;
}

export const OMS_CATEGORIES = [
    { id: 'tech_innovation', label: 'Tech and innovation' },
    { id: 'business_entrepreneurship', label: 'Business and entrepreneurship' },
    { id: 'knowledge_current_affairs', label: 'Knowledge and current affairs' },
    { id: 'psychology_relationships', label: 'Psychology and relationships' },
    { id: 'personal_development_lifestyle', label: 'Personal development and lifestyle' },
    { id: 'culture_creativity', label: 'Culture and creativity' },
] as const;

export type OmsCategoryId = (typeof OMS_CATEGORIES)[number]['id'];

export const OMS_CATEGORY_IDS: string[] = OMS_CATEGORIES.map((c) => c.id);

function shuffle<T>(arr: T[]): T[] {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

/**
 * Generates a 1-factorization of K_10 (9 rounds of 5 disjoint pairs each).
 */
function generateK10Rounds(): Array<Array<[number, number]>> {
    const rounds: Array<Array<[number, number]>> = [];
    const n = 10;
    for (let r = 0; r < n - 1; r++) {
        const pairs: Array<[number, number]> = [];
        pairs.push([r, 9]);
        for (let k = 1; k <= 4; k++) {
            const u = (r - k + 9) % 9;
            const v = (r + k) % 9;
            pairs.push([u, v]);
        }
        rounds.push(pairs);
    }
    return rounds;
}

/**
 * Generates a Hamiltonian 2-factorization of K_11 (5 edge-disjoint cycles of 11 edges each).
 * Each cycle gives every vertex degree 2.
 */
function generateK11Cycles(): Array<Array<[number, number]>> {
    const cycles: Array<Array<[number, number]>> = [];
    const n = 11;
    for (let step = 1; step <= 5; step++) {
        const edges: Array<[number, number]> = [];
        for (let i = 0; i < n; i++) {
            const u = (i * step) % n;
            const v = ((i + 1) * step) % n;
            edges.push([u, v]);
        }
        cycles.push(edges);
    }
    return cycles;
}

function randomDerangement(len: number): number[] {
    const indices = Array.from({ length: len }, (_, i) => i);
    while (true) {
        const perm = shuffle(indices);
        if (perm.every((val, idx) => val !== idx)) {
            return perm;
        }
    }
}

/**
 * Generates the draw for an 11-member (or 10-member) OMS season.
 * - 11 members (Option 1):
 *   - Season 1 (isFirstHalf=true): 3 cycles = 33 pairs (6 opponents, 6 judge duties, 3 topic picks each).
 *   - Season 2 (isFirstHalf=false): 2 remaining cycles = 22 pairs (4 opponents, 4 judge duties, 2 topic picks each).
 * - 10 members:
 *   - Season 1: 5 rounds = 25 pairs (5 opponents, 5 judge duties, 2-3 topic picks each).
 *   - Season 2: 4 remaining rounds = 20 pairs (4 opponents, 4 judge duties, 2 topic picks each).
 */
export function generateSeasonDraw(
    members: Array<{ memberId: number; userId: string }>,
    usedUserPairKeys: Set<string> = new Set(),
    isFirstHalf: boolean = true
): DrawnPairing[] {
    if (members.length !== 11 && members.length !== 10) {
        throw new Error(
            `OMS draw requires 11 members (or 10) (got ${members.length}).`
        );
    }

    const ordered = [...members].sort((a, b) => a.userId.localeCompare(b.userId));

    if (members.length === 11) {
        const cyclesCount = isFirstHalf ? 3 : 2;
        const allCycles = shuffle(generateK11Cycles());

        const availableCycles = allCycles.filter((cycle) =>
            cycle.every(([aIdx, bIdx]) => {
                const uA = ordered[aIdx].userId;
                const uB = ordered[bIdx].userId;
                const key = uA < uB ? `${uA}:${uB}` : `${uB}:${uA}`;
                return !usedUserPairKeys.has(key);
            })
        );

        if (availableCycles.length < cyclesCount) {
            throw new Error(
                `Not enough unused cycles available (needed ${cyclesCount}, found ${availableCycles.length}).`
            );
        }

        const selectedCycles = availableCycles.slice(0, cyclesCount);
        const result: DrawnPairing[] = [];

        for (const cycle of selectedCycles) {
            // Random shift in [2..9] guarantees judges are never participants in the battle
            // and every member judges exactly 2 battles per cycle.
            const shift = 2 + Math.floor(Math.random() * 8);
            const reversePicker = Math.random() > 0.5;

            for (let i = 0; i < cycle.length; i++) {
                const [uIdx, vIdx] = cycle[i];
                const [j1Idx, j2Idx] = cycle[(i + shift) % cycle.length];
                const mA = ordered[uIdx].memberId;
                const mB = ordered[vIdx].memberId;
                const [memberAId, memberBId] = mA < mB ? [mA, mB] : [mB, mA];
                const topicPickerId = reversePicker ? mB : mA;

                result.push({
                    memberAId,
                    memberBId,
                    topicPickerId,
                    judgeMemberIds: [ordered[j1Idx].memberId, ordered[j2Idx].memberId],
                });
            }
        }

        return shuffle(result);
    }

    // 10-member fallback
    const roundsCount = isFirstHalf ? 5 : 4;
    const allRounds = shuffle(generateK10Rounds());

    const availableRounds = allRounds.filter((round) =>
        round.every(([aIdx, bIdx]) => {
            const uA = ordered[aIdx].userId;
            const uB = ordered[bIdx].userId;
            const key = uA < uB ? `${uA}:${uB}` : `${uB}:${uA}`;
            return !usedUserPairKeys.has(key);
        })
    );

    if (availableRounds.length < roundsCount) {
        throw new Error(
            `Not enough unused rounds available (needed ${roundsCount}, found ${availableRounds.length}).`
        );
    }

    const selectedRounds = availableRounds.slice(0, roundsCount);

    const rawBattles: Array<{ a: number; b: number; judges: [number, number] }> = [];
    for (const round of selectedRounds) {
        const derangement = randomDerangement(round.length);
        for (let i = 0; i < round.length; i++) {
            const [uIdx, vIdx] = round[i];
            const [j1Idx, j2Idx] = round[derangement[i]];
            const mA = ordered[uIdx].memberId;
            const mB = ordered[vIdx].memberId;
            const [memberAId, memberBId] = mA < mB ? [mA, mB] : [mB, mA];
            rawBattles.push({
                a: memberAId,
                b: memberBId,
                judges: [ordered[j1Idx].memberId, ordered[j2Idx].memberId],
            });
        }
    }

    const minPicks = Math.floor(roundsCount / 2);
    const maxPicks = Math.ceil(roundsCount / 2);
    const pickCounts = new Map<number, number>();
    for (const m of ordered) pickCounts.set(m.memberId, 0);

    const pickers = rawBattles.map((battle) => {
        const countA = pickCounts.get(battle.a) ?? 0;
        const countB = pickCounts.get(battle.b) ?? 0;
        const picker = countA <= countB ? battle.a : battle.b;
        pickCounts.set(picker, (pickCounts.get(picker) ?? 0) + 1);
        return picker;
    });

    for (let iter = 0; iter < 200; iter++) {
        const over = ordered.find((m) => (pickCounts.get(m.memberId) ?? 0) > maxPicks);
        const under = ordered.find((m) => (pickCounts.get(m.memberId) ?? 0) < minPicks);
        if (!over && !under) break;

        let changed = false;
        for (let i = 0; i < rawBattles.length; i++) {
            const picker = pickers[i];
            const other = picker === rawBattles[i].a ? rawBattles[i].b : rawBattles[i].a;
            if ((pickCounts.get(picker) ?? 0) > (pickCounts.get(other) ?? 0) + 1) {
                pickCounts.set(picker, (pickCounts.get(picker) ?? 0) - 1);
                pickCounts.set(other, (pickCounts.get(other) ?? 0) + 1);
                pickers[i] = other;
                changed = true;
                break;
            }
        }
        if (!changed) break;
    }

    return rawBattles.map((battle, i) => ({
        memberAId: battle.a,
        memberBId: battle.b,
        topicPickerId: pickers[i],
        judgeMemberIds: battle.judges,
    }));
}

interface FlowEdge {
    to: number;
    rev: number;
    cap: number;
}

/**
 * Assigns 2 distinct non-participating judges to each battle such that every member
 * judges the exact same number of battles they participate in (e.g. 6 in S3, 4 in S4
 * for 11 members; 5 in S3, 4 in S4 for 10 members), using randomized-order max-flow.
 */
function assignBalancedJudges(
    memberIds: number[],
    battles: Array<{ memberAId: number; memberBId: number }>
): Array<[number, number]> {
    const memberCount = memberIds.length;
    const battleCount = battles.length;

    const dutiesPerMember = new Map<number, number>();
    for (const id of memberIds) dutiesPerMember.set(id, 0);
    for (const b of battles) {
        dutiesPerMember.set(b.memberAId, (dutiesPerMember.get(b.memberAId) ?? 0) + 1);
        dutiesPerMember.set(b.memberBId, (dutiesPerMember.get(b.memberBId) ?? 0) + 1);
    }

    const SOURCE = 0;
    const MEMBER_OFFSET = 1;
    const BATTLE_OFFSET = 1 + memberCount;
    const SINK = BATTLE_OFFSET + battleCount;
    const graph: FlowEdge[][] = Array.from({ length: SINK + 1 }, () => []);

    const addEdge = (from: number, to: number, cap: number) => {
        graph[from].push({ to, rev: graph[to].length, cap });
        graph[to].push({ to: from, rev: graph[from].length - 1, cap: 0 });
    };

    const shuffledMembers = shuffle(
        memberIds.map((id, idx) => ({ id, node: MEMBER_OFFSET + idx }))
    );
    const battleIndices = Array.from({ length: battleCount }, (_, i) => i);

    for (const m of shuffledMembers) {
        const targetDuties = dutiesPerMember.get(m.id) ?? 0;
        if (targetDuties > 0) {
            addEdge(SOURCE, m.node, targetDuties);
        }
        for (const bIdx of shuffle(battleIndices)) {
            const b = battles[bIdx];
            if (b.memberAId !== m.id && b.memberBId !== m.id) {
                addEdge(m.node, BATTLE_OFFSET + bIdx, 1);
            }
        }
    }

    for (const bIdx of shuffle(battleIndices)) {
        addEdge(BATTLE_OFFSET + bIdx, SINK, 2);
    }

    const dfs = (node: number, pushed: number, visited: Uint8Array): number => {
        if (node === SINK) return pushed;
        visited[node] = 1;
        for (const edge of graph[node]) {
            if (edge.cap > 0 && !visited[edge.to]) {
                const flow = dfs(edge.to, Math.min(pushed, edge.cap), visited);
                if (flow > 0) {
                    edge.cap -= flow;
                    graph[edge.to][edge.rev].cap += flow;
                    return flow;
                }
            }
        }
        return 0;
    };

    let totalFlow = 0;
    const expectedFlow = battleCount * 2;
    while (totalFlow < expectedFlow) {
        const visited = new Uint8Array(SINK + 1);
        const pushed = dfs(SOURCE, expectedFlow - totalFlow, visited);
        if (pushed === 0) break;
        totalFlow += pushed;
    }

    if (totalFlow !== expectedFlow) {
        throw new Error(
            `Unable to assign balanced non-participating judges (assigned ${totalFlow}/${expectedFlow} slots).`
        );
    }

    const judgesByBattle: number[][] = Array.from({ length: battleCount }, () => []);
    for (let mIdx = 0; mIdx < memberCount; mIdx++) {
        const memberId = memberIds[mIdx];
        const node = MEMBER_OFFSET + mIdx;
        for (const edge of graph[node]) {
            if (edge.to >= BATTLE_OFFSET && edge.to < SINK && edge.cap === 0) {
                judgesByBattle[edge.to - BATTLE_OFFSET].push(memberId);
            }
        }
    }

    return judgesByBattle.map((pair) => {
        if (pair.length !== 2 || pair[0] === pair[1]) {
            throw new Error('Judge assignment failed to produce 2 distinct judges per battle.');
        }
        return [pair[0], pair[1]];
    });
}

/**
 * Generates return-match pairings for Seasons 3 & 4 (and subsequent return cycles):
 * - Reuses the exact same unordered member pairs from the source season (S3 -> S1, S4 -> S2)
 *   mapped onto the new season's `memberId`s.
 * - Flips `topicPickerId` to whichever member did NOT pick the topic in the source season.
 * - Assigns 2 fresh, balanced, non-participating judges to every battle.
 */
export function generateReturnMatchesDraw(
    members: Array<{ memberId: number; userId: string }>,
    priorPairings: PriorSeasonPairing[]
): DrawnPairing[] {
    if (members.length !== 11 && members.length !== 10) {
        throw new Error(
            `OMS return-match draw requires 11 members (or 10) (got ${members.length}).`
        );
    }
    if (priorPairings.length === 0) {
        throw new Error('Prior season has no pairings to mirror for return matches.');
    }

    const userToMemberId = new Map(members.map((m) => [m.userId, m.memberId]));
    const seenPairs = new Set<string>();

    const mirroredBattles: Array<{
        memberAId: number;
        memberBId: number;
        topicPickerId: number;
    }> = [];

    for (const prior of priorPairings) {
        const mA = userToMemberId.get(prior.userAId);
        const mB = userToMemberId.get(prior.userBId);
        if (mA === undefined || mB === undefined) {
            throw new Error(
                'Return match draw requires the new season roster to contain every member from the source season.'
            );
        }
        if (mA === mB) {
            throw new Error('Invalid prior pairing with identical participants.');
        }
        if (
            prior.topicPickerUserId !== prior.userAId &&
            prior.topicPickerUserId !== prior.userBId
        ) {
            throw new Error('Prior pairing topicPickerUserId must match one of the participants.');
        }

        const [memberAId, memberBId] = mA < mB ? [mA, mB] : [mB, mA];
        const pairKey = `${memberAId}:${memberBId}`;
        if (seenPairs.has(pairKey)) {
            throw new Error('Prior season contains duplicate pairings.');
        }
        seenPairs.add(pairKey);

        const flippedPickerUserId =
            prior.topicPickerUserId === prior.userAId ? prior.userBId : prior.userAId;
        const topicPickerId = userToMemberId.get(flippedPickerUserId)!;

        mirroredBattles.push({ memberAId, memberBId, topicPickerId });
    }

    const judgePairs = assignBalancedJudges(
        members.map((m) => m.memberId),
        mirroredBattles
    );

    const result: DrawnPairing[] = mirroredBattles.map((battle, i) => ({
        memberAId: battle.memberAId,
        memberBId: battle.memberBId,
        topicPickerId: battle.topicPickerId,
        judgeMemberIds: judgePairs[i],
    }));

    return shuffle(result);
}
