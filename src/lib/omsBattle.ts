export const OMS_SCORE_MIN = 0;
export const OMS_SCORE_MAX = 100;
export const OMS_FEEDBACK_MAX_LENGTH = 1000;

export interface JudgeScoreFormValues {
    scoreA: string;
    scoreB: string;
    feedback: string;
}

export interface JudgeScoreFormValidation {
    ok: boolean;
    value?: { memberAScore: number; memberBScore: number; feedback: string };
    error?: string;
}

function parseScoreInput(raw: string): number | null {
    const trimmed = raw.trim();
    if (!/^\d{1,3}$/.test(trimmed)) return null;
    const value = Number(trimmed);
    if (!Number.isInteger(value) || value < OMS_SCORE_MIN || value > OMS_SCORE_MAX) {
        return null;
    }
    return value;
}

export function validateJudgeScoreForm(
    values: JudgeScoreFormValues
): JudgeScoreFormValidation {
    const memberAScore = parseScoreInput(values.scoreA);
    const memberBScore = parseScoreInput(values.scoreB);

    if (memberAScore === null || memberBScore === null) {
        return {
            ok: false,
            error: `Scores must be whole numbers between ${OMS_SCORE_MIN} and ${OMS_SCORE_MAX} for both challengers.`,
        };
    }

    const feedback = values.feedback.trim();
    if (!feedback) {
        return { ok: false, error: 'Short constructive feedback is required.' };
    }
    if (feedback.length > OMS_FEEDBACK_MAX_LENGTH) {
        return {
            ok: false,
            error: `Feedback must be ${OMS_FEEDBACK_MAX_LENGTH} characters or fewer.`,
        };
    }

    return { ok: true, value: { memberAScore, memberBScore, feedback } };
}

export interface ScoreSubmitOutcome {
    finalized: boolean;
    scoresCount?: number;
    requiredScores?: number;
    memberAAvgScore?: number;
    memberBAvgScore?: number;
    winnerMemberId?: number | null;
    isTie?: boolean;
}

export interface BattleParticipantNames {
    memberAId: number;
    memberBId: number;
    memberAName: string;
    memberBName: string;
}

export function formatScoreSubmitToast(
    outcome: ScoreSubmitOutcome,
    participants: BattleParticipantNames
): string {
    if (!outcome.finalized) {
        const submitted = outcome.scoresCount ?? 1;
        const required = outcome.requiredScores ?? 2;
        return `Score saved — awaiting the other judge (${submitted}/${required} submitted)`;
    }

    const scoreLine =
        typeof outcome.memberAAvgScore === 'number' &&
        typeof outcome.memberBAvgScore === 'number'
            ? ` (${outcome.memberAAvgScore.toFixed(1)} – ${outcome.memberBAvgScore.toFixed(1)})`
            : '';

    if (
        outcome.isTie ||
        outcome.winnerMemberId === null ||
        outcome.winnerMemberId === undefined
    ) {
        return `Result finalized: Tie${scoreLine} — no win bonus`;
    }

    const winnerName =
        outcome.winnerMemberId === participants.memberAId
            ? participants.memberAName
            : participants.memberBName;
    return `Result finalized: ${winnerName} won${scoreLine}`;
}

export function getParticipantName(
    memberId: number | null | undefined,
    memberAId: number,
    memberBId: number,
    memberAName: string,
    memberBName: string
): string {
    if (memberId === memberAId) return memberAName;
    if (memberId === memberBId) return memberBName;
    return 'Unknown member';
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

const SUBMISSION_FOCUSES = new Set(['tech_innovation']);

/**
 * Intelligently recommends 'submission' for build/artifact niches (code, UI, AI,
 * security, design, writing) and 'live_session' for discussion/debate/strategy niches.
 * Participants/judges/admins can always override this choice.
 */
export function getRecommendedBattleFormat(input: {
    matchedSubNicheId?: string | null;
    matchedFocusId?: string | null;
    category?: string | null;
}): { format: 'live_session' | 'submission'; reason: string } {
    if (input.matchedSubNicheId) {
        if (SUBMISSION_SUB_NICHES.has(input.matchedSubNicheId)) {
            return { format: 'submission', reason: 'Artifact/build niche' };
        }
        return { format: 'live_session', reason: 'Discussion/strategy niche' };
    }
    if (input.matchedFocusId && SUBMISSION_FOCUSES.has(input.matchedFocusId)) {
        return { format: 'submission', reason: 'Tech & Innovation focus' };
    }
    if (input.category === 'tech_innovation') {
        return { format: 'submission', reason: 'Tech & Innovation category' };
    }
    return { format: 'live_session', reason: 'Live debate & discussion' };
}
