// The statuses a v7 project's list declares, through the panel's model: which side panel group, which board column, what Hide done hides.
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

const v7 = await declared('v7')
model.useStatuses(v7.statuses, v7.epicStatuses)

const story = (id: string, status: string): Item => ({ id, kind: 'story', title: `Story ${id}`, status })

test('each v7 status falls in its category', () => {
  const category = Object.fromEntries(model.statusNames().map((s) => [s, model.categoryOf(s)]))
  assert.deepEqual(category, {
    planned: 'todo',
    draft: 'todo',
    'ready-for-dev': 'todo',
    'in-progress': 'doing',
    'in-review': 'review',
    built: 'review',
    done: 'done',
    blocked: 'blocked',
    dropped: 'dropped'
  })
})

test('the side panel puts blocked and dropped stories in groups of their own, not with To do or Done', () => {
  const statuses = model.statusNames()
  const groups = model.sections(statuses.map((s) => story(s, s)))
  assert.deepEqual(
    groups.map(([k, l]) => `${k}: ${l.map((b) => b.id).join(' ')}`),
    ['doing: in-progress', 'review: in-review built', 'todo: planned draft ready-for-dev', 'blocked: blocked', 'dropped: dropped', 'done: done']
  )
})

test('the board has a column per v7 status, and only done is a done column', () => {
  const { full, shown } = model.boardColumns(model.statusNames(), [], true)
  assert.equal(full.length, 9)
  assert.deepEqual(full.filter((s) => !shown.includes(s)), ['done'])
})
