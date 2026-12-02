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
  playTick,
  playSpinClick,
  playChipClick,
  playReelStop,
  playScatterHit,
  playBonusTrigger,
} from "@/lib/sounds";
import { VideoSlotMachineConfig } from "@/lib/slotMachines";
import {
  REELS,
  ROWS,
  PAYLINES,
  LINE_OPTIONS,
  ActiveLinesOption,
  SpinEvaluation,
  buildReelStrips,
  spinReels,
  evaluateSpin,
} from "@/lib/videoSlots";
import { UserProfile } from "@/types";

const MIN_BET = 1;
const SYMBOL_H = 84; // px per visible row cell
const STRIP_REPEAT = 8; // 8 * 50 = 400 symbols per strip (time-based spin uses ~80 max)
const SPIN_SPEED_PER_SEC = 24; // symbols per second (frame-rate independent)

type Phase = "idle" | "spinning" | "bonus-intro" | "bonus-idle" | "bonus-summary";

interface VideoReelProps {
  strip: string[];
  initialStop: number;
  spinning: boolean;
  targetStop: number | null;
  spinDelay: number;
  anticipating: boolean;
  inBonus: boolean;
  wildEmoji: string;
  scatterEmoji: string;
  winningRows: Set<number>;
  scatterRows: Set<number>;
  onStop: () => void;
}

function VideoReel({
  strip,
  initialStop,
  spinning,
  targetStop,
  spinDelay,
  anticipating,
  inBonus,
  wildEmoji,
  scatterEmoji,
  winningRows,
  scatterRows,
  onStop,
}: VideoReelProps) {
  const repeatedStrip = useMemo(() => {
    const out: string[] = [];
    for (let r = 0; r < STRIP_REPEAT; r++) {
      for (let i = 0; i < strip.length; i++) out.push(strip[i]);
    }
    return out;
  }, [strip]);

  const posRef = useRef(initialStop);
  const [displayPos, setDisplayPos] = useState(initialStop);
  const [transitioning, setTransitioning] = useState(false);
  const rafRef = useRef<number | null>(null);
  const hasStoppedRef = useRef(false);
  const onStopRef = useRef(onStop);

  useEffect(() => {
    onStopRef.current = onStop;
  });

  // Start spinning smoothly using elapsed time (consistent across 60Hz/120Hz/240Hz)
  useEffect(() => {
    if (!spinning) return;
    hasStoppedRef.current = false;
    // Normalize back to the first cycle so the strip always has abundant runway
    posRef.current = ((posRef.current % strip.length) + strip.length) % strip.length;

    let lastTime: number | null = null;
    const startTimer = setTimeout(() => {
      setTransitioning(false);
      setDisplayPos(posRef.current);

      const tick = (now: number) => {
        if (lastTime === null) lastTime = now;
        const dt = Math.min((now - lastTime) / 1000, 0.05);
        lastTime = now;
        posRef.current += SPIN_SPEED_PER_SEC * dt;
        // Loop seamlessly inside the first 4 cycles if spin ever runs very long
        const wrapThreshold = strip.length * 4;
        if (posRef.current >= wrapThreshold) {
          posRef.current -= strip.length * 2;
        }
        setDisplayPos(posRef.current);
        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    }, spinDelay);

    return () => {
      clearTimeout(startTimer);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [spinning, spinDelay, strip.length]);

  // Decelerate and land on the exact targetStop (top row = targetStop, mid = +1, bot = +2)
  useEffect(() => {
    if (targetStop === null || hasStoppedRef.current) return;
    hasStoppedRef.current = true;

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const current = posRef.current;
    let tp = Math.ceil(current) + 12;
    for (let guard = 0; guard < strip.length; guard++, tp++) {
      if (tp % strip.length === targetStop) break;
    }
    if (tp + ROWS >= repeatedStrip.length) {
      tp = repeatedStrip.length - strip.length + targetStop;
    }

    posRef.current = tp;
    setTransitioning(true);
    setDisplayPos(tp);

    const stopTimer = setTimeout(() => {
      setTransitioning(false);
      onStopRef.current();
    }, 560);

    return () => clearTimeout(stopTimer);
  }, [targetStop, strip.length, repeatedStrip.length]);

  const translateY = -(displayPos * SYMBOL_H);
  const landedBase = Math.round(displayPos);

  return (
    <div
      className={`relative overflow-hidden rounded-xl border-2 bg-neutral-950 flex-1 transition-all duration-300 ${
        anticipating
          ? "border-yellow-400 s777-anticipation"
          : inBonus
          ? "border-amber-500/70 shadow-inner"
          : "border-neutral-700"
      }`}
      style={{ height: SYMBOL_H * ROWS }}
    >
      {/* Scrolling reel strip */}
      <div
        style={{
          transform: `translateY(${translateY}px)`,
          transition: transitioning
            ? "transform 0.52s cubic-bezier(0.22, 1, 0.36, 1)"
            : "none",
          willChange: "transform",
        }}
      >
        {repeatedStrip.map((sym, i) => {
          const visibleRow = i - landedBase;
          const isVisible = !spinning && !transitioning && visibleRow >= 0 && visibleRow < ROWS;
          const isWinCell = isVisible && winningRows.has(visibleRow);
          const isScatterCell = isVisible && scatterRows.has(visibleRow);
          const isWild = sym === wildEmoji;
          const isScatter = sym === scatterEmoji;

          return (
            <div
              key={i}
              className={`relative flex flex-col items-center justify-center select-none ${
                isScatterCell
                  ? "bg-amber-500/20"
                  : isWinCell
                  ? "bg-emerald-500/15"
                  : ""
              }`}
              style={{ height: SYMBOL_H }}
            >
              <span
                className={`leading-none ${
                  isWinCell || isScatterCell ? "s777-cell-win" : ""
                }`}
                style={{ fontSize: "2.65rem" }}
              >
                {sym}
              </span>
              {isWild && (
                <span className="mt-0.5 px-1.5 py-px rounded text-[9px] font-black tracking-wider bg-amber-500 text-black leading-tight">
                  WILD 2×
                </span>
              )}
              {isScatter && (
                <span className="mt-0.5 px-1.5 py-px rounded text-[9px] font-black tracking-wider bg-fuchsia-500 text-white leading-tight">
                  SCATTER
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Subtle top/bottom depth shading without hiding top/bottom paylines */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-5 bg-gradient-to-b from-black/70 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-black/70 to-transparent" />

      {/* Subtle horizontal row dividers */}
      <div
        className="pointer-events-none absolute inset-x-0 border-y border-white/10"
        style={{ top: SYMBOL_H, height: SYMBOL_H }}
      />
    </div>
  );
}

function PaylineMiniMap({ rows, color, active }: { rows: readonly number[]; color: string; active: boolean }) {
  return (
    <div
      className={`grid grid-cols-5 grid-rows-3 gap-0.5 p-1 rounded border ${
        active ? "border-neutral-700 bg-neutral-900" : "border-neutral-800/60 bg-neutral-950 opacity-35"
      }`}
    >
      {[0, 1, 2].map((r) =>
        [0, 1, 2, 3, 4].map((c) => {
          const hit = rows[c] === r;
          return (
            <div
              key={`${r}-${c}`}
              className="w-2.5 h-2.5 rounded-[2px]"
              style={{ backgroundColor: hit ? color : "rgba(255,255,255,0.08)" }}
            />
          );
        })
      )}
    </div>
  );
}

interface VideoSlotGameProps {
  config: VideoSlotMachineConfig;
}

const INITIAL_STOPS = [0, 3, 6, 9, 12];

export default function VideoSlotGame({ config }: VideoSlotGameProps) {
  const router = useRouter();
  const user = useSessionUser();

  const [bet, setBet] = useState(20);
  const [activeLines, setActiveLines] = useState<ActiveLinesOption>(20);
  const [phase, setPhase] = useState<Phase>("idle");
  const [targets, setTargets] = useState<(number | null)[]>([null, null, null, null, null]);
  const [anticipatingReels, setAnticipatingReels] = useState<boolean[]>([false, false, false, false, false]);
  const [evaluation, setEvaluation] = useState<SpinEvaluation | null>(null);
  const [selectedWinIdx, setSelectedWinIdx] = useState<number | null>(null);
  const [message, setMessage] = useState("SET YOUR BET, CHOOSE PAYLINES & SPIN!");
  const [winEffect, setWinEffect] = useState<{ show: boolean; big: boolean }>({ show: false, big: false });
  const [showPaytable, setShowPaytable] = useState(false);
  const [autoSpin, setAutoSpin] = useState(false);

  // Free Spins Bonus state
  const [inBonus, setInBonus] = useState(false);
  const [freeSpinsLeft, setFreeSpinsLeft] = useState(0);
  const [freeSpinsPlayed, setFreeSpinsPlayed] = useState(0);
  const [bonusMultiplier, setBonusMultiplier] = useState(config.multiplierLadder[0]);
  const [peakMultiplier, setPeakMultiplier] = useState(config.multiplierLadder[0]);
  const [bonusTotalWin, setBonusTotalWin] = useState(0);
  const [pendingBonus, setPendingBonus] = useState<{
    spins: number;
    startMult: number;
    scatterCount: number;
  } | null>(null);

  const baseStrips = useMemo(() => buildReelStrips(config, false), [config]);
  const bonusStrips = useMemo(() => buildReelStrips(config, true), [config]);
  const activeStrips = inBonus ? bonusStrips : baseStrips;

  // Refs for reading fresh state inside staggered reel callbacks
  const userRef = useRef(user);
  const betRef = useRef(bet);
  const activeLinesRef = useRef(activeLines);
  const inBonusRef = useRef(inBonus);
  const bonusMultRef = useRef(bonusMultiplier);
  const freeSpinsLeftRef = useRef(freeSpinsLeft);
  const autoSpinRef = useRef(autoSpin);

  useEffect(() => {
    userRef.current = user;
    betRef.current = bet;
    activeLinesRef.current = activeLines;
    inBonusRef.current = inBonus;
    bonusMultRef.current = bonusMultiplier;
    freeSpinsLeftRef.current = freeSpinsLeft;
    autoSpinRef.current = autoSpin;
  }, [user, bet, activeLines, inBonus, bonusMultiplier, freeSpinsLeft, autoSpin]);

  const currentSpinRef = useRef<{
    grid: string[][];
    spinBet: number;
    spinLines: ActiveLinesOption;
    wasBonusSpin: boolean;
    spinMult: number;
    remainingAfterSpin: number;
  } | null>(null);

  const stoppedCountRef = useRef(0);
  const landedScattersRef = useRef(0);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const tickIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((t) => clearTimeout(t));
    timersRef.current = [];
    if (tickIntervalRef.current !== null) {
      clearInterval(tickIntervalRef.current);
      tickIntervalRef.current = null;
    }
    if (autoTimerRef.current !== null) {
      clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const recordResult = useCallback(
    async (delta: number, result: string, currentUser: UserProfile) => {
      const res = await fetch("/api/game-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: currentUser.id,
          game: "videoslots",
          result,
          amount: delta,
        }),
      });
      if (res.ok) {
        const { user: updated } = await res.json();
        saveSession(updated);
      }
    },
    []
  );

  const finishSpin = useCallback(() => {
    if (tickIntervalRef.current !== null) {
      clearInterval(tickIntervalRef.current);
      tickIntervalRef.current = null;
    }
    setAnticipatingReels([false, false, false, false, false]);

    const spinData = currentSpinRef.current;
    const currentUser = userRef.current;
    if (!spinData || !currentUser) {
      setPhase(inBonusRef.current ? "bonus-idle" : "idle");
      return;
    }

    const res = evaluateSpin({
      grid: spinData.grid,
      config,
      totalBet: spinData.spinBet,
      activeLines: spinData.spinLines,
      bonusMultiplier: spinData.spinMult,
      inBonus: spinData.wasBonusSpin,
    });

    setEvaluation(res);
    setSelectedWinIdx(null);

    if (spinData.wasBonusSpin) {
      // Free Spins Bonus Round settlement (0 wager cost)
      setBonusTotalWin((prev) => prev + res.totalWin);
      setFreeSpinsPlayed((prev) => prev + 1);

      let nextRemaining = spinData.remainingAfterSpin;
      if (res.scatterWin) {
        nextRemaining += res.scatterWin.freeSpinsAwarded;
        setFreeSpinsLeft(nextRemaining);
      }

      const nextMult = res.nextBonusMultiplier;
      setBonusMultiplier(nextMult);
      setPeakMultiplier((prev) => Math.max(prev, nextMult));

      if (res.scatterWin) {
        playBonusTrigger();
        setWinEffect({ show: true, big: true });
        setMessage(
          `RETRIGGER! +${res.scatterWin.freeSpinsAwarded} FREE SPINS • +${res.totalWin.toLocaleString()} CREDITS (${spinData.spinMult}×)`
        );
      } else if (res.totalWin > 0) {
        if (res.isBigWin) {
          playBigWin();
          setWinEffect({ show: true, big: true });
        } else {
          playWin();
          setWinEffect({ show: true, big: false });
        }
        const climbed = nextMult > spinData.spinMult ? ` • NEXT SPIN ${nextMult}×!` : "";
        setMessage(
          `BONUS WIN +${res.totalWin.toLocaleString()} CREDITS (${spinData.spinMult}×)${climbed}`
        );
      } else {
        setMessage(
          nextRemaining > 0
            ? `NO WIN — ${nextRemaining} FREE SPIN${nextRemaining !== 1 ? "S" : ""} LEFT (${nextMult}×)`
            : "FREE SPINS COMPLETE!"
        );
      }

      if (res.totalWin > 0) {
        const resultLabel = res.scatterWin
          ? "bonus-retrigger"
          : res.isBigWin
          ? "bonus-big-win"
          : "free-spin-win";
        recordResult(res.totalWin, resultLabel, currentUser);
      }

      if (nextRemaining <= 0) {
        setAutoSpin(false);
        setPhase("bonus-summary");
      } else {
        setPhase("bonus-idle");
      }
      return;
    }

    // Base Game settlement
    const delta = res.totalWin - spinData.spinBet;
    let resultLabel = "lose";

    if (res.scatterWin) {
      resultLabel = "bonus-trigger";
      playBonusTrigger();
      setWinEffect({ show: true, big: true });
      setAutoSpin(false);
      setPendingBonus({
        spins: res.scatterWin.freeSpinsAwarded,
        startMult: res.scatterWin.startMultiplier,
        scatterCount: res.scatterWin.count,
      });
      setMessage(
        `${res.scatterWin.count} SCATTERS! ${res.scatterWin.freeSpinsAwarded} FREE SPINS AT ${res.scatterWin.startMultiplier}× • +${res.totalWin.toLocaleString()} CREDITS`
      );
      setPhase("bonus-intro");
    } else if (res.totalWin > 0) {
      resultLabel = res.isBigWin ? "big-win" : "win";
      if (res.isBigWin) {
        playBigWin();
        setWinEffect({ show: true, big: true });
        setMessage(
          `BIG WIN! +${res.totalWin.toLocaleString()} CREDITS (${res.lineWins.length} LINE${res.lineWins.length !== 1 ? "S" : ""})`
        );
      } else {
        playWin();
        setWinEffect({ show: true, big: false });
        setMessage(
          `WIN +${res.totalWin.toLocaleString()} CREDITS (${res.lineWins.length} LINE${res.lineWins.length !== 1 ? "S" : ""})`
        );
      }
      setPhase("idle");
    } else {
      playLose();
      setMessage(`TRY AGAIN — -${spinData.spinBet.toLocaleString()} CREDITS`);
      setPhase("idle");
    }

    recordResult(delta, resultLabel, currentUser);
  }, [config, recordResult]);

  const handleSingleReelStop = useCallback(
    (col: number) => {
      playReelStop(col);

      const spinData = currentSpinRef.current;
      if (spinData) {
        const hasScatter = spinData.grid[col].includes(config.scatter.emoji);
        if (hasScatter) {
          landedScattersRef.current++;
          playScatterHit(landedScattersRef.current);
          if (landedScattersRef.current >= 2 && col < REELS - 1) {
            setAnticipatingReels((prev) =>
              prev.map((_, idx) => idx > col)
            );
          }
        }
        setAnticipatingReels((prev) => {
          if (!prev[col]) return prev;
          const next = [...prev];
          next[col] = false;
          return next;
        });
      }

      stoppedCountRef.current++;
      if (stoppedCountRef.current >= REELS) {
        finishSpin();
      }
    },
    [config.scatter.emoji, finishSpin]
  );

  // Stable per-reel stop handlers so VideoReel doesn't re-trigger effects
  const reelStopHandlers = useMemo(
    () => Array.from({ length: REELS }, (_, col) => () => handleSingleReelStop(col)),
    [handleSingleReelStop]
  );

  const launchSpin = useCallback(() => {
    const currentUser = userRef.current;
    const currentBet = betRef.current;
    const currentLines = activeLinesRef.current;
    const currentlyInBonus = inBonusRef.current;

    if (!currentUser) return;

    if (!currentlyInBonus) {
      if (currentBet < MIN_BET) {
        setMessage(`MINIMUM BET IS ${MIN_BET}!`);
        return;
      }
      if (currentUser.balance < currentBet) {
        setMessage("NOT ENOUGH CREDITS!");
        setAutoSpin(false);
        return;
      }
    } else if (freeSpinsLeftRef.current <= 0) {
      return;
    }

    clearTimers();
    playSpinClick();

    const strips = currentlyInBonus ? bonusStrips : baseStrips;
    const { stopIndices, grid } = spinReels(strips);

    const remainingAfterSpin = currentlyInBonus ? freeSpinsLeftRef.current - 1 : 0;
    if (currentlyInBonus) {
      setFreeSpinsLeft(remainingAfterSpin);
    }

    currentSpinRef.current = {
      grid,
      spinBet: currentBet,
      spinLines: currentLines,
      wasBonusSpin: currentlyInBonus,
      spinMult: currentlyInBonus ? bonusMultRef.current : 1,
      remainingAfterSpin,
    };

    stoppedCountRef.current = 0;
    landedScattersRef.current = 0;
    setEvaluation(null);
    setSelectedWinIdx(null);
    setAnticipatingReels([false, false, false, false, false]);
    setTargets([null, null, null, null, null]);
    setPhase("spinning");
    setMessage(
      currentlyInBonus
        ? `FREE SPIN (${bonusMultRef.current}× MULTIPLIER)...`
        : "SPINNING..."
    );

    tickIntervalRef.current = setInterval(() => playTick(), 130);

    // Compute staggered stop times, adding suspense delay once 2+ scatters appear earlier
    let scattersSoFar = 0;
    let extraSuspense = 0;
    const baseDelays = [780, 1080, 1380, 1680, 1980];

    for (let col = 0; col < REELS; col++) {
      if (scattersSoFar >= 2) {
        extraSuspense += 460;
      }
      const delay = baseDelays[col] + extraSuspense;
      if (grid[col].includes(config.scatter.emoji)) {
        scattersSoFar++;
      }

      const timer = setTimeout(() => {
        setTargets((prev) => {
          const next = [...prev];
          next[col] = stopIndices[col];
          return next;
        });
      }, delay);
      timersRef.current.push(timer);
    }
  }, [baseStrips, bonusStrips, clearTimers, config.scatter.emoji]);

  const startBonusRound = useCallback(() => {
    if (!pendingBonus) return;
    playSpinClick();
    setInBonus(true);
    setFreeSpinsLeft(pendingBonus.spins);
    setFreeSpinsPlayed(0);
    setBonusMultiplier(pendingBonus.startMult);
    setPeakMultiplier(pendingBonus.startMult);
    setBonusTotalWin(0);
    setPendingBonus(null);
    setEvaluation(null);
    setSelectedWinIdx(null);
    setPhase("bonus-idle");
    setMessage(
      `BONUS ROUND! ${pendingBonus.spins} FREE SPINS AT ${pendingBonus.startMult}× — PRESS [SPACE]`
    );
  }, [pendingBonus]);

  const collectBonusSummary = useCallback(() => {
    playChipClick();
    setInBonus(false);
    setFreeSpinsLeft(0);
    setFreeSpinsPlayed(0);
    setBonusMultiplier(config.multiplierLadder[0]);
    setPeakMultiplier(config.multiplierLadder[0]);
    setBonusTotalWin(0);
    setEvaluation(null);
    setSelectedWinIdx(null);
    setPhase("idle");
    setMessage("BONUS COLLECTED! SET YOUR BET & SPIN!");
  }, [config.multiplierLadder]);

  const cyclePaylines = useCallback(() => {
    if (phase !== "idle" || inBonus) return;
    playChipClick();
    setActiveLines((prev) => {
      const idx = LINE_OPTIONS.indexOf(prev);
      return LINE_OPTIONS[(idx + 1) % LINE_OPTIONS.length];
    });
  }, [phase, inBonus]);

  // Auto-spin scheduler when toggled on
  useEffect(() => {
    if (!autoSpin) return;
    if (phase !== "idle" && phase !== "bonus-idle") return;
    if (phase === "idle" && (!user || user.balance < bet || bet < MIN_BET)) {
      return;
    }
    const delay = evaluation && evaluation.totalWin > 0 ? 1500 : 750;
    const t = setTimeout(() => {
      if (autoSpinRef.current) launchSpin();
    }, delay);
    autoTimerRef.current = t;
    return () => clearTimeout(t);
  }, [autoSpin, phase, user, bet, evaluation, launchSpin]);

  // Keyboard bindings
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showPaytable) {
          setShowPaytable(false);
        } else {
          router.push("/games/videoslots");
        }
        return;
      }
      if (e.key.toLowerCase() === "i") {
        setShowPaytable((v) => !v);
        return;
      }
      if (showPaytable) return;

      if (e.key.toLowerCase() === "l" && phase === "idle" && !inBonus) {
        cyclePaylines();
        return;
      }
      if (e.code === "Space") {
        e.preventDefault();
        if (phase === "bonus-intro") {
          startBonusRound();
        } else if (phase === "bonus-summary") {
          collectBonusSummary();
        } else if (phase === "idle" || phase === "bonus-idle") {
          launchSpin();
        }
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [
    showPaytable,
    phase,
    inBonus,
    router,
    cyclePaylines,
    startBonusRound,
    collectBonusSummary,
    launchSpin,
  ]);

  // Compute highlighted cells per reel & SVG paylines to render
  const displayedLineWins = useMemo(() => {
    if (!evaluation || phase === "spinning") return [];
    if (selectedWinIdx !== null && evaluation.lineWins[selectedWinIdx]) {
      return [evaluation.lineWins[selectedWinIdx]];
    }
    return evaluation.lineWins;
  }, [evaluation, phase, selectedWinIdx]);

  const winningRowsByReel = useMemo(() => {
    const sets = Array.from({ length: REELS }, () => new Set<number>());
    for (const w of displayedLineWins) {
      for (const cell of w.cells) {
        sets[cell.col].add(cell.row);
      }
    }
    return sets;
  }, [displayedLineWins]);

  const scatterRowsByReel = useMemo(() => {
    const sets = Array.from({ length: REELS }, () => new Set<number>());
    if (!evaluation?.scatterWin || phase === "spinning") return sets;
    for (const cell of evaluation.scatterWin.cells) {
      sets[cell.col].add(cell.row);
    }
    return sets;
  }, [evaluation, phase]);

  if (!user) return null;

  const spinning = phase === "spinning";
  const controlsLocked = spinning || inBonus || phase === "bonus-intro" || phase === "bonus-summary";
  const canSpin =
    (phase === "idle" && bet >= MIN_BET && user.balance >= bet) ||
    (phase === "bonus-idle" && freeSpinsLeft > 0);

  return (
    <div
      className={`flex flex-col min-h-screen ${
        inBonus ? "bg-gradient-to-b from-amber-950 via-neutral-950 to-amber-950" : config.bgColor
      } text-white transition-colors duration-700`}
    >
      <BalanceBar user={user} onLogout={() => router.replace("/")} />
      <WinEffect
        show={winEffect.show}
        game="videoslots"
        big={winEffect.big}
        onDone={() => setWinEffect({ show: false, big: false })}
      />

      <div className="flex flex-col items-center justify-center flex-1 gap-4 p-4 sm:p-6 pt-20 sm:pt-24">
        {/* Top Navigation Row */}
        <div className="flex items-center justify-between w-full max-w-4xl gap-2">
          <button
            onClick={() => router.push("/games/videoslots")}
            className="px-4 py-2 bg-black/40 hover:bg-black/60 border border-neutral-700 rounded-lg text-sm font-mono"
          >
            ← [ESC] VIDEO SLOTS
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setAutoSpin((v) => !v)}
              disabled={phase === "bonus-intro" || phase === "bonus-summary"}
              className={`px-3 py-2 rounded-lg text-xs font-mono font-bold border transition-all ${
                autoSpin
                  ? "bg-amber-500 text-black border-amber-300 shadow-lg"
                  : "bg-black/40 hover:bg-black/60 text-neutral-300 border-neutral-700"
              }`}
            >
              {autoSpin ? "AUTO: ON" : "AUTO: OFF"}
            </button>
            <button
              onClick={() => setShowPaytable((v) => !v)}
              className="px-4 py-2 bg-black/40 hover:bg-black/60 border border-neutral-700 rounded-lg text-xs sm:text-sm font-mono"
            >
              [I] PAYTABLE
            </button>
          </div>
        </div>

        {/* Main 5-Reel Cabinet */}
        <div
          className={`relative w-full max-w-4xl bg-black rounded-3xl p-4 sm:p-6 border-8 shadow-2xl transition-all duration-500 ${
            inBonus
              ? "border-yellow-400 shadow-yellow-500/20"
              : config.borderColor
          }`}
        >
          {/* Machine Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-2xl">{config.previewEmoji}</span>
                <p className={`text-xl sm:text-2xl font-black tracking-widest ${config.accentColor}`}>
                  {config.name.toUpperCase()}
                </p>
              </div>
              <p className="text-neutral-500 text-xs">{config.tagline}</p>
            </div>

            {/* Feature Legend Badges */}
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-amber-500/15 border border-amber-500/40 text-amber-300">
                {config.wild.emoji} WILD {config.wild.lineBoost}×
              </span>
              <span className="px-2.5 py-1 rounded-full text-xs font-mono font-bold bg-fuchsia-500/15 border border-fuchsia-500/40 text-fuchsia-300">
                {config.scatter.emoji} 3+ FREE SPINS
              </span>
              <button
                onClick={cyclePaylines}
                disabled={controlsLocked}
                className={`px-3 py-1 rounded-full text-xs font-mono font-bold border transition-all ${
                  controlsLocked
                    ? "bg-neutral-900 border-neutral-800 text-neutral-500 cursor-not-allowed"
                    : "bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/50 text-emerald-300"
                }`}
              >
                {activeLines} LINES [L]
              </button>
            </div>
          </div>

          {/* Bonus Round HUD (Multiplier Ladder + Free Spins Counter) */}
          {inBonus && (
            <div className="mb-3 rounded-xl bg-gradient-to-r from-amber-950/90 via-yellow-900/40 to-amber-950/90 border-2 border-yellow-500/70 p-3 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-mono font-bold">
                <span className="text-yellow-300">
                  FREE SPINS LEFT:{" "}
                  <span className="text-lg text-white">{freeSpinsLeft}</span>
                </span>
                <span className="text-amber-300">
                  ACTIVE MULTIPLIER:{" "}
                  <span className="text-lg text-yellow-300">{bonusMultiplier}×</span>
                </span>
                <span className="text-emerald-300">
                  BONUS WON:{" "}
                  <span className="text-lg text-emerald-400">
                    +{bonusTotalWin.toLocaleString()}
                  </span>
                </span>
              </div>

              {/* Progressive Multiplier Ladder */}
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-mono text-neutral-400 uppercase mr-1">
                  Ladder
                </span>
                {config.multiplierLadder.map((step) => {
                  const isCurrent = step === bonusMultiplier;
                  const isPassed = step < bonusMultiplier;
                  return (
                    <div
                      key={step}
                      className={`flex-1 text-center py-1 rounded-md text-xs font-mono font-black transition-all ${
                        isCurrent
                          ? "bg-yellow-400 text-black scale-105 shadow-lg shadow-yellow-500/40"
                          : isPassed
                          ? "bg-amber-600/40 text-amber-200 border border-amber-500/40"
                          : "bg-neutral-900/80 text-neutral-500 border border-neutral-800"
                      }`}
                    >
                      {step}×
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 5×3 Reel Window + SVG Payline Overlay */}
          <div className="relative bg-neutral-900 p-3 sm:p-4 rounded-2xl border-4 border-neutral-800">
            <div className="relative flex gap-2 sm:gap-3">
              {Array.from({ length: REELS }, (_, col) => (
                <VideoReel
                  key={col}
                  strip={activeStrips[col]}
                  initialStop={INITIAL_STOPS[col]}
                  spinning={spinning}
                  targetStop={targets[col]}
                  spinDelay={col * 45}
                  anticipating={anticipatingReels[col]}
                  inBonus={inBonus}
                  wildEmoji={config.wild.emoji}
                  scatterEmoji={config.scatter.emoji}
                  winningRows={winningRowsByReel[col]}
                  scatterRows={scatterRowsByReel[col]}
                  onStop={reelStopHandlers[col]}
                />
              ))}

              {/* SVG Payline Overlay aligned cleanly to 5 columns × 3 rows */}
              {displayedLineWins.length > 0 && (
                <svg
                  viewBox="0 0 500 300"
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-0 w-full h-full z-10"
                >
                  {displayedLineWins.map((w) => {
                    const points = w.payline.rows
                      .map((row, col) => `${col * 100 + 50},${row * 100 + 50}`)
                      .join(" ");
                    const winPoints = w.cells
                      .map((c) => `${c.col * 100 + 50},${c.row * 100 + 50}`)
                      .join(" ");

                    return (
                      <g key={w.lineIndex}>
                        {/* Faint full payline trace */}
                        <polyline
                          points={points}
                          fill="none"
                          stroke={w.payline.color}
                          strokeOpacity={0.28}
                          strokeWidth={4}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeDasharray="8 6"
                        />
                        {/* Bright glowing winning segment */}
                        <polyline
                          points={winPoints}
                          fill="none"
                          stroke={w.payline.color}
                          strokeWidth={7}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          style={{ filter: `drop-shadow(0 0 6px ${w.payline.color})` }}
                        />
                        {/* Anchor dots on winning cells */}
                        {w.cells.map((cell) => (
                          <circle
                            key={`${cell.col}-${cell.row}`}
                            cx={cell.col * 100 + 50}
                            cy={cell.row * 100 + 50}
                            r={9}
                            fill={w.payline.color}
                            stroke="#000"
                            strokeWidth={2.5}
                          />
                        ))}
                      </g>
                    );
                  })}
                </svg>
              )}
            </div>

            {/* Bonus Intro Modal Overlay */}
            {phase === "bonus-intro" && pendingBonus && (
              <div className="absolute inset-0 z-20 rounded-2xl bg-black/85 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center gap-3">
                <div className="text-5xl animate-bounce">{config.scatter.emoji}</div>
                <p className="text-xs font-mono uppercase tracking-[0.25em] text-fuchsia-300">
                  {pendingBonus.scatterCount} SCATTERS LANDED!
                </p>
                <h3 className="text-3xl sm:text-4xl font-black text-transparent bg-clip-text bg-gradient-to-r from-yellow-300 via-amber-400 to-orange-400">
                  FREE SPINS BONUS!
                </h3>
                <p className="text-sm sm:text-base text-neutral-200 max-w-md">
                  You won{" "}
                  <span className="font-black text-yellow-300">
                    {pendingBonus.spins} FREE SPINS
                  </span>{" "}
                  starting at{" "}
                  <span className="font-black text-amber-300">
                    {pendingBonus.startMult}× MULTIPLIER
                  </span>
                  . Every winning spin climbs the multiplier ladder up to{" "}
                  <span className="font-black text-yellow-300">
                    {config.multiplierLadder[config.multiplierLadder.length - 1]}×
                  </span>
                  !
                </p>
                <button
                  onClick={startBonusRound}
                  className="mt-2 px-10 py-4 rounded-xl text-xl font-black tracking-wider bg-gradient-to-r from-yellow-400 to-amber-500 hover:from-yellow-300 hover:to-amber-400 text-black border-b-4 border-amber-700 active:scale-95 transition-all shadow-xl"
                >
                  START FREE SPINS [SPACE]
                </button>
              </div>
            )}

            {/* Bonus Complete Summary Overlay */}
            {phase === "bonus-summary" && (
              <div className="absolute inset-0 z-20 rounded-2xl bg-black/88 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center gap-3">
                <div className="text-5xl">🏆</div>
                <p className="text-xs font-mono uppercase tracking-[0.25em] text-yellow-300">
                  BONUS ROUND COMPLETE
                </p>
                <h3 className="text-3xl sm:text-4xl font-black text-emerald-400 font-mono">
                  +{bonusTotalWin.toLocaleString()} CREDITS
                </h3>
                <div className="flex gap-6 text-xs sm:text-sm font-mono text-neutral-300">
                  <span>SPINS PLAYED: {freeSpinsPlayed}</span>
                  <span>PEAK MULT: {peakMultiplier}×</span>
                </div>
                <button
                  onClick={collectBonusSummary}
                  className="mt-2 px-10 py-4 rounded-xl text-xl font-black tracking-wider bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-400 hover:to-green-500 text-white border-b-4 border-green-800 active:scale-95 transition-all shadow-xl"
                >
                  COLLECT &amp; CONTINUE [SPACE]
                </button>
              </div>
            )}
          </div>

          {/* Interactive Winning Payline Badges */}
          {evaluation && !spinning && (evaluation.lineWins.length > 0 || evaluation.scatterWin) && (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
              {evaluation.scatterWin && (
                <span className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-fuchsia-950/90 border border-fuchsia-500 text-fuchsia-200">
                  {config.scatter.emoji} ×{evaluation.scatterWin.count} SCATTER +{evaluation.scatterWin.payout.toLocaleString()}
                </span>
              )}
              {evaluation.lineWins.map((w, idx) => {
                const isSelected = selectedWinIdx === idx;
                return (
                  <button
                    key={w.lineIndex}
                    onMouseEnter={() => setSelectedWinIdx(idx)}
                    onMouseLeave={() => setSelectedWinIdx(null)}
                    onClick={() => setSelectedWinIdx(isSelected ? null : idx)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold border transition-all ${
                      isSelected
                        ? "bg-white/15 scale-105"
                        : "bg-neutral-950 hover:bg-neutral-900"
                    }`}
                    style={{ borderColor: w.payline.color }}
                  >
                    <span style={{ color: w.payline.color }}>L{w.payline.id}</span>{" "}
                    {w.count}×{w.symbol}
                    {w.wildBoost > 1 ? ` (${w.wildBoost}×W)` : ""}{" "}
                    <span className="text-emerald-400">+{w.payout.toLocaleString()}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Status Message Bar */}
          <div className="mt-3 bg-neutral-950 p-3 rounded-xl border border-neutral-800 text-center min-h-12 flex items-center justify-center">
            <p
              className={`font-mono text-sm sm:text-base font-bold tracking-wide ${
                message.includes("BIG WIN") || message.includes("SCATTER") || message.includes("RETRIGGER")
                  ? `${config.accentColor} text-base sm:text-lg`
                  : message.includes("WIN")
                  ? "text-emerald-400"
                  : message.includes("NOT ENOUGH")
                  ? "text-red-400"
                  : "text-white"
              }`}
            >
              {message}
            </p>
          </div>
        </div>

        {/* Bet Selector (hidden/disabled during bonus round) */}
        {!inBonus && (
          <BetSelector
            balance={user.balance}
            bet={bet}
            onChange={setBet}
            disabled={controlsLocked}
          />
        )}

        {/* Primary Arcade Spin Button */}
        <button
          onClick={() => {
            if (phase === "bonus-intro") startBonusRound();
            else if (phase === "bonus-summary") collectBonusSummary();
            else launchSpin();
          }}
          disabled={!canSpin && phase !== "bonus-intro" && phase !== "bonus-summary"}
          className={`px-14 py-6 sm:px-16 sm:py-7 rounded-2xl text-2xl sm:text-3xl font-black tracking-wider transition-all shadow-2xl active:scale-95 border-b-8 disabled:opacity-50 disabled:cursor-not-allowed ${
            spinning
              ? "bg-neutral-700 border-neutral-900 text-neutral-400 cursor-wait"
              : inBonus || phase === "bonus-intro"
              ? "bg-gradient-to-r from-yellow-400 to-amber-500 hover:from-yellow-300 hover:to-amber-400 border-amber-800 active:border-b-2 text-black"
              : "bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-400 hover:to-green-500 border-green-800 active:border-b-2 text-white"
          }`}
        >
          {spinning
            ? "SPINNING..."
            : phase === "bonus-intro"
            ? "START BONUS [SPACE]"
            : phase === "bonus-summary"
            ? "COLLECT [SPACE]"
            : inBonus
            ? `FREE SPIN (${freeSpinsLeft}) [SPACE]`
            : "SPIN [SPACE]"}
        </button>
      </div>

      {/* Paytable & 20-Paylines Modal */}
      {showPaytable && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowPaytable(false)}
        >
          <div
            className="w-full max-w-3xl max-h-[85vh] overflow-y-auto bg-neutral-950 border-2 border-neutral-700 rounded-2xl p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div>
                <h3 className={`text-2xl font-black tracking-wider ${config.accentColor}`}>
                  {config.name.toUpperCase()} — PAYTABLE
                </h3>
                <p className="text-xs text-neutral-400 font-mono">
                  Line payouts multiply your per-line bet (Total Bet ÷ {activeLines} lines). Scatters multiply Total Bet.
                </p>
              </div>
              <button
                onClick={() => setShowPaytable(false)}
                className="px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-mono"
              >
                CLOSE [ESC]
              </button>
            </div>

            {/* Special Symbols: Wild + Scatter */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-4 rounded-xl bg-amber-950/40 border border-amber-500/40 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-3xl">{config.wild.emoji}</span>
                  <div>
                    <p className="font-black text-amber-300">{config.wild.name}</p>
                    <p className="text-[11px] text-neutral-300">
                      Substitutes for any regular symbol &amp; boosts line wins by{" "}
                      <span className="font-bold text-amber-300">{config.wild.lineBoost}×</span>!
                    </p>
                  </div>
                </div>
                <div className="flex gap-3 text-xs font-mono text-amber-200 pt-1">
                  <span>3× = {config.wild.pays[0]}</span>
                  <span>4× = {config.wild.pays[1]}</span>
                  <span>5× = {config.wild.pays[2]}</span>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-fuchsia-950/40 border border-fuchsia-500/40 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="text-3xl">{config.scatter.emoji}</span>
                  <div>
                    <p className="font-black text-fuchsia-300">{config.scatter.name}</p>
                    <p className="text-[11px] text-neutral-300">
                      Pays anywhere &amp; triggers Free Spins with rising multipliers ({config.multiplierLadder.join("× → ")}×)!
                    </p>
                  </div>
                </div>
                <div className="text-[11px] font-mono text-fuchsia-200 space-y-0.5 pt-1">
                  <p>
                    3 Scatters: {config.scatter.pays[0]}× Bet + {config.scatter.freeSpins[0]} Free Spins ({config.scatter.startMultiplier[0]}× start)
                  </p>
                  <p>
                    4 Scatters: {config.scatter.pays[1]}× Bet + {config.scatter.freeSpins[1]} Free Spins ({config.scatter.startMultiplier[1]}× start)
                  </p>
                  <p>
                    5 Scatters: {config.scatter.pays[2]}× Bet + {config.scatter.freeSpins[2]} Free Spins ({config.scatter.startMultiplier[2]}× start)
                  </p>
                </div>
              </div>
            </div>

            {/* Regular Symbols Grid */}
            <div>
              <p className="text-xs font-mono uppercase tracking-widest text-neutral-400 mb-2">
                Regular Symbols (Line-Bet Multipliers)
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[...config.symbols].reverse().map((sym) => (
                  <div
                    key={sym.emoji}
                    className={`p-3 rounded-xl border ${
                      sym.tier === "high"
                        ? "bg-neutral-900 border-amber-500/30"
                        : "bg-neutral-900/60 border-neutral-800"
                    } flex flex-col items-center text-center gap-1`}
                  >
                    <span className="text-3xl">{sym.emoji}</span>
                    <p className="text-xs font-bold text-neutral-200">{sym.name}</p>
                    <div className="text-[11px] font-mono text-neutral-400 space-y-0.5">
                      <p>5× <span className="text-yellow-300 font-bold">{sym.pays[2]}</span></p>
                      <p>4× <span className="text-neutral-200">{sym.pays[1]}</span> · 3× <span className="text-neutral-300">{sym.pays[0]}</span></p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 20 Paylines Diagram */}
            <div>
              <p className="text-xs font-mono uppercase tracking-widest text-neutral-400 mb-2">
                20 Paylines ({activeLines} currently active)
              </p>
              <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                {PAYLINES.map((pl, idx) => (
                  <div key={pl.id} className="flex flex-col items-center gap-1">
                    <PaylineMiniMap
                      rows={pl.rows}
                      color={pl.color}
                      active={idx < activeLines}
                    />
                    <span className="text-[10px] font-mono text-neutral-400">
                      #{pl.id} {pl.name}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
