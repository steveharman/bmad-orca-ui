// Live refresh: watches the focused workspace's BMAD folders and says so, once per burst of writes.
// The worker decides which workspace to follow; this file only knows folders and a callback.
import { watch } from 'node:fs'
import type { FSWatcher } from 'node:fs'
import { stat } from 'node:fs/promises'
import { isAbsolute, join, relative, sep } from 'node:path'
import { outputFolder } from './detect'
import './protocol'
import { foldersOf } from './v6/project'

/** Quiet time after the last write before reloading; a steady stream of writes still reloads every MAX_WAIT. */
const QUIET = 300
const MAX_WAIT = 1500

const isDir = (path: string) => stat(path).then((s) => s.isDirectory(), () => false)

/** The folders a version's project lives in, relative to `root`: its config (`_bmad`) and its output folders. Only those that exist, none inside another. */
export async function foldersToWatch(root: string, version: BmadVersion | null): Promise<string[]> {
  const wanted = ['_bmad']
  if (version === 'v6') {
    const { planning, implementation } = await foldersOf(root)
    wanted.push(planning, implementation)
  } else if (version === 'v7') wanted.push(await outputFolder(root))
  // A configured folder outside the workspace is not watched: the worker reads only inside it.
  const inside = wanted.filter((f) => f && !isAbsolute(f) && !relative(root, join(root, f)).startsWith('..'))
  const existing = (await Promise.all(inside.map(async (f) => ((await isDir(join(root, f))) ? f : null)))).filter((f): f is string => f !== null)
  const unique = [...new Set(existing.map((f) => relative(root, join(root, f))))].sort()
  return unique.filter((f) => !unique.some((o) => o !== f && (o === '' || f.startsWith(o + sep))))
}

/** One workspace's watch at a time: `follow` moves it, `stop` ends it. `onChange(root)` runs once per burst. */
export function watcher(onChange: (root: string) => void) {
  let root: string | null = null
  let key = ''
  let watchers: FSWatcher[] = []
  let timer: ReturnType<typeof setTimeout> | undefined
  let first = 0

  const clear = () => {
    for (const w of watchers) w.close()
    watchers = []
    clearTimeout(timer)
    timer = undefined
  }

  const changed = (at: string) => {
    if (at !== root) return
    const now = Date.now()
    if (!timer) first = now
    clearTimeout(timer)
    timer = setTimeout(() => {
      timer = undefined
      if (at === root) onChange(at)
    }, Math.max(0, Math.min(QUIET, first + MAX_WAIT - now)))
  }

  return {
    /** Watches `folders` (relative) of `next`, or nothing when `next` is null; the same watch again changes nothing. */
    follow(next: string | null, folders: string[]) {
      const k = next ? `${next}\n${folders.join('\n')}` : ''
      if (k === key) return
      clear()
      root = next
      key = k
      if (!next) return
      for (const f of folders) {
        try {
          const w = watch(join(next, f), { recursive: true }, () => changed(next))
          // A folder deleted under the watch: the next list (or workspace change) sets it up again.
          w.on('error', () => {
            w.close()
            key = ''
          })
          watchers.push(w)
        } catch {
          key = ''
        }
      }
    },
    stop() {
      clear()
      root = null
      key = ''
    }
  }
}
