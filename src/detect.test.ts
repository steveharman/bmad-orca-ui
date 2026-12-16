// The BMAD version of the focused workspace, asked of the worker as the panel asks it: bmad.workspace.
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { JsonValue } from 'orca'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'

const FIXTURES = fileURLToPath(new URL('../test/fixtures/', import.meta.url))

/** A copy of the fixture project `name` in a fresh temp folder, so no test changes the repo's fixtures. */
async function project(name: string) {
  const dir = await mkdtemp(join(tmpdir(), `bmad-ui-${name}-`))
  await cp(join(FIXTURES, name), dir, { recursive: true })
  return dir
}

/** A host whose focused workspace is the folder `path`, with the plugin's storage holding `storage`. */
const focusOn = (path: string, storage: Record<string, JsonValue> = {}) =>
  mockHost({
    storage,
    results: {
      'workspace.readContext': { branch: 'main', displayName: 'w', terminals: [], workspaceId: `r::${path}` },
      'workspace.list': { workspaces: [{ id: `r::${path}`, kind: 'worktree', name: 'w', path, branch: 'main', hostId: null }], truncated: false }
    }
  })

/** Asks bmad.workspace of a copy of fixture `name`, after `change` has removed or added files in it. */
async function workspaceAnswer(name: string, change?: (dir: string) => Promise<unknown>) {
  const dir = await project(name)
  await change?.(dir)
  const worker = await mountWorker(main, { host: focusOn(dir) })
  try {
    return { dir, answer: await worker.request('bmad.workspace') }
  } finally {
    await worker.deactivate()
    await rm(dir, { recursive: true, force: true })
  }
}

test('a v6.0 project reads as v6', async () => {
  const { dir, answer } = await workspaceAnswer('v6.0')
  assert.deepEqual(answer, { workspace: dir, bmad: 'v6', choice: 'auto' })
})

test('a v6.12 project reads as v6', async () => {
  const { dir, answer } = await workspaceAnswer('v6.12')
  assert.deepEqual(answer, { workspace: dir, bmad: 'v6', choice: 'auto' })
})

test('a v7 project reads as v7', async () => {
  const { dir, answer } = await workspaceAnswer('v7')
  assert.deepEqual(answer, { workspace: dir, bmad: 'v7', choice: 'auto' })
})

test('a project with both v6 and v7 markers reads as v7', async () => {
  const { dir, answer } = await workspaceAnswer('v6-v7-mixed')
  assert.deepEqual(answer, { workspace: dir, bmad: 'v7', choice: 'auto' })
})

test('an empty folder holds no BMAD project', async () => {
  const { dir, answer } = await workspaceAnswer('empty')
  assert.deepEqual(answer, { workspace: dir, bmad: null, choice: 'auto', problem: 'no-project' })
})

test('every v7 layout reads as v7: no ticket script, tickets on GitHub, the 7 preview layout', async () => {
  for (const name of ['v7-no-script', 'v7-github-store', 'v7-preview-layout']) {
    const { answer } = await workspaceAnswer(name)
    assert.equal(answer.bmad, 'v7', name)
  }
})

const gone = (dir: string, ...paths: string[]) => Promise.all(paths.map((p) => rm(join(dir, p), { recursive: true, force: true })))

test('v7 is known by its ticket lists alone, in the output folder the config names', async () => {
  const bare = (dir: string) => gone(dir, '_bmad/scripts', '_bmad/method', '.claude')
  assert.equal((await workspaceAnswer('v7', bare)).answer.bmad, 'v7')
  // The 7 preview layout keeps tickets.toml beside the initiative's page, not in a tickets/ folder.
  assert.equal((await workspaceAnswer('v7-preview-layout', bare)).answer.bmad, 'v7')
  // A configured output folder is where the ticket lists are looked for.
  const moved = async (dir: string) => {
    await bare(dir)
    await cp(join(dir, '_bmad-output'), join(dir, 'planning'), { recursive: true })
    await gone(dir, '_bmad-output')
    await writeFile(join(dir, '_bmad/config.toml'), '[core]\noutput_folder = "{project-root}/planning"\n')
  }
  assert.equal((await workspaceAnswer('v7', moved)).answer.bmad, 'v7')
})

test('v6 is known without its install manifest: by the bmm config, the central config, the sprint status or the epics list', async () => {
  const noManifest = (dir: string) => gone(dir, '_bmad/_config')
  assert.equal((await workspaceAnswer('v6.0', noManifest)).answer.bmad, 'v6')
  assert.equal((await workspaceAnswer('v6.12', async (d) => gone(d, '_bmad/_config', '_bmad/bmm', '_bmad/core', '_bmad-output'))).answer.bmad, 'v6')
  const onlyOutput = (dir: string) => gone(dir, '_bmad')
  assert.equal((await workspaceAnswer('v6.12', onlyOutput)).answer.bmad, 'v6')
  assert.equal((await workspaceAnswer('v6.0', async (d) => gone(d, '_bmad', '_bmad-output/implementation-artifacts'))).answer.bmad, 'v6')
})

test('a central config alone, or v6 files archived by the v7 migration, is no project', async () => {
  const configOnly = async (dir: string) => {
    await mkdir(join(dir, '_bmad'))
    await writeFile(join(dir, '_bmad/config.toml'), '[core]\nproject_name = "x"\n')
    const archive = join(dir, '_bmad-output/initiative-x/archive-v6')
    await mkdir(archive, { recursive: true })
    await writeFile(join(archive, 'sprint-status.yaml'), 'development_status:\n')
  }
  assert.equal((await workspaceAnswer('empty', configOnly)).answer.bmad, null)
})

/** Asks bmad.workspace of a copy of fixture `name` with the plugin's storage holding what `storage(dir)` gives. */
async function withStorage(name: string, storage: (dir: string) => Record<string, JsonValue>) {
  const dir = await project(name)
  const worker = await mountWorker(main, { host: focusOn(dir, storage(dir)) })
  try {
    return { dir, answer: await worker.request('bmad.workspace') }
  } finally {
    await worker.deactivate()
    await rm(dir, { recursive: true, force: true })
  }
}

test('the Version override in the workspace’s preferences beats detection', async () => {
  const forced = await withStorage('v7', (dir) => ({ [`prefs:${dir}`]: { hideDone: true, epics: [], version: 'v6' } }))
  assert.deepEqual(forced.answer, { workspace: forced.dir, bmad: 'v6', choice: 'v6' })
  // Even a folder with no project in it reads as the chosen version (read-only: v7 without its ticket script).
  const empty = await withStorage('empty', (dir) => ({ [`prefs:${dir}`]: { version: 'v7' } }))
  const { readOnly, ...rest } = empty.answer
  assert.deepEqual(rest, { workspace: empty.dir, bmad: 'v7', choice: 'v7' })
  assert.match(readOnly ?? '', /tickets\.py/)
})

test('Auto, no preference, an unknown value or another workspace’s override all leave detection in charge', async () => {
  for (const prefs of [(dir: string) => ({ [`prefs:${dir}`]: { version: 'auto' } }), () => ({}), (dir: string) => ({ [`prefs:${dir}`]: { version: 'v5' } }), () => ({ 'prefs:/elsewhere': { version: 'v7' } })]) {
    const { dir, answer } = await withStorage('v6.0', prefs)
    assert.deepEqual(answer, { workspace: dir, bmad: 'v6', choice: 'auto' })
  }
})

test('a changed override is read on the next request, no reload needed', async () => {
  const dir = await project('v6.12')
  const host = focusOn(dir)
  const worker = await mountWorker(main, { host })
  try {
    assert.equal((await worker.request('bmad.workspace')).bmad, 'v6')
    // The panel writes the override while the worker runs. (v7 here has no ticket script, so it reads as read-only.)
    host.respond('storage.get', { value: { version: 'v7' } })
    const { readOnly: _, ...v7 } = await worker.request('bmad.workspace')
    assert.deepEqual(v7, { workspace: dir, bmad: 'v7', choice: 'v7' })
    host.respond('storage.get', { value: { version: 'auto' } })
    assert.equal((await worker.request('bmad.workspace')).bmad, 'v6')
  } finally {
    await worker.deactivate()
    await rm(dir, { recursive: true, force: true })
  }
})
