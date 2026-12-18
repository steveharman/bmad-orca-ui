# BMAD Orca UI

An Orca side panel and full-screen view for seeing and moving along the epics, stories and tasks a BMAD Method project keeps in its own files. It is a sibling of Beads UI, reading BMAD's files instead of a Beads database.

## Language

### Versions

**BMAD version**:
Which file layout a workspace's BMAD project uses: **v6** or **v7**. Detected from the files, unless the person sets it for that workspace.
_Avoid_: mode, format, flavour

**v6**:
The layout with one epics list, a **Sprint status** file, and one file per **Story**.

**v7**:
The layout with **Initiative** and **Epic** folders, ticket lists per folder, and a **Plan** per **Story** holding its status.

**Version override**:
The person's per-workspace choice of **BMAD version**, used instead of detection. Auto means detection decides.

### Work items

**Epic**:
A group of **Stories** delivering one outcome. In **v6** it is numbered; in **v7** it has a slug and its own folder.

**Story**:
One deliverable unit of work inside an **Epic**, with acceptance criteria and **Tasks**.
_Avoid_: issue, bead, ticket (as the general term)

**Task**:
A checkbox line in a **Story**'s tasks section; a **Subtask** is a checkbox nested under a **Task**. Ticking one is the only way the plugin changes a story's body.
_Avoid_: step, todo

**Initiative** (v7 only):
The container above **Epics** in v7, with its own folder and ticket list.

**Backlog item** (v7 only):
A **Story**, bug or spike kept outside any **Epic**, in the project's backlog. Shown under *No epic*.

**Retrospective**:
The look back held when an **Epic** ends. Shown as a property of its **Epic**, never as an item of its own.

### Views

**Ready**:
The work BMAD itself would pick up next: in **v7** the not-started stories whose prerequisites are done or in review, in build order; in **v6** the stories ready for dev, then the next backlog story of the earliest unfinished **Epic**.
_Avoid_: next, available

**Epic filter**:
Narrows what is shown to the **Stories** of the chosen **Epics**. *No epic* keeps **Backlog items**. Choosing none shows everything.

**Initiative picker** (v7 only):
The person's choice of which **Initiative** (or all) to look at. It never changes which initiative BMAD treats as active.

**Hide done**:
The person's choice to keep done **Stories** and **Epics** out of what they're looking at.

### Status

**Sprint status** (v6 only):
The project's tracker file mapping every **Epic**, **Story** and retrospective to a status. In v6 it is the truth when it and a story file disagree.

**Plan** (v7 only):
The companion file of a **Story** that holds its status and implementation detail. A story with no Plan yet is *planned*.

**Out of sync** (v6 only):
A **Story** whose own status line differs from its entry in **Sprint status**.
