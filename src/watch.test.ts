// Live refresh: the worker watches the focused BMAD project's folders and tells the panel to reload, once per burst of writes.
import { appendFile, cp, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import type { MockHost, TestWorker } from 'orca/testing'
import * as main from './worker'

const FIXTURES = fileURLToPath(new URL('../test/fixtures/', import.meta.url))

/** A copy of the fixture project `name` in a fresh temp folder, so no test changes the repo's fixtures. */
async function project(name: string) {
  const dir = await mkdtemp(join(tmpdir(), `bmad-ui-${name}-`))
  await cp(join(FIXTURES, name), dir, { recursive: true })
  return dir
}

const context = (path: string) => ({ branch: 'main', displayName: 'w', terminals: [], workspaceId: `r::${path}` })
const listing = (path: string) => ({ workspaces: [{ id: `r::${path}`, kind: 'worktree', name: 'w', path, branch: 'main', hostId: null }], truncated: false })

/** A host whose focused workspace is the folder `path`. */
const focusOn = (path: string) => mockHost({ results: { 'workspace.readContext': context(path), 'workspace.list': listing(path) } })

/** Focuses `path` and tells the worker, as Orca does when the person switches workspace. */
async function switchTo(worker: TestWorker, host: MockHost, path: string) {
  host.respond('workspace.readContext', context(path))
  host.respond('workspace.list', listing(path))
  await worker.emit('workspace.changed', { context: context(path) })
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const reloads = (worker: TestWorker) => worker.posts.filter((p) => p.event === 'bmad.changed')

/** A worker watching `dir`, settled: whatever the copy itself stirred up is behind it. */
async function watching(dir: string) {
  const host = focusOn(dir)
  const worker = await mountWorker(main, { host })
  await switchTo(worker, host, dir)
  await sleep(400)
  return { host, worker, before: reloads(worker).length }
}

const SPRINT = '_bmad-output/implementation-artifacts/sprint-status.yaml'

test('editing Sprint status tells the panel to reload, once', async () => {
  const dir = await project('v6.12')
  const { worker, before } = await watching(dir)
  await appendFile(join(dir, SPRINT), '\n# touched\n')
  await sleep(1500)
  const after = reloads(worker).slice(before)
  assert.equal(after.length, 1)
  assert.deepEqual(after[0].payload, { workspace: dir })
  await worker.deactivate()
  await rm(dir, { recursive: true, force: true })
})

test('a burst of writes to story files reloads once', async () => {
  const dir = await project('v6.12')
  const { worker, before } = await watching(dir)
  try {
    for (let i = 0; i < 8; i++) {
      await writeFile(join(dir, '_bmad-output/implementation-artifacts/1-3-plant-data-model.md'), `# Story 1.3: Plant data model\n\nStatus: review\n\nedit ${i}\n`)
      await sleep(30)
    }
    await sleep(1500)
    assert.equal(reloads(worker).length - before, 1)
  } finally {
    await worker.deactivate()
    await rm(dir, { recursive: true, force: true })
  }
})

test('switching workspace moves the watch to the new one', async () => {
  const first = await project('v6.12')
  const second = await project('v7')
  const { host, worker } = await watching(first)
  try {
    await switchTo(worker, host, second)
    await sleep(400)
    const before = reloads(worker).length
    await appendFile(join(first, SPRINT), '\n# not watched any more\n')
    await sleep(1000)
    assert.equal(reloads(worker).length, before, 'the old workspace is no longer watched')
    // v7 keeps its tickets in the output folder.
    await appendFile(join(second, '_bmad-output/initiative-checkout/tickets/tickets.toml'), '\n# touched\n')
    await sleep(1500)
    assert.deepEqual(reloads(worker).slice(before).map((p) => p.payload), [{ workspace: second }])
  } finally {
    await worker.deactivate()
    await rm(first, { recursive: true, force: true })
    await rm(second, { recursive: true, force: true })
  }
})

test('unloading the plugin stops the watch', async () => {
  const dir = await project('v6.12')
  const { worker, before } = await watching(dir)
  await worker.deactivate()
  try {
    await appendFile(join(dir, SPRINT), '\n# after unload\n')
    await sleep(1000)
    assert.equal(reloads(worker).length, before)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('a change to BMAD’s config reloads too', async () => {
  const dir = await project('v6.12')
  const { worker, before } = await watching(dir)
  try {
    await appendFile(join(dir, '_bmad/config.toml'), '\n# touched\n')
    await sleep(1500)
    assert.equal(reloads(worker).length - before, 1)
  } finally {
    await worker.deactivate()
    await rm(dir, { recursive: true, force: true })
  }
})

test('files in the workspace outside BMAD’s folders do not reload', async () => {
  const dir = await project('v6.12')
  const { worker, before } = await watching(dir)
  try {
    await writeFile(join(dir, 'README.md'), 'hello\n')
    await writeFile(join(dir, '.bmad-board'), '')
    await sleep(1000)
    assert.equal(reloads(worker).length, before)
  } finally {
    await worker.deactivate()
    await rm(dir, { recursive: true, force: true })
  }
})
