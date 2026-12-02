/**
 * Shared poker helpers: deck, 5-card hand evaluation, best-of-7, comparison.
 * Used by the poker variants under src/app/games/poker/.
 */
import { PokerCard } from "@/types";

export const SUITS: PokerCard["suit"][] = ["♠", "♥", "♦", "♣"];
export const VALUES = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"];
const NUMERIC: Record<string, number> = {
  "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7, "8": 8, "9": 9,
  "10": 10, J: 11, Q: 12, K: 13, A: 14,
};

export const JOKER_CARD: PokerCard = { suit: "★", value: "JKR", numericValue: 0 };
export const isJoker = (c: PokerCard) => c.value === "JKR";

/** Fresh 52-card deck (or 53-card with Joker), Fisher–Yates shuffled. */
export function makeDeck(withJoker = false): PokerCard[] {
  const deck: PokerCard[] = [];
  for (const suit of SUITS)
    for (const value of VALUES)
      deck.push({ suit, value, numericValue: NUMERIC[value] });
  if (withJoker) deck.push({ ...JOKER_CARD });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export const isRed = (c: PokerCard) => c.suit === "♥" || c.suit === "♦";

// ── Hand categories ──────────────────────────────────

export enum Cat {
  HighCard = 0,
  Pair,
  TwoPair,
  Trips,
  Straight,
  Flush,
  FullHouse,
  Quads,
  StraightFlush,
  RoyalFlush,
}

export const CAT_NAMES: Record<Cat, string> = {
  [Cat.HighCard]: "HIGH CARD",
  [Cat.Pair]: "PAIR",
  [Cat.TwoPair]: "TWO PAIR",
  [Cat.Trips]: "THREE OF A KIND",
  [Cat.Straight]: "STRAIGHT",
  [Cat.Flush]: "FLUSH",
  [Cat.FullHouse]: "FULL HOUSE",
  [Cat.Quads]: "FOUR OF A KIND",
  [Cat.StraightFlush]: "STRAIGHT FLUSH",
  [Cat.RoyalFlush]: "ROYAL FLUSH",
};

export interface HandRank {
  cat: Cat;
  name: string;
  /** Tiebreak values, most significant first (e.g. pair rank, then kickers). */
  ranks: number[];
  /** The five cards that make the hand (for best-of-7). */
  cards: PokerCard[];
}

const RANK_NAMES: Record<number, string> = {
  2: "TWOS", 3: "THREES", 4: "FOURS", 5: "FIVES", 6: "SIXES", 7: "SEVENS", 8: "EIGHTS",
  9: "NINES", 10: "TENS", 11: "JACKS", 12: "QUEENS", 13: "KINGS", 14: "ACES",
};
const HIGH_NAMES: Record<number, string> = {
  2: "2", 3: "3", 4: "4", 5: "5", 6: "6", 7: "7", 8: "8", 9: "9", 10: "10",
  11: "JACK", 12: "QUEEN", 13: "KING", 14: "ACE",
};

/** Evaluate exactly five cards. Handles the A-2-3-4-5 wheel. */
export function evaluate5(cards: PokerCard[]): HandRank {
  const vals = cards.map(c => c.numericValue).sort((a, b) => b - a);
  const flush = cards.every(c => c.suit === cards[0].suit);

  const counts = new Map<number, number>();
  for (const v of vals) counts.set(v, (counts.get(v) ?? 0) + 1);
  // Groups sorted by count desc, then rank desc
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const byGroup = groups.map(([v]) => v);

  const distinct = counts.size === 5;
  let straightHigh = 0;
  if (distinct && vals[0] - vals[4] === 4) straightHigh = vals[0];
  if (distinct && vals[0] === 14 && vals[1] === 5) straightHigh = 5; // wheel

  const make = (cat: Cat, ranks: number[], name = CAT_NAMES[cat]): HandRank => ({ cat, name, ranks, cards });

  if (straightHigh && flush) {
    return straightHigh === 14
      ? make(Cat.RoyalFlush, [14])
      : make(Cat.StraightFlush, [straightHigh]);
  }
  if (groups[0][1] === 4) return make(Cat.Quads, byGroup, `FOUR ${RANK_NAMES[byGroup[0]]}`);
  if (groups[0][1] === 3 && groups[1][1] === 2) return make(Cat.FullHouse, byGroup);
  if (flush) return make(Cat.Flush, vals);
  if (straightHigh) return make(Cat.Straight, [straightHigh]);
  if (groups[0][1] === 3) return make(Cat.Trips, byGroup, `THREE ${RANK_NAMES[byGroup[0]]}`);
  if (groups[0][1] === 2 && groups[1][1] === 2) return make(Cat.TwoPair, byGroup);
  if (groups[0][1] === 2) return make(Cat.Pair, byGroup, `PAIR OF ${RANK_NAMES[byGroup[0]]}`);
  return make(Cat.HighCard, vals, `${HIGH_NAMES[vals[0]]} HIGH`);
}

/** Positive if a beats b, negative if b beats a, 0 for a tie. */
export function compareHands(a: HandRank, b: HandRank): number {
  if (a.cat !== b.cat) return a.cat - b.cat;
  for (let i = 0; i < Math.max(a.ranks.length, b.ranks.length); i++) {
    const d = (a.ranks[i] ?? 0) - (b.ranks[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Best five-card hand from 5–7 cards. */
export function bestHand(cards: PokerCard[]): HandRank {
  if (cards.length === 5) return evaluate5(cards);
  let best: HandRank | null = null;
  const n = cards.length;
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let c = b + 1; c < n; c++)
        for (let d = c + 1; d < n; d++)
          for (let e = d + 1; e < n; e++) {
            const h = evaluate5([cards[a], cards[b], cards[c], cards[d], cards[e]]);
            if (!best || compareHands(h, best) > 0) best = h;
          }
  return best!;
}

/** Showdown text from the player's point of view, e.g. "YOUR FLUSH BEATS DEALER'S STRAIGHT". */
export function showdownText(player: HandRank, dealer: HandRank, playerWon: boolean): string {
  const [w, l, who] = playerWon ? [player, dealer, "YOUR"] : [dealer, player, "DEALER'S"];
  return w.name === l.name
    ? `${who} ${w.name} WINS ON KICKER`
    : `${who} ${w.name} BEATS ${playerWon ? "DEALER'S" : "YOUR"} ${l.name}`;
}

// ── Four Card Poker evaluation ───────────────────────

export enum Cat4 {
  HighCard = 0,
  Pair,
  TwoPair,
  Straight,
  Flush,
  Trips,
  StraightFlush,
  Quads,
}

export interface HandRank4 {
  cat: Cat4;
  name: string;
  ranks: number[];
  cards: PokerCard[];
}

/** Evaluate exactly four cards using official Four Card Poker rankings. */
export function evaluate4(cards: PokerCard[]): HandRank4 {
  const vals = cards.map(c => c.numericValue).sort((a, b) => b - a);
  const flush = cards.every(c => c.suit === cards[0].suit);

  const counts = new Map<number, number>();
  for (const v of vals) counts.set(v, (counts.get(v) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const byGroup = groups.map(([v]) => v);

  const distinct = counts.size === 4;
  let straightHigh = 0;
  if (distinct && vals[0] - vals[3] === 3) straightHigh = vals[0];
  if (distinct && vals[0] === 14 && vals[1] === 4) straightHigh = 4; // A-2-3-4 wheel

  const make = (cat: Cat4, ranks: number[], name: string): HandRank4 => ({ cat, name, ranks, cards });

  if (groups[0][1] === 4) return make(Cat4.Quads, byGroup, `FOUR ${RANK_NAMES[byGroup[0]]}`);
  if (straightHigh && flush) return make(Cat4.StraightFlush, [straightHigh], "STRAIGHT FLUSH");
  if (groups[0][1] === 3) return make(Cat4.Trips, byGroup, `THREE ${RANK_NAMES[byGroup[0]]}`);
  if (flush) return make(Cat4.Flush, vals, "FLUSH");
  if (straightHigh) return make(Cat4.Straight, [straightHigh], "STRAIGHT");
  if (groups[0][1] === 2 && groups[1][1] === 2) return make(Cat4.TwoPair, byGroup, "TWO PAIR");
  if (groups[0][1] === 2) return make(Cat4.Pair, byGroup, `PAIR OF ${RANK_NAMES[byGroup[0]]}`);
  return make(Cat4.HighCard, vals, `${HIGH_NAMES[vals[0]]} HIGH`);
}

export function compareHands4(a: HandRank4, b: HandRank4): number {
  if (a.cat !== b.cat) return a.cat - b.cat;
  for (let i = 0; i < Math.max(a.ranks.length, b.ranks.length); i++) {
    const d = (a.ranks[i] ?? 0) - (b.ranks[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Best four-card hand from 4–6 cards. */
export function bestHand4(cards: PokerCard[]): HandRank4 {
  if (cards.length === 4) return evaluate4(cards);
  let best: HandRank4 | null = null;
  const n = cards.length;
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let c = b + 1; c < n; c++)
        for (let d = c + 1; d < n; d++) {
          const h = evaluate4([cards[a], cards[b], cards[c], cards[d]]);
          if (!best || compareHands4(h, best) > 0) best = h;
        }
  return best!;
}

export function showdownText4(player: HandRank4, dealer: HandRank4, playerWon: boolean): string {
  const [w, l, who] = playerWon ? [player, dealer, "YOUR"] : [dealer, player, "DEALER'S"];
  return w.name === l.name
    ? `${who} ${w.name} WINS ON KICKER`
    : `${who} ${w.name} BEATS ${playerWon ? "DEALER'S" : "YOUR"} ${l.name}`;
}
