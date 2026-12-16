// v7's statuses through the panel's model: which side panel group, which board column, what Hide done hides.
import { assert, test } from 'orca/testing'
import * as model from '../model.ts'
import { EPIC_STATUSES, STATUSES } from './backend.ts'

model.useStatuses(STATUSES, EPIC_STATUSES)

const story = (id: string, status: string): Item => ({ id, kind: 'story', title: `Story ${id}`, status })

test('each v7 status falls in its category', () => {
  const category = Object.fromEntries(model.statusNames().map((s) => [s, model.categoryOf(s)]))
  assert.deepEqual(category, {
    planned: 'todo',
    draft: 'todo',
    'ready-for-dev': 'todo',
    'in-progress': 'doing',
    'in-review': 'review',
    built: 'review',
    done: 'done',
    blocked: 'blocked',
    dropped: 'dropped'
  })
})

test('the side panel puts blocked and dropped stories in groups of their own, not with To do or Done', () => {
  const statuses = model.statusNames()
  const groups = model.sections(statuses.map((s) => story(s, s)))
  assert.deepEqual(
    groups.map(([k, l]) => `${k}: ${l.map((b) => b.id).join(' ')}`),
    ['doing: in-progress', 'review: in-review built', 'todo: planned draft ready-for-dev', 'blocked: blocked', 'dropped: dropped', 'done: done']
  )
})

test('the board has a column per v7 status, and only done is a done column', () => {
  const { full, shown } = model.boardColumns(model.statusNames(), [], true)
  assert.equal(full.length, 9)
  assert.deepEqual(full.filter((s) => !shown.includes(s)), ['done'])
})
