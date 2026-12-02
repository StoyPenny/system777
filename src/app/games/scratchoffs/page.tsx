"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import BalanceBar from "@/components/BalanceBar";
import BetSelector from "@/components/BetSelector";
import WinEffect from "@/components/WinEffect";
import ScratchCanvas from "@/components/ScratchCanvas";
import { saveSession } from "@/lib/session";
import { useSessionUser } from "@/lib/useSessionUser";
import { playWin, playBigWin, playLose, playChipClick } from "@/lib/sounds";
import {
  SCRATCH_THEMES,
  THEME_MAP,
  ScratchThemeId,
  ScratchCardInstance,
  generateScratchCard,
} from "@/lib/scratchCards";
import { UserProfile } from "@/types";

type Phase = "betting" | "scratching" | "result";

const MIN_BET = 1;
const BIG_WIN_MULT = 10;

function padCode(n: number): string {
  return n.toString().padStart(2, "0");
}

function historyPillClass(mult: number): string {
  if (mult >= BIG_WIN_MULT) return "bg-yellow-400 text-black";
  if (mult > 1) return "bg-green-600 text-white";
  if (mult === 1) return "bg-neutral-600 text-white";
  return "bg-neutral-800 text-neutral-500";
}

export default function ScratchOffsPage() {
  const router = useRouter();
  const user = useSessionUser();

  const [theme, setTheme] = useState<ScratchThemeId>("lucky7s");
  const [bet, setBet] = useState(10);
  const [phase, setPhase] = useState<Phase>("betting");
  const [card, setCard] = useState<ScratchCardInstance | null>(null);
  const [cardKey, setCardKey] = useState(1);
  const [scratchPct, setScratchPct] = useState(0);
  const [quickRevealNonce, setQuickRevealNonce] = useState(0);
  const [message, setMessage] = useState("PICK A SCRATCH CARD, SET YOUR BET & BUY!");
  const [sessionNet, setSessionNet] = useState(0);
  const [recent, setRecent] = useState<{ id: number; mult: number }[]>([]);
  const [winEffect, setWinEffect] = useState({ show: false, big: false });

  const nextCardIdRef = useRef(1);
  const settledCardIdRef = useRef<number | null>(null);
  const userRef = useRef<UserProfile | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const themeCfg = THEME_MAP[theme];

  const recordOutcome = useCallback(async (finishedCard: ScratchCardInstance) => {
    const u = userRef.current;
    if (!u) return;
    const delta = finishedCard.payout - finishedCard.bet;
    const result = delta > 0 ? "win" : delta < 0 ? "lose" : "push";
    try {
      const res = await fetch("/api/game-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: u.id,
          game: "scratchoffs",
          result,
          amount: delta,
        }),
      });
      if (res.ok) {
        const { user: updated } = await res.json();
        userRef.current = updated;
        saveSession(updated);
      }
    } catch {
      // Network error — balance stays at last confirmed value
    }
  }, []);

  const settleCard = useCallback(
    (finishedCard: ScratchCardInstance, silent = false) => {
      if (settledCardIdRef.current === finishedCard.id) return;
      settledCardIdRef.current = finishedCard.id;

      const delta = finishedCard.payout - finishedCard.bet;
      setSessionNet((n) => n + delta);
      setRecent((r) => [{ id: finishedCard.id, mult: finishedCard.totalMult }, ...r].slice(0, 10));

      if (!silent) {
        setPhase("result");
        setScratchPct(100);

        if (finishedCard.totalMult >= BIG_WIN_MULT) {
          playBigWin();
          setWinEffect({ show: true, big: true });
          setMessage(
            `🔥 ${finishedCard.summary}  +${delta.toLocaleString()} CREDITS!`
          );
        } else if (delta > 0) {
          playWin();
          setWinEffect({ show: true, big: false });
          setMessage(
            `${finishedCard.summary}  +${delta.toLocaleString()} CREDITS`
          );
        } else if (delta === 0) {
          playWin();
          setMessage(
            `${finishedCard.summary}  MONEY BACK (PUSH)`
          );
        } else {
          playLose();
          setMessage(
            `${finishedCard.summary}  -${finishedCard.bet.toLocaleString()} CREDITS`
          );
        }
      }

      void recordOutcome(finishedCard);
    },
    [recordOutcome]
  );

  const handleRevealComplete = useCallback(() => {
    if (!card) return;
    settleCard(card, false);
  }, [card, settleCard]);

  const reset = useCallback(() => {
    setCard(null);
    setScratchPct(0);
    setCardKey((k) => k + 1);
    setPhase("betting");
    setMessage("PICK A SCRATCH CARD, SET YOUR BET & BUY!");
  }, []);

  const selectTheme = useCallback(
    (nextTheme: ScratchThemeId) => {
      if (phase === "scratching") return;
      if (nextTheme === theme) return;
      playChipClick();
      setTheme(nextTheme);
      if (phase === "result") {
        setCard(null);
        setScratchPct(0);
        setCardKey((k) => k + 1);
        setPhase("betting");
        setMessage("PICK A SCRATCH CARD, SET YOUR BET & BUY!");
      }
    },
    [phase, theme]
  );

  const cycleTheme = useCallback(
    (dir: 1 | -1 = 1) => {
      if (phase === "scratching") return;
      const idx = SCRATCH_THEMES.findIndex((t) => t.id === theme);
      const next = SCRATCH_THEMES[(idx + dir + SCRATCH_THEMES.length) % SCRATCH_THEMES.length];
      selectTheme(next.id);
    },
    [phase, theme, selectTheme]
  );

  const buyCard = useCallback(() => {
    const u = userRef.current;
    if (!u) return;
    if (bet < MIN_BET) {
      setMessage(`MINIMUM BET IS ${MIN_BET}!`);
      return;
    }
    if (u.balance < bet) {
      setMessage("NOT ENOUGH CREDITS!");
      return;
    }

    playChipClick();
    const id = nextCardIdRef.current++;
    const fresh = generateScratchCard(id, theme, bet);
    setCard(fresh);
    setScratchPct(0);
    setCardKey((k) => k + 1);
    setPhase("scratching");
    setMessage("RUB OFF THE METALLIC FOIL — OR PRESS [SPACE] TO QUICK-REVEAL!");
  }, [bet, theme]);

  const triggerQuickReveal = useCallback(() => {
    if (phase !== "scratching") return;
    setQuickRevealNonce((n) => n + 1);
  }, [phase]);

  const leaveToLobby = useCallback(() => {
    // Prevent abandoning a partially scratched losing ticket without settling
    if (phase === "scratching" && card) {
      settleCard(card, true);
    }
    router.push("/lobby");
  }, [phase, card, settleCard, router]);

  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        leaveToLobby();
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        if (phase === "betting") buyCard();
        else if (phase === "scratching") triggerQuickReveal();
        else reset();
        return;
      }
      if (phase === "betting") {
        if (e.key === "ArrowRight" || e.key.toLowerCase() === "t") {
          e.preventDefault();
          cycleTheme(1);
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          cycleTheme(-1);
        }
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [phase, buyCard, triggerQuickReveal, reset, cycleTheme, leaveToLobby]);

  if (!user) return null;

  // Show balance minus active ticket cost while scratching so the top bar
  // reflects ticket purchase immediately without spoiling a hidden win
  const displayUser: UserProfile =
    phase === "scratching" && card
      ? { ...user, balance: Math.max(0, user.balance - card.bet) }
      : user;

  const activeBet = card ? card.bet : bet;
  const isResult = phase === "result";

  return (
    <div className="flex flex-col min-h-screen bg-zinc-950 text-white">
      <BalanceBar user={displayUser} onLogout={() => router.replace("/")} />
      <WinEffect
        show={winEffect.show}
        game="scratchoffs"
        big={winEffect.big}
        onDone={() => setWinEffect({ show: false, big: false })}
      />

      <div className="flex flex-col items-center gap-4 p-4 pt-24 pb-8 w-full max-w-2xl mx-auto">
        <div className="w-full flex items-center justify-between gap-2">
          <button
            onClick={leaveToLobby}
            className="px-4 py-2 bg-black/40 hover:bg-black/60 border border-neutral-700 rounded-lg text-sm font-mono"
          >
            ← [ESC] LOBBY
          </button>
          <span className="text-xs font-mono text-neutral-500">
            SWITCH CARD: [←/→] OR [T]
          </span>
        </div>

        {/* Themed Scratch Card Picker */}
        <div className="w-full grid grid-cols-3 gap-2.5">
          {SCRATCH_THEMES.map((t) => {
            const selected = t.id === theme;
            const locked = phase === "scratching";
            return (
              <button
                key={t.id}
                onClick={() => selectTheme(t.id)}
                disabled={locked}
                className={`rounded-xl p-3 border-2 text-left transition-all active:scale-95 disabled:cursor-not-allowed ${
                  selected
                    ? `${t.tabActive} shadow-lg`
                    : "bg-neutral-900 border-neutral-800 text-neutral-300 hover:border-neutral-600 disabled:opacity-45"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-2xl leading-none">{t.emoji}</span>
                  <span
                    className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                      selected
                        ? "bg-black/30 text-white"
                        : "bg-neutral-800 text-yellow-400"
                    }`}
                  >
                    MAX {t.maxMult}×
                  </span>
                </div>
                <p className="font-black text-sm mt-2 leading-tight">{t.name}</p>
                <p
                  className={`text-[10px] font-mono mt-0.5 truncate ${
                    selected ? "text-white/80" : "text-neutral-500"
                  }`}
                >
                  {t.foilLabel}
                </p>
              </button>
            );
          })}
        </div>

        {/* Main Scratch-Off Cabinet */}
        <div
          className={`w-full bg-black rounded-3xl p-3.5 md:p-5 border-8 ${themeCfg.cabinetBorder} shadow-2xl transition-colors`}
        >
          {/* Cabinet Header */}
          <div className="flex items-center justify-between gap-2 mb-3 pb-2.5 border-b border-neutral-800 flex-wrap">
            <div className="flex items-center gap-2">
              <span className={`text-lg font-black tracking-widest ${themeCfg.titleColor}`}>
                SCRATCH-OFFS
              </span>
              <span className={`text-[10px] font-mono px-2 py-0.5 rounded border ${themeCfg.badgeBg}`}>
                {themeCfg.foilLabel}
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs font-mono text-neutral-400">
              <span>
                SESSION{" "}
                <span
                  className={
                    sessionNet > 0
                      ? "text-green-400 font-bold"
                      : sessionNet < 0
                      ? "text-red-400 font-bold"
                      : "text-neutral-300"
                  }
                >
                  {sessionNet > 0 ? "+" : ""}
                  {sessionNet.toLocaleString()}
                </span>
              </span>
              {phase === "scratching" && (
                <span className="px-2 py-0.5 rounded bg-yellow-500/20 border border-yellow-500/40 text-yellow-300 font-bold">
                  {scratchPct}%
                </span>
              )}
            </div>
          </div>

          {/* Printed Scratch Ticket */}
          <div
            className={`relative rounded-2xl p-3 md:p-4 bg-gradient-to-br ${themeCfg.ticketBg} border-2 ${themeCfg.ticketBorder} shadow-inner`}
          >
            {/* Ticket Top Banner */}
            <div className="flex items-center justify-between gap-2 mb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-2xl">{themeCfg.emoji}</span>
                  <h2 className="text-xl md:text-2xl font-black tracking-wider text-white drop-shadow">
                    {themeCfg.shortName}
                  </h2>
                </div>
                <p className="text-[11px] text-white/70 font-mono mt-0.5">
                  {themeCfg.tagline}
                </p>
              </div>
              <div className="text-right font-mono shrink-0">
                <div className="text-[10px] text-white/50">
                  {card ? `#${card.serial}` : "#S777-NEW"}
                </div>
                <div className="mt-0.5 inline-block px-2.5 py-0.5 rounded-md bg-black/50 border border-white/15 text-xs font-black text-yellow-400">
                  TICKET {activeBet.toLocaleString()} CR
                </div>
              </div>
            </div>

            {/* Interactive Scratch Surface + Prize Artwork Underneath */}
            <div className="relative rounded-2xl p-2.5 md:p-3.5 bg-black/55 border border-white/15 min-h-[296px] sm:min-h-[336px] flex flex-col justify-center">
              {/* LUCKY 7s UNDERLAY */}
              {theme === "lucky7s" && (
                <div className="grid grid-cols-3 gap-2 md:gap-2.5 w-full">
                  {card && card.theme === "lucky7s"
                    ? card.cells.map((cell, i) => {
                        const isSeven =
                          cell.symbol === "7" ||
                          cell.symbol === "77" ||
                          cell.symbol === "777";
                        const highlight = isResult && cell.isWinner;
                        return (
                          <div
                            key={i}
                            className={`rounded-xl py-3 px-2 flex flex-col items-center justify-center min-h-[86px] sm:min-h-[98px] border-2 select-none transition-all ${
                              highlight
                                ? "bg-gradient-to-b from-amber-500/35 to-yellow-900/60 border-yellow-300 shadow-lg shadow-yellow-400/40 scale-[1.03]"
                                : isSeven
                                ? "bg-amber-950/60 border-amber-500/60"
                                : "bg-neutral-900/90 border-neutral-800"
                            }`}
                          >
                            {cell.symbol === "777" ? (
                              <span className="text-2xl sm:text-3xl font-black tracking-tighter text-transparent bg-clip-text bg-gradient-to-b from-yellow-200 via-amber-400 to-red-500 drop-shadow">
                                777
                              </span>
                            ) : cell.symbol === "77" ? (
                              <span className="text-3xl sm:text-4xl font-black tracking-tight text-yellow-300 drop-shadow">
                                77
                              </span>
                            ) : cell.symbol === "7" ? (
                              <span className="text-3xl sm:text-4xl font-black text-amber-400 drop-shadow">
                                7
                              </span>
                            ) : cell.symbol === "BAR" ? (
                              <span className="px-2 py-0.5 rounded bg-neutral-800 border border-neutral-600 text-xs font-black tracking-widest text-neutral-300">
                                BAR
                              </span>
                            ) : (
                              <span className="text-3xl sm:text-4xl leading-none">
                                {cell.symbol}
                              </span>
                            )}
                            <span
                              className={`mt-1.5 font-mono text-xs font-black ${
                                highlight
                                  ? "text-yellow-300"
                                  : isSeven
                                  ? "text-amber-300"
                                  : "text-neutral-500"
                              }`}
                            >
                              {(card.bet * cell.prizeMult).toLocaleString()}
                            </span>
                            <span className="text-[10px] font-mono text-neutral-400">
                              {cell.symbol === "77"
                                ? `2× (${cell.winMult}×)`
                                : cell.symbol === "777"
                                ? "JACKPOT"
                                : `${cell.prizeMult}×`}
                            </span>
                          </div>
                        );
                      })
                    : Array.from({ length: 9 }, (_, i) => (
                        <div
                          key={i}
                          className="rounded-xl min-h-[86px] sm:min-h-[98px] bg-neutral-900/70 border border-neutral-800 flex items-center justify-center text-neutral-700 font-black text-2xl select-none"
                        >
                          7
                        </div>
                      ))}
                </div>
              )}

              {/* MATCH-3 UNDERLAY */}
              {theme === "match3" && (
                <div className="grid grid-cols-3 gap-2 md:gap-2.5 w-full">
                  {card && card.theme === "match3"
                    ? card.cells.map((cell, i) => {
                        const highlight = isResult && cell.isWinner;
                        return (
                          <div
                            key={i}
                            className={`rounded-xl py-3 px-2 flex flex-col items-center justify-center min-h-[86px] sm:min-h-[98px] border-2 select-none transition-all ${
                              highlight
                                ? "bg-gradient-to-b from-emerald-500/35 to-teal-900/60 border-emerald-300 shadow-lg shadow-emerald-400/40 scale-[1.03]"
                                : "bg-neutral-900/90 border-neutral-800"
                            }`}
                          >
                            <span className="text-3xl sm:text-4xl leading-none">
                              {cell.symbol}
                            </span>
                            <span
                              className={`mt-1.5 font-mono text-[11px] font-black tracking-wide ${
                                highlight ? "text-emerald-200" : "text-neutral-300"
                              }`}
                            >
                              {cell.label}
                            </span>
                            <span
                              className={`text-[10px] font-mono font-bold ${
                                highlight ? "text-yellow-300" : "text-neutral-500"
                              }`}
                            >
                              {(card.bet * cell.prizeMult).toLocaleString()} ({cell.prizeMult}×)
                            </span>
                          </div>
                        );
                      })
                    : Array.from({ length: 9 }, (_, i) => (
                        <div
                          key={i}
                          className="rounded-xl min-h-[86px] sm:min-h-[98px] bg-neutral-900/70 border border-neutral-800 flex items-center justify-center text-neutral-700 font-black text-2xl select-none"
                        >
                          ★
                        </div>
                      ))}
                </div>
              )}

              {/* MULTIPLIER VAULT UNDERLAY */}
              {theme === "vault" && (
                <div className="flex flex-col gap-2.5 w-full select-none">
                  {/* Winning Vault Codes */}
                  <div className="rounded-xl bg-violet-950/70 border border-violet-500/40 px-3 py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-mono uppercase tracking-widest text-violet-300">
                        Winning Codes
                      </p>
                      <p className="text-[10px] font-mono text-neutral-400">
                        Match below to crack vault
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      {card && card.theme === "vault"
                        ? card.vault.winningNumbers.map((num, idx) => (
                            <div
                              key={idx}
                              className="w-12 h-12 rounded-full bg-gradient-to-b from-yellow-300 to-amber-600 border-2 border-yellow-100 flex items-center justify-center font-mono font-black text-xl text-black shadow-lg"
                            >
                              {padCode(num)}
                            </div>
                          ))
                        : [0, 1].map((idx) => (
                            <div
                              key={idx}
                              className="w-12 h-12 rounded-full bg-neutral-800 border-2 border-neutral-700 flex items-center justify-center font-mono font-black text-lg text-neutral-600"
                            >
                              ??
                            </div>
                          ))}
                    </div>
                  </div>

                  {/* Your 6 Vault Numbers */}
                  <div className="grid grid-cols-3 gap-2">
                    {card && card.theme === "vault"
                      ? card.vault.yourSpots.map((spot, i) => {
                          const highlight = isResult && spot.isWinner;
                          return (
                            <div
                              key={i}
                              className={`rounded-xl py-2.5 px-2 flex flex-col items-center justify-center min-h-[72px] border-2 transition-all ${
                                highlight
                                  ? "bg-gradient-to-b from-violet-500/40 to-fuchsia-900/60 border-yellow-300 shadow-lg shadow-violet-400/40 scale-[1.03]"
                                  : "bg-neutral-900/90 border-neutral-800"
                              }`}
                            >
                              <span
                                className={`font-mono text-2xl font-black leading-none ${
                                  highlight ? "text-yellow-300" : "text-white"
                                }`}
                              >
                                {padCode(spot.num)}
                              </span>
                              <span
                                className={`mt-1 font-mono text-[11px] font-bold ${
                                  highlight ? "text-green-300" : "text-neutral-500"
                                }`}
                              >
                                {(card.bet * spot.prizeMult).toLocaleString()} ({spot.prizeMult}×)
                              </span>
                            </div>
                          );
                        })
                      : Array.from({ length: 6 }, (_, i) => (
                          <div
                            key={i}
                            className="rounded-xl min-h-[72px] bg-neutral-900/70 border border-neutral-800 flex items-center justify-center text-neutral-700 font-mono font-black text-xl"
                          >
                            ??
                          </div>
                        ))}
                  </div>

                  {/* Vault Multiplier Seal */}
                  <div
                    className={`rounded-xl px-4 py-2.5 border-2 flex items-center justify-between transition-all ${
                      isResult && card && card.theme === "vault" && card.totalMult > 0
                        ? "bg-gradient-to-r from-violet-700/60 via-fuchsia-700/60 to-amber-600/50 border-yellow-300 shadow-lg shadow-fuchsia-500/30"
                        : "bg-neutral-900/90 border-violet-500/40"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-xl">🔐</span>
                      <div>
                        <p className="text-xs font-black tracking-wider text-violet-200">
                          VAULT MULTIPLIER
                        </p>
                        <p className="text-[10px] font-mono text-neutral-400">
                          Applies to all matched code prizes
                        </p>
                      </div>
                    </div>
                    <span
                      className={`font-mono font-black text-2xl px-3 py-1 rounded-lg ${
                        isResult && card && card.theme === "vault" && card.totalMult > 0
                          ? "bg-yellow-400 text-black"
                          : "bg-black/60 text-violet-300 border border-violet-500/40"
                      }`}
                    >
                      {card && card.theme === "vault"
                        ? `${card.vault.vaultMultiplier}×`
                        : "?×"}
                    </span>
                  </div>
                </div>
              )}

              {/* HTML5 <canvas> Metallic Foil Overlay */}
              <ScratchCanvas
                theme={theme}
                cardKey={cardKey}
                active={phase === "scratching"}
                revealed={phase === "result"}
                quickRevealNonce={quickRevealNonce}
                onProgress={setScratchPct}
                onRevealComplete={handleRevealComplete}
              />
            </div>

            {/* Recent card history strip */}
            {recent.length > 0 && (
              <div className="flex items-center gap-1.5 mt-2.5 overflow-hidden">
                <span className="text-[10px] font-mono text-white/50 shrink-0">RECENT:</span>
                {recent.map((r) => (
                  <span
                    key={r.id}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-black shrink-0 ${historyPillClass(r.mult)}`}
                  >
                    {r.mult}×
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Message bar */}
          <div className="mt-3 bg-neutral-950 p-3 rounded-lg border border-neutral-800 text-center min-h-12 flex items-center justify-center">
            <p
              className={`font-mono text-xs sm:text-sm font-bold tracking-wide ${
                message.includes("+")
                  ? "text-green-400"
                  : message.includes(" -") || message.includes("NOT ENOUGH") || message.includes("MINIMUM")
                  ? "text-red-400"
                  : message.includes("RUB OFF") || message.includes("PUSH")
                  ? "text-yellow-400"
                  : "text-white"
              }`}
            >
              {message}
            </p>
          </div>
        </div>

        {/* Phase Controls */}
        {phase === "betting" && (
          <div className="flex flex-col items-center gap-4 w-full">
            <BetSelector
              balance={user.balance}
              bet={bet}
              onChange={setBet}
              disabled={false}
            />
            <button
              onClick={buyCard}
              disabled={bet < MIN_BET || user.balance < bet}
              className={`px-12 sm:px-16 py-7 rounded-2xl text-2xl sm:text-3xl font-black tracking-wider bg-gradient-to-r ${themeCfg.buttonGrad} border-b-8 ${themeCfg.buttonBorder} active:border-b-2 transition-all active:scale-95 shadow-2xl disabled:opacity-50`}
            >
              BUY CARD · {bet.toLocaleString()} [SPACE]
            </button>
          </div>
        )}

        {phase === "scratching" && (
          <div className="flex flex-col items-center gap-3 w-full">
            <div className="w-full max-w-md bg-neutral-900 rounded-full h-2.5 overflow-hidden border border-neutral-800">
              <div
                className="h-full bg-gradient-to-r from-yellow-400 to-amber-500 transition-all duration-100"
                style={{ width: `${Math.min(100, Math.round((scratchPct / 72) * 100))}%` }}
              />
            </div>
            <p className="text-xs font-mono text-neutral-400 text-center">
              Drag finger or mouse across the foil · Auto-completes at 72%
            </p>
            <button
              onClick={triggerQuickReveal}
              className={`px-12 sm:px-16 py-6 rounded-2xl text-2xl font-black tracking-wider bg-gradient-to-r ${themeCfg.buttonGrad} border-b-8 ${themeCfg.buttonBorder} active:border-b-2 transition-all active:scale-95 shadow-2xl`}
            >
              QUICK REVEAL [SPACE]
            </button>
          </div>
        )}

        {phase === "result" && (
          <div className="flex flex-wrap items-center justify-center gap-3 w-full">
            <button
              onClick={reset}
              className="px-10 py-6 rounded-2xl text-2xl font-black tracking-wider bg-gradient-to-r from-zinc-600 to-zinc-700 hover:from-zinc-500 hover:to-zinc-600 border-b-8 border-zinc-900 active:border-b-2 transition-all active:scale-95 shadow-2xl"
            >
              PLAY AGAIN [SPACE]
            </button>
            {user.balance >= bet && bet >= MIN_BET && (
              <button
                onClick={buyCard}
                className={`px-10 py-6 rounded-2xl text-2xl font-black tracking-wider bg-gradient-to-r ${themeCfg.buttonGrad} border-b-8 ${themeCfg.buttonBorder} active:border-b-2 transition-all active:scale-95 shadow-2xl`}
              >
                BUY ANOTHER · {bet.toLocaleString()}
              </button>
            )}
          </div>
        )}

        {/* Paytable & Rules Reference */}
        <div className="w-full bg-black/50 rounded-xl border border-neutral-800 p-3.5 mt-1">
          <p className={`text-center text-xs font-mono mb-2 uppercase tracking-wider ${themeCfg.titleColor}`}>
            {themeCfg.name} — Rules &amp; Payouts
          </p>
          <p className="text-center text-xs text-neutral-400 mb-3">
            {themeCfg.rules}
          </p>
          <div
            className={`grid gap-1.5 ${
              themeCfg.paytable.length > 3 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-1 sm:grid-cols-3"
            }`}
          >
            {themeCfg.paytable.map((row) => (
              <div
                key={row.label}
                className={`flex items-center justify-between gap-2 px-3 py-1.5 rounded text-xs font-mono ${
                  row.highlight
                    ? "bg-yellow-500/15 border border-yellow-500/40"
                    : "bg-neutral-900"
                }`}
              >
                <span className="text-neutral-300">{row.label}</span>
                <span className="text-yellow-400 font-black text-right">{row.payout}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
