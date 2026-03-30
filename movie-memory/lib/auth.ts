import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import prisma from "./prisma";
import { logger } from "./logger";

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  socialProviders: {
    google: {
      prompt: "select_account",
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
      scope: ["email", "profile"],
      mapProfileToUser: (profile) => {
        return {
          name: profile.name,
          image: profile.picture,
        };
      },
    },
  },
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
});

logger.info("Better Auth configured", {
  hasGoogleClientId: Boolean(process.env.GOOGLE_CLIENT_ID),
  baseURL: process.env.BETTER_AUTH_URL,
});
