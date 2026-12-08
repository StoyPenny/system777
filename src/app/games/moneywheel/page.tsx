"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import BalanceBar from "@/components/BalanceBar";
import WinEffect from "@/components/WinEffect";
import { saveSession } from "@/lib/session";
import { useSessionUser } from "@/lib/useSessionUser";
import {
  playWin,
  playBigWin,
  playLose,
  playSpinClick,
  playChipClick,
  playWheelPeg,
  playBonusTrigger,
} from "@/lib/sounds";
import {
  BET_SPOTS,
  BetSpotId,
  SEG_ANGLE,
  SEGMENT_COUNT,
  WEDGE_STYLES,
  WHEEL_SEGMENTS,
  WedgeId,
  drawMoneyWheel,
  isMultiplierWedge,
  multiplierValue,
  segmentAtRotation,
  settleWheelSpin,
} from "@/lib/moneyWheel";
import { UserProfile } from "@/types";

type BetsMap = Partial<Record<BetSpotId, number>>;

const WHEEL_SIZE = 440;
const HISTORY_MAX = 18;

const CHIPS = [
  { value: 1,   label: "1",   color: "bg-slate-600 border-slate-400" },
  { value: 5,   label: "5",   color: "bg-teal-700 border-teal-400" },
  { value: 10,  label: "10",  color: "bg-blue-700 border-blue-400" },
  { value: 25,  label: "25",  color: "bg-green-700 border-green-400" },
  { value: 50,  label: "50",  color: "bg-yellow-600 border-yellow-400" },
  { value: 100, label: "100", color: "bg-red-700 border-red-400" },
  { value: 500, label: "500", color: "bg-purple-700 border-purple-400" },
];

function fmtChip(n: number): string {
  if (n >= 1000) return `${n % 1000 === 0 ? n / 1000 : (n / 1000).toFixed(1)}k`;
  return String(n);
}

export default function MoneyWheelPage() {
  const router = useRouter();
  const user = useSessionUser();

  const [bets, setBets] = useState<BetsMap>({});
  const [lastBets, setLastBets] = useState<BetsMap>({});
  const [chip, setChip] = useState(10);
  const [spinning, setSpinning] = useState(false);
  const [activeMult, setActiveMult] = useState(1);
  const [winningSpot, setWinningSpot] = useState<WedgeId | null>(null);
  const [history, setHistory] = useState<WedgeId[]>([]);
  const [message, setMessage] = useState("PLACE YOUR CHIPS ON [1–6], THEN SPIN THE WHEEL!");
  const [sub, setSub] = useState<string | null>("Hit 2× or 7× for a stacked Multiplier Respin · Swipe wheel or press [SPACE]");
  const [winEffect, setWinEffect] = useState({ show: false, big: false });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const userRef = useRef<UserProfile | null>(null);
  const rotationRef = useRef(0);
  const flapperAngleRef = useRef(0);
  const flapperVelRef = useRef(0);
  const highlightIdxRef = useRef<number | null>(null);
  const activeMultRef = useRef(1);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const respinTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spinAnimRef = useRef<{
    active: boolean;
    startTime: number;
    duration: number;
    startRot: number;
    targetRot: number;
    lastPegIdx: number;
    targetIdx: number;
    onComplete: () => void;
  } | null>(null);

  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => { activeMultRef.current = activeMult; }, [activeMult]);

  useEffect(() => {
    return () => {
      if (respinTimerRef.current) clearTimeout(respinTimerRef.current);
      spinAnimRef.current = null;
    };
  }, []);

  // Continuous 60fps canvas loop (keeps marquee lights, flapper spring, and spin buttery smooth)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = WHEEL_SIZE * dpr;
    canvas.height = WHEEL_SIZE * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId = 0;
    let lastFrame = performance.now();

    const frame = (now: number) => {
      const dt = Math.min((now - lastFrame) / 1000, 0.05);
      lastFrame = now;

      const anim = spinAnimRef.current;
      if (anim && anim.active) {
        const elapsed = now - anim.startTime;
        const t = Math.min(1, elapsed / anim.duration);
        // Smooth quintic ease-out for realistic heavy casino wheel deceleration
        const ease = 1 - Math.pow(1 - t, 4.2);
        const prevRot = rotationRef.current;
        const curRot = anim.startRot + (anim.targetRot - anim.startRot) * ease;
        rotationRef.current = curRot;

        // Detect every peg crossing under the 12 o'clock flapper
        const pegIdx = Math.floor((curRot + SEG_ANGLE / 2) / SEG_ANGLE);
        if (pegIdx !== anim.lastPegIdx) {
          anim.lastPegIdx = pegIdx;
          const speed = Math.abs(curRot - prevRot) / Math.max(dt, 0.008);
          const speedNorm = Math.min(1, speed / 12);
          playWheelPeg(speedNorm);
          // Deflect flapper clockwise as peg sweeps past
          flapperVelRef.current = -14 - speedNorm * 10;
          flapperAngleRef.current = Math.max(-0.55, flapperAngleRef.current - 0.22);
        }

        if (t >= 1) {
          anim.active = false;
          spinAnimRef.current = null;
          highlightIdxRef.current = anim.targetIdx;
          anim.onComplete();
        }
      }

      // Spring-damper physics on the leather flapper
      const k = 180;
      const damp = 14;
      const accel = -k * flapperAngleRef.current - damp * flapperVelRef.current;
      flapperVelRef.current += accel * dt;
      flapperAngleRef.current += flapperVelRef.current * dt;
      if (Math.abs(flapperAngleRef.current) < 0.002 && Math.abs(flapperVelRef.current) < 0.01) {
        flapperAngleRef.current = 0;
        flapperVelRef.current = 0;
      }

      drawMoneyWheel(
        ctx,
        WHEEL_SIZE,
        rotationRef.current,
        flapperAngleRef.current,
        highlightIdxRef.current,
        activeMultRef.current,
        now / 1000
      );

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const totalBet = Object.values(bets).reduce((s, v) => s + (v ?? 0), 0);

  const placeChip = useCallback((spotId: BetSpotId, remove = false) => {
    if (spinning || !user) return;
    if (remove) {
      setBets(prev => {
        if (!prev[spotId]) return prev;
        const next = { ...prev };
        delete next[spotId];
        return next;
      });
      playChipClick();
      return;
    }
    if (totalBet + chip > user.balance) {
      setMessage("NOT ENOUGH CREDITS FOR THAT CHIP!");
      return;
    }
    setBets(prev => ({ ...prev, [spotId]: (prev[spotId] ?? 0) + chip }));
    setWinningSpot(null);
    playChipClick();
  }, [spinning, user, totalBet, chip]);

  const clearBets = useCallback(() => {
    if (spinning) return;
    setBets({});
    setWinningSpot(null);
    playChipClick();
  }, [spinning]);

  const rebet = useCallback(() => {
    if (spinning || !user) return;
    const prevTotal = Object.values(lastBets).reduce((s, v) => s + (v ?? 0), 0);
    if (prevTotal === 0) return;
    if (prevTotal > user.balance) {
      setMessage("NOT ENOUGH CREDITS TO REBET!");
      return;
    }
    setBets({ ...lastBets });
    setWinningSpot(null);
    playChipClick();
  }, [spinning, user, lastBets]);

  const launchSpin = useCallback((initialBets: BetsMap, initialMult: number) => {
    function run(betsForSpin: BetsMap, multNow: number) {
      setSpinning(true);
      setWinningSpot(null);
      highlightIdxRef.current = null;
      playSpinClick();

      setMessage(
        multNow > 1
          ? `${multNow}× MULTIPLIER RESPIN — GOOD LUCK!`
          : "SPINNING THE BIG SIX WHEEL..."
      );
      setSub(null);

      const targetIdx = Math.floor(Math.random() * SEGMENT_COUNT);
      const twoPi = Math.PI * 2;
      const jitter = (Math.random() - 0.5) * SEG_ANGLE * 0.64;
      const desiredMod = (((twoPi - targetIdx * SEG_ANGLE) + jitter) % twoPi + twoPi) % twoPi;
      const currentRot = rotationRef.current;
      const currentMod = ((currentRot % twoPi) + twoPi) % twoPi;
      let delta = desiredMod - currentMod;
      if (delta <= 0) delta += twoPi;
      const fullTurns = 5 + Math.floor(Math.random() * 3); // 5–7 full rotations
      const targetRot = currentRot + fullTurns * twoPi + delta;

      spinAnimRef.current = {
        active: true,
        startTime: performance.now(),
        duration: 4600 + Math.random() * 600,
        startRot: currentRot,
        targetRot,
        lastPegIdx: Math.floor((currentRot + SEG_ANGLE / 2) / SEG_ANGLE),
        targetIdx,
        onComplete: () => {
          const landedIdx = segmentAtRotation(rotationRef.current);
          const wedge = WHEEL_SEGMENTS[landedIdx];
          setWinningSpot(wedge);
          setHistory(prev => [wedge, ...prev].slice(0, HISTORY_MAX));

          // 2× or 7× Multiplier Respin!
          if (isMultiplierWedge(wedge)) {
            const factor = multiplierValue(wedge);
            const nextMult = multNow * factor;
            setActiveMult(nextMult);
            playBonusTrigger();
            setWinEffect({ show: true, big: factor >= 7 });
            setMessage(`${wedge.toUpperCase()} MULTIPLIER! NEXT WIN PAYS ${nextMult}×!`);
            setSub("All bets locked — automatic bonus respin launching...");
            respinTimerRef.current = setTimeout(() => {
              run(betsForSpin, nextMult);
            }, 1350);
            return;
          }

        // Standard number settlement
        const outcome = settleWheelSpin(betsForSpin, wedge, multNow);
        setSpinning(false);
        setActiveMult(1);

        if (outcome.netDelta > 0) {
          const big = outcome.netDelta >= outcome.totalBet * 5 || wedge === "777" || multNow > 1;
          if (big) playBigWin(); else playWin();
          setWinEffect({ show: true, big });
          setMessage(`LANDED ON ${wedge}! +${outcome.netDelta.toLocaleString()} CREDITS!`);
          setSub(
            multNow > 1
              ? `${multNow}× Bonus Multiplier applied · Total return ${outcome.totalReturn.toLocaleString()}`
              : `Total return ${outcome.totalReturn.toLocaleString()} on ${outcome.totalBet.toLocaleString()} wagered`
          );
        } else if (outcome.netDelta === 0) {
          setMessage(`LANDED ON ${wedge} — BREAK EVEN`);
          setSub(`Returned ${outcome.totalReturn.toLocaleString()} credits`);
        } else {
          playLose();
          setMessage(`LANDED ON ${wedge} — -${Math.abs(outcome.netDelta).toLocaleString()} CREDITS`);
          setSub(outcome.winningBet > 0 ? `Partial return ${outcome.totalReturn.toLocaleString()}` : "Place chips or press [R] to Rebet");
        }

        const u = userRef.current;
        if (u && outcome.netDelta !== 0) {
          void fetch("/api/game-session", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userId: u.id,
              game: "moneywheel",
              result: outcome.netDelta > 0 ? `win-${wedge}` : `lose-${wedge}`,
              amount: outcome.netDelta,
            }),
          }).then(async (res) => {
            if (res.ok) {
              const { user: updated } = await res.json();
              userRef.current = updated;
              saveSession(updated);
            }
          });
        }
      },
      };
    }

    run(initialBets, initialMult);
  }, []);

  const handleSpin = useCallback(() => {
    if (spinning || !user) return;
    if (totalBet <= 0) {
      setMessage("PLACE AT LEAST ONE CHIP BEFORE SPINNING!");
      return;
    }
    if (totalBet > user.balance) {
      setMessage("NOT ENOUGH CREDITS FOR CURRENT BETS!");
      return;
    }
    setLastBets({ ...bets });
    launchSpin({ ...bets }, 1);
  }, [spinning, user, totalBet, bets, launchSpin]);

  // Keyboard & arcade button mapping
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.key === "Escape") { router.push("/lobby"); return; }
      if (spinning) return;
      if (e.code === "Space") { e.preventDefault(); handleSpin(); return; }
      if (e.key.toLowerCase() === "c" || e.key === "0") { clearBets(); return; }
      if (e.key.toLowerCase() === "r") { rebet(); return; }
      const spot = BET_SPOTS.find(s => s.key === e.key);
      if (spot) placeChip(spot.id);
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [router, spinning, handleSpin, clearBets, rebet, placeChip]);

  if (!user) return null;

  return (
    <div className="flex flex-col min-h-screen bg-amber-950 text-white">
      <BalanceBar user={user} onLogout={() => router.replace("/")} />
      <WinEffect
        show={winEffect.show}
        game="moneywheel"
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

        {/* Main cabinet */}
        <div className="w-full max-w-4xl bg-black rounded-3xl p-4 md:p-6 border-8 border-amber-500 shadow-2xl flex flex-col gap-4">
          {/* Header + recent spin history */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-neutral-800">
            <div className="flex items-center gap-3">
              <span className="text-xl md:text-2xl font-black tracking-widest text-transparent bg-clip-text bg-gradient-to-r from-yellow-300 via-amber-400 to-orange-400">
                BIG SIX MONEY WHEEL
              </span>
              {activeMult > 1 && (
                <span className="px-2.5 py-0.5 rounded-full bg-fuchsia-600 text-white text-xs font-mono font-black animate-pulse">
                  {activeMult}× BONUS ACTIVE
                </span>
              )}
            </div>
            <div className="text-xs font-mono text-neutral-400">
              TOTAL BET: <span className="text-yellow-400 font-black text-sm">{totalBet.toLocaleString()}</span>
            </div>
          </div>

          {/* History ribbon */}
          {history.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <span className="text-[10px] font-mono text-neutral-500 uppercase mr-1 shrink-0">Recent:</span>
              {history.map((w, idx) => (
                <span
                  key={idx}
                  className={`px-2 py-0.5 rounded-md text-xs font-mono font-black shrink-0 ${WEDGE_STYLES[w].badgeBg} ${
                    idx === 0 ? "ring-2 ring-white scale-105" : "opacity-80"
                  }`}
                >
                  {WEDGE_STYLES[w].label}
                </span>
              ))}
            </div>
          )}

          {/* Wheel + Betting Pads */}
          <div className="grid grid-cols-1 lg:grid-cols-[400px_1fr] gap-5 items-center">
            {/* Interactive Canvas Wheel */}
            <div className="flex flex-col items-center">
              <canvas
                ref={canvasRef}
                onPointerDown={(e) => {
                  if (!spinning) dragStartRef.current = { x: e.clientX, y: e.clientY };
                }}
                onPointerUp={(e) => {
                  const start = dragStartRef.current;
                  dragStartRef.current = null;
                  if (!start || spinning) return;
                  const dist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
                  if (dist > 28) handleSpin();
                }}
                className="w-full max-w-[390px] h-auto block cursor-grab active:cursor-grabbing touch-none select-none"
                style={{ aspectRatio: "1 / 1" }}
              />
            </div>

            {/* Right column: 6 Betting Pads + Chip Rack */}
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {BET_SPOTS.map((spot) => {
                  const amt = bets[spot.id] ?? 0;
                  const isWinner = winningSpot === spot.id;
                  return (
                    <button
                      key={spot.id}
                      type="button"
                      disabled={spinning}
                      onClick={() => placeChip(spot.id, false)}
                      onContextMenu={(e) => { e.preventDefault(); placeChip(spot.id, true); }}
                      className={`relative rounded-2xl p-4 border-4 transition-all active:scale-95 disabled:cursor-default shadow-xl flex flex-col items-center justify-center gap-1 ${spot.bg} ${
                        isWinner
                          ? "border-white ring-4 ring-yellow-300/80 scale-[1.03]"
                          : amt > 0
                            ? "border-yellow-300"
                            : spot.border
                      }`}
                    >
                      <span className="absolute top-1.5 left-2 text-[10px] font-mono opacity-75">
                        [{spot.key}]
                      </span>
                      <span className="absolute top-1.5 right-2 text-[10px] font-mono opacity-75">
                        {spot.count}/54
                      </span>

                      <span className={`text-3xl md:text-4xl font-black tracking-tight ${spot.text}`}>
                        {spot.label}
                      </span>
                      <span className={`text-xs font-mono font-bold ${spot.id === "777" ? "text-neutral-900" : "text-white/80"}`}>
                        PAYS {spot.pays}:1
                      </span>

                      {amt > 0 && (
                        <div className="mt-1 px-2.5 py-0.5 rounded-full bg-yellow-400 text-neutral-950 font-mono font-black text-xs shadow-md">
                          {fmtChip(amt)}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Bonus wedges callout */}
              <div className="grid grid-cols-2 gap-2 text-center text-xs font-mono">
                <div className={`rounded-xl py-2 px-3 border ${winningSpot === "2x" ? "bg-sky-900 border-sky-300 ring-2 ring-sky-300" : "bg-neutral-900/90 border-sky-800/70"}`}>
                  <span className="font-black text-sky-300">2× WEDGE</span>
                  <span className="text-neutral-400 ml-2">Free 2× Respin</span>
                </div>
                <div className={`rounded-xl py-2 px-3 border ${winningSpot === "7x" ? "bg-purple-900 border-yellow-300 ring-2 ring-yellow-300" : "bg-neutral-900/90 border-purple-800/70"}`}>
                  <span className="font-black text-yellow-300">7× WEDGE</span>
                  <span className="text-neutral-400 ml-2">Free 7× Respin</span>
                </div>
              </div>

              {/* Chip Selector Rack */}
              <div className="bg-neutral-950 rounded-2xl p-3 border border-neutral-800 flex flex-col gap-2.5">
                <div className="flex items-center justify-between text-[11px] font-mono text-neutral-400">
                  <span>SELECT CHIP (TAP PAD TO ADD · RIGHT-CLICK TO CLEAR)</span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={rebet}
                      disabled={spinning || Object.keys(lastBets).length === 0}
                      className="px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-amber-300 disabled:opacity-40"
                    >
                      REBET [R]
                    </button>
                    <button
                      type="button"
                      onClick={clearBets}
                      disabled={spinning || totalBet === 0}
                      className="px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-red-300 disabled:opacity-40"
                    >
                      CLEAR [C]
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {CHIPS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      disabled={spinning}
                      onClick={() => { setChip(c.value); playChipClick(); }}
                      className={`w-11 h-11 rounded-full border-4 font-mono font-black text-xs flex items-center justify-center transition-all active:scale-90 shadow-lg ${c.color} ${
                        chip === c.value ? "ring-4 ring-yellow-300 -translate-y-1 scale-110" : "opacity-80 hover:opacity-100"
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Message bar */}
          <div className="bg-neutral-950 p-3 rounded-xl border border-neutral-800 text-center min-h-14 flex flex-col items-center justify-center gap-0.5">
            <p className={`font-mono text-sm font-bold tracking-wide ${
              message.includes("+") || message.includes("MULTIPLIER!") ? "text-green-400" :
              message.includes(" -") || message.includes("NOT ENOUGH") ? "text-red-400" :
              "text-amber-200"
            }`}>
              {message}
            </p>
            {sub && <p className="text-neutral-400 text-xs font-mono">{sub}</p>}
          </div>
        </div>

        {/* Big Spin Button */}
        <button
          onClick={handleSpin}
          disabled={spinning || totalBet === 0 || totalBet > user.balance}
          className="px-16 py-8 rounded-2xl text-3xl font-black tracking-wider bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-neutral-950 border-b-8 border-amber-800 active:border-b-2 transition-all active:scale-95 shadow-2xl disabled:opacity-40"
        >
          {spinning ? "SPINNING..." : `SPIN WHEEL (${totalBet.toLocaleString()}) [SPACE]`}
        </button>
      </div>
    </div>
  );
}
