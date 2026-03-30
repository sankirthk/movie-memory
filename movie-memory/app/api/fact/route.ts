import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getOrGenerateFact } from "@/lib/fact-service";
import { User } from "@/lib/generated/prisma/client";
import { logger } from "@/lib/logger";

export async function GET() {
  logger.info("GET /api/fact started");
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    logger.warn("GET /api/fact unauthorized");
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const user = session.user as User;
  logger.info("GET /api/fact authenticated", { userId: user.id });
  return getOrGenerateFact(user);
}
