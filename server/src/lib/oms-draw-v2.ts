import {
    scoreNicheCompatibility,
    type OmsFocusId,
    type OmsMatchTier,
    type OmsNicheChoice,
    type OmsNicheCompatibility,
    type OmsSubNicheId,
} from './oms-niches.js';

export interface V2DrawMemberInput {
    memberId: number;
    userId: string;
    displayName: string;
    niches: OmsNicheChoice[];
}

export interface V2DrawnBattle {
    challengerMemberId: number;
    hostMemberId: number;
    judgeMemberId: number | null;
    legNumber: number;
    matchedFocusId: OmsFocusId;
    matchedSubNicheId: OmsSubNicheId | null;
    matchTier: OmsMatchTier;
    suggestedAt: Date | null;
}

export type V2DrawWarningCode =
    | 'insufficient_members'
    | 'missing_niches'
    | 'lone_wolf'
    | 'shortfall'
    | 'needs_admin_judge';

export interface V2DrawWarning {
    code: V2DrawWarningCode;
    memberId?: number;
    displayName?: string;
    message: string;
}

export interface V2MemberDrawSummary {
    memberId: number;
    userId: string;
    displayName: string;
    challengerCount: number;
    hostCount: number;
    judgeCount: number;
    nicheCount: number;
    shortfall: number;
}

export interface V2DrawOptions {
    challengerTarget?: number;
    hostTarget?: number;
    stage1Start?: Date | null;
    stage1End?: Date | null;
    allowManualOverrides?: boolean;
}

export interface V2DrawResult {
    battles: V2DrawnBattle[];
    memberSummaries: V2MemberDrawSummary[];
    warnings: V2DrawWarning[];
    stats: {
        totalBattles: number;
        subNicheMatches: number;
        focusMatches: number;
        manualOverrides: number;
    };
}

function pairKey(a: number, b: number): string {
    return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function directedKey(challenger: number, host: number): string {
    return `${challenger}->${host}`;
}

function toDayKey(date: Date): string {
    return date.toISOString().slice(0, 10);
}

/**
 * Generates an OMS v2 directed Battle draw for any roster size N:
 * - Default target per member: 4 Challenger + 4 Host (8 battles total).
 * - Matches strictly within mutual niches first (Tier 1 Sub-Niche -> Tier 2 Parent Focus).
 * - Uses an MRV-style selector (fewest compatible opponents first) so smaller niches aren't stranded.
 * - Allows return/repeat matches automatically when niche pools are small (e.g. 2-4 members).
 * - Emits explicit lone_wolf / shortfall warnings instead of silently matching out-of-niche
 *   unless allowManualOverrides is true.
 * - Assigns 1 single non-participating Judge per battle with balanced load across the roster.
 * - Computes optional evenly spaced suggestedAt dates across the Stage 1 window.
 */
export function generateV2SeasonDraw(
    rawMembers: ReadonlyArray<V2DrawMemberInput>,
    options: V2DrawOptions = {}
): V2DrawResult {
    const challengerTarget = Math.max(0, Math.floor(options.challengerTarget ?? 4));
    const hostTarget = Math.max(0, Math.floor(options.hostTarget ?? 4));
    const allowManualOverrides = Boolean(options.allowManualOverrides);

    const members = [...rawMembers].sort((a, b) => a.memberId - b.memberId);
    const warnings: V2DrawWarning[] = [];

    for (const member of members) {
        if (member.niches.length === 0) {
            warnings.push({
                code: 'missing_niches',
                memberId: member.memberId,
                displayName: member.displayName,
                message: `${member.displayName} has not selected any Focus/Sub-Niche priorities yet.`,
            });
        }
    }

    if (members.length < 2) {
        warnings.push({
            code: 'insufficient_members',
            message: `At least 2 members are required to generate battles (currently ${members.length}).`,
        });
        return {
            battles: [],
            memberSummaries: members.map((m) => ({
                memberId: m.memberId,
                userId: m.userId,
                displayName: m.displayName,
                challengerCount: 0,
                hostCount: 0,
                judgeCount: 0,
                nicheCount: m.niches.length,
                shortfall: challengerTarget + hostTarget,
            })),
            warnings,
            stats: {
                totalBattles: 0,
                subNicheMatches: 0,
                focusMatches: 0,
                manualOverrides: 0,
            },
        };
    }

    const compatMatrix = new Map<string, OmsNicheCompatibility>();
    const compatNeighbors = new Map<number, number[]>();

    for (const m of members) {
        compatNeighbors.set(m.memberId, []);
    }

    for (let i = 0; i < members.length; i++) {
        for (let j = i + 1; j < members.length; j++) {
            const a = members[i];
            const b = members[j];
            const compat = scoreNicheCompatibility(a.niches, b.niches);
            if (compat) {
                compatMatrix.set(pairKey(a.memberId, b.memberId), compat);
                compatNeighbors.get(a.memberId)!.push(b.memberId);
                compatNeighbors.get(b.memberId)!.push(a.memberId);
            }
        }
    }

    const memberById = new Map(members.map((m) => [m.memberId, m]));
    const outDegree = new Map<number, number>(members.map((m) => [m.memberId, 0]));
    const inDegree = new Map<number, number>(members.map((m) => [m.memberId, 0]));
    const judgeCount = new Map<number, number>(members.map((m) => [m.memberId, 0]));
    const pairTotalCount = new Map<string, number>();
    const dirCount = new Map<string, number>();

    const battles: V2DrawnBattle[] = [];

    const recordBattle = (
        challengerId: number,
        hostId: number,
        matchedFocusId: OmsFocusId,
        matchedSubNicheId: OmsSubNicheId | null,
        matchTier: OmsMatchTier
    ) => {
        const pKey = pairKey(challengerId, hostId);
        const dKey = directedKey(challengerId, hostId);
        const nextLeg = (pairTotalCount.get(pKey) ?? 0) + 1;
        pairTotalCount.set(pKey, nextLeg);
        dirCount.set(dKey, (dirCount.get(dKey) ?? 0) + 1);
        outDegree.set(challengerId, (outDegree.get(challengerId) ?? 0) + 1);
        inDegree.set(hostId, (inDegree.get(hostId) ?? 0) + 1);

        battles.push({
            challengerMemberId: challengerId,
            hostMemberId: hostId,
            judgeMemberId: null,
            legNumber: nextLeg,
            matchedFocusId,
            matchedSubNicheId,
            matchTier,
            suggestedAt: null,
        });
    };

    const maxIterations = members.length * Math.max(challengerTarget, hostTarget) * 2 + 20;

    // Pass 1: Strict mutual-niche matching (Tier 1 Sub-Niche -> Tier 2 Parent Focus)
    for (let iter = 0; iter < maxIterations; iter++) {
        const candidates = members.filter((m) => {
            if ((outDegree.get(m.memberId) ?? 0) >= challengerTarget) return false;
            return (compatNeighbors.get(m.memberId) ?? []).some(
                (neighborId) => (inDegree.get(neighborId) ?? 0) < hostTarget
            );
        });

        if (candidates.length === 0) break;

        // MRV: pick challenger with fewest compatible host options, then lowest outDegree
        candidates.sort((a, b) => {
            const availA = (compatNeighbors.get(a.memberId) ?? []).filter(
                (id) => (inDegree.get(id) ?? 0) < hostTarget
            ).length;
            const availB = (compatNeighbors.get(b.memberId) ?? []).filter(
                (id) => (inDegree.get(id) ?? 0) < hostTarget
            ).length;
            if (availA !== availB) return availA - availB;
            const outDiff = (outDegree.get(a.memberId) ?? 0) - (outDegree.get(b.memberId) ?? 0);
            if (outDiff !== 0) return outDiff;
            return a.memberId - b.memberId;
        });

        const challenger = candidates[0];
        const hosts = (compatNeighbors.get(challenger.memberId) ?? [])
            .filter((id) => (inDegree.get(id) ?? 0) < hostTarget)
            .map((id) => {
                const compat = compatMatrix.get(pairKey(challenger.memberId, id))!;
                const totalBetween = pairTotalCount.get(pairKey(challenger.memberId, id)) ?? 0;
                const sameDir = dirCount.get(directedKey(challenger.memberId, id)) ?? 0;
                const reverseDir = dirCount.get(directedKey(id, challenger.memberId)) ?? 0;
                // Prefer distinct opponents (0), then clean return legs (reverse exists & sameDir === 0)
                const returnLegPenalty =
                    totalBetween === 0 ? 0 : sameDir === 0 && reverseDir > 0 ? 1 : 2 + sameDir;
                const tierRank = compat.tier === 'sub_niche' ? 0 : 1;
                return {
                    hostId: id,
                    compat,
                    totalBetween,
                    returnLegPenalty,
                    tierRank,
                    hostInDegree: inDegree.get(id) ?? 0,
                };
            });

        hosts.sort((x, y) => {
            if (x.totalBetween !== y.totalBetween) return x.totalBetween - y.totalBetween;
            if (x.returnLegPenalty !== y.returnLegPenalty) {
                return x.returnLegPenalty - y.returnLegPenalty;
            }
            if (x.tierRank !== y.tierRank) return x.tierRank - y.tierRank;
            if (x.compat.prioritySum !== y.compat.prioritySum) {
                return x.compat.prioritySum - y.compat.prioritySum;
            }
            if (x.compat.maxPriority !== y.compat.maxPriority) {
                return x.compat.maxPriority - y.compat.maxPriority;
            }
            if (x.hostInDegree !== y.hostInDegree) return x.hostInDegree - y.hostInDegree;
            return x.hostId - y.hostId;
        });

        const chosen = hosts[0];
        recordBattle(
            challenger.memberId,
            chosen.hostId,
            chosen.compat.focusId,
            chosen.compat.subNicheId,
            chosen.compat.tier
        );
    }

    // Lone-wolf detection (strictly before optional manual overrides)
    for (const m of members) {
        if ((compatNeighbors.get(m.memberId) ?? []).length === 0) {
            warnings.push({
                code: 'lone_wolf',
                memberId: m.memberId,
                displayName: m.displayName,
                message: `${m.displayName} has no compatible niche opponents in this roster.`,
            });
        }
    }

    // Pass 2: Optional manual override fallback when admin explicitly opts in
    if (allowManualOverrides) {
        for (let iter = 0; iter < maxIterations; iter++) {
            const needingChallenger = members.filter(
                (m) => (outDegree.get(m.memberId) ?? 0) < challengerTarget
            );
            const needingHost = members.filter(
                (m) => (inDegree.get(m.memberId) ?? 0) < hostTarget
            );
            if (needingChallenger.length === 0 || needingHost.length === 0) break;

            needingChallenger.sort((a, b) => {
                const diff = (outDegree.get(a.memberId) ?? 0) - (outDegree.get(b.memberId) ?? 0);
                return diff !== 0 ? diff : a.memberId - b.memberId;
            });

            let paired = false;
            for (const challenger of needingChallenger) {
                const hosts = needingHost
                    .filter((h) => h.memberId !== challenger.memberId)
                    .sort((x, y) => {
                        const totX = pairTotalCount.get(pairKey(challenger.memberId, x.memberId)) ?? 0;
                        const totY = pairTotalCount.get(pairKey(challenger.memberId, y.memberId)) ?? 0;
                        if (totX !== totY) return totX - totY;
                        const inX = inDegree.get(x.memberId) ?? 0;
                        const inY = inDegree.get(y.memberId) ?? 0;
                        if (inX !== inY) return inX - inY;
                        return x.memberId - y.memberId;
                    });
                if (hosts.length > 0) {
                    const chosenHost = hosts[0];
                    const primaryFocus: OmsFocusId =
                        challenger.niches[0]?.focusId ??
                        chosenHost.niches[0]?.focusId ??
                        'tech_innovation';
                    const primarySubNiche: OmsSubNicheId | null =
                        challenger.niches[0]?.subNicheId ?? chosenHost.niches[0]?.subNicheId ?? null;
                    recordBattle(
                        challenger.memberId,
                        chosenHost.memberId,
                        primaryFocus,
                        primarySubNiche,
                        'manual_override'
                    );
                    paired = true;
                    break;
                }
            }
            if (paired) continue;

            // Degree-preserving split-and-swap for lone wolves when all other members
            // already filled their 4/4 quota: replace (X -> Y) with (X -> LW) and (LW -> Y).
            const loneId = needingChallenger[0].memberId;
            if ((inDegree.get(loneId) ?? 0) < hostTarget) {
                const swapIdx = battles.findIndex(
                    (b) => b.challengerMemberId !== loneId && b.hostMemberId !== loneId
                );
                if (swapIdx !== -1) {
                    const old = battles[swapIdx];
                    const xId = old.challengerMemberId;
                    const yId = old.hostMemberId;
                    const oldPairKey = pairKey(xId, yId);
                    const oldDirKey = directedKey(xId, yId);
                    pairTotalCount.set(oldPairKey, Math.max(0, (pairTotalCount.get(oldPairKey) ?? 1) - 1));
                    dirCount.set(oldDirKey, Math.max(0, (dirCount.get(oldDirKey) ?? 1) - 1));
                    outDegree.set(xId, Math.max(0, (outDegree.get(xId) ?? 1) - 1));
                    inDegree.set(yId, Math.max(0, (inDegree.get(yId) ?? 1) - 1));
                    battles.splice(swapIdx, 1);

                    const loneMember = memberById.get(loneId)!;
                    const xMember = memberById.get(xId)!;
                    const focusX: OmsFocusId =
                        xMember.niches[0]?.focusId ?? loneMember.niches[0]?.focusId ?? 'tech_innovation';
                    const subX: OmsSubNicheId | null =
                        xMember.niches[0]?.subNicheId ?? loneMember.niches[0]?.subNicheId ?? null;
                    const focusL: OmsFocusId =
                        loneMember.niches[0]?.focusId ?? xMember.niches[0]?.focusId ?? 'tech_innovation';
                    const subL: OmsSubNicheId | null =
                        loneMember.niches[0]?.subNicheId ?? xMember.niches[0]?.subNicheId ?? null;

                    recordBattle(xId, loneId, focusX, subX, 'manual_override');
                    recordBattle(loneId, yId, focusL, subL, 'manual_override');
                    paired = true;
                }
            }
            if (!paired) break;
        }
    }

    // Pass 3: Single non-participating Judge assignment (never self-judging, balanced load)
    let needsAdminJudgeCount = 0;
    for (const battle of battles) {
        const eligibleJudges = members.filter(
            (m) => m.memberId !== battle.challengerMemberId && m.memberId !== battle.hostMemberId
        );
        if (eligibleJudges.length === 0) {
            battle.judgeMemberId = null;
            needsAdminJudgeCount++;
            continue;
        }

        eligibleJudges.sort((a, b) => {
            const loadDiff = (judgeCount.get(a.memberId) ?? 0) - (judgeCount.get(b.memberId) ?? 0);
            if (loadDiff !== 0) return loadDiff;
            const aMatchesFocus = a.niches.some((n) => n.focusId === battle.matchedFocusId) ? 0 : 1;
            const bMatchesFocus = b.niches.some((n) => n.focusId === battle.matchedFocusId) ? 0 : 1;
            if (aMatchesFocus !== bMatchesFocus) return aMatchesFocus - bMatchesFocus;
            return a.memberId - b.memberId;
        });

        const assigned = eligibleJudges[0];
        battle.judgeMemberId = assigned.memberId;
        judgeCount.set(assigned.memberId, (judgeCount.get(assigned.memberId) ?? 0) + 1);
    }

    // Rebalance judge assignments so max(judgeCount) - min(judgeCount) <= 1 whenever feasible
    if (members.length >= 3) {
        for (let step = 0; step < battles.length * 2; step++) {
            const sortedByLoad = [...members].sort(
                (a, b) => (judgeCount.get(a.memberId) ?? 0) - (judgeCount.get(b.memberId) ?? 0)
            );
            const minMember = sortedByLoad[0];
            const maxMember = sortedByLoad[sortedByLoad.length - 1];
            const minLoad = judgeCount.get(minMember.memberId) ?? 0;
            const maxLoad = judgeCount.get(maxMember.memberId) ?? 0;
            if (maxLoad - minLoad <= 1) break;

            const swapBattle = battles.find(
                (b) =>
                    b.judgeMemberId === maxMember.memberId &&
                    b.challengerMemberId !== minMember.memberId &&
                    b.hostMemberId !== minMember.memberId
            );
            if (!swapBattle) break;
            swapBattle.judgeMemberId = minMember.memberId;
            judgeCount.set(maxMember.memberId, maxLoad - 1);
            judgeCount.set(minMember.memberId, minLoad + 1);
        }
    }

    if (needsAdminJudgeCount > 0) {
        warnings.push({
            code: 'needs_admin_judge',
            message: `${needsAdminJudgeCount} battle(s) have no eligible third-party member to judge and require an admin judge.`,
        });
    }

    // Pass 4: Optional evenly spaced suggestedAt dates across Stage 1 window
    const startDate =
        options.stage1Start && Number.isFinite(options.stage1Start.getTime())
            ? new Date(options.stage1Start.getTime())
            : new Date();
    const endDate =
        options.stage1End &&
        Number.isFinite(options.stage1End.getTime()) &&
        options.stage1End.getTime() > startDate.getTime()
            ? new Date(options.stage1End.getTime())
            : new Date(startDate.getTime() + 60 * 24 * 60 * 60 * 1000);

    const spanMs = Math.max(24 * 60 * 60 * 1000, endDate.getTime() - startDate.getTime());
    const memberBusyDays = new Map<string, Set<string>>();
    const markBusy = (memberId: number, day: string) => {
        const key = String(memberId);
        let set = memberBusyDays.get(key);
        if (!set) {
            set = new Set<string>();
            memberBusyDays.set(key, set);
        }
        set.add(day);
    };
    const isBusy = (memberId: number, day: string) =>
        memberBusyDays.get(String(memberId))?.has(day) ?? false;

    const totalSlots = Math.max(1, battles.length);
    const totalDays = Math.max(1, Math.floor(spanMs / (24 * 60 * 60 * 1000)));
    const orderedForScheduling = [...battles].sort((a, b) => a.legNumber - b.legNumber);

    for (let idx = 0; idx < orderedForScheduling.length; idx++) {
        const battle = orderedForScheduling[idx];
        const baseOffsetMs =
            totalSlots === 1
                ? Math.floor(spanMs / 2)
                : Math.floor((idx / (totalSlots - 1)) * spanMs);

        let chosenDate = new Date(
            Math.min(endDate.getTime(), Math.max(startDate.getTime(), startDate.getTime() + baseOffsetMs))
        );

        // Try nudging forward up to totalDays to avoid same-day member collisions
        for (let shift = 0; shift <= Math.min(totalDays, 14); shift++) {
            const candidateMs = startDate.getTime() + baseOffsetMs + shift * 24 * 60 * 60 * 1000;
            const boundedMs = Math.min(endDate.getTime(), candidateMs);
            const candidate = new Date(boundedMs);
            const day = toDayKey(candidate);
            const conflict =
                isBusy(battle.challengerMemberId, day) ||
                isBusy(battle.hostMemberId, day) ||
                (battle.judgeMemberId !== null && isBusy(battle.judgeMemberId, day));
            if (!conflict) {
                chosenDate = candidate;
                break;
            }
        }

        const chosenDay = toDayKey(chosenDate);
        markBusy(battle.challengerMemberId, chosenDay);
        markBusy(battle.hostMemberId, chosenDay);
        if (battle.judgeMemberId !== null) markBusy(battle.judgeMemberId, chosenDay);
        battle.suggestedAt = chosenDate;
    }

    // Build summaries and shortfall warnings
    const memberSummaries: V2MemberDrawSummary[] = members.map((m) => {
        const challengerCount = outDegree.get(m.memberId) ?? 0;
        const hostCount = inDegree.get(m.memberId) ?? 0;
        const shortfall =
            Math.max(0, challengerTarget - challengerCount) +
            Math.max(0, hostTarget - hostCount);
        if (shortfall > 0 && (compatNeighbors.get(m.memberId) ?? []).length > 0) {
            warnings.push({
                code: 'shortfall',
                memberId: m.memberId,
                displayName: m.displayName,
                message: `${m.displayName} has ${challengerCount}/${challengerTarget} Challenger and ${hostCount}/${hostTarget} Host battles assigned.`,
            });
        }
        return {
            memberId: m.memberId,
            userId: m.userId,
            displayName: m.displayName,
            challengerCount,
            hostCount,
            judgeCount: judgeCount.get(m.memberId) ?? 0,
            nicheCount: memberById.get(m.memberId)?.niches.length ?? 0,
            shortfall,
        };
    });

    const subNicheMatches = battles.filter((b) => b.matchTier === 'sub_niche').length;
    const focusMatches = battles.filter((b) => b.matchTier === 'focus').length;
    const manualOverrides = battles.filter((b) => b.matchTier === 'manual_override').length;

    return {
        battles,
        memberSummaries,
        warnings,
        stats: {
            totalBattles: battles.length,
            subNicheMatches,
            focusMatches,
            manualOverrides,
        },
    };
}

/**
 * Pairs Season members for Stage 3 Open Dialogues, preferring partners who faced
 * each other least in Stage 1. When N is odd, forms exactly one trio so nobody
 * is left out.
 */
export function generateOpenDialogueGroups(
    memberIds: number[],
    stage1PairCounts: ReadonlyMap<string, number>
): number[][] {
    const unique = Array.from(new Set(memberIds.filter((id) => Number.isInteger(id) && id > 0)));
    if (unique.length < 2) return [];

    const pairWeight = (a: number, b: number) => {
        const key = a < b ? `${a}:${b}` : `${b}:${a}`;
        return stage1PairCounts.get(key) ?? 0;
    };

    const remaining = [...unique];
    const groups: number[][] = [];

    while (remaining.length >= 2) {
        if (remaining.length === 3) {
            groups.push([remaining[0], remaining[1], remaining[2]]);
            remaining.length = 0;
            break;
        }
        const a = remaining.shift()!;
        let bestIdx = 0;
        let bestScore = Number.POSITIVE_INFINITY;
        for (let i = 0; i < remaining.length; i++) {
            const score = pairWeight(a, remaining[i]);
            if (score < bestScore) {
                bestScore = score;
                bestIdx = i;
            }
        }
        const [b] = remaining.splice(bestIdx, 1);
        groups.push([a, b]);
    }

    if (remaining.length === 1 && groups.length > 0) {
        const leftover = remaining[0];
        let bestGroupIdx = 0;
        let bestAdded = Number.POSITIVE_INFINITY;
        for (let i = 0; i < groups.length; i++) {
            const added = groups[i].reduce((sum, m) => sum + pairWeight(leftover, m), 0);
            if (added < bestAdded) {
                bestAdded = added;
                bestGroupIdx = i;
            }
        }
        groups[bestGroupIdx].push(leftover);
    }

    return groups;
}
