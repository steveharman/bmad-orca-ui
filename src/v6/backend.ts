// The v6 backend: reads a v6 project's files directly (v6 has no script to ask). Writes land with bmadui-7e8.5/.6.
import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import type { Backend } from '../backend'
import '../protocol'
import { epicSection, retroFileActions, sprintActions, tasksOf } from './detail'
import { planFiles, readProject, type Reading } from './project'
import { EPIC_STATUSES, STORY_STATUSES } from './statuses'

export const v6: Backend = {
  version: 'v6',

  async list(root) {
    const { items, progress } = await readProject(root)
    // Ready (bmadui-7e8.7 refines it): stories ready for dev, in build order.
    const ready = items.filter((b) => b.kind === 'story' && b.status === 'ready-for-dev').map((b) => b.id)
    return { items, ready, statuses: STORY_STATUSES, epicStatuses: EPIC_STATUSES, epics: progress }
  },

  async show(root, id) {
    const reading = await readProject(root)
    const { items, files } = reading
    const item = items.find((b) => b.id === id)
    if (!item) return null
    if (item.kind === 'epic') return epicDetail(root, item, reading)
    const f = files.get(id)
    if (!f) return { ...item }
    const body = await readFile(join(root, f.file), 'utf8').catch(() => undefined)
    const own = item.outOfSync && f.status ? { fileStatus: f.status } : {}
    if (body === undefined) return { ...item, ...own, file: f.file }
    return { ...item, ...own, file: f.file, body, tasks: tasksOf(f.file, body) }
  },

  async act() {
    return { ok: false, problem: 'failed', error: 'Changes are not available for v6 projects yet.' }
  }
}

/** An epic in full: its part of the epics list, and the action items its retrospective left open. */
async function epicDetail(root: string, item: Item, { sprint, folders }: Reading): Promise<ItemDetail> {
  const num = item.id.replace(/^epic-/, '')
  const detail: ItemDetail = { ...item }
  for (const path of await planFiles(root, folders.planning)) {
    const found = epicSection((await readFile(path, 'utf8').catch(() => '')), num)
    if (found && (!detail.body || found.body.length > detail.body.length)) Object.assign(detail, { file: relative(root, path), bodyLine: found.start, body: found.body })
  }
  const actions = sprint?.top.has('action_items') ? sprintActions(sprint.actionItems, num) : await latestRetroActions(root, folders.implementation, num)
  if (actions.length) detail.retroActions = actions
  return detail
}

/** v6.0: the open items of the epic's latest `epic-N-retro-*.md` (by name; archived `epic-N-retrospective.md` too). */
async function latestRetroActions(root: string, dir: string, num: string) {
  const names = (await readdir(join(root, dir)).catch(() => [] as string[])).filter((n) => new RegExp(`^epic-0*${Number(num)}-retro.*\\.md$`).test(n)).sort()
  const last = names.at(-1)
  return last ? retroFileActions(await readFile(join(root, dir, last), 'utf8').catch(() => '')) : []
}
