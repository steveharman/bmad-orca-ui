// v7's native statuses, in the order work moves through them: a story's (its Plan's) and an epic's (its container's).
import '../protocol'

/**
 * v7's story statuses in board order, each with its category. `planned` is the plugin's name for a story with no
 * Plan yet (the script's empty status); the rest are the Plan statuses tickets.py knows.
 */
export const STATUSES: StatusDef[] = [
  { name: 'planned', category: 'todo' },
  { name: 'draft', category: 'todo' },
  { name: 'ready-for-dev', category: 'todo' },
  { name: 'in-progress', category: 'doing' },
  { name: 'in-review', category: 'review' },
  { name: 'built', category: 'review' },
  { name: 'done', category: 'done' },
  { name: 'blocked', category: 'blocked' },
  { name: 'dropped', category: 'dropped' }
]

/** An epic's (container's) statuses: v7 allows in-progress, done and dropped; `planned` is an epic with no status line yet. */
export const EPIC_STATUSES: StatusDef[] = [
  { name: 'planned', category: 'todo' },
  { name: 'in-progress', category: 'doing' },
  { name: 'done', category: 'done' },
  { name: 'dropped', category: 'dropped' }
]
