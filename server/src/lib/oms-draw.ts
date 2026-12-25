export interface DrawnPairing {
    memberAId: number;
    memberBId: number;
    topicPickerId: number;
    judgeMemberIds: [number, number];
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
