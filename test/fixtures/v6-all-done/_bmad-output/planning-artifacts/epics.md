---
stepsCompleted: [1, 2, 3, 4]
inputDocuments:
  - _bmad-output/planning-artifacts/prd.md
  - _bmad-output/planning-artifacts/architecture.md
---

# Plantly - Epic Breakdown

## Overview

This document provides the complete epic and story breakdown for Plantly, decomposing the requirements from the PRD, UX Design if it exists, and Architecture requirements into implementable stories.

## Requirements Inventory

### Functional Requirements

FR1: Users can create an account with email and password.
FR2: Users can add plants with a name, species and watering interval.
FR3: Users can chat with a plant.
FR4: Users get watering reminders.

### NonFunctional Requirements

NFR1: Chat replies arrive within 3 seconds.

### Additional Requirements

- Starter template: Next.js app router.

### FR Coverage Map

FR1: Epic 1 - account sign-up and login
FR2: Epic 1 - plant records
FR3: Epic 2 - plant chat
FR4: Epic 3 - reminders

## Epic List

### Epic 1: Plant Tracking Foundation
Users can sign up, manage their account and record the plants they own.
**FRs covered:** FR1, FR2

### Epic 2: Plant Companion Chat
Users can chat with each plant, which answers in its own personality.
**FRs covered:** FR3

### Epic 3: Watering Reminders
Users are reminded when a plant needs water.
**FRs covered:** FR4

## Epic 1: Plant Tracking Foundation

Users can sign up, manage their account and record the plants they own.

### Story 1.1: User Authentication

As a plant owner,
I want to sign up and log in with my email,
So that my plants are saved to my account.

**Acceptance Criteria:**

**Given** a visitor on the sign-up page
**When** they submit a valid email and password
**Then** an account is created and they are logged in
**And** an invalid email shows an inline error

### Story 1.2: Account Management

As a plant owner,
I want to change my display name and password,
So that my account stays current and secure.

**Acceptance Criteria:**

**Given** a logged-in user on the account page
**When** they save a new display name
**Then** the new name appears in the header

### Story 1.3: Plant Data Model

As a plant owner,
I want to add a plant with a name, species and watering interval,
So that the app can remind me to water it.

**Acceptance Criteria:**

**Given** a logged-in user
**When** they add a plant with a name and a watering interval in days
**Then** the plant is stored and listed on the home screen

## Epic 2: Plant Companion Chat

Users can chat with each plant, which answers in its own personality.

### Story 2.1: Personality System

As a plant owner,
I want each plant to have a personality derived from its species,
So that conversations feel distinct.

**Acceptance Criteria:**

**Given** a plant with a known species
**When** the plant is created
**Then** a personality profile is assigned and stored

### Story 2.2: Chat Interface

As a plant owner,
I want to open a chat with a plant,
So that I can ask it how it is doing.

**Acceptance Criteria:**

**Given** a plant on the home screen
**When** the user taps "Chat"
**Then** a chat view opens with the plant's greeting

### Story 2.3: LLM Integration

As a plant owner,
I want the plant's replies to be generated in its personality,
So that the conversation feels alive.

**Acceptance Criteria:**

**Given** an open chat
**When** the user sends a message
**Then** a reply in the plant's personality arrives within 3 seconds

## Epic 3: Watering Reminders

Users are reminded when a plant needs water.

### Story 3.1: Watering Reminders

As a plant owner,
I want a notification when a plant is due for water,
So that I do not forget.

**Acceptance Criteria:**

**Given** a plant whose watering interval has elapsed
**When** the daily job runs
**Then** the owner receives a reminder

### Story 3.2: Reminder Snooze

As a plant owner,
I want to snooze a reminder for a day,
So that I can water later without losing the reminder.

**Acceptance Criteria:**

**Given** a reminder notification
**When** the user taps "Snooze"
**Then** the reminder reappears 24 hours later
