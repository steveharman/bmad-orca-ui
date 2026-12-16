// The v6 backend: reads a v6 project's files directly (v6 has no script to ask). Status writes are in ./write.ts; ticks land with bmadui-7e8.6.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Backend } from '../backend'
import '../protocol'
import { readProject } from './project'
import { EPIC_STATUSES, STORY_STATUSES } from './statuses'
import { setStatus } from './write'

export const v6: Backend = {
  version: 'v6',

  async list(root) {
    const { items, progress } = await readProject(root)
    // Ready (bmadui-7e8.7 refines it): stories ready for dev, in build order.
    const ready = items.filter((b) => b.kind === 'story' && b.status === 'ready-for-dev').map((b) => b.id)
    return { items, ready, statuses: STORY_STATUSES, epicStatuses: EPIC_STATUSES, epics: progress }
  },

  async show(root, id) {
    const { items, files } = await readProject(root)
    const item = items.find((b) => b.id === id)
    if (!item) return null
    const f = files.get(id)
    if (!f) return { ...item }
    const body = await readFile(join(root, f.file), 'utf8').catch(() => undefined)
    return { ...item, file: f.file, ...(body === undefined ? {} : { body }) }
  },

  async act(root, action) {
    if (action.action === 'tick') return { ok: false, problem: 'failed', error: 'Ticking tasks is not available for v6 projects yet.' }
    return setStatus(root, action)
  }
}
