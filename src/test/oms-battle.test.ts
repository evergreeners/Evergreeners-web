import { describe, expect, it } from "vitest";
import {
    formatScoreSubmitToast,
    getParticipantName,
    getRecommendedBattleFormat,
    validateJudgeScoreForm,
} from "@/lib/omsBattle";

const participants = {
    memberAId: 1,
    memberBId: 2,
    memberAName: "Amina",
    memberBName: "Bola",
};

describe("validateJudgeScoreForm", () => {
    it("accepts valid whole-number scores and trims feedback", () => {
        expect(
            validateJudgeScoreForm({
                scoreA: "0",
                scoreB: "100",
                feedback: "  Challenge the idea, not the person.  ",
            })
        ).toEqual({
            ok: true,
            value: {
                memberAScore: 0,
                memberBScore: 100,
                feedback: "Challenge the idea, not the person.",
            },
        });
    });

    it("rejects empty, decimal, negative, and out-of-range scores", () => {
        const invalidForms = [
            { scoreA: "", scoreB: "50", feedback: "Good" },
            { scoreA: "50", scoreB: "", feedback: "Good" },
            { scoreA: "50.5", scoreB: "50", feedback: "Good" },
            { scoreA: "-1", scoreB: "50", feedback: "Good" },
            { scoreA: "101", scoreB: "50", feedback: "Good" },
            { scoreA: "abc", scoreB: "50", feedback: "Good" },
        ];

        for (const form of invalidForms) {
            const result = validateJudgeScoreForm(form);
            expect(result.ok).toBe(false);
        }
    });

    it("requires non-empty feedback", () => {
        expect(
            validateJudgeScoreForm({ scoreA: "80", scoreB: "80", feedback: "   " })
        ).toEqual({
            ok: false,
            error: "Short constructive feedback is required.",
        });
    });
});

describe("formatScoreSubmitToast", () => {
    it("reports when waiting for the second judge", () => {
        expect(
            formatScoreSubmitToast(
                { finalized: false, scoresCount: 1, requiredScores: 2 },
                participants
            )
        ).toBe("Score saved — awaiting the other judge (1/2 submitted)");
    });

    it("names the winner once both judges have submitted", () => {
        expect(
            formatScoreSubmitToast(
                {
                    finalized: true,
                    memberAAvgScore: 85,
                    memberBAvgScore: 65,
                    winnerMemberId: 1,
                    isTie: false,
                },
                participants
            )
        ).toBe("Result finalized: Amina won (85.0 – 65.0)");
    });

    it("explains that a tie grants no win bonus", () => {
        expect(
            formatScoreSubmitToast(
                {
                    finalized: true,
                    memberAAvgScore: 85,
                    memberBAvgScore: 85,
                    winnerMemberId: null,
                    isTie: true,
                },
                participants
            )
        ).toBe("Result finalized: Tie (85.0 – 85.0) — no win bonus");
    });
});

describe("getParticipantName", () => {
    it("resolves either participant", () => {
        expect(getParticipantName(1, 1, 2, "Amina", "Bola")).toBe("Amina");
        expect(getParticipantName(2, 1, 2, "Amina", "Bola")).toBe("Bola");
        expect(getParticipantName(null, 1, 2, "Amina", "Bola")).toBe("Unknown member");
    });
});

describe("getRecommendedBattleFormat", () => {
    it("recommends submission for artifact/build sub-niches", () => {
        expect(
            getRecommendedBattleFormat({ matchedSubNicheId: "backend_systems" }).format
        ).toBe("submission");
        expect(
            getRecommendedBattleFormat({ matchedSubNicheId: "design_visual_arts" }).format
        ).toBe("submission");
        expect(
            getRecommendedBattleFormat({ matchedSubNicheId: "writing_storytelling" }).format
        ).toBe("submission");
    });

    it("recommends live_session for discussion/strategy sub-niches", () => {
        expect(
            getRecommendedBattleFormat({ matchedSubNicheId: "startup_strategy" }).format
        ).toBe("live_session");
        expect(
            getRecommendedBattleFormat({ matchedSubNicheId: "public_speaking" }).format
        ).toBe("live_session");
    });

    it("falls back to focus or category when sub-niche is absent", () => {
        expect(
            getRecommendedBattleFormat({ matchedFocusId: "tech_innovation" }).format
        ).toBe("submission");
        expect(
            getRecommendedBattleFormat({ category: "business_entrepreneurship" }).format
        ).toBe("live_session");
    });
});
