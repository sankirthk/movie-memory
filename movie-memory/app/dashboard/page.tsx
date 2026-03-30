import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import GridMotionWrapper from "@/components/GridMotionWrapper";
import { moviePoster } from "@/components/landing-items";
import { User } from "@/lib/generated/prisma/client";
import prisma from "@/lib/prisma";
import UserCard from "../../components/userCard";
import MovieDisplay from "../../components/movieDisplay";
import FactDisplay from "../../components/factDisplayWrapper";
import LogoutButton from "../../components/logoutButton";
import { logger } from "@/lib/logger";

export default async function DashboardPage() {
  logger.info("Dashboard page requested");
  const session = await auth.api.getSession({ headers: await headers() });

  if (!session) {
    logger.warn("Dashboard redirecting unauthenticated user");
    redirect("/");
  }

  const user = session.user as User;
  logger.info("Dashboard authenticated", { userId: user.id });
  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { onboardingComplete: true },
  });

  if (!dbUser?.onboardingComplete) {
    logger.warn("Dashboard redirecting user without onboarding", { userId: user.id });
    redirect("/onboarding");
  }

  const movie = await prisma.movie.findUnique({
    where: {
      userId: user.id,
    },
    select: {
      title: true,
    },
  });

  if (!movie) {
    logger.warn("Dashboard redirecting user without movie", { userId: user.id });
    redirect("/onboarding");
  }

  logger.info("Dashboard loaded movie", { userId: user.id, title: movie.title });

  return (
    <div className="relative w-full h-screen">
      <GridMotionWrapper items={moviePoster} gradientColor="#5227FF" />

      <div className="absolute inset-0 flex flex-col items-center justify-center z-10 bg-black/20 font-mono">
        <div className="flex flex-col items-center justify-center backdrop-blur-sm rounded-2xl p-5 w-full max-w-lg mx-auto">
          <UserCard user={user} />
          <MovieDisplay title={movie.title} />
          <FactDisplay />
          <LogoutButton />
        </div>
      </div>
    </div>
  );
}
