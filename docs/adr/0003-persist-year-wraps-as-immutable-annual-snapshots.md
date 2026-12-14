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
