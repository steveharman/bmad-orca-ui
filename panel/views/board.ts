// The board, in the full-screen view: one column per native status of the version, a card per story; dropping a card on a column sets that status.
import type { JsonValue } from 'orca'
import { boardColumns, isDoneColumn, moveColumn, statusNames } from '../../src/model.ts'
import { ICON } from '../glyphs.ts'
import { open } from '../actions.ts'
import { act, epicFor, shortId } from '../data.ts'
import { anchorOf, html, memo } from '../dom.ts'
import { isOpen, openMenu } from '../menu.ts'
import type { MenuItem } from '../menu.ts'
import { render } from '../render.ts'
import { state, t, writesOff } from '../state.ts'
import { avatar, columnGlyph, kindGlyph, moreButton, statusLabel, swatch } from '../ui.ts'

/** Cards drawn per column before "Show more"; Done can hold hundreds. */
const PAGE = 50
let shown: Record<string, number> = {}
/** The card being dragged, and the column it hovers. */
let dragging: { id: string; from: string } | null = null
let over: string | null = null
/** The column being dragged by its header. */
let movingCol: string | null = null

/** The column order chosen for each project (its git repository, every worktree alike), kept on this machine only. */
let saved: { project: string; order: string[] } | null = null
const orderKey = (project: string) => `columns:${project}`

function savedOrder(): string[] {
  const project = state.list?.project
  if (!project) return []
  if (saved?.project !== project) {
    const mine: { project: string; order: string[] } = (saved = { project, order: [] })
    orca.storage
      .get(orderKey(project))
      .then((v) => {
        if (saved !== mine || !Array.isArray(v)) return
        mine.order = v.filter((k): k is string => typeof k === 'string')
        render()
      })
      .catch(() => {})
  }
  return saved.order
}

/** Keeps `order` for this project; null goes back to the default order. */
function saveOrder(order: string[] | null) {
  if (!saved) return
  saved.order = order ?? []
  const key = orderKey(saved.project)
  ;(order ? orca.storage.set(key, order as JsonValue) : orca.storage.delete(key)).catch(() => {})
  render()
}

/** Dropping a story on a column sets the column's status. */
const moveTo = (id: string, to: string) => !writesOff() && act({ id, action: 'status', value: to }, t().statusChanged)

/** `scope`: the items the search and filters keep. */
export function boardView(scope: Item[]) {
  const m = t()
  // The version's statuses in its order, as work flows left to right; a story whose status it did not declare is left out.
  const groups = new Map(statusNames().map((s): [string, Item[]] => [s, []]))
  for (const b of scope) if (b.kind === 'story') groups.get(b.status)?.push(b)
  // Under Hide done the done columns are left out, yet moves act on the whole saved order.
  const { full, shown: order } = boardColumns([...groups.keys()], savedOrder(), state.prefs.hideDone)
  return html`
    <div class="board">
      ${order.map((key, i) => {
        const list = groups.get(key)!
        const n = shown[key] ?? PAGE
        const drop = (e: DragEvent) => {
          e.preventDefault()
          if (movingCol) {
            const from = movingCol
            movingCol = over = null
            return from !== key ? saveOrder(moveColumn(full, from, key)) : render()
          }
          const d = dragging
          dragging = over = null
          if (d && d.from !== key) moveTo(d.id, key)
          else render()
        }
        return html`
          <section
            key=${key}
            class=${`col${over === key && dragging && dragging.from !== key ? ' over' : ''}${over === key && movingCol && movingCol !== key ? (order.indexOf(movingCol) < i ? ' ins-r' : ' ins-l') : ''}`}
            aria-label=${statusLabel(key)}
            onDragOver=${(e: DragEvent) => {
              e.preventDefault()
              if (over !== key) ((over = key), render())
            }}
            onDrop=${drop}
          >
            <h2
              class="col-h"
              draggable="true"
              title=${m.dragColumn}
              onDragStart=${(e: DragEvent) => {
                movingCol = key
                dragging = null
                e.dataTransfer?.setData('text/plain', key)
              }}
              onDragEnd=${() => ((movingCol = over = null), render())}
            >
              ${columnGlyph(key)}${statusLabel(key)}<span class="num">${list.length}</span>
              <button
                class="ib col-menu"
                type="button"
                draggable="false"
                data-k=${`col:${key}`}
                aria-label=${m.columnMenu(statusLabel(key))}
                aria-haspopup="menu"
                aria-expanded=${String(isOpen(`col:${key}`))}
                onClick=${(e: Event) => openMenu(anchorOf(e), columnMenu(full, order, i))}
                dangerouslySetInnerHTML=${{ __html: ICON.more }}
              />
            </h2>
            <div class="cards" role="list">
              ${list.length ? list.slice(0, n).map((b) => html`<${Card} key=${b.id} b=${b} col=${key} on=${state.ui.openId === b.id} />`) : html`<p class="col-empty">${m.dropHere}</p>`}
              ${list.length > n ? moreButton(`col:${key}`, PAGE * 4, list.length - n, () => ((shown = { ...shown, [key]: n + PAGE * 4 }), render())) : null}
            </div>
          </section>
        `
      })}
    </div>
  `
}

/** Moving a column without dragging it: left, right, or back to the default order. */
function columnMenu(full: string[], order: string[], i: number): MenuItem[] {
  const m = t()
  const key = order[i]
  return ([
    i > 0 ? { label: m.moveLeft, run: () => saveOrder(moveColumn(full, key, order[i - 1])) } : null,
    i < order.length - 1 ? { label: m.moveRight, run: () => saveOrder(moveColumn(full, key, order[i + 1])) } : null,
    ...(saved?.order.length ? (['sep', { label: m.defaultOrder, icon: ICON.refresh, run: () => saveOrder(null) }] as MenuItem[]) : [])
  ] as (MenuItem | null)[]).filter((x) => x !== null)
}

/** One story as a card: id and holder on top, the title, then its epic. */
const Card = memo(({ b, col, on }: { b: Item; col: string; on: boolean }) => {
  const epic = epicFor(b)
  return html`
    <button
      class=${`card${on ? ' on' : ''}${isDoneColumn(col) ? ' closed' : ''}`}
      type="button"
      role="listitem"
      draggable=${writesOff() ? 'false' : 'true'}
      data-row=${b.id}
      onDragStart=${(e: DragEvent) => {
        dragging = { id: b.id, from: col }
        e.dataTransfer?.setData('text/plain', b.id)
      }}
      onDragEnd=${() => ((dragging = over = null), render())}
      onClick=${() => open(b.id)}
    >
      <span class="card-top"><span class="id num">${shortId(b.id)}</span>${b.assignee ? avatar(b.assignee) : null}</span>
      <span class="card-title">${b.title}</span>
      <span class="card-meta">
        ${kindGlyph(b)}
        ${epic ? html`<span class="chip">${swatch(epic.id)}<span class="t">${epic.title}</span></span>` : null}
      </span>
    </button>
  `
})
