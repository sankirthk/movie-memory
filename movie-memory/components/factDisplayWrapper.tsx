"use client";
import dynamic from "next/dynamic";

const FactDisplay = dynamic(() => import("@/components/factDisplay"), {
  ssr: false,
  loading: () => <p className="text-white/60 text-sm">Loading fact...</p>,
});

export default function FactDisplayWrapper() {
  return <FactDisplay />;
}
