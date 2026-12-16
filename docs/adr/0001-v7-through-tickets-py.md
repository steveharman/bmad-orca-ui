# v7 goes through BMAD's tickets.py, with a read-only parser fallback

For BMAD v7 projects the plugin reads the ticket tree and changes status through BMAD's own `tickets.py` script (`uv run … status | next | mark`), not by parsing and editing the TOML and frontmatter itself. The script owns v7's rules: how plans join entries, ids, the blocked fields, plan creation, and refusing old layouts and non-repo stores. Re-implementing them in TypeScript would drift from upstream as v7 changes. It mirrors how Beads UI goes through `bd` rather than reading Beads' database.

## Considered options

- **Own parser only**: no `uv` dependency, but it duplicates BMAD's rules and risks writing files BMAD then rejects.
- **tickets.py only**: correct, but the plugin shows nothing on machines without `uv`.
- **Chosen: tickets.py, with a read-only fallback.** Without `uv` or the script the plugin still shows the tree from its own parser, and disables writing with an explanation.

## Consequences

- There are two v7 read paths, and they must agree on what they show.
- Task ticks are the exception: the script has no verb for them, so the plugin edits the plan's checkboxes directly.
- v6 has no such script, so it is always parsed in the plugin. This asymmetry is deliberate.
