"use client";
import dynamic from "next/dynamic";

const GridMotion = dynamic(() => import("@/components/GridMotion"), {
  ssr: false,
});

export default function GridMotionWrapper({
  items,
  gradientColor,
}: {
  items: string[];
  gradientColor: string;
}) {
  return <GridMotion items={items} gradientColor={gradientColor} />;
}
