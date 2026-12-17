// `orca plugin test .` runs this in Node; the panel page is plain DOM, so its logic is tested here.
import { assert, test } from 'orca/testing'
import { messages } from './i18n.ts'
import * as model from './model.ts'

/** A made-up version's statuses, one per category, declared the way a backend declares its own. */
const STATUSES: StatusDef[] = [
  { name: 'backlog', category: 'todo' },
  { name: 'working', category: 'doing' },
  { name: 'checking', category: 'review' },
  { name: 'stuck', category: 'blocked' },
  { name: 'dropped', category: 'dropped' },
  { name: 'finished', category: 'done' }
]
model.useStatuses(STATUSES)

const story = (id: string, status: string, extra: Partial<Item> = {}): Item => ({ id, kind: 'story', title: `Story ${id}`, status, ...extra })
const epic = (id: string, status = 'backlog', extra: Partial<Item> = {}): Item => ({ id, kind: 'epic', title: `Epic ${id}`, status, ...extra })
const ids = (l: Item[]) => l.map((b) => b.id)

test('a status falls in the category its version declares; an unknown one reads as To do', () => {
  assert.equal(model.categoryOf('working'), 'doing')
  assert.equal(model.categoryOf('checking'), 'review')
  assert.equal(model.categoryOf('finished'), 'done')
  assert.equal(model.categoryOf('nobody-declared-me'), 'todo')
  assert.equal(model.categoryOf('constructor'), 'todo')
  assert.ok(model.isDone({ status: 'finished' }) && !model.isDone({ status: 'checking' }))
  assert.ok(model.isDoing({ status: 'working' }) && !model.isDoing({ status: 'backlog' }))
  assert.deepEqual(model.statusNames(), ['backlog', 'working', 'checking', 'stuck', 'dropped', 'finished'])
})

test('All groups by category: moving work first, latest first; what is still to do keeps its order', () => {
  const list = [
    story('t2', 'backlog'),
    story('w1', 'working', { updated_at: '2026-01-02' }),
    story('t1', 'backlog'),
    story('w2', 'working', { updated_at: '2026-01-05' }),
    story('c', 'checking'),
    story('s', 'stuck'),
    story('x', 'dropped'),
    story('f', 'finished')
  ]
  const groups = (workOrder: boolean) => model.sections(list, workOrder).map(([k, l]) => `${k}:${ids(l)}`)
  assert.deepEqual(groups(false), ['doing:w2,w1', 'review:c', 'todo:t2,t1', 'blocked:s', 'dropped:x', 'done:f'])
  assert.deepEqual(groups(true).slice(0, 3), ['todo:t2,t1', 'doing:w2,w1', 'review:c'])
  for (const [key, l] of model.sections(list)) for (const b of l) assert.equal(model.sectionOf(b), key)
})

test('stories sit under their epic; backlog items have none', () => {
  const { epics, loose } = model.byEpic([
    epic('E'),
    story('s1', 'finished', { epic: 'E' }),
    story('s2', 'working', { epic: 'E' }),
    story('lone', 'backlog'),
    story('orphan', 'backlog', { epic: 'gone' })
  ])
  assert.equal(epics.length, 1)
  assert.deepEqual(ids(epics[0].children), ['s2', 's1'])
  assert.equal(epics[0].done, 1)
  assert.deepEqual(ids(loose), ['lone', 'orphan'])
})

test('searches by every word of title or id', () => {
  const b = story('2-3-payment', 'backlog', { title: 'Build the payment form' })
  assert.ok(model.matches(b, 'payment FORM'))
  assert.ok(model.matches(b, '2-3'))
  assert.ok(!model.matches(b, 'payment receipt'))
})

test('rows drop the id prefix every item shares, never mid-word', () => {
  assert.equal(model.commonPrefix(['demo-ck.1', 'demo-ck.2', 'demo-sr']), 'demo-')
  assert.equal(model.commonPrefix(['demo-ck.1', 'demo-cl.1']), 'demo-')
  assert.equal(model.commonPrefix(['a-1', 'b-2']), '')
  assert.equal(model.commonPrefix(['only-one']), '')
})

test('initials and hues are stable', () => {
  assert.equal(model.initials('Ada Lovelace'), 'AL')
  assert.equal(model.initials('claude'), 'CL')
  assert.equal(model.initials('  '), '?')
  assert.equal(model.hue('demo-ck'), model.hue('demo-ck'))
  assert.ok(model.hue('demo-ck') >= 0 && model.hue('demo-ck') < 360)
})

test('story text headings become bold lines, everything else stays', () => {
  assert.equal(model.flat('## Goal\nShip it\n### Notes ##\n- #1 is a tag'), '**Goal**\nShip it\n**Notes**\n- #1 is a tag')
})

test('speaks French when Orca does, English otherwise', () => {
  assert.equal(messages('fr-FR').all, 'Toutes')
  assert.equal(messages('en-US').all, 'All')
  assert.equal(messages('de').noProject, 'No BMAD project')
  assert.equal(messages('fr').noProject, 'Aucun projet BMAD')
  const en = messages('en') as Record<string, unknown>
  const fr = messages('fr') as Record<string, unknown>
  assert.deepEqual(Object.keys(fr).sort(), Object.keys(en).sort())
})

test('own reads only what an object holds itself', () => {
  assert.equal(model.own({ open: 'Open' }, 'open'), 'Open')
  for (const k of ['constructor', 'toString', '__proto__']) assert.equal(model.own({ open: 'Open' }, k), undefined)
})

// ---------- the board ----------
test('orders the board as saved, a column the order does not know beside its default neighbour', () => {
  const keys = ['todo', 'doing', 'awaiting_review', 'blocked', 'done']
  assert.deepEqual(model.orderColumns(keys, []), keys)
  assert.deepEqual(model.orderColumns(keys, ['done', 'doing', 'todo', 'blocked']), ['done', 'doing', 'awaiting_review', 'todo', 'blocked'])
  assert.deepEqual(model.orderColumns(['todo', 'done'], ['gone', 'done', 'todo']), ['done', 'todo'])
  assert.deepEqual(model.moveColumn(['a', 'b', 'c', 'd'], 'a', 'c'), ['b', 'c', 'a', 'd'])
  assert.deepEqual(model.moveColumn(['a', 'b', 'c', 'd'], 'd', 'b'), ['a', 'd', 'b', 'c'])
})

test('the board has a column per native status; the done ones are those in the done category', () => {
  assert.deepEqual(model.statusNames().filter(model.isDoneColumn), ['finished'])
})

test('Hide done leaves the done columns out of the board but keeps their place in the order', () => {
  const keys = model.statusNames()
  const saved = ['finished', 'backlog', 'working', 'checking', 'stuck', 'dropped']
  const hidden = model.boardColumns(keys, saved, true)
  const shown = model.boardColumns(keys, saved, false)
  assert.deepEqual(hidden.shown, ['backlog', 'working', 'checking', 'stuck', 'dropped'])
  assert.deepEqual(hidden.full, saved)
  assert.deepEqual(shown.shown, saved)
})

test('moving a shown column acts on the full order, so Done keeps its saved place', () => {
  const full = ['todo', 'done', 'doing', 'blocked']
  assert.deepEqual(model.moveColumn(full, 'blocked', 'todo'), ['blocked', 'todo', 'done', 'doing'])
  assert.deepEqual(model.moveColumn(full, 'todo', 'doing'), ['done', 'doing', 'todo', 'blocked'])
})

// ---------- what a view shows ----------
const epicIds = (v: { epics: { epic: Item }[] }) => v.epics.map((e) => e.epic.id)
const none = { hideDone: false, epics: [] as string[] }

test('with Hide done off nothing is hidden', () => {
  const list = [story('a', 'backlog'), story('d', 'finished'), epic('E', 'finished')]
  const v = model.viewOf(list, undefined, none)
  assert.deepEqual(ids(v.items), ['a', 'd', 'E'])
  assert.deepEqual(epicIds(v), ['E'])
  assert.equal(v.keeps(list[1]), true)
})

test('Hide done drops done items, loaded or not', () => {
  const list = [story('a', 'backlog'), story('d', 'finished')]
  const v = model.viewOf(list, undefined, { ...none, hideDone: true })
  assert.deepEqual(ids(v.items), ['a'])
  assert.equal(v.keeps(story('older', 'finished')), false)
  assert.equal(v.keeps(list[0]), true)
})

test('Hide done drops an epic that is done itself, or whose every story is done', () => {
  const list = [epic('E1', 'finished'), epic('E2'), epic('E3'), story('k2', 'finished', { epic: 'E2' })]
  const v = model.viewOf(list, { E2: { done: 13, total: 13 }, E3: { done: 1, total: 2 } }, { ...none, hideDone: true })
  assert.deepEqual(epicIds(v), ['E3'])
  assert.deepEqual(ids(v.items), ['E3'])
  assert.equal(v.keeps(list[1]), false)
})

test('an epic with no stories stays; done stories leave a kept epic', () => {
  const list = [epic('E'), epic('P'), story('open1', 'backlog', { epic: 'P' }), story('done1', 'finished', { epic: 'P' })]
  const v = model.viewOf(list, { E: { done: 0, total: 0 }, P: { done: 1, total: 2 } }, { ...none, hideDone: true })
  assert.deepEqual(v.epics.map((e) => [e.epic.id, ids(e.children)]), [['E', []], ['P', ['open1']]])
})

test('without counted progress an epic is done when its loaded stories all are', () => {
  const list = [epic('E'), story('k', 'finished', { epic: 'E' })]
  assert.deepEqual(model.viewOf(list, undefined, { ...none, hideDone: true }).epics, [])
})

test('each epic carries its unfiltered progress, loaded done and total', () => {
  const list = [epic('E'), story('k1', 'backlog', { epic: 'E' }), story('k2', 'finished', { epic: 'E' }), story('k3', 'working', { epic: 'E' })]
  const v = model.viewOf(list, undefined, { ...none, hideDone: true })
  assert.deepEqual(ids(v.epics[0].children), ['k3', 'k1'])
  assert.deepEqual(v.epics[0].loaded, { done: 1, total: 3 })
})

// ---------- preferences, and the Epic filter ----------
test('saved preferences are read soundly whatever was stored', () => {
  assert.deepEqual(model.readPrefs(null), { hideDone: false, epics: [], version: 'auto', initiative: '' })
  assert.deepEqual(
    model.readPrefs({ hideDone: true, epics: ['epic-1', 'epic-1', 7, model.NO_EPIC], version: 'v7', initiative: 'initiative-x' }),
    { hideDone: true, epics: ['epic-1', model.NO_EPIC], version: 'v7', initiative: 'initiative-x' }
  )
  assert.deepEqual(model.readPrefs({ epics: 'junk', version: 'v5', initiative: 7 }), { hideDone: false, epics: [], version: 'auto', initiative: '' })
  assert.deepEqual(model.readPrefs('junk'), { hideDone: false, epics: [], version: 'auto', initiative: '' })
})

test('preferences are the same when Hide done, the epics in order, the Version override and the Initiative agree', () => {
  const p = (hideDone: boolean, epics: string[], version: VersionChoice = 'auto', initiative = '') => ({ hideDone, epics, version, initiative })
  assert.equal(model.samePrefs(p(true, ['a', 'b']), p(true, ['a', 'b'])), true)
  assert.equal(model.samePrefs(p(true, ['a']), p(false, ['a'])), false)
  assert.equal(model.samePrefs(p(false, ['a', 'b']), p(false, ['a'])), false)
  assert.equal(model.samePrefs(p(false, [], 'v6'), p(false, [])), false)
  assert.equal(model.samePrefs(p(false, [], 'v7', 'all'), p(false, [], 'v7')), false)
})

/** Two epics, a story in each, a done story in E1, and a Backlog item with no epic. */
const project = () => [
  epic('E1'),
  epic('E2'),
  story('s1', 'backlog', { epic: 'E1' }),
  story('d1', 'finished', { epic: 'E1' }),
  story('s2', 'working', { epic: 'E2' }),
  story('loose', 'backlog')
]
const children = (v: { epics: { epic: Item; children: Item[] }[] }) => v.epics.map((e) => [e.epic.id, ids(e.children)])

test('choosing no epic shows everything', () => {
  const v = model.viewOf(project(), undefined, none)
  assert.deepEqual(ids(v.items), ['E1', 'E2', 's1', 'd1', 's2', 'loose'])
  assert.deepEqual(v.chosenEpics, [])
})

test('choosing an epic narrows to it and its stories', () => {
  const v = model.viewOf(project(), undefined, { ...none, epics: ['E1'] })
  assert.deepEqual(ids(v.items), ['E1', 's1', 'd1'])
  assert.deepEqual(children(v), [['E1', ['s1', 'd1']]])
  assert.deepEqual(ids(v.loose), [])
  assert.equal(v.keeps(story('later', 'backlog', { epic: 'E2' })), false)
})

test('choosing several epics shows each of them', () => {
  const v = model.viewOf(project(), undefined, { ...none, epics: ['E1', 'E2'] })
  assert.deepEqual(ids(v.items), ['E1', 'E2', 's1', 'd1', 's2'])
  assert.deepEqual(epicIds(v), ['E1', 'E2'])
})

test('No epic keeps only stories with no epic', () => {
  const v = model.viewOf(project(), undefined, { ...none, epics: [model.NO_EPIC] })
  assert.deepEqual(ids(v.items), ['loose'])
  assert.deepEqual(epicIds(v), [])
  assert.deepEqual(ids(v.loose), ['loose'])
})

test('No epic with an epic shows both', () => {
  const v = model.viewOf(project(), undefined, { ...none, epics: ['E2', model.NO_EPIC] })
  assert.deepEqual(ids(v.items), ['E2', 's2', 'loose'])
  assert.deepEqual(children(v), [['E2', ['s2']]])
  assert.deepEqual(ids(v.loose), ['loose'])
})

test('the Epic filter combines with Hide done', () => {
  const v = model.viewOf(project(), undefined, { hideDone: true, epics: ['E1', model.NO_EPIC] })
  assert.deepEqual(ids(v.items), ['E1', 's1', 'loose'])
  assert.deepEqual(children(v), [['E1', ['s1']]])
})

test('Hide done can empty a chosen epic: it leaves the view', () => {
  const list = [epic('E1'), story('d1', 'finished', { epic: 'E1' }), story('loose', 'backlog')]
  const v = model.viewOf(list, undefined, { hideDone: true, epics: ['E1'] })
  assert.deepEqual(ids(v.items), [])
  assert.deepEqual(epicIds(v), [])
})

test('a chosen epic the list no longer holds stays saved but is not applied', () => {
  const v = model.viewOf(project(), undefined, { ...none, epics: ['gone'] })
  assert.deepEqual(v.chosenEpics, [])
  assert.deepEqual(ids(v.items), ['E1', 'E2', 's1', 'd1', 's2', 'loose'])
  assert.deepEqual(model.viewOf(project(), undefined, { ...none, epics: ['gone', 'E2'] }).chosenEpics, ['E2'])
})

test('with no epic in the list, an epic selection means All', () => {
  const list = [story('a', 'backlog'), story('b', 'backlog')]
  assert.deepEqual(ids(model.viewOf(list, undefined, { ...none, epics: ['E1', model.NO_EPIC] }).items), ['a', 'b'])
})

test('a story whose epic is not in the list counts as having no epic', () => {
  const list = [epic('E1'), story('orphan', 'backlog', { epic: 'E9' })]
  assert.deepEqual(ids(model.viewOf(list, undefined, { ...none, epics: [model.NO_EPIC] }).items), ['orphan'])
})

test('consecutive epic ids get clearly different hues', () => {
  const hues = Array.from({ length: 12 }, (_, i) => model.hue(`epic-${i + 1}`))
  // Neighbours in the list should never look alike: at least 30° apart around the wheel.
  for (let i = 1; i < hues.length; i++) {
    const gap = Math.abs(hues[i] - hues[i - 1])
    assert.ok(Math.min(gap, 360 - gap) >= 30, `epic-${i} and epic-${i + 1} are ${Math.min(gap, 360 - gap)}° apart`)
  }
  // And together they spread over the wheel, not one corner of it.
  assert.ok(new Set(hues.map((h) => Math.floor(h / 60))).size >= 5, 'twelve epics cover at least five of six 60° sectors')
})
