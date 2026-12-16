// An item's properties header: the status menu, then what the files say about it, read-only.
import { categoryOf, statusNames } from '../../src/model.ts'
import { ICON, STATUS } from '../glyphs.ts'
import { act } from '../data.ts'
import { anchorOf, glyph, html } from '../dom.ts'
import type { Child } from '../dom.ts'
import { isOpen, openMenu } from '../menu.ts'
import type { MenuItem, MenuOpts } from '../menu.ts'
import { state, t } from '../state.ts'
import { avatar, humanize, kindGlyph, statusLabel, swatch } from '../ui.ts'

/** A property value that opens its menu. */
export function pv(k: string, items: MenuItem[] | ((anchor: HTMLElement) => MenuItem[]), opts: MenuOpts, ...content: Child[]) {
  const onClick = (e: Event) => openMenu(anchorOf(e), typeof items === 'function' ? items(anchorOf(e)) : items, opts)
  const off = state.busy || Boolean(state.list?.readOnly)
  return html`
    <button class="pv" type="button" data-k=${k} aria-haspopup="menu" aria-expanded=${String(isOpen(k))} disabled=${off} title=${state.list?.readOnly ?? ''} onClick=${onClick}>
      ${content}${glyph(ICON.down, 'down')}
    </button>
  `
}

/** A value with no menu. */
const fixed = (...content: Child[]) => html`<span class="pv">${content}</span>`

const prop = (label: string, value: Child) => html`<dt>${label}</dt><dd>${value}</dd>`

/** The native statuses an item can take: a story's from the list's `statuses`, an epic's from `epicStatuses`. */
const choicesFor = (b: Item) => (b.kind === 'epic' ? (state.list?.epicStatuses ?? []).map((s) => s.name) : statusNames())

export function properties(b: ItemDetail, epic: Item | null) {
  const m = t()
  const c = categoryOf(b.status)
  const statusItems: MenuItem[] = choicesFor(b).map((s) => {
    const k = categoryOf(s)
    const action: ItemAction = { id: b.id, action: b.kind === 'epic' ? 'epic-status' : 'status', value: s }
    return { label: statusLabel(s), icon: STATUS[k], iconClass: `st ${k}`, check: b.status === s, run: () => b.status !== s && act(action, m.statusChanged) }
  })
  return html`
    <dl class="props">
      ${prop(m.status_, pv('p:status', statusItems, {}, glyph(STATUS[c], `st ${c}`), html`<span class="t">${statusLabel(b.status)}</span>`))}
      ${b.outOfSync
        ? prop(m.outOfSync, fixed(html`<span class="t late" title=${m.outOfSyncHint}>${b.fileStatus ? `${m.fileSays}: ${statusLabel(b.fileStatus)}` : m.outOfSyncHint}</span>`))
        : null}
      ${b.kind === 'story' ? prop(m.epic, fixed(epic ? swatch(epic.id) : null, html`<span class=${`t${epic ? '' : ' muted'}`}>${epic?.title ?? m.noEpic}</span>`)) : null}
      ${b.type ? prop(m.type, fixed(kindGlyph(b), html`<span class="t">${humanize(b.type)}</span>`)) : null}
      ${b.assignee ? prop(m.assignee, fixed(avatar(b.assignee), html`<span class="t">${b.assignee}</span>`)) : null}
      ${b.risk ? prop(m.risk, fixed(html`<span class="t">${b.risk}</span>`)) : null}
      ${b.blockedReason ? prop(m.blockedReason, fixed(html`<span class="t">${b.blockedReason}</span>`)) : null}
      ${b.retrospective ? prop(m.retrospective, fixed(html`<span class="t">${statusLabel(b.retrospective)}</span>`)) : null}
    </dl>
  `
}
