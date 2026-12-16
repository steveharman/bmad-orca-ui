---
title: 'Shoppers change quantities'
type: feature # feature | bugfix | refactor | chore
ticket: '2'
created: '2026-12-14'
status: in-progress # draft | ready-for-dev | in-progress | in-review | built | done | blocked | dropped
assignee: 'amelia'
baseline_revision: 'd4e5f6a'
route: 'full'
route_source: 'auto'
risk: 'medium'
context: []
---

## Tasks & Acceptance

**Execution:**
- [x] `src/cart/quantity.ts` -- add the quantity stepper -- shoppers change counts
- [ ] `src/cart/total.ts` -- recompute the total on change -- E01-REQ-02
- [ ] `src/cart/quantity.test.ts` -- test 0, 1, and 99 -- edge cases

**Acceptance Criteria:**
- E01-REQ-02: WHEN a shopper changes a quantity, the system shall update the total

## Implementation Notes
