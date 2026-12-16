// v7's writes (ADR 0001): a story's status through tickets.py mark, which creates its Plan when it has none; an
// epic's status line in the epic's own file, which the script has no verb for; a Plan's Task ticked in place.
import type { Scope } from '../backend'
import '../protocol'
import { readScope, STATUSES } from './backend'
import { tickets } from './tickets'

const refuse = (error: string): ActResult => ({ ok: false, problem: 'failed', error })

/** The statuses tickets.py mark takes: v7's, less `planned`, which is a story with no Plan and no status to write. */
const markable = (value: string) => value !== 'planned' && STATUSES.some((s) => s.name === value)

/** The item `id` names in the Initiative picker's scope, with how tickets.py names it when it is a story. */
async function locate(root: string, id: string, scope?: Scope) {
  const tree = (await readScope(root, scope)).tree
  return { item: tree.items.find((b) => b.id === id), row: tree.rows.find((r) => r.ref === id), epicFile: tree.epicFiles.get(id) }
}

/** `[dir] ref` as mark and find take them. */
const named = (at: { dir?: string; ref: string }) => [...(at.dir ? [at.dir] : []), at.ref]

/** A story's status, through mark: the script writes the Plan (creating it, frontmatter only, when missing). */
async function storyStatus(root: string, action: ItemAction, scope?: Scope): Promise<ActResult> {
  const value = action.value ?? ''
  if (!markable(value)) return refuse(`“${value}” is not a status v7 can set on a story.`)
  const { item, row } = await locate(root, action.id, scope)
  if (!item || !row) return { ok: false, problem: 'not-found' }
  // A refusal (an external store, say) throws in the script's words; the worker shows them.
  await tickets(root, ['mark', ...named(row.at), value])
  return { ok: true }
}

export async function act(root: string, action: ItemAction, scope?: Scope): Promise<ActResult> {
  if (action.action === 'status') return storyStatus(root, action, scope)
  return refuse('Not available yet.')
}
