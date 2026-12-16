// What a write shows before the worker confirms it.
import { assert, test } from 'orca/testing'
import { useStatuses } from './model.ts'
import { applyToDetail, applyToList } from './optimistic.ts'
import type { Context, Write } from './optimistic.ts'

useStatuses(
  [
    { name: 'backlog', category: 'todo' },
    { name: 'ready-for-dev', category: 'todo' },
    { name: 'in-progress', category: 'doing' },
    { name: 'done', category: 'done' }
  ],
  [
    { name: 'backlog', category: 'todo' },
    { name: 'in-progress', category: 'doing' },
    { name: 'done', category: 'done' }
  ]
)

const now = new Date('2026-11-21T10:00:00Z')
const story = (id: string, status = 'ready-for-dev', extra: Partial<Item> = {}): Item => ({ id, kind: 'story', title: `Story ${id}`, status, updated_at: '2026-11-01', ...extra })
const list = { items: [story('a'), story('b', 'backlog'), { ...story('E', 'backlog'), kind: 'epic' as const }], ready: ['a'] }
const ctx: Context = { now }
const act = (action: Omit<ItemAction, 'id'> & { id?: string }): Write => ({ kind: 'act', action: { id: 'a', ...action } as ItemAction })
const one = (l: typeof list, id: string) => l.items.find((b) => b.id === id)

test('a status change shows at once, and a story under way leaves Ready', () => {
  const l = applyToList(list, [act({ action: 'status', value: 'in-progress' })], ctx)
  assert.equal(one(l, 'a')?.status, 'in-progress')
  assert.equal(one(l, 'a')?.updated_at, now.toISOString())
  assert.deepEqual(l.ready, [])
  assert.equal(list.items[0].status, 'ready-for-dev', "the worker's answer is left as it came")
})

test("an epic's status changes the same way", () => {
  const l = applyToList(list, [act({ id: 'E', action: 'epic-status', value: 'done' })], ctx)
  assert.equal(one(l, 'E')?.status, 'done')
})

test('writes in flight stack in order', () => {
  const l = applyToList(list, [act({ action: 'status', value: 'in-progress' }), act({ action: 'status', value: 'done' })], ctx)
  assert.equal(one(l, 'a')?.status, 'done')
})

test('a tick shows on its line only, and leaves the list alone', () => {
  const tasks: TaskLine[] = [
    { file: 's.md', line: 10, text: '- [ ] Task 1', done: false, depth: 0 },
    { file: 's.md', line: 11, text: '  - [ ] Subtask 1.1', done: false, depth: 1 }
  ]
  const d: ItemDetail = { ...story('a'), tasks }
  const tick = act({ action: 'tick', tick: { file: 's.md', line: 11, text: '  - [ ] Subtask 1.1', done: true } })
  const shown = applyToDetail(d, [tick], ctx)
  assert.deepEqual(shown.tasks?.map((x) => x.done), [false, true])
  assert.equal(d.tasks?.[1].done, false)
  assert.equal(applyToList(list, [tick], ctx).items, list.items)
})

test('the open story shows its new status; a write on another item leaves it be', () => {
  const d: ItemDetail = { ...story('a') }
  assert.equal(applyToDetail(d, [act({ action: 'status', value: 'done' })], ctx).status, 'done')
  assert.equal(applyToDetail(d, [act({ id: 'b', action: 'status', value: 'done' })], ctx).status, 'ready-for-dev')
})
