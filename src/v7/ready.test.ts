// The v7 Ready tab: what BMAD's tickets.py `next` says is ready to start, asked of the worker as the panel asks it.
// These run the real vendored tickets.py with uv; without uv they are skipped, saying so.
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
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
const test = (name: string, fn: () => Promise<void>) => nodeTest(name, { skip: uv ? false : NO_UV }, fn)

const focusOn = (path: string) =>
  mockHost({
    results: {
      'workspace.readContext': { branch: 'main', displayName: 'w', terminals: [], workspaceId: `r::${path}` },
      'workspace.list': { workspaces: [{ id: `r::${path}`, kind: 'worktree', name: 'w', path, branch: 'main', hostId: null }], truncated: false }
    }
  })

/** The bmad.list answer for a copy of fixture `name`, after `change` edits the copy. */
async function listOf(name: string, change?: (dir: string) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), `bmad-ui-${name}-`))
  await cp(join(FIXTURES, name), dir, { recursive: true })
  await change?.(dir)
  const worker = await mountWorker(main, { host: focusOn(dir) })
  try {
    return await worker.request('bmad.list')
  } finally {
    await worker.deactivate()
    await rm(dir, { recursive: true, force: true })
  }
}

test('Ready lists what tickets.py next says is ready to start, in its order, then the Backlog’s', async () => {
  const list = await listOf('v7')
  assert.equal(list.problem, undefined, list.error)
  assert.deepEqual(list.ready, ['1.7', 'story-dark-mode.md'])
})

test('a story waiting on an unfinished prerequisite is not listed, and is once that prerequisite is in review', async () => {
  // 1.6 waits on 1.2, which is in progress in the fixture.
  assert.ok(!(await listOf('v7')).ready.includes('1.6'))
  const plan = '_bmad-output/initiative-checkout/tickets/epic-cart/tickets/story-shoppers-change-quantities-plan.md'
  const list = await listOf('v7', async (dir) => {
    const file = join(dir, plan)
    await writeFile(file, (await readFile(file, 'utf8')).replace(/^status: in-progress.*$/m, 'status: in-review'))
  })
  assert.deepEqual(list.ready, ['1.6', '1.7', 'story-dark-mode.md'])
})

test('with an external ticket store the list still comes, and Ready carries the script’s refusal of next, in its words', async () => {
  const list = await listOf('v7-github-store')
  assert.equal(list.problem, undefined, list.error)
  assert.ok(list.items.length > 0)
  assert.deepEqual(list.ready, [])
  assert.match(list.readyError ?? '', /store is github: sync ticket status from the tracker first/)
})
