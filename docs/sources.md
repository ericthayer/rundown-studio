# Sources and the watch list

The scheduled rundown reads each project from where its work lives and writes one **reading** per source onto the row. The board shows them in the Sources section of the next-step card.

## What gets read

Every run reads:

1. Rows in state `active` or `blocked`.
2. Every entry in the `watch` collection, including parked and stale rows.

Parked and stale rows that aren't watched are skipped.

## Data

| Where | Written by | Shape |
|---|---|---|
| `watch/{id}` | Board page only | `{ projectId: string \| null, name, sources: SourceRef[], addedAt }`. For an existing row, id = the row id. `projectId: null` is a project with no row yet; the rundown creates the row with id = the watch id. |
| `entries/{id}` | Board page only | Update logged by hand: `{ projectId, text, nextStep?, state?: 'active' \| 'blocked' \| 'parked', at }`. The rundown folds it into the row. It counts as applied once the row's `updatedAt` is newer than `at`, so nobody writes it back. |
| `projects/{id}.sources` | Rundown, check-ins | `Reading[]` (below), at most 8. Replace the whole array on each run. |
| `projects/{id}.sourceError` | Rundown, check-ins | Unchanged. Still set when any reading is `error`, so older boards keep working. |

The rundown and check-ins never write `watch` or `entries`, same as `notes`, `plans` and `nudges`.

```ts
type SourceRef =
  | { type: 'github'; repo: string }          // owner/name
  | { type: 'netlify'; site: string }         // site name or id
  | { type: 'artifact'; url: string }         // https://claude.ai/artifact/…
  | { type: 'claude-project'; name: string };

interface Reading {
  type: 'github' | 'netlify' | 'artifact' | 'claude-project' | 'manual';
  label: string;       // repo, site, artifact title or project name
  state: 'ok' | 'warn' | 'error' | 'idle';
  summary: string;     // one line, ≤ 200 chars
  url?: string;        // https only; anything else is dropped
  activityAt?: string; // YYYY-MM-DD of the newest activity the source showed
  checkedAt?: string;  // ISO time of the read
}
```

`ok` = read fine with new activity · `idle` = read fine, nothing new · `warn` = read, but something needs a look · `error` = couldn't read (one-line reason in `summary`).

## Adapters

Each adapter takes a `SourceRef` and `meta/run.lastRun` and returns one `Reading`. An adapter that can't reach its source returns `error` and changes nothing else on the row.

| Gate | Reads | Activity | `warn` when |
|---|---|---|---|
| GitHub | Commits on the default branch since lastRun, open PRs (count + newest title), `STATUS.md` | Newest commit | A PR open 14+ days, or the row says active with no commits in 14 days |
| Netlify | Netlify connector: `get-project` → `currentDeploy.id` → `get-deploy`: state, `published_at`, branch, title, commit | `published_at` | Deploy state isn't `ready` |
| Artifact | `list_artifacts` (own artifacts): version, `updated_at` | `updated_at` | Never |
| Claude project | Claude Code sessions whose title or repo matches, plus project memory | Last session activity | Never |

A scheduled run can't read claude.ai Project chats. Rows that only live there stay current through `/project-checkin` or a manual entry.

## Merge rules

- `lastActivity` = the newest `activityAt`, only if newer than the row's.
- Readings never write `leftOff`, `nextStep`, `decided`, `openDecisions`, `blockers` or `waitingOn`. Those come from check-ins and `STATUS.md` as before.
- Readings never change `state`, and never un-park a row.
- A check-in since lastRun stays authoritative.
- An unapplied entry sets `leftOff` (its text), `nextStep` (if given, unless a check-in or an accepted nudge is newer) and `state` (if given; parked sticks). `lastActivity` = the entry's date if newer.
