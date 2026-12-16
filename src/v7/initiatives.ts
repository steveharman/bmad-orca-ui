// v7's Initiatives, for the Initiative picker: the containers in the output folder, and which one BMAD has active.
// Only read: the active initiative is BMAD's `core.active_initiative`, which the plugin never writes.
import { access, readdir, readFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { outputFolder, valueOf } from '../detect'
import '../protocol'

/** The picker's All choice, as kept in the preferences. No container is called that: theirs start with a type. */
export const ALL = 'all'

const CONTAINER = /^(initiative|epic|program)-/
const exists = (file: string) => access(file).then(() => true, () => false)
const dirs = (dir: string) => readdir(dir, { withFileTypes: true }).then((es) => es.filter((e) => e.isDirectory()).map((e) => e.name).sort(), () => [] as string[])

/** The `title` in a container file's frontmatter. */
async function titleOf(file: string): Promise<string | undefined> {
  const text = await readFile(file, 'utf8').catch(() => '')
  const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)
  return front ? valueOf(front[1], 'title') : undefined
}

/** BMAD's active initiative as configured, the personal config winning (a path relative to the output folder). */
export async function configured(root: string): Promise<string | undefined> {
  let value: string | undefined
  for (const file of ['_bmad/config.toml', '_bmad/custom/config.toml', '_bmad/custom/config.user.toml'])
    value = valueOf(await readFile(join(root, file), 'utf8').catch(() => null), 'active_initiative', 'core') || value
  return value?.replace(/^\/+|\/+$/g, '')
}

/**
 * Each container a person can pick, by its path in the output folder: the top-level initiatives, epics and programs,
 * and the initiatives inside a program. Active is BMAD's, or the only container when none is set (as tickets.py does).
 */
export async function initiativesOf(root: string): Promise<Initiative[]> {
  const output = resolve(root, await outputFolder(root))
  const found: { id: string; file: string }[] = []
  for (const name of (await dirs(output)).filter((n) => CONTAINER.test(n))) {
    const file = join(output, name, `${name}.md`)
    if (!(await exists(file))) continue
    found.push({ id: name, file })
    if (!name.startsWith('program-')) continue
    for (const inner of (await dirs(join(output, name, 'tickets'))).filter((n) => n.startsWith('initiative-'))) {
      const innerFile = join(output, name, 'tickets', inner, `${inner}.md`)
      if (await exists(innerFile)) found.push({ id: `${name}/tickets/${inner}`, file: innerFile })
    }
  }
  const topLevel = found.filter((f) => !f.id.includes('/'))
  const active = (await configured(root)) ?? (topLevel.length === 1 ? topLevel[0].id : undefined)
  return Promise.all(found.map(async (f) => ({ id: f.id, title: (await titleOf(f.file)) ?? f.id, active: f.id === active })))
}
