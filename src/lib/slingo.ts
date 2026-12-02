/**
 * Slingo (Slots + Bingo) game engine:
 * 5×5 grid, 5-reel bottom slot strip with Numbers, Jokers, Super Jokers,
 * Free Spins, Cash Coins, and Devils, 12-line Slingo ladder, smart wild picker,
 * and EV-based Extra Spin pricing.
 */

export const BASE_SPINS = 11;
export const MAX_EXTRA_SPINS = 4;

export const COL_RANGES: readonly [number, number][] = [
  [1, 15],
  [16, 30],
  [31, 45],
  [46, 60],
  [61, 75],
];

export type ReelSymbol =
  | { type: "number"; value: number }
  | { type: "joker" }
  | { type: "super-joker" }
  | { type: "free-spin" }
  | { type: "coin" }
  | { type: "devil" };

export interface LadderRung {
  slingos: number;
  label: string;
  mult: number;
}

/**
 * Slingo prize ladder (11 rungs: 1–10 Slingos + 12 Full House).
 * Note: 11 Slingos is geometrically impossible on a 5×5 grid because
 * marking the 25th square always completes at least 2 lines at once.
 */
export const SLINGO_LADDER: readonly LadderRung[] = [
  { slingos: 12, label: "FULL HOUSE", mult: 500 },
  { slingos: 10, label: "10 SLINGOS", mult: 75 },
  { slingos: 9,  label: "9 SLINGOS",  mult: 30 },
  { slingos: 8,  label: "8 SLINGOS",  mult: 15 },
  { slingos: 7,  label: "7 SLINGOS",  mult: 8 },
  { slingos: 6,  label: "6 SLINGOS",  mult: 4 },
  { slingos: 5,  label: "5 SLINGOS",  mult: 2 },
  { slingos: 4,  label: "4 SLINGOS",  mult: 1 },
  { slingos: 3,  label: "3 SLINGOS",  mult: 0.5 },
  { slingos: 2,  label: "2 SLINGOS",  mult: 0 },
  { slingos: 1,  label: "1 SLINGO",   mult: 0 },
];

export function ladderMultiplier(slingos: number): number {
  if (slingos >= 12) return 500;
  const rung = SLINGO_LADDER.find(r => r.slingos === slingos);
  return rung ? rung.mult : 0;
}

export function ladderPayout(slingos: number, bet: number): number {
  return Math.floor(ladderMultiplier(slingos) * bet);
}

/** Generate a fresh 5×5 Slingo grid (row-major: card[row][col]). */
export function generateSlingoCard(): number[][] {
  const columns = COL_RANGES.map(([min, max]) => {
    const pool: number[] = [];
    for (let n = min; n <= max; n++) pool.push(n);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, 5);
  });
  return Array.from({ length: 5 }, (_, r) => columns.map(col => col[r]));
}

export function emptyMarked(): boolean[][] {
  return Array.from({ length: 5 }, () => Array(5).fill(false));
}

export function cloneMarked(marked: boolean[][]): boolean[][] {
  return marked.map(row => [...row]);
}

/** All 12 Slingo lines as arrays of [row, col] coordinates. */
export const SLINGO_LINES: readonly (readonly [number, number][])[] = [
  // 5 horizontal rows
  ...Array.from({ length: 5 }, (_, r) =>
    Array.from({ length: 5 }, (_, c) => [r, c] as [number, number])
  ),
  // 5 vertical columns
  ...Array.from({ length: 5 }, (_, c) =>
    Array.from({ length: 5 }, (_, r) => [r, c] as [number, number])
  ),
  // 2 diagonals
  [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4]],
  [[0, 4], [1, 3], [2, 2], [3, 1], [4, 0]],
];

/** Return indices (0..11) of all completed Slingo lines. */
export function getCompletedLines(marked: boolean[][]): number[] {
  const done: number[] = [];
  for (let i = 0; i < SLINGO_LINES.length; i++) {
    if (SLINGO_LINES[i].every(([r, c]) => marked[r][c])) done.push(i);
  }
  return done;
}

export function countSlingos(marked: boolean[][]): number {
  return getCompletedLines(marked).length;
}

export function isFullHouse(marked: boolean[][]): boolean {
  return marked.every(row => row.every(Boolean));
}

export function countMarked(marked: boolean[][]): number {
  let n = 0;
  for (let r = 0; r < 5; r++)
    for (let c = 0; c < 5; c++)
      if (marked[r][c]) n++;
  return n;
}

/** Roll a single bottom-strip reel for column `col` (0..4). */
export function rollReel(col: number, allowFreeSpin = true): ReelSymbol {
  const [min] = COL_RANGES[col];
  // 15 column numbers (weight 1 each) + special symbols tuned for ~96% RTP
  const wNum = 15.0;
  const wJoker = 1.38;
  const wSuper = 0.34;
  const wFree = allowFreeSpin ? 0.42 : 0;
  const wCoin = 0.4;
  const wDevil = 2.15;
  const total = wNum + wJoker + wSuper + wFree + wCoin + wDevil;

  let r = Math.random() * total;
  if (r < wNum) {
    return { type: "number", value: min + Math.floor(r) };
  }
  r -= wNum;
  if (r < wJoker) return { type: "joker" };
  r -= wJoker;
  if (r < wSuper) return { type: "super-joker" };
  r -= wSuper;
  if (r < wFree) return { type: "free-spin" };
  r -= wFree;
  if (r < wCoin) return { type: "coin" };
  return { type: "devil" };
}

export function spinReels(allowFreeSpin = true): ReelSymbol[] {
  return [0, 1, 2, 3, 4].map(c => rollReel(c, allowFreeSpin));
}

/** Instant cash bonus multiplier for landing 3+ Jokers/Super Jokers on one spin. */
export function jokerScatterMult(reels: ReelSymbol[]): number {
  const count = reels.filter(s => s.type === "joker" || s.type === "super-joker").length;
  if (count >= 5) return 5;
  if (count === 4) return 2;
  if (count === 3) return 0.5;
  return 0;
}

/** Find unmarked [row, col] cells in a given column (or whole board if col === null). */
export function getPickableCells(marked: boolean[][], col: number | null): [number, number][] {
  const cells: [number, number][] = [];
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 5; c++) {
      if (col !== null && c !== col) continue;
      if (!marked[r][c]) cells.push([r, c]);
    }
  }
  return cells;
}

/**
 * Optimal smart pick for a Joker (allowedCol = 0..4) or Super Joker (allowedCol = null).
 * Maximizes immediate Slingo completions first, then line-completion proximity & intersections.
 */
export function bestWildPick(marked: boolean[][], allowedCol: number | null): [number, number] | null {
  const candidates = getPickableCells(marked, allowedCol);
  if (candidates.length === 0) return null;

  const baseSlingos = countSlingos(marked);
  let bestCell = candidates[0];
  let bestScore = -1;

  for (const [r, c] of candidates) {
    marked[r][c] = true;
    const newSlingos = countSlingos(marked);
    let score = (newSlingos - baseSlingos) * 1000;

    // Reward pushing nearly-complete lines (4/5 > 3/5 > 2/5 > 1/5)
    for (const line of SLINGO_LINES) {
      let includes = false;
      let filled = 0;
      for (const [lr, lc] of line) {
        if (lr === r && lc === c) includes = true;
        if (marked[lr][lc]) filled++;
      }
      if (includes) {
        score += filled === 5 ? 500 : filled === 4 ? 120 : filled === 3 ? 28 : filled === 2 ? 7 : 2;
      }
    }
    marked[r][c] = false;

    if (score > bestScore) {
      bestScore = score;
      bestCell = [r, c];
    }
  }

  return bestCell;
}

export interface SpinResolution {
  nextMarked: boolean[][];
  autoMatched: [number, number][];
  pendingPicks: { col: number | null; kind: "joker" | "super-joker" }[];
  freeSpinsWon: number;
  instantBonusCredits: number;
  jokerScatterCount: number;
  devilsCount: number;
}

/** Apply automatic matches, coins, free spins, and queue any wild picks for a spin. */
export function resolveSpin(
  card: number[][],
  marked: boolean[][],
  reels: ReelSymbol[],
  bet: number
): SpinResolution {
  const nextMarked = cloneMarked(marked);
  const autoMatched: [number, number][] = [];
  const pendingPicks: { col: number | null; kind: "joker" | "super-joker" }[] = [];
  let freeSpinsWon = 0;
  let instantBonusCredits = 0;
  let devilsCount = 0;

  // 1. Apply direct number matches first so Jokers see the updated board!
  for (let c = 0; c < 5; c++) {
    const sym = reels[c];
    if (sym.type === "number") {
      for (let r = 0; r < 5; r++) {
        if (card[r][c] === sym.value && !nextMarked[r][c]) {
          nextMarked[r][c] = true;
          autoMatched.push([r, c]);
        }
      }
    }
  }

  // 2. Process specials (Free Spin, Cash Coin, Devil, Joker, Super Joker)
  for (let c = 0; c < 5; c++) {
    const sym = reels[c];
    if (sym.type === "free-spin") {
      freeSpinsWon++;
    } else if (sym.type === "coin") {
      instantBonusCredits += Math.max(1, Math.floor(bet * 0.2));
    } else if (sym.type === "devil") {
      devilsCount++;
    } else if (sym.type === "joker") {
      // If column is already full, convert Joker to a small instant cash bonus
      if (getPickableCells(nextMarked, c).length > 0) {
        pendingPicks.push({ col: c, kind: "joker" });
      } else {
        instantBonusCredits += Math.max(1, Math.floor(bet * 0.2));
      }
    } else if (sym.type === "super-joker") {
      if (getPickableCells(nextMarked, null).length > 0) {
        pendingPicks.push({ col: null, kind: "super-joker" });
      } else {
        instantBonusCredits += Math.max(1, Math.floor(bet * 0.5));
      }
    }
  }

  // 3. 3+ Jokers/Super Jokers scatter bonus
  const scatterMult = jokerScatterMult(reels);
  if (scatterMult > 0) {
    instantBonusCredits += Math.floor(scatterMult * bet);
  }

  // Put column Jokers before Super Jokers so column-restricted picks happen first
  pendingPicks.sort((a, b) => (a.col === null ? 1 : 0) - (b.col === null ? 1 : 0));

  return {
    nextMarked,
    autoMatched,
    pendingPicks,
    freeSpinsWon,
    instantBonusCredits,
    jokerScatterCount: scatterMult > 0 ? reels.filter(s => s.type === "joker" || s.type === "super-joker").length : 0,
    devilsCount,
  };
}

/**
 * Dynamically price 1 Extra Spin based on Monte Carlo expected gain from the current board,
 * with a fair ~6% house margin (never less than `bet`).
 */
export function calculateExtraSpinPrice(card: number[][], marked: boolean[][], bet: number): number {
  const currentPayout = ladderPayout(countSlingos(marked), bet);
  const trials = 260;
  let totalGain = 0;

  for (let t = 0; t < trials; t++) {
    const reels = spinReels(false); // Extra spins don't award free spins
    const res = resolveSpin(card, marked, reels, bet);
    const simMarked = res.nextMarked;
    let bonus = res.instantBonusCredits;

    for (const pick of res.pendingPicks) {
      const cell = bestWildPick(simMarked, pick.col);
      if (cell) {
        simMarked[cell[0]][cell[1]] = true;
      } else {
        bonus += Math.max(1, Math.floor(bet * 0.5));
      }
    }
    const afterPayout = ladderPayout(countSlingos(simMarked), bet);
    totalGain += (afterPayout - currentPayout) + bonus;
  }

  const expectedGain = totalGain / trials;
  return Math.max(bet, Math.ceil(expectedGain / 0.94));
}
