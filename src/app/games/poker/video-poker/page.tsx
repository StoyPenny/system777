"use client";
import VideoPokerGame from "@/components/VideoPokerGame";
import { JACKS_OR_BETTER } from "@/lib/videoPoker";

export default function VideoPokerPage() {
  return (
    <VideoPokerGame
      variant={JACKS_OR_BETTER}
      theme={{
        bg: "bg-green-950",
        border: "border-green-600",
        accent: "text-green-400",
        rowHit: "bg-green-600 text-white",
        button: "bg-gradient-to-r from-green-600 to-emerald-700 hover:from-green-500 hover:to-emerald-600 border-green-900",
      }}
    />
  );
}
