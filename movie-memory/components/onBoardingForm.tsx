"use client";

import { useState } from "react";
import { saveMovie } from "@/app/onboarding/action";
import { movieSchema } from "@/lib/validation";
import { useRouter } from "next/navigation";

export default function OnboardingForm() {
  const [movie, setMovie] = useState("");
  const [status, setStatus] = useState<{
    message: string;
    isError: boolean;
  } | null>(null);
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    const validationResult = movieSchema.safeParse({ title: movie });
    if (!validationResult.success) {
      setStatus({
        message: validationResult.error.issues[0].message,
        isError: true,
      });
      return;
    }

    const result = await saveMovie(movie);
    if (result.success) {
      setStatus({ message: "Movie saved successfully", isError: false });
      router.push("/dashboard");
    } else {
      setStatus({
        message: result.error ?? "Something went wrong",
        isError: true,
      });
    }
  };

  return (
    <form
      className="flex flex-col items-center justify-center gap-10"
      onSubmit={handleSubmit}
    >
      <h2 className="text-white text-2xl font-bold whitespace-nowrap">
        What&apos;s your favourite movie?
      </h2>
      <label className="w-full max-w-md">
        <input
          type="text"
          value={movie}
          onChange={(e) => {
            setMovie(e.target.value);
            setStatus(null);
          }}
          placeholder="Enter your favourite movie here"
          className="w-full px-8 py-2 rounded-full text-white border-1"
        />
      </label>
      <p
        className={`text-sm transition-all ${status ? "opacity-100" : "opacity-0"} ${
          status?.isError ? "text-red-400 font-semibold" : "text-green-400 font-semibold"
        }`}
      >
        {status?.message || "placeholder"}
      </p>
      <button
        type="submit"
        className="bg-white text-black flex items-center gap-2 font-bold px-4 py-2 rounded-full"
      >
        Submit
      </button>
    </form>
  );
}
