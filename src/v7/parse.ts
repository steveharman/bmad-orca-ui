// The read-only fallback of ADR 0001: v7's ticket tree read by the plugin itself, for when uv or tickets.py is missing.
// It answers `status`, `next` and `find` in the shape the script does (the parts the backend reads), following the
// script's rules (tickets.py v7.2.1: load_folder, join_plans, load_tree, classify, row_ref, resolve_ticket, plan_path),
// so the panel shows the same stories, statuses and order either way. It never writes. Where the script would refuse
// a broken tree, this reads what it can.
import { readdir, readFile, stat } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { outputFolder, valueOf } from '../detect'
import { configured } from './initiatives'

// ---------------------------------------------------------------- TOML (the subset tickets.toml and configs use)

type Toml = string | number | boolean | Toml[] | { [key: string]: Toml }
type Table = Record<string, Toml>

/** A TOML document: `[table]`, `[[array of tables]]`, bare/quoted keys, strings, numbers, booleans, arrays, inline tables. */
export function toml(text: string): Table {
  const doc: Table = {}
  let at: Table = doc
  let i = 0
  const s = text.replace(/^\uFEFF/, '')
  const fail = (what: string): never => {
    throw new Error(`TOML: ${what} at ${s.slice(0, i).split('\n').length}`)
  }
  const blank = () => {
    for (;;) {
      while (i < s.length && ' \t\r\n'.includes(s[i])) i++
      if (s[i] !== '#') return
      while (i < s.length && s[i] !== '\n') i++
    }
  }
  const inline = () => {
    while (s[i] === ' ' || s[i] === '\t') i++
  }
  const basic = (): string => {
    let out = ''
    i++
    while (i < s.length && s[i] !== '"') {
      if (s[i] === '\n') fail('unclosed string')
      if (s[i] === '\\') {
        const c = s[++i]
        const esc: Record<string, string> = { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\', b: '\b', f: '\f' }
        if (c in esc) out += esc[c]
        else if (c === 'u' || c === 'U') {
          const n = c === 'u' ? 4 : 8
          out += String.fromCodePoint(parseInt(s.slice(i + 1, i + 1 + n), 16))
          i += n
        } else fail('bad escape')
        i++
      } else out += s[i++]
    }
    i++
    return out
  }
  const string = (): string => {
    if (s.startsWith('"""', i) || s.startsWith("'''", i)) {
      const q = s.slice(i, i + 3)
      i += 3
      if (s[i] === '\r') i++
      if (s[i] === '\n') i++
      const end = s.indexOf(q, i)
      if (end < 0) fail('unclosed string')
      let body = s.slice(i, end)
      i = end + 3
      while (s[i] === q[0]) (body += q[0]), i++
      if (q === '"""')
        body = body
          .replace(/\\\r?\n\s*/g, '')
          .replace(/\\(["\\ntrbf])/g, (_, c: string) => ({ n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' })[c] ?? c)
      return body
    }
    if (s[i] === '"') return basic()
    const end = s.indexOf("'", i + 1)
    if (end < 0) fail('unclosed string')
    const out = s.slice(i + 1, end)
    i = end + 1
    return out
  }
  const key = (): string => {
    inline()
    if (s[i] === '"' || s[i] === "'") return string()
    const m = /^[A-Za-z0-9_-]+/.exec(s.slice(i))
    if (!m) fail('expected a key')
    i += m![0].length
    return m![0]
  }
  const dotted = (): string[] => {
    const keys = [key()]
    inline()
    while (s[i] === '.') {
      i++
      keys.push(key())
      inline()
    }
    return keys
  }
  const value = (): Toml => {
    inline()
    const c = s[i]
    if (c === '"' || c === "'") return string()
    if (c === '[') {
      i++
      const out: Toml[] = []
      for (;;) {
        blank()
        if (s[i] === ']') break
        out.push(value())
        blank()
        if (s[i] === ',') i++
        else if (s[i] !== ']') fail('expected , or ]')
      }
      i++
      return out
    }
    if (c === '{') {
      i++
      const out: Table = {}
      inline()
      if (s[i] === '}') return i++, out
      for (;;) {
        const keys = dotted()
        if (s[i] !== '=') fail('expected =')
        i++
        put(out, keys, value())
        inline()
        if (s[i] === ',') i++
        else if (s[i] === '}') break
        else fail('expected , or }')
      }
      i++
      return out
    }
    const m = /^[^\s,\]}#]+/.exec(s.slice(i))
    if (!m) fail('expected a value')
    i += m![0].length
    const raw = m![0]
    if (raw === 'true' || raw === 'false') return raw === 'true'
    const n = Number(raw.replace(/_/g, ''))
    return Number.isNaN(n) ? raw : n
  }
  const put = (table: Table, keys: string[], v: Toml) => {
    let t = table
    for (const k of keys.slice(0, -1)) t = (t[k] ??= {}) as Table
    t[keys[keys.length - 1]] = v
  }
  const path = (keys: string[], many: boolean) => {
    let t = doc
    keys.forEach((k, n) => {
      const last = n === keys.length - 1
      if (last && many) {
        const list = (t[k] ??= []) as Table[]
        list.push({})
        t = list[list.length - 1]
      } else {
        const v = (t[k] ??= {}) as Table | Table[]
        t = Array.isArray(v) ? v[v.length - 1] : v
      }
    })
    return t
  }
  for (;;) {
    blank()
    if (i >= s.length) return doc
    if (s[i] === '[') {
      const many = s[i + 1] === '['
      i += many ? 2 : 1
      const keys = dotted()
      if (!s.startsWith(many ? ']]' : ']', i)) fail('expected ]')
      i += many ? 2 : 1
      at = path(keys, many)
      continue
    }
    const keys = dotted()
    if (s[i] !== '=') fail('expected =')
    i++
    put(at, keys, value())
  }
}

// ---------------------------------------------------------------- frontmatter (frontmatter.py's typed load, the subset BMAD writes)

type Front = Record<string, unknown>

const FENCE = /^---[ \t]*(?:\r?\n|$)/m

/** A YAML scalar as frontmatter.py's typed loader reads it: true/false, whole numbers and null typed, the rest text. */
function yamlScalar(raw: string): unknown {
  const v = raw.trim()
  if (v.startsWith('"')) {
    const m = /^"((?:\\.|[^"\\])*)"/.exec(v)
    if (m) return JSON.parse(`"${m[1].replace(/\\'/g, "'")}"`)
  }
  if (v.startsWith("'")) {
    const m = /^'((?:''|[^'])*)'/.exec(v)
    if (m) return m[1].replace(/''/g, "'")
  }
  const plain = v.replace(/(^|\s+)#.*$/, '').trim()
  if (plain.startsWith('[')) return flowList(plain)
  if (plain === '' || plain === '~' || /^(null|Null|NULL)$/.test(plain)) return ''
  if (plain === 'true' || plain === 'false') return plain === 'true'
  if (/^-?(?:0|[1-9][0-9]*)$/.test(plain)) return Number(plain)
  return plain
}

/** `[a, "b", 1]` as a list. */
function flowList(raw: string): unknown[] {
  const inner = raw.slice(1, raw.lastIndexOf(']'))
  const items: string[] = []
  let cur = ''
  let quote = ''
  for (const c of inner) {
    if (quote) {
      cur += c
      if (c === quote) quote = ''
    } else if (c === '"' || c === "'") (quote = c), (cur += c)
    else if (c === ',') items.push(cur), (cur = '')
    else cur += c
  }
  if (cur.trim()) items.push(cur)
  return items.map((x) => x.trim()).filter(Boolean).map(yamlScalar)
}

/** The text and body of a markdown file's frontmatter, as frontmatter.py `split` finds them; null without one. */
function split(text: string): { block: string; body: string } | null {
  const t = text.replace(/^\uFEFF/, '')
  const open = FENCE.exec(t)
  if (!open || open.index !== 0) return null
  const rest = t.slice(open[0].length)
  const close = FENCE.exec(rest)
  if (!close) return null
  return { block: rest.slice(0, close.index), body: rest.slice(close.index + close[0].length) }
}

/** A file's frontmatter, typed; `{}` when it has none. Keys at the top level; a block list under a key reads as a list. */
export function front(text: string): Front {
  const parts = split(text)
  if (!parts) return {}
  const out: Front = {}
  let last: string | null = null
  for (const line of parts.block.split(/\r?\n/)) {
    if (!line.trim() || /^\s*#/.test(line)) continue
    const item = /^\s*-\s+(.*)$/.exec(line)
    if (item && last !== null) {
      const list = Array.isArray(out[last]) ? (out[last] as unknown[]) : (out[last] = [])
      list.push(yamlScalar(item[1]))
      continue
    }
    if (/^\s/.test(line)) continue
    const m = /^([^\s:#][^:]*?|"[^"]*"|'[^']*'):(?:\s+(.*))?$/.exec(line)
    if (!m) continue
    last = String(yamlScalar(m[1]))
    out[last] = yamlScalar(m[2] ?? '')
  }
  return out
}

// ---------------------------------------------------------------- the tree (tickets.py load_tree and friends)

const STATE_OF: Record<string, string> = {
  '': 'backlog',
  draft: 'backlog',
  'ready-for-dev': 'backlog',
  'in-progress': 'in-progress',
  blocked: 'in-progress',
  'in-review': 'review',
  built: 'review',
  done: 'done',
  dropped: 'dropped'
}
const STATUSES = Object.keys(STATE_OF).filter(Boolean)
const STATES = ['backlog', 'in-progress', 'review', 'done', 'dropped']
const LEAF_TYPES = ['story', 'spike', 'bug']
const CONTAINER_DIR = /^(program|initiative|epic)-[^/]+$/
const NAME_RE = /^(story|spike|bug)-(.+)\.md$/
const ID_RE = /^[0-9A-Za-z]+$/
const CROSS_RE = /^([0-9A-Za-z]+)\.([0-9A-Za-z]+)$/

/** The script refusing, in the words it would use (an older layout, no active initiative, an unknown ref). */
export class TreeError extends Error {}

type Id = number | string
/** An id as the tree compares it: a number, or letters and digits; digits alone are the number. */
function idOf(value: unknown): Id | null {
  if (typeof value === 'number' && Number.isInteger(value)) return value
  if (typeof value === 'string' && ID_RE.test(value) && value !== 'true' && value !== 'false') return /^\d+$/.test(value) ? Number(value) : value
  return null
}

const str = (v: unknown) => (v === undefined || v === null ? '' : String(v))
const flag = (v: unknown) => String(v).toLowerCase() === 'true'
const strs = (v: unknown) => (Array.isArray(v) ? v.map(String) : [])
const isFile = (p: string) => stat(p).then((s) => s.isFile(), () => false)
const isDir = (p: string) => stat(p).then((s) => s.isDirectory(), () => false)
const readText = (p: string) => readFile(p, 'utf8').then((t) => t.replace(/^\uFEFF/, ''))
const names = (dir: string) => readdir(dir).then((ns) => ns.sort(), () => [] as string[])

/** One ticket row, the fields the views read. */
type Ticket = {
  epic: string
  id: Id | null
  file: string | null
  type: string
  title: string
  status: string
  tracker_status: string
  state: string
  assignee: string
  refine: boolean
  refined: boolean
  risk: string
  blocked_at: string
  blocked_reason: string
  unknown: string
  description: string
  verify: string
  references: string[]
  notes: string[]
  raw_after: unknown[]
  plan?: string
  key: string
  after: string[]
  gated_by: string[]
}

/** Where a folder's tickets.toml, leaf files and plans are: `<folder>/tickets/` for a container, the folder for a backlog. */
async function ticketsDir(folder: string): Promise<string> {
  const name = basename(folder)
  if (!(await isFile(join(folder, `${name}.md`))) && !(await isDir(join(folder, 'tickets')))) return folder
  if (await isFile(join(folder, 'tickets.toml'))) throw layout(name)
  for (const n of await names(folder)) if (NAME_RE.test(n) || (CONTAINER_DIR.test(n) && (await isDir(join(folder, n))))) throw layout(name)
  return join(folder, 'tickets')
}
const layout = (name: string) =>
  new TreeError(`${name} uses the earlier layout, its tickets beside ${name}.md instead of in ${name}/tickets/; \`bmad migrate\` moves it`)

async function breakdown(folder: string): Promise<Table> {
  const path = join(await ticketsDir(folder), 'tickets.toml')
  if (!(await isFile(path))) return {}
  try {
    return toml(await readText(path))
  } catch (err) {
    throw new TreeError(`${basename(folder)}/tickets/tickets.toml: ${(err as Error).message}`)
  }
}
const tables = (t: Table, kind: string) => (Array.isArray(t[kind]) ? (t[kind] as Table[]) : [])

/** A container's own file: its type, status and `after`. */
async function container(folder: string) {
  const fm = front(await readText(join(folder, `${basename(folder)}.md`)).catch(() => ''))
  return { type: str(fm.type), status: str(fm.status), raw_after: Array.isArray(fm.after) ? fm.after : [] }
}

/** A folder's tickets in build order: entries joined to their leaf files, then unlisted leaves, then stray ones; plans set status. */
async function loadFolder(folder: string): Promise<Omit<Ticket, 'key' | 'after' | 'gated_by'>[]> {
  const where = basename(folder)
  const dir = await ticketsDir(folder)
  type Row = Omit<Ticket, 'key' | 'after' | 'gated_by'>
  const rows = new Map<Id, Row>()
  for (const e of tables(await breakdown(folder), 'entry')) {
    const n = idOf(e.id)
    const kind = str(e.type)
    if (n === null || !LEAF_TYPES.includes(kind) || rows.has(n)) continue
    rows.set(n, {
      epic: where,
      id: n,
      file: null,
      type: kind,
      title: str(e.title),
      status: '',
      tracker_status: '',
      state: 'planned',
      assignee: '',
      refined: false,
      refine: kind === 'bug' || flag(e.refine ?? false),
      risk: str(e.risk),
      blocked_at: '',
      blocked_reason: '',
      unknown: str(e.unknown),
      description: str(e.description),
      verify: str(e.verify),
      references: strs(e.references),
      notes: strs(e.notes),
      raw_after: Array.isArray(e.after) ? e.after : []
    })
  }
  const unlisted = new Map<Id, Row>()
  const stray: Row[] = []
  const plans: [string, Front][] = []
  for (const name of (await names(dir)).filter((n) => n.endsWith('.md'))) {
    const text = await readText(join(dir, name)).catch(() => null)
    if (text === null) continue
    const fm = front(text)
    if (!LEAF_TYPES.includes(str(fm.type))) {
      if ('ticket' in fm) plans.push([name, fm])
      continue
    }
    const status = STATUSES.includes(str(fm.status)) ? str(fm.status) : ''
    const trackerStatus = STATES.includes(str(fm.tracker_status)) ? str(fm.tracker_status) : ''
    const n = idOf(fm.id)
    let row = n !== null ? rows.get(n) : undefined
    if (!row) {
      row = { epic: where, id: n, title: '', refine: true, risk: '', unknown: '', description: '', verify: '', references: [], notes: [] } as unknown as Row
      if (n === null) stray.push(row)
      else unlisted.set(n, row)
    }
    Object.assign(row, {
      file: name,
      type: str(fm.type),
      title: str(fm.title) || row.title,
      status,
      tracker_status: trackerStatus,
      state: trackerStatus || STATE_OF[status],
      assignee: str(fm.assignee),
      refined: flag(fm.refined ?? false),
      refine: row.refine || fm.type === 'bug',
      risk: typeof fm.risk === 'string' ? fm.risk : row.risk,
      blocked_at: str(fm.blocked_at),
      blocked_reason: str(fm.blocked_reason),
      unknown: unknownOf(text),
      raw_after: Array.isArray(fm.after) ? fm.after : []
    })
  }
  const ordered = [...unlisted.keys()].sort((a, b) => (typeof a === typeof b ? (a < b ? -1 : a > b ? 1 : 0) : typeof a === 'string' ? 1 : -1))
  const out = [...rows.values(), ...ordered.map((n) => unlisted.get(n)!), ...stray]
  // Each plan sets the status fields of the one row its `ticket` names: an id, else a leaf file's stem.
  for (const [name, fm] of plans) {
    const ticket = fm.ticket
    const n = idOf(ticket)
    let row = n !== null ? out.find((r) => r.id === n) : undefined
    if (!row && typeof ticket === 'string' && ticket) row = out.find((r) => r.file === `${ticket}.md`)
    if (!row || row.plan) continue
    const status = str(fm.status)
    const fields = {
      status,
      assignee: 'assignee' in fm ? str(fm.assignee) : row.assignee,
      blocked_at: str(fm.blocked_at),
      blocked_reason: str(fm.blocked_reason)
    }
    if (!STATUSES.includes(status) && status !== '') Object.assign(fields, { status: 'blocked', blocked_reason: `${name} has an unknown status '${status}'` })
    Object.assign(row, { plan: name, state: row.tracker_status || STATE_OF[fields.status], ...fields })
  }
  return out
}

/** The `Unknown:` lines of a leaf file's body. */
function unknownOf(text: string): string {
  const body = (split(text)?.body ?? text).replace(/<!--[\s\S]*?-->/g, '')
  return [...body.matchAll(/^[ \t]*(?:[-*][ \t]+)?Unknown:[ \t]*(\S.*)$/gm)].map((m) => m[1].trim()).join('; ')
}

/** An initiative's epic folders: `tickets/epic-*` holding their own file or a tickets.toml. */
async function epicFolders(initiative: string): Promise<string[]> {
  const td = await ticketsDir(initiative).catch(() => null)
  if (!td || td === initiative) return []
  const out: string[] = []
  for (const n of (await names(td)).filter((n) => n.startsWith('epic-'))) {
    const d = join(td, n)
    if ((await isDir(d)) && ((await isFile(join(d, `${n}.md`))) || (await isFile(join(await ticketsDir(d), 'tickets.toml'))))) out.push(d)
  }
  return out
}

type Tree = {
  scope: string | null
  folders: Map<string, string>
  epicIds: Map<string, Id>
  listed: string[]
  containers: Map<string, { status: string; after: string[] }>
  tickets: Ticket[]
}

/** The folder asked about plus every epic its tickets can name (tickets.py load_tree). */
async function loadTree(folder: string): Promise<Tree> {
  const own = await breakdown(folder)
  const kind = (await isFile(join(folder, `${basename(folder)}.md`))) ? (await container(folder)).type : ''
  if (kind === 'program' || tables(own, 'initiative').length) throw new TreeError(`${basename(folder)}: a program holds initiatives`)
  let epics = await epicFolders(folder)
  const holder = basename(dirname(folder)) === 'tickets' ? dirname(dirname(folder)) : null
  let scope: string | null
  let initiative: string | null
  let folders: string[] | null = null
  if (epics.length || tables(own, 'epic').length) [scope, initiative] = [null, folder]
  else if (holder && (await epicFolders(holder)).includes(folder)) {
    ;[scope, initiative] = [basename(folder), holder]
    folders = epics = await epicFolders(holder)
  } else [scope, initiative, folders] = [basename(folder), null, [folder]]
  const listedEpics = initiative ? tables(await breakdown(initiative), 'epic') : []
  const listed = listedEpics.map((e) => str(e.slug))
  const at = (d: string) => (listed.includes(basename(d)) ? listed.indexOf(basename(d)) : listed.length)
  epics.sort((a, b) => at(a) - at(b) || (basename(a) < basename(b) ? -1 : 1))
  folders ??= [...epics, folder]
  const epicIds = new Map<string, Id>()
  for (const e of listedEpics) {
    const n = idOf(e.id)
    if (n !== null) epicIds.set(str(e.slug), n)
  }
  const rows = (await Promise.all(folders.map(loadFolder))).flat()
  const tickets = rows.map((r) => ({ ...r, key: r.id !== null ? `${r.epic}/${r.id}` : `${r.epic}/${r.file}`, after: [] as string[], gated_by: [] as string[] }))
  const containers = new Map<string, { status: string; after: string[] }>()
  const raw = new Map<string, unknown[]>()
  for (const e of epics) {
    const c = await container(e)
    containers.set(basename(e), { status: c.status, after: [] })
    raw.set(basename(e), c.raw_after)
  }
  const tree: Tree = { scope, folders: new Map(folders.map((f) => [basename(f), f])), epicIds, listed, containers, tickets }
  const keys = new Set(tickets.map((t) => t.key))
  const slugById = new Map([...epicIds].map(([s, n]) => [n, s]))
  /** An `after` value as the key of what it names (tickets.py _resolve); one naming nothing is left out. */
  const resolveRef = (epic: string, ref: unknown, sibling: boolean): string | null => {
    const mates = tickets.filter((o) => o.epic === epic)
    if (sibling && typeof ref === 'number') return mates.find((o) => o.id === ref)?.key ?? null
    if (sibling) {
      const hit = mates.find((o) => typeof o.id === 'string' && o.id === ref) ?? mates.find((o) => o.file && (ref === o.file || ref === o.file.slice(0, -3)))
      if (hit) return hit.key
    }
    const text = String(ref)
    const m = CROSS_RE.exec(text)
    const slug = m ? slugById.get(idOf(m[1])!) : undefined
    if (m && slug) {
      const key = `${slug}/${idOf(m[2])}`
      if (keys.has(key)) return key
    }
    if (/^epic-[^/]+$/.test(text) && containers.has(text)) return text
    return null
  }
  for (const t of tickets) t.after = [...new Set(t.raw_after.map((r) => resolveRef(t.epic, r, true)).filter((k): k is string => k !== null))]
  for (const [slug, c] of containers) {
    c.after = [...new Set((raw.get(slug) ?? []).map((r) => resolveRef(slug, r, false)).filter((k): k is string => k !== null))]
    for (const t of tickets) if (t.epic === slug) t.gated_by = c.after
  }
  return tree
}

const inScope = (tree: Tree) => tree.tickets.filter((t) => tree.scope === null || t.epic === tree.scope)

/** What `find` resolves to this ticket in the folder asked about (tickets.py row_ref). */
function rowRef(t: Ticket, tree: Tree): string {
  if (t.id !== null && tree.epicIds.has(t.epic)) return `${tree.epicIds.get(t.epic)}.${t.id}`
  if (t.id !== null && t.epic === tree.scope) return String(t.id)
  return t.file ?? ''
}

/** tickets.py classify: the "ready to start" group, in build order. */
function readyToStart(tree: Tree): Ticket[] {
  const done = new Set([...tree.tickets.filter((t) => t.state === 'done').map((t) => t.key), ...[...tree.containers].filter(([, c]) => c.status === 'done').map(([s]) => s)])
  const met = new Set([...done, ...tree.tickets.filter((t) => t.state === 'review').map((t) => t.key)])
  return inScope(tree).filter((t) => {
    if (t.state === 'done' || t.state === 'dropped') return false
    if (t.status === 'blocked' || t.blocked_at) return false
    if (t.state === 'in-progress' || t.state === 'review') return false
    if (t.after.some((b) => !met.has(b)) || t.gated_by.some((b) => !done.has(b))) return false
    if (t.refine && !t.refined) return false
    return !t.unknown
  })
}

// ---------------------------------------------------------------- folders, as the script finds them

/** `{output_folder}`, absolute. */
const store = async (root: string) => resolve(root, await outputFolder(root))
const containerOf = (folder: string) => (basename(folder) === 'tickets' ? dirname(folder) : folder)

/** BMAD's active initiative folder: core.active_initiative, else the only top-level container. */
async function activeFolder(root: string): Promise<string> {
  const out = await store(root)
  const name = await configured(root)
  if (name) {
    const folder = containerOf(resolve(out, name))
    if (!(await isDir(folder))) throw new TreeError(`active initiative folder not found: ${folder}`)
    return folder
  }
  const tops: string[] = []
  for (const n of await names(out)) if (CONTAINER_DIR.test(n) && (await isFile(join(out, n, `${n}.md`)))) tops.push(n)
  if (tops.length === 1) return join(out, tops[0])
  const found = tops.length ? ` (found: ${tops.join(', ')})` : ''
  throw new TreeError(`no active initiative${found}: set core.active_initiative in _bmad/custom/config.user.toml, or pass a folder`)
}

/** A `<dir>` as the script looks it up: under the store, the active initiative and its tickets/, then the project root. */
async function locateDir(root: string, name: string): Promise<string> {
  const bases = [await store(root)]
  const active = await activeFolder(root).catch(() => null)
  if (active) bases.push(active, ...((await isDir(join(active, 'tickets'))) ? [join(active, 'tickets')] : []))
  bases.push(root)
  for (const base of bases) if (await isDir(join(base, name))) return containerOf(resolve(base, name))
  throw new TreeError(`not a folder: ${name}`)
}

/** The folder a verb runs on, and the Backlog folder that comes with it when no dir is given. */
async function folderOf(root: string, dir?: string): Promise<{ folder: string; backlog: string | null }> {
  if (dir) return { folder: await locateDir(root, dir), backlog: null }
  const folder = await activeFolder(root)
  const backlog = join(await store(root), 'backlog')
  return { folder, backlog: (await isDir(backlog)) && backlog !== folder ? backlog : null }
}

// ---------------------------------------------------------------- the verbs

/** A status row, the fields the backend reads. */
const row = (t: Ticket, tree: Tree) => ({
  epic: t.epic,
  id: t.id,
  file: t.file,
  type: t.type,
  title: t.title,
  status: t.status,
  state: t.state,
  assignee: t.assignee,
  risk: t.risk,
  blocked_at: t.blocked_at,
  blocked_reason: t.blocked_reason,
  ref: rowRef(t, tree)
})

/** In the Backlog's view a row's ref is its file name: an id there could name a ticket in the initiative. */
const backlogRow = (r: ReturnType<typeof row>) => ({ ...r, ref: r.file ?? r.ref })

async function statusOf(folder: string) {
  const tree = await loadTree(folder)
  const out: Record<string, unknown> = { folder: basename(folder), tickets: inScope(tree).map((t) => row(t, tree)) }
  if (tree.scope === null) {
    const slugs = [...tree.listed, ...[...tree.containers.keys()].filter((s) => !tree.listed.includes(s)).sort()]
    out.epics = slugs.map((slug) => {
      const c = tree.containers.get(slug)
      return { slug, id: tree.epicIds.get(slug) ?? null, folder: c ? slug : null, ...(c ? { status: c.status } : {}) }
    })
  }
  return out
}

/** `tickets.py status [dir]` read by the plugin. */
export async function status(root: string, dir?: string) {
  const { folder, backlog } = await folderOf(root, dir)
  const out = await statusOf(folder)
  if (backlog) {
    const b = await statusOf(backlog)
    out.backlog = { ...b, tickets: (b.tickets as ReturnType<typeof row>[]).map(backlogRow) }
  }
  return out
}

/** The ticket store named in `_bmad/custom/ticketing-store-config.toml` (default `repo`). */
async function storeName(root: string): Promise<string> {
  const text = await readFile(join(root, '_bmad/custom/ticketing-store-config.toml'), 'utf8').catch(() => null)
  return valueOf(text, 'store', 'tickets') || 'repo'
}

/** `tickets.py next [dir]` read by the plugin: its "ready to start" groups. An external store refuses, as the script does. */
export async function next(root: string, dir?: string) {
  const name = await storeName(root)
  if (name !== 'repo') throw new TreeError(`store is ${name}: sync ticket status from the tracker first, then rerun with --synced`)
  const { folder, backlog } = await folderOf(root, dir)
  const tree = await loadTree(folder)
  const out: Record<string, unknown> = { folder: basename(folder), ready_to_start: readyToStart(tree).map((t) => row(t, tree)) }
  if (backlog) {
    const b = await loadTree(backlog)
    out.backlog = { folder: 'backlog', ready_to_start: readyToStart(b).map((t) => backlogRow(row(t, b))) }
  }
  return out
}

/** The one ticket a ref names (tickets.py resolve_ticket, without tracker ids). */
function resolveTicket(tree: Tree, text: string): Ticket | null {
  const ref = text.trim()
  const low = ref.toLowerCase()
  let hits: Ticket[] = []
  const m = CROSS_RE.exec(ref)
  if (m) {
    const slug = [...tree.epicIds].find(([, n]) => n === idOf(m[1]))?.[0]
    hits = tree.tickets.filter((t) => slug && t.epic === slug && t.id === idOf(m[2]))
  } else if (idOf(ref) !== null && tree.scope) hits = tree.tickets.filter((t) => t.epic === tree.scope && t.id === idOf(ref))
  if (!hits.length && typeof idOf(ref) === 'string') hits = tree.tickets.filter((t) => t.id === idOf(ref))
  for (const pool of [inScope(tree), tree.tickets])
    if (!hits.length) hits = pool.filter((t) => t.file && (low === t.file.toLowerCase() || low === t.file.slice(0, -3).toLowerCase()))
  if (!hits.length && !/^\d+$/.test(ref)) hits = inScope(tree).filter((t) => t.title.toLowerCase().includes(low))
  if (hits.length > 1) throw new TreeError(`'${ref}' matches more than one ticket`)
  return hits[0] ?? null
}

/** A title as a file name, as tickets.py title_slug makes it (ASCII titles). */
export function titleSlug(title: string): string {
  const folded = title.normalize('NFKD').replace(/[^\x00-\x7F]/g, '')
  const slug = folded.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return slug.slice(0, 60).replace(/-+$/, '') || 'untitled'
}

/** The Plan's path: the joined plan, else `<leaf stem>-plan.md` (tickets.py plan_path, leaf_stem). */
async function planPath(t: Ticket, tree: Tree): Promise<string> {
  const dir = await ticketsDir(tree.folders.get(t.epic)!)
  if (t.plan) return join(dir, t.plan)
  if (t.file) return join(dir, `${t.file.slice(0, -3)}-plan.md`)
  const taken = new Set(tree.tickets.filter((o) => o.epic === t.epic && o.file).map((o) => o.file!.slice(0, -3)))
  for (const o of tree.tickets.filter((o) => o.epic === t.epic && !o.file)) {
    let stem = `${o.type}-${titleSlug(o.title)}`
    while (taken.has(stem) || (o.plan !== `${stem}-plan.md` && (await held(join(dir, `${stem}-plan.md`), o.id)))) stem = `${stem}-${o.id}`
    if (o === t) return join(dir, `${stem}-plan.md`)
    taken.add(stem)
  }
  return join(dir, `${t.type}-${titleSlug(t.title)}-plan.md`)
}

/** A plan file that exists and belongs to another ticket. */
async function held(plan: string, id: Id | null): Promise<boolean> {
  const text = await readText(plan).catch(() => null)
  if (text === null) return false
  return idOf(front(text).ticket) !== id
}

/** `tickets.py find [dir] <ref>` read by the plugin: the entry's text and where the story file and Plan are. */
export async function find(root: string, dir: string | undefined, ref: string) {
  const { folder, backlog } = await folderOf(root, dir)
  let tree = await loadTree(folder)
  let t = resolveTicket(tree, ref)
  if (!t && backlog) {
    tree = await loadTree(backlog)
    t = resolveTicket(tree, ref)
  }
  if (!t) throw new TreeError(`no ticket matches '${ref}'`)
  const home = tree.folders.get(t.epic)!
  const entry = t.file ? null : t
  return {
    ...row(t, tree),
    description: entry?.description ?? '',
    verify: entry?.verify ?? '',
    references: entry?.references ?? [],
    notes: entry?.notes ?? [],
    story_file: t.file ? join(await ticketsDir(home), t.file) : null,
    plan: await planPath(t, tree)
  }
}
