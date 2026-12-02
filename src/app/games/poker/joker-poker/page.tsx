"use client";
import VideoPokerGame from "@/components/VideoPokerGame";
import { JOKER_POKER } from "@/lib/videoPoker";

export default function JokerPokerPage() {
  return (
    <VideoPokerGame
      variant={JOKER_POKER}
      theme={{
        bg: "bg-fuchsia-950",
        border: "border-fuchsia-600",
        accent: "text-fuchsia-300",
        rowHit: "bg-fuchsia-600 text-white",
        button: "bg-gradient-to-r from-fuchsia-600 to-pink-700 hover:from-fuchsia-500 hover:to-pink-600 border-fuchsia-900",
      }}
    />
  );
}
