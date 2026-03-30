import OpenAI from "openai";
import redis from "@/lib/redis";
import prisma from "@/lib/prisma";
import { User } from "@/lib/generated/prisma/client";
import { logger } from "@/lib/logger";

export async function getOrGenerateFact(user: User) {
  logger.info("Fact request started", { userId: user.id });
  const client = new OpenAI();
  const cacheKey = `fact:${user.id}`;
  const cachedFact = await redis.get(cacheKey);
  if (cachedFact) {
    logger.info("Fact cache hit", { userId: user.id, cacheKey });
    return Response.json({ success: true, fact: cachedFact, source: "cache" });
  }

  logger.info("Fact cache miss", { userId: user.id, cacheKey });

  const movie = await prisma.movie.findUnique({
    where: {
      userId: user.id,
    },
    select: {
      title: true,
      id: true,
    },
  });
  if (!movie) {
    logger.warn("Movie lookup failed for fact request", { userId: user.id });
    return Response.json({ error: "Movie not found" }, { status: 404 });
  }

  const prompt = `Generate a fun fact about the movie ${movie.title}. If you can't find the movie make up a fun fact about it.`;
  const lockKey = `lock:fact:${user.id}`;
  const lock = await redis.set(lockKey, "1", "EX", 30, "NX");
  try {
    if (!lock) {
      logger.warn("Fact generation lock already held", {
        userId: user.id,
        movieId: movie.id,
        lockKey,
      });
      const lastFact = await prisma.fact.findFirst({
        where: {
          movieId: movie.id,
        },
        orderBy: {
          createdAt: "desc",
        },
      });
      if (lastFact) {
        logger.info("Returning last fact because lock was held", {
          userId: user.id,
          movieId: movie.id,
        });
        return Response.json({
          success: true,
          fact: lastFact.content,
          source: "fallback",
        });
      }
      return Response.json(
        { error: "Failed to generate fact" },
        { status: 500 },
      );
    }

    // The Redis lock prevents duplicate OpenAI calls for the same user.
    logger.info("Fact generation lock acquired", {
      userId: user.id,
      movieId: movie.id,
      lockKey,
    });

    logger.info("Calling OpenAI for fact generation", {
      userId: user.id,
      movieId: movie.id,
      movieTitle: movie.title,
    });
    const completion = await client.chat.completions.create({
      messages: [{ role: "user", content: prompt }],
      model: "gpt-4o",
    });
    const fact = completion.choices[0].message.content;
    if (!fact) {
      logger.error("OpenAI returned an empty fact", {
        userId: user.id,
        movieId: movie.id,
      });
      return Response.json({ error: "No fact generated" }, { status: 500 });
    }

    await redis.set(cacheKey, fact, "EX", 60);
    logger.info("Fact cached in Redis", {
      userId: user.id,
      movieId: movie.id,
      cacheKey,
    });

    await prisma.fact.create({
      data: {
        content: fact,
        movieId: movie.id,
      },
    });
    logger.info("Fact persisted to database", {
      userId: user.id,
      movieId: movie.id,
    });
    return Response.json({ success: true, fact, source: "generated" });
  } catch (error) {
    logger.error("Error generating fact", {
      userId: user.id,
      movieId: movie.id,
      error,
    });
    const lastFact = await prisma.fact.findFirst({
      where: {
        movieId: movie.id,
      },
      orderBy: {
        createdAt: "desc",
      },
    });
    if (lastFact) {
      logger.warn("Returning fallback fact after generation error", {
        userId: user.id,
        movieId: movie.id,
      });
      return Response.json({
        success: true,
        fact: lastFact.content,
        source: "fallback",
      });
    }
    return Response.json({ error: "Failed to generate fact" }, { status: 500 });
  } finally {
    if (lock) {
      await redis.del(lockKey);
      logger.info("Fact generation lock released", {
        userId: user.id,
        movieId: movie.id,
        lockKey,
      });
    }
  }
}
