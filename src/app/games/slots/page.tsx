"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSessionUser } from "@/lib/useSessionUser";
import BalanceBar from "@/components/BalanceBar";
import { SLOT_MACHINES, VIDEO_SLOT_MACHINES } from "@/lib/slotMachines";

type FilterMode = "all" | "3-reel" | "5-reel";

export default function SlotPickerPage() {
  const router = useRouter();
  const user = useSessionUser();
  const [filter, setFilter] = useState<FilterMode>("all");

  useEffect(() => {
    const allIds = [
      ...SLOT_MACHINES.map((m) => m.id),
      ...VIDEO_SLOT_MACHINES.map((m) => m.id),
    ];

    const handle = (e: KeyboardEvent) => {
      const idx = parseInt(e.key, 10) - 1;
      if (idx >= 0 && idx < allIds.length) {
        router.push(`/games/slots/${allIds[idx]}`);
        return;
      }
      if (e.key === "Escape") router.push("/lobby");
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [router]);

  if (!user) return null;

  const showClassic = filter === "all" || filter === "3-reel";
  const showVideo = filter === "all" || filter === "5-reel";

  return (
    <div className="flex flex-col min-h-screen bg-neutral-950 text-white">
      <BalanceBar user={user} onLogout={() => router.replace("/")} />

      <div className="flex flex-col items-center gap-6 p-6 pt-24 pb-12">
        {/* Top Row: Back + Quick Filter Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 w-full max-w-5xl">
          <button
            onClick={() => router.push("/lobby")}
            className="px-4 py-2 bg-black/40 hover:bg-black/60 border border-neutral-700 rounded-lg text-sm font-mono"
          >
            ← [ESC] LOBBY
          </button>

          <div className="flex items-center gap-1 p-1 bg-neutral-900 border border-neutral-800 rounded-xl font-mono text-xs">
            {(
              [
                { id: "all", label: `ALL (${SLOT_MACHINES.length + VIDEO_SLOT_MACHINES.length})` },
                { id: "3-reel", label: `3-REEL (${SLOT_MACHINES.length})` },
                { id: "5-reel", label: `5-REEL BONUS (${VIDEO_SLOT_MACHINES.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
                  filter === tab.id
                    ? "bg-amber-500 text-black shadow"
                    : "text-neutral-400 hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="text-center">
          <h2 className="text-3xl font-black tracking-widest text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 to-orange-500">
            SLOT MACHINES
          </h2>
          <p className="text-neutral-500 text-sm mt-1">
            Classic 3-reel spinners &amp; 5-reel bonus video slots
          </p>
        </div>

        {/* Section 1: Classic 3-Reel Machines */}
        {showClassic && (
          <section className="w-full max-w-5xl flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-neutral-800">
              <div className="flex items-center gap-2.5">
                <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-black bg-neutral-800 border border-neutral-700 text-neutral-200">
                  3-REEL CLASSIC
                </span>
                <span className="text-xs text-neutral-400">
                  1 payline • Fast spins • 2× pair / 10× jackpot
                </span>
              </div>
              <span className="text-xs font-mono text-neutral-500">
                KEYS [1]–[{SLOT_MACHINES.length}]
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {SLOT_MACHINES.map((machine, i) => (
                <button
                  key={machine.id}
                  onClick={() => router.push(`/games/slots/${machine.id}`)}
                  className={`${machine.bgColor} border-4 ${machine.borderColor} rounded-2xl p-4 flex flex-col gap-3 transition-all active:scale-95 hover:brightness-110 shadow-xl text-left`}
                >
                  <div className="flex items-start justify-between">
                    <span className="text-4xl">{machine.previewEmoji}</span>
                    <span className="text-xs font-mono text-neutral-400 border border-neutral-700 px-1.5 py-0.5 rounded">
                      [{i + 1}]
                    </span>
                  </div>
                  <div>
                    <p className={`font-black text-base leading-tight ${machine.accentColor}`}>
                      {machine.name}
                    </p>
                    <p className="text-neutral-400 text-xs mt-1 line-clamp-2">
                      {machine.tagline}
                    </p>
                  </div>
                  <div className="flex gap-0.5 flex-wrap mt-auto pt-1">
                    {machine.symbols.map((s, j) => (
                      <span key={j} className="text-base opacity-75">
                        {s}
                      </span>
                    ))}
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Section 2: 5-Reel Video Slots with Bonus Rounds */}
        {showVideo && (
          <section className="w-full max-w-5xl flex flex-col gap-3 mt-1">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-amber-500/30">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="px-2.5 py-0.5 rounded-full text-xs font-mono font-black bg-amber-500/20 border border-amber-500/60 text-amber-300">
                  5-REEL VIDEO SLOTS
                </span>
                <span className="text-xs text-neutral-300">
                  20 paylines • 2× Wilds • Scatter Free Spins • Rising Bonus Multipliers
                </span>
              </div>
              <span className="text-xs font-mono text-amber-400/80">
                KEYS [{SLOT_MACHINES.length + 1}]–[{SLOT_MACHINES.length + VIDEO_SLOT_MACHINES.length}]
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {VIDEO_SLOT_MACHINES.map((machine, i) => {
                const keyNum = SLOT_MACHINES.length + i + 1;
                return (
                  <button
                    key={machine.id}
                    onClick={() => router.push(`/games/slots/${machine.id}`)}
                    className={`${machine.bgColor} border-4 ${machine.borderColor} rounded-2xl p-5 flex flex-col gap-3.5 transition-all active:scale-95 hover:brightness-110 shadow-2xl text-left`}
                  >
                    <div className="flex items-start justify-between">
                      <span className="text-5xl">{machine.previewEmoji}</span>
                      <span className="text-xs font-mono text-neutral-300 border border-neutral-600 px-2 py-0.5 rounded">
                        [{keyNum}]
                      </span>
                    </div>

                    <div>
                      <p className={`font-black text-xl ${machine.accentColor}`}>
                        {machine.name}
                      </p>
                      <p className="text-neutral-300 text-xs sm:text-sm mt-0.5">
                        {machine.tagline}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
                      <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300">
                        {machine.wild.emoji} WILD {machine.wild.lineBoost}×
                      </span>
                      <span className="px-2 py-0.5 rounded bg-fuchsia-500/20 border border-fuchsia-500/40 text-fuchsia-300">
                        {machine.scatter.emoji} UP TO {machine.scatter.freeSpins[2]} FS
                      </span>
                      <span className={`px-2 py-0.5 rounded border ${machine.badgeColor}`}>
                        UP TO {machine.multiplierLadder[machine.multiplierLadder.length - 1]}×
                      </span>
                    </div>

                    <div className="flex gap-1.5 flex-wrap pt-2 border-t border-white/10 mt-auto">
                      {machine.symbols.map((s) => (
                        <span key={s.emoji} className="text-lg opacity-80" title={s.name}>
                          {s.emoji}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
