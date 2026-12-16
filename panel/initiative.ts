// The Initiative picker (v7): which initiative the lists show, or All. It starts on BMAD's active initiative, marked in
// the menu, and only reads BMAD's config: the choice is kept in the workspace's preferences, where the worker reads it.
// The side panel's tab row and the full-screen filter bar both draw it; it is absent while the list offers no initiatives (v6).
import { refresh } from './data.ts'
import { anchorOf, glyph, html } from './dom.ts'
import { ICON } from './glyphs.ts'
import { isOpen, openMenu } from './menu.ts'
import type { MenuItem } from './menu.ts'
import { render } from './render.ts'
import { setPrefs, state, t } from './state.ts'
import { resetShown } from './views/list.ts'

/** The picker's All choice, as the worker reads it. */
const ALL = 'all'

/** Keeps the choice, then reads the project again for it. BMAD's active initiative is kept as "follow BMAD" (''). */
function choose(initiative: string) {
  if (initiative === state.prefs.initiative) return
  resetShown()
  void setPrefs({ initiative }).then(refresh)
  render({ top: true })
}

const initiatives = () => state.list?.initiatives ?? []

/** The initiative shown: the one chosen, when the list still offers it, else BMAD's active one. */
function shown(): string {
  const chosen = state.prefs.initiative
  if (chosen === ALL || initiatives().some((i) => i.id === chosen)) return chosen
  return initiatives().find((i) => i.active)?.id ?? ''
}

function items(): MenuItem[] {
  const m = t()
  const now = shown()
  return [
    ...initiatives().map((i) => ({ label: i.title, icon: ICON.epic, hint: i.active ? m.initiativeActive : undefined, check: now === i.id, run: () => choose(i.active ? '' : i.id) })),
    'sep' as const,
    { label: m.allInitiatives, check: now === ALL, run: () => choose(ALL) }
  ]
}

/** The chip: the initiative shown (or All); a × goes back to BMAD's active initiative when another is chosen. */
export function initiativeChip() {
  const list = initiatives()
  if (!list.length) return null
  const m = t()
  const now = shown()
  const value = now === ALL ? m.allInitiatives : (list.find((i) => i.id === now)?.title ?? m.allInitiatives)
  const away = state.prefs.initiative !== '' && !list.find((i) => i.id === now)?.active
  return html`<span key="initiative" class="fchip on initiative">
    <button
      type="button"
      data-k="f:initiative"
      aria-haspopup="menu"
      aria-expanded=${String(isOpen('f:initiative'))}
      title=${m.initiativeMenu(value)}
      onClick=${(e: Event) => openMenu(anchorOf(e), items(), { search: list.length > 8, placeholder: m.searchInitiatives })}
    >
      <span class="fname">${m.initiative}</span><span class="fval">${value}</span>${away ? null : glyph(ICON.down, 'down')}
    </button>
    ${away ? html`<button type="button" class="x" aria-label=${m.initiativeBack} onClick=${() => choose('')} dangerouslySetInnerHTML=${{ __html: ICON.close }} />` : null}
  </span>`
}
