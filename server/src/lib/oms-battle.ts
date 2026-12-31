export const OMS_SCORE_MIN = 0;
export const OMS_SCORE_MAX = 100;
export const OMS_FEEDBACK_MAX_LENGTH = 1000;
export const OMS_REQUIRED_JUDGE_SCORES = 2;

export interface JudgeScoreSubmission {
    memberAScore: number;
    memberBScore: number;
    feedback: string;
}

export interface RawJudgeScoreInput {
    memberAScore?: unknown;
    memberBScore?: unknown;
    scoreA?: unknown;
    scoreB?: unknown;
    feedback?: unknown;
}

export interface JudgeScoreLike {
    memberAScore: number;
    memberBScore: number;
}

export interface FinalBattleResult {
    memberAAvgScore: number;
    memberBAvgScore: number;
    winnerMemberId: number | null;
    isTie: boolean;
    scoresCount: number;
}

function parseScore(raw: unknown): number | null {
    if (typeof raw === 'number') {
        return Number.isInteger(raw) ? raw : null;
    }
    if (typeof raw === 'string' && raw.trim() !== '') {
        const value = Number(raw.trim());
        return Number.isInteger(value) ? value : null;
    }
    return null;
}

/**
 * Validates a judge's score submission. Accepts both the canonical
 * `memberAScore`/`memberBScore` fields and the legacy `scoreA`/`scoreB` fields.
 */
export function parseJudgeScoreSubmission(
    input: RawJudgeScoreInput
): { ok: true; value: JudgeScoreSubmission } | { ok: false; error: string } {
    const memberAScore = parseScore(input.memberAScore ?? input.scoreA);
    const memberBScore = parseScore(input.memberBScore ?? input.scoreB);

    if (
        memberAScore === null ||
        memberBScore === null ||
        memberAScore < OMS_SCORE_MIN ||
        memberAScore > OMS_SCORE_MAX ||
        memberBScore < OMS_SCORE_MIN ||
        memberBScore > OMS_SCORE_MAX
    ) {
        return {
            ok: false,
            error: 'Scores must be whole numbers between 0 and 100 for both challengers.',
        };
    }

    const feedback = typeof input.feedback === 'string' ? input.feedback.trim() : '';
    if (!feedback) {
        return { ok: false, error: 'Short feedback is required.' };
    }
    if (feedback.length > OMS_FEEDBACK_MAX_LENGTH) {
        return {
            ok: false,
            error: `Feedback must be ${OMS_FEEDBACK_MAX_LENGTH} characters or fewer.`,
        };
    }

    return { ok: true, value: { memberAScore, memberBScore, feedback } };
}

/**
 * Returns the finalized result once all required judge scores (2) exist.
 * Ties keep `winnerMemberId` as null so no win bonus is awarded.
 */
export function computeFinalBattleResult(
    scores: JudgeScoreLike[],
    memberAId: number,
    memberBId: number,
    requiredScores: number = OMS_REQUIRED_JUDGE_SCORES
): FinalBattleResult | null {
    if (requiredScores <= 0 || scores.length < requiredScores) {
        return null;
    }

    const memberAAvgScore =
        scores.reduce((sum, score) => sum + score.memberAScore, 0) / scores.length;
    const memberBAvgScore =
        scores.reduce((sum, score) => sum + score.memberBScore, 0) / scores.length;

    let winnerMemberId: number | null = null;
    if (memberAAvgScore > memberBAvgScore) {
        winnerMemberId = memberAId;
    } else if (memberBAvgScore > memberAAvgScore) {
        winnerMemberId = memberBId;
    }

    return {
        memberAAvgScore,
        memberBAvgScore,
        winnerMemberId,
        isTie: winnerMemberId === null,
        scoresCount: scores.length,
    };
}

export function isBattleParticipant(
    memberId: number,
    memberAId: number,
    memberBId: number
): boolean {
    return memberId === memberAId || memberId === memberBId;
}

/**
 * Enforces the draw invariant: exactly two distinct judges, neither of whom
 * is a participant in the battle.
 */
export function isValidJudgePairForBattle(
    judgeMemberIds: number[],
    memberAId: number,
    memberBId: number
): boolean {
    if (judgeMemberIds.length !== OMS_REQUIRED_JUDGE_SCORES) {
        return false;
    }
    const [first, second] = judgeMemberIds;
    if (first === second) {
        return false;
    }
    return (
        !isBattleParticipant(first, memberAId, memberBId) &&
        !isBattleParticipant(second, memberAId, memberBId)
    );
}

export function getBattleScoringStateError(status: string): string | null {
    if (status === 'forfeit') {
        return 'Cannot score a forfeited battle.';
    }
    if (status === 'completed') {
        return 'Battle result is already finalized.';
    }
    return null;
}

export function getBattleForfeitStateError(status: string): string | null {
    if (status === 'completed' || status === 'forfeit') {
        return 'Battle is already finished.';
    }
    return null;
}

export function resolveForfeitOutcome(
    memberAId: number,
    memberBId: number,
    forfeitMemberId: unknown
):
    | { ok: true; forfeitedByMemberId: number; winnerMemberId: number }
    | { ok: false; error: string } {
    const forfeitedByMemberId =
        typeof forfeitMemberId === 'number'
            ? forfeitMemberId
            : typeof forfeitMemberId === 'string' && forfeitMemberId.trim() !== ''
            ? Number(forfeitMemberId)
            : NaN;

    if (!Number.isInteger(forfeitedByMemberId)) {
        return {
            ok: false,
            error: 'forfeitMemberId must be one of the battle participants.',
        };
    }

    if (forfeitedByMemberId === memberAId) {
        return { ok: true, forfeitedByMemberId, winnerMemberId: memberBId };
    }
    if (forfeitedByMemberId === memberBId) {
        return { ok: true, forfeitedByMemberId, winnerMemberId: memberAId };
    }

    return {
        ok: false,
        error: 'forfeitMemberId must be one of the battle participants.',
    };
}

const SUBMISSION_SUB_NICHES = new Set([
    'backend_systems',
    'frontend_ui',
    'mobile',
    'ai_data',
    'devops_cloud',
    'security',
    'design_visual_arts',
    'writing_storytelling',
]);

export function getRecommendedBattleFormat(input: {
    matchedSubNicheId?: string | null;
    matchedFocusId?: string | null;
    category?: string | null;
}): 'live_session' | 'submission' {
    if (input.matchedSubNicheId) {
        return SUBMISSION_SUB_NICHES.has(input.matchedSubNicheId) ? 'submission' : 'live_session';
    }
    if (input.matchedFocusId === 'tech_innovation' || input.category === 'tech_innovation') {
        return 'submission';
    }
    return 'live_session';
}
