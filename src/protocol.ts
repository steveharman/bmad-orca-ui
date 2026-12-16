// The panel <-> worker contract, declared once: the panel (panel/*.ts) and src/worker.ts both read it.
// The words are BMAD's, as GLOSSARY.md defines them: an Item is a Story or an Epic.
export {}

declare global {
  /** The BMAD Method layout a workspace uses. */
  type BmadVersion = 'v6' | 'v7'

  /** The per-workspace Version override: Auto lets detection decide. */
  type VersionChoice = 'auto' | 'v6' | 'v7'

  /**
   * How a status behaves. Each backend declares its version's native statuses in order, each with one of these:
   * side panel groups use the categories, board columns and status menus use the native statuses.
   */
  type StatusCategory = 'todo' | 'doing' | 'review' | 'done' | 'blocked' | 'dropped'

  /** One native status of the workspace's BMAD version, and its category. */
  type StatusDef = { name: string; category: StatusCategory }

  /** One row of the list: a Story (or v7 spike, bug) or an Epic. */
  interface Item {
    id: string
    kind: 'story' | 'epic'
    title: string
    /** A native status of the version, one of the list answer's `statuses` (`epicStatuses` for an epic). */
    status: string
    /** The id of the Epic a story belongs to; none for a Backlog item. */
    epic?: string
    /** v7's story type: story, spike or bug. */
    type?: string
    assignee?: string
    /** v6: the story file's own status disagrees with Sprint status (which wins). */
    outOfSync?: boolean
    /** An epic's Retrospective state: v6's Sprint status value (optional, done), v7's done; `none` when there is none. */
    retrospective?: string
    /** When its file last changed, ISO; the panel shows the latest moved first. */
    updated_at?: string
  }

  /** A checkbox line of a story or a Plan: a Task, or a Subtask under one. */
  interface TaskLine {
    /** The file it sits in, relative to the workspace. */
    file: string
    /** 1-based line number in that file. */
    line: number
    /** The line as read, so a tick on a file that changed since is refused rather than hitting the wrong line. */
    text: string
    done: boolean
    /** 0 for a Task, 1 and more for its Subtasks. */
    depth: number
  }

  /** One Item in full: its properties, then the markdown it is read from. */
  interface ItemDetail extends Item {
    /** The story or epic file, relative to the workspace; none while a story has no file yet. */
    file?: string
    /** That file's markdown, rendered by the panel: the whole file, or (a v6 epic in epics.md) the part from `bodyLine` on. */
    body?: string
    /** The line of `file` that `body` starts on, 1-based; absent means 1. Body line k is file line `bodyLine + k - 1`. */
    bodyLine?: number
    /** v6, when out of sync: the status the story file gives itself (Sprint status's is `status`). */
    fileStatus?: string
    /** v7: the Plan's sections, after the story; `line` is the 1-based line of `file` the section's body starts on (body line k = file line `line + k`). */
    plan?: { file: string; sections: { title: string; body: string; line?: number }[] }
    tasks?: TaskLine[]
    /** v7 */
    risk?: string
    /** v7 */
    blockedReason?: string
    /** v6: an epic's open retrospective action items. */
    retroActions?: { text: string; status: string }[]
  }

  /** A v7 Initiative, for the Initiative picker. */
  type Initiative = { id: string; title: string; active: boolean }

  /** Why the worker has nothing to show, or did not write; `error` keeps the details. */
  type BmadProblem = 'no-workspace' | 'no-project' | 'not-found' | 'read-only' | 'refused' | 'failed'

  /**
   * The only writes there are: a story's status, an epic's status, a tick.
   * `value`: the new native status. `tick`: the checkbox line as last read, and whether it becomes done.
   */
  type ItemAction = {
    id: string
    action: 'status' | 'epic-status' | 'tick'
    value?: string
    tick?: { file: string; line: number; text: string; done: boolean }
  }

  /** What a write answers: ok, or why not. */
  type ActResult = { ok: boolean; problem?: BmadProblem; error?: string }

  /** What a backend reads for the list; the worker adds the workspace, the version and the revision. */
  type ListData = {
    items: Item[]
    /** The ids the Ready tab lists, in order. */
    ready: string[]
    /** Why Ready could not be read while the rest was (v7: tickets.py refusing next, e.g. for an external store), in the script's words. */
    readyError?: string
    /** Story statuses in order: the board's columns, the status menu. */
    statuses: StatusDef[]
    epicStatuses: StatusDef[]
    /** v7 only. */
    initiatives?: Initiative[]
    /** Each epic's progress, when the backend counts more than the loaded stories. */
    epics?: Record<string, { done: number; total: number }>
    /** Set when writes are off, saying why (v7 without uv or the ticket script). */
    readOnly?: string
  }
}

declare module 'orca' {
  interface PluginPanelEvents {
    /** Files of the focused workspace's BMAD project changed on disk (debounced): reload. */
    'bmad.changed': { workspace: string }
  }
  interface PluginRequests {
    /** Every Item of the focused workspace, and what Ready lists, or why there are none. */
    'bmad.list': {
      /** `since`: the revision the panel holds; an unchanged list then comes back as `unchanged`, without its items. */
      input: { since?: string }
      output: Partial<ListData> & {
        workspace: string | null
        items: Item[]
        ready: string[]
        /** The BMAD version read, after the Version override. */
        bmad?: BmadVersion
        revision?: string
        unchanged?: boolean
        /** The git repository the workspace belongs to, shared by its worktrees: what per-project preferences key on. */
        project?: string
        problem?: BmadProblem
        error?: string
      }
    }
    /** The focused workspace's folder and BMAD version, without reading the project: on a switch, the panel shows what it kept at once. */
    'bmad.workspace': {
      output: { workspace: string | null; bmad: BmadVersion | null; choice: VersionChoice; readOnly?: string; problem?: BmadProblem }
    }
    /** One Item in full. */
    'bmad.show': { input: { id: string }; output: { item: ItemDetail | null; problem?: BmadProblem; error?: string } }
    /** Open in editor: opens the item's file (`ItemDetail.file`) in Orca; `not-found` when it has none yet. */
    'bmad.open': { input: { id: string }; output: ActResult }
    /** Changes a story's or an epic's status, or ticks a Task. */
    'bmad.act': { input: ItemAction; output: ActResult }
    /** Opens the full-screen view in the middle of Orca: the board editor on the workspace's `.bmad-board` file. */
    'bmad.board': { output: ActResult }
  }
}
