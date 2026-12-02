"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import BalanceBar from "@/components/BalanceBar";
import BetSelector from "@/components/BetSelector";
import WinEffect from "@/components/WinEffect";
import { loadSession, saveSession } from "@/lib/session";
import { playWin, playBigWin, playLose, playTick } from "@/lib/sounds";
import { UserProfile } from "@/types";

// Crash — a multiplier climbs from 1.00× until it crashes at a random point.
// Cash out before the crash to win bet × multiplier.
// Crash point distribution: P(crash ≥ x) = 0.99 / x  (≈1% house edge,
// with ~1% of rounds busting instantly at 1.00×).

type Phase = "betting" | "running" | "result";

const MIN_BET = 1;
const GROWTH = 0.1;            // multiplier = e^(GROWTH · seconds) → 2× ≈ 6.9s, 10× ≈ 23s
const MAX_CRASH = 10000;
const AUTO_PRESETS = [0, 1.5, 2, 3, 5, 10, 25]; // 0 = off
const BIG_WIN_MULT = 5;

function genCrashPoint(): number {
  const u = Math.random();
  const raw = 0.99 / (1 - u);
  return Math.min(MAX_CRASH, Math.max(1, Math.floor(raw * 100) / 100));
}

const multAt = (ms: number) => Math.floor(Math.exp(GROWTH * ms / 1000) * 100) / 100;
const msFor = (mult: number) => (Math.log(mult) / GROWTH) * 1000;

function histColor(m: number) {
  if (m >= 10) return "bg-yellow-500 text-black";
  if (m >= 2)  return "bg-green-600 text-white";
  return "bg-red-700 text-white";
}

export default function CrashPage() {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [bet, setBet] = useState(10);
  const [autoCash, setAutoCash] = useState(2);
  const [phase, setPhase] = useState<Phase>("betting");
  const [mult, setMult] = useState(1);
  const [elapsed, setElapsed] = useState(0);
  const [crashedAt, setCrashedAt] = useState<number | null>(null);
  const [cashedAt, setCashedAt] = useState<number | null>(null);
  const [history, setHistory] = useState<number[]>([]);
  const [message, setMessage] = useState("SET YOUR BET — CASH OUT BEFORE IT CRASHES!");
  const [winEffect, setWinEffect] = useState({ show: false, big: false });

  // Round state that the animation loop reads without re-subscribing
  const round = useRef<{ crash: number; start: number; bet: number; auto: number; cashed: boolean } | null>(null);
  const lastWhole = useRef(1);

  useEffect(() => {
    const session = loadSession();
    if (!session) { router.replace("/"); return; }
    setUser(session);
  }, [router]);

  const record = useCallback(async (delta: number, result: string) => {
    if (!user) return;
    const res = await fetch("/api/game-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: user.id, game: "crash", result, amount: delta }),
    });
    if (res.ok) {
      const { user: updated } = await res.json();
      saveSession(updated);
      setUser(updated);
    }
  }, [user]);

  const cashOut = useCallback((at: number) => {
    const r = round.current;
    if (!r || r.cashed) return;
    r.cashed = true;
    const delta = Math.floor(r.bet * at) - r.bet;
    setCashedAt(at);
    setMessage(`CASHED OUT AT ${at.toFixed(2)}× — +${delta.toLocaleString()} CREDITS!`);
    if (at >= BIG_WIN_MULT) { playBigWin(); setWinEffect({ show: true, big: true }); }
    else                    { playWin();    setWinEffect({ show: true, big: false }); }
    record(delta, "win");
  }, [record]);

  const start = useCallback(() => {
    if (!user) return;
    if (bet < MIN_BET) { setMessage(`MINIMUM BET IS ${MIN_BET}!`); return; }
    if (user.balance < bet) { setMessage("NOT ENOUGH CREDITS!"); return; }

    round.current = { crash: genCrashPoint(), start: performance.now(), bet, auto: autoCash, cashed: false };
    lastWhole.current = 1;
    setMult(1);
    setElapsed(0);
    setCrashedAt(null);
    setCashedAt(null);
    setPhase("running");
    setMessage("🚀 CLIMBING... CASH OUT [SPACE]");
  }, [user, bet, autoCash]);

  // Animation loop
  useEffect(() => {
    if (phase !== "running") return;
    let raf = 0;
    const tick = () => {
      const r = round.current;
      if (!r) return;
      const ms = performance.now() - r.start;
      const m = multAt(ms);

      // Auto cash-out fires at exactly the target, if the round survives that long
      if (!r.cashed && r.auto > 0 && r.crash >= r.auto && m >= r.auto) cashOut(r.auto);

      if (m >= r.crash) {
        setMult(r.crash);
        setElapsed(msFor(r.crash));
        setCrashedAt(r.crash);
        setHistory(h => [r.crash, ...h].slice(0, 14));
        setPhase("result");
        if (!r.cashed) {
          r.cashed = true;
          playLose();
          setMessage(`💥 CRASHED AT ${r.crash.toFixed(2)}× — -${r.bet.toLocaleString()} CREDITS`);
          record(-r.bet, "lose");
        }
        return;
      }

      setMult(m);
      setElapsed(ms);
      if (Math.floor(m) > lastWhole.current) { lastWhole.current = Math.floor(m); playTick(); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase, cashOut, record]);

  const reset = useCallback(() => {
    round.current = null;
    setMult(1);
    setElapsed(0);
    setCrashedAt(null);
    setCashedAt(null);
    setPhase("betting");
    setMessage("SET YOUR BET — CASH OUT BEFORE IT CRASHES!");
  }, []);

  const cycleAuto = useCallback(() => {
    setAutoCash(a => AUTO_PRESETS[(AUTO_PRESETS.indexOf(a) + 1) % AUTO_PRESETS.length]);
  }, []);

  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.key === "Escape") { router.push("/lobby"); return; }
      if (e.code === "Space") {
        e.preventDefault();
        if (phase === "betting") start();
        else if (phase === "running") cashOut(mult);
        else reset();
      }
      if (phase === "betting" && e.key.toLowerCase() === "a") cycleAuto();
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [phase, start, cashOut, mult, reset, cycleAuto, router]);

  if (!user) return null;

  // ── Graph geometry ──
  const GW = 600, GH = 320, PAD_L = 44, PAD_B = 28, PAD_T = 16, PAD_R = 16;
  const plotW = GW - PAD_L - PAD_R, plotH = GH - PAD_T - PAD_B;
  const tMax = Math.max(8000, elapsed * 1.15);
  const mMax = Math.max(2, mult * 1.25);
  const sx = (ms: number) => PAD_L + (ms / tMax) * plotW;
  const sy = (m: number) => PAD_T + plotH - ((m - 1) / (mMax - 1)) * plotH;

  const pts: string[] = [];
  const steps = 60;
  for (let i = 0; i <= steps; i++) {
    const ms = (elapsed * i) / steps;
    pts.push(`${sx(ms).toFixed(1)},${sy(Math.min(mult, Math.exp(GROWTH * ms / 1000))).toFixed(1)}`);
  }
  const tipX = sx(elapsed), tipY = sy(mult);
  const areaPath = `M${sx(0)},${sy(1)} L${pts.join(" L")} L${tipX},${sy(1)} Z`;

  // Nice y-axis ticks
  const rawStep = (mMax - 1) / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const step = [1, 2, 5, 10].map(k => k * mag).find(s => s >= rawStep) ?? rawStep;
  const yTicks: number[] = [];
  for (let v = 1; v <= mMax + 1e-9; v += step) yTicks.push(Math.round(v * 100) / 100);

  const crashed = crashedAt !== null;
  const lineColor = crashed ? "#ef4444" : cashedAt ? "#22c55e" : "#e2e8f0";
  const multColor = crashed ? "text-red-500" : cashedAt ? "text-green-400" : "text-white";
  const potential = Math.floor(bet * mult);

  return (
    <div className="flex flex-col min-h-screen bg-slate-950 text-white">
      <BalanceBar user={user} onLogout={() => router.replace("/")} />
      <WinEffect
        show={winEffect.show}
        game="crash"
        big={winEffect.big}
        onDone={() => setWinEffect({ show: false, big: false })}
      />

      <div className="flex flex-col items-center gap-4 p-4 pt-24 pb-8 w-full max-w-2xl mx-auto">
        <button
          onClick={() => router.push("/lobby")}
          className="self-start px-4 py-2 bg-black/40 hover:bg-black/60 border border-neutral-700 rounded-lg text-sm font-mono"
        >
          ← [ESC] LOBBY
        </button>

        <div className="w-full bg-black rounded-3xl p-3 md:p-4 border-8 border-slate-600 shadow-2xl">
          {/* Header + history */}
          <div className="flex items-center justify-between gap-3 mb-2 pb-2 border-b border-neutral-800">
            <span className="text-lg font-black tracking-widest text-slate-300 shrink-0">CRASH</span>
            <div className="flex gap-1 overflow-hidden justify-end">
              {history.map((h, i) => (
                <span key={i} className={`px-1.5 py-0.5 rounded text-[10px] font-black font-mono shrink-0 ${histColor(h)} ${i === 0 ? "" : "opacity-75"}`}>
                  {h.toFixed(2)}×
                </span>
              ))}
            </div>
          </div>

          {/* Graph */}
          <div className={`relative rounded-xl overflow-hidden bg-gradient-to-b from-slate-900 to-black ${crashed ? "animate-pulse" : ""}`}>
            <svg viewBox={`0 0 ${GW} ${GH}`} className="w-full h-auto">
              <defs>
                <linearGradient id="crashArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={lineColor} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={lineColor} stopOpacity={0} />
                </linearGradient>
              </defs>

              {/* Grid + axis labels */}
              {yTicks.map(v => (
                <g key={v}>
                  <line x1={PAD_L} x2={GW - PAD_R} y1={sy(v)} y2={sy(v)} stroke="#334155" strokeDasharray="3 5" />
                  <text x={PAD_L - 6} y={sy(v) + 4} textAnchor="end" fontSize={11} fill="#94a3b8" fontFamily="monospace">
                    {v.toFixed(v < 10 ? 1 : 0)}×
                  </text>
                </g>
              ))}
              {Array.from({ length: Math.floor(tMax / 5000) + 1 }, (_, i) => i * 5).map(s => (
                <text key={s} x={sx(s * 1000)} y={GH - 8} textAnchor="middle" fontSize={11} fill="#64748b" fontFamily="monospace">
                  {s}s
                </text>
              ))}

              {/* Auto cash-out line */}
              {autoCash > 0 && autoCash <= mMax && (
                <g>
                  <line x1={PAD_L} x2={GW - PAD_R} y1={sy(autoCash)} y2={sy(autoCash)} stroke="#22c55e" strokeOpacity={0.6} strokeDasharray="8 4" />
                  <text x={GW - PAD_R - 4} y={sy(autoCash) - 5} textAnchor="end" fontSize={11} fill="#4ade80" fontFamily="monospace">
                    AUTO {autoCash}×
                  </text>
                </g>
              )}

              {/* Curve */}
              {phase !== "betting" && (
                <>
                  <path d={areaPath} fill="url(#crashArea)" />
                  <polyline points={pts.join(" ")} fill="none" stroke={lineColor} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round" />
                  {cashedAt && cashedAt <= mMax && (
                    <g>
                      <circle cx={sx(msFor(cashedAt))} cy={sy(cashedAt)} r={7} fill="#22c55e" stroke="#fff" strokeWidth={2} />
                      <text x={sx(msFor(cashedAt))} y={sy(cashedAt) - 12} textAnchor="middle" fontSize={12} fontWeight={900} fill="#4ade80">
                        {cashedAt.toFixed(2)}×
                      </text>
                    </g>
                  )}
                  <text x={tipX} y={tipY} fontSize={crashed ? 34 : 28} textAnchor="middle" dominantBaseline="middle">
                    {crashed ? "💥" : "🚀"}
                  </text>
                </>
              )}
            </svg>

            {/* Big multiplier readout */}
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <div className={`text-6xl md:text-7xl font-black font-mono drop-shadow-[0_4px_12px_rgba(0,0,0,0.9)] ${multColor}`}>
                {mult.toFixed(2)}×
              </div>
              {crashed && <div className="mt-1 text-lg font-black tracking-widest text-red-500">CRASHED!</div>}
              {phase === "betting" && <div className="mt-1 text-sm font-mono text-slate-400">READY FOR LAUNCH</div>}
            </div>
          </div>

          {/* Message bar */}
          <div className="mt-3 bg-neutral-950 p-2.5 rounded-lg border border-neutral-800 text-center min-h-10 flex items-center justify-center">
            <p className={`font-mono text-xs font-bold tracking-wide ${
              message.includes("CASHED OUT") ? "text-green-400" :
              message.includes("CRASHED") || message.includes("NOT") ? "text-red-400" :
              message.includes("CLIMBING") ? "text-yellow-400" : "text-white"
            }`}>{message}</p>
          </div>
        </div>

        {/* Betting controls */}
        {phase === "betting" && (
          <div className="w-full flex flex-col items-center gap-4">
            <div className="w-full bg-black/40 rounded-xl border border-slate-700 p-3">
              <p className="text-center text-xs text-slate-300 font-mono mb-2 uppercase tracking-wider">
                Auto Cash-Out [A]
              </p>
              <div className="flex gap-1.5 flex-wrap justify-center">
                {AUTO_PRESETS.map(a => (
                  <button
                    key={a}
                    onClick={() => setAutoCash(a)}
                    className={`px-3 py-2 rounded-lg text-sm font-black font-mono border-2 transition-all
                      ${autoCash === a
                        ? "bg-slate-500 border-slate-200 text-white scale-105"
                        : "bg-neutral-800 border-neutral-700 text-neutral-400 hover:border-neutral-500"}`}
                  >
                    {a === 0 ? "OFF" : `${a}×`}
                  </button>
                ))}
              </div>
              <p className="text-center text-[11px] text-neutral-500 font-mono mt-2">
                {autoCash > 0
                  ? `Cashes out automatically at ${autoCash}× (+${(Math.floor(bet * autoCash) - bet).toLocaleString()}) · ${(99 / autoCash).toFixed(1)}% chance`
                  : "Manual only — press SPACE to cash out"}
              </p>
            </div>

            <BetSelector balance={user.balance} bet={bet} onChange={setBet} disabled={false} />
            <button
              onClick={start}
              disabled={bet < MIN_BET || user.balance < bet}
              className="px-16 py-8 rounded-2xl text-3xl font-black tracking-wider bg-gradient-to-r from-slate-500 to-slate-600 hover:from-slate-400 hover:to-slate-500 border-b-8 border-slate-900 active:border-b-2 transition-all active:scale-95 shadow-2xl disabled:opacity-50"
            >
              LAUNCH [SPACE]
            </button>
          </div>
        )}

        {phase === "running" && (
          <button
            onClick={() => cashOut(mult)}
            disabled={cashedAt !== null}
            className="w-full px-8 py-8 rounded-2xl text-3xl font-black tracking-wider bg-gradient-to-r from-yellow-500 to-orange-500 hover:from-yellow-400 hover:to-orange-400 border-b-8 border-orange-900 active:border-b-2 transition-all active:scale-95 shadow-2xl disabled:from-green-700 disabled:to-green-800 disabled:border-green-950"
          >
            {cashedAt !== null
              ? `CASHED OUT ${cashedAt.toFixed(2)}× ✓`
              : `CASH OUT · ${potential.toLocaleString()} [SPACE]`}
          </button>
        )}

        {phase === "result" && (
          <button
            onClick={reset}
            className="px-16 py-8 rounded-2xl text-3xl font-black tracking-wider bg-gradient-to-r from-slate-500 to-slate-600 hover:from-slate-400 hover:to-slate-500 border-b-8 border-slate-900 active:border-b-2 transition-all active:scale-95 shadow-2xl"
          >
            PLAY AGAIN [SPACE]
          </button>
        )}
      </div>
    </div>
  );
}
