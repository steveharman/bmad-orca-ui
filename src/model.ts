// What the panel computes from the worker's answers, with no DOM: the panel page and the tests both import it.
// Types only: the frame never loads the protocol file.
import type {} from './protocol.ts'

/** `o[k]` only when `o` has `k` itself: a status named constructor or __proto__ reads as unknown, not as JavaScript's own. */
export const own = <T>(o: Record<string, T>, k: string): T | undefined => (Object.hasOwn(o, k) ? o[k] : undefined)

/** The latest moved first; an item with no date keeps its place. */
const byUpdatedDesc = (a: Item, b: Item) => (b.updated_at ?? '').localeCompare(a.updated_at ?? '')

/** The story statuses the workspace's version declares, in order, and each one's category. */
let declared: StatusDef[] = []
let categories = new Map<string, StatusCategory>()

/** Takes the statuses the worker's backend declared for this workspace: stories', then epics' for any name stories lack. */
export function useStatuses(stories: StatusDef[] = [], epics: StatusDef[] = []) {
  declared = stories
  categories = new Map([...epics, ...stories].map((s) => [s.name, s.category]))
}

/** The native story statuses in order: the board's columns, the status menu's choices. */
export const statusNames = () => declared.map((s) => s.name)

/** How a status behaves; one the version did not declare reads as To do. */
export const categoryOf = (status: string): StatusCategory => categories.get(status) ?? 'todo'

export const isDoing = (b: { status: string }) => categoryOf(b.status) === 'doing'
export const isDone = (b: { status: string }) => categoryOf(b.status) === 'done'

/** The side panel's groups: what moves first, then what is still to do, what is stuck, and what is over. */
const PANEL_ORDER: StatusCategory[] = ['doing', 'review', 'todo', 'blocked', 'dropped', 'done']
/** Left to right, as work flows. */
const WORK_ORDER: StatusCategory[] = ['todo', 'doing', 'review', 'blocked', 'dropped', 'done']

/** The group `sections` puts an item in: its status's category. */
export const sectionOf = (b: { status: string }): StatusCategory => categoryOf(b.status)

/** Items by category, every category present; moving and finished work latest first, the rest in the order the backend gave. */
export function sections(items: Item[], workOrder = false): [StatusCategory, Item[]][] {
  const by = new Map((workOrder ? WORK_ORDER : PANEL_ORDER).map((k): [StatusCategory, Item[]] => [k, []]))
  for (const b of items) by.get(sectionOf(b))!.push(b)
  for (const [k, list] of by) if (k === 'doing' || k === 'review' || k === 'done') list.sort(byUpdatedDesc)
  return [...by]
}

/**
 * The board's columns in the order a person chose: the saved ones first as saved, then any column the order
 * does not know (a status added since) right after the column it follows by default.
 */
export function orderColumns(keys: string[], saved: string[]): string[] {
  const out = saved.filter((k) => keys.includes(k))
  keys.forEach((k, i) => {
    if (out.includes(k)) return
    const before = keys.slice(0, i).reverse().find((p) => out.includes(p))
    out.splice(before === undefined ? 0 : out.indexOf(before) + 1, 0, k)
  })
  return out
}

/** A board column (a native status) that holds finished work. */
export const isDoneColumn = (status: string) => categoryOf(status) === 'done'

/** The board's columns: `full` is the saved order of every column; `shown` leaves the done ones out under Hide done. Moves act on `full`. */
export function boardColumns(keys: string[], saved: string[], hideDone: boolean) {
  const full = orderColumns(keys, saved)
  return { full, shown: hideDone ? full.filter((k) => !isDoneColumn(k)) : full }
}

/** Moves column `from` to where `to` is: past it when it came from the left, before it from the right. */
export function moveColumn(order: string[], from: string, to: string): string[] {
  const out = order.filter((k) => k !== from)
  out.splice(order.indexOf(to), 0, from)
  return out
}

/** A query as the lowercase words a match must all contain. */
export const queryWords = (q: string) => q.toLowerCase().split(/\s+/).filter(Boolean)
/** What a query is matched against: title and id, lowercase. */
export const searchText = (b: Item) => `${b.title} ${b.id}`.toLowerCase()
/** Title or id contains every word of the query, any case. */
export const matches = (b: Item, q: string) => queryWords(q).every((word) => searchText(b).includes(word))

/** Work order: what is moving, then what is still to do, then what is finished; within each, the backend's order. */
const rank = (b: Item) => (isDoing(b) || categoryOf(b.status) === 'review' ? 0 : isDone(b) || categoryOf(b.status) === 'dropped' ? 2 : 1)
export const byWorkOrder = (a: Item, b: Item) => rank(a) - rank(b)

/** The epic a story belongs to, or null. */
export const epicOf = (b: Item, byId: Map<string, Item>): Item | null => {
  const e = b.epic ? byId.get(b.epic) : undefined
  return e?.kind === 'epic' ? e : null
}

/** Each story under its epic; stories with none (Backlog items) are `loose`. */
export function byEpic(items: Item[]) {
  const byId = new Map(items.map((b) => [b.id, b]))
  const children = new Map<string, Item[]>()
  const loose: Item[] = []
  for (const b of items) {
    if (b.kind === 'epic') continue
    const epic = epicOf(b, byId)
    if (epic) children.set(epic.id, [...(children.get(epic.id) ?? []), b])
    else loose.push(b)
  }
  const epics = items
    .filter((b) => b.kind === 'epic')
    .map((epic) => {
      const kids = (children.get(epic.id) ?? []).sort(byWorkOrder)
      return { epic, children: kids, done: kids.filter(isDone).length }
    })
  return { epics, loose: loose.sort(byWorkOrder) }
}

/** The Epic filter's "No epic" choice: stories outside every epic (v7 Backlog items). */
export const NO_EPIC = ''

/**
 * What the person chose for a workspace: finished work left out, the Epic filter's selection (none chosen means all),
 * the Version override and the Initiative picker's choice. One record per workspace under `prefs:<workspace path>` in
 * the plugin's storage, read by every surface and by the worker, which reads `version` and `initiative` on each request.
 */
export type Prefs = {
  hideDone: boolean
  epics: string[]
  version: VersionChoice
  /** v7's Initiative picker: '' follows BMAD's active initiative, 'all' is All, else an initiative's folder. */
  initiative: string
}

export const DEFAULT_PREFS: Prefs = { hideDone: false, epics: [], version: 'auto', initiative: '' }

/** The storage key of a workspace's preferences. */
export const prefsKey = (workspace: string) => `prefs:${workspace}`

const CHOICES: readonly VersionChoice[] = ['auto', 'v6', 'v7']

/** The saved preferences, sound whatever was stored. */
export function readPrefs(raw: unknown): Prefs {
  const saved = (raw && typeof raw === 'object' ? raw : {}) as { hideDone?: unknown; epics?: unknown; version?: unknown; initiative?: unknown }
  const epics = Array.isArray(saved.epics) ? saved.epics : []
  const version = CHOICES.find((c) => c === saved.version) ?? 'auto'
  const initiative = typeof saved.initiative === 'string' && saved.initiative.length <= 200 && !/[\n\r]/.test(saved.initiative) ? saved.initiative : ''
  return { hideDone: Boolean(saved.hideDone), epics: [...new Set(epics.filter((e): e is string => typeof e === 'string'))], version, initiative }
}

/** The chosen epics the list holds now, No epic among them while it holds any epic; with none on offer the selection means All. */
export const effectiveEpics = (selected: string[], items: Item[]) => {
  const offered = new Set(items.filter((b) => b.kind === 'epic').map((b) => b.id))
  if (offered.size) offered.add(NO_EPIC)
  return selected.filter((e) => offered.has(e))
}

/** Whether two sets of preferences say the same. */
export const samePrefs = (a: Prefs, b: Prefs) =>
  a.hideDone === b.hideDone && a.version === b.version && a.initiative === b.initiative && a.epics.length === b.epics.length && a.epics.every((e, i) => e === b.epics[i])

/** Each epic's counted progress, by epic id, when the backend counts it. */
export type Progress = Record<string, { done: number; total: number }>

/** An epic is done when its own status is, or every story it has is. One with no stories is not. */
function epicDone(epic: Item, kids: Item[], progress: Progress | undefined) {
  if (isDone(epic)) return true
  const { done, total } = progress?.[epic.id] ?? { done: kids.filter(isDone).length, total: kids.length }
  return total > 0 && done === total
}

/**
 * What a view shows of these items under the preferences: the items, the Epic filter's effective selection
 * (`chosenEpics`), the epics, the stories with no epic (`loose`), and a test for any one item. A chosen epic shows
 * with all its stories; No epic keeps the stories outside every epic. Each epic lists the stories it shows and carries
 * its unfiltered progress, `loaded`.
 */
export function viewOf(items: Item[], progress: Progress | undefined, prefs: Pick<Prefs, 'hideDone' | 'epics'>) {
  const all = byEpic(items)
  const chosenEpics = effectiveEpics(prefs.epics, items)
  const chosen = new Set(chosenEpics)
  const byId = new Map(items.map((b) => [b.id, b]))
  const inChosen = (b: Item) => !chosen.size || chosen.has(b.kind === 'epic' ? b.id : (epicOf(b, byId)?.id ?? NO_EPIC))
  const whole = all.epics.map((e) => ({ ...e, loaded: { done: e.done, total: e.children.length } }))
  if (!prefs.hideDone && !chosen.size) return { items, chosenEpics, epics: whole, loose: all.loose, keeps: (_: Item) => true }
  const hidden = prefs.hideDone ? new Set(all.epics.filter((e) => epicDone(e.epic, e.children, progress)).map((e) => e.epic.id)) : new Set<string>()
  const live = (b: Item) => !(prefs.hideDone && isDone(b)) && !hidden.has(b.id)
  const keeps = (b: Item) => live(b) && inChosen(b)
  const epics = whole.filter((e) => keeps(e.epic)).map((e) => ({ ...e, children: e.children.filter(live) }))
  return { items: items.filter(keeps), chosenEpics, epics, loose: all.loose.filter(keeps), keeps }
}

/** The id prefix every item shares, so rows can show only what tells them apart. */
export function commonPrefix(ids: string[]) {
  if (ids.length < 2) return ''
  let p = ids[0]
  for (const id of ids) while (!id.startsWith(p)) p = p.slice(0, -1)
  // Cut after the last separator, never inside a word: `demo-ck` and `demo-cl` share `demo-`.
  const cut = Math.max(p.lastIndexOf('-'), p.lastIndexOf('_'))
  return cut >= 0 ? p.slice(0, cut + 1) : ''
}

/** Headings inside a story's text become bold lines, so they never outrank the panel's own sections. */
export const flat = (md: string) => md.replace(/^#{1,6}[ \t]+(.+?)[ \t#]*$/gm, '**$1**')

/** Up to two letters for an avatar: "Ada Lovelace" → "AL", "claude" → "CL". */
export function initials(name: string) {
  const words = name.trim().split(/[\s._-]+/).filter(Boolean)
  if (words.length === 0) return '?'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[words.length - 1][0]).toUpperCase()
}

/**
 * A stable hue for a name or id, so an epic or a person keeps the same colour everywhere. Numbered ids (v6's
 * `epic-1`, `epic-2` …) step by the golden angle, so neighbours always look different; anything else is hashed.
 */
export function hue(text: string) {
  const numbered = /^(.*?)(\d+)$/.exec(text)
  if (numbered) return Math.round(scatter(numbered[1]) + Number(numbered[2]) * 137.508) % 360
  return scatter(text)
}

/** A well-mixed hash (FNV-1a, then MurmurHash3's finaliser) folded onto the colour wheel. */
function scatter(text: string) {
  let h = 0x811c9dc5
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193)
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) % 360
}
