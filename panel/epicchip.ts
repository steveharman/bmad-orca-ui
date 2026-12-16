// The Epic filter chip: tick several epics, or No epic, kept in the workspace's shared preferences. The full-screen filter bar and the side panel's tab row both draw it.
import { NO_EPIC } from '../src/model.ts'
import { items as allItems, visible } from './data.ts'
import { anchorOf, glyph, html } from './dom.ts'
import { ICON } from './glyphs.ts'
import { isOpen, openMenu } from './menu.ts'
import type { MenuItem } from './menu.ts'
import { render } from './render.ts'
import { setPrefs, state, t } from './state.ts'
import { resetShown } from './views/list.ts'

/** Changes the selection, and every list starts again from its first page. */
function choose(epics: string[]) {
  setPrefs({ epics })
  resetShown()
  render({ top: true })
}

/** Clears the epic selection, and every list starts again from its first page. */
export const clearEpics = () => choose([])

const epicsIn = () => allItems().filter((b) => b.kind === 'epic')

/** "All", which clears the selection, "No epic", then each epic with a check while it is chosen. */
function items(epics: Item[]): MenuItem[] {
  const m = t()
  const on = visible().chosenEpics
  const stored = state.prefs.epics
  const toggle = (id: string) => ({ check: on.includes(id), run: () => choose(stored.includes(id) ? stored.filter((c) => c !== id) : [...stored, id]) })
  return [
    { label: m.all, check: on.length === 0, run: clearEpics },
    { label: m.noEpic, ...toggle(NO_EPIC) },
    'sep',
    ...epics.map((e) => ({ label: e.title, hint: e.id, icon: ICON.epic, ...toggle(e.id) }))
  ]
}

/** The chip: the epic's title when one is chosen, a count when several; a × clears them. Nothing while the list holds no epic. It shows the effective selection: chosen epics the list no longer holds stay stored but are not applied. */
export function epicChip() {
  const m = t()
  const epics = epicsIn()
  const chosen = visible().chosenEpics
  if (!epics.length) return null
  const title = (id: string) => (id === NO_EPIC ? m.noEpic : (epics.find((e) => e.id === id)?.title ?? id))
  const value = chosen.length === 0 ? null : chosen.length === 1 ? title(chosen[0]) : m.nEpics(chosen.length)
  return html`<span key="epic" class=${`fchip${value === null ? '' : ' on'}`}>
    <button
      type="button"
      data-k="f:epic"
      aria-haspopup="menu"
      aria-expanded=${String(isOpen('f:epic'))}
      onClick=${(e: Event) => openMenu(anchorOf(e), items(epics), { search: epics.length > 8, placeholder: m.searchEpics, stay: () => items(epicsIn()) })}
    >
      <span class="fname">${m.epic}</span>${value === null ? glyph(ICON.down, 'down') : html`<span class="fval">${value}</span>`}
    </button>
    ${value === null ? null : html`<button type="button" class="x" aria-label=${`${m.clear} ${m.epic}`} onClick=${clearEpics} dangerouslySetInnerHTML=${{ __html: ICON.close }} />`}
  </span>`
}
