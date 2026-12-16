// What a v6 story or epic shows in full, beyond its list row: a story's Tasks, an epic's text and retrospective action items.
import '../protocol'

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/
const FENCE = /^\s{0,3}(```|~~~)/
const CHECKBOX = /^(\s*)[-*+]\s+\[([ xX])\]\s/

/**
 * The Tasks of a story file: every checkbox under its Tasks heading (classic `## Tasks / Subtasks`, v6.12 spec
 * `## Tasks & Acceptance`), down to the next heading as high. Each keeps its line as read, so a tick can be checked.
 */
export function tasksOf(file: string, text: string): TaskLine[] {
  const tasks: TaskLine[] = []
  let level = 0
  let fenced = false
  text.split(/\r?\n/).forEach((line, i) => {
    if (FENCE.test(line)) fenced = !fenced
    if (fenced) return
    const h = HEADING.exec(line)
    if (h) {
      if (level && h[1].length <= level) level = 0
      if (!level && /^tasks\b/i.test(h[2])) level = h[1].length
      return
    }
    const box = level ? CHECKBOX.exec(line) : null
    if (box) tasks.push({ file, line: i + 1, text: line, done: box[2] !== ' ', depth: Math.floor(box[1].replace(/\t/g, '  ').length / 2) })
  })
  return tasks
}

/** Where an epic is written: the largest `Epic N` section of the epics list (its own shard, else its part of epics.md, not the Epic List summary). */
export function epicSection(text: string, num: string): { start: number; body: string } | null {
  const lines = text.split(/\r?\n/)
  let best: { start: number; end: number } | null = null
  let fenced = false
  const heads: { i: number; level: number; epic?: string }[] = []
  lines.forEach((line, i) => {
    if (FENCE.test(line)) fenced = !fenced
    const h = fenced ? null : HEADING.exec(line)
    if (h) heads.push({ i, level: h[1].length, epic: /^Epic\s+(\d+)\b/i.exec(h[2])?.[1] })
  })
  heads.forEach((h, k) => {
    if (h.epic === undefined || Number(h.epic) !== Number(num)) return
    const next = heads.slice(k + 1).find((n) => n.level <= h.level)
    const end = next ? next.i : lines.length
    if (!best || end - h.i > best.end - best.start) best = { start: h.i, end }
  })
  if (!best) return null
  const { start, end } = best as { start: number; end: number }
  return { start: start + 1, body: lines.slice(start, end).join('\n').replace(/\s+$/, '\n') }
}

/** v6.12: an epic's action items from Sprint status that are still open or in progress. */
export function sprintActions(items: Record<string, string>[], num: string): { text: string; status: string }[] {
  return items
    .filter((a) => Number(a.epic) === Number(num) && (a.status === 'open' || a.status === 'in-progress') && a.action)
    .map((a) => ({ text: a.action, status: a.status }))
}

/**
 * v6.0 keeps action items only in the retrospective's prose: the numbered items under its Action Items heading,
 * and every unticked checkbox (preparation tasks). All count as open.
 */
export function retroFileActions(text: string): { text: string; status: string }[] {
  const out: { text: string; status: string }[] = []
  let level = 0
  for (const line of text.split(/\r?\n/)) {
    const h = HEADING.exec(line)
    if (h) {
      if (level && h[1].length <= level) level = 0
      if (!level && /^action items\b/i.test(h[2])) level = h[1].length
      continue
    }
    const numbered = level ? /^\d+[.)]\s+(.+?)\s*$/.exec(line) : null
    const box = /^\s*[-*+]\s+\[ \]\s+(.+?)\s*$/.exec(line)
    const found = numbered?.[1] ?? box?.[1]
    if (found) out.push({ text: found, status: 'open' })
  }
  return out
}
