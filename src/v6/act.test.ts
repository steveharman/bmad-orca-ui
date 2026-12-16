// v6 status writes, asked of the worker as the panel asks them (bmad.act), on copies of the v6 fixture projects.
// Each test checks the files' bytes afterwards: only the lines concerned move.
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from '../worker'

const FIXTURES = fileURLToPath(new URL('../../test/fixtures/', import.meta.url))
const IMPL = '_bmad-output/implementation-artifacts'
const SPRINT = `${IMPL}/sprint-status.yaml`

const focusOn = (path: string) =>
  mockHost({
    results: {
      'workspace.readContext': { branch: 'main', displayName: 'w', terminals: [], workspaceId: `r::${path}` },
      'workspace.list': { workspaces: [{ id: `r::${path}`, kind: 'worktree', name: 'w', path, branch: 'main', hostId: null }], truncated: false }
    }
  })

/**
 * A copy of fixture `name` (edited by `change` first), the worker focused on it, and its files' text before and after.
 * `body` gets the copy's folder, a `read(file)` of a workspace file now, and `act(action)`.
 */
async function on(name: string, body: (p: { dir: string; read: (f: string) => Promise<string>; act: (a: ItemAction) => Promise<ActResult> }) => Promise<void>, change?: (dir: string) => Promise<unknown>) {
  const dir = await mkdtemp(join(tmpdir(), `bmad-ui-act-${name}-`))
  await cp(join(FIXTURES, name), dir, { recursive: true })
  await change?.(dir)
  const worker = await mountWorker(main, { host: focusOn(dir) })
  try {
    await body({ dir, read: (f) => readFile(join(dir, f), 'utf8'), act: (a) => worker.request('bmad.act', a) })
  } finally {
    await worker.deactivate()
    await rm(dir, { recursive: true, force: true })
  }
}

/** `text` with exactly one occurrence of `from` replaced: fails loudly when the fixture changed under the test. */
function swap(text: string, from: string, to: string) {
  assert.equal(text.split(from).length, 2, `expected exactly one ${JSON.stringify(from)}`)
  return text.replace(from, to)
}

/** A `MM-DD-YYYY HH:MM` stamp, as v6.12's sprint_plan.py writes it. */
const STAMP = /^last_updated: (\d\d)-(\d\d)-(\d{4}) (\d\d):(\d\d)$/m

test('v6.0: a story’s status changes in Sprint status and in its story file, every other line as it was', async () => {
  await on('v6.0', async ({ read, act }) => {
    const sprint = await read(SPRINT)
    const story = await read(`${IMPL}/2-1-personality-system.md`)
    const r = await act({ id: '2-1-personality-system', action: 'status', value: 'review' })
    assert.deepEqual(r, { ok: true })
    assert.equal(await read(SPRINT), swap(sprint, '  2-1-personality-system: in-progress\n', '  2-1-personality-system: review\n'))
    assert.equal(await read(`${IMPL}/2-1-personality-system.md`), swap(story, '\nStatus: ready-for-dev\n', '\nStatus: review\n'))
  })
})

test('v6.12: a spec story moves to the spec status that agrees, and Sprint status’s last_updated is stamped now', async () => {
  await on('v6.12', async ({ read, act }) => {
    const sprint = await read(SPRINT)
    const spec = await read(`${IMPL}/spec-2-1-personality-system.md`)
    const before = Date.now()
    assert.deepEqual(await act({ id: '2-1-personality-system', action: 'status', value: 'review' }), { ok: true })
    const after = await read(SPRINT)
    const [, mo, d, y, h, mi] = STAMP.exec(after)!.map(Number)
    const at = new Date(y, mo - 1, d, h, mi).getTime()
    assert.ok(at > before - 120_000 && at <= Date.now(), `stamp ${STAMP.exec(after)![0]} is not now`)
    const expected = swap(swap(sprint, '  2-1-personality-system: in-progress\n', '  2-1-personality-system: review\n'), 'last_updated: 12-12-2026 09:30\n', `${STAMP.exec(after)![0]}\n`)
    assert.equal(after, expected)
    // sync-sprint-status: a spec in review is what Sprint status calls review; comment after the value kept.
    assert.equal(await read(`${IMPL}/spec-2-1-personality-system.md`), swap(spec, "status: 'in-progress' # draft", "status: 'in-review' # draft"))
  })
})

test('a spec whose status already agrees is left alone', async () => {
  await on('v6.12', async ({ read, act }) => {
    const spec = await read(`${IMPL}/spec-2-1-personality-system.md`)
    // A spec in-review agrees with Sprint status in-progress.
    assert.deepEqual(await act({ id: '2-1-personality-system', action: 'status', value: 'in-progress' }), { ok: true })
    assert.equal(await read(`${IMPL}/spec-2-1-personality-system.md`), spec)
  })
})

test('a story with no file yet changes only in Sprint status', async () => {
  await on('v6.12', async ({ dir, read, act }) => {
    const sprint = await read(SPRINT)
    const { readdir } = await import('node:fs/promises')
    const filesBefore = (await readdir(join(dir, IMPL))).sort()
    assert.deepEqual(await act({ id: '2-2-chat-interface', action: 'status', value: 'ready-for-dev' }), { ok: true })
    const after = await read(SPRINT)
    assert.equal(after, swap(swap(sprint, '  2-2-chat-interface: backlog\n', '  2-2-chat-interface: ready-for-dev\n'), 'last_updated: 12-12-2026 09:30\n', `${STAMP.exec(after)![0]}\n`))
    assert.deepEqual((await readdir(join(dir, IMPL))).sort(), filesBefore)
  })
})

test('v6.0: an epic’s status changes in Sprint status only; a file with no last_updated gets none', async () => {
  await on('v6.0', async ({ read, act }) => {
    const sprint = await read(SPRINT)
    assert.deepEqual(await act({ id: 'epic-3', action: 'epic-status', value: 'in-progress' }), { ok: true })
    assert.equal(await read(SPRINT), swap(sprint, '  epic-3: backlog\n', '  epic-3: in-progress\n'))
  })
})

test('a legacy value is replaced by the current one', async () => {
  await on('v6.0', async ({ read, act }) => {
    const sprint = await read(SPRINT)
    assert.deepEqual(await act({ id: 'epic-2', action: 'epic-status', value: 'done' }), { ok: true })
    assert.equal(await read(SPRINT), swap(sprint, '  epic-2: contexted\n', '  epic-2: done\n'))
  })
})

test('a story starting moves its epic out of backlog, as bmad-build does', async () => {
  await on('v6.0', async ({ read, act }) => {
    const sprint = await read(SPRINT)
    assert.deepEqual(await act({ id: '3-1-watering-reminders', action: 'status', value: 'in-progress' }), { ok: true })
    assert.equal(await read(SPRINT), swap(swap(sprint, '  epic-3: backlog\n', '  epic-3: in-progress\n'), '  3-1-watering-reminders: backlog\n', '  3-1-watering-reminders: in-progress\n'))
  })
})

test('a story file’s status is written in the style it was found: a ## Status heading over a list line', async () => {
  const file = `${IMPL}/2-1-personality-system.md`
  await on(
    'v6.0',
    async ({ read, act }) => {
      const story = await read(file)
      assert.deepEqual(await act({ id: '2-1-personality-system', action: 'status', value: 'done' }), { ok: true })
      assert.equal(await read(file), swap(story, '\n- **Status**: Ready-for-dev\n', '\n- **Status**: done\n'))
    },
    async (dir) => {
      const path = join(dir, file)
      await writeFile(path, swap(await readFile(path, 'utf8'), '\nStatus: ready-for-dev\n', '\n## Status\n\n- **Status**: Ready-for-dev\n'))
    }
  )
})

test('an unknown status, or a story status sent for an epic, is refused and nothing is written', async () => {
  await on('v6.0', async ({ read, act }) => {
    const sprint = await read(SPRINT)
    const story = await read(`${IMPL}/2-1-personality-system.md`)
    for (const a of [
      { id: '2-1-personality-system', action: 'status', value: 'in-review' },
      { id: '2-1-personality-system', action: 'status', value: 'drafted' },
      { id: 'epic-2', action: 'epic-status', value: 'review' },
      { id: 'epic-2', action: 'status', value: 'done' },
      { id: '2-1-personality-system', action: 'epic-status', value: 'done' }
    ] as ItemAction[]) {
      const r = await act(a)
      assert.equal(r.ok, false, JSON.stringify(a))
      assert.equal(r.problem, 'failed')
      assert.ok(r.error)
    }
    assert.equal((await act({ id: 'nope', action: 'status', value: 'done' })).problem, 'not-found')
    assert.equal(await read(SPRINT), sprint)
    assert.equal(await read(`${IMPL}/2-1-personality-system.md`), story)
  })
})

test('Sprint status configured outside the workspace is refused and left as it was', async () => {
  const outside = await mkdtemp(join(tmpdir(), 'bmad-ui-outside-'))
  try {
    await on(
      'v6.0',
      async ({ act }) => {
        const sprint = await readFile(join(outside, 'sprint-status.yaml'), 'utf8')
        const r = await act({ id: 'epic-3', action: 'epic-status', value: 'done' })
        assert.equal(r.ok, false)
        assert.match(r.error ?? '', /outside the workspace/)
        assert.equal(await readFile(join(outside, 'sprint-status.yaml'), 'utf8'), sprint)
      },
      async (dir) => {
        await cp(join(dir, SPRINT), join(outside, 'sprint-status.yaml'))
        const config = join(dir, '_bmad/bmm/config.yaml')
        await writeFile(config, swap(await readFile(config, 'utf8'), '"{project-root}/_bmad-output/implementation-artifacts"', JSON.stringify(outside)))
      }
    )
  } finally {
    await rm(outside, { recursive: true, force: true })
  }
})

test('files reached through a link out of the workspace are refused before anything is written', async () => {
  const outside = await mkdtemp(join(tmpdir(), 'bmad-ui-outside-'))
  try {
    await on(
      'v6.0',
      async ({ act }) => {
        const sprint = await readFile(join(outside, 'sprint-status.yaml'), 'utf8')
        const story = await readFile(join(outside, '2-1-personality-system.md'), 'utf8')
        const r = await act({ id: '2-1-personality-system', action: 'status', value: 'done' })
        assert.equal(r.ok, false)
        assert.match(r.error ?? '', /outside the workspace/)
        assert.equal(await readFile(join(outside, 'sprint-status.yaml'), 'utf8'), sprint)
        assert.equal(await readFile(join(outside, '2-1-personality-system.md'), 'utf8'), story)
      },
      async (dir) => {
        const { symlink } = await import('node:fs/promises')
        await cp(join(dir, IMPL), outside, { recursive: true })
        await rm(join(dir, IMPL), { recursive: true })
        await symlink(outside, join(dir, IMPL))
      }
    )
  } finally {
    await rm(outside, { recursive: true, force: true })
  }
})
