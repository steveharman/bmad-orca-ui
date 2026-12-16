// v7's writes (ADR 0001): a story's status through tickets.py mark, which creates its Plan when it has none; an
// epic's status line in the epic's own file, which the script has no verb for; a Plan's Task ticked in place.
import { readFile, realpath, writeFile } from 'node:fs/promises'
import { isAbsolute, join, relative } from 'node:path'
import type { Scope } from '../backend'
import '../protocol'
import { EPIC_STATUSES, readScope, STATUSES, type Origin } from './backend'
import { tickLine } from '../tick'
import { tasksOf } from '../v6/detail'
import { storyDetail } from './detail'
import { tickets } from './tickets'

const refuse = (error: string): ActResult => ({ ok: false, problem: 'failed', error })

/** The statuses tickets.py mark takes: v7's, less `planned`, which is a story with no Plan and no status to write. */
const markable = (value: string) => value !== 'planned' && STATUSES.some((s) => s.name === value)

/** The item `id` names in the Initiative picker's scope, with how tickets.py names it when it is a story. */
async function locate(root: string, id: string, scope?: Scope) {
  const tree = (await readScope(root, scope)).tree
  return { item: tree.items.find((b) => b.id === id), origin: tree.origins.get(id) }
}

/** `[dir] ref` as mark and find take them. */
const named = (at: Origin) => [...(at.dir ? [at.dir] : []), at.ref]

/** A story's status, through mark: the script writes the Plan (creating it, frontmatter only, when missing). */
async function storyStatus(root: string, action: ItemAction, scope?: Scope): Promise<ActResult> {
  const value = action.value ?? ''
  if (!markable(value)) return refuse(`“${value}” is not a status v7 can set on a story.`)
  const { item, origin } = await locate(root, action.id, scope)
  if (item?.kind !== 'story' || !origin) return { ok: false, problem: 'not-found' }
  // A refusal (an external store, say) throws in the script's words; the worker shows them.
  await tickets(root, ['mark', ...named(origin), value])
  return { ok: true }
}

/** The statuses an epic's file may carry: v7's container statuses (`planned` is no status line, not one to write). */
const epicSettable = (value: string) => value !== 'planned' && EPIC_STATUSES.some((s) => s.name === value)

/**
 * `text` with its frontmatter's `status:` set to `value`: the line's value replaced (its indent and any trailing comment
 * kept), or a line added at the end of the frontmatter when it has none. Null when the file has no frontmatter.
 */
export function withStatus(text: string, value: string): string | null {
  const lines = text.split('\n')
  if (lines[0]?.replace(/\r$/, '') !== '---') return null
  const end = lines.findIndex((l, i) => i > 0 && l.replace(/\r$/, '') === '---')
  if (end < 0) return null
  const at = lines.findIndex((l, i) => i > 0 && i < end && /^status\s*:/.test(l))
  const cr = lines[0].endsWith('\r') ? '\r' : ''
  if (at < 0) lines.splice(end, 0, `status: ${value}${cr}`)
  else lines[at] = lines[at].replace(/^(status\s*:\s*)(?:"[^"]*"|'[^']*'|[^\s#\r]*)/, `$1${value}`)
  return lines.join('\n')
}

/** An epic's status: the `status:` line of the epic's own file, which tickets.py has no verb for. */
async function epicStatus(root: string, action: ItemAction, scope?: Scope): Promise<ActResult> {
  const value = action.value ?? ''
  if (!epicSettable(value)) return refuse(`“${value}” is not a status v7 can set on an epic: in-progress, done or dropped.`)
  const { item, origin } = await locate(root, action.id, scope)
  if (item?.kind !== 'epic' || !origin) return { ok: false, problem: 'not-found' }
  const file = await realpath(join(origin.container, origin.ref, `${origin.ref}.md`)).catch(() => null)
  if (!file) return refuse(`${origin.ref} has no epic file to hold its status.`)
  const rel = relative(await realpath(root), file)
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return refuse(`${origin.ref}.md is outside the workspace.`)
  const text = await readFile(file, 'utf8')
  const next = withStatus(text, value)
  if (next === null) return refuse(`${rel} has no frontmatter to hold its status.`)
  if (next !== text) await writeFile(file, next)
  return { ok: true }
}

/**
 * A Plan task ticked: the story's Plan (where tickets.py find says it is) must be the file the tick names, and the line
 * one of the checkboxes under its Tasks heading, as the detail lists them. The shared writer refuses a stale line.
 */
async function tick(root: string, action: ItemAction, scope?: Scope): Promise<ActResult> {
  const t = action.tick!
  const { item, origin } = await locate(root, action.id, scope)
  if (item?.kind !== 'story' || !origin) return { ok: false, problem: 'not-found' }
  const plan = (await storyDetail(root, origin.ref, origin.dir)).plan?.file
  if (plan !== t.file) return refuse(`${t.file} is not ${item.title}’s Plan.`)
  return tickLine(root, t, (text, line) => tasksOf(t.file, text).some((task) => task.line === line))
}

export async function act(root: string, action: ItemAction, scope?: Scope): Promise<ActResult> {
  if (action.action === 'status') return storyStatus(root, action, scope)
  if (action.action === 'epic-status') return epicStatus(root, action, scope)
  return tick(root, action, scope)
}
