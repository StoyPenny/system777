"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSessionUser } from "@/lib/useSessionUser";
import BalanceBar from "@/components/BalanceBar";
import { VIDEO_SLOT_MACHINES } from "@/lib/slotMachines";

export default function VideoSlotsPickerPage() {
  const router = useRouter();
  const user = useSessionUser();

  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      const idx = parseInt(e.key) - 1;
      if (idx >= 0 && idx < VIDEO_SLOT_MACHINES.length) {
        router.push(`/games/videoslots/${VIDEO_SLOT_MACHINES[idx].id}`);
      }
      if (e.key === "Escape") router.push("/lobby");
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [router]);

  if (!user) return null;

  return (
    <div className="flex flex-col min-h-screen bg-neutral-950 text-white">
      <BalanceBar user={user} onLogout={() => router.replace("/")} />

      <div className="flex flex-col items-center gap-8 p-6 pt-24">
        <div className="flex items-center justify-between w-full max-w-5xl">
          <button
            onClick={() => router.push("/lobby")}
            className="px-4 py-2 bg-black/40 hover:bg-black/60 border border-neutral-700 rounded-lg text-sm font-mono"
          >
            ← [ESC] LOBBY
          </button>
          <button
            onClick={() => router.push("/games/slots")}
            className="px-4 py-2 bg-black/40 hover:bg-black/60 border border-neutral-700 rounded-lg text-xs font-mono text-neutral-300"
          >
            CLASSIC 3-REEL SLOTS →
          </button>
        </div>

        <div className="text-center">
          <p className="text-xs font-mono uppercase tracking-[0.25em] text-amber-400">
            5 REELS • 20 PAYLINES • BONUS ROUNDS
          </p>
          <h2 className="text-3xl sm:text-4xl font-black tracking-widest text-transparent bg-clip-text bg-gradient-to-r from-yellow-300 via-amber-400 to-orange-500 mt-1">
            VIDEO SLOTS
          </h2>
          <p className="text-neutral-400 text-sm mt-1">
            Wild 2× multipliers, Scatter Free Spins &amp; rising bonus ladders
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 w-full max-w-5xl">
          {VIDEO_SLOT_MACHINES.map((machine, i) => (
            <button
              key={machine.id}
              onClick={() => router.push(`/games/videoslots/${machine.id}`)}
              className={`${machine.bgColor} border-4 ${machine.borderColor} rounded-2xl p-6 flex flex-col gap-4 transition-all active:scale-95 hover:brightness-110 shadow-2xl text-left`}
            >
              <div className="flex items-start justify-between">
                <span className="text-5xl">{machine.previewEmoji}</span>
                <span className="text-xs font-mono text-neutral-400 border border-neutral-700 px-2 py-0.5 rounded">
                  [{i + 1}]
                </span>
              </div>

              <div>
                <p className={`font-black text-2xl ${machine.accentColor}`}>{machine.name}</p>
                <p className="text-neutral-400 text-sm mt-0.5">{machine.tagline}</p>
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

              <div className="flex gap-1.5 flex-wrap pt-1 border-t border-white/10">
                {machine.symbols.map((s) => (
                  <span key={s.emoji} className="text-xl opacity-80" title={s.name}>
                    {s.emoji}
                  </span>
                ))}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
