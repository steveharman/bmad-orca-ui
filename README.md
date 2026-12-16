<h1 align="center">BMAD UI</h1>

<p align="center">Your <a href="https://github.com/bmad-code-org/BMAD-METHOD">BMAD Method</a> epics and stories beside your agents in <a href="https://www.onorca.dev">Orca</a>, and full screen in its middle: see where the sprint stands and move stories along, for BMAD v6 and v7 projects.</p>

<p align="center"><sub>A community plugin. Not affiliated with or endorsed by the BMAD Method project or by Orca.</sub></p>

## Credit

BMAD UI is a copy of **[Beads UI](https://github.com/maximechbt/beads-orca-ui)** by **Maxime Chabert** ([@maximechbt](https://github.com/maximechbt)), MIT licensed, taken from version 2.2.0 plus the Hide done, Label filter and follow-focused-workspace changes. Its look, its layouts, its keyboard and most of its panel code are Beads UI's; what changed is where the data comes from. The original licence is kept in [LICENSE](LICENSE).

## Status

Work in progress. The plugin installs and runs beside Beads UI, but no BMAD version is read yet: every workspace shows **No BMAD project** until version detection and the v6 and v7 readers land. The design is in [docs/bmad-ui-design.md](docs/bmad-ui-design.md), the words in [GLOSSARY.md](GLOSSARY.md).

## What it will show

- **All**: the stories grouped by status category (To do, In progress, Review, Done, and v7's Blocked and Dropped).
- **Ready**: what BMAD would pick up next.
- **Epics**: each epic with its progress bar and its stories, then the stories with no epic.
- **Full screen**: the **expand** button opens BMAD UI in the middle of Orca, with List, Board and Epics layouts. The board has one column per status of your BMAD version; drag a card to change its status, drag a column to reorder.

Orca shows a plugin in its middle only as the editor of a file, so the plugin opens an empty `.bmad-board` file at the workspace root and keeps it out of git through `.git/info/exclude`, which is never committed.

What it changes: a story's status, an epic's status, and the ticks of a story's Tasks and Subtasks. Everything else is read-only.

Keys: `/` searches, `j` and `k` move through the list, Enter opens, Esc goes back, `r` reloads.

## Access it asks for

- **A worker** (`trusted-worker`): a Node process that reads and writes the BMAD project's files in the workspace folder.
- **Read the focused workspace** (`workspace:read`), to know which folder to read.
- **Open files in Orca** (`workspace:write`), for the full-screen view: it opens the `.bmad-board` file in Orca's middle.
- **Its own storage** (`storage:own`), to keep each workspace's last list, open view and preferences, so the panel opens on them at once.

## Develop

```sh
orca plugin types .       # write the Orca typings into .orca/types (git-ignored)
orca plugin test .        # unit tests: model, optimistic writes, worker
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
