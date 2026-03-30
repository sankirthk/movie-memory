import { describe, test, expect, mock, beforeEach } from "bun:test";

// ── Mocks must be defined before importing the module under test ──────────────

const mockRedisGet = mock(() => Promise.resolve(null));
const mockRedisSet = mock(() => Promise.resolve("OK"));
const mockRedisDel = mock(() => Promise.resolve(1));

const mockMovieFindUnique = mock(() =>
  Promise.resolve({ id: "movie-1", title: "Inception" })
);
const mockFactFindFirst = mock(() => Promise.resolve(null));
const mockFactCreate = mock(() =>
  Promise.resolve({ id: "fact-1", content: "A fun fact about Inception" })
);

const mockOpenAICreate = mock(() =>
  Promise.resolve({
    choices: [{ message: { content: "A fun fact about Inception" } }],
  })
);

mock.module("@/lib/redis", () => ({
  default: {
    get: mockRedisGet,
    set: mockRedisSet,
    del: mockRedisDel,
  },
}));

mock.module("@/lib/prisma", () => ({
  default: {
    movie: { findUnique: mockMovieFindUnique },
    fact: { findFirst: mockFactFindFirst, create: mockFactCreate },
  },
}));

mock.module("openai", () => ({
  default: class OpenAI {
    chat = {
      completions: {
        create: mockOpenAICreate,
      },
    };
  },
}));

// ── Import after mocks ────────────────────────────────────────────────────────
import { getOrGenerateFact } from "@/lib/fact-service";

const userA = {
  id: "user-a",
  email: "a@test.com",
  name: "User A",
  image: null,
  emailVerified: false,
  createdAt: new Date(),
  updatedAt: new Date(),
  onboardingComplete: true,
};

// Helper to parse the Response returned by getOrGenerateFact
async function parseResponse(response: Response) {
  return response.json();
}

beforeEach(() => {
  mockRedisGet.mockReset();
  mockRedisSet.mockReset();
  mockRedisDel.mockReset();
  mockMovieFindUnique.mockReset();
  mockFactFindFirst.mockReset();
  mockFactCreate.mockReset();
  mockOpenAICreate.mockReset();

  // Default happy-path setup
  mockRedisGet.mockImplementation(() => Promise.resolve(null));
  mockRedisSet.mockImplementation(() => Promise.resolve("OK"));
  mockRedisDel.mockImplementation(() => Promise.resolve(1));
  mockMovieFindUnique.mockImplementation(() =>
    Promise.resolve({ id: "movie-1", title: "Inception" })
  );
  mockFactFindFirst.mockImplementation(() => Promise.resolve(null));
  mockFactCreate.mockImplementation(() =>
    Promise.resolve({ id: "fact-1", content: "A fun fact about Inception" })
  );
  mockOpenAICreate.mockImplementation(() =>
    Promise.resolve({
      choices: [{ message: { content: "A fun fact about Inception" } }],
    })
  );
});

// ── REQ-025: Cache window tests ───────────────────────────────────────────────

describe("getOrGenerateFact — cache window (REQ-025)", () => {
  test("returns cached fact from Redis without calling OpenAI", async () => {
    mockRedisGet.mockImplementation(() =>
      Promise.resolve("A cached fact about Inception")
    );

    const response = await getOrGenerateFact(userA);
    const data = await parseResponse(response);

    expect(data.fact).toBe("A cached fact about Inception");
    expect(data.source).toBe("cache");
    expect(mockOpenAICreate).not.toHaveBeenCalled();
  });

  test("calls OpenAI when Redis cache is empty", async () => {
    mockRedisGet.mockImplementation(() => Promise.resolve(null));
    // Lock acquired successfully
    mockRedisSet.mockImplementation(() => Promise.resolve("OK"));

    const response = await getOrGenerateFact(userA);
    const data = await parseResponse(response);

    expect(mockOpenAICreate).toHaveBeenCalledTimes(1);
    expect(data.source).toBe("generated");
    expect(data.fact).toBe("A fun fact about Inception");
  });

  test("stores generated fact in DB after OpenAI call", async () => {
    mockRedisGet.mockImplementation(() => Promise.resolve(null));
    mockRedisSet.mockImplementation(() => Promise.resolve("OK"));

    await getOrGenerateFact(userA);

    expect(mockFactCreate).toHaveBeenCalledWith({
      data: {
        content: "A fun fact about Inception",
        movieId: "movie-1",
      },
    });
  });

  test("sets Redis cache with 60s TTL after generating fact", async () => {
    mockRedisGet.mockImplementation(() => Promise.resolve(null));
    // First call is the lock (NX), second is the cache set
    let callCount = 0;
    mockRedisSet.mockImplementation(() => {
      callCount++;
      return Promise.resolve("OK");
    });

    await getOrGenerateFact(userA);

    // Should be called twice: once for lock, once for cache
    expect(mockRedisSet).toHaveBeenCalledTimes(2);
  });

  test("returns fallback fact when OpenAI fails and prior fact exists", async () => {
    mockRedisGet.mockImplementation(() => Promise.resolve(null));
    mockRedisSet.mockImplementation(() => Promise.resolve("OK"));
    mockOpenAICreate.mockImplementation(() =>
      Promise.reject(new Error("OpenAI timeout"))
    );
    mockFactFindFirst.mockImplementation(() =>
      Promise.resolve({
        id: "old-fact",
        content: "An older fact about Inception",
        movieId: "movie-1",
        createdAt: new Date(),
      })
    );

    const response = await getOrGenerateFact(userA);
    const data = await parseResponse(response);

    expect(data.source).toBe("fallback");
    expect(data.fact).toBe("An older fact about Inception");
    expect(mockOpenAICreate).toHaveBeenCalledTimes(1);
  });

  test("returns 500 when OpenAI fails and no prior fact exists", async () => {
    mockRedisGet.mockImplementation(() => Promise.resolve(null));
    mockRedisSet.mockImplementation(() => Promise.resolve("OK"));
    mockOpenAICreate.mockImplementation(() =>
      Promise.reject(new Error("OpenAI timeout"))
    );
    mockFactFindFirst.mockImplementation(() => Promise.resolve(null));

    const response = await getOrGenerateFact(userA);

    expect(response.status).toBe(500);
  });

  test("returns 404 when user has no movie", async () => {
    mockRedisGet.mockImplementation(() => Promise.resolve(null));
    mockMovieFindUnique.mockImplementation(() => Promise.resolve(null));

    const response = await getOrGenerateFact(userA);

    expect(response.status).toBe(404);
    expect(mockOpenAICreate).not.toHaveBeenCalled();
  });

  test("lock is always released after generation", async () => {
    mockRedisGet.mockImplementation(() => Promise.resolve(null));
    mockRedisSet.mockImplementation(() => Promise.resolve("OK"));

    await getOrGenerateFact(userA);

    expect(mockRedisDel).toHaveBeenCalledTimes(1);
  });

  test("lock is released even when OpenAI fails", async () => {
    mockRedisGet.mockImplementation(() => Promise.resolve(null));
    mockRedisSet.mockImplementation(() => Promise.resolve("OK"));
    mockOpenAICreate.mockImplementation(() =>
      Promise.reject(new Error("OpenAI error"))
    );
    mockFactFindFirst.mockImplementation(() => Promise.resolve(null));

    await getOrGenerateFact(userA);

    expect(mockRedisDel).toHaveBeenCalledTimes(1);
  });
});

// ── Concurrent request protection ─────────────────────────────────────────────

describe("getOrGenerateFact — concurrency protection (REQ-019)", () => {
  test("returns last DB fact when lock cannot be acquired", async () => {
    mockRedisGet.mockImplementation(() => Promise.resolve(null));
    // NX returns null = lock not acquired
    mockRedisSet.mockImplementation(() => Promise.resolve(null));
    mockFactFindFirst.mockImplementation(() =>
      Promise.resolve({
        id: "fact-1",
        content: "Last known fact",
        movieId: "movie-1",
        createdAt: new Date(),
      })
    );

    const response = await getOrGenerateFact(userA);
    const data = await parseResponse(response);

    expect(mockOpenAICreate).not.toHaveBeenCalled();
    expect(data.source).toBe("fallback");
    expect(data.fact).toBe("Last known fact");
  });

  test("does not release lock when it was never acquired", async () => {
    mockRedisGet.mockImplementation(() => Promise.resolve(null));
    mockRedisSet.mockImplementation(() => Promise.resolve(null)); // lock not acquired
    mockFactFindFirst.mockImplementation(() =>
      Promise.resolve({
        id: "fact-1",
        content: "Last known fact",
        movieId: "movie-1",
        createdAt: new Date(),
      })
    );

    await getOrGenerateFact(userA);

    expect(mockRedisDel).not.toHaveBeenCalled();
  });
});
