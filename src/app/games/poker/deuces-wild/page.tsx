"use client";
import VideoPokerGame from "@/components/VideoPokerGame";
import { DEUCES_WILD } from "@/lib/videoPoker";

export default function DeucesWildPage() {
  return (
    <VideoPokerGame
      variant={DEUCES_WILD}
      theme={{
        bg: "bg-purple-950",
        border: "border-purple-600",
        accent: "text-purple-300",
        rowHit: "bg-purple-600 text-white",
        button: "bg-gradient-to-r from-purple-600 to-fuchsia-700 hover:from-purple-500 hover:to-fuchsia-600 border-purple-900",
      }}
    />
  );
}
