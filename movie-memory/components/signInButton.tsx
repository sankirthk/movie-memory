"use client";
import { signIn } from "@/lib/auth-client";
import { FcGoogle } from "react-icons/fc";

export default function SignInButton() {
  return (
    <button
      className="bg-white text-black cursor-pointer flex items-center gap-2 font-bold px-4 py-2 rounded-full"
      onClick={() => signIn.social({ provider: "google" })}
    >
      <FcGoogle size={20} />
      <span>Sign in with Google</span>
    </button>
  );
}
