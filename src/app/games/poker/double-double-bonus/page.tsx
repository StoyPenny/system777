"use client";
import VideoPokerGame from "@/components/VideoPokerGame";
import { DOUBLE_DOUBLE_BONUS } from "@/lib/videoPoker";

export default function DoubleDoubleBonusPage() {
  return (
    <VideoPokerGame
      variant={DOUBLE_DOUBLE_BONUS}
      theme={{
        bg: "bg-indigo-950",
        border: "border-indigo-500",
        accent: "text-indigo-300",
        rowHit: "bg-indigo-600 text-white",
        button: "bg-gradient-to-r from-indigo-600 to-blue-700 hover:from-indigo-500 hover:to-blue-600 border-indigo-900",
      }}
    />
  );
}
