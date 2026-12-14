# Year Wrap — Research Notes

> Working notes for Evergreeners Wrapped. Everything below was gathered while scoping
> the feature (Dec 2026). Sources are linked; product decisions live in
> [`PLAN.md`](./PLAN.md) and [`DATA-MODEL.md`](./DATA-MODEL.md).

## 1. What "Wrapped" actually is

A year-end recap is not a dashboard. It is a **story people can wear in public**.

Common mechanics across the best implementations:

| Mechanic | Why it works | What it looks like |
| --- | --- | --- |
| **Identity over statistics** | "Top 0.5% listener" is a badge you can claim, not a number to interpret. | A named archetype, a title, a one-line verdict. |
| **Progressive disclosure** | Each card reveals one idea. The swipe itself creates anticipation. | 8–12 full-screen cards, one stat each. |
| **Share-first design** | The share card is designed before the experience, so it survives compression, dark mode, and a 9:16 crop. | 1080×1920 story card + 1200×630 link card. |
| **Zero effort, all reward** | No setup, no filters, no export flow. Open → tap → post. | One tap downloads or opens the native share sheet. |
| **Social comparison** | People share more when there is a peer group or a friend to challenge. | "You vs. your year", "the community garden". |
| **A moment, not a menu** | It appears for a short window, then becomes a keepsake. | Wrap season + permanent archive of past years. |

### Sources

- **Spotify Wrapped 2025 design teardown** — share cards are the product; every story is
  built in story dimensions first, and sharing is a first-class flow, not an afterthought.
  <https://uxchrisnguyen.medium.com/inside-spotify-wrapped-2025-data-culture-and-emotional-design-fdd18605c237>
- **"The real mechanic is about you, not the data"** — Wrapped works because it turns
  behaviour into identity ("Listening Age", "Audio Aura", "Me in 2023"); the reward is the
  identity the number lets you claim.
  <https://www.linkedin.com/pulse/300-million-people-got-stats-made-spotifys-ad-kunal-kawale-ej8wf>
- **Spotify Wrapped 2025 feature breakdown** — albums, artist "races", guess-before-reveal
  interactions, cleaner black-and-white canvas with colour hits, fewer AI skits, more
  human-readable stats.
  <https://www.findarticles.com/spotify-debuts-wrapped-2025-with-upgrades>
- **Wrapped campaign mechanics, 2016–2025** — share cards introduced early; the format
  has stayed recognizable while the data stories rotate each year.
  <https://wrappeddfy.com/case-studies/spotify-wrapped>
- **SoundGuys critique** — shareability and multiplayer/compare modes are the strongest
  additions; the weakest parts are gimmicks that do not map to real behaviour.
  <https://www.soundguys.com/spotify-wrapped-2025-149778>

## 2. How developer "Wrapped" products do it

There is a healthy ecosystem of GitHub year-in-review tools. Patterns worth stealing and
traps worth avoiding:

### Patterns that recur

- **A year-scoped GitHub GraphQL query.** `contributionsCollection(from, to)` is the
  canonical source: it returns a calendar of daily counts plus commit / issue / PR /
  review totals for an arbitrary window.
- **A small set of headline stats.** Total contributions, longest streak, busiest day,
  top languages, top repositories, PRs / issues / reviews.
- **A generated identity.** "Developer archetype", "coding personality", "year in code"
  narrative. Deterministic rules are enough; AI is a garnish, not the meal.
- **Share cards.** Almost every tool outputs a portrait image sized for stories.
- **A public, read-only result.** Many tools let anyone view a username's wrap without
  an account. That is the virality loop.
- **Historical years.** The better tools let you revisit old years instead of replacing
  last year's result.

### Traps

- **Fake precision.** "Night owl" claims require commit timestamps that the contribution
  calendar does not carry. Do not claim behaviours the data cannot prove.
- **Heavy AI dependence.** AI-generated skits age badly and cost money at scale. Keep a
  deterministic narrative fallback that is just as good.
- **Login walls on the artifact.** The shared result must render for a logged-out
  visitor, otherwise the link preview is the whole product.
- **No archive.** If January overwrites December's data, the feature has no memory.
- **Ignores private work.** `restrictedContributionsCount` should be acknowledged as
  "private contributions" rather than silently dropped.

### Sources

- **GitHub's own "year in review" round-up** — catalogue of community tools, showing the
  recurring stat set and portrait-share format.
  <https://dev.to/github/your-github-year-in-review-10-fun-ways-to-visualize-your-contributions-392o>
- **GitHub Wrapped** — commit / contribution / star / PR / issue breakdowns plus generated
  developer archetypes and themes.
  <https://productdirs.com/projects/github-wrapped-2025>
- **DevWrapped** — React + AI year-in-review, archetype + narrative, open source.
  <https://github.com/Dev-Somesh/Dev-Wrapped>
- **dev-wrapped** — themes, comparison mode, team wraps, historical data, custom ranges.
  Useful as a feature-menu reference, not a design reference.
  <https://github.com/akshadjaiswal/dev-wrapped>
- **Git Wrapped overview** — top projects, contribution trends, busiest days, language
  breakdown, commit highlights.
  <https://webdesignerdepot.com/git-wrapped-the-github-year-in-review-you-didnt-know-you-needed>

## 3. What this means for Evergreeners

Evergreeners already has the raw material:

- `users.contributionData` — a rolling GitHub contribution calendar (currently ~1 year).
- `users.streak`, `totalCommits`, `totalPullRequests`, `languages`, `projectsData`.
- `user_badges` — dated achievements.
- `goals` and `user_quests` — dated completions.
- A strong visual identity: black canvas, evergreen green (`142 71% 45%`), pixel-tree
  logo, handwritten accents.

The gap is **historical memory** and **a shareable artifact**. A year wrap needs a
snapshot that is written once, stored forever, and rendered as a story.

### Design implications

1. **Snapshot, don't recompute.** GitHub's API only exposes a rolling window; the wrap
   must capture a year while it is still queryable, then keep it forever.
2. **Use year-scoped `contributionsCollection`.** Do not derive the year from the rolling
   calendar. It is wrong at year boundaries and cannot recover past years.
3. **The story is the product.** The dashboard already has charts; the wrap should feel
   different: full-screen, cinematic, one idea per card.
4. **Make the artifact first.** Build the 1080×1920 card and the public link before the
   last slide.
5. **Keep a deterministic narrative.** AI can write the flavour paragraph when available,
   but the archetype, superlatives, and fallback copy must work without a model.
6. **Design for repeat years.** The route is `/wrapped/:year`; the archive is `/wrapped`.
   The yearly cron writes the previous year on Jan 2.

## 4. v2 upgrade research — sound, desktop, plurality (Dec 2026)

The v2 pass asked three questions the v1 research did not: **should it have music, how
does a story work on a desktop screen, and how do you show other people without turning
into a leaderboard?**

### 4.1 Music without shipping audio files

| Finding | Consequence for us |
| --- | --- |
| Browsers block script-started audio. An `AudioContext` created before a gesture starts `suspended` and must be `resume()`d inside a click/keypress. Muted autoplay is allowed; unmuted autoplay is not. | The score **cannot** start on page load. We create the context lazily and start it on the first gesture (opening the story, pressing a key, tapping sound). The control shows `sound ready` until then, then `sound on`. |
| Ambient engines in the wild are built from **detuned oscillator pairs + a low-passed sub + LFO-modulated filter/detune**, not from loops. Beating between slightly sharp oscillators is what makes a drone feel alive. | The pad is 3 detuned oscillators through a low-pass filter with a slow LFO on cutoff, plus a pentatonic motif that fires on a slow timer. No assets, no licensing, no CDN. |
| Generated audio is worth it when **app state influences the sound**; static files are better when it does not. | Each scene gets its own root note/tempo feel from the palette, so the music tracks the story rather than looping over it. Volume is deliberately low and mutable in one click. |
| Web Audio is universally supported; a drone needs only oscillators, a gain node and a filter. | Zero dependencies. The whole engine is ~200 lines in `src/lib/wrapped/music.ts`, so it also works offline inside the PWA. |

Sources:

- **MDN — Web Audio API best practices, autoplay policy** — create or resume the context
  inside a user gesture; check `audioCtx.state === 'suspended'` and call `resume()`.
  <https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices#autoplay_policy>
- **MDN — Autoplay guide for media and Web Audio** — muted media may autoplay; audible
  media needs interaction, an allowlist entry, or a permissions policy.
  <https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay>
- **DEV — "Making a Timer Notify Reliably"** — practical account of the audio autoplay
  rules (audio needs a gesture; `play()` rejects with `NotAllowedError`; Web Audio starts
  `suspended`), which is exactly the failure mode a "music starts automatically" feature
  hits. <https://dev.to/wozo/making-a-timer-notify-reliably-notifications-api-audio-autoplay-rules-and-wake-lock-18j9>
- **Aethvion Labs — Ambient Audio Engine** — procedural additive synthesis: multiple
  oscillators with slow LFOs on frequency and amplitude; detuning creates interference;
  noise through filters makes texture. <https://aethvionlabs.com/designandcreationtools/ambient-audio-engine>
- **Static Bloom drone synth** — sine + slightly sharp triangle + low-passed saw sub +
  filtered noise, two LFOs; notes that mobile browsers need a gesture to begin.
  <https://www.supertibs.com/agent/ambient.html>
- **DEV — "Generate Background Music from JSON in .NET"** — static assets are easier to
  preview, ship and maintain; generate only when application state should drive the sound.
  <https://dev.to/dharangutti/generate-background-music-from-json-in-net-1806>
- **Samsung Internet Dev — Web Audio API, cool stuff** — oscillators synthesise sound from
  scratch, "no audio files needed", which is why a zero-byte score is viable.
  <https://medium.com/samsung-internet-dev/web-audio-api-cool-stuff-that-you-didnt-know-that-you-can-do-with-the-web-2-b4815c575df0>

**Decision:** procedural ambient pad + pentatonic motif via Web Audio, gesture-gated, muted
by default on first visit, preference persisted. No audio downloads, no licensing, no
third-party player.

### 4.2 Desktop is not a stretched phone

The v1 player was a `100dvh` phone column. On a 1440 px screen that means a narrow strip
with dead space either side, which reads as "mobile app" and undermines the "this is an
event" feeling.

- The recap format is **story-first**, but the artifact is consumed on laptops too. The
  fix is not a different layout per slide — it is a **stage**: a bounded screen
  (≤ 1180 × 860) centred on black, with its own border, shadow and edge affordances, like
  a title sequence rather than a webpage.
- Two-column slide bodies (`lg:grid-cols-*`) let a number and its explanation sit side by
  side, so the eye has one focal point instead of a stack of centred text.
- Keyboard and edge arrows only appear on the stage, because they are invisible on touch.

### 4.3 Showing people without becoming a leaderboard

From the v1 research, social comparison is one of the strongest Wrapped mechanics — but
only when it is **a peer group, not a ranking of strangers**. Two rules carried into v2:

1. **Same basis or nothing.** Rank only against wraps from the same year. If too few exist,
   fall back to the Garden's all-time table and *say so on the slide*. Never mix a
   year-scoped number with lifetime numbers and imply a fair comparison.
2. **Neighbours, not the top 100.** Show the two people directly above and below you
   ("closest rivals") plus the leader as a separate fact. The interesting number is the
   gap you could close, not the person with 40× your contributions.

## 5. Open questions (deliberately deferred)

- **Time-of-day stats.** Requires commit-level timestamps or webhook history. Out of
  scope for v1; the badge system already has flags for late-night commits that can be
  wired in later.
- **Team / org wraps.** Strong idea; needs org membership aggregation and privacy rules.
- **Community-wide wrap.** V1 includes a lightweight "Community Garden" panel on the
  archive page, aggregated from public snapshots. A full community story is a later phase.
- **Video export.** Canvas PNG is v1. Short animated video (WebCodecs / ffmpeg.wasm) is a
  later phase.
- **Cross-platform sources.** GitLab / Bitbucket are later; the current product is
  GitHub-first.
