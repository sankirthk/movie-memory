# Test Results

## Fact Service + Authorization — 2026-03-30

### File: `__tests__/fact-service.test.ts`

| Test | Status | Notes |
|---|---|---|
| Returns cached fact from Redis without calling OpenAI | PASS | |
| Calls OpenAI when Redis cache is empty | FAIL | OpenAI mock not intercepting — `new OpenAI()` instantiated at module level before mock applies |
| Stores generated fact in DB after OpenAI call | FAIL | Real OpenAI called — content mismatch. Same root cause as above |
| Sets Redis cache with 60s TTL after generating fact | PASS | |
| Returns fallback fact when OpenAI fails and prior fact exists | FAIL | Real OpenAI succeeded instead of rejecting — mock not applied |
| Returns 500 when OpenAI fails and no prior fact exists | FAIL | Real OpenAI succeeded (200 returned instead of 500) — mock not applied |
| Returns 404 when user has no movie | PASS | |
| Lock is always released after generation | PASS | |
| Lock is released even when OpenAI fails | PASS | |
| Returns last DB fact when lock cannot be acquired | PASS | |
| Does not release lock when it was never acquired | PASS | |

### File: `__tests__/authorization.test.ts`

| Test | Status | Notes |
|---|---|---|
| Movie query is scoped to the requesting user's ID | PASS | |
| Movie query never uses a different user's ID | PASS | |
| Redis cache key is scoped to the requesting user | PASS | |
| Redis lock key is scoped to the requesting user | PASS | |
| User A and user B get independent cache keys | PASS | |
| Fact DB query is scoped to the requesting user's movie | FAIL | `factFindFirst` not called — OpenAI mock not applied, catch block never triggered |
| User B cannot receive user A's facts | PASS | |

### Coverage
- REQ-025 (60s cache window): partially covered — cache hit path passes, generation path fails due to OpenAI mock issue
- REQ-026 (authorization): covered — 6/7 pass, 1 failure linked to OpenAI mock issue

### Root Cause
`const client = new OpenAI()` is instantiated at module level in `lib/fact-service.ts`. Bun's `mock.module` cannot intercept a class that has already been instantiated before the mock is applied. Fix: move `new OpenAI()` inside `getOrGenerateFact()`.

---

## Fact Service + Authorization (after fix) — 2026-03-30

### Fix Applied
Moved `new OpenAI()` inside `getOrGenerateFact()` so Bun's `mock.module` can intercept it.

### File: `__tests__/fact-service.test.ts`

| Test | Status | Notes |
|---|---|---|
| Returns cached fact from Redis without calling OpenAI | PASS | |
| Calls OpenAI when Redis cache is empty | PASS | |
| Stores generated fact in DB after OpenAI call | PASS | |
| Sets Redis cache with 60s TTL after generating fact | PASS | |
| Returns fallback fact when OpenAI fails and prior fact exists | PASS | `console.error` visible in output — expected, from catch block |
| Returns 500 when OpenAI fails and no prior fact exists | PASS | `console.error` visible in output — expected |
| Returns 404 when user has no movie | PASS | |
| Lock is always released after generation | PASS | |
| Lock is released even when OpenAI fails | PASS | `console.error` visible in output — expected |
| Returns last DB fact when lock cannot be acquired | PASS | |
| Does not release lock when it was never acquired | PASS | |

### File: `__tests__/authorization.test.ts`

| Test | Status | Notes |
|---|---|---|
| Movie query is scoped to the requesting user's ID | PASS | |
| Movie query never uses a different user's ID | PASS | |
| Redis cache key is scoped to the requesting user | PASS | |
| Redis lock key is scoped to the requesting user | PASS | |
| User A and user B get independent cache keys | PASS | |
| Fact DB query is scoped to the requesting user's movie | PASS | |
| User B cannot receive user A's facts | PASS | |

### Coverage
- REQ-025 (60s cache window): fully covered ✓
- REQ-026 (authorization): fully covered ✓
- REQ-019 (concurrency protection): covered ✓

### Summary
18/18 tests passing in 146ms. `console.error` lines in output are intentional — they come from the `catch` block in `fact-service.ts` and confirm error paths are being exercised correctly.
