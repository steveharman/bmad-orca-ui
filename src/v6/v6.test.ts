// v6 reading, asked of the worker as the panel asks it (bmad.list), on copies of the v6 fixture projects.
import { cp, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { JsonValue } from 'orca'
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from '../worker'

const FIXTURES = fileURLToPath(new URL('../../test/fixtures/', import.meta.url))

/** A copy of the fixture project `name` in a fresh temp folder, so no test changes the repo's fixtures. */
async function project(name: string) {
  const dir = await mkdtemp(join(tmpdir(), `bmad-ui-${name}-`))
  await cp(join(FIXTURES, name), dir, { recursive: true })
  return dir
}

const focusOn = (path: string, storage: Record<string, JsonValue> = {}) =>
  mockHost({
    storage,
    results: {
      'workspace.readContext': { branch: 'main', displayName: 'w', terminals: [], workspaceId: `r::${path}` },
      'workspace.list': { workspaces: [{ id: `r::${path}`, kind: 'worktree', name: 'w', path, branch: 'main', hostId: null }], truncated: false }
    }
  })

/** The bmad.list answer for a copy of fixture `name`, after `change` has edited the copy. */
async function listOf(name: string, change?: (dir: string) => Promise<unknown>) {
  const dir = await project(name)
  await change?.(dir)
  const worker = await mountWorker(main, { host: focusOn(dir) })
  try {
    return await worker.request('bmad.list')
  } finally {
    await worker.deactivate()
    await rm(dir, { recursive: true, force: true })
  }
}

/** The fields a row is compared on. */
const row = (b: Item) => [b.kind, b.id, b.title, b.status, b.epic ?? null]

test('v6.0: every epic and story of the epics list, with Sprint status', async () => {
  const answer = await listOf('v6.0')
  assert.equal(answer.problem, undefined, answer.error ?? '')
  assert.equal(answer.bmad, 'v6')
  assert.deepEqual(answer.items.map(row), [
    ['epic', 'epic-1', 'Plant Tracking Foundation', 'done', null],
    ['epic', 'epic-2', 'Plant Companion Chat', 'in-progress', null],
    ['epic', 'epic-3', 'Watering Reminders', 'backlog', null],
    ['story', '1-1-user-authentication', 'User Authentication', 'done', 'epic-1'],
    ['story', '1-2-account-management', 'Account Management', 'done', 'epic-1'],
    ['story', '1-3-plant-data-model', 'Plant Data Model', 'done', 'epic-1'],
    ['story', '2-1-personality-system', 'Personality System', 'in-progress', 'epic-2'],
    ['story', '2-2-chat-interface', 'Chat Interface', 'ready-for-dev', 'epic-2'],
    ['story', '2-3-llm-integration', 'LLM Integration', 'backlog', 'epic-2'],
    ['story', '3-1-watering-reminders', 'Watering Reminders', 'backlog', 'epic-3'],
    ['story', '3-2-reminder-snooze', 'Reminder Snooze', 'backlog', 'epic-3']
  ])
})

test('v6.12: a sharded epics list, spec and classic story files', async () => {
  const answer = await listOf('v6.12')
  assert.equal(answer.problem, undefined, answer.error ?? '')
  assert.deepEqual(answer.items.map(row), [
    ['epic', 'epic-1', 'Plant Tracking Foundation', 'done', null],
    ['epic', 'epic-2', 'Plant Companion Chat', 'in-progress', null],
    ['story', '1-1-user-authentication', 'User Authentication', 'done', 'epic-1'],
    ['story', '1-2-account-management', 'Account Management', 'done', 'epic-1'],
    ['story', '1-3-plant-data-model', 'Plant Data Model', 'done', 'epic-1'],
    ['story', '2-1-personality-system', 'Personality System', 'in-progress', 'epic-2'],
    ['story', '2-2-chat-interface', 'Chat Interface', 'backlog', 'epic-2']
  ])
  const byId = new Map(answer.items.map((b) => [b.id, b]))
  // The spec file says in-progress, as Sprint status does: in sync.
  assert.equal(byId.get('2-1-personality-system')?.outOfSync, undefined)
  assert.equal(byId.get('epic-1')?.retrospective, 'done')
  assert.equal(byId.get('epic-2')?.retrospective, 'optional')
})

test('an epic Sprint status keeps no retrospective for says it has none', async () => {
  const answer = await listOf('v6.0', async (dir) => {
    const file = join(dir, '_bmad-output/implementation-artifacts/sprint-status.yaml')
    await writeFile(file, (await readFile(file, 'utf8')).replace(/^  epic-3-retrospective: .*\n/m, ''))
  })
  const epic3 = answer.items.find((b) => b.id === 'epic-3')
  assert.equal(epic3?.retrospective, 'none')
})

test('legacy values read as what they became; a story file that disagrees with Sprint status is out of sync', async () => {
  const answer = await listOf('v6.0')
  const byId = new Map(answer.items.map((b) => [b.id, b]))
  // epic-2: contexted, 2-2: drafted in the file.
  assert.equal(byId.get('epic-2')?.status, 'in-progress')
  assert.equal(byId.get('2-2-chat-interface')?.status, 'ready-for-dev')
  // 2-1's file says ready-for-dev while Sprint status says in-progress.
  assert.equal(byId.get('2-1-personality-system')?.outOfSync, true)
  assert.equal(byId.get('1-1-user-authentication')?.outOfSync, undefined)
})

test('the list declares v6 story statuses in board order, epic statuses, and each epic’s progress', async () => {
  const answer = await listOf('v6.0')
  assert.deepEqual(answer.statuses?.map((s) => s.name), ['backlog', 'ready-for-dev', 'in-progress', 'review', 'done'])
  assert.deepEqual(answer.epicStatuses?.map((s) => s.name), ['backlog', 'in-progress', 'done'])
  assert.deepEqual(answer.epics, {
    'epic-1': { done: 3, total: 3 },
    'epic-2': { done: 0, total: 3 },
    'epic-3': { done: 0, total: 2 }
  })
})

test('Ready: stories ready for dev, then the next backlog story of the earliest unfinished epic', async () => {
  const answer = await listOf('v6.0')
  assert.deepEqual(answer.ready, ['2-2-chat-interface', '2-3-llm-integration'])
})

test('Ready follows Sprint status file order, not story numbers', async () => {
  const answer = await listOf('v6.0', async (dir) => {
    const file = join(dir, '_bmad-output/implementation-artifacts/sprint-status.yaml')
    const text = await readFile(file, 'utf8')
    // Epic 3 moved above epic 2, and 3-2 made ready for dev.
    const epic3 = /^  epic-3: backlog\n[\s\S]*?epic-3-retrospective: optional\n/m.exec(text)![0].replace('3-2-reminder-snooze: backlog', '3-2-reminder-snooze: ready-for-dev')
    await writeFile(file, text.replace(/^  epic-3: backlog\n[\s\S]*?epic-3-retrospective: optional\n/m, '').replace(/^  epic-2: /m, `${epic3}\n  epic-2: `))
  })
  assert.deepEqual(answer.ready, ['3-2-reminder-snooze', '2-2-chat-interface', '3-1-watering-reminders'])
})

test('Ready skips backlog stories of an epic marked done, as create-story does', async () => {
  const answer = await listOf('v6.0', async (dir) => {
    const file = join(dir, '_bmad-output/implementation-artifacts/sprint-status.yaml')
    await writeFile(file, (await readFile(file, 'utf8')).replace('epic-2: contexted', 'epic-2: done'))
  })
  assert.deepEqual(answer.ready, ['2-2-chat-interface', '3-1-watering-reminders'])
})

test('Ready is empty when every epic is done', async () => {
  const answer = await listOf('v6-all-done')
  assert.equal(answer.problem, undefined, answer.error ?? '')
  assert.deepEqual(answer.ready, [])
})

test('stories the epics list has but Sprint status lacks still appear, in backlog', async () => {
  const answer = await listOf('v6.0', async (dir) => {
    const file = join(dir, '_bmad-output/implementation-artifacts/sprint-status.yaml')
    await writeFile(file, (await readFile(file, 'utf8')).replace(/^\s+3-2-reminder-snooze: backlog\n/m, '').replace(/^\s+epic-3: backlog\n/m, ''))
  })
  const byId = new Map(answer.items.map((b) => [b.id, b]))
  assert.deepEqual(row(byId.get('3-2-reminder-snooze')!), ['story', '3-2-reminder-snooze', 'Reminder Snooze', 'backlog', 'epic-3'])
  assert.equal(byId.get('epic-3')?.status, 'backlog')
})

test('with no Sprint status at all, the epics list alone gives every story', async () => {
  const answer = await listOf('v6.0', (dir) => rm(join(dir, '_bmad-output/implementation-artifacts/sprint-status.yaml')))
  assert.equal(answer.problem, undefined, answer.error ?? '')
  assert.equal(answer.items.filter((b) => b.kind === 'story').length, 8)
  // 2-1 has a file saying ready-for-dev; the rest have none.
  assert.equal(answer.items.find((b) => b.id === '2-1-personality-system')?.status, 'ready-for-dev')
})

test('v6.0: folders named in _bmad/bmm/config.yaml are read', async () => {
  const answer = await listOf('v6.0', async (dir) => {
    await rename(join(dir, '_bmad-output'), join(dir, 'work'))
    await rename(join(dir, 'work/planning-artifacts'), join(dir, 'work/plans'))
    const config = join(dir, '_bmad/bmm/config.yaml')
    await writeFile(config, (await readFile(config, 'utf8')).replace(/_bmad-output\/planning-artifacts/, 'work/plans').replace(/_bmad-output\/implementation-artifacts/, 'work/implementation-artifacts'))
  })
  assert.equal(answer.problem, undefined, answer.error ?? '')
  assert.equal(answer.items.length, 11)
  assert.equal(answer.items.find((b) => b.id === '2-1-personality-system')?.status, 'in-progress')
})

test('v6.12: folders named in the custom config layer win over the installer’s', async () => {
  const answer = await listOf('v6.12', async (dir) => {
    await rename(join(dir, '_bmad-output/planning-artifacts'), join(dir, 'docs-plan'))
    await rename(join(dir, '_bmad-output/implementation-artifacts'), join(dir, 'sprint'))
    await writeFile(join(dir, '_bmad/custom/config.toml'), '[modules.bmm]\nplanning_artifacts = "{project-root}/docs-plan"\nimplementation_artifacts = "{project-root}/sprint"\n')
  })
  assert.equal(answer.problem, undefined, answer.error ?? '')
  assert.equal(answer.items.length, 7)
  assert.equal(answer.items.find((b) => b.id === '2-1-personality-system')?.status, 'in-progress')
})

test('show gives a story with its own file, and one with no file yet', async () => {
  const dir = await project('v6.12')
  const worker = await mountWorker(main, { host: focusOn(dir) })
  try {
    const spec = (await worker.request('bmad.show', { id: '2-1-personality-system' })).item
    assert.equal(spec?.file, '_bmad-output/implementation-artifacts/spec-2-1-personality-system.md')
    assert.match(spec?.body ?? '', /^---\ntitle: 'Story 2.1: Personality System'/)
    const none = (await worker.request('bmad.show', { id: '2-2-chat-interface' })).item
    assert.equal(none?.title, 'Chat Interface')
    assert.equal(none?.file, undefined)
    assert.equal((await worker.request('bmad.show', { id: 'nope' })).problem, 'not-found')
  } finally {
    await worker.deactivate()
    await rm(dir, { recursive: true, force: true })
  }
})
