---
title: 'Shoppers add items to a cart'
type: feature # feature | bugfix | refactor | chore
ticket: '1' # the entry id from the ticket tree, or the story file's stem when the entry has no id; empty outside it
created: '2026-12-10'
status: done # draft | ready-for-dev | in-progress | in-review | built | done | blocked | dropped
baseline_revision: 'a1b2c3d'
route: 'full'
route_source: 'auto'
risk: 'low'
review: 'quick'
review_source: 'auto'
lenses_ran: []
review_loop_iteration: 0
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E01-REQ-01

**Problem:** Shoppers cannot add items.

**Approach:** Add an Add button that posts to the cart API.

</frozen-after-approval>

## Tasks & Acceptance

**Execution:**
- [x] `src/cart/add.ts` -- add the add-item handler -- the button needs it
- [x] `src/cart/add.test.ts` -- unit-test the handler -- covers E01-REQ-01

**Acceptance Criteria:**
- E01-REQ-01: WHEN a shopper presses Add, the system shall list the item in the cart

## Implementation Notes

Used the existing fetch wrapper.
