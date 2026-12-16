// The panel's model under the statuses a v6 project's list declares: side panel groups by category, board columns by native status.
import { cp, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as model from '../model.ts'
import * as main from '../worker.ts'

const FIXTURES = fileURLToPath(new URL('../../test/fixtures/', import.meta.url))

/** The statuses bmad.list declares for a copy of fixture `name`, as the panel receives them. */
async function declared(name: string): Promise<{ statuses: StatusDef[]; epicStatuses: StatusDef[] }> {
  const dir = await mkdtemp(join(tmpdir(), `bmad-ui-${name}-`))
  await cp(join(FIXTURES, name), dir, { recursive: true })
  const host = mockHost({
    results: {
      'workspace.readContext': { branch: 'main', displayName: 'w', terminals: [], workspaceId: `r::${dir}` },
      'workspace.list': { workspaces: [{ id: `r::${dir}`, kind: 'worktree', name: 'w', path: dir, branch: 'main', hostId: null }], truncated: false }
    }
  })
  const worker = await mountWorker(main, { host })
  try {
    const list = await worker.request('bmad.list')
    assert.equal(list.problem, undefined, list.error ?? '')
    return { statuses: list.statuses ?? [], epicStatuses: list.epicStatuses ?? [] }
  } finally {
    await worker.deactivate()
    await rm(dir, { recursive: true, force: true })
  }
}

const v6 = await declared('v6.0')

const story = (id: string, status: string): Item => ({ id, kind: 'story', title: id, status, epic: 'epic-1' })

test('v6 statuses fall in their categories', () => {
  model.useStatuses(v6.statuses, v6.epicStatuses)
  assert.equal(model.categoryOf('backlog'), 'todo')
  assert.equal(model.categoryOf('ready-for-dev'), 'todo')
  assert.equal(model.categoryOf('in-progress'), 'doing')
  assert.equal(model.categoryOf('review'), 'review')
  assert.equal(model.categoryOf('done'), 'done')
})

test('v6 board columns are its native statuses in order', () => {
  model.useStatuses(v6.statuses, v6.epicStatuses)
  assert.deepEqual(model.statusNames(), ['backlog', 'ready-for-dev', 'in-progress', 'review', 'done'])
  assert.deepEqual(model.boardColumns(model.statusNames(), [], true).shown, ['backlog', 'ready-for-dev', 'in-progress', 'review'])
})

test('the side panel groups v6 stories by category', () => {
  model.useStatuses(v6.statuses, v6.epicStatuses)
  const groups = new Map(model.sections([story('a', 'backlog'), story('b', 'ready-for-dev'), story('c', 'in-progress'), story('d', 'review'), story('e', 'done')]))
  assert.deepEqual(groups.get('todo')?.map((b) => b.id), ['a', 'b'])
  assert.deepEqual(groups.get('doing')?.map((b) => b.id), ['c'])
  assert.deepEqual(groups.get('review')?.map((b) => b.id), ['d'])
  assert.deepEqual(groups.get('done')?.map((b) => b.id), ['e'])
})

test('an epic’s progress counts its done stories over all its stories', () => {
  model.useStatuses(v6.statuses, v6.epicStatuses)
  const epic: Item = { id: 'epic-1', kind: 'epic', title: 'E', status: 'in-progress' }
  const { epics } = model.byEpic([epic, story('a', 'done'), story('b', 'review'), story('c', 'done')])
  assert.equal(epics[0].done, 2)
  assert.equal(epics[0].children.length, 3)
})
