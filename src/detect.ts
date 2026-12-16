// Which BMAD version a workspace's files say it uses. v7 wins when both versions' markers are there: a v6 project
// that has run v7's setup reads as v7, and the Version override lets the person force v6.
//
// v7: the ticket script `_bmad/method/scripts/tickets.py`; the shared runtime `_bmad/scripts/config_utils.py`
//     (v6's `_bmad/scripts/` never holds it); a `bmod-method/bmod.toml` saying version 7 in a skills folder;
//     ticket lists `{output}/(initiative|epic|program)-*/tickets/tickets.toml`, or beside the page in the 7 preview layout.
// v6: `_bmad/_config/manifest.yaml` at installation version 6; the bmm config `_bmad/bmm/config.yaml`; `[modules.bmm]`
//     in the central `_bmad/config.toml` (6.6 on; the file alone means neither); a Sprint status or an epics list
//     in the folders the config names.
import { access, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import './protocol'

const read = (root: string, file: string) => readFile(join(root, file), 'utf8').catch(() => null)
const exists = (root: string, file: string) => access(join(root, file)).then(() => true, () => false)
const list = (root: string, dir: string) => readdir(join(root, dir)).catch(() => [] as string[])

/** A key's value in a flat TOML or YAML file: under `[section]` for TOML, at the top level for YAML. Quotes dropped. */
export function valueOf(text: string | null, key: string, section?: string): string | undefined {
  if (!text) return undefined
  let current: string | undefined
  for (const line of text.split(/\r?\n/)) {
    const header = /^\s*\[([^\]]+)\]\s*(?:#.*)?$/.exec(line)
    if (header) {
      current = header[1].trim()
      continue
    }
    if (current !== section) continue
    const m = new RegExp(`^${key}\\s*[=:]\\s*(.*?)\\s*$`).exec(line)
    if (m) return m[1].replace(/\s+#.*$/, '').replace(/^(["'])(.*)\1$/, '$2')
  }
  return undefined
}

/** A configured folder as a path inside the workspace: `{project-root}/x` reads `x`. */
const folder = (value: string | undefined, fallback: string) =>
  (value ?? fallback).replace(/^\{project-root\}\/?/, '').replace(/\/+$/, '') || fallback

/** v7's output folder: core.output_folder, the custom configs winning over the installer's. */
export async function outputFolder(root: string): Promise<string> {
  let value: string | undefined
  for (const file of ['_bmad/config.toml', '_bmad/custom/config.toml', '_bmad/custom/config.user.toml'])
    value = valueOf(await read(root, file), 'output_folder', 'core') ?? value
  return folder(value, '_bmad-output')
}

/** Where v7's setup can put the project's skills (config_utils.py's DEFAULT_SKILL_ROOT_CANDIDATES). */
export const SKILL_ROOTS = ['.agents', '.claude', '.agent', '.cline', '.codex', '.cursor', '.windsurf', '.bob', '.adal'].map((d) => `${d}/skills`).concat('skills')

/** v7's containers: initiative, epic and program folders in the output folder. */
const CONTAINER = /^(initiative|epic|program)-/

async function hasV7(root: string): Promise<boolean> {
  if ((await exists(root, '_bmad/method/scripts/tickets.py')) || (await exists(root, '_bmad/scripts/config_utils.py'))) return true
  for (const skills of SKILL_ROOTS) {
    const bmod = await read(root, `${skills}/bmod-method/bmod.toml`)
    if (bmod && /^\s*version\s*=\s*["']7\./m.test(bmod)) return true
  }
  const output = await outputFolder(root)
  for (const name of (await list(root, output)).filter((n) => CONTAINER.test(n))) {
    if ((await exists(root, `${output}/${name}/tickets/tickets.toml`)) || (await exists(root, `${output}/${name}/tickets.toml`))) return true
  }
  return false
}

async function hasV6(root: string): Promise<boolean> {
  const manifest = await read(root, '_bmad/_config/manifest.yaml')
  if (manifest && /^installation:\s*\n(?:[ \t]+.*\n)*?[ \t]+version:\s*['"]?6\./m.test(manifest)) return true
  if (await exists(root, '_bmad/bmm/config.yaml')) return true
  const central = await read(root, '_bmad/config.toml')
  const planning = valueOf(central, 'planning_artifacts', 'modules.bmm')
  const implementation = valueOf(central, 'implementation_artifacts', 'modules.bmm')
  if (planning || implementation) return true
  if (await exists(root, `${folder(implementation, '_bmad-output/implementation-artifacts')}/sprint-status.yaml`)) return true
  const plans = await list(root, folder(planning, '_bmad-output/planning-artifacts'))
  return plans.some((n) => n === 'epics.md' || n === 'epics' || /^epic-.*\.md$/.test(n))
}

/** The BMAD version of the project in `root`, or null when it holds none. */
export async function detect(root: string): Promise<BmadVersion | null> {
  if (await hasV7(root)) return 'v7'
  return (await hasV6(root)) ? 'v6' : null
}
