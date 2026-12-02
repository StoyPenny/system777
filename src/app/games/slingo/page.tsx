"use client";
import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import BalanceBar from "@/components/BalanceBar";
import BetSelector from "@/components/BetSelector";
import WinEffect from "@/components/WinEffect";
import { saveSession } from "@/lib/session";
import { useSessionUser } from "@/lib/useSessionUser";
import {
  playWin,
  playBigWin,
  playLose,
  playSpinClick,
  playReelStop,
  playScatterHit,
  playSlingoDab,
  playSlingoLine,
  playDevilBuzz,
  playBonusTrigger,
} from "@/lib/sounds";
import {
  BASE_SPINS,
  COL_RANGES,
  MAX_EXTRA_SPINS,
  ReelSymbol,
  SLINGO_LADDER,
  SLINGO_LINES,
  bestWildPick,
  calculateExtraSpinPrice,
  cloneMarked,
  countSlingos,
  emptyMarked,
  generateSlingoCard,
  getCompletedLines,
  getPickableCells,
  isFullHouse,
  ladderPayout,
  resolveSpin,
  spinReels,
} from "@/lib/slingo";
import { UserProfile } from "@/types";

const MIN_BET = 1;

type Phase = "betting" | "playing" | "spinning" | "picking" | "extra-offer" | "result";
type PendingPick = { col: number | null; kind: "joker" | "super-joker" };

function formatMult(m: number): string {
  if (m === 0) return "—";
  return m % 1 === 0 ? `${m}×` : `${m.toFixed(1)}×`;
}

export default function SlingoPage() {
  const router = useRouter();
  const user = useSessionUser();

  const [bet, setBet] = useState(10);
  const [phase, setPhase] = useState<Phase>("betting");
  const [card, setCard] = useState<number[][]>(() => generateSlingoCard());
  const [marked, setMarked] = useState<boolean[][]>(() => emptyMarked());
  const [spinsLeft, setSpinsLeft] = useState(BASE_SPINS);
  const [extraUsed, setExtraUsed] = useState(0);
  const [extraPrice, setExtraPrice] = useState(0);
  const [totalSpent, setTotalSpent] = useState(0);
  const [instantBonus, setInstantBonus] = useState(0);
  const [reels, setReels] = useState<(ReelSymbol | null)[]>([null, null, null, null, null]);
  const [revealedReels, setRevealedReels] = useState<boolean[]>([true, true, true, true, true]);
  const [flickerNums, setFlickerNums] = useState<number[]>([7, 22, 38, 51, 69]);
  const [recentMatches, setRecentMatches] = useState<Set<string>>(new Set());
  const [pendingPicks, setPendingPicks] = useState<PendingPick[]>([]);
  const [message, setMessage] = useState("SET YOUR BET AND START 11 SPINS OF SLINGO!");
  const [sub, setSub] = useState<string | null>("Match numbers, place Jokers & Super Jokers, climb the 12-line Slingo ladder!");
  const [winEffect, setWinEffect] = useState({ show: false, big: false });

  const userRef = useRef<UserProfile | null>(null);
  const apiQueue = useRef<Promise<boolean>>(Promise.resolve(true));
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // Clear pending timers on unmount
  useEffect(() => {
    return () => {
      for (const t of timersRef.current) clearTimeout(t);
    };
  }, []);

  // Flicker reel numbers while spinning for crisp arcade motion
  useEffect(() => {
    if (phase !== "spinning") return;
    const iv = setInterval(() => {
      setFlickerNums(
        COL_RANGES.map(([min, max]) => min + Math.floor(Math.random() * (max - min + 1)))
      );
    }, 55);
    return () => clearInterval(iv);
  }, [phase]);

  const recordBalance = useCallback((delta: number, result: string): Promise<boolean> => {
    const next = apiQueue.current.then(async () => {
      const u = userRef.current;
      if (!u) return false;
      try {
        const res = await fetch("/api/game-session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: u.id, game: "slingo", result, amount: delta }),
        });
        if (!res.ok) return false;
        const { user: updated } = await res.json();
        userRef.current = updated;
        saveSession(updated);
        return true;
      } catch {
        return false;
      }
    });
    apiQueue.current = next;
    return next;
  }, []);

  const completedLines = useMemo(() => getCompletedLines(marked), [marked]);
  const slingos = completedLines.length;
  const lineCells = useMemo(() => {
    const set = new Set<string>();
    for (const idx of completedLines) {
      for (const [r, c] of SLINGO_LINES[idx]) set.add(`${r}-${c}`);
    }
    return set;
  }, [completedLines]);

  const currentLadderWin = ladderPayout(slingos, bet);
  const currentTotalWin = currentLadderWin + instantBonus;
  const activePick = phase === "picking" && pendingPicks.length > 0 ? pendingPicks[0] : null;

  const pickableSet = useMemo(() => {
    if (!activePick) return new Set<string>();
    const cells = getPickableCells(marked, activePick.col);
    return new Set(cells.map(([r, c]) => `${r}-${c}`));
  }, [activePick, marked]);

  const finalizeRound = useCallback(async (
    finalMarked: boolean[][],
    finalInstant: number,
    spent: number,
    forcedFullHouse = false
  ) => {
    const finalSlingos = countSlingos(finalMarked);
    const fullHouse = forcedFullHouse || isFullHouse(finalMarked);
    const ladderWin = ladderPayout(fullHouse ? 12 : finalSlingos, bet);
    const totalPayout = ladderWin + finalInstant;
    const net = totalPayout - spent;

    setPhase("result");
    setPendingPicks([]);

    if (totalPayout > 0) {
      await recordBalance(totalPayout, fullHouse ? "full-house" : `${finalSlingos}-slingos`);
    }

    if (fullHouse) {
      playBigWin();
      setWinEffect({ show: true, big: true });
      setMessage(`FULL HOUSE! +${totalPayout.toLocaleString()} CREDITS!`);
      setSub(`500× JACKPOT${finalInstant > 0 ? ` + ${finalInstant.toLocaleString()} instant bonus` : ""}`);
    } else if (totalPayout > 0) {
      const big = ladderWin >= bet * 8;
      if (big) playBigWin(); else playWin();
      setWinEffect({ show: true, big });
      setMessage(`COLLECTED ${totalPayout.toLocaleString()} CREDITS! (${finalSlingos} SLINGO${finalSlingos === 1 ? "" : "S"})`);
      setSub(
        net >= 0
          ? `Net profit: +${net.toLocaleString()} credits`
          : `Returned ${totalPayout.toLocaleString()} of ${spent.toLocaleString()} wagered`
      );
    } else {
      playLose();
      setMessage(`GAME OVER — ${finalSlingos} SLINGO${finalSlingos === 1 ? "" : "S"} · -${spent.toLocaleString()} CREDITS`);
      setSub("Reach 3+ Slingos or land Cash Coins to win!");
    }
  }, [bet, recordBalance]);

  const advanceAfterSpin = useCallback((
    nextMarked: boolean[][],
    nextSpins: number,
    nextInstant: number,
    usedExtras: number,
    spent: number,
    currentCard: number[][]
  ) => {
    if (isFullHouse(nextMarked)) {
      void finalizeRound(nextMarked, nextInstant, spent, true);
      return;
    }

    if (nextSpins > 0) {
      setPhase("playing");
      setMessage(`${nextSpins} SPIN${nextSpins === 1 ? "" : "S"} LEFT — PRESS SPIN [SPACE]`);
      return;
    }

    // Out of spins: offer an EV-priced Extra Spin (up to MAX_EXTRA_SPINS) or Collect!
    if (usedExtras < MAX_EXTRA_SPINS) {
      const price = calculateExtraSpinPrice(currentCard, nextMarked, bet);
      setExtraPrice(price);
      setPhase("extra-offer");
      const totalNow = ladderPayout(countSlingos(nextMarked), bet) + nextInstant;
      setMessage(
        totalNow > 0
          ? `COLLECT ${totalNow.toLocaleString()} [C]  or  BUY EXTRA SPIN (${price.toLocaleString()}) [SPACE]`
          : `NO WIN YET — FINISH [C]  or  BUY EXTRA SPIN (${price.toLocaleString()}) [SPACE]`
      );
      setSub(`Extra spins remaining: ${MAX_EXTRA_SPINS - usedExtras} of ${MAX_EXTRA_SPINS}`);
    } else {
      void finalizeRound(nextMarked, nextInstant, spent, false);
    }
  }, [bet, finalizeRound]);

  const startGame = useCallback(async () => {
    if (!user) return;
    if (bet < MIN_BET) { setMessage(`MINIMUM BET IS ${MIN_BET}!`); return; }
    if (user.balance < bet) { setMessage("NOT ENOUGH CREDITS!"); return; }

    playSpinClick();
    const ok = await recordBalance(-bet, "start");
    if (!ok) {
      setMessage("NOT ENOUGH CREDITS!");
      return;
    }

    for (const t of timersRef.current) clearTimeout(t);
    timersRef.current = [];

    setCard(generateSlingoCard());
    setMarked(emptyMarked());
    setSpinsLeft(BASE_SPINS);
    setExtraUsed(0);
    setExtraPrice(0);
    setTotalSpent(bet);
    setInstantBonus(0);
    setReels([null, null, null, null, null]);
    setRevealedReels([true, true, true, true, true]);
    setRecentMatches(new Set());
    setPendingPicks([]);
    setPhase("playing");
    setMessage(`${BASE_SPINS} SPINS READY — PRESS SPIN [SPACE]!`);
    setSub("Match numbers in each column · Jokers are column wilds · Super Jokers pick anywhere");
  }, [user, bet, recordBalance]);

  const runSpin = useCallback((isExtraSpin: boolean, nextSpent: number, nextExtrasUsed: number) => {
    const newSpinsRemaining = isExtraSpin ? 0 : Math.max(0, spinsLeft - 1);
    setSpinsLeft(newSpinsRemaining);
    setPhase("spinning");
    setRecentMatches(new Set());
    setRevealedReels([false, false, false, false, false]);
    setMessage(isExtraSpin ? "EXTRA SPIN..." : "SPINNING...");
    setSub(null);
    playSpinClick();

    const rolled = spinReels(!isExtraSpin);
    setReels(rolled);

    // Stagger reel stops left-to-right for crisp mechanical slot feel
    const prevSlingos = countSlingos(marked);
    for (let c = 0; c < 5; c++) {
      const t = setTimeout(() => {
        setRevealedReels(prev => prev.map((v, idx) => (idx === c ? true : v)));
        const sym = rolled[c];
        if (sym.type === "devil") playDevilBuzz();
        else if (sym.type === "joker" || sym.type === "super-joker") playScatterHit(sym.type === "super-joker" ? 4 : 2);
        else if (sym.type === "free-spin") playBonusTrigger();
        else playReelStop(c);
      }, 150 + c * 110);
      timersRef.current.push(t);
    }

    // Resolve outcomes right after the 5th reel stops
    const resolveTimer = setTimeout(() => {
      const res = resolveSpin(card, marked, rolled, bet);
      const nextSpins = newSpinsRemaining + res.freeSpinsWon;
      const nextInstant = instantBonus + res.instantBonusCredits;

      setMarked(res.nextMarked);
      setSpinsLeft(nextSpins);
      setInstantBonus(nextInstant);

      if (res.autoMatched.length > 0) {
        setRecentMatches(new Set(res.autoMatched.map(([r, c]) => `${r}-${c}`)));
        playSlingoDab();
      }

      const afterSlingos = countSlingos(res.nextMarked);
      if (afterSlingos > prevSlingos) {
        playSlingoLine(afterSlingos);
      }

      const notes: string[] = [];
      if (res.autoMatched.length > 0) notes.push(`${res.autoMatched.length} match${res.autoMatched.length > 1 ? "es" : ""}`);
      if (res.freeSpinsWon > 0) notes.push(`+${res.freeSpinsWon} Free Spin${res.freeSpinsWon > 1 ? "s" : ""}`);
      if (res.instantBonusCredits > 0) notes.push(`+${res.instantBonusCredits.toLocaleString()} instant bonus`);
      if (res.jokerScatterCount >= 3) notes.push(`${res.jokerScatterCount}× Joker Scatter!`);
      if (res.devilsCount > 0) notes.push(`${res.devilsCount} Devil${res.devilsCount > 1 ? "s" : ""}`);
      setSub(notes.length > 0 ? notes.join(" · ") : "No matches this spin");

      if (isFullHouse(res.nextMarked)) {
        void finalizeRound(res.nextMarked, nextInstant, nextSpent, true);
        return;
      }

      if (res.pendingPicks.length > 0) {
        setPendingPicks(res.pendingPicks);
        setPhase("picking");
        const first = res.pendingPicks[0];
        setMessage(
          first.kind === "super-joker"
            ? "SUPER JOKER! TAP ANY UNMARKED SQUARE OR PRESS SMART PICK [SPACE]"
            : `JOKER IN COL ${first.col! + 1}! TAP A SQUARE, [1–5], OR SMART PICK [SPACE]`
        );
        return;
      }

      advanceAfterSpin(res.nextMarked, nextSpins, nextInstant, nextExtrasUsed, nextSpent, card);
    }, 150 + 4 * 110 + 180);
    timersRef.current.push(resolveTimer);
  }, [spinsLeft, marked, card, bet, instantBonus, finalizeRound, advanceAfterSpin]);

  const handleSpin = useCallback(() => {
    if (phase !== "playing" || spinsLeft <= 0) return;
    runSpin(false, totalSpent, extraUsed);
  }, [phase, spinsLeft, runSpin, totalSpent, extraUsed]);

  const handleBuyExtraSpin = useCallback(async () => {
    if (phase !== "extra-offer" || !user || extraUsed >= MAX_EXTRA_SPINS) return;
    if (user.balance < extraPrice) {
      setMessage(`NOT ENOUGH CREDITS FOR EXTRA SPIN (NEED ${extraPrice.toLocaleString()})`);
      return;
    }
    const ok = await recordBalance(-extraPrice, "extra-spin");
    if (!ok) return;

    const nextSpent = totalSpent + extraPrice;
    const nextExtrasUsed = extraUsed + 1;
    setTotalSpent(nextSpent);
    setExtraUsed(nextExtrasUsed);
    runSpin(true, nextSpent, nextExtrasUsed);
  }, [phase, user, extraUsed, extraPrice, recordBalance, totalSpent, runSpin]);

  const handleCollect = useCallback(() => {
    if (phase !== "extra-offer") return;
    void finalizeRound(marked, instantBonus, totalSpent, false);
  }, [phase, finalizeRound, marked, instantBonus, totalSpent]);

  const pickCell = useCallback((r: number, c: number) => {
    if (phase !== "picking" || pendingPicks.length === 0) return;
    const current = pendingPicks[0];
    if (current.col !== null && c !== current.col) return;
    if (marked[r][c]) return;

    const prevSlingos = countSlingos(marked);
    const nextMarked = cloneMarked(marked);
    nextMarked[r][c] = true;
    setMarked(nextMarked);
    setRecentMatches(new Set([`${r}-${c}`]));
    playSlingoDab();

    const afterSlingos = countSlingos(nextMarked);
    if (afterSlingos > prevSlingos) {
      playSlingoLine(afterSlingos);
    }

    if (isFullHouse(nextMarked)) {
      void finalizeRound(nextMarked, instantBonus, totalSpent, true);
      return;
    }

    // Filter remaining picks in case a column just became full
    let nextInstant = instantBonus;
    const remaining: PendingPick[] = [];
    for (const p of pendingPicks.slice(1)) {
      if (getPickableCells(nextMarked, p.col).length > 0) {
        remaining.push(p);
      } else {
        nextInstant += Math.max(1, Math.floor(bet * 0.2));
      }
    }
    if (nextInstant !== instantBonus) setInstantBonus(nextInstant);

    if (remaining.length > 0) {
      setPendingPicks(remaining);
      const nextP = remaining[0];
      setMessage(
        nextP.kind === "super-joker"
          ? "SUPER JOKER! TAP ANY UNMARKED SQUARE OR PRESS SMART PICK [SPACE]"
          : `JOKER IN COL ${nextP.col! + 1}! TAP A SQUARE, [1–5], OR SMART PICK [SPACE]`
      );
    } else {
      setPendingPicks([]);
      advanceAfterSpin(nextMarked, spinsLeft, nextInstant, extraUsed, totalSpent, card);
    }
  }, [phase, pendingPicks, marked, instantBonus, totalSpent, bet, spinsLeft, extraUsed, card, finalizeRound, advanceAfterSpin]);

  const handleSmartPick = useCallback(() => {
    if (!activePick) return;
    const best = bestWildPick(marked, activePick.col);
    if (best) pickCell(best[0], best[1]);
  }, [activePick, marked, pickCell]);

  // Keyboard & arcade button controls
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.key === "Escape") { router.push("/lobby"); return; }

      if (phase === "betting" || phase === "result") {
        if (e.code === "Space") { e.preventDefault(); void startGame(); }
      } else if (phase === "playing") {
        if (e.code === "Space") { e.preventDefault(); handleSpin(); }
      } else if (phase === "picking" && activePick) {
        if (e.code === "Space") { e.preventDefault(); handleSmartPick(); return; }
        if (activePick.col !== null) {
          const row = Number(e.key) - 1;
          if (row >= 0 && row < 5 && !marked[row][activePick.col]) {
            pickCell(row, activePick.col);
          }
        }
      } else if (phase === "extra-offer") {
        if (e.key.toLowerCase() === "c") { handleCollect(); return; }
        if (e.code === "Space") { e.preventDefault(); void handleBuyExtraSpin(); }
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [
    phase,
    activePick,
    marked,
    router,
    startGame,
    handleSpin,
    handleSmartPick,
    pickCell,
    handleCollect,
    handleBuyExtraSpin,
  ]);

  if (!user) return null;

  const canAffordExtra = user.balance >= extraPrice;

  return (
    <div className="flex flex-col min-h-screen bg-sky-950 text-white">
      <BalanceBar user={user} onLogout={() => router.replace("/")} />
      <WinEffect
        show={winEffect.show}
        game="slingo"
        big={winEffect.big}
        onDone={() => setWinEffect({ show: false, big: false })}
      />

      <div className="flex flex-col items-center flex-1 gap-5 px-4 md:px-6 pt-24 pb-8 w-full">
        <button
          onClick={() => router.push("/lobby")}
          className="self-start px-4 py-2 bg-black/40 hover:bg-black/60 border border-neutral-700 rounded-lg text-sm font-mono"
        >
          ← [ESC] LOBBY
        </button>

        {/* Main Slingo Cabinet */}
        <div className="w-full max-w-4xl bg-black rounded-3xl p-4 md:p-6 border-8 border-sky-500 shadow-2xl">
          {/* Header HUD */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-4 border-b border-neutral-800">
            <div className="flex items-center gap-3">
              <span className="text-xl md:text-2xl font-black tracking-widest text-transparent bg-clip-text bg-gradient-to-r from-yellow-300 via-amber-400 to-sky-300">
                SLINGO CLASSIC
              </span>
              {phase !== "betting" && (
                <span className="text-xs font-mono px-2.5 py-1 rounded-full bg-sky-900/80 border border-sky-600 text-sky-200">
                  {slingos} / 12 SLINGOS
                </span>
              )}
            </div>

            <div className="flex items-center gap-4 text-xs md:text-sm font-mono">
              <div className="flex items-center gap-1.5 bg-neutral-900 px-3 py-1 rounded-lg border border-neutral-700">
                <span className="text-neutral-400">SPINS:</span>
                <span className={`font-black text-base ${spinsLeft <= 2 && phase === "playing" ? "text-amber-400" : "text-sky-300"}`}>
                  {phase === "betting" ? BASE_SPINS : spinsLeft}
                </span>
              </div>
              <div className="flex items-center gap-1.5 bg-neutral-900 px-3 py-1 rounded-lg border border-neutral-700">
                <span className="text-neutral-400">WIN:</span>
                <span className="font-black text-base text-yellow-400">
                  {currentTotalWin.toLocaleString()}
                </span>
              </div>
            </div>
          </div>

          {/* Ladder + Grid side-by-side */}
          <div className="grid grid-cols-1 md:grid-cols-[200px_1fr] gap-5 items-start">
            {/* Prize Ladder */}
            <div className="bg-neutral-950 rounded-2xl p-2.5 border border-neutral-800 flex flex-col gap-1 order-2 md:order-1">
              <div className="text-[10px] font-mono text-center text-sky-300/70 tracking-widest pb-1 border-b border-neutral-800">
                PRIZE LADDER
              </div>
              {SLINGO_LADDER.map((rung) => {
                const isCurrent = slingos === rung.slingos || (rung.slingos === 12 && slingos >= 12);
                const passed = slingos > rung.slingos;
                const payout = Math.floor(rung.mult * bet);
                return (
                  <div
                    key={rung.slingos}
                    className={`flex items-center justify-between px-2.5 py-1 rounded-lg text-xs font-mono transition-all ${
                      isCurrent
                        ? "bg-gradient-to-r from-amber-500 to-yellow-400 text-neutral-950 font-black shadow-lg scale-[1.02]"
                        : passed
                          ? "bg-emerald-950/70 text-emerald-400 border border-emerald-800/50"
                          : rung.slingos === 12
                            ? "bg-purple-950/60 text-purple-200 border border-purple-700/40 font-bold"
                            : "text-neutral-400"
                    }`}
                  >
                    <span>{passed ? "✓ " : ""}{rung.label}</span>
                    <span className={isCurrent ? "text-neutral-950" : rung.mult > 0 ? "text-yellow-400" : "text-neutral-600"}>
                      {rung.mult > 0 ? `${formatMult(rung.mult)} (${payout.toLocaleString()})` : "—"}
                    </span>
                  </div>
                );
              })}

              {instantBonus > 0 && (
                <div className="mt-1 pt-1.5 border-t border-neutral-800 flex items-center justify-between px-2 text-xs font-mono text-amber-300 font-bold">
                  <span>🪙 BONUS</span>
                  <span>+{instantBonus.toLocaleString()}</span>
                </div>
              )}
            </div>

            {/* 5×5 Grid + 5-Reel Slot Strip */}
            <div className="flex flex-col gap-3 order-1 md:order-2">
              {/* Column range headers */}
              <div className="grid grid-cols-5 gap-2 text-center">
                {COL_RANGES.map(([min, max], col) => (
                  <div
                    key={col}
                    className={`py-1 rounded-lg text-[11px] font-mono font-black tracking-wider border ${
                      activePick?.col === col
                        ? "bg-cyan-500 text-neutral-950 border-cyan-200 animate-pulse"
                        : "bg-sky-950/80 text-sky-300 border-sky-800"
                    }`}
                  >
                    {min}–{max}
                  </div>
                ))}
              </div>

              {/* 5×5 Slingo Board */}
              <div className="grid grid-cols-5 gap-2">
                {card.map((row, r) =>
                  row.map((num, c) => {
                    const key = `${r}-${c}`;
                    const isMarked = marked[r][c];
                    const inLine = lineCells.has(key);
                    const justHit = recentMatches.has(key);
                    const canPick = pickableSet.has(key);

                    return (
                      <button
                        key={key}
                        type="button"
                        disabled={!canPick}
                        onClick={() => pickCell(r, c)}
                        className={`relative aspect-square rounded-xl border-2 flex flex-col items-center justify-center font-black transition-all select-none ${
                          canPick
                            ? activePick?.kind === "super-joker"
                              ? "bg-fuchsia-900/70 border-fuchsia-300 text-white cursor-pointer hover:bg-fuchsia-700 hover:scale-105 ring-2 ring-fuchsia-400/60 animate-pulse"
                              : "bg-cyan-900/70 border-cyan-300 text-white cursor-pointer hover:bg-cyan-700 hover:scale-105 ring-2 ring-cyan-400/60 animate-pulse"
                            : inLine
                              ? "bg-gradient-to-br from-emerald-500 to-amber-400 border-yellow-200 text-neutral-950 shadow-lg"
                              : isMarked
                                ? "bg-gradient-to-br from-amber-400 to-yellow-600 border-yellow-300 text-neutral-950 shadow-md"
                                : "bg-neutral-900 border-neutral-700 text-neutral-100"
                        } ${justHit ? "ring-4 ring-white/80 scale-105" : ""}`}
                      >
                        {isMarked ? (
                          <>
                            <span className="text-2xl md:text-3xl leading-none">★</span>
                            <span className="text-[10px] font-mono opacity-60 leading-none mt-0.5">{num}</span>
                          </>
                        ) : (
                          <>
                            <span className="text-xl md:text-2xl leading-none">{num}</span>
                            {canPick && activePick?.col !== null && (
                              <span className="absolute bottom-1 right-1.5 text-[10px] font-mono text-cyan-200">
                                [{r + 1}]
                              </span>
                            )}
                          </>
                        )}
                      </button>
                    );
                  })
                )}
              </div>

              {/* 5-Reel Slot Strip aligned under columns */}
              <div className="bg-neutral-950 rounded-2xl p-2.5 border-2 border-amber-500/60 shadow-inner">
                <div className="grid grid-cols-5 gap-2">
                  {[0, 1, 2, 3, 4].map((col) => {
                    const sym = reels[col];
                    const shown = revealedReels[col];
                    if (phase === "spinning" && !shown) {
                      return (
                        <div
                          key={col}
                          className="h-16 md:h-20 rounded-xl bg-neutral-900 border-2 border-sky-700/60 flex items-center justify-center font-mono text-2xl font-black text-sky-400/70 blur-[0.6px]"
                        >
                          {flickerNums[col]}
                        </div>
                      );
                    }
                    if (!sym) {
                      return (
                        <div
                          key={col}
                          className="h-16 md:h-20 rounded-xl bg-neutral-900 border-2 border-neutral-800 flex items-center justify-center font-mono text-xl text-neutral-700"
                        >
                          —
                        </div>
                      );
                    }
                    return <ReelCell key={col} sym={sym} cardCol={card.map(r => r[col])} />;
                  })}
                </div>
              </div>

              {/* Message bar */}
              <div className="bg-neutral-950 p-3 rounded-xl border border-neutral-800 text-center min-h-14 flex flex-col items-center justify-center gap-0.5">
                <p className={`font-mono text-xs md:text-sm font-bold tracking-wide ${
                  message.includes("FULL HOUSE") || message.includes("COLLECTED") ? "text-green-400" :
                  message.includes("JOKER") ? "text-cyan-300" :
                  message.includes("NOT ENOUGH") || message.includes("GAME OVER") ? "text-red-400" :
                  "text-white"
                }`}>
                  {message}
                </p>
                {sub && <p className="text-neutral-400 text-[11px] font-mono">{sub}</p>}
              </div>
            </div>
          </div>

          {/* Symbol key */}
          <div className="mt-4 pt-3 border-t border-neutral-800 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-[11px] font-mono text-neutral-400">
            <span><strong className="text-cyan-300">🃏 JOKER</strong> Col Wild</span>
            <span><strong className="text-fuchsia-300">🌟 SUPER</strong> Any Square</span>
            <span><strong className="text-emerald-400">⚡ +1 SPIN</strong> Free Spin</span>
            <span><strong className="text-yellow-300">🪙 COIN</strong> Instant Cash</span>
            <span><strong className="text-red-400">😈 DEVIL</strong> Blocker</span>
            <span><strong className="text-amber-300">3+ JOKERS</strong> Scatter Bonus</span>
          </div>
        </div>

        {/* Phase-specific Controls */}
        {phase === "betting" || phase === "result" ? (
          <>
            <BetSelector balance={user.balance} bet={bet} onChange={setBet} disabled={false} />
            <button
              onClick={() => void startGame()}
              disabled={bet < MIN_BET || user.balance < bet}
              className="px-12 md:px-16 py-7 rounded-2xl text-2xl md:text-3xl font-black tracking-wider bg-gradient-to-r from-sky-500 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 border-b-8 border-indigo-950 active:border-b-2 transition-all active:scale-95 shadow-2xl disabled:opacity-50"
            >
              PLAY SLINGO ({bet.toLocaleString()}) [SPACE]
            </button>
          </>
        ) : phase === "playing" || phase === "spinning" ? (
          <button
            onClick={handleSpin}
            disabled={phase === "spinning" || spinsLeft <= 0}
            className="px-16 py-8 rounded-2xl text-3xl font-black tracking-wider bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-neutral-950 border-b-8 border-amber-800 active:border-b-2 transition-all active:scale-95 shadow-2xl disabled:opacity-50"
          >
            {phase === "spinning" ? "SPINNING..." : `SPIN (${spinsLeft}) [SPACE]`}
          </button>
        ) : phase === "picking" ? (
          <button
            onClick={handleSmartPick}
            className="px-12 py-7 rounded-2xl text-2xl font-black tracking-wider bg-gradient-to-r from-cyan-500 to-fuchsia-600 hover:from-cyan-400 hover:to-fuchsia-500 border-b-8 border-fuchsia-950 active:border-b-2 transition-all active:scale-95 shadow-2xl"
          >
            SMART PICK [SPACE]
          </button>
        ) : (
          <div className="flex flex-wrap justify-center gap-4">
            <button
              onClick={handleCollect}
              className="px-10 py-7 rounded-2xl text-xl md:text-2xl font-black bg-emerald-600 hover:bg-emerald-500 border-b-8 border-emerald-950 active:border-b-2 transition-all active:scale-95 shadow-xl"
            >
              {currentTotalWin > 0
                ? `COLLECT ${currentTotalWin.toLocaleString()} [C]`
                : "FINISH GAME [C]"}
            </button>
            <button
              onClick={() => void handleBuyExtraSpin()}
              disabled={!canAffordExtra}
              className="px-10 py-7 rounded-2xl text-xl md:text-2xl font-black bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-neutral-950 border-b-8 border-orange-900 active:border-b-2 transition-all active:scale-95 shadow-xl disabled:opacity-40"
            >
              EXTRA SPIN ({extraPrice.toLocaleString()}) [SPACE]
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function ReelCell({ sym, cardCol }: { sym: ReelSymbol; cardCol: number[] }) {
  if (sym.type === "number") {
    const onCard = cardCol.includes(sym.value);
    return (
      <div
        className={`h-16 md:h-20 rounded-xl border-2 flex flex-col items-center justify-center font-black transition-all ${
          onCard
            ? "bg-emerald-900/80 border-emerald-400 text-emerald-200 shadow-lg"
            : "bg-neutral-900 border-neutral-700 text-neutral-400"
        }`}
      >
        <span className="text-2xl md:text-3xl leading-none">{sym.value}</span>
        {onCard && <span className="text-[9px] font-mono text-emerald-300 mt-0.5">MATCH!</span>}
      </div>
    );
  }
  if (sym.type === "joker") {
    return (
      <div className="h-16 md:h-20 rounded-xl border-2 border-cyan-300 bg-gradient-to-b from-cyan-800 to-cyan-950 flex flex-col items-center justify-center shadow-lg">
        <span className="text-2xl md:text-3xl leading-none">🃏</span>
        <span className="text-[9px] font-mono font-black text-cyan-200 mt-0.5">JOKER</span>
      </div>
    );
  }
  if (sym.type === "super-joker") {
    return (
      <div className="h-16 md:h-20 rounded-xl border-2 border-fuchsia-300 bg-gradient-to-b from-fuchsia-700 to-purple-950 flex flex-col items-center justify-center shadow-lg">
        <span className="text-2xl md:text-3xl leading-none">🌟</span>
        <span className="text-[9px] font-mono font-black text-yellow-300 mt-0.5">SUPER</span>
      </div>
    );
  }
  if (sym.type === "free-spin") {
    return (
      <div className="h-16 md:h-20 rounded-xl border-2 border-emerald-300 bg-gradient-to-b from-emerald-700 to-emerald-950 flex flex-col items-center justify-center shadow-lg">
        <span className="text-xl md:text-2xl leading-none">⚡</span>
        <span className="text-[9px] font-mono font-black text-emerald-200 mt-0.5">+1 SPIN</span>
      </div>
    );
  }
  if (sym.type === "coin") {
    return (
      <div className="h-16 md:h-20 rounded-xl border-2 border-yellow-300 bg-gradient-to-b from-amber-600 to-amber-950 flex flex-col items-center justify-center shadow-lg">
        <span className="text-xl md:text-2xl leading-none">🪙</span>
        <span className="text-[9px] font-mono font-black text-yellow-200 mt-0.5">BONUS</span>
      </div>
    );
  }
  return (
    <div className="h-16 md:h-20 rounded-xl border-2 border-red-600 bg-gradient-to-b from-red-950 to-neutral-950 flex flex-col items-center justify-center">
      <span className="text-2xl md:text-3xl leading-none">😈</span>
      <span className="text-[9px] font-mono font-black text-red-400 mt-0.5">DEVIL</span>
    </div>
  );
}
