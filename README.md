# Movie Memory

A full-stack web application where users sign in with Google, record their favourite movie, and receive AI-generated fun facts about it — with smart backend caching and concurrency protection.

---

## Variant Chosen

**Variant A — Backend-Focused (Caching + Correctness)**

Both variants were similarly scoped, but Variant A's idempotency requirement was the more interesting engineering problem. Preventing duplicate AI generation under concurrent requests — without a traditional lock table or queue — was a challenge worth exploring.

---

## Setup Instructions

### Prerequisites

- [Bun](https://bun.sh) — runtime and package manager
- [Docker](https://www.docker.com) — for Postgres and Redis

### Steps

```bash
# 1. Clone the repository
git clone <your-repo-url>
cd movie-memory

# 2. Install dependencies
bun install

# 3. Set up environment variables
cp .env.example .env
# Fill in the values — see Environment Variables section below

# 4. Start Postgres and Redis
docker compose up postgres redis -d

# 5. Run database migrations
bunx prisma migrate deploy

# 6. Generate Prisma client
bunx prisma generate

# 7. Start the development server
bun dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Environment Variables

Create a `.env` file in the project root with the following:

| Variable | Description | Where to get it |
|---|---|---|
| `DATABASE_URL` | Postgres connection string | Set to `postgresql://postgres:postgres@localhost:5432/moviememory` for local Docker |
| `REDIS_URL` | Redis connection string | Set to `redis://localhost:6379` for local Docker |
| `BETTER_AUTH_SECRET` | Random secret for session signing | Run `openssl rand -base64 32` |
| `BETTER_AUTH_URL` | Base URL of the app | `http://localhost:3000` for local dev |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID | [Google Cloud Console](https://console.cloud.google.com) → APIs & Services → Credentials |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret | Same as above |
| `OPENAI_API_KEY` | OpenAI API key | [OpenAI Platform](https://platform.openai.com/api-keys) |
| `NEXT_PUBLIC_APP_URL` | Public base URL (used by auth client) | `http://localhost:3000` for local dev |

### Google OAuth setup

1. Go to Google Cloud Console → APIs & Services → Credentials
2. Create an OAuth 2.0 Client ID (Web application)
3. Add `http://localhost:3000/api/auth/callback/google` as an authorised redirect URI

---

## Database Migration Steps

```bash
# Run all pending migrations
bunx prisma migrate deploy

# (Development only) Create a new migration after schema changes
bunx prisma migrate dev --name <migration-name>

# Inspect the database in a browser UI
bunx prisma studio
```

---

## Architecture Overview

### Stack

| Layer | Technology |
|---|---|
| Runtime | Bun |
| Framework | Next.js 16 (App Router) |
| Auth | Better Auth + Google OAuth |
| ORM | Prisma 7 |
| Database | PostgreSQL 17 |
| Cache / Lock | Redis (ioredis) |
| AI | OpenAI API (gpt-4o) |
| Styling | TailwindCSS |
| Testing | Bun test runner |

### Data Model

```
User (1) ──── (1) Movie (1) ──── (many) Fact
```

`Movie` is a per-user record, not a global entity. Two users who both love Inception have two separate `Movie` rows with the same title string. This is intentional — facts are user-scoped and the cache window is keyed per user, so sharing a `Movie` row would mix facts across users.

### Auth Flow

Better Auth handles Google OAuth. After sign-in:
- First-time users (no `Movie` record) → `/onboarding`
- Returning users → `/dashboard`

All pages perform server-side session checks via `auth.api.getSession()`. There is no middleware — auth is enforced at each page boundary.

### Fact Generation (Variant A)

All logic lives in `lib/fact-service.ts`:

```
1. Check Redis cache (key: fact:{userId}, TTL: 60s)
   → HIT: return cached fact (source: "cache")

2. Acquire Redis lock (key: lock:fact:{userId}, TTL: 30s, NX)
   → FAILED: another request is generating
     → return most recent DB fact (source: "fallback")

3. Call OpenAI gpt-4o with movie title as context
   → SUCCESS: store Fact in DB, set Redis cache, release lock
   → FAILURE: release lock
     → return most recent DB fact if exists (source: "fallback")
     → otherwise return 503

4. Always release lock in finally block
```

The Redis lock prevents duplicate OpenAI calls when multiple requests arrive simultaneously (rapid refresh, multiple tabs). The 30s TTL self-releases the lock if the server crashes mid-generation.

### Project Structure

```
movie-memory/
├── app/
│   ├── page.tsx                    ← Landing page
│   ├── onboarding/page.tsx         ← Onboarding flow
│   ├── dashboard/page.tsx          ← Main authenticated view
│   └── api/
│       ├── auth/[...all]/route.ts  ← Better Auth handler
│       ├── me/route.ts             ← GET /api/me
│       ├── onboarding/route.ts     ← POST /api/onboarding
│       └── fact/route.ts           ← GET /api/fact
├── components/                     ← UI components
├── lib/
│   ├── auth.ts                     ← Better Auth config
│   ├── auth-client.ts              ← Client-side auth
│   ├── prisma.ts                   ← Prisma singleton
│   ├── redis.ts                    ← Redis singleton
│   ├── fact-service.ts             ← Variant A core logic
│   └── validation.ts               ← Zod schemas
├── prisma/schema.prisma            ← Database schema
└── __tests__/                      ← Unit tests
```

---

## Key Tradeoffs

- **Redis for caching and the lock** — Redis is single-threaded so `SET NX EX` is atomic by nature, making it a reliable primitive for both the 60-second TTL cache and the distributed lock. A pure Postgres approach would have required advisory locks or a status flag with more complex failure recovery.
- **Per-user Movie record instead of a shared Movie table** — a shared movie entity feels intuitive at first, but it would have broken the user-scoped fact cache and made authorization more complex. Keeping Movie as a personal record simplified every query and the cache key design.
- **No middleware for auth** — Better Auth recommends handling auth at the page and route level rather than in a proxy. Every page calls `auth.api.getSession()` directly. More verbose but more explicit and easier to reason about per request.
- **Module-level Prisma singleton** — Prisma 7 recommends per-request instantiation for long-lived servers, but for this app's scale a module-level singleton is acceptable. The tradeoff is documented in `lib/prisma.ts`.
- **No movie editing** — the onboarding flow sets the movie once. Allowing edits would require cache invalidation (clear the Redis fact cache on movie change), which was out of scope for the time budget.

---

## What I Would Improve With 2 More Hours

- **Rate limiting** — add per-user rate limiting on `GET /api/fact` to prevent abuse of the OpenAI API
- **Movie editing** — allow users to update their favourite movie from the dashboard, with proper cache invalidation when the movie changes
- **Implement Variant B as well** — typed API client layer, inline editing with optimistic UI updates
- **Fact history** — show a list of previously generated facts, not just the most recent one
- **Multiple movies** — let users track more than one favourite movie
- **Movie validation** — validate the title against a movie database (e.g. TMDB) to ensure it's a real film
- **Movie poster** — fetch and display the movie poster image alongside the fact
- **Better UI** — improved loading states, skeleton screens, and error handling across the dashboard

---

## AI Usage

- Used Claude Code as a mentor and code reviewer throughout development
- Claude reviewed each file I wrote against the requirements and architecture docs, flagging issues before I moved on
- Claude wrote the unit tests in `__tests__/` after I completed the implementation
- Claude explained Next.js 16 App Router concepts (server vs client components, route handlers, hydration) as needed
- All code was written by me — Claude suggested, I implemented and made final decisions
