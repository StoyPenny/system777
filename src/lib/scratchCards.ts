// Themed scratch-off card definitions, paytables, and generators (~97% RTP each).
// Each card pre-determines its outcome tier on purchase (like a printed casino
// scratch ticket), then builds a matching board with realistic near-miss teases.

export type ScratchThemeId = "lucky7s" | "match3" | "vault";

export interface PaytableRow {
  label: string;
  payout: string;
  highlight?: boolean;
}

export interface ScratchThemeConfig {
  id: ScratchThemeId;
  name: string;
  shortName: string;
  emoji: string;
  tagline: string;
  rules: string;
  maxMult: number;
  foilLabel: string;
  // Tailwind styling classes
  tabActive: string;
  cabinetBorder: string;
  titleColor: string;
  ticketBg: string;
  ticketBorder: string;
  badgeBg: string;
  buttonGrad: string;
  buttonBorder: string;
  paytable: PaytableRow[];
}

export const SCRATCH_THEMES: ScratchThemeConfig[] = [
  {
    id: "lucky7s",
    name: "Lucky 7s",
    shortName: "LUCKY 7s",
    emoji: "7️⃣",
    tagline: "Find 7s to win · 77 doubles · 777 hits 50×",
    rules: "Reveal a 7 to win its prize, 77 for 2× that prize, or 777 for the 50× JACKPOT!",
    maxMult: 50,
    foilLabel: "24K GOLD FOIL",
    tabActive: "bg-amber-600 border-amber-300 text-white shadow-amber-500/30",
    cabinetBorder: "border-amber-500",
    titleColor: "text-amber-400",
    ticketBg: "from-red-950 via-rose-950 to-amber-950",
    ticketBorder: "border-amber-500/70",
    badgeBg: "bg-amber-500/20 text-amber-300 border-amber-500/40",
    buttonGrad: "from-amber-500 to-yellow-600 hover:from-amber-400 hover:to-yellow-500 text-black",
    buttonBorder: "border-amber-900",
    paytable: [
      { label: "7️⃣ Single 7", payout: "Wins Spot Prize (1×–25×)" },
      { label: "77 Double 7s", payout: "2× Spot Prize" },
      { label: "777 Triple 7s", payout: "50× JACKPOT", highlight: true },
    ],
  },
  {
    id: "match3",
    name: "Match-3",
    shortName: "MATCH-3",
    emoji: "💎",
    tagline: "Match 3 identical symbols · Up to 100×",
    rules: "Scratch all 9 spots — match 3 identical symbols anywhere on the card to win!",
    maxMult: 100,
    foilLabel: "HOLOGRAPHIC SILVER",
    tabActive: "bg-emerald-600 border-emerald-300 text-white shadow-emerald-500/30",
    cabinetBorder: "border-emerald-500",
    titleColor: "text-emerald-400",
    ticketBg: "from-emerald-950 via-teal-950 to-slate-950",
    ticketBorder: "border-emerald-400/70",
    badgeBg: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
    buttonGrad: "from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-black",
    buttonBorder: "border-emerald-900",
    paytable: [
      { label: "🪙 Coin ×3", payout: "1×" },
      { label: "🍀 Clover ×3", payout: "2×" },
      { label: "🍒 Cherry ×3", payout: "3×" },
      { label: "🔔 Bell ×3", payout: "5×" },
      { label: "💰 Cash ×3", payout: "10×" },
      { label: "💎 Diamond ×3", payout: "25×" },
      { label: "👑 Crown ×3", payout: "100× JACKPOT", highlight: true },
    ],
  },
  {
    id: "vault",
    name: "Multiplier Vault",
    shortName: "MULTIPLIER VAULT",
    emoji: "🔐",
    tagline: "Match vault codes + reveal up to 10× multiplier · Max 250×",
    rules: "Match any of YOUR CODES to a WINNING CODE, then multiply your total by the VAULT SEAL!",
    maxMult: 250,
    foilLabel: "BRUSHED PLATINUM",
    tabActive: "bg-violet-600 border-violet-300 text-white shadow-violet-500/30",
    cabinetBorder: "border-violet-500",
    titleColor: "text-violet-300",
    ticketBg: "from-violet-950 via-slate-950 to-zinc-950",
    ticketBorder: "border-violet-400/70",
    badgeBg: "bg-violet-500/20 text-violet-300 border-violet-500/40",
    buttonGrad: "from-violet-500 to-fuchsia-600 hover:from-violet-400 hover:to-fuchsia-500 text-white",
    buttonBorder: "border-violet-950",
    paytable: [
      { label: "Code Match Prizes", payout: "1× · 2× · 3× · 5× · 10× · 25×" },
      { label: "Vault Multiplier Seal", payout: "1× · 2× · 3× · 5× · 10×" },
      { label: "Max Vault Crack (25× × 10×)", payout: "250× MEGA", highlight: true },
    ],
  },
];

export const THEME_MAP: Record<ScratchThemeId, ScratchThemeConfig> = {
  lucky7s: SCRATCH_THEMES[0],
  match3: SCRATCH_THEMES[1],
  vault: SCRATCH_THEMES[2],
};

// ── Card Data Types ─────────────────────────────────────────

export interface Lucky7Cell {
  symbol: "7" | "77" | "777" | "🍒" | "🔔" | "🍀" | "💎" | "⭐" | "BAR" | "🍋";
  prizeMult: number;
  isWinner: boolean;
  winMult: number;
}

export interface Match3Cell {
  symbol: string;
  label: string;
  prizeMult: number;
  isWinner: boolean;
}

export interface VaultSpot {
  num: number;
  prizeMult: number;
  isWinner: boolean;
}

export interface VaultCardData {
  winningNumbers: [number, number];
  yourSpots: VaultSpot[];
  vaultMultiplier: number;
  baseWinMult: number;
}

export type ScratchCardInstance =
  | {
      id: number;
      serial: string;
      theme: "lucky7s";
      bet: number;
      totalMult: number;
      payout: number;
      summary: string;
      cells: Lucky7Cell[];
    }
  | {
      id: number;
      serial: string;
      theme: "match3";
      bet: number;
      totalMult: number;
      payout: number;
      summary: string;
      cells: Match3Cell[];
      winningSymbol: string | null;
    }
  | {
      id: number;
      serial: string;
      theme: "vault";
      bet: number;
      totalMult: number;
      payout: number;
      summary: string;
      vault: VaultCardData;
    };

// ── Helpers ─────────────────────────────────────────────────

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function rollWeighted<T>(table: readonly { value: T; prob: number }[]): T {
  let r = Math.random();
  for (const row of table) {
    r -= row.prob;
    if (r <= 0) return row.value;
  }
  return table[table.length - 1].value;
}

function makeSerial(): string {
  const digits = Math.floor(1000 + Math.random() * 9000);
  return `S777-${digits}`;
}

// ── Lucky 7s Generator (97.0% RTP) ──────────────────────────

const LUCKY7_TABLE = [
  { value: 0,  prob: 0.6345 },
  { value: 1,  prob: 0.1400 },
  { value: 2,  prob: 0.1200 },
  { value: 3,  prob: 0.0550 },
  { value: 5,  prob: 0.0320 },
  { value: 10, prob: 0.0140 },
  { value: 25, prob: 0.0040 },
  { value: 50, prob: 0.0005 },
] as const;

const LUCKY7_FILLERS = ["🍒", "🔔", "🍀", "💎", "⭐", "BAR", "🍋"] as const;
const LUCKY7_TEASE_PRIZES = [1, 2, 3, 5, 10, 25, 50] as const;

function buildLucky7Winners(totalMult: number): Lucky7Cell[] {
  if (totalMult === 0) return [];
  if (totalMult === 1) {
    return [{ symbol: "7", prizeMult: 1, isWinner: true, winMult: 1 }];
  }
  if (totalMult === 2) {
    return pick<Lucky7Cell[]>([
      [{ symbol: "7", prizeMult: 2, isWinner: true, winMult: 2 }],
      [{ symbol: "77", prizeMult: 1, isWinner: true, winMult: 2 }],
      [
        { symbol: "7", prizeMult: 1, isWinner: true, winMult: 1 },
        { symbol: "7", prizeMult: 1, isWinner: true, winMult: 1 },
      ],
    ]);
  }
  if (totalMult === 3) {
    return pick<Lucky7Cell[]>([
      [{ symbol: "7", prizeMult: 3, isWinner: true, winMult: 3 }],
      [
        { symbol: "7", prizeMult: 2, isWinner: true, winMult: 2 },
        { symbol: "7", prizeMult: 1, isWinner: true, winMult: 1 },
      ],
      [
        { symbol: "77", prizeMult: 1, isWinner: true, winMult: 2 },
        { symbol: "7", prizeMult: 1, isWinner: true, winMult: 1 },
      ],
    ]);
  }
  if (totalMult === 5) {
    return pick<Lucky7Cell[]>([
      [{ symbol: "7", prizeMult: 5, isWinner: true, winMult: 5 }],
      [
        { symbol: "77", prizeMult: 2, isWinner: true, winMult: 4 },
        { symbol: "7", prizeMult: 1, isWinner: true, winMult: 1 },
      ],
      [
        { symbol: "7", prizeMult: 3, isWinner: true, winMult: 3 },
        { symbol: "7", prizeMult: 2, isWinner: true, winMult: 2 },
      ],
    ]);
  }
  if (totalMult === 10) {
    return pick<Lucky7Cell[]>([
      [{ symbol: "77", prizeMult: 5, isWinner: true, winMult: 10 }],
      [{ symbol: "7", prizeMult: 10, isWinner: true, winMult: 10 }],
      [
        { symbol: "7", prizeMult: 5, isWinner: true, winMult: 5 },
        { symbol: "7", prizeMult: 5, isWinner: true, winMult: 5 },
      ],
    ]);
  }
  if (totalMult === 25) {
    return pick<Lucky7Cell[]>([
      [{ symbol: "7", prizeMult: 25, isWinner: true, winMult: 25 }],
      [
        { symbol: "77", prizeMult: 10, isWinner: true, winMult: 20 },
        { symbol: "7", prizeMult: 5, isWinner: true, winMult: 5 },
      ],
    ]);
  }
  // 50× JACKPOT
  return [{ symbol: "777", prizeMult: 50, isWinner: true, winMult: 50 }];
}

function generateLucky7sCard(id: number, bet: number): ScratchCardInstance {
  const totalMult = rollWeighted(LUCKY7_TABLE);
  const winners = buildLucky7Winners(totalMult);
  const cells: Lucky7Cell[] = [...winners];

  while (cells.length < 9) {
    cells.push({
      symbol: pick(LUCKY7_FILLERS),
      prizeMult: pick(LUCKY7_TEASE_PRIZES),
      isWinner: false,
      winMult: 0,
    });
  }

  const shuffled = shuffle(cells);
  const has777 = winners.some((w) => w.symbol === "777");
  const has77 = winners.some((w) => w.symbol === "77");
  const summary =
    totalMult === 0
      ? "NO LUCKY 7s THIS CARD"
      : has777
      ? "TRIPLE 777 JACKPOT — 50×!"
      : has77
      ? `DOUBLE 77 HIT — ${totalMult}× WIN!`
      : `LUCKY 7${winners.length > 1 ? "s" : ""} HIT — ${totalMult}× WIN!`;

  return {
    id,
    serial: makeSerial(),
    theme: "lucky7s",
    bet,
    totalMult,
    payout: Math.floor(bet * totalMult),
    summary,
    cells: shuffled,
  };
}

// ── Match-3 Generator (97.0% RTP) ───────────────────────────

interface Match3SymbolDef {
  symbol: string;
  label: string;
  mult: number;
}

const MATCH3_SYMBOLS: Match3SymbolDef[] = [
  { symbol: "🪙", label: "COIN",    mult: 1 },
  { symbol: "🍀", label: "CLOVER",  mult: 2 },
  { symbol: "🍒", label: "CHERRY",  mult: 3 },
  { symbol: "🔔", label: "BELL",    mult: 5 },
  { symbol: "💰", label: "CASH",    mult: 10 },
  { symbol: "💎", label: "DIAMOND", mult: 25 },
  { symbol: "👑", label: "CROWN",   mult: 100 },
];

const MATCH3_TABLE = [
  { value: 0,   prob: 0.6652 },
  { value: 1,   prob: 0.1300 },
  { value: 2,   prob: 0.1050 },
  { value: 3,   prob: 0.0500 },
  { value: 5,   prob: 0.0300 },
  { value: 10,  prob: 0.0150 },
  { value: 25,  prob: 0.0040 },
  { value: 100, prob: 0.0008 },
] as const;

function generateMatch3Card(id: number, bet: number): ScratchCardInstance {
  const totalMult = rollWeighted(MATCH3_TABLE);
  const cells: Match3Cell[] = [];
  let winningDef: Match3SymbolDef | null = null;

  if (totalMult > 0) {
    winningDef = MATCH3_SYMBOLS.find((s) => s.mult === totalMult) ?? MATCH3_SYMBOLS[0];
    for (let i = 0; i < 3; i++) {
      cells.push({
        symbol: winningDef.symbol,
        label: winningDef.label,
        prizeMult: winningDef.mult,
        isWinner: true,
      });
    }
    // Fill remaining 6 spots with non-winning symbols, max 2 of each
    const others = shuffle(MATCH3_SYMBOLS.filter((s) => s.mult !== totalMult));
    const fillerPool: Match3SymbolDef[] = [
      others[0], others[0],
      others[1], others[1],
      others[2],
      others[3],
    ];
    for (const def of fillerPool) {
      cells.push({
        symbol: def.symbol,
        label: def.label,
        prizeMult: def.mult,
        isWinner: false,
      });
    }
  } else {
    // Losing board: 4 tantalizing pairs + 1 single = 9 spots, zero 3-of-a-kinds
    const pool = shuffle(MATCH3_SYMBOLS);
    const lossLayout: Match3SymbolDef[] = [
      pool[0], pool[0],
      pool[1], pool[1],
      pool[2], pool[2],
      pool[3], pool[3],
      pool[4],
    ];
    for (const def of lossLayout) {
      cells.push({
        symbol: def.symbol,
        label: def.label,
        prizeMult: def.mult,
        isWinner: false,
      });
    }
  }

  const summary = winningDef
    ? `3× ${winningDef.symbol} ${winningDef.label} MATCH — ${totalMult}×!`
    : "NO 3-OF-A-KIND MATCH";

  return {
    id,
    serial: makeSerial(),
    theme: "match3",
    bet,
    totalMult,
    payout: Math.floor(bet * totalMult),
    summary,
    cells: shuffle(cells),
    winningSymbol: winningDef ? winningDef.symbol : null,
  };
}

// ── Multiplier Vault Generator (97.0% RTP) ──────────────────

const VAULT_TABLE = [
  { value: 0,   prob: 0.7144 },
  { value: 1,   prob: 0.0900 },
  { value: 2,   prob: 0.0950 },
  { value: 3,   prob: 0.0450 },
  { value: 5,   prob: 0.0320 },
  { value: 10,  prob: 0.0180 },
  { value: 25,  prob: 0.0042 },
  { value: 50,  prob: 0.0012 },
  { value: 250, prob: 0.0002 },
] as const;

const VAULT_TEASE_PRIZES = [1, 2, 3, 5, 10, 25] as const;
const VAULT_LOSE_MULTS = [1, 2, 2, 3, 3, 5, 5, 10] as const;

function factorVaultWin(totalMult: number): { spotPrizes: number[]; vaultMultiplier: number } {
  switch (totalMult) {
    case 1:
      return { spotPrizes: [1], vaultMultiplier: 1 };
    case 2:
      return pick([
        { spotPrizes: [1], vaultMultiplier: 2 },
        { spotPrizes: [2], vaultMultiplier: 1 },
        { spotPrizes: [1, 1], vaultMultiplier: 1 },
      ]);
    case 3:
      return pick([
        { spotPrizes: [1], vaultMultiplier: 3 },
        { spotPrizes: [3], vaultMultiplier: 1 },
        { spotPrizes: [2, 1], vaultMultiplier: 1 },
      ]);
    case 5:
      return pick([
        { spotPrizes: [1], vaultMultiplier: 5 },
        { spotPrizes: [5], vaultMultiplier: 1 },
        { spotPrizes: [3, 2], vaultMultiplier: 1 },
      ]);
    case 10:
      return pick([
        { spotPrizes: [2], vaultMultiplier: 5 },
        { spotPrizes: [5], vaultMultiplier: 2 },
        { spotPrizes: [1], vaultMultiplier: 10 },
        { spotPrizes: [1, 1], vaultMultiplier: 5 },
      ]);
    case 25:
      return pick([
        { spotPrizes: [5], vaultMultiplier: 5 },
        { spotPrizes: [3, 2], vaultMultiplier: 5 },
      ]);
    case 50:
      return pick([
        { spotPrizes: [10], vaultMultiplier: 5 },
        { spotPrizes: [5], vaultMultiplier: 10 },
        { spotPrizes: [5, 5], vaultMultiplier: 5 },
      ]);
    case 250:
      return { spotPrizes: [25], vaultMultiplier: 10 };
    default:
      return { spotPrizes: [], vaultMultiplier: pick(VAULT_LOSE_MULTS) };
  }
}

function generateVaultCard(id: number, bet: number): ScratchCardInstance {
  const totalMult = rollWeighted(VAULT_TABLE);
  const allNums = shuffle(Array.from({ length: 49 }, (_, i) => i + 1));
  const winningNumbers: [number, number] = [allNums[0], allNums[1]];
  const nonWinningNums = allNums.slice(2);

  const { spotPrizes, vaultMultiplier } = factorVaultWin(totalMult);
  const baseWinMult = spotPrizes.reduce((s, p) => s + p, 0);

  const spots: VaultSpot[] = [];
  // Place winning spot(s) matching winningNumbers[0] (and winningNumbers[1] if 2 winners)
  spotPrizes.forEach((prizeMult, i) => {
    spots.push({
      num: winningNumbers[i % 2],
      prizeMult,
      isWinner: true,
    });
  });

  // Fill remaining spots with distinct non-winning numbers
  let idx = 0;
  while (spots.length < 6) {
    spots.push({
      num: nonWinningNums[idx++],
      prizeMult: pick(VAULT_TEASE_PRIZES),
      isWinner: false,
    });
  }

  const summary =
    totalMult === 0
      ? "VAULT STAYED LOCKED — NO CODE MATCH"
      : totalMult >= 250
      ? `MEGA VAULT CRACKED — ${baseWinMult}× × ${vaultMultiplier}× = 250×!`
      : vaultMultiplier > 1
      ? `VAULT CRACKED — ${baseWinMult}× × ${vaultMultiplier}× = ${totalMult}×!`
      : `CODE MATCHED — ${totalMult}× WIN!`;

  return {
    id,
    serial: makeSerial(),
    theme: "vault",
    bet,
    totalMult,
    payout: Math.floor(bet * totalMult),
    summary,
    vault: {
      winningNumbers,
      yourSpots: shuffle(spots),
      vaultMultiplier,
      baseWinMult,
    },
  };
}

// ── Public Generator ────────────────────────────────────────

export function generateScratchCard(
  id: number,
  theme: ScratchThemeId,
  bet: number
): ScratchCardInstance {
  if (theme === "lucky7s") return generateLucky7sCard(id, bet);
  if (theme === "match3") return generateMatch3Card(id, bet);
  return generateVaultCard(id, bet);
}
