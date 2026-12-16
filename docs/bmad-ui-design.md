# BMAD UI — design decisions

Outcome of the grilling session on 2026-12-16. Input for `to-spec`. Terms are defined in `GLOSSARY.md`.

## Goal

"Beads Orca UI for BMAD": an Orca plugin that looks and behaves like Beads UI, but shows and moves along the **Epics**, **Stories** and **Tasks** of a BMAD Method project, read from the project's own files. It must support both BMAD **v6** and **v7**, which store work very differently.

## Starting point

- Copy the code from `/Volumes/External/steveharman/beads-orca-ui-combined` (branch `combined`: upstream 2.2.0 plus the user's unmerged Hide done, Label filter and follow-focused-workspace-by-id work) into `/Volumes/External/steveharman/orca-bmad-plugin`, and `git init` it as a fresh repo. Credit the original in the first commit and the README.
- Keep Beads UI's look, layout, keyboard shortcuts, English and French text, side panel and full-screen view (List, Board, Epics layouts), per-workspace caching and storage approach.
- Architecture stays the same: a trusted Node worker does all file and process work; the panel talks to it only through `orca.plugin.request` handlers (`bmad.*`, replacing `beads.*`).

## Identity

- Name **BMAD UI**, id `bmad-orca-ui`, side panel titled **BMAD**.
- The full-screen view opens through a `.bmad-board` file (in place of `.beads-board`), created at the workspace root and git-excluded the same way.
- Must install and run side by side with Beads UI.

## Choosing the BMAD version

- **Detected per workspace** from its files:
  - v6: `_bmad/_config/manifest.yaml` (`installation.version` 6.x), `sprint-status.yaml`, `epics.md`, `_bmad/bmm/config.yaml`.
  - v7: `initiative-*/tickets/tickets.toml` under the output folder, `_bmad/config.toml` with no bmm keys, the `tickets.py` script, `bmod.toml` with `version = "7.x"`.
  - v7's own migration treats `epics.md` or `sprint-status.yaml` as v6; if both versions' markers are present, v7 wins in Auto.
- **Version override**: a per-workspace setting **Auto / v6 / v7** in the panel's menu, stored in the plugin's per-workspace preferences. Auto means detection decides.

## Reading and writing

### Write scope (both versions)

Only:
- change **Story** status (status menu, board drag);
- change **Epic** status;
- tick and untick **Tasks** and **Subtasks**.

Not in scope: creating, editing text, deleting, reordering, comments, links/dependencies, priority, assignment, launching agents, Memory, Dolt sync. Those Beads UI features are removed.

### v6

The plugin parses the files itself (no CLI exists for v6).
- Folders come from BMAD's config (`_bmad/bmm/config.yaml` keys `planning_artifacts`, `implementation_artifacts`, `output_folder`; v6.12 also `_bmad/config.toml`), falling back to the defaults `_bmad-output/planning-artifacts` and `_bmad-output/implementation-artifacts`.
- **Epics and story titles** come from `{planning_artifacts}/epics.md` (`## Epic N: Title`, `### Story N.M: Title`); sharded forms (`epic-*.md`, `epics/` folder) are accepted.
- **Sprint status** (`{implementation_artifacts}/sprint-status.yaml`, key `development_status`) is the truth for status.
  - Epics `epic-N`: backlog | in-progress | done.
  - Stories `N-M-slug`: backlog | ready-for-dev | in-progress | review | done. Legacy `drafted` reads as ready-for-dev and `contexted` as in-progress.
  - Retrospectives `epic-N-retrospective`: optional | done; plus `action_items` (open | in-progress | done).
- **Story files**: `{implementation_artifacts}/{N-M-slug}.md` with a `Status:` line (classic), or v6.12 `spec-N-M-slug.md` with `status:` in frontmatter (draft | ready-for-dev | in-progress | in-review | done). Both shapes are supported. A story listed in sprint status with no file yet is still shown, using its title from `epics.md`.
- When a story file's status disagrees with Sprint status, Sprint status wins and the story is marked **Out of sync**.
- A status change writes **both** Sprint status and the story file (as BMAD's own create-story / dev-story / code-review do), and updates `last_updated`.
- Task ticks edit the `- [ ]` / `- [x]` lines under the story's Tasks section.

### v7

Go through BMAD's own script, `tickets.py` (run with `uv run`), the v7 equivalent of Beads UI's `bd` CLI. See ADR 0001.
- Reads: `tickets.py status` (JSON of the whole tree) and `next` for Ready.
- Status writes: `tickets.py mark` (it writes only the **Plan**, and creates the plan if missing).
- Task ticks: edited directly in the plan's `## Tasks & Acceptance` checkboxes (the script has no verb for this).
- Epic/initiative status (`in-progress | done | dropped`): edited in the container file's frontmatter.
- **Fallback**: if `uv` or the script is missing, the plugin parses the files itself, **read-only**, and the panel says why writing is unavailable.
- The script refuses the older "7 preview" layout and non-repo stores (GitHub, Jira, etc. via `ticketing-store-config.toml`); show its message in the panel.
- Layout reminder: `_bmad-output/initiative-<slug>/tickets/tickets.toml` → `tickets/epic-<slug>/epic-<slug>.md`, `tickets/tickets.toml` (`[[entry]]` id, type story|spike|bug, title, after…), `tickets/story-<slug>.md` (no status), `tickets/story-<slug>-plan.md` (owns status). Standalone items in `_bmad-output/backlog/`.

## Views

### Statuses

Native per version: each version's real statuses are the board columns and the status-menu choices.
- v6 stories: backlog, ready-for-dev, in-progress, review, done.
- v7 stories: planned (no plan yet), draft, ready-for-dev, in-progress, in-review, built, done, blocked, dropped.
- The side panel groups them into categories like Beads UI does: To do, In progress, Review, Done. v7 `blocked` and `dropped` get their own groups.

### Initiatives (v7)

- The **Initiative picker** sits in the tab row (like the Label filter did) and offers each initiative or All.
- It defaults to BMAD's active initiative (`active_initiative` in `_bmad/custom/config.user.toml`), which is marked in the picker.
- It is view-only: stored in the plugin's per-workspace preferences and never written to BMAD's config.
- **Backlog items** appear under *No epic*.

### Side panel tabs

- **All**: grouped by status category, as in Beads UI.
- **Ready**: the work BMAD would pick up next.
  - v7: `tickets.py next`, i.e. not started, with every `after` prerequisite done or in review, in build order.
  - v6: stories in ready-for-dev, then the first backlog story of the earliest unfinished epic, in sprint-status order.
- **Epics**: with progress bars.

### Filters

- **Epic filter** replaces the Label filter. It is the same multi-select chip, with a *No epic* choice for **Backlog items**, and it absorbs the full-screen view's separate epic chip.
- **Hide done** is kept, in both surfaces, with the same shared preference.
- Status filter chips stay in the full-screen view. Priority and assignee chips are removed. The v7 assignee is shown, not filtered.

### Story detail

- **Properties header**: status menu, epic, type (v7), assignee, risk and blocked reason (v7), and the Out of sync marker (v6).
- **Body**: the story file rendered as markdown, with Task and Subtask checkboxes clickable. For v7, the plan's sections follow.
- An **Open in editor** button opens the `.md` in Orca.

### Epic detail and retrospectives

- A **Retrospective** is a property of its epic: a badge on the epic row and a line in the epic's detail. For v6, open action items are listed there. Retrospectives are never their own row or card.

### Refresh

- Reload when BMAD's files change on disk: the worker watches the output folder and `_bmad/`.
- Also keep Beads UI's existing triggers: workspace change, window focus, the `r` key.

## Removed from Beads UI

Memory view, Dolt sync and push counts, agent and worktree launch, create/edit/delete forms, comments, links, priority, assignee editing, the Label filter, and the `bd` / `dolt` integration.

## Open for the spec

- Exact install location of `tickets.py` in a v7 project: the research found it at `skills/method/bmod-method/scripts/tickets.py` in source, and inferred `_bmad/method/scripts/tickets.py` or the agent skills folder when installed. Locate it at runtime.
- Test approach (Beads UI uses `orca plugin test`, with the model, worker and optimistic tests). Fixture projects for v6.0, v6.12 and v7.
