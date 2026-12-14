# Evergreeners Wrapped — Storyboard (v2)

> 22 moments. Every moment owns a **scene**: its own palette, backdrop and motion, so
> the story changes temperature as it moves. Nothing here is a generic card template.
> Read with [`IMPLEMENTATION.md`](./IMPLEMENTATION.md) and
> [`RESEARCH.md`](./RESEARCH.md).

## Why 22 and not 12

The v1 story had 12 slides and read like a report. Wrapped works when each swipe answers
a question the person did not know they had. The v2 arc is:

1. **Arrive** (1–4): who you are this year, and how much.
2. **Look closer** (5–12): the shape of the year, the craft, the rooms.
3. **Meet the twin** (13–14): the same person, seen from GitHub.
4. **See yourself socially** (15–17): your people, your rivals, the whole Garden.
5. **Sit with it** (18–20): the gap, the comparison, the verdict.
6. **Keep it** (21–22): honours and the share moment.

## Slide map

| # | id | Title | Scene | Palette | Background (what it looks like) | Primary data |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | `cover` | Your year, grown. | `dawn` | dark green → deep green | Pixel sun cresting a horizon line, grid + scanlines, logo mark in a glowing keyline card. | `year`, gardener, `joinedYear` |
| 02 | `headline` | The headline | `signal` | near-black → forest | Four concentric breathing rings, like sonar. | `totalContributions`, `activeDays`, `consistency`, `evergreenScore` |
| 03 | `consistency` | Your rhythm | `orbit` | deep teal | Slow orbiting rings behind an animated SVG progress ring. | `consistency`, `activeDays`, `daysInScope` |
| 04 | `streak` | The long run | `ember` | black-brown → ember | Diagonal ember streaks, warm bloom. | `streaks.longest` (+ start/end), `yearEnd`, longest pause |
| 05 | `calendar` | The year at once | `constellation` | midnight blue → indigo | Seeded starfield, hairline grid. | `calendar.days` heatmap, hover/tap readout |
| 06 | `months` | Month by month | `terrace` | olive → dark moss | Terraced step silhouettes rising from the footer. | `calendar.monthly`, `bestMonth` |
| 07 | `rhythm` | Your week | `rhythm` | teal-black | Vertical beat bars, subtly pulsing. | `calendar.weekdays`, `favouriteWeekday` |
| 08 | `peaks` | The peaks | `peak` | charcoal → indigo | Mountain range silhouette + a highlighted summit band. | `busiestDay`, `records.topDays`, `records.busiestWeek` |
| 09 | `languages` | The craft | `prism` | black → violet | Refracted colour shards from a light source bottom-left. | `languages` (weighted %) |
| 10 | `repositories` | The rooms | `archive` | umber → gold | Library shelves: stacked horizontal slabs. | `repositories` (top 5) |
| 11 | `collaboration` | Beyond the commit | `flow` | navy → deep blue | Sweeping dashed streams crossing the frame. | `breakdown` (commits/PRs/issues/reviews/restricted) |
| 12 | `signature` | The ones that mattered | `spotlight` | black → amber | Theatre spotlight cone, warm haze. | `highlights.popularIssue` / `popularPullRequest` |
| 13 | `twin` | Your GitHub twin | `twin` | gunmetal teal | Twin vertical light columns. | `profile` (age, repos, followers, stars, top starred) |
| 14 | `mirror` | Two sides of the same Gardener | `mirror` | black → violet | Split panels with mirrored stripes. | Garden year vs GitHub lifetime |
| 15 | `people` | The people in your year | `chorus` | plum | Seeded ring of avatar-sized dots. | `collaborators` (reviews, comments) |
| 16 | `standing` | Garden standings | `arena` | black → bronze | Podium blocks with a raised centre step. | `standing` (rank, percentile, rivals, leader) |
| 17 | `community` | The whole Garden | `garden` | black → green | Grid of garden tiles lighting up at random. | `standing.community` |
| 18 | `records` | The honest bits | `tunnel` | slate | Receding tunnel frames. | `records.longestGap`, first/last active, busiest week |
| 19 | `comparison` | Against last year | `rise` | black → moss | A rising line with tick marks. | `comparison` (previous vs current) |
| 20 | `identity` | Your archetype | `crest` | deep green | Radial crest rays behind a pixel seal. | `identity.archetype`, traits, narrative |
| 21 | `honours` | The vault | `vault` | black → slate violet | Grid of vault cells. | `honours.badges`, goals, quests |
| 22 | `finale` | The year, kept | `finale` | black → wine | Seeded confetti fall. | Summary stats + share / replay / all years |

Every scene is a CSS/SVG composition in `src/components/wrapped/scenes.tsx`; no image
assets, no network requests, no per-slide Lottie. Seeded RNG keeps starfields, confetti
and avatars stable across re-renders (a star should not teleport when you resize).

## Interaction contract

- **Auto-advance** 9 s per slide; disabled for `prefers-reduced-motion`, while paused, while
  the share sheet is open, and on the finale.
- **Desktop stage**: the story becomes a 1180 × min(92dvh, 860) bordered “screen” centred on
  black, with edge arrows and a progress segment per slide. Mobile stays edge-to-edge.
- **Keyboard**: `→` / `Space` / `Enter` next, `←` previous, `M` mute, `Esc` close.
- **Pointer**: horizontal swipe advances; a tap on the right two-thirds advances, on the
  left fifth goes back; interactive children (links, buttons, heatmap cells) never trigger
  navigation.
- **Deep link**: `?moment=N` opens slide N (1-based), used for QA screenshots and for
  resuming a shared moment.
- **Sound**: procedural ambience starts only after a gesture; the mute state persists in
  `localStorage` under `evergreeners.wrapped.sound`.

## Twin, standing and competitors

- **Twin** = the same user, read from GitHub: account age, public repos, followers,
  following, total stars, top starred repositories, and lifetime merged PRs / issues /
  reviews. It is deliberately *lifetime* data, contrasted against the *year-scoped* Garden.
- **Standing** is computed at generation time from other public users' same-year snapshots
  when at least three Gardeners have wrapped that year. Fewer than three falls back to the
  Garden's all-time public contribution table, and the slide says so rather than showing an
  empty or dishonest rank.
- **Rivals** are the two people immediately above and below the viewer, with signed deltas
  in the same unit. The leader is shown in a separate "leading the Garden" card and is
  never listed as your own rival.
- **Collaborators** come from review authors, comment authors and PR authors you reviewed
  during the year. Bots are filtered (`[bot]`, `dependabot`, `copilot`, `…-bot`), because a
  "person who kept showing up" should be a person.

## Anti-patterns we removed

- **Emoji as identity.** No 🌱, 🌲, tree icons, or star glyphs. The Evergreeners mark is the
  logo and a pixel seal (`EvergreenSeal`), drawn from geometry, not a font.
- **Gradient text.** Headline emphasis uses a single accent colour. Gradients stay in
  backdrops where they read as light, not as clipped text.
- **One background for the whole story.** That is what made v1 feel like a deck. Each slide
  now has its own palette, so the colour itself tells you where you are.
- **A generic "wrapped" badge.** The seal is a 5×5 pixel matrix derived from the same pixel
  language as the app mark, with per-cell opacity so it reads as a stamp, not a star.
