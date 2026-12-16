// BMAD v7's ticket script, tickets.py, run with uv (ADR 0001): where each is, and one call to it.
// The script owns v7's rules; this file only finds it, runs one verb and reads its JSON answer or its refusal.
import { execFile } from 'node:child_process'
import { access, constants } from 'node:fs/promises'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { SKILL_ROOTS } from '../detect'
import * as parsed from './parse'

/** The script declares a refusal or an error in its own words: the panel shows them. `problem` says which. */
export class ScriptError extends Error {
  constructor(
    message: string,
    readonly problem: 'refused' | 'failed'
  ) {
    super(message)
  }
}

const runnable = (file: string) => access(file, constants.X_OK).then(() => true, () => false)

/**
 * The uv executable, or null. Orca starts plugins with the app's environment, whose PATH often lacks a shell's
 * additions: the usual install places are looked at too (uv's installer, Homebrew, cargo).
 */
export async function findUv(): Promise<string | null> {
  // BMAD_UI_UV names uv's path outright (where it is not looked for, or a path where nothing is, to test without uv).
  const named = process.env.BMAD_UI_UV
  if (named !== undefined) return named && (await runnable(named)) ? named : null
  const home = homedir()
  const dirs = [
    ...(process.env.PATH ?? '').split(delimiter).filter(Boolean),
    join(home, '.local/bin'),
    join(home, '.cargo/bin'),
    '/opt/homebrew/bin',
    '/usr/local/bin'
  ]
  for (const dir of dirs) if (await runnable(join(dir, 'uv'))) return join(dir, 'uv')
  return null
}

/**
 * The project's tickets.py, or null. Where `bmad setup` installs it first (`_bmad/method/scripts/`), else the copy
 * inside the bmod-method skill in one of the skills folders setup can use.
 */
export async function findScript(root: string): Promise<string | null> {
  const candidates = ['_bmad/method/scripts/tickets.py', ...SKILL_ROOTS.map((s) => `${s}/bmod-method/scripts/tickets.py`)]
  for (const file of candidates) {
    const path = join(root, file)
    if (await access(path).then(() => true, () => false)) return path
  }
  return null
}

/** The script's error words: its JSON `{"error": …}` when it wrote one, else the text as it came. */
function errorOf(stderr: string): string {
  const text = stderr.trim()
  if (text.startsWith('{')) {
    try {
      const { error } = JSON.parse(text) as { error?: unknown }
      if (typeof error === 'string') return error
    } catch {}
  }
  return text
}

const NO_UV = 'uv was not found: BMAD v7’s ticket script runs with uv (https://docs.astral.sh/uv/).'
const NO_SCRIPT = 'BMAD’s ticket script, _bmad/method/scripts/tickets.py, was not found: run bmad setup in this project.'

/**
 * Why changes are off in this v7 project, or undefined when they are on: without uv or the ticket script, the plugin
 * reads the tree itself (ADR 0001) and writes nothing.
 */
export async function whyReadOnly(root: string): Promise<string | undefined> {
  const missing = !(await findUv()) ? NO_UV : !(await findScript(root)) ? NO_SCRIPT : undefined
  return missing && `${missing} The plugin reads the tickets itself, so changes are off until it is there.`
}

/** The verbs the plugin can answer itself, read-only, when the script cannot run. */
async function fallback<T>(root: string, args: string[]): Promise<T> {
  const [verb, ...rest] = args
  try {
    if (verb === 'status') return (await parsed.status(root, rest[0])) as T
    if (verb === 'next') return (await parsed.next(root, rest[0])) as T
    if (verb === 'find') return (await parsed.find(root, rest.length > 1 ? rest[0] : undefined, rest[rest.length - 1])) as T
  } catch (err) {
    throw err instanceof parsed.TreeError ? new ScriptError(err.message, 'refused') : err
  }
  throw new ScriptError((await whyReadOnly(root)) ?? `tickets.py ${verb} cannot run.`, 'failed')
}

/**
 * Runs `tickets.py --project-root <root> <args>` with uv and gives back its JSON answer; without uv or the script, the
 * plugin's own read of the tree answers status, next and find in the same shape. The script refusing
 * (an older layout, an external store, no active initiative: exit 1 or 2 with a JSON error) throws a `refused`
 * ScriptError carrying its message; anything else that goes wrong throws a `failed` one.
 */
export async function tickets<T>(root: string, args: string[]): Promise<T> {
  const uv = await findUv()
  const script = uv && (await findScript(root))
  // Without uv or the script, status, next and find are read by the plugin (ADR 0001); anything else is refused.
  if (!uv || !script) return fallback<T>(root, args)
  const { stdout, stderr, code } = await new Promise<{ stdout: string; stderr: string; code: number | null }>((done) => {
    execFile(uv, ['run', '--quiet', script, '--project-root', root, ...args], { cwd: root, timeout: 60_000, maxBuffer: 32 * 1024 * 1024 }, (err, stdout, stderr) =>
      done({ stdout, stderr, code: err ? (typeof err.code === 'number' ? err.code : null) : 0 })
    )
  })
  if (code !== 0) {
    const message = errorOf(stderr) || `tickets.py ${args[0] ?? ''} stopped (exit ${code ?? 'killed'}).`
    // The script says why in JSON when it refuses; plain text is uv or Python failing.
    throw new ScriptError(message, stderr.trim().startsWith('{') ? 'refused' : 'failed')
  }
  try {
    return JSON.parse(stdout) as T
  } catch {
    throw new ScriptError(`tickets.py ${args[0] ?? ''} gave an answer that is not JSON.`, 'failed')
  }
}
