# BMAD Orca UI

## Product

An Orca side panel and full-screen view for the **Epics** and **Stories** of the focused workspace's BMAD Method project, read from the project's own files (BMAD v6 or v7). It shows what is in progress, what BMAD would pick up next, epics and their progress, and lets the person change a story's or an epic's status and tick its Tasks without leaving Orca. Everything else is read-only.

It is a copy of Beads UI (by Maxime Chabert) with the data source swapped: the look, the layouts and the keyboard are Beads UI's. See `docs/bmad-ui-design.md` for the decisions and `GLOSSARY.md` for the words.

## Users and jobs

One developer planning and building with the BMAD Method in Orca, with coding agents. They open the panel to:

- see where the sprint stands, and what comes next;
- follow what agents are doing as they edit BMAD's files;
- move a story along, or mark an epic done;
- read a story, its acceptance criteria and its Plan while coding.
