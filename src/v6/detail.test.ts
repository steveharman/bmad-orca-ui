// v6 story and epic detail, asked of the worker as the panel asks it (bmad.show, bmad.open), on copies of the v6 fixtures.
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from '../worker'

const FIXTURES = fileURLToPath(new URL('../../test/fixtures/', import.meta.url))

const focusOn = (path: string) =>
  mockHost({
    results: {
      'workspace.readContext': { branch: 'main', displayName: 'w', terminals: [], workspaceId: `r::${path}` },
      'workspace.list': { workspaces: [{ id: `r::${path}`, kind: 'worktree', name: 'w', path, branch: 'main', hostId: null }], truncated: false },
      'editor.open': { opened: true }
    }
  })

/** Runs `use` against a worker focused on a fresh copy of fixture `name`. */
async function withProject<T>(name: string, use: (worker: Awaited<ReturnType<typeof mountWorker>>, host: ReturnType<typeof mockHost>, dir: string) => Promise<T>) {
  const dir = await mkdtemp(join(tmpdir(), `bmad-ui-${name}-`))
  await cp(join(FIXTURES, name), dir, { recursive: true })
  const host = focusOn(dir)
  const worker = await mountWorker(main, { host })
  try {
    return await use(worker, host, dir)
  } finally {
    await worker.deactivate()
    await rm(dir, { recursive: true, force: true })
  }
}

const show = async (worker: Awaited<ReturnType<typeof mountWorker>>, id: string) => {
  const answer = await worker.request('bmad.show', { id })
  assert.equal(answer.problem, undefined, answer.error ?? '')
  return answer.item!
}

test('a classic story lists its Tasks and Subtasks with file, line and text as read', async () => {
  await withProject('v6.0', async (worker) => {
    const s = await show(worker, '2-1-personality-system')
    const file = '_bmad-output/implementation-artifacts/2-1-personality-system.md'
    assert.equal(s.file, file)
    assert.match(s.body ?? '', /^# Story 2.1: Personality System/)
    assert.deepEqual(s.tasks, [
      { file, line: 20, text: '- [x] Task 1: Species-to-profile table (AC: #1, #2)', done: true, depth: 0 },
      { file, line: 21, text: '  - [x] Subtask 1.1: Create `src/plants/personality.ts` with the profile table', done: true, depth: 1 },
      { file, line: 22, text: '  - [x] Subtask 1.2: Add the "curious" fallback', done: true, depth: 1 },
      { file, line: 23, text: '- [ ] Task 2: Persist the profile (AC: #1)', done: false, depth: 0 },
      { file, line: 24, text: '  - [x] Subtask 2.1: Add `personality` column and migration', done: true, depth: 1 },
      { file, line: 25, text: '  - [ ] Subtask 2.2: Assign the profile in `src/plants/create.ts`', done: false, depth: 1 },
      { file, line: 26, text: '- [ ] Task 3: Tests (AC: #1, #2)', done: false, depth: 0 },
      { file, line: 27, text: '  - [ ] Subtask 3.1: Unit-test known and unknown species', done: false, depth: 1 }
    ])
  })
})

test('a v6.12 spec story lists its Execution tasks, not its acceptance criteria', async () => {
  await withProject('v6.12', async (worker) => {
    const s = await show(worker, '2-1-personality-system')
    assert.deepEqual(
      s.tasks?.map((t) => [t.line, t.done, t.depth]),
      [[44, true, 0], [45, true, 0], [46, false, 0], [47, false, 0]]
    )
    assert.equal(s.tasks?.[2].text, '- [ ] `src/plants/create.ts` -- assign profile on create -- every new plant gets a profile')
  })
})

test('an out-of-sync story shows Sprint status’s value, and says what its file says', async () => {
  await withProject('v6.0', async (worker) => {
    const s = await show(worker, '2-1-personality-system')
    assert.equal(s.status, 'in-progress')
    assert.equal(s.outOfSync, true)
    assert.equal(s.fileStatus, 'ready-for-dev')
    const inSync = await show(worker, '1-1-user-authentication')
    assert.equal(inSync.outOfSync, undefined)
    assert.equal(inSync.fileStatus, undefined)
  })
})

test('Open in editor opens the story file in Orca; a story with no file yet has nothing to open', async () => {
  await withProject('v6.0', async (worker, host, dir) => {
    assert.deepEqual(await worker.request('bmad.open', { id: '2-1-personality-system' }), { ok: true })
    assert.deepEqual(host.callsOf('editor.open'), [{ workspaceId: `r::${dir}`, path: '_bmad-output/implementation-artifacts/2-1-personality-system.md' }])
    assert.equal((await worker.request('bmad.open', { id: '2-2-chat-interface' })).problem, 'not-found')
    assert.equal(host.callsOf('editor.open').length, 1)
  })
})

test('v6.12: an epic shows its shard of the epics list, its retrospective and its open action items', async () => {
  await withProject('v6.12', async (worker) => {
    const e = await show(worker, 'epic-1')
    assert.equal(e.retrospective, 'done')
    assert.equal(e.file, '_bmad-output/planning-artifacts/epics/epic-1-plant-tracking-foundation.md')
    assert.equal(e.bodyLine, 1)
    assert.match(e.body ?? '', /^# Epic 1: Plant Tracking Foundation\n/)
    assert.deepEqual(e.retroActions, [
      { text: 'Add error-handling review to the code review checklist', status: 'open' },
      { text: 'Seed the plant species catalog before Epic 2 personality work', status: 'in-progress' }
    ])
    const two = await show(worker, 'epic-2')
    assert.equal(two.retrospective, 'optional')
    assert.equal(two.retroActions, undefined)
  })
})

test('v6.12: a done action item is no longer listed', async () => {
  await withProject('v6.12', async (worker, _host, dir) => {
    const file = join(dir, '_bmad-output/implementation-artifacts/sprint-status.yaml')
    await writeFile(file, (await readFile(file, 'utf8')).replace('status: in-progress', 'status: done'))
    assert.deepEqual((await show(worker, 'epic-1')).retroActions?.map((a) => a.status), ['open'])
  })
})

test('v6.0: an epic shows its section of epics.md and the open items of its latest retrospective file', async () => {
  await withProject('v6.0', async (worker) => {
    const e = await show(worker, 'epic-1')
    assert.equal(e.file, '_bmad-output/planning-artifacts/epics.md')
    assert.equal(e.bodyLine, 52)
    assert.match(e.body ?? '', /^## Epic 1: Plant Tracking Foundation\n[\s\S]*### Story 1.3: Plant Data Model/)
    assert.ok(!/Epic 2/.test(e.body ?? ''))
    assert.deepEqual(e.retroActions, [
      { text: 'Add error-handling review to the code review checklist', status: 'open' },
      { text: 'Extract shared password validation into `src/auth/validation.ts`', status: 'open' },
      { text: 'Document the migration naming convention in `docs/migrations.md`', status: 'open' },
      { text: 'Seed the plant species list (Owner: Winston)', status: 'open' }
    ])
    assert.equal((await show(worker, 'epic-2')).retroActions, undefined)
  })
})
