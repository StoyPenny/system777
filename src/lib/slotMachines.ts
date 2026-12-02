/**
 * SLOT MACHINE REGISTRY
 *
 * To add a new slot machine, append an entry to SLOT_MACHINES.
 * No other files need to change — the picker and game pages read this array.
 */

export interface SlotMachineConfig {
  id: string;
  name: string;
  tagline: string;
  symbols: string[];
  /** Representative emoji shown on the picker card */
  previewEmoji: string;
  bgColor: string;
  accentColor: string;
  borderColor: string;
}

export const SLOT_MACHINES: SlotMachineConfig[] = [
  {
    id: "classic-fruits",
    name: "Classic Fruits",
    tagline: "The original one-armed bandit",
    symbols: ["🍒", "🍋", "🍊", "🍇", "🔔", "💎", "7️⃣"],
    previewEmoji: "🍒",
    bgColor: "bg-red-950",
    accentColor: "text-amber-400",
    borderColor: "border-amber-500",
  },
  {
    id: "cyber-neon",
    name: "Cyber Neon",
    tagline: "Hack the mainframe",
    symbols: ["🤖", "💾", "🌐", "⚡", "🔋", "🚀", "👑"],
    previewEmoji: "⚡",
    bgColor: "bg-slate-950",
    accentColor: "text-cyan-400",
    borderColor: "border-cyan-500",
  },
  {
    id: "pharaohs-gold",
    name: "Pharaohs Gold",
    tagline: "Ancient riches await",
    symbols: ["🏺", "🦂", "🐈", "👁️", "🦅", "👑", "🔱"],
    previewEmoji: "👑",
    bgColor: "bg-amber-950",
    accentColor: "text-yellow-400",
    borderColor: "border-yellow-600",
  },
  {
    id: "cocktail-hour",
    name: "Cocktail Hour",
    tagline: "Last round — bet it all",
    symbols: ["🍺", "🍷", "🍸", "🍹", "🥂", "🍾", "🥃"],
    previewEmoji: "🍹",
    bgColor: "bg-purple-950",
    accentColor: "text-pink-400",
    borderColor: "border-pink-500",
  },
  {
    id: "wild-safari",
    name: "Wild Safari",
    tagline: "Hunt the big five",
    symbols: ["🦁", "🐯", "🦊", "🐘", "🦒", "🦓", "🦏"],
    previewEmoji: "🦁",
    bgColor: "bg-green-950",
    accentColor: "text-lime-400",
    borderColor: "border-lime-600",
  },
];

/**
 * 5-REEL VIDEO SLOT REGISTRY
 *
 * To add a new 5-reel video slot machine, append an entry to VIDEO_SLOT_MACHINES.
 * The unified slot picker (/games/slots) and /games/slots/[id] routes read this array automatically.
 */

export interface VideoSlotSymbol {
  emoji: string;
  name: string;
  tier: "low" | "high";
  /** Line-bet multipliers for [3-of-a-kind, 4-of-a-kind, 5-of-a-kind] */
  pays: [number, number, number];
}

export interface VideoSlotWild {
  emoji: string;
  name: string;
  /** Line-bet multipliers for [3, 4, 5] pure wilds on a payline */
  pays: [number, number, number];
  /** Extra multiplier applied to any regular payline completed with a Wild */
  lineBoost: number;
}

export interface VideoSlotScatter {
  emoji: string;
  name: string;
  /** Total-bet multipliers for [3, 4, 5] scatters anywhere on the 5x3 grid */
  pays: [number, number, number];
  /** Free spins awarded for [3, 4, 5] scatters in base game */
  freeSpins: [number, number, number];
  /** Extra free spins awarded for [3, 4, 5] scatters during Free Spins (retrigger) */
  retriggerSpins: [number, number, number];
  /** Starting bonus multiplier for [3, 4, 5] scatters */
  startMultiplier: [number, number, number];
}

export interface VideoSlotMachineConfig {
  id: string;
  name: string;
  tagline: string;
  previewEmoji: string;
  bgColor: string;
  accentColor: string;
  borderColor: string;
  badgeColor: string;
  wild: VideoSlotWild;
  scatter: VideoSlotScatter;
  /** 8 regular symbols ordered from lowest to highest value (4 low + 4 high) */
  symbols: VideoSlotSymbol[];
  /** Progressive multiplier steps climbed on each winning Free Spin */
  multiplierLadder: number[];
}

export const VIDEO_SLOT_MACHINES: VideoSlotMachineConfig[] = [
  {
    id: "dragons-fortune",
    name: "Dragon's Fortune",
    tagline: "Golden wilds & imperial free spins",
    previewEmoji: "🐉",
    bgColor: "bg-red-950",
    accentColor: "text-amber-400",
    borderColor: "border-amber-500",
    badgeColor: "bg-amber-500/20 text-amber-300 border-amber-500/50",
    wild: {
      emoji: "🐉",
      name: "Dragon Wild",
      pays: [38, 130, 480],
      lineBoost: 2,
    },
    scatter: {
      emoji: "🏮",
      name: "Lucky Lantern",
      pays: [2, 10, 50],
      freeSpins: [8, 12, 18],
      retriggerSpins: [4, 6, 10],
      startMultiplier: [2, 3, 5],
    },
    symbols: [
      { emoji: "🎋", name: "Jade Bamboo",   tier: "low",  pays: [4, 11, 32] },
      { emoji: "🍵", name: "Golden Tea",    tier: "low",  pays: [5, 13, 40] },
      { emoji: "🪭", name: "Silk Fan",      tier: "low",  pays: [5, 15, 50] },
      { emoji: "🧧", name: "Red Envelope",  tier: "low",  pays: [6, 18, 60] },
      { emoji: "🪙", name: "Gold Ingot",    tier: "high", pays: [10, 32, 100] },
      { emoji: "🐢", name: "Jade Turtle",   tier: "high", pays: [13, 42, 130] },
      { emoji: "🦚", name: "Phoenix",       tier: "high", pays: [17, 56, 185] },
      { emoji: "👑", name: "Emperor Crown", tier: "high", pays: [24, 80, 280] },
    ],
    multiplierLadder: [2, 3, 4, 5, 8, 10],
  },
  {
    id: "olympus-thunder",
    name: "Olympus Thunder",
    tagline: "Lightning wilds & rising 12× Zeus multipliers",
    previewEmoji: "⚡",
    bgColor: "bg-indigo-950",
    accentColor: "text-sky-300",
    borderColor: "border-sky-500",
    badgeColor: "bg-sky-500/20 text-sky-300 border-sky-500/50",
    wild: {
      emoji: "⚡",
      name: "Zeus Wild",
      pays: [38, 130, 480],
      lineBoost: 2,
    },
    scatter: {
      emoji: "🏛️",
      name: "Temple Scatter",
      pays: [2, 10, 50],
      freeSpins: [7, 11, 16],
      retriggerSpins: [4, 6, 10],
      startMultiplier: [2, 3, 5],
    },
    symbols: [
      { emoji: "🍇", name: "Ambrosia",      tier: "low",  pays: [4, 11, 32] },
      { emoji: "🏺", name: "Amphora",       tier: "low",  pays: [5, 13, 40] },
      { emoji: "🌿", name: "Laurel Wreath", tier: "low",  pays: [5, 15, 50] },
      { emoji: "🛡️", name: "Aegis Shield",  tier: "low",  pays: [6, 18, 60] },
      { emoji: "🦉", name: "Athena Owl",    tier: "high", pays: [10, 32, 100] },
      { emoji: "🦅", name: "Golden Eagle",  tier: "high", pays: [13, 42, 130] },
      { emoji: "🔱", name: "Trident",       tier: "high", pays: [17, 56, 185] },
      { emoji: "💎", name: "Olympian Gem",  tier: "high", pays: [24, 80, 280] },
    ],
    multiplierLadder: [2, 3, 5, 7, 10, 12],
  },
  {
    id: "neon-heist",
    name: "Neon Heist",
    tagline: "Crack the vault for up to 18 free spins",
    previewEmoji: "🔐",
    bgColor: "bg-slate-950",
    accentColor: "text-fuchsia-400",
    borderColor: "border-fuchsia-500",
    badgeColor: "bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-500/50",
    wild: {
      emoji: "🃏",
      name: "Mastermind Wild",
      pays: [38, 130, 480],
      lineBoost: 2,
    },
    scatter: {
      emoji: "🔐",
      name: "Vault Scatter",
      pays: [2, 10, 50],
      freeSpins: [9, 13, 18],
      retriggerSpins: [4, 6, 10],
      startMultiplier: [1, 2, 4],
    },
    symbols: [
      { emoji: "🔑", name: "Keycard",       tier: "low",  pays: [4, 11, 32] },
      { emoji: "🕶️", name: "Night Shades",  tier: "low",  pays: [5, 13, 40] },
      { emoji: "🎧", name: "Comms Rig",     tier: "low",  pays: [5, 15, 50] },
      { emoji: "📱", name: "Cipher Deck",   tier: "low",  pays: [6, 18, 60] },
      { emoji: "💵", name: "Cash Stack",    tier: "high", pays: [10, 32, 100] },
      { emoji: "⌚", name: "Gold Watch",    tier: "high", pays: [13, 42, 130] },
      { emoji: "💍", name: "Diamond Ring",  tier: "high", pays: [17, 56, 185] },
      { emoji: "💰", name: "Vault Gold",    tier: "high", pays: [24, 80, 280] },
    ],
    multiplierLadder: [1, 2, 3, 4, 5, 8],
  },
];

