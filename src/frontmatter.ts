// A markdown file's frontmatter, read once for every BMAD version: found as BMAD's frontmatter.py finds it, and its
// values typed as frontmatter.py's typed loader reads them (the subset BMAD writes). Not a YAML parser.

/** The `---` fence lines: the opening one starts the file, the closing one starts a line (frontmatter.py `_FENCE`). */
const FENCE = /^---[ \t]*(?:\r?\n|$)/m

/** A YAML scalar as frontmatter.py's typed loader reads it: true/false, whole numbers and null typed, the rest text. */
function yamlScalar(raw: string): unknown {
  const v = raw.trim()
  if (v.startsWith('"')) {
    const m = /^"((?:\\.|[^"\\])*)"/.exec(v)
    if (m) return JSON.parse(`"${m[1].replace(/\\'/g, "'")}"`)
  }
  if (v.startsWith("'")) {
    const m = /^'((?:''|[^'])*)'/.exec(v)
    if (m) return m[1].replace(/''/g, "'")
  }
  const plain = v.replace(/(^|\s+)#.*$/, '').trim()
  if (plain.startsWith('[')) return flowList(plain)
  if (plain === '' || plain === '~' || /^(null|Null|NULL)$/.test(plain)) return ''
  if (plain === 'true' || plain === 'false') return plain === 'true'
  if (/^-?(?:0|[1-9][0-9]*)$/.test(plain)) return Number(plain)
  return plain
}

/** `[a, "b", 1]` as a list. */
function flowList(raw: string): unknown[] {
  const inner = raw.slice(1, raw.lastIndexOf(']'))
  const items: string[] = []
  let cur = ''
  let quote = ''
  for (const c of inner) {
    if (quote) {
      cur += c
      if (c === quote) quote = ''
    } else if (c === '"' || c === "'") (quote = c), (cur += c)
    else if (c === ',') items.push(cur), (cur = '')
    else cur += c
  }
  if (cur.trim()) items.push(cur)
  return items.map((x) => x.trim()).filter(Boolean).map(yamlScalar)
}

export interface Frontmatter {
  /** Top-level keys, typed; a block list under a key reads as a list. `{}` when the file has no frontmatter. */
  data: Record<string, unknown>
  /** The 0-based line the body starts on, just past the closing fence; 0 when the file has no frontmatter. */
  bodyStart: number
  /** The text past the closing fence, as written; the whole text when the file has no frontmatter. */
  body: string
}

/** A markdown file's frontmatter and where its body starts. A leading byte-order mark is skipped; an unclosed block is no frontmatter. */
export function readFrontmatter(text: string): Frontmatter {
  const t = text.replace(/^\uFEFF/, '')
  const open = FENCE.exec(t)
  if (!open || open.index !== 0) return { data: {}, bodyStart: 0, body: text }
  const rest = t.slice(open[0].length)
  const close = FENCE.exec(rest)
  if (!close) return { data: {}, bodyStart: 0, body: text }
  const block = rest.slice(0, close.index)
  const data: Record<string, unknown> = {}
  let last: string | null = null
  for (const line of block.split(/\r?\n/)) {
    if (!line.trim() || /^\s*#/.test(line)) continue
    const item = /^\s*-\s+(.*)$/.exec(line)
    if (item && last !== null) {
      const list = Array.isArray(data[last]) ? (data[last] as unknown[]) : (data[last] = [])
      list.push(yamlScalar(item[1]))
      continue
    }
    if (/^\s/.test(line)) continue
    const m = /^([^\s:#][^:]*?|"[^"]*"|'[^']*'):(?:\s+(.*))?$/.exec(line)
    if (!m) continue
    last = String(yamlScalar(m[1]))
    data[last] = yamlScalar(m[2] ?? '')
  }
  // The closing fence starts a line: the newlines before it count the lines before it.
  const closingLine = (open[0] + block).split('\n').length - 1
  return { data, bodyStart: closingLine + 1, body: rest.slice(close.index + close[0].length) }
}
