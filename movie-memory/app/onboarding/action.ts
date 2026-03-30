"use server";

import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { User } from "@/lib/generated/prisma/client";
import prisma from "@/lib/prisma";
import { movieSchema } from "@/lib/validation";
import { logger } from "@/lib/logger";

export async function saveMovie(movieName: string) {
  logger.info("Onboarding save started");
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) {
    logger.warn("Onboarding save rejected because session was missing");
    return { success: false };
  }

  const validationResult = movieSchema.safeParse({ title: movieName });
  if (!validationResult.success) {
    logger.warn("Onboarding save validation failed", {
      issues: validationResult.error.issues,
    });
    return { success: false, error: validationResult.error.issues[0].message };
  }
  const user = session.user as User;
  logger.info("Onboarding save validated", {
    userId: user.id,
    title: validationResult.data.title,
  });

  await prisma.user.update({
    where: {
      id: user.id,
    },
    data: {
      onboardingComplete: true,
      movie: {
        upsert: {
          create: { title: validationResult.data.title },
          update: { title: validationResult.data.title },
        },
      },
    },
  });

  logger.info("Onboarding save completed", { userId: user.id });

  return { success: true };
}
