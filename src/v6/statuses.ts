// v6's native statuses, as Sprint status (sprint-status.yaml) names them, in the order work moves through them.
import '../protocol'

/** A story's statuses: the board's columns, left to right. */
export const STATUSES: StatusDef[] = [
  { name: 'backlog', category: 'todo' },
  { name: 'ready-for-dev', category: 'todo' },
  { name: 'in-progress', category: 'doing' },
  { name: 'review', category: 'review' },
  { name: 'done', category: 'done' }
]

/** An epic's statuses. */
export const EPIC_STATUSES: StatusDef[] = [
  { name: 'backlog', category: 'todo' },
  { name: 'in-progress', category: 'doing' },
  { name: 'done', category: 'done' }
]

/** Values older v6 projects still hold, read as what they became (sprint_plan.py's LEGACY_STATUS). */
const LEGACY: Record<string, string> = { drafted: 'ready-for-dev', contexted: 'in-progress' }

/** A status as read, lower-cased and with legacy values mapped: `Drafted` reads `ready-for-dev`. */
export const canonicalStatus = (status: string) => {
  const s = status.trim().toLowerCase()
  return Object.hasOwn(LEGACY, s) ? LEGACY[s] : s
}

/**
 * The Sprint statuses a v6.12 spec file's own status agrees with (sync-sprint-status.md): a spec moves ahead of
 * Sprint status, which follows only at some steps.
 */
export const SPEC_AGREES: Record<string, string[]> = {
  draft: ['backlog', 'ready-for-dev'],
  'ready-for-dev': ['backlog', 'ready-for-dev'],
  'in-progress': ['in-progress'],
  'in-review': ['in-progress', 'review'],
  done: ['review', 'done']
}
