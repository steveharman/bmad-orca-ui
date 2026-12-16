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
}

/** A copy of fixture `name`, the worker focused on it with these preferences. */
async function on(name: string, body: (p: On) => Promise<void>, prefs?: Record<string, JsonValue>) {
  const dir = await mkdtemp(join(tmpdir(), `bmad-ui-act7-${name}-`))
  await cp(join(FIXTURES, name), dir, { recursive: true })
  const worker = await mountWorker(main, { host: focusOn(dir, prefs) })
  try {
    await body({ dir, read: (f) => readFile(join(dir, f), 'utf8'), act: (a) => worker.request('bmad.act', a), list: () => worker.request('bmad.list') })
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
