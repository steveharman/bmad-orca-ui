// Reading a v7 project through BMAD's own ticket script, asked of the worker as the panel asks it: bmad.list.
// These run the real vendored tickets.py with uv; without uv they are skipped, saying so.
import { cp, mkdtemp, rm } from 'node:fs/promises'
import { test as nodeTest } from 'node:test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, mockHost, mountWorker } from 'orca/testing'
import { findUv } from './tickets'
import * as main from '../worker'

const FIXTURES = fileURLToPath(new URL('../../test/fixtures/', import.meta.url))

const uv = await findUv()
const NO_UV = 'uv is not installed: these tests run BMAD’s real tickets.py with uv (https://docs.astral.sh/uv/)'
/** A test that needs uv, skipped with a message without it. */
const test = (name: string, fn: () => Promise<void>) => nodeTest(name, { skip: uv ? false : NO_UV }, fn)

/** A copy of the fixture project `name` in a fresh temp folder, so no test changes the repo's fixtures. */
async function project(name: string) {
  const dir = await mkdtemp(join(tmpdir(), `bmad-ui-${name}-`))
  await cp(join(FIXTURES, name), dir, { recursive: true })
  return dir
}

/** A host whose focused workspace is the folder `path`. */
const focusOn = (path: string) =>
  mockHost({
    results: {
      'workspace.readContext': { branch: 'main', displayName: 'w', terminals: [], workspaceId: `r::${path}` },
      'workspace.list': { workspaces: [{ id: `r::${path}`, kind: 'worktree', name: 'w', path, branch: 'main', hostId: null }], truncated: false }
    }
  })

/** The bmad.list answer for a copy of fixture `name`. */
async function listOf(name: string) {
  const dir = await project(name)
  const worker = await mountWorker(main, { host: focusOn(dir) })
  try {
    return await worker.request('bmad.list')
  } finally {
    await worker.deactivate()
    await rm(dir, { recursive: true, force: true })
  }
}

/** One row per item, `id kind status type epic`, to compare against what the fixture holds. */
const rows = (items: Item[]) => items.map((b) => [b.id, b.kind, b.status, b.type ?? '', b.epic ?? ''].join(' '))

test('lists the active initiative’s epics and stories with their v7 statuses and types', async () => {
  const list = await listOf('v7')
  assert.equal(list.problem, undefined, list.error)
  assert.equal(list.bmad, 'v7')
  assert.deepEqual(rows(list.items.filter((b) => b.epic !== undefined || b.kind === 'epic')), [
    'epic-cart epic in-progress  ',
    'epic-payments epic planned  ',
    '1.1 story done story epic-cart',
    '1.2 story in-progress story epic-cart',
    '1.3 story blocked spike epic-cart',
    '1.4 story planned bug epic-cart',
    '1.5 story dropped story epic-cart',
    '1.6 story planned story epic-cart',
    '1.7 story planned story epic-cart',
    '2.1 story planned story epic-payments',
    '2.2 story planned story epic-payments'
  ])
  const byId = new Map(list.items.map((b) => [b.id, b]))
  assert.equal(byId.get('epic-cart')?.title, 'Shoppers manage their cart')
  assert.equal(byId.get('1.2')?.title, 'Shoppers change quantities')
  assert.equal(byId.get('1.2')?.assignee, 'amelia')
})

test('Backlog items come with no epic, and one with a story file but no Plan reads as planned', async () => {
  const list = await listOf('v7')
  assert.deepEqual(rows(list.items.filter((b) => b.kind === 'story' && b.epic === undefined)), [
    'bug-footer-overlaps-on-mobile.md story in-review bug ',
    'story-dark-mode.md story planned story '
  ])
})

test('the board’s columns are v7’s native statuses, and the epics’ statuses are v7’s container ones', async () => {
  const list = await listOf('v7')
  assert.deepEqual(
    list.statuses?.map((s) => s.name),
    ['planned', 'draft', 'ready-for-dev', 'in-progress', 'in-review', 'built', 'done', 'blocked', 'dropped']
  )
  assert.deepEqual(list.epicStatuses?.map((s) => s.name), ['planned', 'in-progress', 'done', 'dropped'])
})

test('an epic says whether it has a retrospective file', async () => {
  const list = await listOf('v7')
  const byId = new Map(list.items.map((b) => [b.id, b]))
  assert.equal(byId.get('epic-cart')?.retrospective, 'done')
  assert.equal(byId.get('epic-payments')?.retrospective, 'none')
})

test('a project in the older v7 preview layout shows the script’s refusal, in its words', async () => {
  const list = await listOf('v7-preview-layout')
  assert.equal(list.problem, 'refused')
  assert.deepEqual(list.items, [])
  assert.match(list.error ?? '', /uses the earlier layout.*bmad migrate/)
})

test('a story shows its risk and why it is blocked', async () => {
  const dir = await project('v7')
  const worker = await mountWorker(main, { host: focusOn(dir) })
  const { item } = await worker.request('bmad.show', { id: '1.3' })
  assert.equal(item?.status, 'blocked')
  assert.equal(item?.type, 'spike')
  assert.equal(item?.assignee, 'winston')
  assert.equal(item?.risk, 'high')
  assert.equal(item?.blockedReason, 'Waiting on the hosting account from ops')
  await worker.deactivate()
  await rm(dir, { recursive: true, force: true })
})

test('an external ticket store is still read: tickets.py’s status works there', async () => {
  const list = await listOf('v7-github-store')
  assert.equal(list.problem, undefined, list.error)
  assert.ok(list.items.some((b) => b.id === '1.2' && b.status === 'in-progress'))
})
