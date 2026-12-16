// Ticks a checkbox line: the one write that touches a single byte of a file. Shared by v6 (story Tasks) and v7 (Plan Tasks).
import { readFile, realpath, writeFile } from 'node:fs/promises'
import { join, relative, isAbsolute } from 'node:path'
import './protocol'

type Tick = NonNullable<ItemAction['tick']>

/** A Markdown checkbox list item: indent, marker, then the box whose mark is the one character this writes. */
const BOX = /^(\s*[-*+]\s+\[)([ xX])(\]\s)/

/** A line with its box mark set aside: a line ticked or unticked since it was read is still the same line. */
const unmarked = (line: string) => line.replace(BOX, '$1 $3')

const refuse = (error: string): ActResult => ({ ok: false, problem: 'failed', error })

/**
 * Sets the box on `tick.line` of `tick.file` (workspace-relative) to `tick.done`, leaving every other byte as it was.
 * Refused when the file resolves outside the workspace, when the line no longer reads `tick.text` (box mark aside: a quick
 * second tick before the reload still lands), when it is not a checkbox, or when `isTask(text, line)` says it is not one
 * the backend lets the panel tick (v6: under the story's Tasks heading).
 */
export async function tickLine(root: string, tick: Tick, isTask: (text: string, line: number) => boolean = () => true): Promise<ActResult> {
  const path = join(root, tick.file)
  const base = await realpath(root)
  const real = await realpath(path).catch(() => null)
  if (!real) return refuse(`${tick.file} is missing.`)
  const rel = relative(base, real)
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) return refuse(`${tick.file} is outside the workspace.`)
  const text = await readFile(real, 'utf8')
  const lines = text.split('\n')
  const raw = lines[tick.line - 1]
  const line = raw?.endsWith('\r') ? raw.slice(0, -1) : raw
  if (line === undefined || unmarked(line) !== unmarked(tick.text)) return refuse(`Line ${tick.line} of ${tick.file} has changed since it was read. Reloaded: try again.`)
  if (!BOX.test(line)) return refuse(`Line ${tick.line} of ${tick.file} is not a checkbox.`)
  if (!isTask(text, tick.line)) return refuse(`Line ${tick.line} of ${tick.file} is not one of the Tasks.`)
  lines[tick.line - 1] = raw.replace(BOX, `$1${tick.done ? 'x' : ' '}$3`)
  const next = lines.join('\n')
  if (next !== text) await writeFile(real, next)
  return { ok: true }
}
