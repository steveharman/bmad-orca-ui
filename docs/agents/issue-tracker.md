# Issue tracker: Beads

Issues and specs for this repo live in Beads (`.beads/`). Use the Go `bd` CLI, or the Rust `br` CLI if this repo is a beads_rust workspace (same verbs; never run both against one workspace). Never use GitHub Issues, Linear, Jira or `.scratch/` markdown for tracking here.

## Conventions

- **Create an issue**: `bd create "<title>" -t <bug|feature|task|epic|chore|decision|spike> -p <0-4> --body-file - --json` with a heredoc for the body. Priority is a number: 0 critical … 4 backlog.
- **Read an issue**: `bd show <id> --json` (includes dependencies, labels and comments).
- **List issues**: `bd list --status open,in_progress --json`, with `--label`, `--parent` and `-t` filters as needed. `bd ready --json` lists unblocked work.
- **Make an issue a child of a parent**: `bd create ... --parent <parent-id>`. A spec or larger effort is an `epic`; its tickets are children.
- **Comment on an issue**: `bd comments add <id> "..."` (or `-f file`).
- **Apply / remove labels**: `bd label add <id> <label>` / `bd label remove <id> <label>`.
- **Claim**: `bd update <id> --claim --json`.
- **Close**: `bd close <id> -r "<reason>" --json`.
- **Blocking**: `bd dep add <blocked-id> <blocker-id>` (the first issue depends on the second). When creating, `--deps blocked-by:<id>`; do not use `blocks:<id>`, which reverses the direction.

## Pull requests as a triage surface

**PRs as a request surface: no.** Beads has no PRs; external PRs are not triaged.

## When a skill says "publish to the issue tracker"

Create a Beads issue as in **Create an issue**. A spec becomes an `epic` (body = the spec); tickets become its children, with blocking edges in dependency order.

## When a skill says "fetch the relevant ticket"

Read it as in **Read an issue**. Ticket references are Beads IDs (e.g. `proj-a1b`).

## Triage labels

Triage roles are Beads labels, applied with `bd label add` / `bd label remove`. Beads' own `open`/`in_progress`/`blocked`/`closed` status stays the source of truth for lifecycle; labels only carry the triage role.

## Wayfinding operations

Used by `/wayfinder`. The **map** is an epic with **child** issues as tickets.

- **Map**: `bd create "<effort>" -t epic -l wayfinder:map --body-file -`, holding the Notes / Decisions-so-far / Fog body. Update it with `bd update <map-id> --body-file -`.
- **Child ticket**: `bd create "<question>" --parent <map-id> -l wayfinder:<research|prototype|grilling|task>`.
- **Blocking**: `bd dep add <child> <blocker>`. A ticket is unblocked when every blocker is closed.
- **Frontier query**: `bd ready --parent <map-id> --unassigned --json`; first in the list wins.
- **Claim**: `bd update <id> --claim --json`, the session's first write.
- **Resolve**: `bd comments add <id> "<answer>"`, then `bd close <id> -r "<one-line gist>"`, then append a context pointer (gist + ID) to the map's Decisions-so-far.
