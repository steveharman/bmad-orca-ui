// The Initiative picker's worker side: which initiatives bmad.list offers, and what it lists for the one chosen.
// The choice is the `initiative` field of the per-workspace preferences the panel writes; BMAD's config is only read.
// These run the real vendored tickets.py with uv; without uv they are skipped, saying so.
import { cp, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { test as nodeTest } from 'node:test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, mockHost, mountWorker } from 'orca/testing'
import type { JsonValue } from 'orca'
import { findUv } from './tickets'
import * as main from '../worker'

const FIXTURES = fileURLToPath(new URL('../../test/fixtures/', import.meta.url))

const uv = await findUv()
const NO_UV = 'uv is not installed: these tests run BMAD’s real tickets.py with uv (https://docs.astral.sh/uv/)'
const test = (name: string, fn: () => Promise<void>) => nodeTest(name, { skip: uv ? false : NO_UV }, fn)

async function project(name: string) {
  const dir = await mkdtemp(join(tmpdir(), `bmad-ui-${name}-`))
  await cp(join(FIXTURES, name), dir, { recursive: true })
  return dir
}

/** A host whose focused workspace is `path`, its preferences record holding `prefs`. */
const focusOn = (path: string, prefs?: Record<string, JsonValue>) =>
  mockHost({
    storage: prefs ? { [`prefs:${path}`]: prefs } : {},
    results: {
      'workspace.readContext': { branch: 'main', displayName: 'w', terminals: [], workspaceId: `r::${path}` },
      'workspace.list': { workspaces: [{ id: `r::${path}`, kind: 'worktree', name: 'w', path, branch: 'main', hostId: null }], truncated: false }
    }
  })

/** The bmad.list answer for a copy of fixture `name`, with these preferences. */
async function listOf(name: string, prefs?: Record<string, JsonValue>) {
  const dir = await project(name)
  const worker = await mountWorker(main, { host: focusOn(dir, prefs) })
  try {
    return await worker.request('bmad.list')
  } finally {
    await worker.deactivate()
    await rm(dir, { recursive: true, force: true })
  }
}

const stories = (items: Item[]) => items.filter((b) => b.kind === 'story').map((b) => `${b.id} ${b.title}`)

test('offers each initiative with its title, BMAD’s active one marked', async () => {
  const list = await listOf('v7')
  assert.equal(list.problem, undefined, list.error)
  assert.deepEqual(list.initiatives, [
    { id: 'initiative-checkout', title: 'Shoppers check out online', active: true },
    { id: 'initiative-onboarding', title: 'New shoppers sign up', active: false }
  ])
})

test('picking another initiative lists its stories and the Backlog, still offering every initiative', async () => {
  const list = await listOf('v7', { initiative: 'initiative-onboarding' })
  assert.equal(list.problem, undefined, list.error)
  assert.deepEqual(stories(list.items), [
    '1 Shoppers sign up with email',
    'bug-footer-overlaps-on-mobile.md Footer overlaps the pay button on mobile',
    'story-dark-mode.md Shoppers switch to dark mode'
  ])
  assert.deepEqual(list.items.filter((b) => b.kind === 'epic'), [])
  assert.equal(list.initiatives?.length, 2)
})

test('All lists every initiative’s epics and stories, each id under its initiative, and the Backlog', async () => {
  const list = await listOf('v7', { initiative: 'all' })
  assert.equal(list.problem, undefined, list.error)
  const ids = list.items.map((b) => b.id)
  assert.deepEqual(ids.filter((id) => !id.includes('/')), ['bug-footer-overlaps-on-mobile.md', 'story-dark-mode.md'])
  assert.ok(ids.includes('initiative-checkout/epic-cart'))
  assert.ok(ids.includes('initiative-checkout/1.2'))
  assert.ok(ids.includes('initiative-onboarding/1'))
  const byId = new Map(list.items.map((b) => [b.id, b]))
  assert.equal(byId.get('initiative-checkout/1.2')?.epic, 'initiative-checkout/epic-cart')
  assert.equal(byId.get('initiative-onboarding/1')?.epic, undefined)
})

test('in All, a story’s detail is found by its id under its initiative', async () => {
  const dir = await project('v7')
  const worker = await mountWorker(main, { host: focusOn(dir, { initiative: 'all' }) })
  const { item } = await worker.request('bmad.show', { id: 'initiative-checkout/1.3' })
  assert.equal(item?.blockedReason, 'Waiting on the hosting account from ops')
  await worker.deactivate()
  await rm(dir, { recursive: true, force: true })
})

test('a chosen initiative that is gone falls back to BMAD’s active one', async () => {
  const list = await listOf('v7', { initiative: 'initiative-gone' })
  assert.equal(list.problem, undefined, list.error)
  assert.ok(list.items.some((b) => b.id === 'epic-cart'))
})

/** Every file under `_bmad/` with its bytes, to see the picker never changes BMAD's config. */
async function snapshot(dir: string) {
  const files = (await readdir(join(dir, '_bmad'), { recursive: true, withFileTypes: true })).filter((e) => e.isFile())
  return Object.fromEntries(await Promise.all(files.map(async (e) => [join(e.parentPath, e.name), (await readFile(join(e.parentPath, e.name))).toString('base64')])))
}

test('picking initiatives never changes BMAD’s config files', async () => {
  const dir = await project('v7')
  const before = await snapshot(dir)
  for (const initiative of ['initiative-onboarding', 'all', 'initiative-checkout', '']) {
    const worker = await mountWorker(main, { host: focusOn(dir, { initiative }) })
    const list = await worker.request('bmad.list')
    assert.equal(list.problem, undefined, list.error)
    await worker.deactivate()
  }
  assert.deepEqual(await snapshot(dir), before)
  await rm(dir, { recursive: true, force: true })
})

nodeTest('a v6 project offers no initiatives, so the picker stays hidden there', async () => {
  const list = await listOf('v6.12', { initiative: 'all' })
  assert.equal(list.bmad, 'v6')
  assert.equal(list.initiatives, undefined)
})
