// What a press does: open an item or the full-screen view, go back.
import { request } from './bridge.ts'
import { details, loadDetail } from './data.ts'
import { closeMenu } from './menu.ts'
import { render } from './render.ts'
import { save, state } from './state.ts'

/** Opens the full-screen view in the middle of Orca; the worker makes its file and asks Orca to open it. */
export async function openBoard() {
  const r = await request('bmad.board').catch((err: Error) => ({ ok: false, problem: 'failed' as const, error: err.message }))
  if (!r.ok) {
    state.outcome = { problem: r.problem ?? 'failed', error: r.error }
    render()
  }
}

/** Open in editor: the worker asks Orca to open the item's file; a refusal shows like any other outcome. */
export async function openFile(id: string) {
  const r = await request('bmad.open', { id }).catch((err: Error) => ({ ok: false, problem: 'failed' as const, error: err.message }))
  if (!r.ok) {
    state.outcome = { problem: r.problem ?? 'failed', error: r.error }
    render()
  }
}

export function open(id: string) {
  state.ui.openId = id
  // What was read ahead shows now; the read below brings it up to date.
  const known = details.get(id)
  state.detail = state.detail?.id === id ? state.detail : known ? { id, answer: known } : null
  state.outcome = null
  state.secs = {}
  closeMenu()
  render({ top: true })
  save()
  void loadDetail(id)
}

export function back() {
  state.ui.openId = null
  state.detail = null
  closeMenu()
  render({ top: true })
  save()
}
