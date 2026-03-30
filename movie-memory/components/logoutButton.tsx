"use client";

import { signOut } from "@/lib/auth-client";
import { useRouter } from "next/navigation";

export default function LogoutButton() {
  const router = useRouter();
  return (
    <button
      onClick={async () =>
        await signOut({
          fetchOptions: {
            onSuccess: () => {
              router.push("/");
            },
          },
        })
      }
      className="w-1/2 bg-white text-black font-medium rounded-md px-4 py-2 hover:bg-gray-200"
    >
      Sign Out
    </button>
  );
}
