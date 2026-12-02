"use client";
import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import BetSelector from "@/components/BetSelector";
import PlayingCard from "@/components/PlayingCard";
import PokerTableShell, { TableMessage, HandRow, BetSpot } from "@/components/PokerTableShell";
import { saveSession } from "@/lib/session";
import { useSessionUser } from "@/lib/useSessionUser";
import { playWin, playBigWin, playLose, playCardFlip, playChipClick } from "@/lib/sounds";
import { makeDeck, evaluate5, Cat, HandRank } from "@/lib/poker";
import { PokerCard } from "@/types";

// Mississippi Stud: place an Ante, receive 2 hole cards + 3 face-down community cards.
// Across 3 betting streets (3rd, 4th, 5th) you may Fold or bet 1×, 2×, or 3× your Ante.
// All bets on the table pay by the 5-card pay table below (6s–10s push, Jacks+ win).

const MIN_BET = 1;

interface PayEntry {
  id: string;
  label: string;
  pays: number; // 0 = push
  display: string;
}

const PAYS: PayEntry[] = [
  { id: "rf",    label: "Royal Flush",     pays: 500, display: "500:1" },
  { id: "sf",    label: "Straight Flush",  pays: 100, display: "100:1" },
  { id: "quads", label: "Four of a Kind",  pays: 40,  display: "40:1" },
  { id: "fh",    label: "Full House",      pays: 10,  display: "10:1" },
  { id: "flush", label: "Flush",           pays: 6,   display: "6:1" },
  { id: "st",    label: "Straight",        pays: 4,   display: "4:1" },
  { id: "trips", label: "Three of a Kind", pays: 3,   display: "3:1" },
  { id: "2p",    label: "Two Pair",        pays: 2,   display: "2:1" },
  { id: "job",   label: "Pair of Jacks+",  pays: 1,   display: "1:1" },
  { id: "mid",   label: "Pair of 6s–10s",  pays: 0,   display: "PUSH" },
];

function matchPay(h: HandRank): PayEntry | null {
  switch (h.cat) {
    case Cat.RoyalFlush:    return PAYS[0];
    case Cat.StraightFlush: return PAYS[1];
    case Cat.Quads:         return PAYS[2];
    case Cat.FullHouse:     return PAYS[3];
    case Cat.Flush:         return PAYS[4];
    case Cat.Straight:      return PAYS[5];
    case Cat.Trips:         return PAYS[6];
    case Cat.TwoPair:       return PAYS[7];
    case Cat.Pair:
      if (h.ranks[0] >= 11) return PAYS[8];
      if (h.ranks[0] >= 6)  return PAYS[9];
      return null;
    default:
      return null;
  }
}

type Phase = "betting" | "street3" | "street4" | "street5" | "result";
type SpotState = "open" | "won" | "lost" | "push" | "empty";

const THEME = {
  bg: "bg-orange-950",
  border: "border-orange-600",
  felt: "bg-gradient-to-b from-green-900 to-emerald-950",
  accent: "text-orange-300",
};

const STREET_LABELS: Record<"street3" | "street4" | "street5", { idx: number; name: string }> = {
  street3: { idx: 0, name: "3RD STREET" },
  street4: { idx: 1, name: "4TH STREET" },
  street5: { idx: 2, name: "5TH STREET" },
};

export default function MississippiStudPage() {
  const router = useRouter();
  const user = useSessionUser();
  const [ante, setAnte] = useState(10);
  const [phase, setPhase] = useState<Phase>("betting");
  const [player, setPlayer] = useState<PokerCard[]>([]);
  const [community, setCommunity] = useState<PokerCard[]>([]);
  const [shown, setShown] = useState(0);
  const [streetBets, setStreetBets] = useState<[number, number, number]>([0, 0, 0]);
  const [settled, setSettled] = useState<HandRank | null>(null);
  const [folded, setFolded] = useState(false);
  const [message, setMessage] = useState("SET YOUR ANTE AND DEAL!");
  const [sub, setSub] = useState<string | null>("Need 4× ante to cover 1× per street · Pair of 6s–10s pushes, Jacks+ pays");
  const [winEffect, setWinEffect] = useState({ show: false, big: false });

  const record = useCallback(async (delta: number, result: string) => {
    if (!user) return;
    const res = await fetch("/api/game-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: user.id, game: "mississippi-stud", result, amount: delta }),
    });
    if (res.ok) {
      const { user: updated } = await res.json();
      saveSession(updated);
    }
  }, [user]);

  const totalAtRisk = phase === "betting" ? 0 : ante + streetBets[0] + streetBets[1] + streetBets[2];

  const deal = useCallback(() => {
    if (!user) return;
    if (ante < MIN_BET) { setMessage(`MINIMUM ANTE IS ${MIN_BET}!`); return; }
    if (user.balance < ante * 4) {
      setMessage(`NOT ENOUGH CREDITS — NEED ${(ante * 4).toLocaleString()} (4× ANTE) TO PLAY`);
      return;
    }
    const deck = makeDeck();
    setPlayer(deck.slice(0, 2));
    setCommunity(deck.slice(2, 5));
    setShown(0);
    setStreetBets([0, 0, 0]);
    setSettled(null);
    setFolded(false);
    setPhase("street3");
    setMessage("3RD STREET: FOLD [F]  or  BET 1× [1] · 2× [2] · 3× [3]");
    setSub("Bet applies to your final 5-card hand");
    Array.from({ length: 5 }, (_, i) => setTimeout(playCardFlip, i * 80));
  }, [user, ante]);

  const fold = useCallback(() => {
    if (phase !== "street3" && phase !== "street4" && phase !== "street5") return;
    const lost = ante + streetBets[0] + streetBets[1] + streetBets[2];
    setFolded(true);
    setPhase("result");
    setMessage(`FOLDED — -${lost.toLocaleString()} CREDITS`);
    setSub(null);
    playLose();
    record(-lost, "fold");
  }, [phase, ante, streetBets, record]);

  const settle = useCallback((finalBets: [number, number, number]) => {
    const hand = evaluate5([...player, ...community]);
    const entry = matchPay(hand);
    const totalStake = ante + finalBets[0] + finalBets[1] + finalBets[2];

    setSettled(hand);
    setPhase("result");

    if (entry && entry.pays > 0) {
      const delta = totalStake * entry.pays;
      const big = entry.pays >= 6;
      setMessage(`${hand.name}! ${totalStake.toLocaleString()} × ${entry.pays}:1 = +${delta.toLocaleString()} CREDITS`);
      setSub("All bets on the table pay!");
      if (big) playBigWin(); else playWin();
      setWinEffect({ show: true, big });
      record(delta, hand.name.toLowerCase());
    } else if (entry && entry.pays === 0) {
      setMessage(`${hand.name} — PUSH`);
      setSub("Pair of 6s–10s returns all bets");
      record(0, "push");
    } else {
      setMessage(`${hand.name} — -${totalStake.toLocaleString()} CREDITS`);
      setSub("Need a pair of 6s to push or Jacks+ to win");
      playLose();
      record(-totalStake, "lose");
    }
  }, [player, community, ante, record]);

  const canBetMult = useCallback((mult: number): boolean => {
    if (!user) return false;
    if (phase !== "street3" && phase !== "street4" && phase !== "street5") return false;
    const idx = STREET_LABELS[phase].idx;
    const remainingStreets = 2 - idx;
    return totalAtRisk + mult * ante + remainingStreets * ante <= user.balance;
  }, [user, phase, totalAtRisk, ante]);

  const betStreet = useCallback((mult: 1 | 2 | 3) => {
    if (phase !== "street3" && phase !== "street4" && phase !== "street5") return;
    if (!canBetMult(mult)) return;

    const idx = STREET_LABELS[phase].idx;
    const nextBets: [number, number, number] = [...streetBets] as [number, number, number];
    nextBets[idx] = ante * mult;
    setStreetBets(nextBets);
    playChipClick();
    playCardFlip();

    if (phase === "street3") {
      setShown(1);
      setPhase("street4");
      setMessage("4TH STREET: FOLD [F]  or  BET 1× [1] · 2× [2] · 3× [3]");
      setSub(null);
    } else if (phase === "street4") {
      setShown(2);
      setPhase("street5");
      setMessage("5TH STREET: FOLD [F]  or  BET 1× [1] · 2× [2] · 3× [3]");
      setSub(null);
    } else {
      setShown(3);
      setPhase("result");
      setMessage("REVEALING RIVER...");
      setSub(null);
      setTimeout(() => settle(nextBets), 320);
    }
  }, [phase, canBetMult, streetBets, ante, settle]);

  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.key === "Escape") { router.push("/games/poker"); return; }
      const readyToDeal = phase === "betting" || (phase === "result" && (settled !== null || folded));
      if (readyToDeal && e.code === "Space") { e.preventDefault(); deal(); return; }
      if (phase === "street3" || phase === "street4" || phase === "street5") {
        if (e.key === "0" || e.key.toLowerCase() === "f") fold();
        if (e.key === "1") betStreet(1);
        if (e.key === "2") betStreet(2);
        if (e.key === "3") betStreet(3);
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [phase, settled, folded, deal, fold, betStreet, router]);

  if (!user) return null;

  const deciding = phase === "street3" || phase === "street4" || phase === "street5";
  const matched = settled ? matchPay(settled) : null;

  const spotState = (amount: number): SpotState => {
    if (phase === "betting" || amount === 0) return "empty";
    if (folded) return "lost";
    if (settled) {
      if (matched && matched.pays > 0) return "won";
      if (matched && matched.pays === 0) return "push";
      return "lost";
    }
    return "open";
  };

  const visibleCards = player.length ? [...player, ...community.slice(0, shown)] : [];
  const badge = settled ? settled.name : visibleCards.length >= 2 ? partialName(visibleCards) : null;
  const highlightWin = !!(settled && matched && matched.pays > 0);

  return (
    <PokerTableShell
      user={user}
      title="MISSISSIPPI STUD"
      theme={THEME}
      winEffect={winEffect}
      onWinEffectDone={() => setWinEffect({ show: false, big: false })}
      headerRight={phase !== "betting" && (
        <span className="text-xs font-mono text-orange-200/80">
          TOTAL BET: <span className="text-yellow-300 font-black">{totalAtRisk.toLocaleString()}</span>
        </span>
      )}
      controls={
        deciding ? (
          <div className="flex flex-wrap justify-center gap-3">
            <button onClick={fold}
              className="px-6 py-6 rounded-2xl text-lg md:text-xl font-black bg-neutral-700 hover:bg-neutral-600 border-b-8 border-neutral-900 active:border-b-2 transition-all active:scale-95 shadow-xl">
              FOLD [F]
            </button>
            {([1, 2, 3] as const).map(m => (
              <button key={m} onClick={() => betStreet(m)} disabled={!canBetMult(m)}
                className="px-6 py-6 rounded-2xl text-lg md:text-xl font-black bg-orange-600 hover:bg-orange-500 border-b-8 border-orange-900 active:border-b-2 transition-all active:scale-95 shadow-xl disabled:opacity-40">
                {m}× ({(ante * m).toLocaleString()}) [{m}]
              </button>
            ))}
          </div>
        ) : phase === "result" && !settled && !folded ? null : (
          <>
            <BetSelector balance={Math.floor(user.balance / 4)} bet={ante} onChange={setAnte} disabled={false} />
            <button onClick={deal}
              disabled={ante < MIN_BET || user.balance < ante * 4}
              className="px-16 py-8 rounded-2xl text-3xl font-black tracking-wider bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-400 hover:to-orange-500 border-b-8 border-orange-900 active:border-b-2 transition-all active:scale-95 shadow-2xl disabled:opacity-50">
              DEAL [SPACE]
            </button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-5">
        <HandRow label="Community">
          {[0, 1, 2].map(i => (
            <PlayingCard key={i} card={community[i] ?? null} faceDown={!!community[i] && i >= shown}
              backClass="bg-orange-800 border-orange-500" highlight={highlightWin} />
          ))}
        </HandRow>

        <div className="flex justify-center gap-3 md:gap-5 flex-wrap">
          <BetSpot label="Ante" amount={phase === "betting" ? 0 : ante} state={spotState(phase === "betting" ? 0 : ante)} />
          <BetSpot label="3rd St" amount={streetBets[0]} state={spotState(streetBets[0])} />
          <BetSpot label="4th St" amount={streetBets[1]} state={spotState(streetBets[1])} />
          <BetSpot label="5th St" amount={streetBets[2]} state={spotState(streetBets[2])} />
        </div>

        <HandRow label="You" badge={badge}>
          {(player.length ? player : [null, null]).map((c: PokerCard | null, i) => (
            <PlayingCard key={i} card={c} highlight={!!c && highlightWin} />
          ))}
        </HandRow>
      </div>

      <TableMessage message={message} sub={sub} />

      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-0.5 text-[11px] font-mono">
        {PAYS.map(r => (
          <div key={r.id}
            className={`flex justify-between px-2 py-0.5 rounded ${matched?.id === r.id ? "bg-orange-600 text-white font-black" : "text-green-100/60"}`}>
            <span>{r.label}</span><span>{r.display}</span>
          </div>
        ))}
      </div>
    </PokerTableShell>
  );
}

/** Describe 2–4 visible cards (pairs / trips / quads so far). */
function partialName(cards: PokerCard[]): string | null {
  const counts = new Map<number, number>();
  for (const c of cards) counts.set(c.numericValue, (counts.get(c.numericValue) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const [v, n] = groups[0];
  const name = cards.find(c => c.numericValue === v)!.value;
  if (n === 4) return `FOUR ${name}s`;
  if (n === 3) return `THREE ${name}s`;
  if (n === 2 && groups[1]?.[1] === 2) return "TWO PAIR";
  if (n === 2) {
    if (v >= 11) return `PAIR OF ${name}s ✓`;
    if (v >= 6) return `PAIR OF ${name}s (PUSH)`;
    return `PAIR OF ${name}s`;
  }
  return null;
}
