// One item: its properties header, then the markdown it is read from (the story file, then v7's Plan).
import { flat } from '../../src/model.ts'
import { ICON } from '../glyphs.ts'
import { markdown } from '../markdown.ts'
import type { Boxes } from '../markdown.ts'
import { open, openFile } from '../actions.ts'
import { act, byId, epicFor, items, refresh, shortId, shownDetail } from '../data.ts'
import { html } from '../dom.ts'
import type { Child } from '../dom.ts'
import { state, t, WIDE, writesOff } from '../state.ts'
import { openLink } from '../toast.ts'
import { detailSkeleton, problemState, section, statusGlyph, statusLabel, topbar } from '../ui.ts'
import { properties } from './properties.ts'

/** The breadcrumb: the story's epic, when it has one, then its id. */
function crumbs(id: string, epic: Item | null): Child {
  return [
    epic && epic.id !== id
      ? [html`<button type="button" onClick=${() => open(epic.id)}>${epic.title}</button>`, html`<span aria-hidden="true" dangerouslySetInnerHTML=${{ __html: ICON.chevron }} />`]
      : null,
    html`<span class="here num">${id}</span>`
  ]
}

export function detailView() {
  const m = t()
  const id = state.ui.openId ?? ''
  const answer = shownDetail()?.answer ?? null
  if (!answer) {
    // The list already knows the item: its breadcrumb and title show at once.
    const known = byId().get(id)
    return html`<div>${topbar(crumbs(id, known ? epicFor(known) : null))}<div class="doc">${detailSkeleton(known)}</div></div>`
  }
  const b = answer.item
  if (!b) return html`<div>${topbar(html`<span class="here">${shortId(id)}</span>`)}${problemState(answer.problem ?? 'not-found', answer.error, id)}</div>`
  const epic = epicFor(b)
  const stories = b.kind === 'epic' ? items().filter((s) => s.epic === b.id) : []
  // An epic with no text of its own shows its stories only; a story says it has no file yet.
  const desc = b.body
    ? markdown(flat(b.body), openLink, taskBoxes(b, b.file, b.bodyLine ?? 1))
    : b.file || b.kind === 'story' ? html`<p class="empty-line">${b.file ? m.emptyFile : m.noFileYet}</p>` : null
  const body = [
    desc ? html`<div class="desc">${desc}</div>` : null,
    // v7: a story still planned has no Plan yet; BMAD writes one when its build starts.
    b.kind === 'story' && b.status === 'planned' && !b.plan ? html`<p class="empty-line">${m.noPlanYet}</p>` : null,
    ...(b.plan?.sections ?? []).map((s, i) => section(`plan:${i}`, s.title, null, true, () => markdown(flat(s.body), openLink, taskBoxes(b, b.plan?.file, s.line ?? 1)))),
    stories.length ? section('stories', m.stories, stories.length, true, () => stories.map(storyLink)) : null,
    b.retroActions?.length
      ? section('retro', m.retroActions, b.retroActions.length, true, () => html`<ul>${b.retroActions!.map((a) => html`<li>${a.text} <span class="muted">· ${statusLabel(a.status)}</span></li>`)}</ul>`)
      : null
  ]
  const facts = [['ID', b.id], [m.file, b.file], [m.planFile, b.plan?.file]].filter(([, v]) => v)
  return html`
    <div>
      ${topbar(crumbs(b.id, epic), b.file || b.plan ? editButton(b.id, m.openInEditor) : null)}
      ${WIDE
        ? html`<div class="page">
            <h1>${b.title}</h1>
            <article class="page-main">${body}</article>
            <aside class="page-rail">${properties(b, epic)}${factList(facts)}</aside>
          </div>`
        : html`<div class="doc">
            <h1>${b.title}</h1>
            ${properties(b, epic)}
            ${body}
            ${factList(facts)}
          </div>`}
    </div>
  `
}

/**
 * The item's Tasks as tickable boxes, for markdown text read from `file` from line `start` on: only lines the backend listed in
 * `tasks`, so other checkboxes (review notes, acceptance lists) only show. A refused tick is taken back and the item reloaded.
 * v7's Plan can pass its own file and section start.
 */
export function taskBoxes(b: ItemDetail, file: string | undefined, start: number): Boxes | undefined {
  const byLine = new Map((b.tasks ?? []).filter((x) => x.file === file).map((x) => [x.line, x]))
  if (!byLine.size) return undefined
  const off = writesOff()
  return (i) => {
    const x = byLine.get(start + i)
    if (!x) return undefined
    return {
      done: x.done,
      disabled: off,
      toggle: () => void act({ id: b.id, action: 'tick', tick: { file: x.file, line: x.line, text: x.text, done: !x.done } }).then((r) => r || refresh())
    }
  }
}

/** Open in editor: shown only when the item has a file or a Plan (it opens both). */
const editButton = (id: string, label: string) =>
  html`<button class="ib" type="button" aria-label=${label} title=${label} data-k="open-file" onClick=${() => openFile(id)} dangerouslySetInnerHTML=${{ __html: ICON.edit }} />`

/** The item's id and where it is read from. */
const factList = (facts: (string | undefined)[][]) => html`<dl class="facts">${facts.map(([k, v]) => html`<dt>${k}</dt><dd class="num">${v}</dd>`)}</dl>`

function storyLink(s: Item) {
  return html`
    <button key=${s.id} class="link" type="button" data-ahead=${s.id} title=${`${s.id} · ${statusLabel(s.status)}`} onClick=${() => open(s.id)}>
      ${statusGlyph(s)}
      <span class="t">${s.title}</span>
      <span class="id num">${shortId(s.id)}</span>
    </button>
  `
}
