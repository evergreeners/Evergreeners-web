# OMS v2 — System Architecture Blueprint

> **Status:** Approved blueprint (ready for Phase 1 implementation) · 31 December 2026
> **Proposal Issue:** [#244](https://github.com/evergreeners/Evergreeners-web/issues/244)
> **Related docs:** [v2 Season Flow Proposal](./PROPOSAL-V2-SEASON-FLOW.md) · [Data Model (v1)](./DATA-MODEL.md) · [OMS in Plain Words](./README.md) · [ADR-0005 (XP Ledger)](../../adr/0005-oms-append-only-xp-ledger.md) · [ADR-0007 (v2 Directed Battles & Verified XP)](../../adr/0007-oms-v2-directed-battles-and-admin-verified-xp.md)
> **Implementation Issues:** [#246](https://github.com/evergreeners/Evergreeners-web/issues/246) → [#247](https://github.com/evergreeners/Evergreeners-web/issues/247) → ([#248](https://github.com/evergreeners/Evergreeners-web/issues/248), [#249](https://github.com/evergreeners/Evergreeners-web/issues/249), [#250](https://github.com/evergreeners/Evergreeners-web/issues/250)) → [#251](https://github.com/evergreeners/Evergreeners-web/issues/251)

---

## 1. Architectural Goals & Backward Compatibility

OMS v2 adds dynamic-roster niche matching, a 3-stage Season arc (**Battles → Open Session → Open Dialogue**), single-judge scoring, and admin-verified priority XP **without breaking Season 1 data, APIs, or `/oms/rewards` swag redemptions**.

- **Versioned Seasons:** `evergreeners.oms_seasons.flow_version` defaults to `1` for existing seasons and is set to `2` for new v2 seasons.
- **Zero mutation of v1 tables:** `oms_pairings` and `oms_judge_assignments` remain untouched for `flow_version = 1`.
- **Single shared XP ledger:** `evergreeners.oms_xp_entries` remains the single source of truth for XP balances across v1 and v2 Seasons, keeping carry-over swag redemptions seamless (see [ADR-0005](../../adr/0005-oms-append-only-xp-ledger.md) and [ADR-0007](../../adr/0007-oms-v2-directed-battles-and-admin-verified-xp.md)).
- **Pure domain core:** Matching, validation, XP planning, and leaderboard aggregation live in pure TypeScript modules under `server/src/lib/` tested via `tsx --test` without needing a live database.

---

## 2. System & Module Topology

```mermaid
flowchart TD
    subgraph Client["Frontend (React + Vite + React Query)"]
        OmsSeason["OmsSeason.tsx\n(Stage 1 Battles · Open Session · Open Dialogue · Leaderboard)"]
        OmsAdmin["OmsAdmin.tsx\n(Niche Preview · Open Dialogue Pairing · Verification Queue)"]
        OmsApi["src/lib/omsApi.ts\n(Cached Auth + GET Dedup)"]
        OmsQuery["src/lib/omsQuery.ts\n(SSE Invalidation + Fallback Poll)"]
        OmsNichesUI["src/lib/omsNiches.ts\n(Focus / Sub-Niche Labels)"]
    end

    subgraph Server["Backend (Fastify + Drizzle ORM)"]
        Routes["server/src/routes/oms-season.ts\n(Auth + Role Gates + SSE broadcastOmsUpdate)"]
        Niches["server/src/lib/oms-niches.ts\n(6 Focus · Sub-Niche Taxonomy)"]
        DrawV2["server/src/lib/oms-draw-v2.ts\n(Dynamic N Matcher · Judge Balancer · Dialogue Pairer)"]
        Verify["server/src/lib/oms-verification.ts\n(Queue Builder · Transition Guards)"]
        XpMod["server/src/lib/oms-xp.ts\n(Priority XP Plans + Idempotency Keys)"]
        Board["server/src/lib/oms-leaderboard.ts\n(Per-Stage Standings Aggregation)"]
    end

    subgraph DB["PostgreSQL (evergreeners schema)"]
        Tables["oms_seasons · oms_members · oms_member_niches\noms_battles · oms_scores · oms_open_sessions\noms_open_dialogues · oms_open_dialogue_participants\noms_xp_entries · oms_reward_items · oms_redemption_requests"]
    end

    OmsSeason --> OmsApi
    OmsAdmin --> OmsApi
    OmsSeason --> OmsNichesUI
    OmsAdmin --> OmsNichesUI
    OmsQuery --> Routes
    OmsApi --> Routes
    Routes --> Niches
    Routes --> DrawV2
    Routes --> Verify
    Routes --> XpMod
    Routes --> Board
    Routes --> Tables
```

---

## 3. Data Model & PostgreSQL / Drizzle Schema Delta

### Entity-Relationship Diagram

```mermaid
erDiagram
    oms_seasons ||--o{ oms_members : "has roster"
    oms_seasons ||--o{ oms_member_niches : "collects priorities"
    oms_seasons ||--o{ oms_battles : "contains Stage 1"
    oms_seasons ||--o{ oms_open_sessions : "contains Stage 2"
    oms_seasons ||--o{ oms_open_dialogues : "contains Stage 3"
    oms_members ||--o{ oms_battles : "challenger / host / judge"
    oms_battles ||--o{ oms_scores : "scored by single judge"
    oms_members ||--o| oms_open_sessions : "delivers 1 session"
    oms_open_dialogues ||--|{ oms_open_dialogue_participants : "includes 2 or 3"
    oms_members ||--o{ oms_open_dialogue_participants : "participates in"
    oms_battles ||--o{ oms_xp_entries : "mints verified P1 XP"
    oms_open_sessions ||--o{ oms_xp_entries : "mints verified P2 XP"
    oms_open_dialogues ||--o{ oms_xp_entries : "mints verified P3 XP"
    oms_reward_items ||--o{ oms_redemption_requests : "requested for"
    oms_redemption_requests ||--o| oms_xp_entries : "debits XP on approve"
```

### Table-by-Table Delta (`server/src/db/schema.ts`)

#### Altered: `evergreeners.oms_seasons`

| Column | Type | Notes |
| --- | --- | --- |
| `flow_version` | `integer` not null default `1` | `1` = legacy S1–S4 random draw; `2` = niche-matched 3-stage flow |
| `stage1_ends_at` | `timestamptz` nullable | Optional boundary for Stage 1 Battles (Months 1–2) |
| `stage2_ends_at` | `timestamptz` nullable | Optional boundary for Stage 2 Open Session (Month 3) |

*(Existing `starts_at` and `ends_at` bound the full 4-month Season window.)*

#### New: `evergreeners.oms_member_niches`

Stores each member's ranked `#1–#3` Focus → Sub-Niche priorities for a Season.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `serial` PK | |
| `season_id` | `integer` FK → `oms_seasons.id` `ON DELETE CASCADE` not null | |
| `user_id` | `text` FK → `users.id` `ON DELETE CASCADE` not null | |
| `focus_id` | `text` not null | Parent Focus ID from `oms-niches.ts` |
| `sub_niche_id` | `text` not null | Validated Sub-Niche under `focus_id` |
| `priority` | `integer` not null | `CHECK (priority BETWEEN 1 AND 3)` |
| `created_at` | `timestamptz` not null default now | |

Constraints:
- `unique (season_id, user_id, priority)`
- `unique (season_id, user_id, focus_id, sub_niche_id)`
- Index on `(season_id, focus_id, sub_niche_id)`

#### Altered: `evergreeners.oms_battles`

Makes `pairing_id` nullable and adds directed v2 columns so repeat/return matches work cleanly without touching `oms_pairings`:

| Column | Type | Notes |
| --- | --- | --- |
| `pairing_id` | `integer` FK → `oms_pairings.id` `ON DELETE CASCADE` **nullable** unique | Used by `flow_version = 1`; `NULL` for `flow_version = 2` |
| `challenger_member_id` | `integer` FK → `oms_members.id` `ON DELETE CASCADE` nullable | v2 Battle proposer/initiator |
| `host_member_id` | `integer` FK → `oms_members.id` `ON DELETE CASCADE` nullable | v2 Battle defender |
| `judge_member_id` | `integer` FK → `oms_members.id` `ON DELETE CASCADE` nullable | v2 single non-participating Judge |
| `leg_number` | `integer` not null default `1` | Distinguishes repeat/return legs between the same pair |
| `matched_focus_id` | `text` nullable | Mutual Focus discipline agreed by matcher |
| `matched_sub_niche_id` | `text` nullable | Shared Sub-Niche (when `match_tier = 'sub_niche'`) |
| `match_tier` | `text` nullable | `'sub_niche' \| 'focus' \| 'manual_override'` |
| `suggested_at` | `timestamptz` nullable | Optional system-suggested date in Months 1–2 |
| `verification_status` | `text` not null default `'pending'` | `'pending' \| 'verified' \| 'rejected'` |
| `verified_by` | `text` FK → `users.id` `ON DELETE SET NULL` nullable | Admin who checked the outcome |
| `verified_at` | `timestamptz` nullable | Verification timestamp |
| `verification_note` | `text` nullable | Optional admin feedback note (used on rejection) |

Constraints:
- `CHECK` (v2 non-self-judging): when `judge_member_id IS NOT NULL`, `judge_member_id <> challenger_member_id AND judge_member_id <> host_member_id`.
- `CHECK` (v2 distinct opponents): when `challenger_member_id IS NOT NULL`, `challenger_member_id <> host_member_id`.
- Index on `(season_id, verification_status)`.

#### New: `evergreeners.oms_open_sessions`

Stage 2 (Month 3) circle teaching sessions — one per member per Season.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `serial` PK | |
| `season_id` | `integer` FK → `oms_seasons.id` `ON DELETE CASCADE` not null | |
| `member_id` | `integer` FK → `oms_members.id` `ON DELETE CASCADE` not null | |
| `topic` | `text` not null | Teaching session title/topic |
| `focus_id` | `text` nullable | Optional Focus discipline tag |
| `sub_niche_id` | `text` nullable | Optional Sub-Niche tag |
| `scheduled_at` | `timestamptz` nullable | Member-chosen or suggested date within Month 3 |
| `resource_url` | `text` nullable | Optional slides, notes, or recording URL (`validateHttpUrl`) |
| `status` | `text` not null default `'planned'` | `'planned' \| 'submitted' \| 'verified' \| 'rejected'` |
| `verified_by` | `text` FK → `users.id` `ON DELETE SET NULL` nullable | |
| `verified_at` | `timestamptz` nullable | |
| `verification_note` | `text` nullable | |
| `created_at` | `timestamptz` not null default now | |

Constraints: `unique (season_id, member_id)` and index on `(season_id, status)`.

#### New: `evergreeners.oms_open_dialogues` & `evergreeners.oms_open_dialogue_participants`

Stage 3 (Month 4) auto-paired conversations (pairs, plus one trio when `N` is odd).

| Table / Column | Type | Notes |
| --- | --- | --- |
| `oms_open_dialogues.id` | `serial` PK | |
| `oms_open_dialogues.season_id` | `integer` FK → `oms_seasons.id` `ON DELETE CASCADE` not null | |
| `oms_open_dialogues.title` | `text` nullable | Free-form topic title entered by participants |
| `oms_open_dialogues.discussion_url` | `text` nullable | Uploaded recording/discussion URL (`validateHttpUrl`) |
| `oms_open_dialogues.status` | `text` not null default `'paired'` | `'paired' \| 'submitted' \| 'verified' \| 'rejected'` |
| `oms_open_dialogues.verified_by` | `text` FK → `users.id` `ON DELETE SET NULL` nullable | |
| `oms_open_dialogues.verified_at` | `timestamptz` nullable | |
| `oms_open_dialogues.verification_note` | `text` nullable | |
| `oms_open_dialogues.created_at` | `timestamptz` not null default now | |
| `oms_open_dialogue_participants.dialogue_id` | `integer` FK → `oms_open_dialogues.id` `ON DELETE CASCADE` not null | |
| `oms_open_dialogue_participants.member_id` | `integer` FK → `oms_members.id` `ON DELETE CASCADE` not null | |

Constraints: `unique (dialogue_id, member_id)` and index on `(season_id, status)` for `oms_open_dialogues`.

#### Altered: `evergreeners.oms_xp_entries`

Extends the typed nullable foreign keys to cover Stage 2 and Stage 3:

- Add `open_session_id` (`integer` FK → `oms_open_sessions.id` `ON DELETE CASCADE` nullable)
- Add `open_dialogue_id` (`integer` FK → `oms_open_dialogues.id` `ON DELETE CASCADE` nullable)
- Update `oms_xp_entries_single_source_check`:
  ```sql
  (
    (battle_id IS NOT NULL)::int +
    (episode_id IS NOT NULL)::int +
    (redemption_id IS NOT NULL)::int +
    (open_session_id IS NOT NULL)::int +
    (open_dialogue_id IS NOT NULL)::int
  ) = 1
  ```
- Extend `reason` domain values: `'battle_finish'`, `'battle_win'`, `'battle_primary_niche'`, `'battle_judge'`, `'open_session'`, `'open_dialogue'`, `'episode'` (v1), `'reward_redemption'`.

---

## 4. Dynamic `N` Matching & Auto-Pairing Algorithms (`server/src/lib/oms-draw-v2.ts`)

### 4.1 Niche Compatibility Score

For any distinct pair `(A, B)`:

1. **Tier 1 — Exact Sub-Niche overlap:** If `A` and `B` share one or more `sub_niche_id` entries, choose the shared Sub-Niche minimizing `(priority_A + priority_B)` (tie-break by lower `Math.max(priority_A, priority_B)`). Mark `match_tier = 'sub_niche'`.
2. **Tier 2 — Parent Focus overlap:** Else if `A` and `B` share one or more `focus_id` entries, choose the shared Focus minimizing `(priority_A + priority_B)`. Mark `match_tier = 'focus'`.
3. **Tier 3 — Incompatible (Lone Wolf):** Not auto-matched into Stage 1. Surfaced as a warning in the Admin Draw Preview (`warnings[]`) so the member can update priorities or the admin can approve an explicit `'manual_override'` pairing.

### 4.2 Stage 1 Directed Battle Generator (`4 Challenger + 4 Host`)

Target per member: `challengerTarget = 4`, `hostTarget = 4` (**8 battles total**).

- **Inputs:** `members[]`, `memberNichesMap`, `options: { seed?, stage1Start?, stage1End?, allowManualOverrides? }`.
- **Pass 1 (Diverse niche matches):** Sort candidate pairs by Tier (`sub_niche` before `focus`), then lowest combined priority rank, then lowest current pair frequency. Assign directed edges `A → B` (`A` = Challenger, `B` = Host) while respecting `outDegree[A] < 4` and `inDegree[B] < 4`, prioritizing distinct opponents first.
- **Pass 2 (Return/repeat matches):** For members still below `4` Challenger or `4` Host slots (common in small niche pools of `2–4` members), fill remaining slots with return legs swapping roles (`B → A` after `A → B`) and incrementing `leg_number`.
- **Small-roster & lone-wolf safety:**
  - If `N = 1`, return zero battles with a blocking warning.
  - If a member has zero compatible partners, emit a structured `lone_wolf` warning instead of throwing or assigning an out-of-niche battle silently.
  - Report exact `memberSummaries[]` (`challengerCount`, `hostCount`, `judgeCount`, `shortfall`) in the preview response.

### 4.3 Single Non-Participating Judge Balancer

For every generated Battle `(challenger, host)`:

- Exclude `challenger` and `host` (zero self-judging invariant).
- Rank remaining members by:
  1. Lowest current `judgeCount` (even load across the roster)
  2. Whether they share the battle's `matched_focus_id` / `matched_sub_niche_id` (bonus relevance)
  3. Deterministic tie-breaker (seeded shuffle / member ID)
- For `N = 2` (no third member exists), set `judge_member_id = null` and emit a `needs_admin_judge` warning so the admin scores directly during verification.

### 4.4 Optional Date Suggestion Heuristic (`suggested_at`)

- If `starts_at` and `stage1_ends_at` (or `ends_at`) are set, evenly distribute battles across the Stage 1 window:
  - Avoid scheduling the same member for two battles on the same calendar day.
  - Space repeat/return legs between the same pair at least 2 weeks apart when the window allows.
- `suggested_at` is **strictly advisory**: participants may choose any date within `[starts_at, stage1_ends_at ?? ends_at]`.

### 4.5 Stage 3 Open Dialogue Auto-Pairing (`generateOpenDialogueGroups`)

- Given active Season members `M` (`|M| = N`) and a `stage1PairCounts` map:
  - If `N < 2`, return an empty array with a warning.
  - Build `floor(N / 2)` groups using greedy minimum-weight pairing that prefers partners who faced each other **least** in Stage 1 (maximizing fresh connections).
  - If `N` is **odd**, attach the remaining member to the pair minimizing total Stage 1 encounters between all 3 members, forming **exactly one trio**.

---

## 5. Verification State Machines & Priority XP Ledger Contract

### State Machines

```mermaid
stateDiagram-v2
    state "Stage 1: Battle" as B {
        [*] --> scheduled
        scheduled --> scored : "Single Judge submits score (no XP yet)"
        scheduled --> forfeit : "Forfeit recorded (no XP yet)"
        scored --> verified : "Admin verifies -> mint P1 XP"
        forfeit --> verified : "Admin verifies -> mint P1 XP"
        scored --> rejected : "Admin rejects + note"
        rejected --> scored : "Judge resubmits"
    }

    state "Stage 2: Open Session" as S {
        [*] --> planned
        planned --> submitted : "Member marks done (+ optional link)"
        submitted --> verified : "Admin verifies -> mint P2 XP"
        submitted --> rejected : "Admin rejects + note"
        rejected --> submitted : "Member resubmits"
    }

    state "Stage 3: Open Dialogue" as D {
        [*] --> paired
        paired --> submitted : "Participant uploads discussion link"
        submitted --> verified : "Admin verifies -> mint P3 XP"
        submitted --> rejected : "Admin rejects + note"
        rejected --> submitted : "Participant resubmits"
    }
```

### Priority-Based XP & Idempotency Keys (`server/src/lib/oms-xp.ts`)

| Priority | Activity | Default XP | Reason | Idempotency Key |
| --- | --- | ---: | --- | --- |
| **P1** | Stage 1 — Battle finish | `+30` | `battle_finish` | `battle:{battleId}:finish:{userId}` |
| **P1** | Stage 1 — Battle win bonus | `+60` | `battle_win` | `battle:{battleId}:win:{userId}` |
| **P1** | Stage 1 — `#1` Primary Niche bonus *(config flag)* | `+15` | `battle_primary_niche` | `battle:{battleId}:primary_niche:{userId}` |
| **P1** | Stage 1 — Single-Judge duty | `+25` | `battle_judge` | `battle:{battleId}:judge:{userId}` |
| **P2** | Stage 2 — Open Session delivered | `+120` | `open_session` | `open_session:{sessionId}:{userId}` |
| **P3** | Stage 3 — Open Dialogue completed | `+80` | `open_dialogue` | `open_dialogue:{dialogueId}:{userId}` |

**Transactional guarantee:** Admin verification runs inside `db.transaction` using `SELECT ... FOR UPDATE` on the target row (`oms_battles`, `oms_open_sessions`, or `oms_open_dialogues`), flips status to `'verified'`, and inserts XP entries with `.onConflictDoNothing()` on `idempotency_key`. Re-approving never double-pays.

---

## 6. REST API Contracts & Authorization Matrix

| Method & Path | Role Gate | Purpose / Key Payload | SSE Topic |
| --- | --- | --- | --- |
| `GET /api/oms/seasons/:id/my-niches` | OMS Member | Returns member's ranked `#1–#3` choices + taxonomy options | — |
| `PUT /api/oms/seasons/:id/my-niches` | OMS Member (unlocked draft only) | `{ choices: [{ focusId, subNicheId, priority }] }` (1–3 unique items) | `niches` |
| `POST /api/oms/seasons/:id/draw-preview` | Admin | Runs `oms-draw-v2` without persisting; returns battles, degree counts, warnings | — |
| `POST /api/oms/seasons/:id/lock` | Admin | Row-locks season; persists v2 directed battles (`flow_version = 2`) or v1 draw (`1`) | `season` |
| `POST /api/oms/battles/:id/topic` | Challenger (v2) / Picker (v1) | Validates topic inside matched mutual niche | `battles` |
| `POST /api/oms/battles/:id/topic/approve` | Single Judge (v2) / Assigned Judge (v1) | Approves or requests topic changes | `battles` |
| `PATCH /api/oms/battles/:id/schedule` | Challenger, Host, or Admin | Sets date within Season / Stage 1 bounds | `battles` |
| `POST /api/oms/battles/:id/scores` | Single Judge (v2) | Records score (`0..100`) + feedback; sets `verification_status = 'pending'` (no XP) | `battles` |
| `GET /api/oms/seasons/:id/open-sessions` | OMS Access | Lists Stage 2 Open Sessions for the Season | — |
| `POST /api/oms/seasons/:id/open-sessions` | OMS Member | Creates/plans member's single Open Session | `open_sessions` |
| `PATCH /api/oms/open-sessions/:id` | Session Owner or Admin | Updates date/topic or submits (`resourceUrl` via `validateHttpUrl`) | `open_sessions` |
| `GET /api/oms/seasons/:id/open-dialogues` | OMS Access | Lists Stage 3 groups, participants, URLs, verification statuses | — |
| `POST /api/oms/seasons/:id/open-dialogues/pair` | Admin | Auto-pairs all `N` members (1 trio if odd) preferring least-battled pairs | `open_dialogues` |
| `PATCH /api/oms/open-dialogues/:id` | Group Participant or Admin | Uploads `title` + `discussionUrl` (`validateHttpUrl`); sets `submitted` | `open_dialogues` |
| `GET /api/oms/admin/verifications?seasonId=` | Admin | Unified Pending Verifications queue across all 3 stages | — |
| `POST /api/oms/admin/verifications/:type/:id` | Admin | `{ action: 'verify' \| 'reject', note?: string }`; mints XP on `verify` | `verification` |
| `GET /api/oms/seasons/:id/leaderboard` | OMS Access | Live standings with `battlesXp`, `openSessionXp`, `openDialogueXp`, `totalXp` | — |

---

## 7. Frontend Architecture & UX Surfaces

Reuses existing React Query cache keys (`src/lib/omsQuery.ts`), token caching (`src/lib/omsApi.ts`), and SSE invalidation without adding extra polling:

- **`src/lib/omsNiches.ts`:** Shared read-only display labels & helpers mirroring `server/src/lib/oms-niches.ts`.
- **`src/pages/OmsSeason.tsx`:** Branches cleanly on `activeSeason.flowVersion === 2`:
  - **Pre-lock:** Displays the **Focus & Sub-Niche Priority Picker (`#1`, `#2`, `#3`)** for enrolled members.
  - **Stage 1 — Battles:** Challenger / Host / Single Judge labels, matched niche tier badge, flexible date picker (showing `suggested_at` hint), and verification status pill (`Awaiting Admin Check`, `Verified`, `Rejected`).
  - **Stage 2 — Open Session:** Month 3 schedule list, member's own session card, and submission form with optional URL attachment.
  - **Stage 3 — Open Dialogue:** Member's auto-paired partner(s) card (with trio badge when odd), plus discussion link submission form.
  - **Leaderboard tab (always live):** Rank, member, `Battles`, `Open Session`, `Open Dialogue`, `Total XP`, and completion progress (`X/8`).
- **`src/pages/OmsAdmin.tsx`:**
  - Season creation toggle for **v2 Niche-Matched 3-Stage Flow** (`flow_version = 2`) with optional `startsAt`, `stage1EndsAt`, `stage2EndsAt`, `endsAt`.
  - **Draw Preview** modal/panel displaying tier badges, per-member Challenger/Host/Judge counts, and lone-wolf override controls before locking.
  - **Open Dialogue Auto-Pair** control.
  - **Pending Verifications** queue unifying Battles, Open Sessions, and Open Dialogues with one-click Verify / Reject + note.

---

## 8. Security, Concurrency & Testing Strategy

- **Authorization isolation:** Strict server-side role checks (`requireOmsAccess`, `requireAdmin`, Challenger-only topic submit, single-Judge-only score submit, participant-only Open Dialogue link upload).
- **URL hardening:** All `resource_url` and `discussion_url` inputs pass through the existing `validateHttpUrl()` helper (rejecting `javascript:`, `data:`, and malformed URLs).
- **Concurrency safety:** Season lock, Open Dialogue auto-pairing, and Admin verification wrap mutations in `db.transaction()` with `SELECT ... FOR UPDATE` row locks; XP inserts rely on unique `idempotency_key` + `onConflictDoNothing()`.
- **Testing plan:**
  - Pure `tsx --test` suites in `server/src/lib/`: `oms-niches.test.ts`, `oms-draw-v2.test.ts`, `oms-verification.test.ts`, extended `oms-xp.test.ts`, `oms-leaderboard.test.ts`, and `oms-api.test.ts`.
  - Vitest suites in `src/test/` for `omsApi` v2 methods and client helpers.
  - Zero regression to existing v1 tests (`oms-draw.test.ts`, `oms-battle.test.ts`, etc.).

---

## 9. Phased Implementation Roadmap

```mermaid
flowchart LR
    P1["#246 Phase 1\nSchema & Niche Taxonomy"] --> P2["#247 Phase 2\nNiche Picker & Dynamic N Matcher"]
    P2 --> P3["#248 Phase 3\nStage 1 Battles (v2)"]
    P2 --> P4["#249 Phase 4\nStage 2 Open Session"]
    P2 --> P5["#250 Phase 5\nStage 3 Open Dialogue"]
    P3 --> P6["#251 Phase 6\nVerification Queue & Leaderboard"]
    P4 --> P6
    P5 --> P6
```

| Phase | Issue | Blocked By | Primary Deliverable |
| --- | --- | --- | --- |
| Phase 1 | [#246](https://github.com/evergreeners/Evergreeners-web/issues/246) | — | Drizzle schema migration + `server/src/lib/oms-niches.ts` |
| Phase 2 | [#247](https://github.com/evergreeners/Evergreeners-web/issues/247) | #246 | Priority picker, `oms-draw-v2.ts`, Admin Draw Preview |
| Phase 3 | [#248](https://github.com/evergreeners/Evergreeners-web/issues/248) | #247 | Challenger/Host Battles, single Judge, flexible scheduling |
| Phase 4 | [#249](https://github.com/evergreeners/Evergreeners-web/issues/249) | #247 | Stage 2 Open Session scheduling & link submission |
| Phase 5 | [#250](https://github.com/evergreeners/Evergreeners-web/issues/250) | #247 | Stage 3 Open Dialogue auto-pair (odd-`N` trio) & link upload |
| Phase 6 | [#251](https://github.com/evergreeners/Evergreeners-web/issues/251) | #248, #249, #250 | Unified Admin Verification Queue, priority XP, live Leaderboard |

---

## 10. Confirmed Reward & Anonymity Delta (`#261` / `0020_oms_v2_rewards_and_events.sql`)

- **Anonymous Judges & Live Links:** `oms_battles.session_url` / `session_url_updated_at` store the live call or recording link; posting notifies the assigned anonymous judge privately via email & in-app (and participants are prompted to drop the link in the OMS group too). Judge identity is redacted from non-admins across `/api/oms/season`, battle cards, topic review emails (`"Anonymous Judge"`), and active leaderboards.
- **Winner-Takes-All Battles & End-of-Season Judge Batch:** v2 scoring awards `+100 XP` strictly to the winner (irreversible, no ties, zero instant judge XP). Completing a v2 Season runs `planV2SeasonEndJudgeBatchXp` to credit `+30 XP × battles judged` for all judges simultaneously.
- **Stage 2 Open Sessions (48h Voting):** `oms_open_sessions` tracks `voting_opens_at`, `voting_closes_at` (+48h), `points_finalized_at`, and `max_points_per_voter` (`20`); `oms_open_session_votes` enforces unique `(open_session_id, voter_member_id)` and `CHECK (points BETWEEN 0 AND 20)` with irreversible anonymous submissions and automatic finalization once the 48h window ends.
- **Stage 3 Open Dialogues (No Judge):** Submitting the discussion link completes the dialogue and immediately appends flat `+100 XP` per participant (pair or odd-`N` trio).
- **Competition Tie Ranking & Position Prizes:** `oms_leaderboard` assigns standard competition ranks (`1, 1, 3`) with `tied` flags and per-event `eventBreakdown`; `oms_reward_items` adds `position_min`, `position_max`, and `position_label`, and `oms_settings.prizes_finalized` defaults to `false` so public pages clearly state prizes are yet to be finalized and run by position.
