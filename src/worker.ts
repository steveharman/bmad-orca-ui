// Reads and writes the focused workspace's BMAD project; panels cannot touch files or run processes, the worker can.
// Which version's backend answers is decided in ./backend.ts; this file is the requests and their checks.
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { constants } from 'node:fs'
import { appendFile, mkdir, open, readFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, normalize, resolve } from 'node:path'
import { promisify } from 'node:util'
import type { OrcaWorkerApi } from 'orca/worker'
import { backendFor, versionOf } from './backend'
import type { Scope } from './backend'
import { prefsKey, readPrefs } from './model'
import './protocol'
import { foldersToWatch, watcher } from './watch'

const run = promisify(execFile)

/** Orca refuses answers holding `undefined`; a JSON round trip drops those keys. */
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value))

type Workspace = { id: string; kind: string; name: string; path: string; branch: string | null; hostId: string | null }

async function focused(orca: OrcaWorkerApi): Promise<Workspace | null> {
  const ctx = await orca.host.call('workspace.readContext')
  if (!ctx) return null
  const { workspaces } = await orca.host.call('workspace.list')
  // readContext's workspaceId is the id workspace.list gives: the only sure match, since many repos sit on `main` named `main`.
  const byId = ctx.workspaceId ? workspaces.find((w) => w.id === ctx.workspaceId) : undefined
  if (byId) return byId
  // Without an id, readContext has no path: match on branch, and on name when several repos share a branch.
  const sameBranch = workspaces.filter((w) => w.branch === ctx.branch)
  return sameBranch.find((w) => w.name === ctx.displayName) ?? sameBranch[0] ?? null
}

const git = async (cwd: string, args: string[]) => (await run('git', args, { cwd, timeout: 30_000 })).stdout

/** Each workspace's repository: git's common directory, the same for every worktree. Outside git, the folder itself. */
const projectFor = new Map<string, string>()
async function projectOf(cwd: string): Promise<string> {
  const known = projectFor.get(cwd)
  if (known) return known
  const dir = (await git(cwd, ['rev-parse', '--path-format=absolute', '--git-common-dir']).catch(() => '')).trim() || cwd
  projectFor.set(cwd, dir)
  return dir
}

/** The Version override of a workspace: the panel keeps it in the plugin's per-workspace preferences, which the worker shares. Read on every request, so a change counts at once. */
async function choiceOf(orca: OrcaWorkerApi, ws: Workspace): Promise<VersionChoice> {
  return (await prefsOf(orca, ws)).version
}

/** The workspace's preferences as the panel saved them: the worker reads the Version override and the Initiative choice. */
async function prefsOf(orca: OrcaWorkerApi, ws: Workspace) {
  return readPrefs(await orca.storage.get(prefsKey(ws.path)).catch(() => null))
}

/** The part of the project the panel shows: the Initiative picker's choice (v7). */
const scopeOf = async (orca: OrcaWorkerApi, ws: Workspace): Promise<Scope> => ({ initiative: (await prefsOf(orca, ws)).initiative })

/** A thrown error as a problem: `refused` when it says so (v7's ticket script refusing, in its own words), else `failed`. */
const failed = (err: unknown) => ({
  problem: (err as { problem?: unknown })?.problem === 'refused' ? ('refused' as const) : ('failed' as const),
  error: ((err as Error)?.message ?? String(err)).trim()
})
const invalid = (error: string): ActResult => ({ ok: false, problem: 'failed', error })
const noWorkspace = { ok: false, problem: 'no-workspace' as const }
const noProject = { ok: false, problem: 'no-project' as const }

/** A short one-line value: an id, a status name. */
const isValue = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= 200 && !/[\n\r]/.test(v)

/** A file inside the workspace, named relative to it: never absolute, never a way out. */
export const isInside = (file: unknown): file is string =>
  typeof file === 'string' && file.length > 0 && file.length <= 1000 && !isAbsolute(file) && !normalize(file).split(/[\\/]/).includes('..')

/** Why an action is malformed, or null when its shape is sound; what it means is the backend's to check. */
export function malformed(a: ItemAction): string | null {
  if (!a || !isValue(a.id)) return 'Which item?'
  if (a.action === 'status' || a.action === 'epic-status') return isValue(a.value) ? null : 'Invalid status.'
  if (a.action !== 'tick') return 'Unknown action.'
  const t = a.tick
  if (!t || !isInside(t.file)) return 'Invalid file.'
  if (!Number.isInteger(t.line) || t.line < 1) return 'Invalid line.'
  if (typeof t.text !== 'string' || t.text.length > 10_000 || /[\n\r]/.test(t.text) || typeof t.done !== 'boolean') return 'Invalid task.'
  return null
}

/** The file the board editor opens on: Orca only shows a plugin in its middle as the editor of a file. */
export const BOARD_FILE = '.bmad-board'

/** Creates the board file once and keeps it out of git through the local, never committed `info/exclude`. */
async function boardFile(root: string): Promise<string> {
  const file = join(root, BOARD_FILE)
  // Never through a link: a repository could ship `.bmad-board` pointing anywhere, and this would create that file.
  await (await open(file, constants.O_WRONLY | constants.O_CREAT | constants.O_APPEND | constants.O_NOFOLLOW)).close()
  const ignored = await git(root, ['check-ignore', '-q', '--', BOARD_FILE]).then(() => true, () => false)
  if (!ignored) {
    // In a worktree `.git` is a file: git names the shared exclude file itself. Outside git there is nothing to exclude from.
    const path = (await git(root, ['rev-parse', '--git-path', 'info/exclude']).catch(() => '')).trim()
    if (!path) return file
    const exclude = resolve(root, path)
    await mkdir(dirname(exclude), { recursive: true })
    const text = await readFile(exclude, 'utf8').catch(() => '')
    await appendFile(exclude, `${text && !text.endsWith('\n') ? '\n' : ''}/${BOARD_FILE}\n`)
  }
  return file
}

/** The live-refresh watch of the running worker; `deactivate` stops it. */
let live: { stop(): void } | null = null

export function deactivate(): void {
  live?.stop()
  live = null
}

/** Watches the focused workspace's BMAD folders and tells every open panel to reload when files there change. */
function liveRefresh(orca: OrcaWorkerApi) {
  deactivate()
  let stopped = false
  const watch = watcher((root) => orca.panels.post('bmad.changed', { workspace: root }))
  live = { stop: () => ((stopped = true), watch.stop()) }
  let following: Promise<void> = Promise.resolve()
  // One move at a time, in order: the last workspace asked for wins.
  return () =>
    (following = following
      .then(async () => {
        const ws = await focused(orca)
        if (stopped) return
        if (!ws) return watch.follow(null, [])
        const backend = await backendFor(ws.path, await choiceOf(orca, ws)).catch(() => null)
        const folders = await foldersToWatch(ws.path, backend)
        if (!stopped) watch.follow(ws.path, folders)
      })
      .catch((err) => orca.log(`live refresh: ${(err as Error)?.message ?? err}`)))
}

/** Each workspace's writes, one at a time: two quick drags must not both edit a file they each read before the other wrote. */
const writing = new Map<string, Promise<unknown>>()
function oneAtATime<T>(root: string, write: () => Promise<T>): Promise<T> {
  const next = (writing.get(root) ?? Promise.resolve()).then(write)
  const tail = next.catch(() => {})
  writing.set(root, tail)
  void tail.then(() => writing.get(root) === tail && writing.delete(root))
  return next
}

export default function activate(orca: OrcaWorkerApi): void {
  const follow = liveRefresh(orca)
  // Orca first sends the current context, then each switch; the list also checks, as the config may have moved the folders.
  orca.events.on('workspace.changed', follow)

  orca.panels.handle('bmad.list', async (input) => {
    const ws = await focused(orca)
    if (!ws) return { workspace: null, items: [], ready: [], problem: 'no-workspace' as const }
    void follow()
    try {
      const choice = await choiceOf(orca, ws)
      const backend = await backendFor(ws.path, choice)
      if (!backend) return { workspace: ws.path, items: [], ready: [], problem: 'no-project' as const }
      const [data, project] = await Promise.all([backend.list(ws.path, await scopeOf(orca, ws)), projectOf(ws.path)])
      // The panel already has this exact answer: say so instead of sending the whole list again.
      const revision = createHash('sha1').update(`${ws.path}\n${backend.version}\n${JSON.stringify(data)}`).digest('hex').slice(0, 16)
      if (input?.since === revision) return { workspace: ws.path, items: [], ready: [], bmad: backend.version, revision, unchanged: true, project }
      return plain({ ...data, workspace: ws.path, bmad: backend.version, revision, project })
    } catch (err) {
      return { workspace: ws.path, items: [], ready: [], ...failed(err) }
    }
  })

  orca.panels.handle('bmad.workspace', async () => {
    const ws = await focused(orca)
    if (!ws) return { workspace: null, bmad: null, choice: 'auto' as const }
    const choice = await choiceOf(orca, ws)
    const bmad = await versionOf(ws.path, choice).catch(() => null)
    // Why changes are off here (v7 without uv or its ticket script), for the panel to say and to disable every write control.
    const readOnly = bmad ? await (await backendFor(ws.path, choice))?.readOnly?.(ws.path).catch(() => undefined) : undefined
    return { workspace: ws.path, bmad, choice, ...(readOnly ? { readOnly } : {}), ...(bmad ? {} : { problem: 'no-project' as const }) }
  })

  orca.panels.handle('bmad.show', async ({ id }) => {
    const ws = await focused(orca)
    if (!ws) return { item: null, problem: 'no-workspace' as const }
    try {
      const backend = await backendFor(ws.path, await choiceOf(orca, ws))
      if (!backend) return { item: null, problem: 'no-project' as const }
      if (!isValue(id)) return { item: null, problem: 'not-found' as const }
      const item = await backend.show(ws.path, id, await scopeOf(orca, ws))
      return item ? plain({ item }) : { item: null, problem: 'not-found' as const }
    } catch (err) {
      return { item: null, ...failed(err) }
    }
  })

  orca.panels.handle('bmad.open', async ({ id }): Promise<ActResult> => {
    const ws = await focused(orca)
    if (!ws) return noWorkspace
    try {
      const backend = await backendFor(ws.path, await choiceOf(orca, ws))
      if (!backend) return noProject
      // The item's file, then (v7) its Plan's, so the Plan ends up in front.
      const item = isValue(id) ? await backend.show(ws.path, id, await scopeOf(orca, ws)) : null
      const files = [item?.file, item?.plan?.file].filter((f): f is string => isInside(f))
      if (!files.length) return { ok: false, problem: 'not-found' }
      for (const path of files) await orca.host.call('editor.open', { workspaceId: ws.id, path })
      return { ok: true }
    } catch (err) {
      return { ok: false, ...failed(err) }
    }
  })

  orca.panels.handle('bmad.act', async (action): Promise<ActResult> => {
    const why = malformed(action)
    if (why) return invalid(why)
    const ws = await focused(orca)
    if (!ws) return noWorkspace
    try {
      const backend = await backendFor(ws.path, await choiceOf(orca, ws))
      if (!backend) return noProject
      const readOnly = await backend.readOnly?.(ws.path)
      if (readOnly) return { ok: false, problem: 'read-only', error: readOnly }
      // Every version's writer sits behind this one request: the backend checks the status is its version's and writes.
      const scope = await scopeOf(orca, ws)
      return plain(await oneAtATime(ws.path, () => backend.act(ws.path, action, scope)))
    } catch (err) {
      return { ok: false, ...failed(err) }
    }
  })

  orca.panels.handle('bmad.board', async () => {
    const ws = await focused(orca)
    if (!ws) return noWorkspace
    try {
      await boardFile(ws.path)
      await orca.host.call('editor.open', { workspaceId: ws.id, path: BOARD_FILE })
      return { ok: true }
    } catch (err) {
      return { ok: false, ...failed(err) }
    }
  })
}
