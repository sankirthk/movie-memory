import GridMotionWrapper from "@/components/GridMotionWrapper";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { moviePoster } from "@/components/landing-items";
import { User } from "@/lib/generated/prisma/client";
import OnboardingForm from "@/components/onBoardingForm";
import prisma from "@/lib/prisma";
import { logger } from "@/lib/logger";

export default async function OnBoarding() {
  logger.info("Onboarding page requested");
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) {
    logger.warn("Onboarding page redirecting unauthenticated user");
    redirect("/");
  }

  const user = session.user as User;
  logger.info("Onboarding page authenticated", { userId: user.id });
  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { onboardingComplete: true },
  });

  if (dbUser?.onboardingComplete) {
    logger.info("Onboarding page redirecting completed user", { userId: user.id });
    redirect("/dashboard");
  }

  return (
    <div className="relative w-full h-screen">
      <GridMotionWrapper items={moviePoster} gradientColor="#5227FF" />

      <div className="absolute inset-0 flex flex-col items-center justify-center z-10 bg-black/20 font-mono">
        <div className="flex flex-col items-center justify-center backdrop-blur-sm rounded-2xl p-5 w-full max-w-md mx-auto">
          {/* OnBoarding Form */}
          <OnboardingForm />
        </div>
      </div>
    </div>
  );
}
