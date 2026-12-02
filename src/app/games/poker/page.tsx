"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useSessionUser } from "@/lib/useSessionUser";
import BalanceBar from "@/components/BalanceBar";
import { POKER_VARIANTS } from "@/lib/pokerVariants";

const PICKER_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "A", "B", "C", "D", "E", "F"];

export default function PokerPickerPage() {
  const router = useRouter();
  const user = useSessionUser();


  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.key === "Escape") { router.push("/lobby"); return; }
      const idx = PICKER_KEYS.indexOf(e.key.toUpperCase());
      if (idx >= 0 && idx < POKER_VARIANTS.length) {
        router.push(POKER_VARIANTS[idx].path);
      }
    };
    window.addEventListener("keydown", handle);
    return () => window.removeEventListener("keydown", handle);
  }, [router]);

  if (!user) return null;

  return (
    <div className="flex flex-col min-h-screen bg-neutral-950 text-white">
      <BalanceBar user={user} onLogout={() => router.replace("/")} />

      <div className="flex flex-col items-center gap-8 p-6 pt-24">
        <button
          onClick={() => router.push("/lobby")}
          className="self-start px-4 py-2 bg-black/40 hover:bg-black/60 border border-neutral-700 rounded-lg text-sm font-mono"
        >
          ← [ESC] LOBBY
        </button>

        <div className="text-center">
          <h2 className="text-3xl font-black tracking-widest text-transparent bg-clip-text bg-gradient-to-r from-green-400 to-teal-400">
            POKER
          </h2>
          <p className="text-neutral-500 text-sm mt-1">Choose a variant</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 w-full max-w-5xl">
          {POKER_VARIANTS.map((variant, i) => (
            <button
              key={variant.id}
              onClick={() => router.push(variant.path)}
              className={`${variant.bgColor} border-4 ${variant.borderColor} rounded-2xl p-8 flex flex-col gap-4 transition-all active:scale-95 hover:brightness-110 shadow-2xl text-left`}
            >
              <div className="flex items-start justify-between">
                <span className="text-6xl">{variant.previewEmoji}</span>
                <span className="text-xs font-mono text-neutral-500 border border-neutral-700 px-2 py-0.5 rounded">
                  [{PICKER_KEYS[i] ?? i + 1}]
                </span>
              </div>
              <div>
                <p className={`font-black text-2xl ${variant.accentColor}`}>{variant.name}</p>
                <p className="text-neutral-400 text-sm mt-1">{variant.tagline}</p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
