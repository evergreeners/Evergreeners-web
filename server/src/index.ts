import './env.js'; // Trigger restart
import fastify, { FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import helmet from '@fastify/helmet';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import { randomUUID } from 'crypto';
import { Octokit } from 'octokit';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs/promises';
import { existsSync } from 'fs';
import { auth } from './auth.js';
import { toNodeHandler } from 'better-auth/node';
import { createClient } from '@supabase/supabase-js';

import { db } from './db/index.js';
import * as schema from './db/schema.js';
import { eq, and, desc, gt, sql, ne, isNotNull, isNull, inArray } from 'drizzle-orm';
import { getGithubContributions, checkQuestProgress } from './lib/github.js';
import {
    registerRawJsonBodyParser,
    verifyGitHubWebhookSignature,
    type RawBodyRequest,
} from './lib/github-webhook.js';
import { validateGitHubProxyRequest } from './lib/github-proxy.js';
import { setupCronJobs } from './cron.js';
import { updateUserGoals, notifyGoalCompletion } from './lib/goals.js';
import { sendWelcomeEmail, sendAcademyWaitlistConfirmationEmail, sendAcademyGraduationEmail, sendQuestCompletedEmail, sendQuestSolvedEmail, sendAccountRestoredEmail } from './lib/email.js';
import { enforceBackdatingPolicyForUser } from './lib/backdating-enforcement.js';
import { getVapidPublicKey, createNotification } from './lib/notifications.js';
import { getOrGenerateEyeInsight } from './lib/eye.js';
import { buildEyeSuggestionsGraphQLQuery } from './lib/eye-graphql.js';
import { checkAndAwardBadges, type UserStats } from './badges/award-badges.js';
import { reviewPullRequest } from './lib/academy-review.js';
import { BADGES, getBadgeById } from './badges/badge-definitions.js';
import { wrappedRoutes } from './routes/wrapped.js';
import { omsRoutes } from './routes/oms.js';
import { getSessionFromRequest, requireAdmin } from './lib/session.js';
import {
    QUEST_POINTS_BY_DIFFICULTY,
    validateGithubRepoUrl,
    validateHttpUrl,
} from './lib/url-validation.js';
import { buildAllowedOrigins, isOriginAllowed as checkOriginAllowed } from './lib/cors-origins.js';
import {
    MAX_COMMUNITY_UPLOAD_BYTES,
    validateCommunityImageUpload,
} from './lib/upload-validation.js';
import {
    buildTrustedHostAllowlist,
    resolveTrustedHost,
} from './lib/request-security.js';
import {
    getOrgMembershipStatus,
    inviteUserToOrg,
    ensureOrgMembership,
    inviteAllExistingUsers,
    getCommunityOrg,
    checkIsPublicMember,
    publicizeMembership,
    attemptAutoAccept,
    clearMembershipCache,
    ensureOrgWebhook,
} from './lib/org-invite.js';

// getSessionFromRequest is imported from ./lib/session.js


const server = fastify({
    logger: {
        redact: [
            'req.headers.authorization',
            'req.headers.cookie',
            'res.headers["set-cookie"]',
        ],
    },
    trustProxy: true,
    bodyLimit: 5 * 1024 * 1024 // 5MB limit for Base64 image uploads
});

const getBaseURL = (url: string | undefined) => {
    if (!url) return undefined;
    if (url.startsWith("http://") || url.startsWith("https://")) return url;
    if (url.includes("localhost") || url.includes("127.0.0.1")) return `http://${url}`;
    return `https://${url}`;
};

const finalBaseURL = getBaseURL(process.env.BETTER_AUTH_URL);
const allowedOrigins = buildAllowedOrigins({
    finalBaseURL,
    allowedOriginsEnv: process.env.ALLOWED_ORIGINS,
});

const trustedHosts = buildTrustedHostAllowlist(allowedOrigins);

const isOriginAllowed = (origin?: string) => checkOriginAllowed(origin, allowedOrigins);

server.register(cors, {
    origin: allowedOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Cookie"],
});

server.register(rateLimit, {
    global: true,
    max: 120,
    timeWindow: '1 minute',
    cache: 10_000,
    allowList: (req) => req.method === 'OPTIONS' || req.url === '/api/health',
});

server.register(helmet, {
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", "'unsafe-inline'"],
            styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
            fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
            imgSrc: ["'self'", "data:", "blob:", "https:"],
            frameAncestors: ["'none'"],
            objectSrc: ["'none'"],
            baseUri: ["'self'"],
        },
    },
    frameguard: { action: 'deny' },
    noSniff: true,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hsts: {
        maxAge: 63072000,
        includeSubDomains: true,
        preload: true,
    },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
});

// ─── Academy launch gate ─────────────────────────────────────────────────────
const ACADEMY_LAUNCH_DATE = process.env.ACADEMY_LAUNCH_DATE || '2026-08-31T00:00:00Z';
const ACADEMY_LAUNCH_DATE_LABEL = new Date(ACADEMY_LAUNCH_DATE).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
});
const isAcademyOpen = () => Date.now() >= +new Date(ACADEMY_LAUNCH_DATE);

// Normalize forwarded host strictly against an explicit allowlist so Better Auth
// sees the trusted public host (e.g. evergreeners.dev) behind reverse proxies
// without allowing arbitrary Host / x-forwarded-host spoofing.
server.addHook('onRequest', async (req) => {
    const trustedForwardedHost = resolveTrustedHost(req.headers['x-forwarded-host'], trustedHosts);
    if (trustedForwardedHost) {
        req.headers.host = trustedForwardedHost;
        req.raw.headers.host = trustedForwardedHost;
        req.headers['x-forwarded-host'] = trustedForwardedHost;
        req.raw.headers['x-forwarded-host'] = trustedForwardedHost;
    } else if (req.headers['x-forwarded-host']) {
        // Drop untrusted/spoofed x-forwarded-host headers before downstream auth handlers read them
        delete req.headers['x-forwarded-host'];
        delete req.raw.headers['x-forwarded-host'];
    }
});

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

server.register(multipart, {
    limits: {
        fileSize: MAX_COMMUNITY_UPLOAD_BYTES,
        files: 1,
    },
});
server.register(fastifyStatic, {
    root: path.join(__dirname, '../public'),
    prefix: '/public/', // optional: default '/'
    setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
    },
});

// Serve the LearnGitBranching study app so Academy lessons can embed it.
// Point LGB_FRONTEND_PATH at the repo root (contains index.html + build/ + assets/).
const lgbFrontendPath = process.env.LGB_FRONTEND_PATH || path.resolve(__dirname, '../../../learnGitBranching');
if (existsSync(lgbFrontendPath)) {
    server.register(fastifyStatic, {
        root: lgbFrontendPath,
        prefix: '/learn-git-branching/',
        decorateReply: false,
    });
    console.log(`Serving LearnGitBranching at /learn-git-branching from ${lgbFrontendPath}`);
} else {
    const handleLgbRedirect = async (req: any, reply: any) => {
        const level = (req.query as any)?.level || '';
        const targetUrl = level 
            ? `https://learngitbranching.js.org/?NODEMO&level=${encodeURIComponent(level)}`
            : `https://learngitbranching.js.org/?NODEMO`;
        return reply.redirect(targetUrl, 302);
    };
    server.get('/learn-git-branching*', handleLgbRedirect);
    server.get('/api/learn-git-branching*', handleLgbRedirect);
    console.warn(`LearnGitBranching frontend not found at ${lgbFrontendPath}; proxying /learn-git-branching requests to https://learngitbranching.js.org.`);
}

// GitHub OAuth is handled by better-auth in separate adapter

// Health check to verify Vercel -> Heroku proxying
server.get('/api/health', async (req, reply) => {
    return { 
        status: 'ok', 
        github_ci_cd: 'verified_successfully',
        host: req.headers.host,
        forwardedHost: req.headers['x-forwarded-host'],
        url: req.url
    };
});

// Auth Routes Scope (No Body Parsing for better-auth)
// Auth Routes Scope (No Body Parsing for better-auth)
server.register(async (instance) => {
    // Prevent Fastify from parsing the body so better-auth can handle the raw stream
    instance.removeContentTypeParser('application/json');
    instance.addContentTypeParser('application/json', (req, payload, done) => {
        done(null);
    });


    instance.get(
        '/api/auth/callback/github',
        { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
        async (req, reply) => {
        // Pass to better-auth manually
        return await toNodeHandler(auth)(req.raw, reply.raw);
    });

    instance.all(
        '/api/auth/*',
        { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } },
        async (req, reply) => {
        const requestOrigin = req.headers.origin;

        // Always set CORS headers for preflight and actual requests
        reply.raw.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
        reply.raw.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, Cookie");

        // Set origin header only if explicitly allowed (never fall back to '*')
        if (requestOrigin && isOriginAllowed(requestOrigin)) {
            reply.raw.setHeader("Access-Control-Allow-Origin", requestOrigin);
            reply.raw.setHeader("Access-Control-Allow-Credentials", "true");
            reply.raw.setHeader("Vary", "Origin");
        }

        // Handle preflight request
        if (req.method === 'OPTIONS') {
            return reply.status(204).send();
        }

        return toNodeHandler(auth)(req.raw, reply.raw);
    });
});

// API Routes Scope (Standard JSON Parsing)
server.register(async (instance) => {
    // GitHub Webhook Endpoint for real-time updates (commits, org membership, academy events)
    // Registered in a scoped plugin so raw body bytes are captured for HMAC-SHA256 verification.
    instance.register(async (webhookInstance) => {
        registerRawJsonBodyParser(webhookInstance);

        webhookInstance.post('/api/webhooks/github', async (req, reply) => {
            const webhookSecret = process.env.GITHUB_WEBHOOK_SECRET?.trim();
            if (!webhookSecret) {
                console.error('[GitHub Webhook] GITHUB_WEBHOOK_SECRET is not configured; rejecting request.');
                return reply.status(503).send({ message: 'Webhook verification not configured' });
            }

            const rawBody = (req as RawBodyRequest).rawBody;
            const signature = req.headers['x-hub-signature-256'];
            if (!verifyGitHubWebhookSignature(rawBody, signature, webhookSecret)) {
                return reply.status(401).send({ message: 'Invalid webhook signature' });
            }

            const event = (req.headers['x-github-event'] as string) || 'push';
            const payload = req.body as any;

            // 1. Handle GitHub ping event
            if (event === 'ping') {
                return reply.status(200).send({ message: "pong", zen: payload?.zen });
            }

        // 2. Handle organization and membership events (e.g. user accepts invitation)
        if (event === 'organization' || event === 'membership') {
            const action = payload?.action;
            const targetUsername = payload?.membership?.user?.login || payload?.member?.login || payload?.user?.login || payload?.sender?.login;

            console.log(`[Org Webhook] Event '${event}.${action}' received for user: ${targetUsername}`);

            if (targetUsername) {
                clearMembershipCache(targetUsername);

                if (action === 'member_added') {
                    console.log(`[Org Webhook] 🎉 User @${targetUsername} has joined the organization!`);

                    const [user] = await db.select()
                        .from(schema.users)
                        .where(eq(schema.users.username, targetUsername))
                        .limit(1);

                    if (user) {
                        // Create in-app celebration notification
                        createNotification(
                            user.id,
                            {
                                type: 'badge',
                                title: "🌲 Welcome to @evergreeners!",
                                message: "You have officially joined the Evergreeners GitHub organization! Your seedling is now planted.",
                                link: '/profile',
                            }
                        ).catch(err => console.error("[Org Webhook] Notification error:", err));

                        // Fetch account token to attempt automatic publicizing
                        const [account] = await db.select()
                            .from(schema.accounts)
                            .where(and(eq(schema.accounts.userId, user.id), eq(schema.accounts.providerId, 'github')))
                            .limit(1);

                        if (account?.accessToken) {
                            publicizeMembership(targetUsername, account.accessToken).catch(err =>
                                console.error("[Org Webhook] Auto-publicize error:", err)
                            );

                            // Background sync contributions & check badges immediately
                            (async () => {
                                try {
                                    const {
                                        totalCommits, currentStreak, todayCommits, yesterdayCommits,
                                        weeklyCommits, activeDays, totalProjects, projects,
                                        contributionCalendar, totalPullRequests, languages,
                                        newlyFlaggedDates
                                    } = await getGithubContributions(targetUsername, account.accessToken!, {
                                        previousCalendar: user.contributionData,
                                        previousSyncedAt: user.updatedAt,
                                    });

                                    await db.update(schema.users)
                                        .set({
                                            streak: currentStreak,
                                            totalCommits,
                                            todayCommits,
                                            yesterdayCommits,
                                            weeklyCommits,
                                            activeDays,
                                            totalProjects,
                                            projectsData: projects,
                                            languages,
                                            totalPullRequests,
                                            contributionData: contributionCalendar,
                                            updatedAt: new Date()
                                        })
                                        .where(eq(schema.users.id, user.id));

                                    if (newlyFlaggedDates.length > 0 && !user.isSuspended) {
                                        await enforceBackdatingPolicyForUser(user, newlyFlaggedDates);
                                    }

                                    const stats: UserStats = {
                                        totalCommits,
                                        lateNightCommits: 0,
                                        currentStreak,
                                        longestStreak: Math.max(currentStreak, user.streak || 0),
                                        hadBrokenStreak: false,
                                        questsCompleted: 0,
                                        questsAccepted: 0,
                                        overachieverQuests: 0,
                                        goalsCompleted: 0,
                                        goalsCompletedEarly: 0,
                                        accountAgeDays: Math.floor((Date.now() - new Date(user.createdAt).getTime()) / 86400000),
                                        totalActiveDays: activeDays,
                                        isFirstDay: false,
                                        isProfilePublic: user.isPublic,
                                        isGithubConnected: true,
                                        hasBio: Boolean(user.bio),
                                        hasLocation: Boolean(user.location),
                                        leaderboardRank: user.bestRank || null,
                                        profileViews: 0,
                                        fullYearGreen: false,
                                        isNewYearsCommit: false,
                                        isLunchBreakCommit: false,
                                        isFourAmCommit: false,
                                        hasSpeedRunnerQuest: false,
                                        isCountryLeader: false
                                    };

                                    const newBadges = await checkAndAwardBadges(user.id, stats);
                                    if (newBadges.length > 0) {
                                        console.log(`[Org Webhook] Awarded ${newBadges.length} new badges to @${targetUsername}:`, newBadges.map(b => b.name));
                                    }
                                } catch (err) {
                                    console.error(`[Org Webhook] Background sync failed for @${targetUsername}:`, err);
                                }
                            })();
                        }
                    }
                }
            }

            return reply.status(200).send({ message: `Org webhook processed: ${event}.${action}` });
        }

        // 3. Handle user commit/push events
        const githubUsername = payload?.sender?.login;

        if (!githubUsername) {
            return reply.status(400).send({ message: "Invalid payload: sender missing" });
        }

        console.log(`Webhook received for GitHub user: ${githubUsername}`);

        try {
            // 1. Find the user in our DB by their GitHub username
            const userRecord = await db.select()
                .from(schema.users)
                .where(eq(schema.users.username, githubUsername))
                .limit(1);

            if (userRecord.length === 0) {
                console.log(`No local user found for GitHub username: ${githubUsername}`);
                return reply.status(200).send({ message: "User not found locally, skipping sync" });
            }

            const userId = userRecord[0].id;

            // 2. Get the GitHub account/token for this user
            const account = await db.select().from(schema.accounts)
                .where(and(
                    eq(schema.accounts.userId, userId),
                    eq(schema.accounts.providerId, 'github')
                ))
                .limit(1);

            if (!account.length || !account[0].accessToken) {
                console.log(`No connected GitHub account/token for user: ${userId}`);
                return reply.status(200).send({ message: "No GitHub token found, skipping sync" });
            }

            // 3. Trigger a background sync (don't block the webhook response)
            // We reuse the logic from sync-github but as a background process
            (async () => {
                try {
                    console.log(`Background sync started for user ${userId} via webhook`);
                    const {
                        totalCommits, currentStreak, todayCommits, yesterdayCommits,
                        weeklyCommits, activeDays, totalProjects, projects,
                        contributionCalendar, totalPullRequests, languages,
                        newlyFlaggedDates
                    } = await getGithubContributions(githubUsername, account[0].accessToken!, {
                        previousCalendar: userRecord[0].contributionData,
                        previousSyncedAt: userRecord[0].updatedAt,
                    });

                    await db.update(schema.users)
                        .set({
                            streak: currentStreak,
                            totalCommits,
                            todayCommits,
                            yesterdayCommits,
                            weeklyCommits,
                            activeDays,
                            totalProjects,
                            projectsData: projects,
                            languages,
                            totalPullRequests,
                            contributionData: contributionCalendar,
                            updatedAt: new Date()
                        })
                        .where(eq(schema.users.id, userId));

                    if (newlyFlaggedDates.length > 0 && !userRecord[0].isSuspended) {
                        await enforceBackdatingPolicyForUser(userRecord[0], newlyFlaggedDates);
                    }

                    await updateUserGoals(userId, {
                        currentStreak, weeklyCommits, activeDays, totalProjects, contributionCalendar
                    });

                    console.log(`Background sync complete for ${githubUsername}`);
                } catch (err) {
                    console.error(`Background sync failed for ${githubUsername}:`, err);
                }
            })();

            return reply.status(200).send({ message: "Webhook accepted, sync started" });
        } catch (error) {
            console.error("Webhook processing error:", error);
            return reply.status(500).send({ message: "Internal server error" });
        }
        });
    });

    // Custom route to force-sync GitHub data
    instance.post(
        '/api/user/sync-github',
        { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
        async (req, reply) => {
        // Use the unified session helper that works with both cookies and Bearer tokens
        const session = await getSessionFromRequest(req);

        console.log(`Sync-Github session result: ${session ? 'Success' : 'FAILURE'}`);
        if (!session) {
            return reply.status(401).send({ message: "Unauthorized", debug: "No valid session found" });
        }

        const userId = session.session.userId;

        // 1. Get GitHub Account
        const account = await db.select().from(schema.accounts)
            .where(and(
                eq(schema.accounts.userId, userId),
                eq(schema.accounts.providerId, 'github')
            ))
            .limit(1);

        if (!account.length || !account[0].accessToken) {
            return reply.status(400).send({ message: "No connected GitHub account found." });
        }

        try {
            console.log("Sync started for user:", userId);
            // 2. Fetch GitHub Profile
            const ghRes = await fetch("https://api.github.com/user", {
                headers: {
                    Authorization: `Bearer ${account[0].accessToken}`,
                    "User-Agent": "Evergreeners-App"
                }
            });

            if (!ghRes.ok) {
                const errText = await ghRes.text();
                console.error("GitHub Profile Fetch Failed:", errText);

                // If token is revoked/expired, update DB and ask user to reconnect
                if (ghRes.status === 401 || ghRes.status === 403) {
                    await db.update(schema.users)
                        .set({ isGithubConnected: false })
                        .where(eq(schema.users.id, userId));
                    return reply.status(401).send({ message: "GitHub token expired or revoked. Please reconnect your account." });
                }

                throw new Error(`Failed to fetch from GitHub: ${ghRes.status} ${errText}`);
            }
            const ghUser = await ghRes.json();
            console.log("GitHub user found:", ghUser.login);

            // 3. Fetch Contributions (Streak & Total Commits)
            const [existingUserRow] = await db.select({
                id: schema.users.id,
                email: schema.users.email,
                name: schema.users.name,
                isSuspended: schema.users.isSuspended,
                suspendedReason: schema.users.suspendedReason,
                contributionData: schema.users.contributionData,
                updatedAt: schema.users.updatedAt,
                backdatingStrikeMonth: schema.users.backdatingStrikeMonth,
                backdatingStrikeCount: schema.users.backdatingStrikeCount,
                backdatingStrikes: schema.users.backdatingStrikes,
            }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);

            if (existingUserRow?.isSuspended) {
                return reply.status(403).send({
                    error: 'ACCOUNT_SUSPENDED',
                    message: 'Your Evergreeners account is suspended due to repeated streak backdating. Contact an admin to restore it.',
                    reason: existingUserRow.suspendedReason ?? null,
                });
            }

            let contribStats;
            try {
                if (!ghUser.login) {
                    return reply.status(400).send({ message: "GitHub user login missing." });
                }
                contribStats = await getGithubContributions(ghUser.login, account[0].accessToken, {
                    previousCalendar: existingUserRow?.contributionData,
                    previousSyncedAt: existingUserRow?.updatedAt,
                });
            } catch (err: any) {
                const errMsg = err.message || String(err);
                console.error("Contributions Fetch Failed:", errMsg);

                if (errMsg.toLowerCase().includes('token') || errMsg.toLowerCase().includes('bad credentials')) {
                    await db.update(schema.users)
                        .set({ isGithubConnected: false })
                        .where(eq(schema.users.id, userId));
                    return reply.status(401).send({ message: "GitHub token expired or invalid. Please reconnect." });
                }

                if (errMsg.includes('Could not resolve to a User')) {
                    return reply.status(404).send({ message: `GitHub user "${ghUser.login}" not found.` });
                }

                throw err;
            }
            const { totalCommits, currentStreak, todayCommits, yesterdayCommits, weeklyCommits, activeDays, totalProjects, projects, contributionCalendar, totalPullRequests, languages, newlyFlaggedDates } = contribStats;
            if (existingUserRow && newlyFlaggedDates.length > 0) {
                await enforceBackdatingPolicyForUser(existingUserRow, newlyFlaggedDates);
            }

            // 4. Update User Profile
            console.log("Updating DB with streak:", currentStreak, "commits:", totalCommits);
            await db.update(schema.users)
                .set({
                    // Only update stats, preserve user's custom profile data
                    streak: currentStreak,
                    totalCommits: totalCommits,
                    todayCommits: todayCommits,
                    yesterdayCommits: yesterdayCommits,
                    weeklyCommits: weeklyCommits,
                    activeDays: activeDays,
                    totalProjects: totalProjects,
                    projectsData: projects,
                    languages: languages, // New field
                    totalPullRequests: totalPullRequests, // New field, assuming it's returned by getGithubContributions
                    contributionData: contributionCalendar,
                    isGithubConnected: true,
                    updatedAt: new Date()
                })
                .where(eq(schema.users.id, userId));

            // Background check: ensure user has received an org invitation to @evergreeners
            if (ghUser?.login) {
                ensureOrgMembership(ghUser.login).catch(err =>
                    console.error(`[Org Invite] Background check failed for @${ghUser.login}:`, err)
                );
            }

            // 5. Update User Goals based on new stats
            await updateUserGoals(userId, {
                currentStreak,
                weeklyCommits,
                activeDays,
                totalProjects,
                contributionCalendar
            });

            // 5b. Check and award badges
            const currentUser = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
            const syncedUser = currentUser[0];
            const questCompletedRows = await db.select().from(schema.userQuests)
                .where(and(eq(schema.userQuests.userId, userId), eq(schema.userQuests.status, 'completed')));
            const questAcceptedRows = await db.select().from(schema.userQuests)
                .where(eq(schema.userQuests.userId, userId));
            const goalRows = await db.select().from(schema.goals).where(eq(schema.goals.userId, userId));
            const completedGoals = goalRows.filter(g => g.completed);
            const accountCreated = syncedUser?.createdAt ? new Date(syncedUser.createdAt) : new Date();
            const accountAgeDays = Math.floor((Date.now() - accountCreated.getTime()) / 86_400_000);
            const now = new Date();
            const isNewYear = now.getMonth() === 0 && now.getDate() === 1;
            const isAnniversary = accountAgeDays > 0 && accountAgeDays % 365 === 0;

            const badgeStats = {
                totalCommits,
                lateNightCommits: 0, // tracked separately via contribution analysis
                currentStreak,
                longestStreak: currentStreak, // best approximation from sync data
                hadBrokenStreak: false,
                questsCompleted: questCompletedRows.length,
                questsAccepted: questAcceptedRows.length,
                overachieverQuests: 0,
                goalsCompleted: completedGoals.length,
                goalsCompletedEarly: 0,
                accountAgeDays,
                totalActiveDays: activeDays,
                isFirstDay: accountAgeDays === 0,
                isProfilePublic: syncedUser?.isPublic ?? false,
                isGithubConnected: true,
                hasBio: !!syncedUser?.bio,
                hasLocation: !!syncedUser?.location,
                leaderboardRank: null,
                profileViews: 0,
                fullYearGreen: false,
                isNewYearsCommit: isNewYear,
                isLunchBreakCommit: false, // TODO: detect from commit timestamps
                isFourAmCommit: false,
                hasSpeedRunnerQuest: false,
                isCountryLeader: false,
            };
            const newBadges = await checkAndAwardBadges(userId, badgeStats);

            // 6. Calculate and update user's rank
            let currentRank: number | null = null;
            let bestRank: number | null = null;

            if (currentStreak > 0) {
                // Count how many users have a higher streak (they rank above this user)
                const higherStreakCount = await db.select({ count: schema.users.id })
                    .from(schema.users)
                    .where(gt(schema.users.streak, currentStreak));

                currentRank = higherStreakCount.length + 1;

                // Get user's current best rank
                const currentUser = await db.select({ bestRank: schema.users.bestRank })
                    .from(schema.users)
                    .where(eq(schema.users.id, userId))
                    .limit(1);

                bestRank = currentUser[0]?.bestRank || null;

                // Update best rank if current is better (lower number = better)
                if (!bestRank || currentRank < bestRank) {
                    await db.update(schema.users)
                        .set({ bestRank: currentRank })
                        .where(eq(schema.users.id, userId));
                    bestRank = currentRank;
                    console.log(`Updated best rank for ${ghUser.login}: ${currentRank}`);
                }
            }

            return {
                success: true,
                username: ghUser.login,
                streak: currentStreak,
                totalCommits,
                todayCommits,
                yesterdayCommits,
                weeklyCommits,
                projectsData: projects,
                contributionData: contributionCalendar,
                currentRank,
                bestRank,
                newBadges: newBadges.map(b => ({ id: b.id, name: b.name, rarity: b.rarity, category: b.category })),
            };
        } catch (error) {
            console.error(error);
            return reply.status(500).send({ message: "Failed to sync with GitHub" });
        }
    });

    // Public background sync — no auth required from caller.
    // Triggered when anyone visits a profile page so stats stay fresh.
    // Uses the profile owner's own stored GitHub token.
    instance.post(
        '/api/user/sync-github/:username',
        { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
        async (req, reply) => {
        const { username } = req.params as { username: string };

        try {
            // 1. Find user by username
            const userRecord = await db.select()
                .from(schema.users)
                .where(eq(schema.users.username, username))
                .limit(1);

            if (!userRecord.length) {
                return reply.status(404).send({ message: 'User not found' });
            }

            const user = userRecord[0];
            if (!user.isPublic) {
                return reply.status(403).send({ message: 'Profile is private' });
            }

            // 2. Get their GitHub account token
            const account = await db.select()
                .from(schema.accounts)
                .where(and(
                    eq(schema.accounts.userId, user.id),
                    eq(schema.accounts.providerId, 'github')
                ))
                .limit(1);

            if (!account.length || !account[0].accessToken) {
                // No GitHub connected — nothing to sync, return current DB data without error
                return reply.status(200).send({ success: true, synced: false, message: 'No GitHub account linked' });
            }

            // 3. Fire-and-forget background sync — respond immediately so the UI doesn't block
            (async () => {
                try {
                    console.log(`[Public sync] Starting background sync for @${username}`);
                    const ghRes = await fetch('https://api.github.com/user', {
                        headers: {
                            Authorization: `Bearer ${account[0].accessToken}`,
                            'User-Agent': 'Evergreeners-App'
                        }
                    });

                    if (!ghRes.ok) throw new Error('GitHub API error');
                    const ghUser = await ghRes.json();

                    const {
                        totalCommits, currentStreak, todayCommits, yesterdayCommits,
                        weeklyCommits, activeDays, totalProjects, projects,
                        contributionCalendar, totalPullRequests, languages,
                        newlyFlaggedDates
                    } = await getGithubContributions(ghUser.login, account[0].accessToken!, {
                        previousCalendar: user.contributionData,
                        previousSyncedAt: user.updatedAt,
                    });

                    await db.update(schema.users)
                        .set({
                            streak: currentStreak,
                            totalCommits,
                            todayCommits,
                            yesterdayCommits,
                            weeklyCommits,
                            activeDays,
                            totalProjects,
                            projectsData: projects,
                            languages,
                            totalPullRequests,
                            contributionData: contributionCalendar,
                            isGithubConnected: true,
                            updatedAt: new Date()
                        })
                        .where(eq(schema.users.id, user.id));

                    if (newlyFlaggedDates.length > 0 && !user.isSuspended) {
                        await enforceBackdatingPolicyForUser(user, newlyFlaggedDates);
                    }

                    await updateUserGoals(user.id, { currentStreak, weeklyCommits, activeDays, totalProjects, contributionCalendar });
                    console.log(`[Public sync] Done for @${username}`);

                    // Background check: ensure user has an org invite to @evergreeners
                    ensureOrgMembership(username).catch(err =>
                        console.error(`[Org Invite] Background public sync check failed for @${username}:`, err)
                    );
                } catch (err) {
                    console.error(`[Public sync] Failed for @${username}:`, err);
                }
            })();

            return reply.status(200).send({ success: true, synced: true });
        } catch (error) {
            console.error('[Public sync] Error:', error);
            return reply.status(500).send({ message: 'Failed to trigger sync' });
        }
    });

    // GET /api/user/org-membership-status — Checks org membership & automatically invites if none
    instance.get('/api/user/org-membership-status', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) {
            return reply.status(401).send({ message: "Unauthorized" });
        }

        const [user] = await db.select().from(schema.users)
            .where(eq(schema.users.id, session.session.userId))
            .limit(1);

        if (!user) {
            return reply.status(404).send({ message: "User not found" });
        }

        const username = user.username;
        if (!username || !user.isGithubConnected) {
            return reply.send({
                status: "not_connected",
                username: username || null,
                org: getCommunityOrg(),
                isPublicMember: false,
                invitationUrl: `https://github.com/orgs/${getCommunityOrg()}/invitation`,
                peopleUrl: `https://github.com/orgs/${getCommunityOrg()}/people`
            });
        }

        // Support forced cache busting if requested
        if ((req.query as any)?.force === 'true') {
            clearMembershipCache(username);
        }

        // Fetch user's GitHub access token if available to attempt auto-accept and auto-publicize
        const [ghAccount] = await db.select()
            .from(schema.accounts)
            .where(and(eq(schema.accounts.userId, user.id), eq(schema.accounts.providerId, 'github')))
            .limit(1);
        const userAccessToken = ghAccount?.accessToken;

        // Check status and automatically invite if user has no pending or active membership
        const result = await ensureOrgMembership(username);
        let status = result.status;

        // If pending and we have a user access token, attempt auto-accepting
        if (status === "pending" && userAccessToken) {
            const acceptRes = await attemptAutoAccept(userAccessToken);
            if (acceptRes.success) {
                clearMembershipCache(username);
                status = "active";
            }
        }

        // If active, check if membership is public
        let isPublicMember = false;
        if (status === "active") {
            isPublicMember = await checkIsPublicMember(username);
            // If active but not public, attempt to auto-publicize using user's token
            if (!isPublicMember && userAccessToken) {
                const pubRes = await publicizeMembership(username, userAccessToken);
                if (pubRes.success) {
                    isPublicMember = true;
                }
            }
        }

        return reply.send({
            status,
            username,
            org: getCommunityOrg(),
            invited: !!result.invited,
            isPublicMember,
            invitationUrl: `https://github.com/orgs/${getCommunityOrg()}/invitation`,
            peopleUrl: `https://github.com/orgs/${getCommunityOrg()}/people`
        });
    });

    // POST /api/user/org-confirm-public — User explicitly confirms they made their membership public
    instance.post('/api/user/org-confirm-public', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) {
            return reply.status(401).send({ message: "Unauthorized" });
        }

        const [user] = await db.select().from(schema.users)
            .where(eq(schema.users.id, session.session.userId))
            .limit(1);

        if (!user || !user.username) {
            return reply.status(400).send({ message: "No GitHub username associated with this account" });
        }

        clearMembershipCache(user.username);
        const isPublic = await checkIsPublicMember(user.username);

        return reply.send({
            success: true,
            isPublicMember: isPublic,
            message: isPublic
                ? "Organization membership confirmed as public."
                : "Organization membership is still private."
        });
    });

    // POST /api/user/org-publicize — Tries to make the user's membership public on GitHub
    instance.post('/api/user/org-publicize', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) {
            return reply.status(401).send({ message: "Unauthorized" });
        }

        const [user] = await db.select().from(schema.users)
            .where(eq(schema.users.id, session.session.userId))
            .limit(1);

        if (!user || !user.username) {
            return reply.status(400).send({ message: "No GitHub username associated with this account" });
        }

        const [ghAccount] = await db.select()
            .from(schema.accounts)
            .where(and(eq(schema.accounts.userId, user.id), eq(schema.accounts.providerId, 'github')))
            .limit(1);

        if (!ghAccount?.accessToken) {
            return reply.send({
                success: false,
                requiresManual: true,
                message: "No GitHub token found. Please set your membership to Public directly on GitHub.",
                peopleUrl: `https://github.com/orgs/${getCommunityOrg()}/people`
            });
        }

        const pubRes = await publicizeMembership(user.username, ghAccount.accessToken);
        if (pubRes.success) {
            return reply.send({
                success: true,
                isPublicMember: true,
                message: "Membership publicized successfully!"
            });
        } else {
            return reply.send({
                success: false,
                requiresManual: true,
                message: pubRes.message || "Failed to publicize automatically. Please toggle it on GitHub.",
                peopleUrl: `https://github.com/orgs/${getCommunityOrg()}/people`
            });
        }
    });

    // POST /api/user/invite-org — Explicitly triggers or re-triggers an org invitation
    instance.post('/api/user/invite-org', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) {
            return reply.status(401).send({ message: "Unauthorized" });
        }

        const [user] = await db.select().from(schema.users)
            .where(eq(schema.users.id, session.session.userId))
            .limit(1);

        if (!user || !user.username) {
            return reply.status(400).send({ message: "No GitHub username associated with this account" });
        }

        const result = await inviteUserToOrg(user.username);
        return reply.send({
            ...result,
            username: user.username,
            org: getCommunityOrg(),
            invitationUrl: `https://github.com/orgs/${getCommunityOrg()}/invitation`
        });
    });

    // Update User Profile Route
    instance.put('/api/user/profile', async (req, reply: any) => {
        const session = await getSessionFromRequest(req);
        if (!session) {
            return reply.status(401).send({ message: "Unauthorized" });
        }

        const userId = session.session.userId;
        const body = req.body as any;

        try {
            const existingRows = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
            if (!existingRows.length) {
                return reply.status(404).send({ message: "User not found" });
            }
            const existingUser = existingRows[0];

            const updateData: any = {
                updatedAt: new Date()
            };

            if (body.name !== undefined) updateData.name = body.name;
            if (body.username !== undefined && body.username !== existingUser.username) {
                if (existingUser.isGithubConnected || existingUser.username) {
                    return reply.status(403).send({
                        message: "Username is locked and cannot be changed manually. Re-connect GitHub to update it."
                    });
                }
                const trimmedUsername = typeof body.username === 'string' ? body.username.trim() : '';
                if (!/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(trimmedUsername)) {
                    return reply.status(400).send({ message: "Invalid username format." });
                }
                updateData.username = trimmedUsername;
            }
            if (body.bio !== undefined) updateData.bio = body.bio;
            if (body.location !== undefined) updateData.location = body.location;
            if (body.website !== undefined) {
                if (body.website === null || String(body.website).trim() === '') {
                    updateData.website = '';
                } else {
                    const safeWebsite = validateHttpUrl(body.website);
                    if (!safeWebsite) {
                        return reply.status(400).send({ message: "Invalid website URL. Must use http:// or https://." });
                    }
                    updateData.website = safeWebsite;
                }
            }
            if (body.image !== undefined) {
                if (body.image === null || String(body.image).trim() === '') {
                    updateData.image = null;
                } else {
                    const safeImage = validateHttpUrl(body.image);
                    if (!safeImage) {
                        return reply.status(400).send({ message: "Invalid image URL. Must use http:// or https://." });
                    }
                    updateData.image = safeImage;
                }
            }
            if (body.isPublic !== undefined) updateData.isPublic = body.isPublic;

            if (body.anonymousName !== undefined) updateData.anonymousName = body.anonymousName;

            if (body.isPublic === false) {
                if (!existingUser.anonymousName && !body.anonymousName) {
                    const adjectives = ["Hidden", "Secret", "Silent", "Quiet", "Mysterious"];
                    const nouns = ["Tree", "Leaf", "Sprout", "Root", "Seed"];
                    const randomAdj = adjectives[Math.floor(Math.random() * adjectives.length)];
                    const randomNoun = nouns[Math.floor(Math.random() * nouns.length)];
                    const randomNumber = Math.floor(Math.random() * 1000);
                    updateData.anonymousName = `${randomAdj}${randomNoun}${randomNumber}`;
                }
            }

            await db.update(schema.users)
                .set(updateData)
                .where(eq(schema.users.id, userId));

            return {
                success: true,
                message: "Profile updated successfully",
                anonymousName: updateData.anonymousName
            };
        } catch (error) {
            console.error("Profile update error:", error);
            return reply.status(500).send({ message: "Failed to update profile" });
        }
    });

    // GET User Profile Route
    instance.get('/api/user/profile', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) {
            return reply.status(401).send({ message: "Unauthorized" });
        }

        const userId = session.session.userId;
        const user = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);

        if (!user.length) return reply.status(404).send({ message: "User not found" });

        // Include notification preference in response
        return { user: { ...user[0], emailNotifications: user[0].emailNotifications ?? true } };
    });

    // Check if the current user has a password (email/password credential) set up
    instance.get('/api/user/password-status', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) {
            return reply.status(401).send({ message: "Unauthorized" });
        }

        const userId = session.session.userId;

        const credentialAccounts = await db.select()
            .from(schema.accounts)
            .where(and(
                eq(schema.accounts.userId, userId),
                eq(schema.accounts.providerId, 'credential')
            ))
            .limit(1);

        const hasPassword = credentialAccounts.length > 0 && !!credentialAccounts[0].password;

        const userRows = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
        const passwordLoginDisabled = userRows.length > 0 && !!userRows[0].passwordLoginDisabled;

        return { hasPassword, passwordLoginDisabled };
    });

    // Toggle whether email/password sign-in is disabled for this user
    instance.put('/api/user/password-login', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) {
            return reply.status(401).send({ message: "Unauthorized" });
        }

        const userId = session.session.userId;
        const body = req.body as any;

        if (typeof body.disabled !== 'boolean') {
            return reply.status(400).send({ message: 'disabled must be a boolean' });
        }

        try {
            await db.update(schema.users)
                .set({ passwordLoginDisabled: body.disabled, updatedAt: new Date() })
                .where(eq(schema.users.id, userId));

            return { success: true, passwordLoginDisabled: body.disabled };
        } catch (error) {
            console.error('Password login toggle error:', error);
            return reply.status(500).send({ message: 'Failed to update password login setting' });
        }
    });

    // Set (add) a password for the current user — enables email/password sign-in alongside GitHub
    // Uses better-auth's server-side setPassword (it is not exposed as an HTTP route)
    instance.post('/api/user/password', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) {
            return reply.status(401).send({ message: "Unauthorized" });
        }

        const userId = session.session.userId;
        const body = req.body as any;
        const newPassword = body?.newPassword;

        if (!newPassword || typeof newPassword !== "string") {
            return reply.status(400).send({ message: "Password is required" });
        }
        if (newPassword.length < 8) {
            return reply.status(400).send({ message: "Password must be at least 8 characters" });
        }

        try {
            // Build headers so better-auth can resolve the authenticated session
            const headers = new Headers();
            Object.entries(req.headers).forEach(([key, value]) => {
                if (Array.isArray(value)) {
                    value.forEach(v => headers.append(key, v));
                } else if (typeof value === 'string') {
                    headers.set(key, value);
                }
            });

            // If the user already has a password, reject to avoid silently overwriting it.
            const credentialAccounts = await db.select()
                .from(schema.accounts)
                .where(and(
                    eq(schema.accounts.userId, userId),
                    eq(schema.accounts.providerId, 'credential')
                ))
                .limit(1);

            if (credentialAccounts.length > 0 && !!credentialAccounts[0].password) {
                return reply.status(400).send({ message: "You already have a password set. Use the password change flow instead." });
            }

            const result = await auth.api.setPassword({
                body: { newPassword },
                headers,
            });

            return { success: true, status: result?.status ?? true };
        } catch (error: any) {
            console.error("Set password error:", error);
            return reply.status(500).send({
                message: error?.body?.message || error?.message || "Failed to set password"
            });
        }
    });

    // Public helper: given an email, report whether the account exists and has a password.
    // Used by the login/signup pages to give a friendlier message to GitHub-only users who
    // attempt email/password sign-in (better-auth returns a generic "invalid credentials" error).
    // Deliberately only reveals whether an email has a password — never the email itself — to
    // limit account enumeration.
    instance.post(
        '/api/account-has-password',
        { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
        async (req, reply) => {
        const body = req.body as any;
        const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";

        if (!email) {
            return reply.status(400).send({ message: "Email is required" });
        }

        const user = await db.select()
            .from(schema.users)
            .where(eq(schema.users.email, email))
            .limit(1);

        if (!user.length) {
            return { exists: false };
        }

        const credentialAccounts = await db.select()
            .from(schema.accounts)
            .where(and(
                eq(schema.accounts.userId, user[0].id),
                eq(schema.accounts.providerId, 'credential')
            ))
            .limit(1);

        const hasPassword = credentialAccounts.length > 0 && !!credentialAccounts[0].password;

        // Return whether the user has disabled password login entirely
        const passwordLoginDisabled = !!user[0].passwordLoginDisabled;

        return { exists: true, hasPassword, passwordLoginDisabled };
    });

    // GET Public User Profile by Username
    instance.get('/api/user/profile/:username', async (req, reply) => {
        const { username } = req.params as { username: string };

        try {
            const userRecord = await db.select()
                .from(schema.users)
                .where(eq(schema.users.username, username))
                .limit(1);

            if (userRecord.length === 0) {
                return reply.status(404).send({ message: "User not found" });
            }

            const userData = userRecord[0];

            if (!userData.isPublic) {
                return reply.status(403).send({ message: "This profile is private" });
            }

            // Define which fields to exclude for the public view
            const {
                email,
                emailVerified,
                role,
                emailNotifications,
                ...publicData
            } = userData;

            return { user: publicData };
        } catch (error) {
            console.error("Public profile fetch error:", error);
            return reply.status(500).send({ message: "Internal server error" });
        }
    });


    // DELETE User Account Route
    instance.delete('/api/user/account', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) {
            return reply.status(401).send({ message: "Unauthorized" });
        }

        const userId = session.session.userId;

        try {
            console.log(`Deleting account for user: ${userId}`);

            // Delete in order to respect foreign key constraints
            // 1. Delete user's quest progress
            await db.delete(schema.userQuests).where(eq(schema.userQuests.userId, userId));
            console.log("Deleted user quests");

            // 2. Delete user's goals
            await db.delete(schema.goals).where(eq(schema.goals.userId, userId));
            console.log("Deleted user goals");

            // 3. Delete user's sessions (this will log them out)
            await db.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
            console.log("Deleted user sessions");

            // 4. Delete user's linked accounts (GitHub, etc.)
            await db.delete(schema.accounts).where(eq(schema.accounts.userId, userId));
            console.log("Deleted user accounts");

            // 5. Finally, delete the user record
            await db.delete(schema.users).where(eq(schema.users.id, userId));
            console.log("Deleted user record");

            return { success: true, message: "Account deleted successfully" };
        } catch (error) {
            console.error("Account deletion error:", error);
            return reply.status(500).send({ message: "Failed to delete account" });
        }
    });

    // GET /api/user/export — export all of the user's personal data (GDPR-style data portability)
    instance.get('/api/user/export', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) {
            return reply.status(401).send({ message: "Unauthorized" });
        }

        const userId = session.session.userId;

        try {
            const [userRows, goalRows, questRows, badgeRows, watchRows, lessonRows] = await Promise.all([
                db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1),
                db.select().from(schema.goals).where(eq(schema.goals.userId, userId)),
                db.select().from(schema.userQuests).where(eq(schema.userQuests.userId, userId)),
                db.select().from(schema.userBadges).where(eq(schema.userBadges.userId, userId)),
                db.select().from(schema.watchlist).where(eq(schema.watchlist.userId, userId)),
                db.select().from(schema.lessonProgress).where(eq(schema.lessonProgress.userId, userId)),
            ]);

            if (!userRows.length) {
                return reply.status(404).send({ message: "User not found" });
            }

            const user = userRows[0];
            // Exclude sensitive fields from export
            const {
                emailVerified,
                ...safeUser
            } = user;

            const exportedAt = new Date().toISOString();

            return {
                exportedAt,
                exportVersion: 1,
                profile: safeUser,
                goals: goalRows,
                quests: questRows,
                badges: badgeRows,
                watchlist: watchRows,
                lessonProgress: lessonRows,
            };
        } catch (error) {
            console.error("Export data error:", error);
            return reply.status(500).send({ message: "Failed to export data" });
        }
    });

    // Leaderboard Endpoint
    instance.get('/api/leaderboard', async (req, reply) => {
        try {
            const topUsers = await db.select({
                id: schema.users.id,
                name: schema.users.name,
                username: schema.users.username,
                image: schema.users.image,
                streak: schema.users.streak,
                totalCommits: schema.users.totalCommits,
                weeklyCommits: schema.users.weeklyCommits,
                yesterdayCommits: schema.users.yesterdayCommits,
                isPublic: schema.users.isPublic,
                anonymousName: schema.users.anonymousName,
                bestRank: schema.users.bestRank,
            })
                .from(schema.users)
                .where(eq(schema.users.isSuspended, false))
                .orderBy(desc(schema.users.streak), desc(schema.users.totalCommits))
                .limit(50);

            console.log(`Fetching leaderboard. Found ${topUsers.length} users`);

            // Update best ranks asynchronously (don't block the response)
            (async () => {
                for (let i = 0; i < topUsers.length; i++) {
                    const user = topUsers[i];
                    // Only assign ranks to active streakers so inactive users never earn badges
                    if (!user.streak) continue;
                    const currentRank = i + 1;
                    // Update if this is their first rank or if current rank is better (lower number = better)
                    if (!user.bestRank || currentRank < user.bestRank) {
                        await db.update(schema.users)
                            .set({ bestRank: currentRank })
                            .where(eq(schema.users.id, user.id));
                        console.log(`Updated best rank for ${user.username}: ${user.bestRank || 'none'} -> ${currentRank}`);
                    }
                }
            })().catch(err => console.error("Error updating best ranks:", err));

            const leaderboard = topUsers.map((user, index) => {
                const isAnonymous = !user.isPublic;
                // Determine display name
                let displayName = user.username || user.name;
                if (isAnonymous) {
                    displayName = user.anonymousName || `User${user.id.substring(0, 6)}`;
                }

                // Determine avatar
                let avatar = user.image;
                if (isAnonymous) {
                    // We'll let the frontend handle the default avatar logic if null
                    avatar = null;
                }

                return {
                    rank: index + 1,
                    username: displayName,
                    avatar: avatar,
                    streak: user.streak || 0,
                    totalCommits: user.totalCommits || 0,
                    yesterdayCommits: user.yesterdayCommits || 0,
                    weeklyCommits: user.weeklyCommits || 0,
                    bestRank: user.bestRank || index + 1, // Include best rank in response
                    // We don't determine isCurrentUser here, frontend will do it by comparing username/id
                    originalUsername: user.username // Helper for frontend to identify current user if needed, though matching by string might be tricky if anonymous.
                    // Better to send ID or handle 'isCurrentUser' if we have session.
                };
            });

            return { leaderboard };
        } catch (error) {
            console.error("Leaderboard error:", error);
            return reply.status(500).send({ message: "Failed to fetch leaderboard" });
        }

    });
    // Quests Endpoints
    // GET /api/quests
    instance.get('/api/quests', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const userId = session.session.userId;

        try {
            const allQuests = await db.select().from(schema.quests);

            // Get all quest statuses (global) to check if taken
            const allUserQuests = await db.select().from(schema.userQuests);

            // Get all creators
            const creators = await db.select({
                id: schema.users.id,
                name: schema.users.name,
                username: schema.users.username,
                anonymousName: schema.users.anonymousName,
                isPublic: schema.users.isPublic
            }).from(schema.users);

            // Get all acceptors (users who took quests)
            const acceptors = await db.select({
                id: schema.users.id,
                name: schema.users.name,
                username: schema.users.username,
                anonymousName: schema.users.anonymousName,
                isPublic: schema.users.isPublic
            }).from(schema.users);

            const questsWithDetails = allQuests.map(q => {
                // Find creator
                const creator = creators.find(c => c.id === q.createdBy);

                // Privacy logic
                let creatorName = "Evergreener";
                if (creator) {
                    if (!creator.isPublic) {
                        creatorName = creator.username || creator.anonymousName || "Evergreener";
                    } else {
                        creatorName = creator.name || creator.username || creator.anonymousName || "Evergreener";
                    }
                }

                // Check global status
                // Is this quest currently active for anyone?
                const activeAssignment = allUserQuests.find(uq => uq.questId === q.id && (uq.status === 'active' || uq.status === 'completed'));

                let acceptedBy = null;
                let acceptedStatus = null;

                if (activeAssignment) {
                    const acceptor = acceptors.find(a => a.id === activeAssignment.userId);
                    if (acceptor) {
                        if (!acceptor.isPublic) {
                            acceptedBy = acceptor.username || acceptor.anonymousName || "Evergreener";
                        } else {
                            acceptedBy = acceptor.name || acceptor.username || acceptor.anonymousName || "Evergreener";
                        }
                    } else {
                        acceptedBy = "Evergreener";
                    }
                    acceptedStatus = activeAssignment.status;
                }

                // Status for CURRENT user
                const myStatus = allUserQuests.find(uq => uq.questId === q.id && uq.userId === userId);

                return {
                    ...q,
                    creatorName,
                    acceptedBy,
                    acceptedStatus, // 'active' or 'completed'
                    isTaken: q.isOpenQuest ? false : (!!activeAssignment && activeAssignment.userId !== userId), // Taken by someone else (unless open)
                    myStatus: myStatus ? myStatus.status : null, // 'active', 'completed', or null
                    myProgress: myStatus ? {
                        startedAt: myStatus.startedAt,
                        completedAt: myStatus.completedAt,
                        forkUrl: myStatus.forkUrl
                    } : null
                };
            });

            return { quests: questsWithDetails };

        } catch (error) {
            console.error("Fetch quests error:", error);
            return reply.status(500).send({ message: "Failed to fetch quests" });
        }
    });

    // POST /api/quests/:id/accept
    instance.post('/api/quests/:id/accept', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const userId = session.session.userId;
        const { id } = req.params as { id: string };
        const questId = parseInt(id);

        try {
            const quest = await db.select().from(schema.quests).where(eq(schema.quests.id, questId)).limit(1);
            if (!quest.length) return reply.status(404).send({ message: "Quest not found" });

            // 1. Check if user is creator
            if (quest[0].createdBy === userId) {
                return reply.status(400).send({ message: "You cannot accept your own quest." });
            }

            // 2. Check if already active for ANYONE
            // We allow re-accepting if it was dropped (no active record), but if someone else has it 'active', block it.
            const existingActive = await db.select().from(schema.userQuests)
                .where(and(
                    eq(schema.userQuests.questId, questId),
                    eq(schema.userQuests.status, 'active')
                ));

            if (existingActive.length > 0) {
                // Check if it's me (idempotent)
                if (existingActive[0].userId === userId) {
                    return { success: true, status: 'active' };
                }

                // If it's not an Open Quest, block others from accepting it
                if (!quest[0].isOpenQuest) {
                    return reply.status(400).send({ message: "This quest is already taken by another adventurer." });
                }
            }

            // Check if I completed it before? (Optional: allow re-run? assume no for now)
            const myCompleted = await db.select().from(schema.userQuests)
                .where(and(
                    eq(schema.userQuests.questId, questId),
                    eq(schema.userQuests.userId, userId),
                    eq(schema.userQuests.status, 'completed')
                ));
            if (myCompleted.length > 0) {
                return reply.status(400).send({ message: "You have already completed this quest!" });
            }


            await db.insert(schema.userQuests).values({
                userId,
                questId: questId,
                status: 'active',
                startedAt: new Date()
            });

            return { success: true, status: 'active' };
        } catch (error) {
            console.error("Accept quest error:", error);
            return reply.status(500).send({ message: "Failed to accept quest" });
        }
    });

    // POST /api/quests/:id/drop
    instance.post('/api/quests/:id/drop', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const userId = session.session.userId;
        const { id } = req.params as { id: string };
        const questId = parseInt(id);

        try {
            // Delete the active record
            await db.delete(schema.userQuests)
                .where(and(
                    eq(schema.userQuests.userId, userId),
                    eq(schema.userQuests.questId, questId),
                    eq(schema.userQuests.status, 'active')
                ));

            return { success: true, message: "Quest dropped" };
        } catch (error) {
            console.error("Drop quest error:", error);
            return reply.status(500).send({ message: "Failed to drop quest" });
        }
    });

    // POST /api/quests/:id/check
    instance.post('/api/quests/:id/check', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const userId = session.session.userId;
        const { id } = req.params as { id: string };

        try {
            // Get quest details
            const quest = await db.select().from(schema.quests).where(eq(schema.quests.id, parseInt(id))).limit(1);
            if (!quest.length) return reply.status(404).send({ message: "Quest not found" });

            // Get user Github token
            const account = await db.select().from(schema.accounts)
                .where(and(
                    eq(schema.accounts.userId, userId),
                    eq(schema.accounts.providerId, 'github')
                ))
                .limit(1);

            if (!account.length || !account[0].accessToken) {
                return reply.status(400).send({ message: "GitHub not connected" });
            }

            // Get GitHub username from session or user profile (need to ensure we have it)
            // Ideally we should store it in users table more reliably or fetch from account
            // For now, let's fetch profile from GitHub if we don't trust local data, or use user.username

            const user = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
            let username = user[0].username; // This might be their app username, not GitHub.

            // Should fallback to fetching from GitHub /user to be sure
            const ghRes = await fetch("https://api.github.com/user", {
                headers: { Authorization: `Bearer ${account[0].accessToken}`, "User-Agent": "Evergreeners-App" }
            });
            if (ghRes.ok) {
                const ghData = await ghRes.json();
                username = ghData.login;
            }

            if (!username) return reply.status(400).send({ message: "Could not determine GitHub username" });

            const progress = await checkQuestProgress(username, account[0].accessToken, quest[0].repoUrl);

            if (progress.status === 'completed') {
                // Detect whether this is a fresh completion (avoid duplicate emails on re-checks)
                const priorQuestRow = await db.select().from(schema.userQuests)
                    .where(and(eq(schema.userQuests.userId, userId), eq(schema.userQuests.questId, parseInt(id))))
                    .limit(1);
                const wasAlreadyCompleted = priorQuestRow[0]?.status === 'completed';

                // Update DB
                await db.update(schema.userQuests)
                    .set({ status: 'completed', completedAt: new Date(), forkUrl: progress.forkUrl })
                    .where(and(eq(schema.userQuests.userId, userId), eq(schema.userQuests.questId, parseInt(id))));

                // Notify the solver + the quest uploader on fresh completions
                if (!wasAlreadyCompleted) {
                    const appUrl = process.env.APP_URL || 'https://evergreeners.dev';
                    const solverRows = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
                    const solver = solverRows[0];
                    const solverName = solver?.username || solver?.name?.split(' ')[0] || 'A user';

                    // In-app + web push to the solver
                    await createNotification(userId, {
                        type: 'quest',
                        title: 'Quest complete! 🎉',
                        message: `You solved "${quest[0].title}". The community sees the kind of builder you are.`,
                        link: '/quests',
                    });

                    if (solver?.email && solver.emailNotifications === true) {
                        sendQuestCompletedEmail({
                            to: solver.email,
                            name: solver.name || solver.username || 'there',
                            questTitle: quest[0].title,
                            questUrl: `${appUrl}/quests`,
                        }).catch(err => console.error("Quest completed email failed:", err));
                    }

                    if (quest[0].createdBy && quest[0].createdBy !== userId) {
                        const creatorRows = await db.select().from(schema.users).where(eq(schema.users.id, quest[0].createdBy)).limit(1);
                        const creator = creatorRows[0];

                        // In-app + web push to the uploader
                        await createNotification(quest[0].createdBy, {
                            type: 'quest',
                            title: `${solverName} solved your quest ⚡`,
                            message: `Someone just completed "${quest[0].title}", the quest you uploaded.`,
                            link: '/quests',
                        });

                        if (creator?.email && creator.emailNotifications === true) {
                            sendQuestSolvedEmail({
                                to: creator.email,
                                name: creator.name || creator.username || 'there',
                                solverName,
                                questTitle: quest[0].title,
                                questUrl: `${appUrl}/quests`,
                            }).catch(err => console.error("Quest solved email failed:", err));
                        }
                    }
                }

                // Check for speed-runner badge (completed in < 1 hour)
                const myQuestRow = await db.select().from(schema.userQuests)
                    .where(and(eq(schema.userQuests.userId, userId), eq(schema.userQuests.questId, parseInt(id))))
                    .limit(1);
                const isSpeedRunner = myQuestRow[0]?.startedAt
                    ? (Date.now() - new Date(myQuestRow[0].startedAt).getTime()) < 3_600_000
                    : false;

                // Award badges after quest completion
                const completedQuestRows = await db.select().from(schema.userQuests)
                    .where(and(eq(schema.userQuests.userId, userId), eq(schema.userQuests.status, 'completed')));
                const acceptedQuestRows = await db.select().from(schema.userQuests)
                    .where(eq(schema.userQuests.userId, userId));
                const goalRows = await db.select().from(schema.goals).where(eq(schema.goals.userId, userId));
                const completedGoals = goalRows.filter(g => g.completed);
                const userProfile = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
                const profile = userProfile[0];
                const accountCreated = profile?.createdAt ? new Date(profile.createdAt) : new Date();
                const accountAgeDays = Math.floor((Date.now() - accountCreated.getTime()) / 86_400_000);

                const badgeStats = {
                    totalCommits: profile?.totalCommits ?? 0,
                    lateNightCommits: 0,
                    currentStreak: profile?.streak ?? 0,
                    longestStreak: profile?.streak ?? 0,
                    hadBrokenStreak: false,
                    questsCompleted: completedQuestRows.length,
                    questsAccepted: acceptedQuestRows.length,
                    overachieverQuests: 0,
                    goalsCompleted: completedGoals.length,
                    goalsCompletedEarly: 0,
                    accountAgeDays,
                    totalActiveDays: profile?.activeDays ?? 0,
                    isFirstDay: accountAgeDays === 0,
                    isProfilePublic: profile?.isPublic ?? false,
                    isGithubConnected: profile?.isGithubConnected ?? false,
                    hasBio: !!profile?.bio,
                    hasLocation: !!profile?.location,
                    leaderboardRank: null,
                    profileViews: 0,
                    fullYearGreen: false,
                    isNewYearsCommit: false,
                    isLunchBreakCommit: false,
                    isFourAmCommit: false,
                    hasSpeedRunnerQuest: isSpeedRunner,
                    isCountryLeader: false,
                };
                await checkAndAwardBadges(userId, badgeStats);

                // Award points/streak? For now just mark complete.
            } else if (progress.status !== 'error') {
                // status could be 'in_progress', 'not_started'
                // Update forkUrl at least
                if (progress.forkUrl) {
                    await db.update(schema.userQuests)
                        .set({ forkUrl: progress.forkUrl })
                        .where(and(eq(schema.userQuests.userId, userId), eq(schema.userQuests.questId, parseInt(id))));
                }
            }

            return { success: true, progress };

        } catch (error) {
            console.error("Check quest error:", error);
            return reply.status(500).send({ message: "Failed to check quest" });
        }
    });

    // POST /api/quests (Create Quest)
    instance.post('/api/quests', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const userId = session.session.userId;
        const body = req.body as any;

        // Basic validation
        if (!body.title || !body.description || !body.repoUrl || !body.difficulty) {
            return reply.status(400).send({ message: "Missing required fields" });
        }

        const safeRepoUrl = validateGithubRepoUrl(body.repoUrl);
        if (!safeRepoUrl) {
            return reply.status(400).send({ message: "Invalid GitHub URL. Must be https://github.com/<owner>/<repo>." });
        }

        const serverPoints = QUEST_POINTS_BY_DIFFICULTY[body.difficulty];
        if (!serverPoints) {
            return reply.status(400).send({ message: "Invalid difficulty. Must be Easy, Medium, or Hard." });
        }

        try {
            const newQuest = await db.insert(schema.quests).values({
                title: body.title,
                description: body.description,
                repoUrl: safeRepoUrl,
                difficulty: body.difficulty,
                tags: body.tags || [],
                points: serverPoints,
                isOpenQuest: body.isOpenQuest || false,
                createdBy: userId,
            }).returning();

            // Asynchronously dispatch notifications to all users if creator is public
            (async () => {
                try {
                    const submitRows = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
                    if (!submitRows.length || !submitRows[0].isPublic) return;

                    const submitter = submitRows[0];
                    const submitterName = submitter.name || submitter.username || submitter.anonymousName || "A user";
                    const APP_URL = process.env.APP_URL || 'https://evergreeners.dev';
                    const { sendNewQuestEmail } = await import('./lib/email.js');

                    // Let's grab all users who haven't explicitly disabled emails
                    // (Assuming defaults are stored as true or null if missing)
                    const usersToNotify = await db.select().from(schema.users).where(eq(schema.users.emailNotifications, true));
                    const githubAccounts = await db.select({ userId: schema.accounts.userId }).from(schema.accounts).where(eq(schema.accounts.providerId, 'github'));

                    // Send emails sequentially with a 600ms gap to stay under
                    // Resend's rate limit of 2 requests/second.
                    const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

                    for (const user of usersToNotify) {
                        if (user.id === userId || !user.email) continue;

                        const hasGithub = githubAccounts.some(acc => acc.userId === user.id);

                        try {
                            await sendNewQuestEmail({
                                to: user.email,
                                userName: user.name || user.username || "Evergreener",
                                submitterName,
                                questTitle: body.title,
                                questUrl: `${APP_URL}/quests`,
                                hasGithub
                            });
                            console.log(`New quest email queued for ${user.email}`);
                        } catch (err) {
                            console.error(`Failed to email new quest to ${user.email}:`, err);
                        }

                        // Respect Resend's 2 req/sec rate limit
                        await sleep(600);
                    }
                } catch (e) {
                    console.error("Async new quest email dispatch error:", e);
                }
            })();

            return { quest: newQuest[0] };
        } catch (error) {
            console.error("Create quest error:", error);
            return reply.status(500).send({ message: "Failed to create quest" });
        }
    });

    // DELETE /api/quests/:id (only creator can delete)
    instance.delete('/api/quests/:id', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const userId = session.session.userId;
        const { id } = req.params as { id: string };
        const questId = parseInt(id);

        try {
            const quest = await db.select().from(schema.quests).where(eq(schema.quests.id, questId)).limit(1);

            if (!quest.length) {
                return reply.status(404).send({ message: "Quest not found" });
            }

            if (quest[0].createdBy !== userId) {
                return reply.status(403).send({ message: "Only the creator can delete this quest." });
            }

            // Cascade: remove all userQuests entries for this quest first (FK constraint)
            await db.delete(schema.userQuests).where(eq(schema.userQuests.questId, questId));

            // Now delete the quest itself
            await db.delete(schema.quests).where(eq(schema.quests.id, questId));

            return { success: true };
        } catch (error) {
            console.error("Delete quest error:", error);
            return reply.status(500).send({ message: "Failed to delete quest" });
        }
    });

    // PATCH /api/quests/:id (only creator can edit)
    instance.patch('/api/quests/:id', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const userId = session.session.userId;
        const { id } = req.params as { id: string };
        const questId = parseInt(id);
        const body = req.body as any;

        try {
            const quest = await db.select().from(schema.quests).where(eq(schema.quests.id, questId)).limit(1);

            if (!quest.length) return reply.status(404).send({ message: "Quest not found" });
            if (quest[0].createdBy !== userId) return reply.status(403).send({ message: "Only the creator can edit this quest." });

            const updates: Record<string, any> = {};
            if (body.title !== undefined) updates.title = body.title;
            if (body.description !== undefined) updates.description = body.description;
            if (body.repoUrl !== undefined) {
                const safeRepoUrl = validateGithubRepoUrl(body.repoUrl);
                if (!safeRepoUrl) {
                    return reply.status(400).send({ message: "Invalid GitHub URL. Must be https://github.com/<owner>/<repo>." });
                }
                updates.repoUrl = safeRepoUrl;
            }
            if (body.difficulty !== undefined) {
                const serverPoints = QUEST_POINTS_BY_DIFFICULTY[body.difficulty];
                if (!serverPoints) {
                    return reply.status(400).send({ message: "Invalid difficulty. Must be Easy, Medium, or Hard." });
                }
                updates.difficulty = body.difficulty;
                updates.points = serverPoints;
            }
            if (body.tags !== undefined) updates.tags = body.tags;
            if (body.isOpenQuest !== undefined) updates.isOpenQuest = body.isOpenQuest;
            updates.updatedAt = new Date();

            const updated = await db.update(schema.quests).set(updates).where(eq(schema.quests.id, questId)).returning();

            return { quest: updated[0] };
        } catch (error) {
            console.error("Edit quest error:", error);
            return reply.status(500).send({ message: "Failed to edit quest" });
        }
    });

    // GET /api/quests/:id/participants — creator-only, lists everyone who accepted
    instance.get('/api/quests/:id/participants', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: 'Unauthorized' });

        const userId = session.session.userId;
        const { id } = req.params as { id: string };
        const questId = parseInt(id);

        try {
            const quest = await db.select().from(schema.quests)
                .where(eq(schema.quests.id, questId)).limit(1);

            if (!quest.length) return reply.status(404).send({ message: 'Quest not found' });
            if (quest[0].createdBy !== userId) {
                return reply.status(403).send({ message: 'Only the quest creator can view participants.' });
            }

            // All userQuest rows for this quest
            const rows = await db.select().from(schema.userQuests)
                .where(eq(schema.userQuests.questId, questId));

            if (!rows.length) return { participants: [] };

            // Fetch matching user profiles
            const participantIds = rows.map(r => r.userId);
            const allUsers = await db.select({
                id: schema.users.id,
                name: schema.users.name,
                username: schema.users.username,
                image: schema.users.image,
                isPublic: schema.users.isPublic,
                anonymousName: schema.users.anonymousName,
                streak: schema.users.streak,
            }).from(schema.users);

            const userMap = new Map(allUsers.map(u => [u.id, u]));

            const participants = rows.map(row => {
                const user = userMap.get(row.userId);
                let displayName = 'Evergreener';
                let avatar: string | null = null;

                if (user) {
                    if (user.isPublic) {
                        displayName = user.name || user.username || 'Evergreener';
                        avatar = user.image ?? null;
                    } else {
                        displayName = user.anonymousName || `Anonymous`;
                        avatar = null;
                    }
                }

                return {
                    userId: row.userId,
                    displayName,
                    avatar,
                    status: row.status,           // 'active' | 'completed'
                    startedAt: row.startedAt,
                    completedAt: row.completedAt,
                    forkUrl: row.forkUrl,
                    streak: user?.streak ?? 0,
                };
            });

            return { participants };
        } catch (error) {
            console.error('Participants fetch error:', error);
            return reply.status(500).send({ message: 'Failed to fetch participants' });
        }
    });

    // GitHub Proxy Route

    instance.post('/api/github/proxy', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const userId = session.session.userId;
        const account = await db.select().from(schema.accounts)
            .where(and(eq(schema.accounts.userId, userId), eq(schema.accounts.providerId, 'github')))
            .limit(1);

        if (!account.length || !account[0].accessToken) {
            return reply.status(400).send({ message: "GitHub not connected" });
        }

        const { path: proxyPath, method, body } = (req.body || {}) as {
            path?: unknown;
            method?: unknown;
            body?: unknown;
        };

        const validated = validateGitHubProxyRequest(proxyPath, method);
        if (!validated.ok) {
            return reply.status(validated.status).send({ message: validated.error });
        }

        try {
            const sendBody = validated.method !== 'GET' && body !== undefined;
            const res = await fetch(validated.url, {
                method: validated.method,
                redirect: 'manual',
                headers: {
                    Authorization: `Bearer ${account[0].accessToken}`,
                    Accept: 'application/vnd.github.v3+json',
                    ...(sendBody ? { 'Content-Type': 'application/json' } : {})
                },
                body: sendBody ? JSON.stringify(body) : undefined
            });

            // Reject redirects so Authorization headers can never be forwarded off api.github.com
            if (res.status >= 300 && res.status < 400) {
                return reply.status(502).send({ message: "Unexpected redirect from GitHub API" });
            }

            // GitHub sometimes returns 204 No Content for DELETE
            if (res.status === 204) return { success: true };

            const data = await res.json();
            if (!res.ok) {
                return reply.status(res.status).send(data);
            }
            return data;
        } catch (error) {
            console.error("GitHub Proxy error:", error);
            return reply.status(500).send({ message: "Failed to proxy request" });
        }
    });

    instance.get('/api/goals', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const userId = session.session.userId;

        try {
            const userGoals = await db.select().from(schema.goals)
                .where(eq(schema.goals.userId, userId))
                .orderBy(desc(schema.goals.createdAt));
            return { goals: userGoals };
        } catch (error) {
            console.error("Fetch goals error:", error);
            return reply.status(500).send({ message: "Failed to fetch goals" });
        }
    });

    // POST /api/goals
    instance.post('/api/goals', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const userId = session.session.userId;
        const body = req.body as any;

        try {
            // Fetch user stats to initialize goal progress
            const user = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
            let current = body.current || 0;
            const target = parseInt(body.target);

            if (user.length) {
                if (body.type === 'streak') {
                    current = user[0].streak || 0;
                } else if (body.type === 'commits') {
                    // Default to weekly commits logic if title mentions it, or just 0 if generic
                    if (body.title.toLowerCase().includes('weekly') || body.title.toLowerCase().includes('week')) {
                        current = user[0].weeklyCommits || 0;
                    } else {
                        // Could be total commits or daily
                        current = user[0].totalCommits || 0;
                    }
                } else if (body.type === 'commits_monthly') {
                    const contribData = user[0].contributionData as any[] || [];
                    const now = new Date();
                    const cm = now.getUTCMonth();
                    const cy = now.getUTCFullYear();
                    current = contribData.reduce((sum: number, day: any) => {
                        const d = new Date(day.date);
                        return (d.getUTCMonth() === cm && d.getUTCFullYear() === cy)
                            ? sum + (day.contributionCount || 0)
                            : sum;
                    }, 0);
                } else if (body.type === 'commits_yearly') {
                    const contribData = user[0].contributionData as any[] || [];
                    const cy = new Date().getUTCFullYear();
                    current = contribData.reduce((sum: number, day: any) => {
                        const d = new Date(day.date);
                        return d.getUTCFullYear() === cy
                            ? sum + (day.contributionCount || 0)
                            : sum;
                    }, 0);
                } else if (body.type === 'days') {
                    current = user[0].activeDays || 0;
                } else if (body.type === 'projects') {
                    current = user[0].totalProjects || 0;
                }
            }

            const completed = current >= target;

            console.log(`Creating goal: ${body.title}, Type: ${body.type}, Current: ${current}, Target: ${target}, Completed: ${completed}`);

            const newGoal = await db.insert(schema.goals).values({
                userId,
                title: body.title,
                type: body.type,
                target: target,
                current: current,
                dueDate: body.dueDate,
                completed: completed,
            }).returning();

            return { goal: newGoal[0] };
        } catch (error) {
            console.error("Create goal error:", error);
            return reply.status(500).send({ message: "Failed to create goal" });
        }
    });

    // PUT /api/goals/:id
    instance.put('/api/goals/:id', async (req, reply: any) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const userId = session.session.userId;
        const { id } = req.params as { id: string };
        const body = req.body as any;

        try {
            // Verify ownership
            const existingGoal = await db.select().from(schema.goals)
                .where(and(eq(schema.goals.id, parseInt(id)), eq(schema.goals.userId, userId)))
                .limit(1);

            if (!existingGoal.length) return reply.status(404).send({ message: "Goal not found" });
            const goal = existingGoal[0];

            const updateData: any = { updatedAt: new Date() };
            if (body.title !== undefined) updateData.title = body.title;
            if (body.dueDate !== undefined) updateData.dueDate = body.dueDate;

            let newCurrent = goal.current;
            let newTarget = goal.target;

            if (body.current !== undefined) {
                updateData.current = body.current;
                newCurrent = body.current;
            }
            if (body.target !== undefined) {
                updateData.target = body.target;
                newTarget = body.target;
            }

            // Recalculate completed status
            const completed = newCurrent >= newTarget;
            updateData.completed = completed;

            if (body.completed !== undefined) {
                // If explicitly setting completed (e.g. manual checking?), respect it, but usually auto-calc is better for stats
                updateData.completed = body.completed;
            }

            const updatedGoal = await db.update(schema.goals)
                .set(updateData)
                .where(eq(schema.goals.id, parseInt(id)))
                .returning();

            // Award badges after goal update
            const allGoalRows = await db.select().from(schema.goals).where(eq(schema.goals.userId, userId));
            const completedGoals = allGoalRows.filter(g => g.completed);
            const isCompletedEarly = updateData.completed && goal.dueDate
                ? new Date() < new Date(goal.dueDate)
                : false;
            const userProfileRows = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
            const userProfile = userProfileRows[0];
            const accountCreated = userProfile?.createdAt ? new Date(userProfile.createdAt) : new Date();
            const accountAgeDays = Math.floor((Date.now() - accountCreated.getTime()) / 86_400_000);
            const questRows = await db.select().from(schema.userQuests).where(eq(schema.userQuests.userId, userId));
            const completedQuestRows = questRows.filter(q => q.status === 'completed');

            const goalBadgeStats = {
                totalCommits: userProfile?.totalCommits ?? 0,
                lateNightCommits: 0,
                currentStreak: userProfile?.streak ?? 0,
                longestStreak: userProfile?.streak ?? 0,
                hadBrokenStreak: false,
                questsCompleted: completedQuestRows.length,
                questsAccepted: questRows.length,
                overachieverQuests: 0,
                goalsCompleted: completedGoals.length,
                goalsCompletedEarly: isCompletedEarly ? 1 : 0,
                accountAgeDays,
                totalActiveDays: userProfile?.activeDays ?? 0,
                isFirstDay: accountAgeDays === 0,
                isProfilePublic: userProfile?.isPublic ?? false,
                isGithubConnected: userProfile?.isGithubConnected ?? false,
                hasBio: !!userProfile?.bio,
                hasLocation: !!userProfile?.location,
                leaderboardRank: null,
                profileViews: 0,
                fullYearGreen: false,
                isNewYearsCommit: false,
                isLunchBreakCommit: false,
                isFourAmCommit: false,
                hasSpeedRunnerQuest: false,
                isCountryLeader: false,
            };
            await checkAndAwardBadges(userId, goalBadgeStats);

            // Notify user when their goal just got completed (avoid re-notifying)
            if (!goal.completed && updatedGoal[0].completed) {
                await notifyGoalCompletion(userId, {
                    title: updatedGoal[0].title,
                    type: updatedGoal[0].type,
                    target: updatedGoal[0].target,
                    current: updatedGoal[0].current ?? 0,
                });
            }

            return { goal: updatedGoal[0] };
        } catch (error) {
            console.error("Update goal error:", error);
            return reply.status(500).send({ message: "Failed to update goal" });
        }
    });

    // DELETE /api/goals/:id
    instance.delete('/api/goals/:id', async (req, reply: any) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const userId = session.session.userId;
        const { id } = req.params as { id: string };

        try {
            const deleted = await db.delete(schema.goals)
                .where(and(eq(schema.goals.id, parseInt(id)), eq(schema.goals.userId, userId)))
                .returning();

            if (!deleted.length) return reply.status(404).send({ message: "Goal not found" });

            return { success: true };
        } catch (error) {
            console.error("Delete goal error:", error);
            return reply.status(500).send({ message: "Failed to delete goal" });
        }
    });

    // ─── Badge Endpoints ──────────────────────────────────────────────────────────

    // GET /api/badges — all badge definitions
    // Secret badges are hidden unless the requesting user has earned them.
    instance.get('/api/badges', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        let earnedSecretIds = new Set<string>();

        if (session) {
            const earned = await db.select({ badgeId: schema.userBadges.badgeId })
                .from(schema.userBadges)
                .where(eq(schema.userBadges.userId, session.session.userId));
            earnedSecretIds = new Set(earned.map(r => r.badgeId));
        }

        const badges = BADGES.map(badge => {
            if (badge.isSecret && !earnedSecretIds.has(badge.id)) {
                // Redact secret badge details for unearned badges
                return {
                    id: badge.id,
                    name: '???',
                    description: '???',
                    rarity: badge.rarity,
                    category: badge.category,
                    isSecret: true,
                };
            }
            const { check: _check, ...rest } = badge;
            return rest;
        });

        return { badges };
    });

    // GET /api/users/:username/badges — all badges a user has earned
    instance.get('/api/users/:username/badges', async (req, reply) => {
        const { username } = req.params as { username: string };

        try {
            // Resolve user
            const userRows = await db.select({ id: schema.users.id, isPublic: schema.users.isPublic })
                .from(schema.users)
                .where(eq(schema.users.username, username))
                .limit(1);

            if (!userRows.length) {
                return reply.status(404).send({ message: 'User not found' });
            }

            const targetUser = userRows[0];

            // Allow the owner to see their own badges even if profile is private
            const session = await getSessionFromRequest(req);
            const isOwner = session?.session.userId === targetUser.id;

            if (!targetUser.isPublic && !isOwner) {
                return reply.status(403).send({ message: 'Profile is private' });
            }

            if (isOwner) {
                const userProfileRows = await db.select().from(schema.users).where(eq(schema.users.id, targetUser.id)).limit(1);
                const profile = userProfileRows[0];
                const questRows = await db.select().from(schema.userQuests).where(eq(schema.userQuests.userId, targetUser.id));
                const completedQuestRows = questRows.filter(q => q.status === 'completed');
                const goalRows = await db.select().from(schema.goals).where(eq(schema.goals.userId, targetUser.id));
                const completedGoals = goalRows.filter(g => g.completed);
                const accountCreated = profile?.createdAt ? new Date(profile.createdAt) : new Date();
                const accountAgeDays = Math.floor((Date.now() - accountCreated.getTime()) / 86_400_000);

                const badgeStats = {
                    totalCommits: profile?.totalCommits ?? 0,
                    lateNightCommits: 0,
                    currentStreak: profile?.streak ?? 0,
                    longestStreak: profile?.streak ?? 0,
                    hadBrokenStreak: false,
                    questsCompleted: completedQuestRows.length,
                    questsAccepted: questRows.length,
                    overachieverQuests: 0,
                    goalsCompleted: completedGoals.length,
                    goalsCompletedEarly: 0,
                    accountAgeDays,
                    totalActiveDays: profile?.activeDays ?? 0,
                    isFirstDay: accountAgeDays === 0,
                    isProfilePublic: profile?.isPublic ?? false,
                    isGithubConnected: profile?.isGithubConnected ?? false,
                    hasBio: !!profile?.bio,
                    hasLocation: !!profile?.location,
                    leaderboardRank: profile?.bestRank ?? null,
                    profileViews: 0,
                    fullYearGreen: false,
                    isNewYearsCommit: false,
                    isLunchBreakCommit: false,
                    isFourAmCommit: false,
                    hasSpeedRunnerQuest: false,
                    isCountryLeader: false,
                };
                await checkAndAwardBadges(targetUser.id, badgeStats);
            }

            // Fetch earned badge rows
            const earnedRows = await db.select()
                .from(schema.userBadges)
                .where(eq(schema.userBadges.userId, targetUser.id));

            const earnedIds = new Set(earnedRows.map(r => r.badgeId));

            // Hydrate with badge definition data; redact unearned secrets
            const badges = BADGES.map(badge => {
                const row = earnedRows.find(r => r.badgeId === badge.id);
                const earned = !!row;

                if (badge.isSecret && !earned) {
                    return {
                        id: badge.id,
                        name: '???',
                        description: '???',
                        rarity: badge.rarity,
                        category: badge.category,
                        isSecret: true,
                        earned: false,
                        earnedAt: null,
                    };
                }

                const { check: _check, ...rest } = badge;
                return {
                    ...rest,
                    earned,
                    earnedAt: row?.earnedAt ?? null,
                };
            });

            return { badges, earnedCount: earnedIds.size, totalCount: BADGES.length };
        } catch (error) {
            console.error('Fetch user badges error:', error);
            return reply.status(500).send({ message: 'Failed to fetch badges' });
        }
    });

    // GET /api/notifications — in-app notifications for the current user
    instance.get('/api/notifications', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        try {
            const rows = await db.select()
                .from(schema.notifications)
                .where(eq(schema.notifications.userId, session.session.userId))
                .orderBy(desc(schema.notifications.createdAt))
                .limit(50);

            return {
                notifications: rows.map((n) => ({
                    id: n.id,
                    type: n.type,
                    title: n.title,
                    message: n.message,
                    read: n.read,
                    link: n.link || undefined,
                    createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : new Date().toISOString(),
                })),
            };
        } catch (error) {
            console.error('Fetch notifications error:', error);
            return reply.status(500).send({ message: 'Failed to fetch notifications' });
        }
    });

    // POST /api/notifications/:id/read — mark a single notification as read
    instance.post('/api/notifications/:id/read', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const { id } = req.params as { id: string };
        try {
            await db.update(schema.notifications)
                .set({ read: true })
                .where(and(
                    eq(schema.notifications.id, parseInt(id)),
                    eq(schema.notifications.userId, session.session.userId),
                ));
            return { success: true };
        } catch (error) {
            console.error('Mark notification read error:', error);
            return reply.status(500).send({ message: 'Failed to mark notification as read' });
        }
    });

    // POST /api/notifications/mark-all-read — mark every notification as read
    instance.post('/api/notifications/mark-all-read', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        try {
            await db.update(schema.notifications)
                .set({ read: true })
                .where(eq(schema.notifications.userId, session.session.userId));
            return { success: true };
        } catch (error) {
            console.error('Mark all notifications read error:', error);
            return reply.status(500).send({ message: 'Failed to mark notifications as read' });
        }
    });

    // GET /api/push/vapid-public-key — VAPID public key for the browser to subscribe
    instance.get('/api/push/vapid-public-key', async (_req, reply) => {
        const publicKey = getVapidPublicKey();
        if (!publicKey) return reply.status(503).send({ message: 'Web push is not configured' });
        return { publicKey };
    });

    // POST /api/push/subscribe — store a push subscription for the current user
    instance.post('/api/push/subscribe', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const body = (req.body ?? {}) as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
        if (!body?.endpoint || !body?.keys?.p256dh || !body?.keys?.auth) {
            return reply.status(400).send({ message: 'Invalid push subscription' });
        }

        try {
            await db.insert(schema.pushSubscriptions)
                .values({
                    userId: session.session.userId,
                    endpoint: body.endpoint,
                    p256dh: body.keys.p256dh,
                    auth: body.keys.auth,
                })
                .onConflictDoNothing();
            return { success: true };
        } catch (error) {
            console.error('Push subscribe error:', error);
            return reply.status(500).send({ message: 'Failed to save push subscription' });
        }
    });

    // POST /api/push/unsubscribe — remove push subscriptions (optionally a specific endpoint)
    instance.post('/api/push/unsubscribe', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const body = (req.body ?? {}) as { endpoint?: string };
        try {
            if (body?.endpoint) {
                await db.delete(schema.pushSubscriptions)
                    .where(and(
                        eq(schema.pushSubscriptions.userId, session.session.userId),
                        eq(schema.pushSubscriptions.endpoint, body.endpoint),
                    ));
            } else {
                await db.delete(schema.pushSubscriptions)
                    .where(eq(schema.pushSubscriptions.userId, session.session.userId));
            }
            return { success: true };
        } catch (error) {
            console.error('Push unsubscribe error:', error);
            return reply.status(500).send({ message: 'Failed to remove push subscription' });
        }
    });

    // PUT /api/user/notifications — toggle email notification preference
    instance.put('/api/user/notifications', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const userId = session.session.userId;
        const body = req.body as any;

        if (typeof body.emailNotifications !== 'boolean') {
            return reply.status(400).send({ message: 'emailNotifications must be a boolean' });
        }

        try {
            await db.update(schema.users)
                .set({ emailNotifications: body.emailNotifications, updatedAt: new Date() })
                .where(eq(schema.users.id, userId));

            return { success: true, emailNotifications: body.emailNotifications };
        } catch (error) {
            console.error('Notifications update error:', error);
            return reply.status(500).send({ message: 'Failed to update notification setting' });
        }
    });

    // POST /api/user/welcome-email — called from frontend after a brand-new email sign-up
    instance.post('/api/user/welcome-email', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const userId = session.session.userId;

        try {
            const userRows = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
            if (!userRows.length) return reply.status(404).send({ message: 'User not found' });

            const user = userRows[0];
            if (!user.email) return reply.status(400).send({ message: 'No email address on file' });

            await sendWelcomeEmail(user.email, user.name || user.username || 'Developer');
            return { success: true };
        } catch (error) {
            console.error('Welcome email error:', error);
            // Don't fail loudly — email is best-effort
            return { success: false, message: String(error) };
        }
    });
});

server.get('/', async (request, reply) => {
    const appUrl = process.env.APP_URL || 'https://evergreeners.dev';
    return reply.redirect(appUrl);
});

// ─── Dev-only email test routes ───────────────────────────────────────────────
// ─── Dev-only email test routes ───────────────────────────────────────────────
// NOT active in production. Use these to preview emails without creating accounts.
//
//   Welcome email:
//   GET http://localhost:3000/api/dev/test-welcome?to=you@gmail.com
//
//   Daily digest (pulls your REAL stats from the DB automatically):
//   GET http://localhost:3000/api/dev/test-streak?to=you@gmail.com
//   Override stats manually:
//   GET http://localhost:3000/api/dev/test-streak?to=you@gmail.com&committed=true&streak=14
//
const programmersDayApprovedYears = new Set<number>();

// 1-Click Admin Approval route for Programmer's Day Broadcast (signed HMAC token)
server.get('/api/admin/approve-programmers-day', async (req, reply) => {
    const query = req.query as { token?: string; year?: string };
    const year = query.year ? parseInt(query.year, 10) : new Date().getFullYear();
    const { verifyProgrammersDayToken, sendProgrammersDayEmail } = await import('./lib/email.js');

    if (!verifyProgrammersDayToken(year, query.token)) {
        return reply.status(403).type('text/html').send(`
            <!DOCTYPE html>
            <html>
            <head><title>Unauthorized · Evergreeners</title><meta name="viewport" content="width=device-width, initial-scale=1"></head>
            <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #09090b; color: #f4f4f5; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px;">
                <div style="background: #18181b; border: 1px solid #27272a; border-radius: 16px; padding: 32px; max-width: 480px; width: 100%; text-align: center;">
                    <h2 style="color: #ef4444; margin-top: 0;">Invalid or Expired Approval Token</h2>
                    <p style="color: #a1a1aa; font-size: 14px; line-height: 1.6;">This approval link is invalid or has expired. Please check your admin dashboard.</p>
                    <a href="${process.env.APP_URL || 'https://evergreeners.dev'}/admin" style="display: inline-block; background: #27272a; color: #fff; padding: 10px 20px; border-radius: 8px; text-decoration: none; font-weight: 600; margin-top: 16px;">Open Admin Dashboard</a>
                </div>
            </body>
            </html>
        `);
    }

    if (programmersDayApprovedYears.has(year)) {
        return reply.type('text/html').send(`
            <!DOCTYPE html>
            <html>
            <head><title>Already Approved · Evergreeners</title><meta name="viewport" content="width=device-width, initial-scale=1"></head>
            <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #09090b; color: #f4f4f5; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px;">
                <div style="background: #18181b; border: 1px solid #27272a; border-radius: 16px; padding: 32px; max-width: 480px; width: 100%; text-align: center;">
                    <div style="font-size: 40px; margin-bottom: 12px;">✅</div>
                    <h2 style="color: #39d353; margin-top: 0;">Already Broadcasted for ${year}</h2>
                    <p style="color: #a1a1aa; font-size: 14px; line-height: 1.6;">The Programmer's Day celebration broadcast for ${year} has already been approved and sent to all users.</p>
                    <a href="${process.env.APP_URL || 'https://evergreeners.dev'}/admin" style="display: inline-block; background: #39d353; color: #000; padding: 12px 24px; border-radius: 9999px; text-decoration: none; font-weight: 700; margin-top: 16px;">Return to Admin Dashboard</a>
                </div>
            </body>
            </html>
        `);
    }

    const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

    try {
        const allUsers = await db.select().from(schema.users)
            .where(isNotNull(schema.users.email));

        let sent = 0;
        let failed = 0;

        for (const u of allUsers) {
            if (!u.email) continue;
            try {
                await sendProgrammersDayEmail({
                    to: u.email,
                    name: u.name || u.username || 'Dev',
                    username: u.username || '',
                    streak: u.streak || 0,
                    todayCommits: u.todayCommits || 0,
                    totalCommits: u.totalCommits || 0,
                    weeklyCommits: u.weeklyCommits || 0,
                    isGithubConnected: u.isGithubConnected || false,
                });
                sent++;
            } catch (e: any) {
                console.error(`Failed to send Programmer's Day email to ${u.email}:`, e);
                failed++;
            }
            await sleep(600);
        }

        programmersDayApprovedYears.add(year);

        return reply.type('text/html').send(`
            <!DOCTYPE html>
            <html>
            <head><title>Broadcast Approved · Evergreeners</title><meta name="viewport" content="width=device-width, initial-scale=1"></head>
            <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #09090b; color: #f4f4f5; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px;">
                <div style="background: #18181b; border: 1px solid #27272a; border-radius: 16px; padding: 36px; max-width: 520px; width: 100%; text-align: center;">
                    <div style="font-size: 48px; margin-bottom: 12px;">🎉</div>
                    <h2 style="color: #39d353; margin: 0 0 12px; font-size: 24px;">Programmer's Day Broadcast Sent!</h2>
                    <p style="color: #a1a1aa; font-size: 15px; line-height: 1.6; margin: 0 0 20px;">
                        You successfully approved and sent the Day 256 celebration email to developers on Evergreeners.
                    </p>
                    <div style="background: #27272a; border-radius: 10px; padding: 16px; margin-bottom: 24px; text-align: left;">
                        <div style="display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 14px;">
                            <span style="color: #a1a1aa;">Successfully Sent:</span>
                            <strong style="color: #39d353;">${sent}</strong>
                        </div>
                        <div style="display: flex; justify-content: space-between; font-size: 14px;">
                            <span style="color: #a1a1aa;">Failed:</span>
                            <strong style="color: ${failed > 0 ? '#ef4444' : '#a1a1aa'};">${failed}</strong>
                        </div>
                    </div>
                    <a href="${process.env.APP_URL || 'https://evergreeners.dev'}/admin" style="display: inline-block; background: #39d353; color: #000; padding: 14px 28px; border-radius: 9999px; text-decoration: none; font-weight: 700; font-size: 14px;">
                        Back to Admin Dashboard
                    </a>
                </div>
            </body>
            </html>
        `);
    } catch (err: any) {
        console.error("Programmer's Day broadcast approval error:", err);
        return reply.status(500).type('text/html').send(`
            <h2>Error during broadcast</h2>
            <p>An unexpected error occurred while processing the broadcast. Check server logs for details.</p>
        `);
    }
});

if (process.env.NODE_ENV === 'development') {
    server.register(async (devInstance) => {
        devInstance.addHook('preHandler', requireAdmin);

        // Test welcome email
        devInstance.get('/api/dev/test-welcome', async (req, reply) => {
            const { to, name } = req.query as { to?: string; name?: string };

            if (!to) {
                return reply.status(400).send({
                    error: 'Missing ?to= query param',
                    example: '/api/dev/test-welcome?to=you@gmail.com&name=Adam'
                });
            }

            try {
                // Try to find the real user name from DB
                const userRow = await db.select().from(schema.users)
                    .where(eq(schema.users.email, to)).limit(1);
                const displayName = name || userRow[0]?.name || userRow[0]?.username || 'there';

                const result = await sendWelcomeEmail(to, displayName);
                return {
                    success: true,
                    message: `Welcome email sent to ${to}`,
                    resendId: (result as any)?.data?.id
                };
            } catch (err: any) {
                return reply.status(500).send({ success: false, error: err.message });
            }
        });

        // Test daily digest — pulls REAL stats from DB when the email matches a user
        devInstance.get('/api/dev/test-streak', async (req, reply) => {
            const query = req.query as {
                to?: string;
                committed?: string;   // 'true' to simulate a committed day
                streak?: string;      // override streak count
            };

            if (!query.to) {
                return reply.status(400).send({
                    error: 'Missing ?to= query param',
                    example: '/api/dev/test-streak?to=you@gmail.com'
                });
            }

            const { sendDailyDigestEmail } = await import('./lib/email.js');

            try {
                // Look up actual user stats from DB by email
                const userRow = await db.select().from(schema.users)
                    .where(eq(schema.users.email, query.to)).limit(1);

                const user = userRow[0];

                // Use real DB stats if found, fall back to test defaults if not
                const realStreak = user?.streak ?? 0;
                const realToday = user?.todayCommits ?? 0;
                const realTotal = user?.totalCommits ?? 0;
                const realWeekly = user?.weeklyCommits ?? 0;
                const realName = user?.name || user?.username || 'Dev';
                const realUsername = user?.username || 'github-user';

                // Allow manual overrides via query params
                const overrideCommitted = query.committed === 'true';
                const overrideStreak = query.streak ? parseInt(query.streak) : null;

                const finalStreak = overrideStreak ?? realStreak;
                // If ?committed=true override is passed, simulate 5 commits today
                const finalToday = query.committed !== undefined
                    ? (overrideCommitted ? 5 : 0)
                    : realToday;

                // If user exists, dynamically get or generate their competitive AI insight to preview
                const realEyeInsight = user ? await getOrGenerateEyeInsight(user.id) : null;

                const result = await sendDailyDigestEmail({
                    to: query.to,
                    name: realName,
                    username: realUsername,
                    streak: finalStreak,
                    todayCommits: finalToday,
                    totalCommits: realTotal,
                    weeklyCommits: realWeekly,
                    eyeInsight: realEyeInsight,
                });

                return {
                    success: true,
                    message: `Daily digest sent to ${query.to}`,
                    stats: {
                        source: user ? 'database (real stats)' : 'defaults (no user found for this email)',
                        streak: finalStreak,
                        todayCommits: finalToday,
                        totalCommits: realTotal,
                        weeklyCommits: realWeekly,
                        mode: finalToday > 0 ? 'committed — celebration email' : 'no commits — warning email'
                    },
                    resendId: (result as any)?.data?.id
                };
            } catch (err: any) {
                return reply.status(500).send({ success: false, error: err.message });
            }
        });

        // Test Programmer's Day email (Day 256)
        devInstance.get('/api/dev/test-programmers-day', async (req, reply) => {
            const query = req.query as {
                to?: string;
                name?: string;
                streak?: string;
                todayCommits?: string;
            };

            const targetEmail = query.to || 'muhammadadamualiyu33@gmail.com';

            const { sendProgrammersDayEmail } = await import('./lib/email.js');

            try {
                const userRow = await db.select().from(schema.users)
                    .where(eq(schema.users.email, targetEmail)).limit(1);
                const user = userRow[0];

                const realStreak = user?.streak ?? 0;
                const realToday = user?.todayCommits ?? 0;
                const realTotal = user?.totalCommits ?? 0;
                const realName = query.name || user?.name || user?.username || 'Dev';
                const realUsername = user?.username || '';

                const finalStreak = query.streak ? parseInt(query.streak) : realStreak;
                const finalToday = query.todayCommits ? parseInt(query.todayCommits) : realToday;

                const result = await sendProgrammersDayEmail({
                    to: targetEmail,
                    name: realName,
                    username: realUsername,
                    streak: finalStreak,
                    todayCommits: finalToday,
                    totalCommits: realTotal,
                    isGithubConnected: user?.isGithubConnected ?? false,
                });

                return {
                    success: true,
                    message: `Programmer's Day email sent to ${targetEmail}`,
                    resendId: (result as any)?.data?.id,
                    stats: {
                        name: realName,
                        username: realUsername,
                        streak: finalStreak,
                        todayCommits: finalToday,
                        totalCommits: realTotal,
                    }
                };
            } catch (err: any) {
                return reply.status(500).send({ success: false, error: err.message });
            }
        });

        // Test route: send Programmer's Day admin approval notification email to verify template & links
        devInstance.get('/api/dev/test-programmers-day-admin-approval', async (req, reply) => {
            const query = req.query as { to?: string };
            const targetEmail = query.to || 'muhammadadamualiyu33@gmail.com';
            const { sendProgrammersDayAdminApprovalEmail, getProgrammersDayToken } = await import('./lib/email.js');

            const year = new Date().getFullYear();
            const token = getProgrammersDayToken(year);
            const appUrl = process.env.APP_URL || 'https://evergreeners.dev';
            const approvalUrl = `${appUrl}/api/admin/approve-programmers-day?token=${token}&year=${year}`;
            const adminDashboardUrl = `${appUrl}/admin`;

            const allAccountsCount = (await db.select({ count: sql<number>`count(*)::int` })
                .from(schema.users)
                .where(isNotNull(schema.users.email)))[0]?.count || 0;

            try {
                const res = await sendProgrammersDayAdminApprovalEmail({
                    to: targetEmail,
                    year,
                    totalEligibleUsers: allAccountsCount,
                    approvalUrl,
                    adminDashboardUrl,
                    dateLabel: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'Africa/Lagos' }),
                });

                return {
                    success: true,
                    message: `Programmer's Day admin approval email sent to ${targetEmail}`,
                    resendId: (res as any)?.data?.id,
                    approvalUrl,
                    totalEligibleUsers: allAccountsCount,
                };
            } catch (err: any) {
                return reply.status(500).send({ success: false, error: err.message });
            }
        });
    });

    console.log('📧 Dev email test routes active (admin-authenticated, NODE_ENV=development only)');
}

// ── COMMUNITY ENDPOINTS ──
server.register(async (instance) => {
    // GET /api/community/stories
    instance.get('/api/community/stories', async (req, reply) => {
        try {
            const session = await getSessionFromRequest(req);
            let isAdmin = false;

            if (session) {
                const [user] = await db.select().from(schema.users).where(eq(schema.users.id, session.session.userId)).limit(1);
                isAdmin = user?.role === 'admin';
            }

            const query = db.select().from(schema.communityStories);

            if (!isAdmin) {
                query.where(eq(schema.communityStories.approved, true));
            }

            const allStories = await query.orderBy(desc(schema.communityStories.createdAt));
            return { stories: allStories, isAdmin };
        } catch (error) {
            console.error("Fetch stories error:", error);
            return reply.status(500).send({ message: "Failed to fetch stories" });
        }
    });

    // POST /api/community/stories
    instance.post(
        '/api/community/stories',
        { config: { rateLimit: { max: 5, timeWindow: '15 minutes' } } },
        async (req, reply) => {
        const body = req.body as any;
        if (!body.name || !body.handle || !body.platform || !body.quote) {
            return reply.status(400).send({ message: "Missing required fields" });
        }

        try {
            const session = await getSessionFromRequest(req);
            const userId = session?.session.userId;
            let email = body.email;
            let image = body.image;

            // Only link userId when authenticated via session (never trust unverified body.email)
            if (session && userId) {
                const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
                if (user) {
                    email = email || user.email;
                    if (!image) image = user.image;
                }
            }

            const [newStory] = await db.insert(schema.communityStories).values({
                userId,
                email: email,
                name: body.name,
                handle: body.handle,
                platform: body.platform,
                role: body.role,
                quote: body.quote,
                image: image || `https://ui-avatars.com/api/?name=${encodeURIComponent(body.name)}&background=random`,
                featured: false,
                approved: false, // Moderation required
            } as any).returning();

            // Notify Admins
            try {
                const admins = await db.select({ email: schema.users.email })
                    .from(schema.users)
                    .where(eq(schema.users.role, 'admin'));

                const adminEmails = admins.map(a => a.email).filter(Boolean) as string[];

                if (adminEmails.length > 0) {
                    const { sendAdminStorySubmittedEmail } = await import('./lib/email.js');
                    await sendAdminStorySubmittedEmail(adminEmails, body.name, body.quote);
                }
            } catch (emailErr) {
                console.error("Failed to notify admins of new story:", emailErr);
            }

            return { success: true, story: newStory };
        } catch (error) {
            console.error("Submit story error:", error);
            return reply.status(500).send({ message: "Failed to submit story" });
        }
    });

    // Admin-only moderation endpoints
    instance.register(async (adminInstance) => {
        adminInstance.addHook('preHandler', async (req, reply) => {
            const session = await getSessionFromRequest(req);
            if (!session) return reply.status(401).send({ message: "Unauthorized" });

            const [user] = await db.select().from(schema.users).where(eq(schema.users.id, session.session.userId)).limit(1);
            if (user?.role !== 'admin') return reply.status(403).send({ message: "Forbidden" });
        });

        // PATCH /api/community/stories/:id/approve
        adminInstance.patch<{ Params: { id: string } }>('/api/community/stories/:id/approve', async (req, reply) => {
            try {
                const id = parseInt(req.params.id);
                const [story] = await db.update(schema.communityStories)
                    .set({ approved: true })
                    .where(eq(schema.communityStories.id, id))
                    .returning();

                if (story && story.email) {
                    // Send notification email
                    const { sendStoryPublishedEmail } = await import('./lib/email.js');
                    await sendStoryPublishedEmail(story.email, story.name);
                }

                return { success: true, story };
            } catch (error) {
                console.error("Approve story error:", error);
                return reply.status(500).send({ message: "Failed to approve story" });
            }
        });

        // PATCH /api/community/stories/:id/toggle-hero
        adminInstance.patch<{ Params: { id: string } }>('/api/community/stories/:id/toggle-hero', async (req, reply) => {
            try {
                const id = parseInt(req.params.id);
                const [story] = await db.select().from(schema.communityStories).where(eq(schema.communityStories.id, id)).limit(1);

                if (!story) return reply.status(404).send({ message: "Story not found" });

                const [updated] = await db.update(schema.communityStories)
                    .set({ heroFeatured: !story.heroFeatured })
                    .where(eq(schema.communityStories.id, id))
                    .returning();

                return { success: true, story: updated };
            } catch (error) {
                console.error("Toggle hero error:", error);
                return reply.status(500).send({ message: "Failed to toggle hero" });
            }
        });

        // PATCH /api/community/stories/:id/toggle-featured
        adminInstance.patch<{ Params: { id: string } }>('/api/community/stories/:id/toggle-featured', async (req, reply) => {
            try {
                const id = parseInt(req.params.id);
                const [story] = await db.select().from(schema.communityStories).where(eq(schema.communityStories.id, id)).limit(1);

                if (!story) return reply.status(404).send({ message: "Story not found" });

                const [updated] = await db.update(schema.communityStories)
                    .set({ featured: !story.featured })
                    .where(eq(schema.communityStories.id, id))
                    .returning();

                return { success: true, story: updated };
            } catch (error) {
                console.error("Toggle featured error:", error);
                return reply.status(500).send({ message: "Failed to toggle featured" });
            }
        });

        // DELETE /api/community/stories/:id
        adminInstance.delete<{ Params: { id: string } }>('/api/community/stories/:id', async (req, reply) => {
            try {
                const id = parseInt(req.params.id);
                await db.delete(schema.communityStories).where(eq(schema.communityStories.id, id));
                return { success: true };
            } catch (error) {
                console.error("Delete story error:", error);
                return reply.status(500).send({ message: "Failed to delete story" });
            }
        });

        // ── Academy Management (admin) ──────────────────────────────────────

        // GET /api/admin/academy/summary — dashboard stats
        adminInstance.get('/api/admin/academy/summary', async (_req, reply) => {
            try {
                const waitlistCount = (await db.select({ count: sql<number>`count(*)::int` }).from(schema.academyWaitlist))[0]?.count || 0;
                const lessonCount = (await db.select({ count: sql<number>`count(*)::int` }).from(schema.academyLessons))[0]?.count || 0;

                const statusRows = await db.select({
                    status: schema.users.academyStatus,
                    count: sql<number>`count(*)::int`,
                })
                    .from(schema.users)
                    .where(and(
                        isNotNull(schema.users.academyStatus),
                        ne(schema.users.academyStatus, 'none'),
                        ne(schema.users.academyStatus, 'audit_completed')
                    ))
                    .groupBy(schema.users.academyStatus);

                const reviewStats = await db.select({
                    avgScore: sql<number>`round(avg(${schema.academyReviews.score}))::int`,
                    count: sql<number>`count(*)::int`,
                }).from(schema.academyReviews);

                const byStatus: Record<string, number> = {};
                for (const r of statusRows) byStatus[r.status || 'unknown'] = r.count;

                return {
                    success: true,
                    summary: {
                        waitlistCount,
                        lessonCount,
                        graduates: byStatus['graduated'] || 0,
                        enrolled: byStatus['enrolled'] || 0,
                        premium: byStatus['premium'] || 0,
                        reviewsSubmitted: reviewStats[0]?.count || 0,
                        avgReviewScore: reviewStats[0]?.avgScore || 0,
                    }
                };
            } catch (error) {
                console.error("Academy admin summary error:", error);
                return reply.status(500).send({ message: "Failed to load academy summary" });
            }
        });

        // GET /api/admin/academy/students — full cohort roster w/ progress + PR score
        adminInstance.get('/api/admin/academy/students', async (_req, reply) => {
            try {
                const lessonCount = (await db.select({ count: sql<number>`count(*)::int` }).from(schema.academyLessons))[0]?.count || 0;
                const students = await db.select({
                    id: schema.users.id,
                    name: schema.users.name,
                    email: schema.users.email,
                    username: schema.users.username,
                    image: schema.users.image,
                    academyStatus: schema.users.academyStatus,
                    academyJoinedAt: schema.users.academyJoinedAt,
                    academyPrUrl: schema.users.academyPrUrl,
                    academyCertId: schema.users.academyCertId,
                    academyLessonsCompleted: schema.users.academyLessonsCompleted,
                    academyLastActiveAt: schema.users.academyLastActiveAt,
                })
                    .from(schema.users)
                    .where(and(
                        isNotNull(schema.users.academyStatus),
                        ne(schema.users.academyStatus, 'none'),
                        ne(schema.users.academyStatus, 'audit_completed')
                    ))
                    .orderBy(desc(schema.users.academyJoinedAt));

                const reviewRows = await db.select({
                    userId: schema.academyReviews.userId,
                    score: schema.academyReviews.score,
                    checkedAt: schema.academyReviews.checkedAt,
                })
                    .from(schema.academyReviews)
                    .orderBy(desc(schema.academyReviews.checkedAt));
                const latestScore = new Map<string, number>();
                for (const r of reviewRows) {
                    if (!latestScore.has(r.userId)) latestScore.set(r.userId, r.score);
                }

                return {
                    success: true,
                    students: students.map(s => ({
                        ...s,
                        prScore: latestScore.get(s.id) ?? null,
                        totalLessons: lessonCount,
                    })),
                };
            } catch (error) {
                console.error("Academy admin students error:", error);
                return reply.status(500).send({ message: "Failed to load academy students" });
            }
        });

        // PATCH /api/admin/academy/students/:userId — update status / progress fields
        adminInstance.patch<{ Params: { userId: string } }>('/api/admin/academy/students/:userId', async (req, reply) => {
            try {
                const { userId } = req.params;
                const body = (req.body || {}) as {
                    status?: string;
                    lessonsCompleted?: number;
                    prUrl?: string | null;
                    certId?: string | null;
                };

                const allowedStatus = ['none', 'audit_completed', 'enrolled', 'premium', 'graduated'];
                if (body.status !== undefined && !allowedStatus.includes(body.status)) {
                    return reply.status(400).send({ message: "Invalid academy status" });
                }

                const set: Record<string, unknown> = { updatedAt: new Date() };
                if (body.status !== undefined) set.academyStatus = body.status;
                if (body.lessonsCompleted !== undefined) set.academyLessonsCompleted = body.lessonsCompleted;
                if (body.prUrl !== undefined) set.academyPrUrl = body.prUrl;
                if (body.certId !== undefined) set.academyCertId = body.certId;

                const [updated] = await db.update(schema.users)
                    .set(set)
                    .where(eq(schema.users.id, userId))
                    .returning({
                        id: schema.users.id,
                        name: schema.users.name,
                        academyStatus: schema.users.academyStatus,
                        academyLessonsCompleted: schema.users.academyLessonsCompleted,
                        academyPrUrl: schema.users.academyPrUrl,
                        academyCertId: schema.users.academyCertId,
                    });

                if (!updated) return reply.status(404).send({ message: "Student not found" });
                return { success: true, student: updated };
            } catch (error) {
                console.error("Academy admin student update error:", error);
                return reply.status(500).send({ message: "Failed to update student" });
            }
        });

        // GET /api/admin/academy/lessons — manage curriculum
        adminInstance.get('/api/admin/academy/lessons', async (_req, reply) => {
            try {
                const lessons = await db.select()
                    .from(schema.academyLessons)
                    .orderBy(schema.academyLessons.sortOrder);
                return { success: true, lessons };
            } catch (error) {
                console.error("Academy admin lessons error:", error);
                return reply.status(500).send({ message: "Failed to load lessons" });
            }
        });

        // POST /api/admin/academy/lessons — create a lesson
        adminInstance.post('/api/admin/academy/lessons', async (req, reply) => {
            try {
                const b = (req.body || {}) as Record<string, unknown>;
                const id = String(b.id || '').trim();
                if (!id) return reply.status(400).send({ message: "Lesson id is required" });
                if (!b.title) return reply.status(400).send({ message: "Lesson title is required" });

                await db.insert(schema.academyLessons).values({
                    id,
                    week: Number(b.week) || 1,
                    weekTitle: String(b.weekTitle || ''),
                    title: String(b.title),
                    duration: String(b.duration || ''),
                    description: String(b.description || ''),
                    content: String(b.content || ''),
                    lab: String(b.lab || ''),
                    sortOrder: Number(b.sortOrder) || 0,
                }).onConflictDoNothing();

                return { success: true };
            } catch (error) {
                console.error("Academy admin lesson create error:", error);
                return reply.status(500).send({ message: "Failed to create lesson" });
            }
        });

        // PUT /api/admin/academy/lessons/:id — update a lesson
        adminInstance.put<{ Params: { id: string } }>('/api/admin/academy/lessons/:id', async (req, reply) => {
            try {
                const { id } = req.params;
                const b = (req.body || {}) as Record<string, unknown>;

                const set: Record<string, unknown> = {};
                if (b.week !== undefined) set.week = Number(b.week);
                if (b.weekTitle !== undefined) set.weekTitle = String(b.weekTitle);
                if (b.title !== undefined) set.title = String(b.title);
                if (b.duration !== undefined) set.duration = String(b.duration);
                if (b.description !== undefined) set.description = String(b.description);
                if (b.content !== undefined) set.content = String(b.content);
                if (b.lab !== undefined) set.lab = String(b.lab);
                if (b.sortOrder !== undefined) set.sortOrder = Number(b.sortOrder);

                const [updated] = await db.update(schema.academyLessons)
                    .set(set)
                    .where(eq(schema.academyLessons.id, id))
                    .returning();
                if (!updated) return reply.status(404).send({ message: "Lesson not found" });
                return { success: true, lesson: updated };
            } catch (error) {
                console.error("Academy admin lesson update error:", error);
                return reply.status(500).send({ message: "Failed to update lesson" });
            }
        });

        // DELETE /api/admin/academy/lessons/:id — remove a lesson
        adminInstance.delete<{ Params: { id: string } }>('/api/admin/academy/lessons/:id', async (req, reply) => {
            try {
                await db.delete(schema.academyLessons).where(eq(schema.academyLessons.id, req.params.id));
                return { success: true };
            } catch (error) {
                console.error("Academy admin lesson delete error:", error);
                return reply.status(500).send({ message: "Failed to delete lesson" });
            }
        });

        // GET /api/admin/academy/waitlist — full waitlist
        adminInstance.get('/api/admin/academy/waitlist', async (_req, reply) => {
            try {
                const rows = await db.select().from(schema.academyWaitlist).orderBy(desc(schema.academyWaitlist.createdAt));
                return { success: true, waitlist: rows };
            } catch (error) {
                console.error("Academy admin waitlist error:", error);
                return reply.status(500).send({ message: "Failed to load waitlist" });
            }
        });

        // DELETE /api/admin/academy/waitlist/:id — remove a waitlist entry
        adminInstance.delete<{ Params: { id: string } }>('/api/admin/academy/waitlist/:id', async (req, reply) => {
            try {
                await db.delete(schema.academyWaitlist).where(eq(schema.academyWaitlist.id, parseInt(req.params.id)));
                return { success: true };
            } catch (error) {
                console.error("Academy admin waitlist delete error:", error);
                return reply.status(500).send({ message: "Failed to remove waitlist entry" });
            }
        });

        // GET /api/admin/academy/reviews — all AI PR reviews
        adminInstance.get('/api/admin/academy/reviews', async (_req, reply) => {
            try {
                const rows = await db.select({
                    id: schema.academyReviews.id,
                    certId: schema.academyReviews.certId,
                    prUrl: schema.academyReviews.prUrl,
                    score: schema.academyReviews.score,
                    summary: schema.academyReviews.summary,
                    strengths: schema.academyReviews.strengths,
                    improvements: schema.academyReviews.improvements,
                    checkedAt: schema.academyReviews.checkedAt,
                    userId: schema.academyReviews.userId,
                })
                    .from(schema.academyReviews)
                    .orderBy(desc(schema.academyReviews.checkedAt));

                return { success: true, reviews: rows };
            } catch (error) {
                console.error("Academy admin reviews error:", error);
                return reply.status(500).send({ message: "Failed to load reviews" });
            }
        });

        // POST /api/admin/org/invite-existing-users — bulk invite all existing users in DB to @evergreeners org
        adminInstance.post('/api/admin/org/invite-existing-users', async (_req, reply) => {
            try {
                console.log("[Admin Org Invite] Starting bulk invite for all existing users...");
                const result = await inviteAllExistingUsers();
                console.log(`[Admin Org Invite] Bulk invite complete: ${result.invited} invited, ${result.alreadyMembers} already members, ${result.failed} failed.`);
                return { success: true, ...result };
            } catch (error: any) {
                console.error("[Admin Org Invite] Error during bulk invite:", error);
                return reply.status(500).send({ message: error.message || "Failed to invite existing users" });
            }
        });

        // GET /api/admin/suspended-users — list suspended accounts and users with monthly backdating warnings
        adminInstance.get('/api/admin/suspended-users', async (_req, reply) => {
            const rows = await db
                .select({
                    id: schema.users.id,
                    name: schema.users.name,
                    email: schema.users.email,
                    username: schema.users.username,
                    image: schema.users.image,
                    isSuspended: schema.users.isSuspended,
                    suspendedAt: schema.users.suspendedAt,
                    suspendedReason: schema.users.suspendedReason,
                    backdatingStrikeMonth: schema.users.backdatingStrikeMonth,
                    backdatingStrikeCount: schema.users.backdatingStrikeCount,
                    backdatingStrikes: schema.users.backdatingStrikes,
                })
                .from(schema.users)
                .where(
                    sql`${schema.users.isSuspended} = true OR ${schema.users.backdatingStrikeCount} > 0`
                )
                .orderBy(desc(schema.users.isSuspended), desc(schema.users.suspendedAt), desc(schema.users.backdatingStrikeCount));

            return reply.send({ users: rows });
        });

        // POST /api/admin/users/:userId/restore — restore a suspended account and reset its monthly strike count
        adminInstance.post<{ Params: { userId: string } }>('/api/admin/users/:userId/restore', async (req, reply) => {
            const { userId } = req.params;
            const [existing] = await db
                .select({
                    id: schema.users.id,
                    name: schema.users.name,
                    email: schema.users.email,
                    isSuspended: schema.users.isSuspended,
                })
                .from(schema.users)
                .where(eq(schema.users.id, userId))
                .limit(1);

            if (!existing) {
                return reply.status(404).send({ message: 'User not found' });
            }

            const now = new Date();
            await db
                .update(schema.users)
                .set({
                    isSuspended: false,
                    suspendedAt: null,
                    suspendedReason: null,
                    backdatingStrikeCount: 0,
                    updatedAt: now,
                })
                .where(eq(schema.users.id, userId));

            await createNotification(userId, {
                type: 'streak',
                title: 'Account restored',
                message: 'An administrator has restored your Evergreeners account and reset your monthly backdating strike counter.',
                link: '/dashboard',
            }).catch((err) => console.error('[Admin Restore] Notification error:', err));

            if (existing.email) {
                await sendAccountRestoredEmail({
                    to: existing.email,
                    name: existing.name,
                }).catch((err) => console.error('[Admin Restore] Email error:', err));
            }

            return reply.send({ ok: true, userId });
        });

        // POST /api/admin/org/setup-webhook — provisions or checks org webhook on GitHub
        adminInstance.post('/api/admin/org/setup-webhook', async (req, reply) => {
            try {
                const body = req.body as any;
                const result = await ensureOrgWebhook(body?.url);
                return reply.send(result);
            } catch (error: any) {
                console.error("[Admin Webhook Setup] Error:", error);
                return reply.status(500).send({ message: error.message || "Failed to setup org webhook" });
            }
        });

        // POST /api/admin/broadcast-programmers-day: admin-only broadcast of Programmer's Day email
        adminInstance.post('/api/admin/broadcast-programmers-day', async (_req, reply) => {
            const { sendProgrammersDayEmail } = await import('./lib/email.js');
            const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

            try {
                const allUsers = await db.select().from(schema.users)
                    .where(isNotNull(schema.users.email));

                let sent = 0;
                let failed = 0;
                const results: { email: string; success: boolean; resendId?: string; error?: string }[] = [];

                for (const u of allUsers) {
                    if (!u.email) continue;
                    try {
                        const res = await sendProgrammersDayEmail({
                            to: u.email,
                            name: u.name || u.username || 'Dev',
                            username: u.username || '',
                            streak: u.streak || 0,
                            todayCommits: u.todayCommits || 0,
                            totalCommits: u.totalCommits || 0,
                            weeklyCommits: u.weeklyCommits || 0,
                            isGithubConnected: u.isGithubConnected || false,
                        });
                        sent++;
                        results.push({ email: u.email, success: true, resendId: (res as any)?.data?.id });
                    } catch (e: any) {
                        failed++;
                        results.push({ email: u.email, success: false, error: e.message });
                    }
                    await sleep(600);
                }

                programmersDayApprovedYears.add(new Date().getFullYear());

                return {
                    success: true,
                    message: `Broadcast complete. Sent: ${sent}, Failed: ${failed}`,
                    total: allUsers.length,
                    results,
                };
            } catch (err: any) {
                return reply.status(500).send({ success: false, error: err.message });
            }
        });

        // GET /api/admin/broadcast/users: list all registered users for email broadcast
        adminInstance.get('/api/admin/broadcast/users', async (_req, reply) => {
            try {
                const users = await db.select({
                    id: schema.users.id,
                    name: schema.users.name,
                    username: schema.users.username,
                    email: schema.users.email,
                    image: schema.users.image,
                    streak: schema.users.streak,
                    totalCommits: schema.users.totalCommits,
                    createdAt: schema.users.createdAt,
                    role: schema.users.role,
                })
                    .from(schema.users)
                    .where(isNotNull(schema.users.email))
                    .orderBy(desc(schema.users.createdAt));

                return { success: true, users };
            } catch (error: any) {
                console.error("Admin broadcast users fetch error:", error);
                return reply.status(500).send({ success: false, error: error.message });
            }
        });

        // POST /api/admin/broadcast/send: send email to all, selected, or test recipient
        adminInstance.post<{
            Body: {
                target: 'all' | 'selected' | 'test';
                subject: string;
                headline?: string;
                previewText?: string;
                message: string;
                buttonText?: string;
                buttonUrl?: string;
                selectedUserIds?: string[];
                testEmail?: string;
                commitGrid?: {
                    enabled?: boolean;
                    text?: string;
                    repoTag?: string;
                    subBadge?: string;
                    footerNote?: string;
                    position?: 'top' | 'middle' | 'bottom';
                };
                customImage?: {
                    enabled?: boolean;
                    url?: string;
                    alt?: string;
                    caption?: string;
                    linkUrl?: string;
                    position?: 'top' | 'middle' | 'bottom';
                    dataUrl?: string;
                };
                blockOrder?: string[];
            }
        }>('/api/admin/broadcast/send', async (req, reply) => {
            const { sendCustomBroadcastEmail } = await import('./lib/email.js');
            const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
            const body = req.body;

            if (!body.subject?.trim()) {
                return reply.status(400).send({ success: false, error: 'Subject is required' });
            }
            if (!body.message?.trim()) {
                return reply.status(400).send({ success: false, error: 'Email message is required' });
            }

            try {
                let recipientList: { email: string; name?: string; id?: string }[] = [];

                if (body.target === 'test') {
                    const targetEmail = body.testEmail?.trim();
                    if (!targetEmail) {
                        return reply.status(400).send({ success: false, error: 'Test email address is required' });
                    }
                    recipientList = [{ email: targetEmail, name: 'Admin Test' }];
                } else if (body.target === 'selected') {
                    if (!body.selectedUserIds || body.selectedUserIds.length === 0) {
                        return reply.status(400).send({ success: false, error: 'Please select at least one recipient' });
                    }
                    const selectedUsers = await db.select({
                        id: schema.users.id,
                        name: schema.users.name,
                        username: schema.users.username,
                        email: schema.users.email,
                    })
                        .from(schema.users)
                        .where(and(
                            isNotNull(schema.users.email),
                            inArray(schema.users.id, body.selectedUserIds)
                        ));

                    recipientList = selectedUsers
                        .filter(u => !!u.email)
                        .map(u => ({ email: u.email!, name: u.name || u.username || '', id: u.id }));
                } else {
                    const allUsers = await db.select({
                        id: schema.users.id,
                        name: schema.users.name,
                        username: schema.users.username,
                        email: schema.users.email,
                    })
                        .from(schema.users)
                        .where(isNotNull(schema.users.email));

                    recipientList = allUsers
                        .filter(u => !!u.email)
                        .map(u => ({ email: u.email!, name: u.name || u.username || '', id: u.id }));
                }

                if (recipientList.length === 0) {
                    return reply.status(400).send({ success: false, error: 'No recipients found with a valid email' });
                }

                let sent = 0;
                let failed = 0;
                const results: { email: string; success: boolean; resendId?: string; error?: string }[] = [];

                for (const recipient of recipientList) {
                    try {
                        const firstName = recipient.name?.split(' ')[0] || 'there';
                        const personalizedMessage = body.message.replace(/\{name\}/gi, firstName);
                        const personalizedHeadline = (body.headline || body.subject).replace(/\{name\}/gi, firstName);

                        const res = await sendCustomBroadcastEmail({
                            to: recipient.email,
                            name: recipient.name,
                            subject: body.subject,
                            headline: personalizedHeadline,
                            previewText: body.previewText,
                            message: personalizedMessage,
                            buttonText: body.buttonText,
                            buttonUrl: body.buttonUrl,
                            commitGrid: body.commitGrid,
                            customImage: body.customImage,
                            blockOrder: body.blockOrder,
                        });
                        sent++;
                        results.push({ email: recipient.email, success: true, resendId: (res as any)?.data?.id });
                    } catch (err: any) {
                        failed++;
                        results.push({ email: recipient.email, success: false, error: err.message });
                    }

                    if (recipientList.length > 1) {
                        await sleep(500);
                    }
                }

                return {
                    success: true,
                    message: `Broadcast complete. Sent: ${sent}, Failed: ${failed}`,
                    sent,
                    failed,
                    total: recipientList.length,
                    results,
                };
            } catch (err: any) {
                console.error('Broadcast send error:', err);
                return reply.status(500).send({ success: false, error: err.message });
            }
        });

        // POST /api/admin/broadcast/ai-assist: Generate or elevate email draft using Gemini 2.5 Flash
        adminInstance.post<{
            Body: {
                mode: 'generate' | 'enhance';
                instruction?: string;
                currentDraft?: {
                    subject?: string;
                    headline?: string;
                    previewText?: string;
                    message?: string;
                    buttonText?: string;
                    buttonUrl?: string;
                    commitGrid?: {
                        enabled?: boolean;
                        text?: string;
                        repoTag?: string;
                        subBadge?: string;
                        footerNote?: string;
                        position?: 'top' | 'middle' | 'bottom';
                    };
                    customImage?: {
                        enabled?: boolean;
                        url?: string;
                        alt?: string;
                        caption?: string;
                        linkUrl?: string;
                        position?: 'top' | 'middle' | 'bottom';
                        dataUrl?: string;
                    };
                    blockOrder?: string[];
                };
                tone?: 'badass' | 'direct' | 'celebratory';
            }
        }>('/api/admin/broadcast/ai-assist', async (req, reply) => {
            const apiKey = process.env.GEMINI_API_KEY;
            if (!apiKey) {
                return reply.status(500).send({ success: false, error: 'GEMINI_API_KEY is not configured on the server.' });
            }

            const { mode, instruction, currentDraft, tone } = req.body;

            try {
                const { GoogleGenerativeAI } = await import('@google/generative-ai');
                const genAI = new GoogleGenerativeAI(apiKey);
                const model = genAI.getGenerativeModel({
                    model: 'gemini-2.5-flash',
                    generationConfig: {
                        responseMimeType: 'application/json',
                    }
                });

                const toneInstruction = tone === 'direct'
                    ? 'Direct, concise, technical, and respectful of developer time.'
                    : tone === 'celebratory'
                    ? 'Celebratory, empowering, recognizing hard work, community momentum, and achievements.'
                    : 'Badass, commanding, articulate, high-end, inspiring. Emphasize discipline, unyielding consistency, craft, and compounding developer legacy.';

                const prompt = `You are the lead communications strategist for Evergreeners (evergreeners.dev), an elite developer consistency platform where engineers track commits, build streaks, and forge an immutable record of their craft.

TASK:
${mode === 'enhance' 
    ? `The admin has written a rough or brief email draft. Elevate and advance this writing. Improve the grammar, enrich the vocabulary with advanced yet clear and punchy English, and structure it into an impactful developer broadcast.
CURRENT DRAFT:
Subject: ${currentDraft?.subject || '(none)'}
Headline: ${currentDraft?.headline || '(none)'}
Message: ${currentDraft?.message || '(none)'}
Button Text: ${currentDraft?.buttonText || 'Open Dashboard'}
Button URL: ${currentDraft?.buttonUrl || 'https://evergreeners.dev/dashboard'}
Commit Grid Active: ${currentDraft?.commitGrid?.enabled ? `Yes, Text: ${currentDraft.commitGrid.text || '256'}` : 'No'}
${instruction ? `Additional admin instruction: ${instruction}` : ''}`
    : `The admin wants you to write a complete broadcast email based on this instruction:
INSTRUCTION: "${instruction || 'Write an inspiring announcement to our developer community about keeping their consistency momentum strong.'}"
${currentDraft?.message ? `Context from existing draft: ${currentDraft.message}` : ''}`
}

TONE AND STYLE:
- ${toneInstruction}
- Use advanced, refined English without sounding overly academic or pretentious.
- Address the user with "{name}" where appropriate (e.g. "Hey {name}," or "Welcome {name},").
- Separate paragraphs with double newlines in the message.
- Keep the message between 2 and 4 well-crafted paragraphs.
- Subject line must be punchy, compelling, and under 60 characters.

CRITICAL NEGATIVE CONSTRAINTS (STRICTLY ENFORCED):
- NEVER use em dashes (—) under any circumstances.
- NEVER use en dashes (–) under any circumstances.
- NEVER use double hyphens (--) under any circumstances.
- Instead of dashes, use commas, colons, periods, or standard parenthetical formatting.
- Do NOT sound like generic productivity app fluff (avoid "supercharge", "unleash", "level up your productivity hacks").

OPTIONAL PIXEL COMMIT GRID:
- You can suggest or include a pixel commit grid matrix graphic if the announcement relates to milestone milestones, developer day, year progress, or commit streaks.
- Commit grid text should be 1 to 4 characters (e.g. 256, 100, SHIP, DEV, FIRE, 365).

OUTPUT FORMAT:
Return valid JSON matching this exact schema:
{
  "subject": "string",
  "headline": "string",
  "previewText": "string",
  "message": "string",
  "buttonText": "string",
  "buttonUrl": "string",
  "commitGrid": {
    "enabled": boolean,
    "text": "string (1-4 characters, e.g. 256, 100, SHIP, DEV, 365)",
    "repoTag": "string (e.g. ● git://evergreeners/day-256)",
    "subBadge": "string",
    "footerNote": "string"
  }
}`;

                const result = await model.generateContent(prompt);
                const rawText = result.response.text();
                
                let parsed: any;
                try {
                    parsed = JSON.parse(rawText);
                } catch {
                    const cleanJson = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
                    parsed = JSON.parse(cleanJson);
                }

                const sanitize = (str?: string) => {
                    if (!str) return str;
                    return str.replace(/—/g, ': ').replace(/–/g, '-').replace(/--/g, '-');
                };

                const resolvedCommitGrid = parsed.commitGrid ? {
                    enabled: Boolean(parsed.commitGrid.enabled),
                    text: sanitize(parsed.commitGrid.text)?.toUpperCase().slice(0, 5) || '256',
                    repoTag: sanitize(parsed.commitGrid.repoTag) || '● git://evergreeners/day-256',
                    subBadge: sanitize(parsed.commitGrid.subBadge) || 'consistency matrix',
                    footerNote: sanitize(parsed.commitGrid.footerNote) || '256 commits to the craft',
                    position: currentDraft?.commitGrid?.position || 'bottom',
                } : currentDraft?.commitGrid;

                return {
                    success: true,
                    draft: {
                        subject: sanitize(parsed.subject) || 'Evergreeners Announcement',
                        headline: sanitize(parsed.headline) || sanitize(parsed.subject) || 'Community Update',
                        previewText: sanitize(parsed.previewText) || 'Important update from Evergreeners',
                        message: sanitize(parsed.message) || '',
                        buttonText: sanitize(parsed.buttonText) || 'Open Dashboard',
                        buttonUrl: parsed.buttonUrl || 'https://evergreeners.dev/dashboard',
                        commitGrid: resolvedCommitGrid,
                        customImage: currentDraft?.customImage,
                        blockOrder: currentDraft?.blockOrder,
                    }
                };
            } catch (err: any) {
                console.error('AI broadcast assist error:', err);
                return reply.status(500).send({ success: false, error: err.message || 'Failed to generate AI broadcast copy.' });
            }
        });

        // GET /api/admin/wrapped — inspect Year Wrap release state & recipient counts
        adminInstance.get('/api/admin/wrapped', async (req, reply) => {
            const { getDefaultWrappedEmail, getWrappedRelease } = await import('./lib/wrapped-release.js');
            const year = Number((req.query as any)?.year) || new Date().getUTCFullYear();
            try {
                const [release, snapshotRows, userRows] = await Promise.all([
                    getWrappedRelease(year),
                    db.select({ count: sql<number>`count(*)::int` })
                        .from(schema.wrappedSnapshots)
                        .where(eq(schema.wrappedSnapshots.year, year)),
                    db.select({ count: sql<number>`count(*)::int` })
                        .from(schema.users)
                        .where(isNotNull(schema.users.email)),
                ]);
                return {
                    success: true,
                    release,
                    defaultEmail: getDefaultWrappedEmail(year),
                    stats: {
                        snapshotCount: Number(snapshotRows[0]?.count || 0),
                        userCount: Number(userRows[0]?.count || 0),
                    },
                };
            } catch (err: any) {
                console.error('Admin wrapped fetch error:', err);
                return reply.status(500).send({ success: false, error: err.message });
            }
        });

        // PATCH /api/admin/wrapped — toggle live visibility or save email draft
        adminInstance.patch<{
            Body: {
                year?: number;
                isLive?: boolean;
                emailSubject?: string;
                emailBody?: string;
            };
        }>('/api/admin/wrapped', async (req, reply) => {
            const { upsertWrappedRelease } = await import('./lib/wrapped-release.js');
            const year = Number(req.body?.year) || new Date().getUTCFullYear();
            try {
                const release = await upsertWrappedRelease(year, {
                    isLive: req.body?.isLive,
                    emailSubject: req.body?.emailSubject,
                    emailBody: req.body?.emailBody,
                });
                return { success: true, release };
            } catch (err: any) {
                console.error('Admin wrapped update error:', err);
                return reply.status(500).send({ success: false, error: err.message });
            }
        });

        // POST /api/admin/wrapped/test-email — send a preview email to the admin
        adminInstance.post<{
            Body: {
                year?: number;
                subject?: string;
                body?: string;
                toEmail?: string;
                commitGrid?: {
                    enabled?: boolean;
                    text?: string;
                    repoTag?: string;
                    subBadge?: string;
                    footerNote?: string;
                };
            };
        }>('/api/admin/wrapped/test-email', async (req, reply) => {
            const { getWrappedRelease, renderWrappedEmailTemplate } = await import('./lib/wrapped-release.js');
            const { sendYearWrapEmail } = await import('./lib/email.js');
            const year = Number(req.body?.year) || new Date().getUTCFullYear();
            const adminUser = (req as any).user as { name?: string; email?: string } | undefined;
            const targetEmail = (req.body?.toEmail || adminUser?.email || '').trim();
            if (!targetEmail) {
                return reply.status(400).send({ success: false, error: 'No destination email available.' });
            }
            try {
                const release = await getWrappedRelease(year);
                const subjectTpl = req.body?.subject?.trim() || release.emailSubject;
                const bodyTpl = req.body?.body?.trim() || release.emailBody;
                const appUrl = (process.env.APP_URL || process.env.FRONTEND_URL || 'https://evergreeners.dev').replace(/\/$/, '');
                const wrapUrl = `${appUrl}/wrapped/${year}`;
                const vars = {
                    name: adminUser?.name || 'Evergreener',
                    year,
                    wrapUrl,
                };
                const subject = renderWrappedEmailTemplate(subjectTpl, vars);
                const message = renderWrappedEmailTemplate(bodyTpl, vars);

                const result = await sendYearWrapEmail({
                    to: targetEmail,
                    year,
                    subject: `[TEST] ${subject}`,
                    message,
                    wrapUrl,
                    commitGrid: req.body?.commitGrid,
                });

                if ((result as any)?.error) {
                    return reply.status(500).send({ success: false, error: (result as any).error.message || 'Email send failed' });
                }
                return { success: true, to: targetEmail };
            } catch (err: any) {
                console.error('Admin wrapped test-email error:', err);
                return reply.status(500).send({ success: false, error: err.message });
            }
        });

        // POST /api/admin/wrapped/launch — go live in real time and optionally email all Evergreeners
        adminInstance.post<{
            Body: {
                year?: number;
                subject?: string;
                body?: string;
                sendEmails?: boolean;
                commitGrid?: {
                    enabled?: boolean;
                    text?: string;
                    repoTag?: string;
                    subBadge?: string;
                    footerNote?: string;
                };
            };
        }>('/api/admin/wrapped/launch', async (req, reply) => {
            const { upsertWrappedRelease, getWrappedRelease, renderWrappedEmailTemplate } = await import('./lib/wrapped-release.js');
            const { sendYearWrapEmail } = await import('./lib/email.js');
            const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
            const year = Number(req.body?.year) || new Date().getUTCFullYear();

            try {
                const current = await getWrappedRelease(year);
                const subjectTpl = req.body?.subject?.trim() || current.emailSubject;
                const bodyTpl = req.body?.body?.trim() || current.emailBody;

                let release = await upsertWrappedRelease(year, {
                    isLive: true,
                    launchedAt: new Date(),
                    emailSubject: subjectTpl,
                    emailBody: bodyTpl,
                });

                let sentCount = 0;
                let failedCount = 0;

                if (req.body?.sendEmails !== false) {
                    const recipients = await db
                        .select({
                            name: schema.users.name,
                            email: schema.users.email,
                        })
                        .from(schema.users)
                        .where(isNotNull(schema.users.email));

                    const appUrl = (process.env.APP_URL || process.env.FRONTEND_URL || 'https://evergreeners.dev').replace(/\/$/, '');
                    const wrapUrl = `${appUrl}/wrapped/${year}`;

                    for (const recipient of recipients) {
                        if (!recipient.email) continue;
                        try {
                            const vars = {
                                name: recipient.name || 'Evergreener',
                                year,
                                wrapUrl,
                            };
                            const res = await sendYearWrapEmail({
                                to: recipient.email,
                                year,
                                subject: renderWrappedEmailTemplate(subjectTpl, vars),
                                message: renderWrappedEmailTemplate(bodyTpl, vars),
                                wrapUrl,
                                commitGrid: req.body?.commitGrid,
                            });
                            if ((res as any)?.error) failedCount += 1;
                            else sentCount += 1;
                        } catch {
                            failedCount += 1;
                        }
                        await sleep(150);
                    }

                    release = await upsertWrappedRelease(year, {
                        emailedAt: new Date(),
                        emailedCount: sentCount,
                    });
                }

                return { success: true, release, sentCount, failedCount };
            } catch (err: any) {
                console.error('Admin wrapped launch error:', err);
                return reply.status(500).send({ success: false, error: err.message });
            }
        });
    });

    // GET /api/community/events
    instance.get('/api/community/events', async (req, reply) => {
        try {
            const allEvents = await db.select()
                .from(schema.events)
                .orderBy(desc(schema.events.createdAt));
            return { events: allEvents };
        } catch (error) {
            console.error("Fetch events error:", error);
            return reply.status(500).send({ message: "Failed to fetch events" });
        }
    });

    // GET /api/community/stats
    instance.get('/api/community/stats', async (req, reply) => {
        try {
            const userStats = await db.select({
                totalUsers: sql<number>`count(${schema.users.id})`,
                totalStreakDays: sql<number>`sum(coalesce(${schema.users.streak}, 0))`,
                totalCommits: sql<number>`sum(coalesce(${schema.users.totalCommits}, 0))`,
                totalContributions: sql<number>`sum(coalesce(${schema.users.totalPullRequests}, 0))`,
            }).from(schema.users);

            const stats = [
                { icon: 'Users', value: `${(userStats[0]?.totalUsers || 0).toLocaleString()}+`, label: "Developers" },
                { icon: 'Flame', value: `${((userStats[0]?.totalStreakDays || 0) / 1000000).toFixed(1)}M+`, label: "Streak Days" },
                { icon: 'Star', value: "98%", label: "Satisfaction" },
                { icon: 'GitPullRequest', value: `${(userStats[0]?.totalContributions || 0).toLocaleString()}+`, label: "Contributions" },
            ];

            return { stats };
        } catch (error) {
            console.error("Fetch community stats error:", error);
            return reply.status(500).send({ message: "Failed to fetch community stats" });
        }
    });

    // GET /api/community/hero-avatars
    instance.get('/api/community/hero-avatars', async (req, reply) => {
        try {
            const avatars = await db.select({
                image: schema.communityStories.image,
                name: schema.communityStories.name
            })
                .from(schema.communityStories)
                .where(and(
                    eq(schema.communityStories.approved, true),
                    eq(schema.communityStories.heroFeatured, true)
                ))
                .limit(8);

            return { avatars };
        } catch (error) {
            console.error("Fetch hero avatars error:", error);
            return reply.status(500).send({ message: "Failed to fetch hero avatars" });
        }
    });

    // POST /api/community/upload
    instance.post('/api/community/upload', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) {
            return reply.status(401).send({ message: "Unauthorized" });
        }

        try {
            const data = await req.file();
            if (!data) return reply.status(400).send({ message: "No file uploaded" });

            const buffer = await data.toBuffer();
            const validated = validateCommunityImageUpload(buffer);
            if (!validated.ok) {
                return reply.status(validated.status).send({ message: validated.error });
            }

            const { filename, image } = validated;

            const supabaseUrl = process.env.SUPABASE_URL;
            const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

            if (!supabaseUrl || !supabaseServiceKey) {
                console.warn("Supabase Storage configuration missing (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY). Falling back to local disk upload.");
                const uploadPath = path.join(__dirname, '../public/uploads', filename);
                await fs.mkdir(path.dirname(uploadPath), { recursive: true });
                await fs.writeFile(uploadPath, buffer);

                const isLocal = req.hostname.includes('localhost') || req.hostname.includes('127.0.0.1');
                const baseUrl = isLocal ? `http://${req.hostname}:3000` : '';

                return {
                    url: `${baseUrl}/public/uploads/${filename}`
                };
            }

            const supabase = createClient(supabaseUrl, supabaseServiceKey);

            const { error: uploadError } = await supabase.storage
                .from('community-images')
                .upload(filename, buffer, {
                    contentType: image.mimeType,
                    upsert: false
                });

            if (uploadError) {
                console.error("Supabase storage upload error details:", uploadError);
                throw uploadError;
            }

            const { data: { publicUrl } } = supabase.storage
                .from('community-images')
                .getPublicUrl(filename);

            console.log(`Image successfully uploaded to Supabase Storage: ${publicUrl}`);

            return {
                url: publicUrl
            };
        } catch (error: any) {
            if (error?.code === 'FST_REQ_FILE_TOO_LARGE') {
                return reply.status(413).send({ message: "Uploaded image exceeds the 5 MB size limit." });
            }
            console.error("Upload error:", error);
            return reply.status(500).send({ message: "Upload failed" });
        }
    });

    // ─── THE EYE: Watchlist Routes ────────────────────────────────────────────

    // GET /api/eye/watchlist — fetch current user's watchlist & auto-generate daily insight
    instance.get('/api/eye/watchlist', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: 'Unauthorized' });

        const userId = session.session.userId;
        try {
            const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
            if (!user) return reply.status(404).send({ message: 'User not found' });

            const entries = await db.select()
                .from(schema.watchlist)
                .where(eq(schema.watchlist.userId, userId))
                .orderBy(desc(schema.watchlist.addedAt));

            let currentInsight = user.eyeInsight;
            let currentInsightUpdatedAt = user.eyeInsightUpdatedAt;
            let currentCount = 0;

            if (entries.length > 0) {
                // Fetch or automatically generate/cache insight for today
                const freshInsight = await getOrGenerateEyeInsight(userId);
                if (freshInsight) {
                    const [updatedUser] = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
                    if (updatedUser) {
                        currentInsight = updatedUser.eyeInsight;
                        currentInsightUpdatedAt = updatedUser.eyeInsightUpdatedAt;
                        currentCount = updatedUser.eyeInsightCount || 0;
                    }
                } else {
                    currentCount = user.eyeInsightCount || 0;
                }
            } else {
                // If watchlist is empty, clear insight
                if (currentInsight) {
                    await db.update(schema.users)
                        .set({ eyeInsight: null, eyeInsightUpdatedAt: null, eyeInsightCount: 0 })
                        .where(eq(schema.users.id, userId));
                    currentInsight = null;
                    currentInsightUpdatedAt = null;
                    currentCount = 0;
                }
            }

            const remaining = Math.max(0, 3 - currentCount);

            return { 
                watchlist: entries,
                eyeInsight: currentInsight,
                eyeInsightUpdatedAt: currentInsightUpdatedAt ? currentInsightUpdatedAt.toISOString() : null,
                eyeInsightCount: currentCount,
                eyeInsightRemaining: remaining
            };
        } catch (error) {
            console.error('Eye watchlist fetch error:', error);
            return reply.status(500).send({ message: 'Failed to fetch watchlist' });
        }
    });

    // POST /api/eye/watchlist — add a GitHub user to watchlist
    instance.post('/api/eye/watchlist', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: 'Unauthorized' });

        const userId = session.session.userId;
        const { githubUsername } = req.body as { githubUsername: string };

        if (!githubUsername) return reply.status(400).send({ message: 'githubUsername is required' });

        // Check limit (max 15 per user)
        const existing = await db.select().from(schema.watchlist).where(eq(schema.watchlist.userId, userId));
        if (existing.length >= 15) {
            return reply.status(400).send({ message: 'Watchlist is full (max 15). Remove someone first.' });
        }

        // Verify the GitHub user exists & fetch their public profile
        try {
            const ghRes = await fetch(`https://api.github.com/users/${encodeURIComponent(githubUsername)}`, {
                headers: { 'User-Agent': 'Evergreeners-App', 'Accept': 'application/vnd.github+json' }
            });

            if (!ghRes.ok) {
                if (ghRes.status === 404) return reply.status(404).send({ message: `GitHub user "${githubUsername}" not found.` });
                return reply.status(400).send({ message: 'Could not verify GitHub user.' });
            }

            const ghUser = await ghRes.json() as any;

            // Insert (upsert safe)
            await db.insert(schema.watchlist).values({
                userId,
                githubUsername: ghUser.login,
                displayName: ghUser.name || ghUser.login,
                avatarUrl: ghUser.avatar_url,
                addedAt: new Date(),
            }).onConflictDoUpdate({
                target: [schema.watchlist.userId, schema.watchlist.githubUsername],
                set: {
                    displayName: ghUser.name || ghUser.login,
                    avatarUrl: ghUser.avatar_url,
                }
            });

            return { success: true, user: { login: ghUser.login, name: ghUser.name, avatarUrl: ghUser.avatar_url } };
        } catch (error) {
            console.error('Eye add watchlist error:', error);
            return reply.status(500).send({ message: 'Failed to add to watchlist' });
        }
    });

    // DELETE /api/eye/watchlist/:username — remove from watchlist
    instance.delete('/api/eye/watchlist/:username', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: 'Unauthorized' });

        const userId = session.session.userId;
        const { username } = req.params as { username: string };

        try {
            await db.delete(schema.watchlist)
                .where(and(
                    eq(schema.watchlist.userId, userId),
                    eq(schema.watchlist.githubUsername, username)
                ));
            return { success: true };
        } catch (error) {
            console.error('Eye delete watchlist error:', error);
            return reply.status(500).send({ message: 'Failed to remove from watchlist' });
        }
    });

    // GET /api/eye/stats/:username — fetch public GitHub stats for a watched user
    // Uses the authenticated user's own token to avoid unauthenticated rate-limits
    // Refresh GitHub stats for a single watchlist entry and cache them (no AI insight)
    async function refreshGithubStats(userId: string, username: string) {
        const account = await db.select().from(schema.accounts)
            .where(and(
                eq(schema.accounts.userId, userId),
                eq(schema.accounts.providerId, 'github')
            ))
            .limit(1);

        const token = account[0]?.accessToken;

        const query = `
            query($username: String!) {
                user(login: $username) {
                    login
                    name
                    avatarUrl
                    bio
                    followers { totalCount }
                    following { totalCount }
                    repositories(ownerAffiliations: OWNER, privacy: PUBLIC) { totalCount }
                    pullRequests(first: 0) { totalCount }
                    contributionsCollection {
                        totalCommitContributions
                        totalPullRequestContributions
                        contributionCalendar {
                            totalContributions
                            weeks {
                                contributionDays {
                                    contributionCount
                                    date
                                }
                            }
                        }
                    }
                }
            }
        `;

        const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            'User-Agent': 'Evergreeners-App',
        };
        if (token) headers['Authorization'] = `Bearer ${token}`;

        const ghRes = await fetch('https://api.github.com/graphql', {
            method: 'POST',
            headers,
            body: JSON.stringify({ query, variables: { username } }),
        });

        if (!ghRes.ok) {
            throw new Error('GitHub API error');
        }

        const data: any = await ghRes.json();
        if (data.errors) {
            const msg = data.errors[0]?.message || 'GitHub GraphQL error';
            if (msg.includes('Could not resolve')) throw new Error(`User "${username}" not found on GitHub.`);
            throw new Error(msg);
        }

        const ghUser = data.data.user;
        if (!ghUser) throw new Error(`User "${username}" not found.`);

        const cal = ghUser.contributionsCollection.contributionCalendar;
        const allDays = cal.weeks.flatMap((w: any) => w.contributionDays).reverse();

        const todayStr = new Date().toISOString().split('T')[0];
        const sevenDaysAgo = new Date(Date.now() - 6 * 86400000).toISOString().split('T')[0];
        const thirtyDaysAgo = new Date(Date.now() - 29 * 86400000).toISOString().split('T')[0];
        const yesterdayStr = new Date(Date.now() - 86400000).toISOString().split('T')[0];

        const weeklyCommits = allDays
            .filter((d: any) => d.date >= sevenDaysAgo && d.date <= todayStr)
            .reduce((acc: number, d: any) => acc + d.contributionCount, 0);

        const monthlyCommits = allDays
            .filter((d: any) => d.date >= thirtyDaysAgo && d.date <= todayStr)
            .reduce((acc: number, d: any) => acc + d.contributionCount, 0);

        const todayCommits = allDays.find((d: any) => d.date === todayStr)?.contributionCount || 0;

        let currentStreak = 0;
        const startIndex = allDays.findIndex((d: any) => d.contributionCount > 0);
        if (startIndex !== -1) {
            const lastDate = allDays[startIndex].date;
            if (lastDate >= yesterdayStr) {
                for (let i = startIndex; i < allDays.length; i++) {
                    if (allDays[i].contributionCount > 0) currentStreak++;
                    else break;
                }
            }
        }

        const last30 = allDays
            .filter((d: any) => d.date >= thirtyDaysAgo)
            .reverse()
            .map((d: any) => ({ date: d.date, count: d.contributionCount }));

        const stats = {
            login: ghUser.login,
            name: ghUser.name,
            avatarUrl: ghUser.avatarUrl,
            bio: ghUser.bio,
            followers: ghUser.followers.totalCount,
            following: ghUser.following.totalCount,
            publicRepos: ghUser.repositories.totalCount,
            totalPRs: ghUser.pullRequests.totalCount,
            totalContributions: cal.totalContributions,
            weeklyCommits,
            monthlyCommits,
            todayCommits,
            currentStreak,
            last30,
            fetchedAt: new Date().toISOString(),
        };

        await db.update(schema.watchlist)
            .set({ cachedStats: stats, lastRefreshed: new Date() })
            .where(and(
                eq(schema.watchlist.userId, userId),
                eq(schema.watchlist.githubUsername, username)
            ));

        return stats;
    }

    // GET /api/eye/stats/:username — fetch public GitHub stats for a watched user
    // Uses the authenticated user's own token to avoid unauthenticated rate-limits
    instance.get('/api/eye/stats/:username', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: 'Unauthorized' });

        const userId = session.session.userId;
        const { username } = req.params as { username: string };

        try {
            const stats = await refreshGithubStats(userId, username);
            return { stats };
        } catch (error) {
            console.error('Eye stats fetch error:', error);
            const message = error instanceof Error ? error.message : 'Failed to fetch GitHub stats';
            return reply.status(500).send({ message });
        }
    });

    // POST /api/eye/watchlist/refresh — refresh cached GitHub stats for ALL watchlist
    // entries of the current user. Does NOT generate the AI insight.
    instance.post('/api/eye/watchlist/refresh', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: 'Unauthorized' });

        const userId = session.session.userId;
        try {
            const entries = await db.select()
                .from(schema.watchlist)
                .where(eq(schema.watchlist.userId, userId));

            if (entries.length === 0) {
                return { refreshed: 0, failed: 0, total: 0 };
            }

            const results = await Promise.allSettled(
                entries.map((e) => refreshGithubStats(userId, e.githubUsername))
            );

            const refreshed = results.filter((r) => r.status === 'fulfilled').length;
            const failed = results.length - refreshed;

            return { refreshed, failed, total: entries.length };
        } catch (error) {
            console.error('Eye watchlist refresh error:', error);
            return reply.status(500).send({ message: 'Failed to refresh watchlist' });
        }
    });

    // POST /api/eye/analyze — AI analysis of watchlist vs user's own stats
    instance.post('/api/eye/analyze', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: 'Unauthorized' });

        const userId = session.session.userId;

        // Fetch user from DB to check daily quota
        const [user] = await db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
        if (!user) return reply.status(404).send({ message: 'User not found' });

        const todayStr = new Date().toISOString().split('T')[0];
        const lastUpdatedStr = user.eyeInsightUpdatedAt ? new Date(user.eyeInsightUpdatedAt).toISOString().split('T')[0] : null;
        const currentCount = lastUpdatedStr === todayStr ? (user.eyeInsightCount || 0) : 0;

        if (currentCount >= 3) {
            return reply.status(400).send({ 
                message: 'Daily limit reached. You can only request up to 2 manual refreshes per day (3 total AI insights).' 
            });
        }

        const { watchlistStats, myStats } = req.body as {
            watchlistStats: any[];
            myStats: {
                username: string;
                weeklyCommits: number;
                monthlyCommits?: number;
                streak: number;
                totalCommits: number;
                totalPullRequests: number;
            };
        };

        if (!watchlistStats || watchlistStats.length === 0) {
            return reply.status(400).send({ message: 'No watchlist stats provided for analysis.' });
        }

        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
            return reply.status(500).send({ message: 'AI analysis is not configured.' });
        }

        try {
            const { GoogleGenerativeAI } = await import('@google/generative-ai');
            const genAI = new GoogleGenerativeAI(apiKey);
            const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });

            const watchlistSummary = watchlistStats.map(w =>
                `- @${w.login}: ${w.weeklyCommits} commits/week, ${w.monthlyCommits} commits/month, ${w.currentStreak}-day streak, ${w.totalPRs} total PRs`
            ).join('\n');

            const prompt = `You are an elite software engineering coach and competitive intelligence analyst for a developer productivity platform called Evergreeners.

The user @${myStats.username} is watching these GitHub developers:
${watchlistSummary}

The user's own stats:
- Weekly commits: ${myStats.weeklyCommits}
- Streak: ${myStats.streak} days
- Total commits: ${myStats.totalCommits}
- Total PRs: ${myStats.totalPullRequests}

Provide a sharp, motivating, brutally honest competitive analysis. Be direct, use personality, and make the user feel the heat of competition. Structure your response exactly like this (use markdown):

## 🧠 The Eye's Read

[1-2 sentences: Overall competitive situation - where does the user stand vs the watchlist?]

## 🔥 Threats

[Bullet points about users who are clearly outperforming or surging in activity. Be specific with numbers.]

## 📊 Your Position

[Honest assessment of the user's current momentum. Good AND bad.]

## ⚡ Intel Report

[2-3 specific, actionable things the user should do RIGHT NOW to compete. Be specific and motivating.]

Keep the total response under 300 words. Be like a hype coach mixed with a ruthless analyst. Don't soften the truth.`;

            const result = await model.generateContent(prompt);
            const analysis = result.response.text();

            const nextCount = lastUpdatedStr === todayStr ? (user.eyeInsightCount || 0) + 1 : 1;

            // Cache in users table
            await db.update(schema.users)
                .set({ 
                    eyeInsight: analysis, 
                    eyeInsightUpdatedAt: new Date(),
                    eyeInsightCount: nextCount
                })
                .where(eq(schema.users.id, userId));

            return { 
                analysis, 
                generatedAt: new Date().toISOString(),
                eyeInsightCount: nextCount,
                eyeInsightRemaining: Math.max(0, 3 - nextCount)
            };
        } catch (error) {
            console.error('Eye AI analysis error:', error);
            return reply.status(500).send({ message: 'AI analysis failed.' });
        }
    });

    // POST /api/repo/generate-docs — Server-side doc template generation
    instance.post('/api/repo/generate-docs', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const body = (req.body || {}) as {
            name?: string;
            description?: string;
            language?: string;
            manifestContent?: string;
            type?: 'readme' | 'contributing' | 'issue_template';
        };
        const type = body.type;
        if (type !== 'readme' && type !== 'contributing' && type !== 'issue_template') {
            return reply.status(400).send({ message: "Invalid documentation type" });
        }

        const geminiKey = process.env.GEMINI_API_KEY;
        if (!geminiKey) {
            return reply.send({ content: null });
        }

        try {
            const { GoogleGenerativeAI } = await import('@google/generative-ai');
            const genAI = new GoogleGenerativeAI(geminiKey);
            const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
            const typePrompts = {
                readme: 'a highly tailored README.md file',
                contributing: 'a CONTRIBUTING.md file detailing contribution guidelines',
                issue_template: 'a bug report and feature request issue template'
            };
            const prompt = `Write ${typePrompts[type]} for repository "${body.name || 'project'}". Description: ${body.description || 'N/A'}. Language: ${body.language || 'Unknown'}. Manifest:\n${(body.manifestContent || '').slice(0, 4000)}\nReturn ONLY markdown.`;
            const result = await model.generateContent(prompt);
            return reply.send({ content: result.response.text() });
        } catch (err) {
            console.error("Server doc generation failed:", err);
            return reply.send({ content: null });
        }
    });

    // POST /api/repo/analyze — AI deep codebase audit
    instance.post(
        '/api/repo/analyze',
        { config: { rateLimit: { max: 10, timeWindow: '15 minutes' } } },
        async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: 'Unauthorized' });

        const { owner, repo, repoInfo, languages, fileList, recentCommits, readmeSnippet } = req.body as any;
        if (!owner || !repo) {
            return reply.status(400).send({ message: 'Owner and repo are required.' });
        }

        const files: string[] = Array.isArray(fileList) ? fileList : [];
        const missingFiles: string[] = [];
        if (!files.some(f => f.toLowerCase() === '.gitignore')) missingFiles.push('.gitignore');
        if (!files.some(f => f.toLowerCase().includes('readme'))) missingFiles.push('README.md');
        if (!files.some(f => f.toLowerCase().includes('license'))) missingFiles.push('LICENSE');
        if (!files.some(f => f.toLowerCase().includes('contributing'))) missingFiles.push('CONTRIBUTING.md');
        if (!files.some(f => f.startsWith('.github/workflows/'))) missingFiles.push('.github/workflows (CI/CD)');
        if (!files.some(f => f.toLowerCase().includes('test') || f.toLowerCase().includes('spec'))) missingFiles.push('Test Suite');

        const apiKey = process.env.GEMINI_API_KEY;

        if (apiKey) {
            try {
                const { GoogleGenerativeAI } = await import('@google/generative-ai');
                const genAI = new GoogleGenerativeAI(apiKey);
                const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });

                const topLanguages = languages && typeof languages === 'object'
                    ? Object.entries(languages).slice(0, 5).map(([l, b]) => `${l}: ${b} bytes`).join(', ')
                    : (repoInfo?.language || 'Unknown');
                const commitSummary = recentCommits && recentCommits.length > 0
                    ? recentCommits.slice(0, 8).map((c: any) => `- "${c.message}" by ${c.author || 'contributor'} (${c.date})`).join('\n')
                    : 'No commit records provided';

                const prompt = `You are a Principal Software Architect and Staff Engineer conducting an authentic codebase audit for a developer workflow platform called Evergreeners.
Repository: ${owner}/${repo}
Description: ${repoInfo?.description || 'None provided'}
Primary Language: ${repoInfo?.language || 'Unknown'}
Languages Breakdown: ${topLanguages}
Stars: ${repoInfo?.stargazers_count || 0}, Forks: ${repoInfo?.forks_count || 0}, Open Issues: ${repoInfo?.open_issues_count || 0}
Missing Standard Files: ${missingFiles.length > 0 ? missingFiles.join(', ') : 'None'}
Recent Commit History:
${commitSummary}
README excerpt:
${(readmeSnippet || '').slice(0, 1500) || 'None provided'}

Provide a genuine, high-signal, human-crafted architectural review. DO NOT use generic AI clichés. Speak like a pragmatic senior staff engineer pair-programming with the author.

Return ONLY a valid JSON object matching this schema (no markdown formatting, no code fences, pure JSON):
{
  "score": <integer 0-100 overall health score based on real practices>,
  "categoryScores": {
    "documentation": <integer 0-100>,
    "architecture": <integer 0-100>,
    "testing": <integer 0-100>,
    "maintenance": <integer 0-100>
  },
  "readiness": "<Production Ready | Maturing | Early Stage | Needs Attention>",
  "architectRead": "<2-3 sentences of authentic, direct perspective on what this repo is and its state of maturity>",
  "strengths": [
    "<specific positive aspect of codebase>",
    "<another specific positive aspect>"
  ],
  "risks": [
    "<specific risk, tech debt, or architectural gap>",
    "<another specific risk or missing practice>"
  ],
  "actionItems": [
    {
      "title": "<Concise action item title>",
      "description": "<Specific, actionable advice under 2 sentences>",
      "timeEstimate": "<e.g. ~15 mins, ~30 mins, ~1 hour>",
      "priority": "<high | medium | low>"
    },
    {
      "title": "<Concise action item title 2>",
      "description": "<Specific, actionable advice>",
      "timeEstimate": "<e.g. ~20 mins>",
      "priority": "<high | medium | low>"
    },
    {
      "title": "<Concise action item title 3>",
      "description": "<Specific, actionable advice>",
      "timeEstimate": "<e.g. ~45 mins>",
      "priority": "<high | medium | low>"
    }
  ],
  "missingFiles": ${JSON.stringify(missingFiles)}
}`;

                const result = await model.generateContent(prompt);
                const text = result.response.text();
                const cleaned = text.replace(/```json/g, '').replace(/```/g, '').trim();
                const parsed = JSON.parse(cleaned);
                return reply.send({
                    success: true,
                    data: parsed,
                    analyzedAt: new Date().toISOString()
                });
            } catch (err) {
                console.error("Gemini repo analysis failed, falling back to heuristic engine:", err);
            }
        }

        // Robust heuristic fallback if API key not present or error occurs
        let score = 92;
        if (missingFiles.includes('README.md')) score -= 25;
        if (missingFiles.includes('LICENSE')) score -= 15;
        if (missingFiles.includes('.gitignore')) score -= 15;
        if (missingFiles.includes('.github/workflows (CI/CD)')) score -= 15;
        if (missingFiles.includes('Test Suite')) score -= 15;
        if (missingFiles.includes('CONTRIBUTING.md')) score -= 5;
        score = Math.max(score, 35);

        const docScore = missingFiles.includes('README.md') ? 35 : (missingFiles.includes('CONTRIBUTING.md') ? 75 : 95);
        const testScore = missingFiles.includes('Test Suite') ? 40 : 90;
        const maintScore = missingFiles.includes('.github/workflows (CI/CD)') ? 55 : 90;
        const archScore = missingFiles.includes('.gitignore') ? 60 : 85;

        const fallback = {
            score,
            categoryScores: {
                documentation: docScore,
                architecture: archScore,
                testing: testScore,
                maintenance: maintScore
            },
            readiness: score >= 80 ? "Production Ready" : (score >= 60 ? "Maturing" : "Early Stage"),
            architectRead: `This ${repoInfo?.language || 'software'} project has a clear functional purpose with ${repoInfo?.stargazers_count || 0} stars and an active codebase, but addressing foundational hygiene like ${missingFiles.slice(0, 2).join(' and ') || 'automated testing'} will substantially boost reliability.`,
            strengths: [
                `Active repository structure with clean language footprint in ${repoInfo?.language || 'main language'}.`,
                `Direct repository commit lineage with established branch defaults.`
            ],
            risks: [
                missingFiles.length > 0 ? `Missing core hygiene artifacts: ${missingFiles.join(', ')}.` : 'Maintain high test coverage as features scale.',
                (repoInfo?.open_issues_count || 0) > 10 ? `High volume of open issues (${repoInfo.open_issues_count}) requires triage.` : 'Continuous regression testing needed.'
            ],
            actionItems: [
                {
                    title: missingFiles.includes('.github/workflows (CI/CD)') ? 'Setup GitHub Actions CI Workflow' : 'Add Automated Lint & Test Step',
                    description: 'Automate build verification and testing on every pull request to catch regressions before merge.',
                    timeEstimate: '~20 mins',
                    priority: 'high'
                },
                {
                    title: missingFiles.includes('README.md') ? 'Craft Comprehensive README with Quickstart' : 'Document Contribution & Architecture Setup',
                    description: 'Provide reproducible setup instructions, prerequisites, and environment variable references.',
                    timeEstimate: '~15 mins',
                    priority: 'high'
                },
                {
                    title: missingFiles.includes('LICENSE') ? 'Add Open Source License' : 'Enhance Codebase Testing Coverage',
                    description: 'Clarify copyright and usage permissions, or add unit tests for critical business logic paths.',
                    timeEstimate: '~10 mins',
                    priority: 'medium'
                }
            ],
            missingFiles
        };

        return reply.send({
            success: true,
            data: fallback,
            analyzedAt: new Date().toISOString()
        });
    });

    // GET /api/eye/github-search/:query — search GitHub users for autocomplete
    instance.get('/api/eye/github-search/:query', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: 'Unauthorized' });

        const userId = session.session.userId;
        const { query } = req.params as { query: string };
        if (!query || query.length < 2) return { users: [] };

        const account = await db.select().from(schema.accounts)
            .where(and(eq(schema.accounts.userId, userId), eq(schema.accounts.providerId, 'github')))
            .limit(1);

        const token = account[0]?.accessToken;
        const headers: Record<string, string> = {
            'User-Agent': 'Evergreeners-App',
            'Accept': 'application/vnd.github+json',
        };
        if (token) headers['Authorization'] = `Bearer ${token}`;

        try {
            const searchRes = await fetch(
                `https://api.github.com/search/users?q=${encodeURIComponent(query)}&per_page=5`,
                { headers }
            );
            if (!searchRes.ok) return { users: [] };
            const data: any = await searchRes.json();
            const users = (data.items || []).map((u: any) => ({
                login: u.login,
                avatarUrl: u.avatar_url,
            }));
            return { users };
        } catch {
            return { users: [] };
        }
    });

    // In-memory cache for suggestions to avoid hitting GitHub API on every refresh
    const suggestionsCache = new Map<string, { data: any, ts: number }>();

    // GET /api/eye/suggestions — suggest users to watch based on who the user follows on GitHub
    instance.get('/api/eye/suggestions', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: 'Unauthorized' });

        const userId = session.session.userId;

        // Check cache (5 minute TTL)
        const cached = suggestionsCache.get(`v2_${userId}`);
        if (cached && Date.now() - cached.ts < 5 * 60 * 1000) {
            return cached.data;
        }

        const account = await db.select().from(schema.accounts)
            .where(and(eq(schema.accounts.userId, userId), eq(schema.accounts.providerId, 'github')))
            .limit(1);

        const token = account[0]?.accessToken;
        if (!token) return { suggestions: [] };

        const currentWatchlist = await db.select({ githubUsername: schema.watchlist.githubUsername })
            .from(schema.watchlist)
            .where(eq(schema.watchlist.userId, userId));
        const watchedSet = new Set(currentWatchlist.map(w => w.githubUsername.toLowerCase()));

        const user = await db.select({ username: schema.users.username })
            .from(schema.users)
            .where(eq(schema.users.id, userId))
            .limit(1);
        const myUsername = user[0]?.username?.toLowerCase() || '';

        try {
            const headers: Record<string, string> = {
                'User-Agent': 'Evergreeners-App',
                'Accept': 'application/vnd.github+json',
                'Authorization': `Bearer ${token}`,
            };

            const [followingRes, followersRes] = await Promise.all([
                fetch('https://api.github.com/user/following?per_page=100', { headers }),
                fetch('https://api.github.com/user/followers?per_page=100', { headers }),
            ]);

            if (!followingRes.ok) return { suggestions: [] };

            const following: any[] = await followingRes.json();
            const followers: any[] = followersRes.ok ? await followersRes.json() : [];
            const followerSet = new Set(followers.map((f: any) => f.login.toLowerCase()));

            const candidates = following
                .filter(u => u.type === 'User')
                .filter(u => !watchedSet.has(u.login.toLowerCase()) && u.login.toLowerCase() !== myUsername);

            if (candidates.length === 0) return { suggestions: [] };

            // Batch-fetch recent activity using parameterized GraphQL variables
            const gqlPayload = buildEyeSuggestionsGraphQLQuery(candidates.map((u) => u.login));
            const gqlHeaders: Record<string, string> = {
                'Content-Type': 'application/json',
                'User-Agent': 'Evergreeners-App',
                'Authorization': `Bearer ${token}`,
            };

            // Using a plain object instead of Map for safer serialization/access
            const activityData: Record<string, { count: number; days: number[] }> = {};

            if (gqlPayload) {
                try {
                    const gqlRes = await fetch('https://api.github.com/graphql', {
                        method: 'POST',
                        headers: gqlHeaders,
                        body: JSON.stringify(gqlPayload),
                    });

                    if (gqlRes.ok) {
                        const gqlData: any = await gqlRes.json();
                        if (gqlData.data) {
                            Object.values(gqlData.data).forEach((u: any) => {
                                if (u?.login && u?.contributionsCollection?.contributionCalendar) {
                                    const weeks = u.contributionsCollection.contributionCalendar.weeks || [];
                                    const allDays = weeks.flatMap((w: any) => w.contributionDays || []);
                                    // Slice last 30 days from the full year
                                    const last30 = allDays.slice(-30);
                                    const counts: number[] = last30.map((d: any) => d.contributionCount || 0);
                                    const total = counts.reduce((a: number, b: number) => a + b, 0);
                                    activityData[u.login.toLowerCase()] = { count: total, days: counts };
                                }
                            });
                        }
                    }
                } catch (e) {
                    console.error("GraphQL suggestions fetch error:", e);
                }
            }

            const suggestions = candidates.map(u => {
                const activity = activityData[u.login.toLowerCase()];
                return {
                    login: u.login,
                    avatarUrl: u.avatar_url,
                    mutual: followerSet.has(u.login.toLowerCase()),
                    recentActivity: activity?.count ?? 0,
                    activityDays: activity?.days ?? Array(30).fill(0), // Fallback to zeros instead of empty to show 'low' state
                };
            })
            .sort((a, b) => b.recentActivity - a.recentActivity);

            const response = { suggestions };
            // Save to cache with versioned key
            suggestionsCache.set(`v2_${userId}`, { data: response, ts: Date.now() });

            return response;
        } catch (e) {
            console.error("Suggestions route error:", e);
            return { suggestions: [] };
        }
    });

    // ─── Academy Endpoints ──────────────────────────────────────────────────

    // 1. GET /api/academy/status (Authenticated)
    instance.get('/api/academy/status', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const userId = session.session.userId;
        const user = await db.select({
            academyStatus: schema.users.academyStatus,
            academyJoinedAt: schema.users.academyJoinedAt,
            academyPrUrl: schema.users.academyPrUrl,
            academyCertId: schema.users.academyCertId,
            name: schema.users.name,
            role: schema.users.role,
        })
        .from(schema.users)
        .where(eq(schema.users.id, userId))
        .limit(1);

        if (!user.length) return reply.status(404).send({ message: "User not found" });

        const isAdmin = user[0].role === 'admin';

        return {
            success: true,
            status: user[0].academyStatus || 'none',
            joinedAt: user[0].academyJoinedAt,
            prUrl: user[0].academyPrUrl,
            certId: user[0].academyCertId,
            name: user[0].name,
            role: user[0].role,
            isAdmin,
            launchDate: ACADEMY_LAUNCH_DATE,
            isLaunchOpen: isAcademyOpen() || isAdmin
        };
    });

    // 1.5. GET /api/academy/lessons (Authenticated — curriculum from DB, gated by launch + enrollment)
    instance.get('/api/academy/lessons', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const [user] = await db.select({
            role: schema.users.role,
            academyStatus: schema.users.academyStatus,
        }).from(schema.users).where(eq(schema.users.id, session.session.userId)).limit(1);

        const isAdmin = user?.role === 'admin';
        if (!isAdmin && !isAcademyOpen()) {
            return reply.status(403).send({ message: "Evergreen Academy has not launched yet." });
        }
        if (!isAdmin && (!user?.academyStatus || user.academyStatus === 'none')) {
            return reply.status(403).send({ message: "Enrollment required to access lessons." });
        }

        const rows = await db.select({
            id: schema.academyLessons.id,
            week: schema.academyLessons.week,
            weekTitle: schema.academyLessons.weekTitle,
            title: schema.academyLessons.title,
            duration: schema.academyLessons.duration,
            description: schema.academyLessons.description,
            content: schema.academyLessons.content,
            lab: schema.academyLessons.lab,
            sortOrder: schema.academyLessons.sortOrder,
        })
        .from(schema.academyLessons)
        .orderBy(schema.academyLessons.sortOrder);

        const weeks = rows.reduce<Array<{ number: number; title: string; lessons: Array<{ id: string; title: string; duration: string; description: string; content: string; lab: string }> }>>((acc, row) => {
            let week = acc.find((w) => w.number === row.week);
            if (!week) {
                week = { number: row.week, title: row.weekTitle, lessons: [] };
                acc.push(week);
            }
            week.lessons.push({
                id: row.id,
                title: row.title,
                duration: row.duration,
                description: row.description,
                content: row.content,
                lab: row.lab,
            });
            return acc;
        }, []);

        return { success: true, weeks };
    });

    // 2. GET /api/academy/progress (Authenticated)
    instance.get('/api/academy/progress', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });
        const userId = session.session.userId;

        const rows = await db.select({ lessonId: schema.lessonProgress.lessonId })
            .from(schema.lessonProgress)
            .where(eq(schema.lessonProgress.userId, userId));

        return {
            success: true,
            completed: rows.map((r) => r.lessonId),
            count: rows.length,
        };
    });

    // 3. POST /api/academy/lessons/complete (Authenticated)
    instance.post('/api/academy/lessons/complete', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });
        const userId = session.session.userId;

        const { lessonId, completed } = (req.body || {}) as { lessonId?: string; completed?: boolean };
        if (!lessonId) return reply.status(400).send({ message: "lessonId is required." });

        const user = await db.query.users.findFirst({
            where: eq(schema.users.id, userId),
            columns: { id: true, academyStatus: true },
        });
        if (!user || user.academyStatus === 'none') {
            return reply.status(403).send({ message: "You must be enrolled in the Academy to track lessons." });
        }

        if (completed) {
            await db.insert(schema.lessonProgress)
                .values({ userId, lessonId })
                .onConflictDoNothing();
        } else {
            await db.delete(schema.lessonProgress)
                .where(
                    and(eq(schema.lessonProgress.userId, userId), eq(schema.lessonProgress.lessonId, lessonId))
                );
        }

        const countRow = await db.select({ count: sql<number>`count(*)::int` })
            .from(schema.lessonProgress)
            .where(eq(schema.lessonProgress.userId, userId));
        const count = countRow[0]?.count || 0;

        await db.update(schema.users)
            .set({
                academyLessonsCompleted: count,
                academyLastActiveAt: new Date(),
                updatedAt: new Date(),
            })
            .where(eq(schema.users.id, userId));

        if (completed) {
            try {
                const stats: UserStats = {
                    totalCommits: 0,
                    lateNightCommits: 0,
                    currentStreak: 0,
                    longestStreak: 0,
                    hadBrokenStreak: false,
                    questsCompleted: 0,
                    questsAccepted: 0,
                    overachieverQuests: 0,
                    goalsCompleted: 0,
                    goalsCompletedEarly: 0,
                    accountAgeDays: 0,
                    totalActiveDays: 0,
                    isFirstDay: false,
                    isProfilePublic: true,
                    isGithubConnected: true,
                    hasBio: false,
                    hasLocation: false,
                    leaderboardRank: null,
                    profileViews: 0,
                    fullYearGreen: false,
                    isNewYearsCommit: false,
                    isLunchBreakCommit: false,
                    isFourAmCommit: false,
                    hasSpeedRunnerQuest: false,
                    isCountryLeader: false,
                    academyLessonsCompleted: count,
                };
                await checkAndAwardBadges(userId, stats);
            } catch (err) {
                console.error('Error awarding academy scholar badge:', err);
            }
        }

        return { success: true, count };
    });

    // 4. GET /api/academy/waitlist/count (Public — social proof)
    instance.get('/api/academy/waitlist/count', async (_req, reply) => {
        try {
            const countRow = await db.select({ count: sql<number>`count(*)::int` })
                .from(schema.academyWaitlist);
            return { success: true, count: countRow[0]?.count || 0 };
        } catch (err) {
            console.error('Error fetching waitlist count:', err);
            return reply.status(500).send({ message: "Could not load waitlist count." });
        }
    });

    // 5. POST /api/academy/waitlist (Public — email capture before launch)
    instance.post(
        '/api/academy/waitlist',
        { config: { rateLimit: { max: 5, timeWindow: '15 minutes' } } },
        async (req, reply) => {
        const { email, name } = (req.body || {}) as { email?: string; name?: string };
        const normalizedEmail = email?.trim().toLowerCase();
        if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
            return reply.status(400).send({ message: "A valid email address is required." });
        }

        try {
            await db.insert(schema.academyWaitlist)
                .values({ email: normalizedEmail })
                .onConflictDoNothing();

            const launchHref = `${process.env.APP_URL || 'https://evergreeners.dev'}/academy`;
            sendAcademyWaitlistConfirmationEmail({
                to: normalizedEmail,
                name: name || undefined,
                launchDateLabel: ACADEMY_LAUNCH_DATE_LABEL,
                launchHref,
            }).catch((err) => console.error('Waitlist confirmation email failed:', err.message));

            return { success: true, message: `You're on the list. We'll email you when the Academy opens on ${ACADEMY_LAUNCH_DATE_LABEL}.` };
        } catch (err: any) {
            console.error('Error saving waitlist entry:', err);
            return reply.status(500).send({ message: "Could not save your email. Please try again." });
        }
    });

    // 3. POST /api/academy/enroll (Authenticated)
    instance.post('/api/academy/enroll', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const userId = session.session.userId;
        const user = await db.select({ role: schema.users.role }).from(schema.users).where(eq(schema.users.id, userId)).limit(1);
        const isAdmin = user[0]?.role === 'admin';

        if (!isAcademyOpen() && !isAdmin) {
            return reply.status(403).send({
                message: `The Academy opens on ${ACADEMY_LAUNCH_DATE_LABEL}. Check back then to enroll.`,
                launchDate: ACADEMY_LAUNCH_DATE
            });
        }

        await db.update(schema.users)
            .set({
                academyStatus: 'enrolled',
                academyJoinedAt: new Date(),
                updatedAt: new Date()
            })
            .where(eq(schema.users.id, userId));

        return { success: true, status: 'enrolled' };
    });

    // 3. POST /api/academy/audit (Public Lead Magnet)
    instance.post(
        '/api/academy/audit',
        { config: { rateLimit: { max: 5, timeWindow: '15 minutes' } } },
        async (req, reply) => {
        const { username } = req.body as { username: string };
        if (!username) return reply.status(400).send({ message: "GitHub username is required" });

        try {
            // Check if profile README exists
            const readmeRes = await fetch(`https://api.github.com/repos/${username}/${username}`, {
                headers: { 'User-Agent': 'Evergreeners-App' }
            });
            const profileReadmeExists = readmeRes.status === 200;

            // Fetch public repositories
            const reposRes = await fetch(`https://api.github.com/users/${username}/repos?per_page=100&sort=updated`, {
                headers: { 'User-Agent': 'Evergreeners-App' }
            });

            if (reposRes.status === 403 || reposRes.status === 429) {
                console.warn(`GitHub API rate limited for audit: ${username}. Falling back to simulation.`);
                const mockScore = Math.floor(Math.random() * 30) + 40;
                return {
                    success: true,
                    rateLimited: true,
                    score: mockScore,
                    profileReadmeExists: Math.random() > 0.5,
                    graveyardIndex: Math.floor(Math.random() * 40) + 20,
                    pinnedReposCount: Math.floor(Math.random() * 4) + 1,
                    feedback: [
                        "Rate-limited by GitHub API, but estimated score indicates potential graveyard repos.",
                        "Consider creating a custom Profile README to stand out to recruiters.",
                        "Your repositories show mixed activity patterns; stay consistent to build trust."
                    ]
                };
            }

            if (!reposRes.ok) {
                return reply.status(400).send({ message: `Failed to fetch GitHub profile for ${username}` });
            }

            const repos: any[] = await reposRes.json();
            const totalRepos = repos.length;

            if (totalRepos === 0) {
                return {
                    success: true,
                    score: 20,
                    profileReadmeExists,
                    graveyardIndex: 0,
                    pinnedReposCount: 0,
                    feedback: [
                        "Your profile is a clean slate. No public repositories found.",
                        "Create your first repository and commit consistency.",
                        "Learn how to set up your GitHub profile in Evergreeners Academy!"
                    ]
                };
            }

            const now = Date.now();
            const sixMonthsAgo = now - 180 * 24 * 60 * 60 * 1000;
            
            let graveyardCount = 0;
            let starCount = 0;
            let forkCount = 0;

            repos.forEach(repo => {
                starCount += repo.stargazers_count || 0;
                if (repo.fork) forkCount++;

                const updatedAt = new Date(repo.updated_at || repo.pushed_at).getTime();
                if (updatedAt < sixMonthsAgo) {
                    graveyardCount++;
                }
            });

            const graveyardIndex = Math.round((graveyardCount / totalRepos) * 100);

            let score = 100;
            const feedback: string[] = [];

            if (!profileReadmeExists) {
                score -= 15;
                feedback.push("Missing a Profile README. Make a README repository to introduce yourself to profile visitors.");
            } else {
                feedback.push("✓ Profile README exists! Excellent for presenting your skills.");
            }

            if (graveyardIndex > 50) {
                score -= 20;
                feedback.push(`High Graveyard Index (${graveyardIndex}%): More than half of your repositories haven't been updated in 6 months. Clean up or archive inactive repos.`);
            } else if (graveyardIndex > 20) {
                score -= 10;
                feedback.push(`Moderate Graveyard Index (${graveyardIndex}%): You have some stale repositories. Keep them fresh or clean them up.`);
            } else {
                feedback.push("✓ Active portfolio: Most of your repositories are updated recently.");
            }

            if (totalRepos < 5) {
                score -= 10;
                feedback.push("Low repository count: Build and share more public projects to demonstrate versatility.");
            }

            const averageStars = starCount / totalRepos;
            if (averageStars < 0.5) {
                score -= 5;
                feedback.push("Low repository engagement: Pin your best projects and write clear READMEs to invite stars and forks.");
            }

            score = Math.max(10, Math.min(100, score));

            return {
                success: true,
                score,
                profileReadmeExists,
                graveyardIndex,
                pinnedReposCount: Math.min(6, repos.filter(r => !r.fork).length),
                feedback
            };

        } catch (err: any) {
            console.error("Profile audit error:", err);
            return reply.status(500).send({ message: "Failed to perform profile audit" });
        }
    });

    // 4. POST /api/academy/submit-pr (Authenticated)
    instance.post('/api/academy/submit-pr', async (req, reply) => {
        const session = await getSessionFromRequest(req);
        if (!session) return reply.status(401).send({ message: "Unauthorized" });

        const userId = session.session.userId;
        const { prUrl } = req.body as { prUrl: string };

        if (!prUrl) {
            return reply.status(400).send({ message: "PR URL is required" });
        }

        const prRegex = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/i;
        const match = prUrl.match(prRegex);

        if (!match) {
            return reply.status(400).send({ message: "Invalid PR URL. Format: https://github.com/owner/repo/pull/number" });
        }

        const [_, repoOwner, repoName, prNumberStr] = match;
        const prNumber = parseInt(prNumberStr, 10);

        const account = await db.select().from(schema.accounts)
            .where(and(eq(schema.accounts.userId, userId), eq(schema.accounts.providerId, 'github')))
            .limit(1);

        if (!account.length || !account[0].accessToken) {
            return reply.status(400).send({ message: "Please connect your GitHub account in profile/settings first." });
        }

        const token = account[0].accessToken;

        try {
            let githubUsername = '';
            const ghUserRes = await fetch("https://api.github.com/user", {
                headers: {
                    Authorization: `Bearer ${token}`,
                    "User-Agent": "Evergreeners-App"
                }
            });
            if (ghUserRes.ok) {
                const ghData = await ghUserRes.json();
                githubUsername = ghData.login;
            }

            if (!githubUsername) {
                return reply.status(400).send({ message: "Could not retrieve your GitHub username." });
            }

            const octokit = new Octokit({ auth: token });
            const { data: prDetail } = await octokit.rest.pulls.get({
                owner: repoOwner,
                repo: repoName,
                pull_number: prNumber
            });

            if (!prDetail.merged) {
                return reply.status(400).send({ message: "Verification failed: The pull request is not merged yet." });
            }

            if (prDetail.user?.login.toLowerCase() !== githubUsername.toLowerCase()) {
                return reply.status(400).send({ message: `Verification failed: The pull request was created by @${prDetail.user?.login}, but you are connected as @${githubUsername}.` });
            }

            if (repoOwner.toLowerCase() === githubUsername.toLowerCase()) {
                return reply.status(400).send({
                    message: "Verification failed: The PR is to your own repository. The capstone requires a contribution to an external repository."
                });
            }

            const certId = randomUUID();

            await db.update(schema.users)
                .set({
                    academyStatus: 'graduated',
                    academyPrUrl: prUrl,
                    academyCertId: certId,
                    updatedAt: new Date()
                })
                .where(eq(schema.users.id, userId));

            // AI review of the merged PR (advisory — does not block graduation)
            let review: Awaited<ReturnType<typeof reviewPullRequest>> = null;
            try {
                review = await reviewPullRequest(prUrl, token, githubUsername);
                if (review) {
                    await db.insert(schema.academyReviews)
                        .values({
                            userId,
                            certId,
                            prUrl,
                            score: review.score,
                            summary: review.summary,
                            strengths: review.strengths,
                            improvements: review.improvements,
                        })
                        .onConflictDoNothing();
                }
            } catch (err) {
                console.error('PR auto-review failed:', err);
            }

            // Async graduation email (non-blocking)
            const ghEmail = await db.query.users.findFirst({
                where: eq(schema.users.id, userId),
                columns: { email: true, name: true, username: true },
            });
            if (ghEmail?.email) {
                sendAcademyGraduationEmail({
                    to: ghEmail.email,
                    name: ghEmail.name || 'there',
                    username: ghEmail.username || '',
                    certId,
                    prUrl,
                    reviewScore: review?.score ?? null,
                    verifyHref: `${process.env.APP_URL || 'https://evergreeners.dev'}/academy/verify/${certId}`,
                }).catch((err) => console.error('Academy graduation email failed:', err.message));
            }

            const badgeStats = {
                totalCommits: 0,
                lateNightCommits: 0,
                currentStreak: 0,
                longestStreak: 0,
                hadBrokenStreak: false,
                questsCompleted: 0,
                questsAccepted: 0,
                overachieverQuests: 0,
                goalsCompleted: 0,
                goalsCompletedEarly: 0,
                accountAgeDays: 0,
                totalActiveDays: 0,
                isFirstDay: false,
                isProfilePublic: true,
                isGithubConnected: true,
                hasBio: true,
                hasLocation: true,
                leaderboardRank: null,
                profileViews: 0,
                fullYearGreen: false,
                isNewYearsCommit: false,
                isLunchBreakCommit: false,
                isFourAmCommit: false,
                hasSpeedRunnerQuest: false,
                isCountryLeader: false,
                academyGraduated: true
            };
            const newBadges = await checkAndAwardBadges(userId, badgeStats);

            return {
                success: true,
                message: "Pull request verified successfully! You have graduated!",
                certId,
                newBadges,
                review
            };

        } catch (err: any) {
            console.error("PR Verification Error:", err);
            return reply.status(400).send({ message: "Verification failed: Could not fetch PR details. Ensure the URL is correct and public." });
        }
    });

    // 5. GET /api/academy/certificate/:certId (Public)
    instance.get('/api/academy/certificate/:certId', async (req, reply) => {
        const { certId } = req.params as { certId: string };

        try {
            const userRecord = await db.select({
                name: schema.users.name,
                username: schema.users.username,
                academyJoinedAt: schema.users.academyJoinedAt,
                academyPrUrl: schema.users.academyPrUrl,
                updatedAt: schema.users.updatedAt
            })
            .from(schema.users)
            .where(eq(schema.users.academyCertId, certId))
            .limit(1);

            if (!userRecord.length) {
                return reply.status(404).send({ message: "Certificate not found" });
            }

            return {
                success: true,
                certificate: {
                    certId,
                    name: userRecord[0].name,
                    username: userRecord[0].username,
                    prUrl: userRecord[0].academyPrUrl,
                    date: userRecord[0].updatedAt || userRecord[0].academyJoinedAt || new Date()
                }
            };
        } catch (err: any) {
            console.error("Get Certificate Error:", err);
            return reply.status(500).send({ message: "Failed to load certificate" });
        }
    });

    // 6. GET /api/academy/certificate/:certId/og-image (Public — SVG social preview)
    instance.get('/api/academy/certificate/:certId/og-image', async (req, reply) => {
        const { certId } = req.params as { certId: string };

        const userRecord = await db.select({
            name: schema.users.name,
            prUrl: schema.users.academyPrUrl,
            updatedAt: schema.users.updatedAt,
            academyJoinedAt: schema.users.academyJoinedAt,
        })
        .from(schema.users)
        .where(eq(schema.users.academyCertId, certId))
        .limit(1);

        if (!userRecord.length) {
            return reply.status(404).send({ message: "Certificate not found" });
        }

        const escapeXml = (s: string) => s
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&apos;');

        const name = escapeXml(userRecord[0].name);
        const date = new Date(userRecord[0].updatedAt || userRecord[0].academyJoinedAt || new Date())
            .toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
        const shortId = escapeXml(certId.slice(0, 18) + '…');

        const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#000000"/>
      <stop offset="55%" stop-color="#0a0f0c"/>
      <stop offset="100%" stop-color="#040c08"/>
    </linearGradient>
    <linearGradient id="brd" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#10b981"/>
      <stop offset="50%" stop-color="#059669"/>
      <stop offset="100%" stop-color="#34d399"/>
    </linearGradient>
    <linearGradient id="nm" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#10b981"/>
      <stop offset="100%" stop-color="#a7f3d0"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect x="28" y="28" width="1144" height="574" rx="24" fill="none" stroke="url(#brd)" stroke-width="4" opacity="0.85"/>
  <circle cx="600" cy="150" r="52" fill="#111827" stroke="#10b981" stroke-width="3"/>
  <path d="M 580,168 L 600,130 L 620,168 Z" fill="#10b981"/>
  <circle cx="600" cy="158" r="10" fill="#10b981"/>
  <text x="600" y="252" font-family="monospace" font-size="22" fill="#10b981" font-weight="bold" letter-spacing="10" text-anchor="middle">EVERGREENERS ACADEMY</text>
  <text x="600" y="300" font-family="Arial, Helvetica, sans-serif" font-size="40" font-weight="900" fill="#ffffff" letter-spacing="3" text-anchor="middle">CERTIFICATE OF GRADUATION</text>
  <text x="600" y="360" font-family="Georgia, serif" font-size="22" fill="#9ca3af" font-style="italic" text-anchor="middle">This is to certify that</text>
  <text x="600" y="420" font-family="Arial, Helvetica, sans-serif" font-size="52" font-weight="bold" fill="url(#nm)" text-anchor="middle">${name}</text>
  <text x="600" y="475" font-family="Georgia, serif" font-size="19" fill="#9ca3af" text-anchor="middle">has completed the 4-week Git, GitHub &amp; Open Source program</text>
  <line x1="400" y1="515" x2="800" y2="515" stroke="#1f2937" stroke-width="2"/>
  <text x="105" y="560" font-family="monospace" font-size="15" fill="#4b5563">VERIFIED ID: ${shortId}</text>
  <text x="105" y="584" font-family="monospace" font-size="15" fill="#4b5563">DATE: ${escapeXml(date)}</text>
  <text x="1095" y="560" font-family="Georgia, serif, cursive" font-size="30" font-style="italic" fill="#10b981" text-anchor="end">Evergreener Lead</text>
  <text x="1095" y="588" font-family="Arial, sans-serif" font-size="13" fill="#4b5563" text-anchor="end">evergreeners.dev/verify</text>
</svg>`.trim();

        reply.header('Content-Type', 'image/svg+xml');
        reply.header('Cache-Control', 'public, max-age=86400');
        return reply.send(svg);
    });

    // 7. GET /api/academy/review/:certId (Public — AI PR review)
    instance.get('/api/academy/review/:certId', async (req, reply) => {
        const { certId } = req.params as { certId: string };

        const row = await db.select({
            score: schema.academyReviews.score,
            summary: schema.academyReviews.summary,
            strengths: schema.academyReviews.strengths,
            improvements: schema.academyReviews.improvements,
            prUrl: schema.academyReviews.prUrl,
            checkedAt: schema.academyReviews.checkedAt,
        })
        .from(schema.academyReviews)
        .where(eq(schema.academyReviews.certId, certId))
        .limit(1);

        if (!row.length) {
            return { success: true, review: null };
        }

        return {
            success: true,
            review: {
                score: row[0].score,
                summary: row[0].summary,
                strengths: row[0].strengths,
                improvements: row[0].improvements,
                prUrl: row[0].prUrl,
                checkedAt: row[0].checkedAt,
            }
        };
    });

    // 8. GET /api/academy/leaderboard (Public — cohort rankings)
    instance.get('/api/academy/leaderboard', async (_req, reply) => {
        try {
            const ACADEMY_TOTAL_LESSONS = 12;

            const students = await db.select({
                id: schema.users.id,
                name: schema.users.name,
                username: schema.users.username,
                image: schema.users.image,
                academyStatus: schema.users.academyStatus,
                academyJoinedAt: schema.users.academyJoinedAt,
            })
            .from(schema.users)
            .where(and(
                isNotNull(schema.users.academyStatus),
                ne(schema.users.academyStatus, 'none'),
                ne(schema.users.academyStatus, 'audit_completed')
            ))
            .limit(200);

            const progressRows = await db.select({
                userId: schema.lessonProgress.userId,
                count: sql<number>`count(*)::int`,
            }).from(schema.lessonProgress).groupBy(schema.lessonProgress.userId);
            const progressMap = new Map(progressRows.map((r) => [r.userId, r.count]));

            // Latest PR review score per student (reviews are one-per-cert, newest first)
            const reviewRows = await db.select({
                userId: schema.academyReviews.userId,
                score: schema.academyReviews.score,
            })
            .from(schema.academyReviews)
            .orderBy(desc(schema.academyReviews.checkedAt));
            const bestScore = new Map<string, number>();
            for (const r of reviewRows) {
                if (!bestScore.has(r.userId)) bestScore.set(r.userId, r.score);
            }

            const leaderboard = students
                .map((s) => ({
                    id: s.id,
                    name: s.name,
                    username: s.username,
                    image: s.image,
                    status: s.academyStatus,
                    lessonsCompleted: progressMap.get(s.id) || 0,
                    totalLessons: ACADEMY_TOTAL_LESSONS,
                    prScore: bestScore.get(s.id) ?? null,
                    joinedAt: s.academyJoinedAt,
                }))
                .sort(
                    (a, b) =>
                        b.lessonsCompleted - a.lessonsCompleted ||
                        (b.prScore ?? 0) - (a.prScore ?? 0) ||
                        +new Date(a.joinedAt || 0) - +new Date(b.joinedAt || 0)
                )
                .slice(0, 50)
                .map((r, i) => ({ rank: i + 1, ...r }));

            return { success: true, leaderboard };
        } catch (err) {
            console.error('Error fetching academy leaderboard:', err);
            return reply.status(500).send({ message: "Could not load the leaderboard." });
        }
    });

});

// Year Wrap routes (auth + public share) — see docs/features/year-wrap
server.register(wrappedRoutes, { getSession: getSessionFromRequest });
server.register(omsRoutes);

const start = async () => {
    try {
        const port = Number(process.env.PORT) || 3000;
        await server.listen({ port, host: '0.0.0.0' });        console.log(`Server listening on port ${port}`);

        // Start Cron Jobs
        setupCronJobs();

    } catch (err) {
        server.log.error(err);
        process.exit(1);
    }
};

start();
