# Backdating Detection & Streak Integrity

## Background & Research Findings

### 1. How Git & GitHub Count Contributions
Every Git commit stores two distinct timestamps:
- **`GIT_AUTHOR_DATE`**: When the change was originally authored. **GitHub's `contributionCalendar` uses this timestamp** to place commit squares on a user's contribution graph.
- **`GIT_COMMITTER_DATE`**: When the commit object was created, amended, rebased, or applied.

A commit only appears in a user's GitHub `contributionsCollection.contributionCalendar` when:
1. It lands on the repository's **default branch** (e.g. `main` / `master`) or `gh-pages`.
2. The commit author email is verified and linked to the user's GitHub account.
3. The repository is public, or the OAuth token querying GraphQL has access to the private repository.

### 2. How Backdating Works
A user who breaks their streak on day `D` (e.g. `2026-12-25`) can retroactively patch that gap days later (e.g. on `2026-12-28`) by creating or amending commits with past dates:

```bash
GIT_AUTHOR_DATE="2026-12-25T12:00:00" \
GIT_COMMITTER_DATE="2026-12-25T12:00:00" \
git commit --amend --no-edit
git push --force
```

Once pushed to `main`, GitHub's `contributionCalendar` retroactively updates `2026-12-25` from `0` to `>= 1`, which would falsely restore a broken streak if Evergreeners trusted `contributionCalendar` blindly.

Note that GitHub removed `pushedDate` from the GraphQL API in mid-2023, so `contributionCalendar` alone does not tell you *when* a commit was pushed to the default branch.

### 3. Why Naive Diffing Breaks Legitimate Pull Requests
If a system naively flags **any** past day that changes from `0` to `> 0` as backdating, it creates false positives on legitimate workflows:

- **Delayed PR Merge (Standard Merge / Rebase-and-Merge):**
  A developer opens a PR on Dec 20 with commits authored on Dec 20–22. While the PR is open on a feature branch, those commits are **not** on the default branch, so `contributionCalendar` shows `0` for Dec 21 and Dec 22. When a maintainer merges the PR on Dec 28, GitHub retroactively lights up Dec 21 and Dec 22 on the contribution graph. **This is legitimate work, not backdating.**
- **Squash and Merge:**
  GitHub creates a single new commit on the default branch with the merge timestamp (`Dec 28`), so only Dec 28 lights up (no past days change).
- **Timezone & Indexing Lag:**
  GitHub's `contributionCalendar` uses the user's profile timezone, whereas Evergreeners' hourly sync runs in UTC. A late-night commit in `UTC-8` can belong to the previous UTC date, and GitHub background indexing can lag slightly around day boundaries.

---

## Evergreeners Detection Architecture

Because Evergreeners syncs connected Gardeners hourly (as well as on login, manual sync, and webhooks), we already persist each Gardener's `contributionData` (`users.contribution_data` JSONB) and `updatedAt` timestamp.

Our detector (`server/src/lib/backdating.ts`) compares the **previous stored calendar** against the **incoming GitHub calendar** using four rules:

### Rule 1: Carry Forward Existing Flags
Any date `D` already marked `backdated: true` in `previousCalendar` remains `backdated: true` as long as `incomingCount > 0`.

### Rule 2: 36-Hour Grace Window & Prior-Observation Guard
A day `D` is only eligible for backdating detection if:
1. `now >= endOfDayUtc(D) + 36h` (guarantees `D` has ended in every timezone from `UTC-12` to `UTC+14` and GitHub indexing has settled).
2. `previousSyncedAt >= endOfDayUtc(D) + 36h` (Evergreeners actually observed `D` *after* `D` closed and its grace window elapsed).
3. `previousCount === 0` and `incomingCount > 0`.

First-time syncs (`previousCalendar` empty or `previousSyncedAt === null`) never flag historical days.

### Rule 3: Legitimate Delayed PR Merge Exemption
Before flagging `D` as `backdated: true`, we inspect the user's recently merged PRs from GitHub GraphQL (`user.pullRequests(first: 30, states: [MERGED], orderBy: {field: UPDATED_AT, direction: DESC})`).

A merged PR legitimately explains day `D` if:
1. It was merged recently (`mergedAt >= previousSyncedAt - 24h`, or within 14 days of `now`).
2. It contains at least one commit whose `authoredDate` falls on `D` (with a `±1 day` tolerance for timezone differences).
3. **Anti-abuse check on PR creation time:**
   - Either `pr.createdAt <= endOfDayUtc(D) + 36h` (the PR was already open by the time `D` closed), **OR**
   - `pr.mergedAt - pr.createdAt >= 24h` **and** `pr.createdAt - authoredDate <= 14 days` (the developer worked on a branch, opened a PR days later, and it waited for review/merge — rather than opening and self-merging a brand-new PR on the same day to launder backdated commits).

### Rule 4: Fail-Open on Missing PR Metadata
If the PR GraphQL query is unavailable (e.g., omitted in a partial response), the detector does **not** flag new days as backdated, avoiding false positives.

---

## Effect on Streaks & Goals
- Flagged days are stored directly in `users.contribution_data` with `backdated: true` (keeping the raw `contributionCount` intact for auditability).
- Streak calculation in [github.ts](file:///home/adam/Projects/Evergreeners-main/server/src/lib/github.ts) and goal evaluation in [goals.ts](file:///home/adam/Projects/Evergreeners-main/server/src/lib/goals.ts) treat any day with `backdated: true` as having `0` effective contributions.
- Consequently, backdating a missed day **never** bridges or restores a broken streak.

---

## Immediate Email, Monthly 3-Strike Suspension & Admin Restore

1. **Immediate Notification & Email (`server/src/lib/backdating-enforcement.ts`):**
   - Whenever `newlyFlaggedDates.length > 0`, `enforceBackdatingPolicyForUser` increments the user's monthly strike count (`backdating_strike_count` for `backdating_strike_month = YYYY-MM`), appends the incident to `backdating_strikes`, creates an in-app notification, and immediately sends `sendBackdatingWarningEmail` via Resend.
   - Strike counts automatically reset when a new UTC calendar month begins.
2. **Automatic Suspension on 3rd Strike in a Month:**
   - On strike `3 / 3` in the same month, the user's account is marked `is_suspended = true`, `suspended_at = now`, `suspended_reason` is recorded, and their `streak` / daily commit counters are zeroed.
   - Suspended accounts are excluded from the leaderboard, skipped in hourly GitHub syncs, blocked from email sign-in (`enforcePasswordLoginPolicy`), and rejected with `403 ACCOUNT_SUSPENDED` on authenticated endpoints (`requireAuth`, `requireAdmin`, `POST /api/user/sync-github`).
3. **Admin Dashboard Restoration:**
   - Admins can view all suspended accounts and active monthly warnings under the **Suspended** tab in [AdminDashboard.tsx](file:///home/adam/Projects/Evergreeners-main/src/pages/AdminDashboard.tsx) (`AdminSuspendedTab`, backed by `GET /api/admin/suspended-users`).
   - Clicking **Restore Account** calls `POST /api/admin/users/:userId/restore`, which clears `is_suspended`, resets `backdating_strike_count` to `0`, sends an in-app notification, and emails the Gardener via `sendAccountRestoredEmail`.
