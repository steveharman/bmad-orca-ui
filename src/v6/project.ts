// Reads a v6 project: its folders from BMAD's config, its epics and story titles from the epics list (one file or
// sharded), status from Sprint status, and each story's own file (classic `N-M-slug.md` or v6.12 `spec-N-M-*.md`).
import { readdir, readFile, stat } from 'node:fs/promises'
import { isAbsolute, join, relative } from 'node:path'
import { valueOf } from '../detect'
import '../protocol'
import { canonicalStatus, SPEC_AGREES } from './statuses'
import { readFrontmatter } from '../frontmatter'
import { readSprintStatus, scalar, type SprintStatus } from './yaml'

const read = (path: string) => readFile(path, 'utf8').catch(() => null)
const list = (dir: string) => readdir(dir, { withFileTypes: true }).catch(() => [])

/** The two folders v6 keeps its work in, relative to the workspace. */
export interface Folders {
  planning: string
  implementation: string
}

/** A configured path as a folder relative to `root`: `{project-root}/x` reads `x`, an absolute path inside the root reads relative. */
function folder(root: string, value: string | undefined, output: string, fallback: string): string {
  if (!value) return fallback
  const v = value.replace(/\{output_folder\}/g, output).replace(/^\{project-root\}\/?/, '').replace(/\/+$/, '')
  if (!v) return fallback
  return isAbsolute(v) ? relative(root, v) : v
}

/**
 * Where planning and implementation artifacts live: v6.12's central TOML (the custom and user layers winning),
 * else v6.0's `_bmad/bmm/config.yaml`, else BMAD's defaults under `_bmad-output`.
 */
export async function foldersOf(root: string): Promise<Folders> {
  const layers = await Promise.all(['_bmad/config.toml', '_bmad/config.user.toml', '_bmad/custom/config.toml', '_bmad/custom/config.user.toml'].map((f) => read(join(root, f))))
  const pick = (key: string, section: string) => layers.reduce<string | undefined>((v, text) => valueOf(text, key, section) ?? v, undefined)
  const yaml = await read(join(root, '_bmad/bmm/config.yaml'))
  const core = await read(join(root, '_bmad/core/config.yaml'))
  const output = folder(root, pick('output_folder', 'core') ?? valueOf(yaml, 'output_folder') ?? valueOf(core, 'output_folder'), '', '_bmad-output')
  const value = (key: string) => pick(key, 'modules.bmm') ?? valueOf(yaml, key)
  return {
    planning: folder(root, value('planning_artifacts'), output, `${output}/planning-artifacts`),
    implementation: folder(root, value('implementation_artifacts'), output, `${output}/implementation-artifacts`)
  }
}

/** sprint_plan.py's patterns for the epics list's headings. */
const EPIC_RE = /^#{1,3}\s*Epic\s+(\d+)\s*:?\s*(.*?)\s*#*\s*$/i
const STORY_RE = /^#{2,4}\s*Story\s+(\d+)\.(\d+[a-z]?)\s*:?\s*(.*?)\s*#*\s*$/i
const FENCE = /^\s{0,3}(```|~~~)/

/** Epic and story titles the epics list gives, by number: `1` and `1.2`. */
export interface EpicsListTitles {
  epics: Map<string, string>
  stories: Map<string, string>
}

/** The epics list's files: `epics.md`, else any `*epic*.md`, else the shards in an `*epic*` folder (index.md left out). */
export async function epicsListFiles(root: string, planning: string): Promise<string[]> {
  const dir = join(root, planning)
  const entries = await list(dir)
  if (entries.some((e) => e.isFile() && e.name === 'epics.md')) return [join(dir, 'epics.md')]
  const whole = entries.filter((e) => e.isFile() && /epic.*\.md$/i.test(e.name)).map((e) => join(dir, e.name))
  if (whole.length) return whole.sort()
  const shards: string[] = []
  for (const d of entries.filter((e) => e.isDirectory() && /epic/i.test(e.name))) {
    for (const f of await list(join(dir, d.name))) if (f.isFile() && f.name.endsWith('.md') && f.name !== 'index.md') shards.push(join(dir, d.name, f.name))
  }
  return shards.sort()
}

export async function readEpicsList(root: string, planning: string): Promise<EpicsListTitles> {
  const titles: EpicsListTitles = { epics: new Map(), stories: new Map() }
  for (const file of await epicsListFiles(root, planning)) {
    let fenced = false
    for (const line of (await read(file))?.split(/\r?\n/) ?? []) {
      if (FENCE.test(line)) fenced = !fenced
      if (fenced) continue
      const story = STORY_RE.exec(line)
      if (story) {
        const id = `${Number(story[1])}.${story[2].replace(/^0+(?=\d)/, '')}`
        if (!titles.stories.has(id)) titles.stories.set(id, story[3])
        continue
      }
      const epic = EPIC_RE.exec(line)
      if (epic && (epic[2] || !titles.epics.has(String(Number(epic[1]))))) titles.epics.set(String(Number(epic[1])), epic[2])
    }
  }
  return titles
}

/** Sprint status key grammar (sprint_plan.py). */
const RETRO_KEY = /^epic-(\d+)-retrospective$/
const EPIC_KEY = /^epic-(\d+)$/
const STORY_KEY = /^(\d+)-(\d+)([a-z]?)-.+/

/** v6.12's `_slug`: a story key's tail from its title. */
export function slug(title: string): string {
  const s = title.toLowerCase().replace(/[^\p{L}\p{N}_]+/gu, '-').replace(/^-+|-+$/g, '')
  return s.slice(0, 60).replace(/^-+|-+$/g, '')
}

/** A story's number `1.2a` as a sortable tuple. */
const order = (num: string): [number, number, string] => {
  const m = /^(\d+)\.(\d+)([a-z]?)$/.exec(num)!
  return [Number(m[1]), Number(m[2]), m[3]]
}
const byNumber = (a: string, b: string) => {
  const [x, y] = [order(a), order(b)]
  return x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2])
}

/** A story's own file and what it says of itself. */
export interface StoryFile {
  /** Relative to the workspace. */
  file: string
  status?: string
  title?: string
  spec: boolean
  mtime: string
}

/** Where a story file states its status: the value as written and its 0-based line, or undefined when it states none. */
export function statusAt(text: string): { value: string; line: number } | undefined {
  const { bodyStart } = readFrontmatter(text)
  const lines = text.split(/\r?\n/)
  for (let i = bodyStart; i < lines.length; i++) {
    const inline = /^(?:##\s*)?Status:\s*(\S+)/i.exec(lines[i])
    if (inline) return { value: inline[1].replace(/\*+/g, ''), line: i }
    if (/^##\s*Status\s*$/i.test(lines[i])) {
      const at = lines.findIndex((l, j) => j > i && l.trim())
      if (at >= 0) return { value: lines[at].replace(/^\s*[-*]?\s*(\*\*Status\*\*:?)?\s*/i, '').replace(/\*+/g, '').trim().split(/\s+/)[0], line: at }
    }
  }
  for (let i = 1; i < bodyStart - 1; i++) {
    const m = /^status:\s*(.*)$/.exec(lines[i])
    if (m) return { value: scalar(m[1]), line: i }
  }
  return undefined
}

/** A classic story file's status line: `Status: x`, `## Status: x`, a `## Status` heading over the value, or frontmatter. */
export function storyStatus(text: string): string | undefined {
  return statusAt(text)?.value
}

/** A frontmatter value as text; undefined when it is missing or empty. */
const asText = (v: unknown) => (v === undefined || v === '' ? undefined : String(v))

/** Every story file in the folders stories live in, by story number: `{key}.md` (classic) or `spec-N-M-*.md` (v6.12). */
async function storyFiles(root: string, dirs: string[]): Promise<Map<string, StoryFile>> {
  const found = new Map<string, StoryFile>()
  for (const dir of dirs) {
    for (const e of await list(join(root, dir))) {
      if (!e.isFile() || !e.name.endsWith('.md')) continue
      const spec = /^spec-(\d+)-(\d+[a-z]?)-/.exec(e.name)
      const classic = /^(\d+)-(\d+[a-z]?)-.+\.md$/.exec(e.name)
      const m = spec ?? classic
      if (!m) continue
      const num = `${Number(m[1])}.${m[2].replace(/^0+(?=\d)/, '')}`
      // A classic file wins over a spec for the same story: it is what the sprint key names.
      if (found.get(num) && (spec || !found.get(num)!.spec)) continue
      const path = join(root, dir, e.name)
      const [text, info] = await Promise.all([read(path), stat(path).catch(() => null)])
      if (text === null) continue
      const fm = readFrontmatter(text).data
      const h1 = /^#\s*Story\s+\d+\.\d+[a-z]?\s*:?\s*(.+?)\s*$/im.exec(text)?.[1]
      found.set(num, {
        file: join(dir, e.name),
        status: spec ? asText(fm.status) : storyStatus(text),
        title: spec ? asText(fm.title)?.replace(/^Story\s+\d+\.\d+[a-z]?\s*:\s*/i, '') : h1,
        spec: Boolean(spec),
        mtime: info ? info.mtime.toISOString() : ''
      })
    }
  }
  return found
}

/** Everything the list shows, and where each story's key and file are. */
export interface Reading {
  items: Item[]
  /** Each epic's progress: done stories over all its stories. */
  progress: Record<string, { done: number; total: number }>
  /** Each story's own file, by story id. */
  files: Map<string, StoryFile>
  sprint: SprintStatus | null
  folders: Folders
}

export async function readProject(root: string): Promise<Reading> {
  const folders = await foldersOf(root)
  const sprintText = await read(join(root, folders.implementation, 'sprint-status.yaml'))
  const sprint = sprintText === null ? null : readSprintStatus(sprintText)
  const titles = await readEpicsList(root, folders.planning)

  const epicStatus = new Map<string, string>()
  const retro = new Map<string, string>()
  /** Story number → its sprint key and status, in file order. */
  const sprintStories = new Map<string, { key: string; status: string }>()
  for (const { key, value } of sprint?.development ?? []) {
    let m: RegExpExecArray | null
    if ((m = RETRO_KEY.exec(key))) retro.set(String(Number(m[1])), value)
    else if ((m = EPIC_KEY.exec(key))) epicStatus.set(String(Number(m[1])), canonicalStatus(value))
    else if ((m = STORY_KEY.exec(key))) sprintStories.set(`${Number(m[1])}.${Number(m[2])}${m[3]}`, { key, status: canonicalStatus(value) })
  }

  // Stories may sit in a subfolder Sprint status names (story_location), not only in the implementation folder.
  const location = sprint?.top.get('story_location')?.value
  const storyDir = location ? folder(root, location, '', folders.implementation) : folders.implementation
  const dirs = [...new Set([folders.implementation, storyDir].filter((d) => !d.startsWith('..') && !isAbsolute(d)))]
  const files = await storyFiles(root, dirs)

  const numbers = [...new Set([...titles.stories.keys(), ...sprintStories.keys()])].sort(byNumber)
  const epicNums = [...new Set([...titles.epics.keys(), ...epicStatus.keys(), ...numbers.map((n) => n.split('.')[0])])].sort((a, b) => Number(a) - Number(b))

  const fileOf = new Map<string, StoryFile>()
  const stories: Item[] = numbers.map((num) => {
    const s = sprintStories.get(num)
    const f = files.get(num)
    const own = f?.status ? (f.spec ? f.status.trim().toLowerCase() : canonicalStatus(f.status)) : undefined
    const title = titles.stories.get(num) || f?.title || s?.key || `Story ${num}`
    const [e, n, x] = order(num)
    const status = s?.status ?? (own && !f?.spec ? own : 'backlog')
    const outOfSync = Boolean(s && own && (f!.spec ? !(SPEC_AGREES[own] ?? [own]).includes(s.status) : own !== s.status))
    const id = s?.key ?? `${e}-${n}${x}-${slug(title)}`
    if (f) fileOf.set(id, f)
    return {
      id,
      kind: 'story' as const,
      title,
      status,
      epic: `epic-${e}`,
      ...(outOfSync ? { outOfSync } : {}),
      ...(f?.mtime ? { updated_at: f.mtime } : {})
    }
  })

  const progress: Record<string, { done: number; total: number }> = {}
  for (const s of stories) {
    const p = (progress[s.epic!] ??= { done: 0, total: 0 })
    p.total++
    if (s.status === 'done') p.done++
  }
  const epics: Item[] = epicNums.map((n) => ({
    id: `epic-${n}`,
    kind: 'epic' as const,
    title: titles.epics.get(n) || `Epic ${n}`,
    status: epicStatus.get(n) ?? 'backlog',
    retrospective: retro.get(n) ?? 'none'
  }))
  for (const e of epics) progress[e.id] ??= { done: 0, total: 0 }

  return { items: [...epics, ...stories], progress, files: fileOf, sprint, folders }
}
