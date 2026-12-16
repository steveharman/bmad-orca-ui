// Drawing the panel: one App component, redrawn from the state after every change. Preact only
// touches what differs, so focus, carets and scroll stay where they are.
import { byWorkOrder } from '../src/model.ts'
import { ICON } from './glyphs.ts'
import { open, openBoard } from './actions.ts'
import { lookups, readySet, search, visible } from './data.ts'
import { glyph, html, valueOf } from './dom.ts'
import { hideDoneBox } from './hidedone.ts'
import { epicChip } from './epicchip.ts'
import { initiativeChip } from './initiative.ts'
import { Menu } from './menu.ts'
import { routeOf, save, state, t, WIDE, writesOff } from './state.ts'
import type { Route } from './state.ts'
import { Toast } from './toast.ts'
import { VersionBadge } from './version.ts'
import { ago, wsName } from './ui.ts'
import { render as draw } from './vendor/preact.js'
import { detailView } from './views/detail.ts'
import { listView, resetShown } from './views/list.ts'
import { WideHeader, wideView } from './views/wide.ts'

type RenderOpts = { top?: boolean; focus?: string }

/** Draws the panel from the state; `top` scrolls the view back up, `focus` focuses the element with that `data-k`. */
export function render({ top = false, focus }: RenderOpts = {}) {
  draw(html`<${App} />`, document.getElementById('app')!)
  if (top) document.getElementById('view')!.scrollTop = 0
  if (focus) document.querySelector<HTMLElement>(`[data-k="${CSS.escape(focus)}"]`)?.focus()
}

const VIEWS: Record<Route, () => unknown> = { list: listView, detail: detailView }

function App() {
  const route = routeOf()
  // The full-screen view has its own header and views; an open item takes the whole tab there too.
  const body = WIDE && route === 'list' ? wideView() : VIEWS[route]()
  return html`
    ${WIDE ? html`<${WideHeader} route=${route} onSearch=${onSearch} onSearchKey=${onSearchKey} />` : html`<${Header} route=${route} />`}
    <${ReadOnlyNote} />
    <main>
      <div id="view" class=${`scroll${WIDE && route !== 'list' ? ' page-view' : ''}`} style=${{ '--idw': `${lookups().idWidth}ch` }}>${body}</div>
      <div id="toast" aria-live="polite"><${Toast} /></div>
    </main>
    <${Footer} route=${route} />
    ${state.menu ? html`<${Menu} key=${state.menu.seq} ...${state.menu} />` : null}
  `
}

/** Says why changes are off (v7 without uv or its ticket script) while every write control is disabled. */
function ReadOnlyNote() {
  const why = writesOff()
  if (!why) return null
  return html`<div class="ro-note" role="note">${glyph(ICON.wrench)}<div><b>${t().readOnly}</b> ${why}</div></div>`
}


function Header({ route }: { route: Route }) {
  const m = t()
  const ok = Boolean(state.list && !state.list.problem)
  // Shown while the list loads too, so nothing moves when it arrives.
  const usable = !state.list?.problem
  return html`
    <header>
      <div class="bar">
        <div class="brand"><b>BMAD</b><span id="ws">${wsName()}</span><${VersionBadge} /></div>
        <button class="ib" type="button" hidden=${!ok} aria-label=${m.openBoard} title=${m.openBoard} onClick=${openBoard} dangerouslySetInnerHTML=${{ __html: ICON.expand }} />
      </div>
      <div class="search" id="searchbox" hidden=${route !== 'list' || !usable}>
        ${glyph(ICON.search)}
        <input id="q" type="search" autocomplete="off" spellcheck=${false} placeholder=${m.searchPlaceholder} aria-label=${m.search} value=${state.ui.query} onInput=${onSearch} onKeyDown=${onSearchKey} />
        <kbd aria-hidden="true">/</kbd>
      </div>
      <${Tabs} hidden=${route !== 'list' || !usable || Boolean(state.ui.query.trim())} />
    </header>
  `
}

function onSearch(e: Event) {
  resetShown()
  state.ui.query = valueOf(e)
  state.cursor = null
  render({ top: true })
  save()
}

function onSearchKey(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') {
    // Down from the search moves into the list, like j.
    e.preventDefault()
    ;(e.currentTarget as HTMLElement).blur()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'j' }))
    return
  }
  // Enter opens the first match.
  const q = state.ui.query.trim()
  if (e.key !== 'Enter' || !q) return
  const found = search(q).filter(visible().keeps).sort(byWorkOrder)
  if (found.length) open(found[0].id)
}

function Tabs({ hidden }: { hidden: boolean }) {
  const m = t()
  const v = visible()
  const ready = readySet()
  const tabs = [
    ['all', m.all, v.items.filter((b) => b.kind === 'story').length],
    ['ready', m.ready, v.items.filter((b) => ready.has(b.id)).length],
    ['epics', m.epics, v.epics.length]
  ] as const
  const select = (id: (typeof tabs)[number][0]) => () => {
    state.ui.tab = id
    resetShown()
    state.cursor = null
    render({ top: true })
    save()
  }
  return html`
    <div class="tabs" id="tabs" role="tablist" hidden=${hidden}>
      ${tabs.map(
        ([id, label, count]) => html`<button key=${id} class="tab" role="tab" type="button" aria-selected=${String(state.ui.tab === id)} onClick=${select(id)}>
          ${label}${state.list ? html`<span class="num">${count}</span>` : null}
        </button>`
      )}
      <div class="tab-tools">
        ${initiativeChip()}
        ${epicChip()}
        ${hideDoneBox()}
      </div>
    </div>
  `
}

function Footer({ route }: { route: Route }) {
  const m = t()
  const stale = state.loadedAt && Date.now() - state.loadedAt > 5 * 60_000
  const keys = route === 'list' ? [['/', m.hintSearch], ['r', m.hintRefresh]] : [['esc', m.back.toLowerCase()]]
  return html`
    <footer id="foot">
      ${state.reloading
        ? html`<span class="spinner" aria-hidden="true" /><span>${m.reloading}</span>`
        : state.loadedAt
          ? html`<span class=${`dot${stale ? ' stale' : ''}`} aria-hidden="true" /><span>${m.updatedAt(ago(state.loadedAt))}</span>`
          : null}
      <span class="keys" aria-hidden="true">${keys.map(([k, label]) => html`<span key=${k}><kbd>${k}</kbd>${label}</span>`)}</span>
    </footer>
  `
}
