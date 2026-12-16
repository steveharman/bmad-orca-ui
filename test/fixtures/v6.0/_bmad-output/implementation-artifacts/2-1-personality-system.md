# Story 2.1: Personality System

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a plant owner,
I want each plant to have a personality derived from its species,
so that conversations feel distinct.

## Acceptance Criteria

1. Given a plant with a known species, when the plant is created, then a personality profile is assigned and stored.
2. Given a plant with an unknown species, when the plant is created, then the fallback profile "curious" is stored.

## Tasks / Subtasks

- [x] Task 1: Species-to-profile table (AC: #1, #2)
  - [x] Subtask 1.1: Create `src/plants/personality.ts` with the profile table
  - [x] Subtask 1.2: Add the "curious" fallback
- [ ] Task 2: Persist the profile (AC: #1)
  - [x] Subtask 2.1: Add `personality` column and migration
  - [ ] Subtask 2.2: Assign the profile in `src/plants/create.ts`
- [ ] Task 3: Tests (AC: #1, #2)
  - [ ] Subtask 3.1: Unit-test known and unknown species

## Dev Notes

- Relevant architecture patterns and constraints: profiles are static data, no LLM call at creation time.
- Source tree components to touch: `src/plants/`.
- Testing standards summary: Vitest, colocated `*.test.ts`.

### Project Structure Notes

- Alignment with unified project structure: new file lives beside `model.ts`.

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story 2.1: Personality System]
- [Source: _bmad-output/planning-artifacts/architecture.md#Data Model]

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-5

### Debug Log References

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created

### File List

- src/plants/personality.ts
- migrations/0004_plant_personality.sql
