"use client";
import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import BetSelector from "@/components/BetSelector";
import PlayingCard from "@/components/PlayingCard";
import PokerTableShell, { TableMessage, BetSpot } from "@/components/PokerTableShell";
import { saveSession } from "@/lib/session";
import { useSessionUser } from "@/lib/useSessionUser";
import { playWin, playBigWin, playLose, playCardFlip, playChipClick } from "@/lib/sounds";
import { makeDeck, isRed, isJoker } from "@/lib/poker";
import {
  PaiGowCat,
  PaiGowRank,
  PaiGowSplit,
  comparePaiGow,
  evaluateHigh,
  evaluateLow,
  houseWaySplit,
  isDealerQueenHigh,
  sortPaiGowCards,
} from "@/lib/paiGow";
import { PokerCard } from "@/types";

// EZ Pai Gow Poker (53-card deck with semi-wild "bug" Joker):
//  - Both player and dealer get 7 cards and split into a 5-card High hand and 2-card Low hand.
//  - High hand must outrank Low hand (no fouls).
//  - Win both hands → 1:1 (no commission). Win one, lose one → Push. Lose both → Lose.
//  - Ties ("copies") go to the dealer; dealer Queen-High in 5-card High is an automatic Push.

const MIN_BET = 1;

type Phase = "betting" | "setting" | "result";
type SpotState = "open" | "won" | "lost" | "push" | "empty";

interface Showdown {
  playerHigh: PaiGowRank;
  playerLow: PaiGowRank;
  dealerSplit: PaiGowSplit;
  highResult: "win" | "lose" | "copy";
  lowResult: "win" | "lose" | "copy";
  queenHighPush: boolean;
  spot: SpotState;
}

const THEME = {
  bg: "bg-emerald-950",
  border: "border-emerald-500",
  felt: "bg-gradient-to-b from-emerald-900 to-teal-950",
  accent: "text-emerald-300",
};

export default function PaiGowPage() {
  const router = useRouter();
  const user = useSessionUser();
  const [bet, setBet] = useState(10);
  const [phase, setPhase] = useState<Phase>("betting");
  const [playerCards, setPlayerCards] = useState<PokerCard[]>([]);
  const [dealerCards, setDealerCards] = useState<PokerCard[]>([]);
  const [lowIndices, setLowIndices] = useState<number[]>([]);
  const [showdown, setShowdown] = useState<Showdown | null>(null);
  const [message, setMessage] = useState("SET YOUR BET AND DEAL!");
  const [sub, setSub] = useState<string | null>("Split 7 cards into 5-card High & 2-card Low · No commission · Dealer Q-High pushes");
  const [winEffect, setWinEffect] = useState({ show: false, big: false });

  const record = useCallback(async (delta: number, result: string) => {
    if (!user) return;
    const res = await fetch("/api/game-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: user.id, game: "pai-gow", result, amount: delta }),
    });
    if (res.ok) {
      const { user: updated } = await res.json();
      saveSession(updated);
    }
  }, [user]);

  const deal = useCallback(() => {
    if (!user) return;
    if (bet < MIN_BET) { setMessage(`MINIMUM BET IS ${MIN_BET}!`); return; }
    if (user.balance < bet) { setMessage("NOT ENOUGH CREDITS!"); return; }

    const deck = makeDeck(true);
    setPlayerCards(sortPaiGowCards(deck.slice(0, 7)));
    setDealerCards(sortPaiGowCards(deck.slice(7, 14)));
    setLowIndices([]);
    setShowdown(null);
    setPhase("setting");
    setMessage("TAP 2 CARDS (OR [1–7]) FOR YOUR LOW HAND, OR PRESS HOUSE WAY [H]");
    setSub("Joker acts as Ace, or completes a Straight / Flush");
    Array.from({ length: 7 }, (_, i) => setTimeout(playCardFlip, i * 65));
  }, [user, bet]);

  const toggleLow = useCallback((idx: number) => {
    if (phase !== "setting") return;
    playChipClick();
    setLowIndices(prev => {
      if (prev.includes(idx)) return prev.filter(i => i !== idx);
      if (prev.length < 2) return [...prev, idx];
      // Replace the oldest Low selection so switching takes a single tap
      return [prev[1], idx];
    });
  }, [phase]);

  const applyHouseWay = useCallback(() => {
    if (phase !== "setting" || playerCards.length !== 7) return;
    playChipClick();
    const hw = houseWaySplit(playerCards);
    setLowIndices([...hw.lowIndices]);
  }, [phase, playerCards]);

  // Live preview of the player's current split while setting
  const selectedLowCards = lowIndices.map(i => playerCards[i]).filter(Boolean);
  const selectedHighCards = playerCards.filter((_, i) => !lowIndices.includes(i));
  const previewHigh = lowIndices.length === 2 ? evaluateHigh(selectedHighCards) : null;
  const previewLow = lowIndices.length === 2 ? evaluateLow(selectedLowCards) : null;
  const splitValid = !!(previewHigh && previewLow && comparePaiGow(previewHigh, previewLow) > 0);

  const setHand = useCallback(async () => {
    if (phase !== "setting" || !previewHigh || !previewLow || !splitValid) return;

    setPhase("result");
    [0, 80, 160, 240, 320].forEach(ms => setTimeout(playCardFlip, ms));

    const dSplit = houseWaySplit(dealerCards);
    const qHighPush = isDealerQueenHigh(dSplit.high);

    const hCmp = comparePaiGow(previewHigh, dSplit.high);
    const lCmp = comparePaiGow(previewLow, dSplit.low);
    const highResult: "win" | "lose" | "copy" = hCmp > 0 ? "win" : hCmp === 0 ? "copy" : "lose";
    const lowResult: "win" | "lose" | "copy" = lCmp > 0 ? "win" : lCmp === 0 ? "copy" : "lose";

    const playerWinsHigh = hCmp > 0;
    const playerWinsLow = lCmp > 0;

    let delta = 0;
    let result = "push";
    let spot: SpotState = "push";
    let msg = "";
    let subMsg: string | null = null;
    let big = false;

    if (qHighPush) {
      delta = 0;
      result = "dealer-queen-high-push";
      spot = "push";
      msg = "DEALER QUEEN-HIGH PAI GOW — PUSH";
      subMsg = "EZ Pai Gow rule — bet returned";
    } else if (playerWinsHigh && playerWinsLow) {
      delta = bet;
      result = "win";
      spot = "won";
      big = previewHigh.cat >= PaiGowCat.Quads;
      msg = `YOU WIN BOTH HANDS! +${bet.toLocaleString()} CREDITS`;
      subMsg = `High: ${previewHigh.name} · Low: ${previewLow.name}`;
    } else if (!playerWinsHigh && !playerWinsLow) {
      delta = -bet;
      result = "lose";
      spot = "lost";
      msg = `DEALER WINS BOTH HANDS — -${bet.toLocaleString()} CREDITS`;
      subMsg = `Dealer High: ${dSplit.high.name} · Low: ${dSplit.low.name}`;
    } else {
      delta = 0;
      result = "push";
      spot = "push";
      msg = "SPLIT HANDS — PUSH";
      subMsg = playerWinsHigh
        ? `You won High (${previewHigh.name}), Dealer took Low (${lowResult === "copy" ? "copy" : dSplit.low.name})`
        : `Dealer took High (${highResult === "copy" ? "copy" : dSplit.high.name}), You won Low (${previewLow.name})`;
    }

    setShowdown({
      playerHigh: previewHigh,
      playerLow: previewLow,
      dealerSplit: dSplit,
      highResult,
      lowResult,
      queenHighPush: qHighPush,
      spot,
    });
    setMessage(msg);
    setSub(subMsg);

    await new Promise(r => setTimeout(r, 380));
    if (delta > 0) {
      if (big) playBigWin(); else playWin();
      setWinEffect({ show: true, big });
    } else if (delta < 0) {
      playLose();
    }
    record(delta, result);
  }, [phase, previewHigh, previewLow, splitValid, dealerCards, bet, record]);

  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.key === "Escape") { router.push("/games/poker"); return; }
      if (phase === "betting" || phase === "result") {
        if (e.code === "Space") { e.preventDefault(); deal(); }
      } else if (phase === "setting") {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < 7) toggleLow(idx);
        if (e.key.toLowerCase() === "h") applyHouseWay();
        if (e.code === "Space" && splitValid) { e.preventDefault(); setHand(); }
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [phase, deal, toggleLow, applyHouseWay, setHand, splitValid, router]);

  if (!user) return null;

  const badgeClass = (res: "win" | "lose" | "copy") =>
    res === "win" ? "bg-green-600 text-white" : "bg-red-700 text-white";

  return (
    <PokerTableShell
      user={user}
      title="PAI GOW POKER"
      theme={THEME}
      winEffect={winEffect}
      onWinEffectDone={() => setWinEffect({ show: false, big: false })}
      headerRight={
        <span className="text-[11px] font-mono text-emerald-200/70">EZ · NO COMMISSION</span>
      }
      controls={
        phase === "setting" ? (
          <div className="flex flex-wrap justify-center gap-4">
            <button
              onClick={applyHouseWay}
              className="px-8 py-6 rounded-2xl text-xl font-black bg-teal-700 hover:bg-teal-600 border-b-8 border-teal-950 active:border-b-2 transition-all active:scale-95 shadow-xl"
            >
              HOUSE WAY [H]
            </button>
            <button
              onClick={setHand}
              disabled={!splitValid}
              className="px-10 py-6 rounded-2xl text-xl md:text-2xl font-black bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 border-b-8 border-emerald-900 active:border-b-2 transition-all active:scale-95 shadow-xl disabled:opacity-40"
            >
              SET HAND [SPACE]
            </button>
          </div>
        ) : (
          <>
            <BetSelector balance={user.balance} bet={bet} onChange={setBet} disabled={false} />
            <button
              onClick={deal}
              disabled={bet < MIN_BET || user.balance < bet}
              className="px-16 py-8 rounded-2xl text-3xl font-black tracking-wider bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 border-b-8 border-emerald-900 active:border-b-2 transition-all active:scale-95 shadow-2xl disabled:opacity-50"
            >
              DEAL [SPACE]
            </button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-5">
        {/* Dealer section */}
        {showdown ? (
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <div className="flex flex-col items-center gap-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-white/60 font-mono uppercase">Dealer High (5)</span>
                <span className="px-2 py-0.5 rounded bg-black/50 text-yellow-300 text-[10px] font-black font-mono">
                  {showdown.dealerSplit.high.name}
                </span>
              </div>
              <div className="flex gap-1">
                {showdown.dealerSplit.highCards.map((c, i) => (
                  <PlayingCard key={i} card={c} size="xs" />
                ))}
              </div>
            </div>
            <div className="hidden sm:block w-px h-16 bg-white/15" />
            <div className="flex flex-col items-center gap-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-white/60 font-mono uppercase">Dealer Low (2)</span>
                <span className="px-2 py-0.5 rounded bg-black/50 text-yellow-300 text-[10px] font-black font-mono">
                  {showdown.dealerSplit.low.name}
                </span>
              </div>
              <div className="flex gap-1">
                {showdown.dealerSplit.lowCards.map((c, i) => (
                  <PlayingCard key={i} card={c} size="xs" />
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <span className="text-xs text-white/60 uppercase tracking-wider font-mono">Dealer (7 Cards)</span>
            <div className="flex gap-1 md:gap-1.5 justify-center">
              {(dealerCards.length ? dealerCards : Array(7).fill(null)).map((c: PokerCard | null, i) => (
                <PlayingCard key={i} card={c} size="xs" faceDown={!!c} backClass="bg-emerald-800 border-emerald-500" />
              ))}
            </div>
          </div>
        )}

        {/* Bet spot + comparison pills */}
        <div className="flex items-center justify-center gap-6">
          {showdown && (
            <div className={`px-3 py-1 rounded-full text-xs font-black font-mono ${badgeClass(showdown.highResult)}`}>
              HIGH: {showdown.highResult === "win" ? "YOU WIN" : showdown.highResult === "copy" ? "DEALER COPY" : "DEALER"}
            </div>
          )}
          <BetSpot
            label="Bet"
            amount={bet}
            state={showdown?.spot ?? (phase === "betting" ? "empty" : "open")}
          />
          {showdown && (
            <div className={`px-3 py-1 rounded-full text-xs font-black font-mono ${badgeClass(showdown.lowResult)}`}>
              LOW: {showdown.lowResult === "win" ? "YOU WIN" : showdown.lowResult === "copy" ? "DEALER COPY" : "DEALER"}
            </div>
          )}
        </div>

        {/* Player section */}
        {phase === "setting" ? (
          <div className="flex flex-col items-center gap-3">
            <span className="text-xs text-white/70 uppercase tracking-wider font-mono">
              Your 7 Cards — Pick 2 for Low Hand
            </span>
            <div className="flex gap-1.5 md:gap-2 justify-center flex-wrap">
              {playerCards.map((card, i) => {
                const inLow = lowIndices.includes(i);
                const joker = isJoker(card);
                const color = joker ? "text-purple-700" : isRed(card) ? "text-red-600" : "text-neutral-900";
                return (
                  <button
                    key={i}
                    onClick={() => toggleLow(i)}
                    className={`relative w-12 h-20 md:w-16 md:h-24 rounded-xl border-3 flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 shadow-lg ${
                      inLow
                        ? "border-yellow-400 bg-yellow-50 -translate-y-2 ring-4 ring-yellow-400/40"
                        : joker
                          ? "border-purple-500 bg-purple-50 hover:border-purple-300"
                          : "border-neutral-300 bg-white hover:border-emerald-300"
                    }`}
                  >
                    <span className={`absolute -top-2.5 left-1/2 -translate-x-1/2 px-1.5 rounded text-[9px] font-black tracking-wider ${
                      inLow ? "bg-yellow-400 text-neutral-950" : "bg-emerald-800 text-emerald-100"
                    }`}>
                      {inLow ? "LOW" : "HIGH"}
                    </span>
                    <span className={`text-base md:text-xl font-black leading-none ${color}`}>{card.value}</span>
                    <span className={`text-base md:text-xl leading-none ${color}`}>{card.suit}</span>
                    <span className="text-[10px] font-mono text-neutral-400">[{i + 1}]</span>
                  </button>
                );
              })}
            </div>

            {/* Live split validation bar */}
            <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2 bg-black/40 rounded-xl p-3 border border-white/10 text-xs font-mono">
              <div className="flex items-center justify-between px-2">
                <span className="text-emerald-200/70">HIGH (5):</span>
                <span className="font-black text-white">
                  {previewHigh ? previewHigh.name : `${selectedHighCards.length}/5 cards`}
                </span>
              </div>
              <div className="flex items-center justify-between px-2">
                <span className="text-yellow-300/80">LOW (2):</span>
                <span className="font-black text-yellow-300">
                  {previewLow ? previewLow.name : `${lowIndices.length}/2 selected`}
                </span>
              </div>
              {lowIndices.length === 2 && (
                <div className={`sm:col-span-2 text-center pt-1 border-t border-white/10 font-black ${
                  splitValid ? "text-emerald-400" : "text-red-400"
                }`}>
                  {splitValid ? "✓ VALID SPLIT — READY TO SET" : "✗ FOUL HAND — 5-CARD HIGH MUST BEAT 2-CARD LOW"}
                </div>
              )}
            </div>
          </div>
        ) : showdown ? (
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <div className="flex flex-col items-center gap-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-white/60 font-mono uppercase">Your High (5)</span>
                <span className="px-2 py-0.5 rounded bg-black/50 text-yellow-300 text-[10px] font-black font-mono">
                  {showdown.playerHigh.name}
                </span>
              </div>
              <div className="flex gap-1">
                {showdown.playerHigh.cards.map((c, i) => (
                  <PlayingCard key={i} card={c} size="xs" highlight={showdown.highResult === "win"} />
                ))}
              </div>
            </div>
            <div className="hidden sm:block w-px h-16 bg-white/15" />
            <div className="flex flex-col items-center gap-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-white/60 font-mono uppercase">Your Low (2)</span>
                <span className="px-2 py-0.5 rounded bg-black/50 text-yellow-300 text-[10px] font-black font-mono">
                  {showdown.playerLow.name}
                </span>
              </div>
              <div className="flex gap-1">
                {showdown.playerLow.cards.map((c, i) => (
                  <PlayingCard key={i} card={c} size="xs" highlight={showdown.lowResult === "win"} />
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <span className="text-xs text-white/60 uppercase tracking-wider font-mono">You (7 Cards)</span>
            <div className="flex gap-1 md:gap-1.5 justify-center">
              {Array.from({ length: 7 }, (_, i) => (
                <PlayingCard key={i} card={null} size="xs" />
              ))}
            </div>
          </div>
        )}
      </div>

      <TableMessage message={message} sub={sub} />
    </PokerTableShell>
  );
}
