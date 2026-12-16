// A small reader for the YAML v6 writes: sprint-status.yaml and markdown frontmatter. Not a YAML parser: it reads
// the flat shapes BMAD writes, line by line, and keeps each value's line number so a later write can change that one
// line and leave every other byte (comments, blank lines, key order) as it was.

/** A `key: value` line: the key, its value unquoted, and its 1-based line number. */
export interface Entry {
  key: string
  value: string
  line: number
}

export interface SprintStatus {
  /** Top-level keys: generated, last_updated, project, story_location... */
  top: Map<string, Entry>
  /** `development_status`, in file order: epic-N, N-M-slug, epic-N-retrospective, and anything else found there. */
  development: Entry[]
  /** v6.12's retrospective action items, each as its flat keys. */
  actionItems: Record<string, string>[]
}

/** A scalar as written: quotes dropped, a trailing comment dropped. */
export function scalar(raw: string): string {
  const s = raw.trim()
  const q = /^(["'])((?:\\.|(?!\1).)*)\1/.exec(s)
  if (q) return q[1] === "'" ? q[2].replace(/''/g, "'") : q[2].replace(/\\"/g, '"')
  return s.replace(/(^|\s+)#.*$/, '').trim()
}

const KEY = /^([^\s#:'"-][^:#]*?|"[^"]*"|'[^']*'):(?:\s+(.*?))?\s*$/

/** Reads sprint-status.yaml. Lines it does not understand are skipped, never fatal. */
export function readSprintStatus(text: string): SprintStatus {
  const lines = text.split(/\r?\n/)
  const top = new Map<string, Entry>()
  const development: Entry[] = []
  const actionItems: Record<string, string>[] = []
  let section = ''
  lines.forEach((line, i) => {
    if (!line.trim() || /^\s*#/.test(line)) return
    const indented = /^\s/.test(line)
    if (!indented) {
      const m = KEY.exec(line)
      if (!m) return
      section = scalar(m[1])
      let value = m[2] ?? ''
      // A long value wrapped onto the next line (`story_location:` then the path, indented).
      const next = lines[i + 1]
      if (!value && next && /^\s+\S/.test(next) && !KEY.exec(next.trim()) && !/^\s*-\s/.test(next)) value = next
      top.set(section, { key: section, value: scalar(value), line: i + 1 })
      return
    }
    if (section === 'development_status') {
      const m = KEY.exec(line.trim())
      if (m) development.push({ key: scalar(m[1]), value: scalar(m[2] ?? ''), line: i + 1 })
    } else if (section === 'action_items') {
      const item = /^\s*-\s+(.*)$/.exec(line)
      if (item) actionItems.push({})
      const m = KEY.exec((item ? item[1] : line).trim())
      if (m && actionItems.length) actionItems[actionItems.length - 1][scalar(m[1])] = scalar(m[2] ?? '')
    }
  })
  return { top, development, actionItems }
}

/** A markdown file's frontmatter (`---` first line) as flat keys, and the line its body starts on (0-based). */
export function frontmatter(text: string): { data: Record<string, string>; bodyStart: number } {
  const lines = text.split(/\r?\n/)
  if (lines[0]?.trim() !== '---') return { data: {}, bodyStart: 0 }
  const data: Record<string, string> = {}
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---') return { data, bodyStart: i + 1 }
    const m = /^\s*$/.test(lines[i]) ? null : KEY.exec(lines[i])
    if (m) data[scalar(m[1])] = scalar(m[2] ?? '')
  }
  return { data: {}, bodyStart: 0 }
}
