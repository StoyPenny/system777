/**
 * POKER VARIANT REGISTRY
 *
 * To add a new poker variant:
 *   1. Add an entry here.
 *   2. Create src/app/games/poker/<id>/page.tsx with the game logic.
 * The picker page reads this array — nothing else needs to change.
 */

export interface PokerVariantConfig {
  id: string;
  /** App-router path for the game */
  path: string;
  name: string;
  tagline: string;
  previewEmoji: string;
  bgColor: string;
  accentColor: string;
  borderColor: string;
}

export const POKER_VARIANTS: PokerVariantConfig[] = [
  {
    id: "video-poker",
    path: "/games/poker/video-poker",
    name: "Video Poker",
    tagline: "Jacks or Better — 9/6 full pay",
    previewEmoji: "🃏",
    bgColor: "bg-green-950",
    accentColor: "text-green-400",
    borderColor: "border-green-600",
  },
  {
    id: "three-card",
    path: "/games/poker/three-card",
    name: "3-Card Poker",
    tagline: "Beat the dealer — Mini Royal pays 5×",
    previewEmoji: "♣",
    bgColor: "bg-teal-950",
    accentColor: "text-teal-400",
    borderColor: "border-teal-600",
  },
  {
    id: "deuces-wild",
    path: "/games/poker/deuces-wild",
    name: "Deuces Wild",
    tagline: "Every 2 is wild — Four Deuces pays 200×",
    previewEmoji: "🂲",
    bgColor: "bg-purple-950",
    accentColor: "text-purple-300",
    borderColor: "border-purple-600",
  },
  {
    id: "caribbean-stud",
    path: "/games/poker/caribbean-stud",
    name: "Caribbean Stud",
    tagline: "5-card stud vs the dealer — Royal pays 100:1",
    previewEmoji: "🏝️",
    bgColor: "bg-sky-950",
    accentColor: "text-sky-300",
    borderColor: "border-sky-600",
  },
  {
    id: "casino-holdem",
    path: "/games/poker/casino-holdem",
    name: "Casino Hold'em",
    tagline: "Texas Hold'em heads-up against the house",
    previewEmoji: "♠",
    bgColor: "bg-red-950",
    accentColor: "text-red-300",
    borderColor: "border-red-700",
  },
  {
    id: "let-it-ride",
    path: "/games/poker/let-it-ride",
    name: "Let It Ride",
    tagline: "Three bets — pull two back or let them ride",
    previewEmoji: "💵",
    bgColor: "bg-amber-950",
    accentColor: "text-amber-300",
    borderColor: "border-amber-600",
  },
  {
    id: "pai-gow",
    path: "/games/poker/pai-gow",
    name: "Pai Gow Poker",
    tagline: "Split 7 cards into High & Low — Joker wild, no commission",
    previewEmoji: "🀄",
    bgColor: "bg-emerald-950",
    accentColor: "text-emerald-300",
    borderColor: "border-emerald-500",
  },
  {
    id: "joker-poker",
    path: "/games/poker/joker-poker",
    name: "Joker Poker",
    tagline: "53-card video poker — Kings or Better, 5-of-a-Kind pays 200×",
    previewEmoji: "🎭",
    bgColor: "bg-fuchsia-950",
    accentColor: "text-fuchsia-300",
    borderColor: "border-fuchsia-600",
  },
  {
    id: "double-double-bonus",
    path: "/games/poker/double-double-bonus",
    name: "Double Double Bonus",
    tagline: "9/6 video poker — Four Aces + 2/3/4 kicker pays 400×",
    previewEmoji: "💎",
    bgColor: "bg-indigo-950",
    accentColor: "text-indigo-300",
    borderColor: "border-indigo-500",
  },
  {
    id: "mississippi-stud",
    path: "/games/poker/mississippi-stud",
    name: "Mississippi Stud",
    tagline: "3 betting streets — Royal Flush pays 500:1 on all bets",
    previewEmoji: "🚢",
    bgColor: "bg-orange-950",
    accentColor: "text-orange-300",
    borderColor: "border-orange-600",
  },
  {
    id: "four-card",
    path: "/games/poker/four-card",
    name: "Four Card Poker",
    tagline: "Best 4 of 5 vs dealer's 6 — Play up to 3×, ties win",
    previewEmoji: "♦",
    bgColor: "bg-blue-950",
    accentColor: "text-blue-300",
    borderColor: "border-blue-500",
  },
];
