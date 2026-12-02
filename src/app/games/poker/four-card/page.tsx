"use client";
import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import BetSelector from "@/components/BetSelector";
import PlayingCard from "@/components/PlayingCard";
import PokerTableShell, { TableMessage, HandRow, BetSpot } from "@/components/PokerTableShell";
import { saveSession } from "@/lib/session";
import { useSessionUser } from "@/lib/useSessionUser";
import { playWin, playBigWin, playLose, playCardFlip, playChipClick } from "@/lib/sounds";
import { makeDeck, bestHand4, compareHands4, showdownText4, Cat4, HandRank4 } from "@/lib/poker";
import { PokerCard } from "@/types";

// Four Card Poker:
//  - Place Ante. You get 5 cards; dealer gets 6 cards (1 face-up).
//  - Both make their best 4-card poker hand (4-of-a-Kind > Straight Flush > 3-of-a-Kind > Flush > Straight > Two Pair > Pair).
//  - Fold, or place a Play bet of 1×, 2×, or 3× your Ante.
//  - Dealer always qualifies; ties pay the player 1:1 on Ante & Play.
//  - Automatic Bonus on Ante pays even if the dealer wins (Quads 25:1, Straight Flush 20:1, Trips 2:1).

const MIN_BET = 1;

const AUTO_BONUS: { cat: Cat4; label: string; pays: number }[] = [
  { cat: Cat4.Quads,         label: "Four of a Kind",  pays: 25 },
  { cat: Cat4.StraightFlush, label: "Straight Flush",  pays: 20 },
  { cat: Cat4.Trips,         label: "Three of a Kind", pays: 2 },
];
const bonusPays = (cat: Cat4) => AUTO_BONUS.find(r => r.cat === cat)?.pays ?? 0;

type Phase = "betting" | "decision" | "result";
type Outcome = { ante: "won" | "lost"; play: "won" | "lost" | "empty"; bonus: number } | null;

const THEME = {
  bg: "bg-blue-950",
  border: "border-blue-500",
  felt: "bg-gradient-to-b from-blue-900 to-slate-950",
  accent: "text-blue-300",
};

export default function FourCardPokerPage() {
  const router = useRouter();
  const user = useSessionUser();
  const [ante, setAnte] = useState(10);
  const [phase, setPhase] = useState<Phase>("betting");
  const [player, setPlayer] = useState<PokerCard[]>([]);
  const [dealer, setDealer] = useState<PokerCard[]>([]);
  const [playMult, setPlayMult] = useState<number>(0);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [dealerHand, setDealerHand] = useState<HandRank4 | null>(null);
  const [message, setMessage] = useState("SET YOUR ANTE AND DEAL!");
  const [sub, setSub] = useState<string | null>("Best 4-card hand wins · Dealer gets 6 cards · Play up to 3× your Ante");
  const [winEffect, setWinEffect] = useState({ show: false, big: false });

  const playerHand = player.length === 5 ? bestHand4(player) : null;

  const record = useCallback(async (delta: number, result: string) => {
    if (!user) return;
    const res = await fetch("/api/game-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: user.id, game: "four-card", result, amount: delta }),
    });
    if (res.ok) {
      const { user: updated } = await res.json();
      saveSession(updated);
    }
  }, [user]);

  const deal = useCallback(() => {
    if (!user) return;
    if (ante < MIN_BET) { setMessage(`MINIMUM ANTE IS ${MIN_BET}!`); return; }
    if (user.balance < ante * 2) {
      setMessage(`NOT ENOUGH CREDITS — NEED ${(ante * 2).toLocaleString()} (2× ANTE) TO COVER PLAY`);
      return;
    }
    const deck = makeDeck();
    setPlayer(deck.slice(0, 5));
    setDealer(deck.slice(5, 11));
    setPlayMult(0);
    setOutcome(null);
    setDealerHand(null);
    setPhase("decision");
    setMessage("FOLD [F]  or  PLAY 1× [1] · 2× [2] · 3× [3]");
    setSub("Dealer always qualifies · Ties win · Trips+ gets Automatic Bonus");
    Array.from({ length: 6 }, (_, i) => setTimeout(playCardFlip, i * 75));
  }, [user, ante]);

  const fold = useCallback(() => {
    if (phase !== "decision") return;
    setPhase("result");
    setOutcome({ ante: "lost", play: "empty", bonus: 0 });
    setMessage(`FOLDED — -${ante.toLocaleString()} CREDITS`);
    setSub(null);
    playLose();
    record(-ante, "fold");
  }, [phase, ante, record]);

  const play = useCallback(async (mult: 1 | 2 | 3) => {
    if (phase !== "decision" || !playerHand || !user) return;
    if (user.balance < ante * (1 + mult)) return;

    setPlayMult(mult);
    setPhase("result");
    playChipClick();
    [0, 80, 160, 240, 320].forEach(ms => setTimeout(playCardFlip, ms));

    const d = bestHand4(dealer);
    setDealerHand(d);

    const playAmt = ante * mult;
    const bonusMult = bonusPays(playerHand.cat);
    const bonus = ante * bonusMult;
    const cmp = compareHands4(playerHand, d);

    let delta: number;
    let result: string;
    let msg: string;
    let subMsg: string | null = null;
    let big = false;

    if (cmp >= 0) {
      delta = ante + playAmt + bonus;
      result = cmp === 0 ? "tie-win" : "win";
      big = bonusMult >= 20 || (mult === 3 && bonus > 0);
      const headline = cmp === 0
        ? `TIE (${playerHand.name}) — PLAYER WINS TIES!`
        : `${showdownText4(playerHand, d, true)}!`;
      msg = `${headline} +${delta.toLocaleString()} CREDITS`;
      subMsg = bonus > 0
        ? `Ante + Play (${mult}×) + Auto Bonus (${bonusMult}:1 = +${bonus.toLocaleString()})`
        : `Ante & Play (${mult}×) pay 1:1`;
      setOutcome({ ante: "won", play: "won", bonus });
    } else {
      delta = -(ante + playAmt) + bonus;
      result = bonus > 0 ? "lose-with-bonus" : "lose";
      const netStr = delta > 0
        ? `+${delta.toLocaleString()} CREDITS`
        : delta === 0
          ? "BREAK EVEN"
          : `-${Math.abs(delta).toLocaleString()} CREDITS`;
      msg = `${showdownText4(playerHand, d, false)} — ${netStr}`;
      subMsg = bonus > 0 ? `Auto Bonus paid ${bonusMult}:1 (+${bonus.toLocaleString()}) despite dealer win!` : null;
      big = delta > 0 && bonusMult >= 20;
      setOutcome({ ante: "lost", play: "lost", bonus });
    }

    setMessage(msg);
    setSub(subMsg);

    await new Promise(r => setTimeout(r, 420));
    if (delta > 0) {
      if (big) playBigWin(); else playWin();
      setWinEffect({ show: true, big });
    } else if (delta < 0) {
      playLose();
    }
    record(delta, result);
  }, [phase, playerHand, user, dealer, ante, record]);

  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.key === "Escape") { router.push("/games/poker"); return; }
      if ((phase === "betting" || phase === "result") && e.code === "Space") { e.preventDefault(); deal(); return; }
      if (phase === "decision") {
        if (e.key === "0" || e.key.toLowerCase() === "f") fold();
        if (e.key === "1") play(1);
        if (e.key === "2") play(2);
        if (e.key === "3") play(3);
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [phase, deal, fold, play, router]);

  if (!user) return null;

  const revealDealer = phase === "result" && playMult > 0;
  const playerBestSet = playerHand ? new Set(playerHand.cards) : null;
  const dealerBestSet = revealDealer && dealerHand ? new Set(dealerHand.cards) : null;
  const bonusCat = revealDealer && playerHand && bonusPays(playerHand.cat) > 0 ? playerHand.cat : undefined;

  return (
    <PokerTableShell
      user={user}
      title="FOUR CARD POKER"
      theme={THEME}
      winEffect={winEffect}
      onWinEffectDone={() => setWinEffect({ show: false, big: false })}
      headerRight={
        <span className="text-[11px] font-mono text-blue-200/70">PLAYER WINS TIES</span>
      }
      controls={
        phase === "decision" ? (
          <div className="flex flex-wrap justify-center gap-3">
            <button onClick={fold}
              className="px-6 py-6 rounded-2xl text-lg md:text-xl font-black bg-red-700 hover:bg-red-600 border-b-8 border-red-900 active:border-b-2 transition-all active:scale-95 shadow-xl">
              FOLD [F]
            </button>
            {([1, 2, 3] as const).map(m => (
              <button key={m} onClick={() => play(m)} disabled={user.balance < ante * (1 + m)}
                className="px-6 py-6 rounded-2xl text-lg md:text-xl font-black bg-blue-600 hover:bg-blue-500 border-b-8 border-blue-900 active:border-b-2 transition-all active:scale-95 shadow-xl disabled:opacity-40">
                PLAY {m}× ({(ante * m).toLocaleString()}) [{m}]
              </button>
            ))}
          </div>
        ) : (
          <>
            <BetSelector balance={Math.floor(user.balance / 2)} bet={ante} onChange={setAnte} disabled={false} />
            <button onClick={deal}
              disabled={ante < MIN_BET || user.balance < ante * 2}
              className="px-16 py-8 rounded-2xl text-3xl font-black tracking-wider bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-400 hover:to-blue-500 border-b-8 border-blue-900 active:border-b-2 transition-all active:scale-95 shadow-2xl disabled:opacity-50">
              DEAL [SPACE]
            </button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-5">
        <HandRow label="Dealer (Best 4 of 6)" badge={revealDealer && dealerHand ? dealerHand.name : null}>
          {(dealer.length ? dealer : Array(6).fill(null)).map((c: PokerCard | null, i) => (
            <PlayingCard
              key={i}
              card={c}
              size="xs"
              faceDown={!!c && i > 0 && !revealDealer}
              backClass="bg-blue-800 border-blue-500"
              highlight={!!c && !!dealerBestSet?.has(c)}
              dim={!!dealerBestSet && !!c && !dealerBestSet.has(c)}
            />
          ))}
        </HandRow>

        <div className="flex justify-center gap-6">
          <BetSpot label="Ante" amount={ante}
            state={outcome?.ante ?? (phase === "betting" ? "empty" : "open")} />
          <BetSpot label={playMult ? `Play (${playMult}×)` : "Play (1–3×)"} amount={playMult ? ante * playMult : 0}
            state={outcome?.play ?? (playMult ? "open" : "empty")} />
        </div>

        <HandRow label="You (Best 4 of 5)" badge={playerHand?.name}>
          {(player.length ? player : Array(5).fill(null)).map((c: PokerCard | null, i) => (
            <PlayingCard
              key={i}
              card={c}
              size="sm"
              highlight={!!c && !!playerBestSet?.has(c)}
              dim={!!playerBestSet && !!c && !playerBestSet.has(c)}
            />
          ))}
        </HandRow>
      </div>

      <TableMessage message={message} sub={sub} />

      <div className="mt-4 flex flex-col gap-1.5 text-[11px] font-mono">
        <div className="text-center text-white/40">AUTOMATIC ANTE BONUS (PAYS EVEN IF DEALER WINS)</div>
        <div className="grid grid-cols-3 gap-2">
          {AUTO_BONUS.map(r => (
            <div key={r.label}
              className={`flex justify-between px-2 py-1 rounded ${bonusCat === r.cat ? "bg-blue-600 text-white font-black" : "bg-black/30 text-blue-100/70"}`}>
              <span>{r.label}</span><span className="text-yellow-300">{r.pays}:1</span>
            </div>
          ))}
        </div>
        <div className="text-center text-[10px] text-blue-200/50 pt-0.5">
          4-Card Order: Quads &gt; Straight Flush &gt; Trips &gt; Flush &gt; Straight &gt; Two Pair &gt; Pair
        </div>
      </div>
    </PokerTableShell>
  );
}
