// Runs src/worker.ts's activate(orca) with the orca object Orca passes, over a mock host.
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'

const context = { branch: 'main', displayName: 'w', terminals: [] }
const ws = (id: string, name: string) => ({ id, kind: 'worktree', name, path: id.split('::')[1], branch: name, hostId: null })

/** A host whose focused workspace is the folder `path`. */
const focusOn = (path: string) =>
  mockHost({
    results: {
      'editor.open': { opened: true },
      'workspace.readContext': { ...context, workspaceId: `r::${path}` },
      'workspace.list': { workspaces: [{ ...ws(`r::${path}`, 'w'), branch: 'main' }], truncated: false }
    }
  })

/** An empty folder standing in for a workspace with no BMAD project in it. */
async function emptyFolder() {
  return mkdtemp(join(tmpdir(), 'bmad-ui-empty-'))
}

test('answers no-workspace when no workspace is focused', async () => {
  const worker = await mountWorker(main, { host: mockHost({ results: { 'workspace.readContext': null } }) })
  const answer = await worker.request('bmad.list')
  assert.equal(answer.workspace, null)
  assert.deepEqual(answer.items, [])
  assert.equal(answer.problem, 'no-workspace')
  assert.deepEqual(await worker.request('bmad.workspace'), { workspace: null, bmad: null, choice: 'auto' })
  await worker.deactivate()
})

test('a workspace with no BMAD project says so, in the workspace answer and the list', async () => {
  const dir = await emptyFolder()
  const worker = await mountWorker(main, { host: focusOn(dir) })
  assert.deepEqual(await worker.request('bmad.workspace'), { workspace: dir, bmad: null, choice: 'auto', problem: 'no-project' })
  const list = await worker.request('bmad.list')
  assert.equal(list.workspace, dir)
  assert.deepEqual(list.items, [])
  assert.deepEqual(list.ready, [])
  assert.equal(list.problem, 'no-project')
  const show = await worker.request('bmad.show', { id: '1-1-anything' })
  assert.equal(show.item, null)
  assert.equal(show.problem, 'no-project')
  const act = await worker.request('bmad.act', { id: '1-1-anything', action: 'status', value: 'done' })
  assert.equal(act.ok, false)
  assert.equal(act.problem, 'no-project')
  await worker.deactivate()
  await rm(dir, { recursive: true, force: true })
})

test('refuses malformed actions before asking any backend', async () => {
  const dir = await emptyFolder()
  const worker = await mountWorker(main, { host: focusOn(dir) })
  const refused = async (input: object) => {
    const r = await worker.request('bmad.act', input as ItemAction)
    assert.equal(r.ok, false, JSON.stringify(input))
    assert.equal(r.problem, 'failed', JSON.stringify(input))
  }
  await refused({ id: '', action: 'status', value: 'done' })
  await refused({ id: 'x', action: 'delete' })
  await refused({ id: 'x', action: 'status', value: '' })
  await refused({ id: 'x', action: 'status', value: 'a\nb' })
  await refused({ id: 'x', action: 'tick' })
  await refused({ id: 'x', action: 'tick', tick: { file: '../out.md', line: 3, text: '- [ ] t', done: true } })
  await refused({ id: 'x', action: 'tick', tick: { file: '/etc/passwd', line: 3, text: '- [ ] t', done: true } })
  await refused({ id: 'x', action: 'tick', tick: { file: 'a.md', line: -1, text: '- [ ] t', done: true } })
  await worker.deactivate()
  await rm(dir, { recursive: true, force: true })
})

test('follows the focused workspace by id when several repos share its branch and name', async () => {
  // Orca names a workspace after its branch: many repos on `main` show as `main`, and only the id tells them apart.
  const onMain = (id: string) => ({ ...ws(id, 'main'), branch: 'main' })
  const shared = { workspaces: [onMain('a::/first'), onMain('b::/second'), onMain('c::/third')], truncated: false }
  const focus = (workspaceId?: string) =>
    mountWorker(main, { host: mockHost({ results: { 'workspace.readContext': { workspaceId, branch: 'main', displayName: 'main', terminals: [] }, 'workspace.list': shared } }) })
  for (const [id, path] of [['b::/second', '/second'], ['c::/third', '/third'], ['a::/first', '/first']]) {
    const worker = await focus(id)
    assert.equal((await worker.request('bmad.workspace')).workspace, path)
    await worker.deactivate()
  }
  // Without an id (an older Orca), it still matches on branch and name.
  const old = await focus(undefined)
  assert.equal((await old.request('bmad.workspace')).workspace, '/first')
  await old.deactivate()
})

test('the board file is .bmad-board, apart from Beads UI’s', () => {
  assert.equal(main.BOARD_FILE, '.bmad-board')
})

test('opening the full-screen view makes .bmad-board and keeps it out of git', async () => {
  const dir = await emptyFolder()
  await promisify(execFile)('git', ['init', '-q', dir])
  const host = focusOn(dir)
  const worker = await mountWorker(main, { host })
  assert.deepEqual(await worker.request('bmad.board'), { ok: true })
  assert.equal(await readFile(join(dir, '.bmad-board'), 'utf8'), '')
  assert.match(await readFile(join(dir, '.git', 'info', 'exclude'), 'utf8'), /^\/\.bmad-board$/m)
  // A second open adds nothing more to the exclude file.
  await worker.request('bmad.board')
  assert.equal((await readFile(join(dir, '.git', 'info', 'exclude'), 'utf8')).match(/bmad-board/g)?.length, 1)
  await worker.deactivate()
  await rm(dir, { recursive: true, force: true })
})
