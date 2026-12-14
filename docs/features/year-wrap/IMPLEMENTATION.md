# Evergreeners Wrapped — Implementation Notes

> Status: **v2 implemented, awaiting your review.** Not pushed.
> Read alongside [`RESEARCH.md`](./RESEARCH.md) (why), [`PLAN.md`](./PLAN.md) (what),
> [`DATA-MODEL.md`](./DATA-MODEL.md) (storage), [`STORYBOARD.md`](./STORYBOARD.md)
> (the 22 moments), and
> [`docs/adr/0003-persist-year-wraps-as-immutable-annual-snapshots.md`](../../adr/0003-persist-year-wraps-as-immutable-annual-snapshots.md).

## 1. What shipped

| Area | File | Notes |
| --- | --- | --- |
| Pure stats engine | `server/src/lib/wrapped-stats.ts` | Calendar normalisation, streaks, peaks, language weighting, comparison, Evergreen Score, 9 archetypes, template narrative, records, summary |
| Engine tests | `server/src/lib/wrapped-stats.test.ts` | 13 `node:test` cases (run with `tsx`) |
| GitHub fetch + persistence | `server/src/lib/wrapped.ts` | Year-scoped GraphQL **twin** query, collaborators, standing, snapshot upsert + versioning, freshness rules, fallback, AI narrative, honours, share links, public read, community aggregate, yearly archive |
| HTTP routes | `server/src/routes/wrapped.ts` | Archive, story, generate, share, public read, OG SVG (pixel mark, no gradient text), `/w/:slug` preview HTML |
| Cron | `server/src/cron.ts` | Jan 2 archive + weekly refresh of shared current-year wraps |
| Storage | `server/src/db/schema.ts` | `wrapped_snapshots` table + `0015_flat_spitfire.sql` |
| Frontend types/client | `src/lib/wrapped/{types,api,format,theme,share-card}.ts` | Mirrors snapshot v2; no server imports in the bundle |
| Story experience | `src/components/wrapped/{slides,scenes,WrappedStoryPlayer,ShareSheet,EvergreenSeal}.tsx` | **22 slides, 22 scenes**, desktop stage, keyboard/swipe, pause, deep link |
| Sound | `src/lib/wrapped/{music,use-wrapped-music}.ts` | Zero-dependency Web Audio score, gesture-gated, persisted mute |
| Pages | `src/pages/{Wrapped,WrappedStory,WrappedShare}.tsx` | Archive, owner story, public story |
| Navigation | `src/App.tsx`, `src/components/Header.tsx`, `src/components/FloatingNav.tsx` | Routes unchanged; the **Wrapped nav item is removed** — it is reached from the dashboard teaser and the archive URL |
| Dashboard teaser | `src/pages/Index.tsx` | Logo mark + "22 moments, your Garden and your GitHub." |
| Link previews | `vercel.json` + `vite.config.ts` | `/w/:slug` proxied to the API so OG tags are server-rendered (Vite dev proxy added) |
| Frontend tests | `src/test/wrapped-format.test.ts` | 12 formatter/theme tests |

## 2. API contract

All authenticated routes accept the existing cookie session **or** a `Bearer` token.

| Method | Path | Auth | Behaviour |
| --- | --- | --- | --- |
| `GET` | `/api/wrapped` | Yes | Year list (newest first) + `currentYear` + `wrapSeason` |
| `GET` | `/api/wrapped/:year` | Yes | Story snapshot; auto-generates missing/stale/outdated-version current year |
| `POST` | `/api/wrapped/:year/generate` | Yes | Force regeneration |
| `POST` | `/api/wrapped/:year/share` | Yes | Create/return the public slug + URL |
| `DELETE` | `/api/wrapped/:year/share` | Yes | Revoke the slug (link 404s immediately) |
| `GET` | `/api/wrapped/share/:slug` | No | Public snapshot (404 when private or revoked) |
| `GET` | `/api/wrapped/share/:slug/og-image` | No | `image/svg+xml`, 1200×630, cacheable 24 h |
| `GET` | `/api/wrapped/community/:year` | No | Aggregate over public snapshots (5-min cache) |
| `GET` | `/w/:slug` | No | OG-tagged HTML, then redirects to the SPA story |

Response shape for story endpoints:

```jsonc
{
  "wrapped": { /* WrapSnapshotData v2, see DATA-MODEL.md */ },
  "summary": { /* card-sized fields */ },
  "meta": {
    "shareSlug": null, "views": 0, "generatedAt": "…",
    "source": "github", "generated": true, "stale": false
  }
}
```

Error semantics: `401` unauthenticated, `400` invalid year, `404` unknown/private slug,
`409` GitHub not connected and no cached calendar for that year, `500` upstream failure.

## 3. Data lifecycle

- **First open of any year** → GitHub `contributionsCollection(from, to)` for Jan 1–Dec 31
  (current year clamped to now), snapshot upserted at `version: 2`.
- **Current year** → regenerated when older than 6 h, when `version < SNAPSHOT_VERSION`, or
  on `POST …/generate`. This is how v1 rows pick up the twin and the corrected streak.
- **Past years** → never auto-regenerated once stored. They keep rendering without a
  GitHub token, and missing v2 fields degrade gracefully.
- **Jan 2 cron** → archives the previous year for every `is_github_connected` user with a
  username, 250 ms apart, failures isolated per user.
- **Weekly cron** → force-refreshes only shared current-year wraps so public links stay
  current.
- **Regeneration failure** → cached snapshot served with `meta.stale: true` and a toast
  instead of an error page.

## 4. v2 upgrade — what actually changed

### 4.1 The story is now a place, not a document

- `src/components/wrapped/scenes.tsx` renders **22 backdrops** (pixel sun, sonar rings,
  orbit, ember streaks, starfield, terraces, beat bars, mountain peak, prism shards,
  shelves, streams, spotlight, twin columns, mirrored panels, chorus ring, podium, garden
  tiles, tunnel, rising line, crest rays, vault grid, confetti). Each is CSS/SVG with a
  seeded RNG, so nothing is fetched and nothing jitters between renders.
- `slides.tsx` pairs each slide with its scene + palette and uses a two-column body at
  `lg`, single column below. A shared `Frame` keeps padding, scroll and centring
  consistent, and `useCountUp` animates numbers unless reduced motion is on.
- No gradient-clipped text anywhere in the story or archive headings. Emphasis is a solid
  accent.

### 4.2 The twin

`fetchGithubWrappedYear` now also asks GitHub for:

- `user.createdAt`, `followers`, `following`, `publicRepos`, `repositories(ownerAffiliations: OWNER)`
  → total stars and the top starred repos;
- `contributionsCollection` lifetime totals via search for merged PRs, issues and reviewed
  PRs (`is:merged`, `type:issue`, `reviewed-by:`);
- collaborator signals from review authors, comment authors, and authors of PRs you
  reviewed in the year.

Organizations were **removed** from the query on purpose: `organization` logins require
the `read:org` OAuth scope, which most Gardeners never grant. Requesting it made the whole
snapshot fail with `Your token has not been granted the required scopes`. The twin stands
on public profile facts instead, which every token can read.

### 4.3 Standing and rivals

`computeStanding()` ranks the viewer against other **public users' same-year snapshots**
(subquery on `data->'headline'->>'totalContributions'`). With fewer than three ranked
Gardeners it falls back to the all-time `users.totalCommits` table and writes
`basis: 'lifetime'`; the slide labels that explicitly. Rivals are the two nearest people
above and below with signed deltas. The community block (gardeners, total, average active
days) rides on the same computation.

### 4.4 The streak bug

Root cause: `scopeStart` was the Evergreeners account creation date (e.g. 2026-08-15)
rather than the GitHub account creation date, so the scan never saw January. Now
`scopeStart = githubCreatedAt ?? accountCreatedAt`, still clamped to Jan 1 of the requested
year and never before 2008. For `Adams-404` in 2026 the regenerated snapshot reports
**151 days, Jan 1 → May 31**, matching the GitHub calendar (v1: 135 days from Jan 17).

### 4.5 Sound

`music.ts` builds a small ambient engine: three detuned oscillators through a low-pass
filter with an LFO on cutoff, a slow pentatonic motif, and a master gain envelope. The
`useWrappedMusic` hook owns the `AudioContext`, resumes it on the first gesture, persists
`evergreeners.wrapped.sound`, and exposes `enabled / started / toggle`. It renders a
`Volume2 / VolumeX` control in the player and binds `M`. Nothing is downloaded and no
third-party script is loaded.

### 4.6 Identity without emoji

- `EvergreenSeal` is a 5×5 pixel matrix with per-cell opacity — a stamp derived from the app
  mark, used on the archetype and honours slides.
- The share card's `drawTreeMark` became `drawGardenMark` (6×6 pixel grid, geometric
  shading), and the OG SVG draws its own 3×3 pixel mark.
- `shareText()` no longer appends 🌲; the archive no longer falls back to 🌱; the archetype
  type no longer carries `emoji` (old rows that still have one simply ignore it).
- The `evergreen` archetype was renamed `constant` ("The Constant", traits
  `Relentless / Consistent / Unshaken`), because "Evergreen" is the community, not a
  personality.

### 4.7 Desktop

The player is a centred stage: `lg:h-[min(92dvh,860px)] lg:w-[min(94vw,1180px)]`, rounded,
bordered, shadowed on black, with edge arrows and one progress segment per slide. Below
`lg` it is edge-to-edge `100dvh`. Slides switch to two-column bodies so numbers and their
explanations sit side by side instead of stacking.

## 5. Privacy & sharing

- Slugs are `username-year-10hex` — public but unguessable; never derived from the user id.
- Public reads require `users.isPublic`; flipping a profile private hides existing links.
- Revoking nulls `share_slug`; the old URL 404s and cannot be re-resolved.
- View counts increment best-effort and never block a read.
- Private contribution counts are surfaced only as GitHub's aggregate
  `restrictedContributionsCount` ("+ N private contributions"), never as repo detail.
- Collaborators are **public GitHub logins only**; no emails, no private org membership.
- Share cards render locally (Canvas); no user data is sent to an image service.

## 6. Local verification

Apply the migration before opening a wrap for the first time (already applied here):

```bash
cd server
npm run db:migrate        # applies 0015_flat_spitfire.sql
npm test                  # 13 engine tests
npx tsc --noEmit          # server typecheck
```

Frontend:

```bash
npm test -- --run src/test/wrapped-format.test.ts
npx tsc --noEmit -p tsconfig.app.json
npm run build
```

Run both apps, sign in with GitHub, then:

1. `/wrapped` → current year card appears; open it.
2. The story opens on the cover, auto-advances every 9 s (pause with the button or a long
   press), arrows/`←`/`→`/swipe work, `M` mutes.
3. Check slide 4 says the corrected streak and slide 16 says `Garden standings · 2026` or
   `All-time` — never an unlabelled mix.
4. Final card → **Share this year** → Story/Post + theme → Download PNG; check the pixel
   mark renders (no tree).
5. **Copy link** → open `…/w/:slug` logged out → OG preview + story load; `curl` the URL and
   confirm the `og:image` and description.
6. Archive → **Revoke** → the public URL shows the private screen.
7. Open a past year with no snapshot → generates from GitHub (or 409 if GitHub is
   disconnected and no calendar is stored).

Useful while reviewing: `?moment=N` deep-links slide N, e.g.
`/wrapped/2026?moment=13` for the twin.

## 7. Checks run

- `server`: `tsc --noEmit` clean; `npm test` **13/13**.
- root: `tsc --noEmit -p tsconfig.app.json` clean; `vitest` **54/54** (12 files); `npm run
  build` succeeds (only the pre-existing chunk-size warning); ESLint on the new/edited
  files reports **0 errors** (fast-refresh warnings from the slide/scene collections,
  matching the repo's existing warning class).
- Snapshot regenerated for user `Adams-404`, year 2026, `version: 2`, verified values:
  total 3,947; longest 151 (Jan 1 → May 31); first active Jan 1; last active Dec 14;
  longest gap 9 days (Oct 4 → Oct 12); busiest week 324 (Oct 28 → Nov 3) with 132 on
  Nov 20; twin `Adams-404`, 3y, 118 repos, 86 followers, 74 stars, 327 merged PRs, 253
  issues, 2 reviews; one human collaborator after bot filtering; standing `lifetime #1/58`
  because only one 2026 wrap existed at generation time.
- Desktop screenshots reviewed at 1440×900 for slides 1, 2, 5, 9, 11, 13, 14, 15, 16, 18,
  20, 22 and mobile at 390×844.

## 8. Known limitations / follow-ups

- Day-of-week and month stats are derived from the contribution calendar; **time-of-day**
  stats are intentionally absent because GitHub contribution days carry no timestamps.
- Language mix is weighted by repository contribution counts and each repo's top-5 language
  sizes — an approximation, labelled as such in the UI.
- Star counts are **current** totals, not "stars gained this year"; GitHub's GraphQL does
  not expose star history cheaply.
- Organizations are omitted from the twin (see 4.2) until we request `read:org` explicitly.
- Standing is a snapshot of who had wrapped at generation time; it is not live. Reopening
  the year after other people wrap does not re-rank a stored past year.
- Collaborator detection covers reviews, comments and reviewed PRs in the year. Two people
  who pair on private branches with no review trail will not appear — a real signal limit,
  not a bug.
- The archive year list starts at the account's creation year but is capped to 2008
  (GitHub contribution data begins there).
- OG previews for `/w/:slug` require the Vercel rewrite (or the dev proxy) pointing at the
  API; otherwise the SPA meta-tag fallback is used.
- The Jan 2 job is a single process loop; for a much larger user base, move it to a queue
  with resumable checkpoints.
- The score is generated, not licensed music. It is intentionally simple; if we ever want
  a "real" soundtrack it should be an opt-in asset with a licence note, not a silent swap.

## 9. Metrics to watch after release

- Open rate: archive visits ÷ eligible connected Gardeners.
- Completion: sessions reaching the final card ÷ story opens (22 slides makes this the
  single most important number).
- Sound: share of sessions that unmute — and whether unmuting correlates with completion.
- Share funnel: share sheets opened → download/copy → public link views.
- Logged-out share reads and signups attributed to `/wrapped/share/:slug`.
- Past-year revisit rate (proves the archive compounds).
- Slide-level drop-off, to know which of the 22 moments is the weakest.
