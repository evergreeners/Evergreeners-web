# OMS v2 — Niche-Matched 3-Stage Season Flow Proposal

> **Status:** Proposal (open for circle review) · 31 December 2026
> **Proposal Issue:** [#244](https://github.com/evergreeners/Evergreeners-web/issues/244)
> **Related docs:** [OMS in Plain Words](./README.md) · [How a Season Works](./HOW-A-SEASON-WORKS.md) · [Season 1 PRD & Issues](./PRD-SEASON-1.md) · [v2 Architecture Blueprint](./ARCHITECTURE-V2.md) · [Data Model](./DATA-MODEL.md) · [ADR-0005 (XP Ledger)](../../adr/0005-oms-append-only-xp-ledger.md) · [ADR-0007 (v2 Directed Battles & Verified XP)](../../adr/0007-oms-v2-directed-battles-and-admin-verified-xp.md)

## 1. Purpose

This proposal defines the **OMS v2** Season flow so that:

- Members are **only challenged within their declared Focus & Sub-Niche** (or a mutual parent Focus) — never outside their area of interest.
- The system **automatically handles any roster size (`N`)** added by an admin instead of requiring exactly 10 or 11 members.
- Each 4-month Season progresses cleanly through **3 distinct stages**: **Battles** (Months 1–2) → **Open Session** (Month 3) → **Open Dialogue** (Month 4).
- All points are awarded **after admin verification** into the append-only XP ledger, displayed on a **live Season leaderboard** with per-stage breakdowns.

## 2. What Changes (v1 → v2)

| Dimension | OMS v1 | OMS v2 (Proposed) |
| --- | --- | --- |
| **Roster size** | Hardcoded 10–11 members | Dynamic — auto-handles any `N` added by admin |
| **Matching** | Purely random across all 6 disciplines | 2-tier **Focus → Sub-Niche** priority matching (`#1`–`#3`) |
| **Battle count** | 6 (Season 1) / 4 (Season 2) | **8 battles per member** (**4 as Challenger**, **4 as Host**) |
| **Opponent repeats** | Distinct pairs per cycle; return matches in S3–S4 | Different or repeat/return-match pairs depending on niche pool size |
| **Judges per battle** | 2 non-participating judges | **1 single non-participating Judge** |
| **Battle timeframe** | Fixed 1-week prep cadence | Flexible — participants choose their date (or accept system suggestion) within the Season timeframe |
| **Stage 2 (Month 3)** | *(None)* | **Open Session** — each member teaches the whole circle |
| **Stage 3 (Month 4)** | Episodes (manual pairs) | **Open Dialogue** — auto-paired (1 trio if `N` is odd) + discussion link upload |
| **Points gating** | Awarded immediately on judge score | Awarded after **Admin check / verification** |
| **Leaderboard** | Basic Season standings | Live Season leaderboard with per-stage breakdown (`Battles \| Open Session \| Open Dialogue`) |

## 3. 4-Month Season Architecture

```mermaid
flowchart LR
    Setup["Pre-Season Setup\n(Any N members + #1–#3 Focus/Sub-Niche)"] --> Draw["Admin Draw Preview & Lock\n(Tiered Niche Matching)"]
    Draw --> S1["Stage 1: Battles\n(Months 1–2 · 4 Challenger + 4 Host · 1 Judge)"]
    S1 --> S2["Stage 2: Open Session\n(Month 3 · Each member teaches circle)"]
    S2 --> S3["Stage 3: Open Dialogue\n(Month 4 · Auto-pairs / odd-N trio + link upload)"]
    S1 --> Verify["Admin Verification Queue"]
    S2 --> Verify
    S3 --> Verify
    Verify --> Ledger["Append-Only XP Ledger\n(oms_xp_entries)"]
    Ledger --> Board["Live Season Leaderboard\n(Battles | Open Session | Open Dialogue)"]
```

## 4. Focus & Sub-Niche Taxonomy (2-Tier Priority Matching)

Before Season lock, every member selects and ranks their **top 3 Focus / Sub-Niche choices by priority** (`#1`, `#2`, `#3`).

| Focus (Discipline) | Starter Sub-Niches |
| --- | --- |
| **Tech & Innovation** | Backend & Systems, Frontend & UI, Mobile, AI & Data, DevOps & Cloud, Security |
| **Business & Entrepreneurship** | Startups & Strategy, Product Management, Marketing & Growth, Finance & Economics |
| **Knowledge & Current Affairs** | World Events & Geopolitics, History & Society, Science & Future, Policy & Law |
| **Psychology & Relationships** | Cognitive & Behavioral, Communication & Leadership, Relationships & Community |
| **Personal Development & Lifestyle** | Productivity & Habits, Health & Fitness, Career & Craft, Philosophy & Mindset |
| **Culture & Creativity** | Design & Visual Arts, Writing & Storytelling, Media & Film, Music & Pop Culture |

> Sub-niches can be refined by the circle before Season lock without changing the matching rules.

### Priority Matching Rules

For every pair of members `(A, B)`, compatibility is resolved in order:

1. **Tier 1 — Exact Sub-Niche overlap:** Members share the same Sub-Niche. Priority score prefers pairs where both members rank that Sub-Niche higher (`#1 + #1` before `#1 + #2`, etc.).
2. **Tier 2 — Parent Focus overlap:** If a member still needs opponents after Tier 1, match them with members sharing the same parent **Focus** discipline (again preferring higher-priority overlap).
3. **Tier 3 — Lone-Wolf Safety Valve:** If a member still cannot fill their required niche-matched battles (for example, the only member in a narrow Focus), the **Admin Draw Preview** highlights the shortfall *before* Season lock so the member can add/adjust priorities or an admin can explicitly approve a manual override.

Once a pairing is locked, the agreed mutual Focus/Sub-Niche is recorded on the battle so topics stay inside that shared niche.

## 5. Stage-by-Stage Flow

### Stage 0 — Pre-Season Setup & Lock

- Admin adds **any number of members (`N`)** to the draft Season (no hardcoded 10/11 restriction).
- Each member submits their ranked **top 3 Focus/Sub-Niche priorities** (`#1`, `#2`, `#3`).
- Admin opens the **Draw Preview** showing:
  - Generated Stage 1 battle pairings (`4 Challenger + 4 Host` per member) and assigned single Judges.
  - Matched tier for each battle (`Exact Sub-Niche` vs `Parent Focus` vs `Needs Override`).
  - Any lone-wolf warnings to resolve before locking.
- Locking the Season freezes the roster, member niche priorities, and generated draw.

### Stage 1 — Battles (Months 1–2 · 2 Months)

- **Battle load per member:** **8 battles total** — **4 as Challenger** and **4 as Host**.
- **Challenger vs. Host:**
  - The **Challenger** picks and submits the topic within the pairing's mutual niche.
  - The **Host** defends/responds against that topic.
- **Opponents & return matches:**
  - Depending on the size of a member's niche pool, their 8 battles may be against **different opponents** or include **repeat/return matches** (e.g., swapping Challenger and Host roles across legs).
  - For very small niche pools (`2–3` eligible members), repeat/return matches naturally satisfy the 4 Challenger + 4 Host slots.
  - If the entire Season has fewer than 2 compatible members for someone, the Admin Draw Preview flags it before lock rather than failing silently.
- **Single Judge:**
  - Each battle is assigned **1 non-participating Judge** (never the Challenger or Host).
  - The Judge reviews/approves that the topic fits the matched niche, scores both participants out of 100 with short feedback, and records the result.
- **Flexible scheduling (no fixed battle timeframe):**
  - There is no mandatory prep countdown or fixed weekly slot.
  - The Challenger and Host **decide their battle date together**, as long as it falls within the **Season / Stage 1 timeframe**.
  - The system also provides optional **suggested dates** evenly distributed across Months 1–2 to avoid clashes (avoiding back-to-back battles on the same day for any member).

### Stage 2 — Open Session (Month 3 · 1 Month)

- Every member in the Season delivers **1 Open Session** teaching the entire circle something from their discipline or chosen topic during Month 3.
- Flow:
  1. Member submits their session **topic**, optional Focus/Sub-Niche tag, and chosen (or system-suggested) **date** within Month 3.
  2. After delivering the session, the member marks it completed and optionally attaches a **slides, notes, or recording link**.
  3. Session enters the **Admin Verification Queue**; once verified, XP is awarded to the presenter.

### Stage 3 — Open Dialogue (Month 4 · 1 Month)

- During the final month, members take part in **1 Open Dialogue** — a free-form talk, debate, or podcast discussion on any topic they agree on.
- **Auto-pairing:**
  - The system automatically pairs all `N` Season members.
  - If `N` is **odd**, the system automatically creates **one trio** so nobody is left out.
  - Where possible, pairing prefers fresh partners (members who battled least often during Stage 1).
- **Submission & points:**
  - Each pair/trio uploads the **discussion/recording link** to the app.
  - Everyone who participates and is verified by an admin earns the Open Dialogue XP reward.

## 6. Priority-Based Points, Admin Verification & Leaderboard

All XP is **non-monetary and non-transferable**, carries over across Seasons for swag redemptions on `/oms/rewards`, and is appended **idempotently** to `evergreeners.oms_xp_entries` (see [ADR-0005](../../adr/0005-oms-append-only-xp-ledger.md)).

**Key v2 rule:** No points are finalized automatically — every battle outcome, Judge duty, Open Session, and Open Dialogue passes through **Admin Check / Verification** before XP is appended to the ledger.

### Proposed Priority-Based Point Classification

*(Recommended starting values — ordered by priority; tunable by the circle before implementation.)*

| Priority | Stage / Activity | Proposed XP | Max per Season (typical) | Verification Trigger |
| --- | --- | ---: | ---: | --- |
| **Priority 1** | Stage 1 — Battle win bonus | **+60 XP** | Up to 480 XP | Single Judge scores + Admin check (`0` on tie) |
| **Priority 1** | Stage 1 — Battle completion | **+30 XP** | 240 XP (8 × 30) | Both Challenger & Host after Admin check |
| **Priority 1** | Stage 1 — `#1` Primary Niche bonus | **+15 XP** | Optional | Battle is in the member's `#1` ranked Sub-Niche/Focus |
| **Priority 1** | Stage 1 — Single-Judge duty | **+25 XP** | ~200 XP (8 × 25) | Judge submits score + feedback + Admin check |
| **Priority 2** | Stage 2 — Open Session delivered | **+120 XP** | 120 XP (1 session) | Member delivers session + Admin check |
| **Priority 3** | Stage 3 — Open Dialogue completed | **+80 XP** | 80 XP (1 dialogue) | Discussion link uploaded + Admin check (per participant) |

### Unified Admin Verification Queue

To keep admin checks fast and consistent across all 3 stages, the Admin Dashboard gains a single **Pending Verifications** queue surfacing:

- Completed Stage 1 battles (Challenger/Host result + Judge feedback)
- Completed Stage 2 Open Sessions (topic, date, optional resource/recording link)
- Submitted Stage 3 Open Dialogues (pair/trio roster + uploaded discussion link)

Each approval triggers idempotent XP ledger entries; rejections record a short note so the member can resubmit.

### Live Season Leaderboard

- Visible to **all OMS members** throughout all 4 months.
- Displays each member's:
  - Rank & display name
  - Total Season XP (and carry-over balance where relevant)
  - Per-stage breakdown: **Battles** | **Open Session** | **Open Dialogue**
  - Battles completed (`X / 8`), Open Session status, and Open Dialogue status

## 7. Proposed Data Model & API Delta

Builds directly on the existing `evergreeners.oms_*` tables documented in [DATA-MODEL.md](./DATA-MODEL.md) without breaking v1 history or `oms_xp_entries` / `oms_reward_items`:

### Database Changes (Draft)

- **New table `evergreeners.oms_member_niches`:**
  - `id`, `season_id` (FK → `oms_seasons.id`), `user_id` (FK → `users.id`), `focus_id`, `sub_niche_id`, `priority` (`1 | 2 | 3`), `created_at`
  - Constraints: `unique (season_id, user_id, priority)` and `unique (season_id, user_id, focus_id, sub_niche_id)`
- **Battle / Pairing updates (v2 directed roles & single Judge):**
  - `challenger_member_id` (FK → `oms_members.id`)
  - `host_member_id` (FK → `oms_members.id`)
  - `judge_member_id` (FK → `oms_members.id`, single non-participating judge; check `judge_member_id NOT IN (challenger_member_id, host_member_id)`)
  - `matched_focus_id`, `matched_sub_niche_id`, `match_tier` (`'sub_niche' | 'focus' | 'manual_override'`)
  - `verification_status` (`'pending' | 'verified' | 'rejected'`), `verified_by`, `verified_at`
- **New table `evergreeners.oms_open_sessions`:**
  - `id`, `season_id`, `member_id`, `topic`, `focus_id`, `sub_niche_id`, `scheduled_at`, `resource_url`, `status` (`'planned' | 'submitted' | 'verified' | 'rejected'`), `verified_by`, `verified_at`, `created_at`
- **New tables `evergreeners.oms_open_dialogues` & `evergreeners.oms_open_dialogue_participants`:**
  - `oms_open_dialogues`: `id`, `season_id`, `title`, `discussion_url`, `status` (`'paired' | 'submitted' | 'verified' | 'rejected'`), `verified_by`, `verified_at`, `created_at`
  - `oms_open_dialogue_participants`: `dialogue_id`, `member_id` (`unique (dialogue_id, member_id)`)

### High-Level API Surface (Draft)

- `GET/PUT /api/oms/seasons/:id/my-niches` — save/retrieve ranked `#1–#3` Focus & Sub-Niche priorities
- `POST /api/oms/seasons/:id/draw-preview` — generate dynamic `N` niche-matched preview with lone-wolf warnings
- `POST /api/oms/seasons/:id/lock` — lock roster, priorities, and approved draw (including Stage 3 auto-pairing or triggered at Month 4)
- `GET/POST/PATCH /api/oms/seasons/:id/open-sessions` — submit/schedule/attach links for Stage 2
- `POST /api/oms/seasons/:id/open-dialogues/pair` & `PATCH /api/oms/open-dialogues/:id` — auto-pair (with odd-`N` trio) and upload Stage 3 discussion link
- `GET /api/oms/admin/verifications` & `POST /api/oms/admin/verifications/:type/:id` — unified Admin Check queue to verify/reject and append XP idempotently

## 8. Phased Implementation Checklist

See [ARCHITECTURE-V2.md](./ARCHITECTURE-V2.md) for the full schema delta, algorithms, API contracts, and dependency graph:

- [ ] **Phase 1 ([#246](https://github.com/evergreeners/Evergreeners-web/issues/246)) — Schema & taxonomy constants:** Add Focus/Sub-Niche catalogue, `oms_member_niches`, directed battle roles & single-judge columns, `oms_open_sessions`, and `oms_open_dialogues` tables via Drizzle migration.
- [ ] **Phase 2 ([#247](https://github.com/evergreeners/Evergreeners-web/issues/247)) — Niche picker & dynamic `N` matcher:** Member priority UI (`#1–#3`), pure matcher algorithm (4 Challenger + 4 Host, 1 Judge, repeat/return-match handling, lone-wolf flags), unit tests, and Admin Draw Preview.
- [ ] **Phase 3 ([#248](https://github.com/evergreeners/Evergreeners-web/issues/248)) — Stage 1 Battles (v2):** Update `/oms/season` UI and APIs for Challenger/Host terminology, single-judge scoring, mutual-niche topic enforcement, and flexible season-bounded date agreement with optional suggestions.
- [ ] **Phase 4 ([#249](https://github.com/evergreeners/Evergreeners-web/issues/249)) — Stage 2 Open Session:** Scheduling, topic/discipline submission, optional slides/recording link attachment, and verification status display.
- [ ] **Phase 5 ([#250](https://github.com/evergreeners/Evergreeners-web/issues/250)) — Stage 3 Open Dialogue:** Auto-pairing generator (handling odd `N` with one trio), discussion link upload, and participant view.
- [ ] **Phase 6 ([#251](https://github.com/evergreeners/Evergreeners-web/issues/251)) — Admin Verification Queue & Live Leaderboard:** Unified queue for Battles/Open Sessions/Open Dialogues, idempotent priority XP awards, and live per-stage leaderboard view.

## 9. Confirmed Reward & Anonymity Rules (31 December 2026)

1. **Anonymous Battle Judges:** Judge identity is hidden from non-admins across API responses, battle cards, and leaderboards. The assigned judge is emailed privately both when a battle is scheduled and when participants post the live session link in the dashboard (participants are also prompted to drop the link in the OMS group so anyone can attend).
2. **Winner-Takes-All Battles (Irreversible):** Battle scoring awards **+100 XP** strictly to the winner (`0` loser, no ties allowed). Once submitted, points cannot be reversed.
3. **End-of-Season Batched Judge Payout:** To keep judges completely anonymous during the Season, zero instant judge XP is issued per battle. All judges receive **+30 XP × battles judged** in a single batch when the Season is completed.
4. **Stage 2 Open Sessions (48h Anonymous Voting):** When an Open Session ends, voting opens for **48 hours**. Every non-presenting member may anonymously give **0–20 XP** (final & irreversible). The leaderboard updates automatically once the 48-hour window closes.
5. **Stage 3 Open Dialogues (No Judge):** Paired conversations (one trio if `N` is odd) have **no judge**. Submitting the discussion link immediately awards **+100 XP** to every participant (irreversible).
6. **Per-Event Breakdown & Position-Based Swags:** The leaderboard provides a per-event points breakdown modal and uses standard competition ranking (`1, 1, 3`) where **tied members receive the same prize**. Prizes are clearly marked as **yet to be finalized** until finalized by an admin, and admins add/manage prizes per position category directly from the Admin Dashboard.

## 10. Open Questions to Confirm Before Phase 1

1. Confirm final XP values (especially whether the optional `+15 XP` `#1` Primary Niche bonus is enabled in Season 1).
2. Confirm whether Stage 1 battle scheduling requires explicit two-sided acceptance on date changes, or if either participant can set a date with notification to the opponent and Judge.
3. Confirm whether Stage 3 Open Dialogue auto-pairing runs at Season lock or right before Month 4 begins (so late dropouts can be excluded cleanly).
