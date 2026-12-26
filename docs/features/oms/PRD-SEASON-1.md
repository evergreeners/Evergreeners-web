# OMS Season 1 — PRD and Issues

> **Audience:** Contributors to `evergreeners/Evergreeners-web`
> **Date:** 25 December 2026
> **Routes:** `/oms` (existing winter notes) · `/oms/rewards` (existing catalogue) · `/oms/season` (new in Season 1)
> **See also:** [OMS in Plain Words](./README.md) · [How a Season Works](./HOW-A-SEASON-WORKS.md) · [Data Model](./DATA-MODEL.md)

## 1. What we are building

Just enough to run Season 1 at `evergreeners.dev/oms`:

- A locked Season roster managed by admins
- A fair random draw for pairings, judges, and topic pickers
- Two assigned judges per battle with scoring, feedback, and forfeit support
- Append-only, idempotent XP awards and a Season leaderboard
- Recording of end-of-season debates and podcasts (Episodes)
- Server-backed rewards catalogue and approval-gated XP redemptions on `/oms/rewards`

## 2. What is already in the repo

We build on top of the existing OMS foundation and **keep both existing pages working**:

| Surface | Current file(s) | Current state |
| --- | --- | --- |
| `/oms` | `src/pages/OmsLanding.tsx` | Interactive winter canvas & note snowmen with real-time SSE |
| `/oms/rewards` | `src/pages/OmsRewards.tsx`, `src/data/omsRewards.ts`, `src/components/oms/RewardCard.tsx` | Rewards catalogue with locked redemptions and sample balance (`1,250 pts`) |
| Admin rewards tab | `src/components/admin/AdminRewardsTab.tsx` | Catalogue edits saved only in browser `localStorage` + Christmas effects toggle |
| OMS API | `server/src/routes/oms.ts` | Postgres + SSE endpoints for `evergreeners.oms_snowmen` |

## 3. Non-goals (not building yet)

- **In-app payments** — Dues are collected and recorded outside the site.
- **Live video** — Battles and episodes run on external tools; debates/podcasts only need to be recorded on the site.
- **Automatic scheduling** — Battle dates are scheduled/adjusted directly without calendar automation.
- **Public self-signup** — OMS is a closed circle; admins add members to a Season roster before lock.

## 4. Ordered issue roadmap

Issues are tracked in `evergreeners/Evergreeners-web` with the `oms` label and native `blocked_by` dependencies:

```text
#142 Database tables
  └─▶ #143 Roster and lock
        └─▶ #144 Random draw
              └─▶ #145 Fixtures and topics (/oms/season)
                    └─▶ #146 Judging and results
                          └─▶ #147 XP and leaderboard
                                └─▶ #148 Rewards on real XP
```

### 1. Database tables — [#142](https://github.com/evergreeners/Evergreeners-web/issues/142)

Add `seasons`, `members`, `pairings`, `battles`, `judge assignments`, `scores`, `XP entries`, and `episodes` to `server/src/db/schema.ts` (under the `evergreeners` Postgres schema, prefixed `oms_*`).

- **Done when:**
  - A Drizzle migration runs cleanly on a fresh database.
  - XP is a list of append-only entries, and a balance is their sum.

### 2. Roster and lock — [#143](https://github.com/evergreeners/Evergreeners-web/issues/143)

_Depends on #142._ An admin adds members to a Season and locks the roster.

- **Done when:**
  - Only admins can change the roster, and the server enforces it.
  - Nobody can be added after the lock.

### 3. Random draw — [#144](https://github.com/evergreeners/Evergreeners-web/issues/144)

_Depends on #143._ Generate random opponents, non-participating judges, and topic pickers for a locked Season.

- **Done when:**
  - With 11 members, Season 1 has 33 pairs and everyone has 6 opponents.
  - Every pair has 2 judges who are not in it, and everyone judges 6 battles.
  - Season 2 uses only the 22 pairs left over (4 opponents and 4 judge duties per member).
  - Each member picks the topic 3 times in Season 1 and 2 times in Season 2.

### 4. Fixtures and topics — [#145](https://github.com/evergreeners/Evergreeners-web/issues/145)

_Depends on #144._ Add `/oms/season`.

- **Done when:**
  - Members see their opponents, judging duties, and dates.
  - The Topic Picker submits a topic with its category (one of the 6 OMS categories), and the assigned judges approve it.

### 5. Judging and results — [#146](https://github.com/evergreeners/Evergreeners-web/issues/146)

_Depends on #145._ Score battles and record outcomes.

- **Done when:**
  - Only the 2 assigned judges can score, each out of 100, with short feedback.
  - The result is the average of the two scores, and a tie gives no win bonus.
  - A forfeit can be recorded.

### 6. XP and leaderboard — [#147](https://github.com/evergreeners/Evergreeners-web/issues/147)

_Depends on #146._ Award XP idempotently, record finale episodes, and show standings.

- **Done when:**
  - Finishing gives 40 XP, winning adds 100 XP, judging gives 30 XP, and an episode gives 50 XP.
  - Saving a result twice never pays twice.

### 7. Rewards on real XP — [#148](https://github.com/evergreeners/Evergreeners-web/issues/148)

_Depends on #147._ Connect `/oms/rewards` and `AdminRewardsTab` to real server data.

- **Done when:**
  - Catalogue and balances come from the server.
  - Members request an item, and XP is deducted only when an admin approves.

## 5. Still to decide

Open product decisions to resolve with the circle before locking Season 1 or unlocking redemptions:

1. **Monthly dues:** Are we happy with ₦5,000 a month for 4 months?
2. **XP prices:** Which XP price sheet do we use? The current code (`src/data/omsRewards.ts`) lists `1,500` for the OMS Hoodie, while the original framework lists `1,000`.
3. **Roster size on lock day:** What happens if the roster is not exactly 11 members on lock day?
