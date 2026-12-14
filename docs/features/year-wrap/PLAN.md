# Year Wrap — Implementation Plan

> **Product name:** Evergreeners Wrapped
> **Tagline:** *Your year, grown.*
> **Routes:** `/wrapped` (archive) · `/wrapped/:year` (story) · `/w/:slug` (public link)
> **Status:** v1 implemented — see `IMPLEMENTATION.md` for files, API contract and QA steps.

## 1. Goals

1. Give every Gardener an annual, story-form recap of their Garden that feels
   **personal, celebratory, and worth sharing**.
2. Make the recap **durable**: a snapshot is stored once per year and remains available
   forever, independent of GitHub token expiry or the rolling contribution window.
3. Make the recap **social**: a public read-only link, an Open Graph image, and
   downloadable story/post cards.
4. Make it **automatic every year**: a January archival job plus on-demand generation.

### Non-goals (v1)

- Time-of-day / "night owl" claims (needs commit timestamps we do not store).
- Team or organization wraps.
- Animated video export.
- GitLab / Bitbucket sources.
- A full community-wide story experience (archive page gets a community stats panel).

## 2. User experience

### 2.1 Discovery

- Dashboard teaser card during **wrap season** (Nov 15 – Jan 15) and whenever a new
  year's wrap is available. Dismissible per year (localStorage).
- Direct link from the archive page, the dashboard teaser, and the share card.
- **No header/nav entry** (removed in v2 — a season is not a permanent tab).

### 2.2 Story (`/wrapped/:year`)

**Superseded by v2.** The original plan was a 9:16 phone frame, max 430 px on desktop,
with 12 cards. That read as a mobile app on a laptop and made every card feel like the
same template. The shipped v2 is **22 moments, each with its own scene and palette**, on a
centred desktop stage. The authoritative slide list lives in
[`STORYBOARD.md`](./STORYBOARD.md); the arc is: arrive → look closer → meet the twin →
see yourself socially → sit with it → keep it.

The v1 card list (cover, big number, heatmap, streak, peak, craft, work, collaboration,
delta, identity, honours, card) survives inside the larger arc, joined by consistency,
months, weekday rhythm, top days, signature PR/issue, GitHub twin, twin contrast, people,
standing/rivals, community, the honest bits (gap/first/last), comparison, and the finale.

Interaction (v2):

- Tap right / `→` / `Space` = next; tap left / `←` = previous; horizontal swipe works.
- Pause button (or press-hold) stops auto-advance. Auto-advance is 9 s per moment.
- One progress segment per slide at the top; edge arrows on desktop.
- `M` mutes the generated score; `Esc` returns to the archive.
- `?moment=N` deep-links a specific slide.
- Respects `prefers-reduced-motion` (no auto-advance, no count-up, no confetti).
- Year switcher lives on the archive rather than the cover.

### 2.3 Archive (`/wrapped`)

- Hero: "Your years, grown."
- Year cards, newest first, each with a mini cover (total contributions, archetype,
  active days) and "open" CTA.
- Current year appears as "in progress" with a preview CTA.
- **The Community Garden** panel: aggregate stats from public snapshots for the year
  (gardeners, contributions, top languages, busiest day).
- Empty state: connect GitHub / generate your first wrap.

### 2.4 Public share (`/w/:slug`)

- Link preview: title, description, and a generated 1200×630 SVG OG image.
- Clicking opens a read-only story at `/wrapped/share/:slug`.
- Private profiles return 404 (share links respect `isPublic`).
- Revoking a share invalidates the slug.

### 2.5 Share card

- Canvas-rendered, no external image service.
- Formats:
  - **Story** 1080×1920 (default)
  - **Post** 1200×630
- Themes: **Forest** (default green/black), **Midnight** (deep blue/violet),
  **Sunrise** (amber/rose). Theme choice persists locally.
- Content: logo, year, name/@username, total contributions, longest streak, top
  language, archetype, footer URL.
- Actions: download PNG, native share (`navigator.canShare` with files), copy link,
  post to X.
- The artifact is generated before the link is created so a user can share offline.

## 3. Architecture

```
React SPA
  /wrapped            → archive + community panel
  /wrapped/:year      → story player
  /wrapped/share/:slug→ public story player
        │
        ▼
Fastify API (server/)
  GET    /api/wrapped
  GET    /api/wrapped/:year            (auto-generate / refresh current year)
  POST   /api/wrapped/:year/generate   (force)
  POST   /api/wrapped/:year/share      (create/rotate slug)
  DELETE /api/wrapped/:year/share      (revoke)
  GET    /api/wrapped/share/:slug      (public)
  GET    /api/wrapped/share/:slug/og-image (public SVG)
  GET    /api/wrapped/community/:year  (public aggregate)
  GET    /w/:slug                      (HTML with OG meta + redirect to SPA)
        │
        ▼
PostgreSQL (Drizzle)
  evergreeners.wrapped_snapshots
        │
        ▼
GitHub GraphQL
  contributionsCollection(from: Jan 1, to: Dec 31)
  commitContributionsByRepository
  pullRequestContributionsByRepository
  repositories(languages)
```

### 3.1 Freshness rules

| Situation | Behaviour |
| --- | --- |
| Past year, snapshot exists | Return immediately, never auto-regenerate. |
| Current year, snapshot < 6 h old | Return cached. |
| Current year, snapshot stale | Regenerate; on error, return stale snapshot with a warning flag. |
| Missing snapshot, GitHub token available | Generate and store. |
| Missing snapshot, no token | Fall back to stored `contributionData` if it covers the year; otherwise 409 with a "connect GitHub" message. |
| Jan 2 cron | Generate/refresh the previous year for every GitHub-connected Gardener. |

### 3.2 Data source notes

- `contributionsCollection(from, to)` accepts ISO datetimes and returns a calendar
  clipped to the range. Flatten `weeks[].contributionDays[]` and filter to the year
  because the first/last weeks can include neighbouring-year days.
- `to` must be clamped to "now" for the current year.
- `restrictedContributionsCount` is surfaced as "private contributions".
- Language mix is weighted by repository contribution counts, using each repository's
  `languages(first: 5)` size distribution. This is an approximation of "where your
  commits went", not GitHub's byte-based language bar; label it as such.
- `popularIssueContribution` / `popularPullRequestContribution` provide a human highlight
  without extra queries.

## 4. Milestones

### M1 — Foundations

- Research + plan + ADR docs.
- `wrapped_snapshots` schema + migration.
- Domain vocabulary added to `CONTEXT.md`.

### M2 — Server engine

- `server/src/lib/wrapped-stats.ts` — pure computation + archetype + fallback narrative.
- `server/src/lib/wrapped.ts` — GitHub year fetch, snapshot generation, cache rules.
- `server/src/routes/wrapped.ts` — all endpoints + `/w/:slug` HTML + OG SVG.
- Yearly cron (Jan 2) + current-year refresh policy.
- Unit tests for the pure engine.

### M3 — Story experience

- Types, API client, archive page, story player, slide components.
- Routes in `App.tsx`, nav entries, dashboard teaser.

### M4 — Sharing

- Canvas share-card renderer.
- Share sheet (download / native share / copy link / X).
- Public share page + meta tags.
- OG image endpoint + link-preview HTML endpoint.

### M5 — Polish & verification

- Community panel.
- Empty/error/loading states.
- Component + formatter tests.
- `npm run lint`, `npm test`, `npm run build`, server typecheck.

## 5. Metrics (post-launch)

- % of eligible Gardeners who open a wrap.
- % who reach the final card.
- Shares created / share link views.
- % of shared links opened by logged-out visitors.
- Return visits to past-year wraps (the archive's job).

## 6. Risks & mitigations

| Risk | Mitigation |
| --- | --- |
| GitHub token expired when generating | Stale snapshot fallback; clear "reconnect GitHub" state; past snapshots never need the token. |
| GitHub API rate limits | Only fetch on demand or in the Jan 2 batch; cache snapshots; batch cron with pauses. |
| Snapshot bloat (366 day rows) | JSONB is fine at this scale; year snapshots are tiny (~30–60 KB). |
| Privacy leak via share | Slug is unguessable; private profiles 404; revoke deletes the slug. |
| AI narrative latency/cost | Deterministic fallback; 12 s timeout; one call per snapshot; stored forever. |
| Audio that annoys or fails to start | Procedural score is muted-by-default, gesture-gated, one-click mute, persisted preference. |
| Unfair social comparison | Standing carries its own `basis` (`year` vs `lifetime`) and the slide labels it; rivals are nearest neighbours, not a top-100. |
| Year boundary timezone confusion | All dates are UTC; the archive job runs Jan 2, after the last UTC day. |
| Feature feels like a clone | Evergreeners-specific language (Garden, Gardener, streak), the 22-scene storyboard, a drawn pixel seal, a generated score, and a two-card artifact (story + post). |
