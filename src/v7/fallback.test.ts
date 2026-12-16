// v7 without uv or without BMAD's ticket script (ADR 0001): the plugin reads the tree itself, read-only. Asked of the
// worker as the panel asks it, on copies of the v7 fixture project. "uv missing" is simulated with BMAD_UI_UV pointing
// nowhere; "script missing" with the v7-no-script fixture (the same project without `_bmad/method/`).
// What the script answers for this fixture is recorded in test/v7-script-answers.json; with uv installed the parser is
// also compared against the live script, so a fixture change shows up as a disagreement, not a stale recording.
import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { test } from 'node:test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, mockHost, mountWorker } from 'orca/testing'
import type { JsonValue } from 'orca'
import { findUv } from './tickets'
import * as main from '../worker'

const FIXTURES = fileURLToPath(new URL('../../test/fixtures/', import.meta.url))
const RECORDED = fileURLToPath(new URL('../../test/v7-script-answers.json', import.meta.url))
const PLAN = '_bmad-output/initiative-checkout/tickets/epic-cart/tickets/story-shoppers-change-quantities-plan.md'

const uv = await findUv()

/** Runs `body` as if uv were not installed: findUv honours BMAD_UI_UV, here a path where nothing is. */
async function withoutUv<T>(body: () => Promise<T>): Promise<T> {
  const before = process.env.BMAD_UI_UV
  process.env.BMAD_UI_UV = '/nonexistent/uv'
  try {
    return await body()
  } finally {
    if (before === undefined) delete process.env.BMAD_UI_UV
    else process.env.BMAD_UI_UV = before
  }
}

const focusOn = (path: string, prefs?: Record<string, JsonValue>) =>
  mockHost({
    storage: prefs ? { [`prefs:${path}`]: prefs } : {},
    results: {
      'workspace.readContext': { branch: 'main', displayName: 'w', terminals: [], workspaceId: `r::${path}` },
      'workspace.list': { workspaces: [{ id: `r::${path}`, kind: 'worktree', name: 'w', path, branch: 'main', hostId: null }], truncated: false }
    }
  })

type Worker = Awaited<ReturnType<typeof mountWorker>>

/** A copy of fixture `name`, the worker focused on it with these preferences. */
async function on<T>(name: string, body: (w: Worker, dir: string) => Promise<T>, prefs?: Record<string, JsonValue>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), `bmad-ui-fb-${name}-`))
  await cp(join(FIXTURES, name), dir, { recursive: true })
  const worker = await mountWorker(main, { host: focusOn(dir, prefs) })
  try {
    return await body(worker, dir)
  } finally {
    await worker.deactivate()
    await rm(dir, { recursive: true, force: true })
  }
}

/** Every file under `dir` with its bytes, to show nothing was written. */
async function snapshot(dir: string): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  for (const f of (await readdir(dir, { recursive: true, withFileTypes: true })).filter((e) => e.isFile())) {
    const path = join(f.parentPath, f.name)
    out[path.slice(dir.length)] = await readFile(path, 'utf8')
  }
  return out
}

/** What the list says, in order: every item's row as the panel reads it, Ready, the initiatives. */
type Seen = { items: Item[]; ready: string[]; initiatives?: Initiative[]; readyError?: string }
const seen = (list: Seen & Record<string, unknown>): Seen => ({
  items: list.items,
  ready: list.ready,
  initiatives: list.initiatives,
  ...(list.readyError ? { readyError: list.readyError } : {})
})

const SCOPES: Record<string, Record<string, JsonValue> | undefined> = {
  active: undefined,
  onboarding: { initiative: 'initiative-onboarding' },
  checkout: { initiative: 'initiative-checkout' },
  all: { initiative: 'all' }
}

/** Ids whose detail the tests compare: a story with a Plan, a pulled story, a planned entry, a Backlog story and bug, an epic. */
const SHOWN: Record<string, string[]> = {
  active: ['1.1', '1.2', '1.3', '1.7', 'story-dark-mode.md', 'bug-footer-overlaps-on-mobile.md', 'epic-cart', 'epic-payments'],
  onboarding: ['1', 'story-dark-mode.md'],
  checkout: ['2.1'],
  all: ['initiative-checkout/1.2', 'initiative-onboarding/1', 'initiative-checkout/epic-cart', 'story-dark-mode.md']
}

type Answers = Record<string, { list: Seen; show: Record<string, ItemDetail | null> }>

/** The list and the details in every scope, as the worker answers them for fixture `name`. */
async function answers(name: string): Promise<Answers> {
  const out: Answers = {}
  for (const [scope, prefs] of Object.entries(SCOPES))
    out[scope] = await on(
      name,
      async (w) => {
        const list = await w.request('bmad.list')
        assert.equal(list.problem, undefined, `${scope}: ${list.error}`)
        const show: Record<string, ItemDetail | null> = {}
        for (const id of SHOWN[scope]) {
          const answer = await w.request('bmad.show', { id })
          assert.equal(answer.problem, undefined, `${scope} ${id}: ${answer.error}`)
          show[id] = answer.item
        }
        return { list: seen(list), show }
      },
      prefs
    )
  return out
}

const recorded = async (): Promise<Answers> => JSON.parse(await readFile(RECORDED, 'utf8'))

test('without uv, list, Ready and detail match what the script answers, in every initiative scope and All', async () => {
  const parsed = await withoutUv(() => answers('v7'))
  if (uv) assert.deepEqual(parsed, await answers('v7'), 'the parser and the live script disagree')
  assert.deepEqual(parsed, await recorded())
})

test('without the script (uv installed), list, Ready and detail match what the script answers', async () => {
  assert.deepEqual(await answers('v7-no-script'), await recorded())
})

test('the workspace and list answers say writes are off and why', async () => {
  await withoutUv(() =>
    on('v7', async (w) => {
      const ws = await w.request('bmad.workspace')
      assert.equal(ws.bmad, 'v7')
      assert.match(ws.readOnly ?? '', /uv/)
      const list = await w.request('bmad.list')
      assert.equal(list.readOnly, ws.readOnly)
    })
  )
  await on('v7-no-script', async (w) => {
    const ws = await w.request('bmad.workspace')
    assert.match(ws.readOnly ?? '', /tickets\.py/)
    assert.equal((await w.request('bmad.list')).readOnly, ws.readOnly)
  })
})

test('with uv and the script, writes are on', { skip: uv ? false : 'uv is not installed' }, async () => {
  await on('v7', async (w) => {
    assert.equal((await w.request('bmad.workspace')).readOnly, undefined)
    assert.equal((await w.request('bmad.list')).readOnly, undefined)
  })
})

test('status, tick and epic-status are refused with the reason, and no file changes', async () => {
  const tryAll = (w: Worker, dir: string) => async () => {
    const before = await snapshot(dir)
    const ws = await w.request('bmad.workspace')
    const lines = (await readFile(join(dir, PLAN), 'utf8')).split('\n')
    const line = lines.findIndex((l) => l.startsWith('- [ ] `src/cart/total.ts`')) + 1
    const actions: ItemAction[] = [
      { id: '1.2', action: 'status', value: 'in-review' },
      { id: '1.7', action: 'status', value: 'ready-for-dev' },
      { id: 'epic-payments', action: 'epic-status', value: 'in-progress' },
      { id: '1.2', action: 'tick', tick: { file: PLAN, line, text: lines[line - 1], done: true } }
    ]
    for (const a of actions) {
      const r = await w.request('bmad.act', a)
      assert.equal(r.ok, false, `${a.action} ${a.id}`)
      assert.equal(r.problem, 'read-only')
      assert.equal(r.error, ws.readOnly)
    }
    assert.deepEqual(await snapshot(dir), before)
  }
  await withoutUv(() => on('v7', (w, dir) => tryAll(w, dir)()))
  await on('v7-no-script', (w, dir) => tryAll(w, dir)())
})
