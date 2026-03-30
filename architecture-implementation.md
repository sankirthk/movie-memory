# Architecture & Implementation — Movie Memory (Variant A)

## Stack

| Layer | Technology |
|---|---|
| Runtime | Bun |
| Framework | Next.js 15 (App Router) |
| Language | TypeScript |
| Styling | TailwindCSS |
| Auth | NextAuth v5 (Auth.js) + Google Provider |
| ORM | Prisma |
| Database | PostgreSQL |
| Cache / Lock | Redis |
| AI | OpenAI API |
| Testing | Bun test runner |

---

## Data Model

### Relationships

```
User (1) ──── (1) Movie (1) ──── (many) Fact
```

- A `User` has at most one `Movie` (their favorite).
- A `Movie` has many `Fact` records (one per generation call).
- The 60-second cache window is evaluated by querying the most recent `Fact` for a given `movieId`.

### Prisma Schema (shape)

```prisma
model User {
  id                 String   @id @default(cuid())
  email              String   @unique
  name               String?
  image              String?
  onboardingComplete Boolean  @default(false)
  movie              Movie?

  // NextAuth required relations
  accounts           Account[]
  sessions           Session[]
}

model Movie {
  id     String @id @default(cuid())
  title  String
  userId String @unique
  user   User   @relation(fields: [userId], references: [id], onDelete: Cascade)
  facts  Fact[]
}

model Fact {
  id        String   @id @default(cuid())
  content   String
  movieId   String
  movie     Movie    @relation(fields: [movieId], references: [id], onDelete: Cascade)
  createdAt DateTime @default(now())
}

// NextAuth required models
model Account { ... }
model Session { ... }
model VerificationToken { ... }
```

**Key decisions:**

- `onboardingComplete` on `User` drives the post-login redirect (onboarding vs dashboard).

- **`Movie` is a per-user record, not a global entity.** A natural instinct is to model movies as a shared table (one row for "Inception" referenced by many users). We deliberately did not do this. In this app, `Movie` represents a user's *personal favorite movie record*, not a canonical movie in a database. Two users who both love Inception have two separate `Movie` rows with the same `title` string. This is the correct design for two reasons:
  1. **Facts are user-scoped.** The 60-second cache window query is `"most recent Fact for this user's movie"`. If two users shared one `Movie` row, their generated facts would be mixed together and the cache logic would break.
  2. **One movie per user is a DB-level constraint.** `Movie.userId @unique` enforces this at the database, not just in application code. A shared global movie table cannot carry this constraint.

- `Movie.userId` is `@unique` — enforces the one-movie-per-user constraint at the DB level.

- Facts are never deleted; they form an append-only history. The cache window query always reads the most recent row by `createdAt`.

---

## Auth Flow

NextAuth v5 with the Prisma adapter handles user creation and session management. Google is the sole provider.

```
User visits /
  └── Not authenticated → show landing page with "Sign in with Google"
  └── Authenticated → redirect to /dashboard

User clicks "Sign in with Google"
  └── Google OAuth callback → NextAuth creates or updates User + Account rows
  └── Session cookie set
  └── Check User.onboardingComplete:
        false → redirect to /onboarding
        true  → redirect to /dashboard

User visits /dashboard without session → redirect to /
```

### Session access in Route Handlers

```ts
import { auth } from '@/auth'

export async function GET() {
  const session = await auth()
  if (!session?.user?.id) return new Response(null, { status: 401 })
  // ...
}
```

### Protecting pages (Server Components)

```ts
// app/(pages)/dashboard/page.tsx
import { auth } from '@/auth'
import { redirect } from 'next/navigation'

export default async function DashboardPage() {
  const session = await auth()
  if (!session) redirect('/')
  // ...
}
```

---

## API Routes

| Method | Path | Description | Auth required |
|---|---|---|---|
| GET | `/api/auth/[...nextauth]` | NextAuth handler (OAuth callbacks, signout) | — |
| GET | `/api/me` | Returns authenticated user profile + favorite movie | Yes |
| POST | `/api/onboarding` | Submit favorite movie (first-time only) | Yes |
| GET | `/api/fact` | Returns a fun fact (cached or newly generated) | Yes |

---

## Fact Generation Logic (Variant A)

All logic lives in a single service function called by `GET /api/fact`.

```
GET /api/fact (userId from session)
  │
  ├─ 1. Fetch User → Movie. If no movie → 400.
  │
  ├─ 2. Query most recent Fact for this movieId.
  │      If createdAt > now - 60s → return fact (cache hit).
  │
  ├─ 3. Cache miss. Attempt Redis lock:
  │      SET lock:fact:{userId} 1 NX EX 30
  │      If lock NOT acquired → another request is in progress.
  │        → Poll / wait briefly, then return most recent Fact.
  │
  ├─ 4. Lock acquired. Call OpenAI:
  │      Success → store new Fact, release lock, return fact.
  │      Failure → release lock.
  │        If a previous Fact exists → return it (graceful fallback).
  │        If no Fact exists → return user-friendly error (503).
  │
  └─ 5. Always release lock in a finally block.
```

### Why Redis for the lock (and its limitation)

`SET NX EX` is an atomic check-and-set — exactly what's needed to prevent two concurrent requests both passing the 60s check and both calling OpenAI. The 30-second TTL ensures the lock self-releases if the server crashes mid-generation.

**Documented limitation:** This lock is per-process. If the application runs across multiple Node/Bun processes (e.g., a multi-instance deployment), this lock correctly coordinates across them because Redis is shared infrastructure. However, if Redis itself is unavailable, lock acquisition will fail — the fallback is to proceed without the lock (degraded but functional).

---

## Testing Strategy

Uses Bun's built-in test runner (`bun test`). Tests live in `__tests__/` alongside the source.

### What is tested

| Test | Approach |
|---|---|
| Cache hit (fact < 60s old) | Mock Prisma `fact.findFirst` to return a recent row; assert OpenAI is not called |
| Cache miss (fact ≥ 60s old) | Mock Prisma to return a stale row; assert OpenAI is called and new Fact is stored |
| No prior fact | Mock Prisma to return null; assert OpenAI is called |
| OpenAI failure + existing fact | Mock OpenAI to throw; assert cached fact is returned |
| OpenAI failure + no fact | Mock OpenAI to throw; assert 503 error response |
| Authorization | Call `/api/fact` with userId A's session but assert user B's facts are never returned |

### Mocking approach

Prisma client is mocked via `bun:mock` module mocking so no real DB connection is needed. The Redis client is similarly mocked. OpenAI calls are mocked at the client level.

---

## Project Structure

All code lives under `movie-memory/`.

```
movie-memory/
├── app/
│   ├── layout.tsx                          ← Root layout, TailwindCSS globals
│   ├── globals.css
│   ├── page.tsx                            ← Landing page — unauthenticated entry point
│   │
│   ├── onboarding/
│   │   └── page.tsx                        ← Onboarding form (first-time users only)
│   │
│   ├── dashboard/
│   │   └── page.tsx                        ← Main authenticated view
│   │
│   └── api/
│       ├── auth/
│       │   └── [...nextauth]/
│       │       └── route.ts                ← NextAuth handler (OAuth callbacks, signout)
│       ├── me/
│       │   └── route.ts                    ← GET /api/me
│       ├── onboarding/
│       │   └── route.ts                    ← POST /api/onboarding
│       └── fact/
│           └── route.ts                    ← GET /api/fact
│
├── components/
│   ├── SignInButton.tsx                     ← Client component, triggers Google OAuth
│   ├── LogoutButton.tsx                     ← Client component, calls NextAuth signOut
│   ├── UserCard.tsx                         ← Displays name, email, photo (handles nulls)
│   ├── MovieDisplay.tsx                     ← Displays favorite movie title
│   └── FactDisplay.tsx                      ← Displays fact with loading + error states
│
├── lib/
│   ├── auth.ts                              ← NextAuth config: Google provider, Prisma adapter, callbacks
│   ├── prisma.ts                            ← Prisma client singleton (one instance across hot reloads)
│   ├── redis.ts                             ← Redis client singleton
│   └── fact-service.ts                      ← Core Variant A logic: cache check, lock, OpenAI, fallback
│
├── prisma/
│   └── schema.prisma                        ← User, Movie, Fact + NextAuth required models
│
├── __tests__/
│   ├── fact-service.test.ts                 ← Cache window + failure handling tests
│   └── authorization.test.ts               ← Cross-user data isolation tests
│
├── .env.local                               ← Secrets — never committed
├── .env.example                             ← Committed with blank values
├── package.json
├── tsconfig.json
└── bun.lock
```

---

## Requirements Implementation Map

How each requirement from `requirements.md` is satisfied in code.

### Authentication

**REQ-001** — `app/page.tsx` is a public server component. It renders `<SignInButton />` when no session is present. No auth guard is applied to this route.

**REQ-002** — In the NextAuth `signIn` callback (`lib/auth.ts`), after successful Google sign-in, the callback checks `user.onboardingComplete`. If `false`, it sets the redirect URL to `/onboarding`.

**REQ-003** — Same `signIn` callback: if `onboardingComplete` is `true`, redirect goes to `/dashboard`.

**REQ-004** — `app/dashboard/page.tsx` is a server component that calls `auth()` at the top. If no session is returned, it calls `redirect('/')` before rendering anything.

**REQ-005** — The NextAuth Prisma adapter automatically writes `name`, `email`, and `image` from the Google profile to the `User` row on every sign-in (upsert behaviour).

**REQ-006** — `components/UserCard.tsx` renders a fallback avatar (initials or a generic icon) when `session.user.image` is null, and falls back to `"Anonymous"` when `session.user.name` is null. No conditional crash paths.

---

### Onboarding

**REQ-007** — `app/onboarding/page.tsx` is a server component that also checks `auth()`. If `onboardingComplete` is already `true`, it redirects to `/dashboard`. Otherwise it renders the movie title form.

**REQ-008** — `app/api/onboarding/route.ts` reads the raw body, trims whitespace, and validates length (min 1, max 200 characters) before touching the database. If validation fails, returns `400` with a descriptive message.

**REQ-009** — On valid input, the route handler calls `prisma.movie.create({ data: { title, userId: session.user.id } })`. The `Movie.userId` unique constraint at the DB level ensures no duplicate movies per user.

**REQ-010** — After creating the `Movie` record, the handler sets `prisma.user.update({ data: { onboardingComplete: true } })`. All subsequent sign-ins will route directly to `/dashboard`.

---

### Dashboard

**REQ-011** — `app/dashboard/page.tsx` fetches the session server-side and passes `session.user` to `<UserCard />`, which renders name, email, and photo.

**REQ-012** — The dashboard page also queries `prisma.movie.findUnique({ where: { userId } })` and passes the result to `<MovieDisplay />`.

**REQ-013** — `<LogoutButton />` is a client component that calls NextAuth's `signOut({ callbackUrl: '/' })` on click, ending the session and returning to the landing page.

**REQ-014** — The dashboard page renders `<FactDisplay />`, which fetches `GET /api/fact` client-side on mount and shows a loading skeleton, the fact content, or an error message depending on the response.

---

### Fact Generation — Base

**REQ-015** — `lib/fact-service.ts` calls the OpenAI API with a prompt that includes the movie title. The prompt asks for a single short fun fact.

**REQ-016** — After a successful OpenAI response, `fact-service.ts` calls `prisma.fact.create({ data: { content, movieId } })` before returning the result.

---

### Fact Generation — Variant A: Caching

**REQ-017** — At the start of `fact-service.ts`, before any lock or OpenAI call, the function queries:
```ts
prisma.fact.findFirst({
  where: {
    movieId,
    createdAt: { gte: new Date(Date.now() - 60_000) }
  },
  orderBy: { createdAt: 'desc' }
})
```
If a row is returned, it is returned immediately with `source: 'cache'`.

**REQ-018** — If the query returns nothing, the function proceeds past the cache check to the Redis lock and OpenAI generation path.

---

### Fact Generation — Variant A: Concurrency Protection

**REQ-019** — After a cache miss, `fact-service.ts` attempts:
```ts
redis.set(`lock:fact:${userId}`, '1', 'NX', 'EX', 30)
```
If `NX` returns null (lock already held), a brief poll loop re-queries the DB for a freshly stored fact before returning. Only the request that acquired the lock calls OpenAI.

**REQ-020** — Documented in the "Why Redis for the lock" section above. The limitation (Redis unavailability) is also documented there: the fallback is to proceed without the lock.

---

### Fact Generation — Variant A: Failure Handling

**REQ-021** — The OpenAI call is wrapped in a `try/catch` inside `fact-service.ts`. On any error, the function queries for the most recent fact for this movie (no time constraint) and returns it with `source: 'fallback'`.

**REQ-022** — If the catch block runs and `prisma.fact.findFirst` (no time constraint) also returns null, the function throws a structured error that `app/api/fact/route.ts` catches and converts to a `503` response with the message `"Unable to generate a fact right now. Please try again later."` The raw OpenAI error is only logged server-side.

---

### Authorization & Security

**REQ-023** — Every route handler reads the user ID exclusively from the session (`auth()`), never from the request body or query params. All Prisma queries are scoped with `where: { userId: session.user.id }`. There is no way for a caller to supply a different user's ID.

**REQ-024** — All environment variables are accessed only in `lib/` files and route handlers (server-side). No `NEXT_PUBLIC_` prefix is used for secrets. Client components receive only the data they need, passed as props from server components.

---

### Testing — Variant A

**REQ-025** — `__tests__/fact-service.test.ts` covers:
- Cache hit: Prisma mock returns a fact with `createdAt = now - 30s`; asserts OpenAI mock is not called.
- Cache miss: Prisma mock returns a fact with `createdAt = now - 90s`; asserts OpenAI mock is called and `prisma.fact.create` is called.
- OpenAI failure + existing fact: OpenAI mock throws; asserts fallback fact is returned.
- OpenAI failure + no fact: OpenAI mock throws and Prisma returns null; asserts 503 error is thrown.

**REQ-026** — `__tests__/authorization.test.ts` constructs a session for user A and verifies that all Prisma queries in `fact-service.ts` are called with `userId = A`, never with user B's ID, regardless of what is passed in the request context.

---

## Environment Variables

```
DATABASE_URL=
REDIS_URL=
AUTH_SECRET=
AUTH_GOOGLE_ID=
AUTH_GOOGLE_SECRET=
OPENAI_API_KEY=
```

`AUTH_SECRET`, `AUTH_GOOGLE_ID`, and `AUTH_GOOGLE_SECRET` follow the NextAuth v5 convention. None of these are ever imported in client components — all AI and auth calls are server-side only.
