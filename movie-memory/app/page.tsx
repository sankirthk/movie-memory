import GridMotionWrapper from "@/components/GridMotionWrapper";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { moviePoster } from "@/components/landing-items";
import SignInButton from "@/components/signInButton";
import { User } from "@/lib/generated/prisma/client";

export default async function Home() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (session) {
    const user = session.user as User
    if (user.onboardingComplete) {
      redirect("/dashboard");
    } else {
      redirect("/onboarding");
    }
  }
  return (
    <div className="relative w-full h-screen">
      <GridMotionWrapper items={moviePoster} gradientColor="#5227FF" />

      {/* overlay */}
      <div className="absolute inset-0 flex flex-col items-center justify-center z-10 bg-black/20 font-mono">
        <div className="flex flex-col items-center justify-center backdrop-blur-sm rounded-2xl p-5">
          {/* title */}
          <h1 className="text-8xl font-bold text-white text-shadow-lg mb-2">Movie Memory</h1>
          {/* subtitle */}
          <p className="text-white text-3xl mb-10">Your personal movie memory</p>
          {/* sign in button */}
          <SignInButton />
        </div>
      </div>
    </div>
  );
}
