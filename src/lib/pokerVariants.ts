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
];
