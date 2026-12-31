import { OMS_CATEGORIES } from './oms-draw.js';
import type {
    OmsBattleResultEmailOptions,
    OmsJudgeBattleLinkEmailOptions,
    OmsJudgeBattleScheduledEmailOptions,
    OmsJudgeBattleSubmissionEmailOptions,
    OmsMemberAddedEmailOptions,
    OmsRedemptionReviewedEmailOptions,
    OmsSeasonDrawnEmailOptions,
    OmsTopicReviewedEmailOptions,
    OmsTopicSubmittedEmailOptions,
} from './email.js';
import type { NotificationInput } from './notifications.js';

export interface OmsNotifiableUser {
    id: string;
    name: string | null;
    username?: string | null;
    email: string | null;
    emailNotifications: boolean | null;
}

export interface OmsEmailSenders {
    sendSeasonDrawn: (opts: OmsSeasonDrawnEmailOptions) => Promise<unknown>;
    sendTopicSubmitted: (opts: OmsTopicSubmittedEmailOptions) => Promise<unknown>;
    sendTopicReviewed: (opts: OmsTopicReviewedEmailOptions) => Promise<unknown>;
    sendBattleResult: (opts: OmsBattleResultEmailOptions) => Promise<unknown>;
    sendRedemptionReviewed: (opts: OmsRedemptionReviewedEmailOptions) => Promise<unknown>;
    sendJudgeBattleScheduled?: (opts: OmsJudgeBattleScheduledEmailOptions) => Promise<unknown>;
    sendJudgeBattleLink?: (opts: OmsJudgeBattleLinkEmailOptions) => Promise<unknown>;
    sendJudgeBattleSubmission?: (opts: OmsJudgeBattleSubmissionEmailOptions) => Promise<unknown>;
    sendMemberAdded?: (opts: OmsMemberAddedEmailOptions) => Promise<unknown>;
}

export interface OmsNotificationDeps {
    createNotification: (userId: string, input: NotificationInput) => Promise<void>;
    loadUsersByIds: (userIds: string[]) => Promise<OmsNotifiableUser[]>;
    emails: OmsEmailSenders;
    appUrl?: string;
}

function uniqueIds(userIds: string[]): string[] {
    return Array.from(new Set(userIds.filter((id) => typeof id === 'string' && id.trim().length > 0)));
}

function resolveCategoryLabel(categoryId: string): string {
    return OMS_CATEGORIES.find((cat) => cat.id === categoryId)?.label ?? categoryId;
}

function truncateText(text: string, maxLength: number): string {
    const trimmed = text.trim();
    if (trimmed.length <= maxLength) return trimmed;
    return `${trimmed.slice(0, maxLength - 1).trimEnd()}…`;
}

function hasValidEmail(user: OmsNotifiableUser): user is OmsNotifiableUser & { email: string } {
    return typeof user.email === 'string' && user.email.trim().length > 0;
}

function shouldEmailUser(user: OmsNotifiableUser): user is OmsNotifiableUser & { email: string } {
    return hasValidEmail(user) && user.emailNotifications === true;
}

export function resolveOmsBaseUrl(explicitUrl?: string): { baseUrl: string; prefix: string } {
    const baseUrl = (explicitUrl || process.env.OMS_APP_URL || 'https://oms.evergreeners.dev').replace(/\/+$/, '');
    const prefix = baseUrl.includes('oms.') || baseUrl.endsWith('/oms') ? '' : '/oms';
    return { baseUrl, prefix };
}

export function createOmsNotifier(deps: OmsNotificationDeps) {
    const { baseUrl, prefix } = resolveOmsBaseUrl(deps.appUrl);
    const seasonUrl = `${baseUrl}${prefix}/season`;
    const nichesUrl = `${baseUrl}${prefix}/niches`;
    const rewardsUrl = `${baseUrl}${prefix}/rewards`;

    async function fanOutInApp(userIds: string[], input: NotificationInput): Promise<void> {
        const recipients = uniqueIds(userIds);
        if (recipients.length === 0) return;

        await Promise.allSettled(
            recipients.map(async (userId) => {
                try {
                    await deps.createNotification(userId, input);
                } catch (err) {
                    console.error(`Failed to create OMS notification for ${userId}:`, err);
                }
            })
        );
    }

    async function fanOutEmails(
        userIds: string[],
        sendForUser: (user: OmsNotifiableUser & { email: string }) => Promise<unknown>,
        options?: { forceEmail?: boolean; skipEmail?: boolean }
    ): Promise<void> {
        if (options?.skipEmail) return;
        const recipients = uniqueIds(userIds);
        if (recipients.length === 0) return;

        let users: OmsNotifiableUser[];
        try {
            users = await deps.loadUsersByIds(recipients);
        } catch (err) {
            console.error('Failed to load users for OMS email notification:', err);
            return;
        }

        const optedIn = options?.forceEmail
            ? users.filter(hasValidEmail)
            : users.filter(shouldEmailUser);
        if (optedIn.length === 0) return;

        await Promise.allSettled(
            optedIn.map(async (user) => {
                try {
                    await sendForUser(user);
                } catch (err) {
                    console.error(`OMS email delivery failed for ${user.id}:`, err);
                }
            })
        );
    }

    return {
        async notifyMemberAdded(params: {
            userId: string;
            seasonName: string;
            skipEmail?: boolean;
        }): Promise<void> {
            await fanOutInApp([params.userId], {
                type: 'oms',
                title: `You've been added to ${params.seasonName}`,
                message: `You are on the ${params.seasonName} roster. Pick your Focus & Sub-Niche priorities so the season draw can match your battles.`,
                link: '/oms/niches',
            });

            if (deps.emails.sendMemberAdded) {
                await fanOutEmails(
                    [params.userId],
                    (user) =>
                        deps.emails.sendMemberAdded!({
                            to: user.email,
                            name: user.name || user.username || 'there',
                            seasonName: params.seasonName,
                            seasonUrl,
                            nichesUrl,
                        }),
                    { forceEmail: true, skipEmail: params.skipEmail }
                );
            }
        },

        async notifySeasonDrawn(params: {
            seasonName: string;
            pairingsCount: number;
            memberUserIds: string[];
            skipEmail?: boolean;
        }): Promise<void> {
            await fanOutInApp(params.memberUserIds, {
                type: 'oms',
                title: `${params.seasonName} fixtures are live!`,
                message: `The roster is locked and ${params.pairingsCount} OMS battle fixtures are ready. Check your matchups and judging assignments.`,
                link: '/oms/season',
            });

            await fanOutEmails(
                params.memberUserIds,
                (user) =>
                    deps.emails.sendSeasonDrawn({
                        to: user.email,
                        name: user.name || user.username || 'there',
                        seasonName: params.seasonName,
                        pairingsCount: params.pairingsCount,
                        seasonUrl,
                    }),
                { skipEmail: params.skipEmail }
            );
        },

        async notifyTopicSubmitted(params: {
            topic: string;
            category: string;
            submittedByName: string;
            judgeUserIds: string[];
            skipEmail?: boolean;
        }): Promise<void> {
            const categoryLabel = resolveCategoryLabel(params.category);
            await fanOutInApp(params.judgeUserIds, {
                type: 'oms',
                title: 'OMS topic ready for judge review',
                message: `${params.submittedByName} submitted "${truncateText(params.topic, 100)}" (${categoryLabel}) for your review.`,
                link: '/oms/season',
            });

            await fanOutEmails(
                params.judgeUserIds,
                (user) =>
                    deps.emails.sendTopicSubmitted({
                        to: user.email,
                        name: user.name || user.username || 'there',
                        topic: params.topic,
                        categoryLabel,
                        submittedBy: params.submittedByName,
                        seasonUrl,
                    }),
                { forceEmail: true, skipEmail: params.skipEmail }
            );
        },

        async notifyTopicReviewed(params: {
            topic: string;
            decision: 'approved' | 'changes_requested';
            reviewerName: string;
            participantUserIds: string[];
            skipEmail?: boolean;
        }): Promise<void> {
            const approved = params.decision === 'approved';
            await fanOutInApp(params.participantUserIds, {
                type: 'oms',
                title: approved ? 'OMS battle topic approved' : 'OMS topic revisions requested',
                message: approved
                    ? `${params.reviewerName} approved "${truncateText(params.topic, 100)}". You're cleared to battle.`
                    : `${params.reviewerName} requested revisions on "${truncateText(params.topic, 100)}". Please update and resubmit.`,
                link: '/oms/season',
            });

            await fanOutEmails(
                params.participantUserIds,
                (user) =>
                    deps.emails.sendTopicReviewed({
                        to: user.email,
                        name: user.name || user.username || 'there',
                        topic: params.topic,
                        decision: params.decision,
                        reviewerName: params.reviewerName,
                        seasonUrl,
                    }),
                { skipEmail: params.skipEmail }
            );
        },

        async notifyBattleScored(params: {
            topic?: string | null;
            memberAName: string;
            memberBName: string;
            memberAAvgScore: number;
            memberBAvgScore: number;
            winnerName: string | null;
            isTie: boolean;
            feedbackItems: Array<{ judgeName: string; feedback: string }>;
            participantUserIds: string[];
            skipEmail?: boolean;
        }): Promise<void> {
            const scoreLine = `${params.memberAName} ${params.memberAAvgScore.toFixed(1)} vs ${params.memberBName} ${params.memberBAvgScore.toFixed(1)}`;
            const verdict = params.isTie
                ? 'Result: Tie.'
                : params.winnerName
                ? `Winner: ${params.winnerName}.`
                : 'Final scores recorded.';
            const feedbackSummary =
                params.feedbackItems.length > 0
                    ? ` Feedback: ${params.feedbackItems
                          .map((f) => `${f.judgeName}: "${truncateText(f.feedback, 90)}"`)
                          .join(' | ')}`
                    : '';

            await fanOutInApp(params.participantUserIds, {
                type: 'oms',
                title: 'OMS battle scored',
                message: `${scoreLine}. ${verdict}${feedbackSummary}`,
                link: '/oms/season',
            });

            await fanOutEmails(
                params.participantUserIds,
                (user) =>
                    deps.emails.sendBattleResult({
                        to: user.email,
                        name: user.name || user.username || 'there',
                        topic: params.topic,
                        outcome: 'scored',
                        memberAName: params.memberAName,
                        memberBName: params.memberBName,
                        memberAAvgScore: params.memberAAvgScore,
                        memberBAvgScore: params.memberBAvgScore,
                        winnerName: params.winnerName,
                        isTie: params.isTie,
                        feedbackItems: params.feedbackItems,
                        seasonUrl,
                    }),
                { skipEmail: params.skipEmail }
            );
        },

        async notifyBattleForfeit(params: {
            topic?: string | null;
            memberAName: string;
            memberBName: string;
            winnerName: string | null;
            forfeitedByName: string | null;
            participantUserIds: string[];
            skipEmail?: boolean;
        }): Promise<void> {
            const message =
                params.winnerName && params.forfeitedByName
                    ? `${params.forfeitedByName} forfeited the OMS battle. ${params.winnerName} wins by forfeit.`
                    : `Your OMS battle (${params.memberAName} vs ${params.memberBName}) was recorded as a forfeit.`;

            await fanOutInApp(params.participantUserIds, {
                type: 'oms',
                title: 'OMS battle result: Forfeit',
                message,
                link: '/oms/season',
            });

            await fanOutEmails(
                params.participantUserIds,
                (user) =>
                    deps.emails.sendBattleResult({
                        to: user.email,
                        name: user.name || user.username || 'there',
                        topic: params.topic,
                        outcome: 'forfeit',
                        memberAName: params.memberAName,
                        memberBName: params.memberBName,
                        winnerName: params.winnerName,
                        forfeitedByName: params.forfeitedByName,
                        seasonUrl,
                    }),
                { skipEmail: params.skipEmail }
            );
        },

        async notifyRedemptionReviewed(params: {
            userId: string;
            rewardName: string;
            xpCost: number;
            decision: 'approved' | 'rejected';
            note?: string | null;
        }): Promise<void> {
            const approved = params.decision === 'approved';
            const noteSuffix = params.note ? ` Note: ${truncateText(params.note, 120)}` : '';
            await fanOutInApp([params.userId], {
                type: 'oms',
                title: approved ? 'OMS reward redemption approved' : 'OMS reward redemption rejected',
                message: approved
                    ? `Your request for "${params.rewardName}" was approved (-${params.xpCost} OMS XP).${noteSuffix}`
                    : `Your request for "${params.rewardName}" was rejected. Your OMS XP balance was not deducted.${noteSuffix}`,
                link: '/oms/rewards',
            });

            await fanOutEmails([params.userId], (user) =>
                deps.emails.sendRedemptionReviewed({
                    to: user.email,
                    name: user.name || user.username || 'there',
                    rewardName: params.rewardName,
                    xpCost: params.xpCost,
                    decision: params.decision,
                    note: params.note,
                    rewardsUrl,
                })
            );
        },

        async notifyJudgeBattleScheduled(params: {
            judgeUserId: string;
            challengerName: string;
            hostName: string;
            topic?: string | null;
            nicheLabel?: string | null;
            scheduledAtLabel: string;
            skipEmail?: boolean;
        }): Promise<void> {
            await fanOutInApp([params.judgeUserId], {
                type: 'oms',
                title: 'Confidential: Battle scheduled for your judging',
                message: `${params.challengerName} vs ${params.hostName} is set for ${params.scheduledAtLabel}. Keep your role anonymous.`,
                link: '/oms/season',
            });

            if (deps.emails.sendJudgeBattleScheduled) {
                await fanOutEmails(
                    [params.judgeUserId],
                    (user) =>
                        deps.emails.sendJudgeBattleScheduled!({
                            to: user.email,
                            name: user.name || user.username || 'there',
                            challengerName: params.challengerName,
                            hostName: params.hostName,
                            topic: params.topic,
                            nicheLabel: params.nicheLabel,
                            scheduledAtLabel: params.scheduledAtLabel,
                            seasonUrl,
                        }),
                    { forceEmail: true, skipEmail: params.skipEmail }
                );
            }
        },

        async notifyJudgeBattleLinkPosted(params: {
            judgeUserId: string;
            challengerName: string;
            hostName: string;
            topic?: string | null;
            sessionUrl: string;
            skipEmail?: boolean;
        }): Promise<void> {
            await fanOutInApp([params.judgeUserId], {
                type: 'oms',
                title: 'Confidential: Live battle link posted',
                message: `${params.challengerName} vs ${params.hostName} posted their battle link. Join live or watch the recording anonymously.`,
                link: '/oms/season',
            });

            if (deps.emails.sendJudgeBattleLink) {
                await fanOutEmails(
                    [params.judgeUserId],
                    (user) =>
                        deps.emails.sendJudgeBattleLink!({
                            to: user.email,
                            name: user.name || user.username || 'there',
                            challengerName: params.challengerName,
                            hostName: params.hostName,
                            topic: params.topic,
                            sessionUrl: params.sessionUrl,
                            seasonUrl,
                        }),
                    { forceEmail: true, skipEmail: params.skipEmail }
                );
            }
        },

        async notifyJudgeBattleSubmission(params: {
            judgeUserId: string;
            challengerName: string;
            hostName: string;
            submittedByName: string;
            submittedSide: 'challenger' | 'host';
            topic?: string | null;
            submissionUrl: string;
            note?: string | null;
            bothSubmitted: boolean;
            skipEmail?: boolean;
        }): Promise<void> {
            const sideLabel = params.submittedSide === 'challenger' ? 'Challenger' : 'Host';
            await fanOutInApp([params.judgeUserId], {
                type: 'oms',
                title: params.bothSubmitted
                    ? 'Confidential: Both battle submissions ready'
                    : 'Confidential: Battle submission posted',
                message: params.bothSubmitted
                    ? `${params.submittedByName} (${sideLabel}) posted their entry for ${params.challengerName} vs ${params.hostName}. Both entries are in—review and score anonymously.`
                    : `${params.submittedByName} (${sideLabel}) posted their submission for ${params.challengerName} vs ${params.hostName}. Keep your role anonymous.`,
                link: '/oms/season',
            });

            if (deps.emails.sendJudgeBattleSubmission) {
                await fanOutEmails(
                    [params.judgeUserId],
                    (user) =>
                        deps.emails.sendJudgeBattleSubmission!({
                            to: user.email,
                            name: user.name || user.username || 'there',
                            challengerName: params.challengerName,
                            hostName: params.hostName,
                            submittedByName: params.submittedByName,
                            submittedSide: params.submittedSide,
                            topic: params.topic,
                            submissionUrl: params.submissionUrl,
                            note: params.note,
                            bothSubmitted: params.bothSubmitted,
                            seasonUrl,
                        }),
                    { forceEmail: true, skipEmail: params.skipEmail }
                );
            }
        },
    };
}

export type OmsNotifier = ReturnType<typeof createOmsNotifier>;
