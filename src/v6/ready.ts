// v6 Ready: what BMAD would pick up next. dev-story takes the first ready-for-dev story and create-story the first
// backlog story, both reading Sprint status top to bottom; create-story refuses a story whose epic is done.
// So: every ready-for-dev story, then the next backlog story of an unfinished epic, in Sprint status order.
import '../protocol'

/** `sprintKeys`: Sprint status's development keys in file order. Stories it lacks follow, in list order. */
export function readyOf(items: Item[], sprintKeys: string[]): string[] {
  const at = new Map(sprintKeys.map((k, i) => [k, i]))
  const stories = items
    .filter((b) => b.kind === 'story')
    .map((b, i) => ({ b, rank: at.get(b.id) ?? sprintKeys.length + i }))
    .sort((x, y) => x.rank - y.rank)
    .map(({ b }) => b)
  const done = new Set(items.filter((b) => b.kind === 'epic' && b.status === 'done').map((b) => b.id))
  const next = stories.find((b) => b.status === 'backlog' && !done.has(b.epic ?? ''))
  return [...stories.filter((b) => b.status === 'ready-for-dev'), ...(next ? [next] : [])].map((b) => b.id)
}
