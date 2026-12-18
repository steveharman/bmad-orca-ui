<h1 align="center">BMAD Orca UI</h1>

<p align="center">Your <a href="https://github.com/bmad-code-org/BMAD-METHOD">BMAD Method</a> epics and stories beside your agents in <a href="https://www.onorca.dev">Orca</a>, and full screen in its middle: see where the sprint stands and move stories along, for BMAD v6 and v7 projects.</p>

<p align="center"><sub>A community plugin. Not affiliated with or endorsed by the BMAD Method project or by Orca.</sub></p>

## Install

You need [Orca](https://www.onorca.dev) 1.4.248 or later. For v7 projects, changes go through BMAD's own ticket script, which needs [uv](https://docs.astral.sh/uv/); without uv, v7 projects are shown read-only.

```bash
orca plugin install steveharman/bmad-orca-ui
```

Orca lists the access the plugin asks for (see [Access it asks for](#access-it-asks-for)) and prints a command ending in `--approve <fingerprint>`. Run that command to approve and install.

Then open the **BMAD** panel from Orca's right sidebar, or run:

```bash
orca plugin open steveharman.bmad-orca-ui
```

It follows the focused workspace. In a workspace with no BMAD project it says so.

To update to the latest version, or to remove it:

```bash
orca plugin update steveharman.bmad-orca-ui
orca plugin uninstall steveharman.bmad-orca-ui
```

## Credit

BMAD Orca UI is a copy of **[Beads UI](https://github.com/maximechbt/beads-orca-ui)** by **Maxime Chabert** ([@maximechbt](https://github.com/maximechbt)), MIT licensed, taken from version 2.2.0 plus the Hide done, Label filter and follow-focused-workspace changes. Its look, its layouts, its keyboard and most of its panel code are Beads UI's; what changed is where the data comes from. The original licence is kept in [LICENSE](LICENSE).

## What it shows

BMAD Orca UI finds the BMAD project in the focused workspace and tells v6 from v7 by its files; the version badge in the header names the version in use and lets you choose another for this workspace. It follows the workspace you focus, and reloads by itself when BMAD's files change.

- **All**: the stories grouped by status category (To do, In progress, Review, Done, and v7's Blocked and Dropped).
- **Ready**: what BMAD would pick up next: for v6, the stories ready for dev, then the next backlog story of the earliest unfinished epic; for v7, what its ticket script's `next` says is ready to start.
- **Epics**: each epic with its progress bar, its retrospective and its stories, then the stories with no epic. Filter by epic, search, and hide what is done.
- **Detail**: a story's text and Tasks (v6) or its Plan's sections and Tasks (v7), its risk and blocked reason (v7); an epic's text, whether its retrospective exists, and its open retrospective action items (v6). **Open in editor** opens the item's file, and its Plan, in Orca.
- **Initiative** (v7): pick which initiative to show, BMAD's active one by default, or All. BMAD's own configuration is never changed.
- **Full screen**: the **expand** button opens BMAD Orca UI in the middle of Orca, with List, Board and Epics layouts. The board has one column per status of your BMAD version; drag a card to change its status, drag a column to reorder.

Orca shows a plugin in its middle only as the editor of a file, so the plugin opens an empty `.bmad-board` file at the workspace root and keeps it out of git through `.git/info/exclude`, which is never committed.

What it changes: a story's status, an epic's status, and the ticks of a story's Tasks and Subtasks (in v7, its Plan's Tasks). v6 files are edited in place. In v7, a story's status goes through BMAD's own ticket script, run with [uv](https://docs.astral.sh/uv/), and the epic status and Task ticks are edited in place. Without uv or the script, a v7 project is still shown, read-only, and the panel says why. Everything else is read-only.

The design is in [docs/bmad-ui-design.md](docs/bmad-ui-design.md), the words in [GLOSSARY.md](GLOSSARY.md).

Keys: `/` searches, `j` and `k` move through the list, Enter opens, Esc goes back, `r` reloads.

## Access it asks for

- **A worker** (`trusted-worker`): a Node process that reads and writes the BMAD project's files in the workspace folder, watches them for changes, and runs BMAD v7's ticket script.
- **Read the focused workspace** (`workspace:read`), to know which folder to read.
- **Open files in Orca** (`workspace:write`): the `.bmad-board` file for the full-screen view, and an item's files for Open in editor.
- **Its own storage** (`storage:own`), to keep each workspace's last list, open view and preferences, so the panel opens on them at once.

## Develop

```sh
orca plugin types .       # write the Orca typings into .orca/types (git-ignored)
orca plugin test .        # tests: model, optimistic writes, the worker on v6 and v7 fixtures (v7 ones need uv)
orca plugin check .       # validate the manifest and the board editor
orca plugin dev load .    # load this folder into Orca (asks for approval)
```

The panel is an HTML page, `panel/index.html`, drawn with [Preact](https://preactjs.com) components written as [htm](https://github.com/developit/htm) tagged templates, so it runs with no build step (`panel/vendor/preact.js`, copied unchanged from htm 3.1.1). The full-screen view is the same page as `panel/board.html`.

- `src/protocol.ts` is the panel-to-worker contract: the `bmad.*` requests and the BMAD domain types.
- `src/worker.ts` answers the requests; `src/backend.ts` is where a BMAD version's reader and writer plug in.
- `src/model.ts` is what the panel computes from the answers, `src/optimistic.ts` what a write shows before it is confirmed, `src/i18n.ts` its words in English and French.
- `panel/app.ts` wires the keyboard and Orca's events; `panel/state.ts` holds the state; `panel/data.ts` talks to the worker (`panel/bridge.ts`); `panel/render.ts` and `panel/views/` draw it.

## License

MIT, see [LICENSE](LICENSE). Beads UI is © 2026 Maxime Chabert.
