/**
 * Pai Gow Poker hand evaluation (53-card deck with semi-wild "bug" Joker)
 * and standard casino House Way 7-card splitter.
 */
import { PokerCard } from "@/types";
import { Cat, evaluate5, isJoker } from "@/lib/poker";

export enum PaiGowCat {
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
  FiveAces,
}

export interface PaiGowRank {
  cat: PaiGowCat;
  name: string;
  ranks: number[];
  cards: PokerCard[];
}

const RANK_NAMES: Record<number, string> = {
  2: "TWOS", 3: "THREES", 4: "FOURS", 5: "FIVES", 6: "SIXES", 7: "SEVENS", 8: "EIGHTS",
  9: "NINES", 10: "TENS", 11: "JACKS", 12: "QUEENS", 13: "KINGS", 14: "ACES",
};
const SHORT_NAMES: Record<number, string> = {
  2: "2", 3: "3", 4: "4", 5: "5", 6: "6", 7: "7", 8: "8", 9: "9", 10: "10",
  11: "J", 12: "Q", 13: "K", 14: "A",
};

/** Positive if a beats b, negative if b beats a, 0 for exact tie ("copy"). */
export function comparePaiGow(a: PaiGowRank, b: PaiGowRank): number {
  if (a.cat !== b.cat) return a.cat - b.cat;
  for (let i = 0; i < Math.max(a.ranks.length, b.ranks.length); i++) {
    const d = (a.ranks[i] ?? 0) - (b.ranks[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Sort 7 cards descending for clean display (Joker treated as Ace-high). */
export function sortPaiGowCards(cards: PokerCard[]): PokerCard[] {
  return [...cards].sort((a, b) => {
    const va = isJoker(a) ? 15 : a.numericValue;
    const vb = isJoker(b) ? 15 : b.numericValue;
    return vb - va;
  });
}

/** Evaluate a 2-card Low hand (Joker always plays as an Ace). */
export function evaluateLow(cards: PokerCard[]): PaiGowRank {
  const vals = cards.map(c => (isJoker(c) ? 14 : c.numericValue)).sort((a, b) => b - a);
  if (vals[0] === vals[1]) {
    return {
      cat: PaiGowCat.Pair,
      name: `PAIR OF ${RANK_NAMES[vals[0]]}`,
      ranks: [vals[0]],
      cards,
    };
  }
  return {
    cat: PaiGowCat.HighCard,
    name: `${SHORT_NAMES[vals[0]]}-${SHORT_NAMES[vals[1]]} HIGH`,
    ranks: vals,
    cards,
  };
}

/** Highest straight high (5..14) achievable by 4 distinct natural ranks + 1 Joker, or 0. */
function bestBugStraightHigh(vals: number[]): number {
  if (new Set(vals).size !== 4) return 0;
  for (let high = 14; high >= 5; high--) {
    const target = high === 5
      ? new Set([14, 5, 4, 3, 2])
      : new Set([high, high - 1, high - 2, high - 3, high - 4]);
    if (vals.every(v => target.has(v))) return high;
  }
  return 0;
}

/** Evaluate a 5-card High hand with Pai Gow "bug" Joker rules. */
export function evaluateHigh(cards: PokerCard[]): PaiGowRank {
  const naturals = cards.filter(c => !isJoker(c));
  if (naturals.length === 5) {
    const h = evaluate5(cards);
    return { cat: h.cat as unknown as PaiGowCat, name: h.name, ranks: h.ranks, cards };
  }

  // Bug Joker present (4 naturals + 1 Joker)
  const candidates: PaiGowRank[] = [];
  const vals = naturals.map(c => c.numericValue);

  // Role A: Joker plays as an Ace (can make Five Aces, Quads, Full House, Trips, Two Pair, Pair, Ace High)
  if (vals.every(v => v === 14)) {
    candidates.push({ cat: PaiGowCat.FiveAces, name: "FIVE ACES", ranks: [14], cards });
  } else {
    const asAce = evaluate5([...naturals, { suit: "★", value: "A", numericValue: 14 }]);
    candidates.push({ cat: asAce.cat as unknown as PaiGowCat, name: asAce.name, ranks: asAce.ranks, cards });
  }

  // Role B: Complete Flush / Straight Flush / Royal Flush when all 4 naturals share a suit
  const suited = naturals.every(c => c.suit === naturals[0].suit);
  if (suited) {
    const sfHigh = bestBugStraightHigh(vals);
    if (sfHigh === 14) {
      candidates.push({ cat: PaiGowCat.RoyalFlush, name: "ROYAL FLUSH", ranks: [14], cards });
    } else if (sfHigh > 0) {
      candidates.push({ cat: PaiGowCat.StraightFlush, name: "STRAIGHT FLUSH", ranks: [sfHigh], cards });
    } else {
      // Joker takes the highest unused rank of the suit (Ace, or King if natural Ace present, etc.)
      const used = new Set(vals);
      let fill = 14;
      while (used.has(fill)) fill--;
      const flushRanks = [...vals, fill].sort((a, b) => b - a);
      candidates.push({ cat: PaiGowCat.Flush, name: "FLUSH", ranks: flushRanks, cards });
    }
  }

  // Role C: Complete Straight
  const stHigh = bestBugStraightHigh(vals);
  if (stHigh > 0) {
    candidates.push({ cat: PaiGowCat.Straight, name: "STRAIGHT", ranks: [stHigh], cards });
  }

  return candidates.reduce((best, cur) => (comparePaiGow(cur, best) > 0 ? cur : best));
}

export function isValidSplit(high5: PokerCard[], low2: PokerCard[]): boolean {
  return comparePaiGow(evaluateHigh(high5), evaluateLow(low2)) > 0;
}

export interface PaiGowSplit {
  lowIndices: [number, number];
  highCards: PokerCard[];
  lowCards: PokerCard[];
  high: PaiGowRank;
  low: PaiGowRank;
}

function pickBestLow(splits: PaiGowSplit[]): PaiGowSplit {
  return splits.reduce((best, cur) => {
    const dl = comparePaiGow(cur.low, best.low);
    if (dl !== 0) return dl > 0 ? cur : best;
    return comparePaiGow(cur.high, best.high) > 0 ? cur : best;
  });
}

function pickBestHigh(splits: PaiGowSplit[]): PaiGowSplit {
  return splits.reduce((best, cur) => {
    const dh = comparePaiGow(cur.high, best.high);
    if (dh !== 0) return dh > 0 ? cur : best;
    return comparePaiGow(cur.low, best.low) > 0 ? cur : best;
  });
}

/** Standard casino House Way split for any 7-card Pai Gow hand. */
export function houseWaySplit(cards: PokerCard[]): PaiGowSplit {
  const valid: PaiGowSplit[] = [];
  for (let i = 0; i < 7; i++) {
    for (let j = i + 1; j < 7; j++) {
      const lowCards = [cards[i], cards[j]];
      const highCards = cards.filter((_, idx) => idx !== i && idx !== j);
      const high = evaluateHigh(highCards);
      const low = evaluateLow(lowCards);
      if (comparePaiGow(high, low) > 0) {
        valid.push({ lowIndices: [i, j], highCards, lowCards, high, low });
      }
    }
  }

  const maxHighCat = Math.max(...valid.map(s => s.high.cat));

  // 1. Five Aces: keep Five Aces only if Pair of Kings is available in Low; else split into 3 Aces + Pair of Aces
  if (maxHighCat === PaiGowCat.FiveAces) {
    const fiveWithKings = valid.filter(
      s => s.high.cat === PaiGowCat.FiveAces && s.low.cat === PaiGowCat.Pair && s.low.ranks[0] === 13
    );
    if (fiveWithKings.length) return pickBestLow(fiveWithKings);
    const splitAces = valid.filter(s => s.high.cat === PaiGowCat.Trips && s.low.cat === PaiGowCat.Pair && s.low.ranks[0] === 14);
    if (splitAces.length) return pickBestLow(splitAces);
  }

  // 2. Straight Flush / Royal Flush / Flush / Straight (when no Full House or Quads)
  if (
    maxHighCat === PaiGowCat.RoyalFlush ||
    maxHighCat === PaiGowCat.StraightFlush ||
    maxHighCat === PaiGowCat.Flush ||
    maxHighCat === PaiGowCat.Straight
  ) {
    // If we can play Straight+ in High AND Pair in Low, always take it
    const madePlusPair = valid.filter(s => s.high.cat >= PaiGowCat.Straight && s.low.cat === PaiGowCat.Pair);
    if (madePlusPair.length) return pickBestLow(madePlusPair);
    // Otherwise keep Straight/Flush/SF in High and maximize the 2-card Low
    const madeHigh = valid.filter(s => s.high.cat >= PaiGowCat.Straight);
    if (madeHigh.length) return pickBestLow(madeHigh);
  }

  // 3. Four of a Kind
  if (maxHighCat === PaiGowCat.Quads) {
    const quadsPlusPair = valid.filter(s => s.high.cat === PaiGowCat.Quads && s.low.cat === PaiGowCat.Pair);
    if (quadsPlusPair.length) return pickBestLow(quadsPlusPair);

    const bestQuad = pickBestLow(valid.filter(s => s.high.cat === PaiGowCat.Quads));
    const quadRank = bestQuad.high.ranks[0];
    if (quadRank <= 6) return bestQuad;
    if (quadRank <= 10 && bestQuad.low.ranks[0] >= 13) return bestQuad;
    // Split Jacks–Aces (and 7s–10s without King/Ace in low) into Pair + Pair
    const pairPair = valid.filter(s => s.high.cat === PaiGowCat.Pair && s.low.cat === PaiGowCat.Pair);
    if (pairPair.length) return pickBestLow(pairPair);
    return bestQuad;
  }

  // 4. Full House (always split: Trips in High, highest Pair in Low)
  if (maxHighCat === PaiGowCat.FullHouse) {
    const tripsPlusPair = valid.filter(s => s.high.cat === PaiGowCat.Trips && s.low.cat === PaiGowCat.Pair);
    if (tripsPlusPair.length) return pickBestLow(tripsPlusPair);
  }

  // 5. Three of a Kind
  if (maxHighCat === PaiGowCat.Trips) {
    const bestTrips = pickBestLow(valid.filter(s => s.high.cat === PaiGowCat.Trips));
    // Trips of Aces: split into Pair of Aces in High + Ace & highest card in Low
    if (bestTrips.high.ranks[0] === 14) {
      const splitAces = valid.filter(
        s => s.high.cat === PaiGowCat.Pair && s.high.ranks[0] === 14 && s.low.ranks[0] === 14
      );
      if (splitAces.length) return pickBestLow(splitAces);
    }
    return bestTrips;
  }

  // 6. Two Pair (or Three Pairs)
  if (maxHighCat === PaiGowCat.TwoPair) {
    // Three pairs: keep lower two pairs in High, put highest pair in Low
    const threePairs = valid.filter(s => s.high.cat === PaiGowCat.TwoPair && s.low.cat === PaiGowCat.Pair);
    if (threePairs.length) return pickBestLow(threePairs);

    const keepTwo = pickBestLow(valid.filter(s => s.high.cat === PaiGowCat.TwoPair));
    const [hp, lp] = keepTwo.high.ranks;
    const lowHasAce = keepTwo.low.ranks[0] === 14;
    const shouldKeepTogether =
      (hp <= 6 && lowHasAce) ||
      (hp <= 10 && lp <= 6 && lowHasAce);

    if (shouldKeepTogether) return keepTwo;
    const splitPairs = valid.filter(s => s.high.cat === PaiGowCat.Pair && s.low.cat === PaiGowCat.Pair);
    if (splitPairs.length) return pickBestLow(splitPairs);
    return keepTwo;
  }

  // 7. One Pair: keep pair in High, maximize 2-card Low
  if (maxHighCat === PaiGowCat.Pair) {
    return pickBestLow(valid.filter(s => s.high.cat === PaiGowCat.Pair));
  }

  // 8. High Card: highest card in High, 2nd & 3rd highest in Low
  return pickBestLow(valid.length ? valid : [pickBestHigh(valid)]);
}

/** EZ Pai Gow rule: dealer's 5-card High hand is Queen-High (automatic push). */
export function isDealerQueenHigh(dealerHigh: PaiGowRank): boolean {
  return dealerHigh.cat === PaiGowCat.HighCard && dealerHigh.ranks[0] === 12;
}

// Re-export Cat for convenience
export { Cat };
