// v6 ticks, asked of the worker as the panel asks them (bmad.act), on copies of the v6 fixture projects.
// Each test checks the file's bytes afterwards: only the ticked line moves.
import { cp, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from '../worker'

const FIXTURES = fileURLToPath(new URL('../../test/fixtures/', import.meta.url))
const IMPL = '_bmad-output/implementation-artifacts'
const STORY = `${IMPL}/2-1-personality-system.md`
const ID = '2-1-personality-system'

const focusOn = (path: string) =>
  mockHost({
    results: {
      'workspace.readContext': { branch: 'main', displayName: 'w', terminals: [], workspaceId: `r::${path}` },
      'workspace.list': { workspaces: [{ id: `r::${path}`, kind: 'worktree', name: 'w', path, branch: 'main', hostId: null }], truncated: false }
    }
  })

type On = { dir: string; read: (f: string) => Promise<string>; act: (a: ItemAction) => Promise<ActResult>; show: (id: string) => Promise<{ item: ItemDetail | null }> }

/** A copy of fixture `name` (edited by `change` first), the worker focused on it. */
async function on(name: string, body: (p: On) => Promise<void>, change?: (dir: string) => Promise<unknown>) {
  const dir = await mkdtemp(join(tmpdir(), `bmad-ui-tick-${name}-`))
  await cp(join(FIXTURES, name), dir, { recursive: true })
  await change?.(dir)
  const worker = await mountWorker(main, { host: focusOn(dir) })
  try {
    await body({ dir, read: (f) => readFile(join(dir, f), 'utf8'), act: (a) => worker.request('bmad.act', a), show: (id) => worker.request('bmad.show', { id }) })
  } finally {
    await worker.deactivate()
    await rm(dir, { recursive: true, force: true })
  }
}

function swap(text: string, from: string, to: string) {
  assert.equal(text.split(from).length, 2, `expected exactly one ${JSON.stringify(from)}`)
  return text.replace(from, to)
}

/** The task whose line holds `words`, as bmad.show gives it. */
async function task(show: On['show'], words: string): Promise<TaskLine> {
  const t = (await show(ID)).item?.tasks?.find((x) => x.text.includes(words))
  assert.ok(t, `no task with ${words}`)
  return t!
}

const tick = (t: TaskLine, done: boolean): ItemAction => ({ id: ID, action: 'tick', tick: { file: t.file, line: t.line, text: t.text, done } })

test('ticking a task changes only its checkbox, every other byte as it was', async () => {
  await on('v6.0', async ({ read, act, show }) => {
    const before = await read(STORY)
    assert.deepEqual(await act(tick(await task(show, 'Task 2:'), true)), { ok: true })
    assert.equal(await read(STORY), swap(before, '- [ ] Task 2: Persist', '- [x] Task 2: Persist'))
  })
})

test('unticking a nested subtask changes only its line', async () => {
  await on('v6.0', async ({ read, act, show }) => {
    const before = await read(STORY)
    const sub = await task(show, 'Subtask 2.1')
    assert.equal(sub.depth, 1)
    assert.deepEqual(await act(tick(sub, false)), { ok: true })
    assert.equal(await read(STORY), swap(before, '  - [x] Subtask 2.1', '  - [ ] Subtask 2.1'))
  })
})

test('a v6.12 spec’s Tasks & Acceptance box ticks the same way', async () => {
  await on('v6.12', async ({ read, act, show }) => {
    const t = (await show(ID)).item!.tasks!.find((x) => !x.done)!
    const file = t.file
    const before = await read(file)
    assert.deepEqual(await act(tick(t, true)), { ok: true })
    const lines = before.split('\n')
    lines[t.line - 1] = lines[t.line - 1].replace('[ ]', '[x]')
    assert.equal(await read(file), lines.join('\n'))
  })
})

test('Windows line endings stay as they were', async () => {
  await on('v6.0', async ({ read, act, show }) => {
    const before = await read(STORY)
    assert.ok(before.includes('\r\n'))
    assert.deepEqual(await act(tick(await task(show, 'Subtask 3.1'), true)), { ok: true })
    assert.equal(await read(STORY), swap(before, '  - [ ] Subtask 3.1', '  - [x] Subtask 3.1'))
  }, async (dir) => writeFile(join(dir, STORY), (await readFile(join(dir, STORY), 'utf8')).replace(/\n/g, '\r\n')))
})

test('a tick whose line changed since it was read is refused with a message, the file untouched', async () => {
  await on('v6.0', async ({ dir, read, act, show }) => {
    const t = await task(show, 'Task 2:')
    // An agent rewords the task after the panel read it.
    await writeFile(join(dir, STORY), swap(await read(STORY), 'Task 2: Persist the profile', 'Task 2: Persist the profile in SQLite'))
    const before = await read(STORY)
    const r = await act(tick(t, true))
    assert.equal(r.ok, false)
    assert.match(r.error ?? '', /changed since it was read/)
    assert.equal(await read(STORY), before)
  })
})

test('a second quick tick, sent with the line as first read, still lands: the box mark alone does not make it stale', async () => {
  await on('v6.0', async ({ read, act, show }) => {
    const before = await read(STORY)
    const t = await task(show, 'Task 3:')
    assert.deepEqual(await act(tick(t, true)), { ok: true })
    assert.deepEqual(await act(tick(t, false)), { ok: true })
    assert.equal(await read(STORY), before)
  })
})

test('a checkbox outside the Tasks section is refused', async () => {
  await on('v6.0', async ({ read, act }) => {
    const before = await read(STORY)
    const lines = before.split('\n')
    const line = lines.findIndex((l) => l.startsWith('- Relevant architecture')) + 1
    // Turn a Dev Notes bullet into a checkbox: still not a Task.
    const r = await act({ id: ID, action: 'tick', tick: { file: STORY, line, text: lines[line - 1], done: true } })
    assert.equal(r.ok, false)
    assert.equal(await read(STORY), before)
  }, async (dir) => writeFile(join(dir, STORY), swap(await readFile(join(dir, STORY), 'utf8'), '- Relevant architecture', '- [ ] Relevant architecture')))
})

test('a file that is not the story’s own is refused (a retrospective’s action items)', async () => {
  await on('v6.0', async ({ read, act }) => {
    const file = `${IMPL}/epic-1-retro-2026-02-27.md`
    const before = await read(file)
    const lines = before.split('\n')
    const line = lines.findIndex((l) => l.startsWith('- [ ] Seed')) + 1
    const r = await act({ id: ID, action: 'tick', tick: { file, line, text: lines[line - 1], done: true } })
    assert.equal(r.ok, false)
    assert.equal(await read(file), before)
  })
})

test('a path out of the workspace is refused before anything is read', async () => {
  await on('v6.0', async ({ act }) => {
    const r = await act({ id: ID, action: 'tick', tick: { file: `../outside/${STORY}`, line: 23, text: '- [ ] Task 2: Persist the profile (AC: #1)', done: true } })
    assert.equal(r.ok, false)
    assert.equal(r.error, 'Invalid file.')
  })
})

test('a story file whose folder links outside the workspace is refused, the outside file untouched', async () => {
  const outside = await mkdtemp(join(tmpdir(), 'bmad-ui-tick-outside-'))
  try {
    await on('v6.0', async ({ act, show }) => {
      const t = await task(show, 'Task 2:')
      const before = await readFile(join(outside, 'impl', '2-1-personality-system.md'), 'utf8')
      const r = await act(tick(t, true))
      assert.equal(r.ok, false)
      assert.match(r.error ?? '', /outside the workspace/)
      assert.equal(await readFile(join(outside, 'impl', '2-1-personality-system.md'), 'utf8'), before)
    }, async (dir) => {
      await cp(join(dir, IMPL), join(outside, 'impl'), { recursive: true })
      await rm(join(dir, IMPL), { recursive: true })
      await symlink(join(outside, 'impl'), join(dir, IMPL))
    })
  } finally {
    await rm(outside, { recursive: true, force: true })
  }
})
