// The check every write makes before it touches a file: the file, links followed, lies inside the workspace.
import { realpath } from 'node:fs/promises'
import { isAbsolute, relative } from 'node:path'

/** A file inside the workspace: its real path, and that path relative to the workspace. */
export type WorkspaceFile = { real: string; rel: string }

/**
 * Where `path` really is once links are followed, when that is inside the workspace `root` (itself resolved):
 * `missing` when there is no such file, `outside` when it resolves out of the workspace (or is the workspace itself).
 */
export async function insideWorkspace(root: string, path: string): Promise<WorkspaceFile | 'missing' | 'outside'> {
  const real = await realpath(path).catch(() => null)
  if (real === null) return 'missing'
  const rel = relative(await realpath(root), real)
  return rel === '' || rel.startsWith('..') || isAbsolute(rel) ? 'outside' : { real, rel }
}
