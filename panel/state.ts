// The panel's state, and what survives a reload: each workspace's view and its last list.
import type { OpenMenu } from './menu.ts'
import { messages } from '../src/i18n.ts'
import { DEFAULT_PREFS, prefsKey as keyOfPrefs, readPrefs, samePrefs } from '../src/model.ts'
import type { Prefs } from '../src/model.ts'
import type { JsonValue, PluginRequestOutput } from 'orca'
import { details } from './data.ts'
import { resetShown } from './views/list.ts'

export const t = () => messages(orca.locale || 'en')

type Problem = { problem?: BmadProblem; error?: string }

export type ListAnswer = PluginRequestOutput<'bmad.list'>

export type ShowAnswer = { item: ItemDetail | null } & Problem

type Tab = 'all' | 'ready' | 'epics'

const DEFAULT_UI = () => ({
  tab: 'all' as Tab,
  query: '',
  openId: null as string | null,
  /** Groups the person folded or unfolded; the others follow `foldedByDefault`. */
  collapsed: {} as Record<string, boolean>,
  epicsOpen: {} as Record<string, boolean>,
  /** The full-screen view's layout, and the filters narrowing it. */
  view: 'board' as 'list' | 'board' | 'epics',
  filters: {} as { status?: string; ready?: boolean }
})

type Ui = ReturnType<typeof DEFAULT_UI>

export type Detail = { id: string; answer: ShowAnswer }

export const state = {
  /** The workspace path the view and its cache belong to; undefined until one is known. */
  ws: undefined as string | null | undefined,
  ui: DEFAULT_UI(),
  /** What the person leaves out of view, shared by the panel and the full-screen view; kept apart from `ui`, which each keeps its own. */
  prefs: { ...DEFAULT_PREFS } as Prefs,
  /** The BMAD version the worker reads the workspace as: the Version override, else what detection found. */
  bmad: null as BmadVersion | null,
  /** Why changes are off in this workspace (v7 without uv or its ticket script), as bmad.workspace says. */
  readOnly: undefined as string | undefined,
  list: null as ListAnswer | null,
  loadedAt: null as number | null,
  detail: null as Detail | null,
  reloading: 0,
  busy: false,
  outcome: null as ({ notice?: string } & Problem) | null,
  cursor: null as string | null,
  secs: {} as Record<string, boolean>,
  /** The open popup menu, if any. */
  menu: null as OpenMenu | null
}

/** Which view the main area shows. */
export type Route = 'list' | 'detail'

/** Why every write control is disabled, or undefined when changes are on: the list's word, else the workspace's. */
export const writesOff = (): string | undefined => state.list?.readOnly ?? state.readOnly

export const routeOf = (): Route => (state.ui.openId ? 'detail' : 'list')

// Each workspace keeps its own view and its last answers, so the panel opens on them at once.
/** In the middle of Orca: board.html, the editor's page, marks itself wide; panels and editors get the same API, so nothing else tells them apart. */
export const WIDE = document.documentElement.dataset.layout === 'wide'
// The full-screen view keeps its own view (tab, open item) apart from the panel's.
const CACHE_KEY = WIDE ? 'cache:board' : 'cache'

type Saved = { ui: Ui; list: ListAnswer | null; loadedAt: number | null; detail: Detail | null }

let cache: { last: string | null; byWs: Record<string, Saved> } = { last: null, byWs: {} }

let saveTimer: ReturnType<typeof setTimeout> | undefined

export function save() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    if (state.ws === undefined) return
    cache.last = state.ws
    const here = state.ws ?? ''
    // Re-inserted last, so the oldest workspace comes first; the list itself lives under its own key.
    delete cache.byWs[here]
    cache.byWs[here] = { ui: state.ui, list: null, loadedAt: state.loadedAt, detail: state.detail }
    // shortcut: keeps the 8 most recent workspaces; enough for one person's day.
    const keys = Object.keys(cache.byWs)
    for (const k of keys.slice(0, Math.max(0, keys.length - 8))) {
      delete cache.byWs[k]
      orca.storage.delete(listKey(k)).catch(() => {})
    }
    orca.storage.set(CACHE_KEY, cache as unknown as JsonValue).catch(() => {})
  }, 300)
}

/** The plugin's per-workspace preferences: Hide done, the filter, the Version override and the Initiative choice (which the worker reads too). */
const prefsKey = () => keyOfPrefs(state.ws ?? '')

/** Reads the workspace's preferences; the other view may have changed them since. Returns whether they differ. */
export async function loadPrefs() {
  if (state.ws === undefined) return false
  await prefsWrite
  const key = prefsKey()
  let raw: unknown = null
  try {
    raw = await orca.storage.get(key)
  } catch {
    // Unreadable: the defaults stand.
  }
  if (key !== prefsKey()) return false
  const next = readPrefs(raw)
  const same = samePrefs(next, state.prefs)
  state.prefs = next
  return !same
}

let prefsWrite: Promise<unknown> = Promise.resolve()

/** Changes some preferences at once, and keeps them for this workspace: the stored record is read and only the changed fields written, so the other view's change survives. Resolves once written. */
export function setPrefs(change: Partial<Prefs>): Promise<unknown> {
  state.prefs = { ...state.prefs, ...change }
  const key = prefsKey()
  const write = async () => {
    let raw: unknown = null
    try {
      raw = await orca.storage.get(key)
    } catch {
      // Unreadable: the change is written over the defaults.
    }
    // Fields this version does not know are kept as they were: a later one may have written them.
    const stored = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, JsonValue>) : {}
    await orca.storage.set(key, { ...stored, ...readPrefs(raw), ...change } as unknown as JsonValue)
  }
  prefsWrite = prefsWrite.then(write).catch(() => {})
  return prefsWrite
}

const listKey = (ws: string) => `list:${ws}`

/** The worker's revision of the list, or a cheap stand-in for a list without one. */
const signature = (a: ListAnswer) => a.revision ?? `${a.problem ?? ''}|${a.items.length}|${a.ready.length}`

let storedSignature = ''

/** Keeps the list for the next start; a large list is written only when it changed, not on every press. */
export function storeList() {
  const a = state.list
  if (!a || state.ws === undefined) return
  const sig = signature(a)
  if (sig === storedSignature) return
  storedSignature = sig
  orca.storage.set(listKey(state.ws ?? ''), a as unknown as JsonValue).catch(() => {})
}

export function useWorkspace(ws: string | null) {
  if (ws === state.ws) return false
  if (state.ws !== undefined) cache.byWs[state.ws ?? ''] = { ui: state.ui, list: state.list, loadedAt: state.loadedAt, detail: state.detail }
  const saved = cache.byWs[ws ?? '']
  state.ws = ws
  state.ui = { ...DEFAULT_UI(), ...(saved?.ui ?? {}) }
  state.prefs = { ...DEFAULT_PREFS }
  state.bmad = saved?.list?.bmad ?? null
  state.readOnly = saved?.list?.readOnly
  state.list = saved?.list ?? null
  state.loadedAt = saved?.loadedAt ?? null
  state.detail = saved?.detail ?? null
  state.menu = null
  state.cursor = null
  resetShown()
  details.clear()
  return true
}

/** Opens on the last workspace's view and list, as they were saved. */
export async function restore() {
  try {
    const saved = await orca.storage.get(CACHE_KEY)
    if (saved && typeof saved === 'object' && 'byWs' in saved) cache = saved as unknown as typeof cache
  } catch {
    // No cache: the panel loads as on a first run.
  }
  if (cache.last === null || cache.last === undefined) return
  useWorkspace(cache.last)
  await loadPrefs()
  try {
    const list = await orca.storage.get(listKey(cache.last))
    if (list && typeof list === 'object' && 'items' in list) state.list = list as unknown as ListAnswer
    if (state.list) storedSignature = signature(state.list)
  } catch {
    // No stored list: the skeleton shows until the worker answers.
  }
}
