import { sql } from 'drizzle-orm';
import { pgSchema, serial, text, timestamp, boolean, jsonb, integer, doublePrecision, uuid, unique, index, check } from 'drizzle-orm/pg-core';

export const mySchema = pgSchema('evergreeners');

export const users = mySchema.table('users', {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    email: text('email').notNull().unique(),
    emailVerified: boolean('email_verified').notNull(),
    image: text('image'),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
    role: text('role').default('user'), // Custom field
    username: text('username').unique(),
    bio: text('bio'),
    location: text('location'),
    website: text('website'),
    isPublic: boolean('is_public').default(true).notNull(),
    anonymousName: text('anonymous_name'),
    streak: integer('streak').default(0),
    totalCommits: integer('total_commits').default(0),
    todayCommits: integer('today_commits').default(0), // New field for daily tracking
    yesterdayCommits: integer('yesterday_commits').default(0),
    weeklyCommits: integer('weekly_commits').default(0),
    activeDays: integer('active_days').default(0), // New: Days coded this week
    totalProjects: integer('total_projects').default(0), // New: Repos contributed to
    projectsData: jsonb('projects_data'), // New: List of repos contributed to
    languages: jsonb('languages_data'), // Mapped to existing column
    totalPullRequests: integer('total_prs').default(0), // Mapped to existing column

    contributionData: jsonb('contribution_data'), // Store full calendar data
    isGithubConnected: boolean('is_github_connected').default(false),
    bestRank: integer('best_rank'), // Best leaderboard rank ever achieved
    emailNotifications: boolean('email_notifications').default(false), // Streak reminder emails — opt-in
    passwordLoginDisabled: boolean('password_login_disabled').default(false), // Disable email/password sign-in
    eyeInsight: text('eye_insight'),
    eyeInsightUpdatedAt: timestamp('eye_insight_updated_at'),
    eyeInsightCount: integer('eye_insight_count').default(0),
    academyStatus: text('academy_status').default('none'), // 'none', 'audit_completed', 'enrolled', 'premium', 'graduated'
    academyJoinedAt: timestamp('academy_joined_at'),
    academyPrUrl: text('academy_pr_url'),
    academyCertId: text('academy_cert_id'),
    academyLessonsCompleted: integer('academy_lessons_completed').default(0),
    academyLastActiveAt: timestamp('academy_last_active_at'),
    academyLastNudgedAt: timestamp('academy_last_nudged_at'),
    isSuspended: boolean('is_suspended').default(false).notNull(),
    suspendedAt: timestamp('suspended_at'),
    suspendedReason: text('suspended_reason'),
    backdatingStrikeMonth: text('backdating_strike_month'),
    backdatingStrikeCount: integer('backdating_strike_count').default(0).notNull(),
    backdatingStrikes: jsonb('backdating_strikes'),
});

export const sessions = mySchema.table('sessions', {
    id: text('id').primaryKey(),
    expiresAt: timestamp('expires_at').notNull(),
    token: text('token').notNull().unique(),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id').notNull().references(() => users.id),
});

export const accounts = mySchema.table('accounts', {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id').notNull().references(() => users.id),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at'),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    createdAt: timestamp('created_at').notNull(),
    updatedAt: timestamp('updated_at').notNull(),
});

export const verifications = mySchema.table('verifications', {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at'),
    updatedAt: timestamp('updated_at'),
});

export const projects = mySchema.table('projects', {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    description: text('description'),
    content: text('content'),
    imageUrl: text('image_url'),
    featured: boolean('featured').default(false),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
});

export const galleryItems = mySchema.table('gallery_items', {
    id: serial('id').primaryKey(),
    title: text('title'),
    description: text('description'),
    images: jsonb('images'),
    createdAt: timestamp('created_at').defaultNow(),
});

export const stories = mySchema.table('stories', {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    excerpt: text('excerpt'),
    content: text('content'),
    coverImage: text('cover_image'),
    published: boolean('published').default(false),
    createdAt: timestamp('created_at').defaultNow(),
});

export const communityStories = mySchema.table('community_stories', {
    id: serial('id').primaryKey(),
    userId: text('user_id').references(() => users.id), // Optional: links to a registered user
    email: text('email'), // For notifications and linking
    name: text('name').notNull(),
    handle: text('handle').notNull(),
    platform: text('platform').notNull(), // 'github' or 'twitter'
    role: text('role'),
    featured: boolean('featured').default(false),
    quote: text('quote').notNull(),
    image: text('image'),
    approved: boolean('approved').default(false),
    heroFeatured: boolean('hero_featured').default(false),
    createdAt: timestamp('created_at').defaultNow(),
});

export const events = mySchema.table('events', {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    date: text('date').notNull(),
    time: text('time').notNull(),
    type: text('type').notNull(), // 'Live Session', 'Hackathon', etc.
    description: text('description'),
    attendees: integer('attendees').default(0),
    icon: text('icon'), // Name of the icon (e.g., 'Flame', 'Calendar')
    createdAt: timestamp('created_at').defaultNow(),
});

export const goals = mySchema.table('goals', {
    id: serial('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id),
    title: text('title').notNull(),
    type: text('type').notNull(),
    target: integer('target').notNull(),
    current: integer('current').default(0).notNull(),
    dueDate: text('due_date'),
    completed: boolean('completed').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
});

export const quests = mySchema.table('quests', {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    repoUrl: text('repo_url').notNull(),
    tags: jsonb('tags').$type<string[]>(),
    difficulty: text('difficulty').notNull(),
    points: integer('points').default(10),
    isOpenQuest: boolean('is_open_quest').default(false),
    createdBy: text('created_by'),
    createdAt: timestamp('created_at').defaultNow(),
    updatedAt: timestamp('updated_at').defaultNow(),
});

export const userQuests = mySchema.table('user_quests', {
    id: serial('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id),
    questId: integer('quest_id').notNull().references(() => quests.id),
    status: text('status').default('active'),
    startedAt: timestamp('started_at').defaultNow(),
    completedAt: timestamp('completed_at'),
    forkUrl: text('fork_url'),
});

// ─── Notifications ────────────────────────────────────────────────────────────

export const notifications = mySchema.table('notifications', {
    id: serial('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').notNull(), // 'goal' | 'quest' | 'badge' | 'streak' | 'leaderboard'
    title: text('title').notNull(),
    message: text('message').notNull(),
    link: text('link'),
    read: boolean('read').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow(),
});

// Web Push subscriptions (browser-level push)
export const pushSubscriptions = mySchema.table('push_subscriptions', {
    id: serial('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    createdAt: timestamp('created_at').defaultNow(),
});

// ─── Badge System ───────────────────────────────────────────────────────────────

export const userBadges = mySchema.table('user_badges', {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    badgeId: text('badge_id').notNull(),
    earnedAt: timestamp('earned_at').defaultNow().notNull(),
}, (table) => ({
    // Ensure a user can't earn the same badge twice
    uniqueUserBadge: unique('user_badges_user_id_badge_id_unique').on(table.userId, table.badgeId),
}));

// ─── Academy Waitlist ──────────────────────────────────────────────────────────
// Email capture shown to visitors before the Academy launch gate opens.

export const academyWaitlist = mySchema.table('academy_waitlist', {
    id: serial('id').primaryKey(),
    email: text('email').notNull().unique(),
    createdAt: timestamp('created_at').defaultNow(),
});

// Per-lesson progress (server-backed, replaces localStorage-only tracking)
export const lessonProgress = mySchema.table('lesson_progress', {
    id: serial('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    lessonId: text('lesson_id').notNull(),
    completedAt: timestamp('completed_at').defaultNow().notNull(),
}, (table) => ({
    uniqueLessonProgress: unique('lesson_progress_user_lesson_unique').on(table.userId, table.lessonId),
}));
// AI-generated review for a submitted capstone PR
export const academyReviews = mySchema.table('academy_reviews', {
    id: serial('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    certId: text('cert_id').notNull(),
    prUrl: text('pr_url').notNull(),
    score: integer('score').notNull(),
    summary: text('summary'),
    strengths: jsonb('strengths').$type<string[]>(),
    improvements: jsonb('improvements').$type<string[]>(),
    checkedAt: timestamp('checked_at').defaultNow().notNull(),
}, (table) => ({
    uniqueReviewCert: unique('academy_reviews_cert_id_unique').on(table.certId),
}));

// Curriculum lessons (DB-backed source of truth for the student portal)
export const academyLessons = mySchema.table('academy_lessons', {
    id: text('id').primaryKey(),       // e.g. "1.1"
    week: integer('week').notNull(),   // 1–4
    weekTitle: text('week_title').notNull(),
    title: text('title').notNull(),
    duration: text('duration').notNull(),
    description: text('description').notNull(),
    content: text('content').notNull(),
    lab: text('lab').notNull(),        // LearnGitBranching level slug
    sortOrder: integer('sort_order').notNull().default(0),
});

// ─── Year Wrap ────────────────────────────────────────────────────────────────
// One durable snapshot per Gardener per calendar year. Past years are written once
// and never auto-regenerated; the current year is refreshed on demand.
// See docs/features/year-wrap/DATA-MODEL.md.

export const wrappedSnapshots = mySchema.table('wrapped_snapshots', {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    year: integer('year').notNull(),
    data: jsonb('data').notNull(),
    version: integer('version').default(1).notNull(),
    generatedAt: timestamp('generated_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
    source: text('source').default('manual').notNull(), // 'manual' | 'cron' | 'fallback'
    shareSlug: text('share_slug').unique(),             // null = not shared
    sharedAt: timestamp('shared_at'),
    views: integer('views').default(0).notNull(),
}, (table) => ({
    uniqueUserYear: unique('wrapped_snapshots_user_year_unique').on(table.userId, table.year),
    yearIdx: index('wrapped_snapshots_year_idx').on(table.year),
}));

export const wrappedReleases = mySchema.table('wrapped_releases', {
    year: integer('year').primaryKey(),
    isLive: boolean('is_live').default(false).notNull(),
    launchedAt: timestamp('launched_at'),
    emailSubject: text('email_subject'),
    emailBody: text('email_body'),
    emailedAt: timestamp('emailed_at'),
    emailedCount: integer('emailed_count').default(0).notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ─── The Eye: Watchlist ────────────────────────────────────────────────────────

export const watchlist = mySchema.table('watchlist', {
    id: serial('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    githubUsername: text('github_username').notNull(),
    displayName: text('display_name'),
    avatarUrl: text('avatar_url'),
    addedAt: timestamp('added_at').defaultNow(),
    // Cached stats (refreshed periodically)
    cachedStats: jsonb('cached_stats'),
    lastRefreshed: timestamp('last_refreshed'),
}, (table) => ({
    uniqueWatchlistEntry: unique('watchlist_user_id_github_username_unique').on(table.userId, table.githubUsername),
}));

// ─── OMS (Open Minds Society) Season 1+ ───────────────────────────────────────

export const omsSeasons = mySchema.table('oms_seasons', {
    id: serial('id').primaryKey(),
    number: integer('number').notNull().unique(),
    name: text('name').notNull(),
    status: text('status').notNull().default('draft'), // 'draft' | 'locked' | 'drawn' | 'active' | 'completed'
    flowVersion: integer('flow_version').notNull().default(1), // 1 = legacy S1–S4 random draw; 2 = niche-matched 3-stage flow
    isClosedTest: boolean('is_closed_test').notNull().default(false),
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    lockedBy: text('locked_by').references(() => users.id, { onDelete: 'set null' }),
    startsAt: timestamp('starts_at', { withTimezone: true }),
    stage1EndsAt: timestamp('stage1_ends_at', { withTimezone: true }),
    stage2EndsAt: timestamp('stage2_ends_at', { withTimezone: true }),
    endsAt: timestamp('ends_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const omsMemberNiches = mySchema.table('oms_member_niches', {
    id: serial('id').primaryKey(),
    seasonId: integer('season_id').notNull().references(() => omsSeasons.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    focusId: text('focus_id').notNull(),
    subNicheId: text('sub_niche_id').notNull(),
    priority: integer('priority').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
    uniqueSeasonUserPriority: unique('oms_member_niches_season_user_priority_unique').on(
        table.seasonId,
        table.userId,
        table.priority
    ),
    uniqueSeasonUserNiche: unique('oms_member_niches_season_user_niche_unique').on(
        table.seasonId,
        table.userId,
        table.focusId,
        table.subNicheId
    ),
    priorityCheck: check('oms_member_niches_priority_check', sql`${table.priority} BETWEEN 1 AND 50`),
    seasonNicheIdx: index('oms_member_niches_season_niche_idx').on(
        table.seasonId,
        table.focusId,
        table.subNicheId
    ),
}));

export const omsMembers = mySchema.table('oms_members', {
    id: serial('id').primaryKey(),
    seasonId: integer('season_id').notNull().references(() => omsSeasons.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    displayName: text('display_name').notNull(),
    addedBy: text('added_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
    uniqueSeasonMember: unique('oms_members_season_user_unique').on(table.seasonId, table.userId),
    userIdx: index('oms_members_user_idx').on(table.userId),
}));

export const omsPairings = mySchema.table('oms_pairings', {
    id: serial('id').primaryKey(),
    seasonId: integer('season_id').notNull().references(() => omsSeasons.id, { onDelete: 'cascade' }),
    memberAId: integer('member_a_id').notNull().references(() => omsMembers.id, { onDelete: 'cascade' }),
    memberBId: integer('member_b_id').notNull().references(() => omsMembers.id, { onDelete: 'cascade' }),
    topicPickerId: integer('topic_picker_id').notNull().references(() => omsMembers.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
    uniqueSeasonPairing: unique('oms_pairings_season_pair_unique').on(table.seasonId, table.memberAId, table.memberBId),
    canonicalPairCheck: check('oms_pairings_canonical_check', sql`${table.memberAId} < ${table.memberBId}`),
}));

export const omsBattles = mySchema.table('oms_battles', {
    id: serial('id').primaryKey(),
    seasonId: integer('season_id').notNull().references(() => omsSeasons.id, { onDelete: 'cascade' }),
    pairingId: integer('pairing_id').unique().references(() => omsPairings.id, { onDelete: 'cascade' }), // v1 only; null for v2 directed battles
    challengerMemberId: integer('challenger_member_id').references(() => omsMembers.id, { onDelete: 'cascade' }),
    hostMemberId: integer('host_member_id').references(() => omsMembers.id, { onDelete: 'cascade' }),
    judgeMemberId: integer('judge_member_id').references(() => omsMembers.id, { onDelete: 'cascade' }),
    legNumber: integer('leg_number').notNull().default(1),
    matchedFocusId: text('matched_focus_id'),
    matchedSubNicheId: text('matched_sub_niche_id'),
    matchTier: text('match_tier'), // 'sub_niche' | 'focus' | 'manual_override'
    suggestedAt: timestamp('suggested_at', { withTimezone: true }),
    topic: text('topic'),
    category: text('category'), // 'tech_innovation' | 'business_entrepreneurship' | 'knowledge_current_affairs' | 'psychology_relationships' | 'personal_development_lifestyle' | 'culture_creativity'
    topicStatus: text('topic_status').notNull().default('pending'), // 'pending' | 'submitted' | 'approved' | 'changes_requested'
    topicApprovedBy: integer('topic_approved_by').references(() => omsMembers.id, { onDelete: 'set null' }),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
    battleFormat: text('battle_format').notNull().default('live_session'), // 'live_session' | 'submission'
    sessionUrl: text('session_url'),
    sessionUrlUpdatedAt: timestamp('session_url_updated_at', { withTimezone: true }),
    challengerSubmissionUrl: text('challenger_submission_url'),
    challengerSubmissionNote: text('challenger_submission_note'),
    challengerSubmittedAt: timestamp('challenger_submitted_at', { withTimezone: true }),
    hostSubmissionUrl: text('host_submission_url'),
    hostSubmissionNote: text('host_submission_note'),
    hostSubmittedAt: timestamp('host_submitted_at', { withTimezone: true }),
    peerVotingOpensAt: timestamp('peer_voting_opens_at', { withTimezone: true }),
    peerVotingClosesAt: timestamp('peer_voting_closes_at', { withTimezone: true }),
    peerVotesFinalizedAt: timestamp('peer_votes_finalized_at', { withTimezone: true }),
    rescheduleCount: integer('reschedule_count').notNull().default(0),
    status: text('status').notNull().default('scheduled'), // 'scheduled' | 'completed' | 'forfeit'
    forfeitedByMemberId: integer('forfeited_by_member_id').references(() => omsMembers.id, { onDelete: 'set null' }),
    winnerMemberId: integer('winner_member_id').references(() => omsMembers.id, { onDelete: 'set null' }),
    memberAAvgScore: doublePrecision('member_a_avg_score'),
    memberBAvgScore: doublePrecision('member_b_avg_score'),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    verificationStatus: text('verification_status').notNull().default('pending'), // 'pending' | 'verified' | 'rejected'
    verifiedBy: text('verified_by').references(() => users.id, { onDelete: 'set null' }),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    verificationNote: text('verification_note'),
}, (table) => ({
    seasonIdx: index('oms_battles_season_idx').on(table.seasonId),
    seasonVerificationIdx: index('oms_battles_season_verification_idx').on(
        table.seasonId,
        table.verificationStatus
    ),
    battleFormatCheck: check(
        'oms_battles_format_check',
        sql`${table.battleFormat} IN ('live_session', 'submission')`
    ),
    distinctOpponentsCheck: check(
        'oms_battles_distinct_opponents_check',
        sql`${table.challengerMemberId} IS NULL OR ${table.hostMemberId} IS NULL OR ${table.challengerMemberId} <> ${table.hostMemberId}`
    ),
    judgeNotParticipantCheck: check(
        'oms_battles_judge_not_participant_check',
        sql`${table.judgeMemberId} IS NULL OR ((${table.challengerMemberId} IS NULL OR ${table.judgeMemberId} <> ${table.challengerMemberId}) AND (${table.hostMemberId} IS NULL OR ${table.judgeMemberId} <> ${table.hostMemberId}))`
    ),
}));

export const omsJudgeAssignments = mySchema.table('oms_judge_assignments', {
    id: serial('id').primaryKey(),
    battleId: integer('battle_id').notNull().references(() => omsBattles.id, { onDelete: 'cascade' }),
    judgeMemberId: integer('judge_member_id').notNull().references(() => omsMembers.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
    uniqueBattleJudge: unique('oms_judge_assignments_battle_judge_unique').on(table.battleId, table.judgeMemberId),
}));

export const omsScores = mySchema.table('oms_scores', {
    id: serial('id').primaryKey(),
    battleId: integer('battle_id').notNull().references(() => omsBattles.id, { onDelete: 'cascade' }),
    judgeMemberId: integer('judge_member_id').references(() => omsMembers.id, { onDelete: 'cascade' }),
    memberAScore: integer('member_a_score').notNull(),
    memberBScore: integer('member_b_score').notNull(),
    feedback: text('feedback').notNull(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
    uniqueBattleScoreJudge: unique('oms_scores_battle_judge_unique').on(table.battleId, table.judgeMemberId),
}));

export const omsBattleVotes = mySchema.table('oms_battle_votes', {
    id: serial('id').primaryKey(),
    battleId: integer('battle_id').notNull().references(() => omsBattles.id, { onDelete: 'cascade' }),
    voterMemberId: integer('voter_member_id').notNull().references(() => omsMembers.id, { onDelete: 'cascade' }),
    memberAPoints: integer('member_a_points').notNull(),
    memberBPoints: integer('member_b_points').notNull(),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
    uniqueBattleVoter: unique('oms_battle_votes_battle_voter_unique').on(table.battleId, table.voterMemberId),
    battleIdx: index('oms_battle_votes_battle_idx').on(table.battleId),
    pointsCheck: check(
        'oms_battle_votes_points_check',
        sql`${table.memberAPoints} >= 0 AND ${table.memberAPoints} <= 10 AND ${table.memberBPoints} >= 0 AND ${table.memberBPoints} <= 10 AND (${table.memberAPoints} + ${table.memberBPoints}) <= 10`
    ),
}));

export const omsEpisodes = mySchema.table('oms_episodes', {
    id: serial('id').primaryKey(),
    seasonId: integer('season_id').notNull().references(() => omsSeasons.id, { onDelete: 'cascade' }),
    memberAId: integer('member_a_id').notNull().references(() => omsMembers.id, { onDelete: 'cascade' }),
    memberBId: integer('member_b_id').notNull().references(() => omsMembers.id, { onDelete: 'cascade' }),
    format: text('format').notNull().default('podcast'), // 'debate' | 'podcast'
    title: text('title').notNull(),
    recordingUrl: text('recording_url'),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
    seasonIdx: index('oms_episodes_season_idx').on(table.seasonId),
}));

export const omsRewardItems = mySchema.table('oms_reward_items', {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description').notNull(),
    category: text('category').notNull(),
    categoryLabel: text('category_label').notNull(),
    pointsCost: integer('points_cost').notNull(),
    availability: text('availability').notNull().default('available'),
    image: text('image').notNull(),
    featured: boolean('featured').default(false).notNull(),
    spec: text('spec'),
    sortOrder: integer('sort_order').default(0).notNull(),
    positionMin: integer('position_min'),
    positionMax: integer('position_max'),
    positionLabel: text('position_label'),
});

export const omsRedemptionRequests = mySchema.table('oms_redemption_requests', {
    id: serial('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    rewardId: text('reward_id').notNull().references(() => omsRewardItems.id, { onDelete: 'restrict' }),
    xpCost: integer('xp_cost').notNull(),
    status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
    note: text('note'),
    reviewedBy: text('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
    userStatusIdx: index('oms_redemption_requests_user_status_idx').on(table.userId, table.status),
}));

export const omsOpenSessions = mySchema.table('oms_open_sessions', {
    id: serial('id').primaryKey(),
    seasonId: integer('season_id').notNull().references(() => omsSeasons.id, { onDelete: 'cascade' }),
    memberId: integer('member_id').notNull().references(() => omsMembers.id, { onDelete: 'cascade' }),
    topic: text('topic').notNull(),
    focusId: text('focus_id'),
    subNicheId: text('sub_niche_id'),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
    resourceUrl: text('resource_url'),
    status: text('status').notNull().default('planned'), // 'planned' | 'voting' | 'completed' | 'submitted' | 'verified' | 'rejected'
    votingOpensAt: timestamp('voting_opens_at', { withTimezone: true }),
    votingClosesAt: timestamp('voting_closes_at', { withTimezone: true }),
    pointsFinalizedAt: timestamp('points_finalized_at', { withTimezone: true }),
    maxPointsPerVoter: integer('max_points_per_voter').notNull().default(20),
    verifiedBy: text('verified_by').references(() => users.id, { onDelete: 'set null' }),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    verificationNote: text('verification_note'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
    uniqueSeasonMember: unique('oms_open_sessions_season_member_unique').on(
        table.seasonId,
        table.memberId
    ),
    seasonStatusIdx: index('oms_open_sessions_season_status_idx').on(table.seasonId, table.status),
}));

export const omsOpenSessionVotes = mySchema.table('oms_open_session_votes', {
    id: serial('id').primaryKey(),
    openSessionId: integer('open_session_id').notNull().references(() => omsOpenSessions.id, { onDelete: 'cascade' }),
    voterMemberId: integer('voter_member_id').notNull().references(() => omsMembers.id, { onDelete: 'cascade' }),
    points: integer('points').notNull(),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
    uniqueSessionVoter: unique('oms_open_session_votes_session_voter_unique').on(
        table.openSessionId,
        table.voterMemberId
    ),
    pointsCheck: check('oms_open_session_votes_points_check', sql`${table.points} >= 0 AND ${table.points} <= 20`),
    sessionIdx: index('oms_open_session_votes_session_idx').on(table.openSessionId),
}));

export const omsOpenDialogues = mySchema.table('oms_open_dialogues', {
    id: serial('id').primaryKey(),
    seasonId: integer('season_id').notNull().references(() => omsSeasons.id, { onDelete: 'cascade' }),
    title: text('title'),
    discussionUrl: text('discussion_url'),
    status: text('status').notNull().default('paired'), // 'paired' | 'submitted' | 'verified' | 'rejected'
    verifiedBy: text('verified_by').references(() => users.id, { onDelete: 'set null' }),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    verificationNote: text('verification_note'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
    seasonStatusIdx: index('oms_open_dialogues_season_status_idx').on(table.seasonId, table.status),
}));

export const omsOpenDialogueParticipants = mySchema.table('oms_open_dialogue_participants', {
    id: serial('id').primaryKey(),
    dialogueId: integer('dialogue_id').notNull().references(() => omsOpenDialogues.id, { onDelete: 'cascade' }),
    memberId: integer('member_id').notNull().references(() => omsMembers.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
    uniqueDialogueMember: unique('oms_open_dialogue_participants_unique').on(
        table.dialogueId,
        table.memberId
    ),
}));

export const omsXpEntries = mySchema.table('oms_xp_entries', {
    id: serial('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    seasonId: integer('season_id').references(() => omsSeasons.id, { onDelete: 'set null' }),
    amount: integer('amount').notNull(),
    reason: text('reason').notNull(), // 'battle_finish' | 'battle_win' | 'battle_primary_niche' | 'battle_judge' | 'battle_peer' | 'open_session' | 'open_dialogue' | 'episode' | 'reward_redemption'
    battleId: integer('battle_id').references(() => omsBattles.id, { onDelete: 'cascade' }),
    episodeId: integer('episode_id').references(() => omsEpisodes.id, { onDelete: 'cascade' }),
    redemptionId: integer('redemption_id').references(() => omsRedemptionRequests.id, { onDelete: 'cascade' }),
    openSessionId: integer('open_session_id').references(() => omsOpenSessions.id, { onDelete: 'cascade' }),
    openDialogueId: integer('open_dialogue_id').references(() => omsOpenDialogues.id, { onDelete: 'cascade' }),
    idempotencyKey: text('idempotency_key').notNull().unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
    userIdx: index('oms_xp_entries_user_idx').on(table.userId),
    seasonIdx: index('oms_xp_entries_season_idx').on(table.seasonId),
    sourceCheck: check(
        'oms_xp_entries_single_source_check',
        sql`(
            (${table.battleId} IS NOT NULL)::int +
            (${table.episodeId} IS NOT NULL)::int +
            (${table.redemptionId} IS NOT NULL)::int +
            (${table.openSessionId} IS NOT NULL)::int +
            (${table.openDialogueId} IS NOT NULL)::int
        ) = 1`
    ),
}));

export const omsAdmins = mySchema.table('oms_admins', {
    userId: text('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
    grantedBy: text('granted_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const omsInvites = mySchema.table('oms_invites', {
    id: serial('id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    email: text('email').notNull(),
    seasonId: integer('season_id').references(() => omsSeasons.id, { onDelete: 'set null' }),
    tokenHash: text('token_hash').notNull().unique(),
    invitedBy: text('invited_by').references(() => users.id, { onDelete: 'set null' }),
    status: text('status').notNull().default('pending'), // 'pending' | 'accepted' | 'revoked'
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
}, (table) => ({
    userIdx: index('oms_invites_user_idx').on(table.userId),
    statusIdx: index('oms_invites_status_idx').on(table.status),
}));
