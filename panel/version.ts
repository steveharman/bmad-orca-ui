// The version badge in both headers: the BMAD version the worker reads this workspace as, and the Version override menu.
// The override is kept in the workspace's preferences, where the worker reads it on every request.
import { refresh } from './data.ts'
import { anchorOf, html } from './dom.ts'
import { isOpen, openMenu } from './menu.ts'
import type { MenuItem } from './menu.ts'
import { render } from './render.ts'
import { setPrefs, state, t } from './state.ts'

const CHOICES: VersionChoice[] = ['auto', 'v6', 'v7']

/** Keeps the choice for this workspace, then reads the project again as that version. */
function choose(version: VersionChoice) {
  if (version === state.prefs.version) return
  void setPrefs({ version }).then(refresh)
  render()
}

const items = (): MenuItem[] => {
  const m = t()
  return CHOICES.map((c) => ({ label: c === 'auto' ? m.versionAuto : c, hint: c === 'auto' ? m.versionAutoHint : undefined, check: c === state.prefs.version, run: () => choose(c) }))
}

/** The version in use, marked when it is the override's rather than detection's; a press opens Auto / v6 / v7. */
export function VersionBadge() {
  if (state.ws == null) return null
  const m = t()
  const forced = state.prefs.version !== 'auto'
  const shown = forced ? state.prefs.version : (state.bmad ?? m.noVersion)
  return html`<button
    class=${`ver num${forced ? ' forced' : ''}`}
    type="button"
    data-k="version"
    aria-haspopup="menu"
    aria-expanded=${String(isOpen('version'))}
    aria-label=${m.versionMenu(shown)}
    title=${forced ? `${m.bmadVersion}: ${shown}, ${m.versionForced}` : `${m.bmadVersion}: ${shown}`}
    onClick=${(e: Event) => openMenu(anchorOf(e), items())}
  >${shown}</button>`
}
