// What a write does to the items the panel shows, before the worker confirms it. Pure: the panel keeps the
// worker's answers as they came and draws them with the writes still in flight laid on top, so a write that
// fails simply stops being laid on.
import type {} from './protocol.ts'
import { categoryOf } from './model.ts'

/** A write in flight. */
export type Write = { kind: 'act'; action: ItemAction }

/** What a write needs to know beyond the item itself. */
export type Context = { now: Date }

/** The fields a write changes on the item it targets, as the list holds them. */
function patchItem<B extends Item>(b: B, a: ItemAction, ctx: Context): B {
  if (a.action === 'tick' || !a.value) return b
  return { ...b, status: a.value, updated_at: ctx.now.toISOString() }
}

/** The list as it will be once every write in flight lands. */
export function applyToList<L extends { items: Item[]; ready: string[] }>(list: L, writes: Write[], ctx: Context): L {
  let items = list.items
  const touched = new Set<string>()
  for (const { action: a } of writes) {
    if (a.action === 'tick') continue
    items = items.map((b) => (b.id === a.id ? (touched.add(b.id), patchItem(b, a, ctx)) : b))
  }
  if (!touched.size) return list
  // A story that moved past To do is no longer what to pick up next; one moved back waits for the worker's answer.
  const ready = list.ready.filter((id) => !touched.has(id) || categoryOf(items.find((b) => b.id === id)?.status ?? '') === 'todo')
  return { ...list, items, ready }
}

/** One item in full as it will be once every write in flight lands. */
export function applyToDetail(d: ItemDetail, writes: Write[], ctx: Context): ItemDetail {
  let next = d
  for (const { action: a } of writes) {
    if (a.id !== next.id) continue
    if (a.action !== 'tick') next = patchItem(next, a, ctx)
    else if (a.tick && next.tasks) {
      const t = a.tick
      next = { ...next, tasks: next.tasks.map((x) => (x.file === t.file && x.line === t.line ? { ...x, done: t.done } : x)) }
    }
  }
  return next
}
