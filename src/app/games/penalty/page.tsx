"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import BalanceBar from "@/components/BalanceBar";
import BetSelector from "@/components/BetSelector";
import WinEffect from "@/components/WinEffect";
import { saveSession } from "@/lib/session";
import { useSessionUser } from "@/lib/useSessionUser";
import {
  playWin,
  playBigWin,
  playChipClick,
  playWhistle,
  playBallKick,
  playGoalCheer,
  playKeeperSave,
} from "@/lib/sounds";
import {
  DIFFICULTIES,
  DIFFICULTY_LIST,
  DifficultyId,
  MAX_SHOTS,
  TARGET_ZONES,
  resolvePenaltyShot,
} from "@/lib/penalty";
import { UserProfile } from "@/types";

const MIN_BET = 1;

type Phase = "betting" | "aiming" | "kicking" | "result";
type ShotRecord = "goal" | "saved" | "pending";

export default function PenaltyShootoutPage() {
  const router = useRouter();
  const user = useSessionUser();

  const [bet, setBet] = useState(10);
  const [difficulty, setDifficulty] = useState<DifficultyId>("pro");
  const [phase, setPhase] = useState<Phase>("betting");
  const [goals, setGoals] = useState(0);
  const [shots, setShots] = useState<ShotRecord[]>(Array(MAX_SHOTS).fill("pending"));
  const [ballTarget, setBallTarget] = useState<number | null>(null);
  const [diveZone, setDiveZone] = useState<number | null>(null);
  const [lastOutcome, setLastOutcome] = useState<"goal" | "saved" | null>(null);
  const [message, setMessage] = useState("SET YOUR BET, PICK DIFFICULTY, AND STEP UP TO THE SPOT!");
  const [sub, setSub] = useState<string | null>("Score up to 5 penalties in a row · Cash out after any goal!");
  const [winEffect, setWinEffect] = useState({ show: false, big: false });

  const userRef = useRef<UserProfile | null>(null);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => { userRef.current = user; }, [user]);
  useEffect(() => {
    return () => {
      for (const t of timersRef.current) clearTimeout(t);
    };
  }, []);

  const cfg = DIFFICULTIES[difficulty];
  const currentMult = goals > 0 ? cfg.multipliers[goals - 1] : 1;
  const currentPayout = goals > 0 ? Math.floor(bet * currentMult) : 0;

  const recordSession = useCallback(async (delta: number, result: string) => {
    const u = userRef.current;
    if (!u) return;
    try {
      const res = await fetch("/api/game-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: u.id, game: "penalty", result, amount: delta }),
      });
      if (res.ok) {
        const { user: updated } = await res.json();
        userRef.current = updated;
        saveSession(updated);
      }
    } catch { /* ignore transient error */ }
  }, []);

  const startShootout = useCallback(() => {
    if (!user) return;
    if (bet < MIN_BET) { setMessage(`MINIMUM BET IS ${MIN_BET}!`); return; }
    if (user.balance < bet) { setMessage("NOT ENOUGH CREDITS!"); return; }

    for (const t of timersRef.current) clearTimeout(t);
    timersRef.current = [];

    playWhistle();
    setGoals(0);
    setShots(Array(MAX_SHOTS).fill("pending"));
    setBallTarget(null);
    setDiveZone(null);
    setLastOutcome(null);
    setPhase("aiming");
    setMessage("SHOT 1 OF 5 — TAP A TARGET IN THE GOAL OR PRESS [1–5]!");
    setSub(`${cfg.name} Keeper (${cfg.scorePct}% score chance) · Next goal pays ${cfg.multipliers[0]}×`);
  }, [user, bet, cfg]);

  const cashOut = useCallback(async () => {
    if (phase !== "aiming" || goals === 0 || !user) return;
    const mult = cfg.multipliers[goals - 1];
    const payout = Math.floor(bet * mult);
    const delta = payout - bet;
    const big = mult >= 5;

    setPhase("result");
    setMessage(`CASHED OUT AT ${mult}× — +${delta.toLocaleString()} CREDITS!`);
    setSub(`Scored ${goals} of ${MAX_SHOTS} · Total return ${payout.toLocaleString()}`);

    if (big) { playBigWin(); setWinEffect({ show: true, big: true }); }
    else     { playWin();    setWinEffect({ show: true, big: false }); }

    await recordSession(delta, `cashout-${goals}`);
  }, [phase, goals, user, cfg, bet, recordSession]);

  const shoot = useCallback((zoneId: number) => {
    if (phase !== "aiming" || !user) return;

    setPhase("kicking");
    setBallTarget(zoneId);
    setLastOutcome(null);
    playBallKick();

    const { scored, diveZone: keeperDive } = resolvePenaltyShot(zoneId, difficulty);
    setDiveZone(keeperDive);

    const resolveTimer = setTimeout(() => {
      const shotIdx = goals;
      setShots(prev => prev.map((s, idx) => (idx === shotIdx ? (scored ? "goal" : "saved") : s)));
      setLastOutcome(scored ? "goal" : "saved");

      if (!scored) {
        setPhase("result");
        playKeeperSave();
        setMessage(`SAVED BY THE KEEPER ON SHOT ${shotIdx + 1}! -${bet.toLocaleString()} CREDITS`);
        setSub("Press [SPACE] to step back up to the spot");
        void recordSession(-bet, `saved-shot-${shotIdx + 1}`);
        return;
      }

      const nextGoals = goals + 1;
      setGoals(nextGoals);
      const mult = cfg.multipliers[nextGoals - 1];
      const payout = Math.floor(bet * mult);

      if (nextGoals >= MAX_SHOTS) {
        const delta = payout - bet;
        setPhase("result");
        playGoalCheer(5);
        playBigWin();
        setWinEffect({ show: true, big: true });
        setMessage(`5/5 CLEAN SWEEP! ${mult}× — +${delta.toLocaleString()} CREDITS!`);
        setSub(`Total return ${payout.toLocaleString()} credits!`);
        void recordSession(delta, "sweep-5");
        return;
      }

      playGoalCheer(nextGoals);
      setMessage(`GOAL! ${nextGoals}/${MAX_SHOTS} (${mult}× = ${payout.toLocaleString()}) — SHOOT [1–5] OR CASH OUT [C]!`);
      setSub(`Next goal jumps to ${cfg.multipliers[nextGoals]}× (${Math.floor(bet * cfg.multipliers[nextGoals]).toLocaleString()} credits)`);

      // Reset ball to the penalty spot for the next kick after brief celebration beat
      const resetTimer = setTimeout(() => {
        setBallTarget(null);
        setDiveZone(null);
        setLastOutcome(null);
        setPhase("aiming");
      }, 650);
      timersRef.current.push(resetTimer);
    }, 360);
    timersRef.current.push(resolveTimer);
  }, [phase, user, difficulty, goals, bet, cfg, recordSession]);

  // Keyboard & arcade button mapping
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.key === "Escape") { router.push("/lobby"); return; }
      if (phase === "betting" || phase === "result") {
        if (e.code === "Space") { e.preventDefault(); startShootout(); }
      } else if (phase === "aiming") {
        if (e.key.toLowerCase() === "c" && goals > 0) { void cashOut(); return; }
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < TARGET_ZONES.length) shoot(idx);
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [phase, goals, router, startShootout, cashOut, shoot]);

  if (!user) return null;

  const ballCoords = ballTarget !== null
    ? { x: TARGET_ZONES[ballTarget].x, y: TARGET_ZONES[ballTarget].y, scale: 0.62 }
    : { x: 300, y: 312, scale: 1 };

  const keeperPose = diveZone !== null
    ? {
        x: 300 + TARGET_ZONES[diveZone].diveX,
        y: 184 + TARGET_ZONES[diveZone].diveY,
        rot: TARGET_ZONES[diveZone].diveRot,
      }
    : { x: 300, y: 184, rot: 0 };

  return (
    <div className="flex flex-col min-h-screen bg-emerald-950 text-white">
      <BalanceBar user={user} onLogout={() => router.replace("/")} />
      <WinEffect
        show={winEffect.show}
        game="penalty"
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

        {/* Stadium Cabinet */}
        <div className="w-full max-w-3xl bg-black rounded-3xl p-4 md:p-6 border-8 border-emerald-500 shadow-2xl flex flex-col gap-4">
          {/* Header & Multiplier Stepper */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-800">
            <div className="flex items-center gap-3">
              <span className="text-xl md:text-2xl font-black tracking-widest text-transparent bg-clip-text bg-gradient-to-r from-emerald-300 via-lime-300 to-yellow-300">
                PENALTY SHOOTOUT
              </span>
              <span className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-full border ${cfg.badge}`}>
                {cfg.name.toUpperCase()} ({cfg.scorePct}%)
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-sm">
              {shots.map((s, i) => (
                <span
                  key={i}
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black border ${
                    s === "goal"
                      ? "bg-emerald-500 border-emerald-200 text-neutral-950"
                      : s === "saved"
                        ? "bg-red-600 border-red-300 text-white"
                        : i === goals && (phase === "aiming" || phase === "kicking")
                          ? "bg-yellow-400/20 border-yellow-400 text-yellow-300"
                          : "bg-neutral-900 border-neutral-700 text-neutral-600"
                  }`}
                >
                  {s === "goal" ? "⚽" : s === "saved" ? "✗" : i + 1}
                </span>
              ))}
            </div>
          </div>

          {/* 5-Shot Escalating Multiplier Bar */}
          <div className="grid grid-cols-5 gap-2 text-center font-mono">
            {cfg.multipliers.map((m, idx) => {
              const reached = goals > idx;
              const isNext = goals === idx && (phase === "aiming" || phase === "kicking");
              return (
                <div
                  key={idx}
                  className={`rounded-xl py-1.5 px-1 border transition-all ${
                    reached
                      ? "bg-emerald-600/80 border-emerald-300 text-white font-black"
                      : isNext
                        ? "bg-yellow-500/20 border-yellow-400 text-yellow-300 font-black scale-[1.03]"
                        : "bg-neutral-900/80 border-neutral-800 text-neutral-500"
                  }`}
                >
                  <div className="text-xs md:text-sm font-black">{m}×</div>
                  <div className="text-[10px] opacity-80">{Math.floor(bet * m).toLocaleString()}</div>
                </div>
              );
            })}
          </div>

          {/* Interactive Stadium Goal SVG */}
          <div className="relative w-full overflow-hidden rounded-2xl border-2 border-emerald-700/70 bg-slate-950 select-none">
            <svg viewBox="0 0 600 350" className="w-full h-auto block">
              <defs>
                <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#020617" />
                  <stop offset="100%" stopColor="#0f172a" />
                </linearGradient>
                <linearGradient id="pitchGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#14532d" />
                  <stop offset="55%" stopColor="#166534" />
                  <stop offset="100%" stopColor="#15803d" />
                </linearGradient>
                <pattern id="netMesh" width="16" height="16" patternUnits="userSpaceOnUse">
                  <path d="M 0 0 L 16 16 M 16 0 L 0 16" stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
                </pattern>
              </defs>

              {/* Night stadium sky + floodlight glow */}
              <rect x="0" y="0" width="600" height="236" fill="url(#skyGrad)" />
              <circle cx="90" cy="24" r="55" fill="rgba(254,249,195,0.12)" />
              <circle cx="510" cy="24" r="55" fill="rgba(254,249,195,0.12)" />
              <circle cx="90" cy="18" r="7" fill="#fef9c3" />
              <circle cx="510" cy="18" r="7" fill="#fef9c3" />

              {/* Crowd silhouette stands */}
              <rect x="0" y="135" width="600" height="101" fill="#0f172a" opacity="0.85" />
              <line x1="0" y1="168" x2="600" y2="168" stroke="rgba(255,255,255,0.06)" strokeWidth="2" />
              <line x1="0" y1="202" x2="600" y2="202" stroke="rgba(255,255,255,0.06)" strokeWidth="2" />

              {/* Striped pitch */}
              <rect x="0" y="236" width="600" height="114" fill="url(#pitchGrad)" />
              <polygon points="0,264 600,264 600,292 0,292" fill="rgba(255,255,255,0.05)" />
              <polygon points="0,318 600,318 600,350 0,350" fill="rgba(255,255,255,0.05)" />
              {/* Goal line & penalty box markings */}
              <line x1="0" y1="242" x2="600" y2="242" stroke="rgba(255,255,255,0.7)" strokeWidth="3" />
              <circle cx="300" cy="312" r="5" fill="#ffffff" />

              {/* Goal interior & net */}
              <rect
                x="96"
                y="46"
                width="408"
                height="196"
                fill={lastOutcome === "goal" ? "rgba(34,197,94,0.22)" : "rgba(15,23,42,0.72)"}
              />
              <rect x="96" y="46" width="408" height="196" fill="url(#netMesh)" />
              {/* Back net depth lines */}
              <polygon points="96,46 126,72 126,226 96,242" fill="rgba(0,0,0,0.28)" />
              <polygon points="504,46 474,72 474,226 504,242" fill="rgba(0,0,0,0.28)" />
              <rect x="126" y="72" width="348" height="154" fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="1.5" />

              {/* Animated Goalkeeper */}
              <g
                style={{
                  transform: `translate(${keeperPose.x}px, ${keeperPose.y}px) rotate(${keeperPose.rot}deg)`,
                  transition: "transform 300ms cubic-bezier(0.22, 1, 0.36, 1)",
                }}
              >
                {/* Keeper shadow */}
                <ellipse cx="0" cy="54" rx="28" ry="7" fill="rgba(0,0,0,0.4)" />
                {/* Legs */}
                <line x1="-9" y1="22" x2="-13" y2="50" stroke="#0f172a" strokeWidth="8" strokeLinecap="round" />
                <line x1="9" y1="22" x2="13" y2="50" stroke="#0f172a" strokeWidth="8" strokeLinecap="round" />
                {/* Jersey torso */}
                <rect x="-18" y="-18" width="36" height="42" rx="9" fill="#f97316" stroke="#fed7aa" strokeWidth="2" />
                <text x="0" y="7" textAnchor="middle" fill="#1c1917" fontSize="14" fontWeight="900" fontFamily="monospace">1</text>
                {/* Outstretched arms + bright goalkeeper gloves */}
                <line x1="-18" y1="-8" x2="-48" y2="-22" stroke="#f97316" strokeWidth="8" strokeLinecap="round" />
                <line x1="18" y1="-8" x2="48" y2="-22" stroke="#f97316" strokeWidth="8" strokeLinecap="round" />
                <circle cx="-50" cy="-23" r="9" fill="#fde047" stroke="#713f12" strokeWidth="2" />
                <circle cx="50" cy="-23" r="9" fill="#fde047" stroke="#713f12" strokeWidth="2" />
                {/* Head */}
                <circle cx="0" cy="-32" r="13" fill="#fde68a" stroke="#78350f" strokeWidth="2" />
                <path d="M -11 -37 Q 0 -47 11 -37" fill="#1e293b" />
              </g>

              {/* Crisp white goalposts & crossbar */}
              <path d="M 92 244 L 92 42 L 508 42 L 508 244" fill="none" stroke="#f8fafc" strokeWidth="9" strokeLinejoin="round" />
              <path d="M 92 244 L 92 42 L 508 42 L 508 244" fill="none" stroke="#cbd5e1" strokeWidth="2" strokeLinejoin="round" />

              {/* Interactive 5 Target Zones (clickable right inside the goal during aiming!) */}
              {TARGET_ZONES.map((z) => {
                const clickable = phase === "aiming";
                const isTarget = ballTarget === z.id;
                return (
                  <g
                    key={z.id}
                    onClick={() => clickable && shoot(z.id)}
                    className={clickable ? "cursor-pointer" : ""}
                    style={{ opacity: clickable ? 1 : isTarget ? 0.95 : 0.18 }}
                  >
                    <circle
                      cx={z.x}
                      cy={z.y}
                      r={clickable ? 27 : 22}
                      fill={
                        isTarget && lastOutcome === "goal"
                          ? "rgba(34,197,94,0.45)"
                          : isTarget && lastOutcome === "saved"
                            ? "rgba(239,68,68,0.45)"
                            : "rgba(250,204,21,0.16)"
                      }
                      stroke={
                        isTarget && lastOutcome === "goal"
                          ? "#4ade80"
                          : isTarget && lastOutcome === "saved"
                            ? "#f87171"
                            : "#fde047"
                      }
                      strokeWidth={clickable ? 3 : 2}
                      strokeDasharray={clickable ? "6 4" : undefined}
                    />
                    <text
                      x={z.x}
                      y={z.y + 5}
                      textAnchor="middle"
                      fill="#fef08a"
                      fontSize="15"
                      fontWeight="900"
                      fontFamily="monospace"
                    >
                      [{z.key}]
                    </text>
                  </g>
                );
              })}

              {/* Animated Soccer Ball */}
              <g
                style={{
                  transform: `translate(${ballCoords.x}px, ${ballCoords.y}px) scale(${ballCoords.scale})`,
                  transition: "transform 340ms cubic-bezier(0.16, 1, 0.3, 1)",
                }}
              >
                <ellipse cx="0" cy="18" rx="14" ry="5" fill="rgba(0,0,0,0.4)" />
                <circle cx="0" cy="0" r="16" fill="#ffffff" stroke="#1e293b" strokeWidth="2.5" />
                <polygon points="0,-7 6,-2 4,5 -4,5 -6,-2" fill="#0f172a" />
                <line x1="0" y1="-7" x2="0" y2="-15" stroke="#0f172a" strokeWidth="1.8" />
                <line x1="6" y1="-2" x2="14" y2="-5" stroke="#0f172a" strokeWidth="1.8" />
                <line x1="-6" y1="-2" x2="-14" y2="-5" stroke="#0f172a" strokeWidth="1.8" />
                <line x1="4" y1="5" x2="10" y2="12" stroke="#0f172a" strokeWidth="1.8" />
                <line x1="-4" y1="5" x2="-10" y2="12" stroke="#0f172a" strokeWidth="1.8" />
              </g>

              {/* Dramatic Goal / Saved overlay stamp */}
              {lastOutcome && (
                <g>
                  <rect
                    x="185"
                    y="124"
                    width="230"
                    height="52"
                    rx="12"
                    fill={lastOutcome === "goal" ? "rgba(22,163,74,0.92)" : "rgba(220,38,38,0.92)"}
                    stroke="#ffffff"
                    strokeWidth="2.5"
                  />
                  <text
                    x="300"
                    y="158"
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize="26"
                    fontWeight="900"
                    fontFamily="monospace"
                  >
                    {lastOutcome === "goal" ? "GOAL! ⚽" : "SAVED! 🧤"}
                  </text>
                </g>
              )}
            </svg>
          </div>

          {/* Message bar */}
          <div className="bg-neutral-950 p-3 rounded-xl border border-neutral-800 text-center min-h-14 flex flex-col items-center justify-center gap-0.5">
            <p className={`font-mono text-xs md:text-sm font-bold tracking-wide ${
              message.includes("GOAL") || message.includes("CASHED") || message.includes("SWEEP") ? "text-green-400" :
              message.includes("SAVED") || message.includes("NOT ENOUGH") ? "text-red-400" :
              "text-white"
            }`}>
              {message}
            </p>
            {sub && <p className="text-neutral-400 text-[11px] font-mono">{sub}</p>}
          </div>
        </div>

        {/* Phase-specific Controls */}
        {phase === "betting" || phase === "result" ? (
          <>
            {/* Difficulty Selector */}
            <div className="flex flex-wrap items-center justify-center gap-2">
              {DIFFICULTY_LIST.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => { setDifficulty(d.id); playChipClick(); }}
                  className={`px-4 py-2 rounded-xl font-mono text-xs md:text-sm font-black border-2 transition-all active:scale-95 ${
                    difficulty === d.id
                      ? "bg-emerald-600 text-white border-emerald-300 shadow-lg"
                      : "bg-black/40 text-neutral-300 border-neutral-700 hover:border-neutral-500"
                  }`}
                >
                  {d.name} · {d.scorePct}% (Top {d.multipliers[MAX_SHOTS - 1]}×)
                </button>
              ))}
            </div>

            <BetSelector balance={user.balance} bet={bet} onChange={setBet} disabled={false} />

            <button
              onClick={startShootout}
              disabled={bet < MIN_BET || user.balance < bet}
              className="px-16 py-8 rounded-2xl text-3xl font-black tracking-wider bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-400 hover:to-green-500 text-neutral-950 border-b-8 border-emerald-900 active:border-b-2 transition-all active:scale-95 shadow-2xl disabled:opacity-50"
            >
              KICK OFF ({bet.toLocaleString()}) [SPACE]
            </button>
          </>
        ) : (
          <div className="flex flex-col items-center gap-4 w-full max-w-2xl">
            {/* Arcade target buttons [1–5] */}
            <div className="grid grid-cols-5 gap-2 w-full">
              {TARGET_ZONES.map((z) => (
                <button
                  key={z.id}
                  type="button"
                  disabled={phase !== "aiming"}
                  onClick={() => shoot(z.id)}
                  className="py-4 px-2 rounded-xl font-mono font-black text-xs md:text-sm bg-emerald-700 hover:bg-emerald-600 border-b-4 border-emerald-950 active:border-b-0 transition-all active:scale-95 disabled:opacity-40"
                >
                  <div>{z.label}</div>
                  <div className="text-[11px] text-yellow-300 mt-0.5">[{z.key}]</div>
                </button>
              ))}
            </div>

            {goals > 0 && (
              <button
                onClick={() => void cashOut()}
                disabled={phase !== "aiming"}
                className="px-12 py-6 rounded-2xl text-2xl font-black tracking-wider bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-neutral-950 border-b-8 border-amber-800 active:border-b-2 transition-all active:scale-95 shadow-2xl disabled:opacity-40"
              >
                CASH OUT {currentPayout.toLocaleString()} ({currentMult}×) [C]
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
