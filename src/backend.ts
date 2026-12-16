// Where a BMAD version's reader and writer plug in. The worker asks `backendFor` for the focused workspace's
// backend and gets one shape back whatever the version: the UI never knows which one answered.
import './protocol'
import { detect } from './detect'
import { v6 } from './v6/backend'
import { v7 } from './v7/backend'

export { detect }

/** What part of the project to read: v7's Initiative picker choice ('' = BMAD's active initiative, 'all' = All). Other versions ignore it. */
export type Scope = { initiative?: string }

/** One BMAD version's way of reading and writing a project. `root` is the workspace folder. */
export interface Backend {
  version: BmadVersion
  list(root: string, scope?: Scope): Promise<ListData>
  /** Null when no Item has this id. */
  show(root: string, id: string, scope?: Scope): Promise<ItemDetail | null>
  /** Validated for shape by the worker; the backend checks the status belongs to its version and the tick still matches. `scope` resolves v7's ids. */
  act(root: string, action: ItemAction, scope?: Scope): Promise<ActResult>
  /** The folders, relative to `root`, the project's files live in (as configured; they may not exist): live refresh watches them. */
  watchedFolders(root: string): Promise<string[]>
  /** Set when this workspace's writes are off, saying why (v7 without uv or the ticket script). */
  readOnly?(root: string): Promise<string | undefined>
}

/** The backend of each version. */
const BACKENDS: Record<BmadVersion, Backend> = { v6, v7 }

/** The version a workspace uses: the override when one is chosen, else what its files say. */
export async function versionOf(root: string, choice: VersionChoice = 'auto'): Promise<BmadVersion | null> {
  return choice === 'auto' ? detect(root) : choice
}

/** The backend for a workspace, or null when it has no BMAD project. */
export async function backendFor(root: string, choice: VersionChoice = 'auto'): Promise<Backend | null> {
  const version = await versionOf(root, choice)
  return version ? BACKENDS[version] : null
}
