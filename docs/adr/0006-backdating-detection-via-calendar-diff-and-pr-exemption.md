# ADR 0006: Backdating Detection via Calendar Diff and Merged-PR Exemption

## Status
Accepted

## Context
Gardeners can break a coding streak and later push commits with forged `GIT_AUTHOR_DATE` / `GIT_COMMITTER_DATE` values so GitHub's `contributionCalendar` retroactively fills in the missed day. At the same time, legitimate developers frequently have pull requests opened days or weeks earlier that are merged later, which also causes GitHub's `contributionCalendar` to retroactively light up the commit dates on the default branch.

## Decision
1. Implement pure, testable backdating detection in `server/src/lib/backdating.ts` and invoke it from `getGithubContributions()` whenever a Gardener's `previousCalendar` and `previousSyncedAt` are available.
2. Mark detected backdated days directly on the day entry in `users.contribution_data` JSONB (`backdated: true`) instead of adding a new database column, avoiding schema migration overhead while preserving flags across future syncs.
3. Require a **36-hour post-day grace window** before treating a `0` observation as final, and **exempt** any `0 -> >0` transition explained by a recently merged PR whose `createdAt` / `mergedAt` / commit `authoredDate` timeline is consistent with a legitimate delayed merge.
4. Treat `backdated: true` days as `0` effective contributions in streak calculation (`getGithubContributions`) and goal evaluation (`updateUserGoals`).

## Consequences
- Backdated commits pushed after a streak breaks do not restore the streak.
- Legitimate PRs opened on a branch and merged days or weeks later are not penalized.
- No Postgres schema migration is required.
