/**
 * Video poker pay tables and evaluators.
 * `pays` is the total return per credit bet (1 = bet back / push), matching
 * standard video poker pay tables.
 */
import { PokerCard } from "@/types";
import { Cat, evaluate5, isJoker } from "@/lib/poker";

export interface PayRow { label: string; pays: number }
export interface VPResult { label: string; pays: number }

export interface VideoPokerVariant {
  /** Session `game` id sent to /api/game-session */
  gameId: string;
  title: string;
  paytable: PayRow[];
  evaluate: (hand: PokerCard[]) => VPResult;
  isWild?: (card: PokerCard) => boolean;
  /** Use a 53-card deck with one Joker */
  useJoker?: boolean;
  /** Return multiple at or above which the big win effect plays */
  bigWinPays: number;
}

const NO_WIN: VPResult = { label: "NO WIN", pays: 0 };

// ── Jacks or Better (9/6 full pay) ───────────────────

const JOB_TABLE: PayRow[] = [
  { label: "ROYAL FLUSH", pays: 800 },
  { label: "STRAIGHT FLUSH", pays: 50 },
  { label: "FOUR OF A KIND", pays: 25 },
  { label: "FULL HOUSE", pays: 9 },
  { label: "FLUSH", pays: 6 },
  { label: "STRAIGHT", pays: 4 },
  { label: "THREE OF A KIND", pays: 3 },
  { label: "TWO PAIR", pays: 2 },
  { label: "JACKS OR BETTER", pays: 1 },
];
const pay = (table: PayRow[], label: string): VPResult =>
  ({ label, pays: table.find(r => r.label === label)!.pays });

function evaluateJacks(hand: PokerCard[]): VPResult {
  const h = evaluate5(hand);
  switch (h.cat) {
    case Cat.RoyalFlush:    return pay(JOB_TABLE, "ROYAL FLUSH");
    case Cat.StraightFlush: return pay(JOB_TABLE, "STRAIGHT FLUSH");
    case Cat.Quads:         return pay(JOB_TABLE, "FOUR OF A KIND");
    case Cat.FullHouse:     return pay(JOB_TABLE, "FULL HOUSE");
    case Cat.Flush:         return pay(JOB_TABLE, "FLUSH");
    case Cat.Straight:      return pay(JOB_TABLE, "STRAIGHT");
    case Cat.Trips:         return pay(JOB_TABLE, "THREE OF A KIND");
    case Cat.TwoPair:       return pay(JOB_TABLE, "TWO PAIR");
    case Cat.Pair:          return h.ranks[0] >= 11 ? pay(JOB_TABLE, "JACKS OR BETTER") : NO_WIN;
    default:                return NO_WIN;
  }
}

export const JACKS_OR_BETTER: VideoPokerVariant = {
  gameId: "poker",
  title: "JACKS OR BETTER",
  paytable: JOB_TABLE,
  evaluate: evaluateJacks,
  bigWinPays: 9,
};

// ── Deuces Wild ("Not So Ugly Ducks" table, ~99.7% RTP) ──

const DW_TABLE: PayRow[] = [
  { label: "NATURAL ROYAL FLUSH", pays: 800 },
  { label: "FOUR DEUCES", pays: 200 },
  { label: "WILD ROYAL FLUSH", pays: 25 },
  { label: "FIVE OF A KIND", pays: 16 },
  { label: "STRAIGHT FLUSH", pays: 10 },
  { label: "FOUR OF A KIND", pays: 4 },
  { label: "FULL HOUSE", pays: 4 },
  { label: "FLUSH", pays: 3 },
  { label: "STRAIGHT", pays: 2 },
  { label: "THREE OF A KIND", pays: 1 },
];

const isDeuce = (c: PokerCard) => c.numericValue === 2;

/** Can the natural (non-wild) values fill a 5-card straight using wilds? */
function canStraight(vals: number[]): boolean {
  if (new Set(vals).size !== vals.length) return false;
  if (vals.length === 0) return true;
  const fits = (vs: number[]) => Math.max(...vs) - Math.min(...vs) <= 4;
  return fits(vals) || (vals.includes(14) && fits(vals.map(v => (v === 14 ? 1 : v))));
}

function evaluateDeuces(hand: PokerCard[]): VPResult {
  const naturals = hand.filter(c => !isDeuce(c));
  const wilds = 5 - naturals.length;
  const vals = naturals.map(c => c.numericValue);
  const counts = new Map<number, number>();
  for (const v of vals) counts.set(v, (counts.get(v) ?? 0) + 1);
  const maxCount = Math.max(0, ...counts.values());
  const pairs = [...counts.values()].filter(n => n === 2).length;

  const flush = naturals.every(c => c.suit === naturals[0]?.suit);
  const straight = canStraight(vals);
  const royalRanks = vals.every(v => v >= 10);

  if (wilds === 0 && flush && straight && royalRanks) return pay(DW_TABLE, "NATURAL ROYAL FLUSH");
  if (wilds === 4)                                    return pay(DW_TABLE, "FOUR DEUCES");
  if (flush && straight && royalRanks)                return pay(DW_TABLE, "WILD ROYAL FLUSH");
  if (maxCount + wilds >= 5)                          return pay(DW_TABLE, "FIVE OF A KIND");
  if (flush && straight)                              return pay(DW_TABLE, "STRAIGHT FLUSH");
  if (maxCount + wilds >= 4)                          return pay(DW_TABLE, "FOUR OF A KIND");
  if ((maxCount === 3 && pairs === 1) || (wilds === 1 && pairs === 2))
                                                      return pay(DW_TABLE, "FULL HOUSE");
  if (flush)                                          return pay(DW_TABLE, "FLUSH");
  if (straight)                                       return pay(DW_TABLE, "STRAIGHT");
  if (maxCount + wilds >= 3)                          return pay(DW_TABLE, "THREE OF A KIND");
  return NO_WIN;
}

export const DEUCES_WILD: VideoPokerVariant = {
  gameId: "deuces-wild",
  title: "DEUCES WILD",
  paytable: DW_TABLE,
  evaluate: evaluateDeuces,
  isWild: isDeuce,
  bigWinPays: 10,
};

// ── Joker Poker (Kings or Better, 53-card deck) ──────

const JP_TABLE: PayRow[] = [
  { label: "NATURAL ROYAL FLUSH", pays: 800 },
  { label: "FIVE OF A KIND", pays: 200 },
  { label: "JOKER ROYAL FLUSH", pays: 100 },
  { label: "STRAIGHT FLUSH", pays: 50 },
  { label: "FOUR OF A KIND", pays: 20 },
  { label: "FULL HOUSE", pays: 7 },
  { label: "FLUSH", pays: 5 },
  { label: "STRAIGHT", pays: 3 },
  { label: "THREE OF A KIND", pays: 2 },
  { label: "TWO PAIR", pays: 1 },
  { label: "KINGS OR BETTER", pays: 1 },
];

function evaluateJokerPoker(hand: PokerCard[]): VPResult {
  const naturals = hand.filter(c => !isJoker(c));
  const wilds = 5 - naturals.length;

  if (wilds === 0) {
    const h = evaluate5(hand);
    switch (h.cat) {
      case Cat.RoyalFlush:    return pay(JP_TABLE, "NATURAL ROYAL FLUSH");
      case Cat.StraightFlush: return pay(JP_TABLE, "STRAIGHT FLUSH");
      case Cat.Quads:         return pay(JP_TABLE, "FOUR OF A KIND");
      case Cat.FullHouse:     return pay(JP_TABLE, "FULL HOUSE");
      case Cat.Flush:         return pay(JP_TABLE, "FLUSH");
      case Cat.Straight:      return pay(JP_TABLE, "STRAIGHT");
      case Cat.Trips:         return pay(JP_TABLE, "THREE OF A KIND");
      case Cat.TwoPair:       return pay(JP_TABLE, "TWO PAIR");
      case Cat.Pair:          return h.ranks[0] >= 13 ? pay(JP_TABLE, "KINGS OR BETTER") : NO_WIN;
      default:                return NO_WIN;
    }
  }

  const vals = naturals.map(c => c.numericValue);
  const counts = new Map<number, number>();
  for (const v of vals) counts.set(v, (counts.get(v) ?? 0) + 1);
  const maxCount = Math.max(0, ...counts.values());
  const pairs = [...counts.values()].filter(n => n === 2).length;

  const flush = naturals.every(c => c.suit === naturals[0]?.suit);
  const straight = canStraight(vals);
  const royalRanks = vals.every(v => v >= 10);

  if (maxCount === 4)                    return pay(JP_TABLE, "FIVE OF A KIND");
  if (flush && straight && royalRanks)   return pay(JP_TABLE, "JOKER ROYAL FLUSH");
  if (flush && straight)                 return pay(JP_TABLE, "STRAIGHT FLUSH");
  if (maxCount === 3)                    return pay(JP_TABLE, "FOUR OF A KIND");
  if (pairs === 2)                       return pay(JP_TABLE, "FULL HOUSE");
  if (flush)                             return pay(JP_TABLE, "FLUSH");
  if (straight)                          return pay(JP_TABLE, "STRAIGHT");
  if (maxCount === 2)                    return pay(JP_TABLE, "THREE OF A KIND");
  if (vals.some(v => v >= 13))           return pay(JP_TABLE, "KINGS OR BETTER");
  return NO_WIN;
}

export const JOKER_POKER: VideoPokerVariant = {
  gameId: "joker-poker",
  title: "JOKER POKER",
  paytable: JP_TABLE,
  evaluate: evaluateJokerPoker,
  isWild: isJoker,
  useJoker: true,
  bigWinPays: 20,
};

// ── Double Double Bonus (9/6 full pay) ───────────────

const DDB_TABLE: PayRow[] = [
  { label: "ROYAL FLUSH", pays: 800 },
  { label: "FOUR ACES + 2/3/4", pays: 400 },
  { label: "FOUR ACES", pays: 160 },
  { label: "FOUR 2s–4s + A–4", pays: 160 },
  { label: "FOUR 2s–4s", pays: 80 },
  { label: "STRAIGHT FLUSH", pays: 50 },
  { label: "FOUR 5s–KINGS", pays: 50 },
  { label: "FULL HOUSE", pays: 9 },
  { label: "FLUSH", pays: 6 },
  { label: "STRAIGHT", pays: 4 },
  { label: "THREE OF A KIND", pays: 3 },
  { label: "TWO PAIR", pays: 1 },
  { label: "JACKS OR BETTER", pays: 1 },
];

function evaluateDDB(hand: PokerCard[]): VPResult {
  const h = evaluate5(hand);
  switch (h.cat) {
    case Cat.RoyalFlush:    return pay(DDB_TABLE, "ROYAL FLUSH");
    case Cat.StraightFlush: return pay(DDB_TABLE, "STRAIGHT FLUSH");
    case Cat.Quads: {
      const [quad, kicker] = h.ranks;
      if (quad === 14) return kicker <= 4 ? pay(DDB_TABLE, "FOUR ACES + 2/3/4") : pay(DDB_TABLE, "FOUR ACES");
      if (quad <= 4)   return (kicker === 14 || kicker <= 4) ? pay(DDB_TABLE, "FOUR 2s–4s + A–4") : pay(DDB_TABLE, "FOUR 2s–4s");
      return pay(DDB_TABLE, "FOUR 5s–KINGS");
    }
    case Cat.FullHouse:     return pay(DDB_TABLE, "FULL HOUSE");
    case Cat.Flush:         return pay(DDB_TABLE, "FLUSH");
    case Cat.Straight:      return pay(DDB_TABLE, "STRAIGHT");
    case Cat.Trips:         return pay(DDB_TABLE, "THREE OF A KIND");
    case Cat.TwoPair:       return pay(DDB_TABLE, "TWO PAIR");
    case Cat.Pair:          return h.ranks[0] >= 11 ? pay(DDB_TABLE, "JACKS OR BETTER") : NO_WIN;
    default:                return NO_WIN;
  }
}

export const DOUBLE_DOUBLE_BONUS: VideoPokerVariant = {
  gameId: "double-double-bonus",
  title: "DOUBLE DOUBLE BONUS",
  paytable: DDB_TABLE,
  evaluate: evaluateDDB,
  bigWinPays: 50,
};
