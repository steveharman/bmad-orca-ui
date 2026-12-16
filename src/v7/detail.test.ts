// v7 story and epic detail, asked of the worker as the panel asks it (bmad.show, bmad.open), on copies of the v7 fixture.
// These run the real vendored tickets.py with uv; without uv they are skipped, saying so.
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { test as nodeTest } from 'node:test'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { JsonValue } from 'orca'
import { assert, mockHost, mountWorker } from 'orca/testing'
import { findUv } from './tickets'
import * as main from '../worker'

const FIXTURES = fileURLToPath(new URL('../../test/fixtures/', import.meta.url))

const uv = await findUv()
const NO_UV = 'uv is not installed: these tests run BMAD’s real tickets.py with uv (https://docs.astral.sh/uv/)'
const test = (name: string, fn: () => Promise<void>) => nodeTest(name, { skip: uv ? false : NO_UV }, fn)

const focusOn = (path: string, prefs?: Record<string, JsonValue>) =>
  mockHost({
    storage: prefs ? { [`prefs:${path}`]: prefs } : {},
    results: {
      'workspace.readContext': { branch: 'main', displayName: 'w', terminals: [], workspaceId: `r::${path}` },
      'workspace.list': { workspaces: [{ id: `r::${path}`, kind: 'worktree', name: 'w', path, branch: 'main', hostId: null }], truncated: false },
      'editor.open': { opened: true }
    }
  })

type Worker = Awaited<ReturnType<typeof mountWorker>>

/** Runs `use` against a worker focused on a fresh copy of the v7 fixture. */
async function withProject<T>(use: (worker: Worker, host: ReturnType<typeof mockHost>, dir: string) => Promise<T>, prefs?: Record<string, JsonValue>) {
  const dir = await mkdtemp(join(tmpdir(), 'bmad-ui-v7-'))
  await cp(join(FIXTURES, 'v7'), dir, { recursive: true })
  const host = focusOn(dir, prefs)
  const worker = await mountWorker(main, { host })
  try {
    return await use(worker, host, dir)
  } finally {
    await worker.deactivate()
    await rm(dir, { recursive: true, force: true })
  }
}

const show = async (worker: Worker, id: string) => {
  const answer = await worker.request('bmad.show', { id })
  assert.equal(answer.problem, undefined, answer.error ?? '')
  return answer.item!
}

const CART = '_bmad-output/initiative-checkout/tickets/epic-cart'

test('an in-progress story with no story file shows its tickets.toml entry, then its Plan’s sections and Tasks', async () => {
  await withProject(async (worker) => {
    const s = await show(worker, '1.2')
    assert.equal(s.status, 'in-progress')
    assert.equal(s.assignee, 'amelia')
    assert.equal(s.risk, 'medium')
    assert.equal(s.file, undefined)
    assert.equal(s.body, 'A shopper changes a quantity and the total updates.\n\n## Verify\n\nChange a quantity from 1 to 3; the total triples.\n')
    const plan = `${CART}/tickets/story-shoppers-change-quantities-plan.md`
    assert.deepEqual(s.plan, {
      file: plan,
      sections: [
        {
          title: 'Tasks & Acceptance',
          line: 17,
          body:
            '**Execution:**\n' +
            '- [x] `src/cart/quantity.ts` -- add the quantity stepper -- shoppers change counts\n' +
            '- [ ] `src/cart/total.ts` -- recompute the total on change -- E01-REQ-02\n' +
            '- [ ] `src/cart/quantity.test.ts` -- test 0, 1, and 99 -- edge cases\n' +
            '\n' +
            '**Acceptance Criteria:**\n' +
            '- E01-REQ-02: WHEN a shopper changes a quantity, the system shall update the total\n'
        }
      ]
    })
    assert.deepEqual(s.tasks, [
      { file: plan, line: 18, text: '- [x] `src/cart/quantity.ts` -- add the quantity stepper -- shoppers change counts', done: true, depth: 0 },
      { file: plan, line: 19, text: '- [ ] `src/cart/total.ts` -- recompute the total on change -- E01-REQ-02', done: false, depth: 0 },
      { file: plan, line: 20, text: '- [ ] `src/cart/quantity.test.ts` -- test 0, 1, and 99 -- edge cases', done: false, depth: 0 }
    ])
  })
})

test('a pulled story shows its story file past the frontmatter, and its Plan’s sections without the wrapper tags', async () => {
  await withProject(async (worker) => {
    const s = await show(worker, '1.1')
    assert.equal(s.status, 'done')
    assert.equal(s.file, `${CART}/tickets/story-shoppers-add-items-to-a-cart.md`)
    assert.equal(s.bodyLine, 16)
    assert.match(s.body ?? '', /^# Shoppers add items to a cart\n\n## Description\n/)
    assert.deepEqual(
      s.plan?.sections.map((x) => [x.title, x.line]),
      [['Intent', 22], ['Tasks & Acceptance', 32], ['Implementation Notes', 41]]
    )
    assert.ok(!s.plan?.sections[0].body.includes('frozen-after-approval'))
    assert.deepEqual(s.tasks?.map((x) => [x.line, x.done]), [[33, true], [34, true]])
  })
})

test('a blocked story shows its blocked reason; its frontmatter-only Plan has no sections', async () => {
  await withProject(async (worker) => {
    const s = await show(worker, '1.3')
    assert.equal(s.status, 'blocked')
    assert.equal(s.blockedReason, 'Waiting on the hosting account from ops')
    assert.equal(s.type, 'spike')
    assert.deepEqual(s.plan, { file: `${CART}/tickets/spike-pick-a-cart-persistence-store-plan.md`, sections: [] })
    assert.deepEqual(s.tasks, [])
  })
})

test('a planned story has no Plan: its entry text shows, and a Backlog story its file', async () => {
  await withProject(async (worker) => {
    const s = await show(worker, '1.4')
    assert.equal(s.status, 'planned')
    assert.equal(s.plan, undefined)
    assert.equal(s.file, undefined)
    assert.ok(s.body)
    const b = await show(worker, 'story-dark-mode.md')
    assert.equal(b.status, 'planned')
    assert.equal(b.plan, undefined)
    assert.equal(b.file, '_bmad-output/backlog/story-dark-mode.md')
  })
})

test('Open in editor opens the story file and the Plan; just the Plan before the story is pulled; nothing for a planned entry', async () => {
  await withProject(async (worker, host, dir) => {
    const ws = `r::${dir}`
    assert.deepEqual(await worker.request('bmad.open', { id: '1.1' }), { ok: true })
    assert.deepEqual(host.callsOf('editor.open'), [
      { workspaceId: ws, path: `${CART}/tickets/story-shoppers-add-items-to-a-cart.md` },
      { workspaceId: ws, path: `${CART}/tickets/story-shoppers-add-items-to-a-cart-plan.md` }
    ])
    assert.deepEqual(await worker.request('bmad.open', { id: '1.2' }), { ok: true })
    assert.deepEqual(host.callsOf('editor.open').slice(2), [{ workspaceId: ws, path: `${CART}/tickets/story-shoppers-change-quantities-plan.md` }])
    assert.equal((await worker.request('bmad.open', { id: '1.4' })).problem, 'not-found')
    assert.equal(host.callsOf('editor.open').length, 3)
  })
})

test('an epic shows its own file and whether its retrospective exists', async () => {
  await withProject(async (worker, host, dir) => {
    const cart = await show(worker, 'epic-cart')
    assert.equal(cart.retrospective, 'done')
    assert.equal(cart.file, `${CART}/epic-cart.md`)
    assert.equal(cart.bodyLine, 16)
    assert.match(cart.body ?? '', /^# Shoppers manage their cart\n/)
    const pay = await show(worker, 'epic-payments')
    assert.equal(pay.retrospective, 'none')
    assert.equal(pay.file, '_bmad-output/initiative-checkout/tickets/epic-payments/epic-payments.md')
    assert.deepEqual(await worker.request('bmad.open', { id: 'epic-cart' }), { ok: true })
    assert.deepEqual(host.callsOf('editor.open'), [{ workspaceId: `r::${dir}`, path: `${CART}/epic-cart.md` }])
  })
})

test('with the Initiative picker on All or another initiative, details and Plans come from that initiative', async () => {
  await withProject(async (worker) => {
    const s = await show(worker, 'initiative-checkout/1.2')
    assert.equal(s.plan?.file, `${CART}/tickets/story-shoppers-change-quantities-plan.md`)
    assert.equal(s.tasks?.length, 3)
    const e = await show(worker, 'initiative-checkout/epic-cart')
    assert.equal(e.file, `${CART}/epic-cart.md`)
    const o = await show(worker, 'initiative-onboarding/1')
    assert.match(o.body ?? '', /^A shopper creates an account with an email address\./)
    assert.equal(o.file, undefined)
    const b = await show(worker, 'story-dark-mode.md')
    assert.equal(b.file, '_bmad-output/backlog/story-dark-mode.md')
  }, { initiative: 'all' })
})

test('Open in editor finds the item in the initiative the picker shows, not only BMAD’s active one', async () => {
  // BMAD's active initiative is onboarding; the picker shows checkout.
  await withProject(async (worker, host, dir) => {
    await writeFile(join(dir, '_bmad/custom/config.user.toml'), '[core]\nactive_initiative = "initiative-onboarding"\n')
    assert.deepEqual(await worker.request('bmad.open', { id: '1.1' }), { ok: true })
    assert.deepEqual(host.callsOf('editor.open').map((c) => (c as { path: string }).path), [
      `${CART}/tickets/story-shoppers-add-items-to-a-cart.md`,
      `${CART}/tickets/story-shoppers-add-items-to-a-cart-plan.md`
    ])
  }, { initiative: 'initiative-checkout' })
  // On All, ids carry their initiative.
  await withProject(async (worker, host) => {
    assert.deepEqual(await worker.request('bmad.open', { id: 'initiative-checkout/epic-cart' }), { ok: true })
    assert.deepEqual(host.callsOf('editor.open').map((c) => (c as { path: string }).path), [`${CART}/epic-cart.md`])
  }, { initiative: 'all' })
})
