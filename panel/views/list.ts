// The list: All grouped by status category, Ready, Epics, and search results.
import { sections, byWorkOrder } from '../../src/model.ts'
import { ICON } from '../glyphs.ts'
import { open } from '../actions.ts'
import { epicFor, readySet, search, visible, visibleWithDone, shortId, shownList, epicProgress } from '../data.ts'
import { glyph, html, memo } from '../dom.ts'
import type { Child } from '../dom.ts'
import { clearEpics } from '../epicchip.ts'
import { render } from '../render.ts'
import { save, state, t, WIDE } from '../state.ts'
import { avatar, empty, listSkeleton, problemState, statusGlyph, statusLabel, swatch, moreButton, groupName, groupGlyph, kindGlyph, epicColor, epicBar } from '../ui.ts'

/** Rows drawn per list before "Show more": thousands of rows cost seconds to build. */
const PAGE = 100

/** How many rows each list shows, by list key; reset when the view changes. */
let shown: Record<string, number> = {}

/** Back to the first page of every list: a new tab, a new search, another workspace. */
export function resetShown() {
  shown = {}
}

/** `status: false` where the list already says the state (a status group): the glyph would repeat it. */
type RowOpts = { inEpic?: boolean; status?: boolean }

export function capped(key: string, list: Item[], { inEpic = false, status = true }: RowOpts = {}): Child[] {
  const n = shown[key] ?? PAGE
  const rest = list.length - n
  const more = () => {
    shown = { ...shown, [key]: n + PAGE * 5 }
    render({ focus: `more:${key}` })
  }
  return [
    list.slice(0, n).map((b) => html`<${Row} key=${b.id} b=${b} inEpic=${inEpic} status=${status} cursor=${state.cursor === b.id} />`),
    rest > 0 ? moreButton(key, PAGE * 5, rest, more) : null
  ]
}

/** On arrival only what is moving is open; with nothing moving, what is still to do is. In the full-screen view, all but Done and Dropped. */
const foldedByDefault = (key: StatusCategory, doing: number) =>
  WIDE ? key === 'done' || key === 'dropped' : !(key === 'doing' || key === 'review' || (key === 'todo' && doing === 0))

export function listView() {
  const answer = shownList()
  if (!answer) return listSkeleton()
  if (answer.problem) return problemState(answer.problem, answer.error)
  const m = t()
  const ready = readySet()
  const q = state.ui.query.trim()
  if (q) {
    const found = search(q).filter(visible().keeps).sort(byWorkOrder)
    if (!found.length) return empty(ICON.search, m.noMatch(q))
    return html`<div role="list" aria-label=${m.search}>${capped('search', found)}</div>`
  }
  if (state.ui.tab === 'ready') {
    // In the order the backend gave: BMAD's own idea of what comes next.
    const kept = new Set(visible().items.map((b) => b.id))
    const byId = new Map(visible().items.map((b) => [b.id, b]))
    const list = (answer.ready ?? []).filter((id) => kept.has(id)).map((id) => byId.get(id)!)
    if (!list.length) return emptyView(visibleWithDone().items.some((b) => ready.has(b.id)), visible().chosenEpics.length > 0, clearEpics, () => empty(ICON.layers, m.nothingReady, answer.readyError ?? m.nothingReadyHint))
    return html`<div role="list" aria-label=${m.ready}>${capped('ready', list)}</div>`
  }
  if (state.ui.tab === 'epics') return epicsView()
  const stories = visible().items.filter((b) => b.kind === 'story')
  if (!stories.length)
    return emptyView(visibleWithDone().items.some((b) => b.kind === 'story'), visible().chosenEpics.length > 0, clearEpics, () => empty(ICON.layers, m.noStories, m.noStoriesHint))
  return statusGroups(stories)
}

/** The empty state of a view. "Everything here is done" when Hide done alone emptied it (`wouldShow`: it has rows with Hide done off), whatever else narrows it; else a no-match state with a way out when `narrowed`; else `fallback`. */
export function emptyView(wouldShow: boolean, narrowed: boolean, clear: () => void, fallback: () => Child) {
  if (state.prefs.hideDone && wouldShow) return empty(ICON.layers, t().allDone, t().allDoneHint)
  if (narrowed) return empty(ICON.search, t().noFilterMatch, null, html`<button class="btn" type="button" onClick=${clear}>${t().clearFilters}</button>`)
  return fallback()
}

/** Stories grouped by status category under folding headers: All in the panel, the list in the full-screen view. */
export function statusGroups(items: Item[]) {
  const groups = sections(items).filter(([, list]) => list.length)
  const doingCount = groups.find(([key]) => key === 'doing')?.[1].length ?? 0
  return html`
    <div>
      ${groups.map(([key, list]) => {
        const shut = state.ui.collapsed[key] ?? foldedByDefault(key, doingCount)
        const toggle = () => {
          state.ui.collapsed = { ...state.ui.collapsed, [key]: !shut }
          render()
          save()
        }
        return html`
          <section key=${key} aria-label=${groupName(key)}>
            <button class="group-h" type="button" data-k=${`g:${key}`} aria-expanded=${String(!shut)} onClick=${toggle}>
              ${glyph(ICON.chevron, 'chev')}${groupGlyph(key)}${groupName(key)}
              <span class="num">${list.length}</span>
            </button>
            ${shut ? null : html`<div role="list">${capped(`g:${key}`, list, { status: false })}</div>`}
          </section>
        `
      })}
    </div>
  `
}

type RowProps = { b: Item; inEpic: boolean; status: boolean; cursor: boolean }

/** One item: what it is, short id, status, title, who holds it; a second line only when it says something. Redrawn only when its props change. */
const Row = memo(({ b, inEpic, status, cursor }: RowProps) => {
  const m = t()
  const epic = inEpic ? null : epicFor(b)
  const meta = [
    // Without the glyph, the group heading says the category; the native status is spelled out.
    status ? null : html`<span class="state"><span class="t">${statusLabel(b.status)}</span></span>`,
    epic ? html`<span class="chip">${swatch(epic.id)}<span class="t">${epic.title}</span></span>` : null,
    b.outOfSync ? html`<span class="waits" title=${m.outOfSyncHint}><span class="t">${m.outOfSync}</span></span>` : null,
    hasRetro(b) ? html`<span class="chip"><span class="t">${m.retrospective}: ${statusLabel(b.retrospective!)}</span></span>` : null
  ].filter(Boolean)
  return html`
    <button
      class=${`row${status ? '' : ' bare'}${cursor ? ' cursor' : ''}`}
      type="button"
      role="listitem"
      data-row=${b.id}
      data-k=${`row:${b.id}`}
      title=${`${b.id} · ${statusLabel(b.status)}`}
      onClick=${() => open(b.id)}
    >
      ${kindGlyph(b)}
      <span class="id num">${shortId(b.id)}</span>
      ${status ? statusGlyph(b) : null}
      <span class="title">${b.title}</span>
      ${b.assignee ? avatar(b.assignee) : html`<span />`}
      ${meta.length ? html`<span class="meta">${meta}</span>` : null}
    </button>
  `
})

/** Lists chip a Retrospective state only when there is one; the detail also says when there is none. */
const hasRetro = (b: Item) => Boolean(b.retrospective && b.retrospective !== 'none')

/** An epic's Retrospective state as a chip, on its heading in the Epics tab and layout. */
export const retroBadge = (epic: Item) =>
  hasRetro(epic) ? html`<span class="chip" title=${t().retrospective}><span class="t">${t().retrospective}: ${statusLabel(epic.retrospective!)}</span></span>` : null

function epicsView() {
  const m = t()
  const { epics, loose, chosenEpics } = visible()
  if (!epics.length && !loose.length) return emptyView(visibleWithDone().epics.length > 0, chosenEpics.length > 0, clearEpics, () => empty(ICON.layers, m.noEpics, m.noEpicsHint))
  const block = (key: string, head: Child, kids: Item[], acts: Child) => {
    const isOpen = Boolean(state.ui.epicsOpen[key])
    const toggle = () => {
      state.ui.epicsOpen = { ...state.ui.epicsOpen, [key]: !isOpen }
      render()
      save()
    }
    return html`
      <section key=${key}>
        <button class="epic-h" type="button" data-k=${`e:${key}`} aria-expanded=${String(isOpen)} onClick=${toggle}>${glyph(ICON.chevron, 'chev')}${head}</button>
        ${isOpen ? [html`<div role="list">${capped(`e:${key}`, kids, { inEpic: true })}</div>`, acts] : null}
      </section>
    `
  }
  return html`
    <div>
      ${epics.map(({ epic, children, loaded }) => {
        const { done, total } = epicProgress(epic.id, loaded.done, loaded.total)
        return block(
          epic.id,
          [
            html`<span style=${`color:${epicColor(epic.id)}`} aria-hidden="true" dangerouslySetInnerHTML=${{ __html: ICON.epic }} />`,
            html`<span class="title">${epic.title}</span>`,
            retroBadge(epic),
            html`<span class="muted num">${total ? `${done}/${total}` : '0'}</span>`,
            total ? epicBar(epic, done, total) : null
          ],
          children,
          html`<div class="epic-acts">
            <button class="btn ghost sm" type="button" onClick=${() => open(epic.id)}>${glyph(ICON.layers)}${m.epicDetail}</button>
          </div>`
        )
      })}
      ${loose.length
        ? block(
            '__none',
            [html`<span class="muted" aria-hidden="true" dangerouslySetInnerHTML=${{ __html: ICON.layers }} />`, html`<span class="title">${m.noEpic}</span>`, html`<span class="muted num">${loose.length}</span>`],
            loose,
            null
          )
        : null}
    </div>
  `
}
