"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import BalanceBar from "@/components/BalanceBar";
import BetSelector from "@/components/BetSelector";
import WinEffect from "@/components/WinEffect";
import { loadSession, saveSession } from "@/lib/session";
import { playWin, playBigWin, playLose, playTick } from "@/lib/sounds";
import { UserProfile } from "@/types";

// Plinko — drop balls through a peg pyramid; each peg sends the ball left or
// right with 50/50 odds, so the landing bin follows a binomial distribution.
// Multiple balls can be in flight at once; each settles when it lands.
// Payout tables are tuned to ~98–99% RTP.

type Risk = "low" | "medium" | "high";
const ROW_OPTIONS = [8, 12, 16] as const;
type Rows = (typeof ROW_OPTIONS)[number];
const RISKS: Risk[] = ["low", "medium", "high"];

const TABLES: Record<Rows, Record<Risk, number[]>> = {
  8: {
    low:    [5.5, 2, 1.1, 1, 0.5, 1, 1.1, 2, 5.5],
    medium: [13, 3, 1.3, 0.7, 0.4, 0.7, 1.3, 3, 13],
    high:   [29, 4, 1.5, 0.3, 0.2, 0.3, 1.5, 4, 29],
  },
  12: {
    low:    [10, 3, 1.6, 1.4, 1.1, 1, 0.5, 1, 1.1, 1.4, 1.6, 3, 10],
    medium: [33, 11, 4, 2, 1.1, 0.6, 0.3, 0.6, 1.1, 2, 4, 11, 33],
    high:   [170, 24, 8.1, 2, 0.7, 0.2, 0.2, 0.2, 0.7, 2, 8.1, 24, 170],
  },
  16: {
    low:    [16, 9, 2, 1.4, 1.4, 1.2, 1.1, 1, 0.5, 1, 1.1, 1.2, 1.4, 1.4, 2, 9, 16],
    medium: [110, 41, 10, 5, 3, 1.5, 1, 0.5, 0.3, 0.5, 1, 1.5, 3, 5, 10, 41, 110],
    high:   [1000, 130, 26, 9, 4, 2, 0.2, 0.2, 0.2, 0.2, 0.2, 2, 4, 9, 26, 130, 1000],
  },
};

const MIN_BET = 1;
const MAX_BALLS = 10;        // concurrent balls
const SEG_MS = 120;          // time per peg row
const BIG_WIN_MULT = 10;

// Board geometry (SVG viewBox units)
const W = 600;
const TOP = 40;
const BOTTOM_PAD = 56;
const H = 560;

function geometry(rows: number) {
  const spacing = W / (rows + 2);
  const rowH = (H - TOP - BOTTOM_PAD) / rows;
  const pegY = (r: number) => TOP + r * rowH;
  const binY = pegY(rows) + 4;
  return { spacing, rowH, pegY, binY };
}

interface Ball {
  id: number;
  bet: number;
  rows: Rows;
  risk: Risk;
  path: number[];   // offsets (in half-spacings) after each deflection, length rows
  bin: number;
  start: number;
}

interface Landing { id: number; bin: number }

function binColor(mult: number): string {
  if (mult >= 100) return "#dc2626";
  if (mult >= 10)  return "#ea580c";
  if (mult >= 3)   return "#f59e0b";
  if (mult >= 1.5) return "#eab308";
  if (mult >= 1)   return "#84cc16";
  if (mult >= 0.5) return "#14b8a6";
  return "#3b82f6";
}

function fmtMult(m: number) {
  return m >= 100 ? `${m}` : m % 1 === 0 ? `${m}` : m.toFixed(1);
}

// Position of a ball at time `now` (SVG units)
function ballPos(b: Ball, now: number): { x: number; y: number; seg: number } {
  const { spacing, rowH, pegY, binY } = geometry(b.rows);
  const elapsed = Math.max(0, now - b.start);
  const totalSegs = b.rows + 1;
  const seg = Math.min(totalSegs - 1, Math.floor(elapsed / SEG_MS));
  const t = Math.min(1, (elapsed - seg * SEG_MS) / SEG_MS);

  // contact points: P0 = (0, row0); Pj = (path[j-1], row j) — row `rows` is the bin
  const off = (j: number) => (j === 0 ? 0 : b.path[j - 1]) * spacing / 2;
  const yAt = (j: number) => (j >= b.rows ? binY : pegY(j)) - 9;

  let x0: number, y0: number, x1: number, y1: number;
  if (seg === 0) {
    x0 = 0; y0 = TOP - rowH - 9; x1 = 0; y1 = yAt(0);
  } else {
    x0 = off(seg - 1); y0 = yAt(seg - 1);
    x1 = off(seg);     y1 = yAt(seg);
  }
  const hop = seg === 0 ? 0 : rowH * 0.45;
  const x = W / 2 + x0 + (x1 - x0) * t;
  const y = y0 + (y1 - y0) * t * t - hop * 4 * t * (1 - t) * (1 - t);
  return { x, y, seg };
}

export default function PlinkoPage() {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [bet, setBet] = useState(10);
  const [rows, setRows] = useState<Rows>(12);
  const [risk, setRisk] = useState<Risk>("medium");
  const [balls, setBalls] = useState<Ball[]>([]);
  const [landings, setLandings] = useState<Landing[]>([]);
  const [recent, setRecent] = useState<{ id: number; mult: number }[]>([]);
  const [now, setNow] = useState(0);
  const [message, setMessage] = useState("SET YOUR BET AND DROP A BALL!");
  const [sessionNet, setSessionNet] = useState(0);
  const [winEffect, setWinEffect] = useState({ show: false, big: false });

  const nextId = useRef(1);
  const lastSeg = useRef<Record<number, number>>({});
  // Serialize API calls: the balance update is read-modify-write on the server,
  // so concurrent requests from overlapping balls would clobber each other.
  const apiQueue = useRef<Promise<void>>(Promise.resolve());
  const userRef = useRef<UserProfile | null>(null);

  useEffect(() => {
    const session = loadSession();
    if (!session) { router.replace("/"); return; }
    setUser(session);
    userRef.current = session;
  }, [router]);

  const inFlight = balls.reduce((s, b) => s + b.bet, 0);
  const available = user ? user.balance - inFlight : 0;
  const multipliers = TABLES[rows][risk];

  const record = useCallback((delta: number) => {
    apiQueue.current = apiQueue.current.then(async () => {
      const u = userRef.current;
      if (!u) return;
      try {
        const res = await fetch("/api/game-session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: u.id,
            game: "plinko",
            result: delta > 0 ? "win" : delta < 0 ? "lose" : "push",
            amount: delta,
          }),
        });
        if (res.ok) {
          const { user: updated } = await res.json();
          userRef.current = updated;
          saveSession(updated);
          setUser(updated);
        }
      } catch { /* network error — balance stays as last confirmed */ }
    });
  }, []);

  const land = useCallback((b: Ball) => {
    const mult = TABLES[b.rows][b.risk][b.bin];
    const delta = Math.floor(b.bet * mult) - b.bet;
    setLandings(l => [...l, { id: b.id, bin: b.bin }]);
    setTimeout(() => setLandings(l => l.filter(x => x.id !== b.id)), 350);
    setRecent(r => [{ id: b.id, mult }, ...r].slice(0, 8));
    setSessionNet(n => n + delta);

    if (mult >= BIG_WIN_MULT) {
      playBigWin(); setWinEffect({ show: true, big: true });
      setMessage(`🔥 ${fmtMult(mult)}× — +${delta.toLocaleString()} CREDITS!`);
    } else if (delta > 0) {
      playWin(); setWinEffect({ show: true, big: false });
      setMessage(`${fmtMult(mult)}× — +${delta.toLocaleString()} CREDITS`);
    } else if (delta < 0) {
      playLose();
      setMessage(`${fmtMult(mult)}× — -${Math.abs(delta).toLocaleString()} CREDITS`);
    } else {
      setMessage(`${fmtMult(mult)}× — BREAK EVEN`);
    }
    record(delta);
  }, [record]);

  // Animation loop — runs only while balls are in flight
  useEffect(() => {
    if (balls.length === 0) return;
    let raf = 0;
    const tick = () => {
      const t = performance.now();
      setNow(t);
      const done: Ball[] = [];
      for (const b of balls) {
        const { seg } = ballPos(b, t);
        if (seg > 0 && seg !== lastSeg.current[b.id]) {
          lastSeg.current[b.id] = seg;
          if (balls.length <= 3) playTick();
        }
        if (t - b.start >= (b.rows + 1) * SEG_MS) done.push(b);
      }
      if (done.length) {
        done.forEach(land);
        done.forEach(b => delete lastSeg.current[b.id]);
        setBalls(prev => prev.filter(p => !done.some(d => d.id === p.id)));
        return; // effect re-runs with the new ball list
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [balls, land]);

  const drop = useCallback(() => {
    if (!user) return;
    if (bet < MIN_BET) { setMessage(`MINIMUM BET IS ${MIN_BET}!`); return; }
    if (available < bet) { setMessage("NOT ENOUGH CREDITS!"); return; }
    if (balls.length >= MAX_BALLS) { setMessage(`MAX ${MAX_BALLS} BALLS AT ONCE!`); return; }

    const path: number[] = [];
    let pos = 0;
    for (let i = 0; i < rows; i++) {
      pos += Math.random() < 0.5 ? -1 : 1;
      path.push(pos);
    }
    const bin = (pos + rows) / 2;
    const id = nextId.current++;
    setBalls(prev => [...prev, { id, bet, rows, risk, path, bin, start: performance.now() }]);
    setMessage("DROPPING...");
  }, [user, bet, available, balls.length, rows, risk]);

  const cycleRows = useCallback(() => {
    if (balls.length) return;
    setRows(r => ROW_OPTIONS[(ROW_OPTIONS.indexOf(r) + 1) % ROW_OPTIONS.length]);
  }, [balls.length]);

  const cycleRisk = useCallback(() => {
    if (balls.length) return;
    setRisk(r => RISKS[(RISKS.indexOf(r) + 1) % RISKS.length]);
  }, [balls.length]);

  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.key === "Escape") { router.push("/lobby"); return; }
      if (e.code === "Space") { e.preventDefault(); drop(); }
      if (e.key.toLowerCase() === "r") cycleRisk();
      if (e.key.toLowerCase() === "n") cycleRows();
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [drop, cycleRisk, cycleRows, router]);

  if (!user) return null;

  const { spacing, pegY, binY } = geometry(rows);
  const pegR = rows >= 16 ? 4 : rows >= 12 ? 5 : 6;
  const ballR = rows >= 16 ? 8 : rows >= 12 ? 9 : 11;
  const binW = spacing - 4;
  const activeBins = new Set(landings.map(l => l.bin));
  const locked = balls.length > 0;

  return (
    <div className="flex flex-col min-h-screen bg-pink-950 text-white">
      <BalanceBar user={user} onLogout={() => router.replace("/")} />
      <WinEffect
        show={winEffect.show}
        game="plinko"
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

        <div className="w-full bg-black rounded-3xl p-3 md:p-4 border-8 border-pink-600 shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between mb-2 pb-2 border-b border-neutral-800">
            <span className="text-lg font-black tracking-widest text-pink-400">PLINKO</span>
            <span className="text-xs font-mono text-neutral-400">
              SESSION{" "}
              <span className={sessionNet > 0 ? "text-green-400" : sessionNet < 0 ? "text-red-400" : "text-neutral-300"}>
                {sessionNet > 0 ? "+" : ""}{sessionNet.toLocaleString()}
              </span>
              {inFlight > 0 && <span className="ml-2 text-yellow-400">· {inFlight.toLocaleString()} in play</span>}
            </span>
          </div>

          <div className="relative">
            {/* Recent results */}
            <div className="absolute right-0 top-0 flex flex-col gap-1 z-10">
              {recent.map(r => (
                <span
                  key={r.id}
                  className="px-1.5 py-0.5 rounded text-[10px] font-black font-mono text-black text-center min-w-10"
                  style={{ background: binColor(r.mult) }}
                >
                  {fmtMult(r.mult)}×
                </span>
              ))}
            </div>

            <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto select-none">
              <defs>
                <radialGradient id="ballGrad" cx="35%" cy="35%" r="65%">
                  <stop offset="0%" stopColor="#fff" />
                  <stop offset="45%" stopColor="#f472b6" />
                  <stop offset="100%" stopColor="#9d174d" />
                </radialGradient>
              </defs>

              {/* Pegs */}
              {Array.from({ length: rows }, (_, r) =>
                Array.from({ length: r + 3 }, (_, i) => {
                  const x = W / 2 + (i - (r + 2) / 2) * spacing;
                  return <circle key={`${r}-${i}`} cx={x} cy={pegY(r)} r={pegR} fill="#e5e7eb" opacity={0.85} />;
                })
              )}

              {/* Bins */}
              {multipliers.map((m, b) => {
                const x = W / 2 + (b - rows / 2) * spacing;
                const hit = activeBins.has(b);
                return (
                  <g key={b} transform={`translate(${x}, ${binY + (hit ? 6 : 0)})`} style={{ transition: "transform 120ms" }}>
                    <rect
                      x={-binW / 2} y={0} width={binW} height={30} rx={5}
                      fill={binColor(m)}
                      stroke={hit ? "#fff" : "none"} strokeWidth={2}
                    />
                    <text
                      x={0} y={20} textAnchor="middle"
                      fontSize={rows >= 16 ? 10 : rows >= 12 ? 12 : 15}
                      fontWeight={900} fill="#000"
                    >
                      {fmtMult(m)}×
                    </text>
                  </g>
                );
              })}

              {/* Balls */}
              {balls.map(b => {
                const { x, y } = ballPos(b, now || b.start);
                return <circle key={b.id} cx={x} cy={y} r={ballR} fill="url(#ballGrad)" stroke="#fdf2f8" strokeWidth={1.5} />;
              })}
            </svg>
          </div>

          {/* Message bar */}
          <div className="mt-2 bg-neutral-950 p-2.5 rounded-lg border border-neutral-800 text-center min-h-10 flex items-center justify-center">
            <p className={`font-mono text-xs font-bold tracking-wide ${
              message.includes("+") ? "text-green-400" :
              message.includes(" -") || message.includes("NOT") || message.includes("MAX") ? "text-red-400" :
              message.includes("DROPPING") ? "text-yellow-400" : "text-white"
            }`}>{message}</p>
          </div>
        </div>

        {/* Rows / risk */}
        <div className="w-full grid grid-cols-2 gap-3">
          <div className="bg-black/40 rounded-xl border border-pink-900 p-3">
            <p className="text-center text-xs text-pink-400 font-mono mb-2 uppercase tracking-wider">Rows [N]</p>
            <div className="flex gap-1.5">
              {ROW_OPTIONS.map(n => (
                <button
                  key={n}
                  onClick={() => !locked && setRows(n)}
                  disabled={locked}
                  className={`flex-1 py-2 rounded-lg font-black text-sm border-2 transition-all disabled:cursor-not-allowed
                    ${rows === n ? "bg-pink-600 border-pink-300 text-white" : "bg-neutral-800 border-neutral-700 text-neutral-400 hover:border-neutral-500 disabled:opacity-40"}`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div className="bg-black/40 rounded-xl border border-pink-900 p-3">
            <p className="text-center text-xs text-pink-400 font-mono mb-2 uppercase tracking-wider">Risk [R]</p>
            <div className="flex gap-1.5">
              {RISKS.map(r => (
                <button
                  key={r}
                  onClick={() => !locked && setRisk(r)}
                  disabled={locked}
                  className={`flex-1 py-2 rounded-lg font-black text-xs uppercase border-2 transition-all disabled:cursor-not-allowed
                    ${risk === r ? "bg-pink-600 border-pink-300 text-white" : "bg-neutral-800 border-neutral-700 text-neutral-400 hover:border-neutral-500 disabled:opacity-40"}`}
                >
                  {r === "medium" ? "MED" : r}
                </button>
              ))}
            </div>
          </div>
        </div>
        <p className="text-[11px] text-neutral-500 font-mono -mt-2">
          {locked ? "Rows and risk unlock when all balls land" : `Max payout ${multipliers[0]}×`}
        </p>

        <BetSelector balance={Math.max(0, available)} bet={bet} onChange={setBet} disabled={false} />

        <button
          onClick={drop}
          disabled={bet < MIN_BET || available < bet || balls.length >= MAX_BALLS}
          className="px-16 py-8 rounded-2xl text-3xl font-black tracking-wider bg-gradient-to-r from-pink-500 to-pink-600 hover:from-pink-400 hover:to-pink-500 border-b-8 border-pink-900 active:border-b-2 transition-all active:scale-95 shadow-2xl disabled:opacity-50"
        >
          DROP [SPACE]
        </button>
      </div>
    </div>
  );
}
