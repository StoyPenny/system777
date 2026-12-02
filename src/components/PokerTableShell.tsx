"use client";
import { ReactNode } from "react";
import { useRouter } from "next/navigation";
import BalanceBar from "@/components/BalanceBar";
import WinEffect from "@/components/WinEffect";
import { UserProfile } from "@/types";

/** Tailwind classes per table (literal strings so Tailwind generates them). */
export interface TableTheme {
  bg: string;       // page background
  border: string;   // table rim
  felt: string;     // table surface gradient
  accent: string;   // title text
}

interface Props {
  user: UserProfile;
  title: string;
  theme: TableTheme;
  /** Right side of the header (stakes, etc.) */
  headerRight?: ReactNode;
  winEffect: { show: boolean; big: boolean };
  onWinEffectDone: () => void;
  /** The table surface (hands, message bar) */
  children: ReactNode;
  /** Controls rendered below the table */
  controls: ReactNode;
}

export default function PokerTableShell({
  user, title, theme, headerRight, winEffect, onWinEffectDone, children, controls,
}: Props) {
  const router = useRouter();
  return (
    <div className={`flex flex-col min-h-screen ${theme.bg} text-white`}>
      <BalanceBar user={user} onLogout={() => router.replace("/")} />
      <WinEffect show={winEffect.show} game="poker" big={winEffect.big} onDone={onWinEffectDone} />

      <div className="flex flex-col items-center flex-1 gap-5 px-4 md:px-6 pt-24 pb-8 w-full">
        <button onClick={() => router.push("/games/poker")}
          className="self-start px-4 py-2 bg-black/40 hover:bg-black/60 border border-neutral-700 rounded-lg text-sm font-mono">
          ← [ESC] POKER MENU
        </button>

        <div className={`w-full max-w-2xl ${theme.felt} rounded-3xl p-4 md:p-6 border-8 ${theme.border} shadow-2xl`}>
          <div className="flex items-center justify-between gap-3 pb-3 mb-4 border-b border-white/10">
            <span className={`text-lg font-black tracking-widest ${theme.accent}`}>{title}</span>
            {headerRight}
          </div>
          {children}
        </div>

        {controls}
      </div>
    </div>
  );
}

/** Message bar used under the hands. */
export function TableMessage({ message, sub }: { message: string; sub?: string | null }) {
  const color =
    message.includes("+") ? "text-green-400" :
    message.includes(" -") || message.startsWith("-") || message.includes("NOT ENOUGH") ? "text-red-400" :
    "text-white";
  return (
    <div className="mt-5 bg-black/60 p-3 rounded-lg border border-white/10 text-center min-h-12 flex flex-col items-center justify-center gap-1">
      <p className={`font-mono text-sm font-bold tracking-wide ${color}`}>{message}</p>
      {sub && <p className="text-neutral-400 text-xs font-mono">{sub}</p>}
    </div>
  );
}

/** Labeled row of cards with an optional hand-name badge. */
export function HandRow({ label, badge, children }: { label: string; badge?: string | null; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex items-center gap-2">
        <span className="text-xs text-white/60 uppercase tracking-wider font-mono">{label}</span>
        {badge && <span className="px-2 py-0.5 rounded bg-black/50 text-yellow-300 text-[11px] font-black font-mono">{badge}</span>}
      </div>
      <div className="flex gap-1.5 md:gap-2 justify-center">{children}</div>
    </div>
  );
}

/** Bet circle showing a stake (and its outcome once settled). */
export function BetSpot({ label, amount, state = "open" }: {
  label: string; amount: number; state?: "open" | "won" | "lost" | "push" | "pulled" | "empty";
}) {
  const ring =
    state === "won" ? "border-green-400 bg-green-900/60 ring-4 ring-green-400/30" :
    state === "lost" ? "border-red-600 bg-red-950/70" :
    state === "push" ? "border-neutral-400 bg-neutral-800/60" :
    state === "pulled" ? "border-dashed border-white/30 bg-black/20 opacity-60" :
    state === "empty" ? "border-dashed border-white/20 bg-black/20" :
    "border-yellow-500 bg-black/40";
  return (
    <div className="flex flex-col items-center gap-1">
      <div className={`w-16 h-16 md:w-[4.5rem] md:h-[4.5rem] rounded-full border-4 flex items-center justify-center transition-all ${ring}`}>
        <span className={`font-black font-mono text-sm ${state === "pulled" || state === "empty" ? "text-white/40" : "text-yellow-300"}`}>
          {state === "pulled" ? "BACK" : amount > 0 ? amount.toLocaleString() : "—"}
        </span>
      </div>
      <span className="text-[10px] font-mono text-white/60 uppercase tracking-wider">{label}</span>
    </div>
  );
}
