"use client";
import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import BetSelector from "@/components/BetSelector";
import PlayingCard from "@/components/PlayingCard";
import PokerTableShell, { TableMessage, HandRow, BetSpot } from "@/components/PokerTableShell";
import { saveSession } from "@/lib/session";
import { useSessionUser } from "@/lib/useSessionUser";
import { playWin, playBigWin, playLose, playCardFlip } from "@/lib/sounds";
import { makeDeck, bestHand, compareHands, showdownText, Cat, HandRank } from "@/lib/poker";
import { PokerCard } from "@/types";

// Casino Hold'em: ante, get 2 hole cards and see the flop, then fold or call
// 2× the ante. Turn and river follow; best 5 of 7 plays. Dealer needs a pair
// of 4s or better to qualify.
//  - Dealer doesn't qualify → ante pays by the table, call pushes
//  - Player wins → ante pays by the table, call pays 1:1
//  - Dealer wins → lose ante and call

const MIN_BET = 1;
const CALL_MULT = 2;

const ANTE_PAYS: { cat: Cat; label: string; pays: number }[] = [
  { cat: Cat.RoyalFlush,    label: "Royal Flush",        pays: 100 },
  { cat: Cat.StraightFlush, label: "Straight Flush",     pays: 20 },
  { cat: Cat.Quads,         label: "Four of a Kind",     pays: 10 },
  { cat: Cat.FullHouse,     label: "Full House",         pays: 3 },
  { cat: Cat.Flush,         label: "Flush",              pays: 2 },
  { cat: Cat.Straight,      label: "Straight or lower",  pays: 1 },
];
const antePays = (cat: Cat) => (ANTE_PAYS.find(r => r.cat === cat)?.pays ?? 1);
const antePayRow = (cat: Cat) => (cat <= Cat.Straight ? Cat.Straight : cat);

/** Pair of 4s or better */
function dealerQualifies(h: HandRank): boolean {
  if (h.cat >= Cat.TwoPair) return true;
  return h.cat === Cat.Pair && h.ranks[0] >= 4;
}

type Phase = "betting" | "decision" | "result";
type Outcome = { ante: "won" | "lost" | "push"; call: "won" | "lost" | "push" | "empty" } | null;

const THEME = {
  bg: "bg-red-950",
  border: "border-red-700",
  felt: "bg-gradient-to-b from-emerald-900 to-emerald-950",
  accent: "text-red-300",
};

export default function CasinoHoldemPage() {
  const router = useRouter();
  const user = useSessionUser();
  const [ante, setAnte] = useState(10);
  const [phase, setPhase] = useState<Phase>("betting");
  const [player, setPlayer] = useState<PokerCard[]>([]);
  const [dealer, setDealer] = useState<PokerCard[]>([]);
  const [board, setBoard] = useState<PokerCard[]>([]);   // all 5, revealed progressively
  const [shown, setShown] = useState(0);                    // board cards face up
  const [called, setCalled] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [message, setMessage] = useState("SET YOUR ANTE AND DEAL!");
  const [sub, setSub] = useState<string | null>(`Call costs ${CALL_MULT}× the ante — need ${CALL_MULT + 1}× ante to deal`);
  const [winEffect, setWinEffect] = useState({ show: false, big: false });

  const visibleBoard = board.slice(0, shown);
  const playerHand = player.length === 2 && shown >= 3 ? bestHand([...player, ...visibleBoard]) : null;
  const dealerHand = called && shown === 5 ? bestHand([...dealer, ...board]) : null;

  const record = useCallback(async (delta: number, result: string) => {
    if (!user) return;
    const res = await fetch("/api/game-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: user.id, game: "casino-holdem", result, amount: delta }),
    });
    if (res.ok) {
      const { user: updated } = await res.json();
      saveSession(updated);
    }
  }, [user]);

  const deal = useCallback(() => {
    if (!user) return;
    if (ante < MIN_BET) { setMessage(`MINIMUM ANTE IS ${MIN_BET}!`); return; }
    if (user.balance < ante * (CALL_MULT + 1)) {
      setMessage(`NOT ENOUGH CREDITS — NEED ${(ante * (CALL_MULT + 1)).toLocaleString()} TO COVER A CALL`);
      return;
    }
    const deck = makeDeck();
    setPlayer([deck[0], deck[2]]);
    setDealer([deck[1], deck[3]]);
    setBoard(deck.slice(4, 9));
    setShown(3);
    setCalled(false);
    setOutcome(null);
    setPhase("decision");
    setMessage("FOLD [1]  or  CALL [2]");
    setSub(`Call ${(ante * CALL_MULT).toLocaleString()} — dealer needs a pair of 4s to qualify`);
    Array.from({ length: 7 }, (_, i) => setTimeout(playCardFlip, i * 80));
  }, [user, ante]);

  const fold = useCallback(() => {
    if (phase !== "decision") return;
    setPhase("result");
    setOutcome({ ante: "lost", call: "empty" });
    setMessage(`FOLDED — -${ante.toLocaleString()} CREDITS`);
    setSub(null);
    playLose();
    record(-ante, "fold");
  }, [phase, ante, record]);

  const call = useCallback(async () => {
    if (phase !== "decision") return;
    setCalled(true);
    setPhase("result");
    setMessage("DEALING TURN AND RIVER...");
    setSub(null);

    // Turn, river, then dealer's hole cards
    for (const n of [4, 5]) {
      await new Promise(r => setTimeout(r, 450));
      setShown(n);
      playCardFlip();
    }
    await new Promise(r => setTimeout(r, 350));
    playCardFlip();

    const p = bestHand([...player, ...board]);
    const d = bestHand([...dealer, ...board]);
    const callAmt = ante * CALL_MULT;
    const anteWin = ante * antePays(p.cat);
    let delta: number, result: string, msg: string;

    if (!dealerQualifies(d)) {
      delta = anteWin;
      result = "dealer-no-qualify";
      msg = `DEALER DOESN'T QUALIFY — ANTE PAYS +${anteWin.toLocaleString()}`;
      setOutcome({ ante: "won", call: "push" });
      setSub(`Call returned · ${p.name}`);
    } else {
      const cmp = compareHands(p, d);
      if (cmp > 0) {
        delta = anteWin + callAmt;
        result = "win";
        msg = `${showdownText(p, d, true)}! +${delta.toLocaleString()} CREDITS`;
        setOutcome({ ante: "won", call: "won" });
        setSub(`Ante pays ${antePays(p.cat)}:1 · Call pays 1:1`);
      } else if (cmp === 0) {
        delta = 0;
        result = "push";
        msg = `PUSH — ${p.name} TIES ${d.name}`;
        setOutcome({ ante: "push", call: "push" });
        setSub(null);
      } else {
        delta = -(ante + callAmt);
        result = "lose";
        msg = `${showdownText(p, d, false)} — -${(ante + callAmt).toLocaleString()} CREDITS`;
        setOutcome({ ante: "lost", call: "lost" });
        setSub(null);
      }
    }
    setMessage(msg);

    if (delta > 0) {
      const big = p.cat >= Cat.FullHouse;
      if (big) playBigWin(); else playWin();
      setWinEffect({ show: true, big });
    } else if (delta < 0) playLose();
    record(delta, result);
  }, [phase, player, dealer, board, ante, record]);

  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.key === "Escape") { router.push("/games/poker"); return; }
      // In the result phase, wait until the hand has settled before dealing again
      if ((phase === "betting" || (phase === "result" && outcome !== null)) && e.code === "Space") {
        e.preventDefault(); deal();
      }
      if (phase === "decision") {
        if (e.key === "1") fold();
        if (e.key === "2") call();
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [phase, outcome, deal, fold, call, router]);

  if (!user) return null;

  const settled = outcome !== null;
  // Highlight the player's best five once the hand is settled after a call
  const best = settled && called && playerHand ? new Set(playerHand.cards) : null;
  const dealerBest = settled && dealerHand ? new Set(dealerHand.cards) : null;
  const winningRow = outcome?.ante === "won" && playerHand ? antePayRow(playerHand.cat) : undefined;

  return (
    <PokerTableShell
      user={user}
      title="CASINO HOLD'EM"
      theme={THEME}
      winEffect={winEffect}
      onWinEffectDone={() => setWinEffect({ show: false, big: false })}
      headerRight={<span className="text-[11px] font-mono text-emerald-200/70">DEALER QUALIFIES: 4s+</span>}
      controls={
        phase === "decision" ? (
          <div className="flex gap-4">
            <button onClick={fold}
              className="px-10 py-7 rounded-2xl text-2xl font-black bg-neutral-700 hover:bg-neutral-600 border-b-8 border-neutral-900 active:border-b-2 transition-all active:scale-95 shadow-xl">
              FOLD [1]
            </button>
            <button onClick={call}
              className="px-10 py-7 rounded-2xl text-2xl font-black bg-red-600 hover:bg-red-500 border-b-8 border-red-900 active:border-b-2 transition-all active:scale-95 shadow-xl">
              CALL {(ante * CALL_MULT).toLocaleString()} [2]
            </button>
          </div>
        ) : phase === "result" && !settled ? null : (
          <>
            <BetSelector balance={user.balance} bet={ante} onChange={setAnte} disabled={false} />
            <button onClick={deal}
              disabled={ante < MIN_BET || user.balance < ante * (CALL_MULT + 1)}
              className="px-16 py-8 rounded-2xl text-3xl font-black tracking-wider bg-gradient-to-r from-red-600 to-red-700 hover:from-red-500 hover:to-red-600 border-b-8 border-red-900 active:border-b-2 transition-all active:scale-95 shadow-2xl disabled:opacity-50">
              DEAL [SPACE]
            </button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-4">
        <HandRow label="Dealer" badge={dealerHand && settled
          ? (dealerQualifies(dealerHand) ? dealerHand.name : `${dealerHand.name} — NO QUALIFY`) : null}>
          {(dealer.length ? dealer : [null, null]).map((c: PokerCard | null, i) => (
            <PlayingCard key={i} card={c} faceDown={!!c && !(called && settled)} backClass="bg-red-800 border-red-500"
              highlight={!!c && !!dealerBest?.has(c)} />
          ))}
        </HandRow>

        <HandRow label="Board">
          {Array.from({ length: 5 }, (_, i) => {
            const c = board[i] ?? null;
            return (
              <PlayingCard key={i} card={c} size="sm" faceDown={!!c && i >= shown} backClass="bg-red-800 border-red-500"
                highlight={!!c && i < shown && !!best?.has(c)} dim={!!best && !!c && !best.has(c)} />
            );
          })}
        </HandRow>

        <div className="flex justify-center gap-6">
          <BetSpot label="Ante" amount={ante} state={outcome?.ante ?? (phase === "betting" ? "empty" : "open")} />
          <BetSpot label={`Call (${CALL_MULT}×)`} amount={called ? ante * CALL_MULT : 0}
            state={outcome?.call ?? (called ? "open" : "empty")} />
        </div>

        <HandRow label="You" badge={playerHand?.name}>
          {(player.length ? player : [null, null]).map((c: PokerCard | null, i) => (
            <PlayingCard key={i} card={c} highlight={!!c && !!best?.has(c)} dim={!!best && !!c && !best.has(c)} />
          ))}
        </HandRow>
      </div>

      <TableMessage message={message} sub={sub} />

      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-0.5 text-[11px] font-mono">
        <div className="col-span-2 text-center text-white/40 mb-0.5">ANTE PAYS</div>
        {ANTE_PAYS.map(r => (
          <div key={r.label}
            className={`flex justify-between px-2 py-0.5 rounded ${winningRow === r.cat ? "bg-red-600 text-white font-black" : "text-emerald-100/60"}`}>
            <span>{r.label}</span><span>{r.pays}:1</span>
          </div>
        ))}
      </div>
    </PokerTableShell>
  );
}
