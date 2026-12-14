# Generate the Wrapped Score and Scenes in the Browser

Evergreeners Wrapped v2 is a 22-moment story that should feel like an event rather than a
dashboard. Two product asks conflict with the usual implementation: "every slide needs its
own cool background" and "add background music". The obvious answers — image assets and an
audio file (or a streaming/SDK player) — would add megabytes to the bundle, break offline
use of the PWA, introduce licensing questions, and make the first open slower than the
moment is worth.

We decided that **every scene is a CSS/SVG composition and the score is synthesised at
runtime with the Web Audio API**. Scenes live in `src/components/wrapped/scenes.tsx` as 22
seeded compositions (pixel sun, sonar rings, starfield, terraces, shelves, podium, tunnel,
confetti, …) driven by the per-slide palette in `theme.ts`. The score is three detuned
oscillators through a low-pass filter with an LFO on cutoff plus a slow pentatonic motif,
in `src/lib/wrapped/music.ts`. Audio is muted by default, the `AudioContext` is created and
resumed inside the first user gesture (browser autoplay policy), and the mute preference is
persisted at `evergreeners.wrapped.sound`. Motion honours `prefers-reduced-motion`.

Consequences: zero new dependencies, zero media bytes, the story works offline, and each
slide can change temperature without a designer shipping another asset. The cost is that
the visuals and score are simpler than authored media, and any future "real" soundtrack
must be an explicit opt-in with a licence note rather than a silent swap. We also accept
that the audio cannot autoplay on load and that some users will never hear it — which is
the correct trade for a feature people open at work.

See `docs/features/year-wrap/RESEARCH.md` §4 for the sources behind the autoplay and
synthesis decisions.
