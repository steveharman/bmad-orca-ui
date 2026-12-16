// What a v7 story or epic shows in full, beyond its list row: the story file (or, before it is pulled, its tickets.toml
// entry), then its Plan's sections and Tasks; an epic's own file. tickets.py `find` says where a story's files are.
import { readFile, realpath } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import '../protocol'
import { tasksOf } from '../v6/detail'
import { tickets } from './tickets'

/** What `tickets.py find [dir] <ref>` answers, the parts read here. Paths are absolute; `plan` may not exist yet. */
type Found = {
  description?: string
  verify?: string
  references?: string[]
  notes?: string[]
  story_file: string | null
  plan: string | null
}

const HEADING2 = /^##\s+(.*?)\s*#*\s*$/
const FENCE = /^\s{0,3}(```|~~~)/
/** A line that is only an opening or closing tag, like the Plan's `<frozen-after-approval reason="…">`. */
const TAG_LINE = /^\s*<\/?[a-z][\w-]*(\s[^>]*)?>\s*$/i

/**
 * A path as the panel and the editor take it: relative to the workspace, with forward slashes. tickets.py answers
 * resolved paths (macOS: /private/var for /var), so the workspace is resolved too before comparing.
 */
async function rel(root: string, file: string): Promise<string> {
  const real = await realpath(root).catch(() => root)
  const base = file.startsWith(real + sep) ? real : root
  return relative(base, file).split(sep).join('/')
}

/** A markdown file's text and the 1-based line its body starts on, past its frontmatter. */
export function stripFrontmatter(text: string): { body: string; bodyLine: number } {
  const lines = text.split(/\r?\n/)
  if (lines[0]?.trim() !== '---') return { body: text, bodyLine: 1 }
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---')
  if (end < 0) return { body: text, bodyLine: 1 }
  let start = end + 1
  while (start < lines.length && lines[start].trim() === '') start++
  return { body: lines.slice(start).join('\n'), bodyLine: start + 1 }
}

/**
 * A Plan's sections, one per `##` heading (the text before the first, if any, as "Plan"), each with the 1-based
 * line of the file its body starts on (body line k = file line `line + k`, so ticks map back). Wrapper tag lines
 * (`<frozen-after-approval …>`) read as blank lines; empty sections are dropped.
 */
export function planSections(text: string): { title: string; line: number; body: string }[] {
  const { body, bodyLine } = stripFrontmatter(text)
  const out: { title: string; line: number; lines: string[] }[] = []
  let current: { title: string; line: number; lines: string[] } = { title: 'Plan', line: bodyLine - 1, lines: [] }
  let fenced = false
  body.split('\n').forEach((line, k) => {
    if (FENCE.test(line)) fenced = !fenced
    const h = fenced ? null : HEADING2.exec(line)
    if (h) {
      out.push(current)
      current = { title: h[1], line: bodyLine + k, lines: [] }
    } else current.lines.push(!fenced && TAG_LINE.test(line) ? '' : line)
  })
  out.push(current)
  return out
    .map((s) => {
      const lead = s.lines.findIndex((l) => l.trim())
      return { title: s.title, line: s.line + 1 + lead, body: s.lines.slice(lead).join('\n').trimEnd() }
    })
    .filter((s) => s.body)
    .map((s) => ({ ...s, body: `${s.body}\n` }))
}

/** A story's text from its tickets.toml entry, for a story not pulled into a file yet. */
function entryText(found: Found): string | undefined {
  const parts: string[] = []
  if (found.description?.trim()) parts.push(found.description.trim())
  if (found.verify?.trim()) parts.push(`## Verify\n\n${found.verify.trim()}`)
  const list = (title: string, xs?: string[]) => xs?.length && parts.push(`## ${title}\n\n${xs.map((x) => `- ${x}`).join('\n')}`)
  list('References', found.references)
  list('Notes', found.notes)
  return parts.length ? `${parts.join('\n\n')}\n` : undefined
}

const read = (file: string) => readFile(file, 'utf8').catch(() => undefined)

/**
 * A story's text, Plan and Tasks: `ref` as tickets.py names it, `dir` the initiative folder (none = BMAD's active one).
 * The story file when it exists, else its entry's text; the Plan only when its file exists.
 */
export async function storyDetail(root: string, ref: string, dir?: string): Promise<Partial<ItemDetail>> {
  const found = await tickets<Found>(root, ['find', ...(dir ? [dir] : []), ref])
  const out: Partial<ItemDetail> = {}
  const story = found.story_file ? await read(found.story_file) : undefined
  if (found.story_file && story !== undefined) {
    const { body, bodyLine } = stripFrontmatter(story)
    Object.assign(out, { file: await rel(root, found.story_file), body, ...(bodyLine > 1 ? { bodyLine } : {}) })
  } else {
    const body = entryText(found)
    if (body) out.body = body
  }
  const plan = found.plan ? await read(found.plan) : undefined
  if (found.plan && plan !== undefined) {
    const file = await rel(root, found.plan)
    out.plan = { file, sections: planSections(plan) }
    out.tasks = tasksOf(file, plan)
  }
  return out
}

/** An epic's own file (`<container>/<epic>/<epic>.md`), past its frontmatter. */
export async function epicDetail(root: string, container: string, folder: string): Promise<Partial<ItemDetail>> {
  const path = join(container, folder, `${folder}.md`)
  const text = await read(path)
  if (text === undefined) return {}
  const { body, bodyLine } = stripFrontmatter(text)
  return { file: await rel(root, path), ...(body.trim() ? { body } : {}), ...(bodyLine > 1 ? { bodyLine } : {}) }
}
