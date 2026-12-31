import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    createOmsNotifier,
    resolveOmsBaseUrl,
    type OmsNotifiableUser,
} from './oms-notifications.js';
import type { NotificationInput } from './notifications.js';

function createTestNotifier(options?: {
    users?: OmsNotifiableUser[];
    failEmail?: boolean;
    failUserLookup?: boolean;
}) {
    const inApp: Array<{ userId: string; input: NotificationInput }> = [];
    const emailsSent: Array<{ kind: string; payload: Record<string, unknown> }> = [];

    const users: OmsNotifiableUser[] = options?.users ?? [
        {
            id: 'u1',
            name: 'Alice Dev',
            username: 'alice',
            email: 'alice@evergreeners.dev',
            emailNotifications: true,
        },
        {
            id: 'u2',
            name: 'Bob Dev',
            username: 'bob',
            email: 'bob@evergreeners.dev',
            emailNotifications: false,
        },
        {
            id: 'u3',
            name: 'Carol Judge',
            username: 'carol',
            email: 'carol@evergreeners.dev',
            emailNotifications: true,
        },
    ];

    const recordEmail = (kind: string) => async (payload: unknown) => {
        if (options?.failEmail) {
            throw new Error('Resend API outage');
        }
        emailsSent.push({ kind, payload: payload as Record<string, unknown> });
    };

    const notifier = createOmsNotifier({
        appUrl: 'https://evergreeners.dev',
        createNotification: async (userId, input) => {
            inApp.push({ userId, input });
        },
        loadUsersByIds: async (ids) => {
            if (options?.failUserLookup) {
                throw new Error('Database timeout');
            }
            return users.filter((u) => ids.includes(u.id));
        },
        emails: {
            sendSeasonDrawn: recordEmail('season_drawn'),
            sendTopicSubmitted: recordEmail('topic_submitted'),
            sendTopicReviewed: recordEmail('topic_reviewed'),
            sendBattleResult: recordEmail('battle_result'),
            sendRedemptionReviewed: recordEmail('redemption_reviewed'),
            sendMemberAdded: recordEmail('member_added'),
        },
    });

    return { notifier, inApp, emailsSent };
}

describe('OMS in-app and email notifications', () => {
    it('notifies and emails a member added to a season, with season name and niche link', async () => {
        const { notifier, inApp, emailsSent } = createTestNotifier();

        await notifier.notifyMemberAdded({
            userId: 'u2',
            seasonName: 'Season 1',
        });

        assert.equal(inApp.length, 1);
        assert.equal(inApp[0].userId, 'u2');
        assert.equal(inApp[0].input.type, 'oms');
        assert.equal(inApp[0].input.link, '/oms/niches');
        assert.match(inApp[0].input.title, /Season 1/);

        // Member-added is a transactional roster notification, so it emails
        // even when the user has not opted into general email notifications.
        assert.equal(emailsSent.length, 1);
        assert.equal(emailsSent[0].kind, 'member_added');
        assert.equal(emailsSent[0].payload.to, 'bob@evergreeners.dev');
        assert.equal(emailsSent[0].payload.seasonName, 'Season 1');
        assert.match(String(emailsSent[0].payload.nichesUrl), /\/oms\/niches$/);
    });

    it('suppresses member-added outbound email in closed testing while keeping in-app notification', async () => {
        const { notifier, inApp, emailsSent } = createTestNotifier();

        await notifier.notifyMemberAdded({
            userId: 'u1',
            seasonName: 'Season 1',
            skipEmail: true,
        });

        assert.equal(inApp.length, 1);
        assert.equal(inApp[0].userId, 'u1');
        assert.equal(emailsSent.length, 0);
    });

    it('notifies all roster members on season draw and only emails opted-in users', async () => {
        const { notifier, inApp, emailsSent } = createTestNotifier();

        await notifier.notifySeasonDrawn({
            seasonName: 'Season 1',
            pairingsCount: 25,
            memberUserIds: ['u1', 'u2', 'u1'],
        });

        assert.equal(inApp.length, 2);
        assert.deepEqual(
            inApp.map((n) => n.userId),
            ['u1', 'u2']
        );
        assert.equal(inApp[0].input.type, 'oms');
        assert.equal(inApp[0].input.link, '/oms/season');
        assert.match(inApp[0].input.message, /25 OMS battle fixtures/);

        // Only u1 opted in (emailNotifications === true).
        assert.equal(emailsSent.length, 1);
        assert.equal(emailsSent[0].kind, 'season_drawn');
        assert.equal(emailsSent[0].payload.to, 'alice@evergreeners.dev');
    });

    it('notifies assigned judges when a topic is submitted and participants when reviewed', async () => {
        const { notifier, inApp, emailsSent } = createTestNotifier();

        await notifier.notifyTopicSubmitted({
            topic: 'Should AI agents replace code review?',
            category: 'tech_innovation',
            submittedByName: 'Alice Dev',
            judgeUserIds: ['u2', 'u3'],
        });

        assert.deepEqual(
            inApp.map((n) => n.userId),
            ['u2', 'u3']
        );
        assert.match(inApp[0].input.message, /Should AI agents replace code review/);
        // Topic submissions are transactional judge assignments, so forceEmail
        // sends to every assigned judge regardless of notification preferences.
        assert.equal(emailsSent.length, 2);
        assert.deepEqual(
            emailsSent.map((email) => email.kind),
            ['topic_submitted', 'topic_submitted']
        );
        assert.deepEqual(
            emailsSent.map((email) => email.payload.to).sort(),
            ['bob@evergreeners.dev', 'carol@evergreeners.dev']
        );

        inApp.length = 0;
        emailsSent.length = 0;

        await notifier.notifyTopicReviewed({
            topic: 'Should AI agents replace code review?',
            decision: 'changes_requested',
            reviewerName: 'Carol Judge',
            participantUserIds: ['u1', 'u2'],
        });

        assert.deepEqual(
            inApp.map((n) => n.userId),
            ['u1', 'u2']
        );
        assert.match(inApp[0].input.title, /revisions requested/i);
        assert.equal(emailsSent.length, 1);
        assert.equal(emailsSent[0].kind, 'topic_reviewed');
        assert.equal(emailsSent[0].payload.decision, 'changes_requested');
    });

    it('notifies both participants with final average and feedback on battle scored and forfeit', async () => {
        const { notifier, inApp, emailsSent } = createTestNotifier();

        await notifier.notifyBattleScored({
            topic: 'Monoliths vs Microservices',
            memberAName: 'Alice Dev',
            memberBName: 'Bob Dev',
            memberAAvgScore: 88.5,
            memberBAvgScore: 81.0,
            winnerName: 'Alice Dev',
            isTie: false,
            feedbackItems: [
                { judgeName: 'Carol Judge', feedback: 'Clear architecture tradeoffs.' },
            ],
            participantUserIds: ['u1', 'u2'],
        });

        assert.equal(inApp.length, 2);
        assert.match(inApp[0].input.message, /88\.5/);
        assert.match(inApp[0].input.message, /81\.0/);
        assert.match(inApp[0].input.message, /Clear architecture tradeoffs/);
        assert.equal(emailsSent.length, 1);
        assert.equal(emailsSent[0].kind, 'battle_result');
        assert.equal(emailsSent[0].payload.outcome, 'scored');

        inApp.length = 0;
        emailsSent.length = 0;

        await notifier.notifyBattleForfeit({
            topic: 'Monoliths vs Microservices',
            memberAName: 'Alice Dev',
            memberBName: 'Bob Dev',
            winnerName: 'Alice Dev',
            forfeitedByName: 'Bob Dev',
            participantUserIds: ['u1', 'u2'],
        });

        assert.equal(inApp.length, 2);
        assert.match(inApp[0].input.message, /wins by forfeit/i);
        assert.equal(emailsSent.length, 1);
        assert.equal(emailsSent[0].payload.outcome, 'forfeit');
    });

    it('notifies requesting member on redemption approval and rejection', async () => {
        const { notifier, inApp, emailsSent } = createTestNotifier();

        await notifier.notifyRedemptionReviewed({
            userId: 'u1',
            rewardName: 'OMS Classic Hoodie',
            xpCost: 300,
            decision: 'approved',
            note: 'Ready for pickup',
        });

        assert.equal(inApp.length, 1);
        assert.equal(inApp[0].userId, 'u1');
        assert.equal(inApp[0].input.link, '/oms/rewards');
        assert.match(inApp[0].input.message, /-300 OMS XP/);
        assert.equal(emailsSent.length, 1);
        assert.equal(emailsSent[0].kind, 'redemption_reviewed');
        assert.equal(emailsSent[0].payload.decision, 'approved');
    });

    it('swallows email delivery and user lookup errors without throwing', async () => {
        const failingEmail = createTestNotifier({ failEmail: true });
        await assert.doesNotReject(async () => {
            await failingEmail.notifier.notifyRedemptionReviewed({
                userId: 'u1',
                rewardName: 'OMS Hoodie',
                xpCost: 300,
                decision: 'rejected',
            });
        });
        assert.equal(failingEmail.inApp.length, 1);
        assert.equal(failingEmail.emailsSent.length, 0);

        const failingLookup = createTestNotifier({ failUserLookup: true });
        await assert.doesNotReject(async () => {
            await failingLookup.notifier.notifySeasonDrawn({
                seasonName: 'Season 2',
                pairingsCount: 20,
                memberUserIds: ['u1'],
            });
        });
        assert.equal(failingLookup.inApp.length, 1);
    });

    it('resolves OMS URLs to oms.evergreeners.dev by default and prevents doubled /oms/oms paths', () => {
        const prev = process.env.OMS_APP_URL;
        delete process.env.OMS_APP_URL;
        try {
            const def = resolveOmsBaseUrl();
            assert.equal(`${def.baseUrl}${def.prefix}/niches`, 'https://oms.evergreeners.dev/niches');

            const doubled = resolveOmsBaseUrl('https://evergreeners.dev/oms/');
            assert.equal(`${doubled.baseUrl}${doubled.prefix}/niches`, 'https://evergreeners.dev/oms/niches');

            const mainHost = resolveOmsBaseUrl('https://evergreeners.dev');
            assert.equal(`${mainHost.baseUrl}${mainHost.prefix}/niches`, 'https://evergreeners.dev/oms/niches');
        } finally {
            if (prev === undefined) {
                delete process.env.OMS_APP_URL;
            } else {
                process.env.OMS_APP_URL = prev;
            }
        }
    });
});
