"use client";
import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import BetSelector from "@/components/BetSelector";
import PlayingCard from "@/components/PlayingCard";
import PokerTableShell, { TableMessage, HandRow, BetSpot } from "@/components/PokerTableShell";
import { saveSession } from "@/lib/session";
import { useSessionUser } from "@/lib/useSessionUser";
import { playWin, playBigWin, playLose, playCardFlip } from "@/lib/sounds";
import { makeDeck, evaluate5, compareHands, showdownText, Cat, HandRank } from "@/lib/poker";
import { PokerCard } from "@/types";

// Caribbean Stud: ante, see your 5 cards and one dealer card, then fold or
// raise 2× the ante. Dealer needs Ace-King or better to qualify.
//  - Dealer doesn't qualify → ante pays 1:1, raise pushes
//  - Player wins → ante pays 1:1, raise pays by the table below
//  - Dealer wins → lose ante and raise

const MIN_BET = 1;
const RAISE_MULT = 2;

const RAISE_PAYS: { cat: Cat; label: string; pays: number }[] = [
  { cat: Cat.RoyalFlush,    label: "Royal Flush",     pays: 100 },
  { cat: Cat.StraightFlush, label: "Straight Flush",  pays: 50 },
  { cat: Cat.Quads,         label: "Four of a Kind",  pays: 20 },
  { cat: Cat.FullHouse,     label: "Full House",      pays: 7 },
  { cat: Cat.Flush,         label: "Flush",           pays: 5 },
  { cat: Cat.Straight,      label: "Straight",        pays: 4 },
  { cat: Cat.Trips,         label: "Three of a Kind", pays: 3 },
  { cat: Cat.TwoPair,       label: "Two Pair",        pays: 2 },
  { cat: Cat.Pair,          label: "Pair",            pays: 1 },
  { cat: Cat.HighCard,      label: "Ace-King / High", pays: 1 },
];
const raisePays = (cat: Cat) => RAISE_PAYS.find(r => r.cat === cat)!.pays;

/** Ace-King high or better */
function dealerQualifies(h: HandRank): boolean {
  if (h.cat >= Cat.Pair) return true;
  return h.ranks[0] === 14 && h.ranks[1] === 13;
}

type Phase = "betting" | "decision" | "result";
type Outcome = { ante: "won" | "lost" | "push"; raise: "won" | "lost" | "push" | "empty" } | null;

const THEME = {
  bg: "bg-sky-950",
  border: "border-sky-600",
  felt: "bg-gradient-to-b from-sky-900 to-sky-950",
  accent: "text-sky-300",
};

export default function CaribbeanStudPage() {
  const router = useRouter();
  const user = useSessionUser();
  const [ante, setAnte] = useState(10);
  const [phase, setPhase] = useState<Phase>("betting");
  const [player, setPlayer] = useState<PokerCard[]>([]);
  const [dealer, setDealer] = useState<PokerCard[]>([]);
  const [raised, setRaised] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [dealerHand, setDealerHand] = useState<HandRank | null>(null);
  const [message, setMessage] = useState("SET YOUR ANTE AND DEAL!");
  const [sub, setSub] = useState<string | null>(`Raise costs ${RAISE_MULT}× the ante — need ${RAISE_MULT + 1}× ante to deal`);
  const [winEffect, setWinEffect] = useState({ show: false, big: false });

  const playerHand = player.length === 5 ? evaluate5(player) : null;

  const record = useCallback(async (delta: number, result: string) => {
    if (!user) return;
    const res = await fetch("/api/game-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: user.id, game: "caribbean-stud", result, amount: delta }),
    });
    if (res.ok) {
      const { user: updated } = await res.json();
      saveSession(updated);
    }
  }, [user]);

  const deal = useCallback(() => {
    if (!user) return;
    if (ante < MIN_BET) { setMessage(`MINIMUM ANTE IS ${MIN_BET}!`); return; }
    if (user.balance < ante * (RAISE_MULT + 1)) {
      setMessage(`NOT ENOUGH CREDITS — NEED ${(ante * (RAISE_MULT + 1)).toLocaleString()} TO COVER A RAISE`);
      return;
    }
    const deck = makeDeck();
    setPlayer(deck.slice(0, 5));
    setDealer(deck.slice(5, 10));
    setRaised(false);
    setOutcome(null);
    setDealerHand(null);
    setPhase("decision");
    setMessage("FOLD [1]  or  RAISE [2]");
    setSub(`Raise ${(ante * RAISE_MULT).toLocaleString()} — dealer needs Ace-King to qualify`);
    Array.from({ length: 6 }, (_, i) => setTimeout(playCardFlip, i * 80));
  }, [user, ante]);

  const fold = useCallback(() => {
    if (phase !== "decision") return;
    setPhase("result");
    setOutcome({ ante: "lost", raise: "empty" });
    setMessage(`FOLDED — -${ante.toLocaleString()} CREDITS`);
    setSub(null);
    playLose();
    record(-ante, "fold");
  }, [phase, ante, record]);

  const raise = useCallback(async () => {
    if (phase !== "decision" || !playerHand) return;
    setRaised(true);
    setPhase("result");
    [0, 100, 200, 300].forEach(ms => setTimeout(playCardFlip, ms));

    const d = evaluate5(dealer);
    setDealerHand(d);
    const raiseAmt = ante * RAISE_MULT;
    let delta: number, result: string, msg: string, big = false;

    if (!dealerQualifies(d)) {
      delta = ante;
      result = "dealer-no-qualify";
      msg = `DEALER DOESN'T QUALIFY — ANTE PAYS +${ante.toLocaleString()}`;
      setOutcome({ ante: "won", raise: "push" });
      setSub("Raise returned");
    } else {
      const cmp = compareHands(playerHand, d);
      if (cmp > 0) {
        const pays = raisePays(playerHand.cat);
        delta = ante + raiseAmt * pays;
        result = "win";
        big = pays >= 7;
        msg = `${showdownText(playerHand, d, true)}! +${delta.toLocaleString()} CREDITS`;
        setOutcome({ ante: "won", raise: "won" });
        setSub(`Raise pays ${pays}:1`);
      } else if (cmp === 0) {
        delta = 0;
        result = "push";
        msg = `PUSH — ${playerHand.name} TIES ${d.name}`;
        setOutcome({ ante: "push", raise: "push" });
        setSub(null);
      } else {
        delta = -(ante + raiseAmt);
        result = "lose";
        msg = `${showdownText(playerHand, d, false)} — -${(ante + raiseAmt).toLocaleString()} CREDITS`;
        setOutcome({ ante: "lost", raise: "lost" });
        setSub(null);
      }
    }

    setMessage(msg);
    await new Promise(r => setTimeout(r, 450));
    if (delta > 0) {
      if (big) playBigWin(); else playWin();
      setWinEffect({ show: true, big });
    } else if (delta < 0) playLose();
    record(delta, result);
  }, [phase, playerHand, dealer, ante, record]);

  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.key === "Escape") { router.push("/games/poker"); return; }
      if ((phase === "betting" || phase === "result") && e.code === "Space") { e.preventDefault(); deal(); }
      if (phase === "decision") {
        if (e.key === "1") fold();
        if (e.key === "2") raise();
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [phase, deal, fold, raise, router]);

  if (!user) return null;

  const revealDealer = phase === "result" && raised;
  const winningCat = outcome?.raise === "won" ? playerHand?.cat : undefined;

  return (
    <PokerTableShell
      user={user}
      title="CARIBBEAN STUD"
      theme={THEME}
      winEffect={winEffect}
      onWinEffectDone={() => setWinEffect({ show: false, big: false })}
      headerRight={
        <span className="text-[11px] font-mono text-sky-200/70">DEALER QUALIFIES: A-K</span>
      }
      controls={
        phase === "decision" ? (
          <div className="flex gap-4">
            <button onClick={fold}
              className="px-10 py-7 rounded-2xl text-2xl font-black bg-red-700 hover:bg-red-600 border-b-8 border-red-900 active:border-b-2 transition-all active:scale-95 shadow-xl">
              FOLD [1]
            </button>
            <button onClick={raise}
              className="px-10 py-7 rounded-2xl text-2xl font-black bg-sky-600 hover:bg-sky-500 border-b-8 border-sky-900 active:border-b-2 transition-all active:scale-95 shadow-xl">
              RAISE {(ante * RAISE_MULT).toLocaleString()} [2]
            </button>
          </div>
        ) : (
          <>
            <BetSelector balance={user.balance} bet={ante} onChange={setAnte} disabled={false} />
            <button onClick={deal}
              disabled={ante < MIN_BET || user.balance < ante * (RAISE_MULT + 1)}
              className="px-16 py-8 rounded-2xl text-3xl font-black tracking-wider bg-gradient-to-r from-sky-500 to-sky-600 hover:from-sky-400 hover:to-sky-500 border-b-8 border-sky-900 active:border-b-2 transition-all active:scale-95 shadow-2xl disabled:opacity-50">
              DEAL [SPACE]
            </button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-5">
        <HandRow label="Dealer" badge={revealDealer && dealerHand ? (dealerQualifies(dealerHand) ? dealerHand.name : `${dealerHand.name} — NO QUALIFY`) : null}>
          {(dealer.length ? dealer : Array(5).fill(null)).map((c: PokerCard | null, i) => (
            <PlayingCard key={i} card={c} size="sm" faceDown={!!c && i > 0 && !revealDealer} backClass="bg-sky-800 border-sky-500" />
          ))}
        </HandRow>

        <div className="flex justify-center gap-6">
          <BetSpot label="Ante" amount={ante}
            state={outcome?.ante ?? (phase === "betting" ? "empty" : "open")} />
          <BetSpot label={`Raise (${RAISE_MULT}×)`} amount={raised ? ante * RAISE_MULT : 0}
            state={outcome?.raise ?? (raised ? "open" : "empty")} />
        </div>

        <HandRow label="You" badge={playerHand?.name}>
          {(player.length ? player : Array(5).fill(null)).map((c: PokerCard | null, i) => (
            <PlayingCard key={i} card={c} size="sm" />
          ))}
        </HandRow>
      </div>

      <TableMessage message={message} sub={sub} />

      {/* Raise pay table */}
      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-0.5 text-[11px] font-mono">
        {RAISE_PAYS.map(r => (
          <div key={r.label}
            className={`flex justify-between px-2 py-0.5 rounded ${winningCat === r.cat ? "bg-sky-600 text-white font-black" : "text-sky-100/60"}`}>
            <span>{r.label}</span><span>{r.pays}:1</span>
          </div>
        ))}
      </div>
    </PokerTableShell>
  );
}
