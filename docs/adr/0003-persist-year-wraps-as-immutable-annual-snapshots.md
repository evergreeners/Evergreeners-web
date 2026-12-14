# Persist Year Wraps as Immutable Annual Snapshots

Evergreeners Wrapped needs to show a Gardener's year as a story and keep it shareable
forever, but GitHub's contribution API only exposes a rolling window and a year-scoped
`contributionsCollection(from, to)` query. Recomputing a past wrap on every request
would fail once the token expires, drift as GitHub data changes, and make the artefact
inconsistent between the owner's view and a public share link. We decided to store one
`wrapped_snapshots` row per Gardener per year, computed once from a year-scoped GitHub
GraphQL query and persisted as versioned JSONB. Current-year snapshots are refreshed on
demand (6-hour staleness window) and archived by a January 2 cron job; past-year snapshots
are never automatically regenerated. Public sharing is a single unguessable `share_slug`
on the snapshot, revocable by clearing it, and the public read path checks the owner's
`is_public` flag. This trades a small amount of storage and a one-time API cost for
durable history, deterministic share cards, and a feature that keeps working after
GitHub tokens expire.

## Update — v2 (Dec 2026)

- **Snapshot versioning is part of the decision, not an afterthought.** `version` is
  bumped to `2` and a current-year row with an older version is treated as stale, so
  existing users pick up new fields (the GitHub twin, records, standing) and bug fixes
  (the streak scope) on their next open. Past-year rows are still never auto-regenerated;
  new fields are optional and the UI degrades.
- **Standing is computed at generation time and records its own basis.** Ranking uses
  same-year public snapshots; when fewer than three exist it falls back to the all-time
  public contribution table and stores `basis: 'lifetime'`, which the story labels. This
  keeps the stored artefact deterministic while never presenting a mixed comparison as
  fair.
- **Streak scope**: the longest streak is scanned from `githubCreatedAt ?? accountCreatedAt`
  inside the requested year, not from the Evergreeners signup date. The original scope
  silently cut runs that began before a Gardener joined, which was a correctness bug in
  the stored artefact, not a display issue.
