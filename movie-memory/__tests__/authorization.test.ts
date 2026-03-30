import { describe, test, expect, mock, beforeEach } from "bun:test";

// ── Mocks ─────────────────────────────────────────────────────────────────────

const mockRedisGet = mock(() => Promise.resolve(null));
const mockRedisSet = mock(() => Promise.resolve("OK"));
const mockRedisDel = mock(() => Promise.resolve(1));

const mockMovieFindUnique = mock(() =>
  Promise.resolve({ id: "movie-a", title: "Inception" })
);
const mockFactFindFirst = mock(() => Promise.resolve(null));
const mockFactCreate = mock(() =>
  Promise.resolve({ id: "fact-1", content: "A fun fact" })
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

import { getOrGenerateFact } from "@/lib/fact-service";

// Two distinct users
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

const userB = {
  id: "user-b",
  email: "b@test.com",
  name: "User B",
  image: null,
  emailVerified: false,
  createdAt: new Date(),
  updatedAt: new Date(),
  onboardingComplete: true,
};

beforeEach(() => {
  mockRedisGet.mockReset();
  mockRedisSet.mockReset();
  mockRedisDel.mockReset();
  mockMovieFindUnique.mockReset();
  mockFactFindFirst.mockReset();
  mockFactCreate.mockReset();
  mockOpenAICreate.mockReset();

  mockRedisGet.mockImplementation(() => Promise.resolve(null));
  mockRedisSet.mockImplementation(() => Promise.resolve("OK"));
  mockRedisDel.mockImplementation(() => Promise.resolve(1));
  mockMovieFindUnique.mockImplementation(() =>
    Promise.resolve({ id: "movie-a", title: "Inception" })
  );
  mockFactFindFirst.mockImplementation(() => Promise.resolve(null));
  mockFactCreate.mockImplementation(() =>
    Promise.resolve({ id: "fact-1", content: "A fun fact" })
  );
  mockOpenAICreate.mockImplementation(() =>
    Promise.resolve({
      choices: [{ message: { content: "A fun fact about Inception" } }],
    })
  );
});

// ── REQ-026: Authorization tests ──────────────────────────────────────────────

describe("getOrGenerateFact — authorization (REQ-026)", () => {
  test("movie query is scoped to the requesting user's ID", async () => {
    await getOrGenerateFact(userA);

    expect(mockMovieFindUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "user-a" },
      })
    );
  });

  test("movie query never uses a different user's ID", async () => {
    await getOrGenerateFact(userA);

    const calls = mockMovieFindUnique.mock.calls;
    for (const call of calls) {
      expect(call[0].where.userId).toBe("user-a");
      expect(call[0].where.userId).not.toBe("user-b");
    }
  });

  test("Redis cache key is scoped to the requesting user", async () => {
    mockRedisGet.mockImplementation(() =>
      Promise.resolve("Cached fact for user A")
    );

    await getOrGenerateFact(userA);

    expect(mockRedisGet).toHaveBeenCalledWith("fact:user-a");
    expect(mockRedisGet).not.toHaveBeenCalledWith("fact:user-b");
  });

  test("Redis lock key is scoped to the requesting user", async () => {
    await getOrGenerateFact(userA);

    const setCalls = mockRedisSet.mock.calls;
    const lockCall = setCalls.find((call) =>
      String(call[0]).startsWith("lock:fact:")
    );
    expect(lockCall).toBeDefined();
    expect(lockCall![0]).toBe("lock:fact:user-a");
    expect(lockCall![0]).not.toBe("lock:fact:user-b");
  });

  test("user A and user B get independent cache keys", async () => {
    mockRedisGet.mockImplementation(() => Promise.resolve("Cached fact"));

    await getOrGenerateFact(userA);
    await getOrGenerateFact(userB);

    const getCalls = mockRedisGet.mock.calls.map((c) => c[0]);
    expect(getCalls).toContain("fact:user-a");
    expect(getCalls).toContain("fact:user-b");
  });

  test("fact DB query is scoped to the requesting user's movie", async () => {
    // userA's movie
    mockMovieFindUnique.mockImplementation(() =>
      Promise.resolve({ id: "movie-a", title: "Inception" })
    );
    mockOpenAICreate.mockImplementation(() =>
      Promise.reject(new Error("fail"))
    );
    mockFactFindFirst.mockImplementation(() =>
      Promise.resolve({
        id: "fact-a",
        content: "User A fact",
        movieId: "movie-a",
        createdAt: new Date(),
      })
    );

    await getOrGenerateFact(userA);

    expect(mockFactFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { movieId: "movie-a" },
      })
    );
  });

  test("user B cannot receive user A's facts", async () => {
    // userA gets a generated fact and it gets cached under fact:user-a
    mockRedisGet.mockImplementation((key: string) => {
      if (key === "fact:user-a") return Promise.resolve("User A's fact");
      return Promise.resolve(null);
    });
    mockMovieFindUnique.mockImplementation((args: { where: { userId: string } }) => {
      if (args.where.userId === "user-b")
        return Promise.resolve({ id: "movie-b", title: "The Matrix" });
      return Promise.resolve({ id: "movie-a", title: "Inception" });
    });

    const responseB = await getOrGenerateFact(userB);
    const dataB = await responseB.json();

    // User B should NOT get user A's cached fact
    expect(dataB.fact).not.toBe("User A's fact");
  });
});
