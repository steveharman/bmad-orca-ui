// Where a BMAD version's reader and writer plug in. The worker asks `backendFor` for the focused workspace's
// backend and gets one shape back whatever the version: the UI never knows which one answered.
import './protocol'

/** One BMAD version's way of reading and writing a project. `root` is the workspace folder. */
export interface Backend {
  version: BmadVersion
  list(root: string): Promise<ListData>
  /** Null when no Item has this id. */
  show(root: string, id: string): Promise<ItemDetail | null>
  /** Validated for shape by the worker; the backend checks the status belongs to its version and the tick still matches. */
  act(root: string, action: ItemAction): Promise<ActResult>
  /** Set when this workspace's writes are off, saying why (v7 without uv or the ticket script). */
  readOnly?(root: string): Promise<string | undefined>
}

/**
 * The BMAD version a workspace's files say it uses, or null when it holds no BMAD project.
 * Detection lands with bmadui-7e8.2: until then no workspace reads as a BMAD project.
 */
export async function detect(_root: string): Promise<BmadVersion | null> {
  return null
}

/** The backend of each version: v6 lands with bmadui-7e8.3, v7 with bmadui-7e8.10. */
const BACKENDS: Partial<Record<BmadVersion, Backend>> = {}

/** The version a workspace uses: the override when one is chosen, else what its files say. */
export async function versionOf(root: string, choice: VersionChoice = 'auto'): Promise<BmadVersion | null> {
  return choice === 'auto' ? detect(root) : choice
}

/** The backend for a workspace, or null when it has no BMAD project or its version has no backend yet. */
export async function backendFor(root: string, choice: VersionChoice = 'auto'): Promise<Backend | null> {
  const version = await versionOf(root, choice)
  return version ? (BACKENDS[version] ?? null) : null
}
