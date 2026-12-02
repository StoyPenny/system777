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

// Let It Ride: place three equal bets. You get 3 cards; two community cards
// are face down. After seeing your cards you may pull back bet 1; after the
// first community card you may pull back bet 2. Bet 3 always rides.
// Every bet still on the table pays by the table below (pair of 10s or better).

const MIN_BET = 1;

const PAYS: { cat: Cat; label: string; pays: number }[] = [
  { cat: Cat.RoyalFlush,    label: "Royal Flush",     pays: 1000 },
  { cat: Cat.StraightFlush, label: "Straight Flush",  pays: 200 },
  { cat: Cat.Quads,         label: "Four of a Kind",  pays: 50 },
  { cat: Cat.FullHouse,     label: "Full House",      pays: 11 },
  { cat: Cat.Flush,         label: "Flush",           pays: 8 },
  { cat: Cat.Straight,      label: "Straight",        pays: 5 },
  { cat: Cat.Trips,         label: "Three of a Kind", pays: 3 },
  { cat: Cat.TwoPair,       label: "Two Pair",        pays: 2 },
  { cat: Cat.Pair,          label: "Pair of 10s+",    pays: 1 },
];

function payout(h: HandRank): number {
  if (h.cat === Cat.Pair) return h.ranks[0] >= 10 ? 1 : 0;
  return PAYS.find(r => r.cat === h.cat)?.pays ?? 0;
}

type Phase = "betting" | "first" | "second" | "result";
type SpotState = "open" | "won" | "lost" | "pulled" | "empty";

const THEME = {
  bg: "bg-amber-950",
  border: "border-amber-600",
  felt: "bg-gradient-to-b from-green-900 to-green-950",
  accent: "text-amber-300",
};

export default function LetItRidePage() {
  const router = useRouter();
  const user = useSessionUser();
  const [bet, setBet] = useState(10);   // per spot
  const [phase, setPhase] = useState<Phase>("betting");
  const [player, setPlayer] = useState<PokerCard[]>([]);
  const [community, setCommunity] = useState<PokerCard[]>([]);
  const [shown, setShown] = useState(0);
  const [riding, setRiding] = useState([true, true, true]);
  const [settled, setSettled] = useState<HandRank | null>(null);
  const [message, setMessage] = useState("SET YOUR BET — IT'S PLACED ON ALL THREE SPOTS");
  const [sub, setSub] = useState<string | null>("Pay table: pair of 10s or better");
  const [winEffect, setWinEffect] = useState({ show: false, big: false });

  const record = useCallback(async (delta: number, result: string) => {
    if (!user) return;
    const res = await fetch("/api/game-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: user.id, game: "let-it-ride", result, amount: delta }),
    });
    if (res.ok) {
      const { user: updated } = await res.json();
      saveSession(updated);
    }
  }, [user]);

  const deal = useCallback(() => {
    if (!user) return;
    if (bet < MIN_BET) { setMessage(`MINIMUM BET IS ${MIN_BET}!`); return; }
    if (user.balance < bet * 3) {
      setMessage(`NOT ENOUGH CREDITS — NEED ${(bet * 3).toLocaleString()} FOR THREE BETS`);
      return;
    }
    const deck = makeDeck();
    setPlayer(deck.slice(0, 3));
    setCommunity(deck.slice(3, 5));
    setShown(0);
    setRiding([true, true, true]);
    setSettled(null);
    setPhase("first");
    setMessage("PULL BACK BET 1 [1]  or  LET IT RIDE [2]");
    setSub(null);
    Array.from({ length: 5 }, (_, i) => setTimeout(playCardFlip, i * 80));
  }, [user, bet]);

  const settle = useCallback((ridingNow: boolean[]) => {
    const hand = evaluate5([...player, ...community]);
    const pays = payout(hand);
    const live = ridingNow.filter(Boolean).length;
    const delta = pays > 0 ? live * bet * pays : -live * bet;

    setSettled(hand);
    setPhase("result");
    if (pays > 0) {
      setMessage(`${hand.name}! ${live} BET${live > 1 ? "S" : ""} × ${pays}:1 = +${delta.toLocaleString()} CREDITS`);
      setSub(null);
      const big = pays >= 8;
      if (big) playBigWin(); else playWin();
      setWinEffect({ show: true, big });
    } else {
      setMessage(`${hand.name} — -${Math.abs(delta).toLocaleString()} CREDITS`);
      setSub("Need a pair of 10s or better");
      playLose();
    }
    record(delta, pays > 0 ? hand.name.toLowerCase() : "lose");
  }, [player, community, bet, record]);

  const decide = useCallback((ride: boolean) => {
    if (phase !== "first" && phase !== "second") return;
    const idx = phase === "first" ? 0 : 1;
    const next = riding.map((r, i) => (i === idx ? ride : r));
    setRiding(next);
    if (!ride) playChipClick();
    playCardFlip();

    if (phase === "first") {
      setShown(1);
      setPhase("second");
      setMessage("PULL BACK BET 2 [1]  or  LET IT RIDE [2]");
    } else {
      setShown(2);
      setTimeout(() => settle(next), 350);
      setPhase("result");
      setMessage("REVEALING...");
    }
  }, [phase, riding, settle]);

  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.key === "Escape") { router.push("/games/poker"); return; }
      if ((phase === "betting" || (phase === "result" && settled)) && e.code === "Space") {
        e.preventDefault(); deal();
      }
      if (phase === "first" || phase === "second") {
        if (e.key === "1") decide(false);
        if (e.key === "2") decide(true);
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [phase, settled, deal, decide, router]);

  if (!user) return null;

  const won = settled ? payout(settled) > 0 : false;
  const spotState = (i: number): SpotState => {
    if (phase === "betting") return "empty";
    if (!riding[i]) return "pulled";
    if (settled) return won ? "won" : "lost";
    return "open";
  };
  const deciding = phase === "first" || phase === "second";
  const atRisk = riding.filter(Boolean).length * bet;
  // Hand so far, for the badge (3 cards + any revealed community cards)
  const partial = player.length ? [...player, ...community.slice(0, shown)] : [];
  const badge = settled ? settled.name : partial.length >= 3 ? partialName(partial) : null;
  const best = settled && won ? settled.cat : undefined;

  return (
    <PokerTableShell
      user={user}
      title="LET IT RIDE"
      theme={THEME}
      winEffect={winEffect}
      onWinEffectDone={() => setWinEffect({ show: false, big: false })}
      headerRight={phase !== "betting" && (
        <span className="text-xs font-mono text-amber-200/80">
          AT RISK: <span className="text-yellow-300 font-black">{atRisk.toLocaleString()}</span>
        </span>
      )}
      controls={
        deciding ? (
          <div className="flex gap-4">
            <button onClick={() => decide(false)}
              className="px-8 py-7 rounded-2xl text-xl md:text-2xl font-black bg-neutral-700 hover:bg-neutral-600 border-b-8 border-neutral-900 active:border-b-2 transition-all active:scale-95 shadow-xl">
              PULL BACK {phase === "first" ? 1 : 2} [1]
            </button>
            <button onClick={() => decide(true)}
              className="px-8 py-7 rounded-2xl text-xl md:text-2xl font-black bg-amber-600 hover:bg-amber-500 border-b-8 border-amber-900 active:border-b-2 transition-all active:scale-95 shadow-xl">
              LET IT RIDE [2]
            </button>
          </div>
        ) : phase === "result" && !settled ? null : (
          <>
            <BetSelector balance={Math.floor(user.balance / 3)} bet={bet} onChange={setBet} disabled={false} />
            <p className="-mt-2 text-[11px] font-mono text-amber-200/60">
              ×3 spots = {(bet * 3).toLocaleString()} total
            </p>
            <button onClick={deal}
              disabled={bet < MIN_BET || user.balance < bet * 3}
              className="px-16 py-8 rounded-2xl text-3xl font-black tracking-wider bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 border-b-8 border-amber-900 active:border-b-2 transition-all active:scale-95 shadow-2xl disabled:opacity-50">
              DEAL [SPACE]
            </button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-5">
        <HandRow label="Community">
          {[0, 1].map(i => (
            <PlayingCard key={i} card={community[i] ?? null} faceDown={!!community[i] && i >= shown}
              backClass="bg-amber-800 border-amber-500" highlight={best !== undefined} />
          ))}
        </HandRow>

        <div className="flex justify-center gap-4 md:gap-6">
          {[0, 1, 2].map(i => (
            <BetSpot key={i} label={i === 2 ? "$ (rides)" : `Bet ${i + 1}`} amount={bet} state={spotState(i)} />
          ))}
        </div>

        <HandRow label="You" badge={badge}>
          {(player.length ? player : [null, null, null]).map((c: PokerCard | null, i) => (
            <PlayingCard key={i} card={c} highlight={!!c && best !== undefined} />
          ))}
        </HandRow>
      </div>

      <TableMessage message={message} sub={sub} />

      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-0.5 text-[11px] font-mono">
        {PAYS.map(r => (
          <div key={r.label}
            className={`flex justify-between px-2 py-0.5 rounded ${best === r.cat ? "bg-amber-600 text-white font-black" : "text-green-100/60"}`}>
            <span>{r.label}</span><span>{r.pays}:1</span>
          </div>
        ))}
      </div>
    </PokerTableShell>
  );
}

/** Describe 3–4 cards so far (pairs / trips / quads only — straights and flushes need 5). */
function partialName(cards: PokerCard[]): string | null {
  const counts = new Map<number, number>();
  for (const c of cards) counts.set(c.numericValue, (counts.get(c.numericValue) ?? 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const [v, n] = groups[0];
  const name = cards.find(c => c.numericValue === v)!.value;
  if (n === 4) return `FOUR ${name}s`;
  if (n === 3) return `THREE ${name}s`;
  if (n === 2 && groups[1]?.[1] === 2) return "TWO PAIR";
  if (n === 2) return `PAIR OF ${name}s${v >= 10 ? " ✓" : ""}`;
  return null;
}
