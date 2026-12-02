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
  playCoinDrop,
  playCoinClink,
  playCoinCollect,
  playPrizeCollect,
  playNudge,
  playChipClick,
  playBonusTrigger,
} from "@/lib/sounds";
import {
  CANVAS_H,
  CANVAS_W,
  DECK_LEFT,
  DECK_RIGHT,
  DECK_W,
  PusherState,
  STAKE_OPTIONS,
  createInitialState,
  dropPlayerCoin,
  nudgeCabinet,
  stepSimulation,
} from "@/lib/coinPusher";
import { renderCoinPusher } from "@/lib/coinPusherRenderer";
import { UserProfile } from "@/types";

const DROP_COOLDOWN_MS = 140;

export default function CoinPusherPage() {
  const router = useRouter();
  const sessionUser = useSessionUser();

  const [stake, setStake] = useState<number>(10);
  const [displayBalance, setDisplayBalance] = useState<number | null>(null);
  const [sessionNet, setSessionNet] = useState(0);
  const [coinsDropped, setCoinsDropped] = useState(0);
  const [prizesWon, setPrizesWon] = useState(0);
  const [wallsSecs, setWallsSecs] = useState(0);
  const [nudgeSecs, setNudgeSecs] = useState(0);
  const [message, setMessage] = useState("TAP PLAYFIELD OR PRESS [SPACE] TO DROP A COIN!");
  const [sub, setSub] = useState<string | null>("Aim with touch, ←/→, or lanes [1–5] · Push 777 over the edge for Fever Walls!");
  const [winEffect, setWinEffect] = useState({ show: false, big: false });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef<PusherState>(createInitialState(10));
  const userRef = useRef<UserProfile | null>(null);
  const confirmedBalanceRef = useRef<number>(0);
  const pendingDeltaRef = useRef<number>(0);
  const inFlightRef = useRef<Promise<void>>(Promise.resolve());
  const flushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastDropMsRef = useRef<number>(0);
  const heldKeysRef = useRef<{ left: boolean; right: boolean }>({ left: false, right: false });

  // Sync initial / external session user into refs and live display balance
  useEffect(() => {
    if (!sessionUser) return;
    userRef.current = sessionUser;
    confirmedBalanceRef.current = sessionUser.balance;
    setDisplayBalance(sessionUser.balance + pendingDeltaRef.current);
  }, [sessionUser]);

  // Serialized, coalesced balance flush so rapid drops & multi-coin avalanches never race
  const flushBalance = useCallback((): Promise<void> => {
    if (flushTimerRef.current) {
      clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
    inFlightRef.current = inFlightRef.current.then(async () => {
      const u = userRef.current;
      const delta = pendingDeltaRef.current;
      if (!u || delta === 0) return;

      // Claim current delta before awaiting network
      pendingDeltaRef.current = 0;
      try {
        const res = await fetch("/api/game-session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: u.id,
            game: "coinpusher",
            result: delta > 0 ? "win" : "drop",
            amount: delta,
          }),
        });
        if (res.ok) {
          const { user: updated } = await res.json();
          userRef.current = updated;
          confirmedBalanceRef.current = updated.balance;
          saveSession(updated);
          setDisplayBalance(updated.balance + pendingDeltaRef.current);
        } else {
          // Restore unclaimed delta on failure
          pendingDeltaRef.current += delta;
        }
      } catch {
        pendingDeltaRef.current += delta;
      }
    });
    return inFlightRef.current;
  }, []);

  const queueDelta = useCallback((delta: number) => {
    pendingDeltaRef.current += delta;
    setDisplayBalance(confirmedBalanceRef.current + pendingDeltaRef.current);
    setSessionNet(n => n + delta);
    if (!flushTimerRef.current) {
      flushTimerRef.current = setTimeout(() => {
        flushTimerRef.current = null;
        void flushBalance();
      }, 180);
    }
  }, [flushBalance]);

  // Flush any remaining pending delta on unmount
  useEffect(() => {
    return () => {
      if (pendingDeltaRef.current !== 0) {
        void flushBalance();
      }
    };
  }, [flushBalance]);

  const navigateBack = useCallback(async () => {
    await flushBalance();
    router.push("/lobby");
  }, [flushBalance, router]);

  const handleLogout = useCallback(async () => {
    await flushBalance();
    router.replace("/");
  }, [flushBalance, router]);

  const handleStakeChange = useCallback((nextStake: number) => {
    if (nextStake === stake) return;
    playChipClick();
    setStake(nextStake);
    stateRef.current = createInitialState(nextStake);
    setWallsSecs(0);
    setNudgeSecs(0);
    setMessage(`MACHINE SET TO ${nextStake.toLocaleString()} CREDITS / COIN`);
    setSub("Fresh cabinet loaded — drop coins to start pushing!");
  }, [stake]);

  const dropAt = useCallback((x?: number) => {
    const now = performance.now();
    if (now - lastDropMsRef.current < DROP_COOLDOWN_MS) return;

    const avail = confirmedBalanceRef.current + pendingDeltaRef.current;
    const currentStake = stateRef.current.stake;
    if (avail < currentStake) {
      setMessage(`NOT ENOUGH CREDITS — NEED ${currentStake.toLocaleString()} TO DROP A COIN!`);
      return;
    }

    lastDropMsRef.current = now;
    const targetX = x ?? stateRef.current.aimX;
    dropPlayerCoin(stateRef.current, targetX);
    playCoinDrop();
    queueDelta(-currentStake);
    setCoinsDropped(c => c + 1);
  }, [queueDelta]);

  const handleNudge = useCallback(() => {
    if (nudgeCabinet(stateRef.current)) {
      playNudge();
      setNudgeSecs(Math.ceil(stateRef.current.nudgeCooldown));
      setMessage("CABINET NUDGED!");
    }
  }, []);

  // Main 60fps simulation & canvas render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = CANVAS_W * dpr;
    canvas.height = CANVAS_H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId = 0;
    let lastTime = performance.now();
    let hudTick = 0;

    const frame = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const st = stateRef.current;

      // Smooth keyboard aiming while ←/→ or A/D held
      const aimSpeed = 320;
      if (heldKeysRef.current.left) st.aimX = Math.max(DECK_LEFT + 26, st.aimX - aimSpeed * dt);
      if (heldKeysRef.current.right) st.aimX = Math.min(DECK_RIGHT - 26, st.aimX + aimSpeed * dt);

      const events = stepSimulation(st, dt);

      if (events.clinked) playCoinClink();

      if (events.collected.length > 0) {
        let totalWon = 0;
        let topPrize: { label: string; credits: number } | null = null;
        let prizeCount = 0;

        for (const c of events.collected) {
          totalWon += c.credits;
          if (c.isPrize) {
            prizeCount++;
            if (!topPrize || c.credits > topPrize.credits) {
              topPrize = { label: c.label, credits: c.credits };
            }
          }
        }

        queueDelta(totalWon);
        if (prizeCount > 0) setPrizesWon(p => p + prizeCount);

        if (events.feverTriggered) {
          playBonusTrigger();
          setWinEffect({ show: true, big: true });
          setMessage(`777 FEVER! WALLS UP + 6 BONUS COINS · +${totalWon.toLocaleString()} CREDITS!`);
          setSub("Side drains blocked for 12 seconds!");
        } else if (topPrize && topPrize.credits >= st.stake * 10) {
          playBigWin();
          setWinEffect({ show: true, big: true });
          setMessage(`${topPrize.label}! +${totalWon.toLocaleString()} CREDITS!`);
          setSub(events.collected.length > 1 ? `${events.collected.length} items dropped into the chute!` : null);
        } else if (topPrize) {
          playPrizeCollect();
          setWinEffect({ show: true, big: false });
          setMessage(`${topPrize.label}! +${totalWon.toLocaleString()} CREDITS`);
          setSub(events.collected.length > 1 ? `${events.collected.length} items collected` : null);
        } else {
          if (events.collected.length >= 3) {
            playWin();
            setWinEffect({ show: true, big: false });
            setMessage(`COIN AVALANCHE! ${events.collected.length} COINS · +${totalWon.toLocaleString()} CREDITS`);
            setSub(null);
          } else {
            playCoinCollect();
            setMessage(`+${totalWon.toLocaleString()} CREDITS COLLECTED!`);
            setSub(null);
          }
        }
      }

      // Periodically sync timers to React HUD (~5Hz)
      hudTick += dt;
      if (hudTick >= 0.2) {
        hudTick = 0;
        setWallsSecs(Math.ceil(st.wallsTimer));
        setNudgeSecs(Math.ceil(st.nudgeCooldown));
      }

      renderCoinPusher(ctx, st);
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [queueDelta]);

  // Keyboard / arcade button controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") { void navigateBack(); return; }
      if (e.code === "Space") { e.preventDefault(); dropAt(); return; }
      if (e.key === "ArrowLeft" || e.key.toLowerCase() === "a") {
        e.preventDefault();
        heldKeysRef.current.left = true;
      }
      if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") {
        e.preventDefault();
        heldKeysRef.current.right = true;
      }
      if (e.key.toLowerCase() === "n") {
        handleNudge();
      }
      // Quick-drop into Lanes 1–5 for 5-button arcade cabinets
      const lane = Number(e.key);
      if (lane >= 1 && lane <= 5) {
        const lx = DECK_LEFT + (DECK_W / 5) * (lane - 0.5);
        dropAt(lx);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key.toLowerCase() === "a") heldKeysRef.current.left = false;
      if (e.key === "ArrowRight" || e.key.toLowerCase() === "d") heldKeysRef.current.right = false;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [navigateBack, dropAt, handleNudge]);

  const pointerToCanvasX = (e: React.PointerEvent<HTMLCanvasElement>): number => {
    const rect = e.currentTarget.getBoundingClientRect();
    const normX = (e.clientX - rect.left) / rect.width;
    return Math.max(DECK_LEFT + 26, Math.min(DECK_RIGHT - 26, normX * CANVAS_W));
  };

  if (!sessionUser) return null;

  const liveUser: UserProfile = {
    ...sessionUser,
    balance: displayBalance ?? sessionUser.balance,
  };
  const canAfford = liveUser.balance >= stake;

  return (
    <div className="flex flex-col min-h-screen bg-amber-950 text-white">
      <BalanceBar user={liveUser} onLogout={() => void handleLogout()} />
      <WinEffect
        show={winEffect.show}
        game="coinpusher"
        big={winEffect.big}
        onDone={() => setWinEffect({ show: false, big: false })}
      />

      <div className="flex flex-col items-center flex-1 gap-4 px-4 md:px-6 pt-24 pb-8 w-full">
        <button
          onClick={() => void navigateBack()}
          className="self-start px-4 py-2 bg-black/40 hover:bg-black/60 border border-neutral-700 rounded-lg text-sm font-mono"
        >
          ← [ESC] LOBBY
        </button>

        {/* Cabinet housing */}
        <div className="w-full max-w-2xl bg-black rounded-3xl p-3 md:p-4 border-8 border-amber-600 shadow-2xl flex flex-col gap-3">
          {/* Live stats bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-2 text-xs font-mono">
            <div className="flex items-center gap-3">
              <span className="text-amber-300 font-black tracking-wider">COIN PUSHER</span>
              {wallsSecs > 0 && (
                <span className="px-2 py-0.5 rounded bg-fuchsia-600 text-white font-black animate-pulse">
                  WALLS UP {wallsSecs}s
                </span>
              )}
            </div>
            <div className="flex items-center gap-4 text-neutral-400">
              <span>DROPPED: <span className="text-white font-bold">{coinsDropped}</span></span>
              <span>PRIZES: <span className="text-sky-300 font-bold">{prizesWon}</span></span>
              <span>
                NET:{" "}
                <span className={`font-bold ${sessionNet > 0 ? "text-green-400" : sessionNet < 0 ? "text-red-400" : "text-white"}`}>
                  {sessionNet > 0 ? "+" : ""}{sessionNet.toLocaleString()}
                </span>
              </span>
            </div>
          </div>

          {/* Interactive 2.5D Canvas */}
          <div className="relative w-full overflow-hidden rounded-2xl border-2 border-amber-800/80 bg-neutral-950">
            <canvas
              ref={canvasRef}
              onPointerMove={(e) => { stateRef.current.aimX = pointerToCanvasX(e); }}
              onPointerDown={(e) => {
                const cx = pointerToCanvasX(e);
                stateRef.current.aimX = cx;
                dropAt(cx);
              }}
              className="w-full h-auto block cursor-crosshair touch-none select-none"
              style={{ aspectRatio: `${CANVAS_W} / ${CANVAS_H}` }}
            />
          </div>

          {/* Message bar */}
          <div className="bg-neutral-950 p-2.5 rounded-xl border border-neutral-800 text-center min-h-12 flex flex-col items-center justify-center gap-0.5">
            <p className={`font-mono text-xs md:text-sm font-bold tracking-wide ${
              message.includes("+") || message.includes("FEVER") ? "text-green-400" :
              message.includes("NOT ENOUGH") ? "text-red-400" : "text-amber-200"
            }`}>
              {message}
            </p>
            {sub && <p className="text-neutral-400 text-[11px] font-mono">{sub}</p>}
          </div>

          {/* Prize legend */}
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-[10px] font-mono text-center">
            <div className="bg-neutral-900/90 border border-yellow-600/40 rounded-lg py-1 px-1">
              <div className="text-yellow-300 font-black">🪙 GOLD</div>
              <div className="text-neutral-400">{stake.toLocaleString()}</div>
            </div>
            <div className="bg-neutral-900/90 border border-slate-500/40 rounded-lg py-1 px-1">
              <div className="text-slate-200 font-black">⚪ 2×</div>
              <div className="text-neutral-400">{(stake * 2).toLocaleString()}</div>
            </div>
            <div className="bg-neutral-900/90 border border-red-500/40 rounded-lg py-1 px-1">
              <div className="text-red-400 font-black">🔴 5×</div>
              <div className="text-neutral-400">{(stake * 5).toLocaleString()}</div>
            </div>
            <div className="bg-neutral-900/90 border border-sky-500/40 rounded-lg py-1 px-1">
              <div className="text-sky-300 font-black">💎 10×</div>
              <div className="text-neutral-400">{(stake * 10).toLocaleString()}</div>
            </div>
            <div className="bg-neutral-900/90 border border-amber-400/50 rounded-lg py-1 px-1">
              <div className="text-amber-300 font-black">👑 25×</div>
              <div className="text-neutral-400">{(stake * 25).toLocaleString()}</div>
            </div>
            <div className="bg-neutral-900/90 border border-fuchsia-500/50 rounded-lg py-1 px-1">
              <div className="text-fuchsia-300 font-black">777</div>
              <div className="text-neutral-400">WALLS+6</div>
            </div>
          </div>
        </div>

        {/* Machine stake selector */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="text-xs font-mono text-amber-200/70 uppercase tracking-wider mr-1">
            Coin Value:
          </span>
          {STAKE_OPTIONS.map((s) => (
            <button
              key={s}
              onClick={() => handleStakeChange(s)}
              className={`px-3.5 py-2 rounded-xl font-mono font-black text-sm border-2 transition-all active:scale-95 ${
                stake === s
                  ? "bg-amber-500 text-neutral-950 border-yellow-200 shadow-lg"
                  : "bg-black/50 text-amber-200 border-amber-800 hover:border-amber-500"
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        {/* Primary arcade controls */}
        <div className="flex flex-wrap items-center justify-center gap-4">
          <button
            onClick={() => dropAt()}
            disabled={!canAfford}
            className="px-12 md:px-16 py-6 md:py-7 rounded-2xl text-2xl md:text-3xl font-black tracking-wider bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-neutral-950 border-b-8 border-amber-800 active:border-b-2 transition-all active:scale-95 shadow-2xl disabled:opacity-40"
          >
            DROP COIN ({stake}) [SPACE]
          </button>

          <button
            onClick={handleNudge}
            disabled={nudgeSecs > 0}
            className="px-7 py-6 md:py-7 rounded-2xl text-lg md:text-xl font-black tracking-wider bg-neutral-800 hover:bg-neutral-700 text-amber-300 border-b-8 border-neutral-950 active:border-b-2 transition-all active:scale-95 shadow-xl disabled:opacity-40"
          >
            {nudgeSecs > 0 ? `NUDGE (${nudgeSecs}s)` : "NUDGE [N]"}
          </button>
        </div>
      </div>
    </div>
  );
}
