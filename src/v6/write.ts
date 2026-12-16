// v6 status writes, done the way BMAD's own workflows do them: a story's status goes to Sprint status
// (sprint-status.yaml) and to the story's own file; an epic's to Sprint status. Each file changes on its one status
// line (plus Sprint status's last_updated stamp when the file has one): comments, order and formatting stay.
import { readFile, realpath, writeFile } from 'node:fs/promises'
import { join, relative, isAbsolute } from 'node:path'
import '../protocol'
import { readProject, statusAt } from './project'
import { EPIC_STATUSES, SPEC_AGREES, STORY_STATUSES } from './statuses'
import { readSprintStatus } from './yaml'

const refuse = (error: string): ActResult => ({ ok: false, problem: 'failed', error })

/** The spec status a v6.12 spec file takes when Sprint status moves to a status it does not agree with. */
const TO_SPEC: Record<string, string> = { backlog: 'draft', 'ready-for-dev': 'ready-for-dev', 'in-progress': 'in-progress', review: 'in-review', done: 'done' }

/** True when `path` (which may not exist yet) is inside the workspace once links are followed. */
async function inside(root: string, path: string): Promise<boolean> {
  const base = await realpath(root)
  const real = await realpath(path).catch(() => null)
  if (real === null) return false
  const rel = relative(base, real)
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

/** Lines split on `\n` with each line's `\r` kept apart, so a CRLF file is written back as CRLF. */
const split = (text: string) => text.split('\n')
const edit = (lines: string[], i: number, change: (line: string) => string) => {
  const cr = lines[i].endsWith('\r')
  const line = cr ? lines[i].slice(0, -1) : lines[i]
  lines[i] = change(line) + (cr ? '\r' : '')
}

/** A `key: value` line with its value replaced: indentation, quotes and a trailing comment kept. */
const setYamlValue = (line: string, value: string) => line.replace(/^(\s*[^:#]+:[ \t]*)(["']?)(.*?)\2(\s+#.*)?$/, (_, head, q, _old, tail) => `${head}${q}${value}${q}${tail ?? ''}`)

/** A story file's status line with its value replaced, in the style it was written: `Status: x`, `## Status: x`, `- **Status**: x`, a bare value, frontmatter. */
function setStatusLine(line: string, value: string): string {
  if (/^status:/.test(line)) return setYamlValue(line, value)
  // The first word after any `Status:` label and list or bold marks: the value as read.
  return line.replace(/^(\s*(?:##\s*)?[-*]?\s*(?:\**Status\**\s*:?\**\s*)?\**)([A-Za-z][\w-]*)/i, (_, head) => `${head}${value}`)
}

/** Now as the stamp already in the file is written: ISO, `YYYY-MM-DD HH:MM`, `YYYY-MM-DD`, else v6.12's `MM-DD-YYYY HH:MM`. */
function stamp(old: string, now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  const [y, mo, d, h, mi] = [now.getFullYear(), p(now.getMonth() + 1), p(now.getDate()), p(now.getHours()), p(now.getMinutes())]
  if (/^\d{4}-\d\d-\d\dT/.test(old)) return `${now.toISOString().slice(0, 19)}Z`
  if (/^\d{4}-\d\d-\d\d \d\d:\d\d/.test(old)) return `${y}-${mo}-${d} ${h}:${mi}`
  if (/^\d{4}-\d\d-\d\d$/.test(old)) return `${y}-${mo}-${d}`
  return `${mo}-${d}-${y} ${h}:${mi}`
}

/** Changes a story's or an epic's status. Everything is checked and both files' new text worked out before anything is written. */
export async function setStatus(root: string, action: ItemAction): Promise<ActResult> {
  const value = action.value ?? ''
  const epic = action.action === 'epic-status'
  const allowed = (epic ? EPIC_STATUSES : STORY_STATUSES).map((s) => s.name)
  if (!allowed.includes(value)) return refuse(`“${value}” is not a v6 ${epic ? 'epic' : 'story'} status.`)

  const { items, files, folders } = await readProject(root)
  const item = items.find((b) => b.id === action.id)
  if (!item) return { ok: false, problem: 'not-found' }
  if (item.kind !== (epic ? 'epic' : 'story')) return refuse(epic ? 'Not an epic.' : 'Not a story.')

  // Sprint status: the status line of this key, and for a story moving to in-progress its epic's line too.
  const sprintPath = join(root, folders.implementation, 'sprint-status.yaml')
  const sprintText = await readFile(sprintPath, 'utf8').catch(() => null)
  const sprint = sprintText === null ? null : readSprintStatus(sprintText)
  const num = (key: string) => /^epic-(\d+)$/.exec(key)?.[1]
  const entryOf = (id: string) => sprint?.development.find((e) => e.key === id || (num(id) !== undefined && num(e.key) !== undefined && Number(num(e.key)) === Number(num(id))))
  const entry = entryOf(item.id)

  const file = epic ? undefined : files.get(item.id)
  if (!entry && !file) return refuse(epic ? `${item.id} is not in Sprint status: run sprint-planning first.` : `${item.id} has no line in Sprint status and no story file yet: run sprint-planning first.`)

  const writes: { path: string; before: string; after: string }[] = []
  if (entry) {
    if (!(await inside(root, sprintPath))) return refuse('Sprint status is outside the workspace.')
    const lines = split(sprintText!)
    edit(lines, entry.line - 1, (l) => setYamlValue(l, value))
    // As bmad-build's sync-sprint-status does: a story starting moves its epic out of backlog.
    const parent = !epic && value === 'in-progress' && item.epic ? entryOf(item.epic) : undefined
    if (parent && parent.value.toLowerCase() === 'backlog') edit(lines, parent.line - 1, (l) => setYamlValue(l, 'in-progress'))
    const updated = sprint!.top.get('last_updated')
    if (updated) edit(lines, updated.line - 1, (l) => setYamlValue(l, stamp(updated.value)))
    writes.push({ path: sprintPath, before: sprintText!, after: lines.join('\n') })
  }

  if (file) {
    const path = join(root, file.file)
    if (!(await inside(root, path))) return refuse(`${file.file} is outside the workspace.`)
    const before = await readFile(path, 'utf8')
    const at = statusAt(before)
    if (at) {
      const own = at.value.toLowerCase()
      const next = file.spec ? ((SPEC_AGREES[own] ?? []).includes(value) ? own : TO_SPEC[value]) : value
      if (next !== own) {
        const lines = split(before)
        edit(lines, at.line, (l) => setStatusLine(l, next))
        writes.push({ path, before, after: lines.join('\n') })
      }
    }
  }

  // Sprint status first, the story file next; if the second write fails, the first is put back.
  const done: typeof writes = []
  try {
    for (const w of writes) {
      if (w.after === w.before) continue
      await writeFile(w.path, w.after)
      done.push(w)
    }
  } catch (err) {
    for (const w of done.reverse()) await writeFile(w.path, w.before).catch(() => {})
    throw err
  }
  return { ok: true }
}
