# Requirements — Movie Memory (Variant A)

## Problem Definition

Users want a personal space to celebrate their favorite movie and discover interesting facts about it. The system must authenticate users via Google, capture their favorite movie during onboarding, and surface AI-generated fun facts on their dashboard. Because fact generation calls an external AI service that costs money and has latency, the system must cache results intelligently, prevent duplicate generation from concurrent requests, and degrade gracefully when the AI service is unavailable.

---

## Definitions

| Term | Definition |
|---|---|
| **User** | A person who has authenticated via Google OAuth. Identified by their Google account ID. |
| **First-time user** | A user who has authenticated but has not yet completed onboarding (i.e., has no favorite movie on record). |
| **Returning user** | A user who has previously completed onboarding and has a favorite movie on record. |
| **Favorite movie** | A single movie title provided by the user during onboarding. Owned by exactly one user. |
| **Fact** | A short, AI-generated piece of trivia about a user's favorite movie. Scoped to a specific user + movie combination. |
| **Cache window** | The 60-second period during which an existing fact is considered fresh and may be returned without generating a new one. |
| **Concurrent request** | Two or more fact requests from the same user that arrive before any one of them has completed generation. |
| **Stale fact** | A fact whose generation timestamp is 60 seconds or more in the past. |
| **Cached fact** | The most recently generated fact for a given user, regardless of age. Used as a fallback when generation fails. |

---

## Requirements

### Authentication

**REQ-001** — The landing page (`/`) must be accessible without authentication and must present an option to sign in with Google.

**REQ-002** — After a successful Google sign-in, a first-time user must be redirected to the onboarding flow.

**REQ-003** — After a successful Google sign-in, a returning user must be redirected directly to the dashboard.

**REQ-004** — Any attempt to access the dashboard while unauthenticated must redirect the user to the landing page.

**REQ-005** — The system must store the user's Google-provided name, email, and profile photo URL at the time of authentication.

**REQ-006** — If Google does not provide a name or profile photo, the system must handle this gracefully without breaking the UI.

---

### Onboarding

**REQ-007** — A first-time user must be prompted to enter their favorite movie title before accessing the dashboard.

**REQ-008** — The movie title input must be validated on the server: leading and trailing whitespace must be trimmed, and the title must meet a minimum and maximum character length.

**REQ-009** — The validated movie title must be persisted and associated exclusively with the authenticated user.

**REQ-010** — Once onboarding is complete, the user must not be shown the onboarding flow again on future sign-ins.

---

### Dashboard

**REQ-011** — The dashboard must display the user's name, email, and profile photo (sourced from their Google account).

**REQ-012** — The dashboard must display the user's favorite movie (sourced from the database).

**REQ-013** — The dashboard must provide a logout action that ends the user's session and returns them to the landing page.

**REQ-014** — The dashboard must display a fun fact about the user's favorite movie.

---

### Fact Generation — Base

**REQ-015** — When a user requests a fact, the system must generate one using an external AI service, passing the user's favorite movie as context.

**REQ-016** — Every generated fact must be stored in the database and associated with the user and the movie title at the time of generation.

---

### Fact Generation — Variant A: Caching

**REQ-017** — When a fact is requested, the system must first check whether the most recent fact for that user was generated less than 60 seconds ago. If so, the existing fact must be returned without calling the AI service.

**REQ-018** — If the most recent fact is 60 seconds old or older, a new fact must be generated, stored, and returned.

---

### Fact Generation — Variant A: Concurrency Protection

**REQ-019** — If multiple requests for a new fact arrive simultaneously from the same user (e.g., rapid refresh, multiple open tabs), only one generation call to the AI service must be made. All concurrent requests must receive the same result.

**REQ-020** — The chosen concurrency protection mechanism must be documented, including any known limitations (e.g., an in-memory lock that does not work across multiple server processes).

---

### Fact Generation — Variant A: Failure Handling

**REQ-021** — If the AI service fails (error or timeout) and a previously generated fact exists for the user, that cached fact must be returned instead.

**REQ-022** — If the AI service fails and no previously generated fact exists for the user, the system must return a user-friendly error message. It must not expose raw error details to the client.

---

### Authorization & Security

**REQ-023** — A user must only be able to read and write their own data. No user may access or modify another user's favorite movie or facts.

**REQ-024** — Secrets (API keys, database credentials, OAuth credentials) must never be exposed to the client.

---

### Testing — Variant A

**REQ-025** — There must be automated tests that verify the 60-second cache window: a fresh fact is returned as-is, and a stale fact triggers new generation.

**REQ-026** — There must be automated tests that verify authorization: a request scoped to one user cannot return data belonging to another user.
