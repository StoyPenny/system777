"use client";
import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import BalanceBar from "@/components/BalanceBar";
import WinEffect from "@/components/WinEffect";
import { loadSession, saveSession } from "@/lib/session";
import { playWin, playBigWin, playLose, playTick, playChipClick } from "@/lib/sounds";
import { UserProfile } from "@/types";

// Craps uses a per-bet board (like Crown & Anchor) — no BetSelector.
// Keys 1-5 select chip denomination; click a bet area to add the active chip,
// right-click (or the − button) to remove one.
//
// Flow: COME-OUT roll → (point set) → POINT rolls until the point or a 7.
// Line bets (Pass / Don't Pass) are locked while a point is on.
// Pass Odds can only be placed while a point is on (true odds, max 3× Pass).
// One-roll props (Field, Any Craps, Any 7, Yo) resolve every roll.
// Winning bets stay on the table; losing bets are swept.

type BetKey = "pass" | "dontpass" | "odds" | "field" | "anycraps" | "any7" | "yo";
type Bets = Record<BetKey, number>;
type Phase = "comeout" | "point";

const CHIPS = [1, 5, 10, 25, 50];
const POINT_NUMBERS = [4, 5, 6, 8, 9, 10];
const MAX_ODDS = 3; // × Pass Line bet

const EMPTY_BETS = (): Bets => ({ pass: 0, dontpass: 0, odds: 0, field: 0, anycraps: 0, any7: 0, yo: 0 });

const BET_INFO: Record<BetKey, { name: string; pays: string }> = {
  pass:     { name: "PASS LINE",  pays: "1:1" },
  dontpass: { name: "DON'T PASS", pays: "1:1 · 12 pushes" },
  odds:     { name: "PASS ODDS",  pays: "true odds" },
  field:    { name: "FIELD",      pays: "2·3·4·9·10·11·12 — 2 & 12 pay 2:1" },
  anycraps: { name: "ANY CRAPS",  pays: "2·3·12 — 7:1" },
  any7:     { name: "ANY 7",      pays: "4:1" },
  yo:       { name: "YO 11",      pays: "15:1" },
};

// Pass Odds true-odds payout (profit per 1 unit wagered)
function oddsPayout(point: number, amount: number): number {
  if (point === 4 || point === 10) return amount * 2;
  if (point === 5 || point === 9)  return Math.floor(amount * 3 / 2);
  return Math.floor(amount * 6 / 5); // 6 or 8
}

const rollDie = () => 1 + Math.floor(Math.random() * 6);

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

function Die({ value, tumbling }: { value: number; tumbling: boolean }) {
  return (
    <div
      className={`w-20 h-20 md:w-24 md:h-24 rounded-2xl bg-gradient-to-br from-red-500 to-red-700 border-4 border-red-300 shadow-2xl grid grid-cols-3 grid-rows-3 p-2.5 gap-0.5 transition-transform ${tumbling ? "rotate-12 scale-95" : ""}`}
    >
      {Array.from({ length: 9 }, (_, i) => (
        <div key={i} className="flex items-center justify-center">
          {value > 0 && PIPS[value].includes(i) && (
            <div className="w-3.5 h-3.5 md:w-4 md:h-4 rounded-full bg-white shadow-inner" />
          )}
        </div>
      ))}
    </div>
  );
}

interface Settlement {
  delta: number;           // net change for this roll
  next: Bets;              // bets left on the table
  results: Partial<Record<BetKey, number>>; // per-bet net for display
  nextPhase: Phase;
  nextPoint: number | null;
  headline: string;
  big: boolean;
}

function settle(bets: Bets, phase: Phase, point: number | null, d1: number, d2: number): Settlement {
  const total = d1 + d2;
  const next = { ...bets };
  const results: Partial<Record<BetKey, number>> = {};
  let big = false;

  const win  = (k: BetKey, profit: number) => { if (bets[k] > 0) results[k] = profit; };
  const lose = (k: BetKey) => { if (bets[k] > 0) { results[k] = -bets[k]; next[k] = 0; } };
  const push = (k: BetKey) => { if (bets[k] > 0) results[k] = 0; };

  // ── One-roll bets ──
  if ([2, 3, 4, 9, 10, 11, 12].includes(total)) {
    win("field", total === 2 || total === 12 ? bets.field * 2 : bets.field);
  } else lose("field");

  if (total === 2 || total === 3 || total === 12) { win("anycraps", bets.anycraps * 7); if (bets.anycraps) big = true; }
  else lose("anycraps");

  if (total === 7) win("any7", bets.any7 * 4); else lose("any7");

  if (total === 11) { win("yo", bets.yo * 15); if (bets.yo) big = true; }
  else lose("yo");

  // ── Line bets ──
  let nextPhase: Phase = phase;
  let nextPoint = point;
  let headline: string;

  if (phase === "comeout") {
    if (total === 7 || total === 11) {
      win("pass", bets.pass); lose("dontpass");
      headline = `${total} — NATURAL! PASS WINS`;
    } else if (total === 2 || total === 3 || total === 12) {
      lose("pass");
      if (total === 12) push("dontpass"); else win("dontpass", bets.dontpass);
      headline = `${total} — CRAPS!${total === 12 ? " DON'T PASS PUSHES" : ""}`;
    } else {
      nextPhase = "point";
      nextPoint = total;
      headline = `POINT IS ${total}`;
    }
  } else {
    if (total === point) {
      win("pass", bets.pass);
      if (bets.odds > 0) results.odds = oddsPayout(total, bets.odds);
      next.odds = 0; // odds come down after the point resolves
      lose("dontpass");
      nextPhase = "comeout"; nextPoint = null;
      headline = `${total} — POINT HIT! PASS WINS`;
      if (bets.odds > 0) big = true;
    } else if (total === 7) {
      lose("pass"); lose("odds");
      win("dontpass", bets.dontpass);
      nextPhase = "comeout"; nextPoint = null;
      headline = "SEVEN OUT!";
    } else {
      headline = `${total} — POINT IS STILL ${point}`;
    }
  }

  const delta = Object.values(results).reduce((s, v) => s + (v ?? 0), 0);
  return { delta, next, results, nextPhase, nextPoint, headline, big };
}

export default function CrapsPage() {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [bets, setBets] = useState<Bets>(EMPTY_BETS());
  const [chip, setChip] = useState(10);
  const [phase, setPhase] = useState<Phase>("comeout");
  const [point, setPoint] = useState<number | null>(null);
  const [dice, setDice] = useState<[number, number]>([0, 0]);
  const [rolling, setRolling] = useState(false);
  const [results, setResults] = useState<Partial<Record<BetKey, number>>>({});
  const [history, setHistory] = useState<number[]>([]);
  const [message, setMessage] = useState("COME-OUT ROLL — PLACE YOUR BETS!");
  const [winEffect, setWinEffect] = useState({ show: false, big: false });

  useEffect(() => {
    const session = loadSession();
    if (!session) { router.replace("/"); return; }
    setUser(session);
  }, [router]);

  const totalBet = Object.values(bets).reduce((s, b) => s + b, 0);

  const isLocked = useCallback((k: BetKey) => {
    if (rolling) return true;
    if (phase === "point" && (k === "pass" || k === "dontpass")) return true;
    if (k === "odds" && (phase !== "point" || bets.pass === 0)) return true;
    return false;
  }, [rolling, phase, bets.pass]);

  const addBet = useCallback((k: BetKey) => {
    if (!user || isLocked(k)) return;
    let add = chip;
    if (k === "odds") add = Math.min(chip, bets.pass * MAX_ODDS - bets.odds);
    if (add <= 0) { setMessage(`MAX ODDS IS ${MAX_ODDS}× YOUR PASS LINE BET`); return; }
    if (totalBet + add > user.balance) { setMessage("NOT ENOUGH CREDITS!"); return; }
    playChipClick();
    setResults({});
    setBets(prev => ({ ...prev, [k]: prev[k] + add }));
  }, [user, isLocked, chip, bets.pass, bets.odds, totalBet]);

  const removeBet = useCallback((k: BetKey) => {
    if (isLocked(k) || bets[k] === 0) return;
    playChipClick();
    setResults({});
    setBets(prev => {
      const next = { ...prev, [k]: Math.max(0, prev[k] - chip) };
      // Keep odds within the max if the pass bet shrinks (come-out only, odds are 0 then anyway)
      next.odds = Math.min(next.odds, next.pass * MAX_ODDS);
      return next;
    });
  }, [isLocked, bets, chip]);

  const clearBets = useCallback(() => {
    if (rolling) return;
    setResults({});
    setBets(prev => phase === "point"
      ? { ...EMPTY_BETS(), pass: prev.pass, dontpass: prev.dontpass } // line bets stay on during a point
      : EMPTY_BETS());
  }, [rolling, phase]);

  const roll = useCallback(async () => {
    if (!user || rolling) return;
    if (totalBet === 0) { setMessage("CLICK A BET AREA TO PLACE A CHIP!"); return; }
    if (totalBet > user.balance) { setMessage("NOT ENOUGH CREDITS — REDUCE YOUR BETS!"); return; }

    setRolling(true);
    setResults({});
    setMessage("ROLLING...");

    for (let i = 0; i < 12; i++) {
      await new Promise<void>(r => setTimeout(r, 60));
      setDice([rollDie(), rollDie()]);
      if (i % 3 === 0) playTick();
    }
    const d1 = rollDie(), d2 = rollDie();
    setDice([d1, d2]);
    setHistory(h => [d1 + d2, ...h].slice(0, 12));

    const s = settle(bets, phase, point, d1, d2);
    setBets(s.next);
    setResults(s.results);
    setPhase(s.nextPhase);
    setPoint(s.nextPoint);

    const resolved = Object.keys(s.results).length > 0;
    const tail =
      s.delta > 0 ? ` · +${s.delta.toLocaleString()}` :
      s.delta < 0 ? ` · -${Math.abs(s.delta).toLocaleString()}` :
      resolved ? " · PUSH" : "";
    setMessage(s.headline + tail);
    setRolling(false);

    if (s.delta > 0) {
      const big = s.big || s.delta >= 5 * Math.max(1, totalBet);
      if (big) { playBigWin(); setWinEffect({ show: true, big: true }); }
      else     { playWin();    setWinEffect({ show: true, big: false }); }
    } else if (s.delta < 0) {
      playLose();
    }

    if (!resolved) return; // nothing settled this roll — no session to record

    const res = await fetch("/api/game-session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: user.id,
        game: "craps",
        result: s.delta > 0 ? "win" : s.delta < 0 ? "lose" : "push",
        amount: s.delta,
      }),
    });
    if (res.ok) {
      const { user: updated } = await res.json();
      saveSession(updated);
      setUser(updated);
    }
  }, [user, rolling, totalBet, bets, phase, point]);

  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.key === "Escape") { router.push("/lobby"); return; }
      if (rolling) return;
      if (e.code === "Space") { e.preventDefault(); roll(); return; }
      const ci = Number(e.key) - 1;
      if (e.key !== " " && ci >= 0 && ci < CHIPS.length) setChip(CHIPS[ci]);
      if (e.key === "0" || e.key.toLowerCase() === "c") clearBets();
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [rolling, roll, clearBets, router]);

  if (!user) return null;

  const total = dice[0] + dice[1];

  const betArea = (k: BetKey, className = "") => {
    const amt = bets[k];
    const r = results[k];
    const locked = isLocked(k);
    const won  = r !== undefined && r > 0;
    const lost = r !== undefined && r < 0;
    return (
      <div
        onClick={() => addBet(k)}
        onContextMenu={e => { e.preventDefault(); removeBet(k); }}
        className={`relative flex flex-col items-center justify-center gap-0.5 p-2 rounded-xl border-2 select-none transition-all min-h-[72px]
          ${locked ? "cursor-default" : "cursor-pointer hover:scale-[1.03] active:scale-95"}
          ${won  ? "bg-green-800/60 border-green-400 ring-2 ring-green-400/40 shadow-lg shadow-green-500/25" :
            lost ? "bg-red-950/70 border-red-700" :
            amt > 0 ? "bg-stone-700/60 border-yellow-500 shadow-lg shadow-yellow-500/10" :
            locked ? "bg-green-950/40 border-green-900 opacity-60" :
                     "bg-green-900/50 border-green-700 hover:border-yellow-500/70"}
          ${className}`}
      >
        <span className="font-black tracking-wider text-sm text-white">{BET_INFO[k].name}</span>
        <span className="text-[10px] font-mono text-green-200/70 text-center leading-tight">{BET_INFO[k].pays}</span>
        {amt > 0 && (
          <div className="flex items-center gap-1.5 mt-0.5">
            {!locked && (
              <button
                onClick={e => { e.stopPropagation(); removeBet(k); }}
                className="w-5 h-5 rounded bg-black/50 hover:bg-black/80 text-xs font-black flex items-center justify-center"
              >
                −
              </button>
            )}
            <span className="px-2 py-0.5 rounded-full bg-yellow-500 text-black text-xs font-black font-mono">
              {amt.toLocaleString()}
            </span>
          </div>
        )}
        {r !== undefined && (
          <span className={`absolute -top-2.5 -right-2 px-1.5 py-0.5 rounded-md text-[11px] font-black font-mono shadow-lg
            ${r > 0 ? "bg-green-500 text-black" : r < 0 ? "bg-red-600 text-white" : "bg-neutral-500 text-white"}`}>
            {r > 0 ? `+${r}` : r === 0 ? "PUSH" : r}
          </span>
        )}
      </div>
    );
  };

  const msgColor =
    message.includes("+") || message.includes("WINS") || message.includes("NATURAL") ? "text-green-400" :
    message.includes("SEVEN OUT") || message.includes(" -") || message.includes("NOT") ? "text-red-400" :
    message.includes("ROLLING") ? "text-yellow-400" :
    "text-white";

  return (
    <div className="flex flex-col min-h-screen bg-stone-950 text-white">
      <BalanceBar user={user} onLogout={() => router.replace("/")} />
      <WinEffect
        show={winEffect.show}
        game="craps"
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

        <div className="w-full bg-gradient-to-b from-green-900 to-green-950 rounded-3xl p-4 md:p-5 border-8 border-stone-600 shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between mb-3 pb-3 border-b border-green-800">
            <span className="text-lg font-black tracking-widest text-stone-200">CRAPS</span>
            <span className={`px-3 py-1 rounded-full text-xs font-black font-mono border-2
              ${phase === "point" ? "bg-white text-black border-white" : "bg-black text-neutral-300 border-neutral-600"}`}>
              {phase === "point" ? `ON · POINT ${point}` : "OFF · COME-OUT"}
            </span>
          </div>

          {/* Point track */}
          <div className="grid grid-cols-6 gap-1.5 mb-4">
            {POINT_NUMBERS.map(n => (
              <div
                key={n}
                className={`relative py-2 rounded-lg text-center text-xl font-black border-2 transition-all
                  ${point === n ? "bg-white text-green-900 border-white shadow-lg shadow-white/30 scale-105" : "bg-green-950/60 border-green-800 text-green-200/80"}`}
              >
                {n === 6 ? "SIX" : n === 9 ? "NINE" : n}
                {point === n && (
                  <span className="absolute -top-2 left-1/2 -translate-x-1/2 px-1.5 rounded-full bg-black text-white text-[9px] font-mono">ON</span>
                )}
              </div>
            ))}
          </div>

          {/* Dice */}
          <div className="flex items-center justify-center gap-5 mb-3">
            <Die value={dice[0]} tumbling={rolling} />
            <Die value={dice[1]} tumbling={rolling} />
            <div className="w-16 text-center">
              <div className="text-[10px] font-mono text-green-300/70 uppercase">Total</div>
              <div className="text-4xl font-black">{dice[0] ? total : "—"}</div>
            </div>
          </div>

          {/* Message */}
          <div className="bg-black/60 p-2.5 rounded-lg border border-green-900 text-center min-h-10 flex items-center justify-center mb-4">
            <p className={`font-mono text-xs md:text-sm font-bold tracking-wide ${msgColor}`}>{message}</p>
          </div>

          {/* Betting layout */}
          <div className="grid grid-cols-2 gap-2">
            {betArea("pass")}
            {betArea("dontpass")}
            {betArea("odds", "col-span-2")}
            {betArea("field", "col-span-2")}
            <div className="col-span-2 grid grid-cols-3 gap-2">
              {betArea("anycraps")}
              {betArea("any7")}
              {betArea("yo")}
            </div>
          </div>

          {/* Roll history */}
          <div className="mt-4 flex items-center gap-1.5 overflow-hidden">
            <span className="text-[10px] font-mono text-green-300/60 uppercase shrink-0">Last rolls</span>
            {history.length === 0 && <span className="text-[10px] font-mono text-green-300/40">—</span>}
            {history.map((t, i) => (
              <span
                key={i}
                className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center text-xs font-black
                  ${t === 7 ? "bg-red-600" : [2, 3, 12].includes(t) ? "bg-neutral-700" : "bg-green-700"}
                  ${i === 0 ? "ring-2 ring-white" : "opacity-80"}`}
              >
                {t}
              </span>
            ))}
          </div>
        </div>

        {/* Chip selector */}
        <div className="w-full bg-black/40 rounded-xl border border-stone-700 p-3">
          <p className="text-center text-xs text-stone-300 font-mono mb-2 uppercase tracking-wider">
            Chip Value · click to bet · right-click to remove
          </p>
          <div className="flex gap-1.5">
            {CHIPS.map((c, i) => (
              <button
                key={c}
                onClick={() => setChip(c)}
                className={`flex-1 py-2 rounded-lg font-black text-sm border-2 transition-all
                  ${chip === c
                    ? "bg-stone-500 border-yellow-400 text-white scale-105"
                    : "bg-neutral-800 border-neutral-700 hover:border-neutral-500 text-neutral-300"}`}
              >
                {c}
                <span className="block text-[9px] font-normal text-neutral-400">[{i + 1}]</span>
              </button>
            ))}
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-3 w-full">
          <button
            onClick={clearBets}
            disabled={rolling || totalBet === 0}
            className="px-5 py-5 rounded-2xl text-base font-black bg-neutral-800 hover:bg-neutral-700 border-b-4 border-neutral-900 active:border-b-0 transition-all active:scale-95 shadow-xl disabled:opacity-30"
          >
            CLEAR [0]
          </button>
          <button
            onClick={roll}
            disabled={rolling || totalBet === 0 || totalBet > user.balance}
            className="flex-1 py-5 rounded-2xl text-2xl font-black tracking-wider bg-gradient-to-r from-stone-500 to-stone-600 hover:from-stone-400 hover:to-stone-500 border-b-8 border-stone-900 active:border-b-2 transition-all active:scale-95 shadow-2xl disabled:opacity-50"
          >
            {rolling ? "ROLLING..." : `ROLL [SPACE]${totalBet > 0 ? ` · ${totalBet.toLocaleString()} on table` : ""}`}
          </button>
        </div>
      </div>
    </div>
  );
}
