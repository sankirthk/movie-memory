import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";
import { logger } from "./logger";

const connectionString = process.env.DATABASE_URL!;

// Module-level singleton. Safe for serverless/edge route handlers.
// For long-lived servers, prefer per-request instantiation per Prisma 7 docs.

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

logger.info("Prisma client initialized");

export default prisma;
