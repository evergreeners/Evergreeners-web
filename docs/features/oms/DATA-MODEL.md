# OMS Season 1 — Data Model & API Surface

> **Schema:** `evergreeners` (PostgreSQL via Drizzle ORM in `server/src/db/schema.ts`)
> **Routes:** `server/src/routes/oms.ts`
> **Tracking issues:** [#142](https://github.com/evergreeners/Evergreeners-web/issues/142) – [#148](https://github.com/evergreeners/Evergreeners-web/issues/148)

## 1. Existing table (must remain intact)

### `evergreeners.oms_snowmen`

Managed in `server/src/routes/oms.ts` for the `/oms` winter notes canvas (with real-time SSE at `/api/oms/snowmen/stream`). Season 1 work must leave this table and its routes untouched.

## 2. Season 1 tables (Issue [#142](https://github.com/evergreeners/Evergreeners-web/issues/142))

All Season 1 tables live in `evergreeners` (`mySchema.table(...)` in `server/src/db/schema.ts`) and use an `oms_` prefix to avoid collisions with core platform tables.

### `evergreeners.oms_seasons`

Tracks each OMS Season and its roster lock state.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `serial` PK | |
| `number` | `integer` unique not null | `1`, `2`, `3`, `4`, … |
| `name` | `text` not null | e.g. `"Season 1"` |
| `status` | `text` not null default `'draft'` | `'draft'` · `'locked'` · `'drawn'` · `'active'` · `'completed'` |
| `locked_at` | `timestamptz` nullable | Set once when admin locks the roster |
| `locked_by` | `text` FK → `users.id` nullable | Admin who locked the roster |
| `starts_at` | `timestamptz` nullable | Optional Season start |
| `ends_at` | `timestamptz` nullable | Optional Season end |
| `created_at` | `timestamptz` not null default now | |

### `evergreeners.oms_members`

Members enrolled in a Season's roster (linked to Evergreeners `users`).

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `serial` PK | |
| `season_id` | `integer` FK → `oms_seasons.id` `ON DELETE CASCADE` | |
| `user_id` | `text` FK → `users.id` `ON DELETE CASCADE` | |
| `display_name` | `text` not null | Snapshot / preferred circle name |
| `added_by` | `text` FK → `users.id` nullable | Admin who added the member |
| `created_at` | `timestamptz` not null default now | |

Constraints: `unique (season_id, user_id)`. Server rejects inserts/deletes once `oms_seasons.locked_at IS NOT NULL`.

### `evergreeners.oms_pairings`

Unordered opponent pairings assigned to a Season. Storing `member_a_id < member_b_id` guarantees every unordered pair has a single canonical representation across Seasons 1 & 2 (and return matches in Seasons 3 & 4).

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `serial` PK | |
| `season_id` | `integer` FK → `oms_seasons.id` `ON DELETE CASCADE` | |
| `member_a_id` | `integer` FK → `oms_members.id` not null | Canonical lower member ID |
| `member_b_id` | `integer` FK → `oms_members.id` not null | Canonical higher member ID |
| `topic_picker_id` | `integer` FK → `oms_members.id` not null | Must equal `member_a_id` or `member_b_id` |
| `created_at` | `timestamptz` not null default now | |

Constraints: `unique (season_id, member_a_id, member_b_id)` and `member_a_id < member_b_id`.

### `evergreeners.oms_battles`

The scheduled battle for a pairing, including topic submission/approval, reschedule tracking, forfeit state, and averaged result.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `serial` PK | |
| `season_id` | `integer` FK → `oms_seasons.id` `ON DELETE CASCADE` | |
| `pairing_id` | `integer` FK → `oms_pairings.id` `ON DELETE CASCADE` unique | 1-to-1 with pairing |
| `topic` | `text` nullable | Submitted by Topic Picker |
| `category` | `text` nullable | One of the 6 OMS topic categories (see below) |
| `topic_status` | `text` not null default `'pending'` | `'pending'` · `'submitted'` · `'approved'` · `'changes_requested'` |
| `topic_approved_by` | `integer` FK → `oms_members.id` nullable | Assigned judge who approved |
| `scheduled_at` | `timestamptz` nullable | Battle date |
| `reschedule_count` | `integer` not null default 0 | Policy grants 1 early reschedule |
| `status` | `text` not null default `'scheduled'` | `'scheduled'` · `'completed'` · `'forfeit'` |
| `forfeited_by_member_id` | `integer` FK → `oms_members.id` nullable | Set when `status = 'forfeit'` |
| `winner_member_id` | `integer` FK → `oms_members.id` nullable | `NULL` on tie or unfinished |
| `member_a_avg_score` | `double precision` nullable | Average of 2 judge scores |
| `member_b_avg_score` | `double precision` nullable | Average of 2 judge scores |
| `completed_at` | `timestamptz` nullable | |

**Allowed `category` values:**
- `tech_innovation` — Tech and innovation
- `business_entrepreneurship` — Business and entrepreneurship
- `knowledge_current_affairs` — Knowledge and current affairs
- `psychology_relationships` — Psychology and relationships
- `personal_development_lifestyle` — Personal development and lifestyle
- `culture_creativity` — Culture and creativity

### `evergreeners.oms_judge_assignments`

Exactly two judges assigned to each battle.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `serial` PK | |
| `battle_id` | `integer` FK → `oms_battles.id` `ON DELETE CASCADE` | |
| `judge_member_id` | `integer` FK → `oms_members.id` `ON DELETE CASCADE` | Must not equal `member_a_id` or `member_b_id` |
| `created_at` | `timestamptz` not null default now | |

Constraints: `unique (battle_id, judge_member_id)`. Application + draw validation enforces 2 judges per battle and never self-judging.

### `evergreeners.oms_scores`

Individual judge scoring records for a battle (one row per assigned judge).

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `serial` PK | |
| `battle_id` | `integer` FK → `oms_battles.id` `ON DELETE CASCADE` | |
| `judge_member_id` | `integer` FK → `oms_members.id` `ON DELETE CASCADE` | Must exist in `oms_judge_assignments` for `battle_id` |
| `member_a_score` | `integer` not null | `0..100` |
| `member_b_score` | `integer` not null | `0..100` |
| `feedback` | `text` not null | Short constructive feedback |
| `submitted_at` | `timestamptz` not null default now | |

Constraints: `unique (battle_id, judge_member_id)`.

### `evergreeners.oms_xp_entries`

Append-only OMS XP ledger. See [ADR-0005](../../adr/0005-oms-append-only-xp-ledger.md).

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `serial` PK | |
| `user_id` | `text` FK → `users.id` `ON DELETE CASCADE` | Keyed by `user_id` so XP carries over across Seasons |
| `season_id` | `integer` FK → `oms_seasons.id` nullable | Season in which entry was earned/spent |
| `amount` | `integer` not null | Positive for awards (`+40`, `+100`, `+30`, `+50`), negative for approved reward redemptions |
| `reason` | `text` not null | `'battle_finish'` · `'battle_win'` · `'battle_judge'` · `'episode'` · `'reward_redemption'` |
| `battle_id` | `integer` FK → `oms_battles.id` nullable | Set when XP comes from finishing, winning, or judging a battle |
| `episode_id` | `integer` FK → `oms_episodes.id` nullable | Set when XP comes from a recorded finale episode |
| `redemption_id` | `integer` FK → `oms_redemption_requests.id` nullable | Set when XP is debited for an admin-approved reward redemption (#148) |
| `idempotency_key` | `text` unique not null | e.g. `battle:12:finish:user_abc`, `battle:12:win:user_abc`, `battle:12:judge:user_def`, `episode:3:user_abc`, `redemption:7:approve` |
| `created_at` | `timestamptz` not null default now | |

**Key invariants:**
- Typed foreign-key `CHECK` constraint enforces that exactly one of `battle_id`, `episode_id`, or `redemption_id` is non-null, guaranteeing Postgres referential integrity without a polymorphic `source_id`.
- `user_id` is indexed so `COALESCE(SUM(amount), 0)` remains fast as balances carry over across seasons (starts at `0`).
- `idempotency_key` is unique, guaranteeing that saving or re-saving a battle/episode result twice **never pays twice**.

### `evergreeners.oms_episodes`

Recorded end-of-season debates and podcasts.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `serial` PK | |
| `season_id` | `integer` FK → `oms_seasons.id` `ON DELETE CASCADE` | |
| `member_a_id` | `integer` FK → `oms_members.id` not null | |
| `member_b_id` | `integer` FK → `oms_members.id` not null | |
| `format` | `text` not null | `'debate'` · `'podcast'` |
| `title` | `text` not null | Shared topic |
| `recording_url` | `text` nullable | Optional external link |
| `recorded_at` | `timestamptz` not null default now | |

### Rewards tables (Issue [#148](https://github.com/evergreeners/Evergreeners-web/issues/148))

Added when migrating `/oms/rewards` off browser `localStorage`:
- `evergreeners.oms_reward_items` — Server-backed catalogue (seeded from `src/data/omsRewards.ts`).
- `evergreeners.oms_redemption_requests` — Member reward requests (`pending` → `approved` | `rejected`); XP is deducted via a negative `oms_xp_entries` row **only on admin approval**.

## 3. Planned Fastify API surface (`server/src/routes/oms.ts`)

| Issue | Endpoint(s) | Auth |
| --- | --- | --- |
| Existing | `GET/POST /api/oms/snowmen`, `GET /api/oms/snowmen/stream`, `POST /api/oms/snowmen/:id/cheer` | Public |
| [#143](https://github.com/evergreeners/Evergreeners-web/issues/143) | `POST /api/oms/seasons`, `POST/DELETE /api/oms/seasons/:id/members`, `POST /api/oms/seasons/:id/lock` | Admin |
| [#144](https://github.com/evergreeners/Evergreeners-web/issues/144) | `POST /api/oms/seasons/:id/draw` | Admin |
| [#145](https://github.com/evergreeners/Evergreeners-web/issues/145) | `GET /api/oms/seasons/:id`, `POST /api/oms/battles/:id/topic`, `POST /api/oms/battles/:id/topic/approve`, `PATCH /api/oms/battles/:id/schedule` | Member / Picker / Assigned Judge / Admin |
| [#146](https://github.com/evergreeners/Evergreeners-web/issues/146) | `POST /api/oms/battles/:id/scores`, `POST /api/oms/battles/:id/forfeit` | Assigned Judge / Admin |
| [#147](https://github.com/evergreeners/Evergreeners-web/issues/147) | `GET /api/oms/seasons/:id/leaderboard`, `GET /api/oms/xp/me`, `POST /api/oms/seasons/:id/episodes` | Member / Admin |
| [#148](https://github.com/evergreeners/Evergreeners-web/issues/148) | `GET/POST/PATCH/DELETE /api/oms/rewards`, `POST /api/oms/rewards/:id/request`, `POST /api/oms/redemptions/:id/approve`, `POST /api/oms/redemptions/:id/reject` | Member / Admin |
