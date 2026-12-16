// The v6 backend: reads a v6 project's files directly (v6 has no script to ask). Status writes are in ./write.ts; ticks go through ../tick.ts.
import { readdir, readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import type { Backend } from '../backend'
import '../protocol'
import { epicSection, retroFileActions, sprintActions, tasksOf } from './detail'
import { epicsListFiles, foldersOf, readProject, type Reading } from './project'
import { readyOf } from './ready'
import { EPIC_STATUSES, STORY_STATUSES } from './statuses'
import { setStatus } from './write'
import { tickLine } from '../tick'

export const v6: Backend = {
  version: 'v6',

  async watchedFolders(root) {
    const { planning, implementation } = await foldersOf(root)
    return [planning, implementation]
  },

  async list(root) {
    const { items, progress, sprint } = await readProject(root)
    return { items, ready: readyOf(items, (sprint?.development ?? []).map((e) => e.key)), statuses: STORY_STATUSES, epicStatuses: EPIC_STATUSES, epics: progress }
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

  async act(root, action) {
    if (action.action === 'tick') return tick(root, action)
    return setStatus(root, action)
  }
}

/** A tick on one of a story's Tasks: only lines under its story file's Tasks heading. */
async function tick(root: string, action: ItemAction): Promise<ActResult> {
  const t = action.tick!
  const { items, files } = await readProject(root)
  const item = items.find((b) => b.id === action.id)
  if (!item) return { ok: false, problem: 'not-found' }
  const f = files.get(action.id)
  if (item.kind !== 'story' || !f || f.file !== t.file) return { ok: false, problem: 'failed', error: `${t.file} is not ${action.id}’s story file.` }
  return tickLine(root, t, (text, line) => tasksOf(t.file, text).some((x) => x.line === line))
}

/** An epic in full: its part of the epics list, and the action items its retrospective left open. */
async function epicDetail(root: string, item: Item, { sprint, folders }: Reading): Promise<ItemDetail> {
  const num = item.id.replace(/^epic-/, '')
  const detail: ItemDetail = { ...item }
  for (const path of await epicsListFiles(root, folders.planning)) {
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
