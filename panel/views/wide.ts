// The full-screen view's own pieces: its header (layouts, search), its filter chips, the Epics layout, and which layout shows.
import { categoryOf, sections, statusNames } from '../../src/model.ts'
import { ICON, STATUS } from '../glyphs.ts'
import { back, open } from '../actions.ts'
import { items, epicFor, readySet, search, shownList, epicProgress, visible, visibleWithDone } from '../data.ts'
import { anchorOf, glyph, html } from '../dom.ts'
import { isOpen, openMenu } from '../menu.ts'
import type { MenuItem } from '../menu.ts'
import { render } from '../render.ts'
import { VersionBadge } from '../version.ts'
import { save, state, t } from '../state.ts'
import type { Route } from '../state.ts'
import { empty, listSkeleton, problemState, epicColor, groupGlyph, groupName, epicBar, wsName, statusLabel } from '../ui.ts'
import { hideDoneBox } from '../hidedone.ts'
import { initiativeChip } from '../initiative.ts'
import { clearLabels, labelChip } from '../labelchip.ts'
import { boardView } from './board.ts'
import { capped, emptyView, statusGroups } from './list.ts'

/** `status`: a native status. `assignee`, `epic`: an empty string asks for none (nobody, no epic). */
export type Filters = { status?: string; assignee?: string; epic?: string; ready?: boolean }
export type WideView = 'list' | 'board' | 'epics'

/** The items the filters keep. */
export function applyFilters(list: Item[]): Item[] {
  const f = state.ui.filters
  const ready = readySet()
  return list.filter(
    (b) =>
      (f.status === undefined || b.status === f.status) &&
      (f.assignee === undefined || (b.assignee ?? '') === f.assignee) &&
      (f.epic === undefined || (epicFor(b)?.id ?? '') === f.epic) &&
      (!f.ready || ready.has(b.id))
  )
}

const setFilter = (patch: Filters) => {
  state.ui.filters = { ...state.ui.filters, ...patch }
  for (const k of Object.keys(patch) as (keyof Filters)[]) if (patch[k] === undefined) delete state.ui.filters[k]
  render({ top: true })
  save()
}

/** The layout the tab shows: the chosen one over what the search and filters keep. */
export function wideView() {
  const answer = shownList()
  if (!answer) return listSkeleton()
  if (answer.problem) return problemState(answer.problem, answer.error)
  const m = t()
  const q = state.ui.query.trim()
  const v = visible()
  const scope = applyFilters(q ? search(q).filter(v.keeps) : v.items)
  const filtered = narrowed()
  if (!scope.length && q) return empty(ICON.search, m.noMatch(q), null, filtered ? html`<button class="btn" type="button" onClick=${clearFilters}>${m.clearFilters}</button>` : null)
  if (!scope.length) return emptyView(applyFilters(visibleWithDone().items).length > 0, filtered, clearFilters, () => empty(ICON.layers, m.noStories, m.noStoriesHint))
  if (state.ui.view === 'board') return boardView(scope)
  if (state.ui.view === 'epics') return epicsWide(scope)
  return statusGroups(scope.filter((b) => b.kind === 'story'))
}

const clearAll = (): Filters => ({ status: undefined, assignee: undefined, epic: undefined, ready: undefined })

/** Drops every filter, the label selection with them; Hide done stays as it is. */
function clearFilters() {
  if (state.prefs.labels.length) clearLabels()
  setFilter(clearAll())
}

/** Whether any filter, the label selection included, narrows the view. */
const narrowed = () => Object.keys(state.ui.filters).length > 0 || visible().labels.length > 0

/** One section per epic: its progress, how its stories split by category, then the stories the filters keep. */
function epicsWide(scope: Item[]) {
  const m = t()
  const kept = new Set(scope.map((b) => b.id))
  const { epics, loose } = visible()
  const filtered = narrowed() || Boolean(state.ui.query.trim())
  // The epic's stories are decided by the preferences; the other filters narrow them, a search only keeps its hits.
  const kidsOf = (children: Item[]) => (state.ui.query.trim() ? children.filter((c) => kept.has(c.id)) : applyFilters(children))
  const block = (key: string, head: unknown, kids: Item[]) => html`
    <section key=${key} class="epic-block">
      ${head}
      ${kids.length ? html`<div role="list">${capped(`ew:${key}`, kids, { inEpic: true })}</div>` : html`<p class="empty-line epic-empty">${m.noChildren}</p>`}
    </section>
  `
  return html`
    <div class="epics-wide">
      ${epics
        .filter(({ epic, children }) => !filtered || kept.has(epic.id) || kidsOf(children).length > 0)
        .map(({ epic, children, loaded }) => {
          const kids = kidsOf(children)
          const { done, total } = epicProgress(epic.id, loaded.done, loaded.total)
          const counts = sections(children, true)
            .filter(([k, list]) => k !== 'done' && list.length)
            .map(([k, list]) => [k, list.length] as const)
          return block(
            epic.id,
            html`<div class="epic-head">
              <button class="epic-title" type="button" onClick=${() => open(epic.id)}>
                <span style=${`color:${epicColor(epic.id)}`} aria-hidden="true" dangerouslySetInnerHTML=${{ __html: ICON.epic }} />
                <span class="t">${epic.title}</span>
              </button>
              <span class="epic-counts">
                ${counts.map(([k, n]) => html`<span key=${k} title=${groupName(k)}>${groupGlyph(k)}${n}</span>`)}
              </span>
              <span class="epic-progress">${epicBar(epic, done, total)}<span class="num">${total ? `${done}/${total}` : '0'}</span></span>
            </div>`,
            kids
          )
        })}
      ${loose.some((b) => kept.has(b.id))
        ? block(
            '__none',
            html`<div class="epic-head"><span class="epic-title"><span class="muted" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: ICON.layers }} /><span class="t">${m.noEpic}</span></span></div>`,
            loose.filter((b) => kept.has(b.id))
          )
        : null}
    </div>
  `
}

/** The full-screen view's header: where you are, the three layouts, search. */
export function WideHeader({ route, onSearch, onSearchKey }: { route: Route; onSearch: (e: Event) => void; onSearchKey: (e: KeyboardEvent) => void }) {
  const m = t()
  const ok = Boolean(state.list && !state.list.problem)
  const views: [WideView, string, string][] = [
    ['list', m.listView, ICON.rows],
    ['board', m.boardView, ICON.columns],
    ['epics', m.epics, ICON.epic]
  ]
  const pick = (v: WideView) => () => {
    state.ui.view = v
    if (route !== 'list') back()
    render({ top: true })
    save()
  }
  return html`
    <header class="wide-h">
      <div class="bar">
        <div class="brand"><b>BMAD</b><span>${wsName()}</span><${VersionBadge} /></div>
        <nav class="views" role="tablist" aria-label=${m.layout}>
          ${views.map(
            ([v, label, icon]) => html`<button key=${v} class="view" role="tab" type="button" aria-selected=${String(route === 'list' && state.ui.view === v)} onClick=${pick(v)}>
              ${glyph(icon)}${label}
            </button>`
          )}
        </nav>
        <div class="search" hidden=${!ok}>
          ${glyph(ICON.search)}
          <input id="q" type="search" autocomplete="off" spellcheck=${false} placeholder=${m.searchPlaceholder} aria-label=${m.search} value=${state.ui.query} onInput=${onSearch} onKeyDown=${onSearchKey} />
          <kbd aria-hidden="true">/</kbd>
        </div>
      </div>
      ${route === 'list' && ok ? html`<${FilterBar} />` : null}
    </header>
  `
}

/** What the current layout shows, out of all it could: the board leaves epics out, so it counts without them. */
function count() {
  const q = state.ui.query.trim()
  const inView = visible().items
  const pool = state.ui.view === 'board' || state.ui.view === 'list' ? inView.filter((b) => b.kind === 'story') : inView
  return t().shownCount(applyFilters(q ? search(q).filter((b) => pool.includes(b)) : pool).length, pool.length)
}

/** One chip per filter: its name, or its value once set with a × to drop it. */
function FilterBar() {
  const m = t()
  const f = state.ui.filters
  const all = items()
  const people = [...new Set(all.map((b) => b.assignee).filter((x): x is string => Boolean(x)))].sort()
  const epics = all.filter((b) => b.kind === 'epic')
  const epicTitle = (id: string) => epics.find((e) => e.id === id)?.title ?? id
  const chip = (key: string, label: string, value: string | null, list: () => MenuItem[], clear: Filters, search = false) =>
    html`<span key=${key} class=${`fchip${value === null ? '' : ' on'}`}>
      <button
        type="button"
        data-k=${`f:${key}`}
        aria-haspopup="menu"
        aria-expanded=${String(isOpen(`f:${key}`))}
        onClick=${(e: Event) => openMenu(anchorOf(e), list(), { search })}
      >
        <span class="fname">${label}</span>${value === null ? glyph(ICON.down, 'down') : html`<span class="fval">${value}</span>`}
      </button>
      ${value === null ? null : html`<button type="button" class="x" aria-label=${`${m.clear} ${label}`} onClick=${() => setFilter(clear)} dangerouslySetInnerHTML=${{ __html: ICON.close }} />`}
    </span>`
  const active = narrowed()
  return html`
    <div class="filters" role="toolbar" aria-label=${m.filters}>
      ${initiativeChip()}
      ${chip(
        'status',
        m.status_,
        f.status ? statusLabel(f.status) : null,
        () =>
          statusNames().map((s) => ({
            label: `${statusLabel(s)}  ${all.filter((b) => b.kind === 'story' && b.status === s).length}`,
            icon: STATUS[categoryOf(s)],
            iconClass: `st ${categoryOf(s)}`,
            check: f.status === s,
            run: () => setFilter({ status: s })
          })),
        { status: undefined }
      )}
      ${people.length
        ? chip(
            'assignee',
            m.assignee,
            f.assignee === undefined ? null : f.assignee || m.nobody,
            () => [
              ...people.map((p) => ({ label: p, icon: ICON.user, check: f.assignee === p, run: () => setFilter({ assignee: p }) })),
              'sep' as const,
              { label: m.nobody, check: f.assignee === '', run: () => setFilter({ assignee: '' }) }
            ],
            { assignee: undefined },
            people.length > 8
          )
        : null}
      ${labelChip()}
      ${epics.length
        ? chip(
            'epic',
            m.epic,
            f.epic === undefined ? null : f.epic ? epicTitle(f.epic) : m.noEpic,
            () => [
              ...epics.map((e) => ({ label: e.title, icon: ICON.epic, check: f.epic === e.id, run: () => setFilter({ epic: e.id }) })),
              'sep' as const,
              { label: m.noEpic, check: f.epic === '', run: () => setFilter({ epic: '' }) }
            ],
            { epic: undefined },
            epics.length > 8
          )
        : null}
      <button key="ready" type="button" class=${`fchip toggle${f.ready ? ' on' : ''}`} aria-pressed=${String(Boolean(f.ready))} onClick=${() => setFilter({ ready: f.ready ? undefined : true })}>
        ${glyph(STATUS.todo, 'st todo')}${m.readyOnly}
      </button>
      ${active ? html`<button key="clear" type="button" class="btn ghost sm" onClick=${clearFilters}>${m.clearFilters}</button>` : null}
      ${hideDoneBox()}
      <span class="fcount num">${count()}</span>
    </div>
  `
}
