import type { VideoSlotMachineConfig } from "./slotMachines";

export const REELS = 5;
export const ROWS = 3;
export const LINE_OPTIONS = [5, 10, 20] as const;
export type ActiveLinesOption = (typeof LINE_OPTIONS)[number];

export interface PaylineDef {
  id: number;
  name: string;
  /** Row index (0 = top, 1 = middle, 2 = bottom) for each of the 5 reels */
  rows: readonly [number, number, number, number, number];
  /** Stroke color used on the SVG payline overlay and win badges */
  color: string;
}

export const PAYLINES: readonly PaylineDef[] = [
  { id: 1,  name: "Center",      rows: [1, 1, 1, 1, 1], color: "#facc15" }, // yellow
  { id: 2,  name: "Top",         rows: [0, 0, 0, 0, 0], color: "#38bdf8" }, // sky
  { id: 3,  name: "Bottom",      rows: [2, 2, 2, 2, 2], color: "#fb7185" }, // rose
  { id: 4,  name: "V-Line",      rows: [0, 1, 2, 1, 0], color: "#4ade80" }, // green
  { id: 5,  name: "Inverted V",  rows: [2, 1, 0, 1, 2], color: "#c084fc" }, // purple
  { id: 6,  name: "Top Dip",     rows: [0, 0, 1, 0, 0], color: "#fb923c" }, // orange
  { id: 7,  name: "Bottom Bump", rows: [2, 2, 1, 2, 2], color: "#2dd4bf" }, // teal
  { id: 8,  name: "Top Arch",    rows: [1, 0, 0, 0, 1], color: "#f472b6" }, // pink
  { id: 9,  name: "Bottom Arch", rows: [1, 2, 2, 2, 1], color: "#a3e635" }, // lime
  { id: 10, name: "Wave Up",     rows: [1, 0, 1, 2, 1], color: "#60a5fa" }, // blue
  { id: 11, name: "Wave Down",   rows: [1, 2, 1, 0, 1], color: "#f87171" }, // red
  { id: 12, name: "Shallow V",   rows: [0, 1, 1, 1, 0], color: "#34d399" }, // emerald
  { id: 13, name: "Shallow ^",   rows: [2, 1, 1, 1, 2], color: "#e879f9" }, // fuchsia
  { id: 14, name: "Top Zigzag",  rows: [0, 1, 0, 1, 0], color: "#fbbf24" }, // amber
  { id: 15, name: "Bot Zigzag",  rows: [2, 1, 2, 1, 2], color: "#22d3ee" }, // cyan
  { id: 16, name: "Center Peak", rows: [1, 1, 0, 1, 1], color: "#818cf8" }, // indigo
  { id: 17, name: "Center Dip",  rows: [1, 1, 2, 1, 1], color: "#fda4af" }, // rose-light
  { id: 18, name: "Deep V",      rows: [0, 0, 2, 0, 0], color: "#86efac" }, // green-light
  { id: 19, name: "Deep ^",      rows: [2, 2, 0, 2, 2], color: "#d8b4fe" }, // purple-light
  { id: 20, name: "U-Line",      rows: [0, 2, 2, 2, 0], color: "#fde047" }, // yellow-light
];

export interface GridCell {
  col: number;
  row: number;
}

export interface LineWin {
  lineIndex: number; // 0-based index into PAYLINES
  payline: PaylineDef;
  symbol: string;
  symbolName: string;
  count: 3 | 4 | 5;
  cells: GridCell[];
  isPureWild: boolean;
  hasWild: boolean;
  /** Wild line boost applied (e.g. 2 if line includes a Wild substituting for a regular symbol, else 1) */
  wildBoost: number;
  /** Free-spin bonus multiplier applied (1 in base game) */
  bonusMultiplier: number;
  /** Raw line-bet multiplier before bonus/wild boosts */
  baseLineMult: number;
  /** Final credits won on this payline */
  payout: number;
}

export interface ScatterWin {
  count: 3 | 4 | 5;
  cells: GridCell[];
  bonusMultiplier: number;
  payout: number;
  freeSpinsAwarded: number;
  startMultiplier: number;
  isRetrigger: boolean;
}

export interface SpinEvaluation {
  lineWins: LineWin[];
  scatterWin: ScatterWin | null;
  totalWin: number;
  isBigWin: boolean;
  /** Next multiplier in config.multiplierLadder when playing inside Free Spins */
  nextBonusMultiplier: number;
}

/**
 * Deterministic weighted virtual reel strip templates (50 stops per reel).
 *
 * Codes map to:
 *   0..3 -> low-tier symbols (config.symbols[0..3])
 *   4..7 -> high-tier symbols (config.symbols[4..7])
 *   8    -> WILD (config.wild.emoji)
 *   9    -> SCATTER (config.scatter.emoji)
 *
 * Scatters are spaced >= 20 stops apart on every strip so at most 1 Scatter
 * can appear in the 3 visible rows of any single reel (max 5 Scatters total).
 */
const BASE_REEL_PATTERNS: readonly (readonly number[])[] = [
  // Reel 1 (50 stops): 1 Wild, 2 Scatters, balanced low/high
  [0, 4, 1, 2, 5, 3, 9, 0, 6, 1, 2, 7, 3, 0, 4, 1, 8, 2, 5, 3, 0, 1, 6, 2, 3, 0, 4, 1, 7, 2, 3, 9, 0, 5, 1, 2, 4, 3, 0, 6, 1, 2, 3, 5, 0, 1, 4, 2, 3, 7],
  // Reel 2 (50 stops): 2 Wilds, 2 Scatters
  [1, 5, 2, 3, 4, 0, 1, 9, 2, 6, 3, 0, 7, 1, 2, 8, 3, 0, 4, 1, 5, 2, 3, 0, 6, 1, 2, 4, 3, 0, 1, 2, 9, 3, 5, 0, 1, 7, 2, 8, 3, 0, 4, 1, 2, 6, 3, 0, 1, 5],
  // Reel 3 (50 stops): 2 Wilds, 2 Scatters
  [2, 6, 3, 0, 5, 1, 2, 4, 9, 3, 0, 7, 1, 2, 3, 0, 8, 1, 5, 2, 3, 4, 0, 1, 6, 2, 3, 0, 5, 1, 2, 3, 4, 9, 0, 1, 7, 2, 3, 0, 8, 1, 4, 2, 3, 5, 0, 1, 6, 2],
  // Reel 4 (50 stops): 2 Wilds, 2 Scatters
  [3, 7, 0, 1, 6, 2, 3, 0, 4, 9, 1, 2, 5, 3, 0, 1, 2, 8, 3, 0, 4, 1, 6, 2, 3, 0, 5, 1, 2, 7, 3, 0, 1, 2, 9, 3, 4, 0, 1, 5, 2, 8, 3, 0, 6, 1, 2, 4, 3, 0],
  // Reel 5 (50 stops): 1 Wild, 2 Scatters
  [0, 5, 1, 2, 7, 3, 0, 4, 1, 2, 9, 3, 0, 6, 1, 2, 3, 4, 8, 0, 1, 5, 2, 3, 0, 6, 1, 2, 4, 3, 0, 7, 1, 2, 3, 9, 0, 5, 1, 2, 6, 3, 0, 1, 4, 2, 3, 5, 0, 1],
];

/**
 * Bonus-mode strips add an extra WILD on reels 2, 3, and 4 for hotter Free Spins.
 */
const BONUS_REEL_PATTERNS: readonly (readonly number[])[] = [
  BASE_REEL_PATTERNS[0],
  [1, 5, 2, 3, 4, 0, 1, 9, 2, 6, 3, 0, 7, 1, 2, 8, 3, 0, 4, 1, 5, 2, 3, 8, 6, 1, 2, 4, 3, 0, 1, 2, 9, 3, 5, 0, 1, 7, 2, 8, 3, 0, 4, 1, 2, 6, 3, 0, 1, 5],
  [2, 6, 3, 0, 5, 1, 2, 4, 9, 3, 0, 7, 1, 2, 3, 0, 8, 1, 5, 2, 3, 4, 0, 1, 6, 8, 3, 0, 5, 1, 2, 3, 4, 9, 0, 1, 7, 2, 3, 0, 8, 1, 4, 2, 3, 5, 0, 1, 6, 2],
  [3, 7, 0, 1, 6, 2, 3, 0, 4, 9, 1, 2, 5, 3, 0, 1, 2, 8, 3, 0, 4, 1, 6, 2, 3, 8, 5, 1, 2, 7, 3, 0, 1, 2, 9, 3, 4, 0, 1, 5, 2, 8, 3, 0, 6, 1, 2, 4, 3, 0],
  BASE_REEL_PATTERNS[4],
];

export function buildReelStrips(config: VideoSlotMachineConfig, bonusMode: boolean): string[][] {
  const patterns = bonusMode ? BONUS_REEL_PATTERNS : BASE_REEL_PATTERNS;
  const lookup = (code: number): string => {
    if (code === 8) return config.wild.emoji;
    if (code === 9) return config.scatter.emoji;
    return config.symbols[code].emoji;
  };
  return patterns.map((pattern) => pattern.map(lookup));
}

export function gridFromStops(strips: string[][], stopIndices: number[]): string[][] {
  return strips.map((strip, col) => {
    const start = ((stopIndices[col] % strip.length) + strip.length) % strip.length;
    return [
      strip[start],
      strip[(start + 1) % strip.length],
      strip[(start + 2) % strip.length],
    ];
  });
}

export function spinReels(strips: string[][]): { stopIndices: number[]; grid: string[][] } {
  const stopIndices = strips.map((strip) => Math.floor(Math.random() * strip.length));
  return { stopIndices, grid: gridFromStops(strips, stopIndices) };
}

export function getNextLadderMultiplier(
  ladder: number[],
  current: number,
  steps = 1
): number {
  const idx = ladder.findIndex((m) => m >= current);
  if (idx === -1) return ladder[ladder.length - 1];
  const nextIdx = Math.min(ladder.length - 1, idx + steps);
  return ladder[nextIdx];
}

export interface EvaluateSpinInput {
  grid: string[][];
  config: VideoSlotMachineConfig;
  totalBet: number;
  activeLines: ActiveLinesOption;
  bonusMultiplier: number;
  inBonus: boolean;
}

export function evaluateSpin({
  grid,
  config,
  totalBet,
  activeLines,
  bonusMultiplier,
  inBonus,
}: EvaluateSpinInput): SpinEvaluation {
  const lineBet = totalBet / activeLines;
  const activeMult = inBonus ? bonusMultiplier : 1;
  const wildEmoji = config.wild.emoji;
  const scatterEmoji = config.scatter.emoji;

  const symbolMap = new Map(config.symbols.map((s) => [s.emoji, s]));

  const lineWins: LineWin[] = [];

  for (let lineIndex = 0; lineIndex < activeLines; lineIndex++) {
    const payline = PAYLINES[lineIndex];
    const lineSyms = payline.rows.map((row, col) => grid[col][row]);

    // 1. Evaluate leading pure wilds
    let pureWildCount = 0;
    while (pureWildCount < REELS && lineSyms[pureWildCount] === wildEmoji) {
      pureWildCount++;
    }
    const pureWildBaseMult =
      pureWildCount >= 3 ? config.wild.pays[pureWildCount - 3] : 0;

    // 2. Evaluate regular symbol match (with wild substitution) from left to right
    let targetSym: string | null = null;
    for (let c = 0; c < REELS; c++) {
      const sym = lineSyms[c];
      if (sym === scatterEmoji) break;
      if (sym !== wildEmoji) {
        targetSym = sym;
        break;
      }
    }

    let regCount = 0;
    let regHasWild = false;
    let regBaseMult = 0;
    let regEffectiveMult = 0;

    if (targetSym !== null) {
      const symConfig = symbolMap.get(targetSym);
      if (symConfig) {
        for (let c = 0; c < REELS; c++) {
          const sym = lineSyms[c];
          if (sym === targetSym) {
            regCount++;
          } else if (sym === wildEmoji) {
            regCount++;
            regHasWild = true;
          } else {
            break;
          }
        }
        if (regCount >= 3) {
          regBaseMult = symConfig.pays[regCount - 3];
          regEffectiveMult = regBaseMult * (regHasWild ? config.wild.lineBoost : 1);
        }
      }
    }

    // Pick whichever pays more on this line (pure wilds vs substituted regular symbol)
    if (pureWildBaseMult === 0 && regEffectiveMult === 0) continue;

    if (pureWildBaseMult >= regEffectiveMult && pureWildCount >= 3) {
      const count = pureWildCount as 3 | 4 | 5;
      const payout = Math.max(1, Math.round(lineBet * pureWildBaseMult * activeMult));
      lineWins.push({
        lineIndex,
        payline,
        symbol: wildEmoji,
        symbolName: config.wild.name,
        count,
        cells: Array.from({ length: count }, (_, col) => ({ col, row: payline.rows[col] })),
        isPureWild: true,
        hasWild: true,
        wildBoost: 1,
        bonusMultiplier: activeMult,
        baseLineMult: pureWildBaseMult,
        payout,
      });
    } else if (targetSym !== null && regCount >= 3) {
      const count = regCount as 3 | 4 | 5;
      const symConfig = symbolMap.get(targetSym)!;
      const wildBoost = regHasWild ? config.wild.lineBoost : 1;
      const payout = Math.max(1, Math.round(lineBet * regBaseMult * wildBoost * activeMult));
      lineWins.push({
        lineIndex,
        payline,
        symbol: targetSym,
        symbolName: symConfig.name,
        count,
        cells: Array.from({ length: count }, (_, col) => ({ col, row: payline.rows[col] })),
        isPureWild: false,
        hasWild: regHasWild,
        wildBoost,
        bonusMultiplier: activeMult,
        baseLineMult: regBaseMult,
        payout,
      });
    }
  }

  // 3. Evaluate Scatters anywhere on the 5x3 grid
  const scatterCells: GridCell[] = [];
  for (let col = 0; col < REELS; col++) {
    for (let row = 0; row < ROWS; row++) {
      if (grid[col][row] === scatterEmoji) {
        scatterCells.push({ col, row });
      }
    }
  }

  let scatterWin: ScatterWin | null = null;
  if (scatterCells.length >= 3) {
    const count = Math.min(5, scatterCells.length) as 3 | 4 | 5;
    const idx = count - 3;
    const payout = Math.round(totalBet * config.scatter.pays[idx] * activeMult);
    const freeSpinsAwarded = inBonus
      ? config.scatter.retriggerSpins[idx]
      : config.scatter.freeSpins[idx];
    const startMultiplier = config.scatter.startMultiplier[idx];

    scatterWin = {
      count,
      cells: scatterCells,
      bonusMultiplier: activeMult,
      payout,
      freeSpinsAwarded,
      startMultiplier,
      isRetrigger: inBonus,
    };
  }

  const lineTotal = lineWins.reduce((sum, w) => sum + w.payout, 0);
  const scatterTotal = scatterWin ? scatterWin.payout : 0;
  const totalWin = lineTotal + scatterTotal;

  const isBigWin =
    totalWin >= totalBet * 10 ||
    (scatterWin !== null && scatterWin.count >= 4) ||
    lineWins.some((w) => w.count === 5);

  let nextBonusMultiplier = bonusMultiplier;
  if (inBonus) {
    if (scatterWin && scatterWin.count === 5) {
      nextBonusMultiplier = config.multiplierLadder[config.multiplierLadder.length - 1];
    } else if (totalWin > 0) {
      nextBonusMultiplier = getNextLadderMultiplier(config.multiplierLadder, bonusMultiplier, 1);
    }
  }

  return {
    lineWins,
    scatterWin,
    totalWin,
    isBigWin,
    nextBonusMultiplier,
  };
}
