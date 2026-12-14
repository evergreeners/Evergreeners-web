# Evergreeners Wrapped — Implementation Notes

> Status: **implemented, awaiting review**. Not pushed.
> Read alongside `RESEARCH.md` (why), `PLAN.md` (what), `DATA-MODEL.md` (storage),
> and `docs/adr/0003-persist-year-wraps-as-immutable-annual-snapshots.md` (decision).

## 1. What shipped

| Area | File | Notes |
| --- | --- | --- |
| Pure stats engine | `server/src/lib/wrapped-stats.ts` | Calendar normalisation, streaks, peaks, language weighting, comparison, Evergreen Score, 9 archetypes, template narrative, summary |
| Engine tests | `server/src/lib/wrapped-stats.test.ts` | 10 `node:test` cases (run with `tsx`) |
| GitHub fetch + persistence | `server/src/lib/wrapped.ts` | Year-scoped GraphQL, snapshot upsert, freshness rules, fallback, AI narrative, honours, share links, public read, community aggregate, yearly archive |
| HTTP routes | `server/src/routes/wrapped.ts` | Archive, story, generate, share, public read, OG SVG, `/w/:slug` preview HTML |
| Cron | `server/src/cron.ts` | Jan 2 archive + weekly refresh of shared current-year wraps |
| Storage | `server/src/db/schema.ts` | `wrapped_snapshots` table + `0015_flat_spitfire.sql` |
| Frontend types/client | `src/lib/wrapped/{types,api,format,theme,share-card}.ts` | Mirrors the server snapshot; no server imports in the bundle |
| Story experience | `src/components/wrapped/{slides,WrappedStoryPlayer,ShareSheet}.tsx` | 12 slides, auto-advance, keyboard, tap zones, reduced-motion support |
| Pages | `src/pages/{Wrapped,WrappedStory,WrappedShare}.tsx` | Archive, owner story, public story |
| Navigation | `src/App.tsx`, `src/components/Header.tsx`, `src/components/FloatingNav.tsx` | `/wrapped`, `/wrapped/:year`, `/wrapped/share/:slug`, nav entries |
| Dashboard teaser | `src/pages/Index.tsx` | Compact "Year Wrap" card linking to the archive |
| Link previews | `vercel.json` | Rewrites `/w/:slug` to the Railway API so OG tags are server-rendered |
| Frontend tests | `src/test/wrapped-format.test.ts` | 11 formatter/theme tests |

## 2. API contract

All authenticated routes accept the existing cookie session **or** a `Bearer` token.

| Method | Path | Auth | Behaviour |
| --- | --- | --- | --- |
| `GET` | `/api/wrapped` | Yes | Year list (newest first) + `currentYear` + `wrapSeason` |
| `GET` | `/api/wrapped/:year` | Yes | Story snapshot; auto-generates missing/stale current year |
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
  "wrapped": { /* WrapSnapshotData v1, see DATA-MODEL.md */ },
  "summary": { /* card-sized fields */ },
  "meta": { "shareSlug": null, "views": 0, "generatedAt": "…", "source": "github", "generated": true, "stale": false }
}
```

Error semantics: `401` unauthenticated, `400` invalid year, `404` unknown/private slug,
`409` GitHub not connected and no cached calendar for that year, `500` upstream failure.

## 3. Data lifecycle

- **First open of any year** → GitHub `contributionsCollection(from, to)` for Jan 1–Dec 31
  (current year clamped to now), snapshot upserted.
- **Current year** → regenerated when older than 6 h, or on `POST …/generate`.
- **Past years** → never auto-regenerated once stored. They keep rendering without a
  GitHub token.
- **Jan 2 cron** → archives the previous year for every `is_github_connected` user with a
  username, 250 ms apart, failures isolated per user.
- **Weekly cron** → force-refreshes only shared current-year wraps so public links stay
  current.
- **Regeneration failure** → cached snapshot served with `meta.stale: true` and a toast
  instead of an error page.

## 4. Privacy & sharing

- Slugs are `username-year-10hex` — public but unguessable; never derived from the user id.
- Public reads require `users.isPublic`; flipping a profile private hides existing links.
- Revoking nulls `share_slug`; the old URL 404s and cannot be re-resolved.
- View counts increment best-effort and never block a read.
- Private contribution counts are surfaced only as GitHub's aggregate
  `restrictedContributionsCount` ("+ N private contributions"), never as repo detail.
- Share cards render locally (Canvas); no user data is sent to an image service.

## 5. Local verification

Apply the migration before opening a wrap for the first time:

```bash
cd server
npm run db:migrate        # applies 0015_flat_spitfire.sql
npm test                  # 10 engine tests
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
2. Story auto-advances every ~7 s; arrow keys, tap zones, progress segments, pause work.
3. Final card → **Share this year** → pick Story/Post and a theme → Download PNG.
4. **Copy link** → open `…/w/:slug` in a logged-out window → preview + story load.
5. Archive → **Revoke** → the public URL now shows the private screen.
6. Open a past year with no snapshot → generates from GitHub (or 409 if GitHub is
   disconnected and no calendar is stored).

## 6. Checks run

- `server`: `tsc --noEmit` clean; `npm test` 10/10.
- root: `tsc --noEmit -p tsconfig.app.json` clean; `vitest` wrapped-format 11/11;
  `npm run build` succeeds (only the pre-existing chunk-size warning); ESLint on new
  files reports **0 errors** (15 fast-refresh warnings from the slide collection export,
  matching the repo's existing warning class).

## 7. Known limitations / follow-ups

- Day-of-week and month stats are derived from the contribution calendar; **time-of-day**
  stats are intentionally absent because GitHub contribution days carry no timestamps.
- Language mix is weighted by repository contribution counts and each repo's top-5
  language sizes — an approximation, labelled as such in the UI.
- `/stats/repos`-style richer repo highlights (stars gained during the year) are not
  included; stars shown are the repo's current total.
- The archive year list starts at the account's creation year but is capped to 2008
  (GitHub contribution data begins there).
- OG previews for `/w/:slug` require the Vercel rewrite; other deployments should proxy
  `/w/*` to the API, or the SPA meta-tag fallback is used.
- The Jan 2 job is a single process loop; for a much larger user base, move it to a queue
  with resumable checkpoints.

## 8. Metrics to watch after release

- Open rate: archive visits ÷ eligible connected Gardeners.
- Completion: sessions reaching the final card ÷ story opens.
- Share funnel: share sheets opened → download/copy → public link views.
- Logged-out share reads and signups attributed to `/wrapped/share/:slug`.
- Past-year revisit rate (proves the archive compounds).
