// The v7 backend: the ticket tree as BMAD's tickets.py reports it (ADR 0001).
// tickets.py `status` gives the stories (with type, status, assignee, risk, blocked reason) and the epics' statuses;
// only the epics' titles come from the initiative's tickets.toml, since the script leaves them out.
import { access, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { Backend } from '../backend'
import { outputFolder } from '../detect'
import '../protocol'
import { epicDetail, storyDetail } from './detail'
import { ScriptError, tickets } from './tickets'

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

/** One row of `tickets.py status`, the fields read here. */
type Row = {
  ref: string
  epic: string
  type: string
  title: string
  status: string
  assignee?: string
  risk?: string
  blocked_reason?: string
}

type EpicRow = { slug: string; id: number | string; folder: string | null; status?: string }

/** What `tickets.py status [dir]` answers, the parts read here. `backlog` only comes when no dir is given. */
type Status = { folder: string; tickets: Row[]; epics?: EpicRow[]; backlog?: { tickets: Row[] } }

/** A TOML basic or literal string value, unquoted; anything else as written. */
function unquote(value: string): string {
  const v = value.trim()
  if (v.startsWith('"')) {
    try {
      return JSON.parse(v.replace(/\s+#.*$/, '')) as string
    } catch {
      return v.slice(1, v.lastIndexOf('"'))
    }
  }
  if (v.startsWith("'")) return v.slice(1, v.indexOf("'", 1))
  return v.replace(/\s+#.*$/, '')
}

/** Each `[[epic]]` table's title by its slug, from an initiative's tickets.toml. */
function epicTitles(toml: string): Map<string, string> {
  const titles = new Map<string, string>()
  for (const table of toml.split(/^\s*\[\[epic\]\]\s*$/m).slice(1)) {
    const body = table.split(/^\s*\[/m)[0]
    const key = (k: string) => {
      const m = new RegExp(`^\\s*${k}\\s*=\\s*(.+)$`, 'm').exec(body)
      return m ? unquote(m[1]) : undefined
    }
    const slug = key('slug')
    if (slug) titles.set(slug, key('title') ?? slug)
  }
  return titles
}

const exists = (file: string) => access(file).then(() => true, () => false)

/** A story row as the list's Item: its ref is its id, and it names its epic only when that is one of the epics listed. */
function story(row: Row, epics: Set<string>): Item {
  return {
    id: row.ref,
    kind: 'story',
    title: row.title,
    status: row.status || 'planned',
    ...(epics.has(row.epic) ? { epic: row.epic } : {}),
    type: row.type,
    ...(row.assignee ? { assignee: row.assignee } : {})
  }
}

/**
 * The tree of one initiative: `initiative` is a folder name tickets.py understands; none means BMAD's active
 * initiative, plus the Backlog items (which tickets.py adds only then).
 */
export async function readTree(root: string, initiative?: string) {
  const answer = await tickets<Status>(root, ['status', ...(initiative ? [initiative] : [])])
  const container = join(resolve(root, await outputFolder(root)), answer.folder, 'tickets')
  const titles = epicTitles(await readFile(join(container, 'tickets.toml'), 'utf8').catch(() => ''))
  const epics: Item[] = await Promise.all(
    (answer.epics ?? []).map(async (e) => {
      const id = e.folder ?? e.slug
      const retro = e.folder && (await exists(join(container, e.folder, `${e.folder}-retrospective.md`)))
      return { id, kind: 'epic' as const, title: titles.get(e.slug) ?? e.slug, status: e.status || 'planned', ...(retro ? { retrospective: 'done' } : {}) }
    })
  )
  const ids = new Set(epics.map((e) => e.id))
  const rows = [...answer.tickets, ...(answer.backlog?.tickets ?? [])]
  return { container, epics, rows, items: [...epics, ...rows.map((r) => story(r, ids))] }
}

/** What `tickets.py next [dir]` answers, the part Ready reads. `backlog` only comes when no dir is given. */
type Next = { ready_to_start?: { ref: string }[]; backlog?: { ready_to_start?: { ref: string }[] } }

/**
 * What Ready lists: the refs tickets.py `next` puts in its "ready to start" group (not started, prerequisites done
 * or in review, in build order), then the Backlog's. `ready_to_refine` is left out: BMAD refines those first.
 */
export async function readyOf(root: string, initiative?: string): Promise<string[]> {
  const answer = await tickets<Next>(root, ['next', ...(initiative ? [initiative] : [])])
  return [...(answer.ready_to_start ?? []), ...(answer.backlog?.ready_to_start ?? [])].map((r) => r.ref)
}

export const v7: Backend = {
  version: 'v7',

  async list(root) {
    // An external store refuses next but not status: the list still shows, and Ready says why it is empty.
    const [{ items }, next] = await Promise.all([
      readTree(root),
      readyOf(root).then(
        (ready) => ({ ready }),
        (err: unknown) => {
          if (err instanceof ScriptError && err.problem === 'refused') return { ready: [], readyError: err.message }
          throw err
        }
      )
    ])
    return { items, ...next, statuses: STATUSES, epicStatuses: EPIC_STATUSES }
  },

  async show(root, id) {
    const { container, items, rows } = await readTree(root)
    const item = items.find((b) => b.id === id)
    if (!item) return null
    if (item.kind === 'epic') return { ...item, ...(await epicDetail(root, container, item.id)) }
    const row = rows.find((r) => r.ref === id)
    return {
      ...item,
      ...(row?.risk ? { risk: row.risk } : {}),
      ...(row?.blocked_reason ? { blockedReason: row.blocked_reason } : {}),
      ...(await storyDetail(root, id))
    }
  },

  async act() {
    return { ok: false, problem: 'failed', error: 'Changing v7 statuses is not available yet.' }
  }
}
