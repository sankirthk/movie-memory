import Redis from "ioredis";
import { logger } from "./logger";

const redisClientSingleton = () => {
  const client = new Redis({
    host: "localhost",
    port: 6379,
    // password: process.env.REDIS_PASSWORD,
  });

  client.on("connect", () => {
    logger.info("Redis client connected");
  });

  client.on("error", (error) => {
    logger.error("Redis client error", { error });
  });

  return client;
};

declare global {
  var redisGlobal: undefined | ReturnType<typeof redisClientSingleton>;
}

const redis = globalThis.redisGlobal ?? redisClientSingleton();

export default redis;

if (process.env.NODE_ENV !== "production") globalThis.redisGlobal = redis;
