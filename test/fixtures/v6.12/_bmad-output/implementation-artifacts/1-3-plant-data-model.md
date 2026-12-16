---
baseline_commit: 9a7e3d1c5b2f4e6a8c0d1e3f5a7b9c2d4e6f8a01
---

# Story 1.3: Plant Data Model

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a plant owner,
I want to add a plant with a name, species and watering interval,
so that the app can remind me to water it.

## Acceptance Criteria

1. Given a logged-in user, when they add a plant with a name and a watering interval in days, then the plant is stored and listed on the home screen.

## Tasks / Subtasks

- [x] Task 1: Plant entity and migration (AC: #1)
  - [x] Subtask 1.1: Add `plants` table with `name`, `species`, `water_every_days`
  - [x] Subtask 1.2: Add `Plant` model in `src/plants/model.ts`
- [x] Task 2: Add-plant form and home list (AC: #1)
  - [x] Subtask 2.1: Form with validation
  - [x] Subtask 2.2: Home screen list

## Dev Notes

- Reuse the auth session from Story 1.1 for the owner id.

### Project Structure Notes

- New feature folder `src/plants/`.

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-1-plant-tracking-foundation.md#Story 1.3: Plant Data Model]

## Dev Agent Record

### Agent Model Used

claude-opus-4-5

### Debug Log References

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created
- Implemented model, migration, form and list; 14 tests pass.

### File List

- src/plants/model.ts
- src/plants/form.tsx
- src/home/plant-list.tsx
- migrations/0003_plants.sql

## Change Log

- 12-04-2026: Implemented plant data model (Story 1.3).
