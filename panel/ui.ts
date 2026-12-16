// Pieces every view shares: status and type glyphs, avatars, sections, empty and loading states.
import { categoryOf, initials, hue, own } from '../src/model.ts'
import { ICON, STATUS, TYPE_ICON } from './glyphs.ts'
import { back } from './actions.ts'
import { refresh } from './data.ts'
import { glyph, html } from './dom.ts'
import type { Child } from './dom.ts'
import { render } from './render.ts'
import { state, t } from './state.ts'
import { copy } from './toast.ts'

/** A name the files keep made readable: ready-for-dev → Ready for dev. */
export const humanize = (s: string) => s.replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase())
/** A native status in words: Orca's language for the ones it knows, the name made readable otherwise. */
export const statusLabel = (s: string) => own(t().status, s) ?? humanize(s)

/** A status's glyph, by its category. */
export const statusGlyph = (b: { status: string }) => {
  const c = categoryOf(b.status)
  return glyph(STATUS[c], `st ${c}`)
}

/** What an item is, where Beads UI drew priority: an epic, a story, or v7's spike or bug. */
export function kindGlyph(b: Item) {
  const kind = b.kind === 'epic' ? 'epic' : (b.type ?? 'story')
  const label = own(t().types, kind) ?? humanize(kind)
  return html`<span class=${`tm ${kind}`} title=${label} aria-label=${label} role="img" dangerouslySetInnerHTML=${{ __html: own(TYPE_ICON, kind) ?? TYPE_ICON.story }} />`
}

/** An epic's colour, the same everywhere it shows: dot, icon, progress. */
export const epicColor = (id: string) => `hsl(${hue(id)} 58% 52%)`

export const swatch = (id: string) => html`<span class="swatch" style=${`background:${epicColor(id)}`} aria-hidden="true" />`

/** Each category's glyph: the list's headers, the filters, the epic counts. */
export const groupGlyph = (k: StatusCategory) => glyph(STATUS[k], `st ${k}`)
export const groupIcon = (k: StatusCategory) => ({ icon: STATUS[k], iconClass: `st ${k}` })
/** A category's name. */
export const groupName = (k: StatusCategory) => t().category[k]

/** A board column's glyph and name: a native status. */
export const columnGlyph = (status: string) => statusGlyph({ status })

/** An epic's progress bar, coloured like the epic. */
export function epicBar(epic: Item, done: number, total: number) {
  const pct = total ? Math.round((done / total) * 100) : 0
  return html`<span class="bar-track" role="progressbar" aria-label=${t().epicProgress(epic.title)} aria-valuenow=${pct} aria-valuemin="0" aria-valuemax="100">
    <span class="bar-fill" style=${`display:block;width:${pct}%;background:${epicColor(epic.id)}`} />
  </span>`
}

/** "Show 500 more (736 left)" under a list or a column cut short. */
export const moreButton = (key: string, step: number, rest: number, onMore: () => void) =>
  html`<button key="more" class="more-rows" type="button" data-k=${`more:${key}`} onClick=${onMore}>${t().showMore(Math.min(rest, step), rest)}</button>`

/** The workspace folder's name, beside "BMAD". */
export const wsName = () => (state.ws ? (state.ws.split('/').filter(Boolean).pop() ?? '') : '')

export const avatar = (name?: string) =>
  name
    ? html`<span class="avatar" style=${`background:hsl(${hue(name)} 42% 44%)`} title=${name} aria-label=${name} role="img">${initials(name)}</span>`
    : html`<span class="avatar none" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: ICON.user }} />`

const rtf = () => new Intl.RelativeTimeFormat(orca.locale || 'en', { numeric: 'auto' })

export function ago(at: number) {
  const s = Math.round((at - Date.now()) / 1000)
  if (s > -45) return rtf().format(0, 'second')
  if (s > -3600) return rtf().format(Math.round(s / 60), 'minute')
  if (s > -86400) return rtf().format(Math.round(s / 3600), 'hour')
  return rtf().format(Math.round(s / 86400), 'day')
}

/** A placeholder bar, drawn with the geometry of what replaces it. */
const bar = (width: string, cls = '') => html`<i class=${`sk${cls ? ` ${cls}` : ''}`} style=${`width:${width}`} />`

/** The list as it will arrive: In progress open with a few rows, the other groups folded. */
export function listSkeleton() {
  const group = (w: string) => html`<div class="group-h sk-static">${bar('12px', 'sk-chev')}${bar('14px', 'sk-dot')}${bar(w)}</div>`
  const row = (title: string, meta?: string) => html`
    <div class="row bare sk-static">
      ${bar('14px', 'sk-prio')}${bar('22px')}${bar(title, 'sk-title')}<span />
      ${meta ? html`<span class="meta">${bar(meta)}</span>` : null}
    </div>
  `
  return html`
    <div role="status" aria-label=${t().loadingItems} aria-busy="true">
      ${group('72px')}${row('64%', '38%')}${row('78%')}${row('52%', '30%')}${group('48px')}${group('56px')}
    </div>
  `
}

/** An item as it will arrive: title, properties, text; the title is real when the list knows it. */
export function detailSkeleton(known?: Item) {
  const prop = (w: string) => html`<dt>${bar('52px')}</dt><dd><span class="pv">${bar('14px', 'sk-dot')}${bar(w)}</span></dd>`
  return html`
    <div role="status" aria-label=${t().loadingItem(state.ui.openId ?? '')} aria-busy="true">
      ${known ? html`<h1>${known.title}</h1>` : html`<div class="sk-h1">${bar('68%', 'sk-title-lg')}</div>`}
      <dl class="props">${prop('84px')}${prop('56px')}${prop('96px')}</dl>
      <div class="desc sk-lines">${bar('96%')}${bar('88%')}${bar('42%')}</div>
    </div>
  `
}

export function empty(icon: string, title: string, hint?: string | null, ...extra: Child[]) {
  return html`
    <div class="empty">
      ${glyph(icon)}
      <b>${title}</b>
      ${hint ? html`<p>${hint}</p>` : null}
      ${extra}
    </div>
  `
}

const PROBLEMS = (): Record<BmadProblem, [string, string, string, string?]> => {
  const m = t()
  return {
    'no-workspace': [ICON.folder, m.noWorkspace, m.noWorkspaceHint],
    'no-project': [ICON.layers, m.noProject, m.noProjectHint],
    'not-found': [ICON.search, m.notFound, m.notFoundHint],
    'read-only': [ICON.wrench, m.readOnly, m.readOnlyHint],
    refused: [ICON.warning, m.refused, m.refusedHint],
    failed: [ICON.warning, m.failed, m.failedHint]
  }
}

/** A friendly empty state; the worker's raw words stay one click away for whoever wants them. */
export function problemState(problem: BmadProblem, error?: string, id?: string) {
  const m = t()
  const [icon, title, generic, command] = own(PROBLEMS(), problem) ?? PROBLEMS().failed
  // A refusal is BMAD's ticket script explaining itself (an older layout to migrate, a store to sync): its words are the hint.
  const told = problem === 'refused' && error ? error : undefined
  const hint = told ?? generic
  return html`
    <div>
      ${empty(
        icon,
        title,
        id ? `${id} · ${hint}` : hint,
        command
          ? html`<span class="cmd">
              <code>${command}</code>
              <button class="ib" type="button" aria-label=${m.copy} title=${command} onClick=${() => copy(command)} dangerouslySetInnerHTML=${{ __html: ICON.copy }} />
            </span>`
          : null,
        html`<button class="btn" type="button" onClick=${refresh}>${glyph(ICON.refresh)}${m.retry}</button>`
      )}
      ${error && !told ? html`<details class="raw"><summary>${m.details}</summary><pre>${error}</pre></details>` : null}
    </div>
  `
}

/** The bar on top of an item: back, where you are, and what can be done here. */
export function topbar(crumbs: Child, ...right: Child[]) {
  const m = t()
  return html`
    <div class="topbar">
      <button class="ib" type="button" aria-label=${m.back} title=${`${m.back} (esc)`} data-k="back" onClick=${back} dangerouslySetInnerHTML=${{ __html: ICON.back }} />
      <div class="crumbs">${crumbs}</div>
      ${right}
    </div>
  `
}

/** A titled part of an item that folds; it remembers being folded while the item stays open. */
export function section(key: string, title: string, count: number | string | null, defaultOpen: boolean, body: () => Child, end?: Child) {
  const isOpen = state.secs[key] ?? defaultOpen
  const toggle = () => {
    state.secs = { ...state.secs, [key]: !isOpen }
    render()
  }
  return html`
    <section class="sec" key=${key}>
      <button class="sec-h" type="button" data-k=${`s:${key}`} aria-expanded=${String(isOpen)} onClick=${toggle}>
        ${glyph(ICON.chevron, 'chev')}${title}
        ${count !== null && count !== undefined ? html`<span class="num">${count}</span>` : null}
        ${end ? html`<span class="end">${end}</span>` : null}
      </button>
      ${isOpen ? html`<div class="sec-b">${body()}</div>` : null}
    </section>
  `
}
