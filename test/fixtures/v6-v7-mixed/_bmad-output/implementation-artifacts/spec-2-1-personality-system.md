---
title: 'Story 2.1: Personality System'
type: 'feature' # feature | bugfix | refactor | chore
created: '12-11-2026 10:02'
status: 'in-progress' # draft | ready-for-dev | in-progress | in-review | done
route: 'dispatch' # oneshot | dispatch — set by step-02's route gate after design
review_loop_iteration: 0 # incremented by step-04 before each review loopback
context: ['{project-root}/_bmad-output/project-context.md']
baseline_commit: '4f1c2a9e0b7d3c5a8e6f1b2d9c0a7e4f3b5d8c21'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Every plant answers in the same neutral voice, so chatting with a cactus feels the same as chatting with a fern.

**Approach:** Derive a personality profile from the plant's species when the plant is created, store it with the plant, and expose it to the chat layer.

## Boundaries & Constraints

**Always:** Personality is derived deterministically from species; the same species always yields the same profile.

**Never:** No LLM call at plant-creation time. No user-editable personality in this story.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Known species | species = "Ficus lyrata" | profile "dramatic" stored | N/A |
| Unknown species | species = "Mystery plant" | profile "curious" (fallback) stored | logs a warning |

</frozen-after-approval>

## Code Map

- `src/plants/model.ts` -- Plant entity; gains `personality` field
- `src/plants/personality.ts` -- new: species-to-profile table and fallback
- `src/plants/create.ts` -- plant creation path; assigns the profile

## Tasks & Acceptance

**Execution:**
- [x] `src/plants/personality.ts` -- add species-to-profile table with "curious" fallback -- single source of truth for profiles
- [x] `src/plants/model.ts` -- add `personality` column and migration -- persist the profile
- [ ] `src/plants/create.ts` -- assign profile on create -- every new plant gets a profile
- [ ] `src/plants/personality.test.ts` -- unit-test both matrix rows -- cover the I/O matrix

**Acceptance Criteria:**
- Given a plant created with a known species, when it is saved, then its stored personality matches the species table
- Given a plant created with an unknown species, when it is saved, then its stored personality is "curious"

## Implementation Notes

- Profiles live in a frozen object literal; no DB table yet.

## Spec Change Log

## Review Triage Log

## Verification

**Commands:**
- `npm test -- personality` -- expected: all tests pass
