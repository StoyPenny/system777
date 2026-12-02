import { PokerCard } from "@/types";
import { isRed, isJoker } from "@/lib/poker";

type Size = "xs" | "sm" | "md";

const SIZES: Record<Size, { box: string; value: string; suit: string }> = {
  xs: { box: "w-11 h-16 md:w-14 md:h-20 rounded-lg", value: "text-sm md:text-lg", suit: "text-base md:text-xl" },
  sm: { box: "w-14 h-20 md:w-16 md:h-24 rounded-lg", value: "text-lg md:text-xl", suit: "text-xl md:text-2xl" },
  md: { box: "w-16 h-24 md:w-20 md:h-28 rounded-xl", value: "text-xl md:text-2xl", suit: "text-2xl md:text-3xl" },
};

interface PlayingCardProps {
  card?: PokerCard | null;
  faceDown?: boolean;
  size?: Size;
  /** Ring the card, e.g. when it is part of the winning five. */
  highlight?: boolean;
  /** Dim the card, e.g. when it is not part of the best hand. */
  dim?: boolean;
  /** Tailwind classes for the card back (lets each variant use its own color). */
  backClass?: string;
  /** Mark a wild card. */
  wild?: boolean;
}

/** Face-up card, face-down card, or an empty dashed slot when `card` is missing. */
export default function PlayingCard({
  card, faceDown = false, size = "md", highlight = false, dim = false,
  backClass = "bg-neutral-800 border-neutral-600", wild = false,
}: PlayingCardProps) {
  const s = SIZES[size];
  if (!card) {
    return <div className={`${s.box} border-2 border-dashed border-neutral-700 opacity-40 shrink-0`} />;
  }
  if (faceDown) {
    return (
      <div className={`${s.box} ${backClass} border-2 shrink-0 flex items-center justify-center shadow-lg select-none`}>
        <div className="w-3/4 h-3/4 rounded-md border-2 border-white/20 bg-[repeating-linear-gradient(45deg,rgba(255,255,255,0.08)_0_4px,transparent_4px_8px)]" />
      </div>
    );
  }
  const joker = isJoker(card);
  const color = joker ? "text-purple-700" : isRed(card) ? "text-red-600" : "text-neutral-900";
  return (
    <div
      className={`${s.box} relative shrink-0 ${joker ? "bg-purple-50" : "bg-white"} border-2 flex flex-col items-center justify-center gap-0.5 shadow-lg select-none transition-all
        ${highlight ? "border-yellow-400 ring-4 ring-yellow-400/50 -translate-y-1" : (wild || joker) ? "border-purple-500" : "border-neutral-300"}
        ${dim ? "opacity-40" : ""}`}
    >
      <span className={`${s.value} font-black leading-none ${color}`}>{card.value}</span>
      <span className={`${s.suit} leading-none ${color}`}>{card.suit}</span>
      {(wild || joker) && (
        <span className="absolute -top-2 left-1/2 -translate-x-1/2 px-1 rounded bg-purple-600 text-white text-[9px] font-black tracking-wider">
          {joker ? "JOKER" : "WILD"}
        </span>
      )}
    </div>
  );
}
