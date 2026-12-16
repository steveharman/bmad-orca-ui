// Reading from the worker and writing through it, and what the views look up in the list it answered.
import { viewOf, queryWords, searchText, epicOf, commonPrefix, useStatuses } from '../src/model.ts'
import { applyToDetail, applyToList } from '../src/optimistic.ts'
import type { Context, Write } from '../src/optimistic.ts'
import { request } from './bridge.ts'
import { render } from './render.ts'
import { loadPrefs, save, state, storeList, useWorkspace } from './state.ts'
import type { Prefs } from '../src/model.ts'
import type { Detail, ListAnswer, ShowAnswer } from './state.ts'

async function refreshList() {
  try {
    // The revision held lets the worker answer "unchanged" instead of sending every item again.
    const held = state.list && !state.list.problem ? state.list.revision : undefined
    const asked = switches
    const answer = await request('bmad.list', held ? { since: held } : {})
    // The workspace changed while the project was read: this answer is the old one's, and the refresh that follows reads the new one.
    if (asked !== switches) return
    const switched = useWorkspace(answer.workspace ?? null)
    state.loadedAt = Date.now()
    // Same list: keep the same object, so nothing derived from it is computed again.
    if (answer.unchanged && !switched && state.list) return
    state.list = answer
    storeList()
    // An item that changed since it was read ahead is read again when needed.
    const now = new Map(answer.items.map((b) => [b.id, b.updated_at]))
    for (const [id, d] of details) if (now.get(id) !== d.item?.updated_at) details.delete(id)
    if (switched && state.ui.openId) void loadDetail(state.ui.openId)
  } catch (err) {
    state.list = { workspace: null, items: [], ready: [], problem: 'failed', error: (err as Error).message }
  }
}

// Items read ahead of a click (hover, focus, the keyboard cursor), so opening one shows it at once.
// shortcut: keeps the 100 most recently read items; raise it if people jump between more.
export const details = new Map<string, ShowAnswer>()

const reading = new Map<string, Promise<ShowAnswer>>()

const keep = (id: string, answer: ShowAnswer) => {
  if (!answer.item) return
  details.delete(id)
  details.set(id, answer)
  if (details.size > 100) details.delete(details.keys().next().value!)
}

/** One read per item at a time: a hover and then a click share the same read. */
function read(id: string): Promise<ShowAnswer> {
  let p = reading.get(id)
  if (!p) {
    p = request('bmad.show', { id })
      .then((answer) => (keep(id, answer), answer))
      .finally(() => reading.delete(id))
    reading.set(id, p)
  }
  return p
}

/** Reads an item ahead unless it is known and unchanged, or another read or a reload is under way. */
export function prefetch(id: string) {
  if (details.has(id) || reading.has(id) || reading.size >= 1 || state.reloading > 0) return
  read(id).catch(() => {})
}

export async function loadDetail(id: string) {
  try {
    const answer = await read(id)
    if (state.ui.openId === id) state.detail = { id, answer } // a later click wins
  } catch (err) {
    if (state.ui.openId === id) state.detail = { id, answer: { item: null, problem: 'failed', error: (err as Error).message } }
  }
  render()
}

/** The version the worker reads the workspace as, which the badge shows: the list says it only when that version has a backend. */
async function refreshVersion() {
  const asked = switches
  const answer = await request('bmad.workspace').catch(() => null)
  if (answer && asked === switches && answer.workspace === state.ws) {
    state.bmad = answer.bmad
    state.readOnly = answer.readOnly
  }
}

/** Counts workspace switches: a list asked for before the last one belongs to the workspace left. */
let switches = 0

/** Shows at once what was kept for the workspace now focused, then reads it. */
export async function switchWorkspace() {
  const seq = ++switches
  const answer = await request('bmad.workspace').catch(() => null)
  if (answer && seq === switches && useWorkspace(answer.workspace)) {
    state.bmad = answer.bmad
    state.readOnly = answer.readOnly
    render({ top: true })
  }
  refresh()
}

/** A refresh asked for while one runs waits for it, then runs once: files can change many times a second. */
let refreshing = false

let refreshAgain = false

export function refresh() {
  if (refreshing) {
    refreshAgain = true
    return
  }
  refreshing = true
  const call = ++refreshCalls
  const id = state.ui.openId
  state.reloading++
  render()
  Promise.all([refreshList().then(() => Promise.all([loadPrefs(), refreshVersion()])), id ? loadDetail(id) : null]).finally(() => {
    state.reloading--
    refreshing = false
    settle(call)
    render()
    save()
    if (refreshAgain) {
      refreshAgain = false
      refresh()
    }
  })
}

// ---------- optimistic writes ----------
// A write shows the moment it is made: it is kept apart from the worker's answers and laid on top of them,
// until the reload that follows the worker's confirmation brings the same change back from the files.

type InFlight = { write: Write; settledAt?: number }

const inFlight: InFlight[] = []
/** Bumped when the writes in flight change, so what is drawn from them is computed again. */
let flightVersion = 0
let refreshCalls = 0

const changed = () => flightVersion++

/** Writes confirmed before this reload started come back in its answer: they are no longer laid on. */
function settle(call: number) {
  const before = inFlight.length
  for (let i = inFlight.length - 1; i >= 0; i--) if (inFlight[i].settledAt !== undefined && inFlight[i].settledAt! < call) inFlight.splice(i, 1)
  if (inFlight.length !== before) changed()
}

const context = (): Context => ({ now: new Date() })

let listMemo: { base: ListAnswer | null; version: number; shown: ListAnswer | null } = { base: null, version: -1, shown: null }

/** The list as drawn: the worker's answer with the writes in flight laid on. */
export function shownList(): ListAnswer | null {
  const base = state.list
  if (!base || base.problem || !inFlight.length) return base
  if (listMemo.base !== base || listMemo.version !== flightVersion)
    listMemo = { base, version: flightVersion, shown: applyToList(base, inFlight.map((f) => f.write), context()) }
  return listMemo.shown
}

let detailMemo: { base: Detail | null; version: number; shown: Detail | null } = { base: null, version: -1, shown: null }

/** The open item as drawn. */
export function shownDetail(): Detail | null {
  const id = state.ui.openId
  if (!id) return null
  const base = state.detail?.id === id ? state.detail : null
  if (!base?.answer.item || !inFlight.length) return base
  if (detailMemo.base !== base || detailMemo.version !== flightVersion)
    detailMemo = { base, version: flightVersion, shown: { id, answer: { ...base.answer, item: applyToDetail(base.answer.item, inFlight.map((f) => f.write), context()) } } }
  return detailMemo.shown
}

/** Changes an item: shown at once, sent to the worker, taken back if it refuses. */
export async function act(action: ItemAction, notice?: string): Promise<ActResult | null> {
  const f: InFlight = { write: { kind: 'act', action } }
  inFlight.push(f)
  changed()
  state.outcome = null
  render()
  let r: ActResult
  try {
    r = await request('bmad.act', action)
  } catch (err) {
    r = { ok: false, problem: 'failed', error: (err as Error).message }
  }
  if (r.ok) {
    f.settledAt = refreshCalls
    state.outcome = notice ? { notice } : null
    refresh()
  } else {
    inFlight.splice(inFlight.indexOf(f), 1)
    changed()
    state.outcome = { problem: r.problem ?? 'failed', error: r.error }
  }
  render()
  return r.ok ? r : null
}

export const items = () => shownList()?.items ?? []

type ViewMemo = { list: Item[]; prefs: Prefs; progress: unknown; view: ReturnType<typeof viewOf> }
const viewMemos: Record<'as' | 'withDone', ViewMemo | null> = { as: null, withDone: null }

/** One view of the list under the saved preferences, kept until the list or the preferences change. */
function viewMemo(slot: 'as' | 'withDone') {
  const list = items()
  const progress = state.list?.epics
  const prefs = state.prefs
  const memo = viewMemos[slot]
  if (memo && memo.list === list && memo.prefs === prefs && memo.progress === progress) return memo.view
  lookups() // the version's statuses first: the view reads them
  const view = viewOf(list, progress, slot === 'as' ? prefs : { ...prefs, hideDone: false })
  viewMemos[slot] = { list, prefs, progress, view }
  return view
}

/** What the views show of the list under the saved preferences; asked by every tab, search and count. */
export const visible = () => viewMemo('as')

/** The same with Hide done off: tells an empty view Hide done emptied from one that is empty anyway. */
export const visibleWithDone = () => viewMemo('withDone')

let derivedFor: ListAnswer | null | undefined

let derived = { byId: new Map<string, Item>(), ready: new Set<string>(), prefix: '', idWidth: 2, text: new Map<string, string>() }

/** What every row looks up, computed once per answer: per row it made long lists quadratic. */
export function lookups() {
  const list = shownList()
  if (derivedFor === list) return derived
  const all = list?.items ?? []
  const byIdMap = new Map(all.map((b) => [b.id, b]))
  const p = commonPrefix(all.map((b) => b.id))
  let w = 2
  for (const b of all) w = Math.max(w, b.id.length - (p && b.id.startsWith(p) ? p.length : 0))
  derivedFor = list
  // The version's statuses come with its list: everything that reads a status needs them first.
  useStatuses(list?.statuses, list?.epicStatuses)
  derived = { byId: byIdMap, ready: new Set(list?.ready ?? []), prefix: p, idWidth: Math.min(w, 9), text: new Map() }
  return derived
}

export const byId = () => lookups().byId

export const readySet = () => lookups().ready

export const shortId = (id: string) => {
  const p = lookups().prefix
  return p && id.startsWith(p) && id.length > p.length ? id.slice(p.length) : id
}

/** The epic a story belongs to. */
export const epicFor = (b: Item) => epicOf(b, lookups().byId)

/** Every word of the query in the title or id, any case; the lowered text is kept per item. */
export function search(q: string) {
  const d = lookups()
  const words = queryWords(q)
  return items().filter((b) => {
    let text = d.text.get(b.id)
    if (text === undefined) d.text.set(b.id, (text = searchText(b)))
    return words.every((w) => text.includes(w))
  })
}

/** An epic's progress, as the backend counted it when it did. */
export function epicProgress(id: string, done: number, total: number) {
  return state.list?.epics?.[id] ?? { done, total }
}
