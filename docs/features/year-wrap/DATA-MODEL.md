# Year Wrap — Data Model

## Table: `evergreeners.wrapped_snapshots`

One immutable-ish row per Gardener per calendar year. Current-year rows are refreshed
until the year ends; past-year rows are written once by the January job (or on demand)
and never automatically touched again.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `uuid` PK default random | |
| `user_id` | `text` FK → `users.id` `ON DELETE CASCADE` | |
| `year` | `integer` | 2008 … current year |
| `data` | `jsonb` | `WrapSnapshotData` (below) |
| `version` | `integer` default 1 | Bump when the shape changes; old rows remain renderable. Current: **2**. |
| `generated_at` | `timestamptz` default now | Used for current-year staleness. |
| `updated_at` | `timestamptz` default now | |
| `source` | `text` | `manual` · `cron` · `fallback` |
| `share_slug` | `text` unique nullable | `username-year-random`; `NULL` = not shared. |
| `shared_at` | `timestamptz` nullable | |
| `views` | `integer` default 0 | Cheap social proof. |

Indexes / constraints:

- `unique (user_id, year)` — one snapshot per year.
- `unique (share_slug)` — public lookup.
- `index (year)` — community aggregation.

## `WrapSnapshotData` (v2)

```ts
interface WrapSnapshotData {
  version: 2;
  year: number;
  generatedAt: string;          // ISO
  source: 'github' | 'fallback';

  gardener: {
    name: string;
    username: string;
    avatarUrl: string | null;
    joinedYear: number;
  };

  headline: {
    totalContributions: number;
    activeDays: number;
    daysInScope: number;        // 365/366, or days elapsed for the current year
    consistency: number;        // 0–100
    evergreenScore: number;     // 0–100, Evergreeners composite
    bestMonth: { month: number; label: string; total: number };
    busiestDay: { date: string; count: number };
    favouriteWeekday: { weekday: number; label: string; total: number };
  };

  streaks: {
    longest: number;
    longestStart: string | null; // scoped to GitHub/account creation, not Evergreeners signup
    longestEnd: string | null;
    yearEnd: number;            // trailing streak at Dec 31 / today
    activeDays: number;
    longestGapDays: number;
  };

  breakdown: {
    commits: number;
    pullRequests: number;
    issues: number;
    reviews: number;
    restricted: number;         // private contributions
  };

  calendar: {
    days: { date: string; count: number; weekday: number }[];
    monthly: { month: number; label: string; total: number }[];
    weekdays: { weekday: number; label: string; total: number }[];
  };

  languages: {
    name: string;
    color: string;
    weight: number;             // contribution-weighted size
    percent: number;
  }[];

  repositories: {
    nameWithOwner: string;
    url: string;
    contributions: number;
    stars: number;
    language: string | null;
    color: string | null;
  }[];

  comparison: {
    previousYear: number | null;
    previousTotal: number | null;
    delta: number | null;       // absolute
    deltaPercent: number | null;
    direction: 'up' | 'down' | 'flat' | 'new';
  };

  highlights: {
    popularIssue: { title: string; url: string; repo: string } | null;
    popularPullRequest: { title: string; url: string; repo: string } | null;
  };

  honours: {
    badges: { id: string; name: string; rarity: string; earnedAt: string }[];
    goalsCompleted: number;
    questsCompleted: number;
  };

  identity: {
    archetype: {
      id: string;
      title: string;
      description: string;
      traits: string[];          // no emoji: the seal is drawn, not typed
    };
    narrative: string;
    narrativeSource: 'ai' | 'template';
  };

  social: {
    followers: number | null;
    publicRepos: number | null;
  };

  // ─── v2 additions ──────────────────────────────────────────────────────────
  // All optional so a v1 row still renders.

  records?: {
    topDays: { date: string; count: number; weekday: number }[];  // top 5
    firstActive: string | null;
    lastActive: string | null;
    longestGap: { start: string; end: string; days: number } | null;
    busiestWeek: { start: string; end: string; total: number } | null;
  };

  profile?: {
    login: string;
    createdAt: string | null;
    accountAgeYears: number | null;
    publicRepos: number;
    followers: number;
    following: number;
    totalStars: number;
    topStarredRepos: { nameWithOwner: string; url: string; stars: number }[];
    organizations: { login: string; name: string | null; avatarUrl: string | null }[];
    lifetime: {
      mergedPullRequests: number;
      issues: number;
      reviews: number;
    };
  };

  collaborators?: {
    login: string;
    name: string | null;
    avatarUrl: string | null;
    url: string;
    interactions: number;      // total signals
    reviews: number;           // reviews authored on your work
    comments: number;          // comments authored on your threads
  }[];

  standing?: {
    basis: 'year' | 'lifetime';  // which comparable set was used
    rank: number;
    totalRanked: number;
    percentile: number;
    leader: { name: string; username: string; avatarUrl: string | null; total: number } | null;
    rivals: {
      name: string; username: string; avatarUrl: string | null;
      total: number; delta: number;   // signed, same unit as total
    }[];
    community: {
      gardeners: number;
      totalContributions: number;
      averageActiveDays: number;      // 0 when the basis is lifetime
    };
  };
}
```

### Why these fields

- **Headline** answers "how big was my year?" in one card.
- **Streaks** is the Evergreeners-native metric; this is the emotional core.
- **Breakdown** separates volume from collaboration, so a reviewer-heavy year still
  reads as a big year.
- **Calendar** powers the heatmap, monthly bars, and weekday distribution without
  recomputation on the client.
- **Languages / repositories** are the "what did I actually build?" cards.
- **Comparison** makes the year feel like a chapter, not an isolated number.
- **Honours** ties the wrap to the badge / goal / quest systems already in the product.
- **Identity** is the shareable verdict. It must be deterministic and available
  without AI.
- **Social** is optional; used sparingly on the final card.
- **Records** answers "what were the extremes?" without the client re-deriving them; the
  longest gap needs a start *and* an end to be readable, which the v1 `longestGapDays`
  could not give.
- **Profile** is the GitHub twin: lifetime facts that deliberately sit outside the
  year-scoped headline, so slide 14 can contrast "here" and "there".
- **Collaborators** are people, not repos. Bots are filtered at write time.
- **Standing** carries its own `basis` so the UI can label an all-time fallback honestly
  instead of implying a year-vs-year ranking.

## Archetype rules (deterministic, first match wins)

| Id | Title | Rule |
| --- | --- | --- |
| `constant` | The Constant | consistency ≥ 75 and longest streak ≥ 30 |
| `streak_keeper` | The Streak Keeper | longest streak ≥ 100 |
| `daily_gardener` | The Daily Gardener | active days ≥ 200 |
| `collaborator` | The Collaborator | (PRs + issues + reviews) ≥ max(30, commits × 0.25) |
| `monsoon` | The Monsoon | best month ≥ 40% of the year's contributions and total ≥ 200 |
| `comeback` | The Comeback | longest gap ≥ 30 days and still ≥ 100 contributions |
| `grower` | The Grower | previous year exists and deltaPercent ≥ 50 |
| `seedling` | The Seedling | total < 100 |
| `cultivator` | The Cultivator | fallback |

Every archetype has a colour pair used by the story and the share card. None carry an
emoji: the identity slide renders a drawn pixel seal instead.

## Streak scope (v2 fix)

`longest` is computed over the calendar **inside the requested year**, starting from the
earliest date the Gardener could have contributed — `githubCreatedAt ?? accountCreatedAt` —
not from the Evergreeners signup date. The v1 engine started the scan at Evergreeners
`created_at`, which silently cut every streak that began before the person joined
Evergreeners. Verified against GitHub's calendar: `Adams-404` in 2026 shows a 151-day run
from Jan 1 to May 31; the v1 snapshot said 135 from Jan 17.

## Versioning

`wrapped_snapshots.version` is separate from `data.version`, but they move together:

- `SNAPSHOT_VERSION = 2` on the server. A current-year row with an older version is treated
  as stale and regenerated on next open, which is how existing users pick up the twin,
  records, standing and the corrected streak without a migration.
- Past-year rows are never auto-regenerated; a v1 past-year wrap keeps rendering through
  the optional fields and the `??` fallbacks in the UI.

## Privacy

- `share_slug` is the only public handle. It is 8 random base-36 chars plus
  `username-year` for readability.
- Public snapshot lookup joins `users.is_public`; private profiles return 404 even if a
  slug exists.
- Revoking a share sets `share_slug = NULL`; old links 404 immediately.
- Community aggregation only reads snapshots with a non-null slug and a public owner.
