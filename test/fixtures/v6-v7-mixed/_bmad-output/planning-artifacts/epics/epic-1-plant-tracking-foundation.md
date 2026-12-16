# Epic 1: Plant Tracking Foundation

Users can sign up, manage their account and record the plants they own.

## Story 1.1: User Authentication

As a plant owner,
I want to sign up and log in with my email,
So that my plants are saved to my account.

**Acceptance Criteria:**

**Given** a visitor on the sign-up page
**When** they submit a valid email and password
**Then** an account is created and they are logged in
**And** an invalid email shows an inline error

## Story 1.2: Account Management

As a plant owner,
I want to change my display name and password,
So that my account stays current and secure.

**Acceptance Criteria:**

**Given** a logged-in user on the account page
**When** they save a new display name
**Then** the new name appears in the header

## Story 1.3: Plant Data Model

As a plant owner,
I want to add a plant with a name, species and watering interval,
So that the app can remind me to water it.

**Acceptance Criteria:**

**Given** a logged-in user
**When** they add a plant with a name and a watering interval in days
**Then** the plant is stored and listed on the home screen
