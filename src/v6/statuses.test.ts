// The panel's model under v6's declared statuses: side panel groups by category, board columns by native status.
import { assert, test } from 'orca/testing'
import * as model from '../model.ts'
import { EPIC_STATUSES, STORY_STATUSES } from './statuses.ts'

const story = (id: string, status: string): Item => ({ id, kind: 'story', title: id, status, epic: 'epic-1' })

test('v6 statuses fall in their categories', () => {
  model.useStatuses(STORY_STATUSES, EPIC_STATUSES)
  assert.equal(model.categoryOf('backlog'), 'todo')
  assert.equal(model.categoryOf('ready-for-dev'), 'todo')
  assert.equal(model.categoryOf('in-progress'), 'doing')
  assert.equal(model.categoryOf('review'), 'review')
  assert.equal(model.categoryOf('done'), 'done')
})

test('v6 board columns are its native statuses in order', () => {
  model.useStatuses(STORY_STATUSES, EPIC_STATUSES)
  assert.deepEqual(model.statusNames(), ['backlog', 'ready-for-dev', 'in-progress', 'review', 'done'])
  assert.deepEqual(model.boardColumns(model.statusNames(), [], true).shown, ['backlog', 'ready-for-dev', 'in-progress', 'review'])
})

test('the side panel groups v6 stories by category', () => {
  model.useStatuses(STORY_STATUSES, EPIC_STATUSES)
  const groups = new Map(model.sections([story('a', 'backlog'), story('b', 'ready-for-dev'), story('c', 'in-progress'), story('d', 'review'), story('e', 'done')]))
  assert.deepEqual(groups.get('todo')?.map((b) => b.id), ['a', 'b'])
  assert.deepEqual(groups.get('doing')?.map((b) => b.id), ['c'])
  assert.deepEqual(groups.get('review')?.map((b) => b.id), ['d'])
  assert.deepEqual(groups.get('done')?.map((b) => b.id), ['e'])
})

test('an epic’s progress counts its done stories over all its stories', () => {
  model.useStatuses(STORY_STATUSES, EPIC_STATUSES)
  const epic: Item = { id: 'epic-1', kind: 'epic', title: 'E', status: 'in-progress' }
  const { epics } = model.byEpic([epic, story('a', 'done'), story('b', 'review'), story('c', 'done')])
  assert.equal(epics[0].done, 2)
  assert.equal(epics[0].children.length, 3)
})
