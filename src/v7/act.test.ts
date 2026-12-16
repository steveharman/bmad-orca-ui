// v7 writes, asked of the worker as the panel asks them (bmad.act), on copies of the v7 fixture project: a story's
// status through tickets.py mark, an epic's status line in its file, a Plan's Task ticked. Each test checks the bytes after.
// These run the real vendored tickets.py with uv; without uv they are skipped, saying so.
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { test as nodeTest } from 'node:test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, mockHost, mountWorker } from 'orca/testing'
import type { JsonValue } from 'orca'
import { findUv } from './tickets'
import * as main from '../worker'

const FIXTURES = fileURLToPath(new URL('../../test/fixtures/', import.meta.url))
const CART = '_bmad-output/initiative-checkout/tickets/epic-cart'
const PLAN = `${CART}/tickets/story-shoppers-change-quantities-plan.md`

const uv = await findUv()
const NO_UV = 'uv is not installed: these tests run BMAD’s real tickets.py with uv (https://docs.astral.sh/uv/)'
const test = (name: string, fn: () => Promise<void>) => nodeTest(name, { skip: uv ? false : NO_UV }, fn)

const focusOn = (path: string, prefs?: Record<string, JsonValue>) =>
  mockHost({
    storage: prefs ? { [`prefs:${path}`]: prefs } : {},
    results: {
      'workspace.readContext': { branch: 'main', displayName: 'w', terminals: [], workspaceId: `r::${path}` },
      'workspace.list': { workspaces: [{ id: `r::${path}`, kind: 'worktree', name: 'w', path, branch: 'main', hostId: null }], truncated: false }
    }
  })

type On = {
  dir: string
  read: (f: string) => Promise<string>
  act: (a: ItemAction) => Promise<ActResult>
  list: () => Promise<{ items: Item[] }>
  show: (id: string) => Promise<{ item: ItemDetail | null }>
}

/** A copy of fixture `name`, the worker focused on it with these preferences. */
async function on(name: string, body: (p: On) => Promise<void>, prefs?: Record<string, JsonValue>, change?: (dir: string) => Promise<unknown>) {
  const dir = await mkdtemp(join(tmpdir(), `bmad-ui-act7-${name}-`))
  await cp(join(FIXTURES, name), dir, { recursive: true })
  await change?.(dir)
  const worker = await mountWorker(main, { host: focusOn(dir, prefs) })
  try {
    await body({ dir, read: (f) => readFile(join(dir, f), 'utf8'), act: (a) => worker.request('bmad.act', a), list: () => worker.request('bmad.list'), show: (id) => worker.request('bmad.show', { id }) })
  } finally {
    await worker.deactivate()
    await rm(dir, { recursive: true, force: true })
  }
}

function swap(text: string, from: string, to: string) {
  assert.equal(text.split(from).length, 2, `expected exactly one ${JSON.stringify(from)}`)
  return text.replace(from, to)
}

/** Every file under `dir` with its bytes, to show nothing was written. */
async function snapshot(dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  for (const f of (await readdir(dir, { recursive: true, withFileTypes: true })).filter((e) => e.isFile())) {
    const path = join(f.parentPath, f.name)
    out[path] = await readFile(path, 'utf8')
  }
  return out
}

const status = (items: Item[], id: string) => items.find((b) => b.id === id)?.status

test('a planned story’s new status creates its Plan with that status', async () => {
  await on('v7', async ({ read, act, list }) => {
    assert.deepEqual(await act({ id: '1.6', action: 'status', value: 'ready-for-dev' }), { ok: true })
    assert.equal(
      await read(`${CART}/tickets/story-shoppers-see-a-cart-badge-plan.md`),
      '---\ntitle: "Shoppers see a cart badge"\nticket: 6\nstatus: ready-for-dev\n---\n'
    )
    assert.equal(status((await list()).items, '1.6'), 'ready-for-dev')
  })
})

test('an existing Plan’s new status changes only its frontmatter status line', async () => {
  await on('v7', async ({ read, act }) => {
    const before = await read(PLAN)
    assert.deepEqual(await act({ id: '1.2', action: 'status', value: 'in-review' }), { ok: true })
    // mark rewrites the line it edits, dropping its trailing comment; every other byte stays.
    assert.equal(await read(PLAN), swap(before, 'status: in-progress # draft | ready-for-dev | in-progress | in-review | built | done | blocked | dropped', 'status: in-review'))
  })
})

test('a status outside v7’s set, or planned, is refused before anything runs or is written', async () => {
  await on('v7', async ({ dir, act }) => {
    const before = await snapshot(dir)
    for (const value of ['review', 'backlog', 'planned']) {
      const answer = await act({ id: '1.2', action: 'status', value })
      assert.equal(answer.ok, false)
      assert.match(answer.error ?? '', new RegExp(value))
    }
    assert.deepEqual(await snapshot(dir), before)
  })
})

test('with an external ticket store, mark’s refusal comes back in the script’s words and nothing is written', async () => {
  await on('v7-github-store', async ({ dir, act }) => {
    const before = await snapshot(dir)
    const answer = await act({ id: '1.6', action: 'status', value: 'in-progress' })
    assert.equal(answer.ok, false)
    assert.equal(answer.problem, 'refused')
    assert.match(answer.error ?? '', /store is github: change status through the store’?'?s write verb/)
    assert.deepEqual(await snapshot(dir), before)
  })
})

test('an unknown story is not found', async () => {
  await on('v7', async ({ act }) => {
    assert.equal((await act({ id: '9.9', action: 'status', value: 'done' })).problem, 'not-found')
  })
})

const EPIC_CART = `${CART}/epic-cart.md`
const EPIC_PAY = '_bmad-output/initiative-checkout/tickets/epic-payments/epic-payments.md'

test('an epic’s new status changes only the status line of the epic’s file', async () => {
  await on('v7', async ({ read, act, list }) => {
    const before = await read(EPIC_CART)
    assert.deepEqual(await act({ id: 'epic-cart', action: 'epic-status', value: 'done' }), { ok: true })
    assert.equal(await read(EPIC_CART), swap(before, '\nstatus: in-progress\n', '\nstatus: done\n'))
    assert.equal(status((await list()).items, 'epic-cart'), 'done')
  })
})

test('an epic with no status line yet gets one, at the end of its frontmatter', async () => {
  await on('v7', async ({ read, act }) => {
    const before = await read(EPIC_PAY)
    assert.deepEqual(await act({ id: 'epic-payments', action: 'epic-status', value: 'in-progress' }), { ok: true })
    assert.equal(await read(EPIC_PAY), swap(before, 'risk: high\n---\n', 'risk: high\nstatus: in-progress\n---\n'))
  })
})

test('an epic status v7 does not allow on containers, or planned, is refused with nothing written', async () => {
  await on('v7', async ({ dir, act }) => {
    const before = await snapshot(dir)
    for (const value of ['in-review', 'planned', 'review']) {
      const answer = await act({ id: 'epic-cart', action: 'epic-status', value })
      assert.equal(answer.ok, false)
      assert.match(answer.error ?? '', new RegExp(value))
    }
    // A story id is not an epic, nor an epic a story.
    assert.equal((await act({ id: '1.2', action: 'epic-status', value: 'done' })).problem, 'not-found')
    assert.equal((await act({ id: 'epic-cart', action: 'status', value: 'done' })).problem, 'not-found')
    assert.deepEqual(await snapshot(dir), before)
  })
})

/** The Plan task of story `id` whose line holds `words`, as bmad.show gives it. */
async function task(show: On['show'], id: string, words: string): Promise<TaskLine> {
  const t = (await show(id)).item?.tasks?.find((x) => x.text.includes(words))
  assert.ok(t, `no task with ${words}`)
  return t!
}

const tick = (id: string, t: { file: string; line: number; text: string }, done: boolean): ItemAction => ({
  id,
  action: 'tick',
  tick: { file: t.file, line: t.line, text: t.text, done }
})

test('ticking a Plan task changes only its checkbox, and unticking puts it back', async () => {
  await on('v7', async ({ read, act, show }) => {
    const before = await read(PLAN)
    const t = await task(show, '1.2', 'recompute the total')
    assert.equal(t.file, PLAN)
    assert.deepEqual(await act(tick('1.2', t, true)), { ok: true })
    assert.equal(await read(PLAN), swap(before, '- [ ] `src/cart/total.ts`', '- [x] `src/cart/total.ts`'))
    const done = await task(show, '1.2', 'add the quantity stepper')
    assert.deepEqual(await act(tick('1.2', done, false)), { ok: true })
    assert.equal(await read(PLAN), swap(swap(before, '- [ ] `src/cart/total.ts`', '- [x] `src/cart/total.ts`'), '- [x] `src/cart/quantity.ts`', '- [ ] `src/cart/quantity.ts`'))
  })
})

test('a stale tick is refused, saying the line changed, and the Plan is left alone', async () => {
  await on('v7', async ({ dir, read, act, show }) => {
    const t = await task(show, '1.2', 'recompute the total')
    const file = join(dir, PLAN)
    await writeFile(file, swap(await read(PLAN), 'recompute the total on change', 'recompute the total and tax'))
    const before = await read(PLAN)
    const answer = await act(tick('1.2', t, true))
    assert.equal(answer.ok, false)
    assert.match(answer.error ?? '', /has changed since it was read/)
    assert.equal(await read(PLAN), before)
  })
})

test('a checkbox outside the Plan’s Tasks, or in another file, or for another story, is refused', async () => {
  const extra = '- [ ] a note that is not a task'
  await on(
    'v7',
    async ({ dir, read, act, show }) => {
      const before = await snapshot(dir)
      const lines = (await read(PLAN)).split('\n')
      const line = lines.indexOf(extra) + 1
      assert.ok(line > 0)
      const outside = await act(tick('1.2', { file: PLAN, line, text: extra }, true))
      assert.equal(outside.ok, false)
      assert.match(outside.error ?? '', /not one of the Tasks/)
      const t = await task(show, '1.2', 'recompute the total')
      // Another story's tick naming this Plan, and this story's tick naming another file.
      assert.equal((await act(tick('1.1', t, true))).ok, false)
      assert.equal((await act(tick('1.2', { ...t, file: EPIC_CART }, true))).ok, false)
      assert.equal((await act(tick('epic-cart', t, true))).ok, false)
      assert.deepEqual(await snapshot(dir), before)
    },
    undefined,
    async (dir) => {
      const file = join(dir, PLAN)
      await writeFile(file, (await readFile(file, 'utf8')).replace('## Implementation Notes', `## Implementation Notes\n\n${extra}`))
    }
  )
})

const ONBOARDING_PLAN = '_bmad-output/initiative-onboarding/tickets/story-shoppers-sign-up-with-email-plan.md'

test('in All, ids name their initiative: status, epic status and ticks land in that initiative’s files', async () => {
  await on(
    'v7',
    async ({ read, act, show }) => {
      assert.deepEqual(await act({ id: 'initiative-onboarding/1', action: 'status', value: 'in-progress' }), { ok: true })
      assert.match(await read(ONBOARDING_PLAN), /^status: in-progress$/m)
      const epic = await read(EPIC_CART)
      assert.deepEqual(await act({ id: 'initiative-checkout/epic-cart', action: 'epic-status', value: 'dropped' }), { ok: true })
      assert.equal(await read(EPIC_CART), swap(epic, '\nstatus: in-progress\n', '\nstatus: dropped\n'))
      const plan = await read(PLAN)
      const t = await task(show, 'initiative-checkout/1.2', 'recompute the total')
      assert.deepEqual(await act(tick('initiative-checkout/1.2', t, true)), { ok: true })
      assert.equal(await read(PLAN), swap(plan, '- [ ] `src/cart/total.ts`', '- [x] `src/cart/total.ts`'))
      // A bare ref means nothing in All.
      assert.equal((await act({ id: '1.2', action: 'status', value: 'done' })).problem, 'not-found')
    },
    { initiative: 'all' }
  )
})

test('with another initiative picked, its stories are marked in its folder', async () => {
  await on(
    'v7',
    async ({ read, act }) => {
      assert.deepEqual(await act({ id: '1', action: 'status', value: 'draft' }), { ok: true })
      assert.match(await read(ONBOARDING_PLAN), /^status: draft$/m)
    },
    { initiative: 'initiative-onboarding' }
  )
})

test('a Backlog story with no Plan gets one beside it, whatever initiative is picked', async () => {
  for (const prefs of [undefined, { initiative: 'initiative-onboarding' }, { initiative: 'all' }]) {
    await on(
      'v7',
      async ({ read, act }) => {
        assert.deepEqual(await act({ id: 'story-dark-mode.md', action: 'status', value: 'in-progress' }), { ok: true })
        assert.equal(await read('_bmad-output/backlog/story-dark-mode-plan.md'), '---\ntitle: "Shoppers switch to dark mode"\nticket: "story-dark-mode"\nstatus: in-progress\n---\n')
      },
      prefs
    )
  }
})
