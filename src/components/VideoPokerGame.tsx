"use client";
import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import BalanceBar from "@/components/BalanceBar";
import BetSelector from "@/components/BetSelector";
import WinEffect from "@/components/WinEffect";
import { saveSession } from "@/lib/session";
import { useSessionUser } from "@/lib/useSessionUser";
import { playWin, playBigWin, playLose, playCardFlip } from "@/lib/sounds";
import { makeDeck, isRed, isJoker } from "@/lib/poker";
import { VideoPokerVariant } from "@/lib/videoPoker";
import { PokerCard } from "@/types";

const MIN_BET = 1;

/** Tailwind classes per variant (must be literal strings so Tailwind generates them). */
export interface VideoPokerTheme {
  bg: string;          // page background, e.g. "bg-green-950"
  border: string;      // machine border, e.g. "border-green-600"
  accent: string;      // title text, e.g. "text-green-400"
  rowHit: string;      // winning pay-table row, e.g. "bg-green-700 text-white"
  button: string;      // main button gradient + border
}

type Phase = "idle" | "hold" | "result";

export default function VideoPokerGame({ variant, theme }: { variant: VideoPokerVariant; theme: VideoPokerTheme }) {
  const router = useRouter();
  const user = useSessionUser();
  const [deck, setDeck] = useState<PokerCard[]>([]);
  const [hand, setHand] = useState<PokerCard[]>([]);
  const [held, setHeld] = useState([false, false, false, false, false]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [message, setMessage] = useState("SET YOUR BET AND PRESS DEAL!");
  const [winLabel, setWinLabel] = useState<string | null>(null);
  const [winAmount, setWinAmount] = useState(0);
  const [bet, setBet] = useState(10);
  const [winEffect, setWinEffect] = useState<{ show: boolean; big: boolean }>({ show: false, big: false });

  const deal = useCallback(() => {
    if (!user || user.balance < bet || bet < MIN_BET) {
      setMessage(bet < MIN_BET ? `MINIMUM BET IS ${MIN_BET}!` : "NOT ENOUGH CREDITS!");
      return;
    }
    const newDeck = makeDeck(variant.useJoker);
    const dealt = newDeck.slice(0, 5);
    setHand(dealt);
    setDeck(newDeck.slice(5));
    setHeld([false, false, false, false, false]);
    setPhase("hold");
    setWinAmount(0);
    // Show what the dealt hand already makes, to help decide what to hold
    const pre = variant.evaluate(dealt);
    setWinLabel(pre.pays > 0 ? pre.label : null);
    setMessage(pre.pays > 0
      ? `DEALT: ${pre.label} — HOLD [1–5], THEN DRAW`
      : "TAP CARDS OR [1–5] TO HOLD, THEN DRAW");
    [0, 80, 160, 240, 320].forEach((ms) => setTimeout(playCardFlip, ms));
  }, [user, bet, variant]);

  const draw = useCallback(async () => {
    if (phase !== "hold" || !user) return;

    const remaining = [...deck];
    const finalHand = hand.map((card, i) => (held[i] ? card : remaining.shift()!));
    setHand(finalHand);
    setPhase("result");

    const replacedCount = held.filter((h) => !h).length;
    Array.from({ length: replacedCount }).forEach((_, i) => setTimeout(playCardFlip, i * 80));

    const { label, pays } = variant.evaluate(finalHand);
    const delta = pays * bet - bet; // net: pays is total return per credit
    setWinAmount(delta);
    setWinLabel(pays > 0 ? label : null);
    setMessage(
      pays === 0 ? "NO WIN — DEAL AGAIN" :
      delta === 0 ? `${label} — BET RETURNED` :
      `${label}! +${delta.toLocaleString()} CREDITS`
    );

    const bigWin = pays >= variant.bigWinPays;
    setTimeout(() => {
      if (delta > 0) {
        if (bigWin) playBigWin(); else playWin();
        setWinEffect({ show: true, big: bigWin });
      } else if (pays === 0) {
        playLose();
      }
    }, replacedCount * 80 + 100);

    const res = await fetch("/api/game-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: user.id, game: variant.gameId, result: label.toLowerCase(), amount: delta,
      }),
    });
    if (res.ok) {
      const { user: updated } = await res.json();
      saveSession(updated);
    }
  }, [phase, user, deck, hand, held, bet, variant]);

  const toggleHold = useCallback(
    (i: number) => { if (phase === "hold") setHeld((p) => p.map((v, idx) => idx === i ? !v : v)); },
    [phase]
  );

  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        if (phase === "idle" || phase === "result") deal();
        else draw();
      }
      if (phase === "hold") {
        const i = Number(e.key) - 1;
        if (i >= 0 && i < 5) toggleHold(i);
      }
      if (e.key === "Escape") router.push("/games/poker");
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [phase, deal, draw, toggleHold, router]);

  if (!user) return null;

  return (
    <div className={`flex flex-col min-h-screen ${theme.bg} text-white`}>
      <BalanceBar user={user} onLogout={() => router.replace("/")} />
      <WinEffect show={winEffect.show} game="poker" big={winEffect.big}
        onDone={() => setWinEffect({ show: false, big: false })} />

      <div className="flex flex-col items-center justify-center flex-1 gap-5 px-4 md:px-6 pt-24 pb-6">
        <button onClick={() => router.push("/games/poker")}
          className="self-start px-4 py-2 bg-black/40 hover:bg-black/60 border border-neutral-700 rounded-lg text-sm font-mono">
          ← [ESC] POKER MENU
        </button>

        <div className={`w-full max-w-2xl bg-black rounded-3xl p-4 md:p-6 border-8 ${theme.border} shadow-2xl`}>
          <div className={`text-center text-lg font-black tracking-widest mb-3 pb-3 border-b border-neutral-800 ${theme.accent}`}>
            VIDEO POKER — {variant.title}
          </div>

          {/* Pay table */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 mb-4 text-[11px] md:text-xs font-mono">
            {variant.paytable.map((row) => {
              const hit = winLabel === row.label;
              return (
                <div key={row.label}
                  className={`flex justify-between px-2 py-0.5 rounded ${hit ? `${theme.rowHit} font-black` : "text-neutral-400"}`}>
                  <span>{row.label}</span>
                  <span className={hit ? "" : "text-yellow-500"}>{(row.pays * bet).toLocaleString()}</span>
                </div>
              );
            })}
          </div>

          <div className="flex gap-2 md:gap-3 justify-center">
            {(hand.length === 0 ? Array(5).fill(null) : hand).map((card: PokerCard | null, i) => {
              if (card === null) {
                return <div key={i} className="flex-1 aspect-[2/3] bg-neutral-900 rounded-xl border-2 border-neutral-700 flex items-center justify-center text-4xl text-neutral-700">?</div>;
              }
              const wild = variant.isWild?.(card) ?? false;
              const joker = isJoker(card);
              const color = joker ? "text-purple-700" : isRed(card) ? "text-red-500" : "text-neutral-900";
              return (
                <button key={i} onClick={() => toggleHold(i)} disabled={phase !== "hold"}
                  className={`relative flex-1 aspect-[2/3] rounded-xl border-4 flex flex-col items-center justify-center gap-1 transition-all active:scale-95 disabled:cursor-default ${
                    held[i] ? "border-yellow-400 bg-yellow-50" : wild ? "border-purple-500 bg-purple-50" : "bg-white border-neutral-300 hover:border-neutral-400"
                  }`}>
                  {wild && <span className="absolute top-1 text-[9px] md:text-[10px] font-black px-1 rounded bg-purple-600 text-white tracking-wider">WILD</span>}
                  <span className={`text-2xl md:text-3xl font-black leading-none ${color}`}>{card.value}</span>
                  <span className={`text-xl md:text-2xl leading-none ${color}`}>{card.suit}</span>
                  {held[i] && <span className="text-xs font-black text-yellow-600 mt-1 tracking-wider">HELD</span>}
                  {phase === "hold" && <span className="text-xs text-neutral-400 mt-0.5">[{i + 1}]</span>}
                </button>
              );
            })}
          </div>

          <div className="mt-4 bg-neutral-950 p-3 rounded-lg border border-neutral-800 text-center min-h-12 flex items-center justify-center">
            <p className={`font-mono text-sm font-bold tracking-wide ${winAmount > 0 ? "text-green-400" : "text-white"}`}>
              {message}
            </p>
          </div>
        </div>

        <BetSelector balance={user.balance} bet={bet} onChange={setBet} disabled={phase === "hold"} />

        <button
          onClick={() => { if (phase === "idle" || phase === "result") deal(); else draw(); }}
          disabled={(phase === "idle" || phase === "result") && (user.balance < bet || bet < MIN_BET)}
          className={`px-16 py-8 rounded-2xl text-3xl font-black tracking-wider border-b-8 active:border-b-2 transition-all active:scale-95 shadow-2xl disabled:opacity-50 ${theme.button}`}>
          {phase === "hold" ? "DRAW [SPACE]" : "DEAL [SPACE]"}
        </button>
      </div>
    </div>
  );
}
