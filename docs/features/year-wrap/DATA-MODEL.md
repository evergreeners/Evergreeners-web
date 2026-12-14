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
| `version` | `integer` default 1 | Bump when the shape changes; old rows remain renderable. |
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

## `WrapSnapshotData` (v1)

```ts
interface WrapSnapshotData {
  version: 1;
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
    longestStart: string | null;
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
      emoji: string;
      description: string;
      traits: string[];
    };
    narrative: string;
    narrativeSource: 'ai' | 'template';
  };

  social: {
    followers: number | null;
    publicRepos: number | null;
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

## Archetype rules (deterministic, first match wins)

| Id | Title | Rule |
| --- | --- | --- |
| `evergreen` | The Evergreen | consistency ≥ 75 and longest streak ≥ 30 |
| `streak_keeper` | The Streak Keeper | longest streak ≥ 100 |
| `daily_gardener` | The Daily Gardener | active days ≥ 200 |
| `collaborator` | The Collaborator | (PRs + issues + reviews) ≥ max(30, commits × 0.25) |
| `monsoon` | The Monsoon | best month ≥ 40% of the year's contributions and total ≥ 200 |
| `comeback` | The Comeback | longest gap ≥ 30 days and still ≥ 100 contributions |
| `grower` | The Grower | previous year exists and deltaPercent ≥ 50 |
| `seedling` | The Seedling | total < 100 |
| `cultivator` | The Cultivator | fallback |

Every archetype has a colour pair used by the story and the share card.

## Privacy

- `share_slug` is the only public handle. It is 8 random base-36 chars plus
  `username-year` for readability.
- Public snapshot lookup joins `users.is_public`; private profiles return 404 even if a
  slug exists.
- Revoking a share sets `share_slug = NULL`; old links 404 immediately.
- Community aggregation only reads snapshots with a non-null slug and a public owner.
