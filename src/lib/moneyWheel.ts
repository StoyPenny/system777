/**
 * Big Six / Money Wheel (54-segment casino prize wheel with 2× & 7× Multiplier Respins)
 * plus retina HTML5 Canvas renderer with animated brass pegs and spring-loaded flapper.
 */

export type BetSpotId = "1" | "2" | "5" | "10" | "20" | "777";
export type WedgeId = BetSpotId | "2x" | "7x";

export interface BetSpotConfig {
  id: BetSpotId;
  label: string;
  pays: number; // profit ratio, e.g. 5 = 5:1 (returns 6× total)
  count: number;
  bg: string;
  border: string;
  text: string;
  key: string;
}

export const BET_SPOTS: readonly BetSpotConfig[] = [
  { id: "1",   label: "1",   pays: 1,  count: 23, bg: "bg-amber-600/80 hover:bg-amber-500/80",   border: "border-amber-400",   text: "text-amber-100",   key: "1" },
  { id: "2",   label: "2",   pays: 2,  count: 15, bg: "bg-sky-700/80 hover:bg-sky-600/80",       border: "border-sky-400",     text: "text-sky-100",     key: "2" },
  { id: "5",   label: "5",   pays: 5,  count: 7,  bg: "bg-emerald-700/80 hover:bg-emerald-600/80", border: "border-emerald-400", text: "text-emerald-100", key: "3" },
  { id: "10",  label: "10",  pays: 10, count: 4,  bg: "bg-purple-700/80 hover:bg-purple-600/80", border: "border-purple-400",  text: "text-purple-100",  key: "4" },
  { id: "20",  label: "20",  pays: 20, count: 2,  bg: "bg-rose-700/80 hover:bg-rose-600/80",     border: "border-rose-400",    text: "text-rose-100",    key: "5" },
  { id: "777", label: "777", pays: 40, count: 1,  bg: "bg-gradient-to-b from-yellow-500 to-amber-700 hover:brightness-110", border: "border-yellow-200", text: "text-neutral-950", key: "6" },
];

export const WEDGE_STYLES: Record<WedgeId, { fill: string; fillAlt: string; text: string; label: string; badgeBg: string }> = {
  "1":   { fill: "#d97706", fillAlt: "#b45309", text: "#fef3c7", label: "1",   badgeBg: "bg-amber-600 text-amber-50" },
  "2":   { fill: "#0284c7", fillAlt: "#0369a1", text: "#e0f2fe", label: "2",   badgeBg: "bg-sky-600 text-white" },
  "5":   { fill: "#059669", fillAlt: "#047857", text: "#d1fae5", label: "5",   badgeBg: "bg-emerald-600 text-white" },
  "10":  { fill: "#7c3aed", fillAlt: "#6d28d9", text: "#ede9fe", label: "10",  badgeBg: "bg-purple-600 text-white" },
  "20":  { fill: "#e11d48", fillAlt: "#be123c", text: "#ffe4e6", label: "20",  badgeBg: "bg-rose-600 text-white" },
  "777": { fill: "#facc15", fillAlt: "#eab308", text: "#1c1917", label: "777", badgeBg: "bg-yellow-400 text-neutral-950" },
  "2x":  { fill: "#1e293b", fillAlt: "#0f172a", text: "#38bdf8", label: "2×",  badgeBg: "bg-slate-800 text-sky-300 border border-sky-400" },
  "7x":  { fill: "#3b0764", fillAlt: "#2e1065", text: "#facc15", label: "7×",  badgeBg: "bg-purple-950 text-yellow-300 border border-yellow-400" },
};

/**
 * Symmetrically interleaved 54-segment Big Six / Money Wheel:
 * 23×(1), 15×(2), 7×(5), 4×(10), 2×(20), 1×(777), 1×(2×), 1×(7×) = 54 wedges.
 */
export const WHEEL_SEGMENTS: readonly WedgeId[] = [
  "777", "1", "2", "1", "10", "2", "1", "5", "1",
  "2",   "1", "20","1", "2",  "5", "1", "2", "1",
  "2x",  "1", "2", "1", "5",  "1", "10","2", "1",
  "7x",  "1", "2", "5", "1",  "2", "1", "10","1",
  "2",   "1", "5", "1", "20", "1", "2", "1", "2",
  "5",   "1", "2", "1", "10", "2", "1", "5", "2",
];

export const SEGMENT_COUNT = WHEEL_SEGMENTS.length; // 54
export const SEG_ANGLE = (Math.PI * 2) / SEGMENT_COUNT;

export function isMultiplierWedge(w: WedgeId): w is "2x" | "7x" {
  return w === "2x" || w === "7x";
}

export function multiplierValue(w: "2x" | "7x"): number {
  return w === "7x" ? 7 : 2;
}

/** Return the wedge index (0..53) currently sitting directly under the 12 o'clock pointer. */
export function segmentAtRotation(rotation: number): number {
  const twoPi = Math.PI * 2;
  const local = (((-rotation) % twoPi) + twoPi) % twoPi;
  return Math.floor(((local + SEG_ANGLE / 2) % twoPi) / SEG_ANGLE) % SEGMENT_COUNT;
}

/**
 * Settle a spin outcome against placed bets and any active bonus multiplier.
 * Profit on a winning spot = bet * spot.pays * activeMultiplier; stake on winning spot is returned.
 */
export function settleWheelSpin(
  bets: Partial<Record<BetSpotId, number>>,
  winner: BetSpotId,
  activeMultiplier: number
): { totalBet: number; totalReturn: number; netDelta: number; winningBet: number } {
  const totalBet = Object.values(bets).reduce((s, v) => s + (v ?? 0), 0);
  const winningBet = bets[winner] ?? 0;
  const spot = BET_SPOTS.find(s => s.id === winner)!;
  const totalReturn = winningBet > 0 ? winningBet + winningBet * spot.pays * activeMultiplier : 0;
  return {
    totalBet,
    totalReturn,
    netDelta: totalReturn - totalBet,
    winningBet,
  };
}

/** Draw the 54-segment Big Six / Money Wheel onto a square canvas of logical size `size`. */
export function drawMoneyWheel(
  ctx: CanvasRenderingContext2D,
  size: number,
  rotation: number,
  flapperAngle: number,
  highlightIdx: number | null,
  activeMult: number,
  time: number
) {
  const cx = size / 2;
  const cy = size / 2 + 8;
  const outerR = size * 0.43;
  const rimR = outerR + 18;
  const hubR = outerR * 0.21;

  ctx.clearRect(0, 0, size, size);

  // 1. Subtle floor spotlight behind wheel
  const bgGlow = ctx.createRadialGradient(cx, cy, outerR * 0.3, cx, cy, rimR + 24);
  bgGlow.addColorStop(0, activeMult > 1 ? "rgba(232,121,249,0.28)" : "rgba(250,204,21,0.18)");
  bgGlow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = bgGlow;
  ctx.fillRect(0, 0, size, size);

  // 2. Outer brass & mahogany bezel with chasing marquee bulbs
  const rimGrad = ctx.createRadialGradient(cx, cy, outerR - 4, cx, cy, rimR + 4);
  rimGrad.addColorStop(0, "#78350f");
  rimGrad.addColorStop(0.5, "#d97706");
  rimGrad.addColorStop(0.85, "#fde047");
  rimGrad.addColorStop(1, "#451a03");
  ctx.beginPath();
  ctx.arc(cx, cy, rimR, 0, Math.PI * 2);
  ctx.fillStyle = rimGrad;
  ctx.fill();

  const bulbCount = 27;
  const tick = Math.floor(time * (activeMult > 1 ? 9 : 4));
  for (let i = 0; i < bulbCount; i++) {
    const a = (i / bulbCount) * Math.PI * 2 - Math.PI / 2;
    const bx = cx + Math.cos(a) * (outerR + 9.5);
    const by = cy + Math.sin(a) * (outerR + 9.5);
    const lit = (i + tick) % 3 === 0;
    ctx.beginPath();
    ctx.arc(bx, by, lit ? 3.5 : 2.3, 0, Math.PI * 2);
    ctx.fillStyle = lit ? (activeMult > 1 ? "#f0abfc" : "#fef08a") : "#451a03";
    ctx.fill();
  }

  // 3. Rotating wheel wedges
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rotation);

  for (let i = 0; i < SEGMENT_COUNT; i++) {
    const w = WHEEL_SEGMENTS[i];
    const st = WEDGE_STYLES[w];
    const a0 = -Math.PI / 2 + i * SEG_ANGLE - SEG_ANGLE / 2;
    const a1 = a0 + SEG_ANGLE;
    const mid = (a0 + a1) / 2;

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, outerR, a0, a1);
    ctx.closePath();

    const isHit = highlightIdx === i;
    const wedgeGrad = ctx.createRadialGradient(0, 0, hubR, 0, 0, outerR);
    wedgeGrad.addColorStop(0, st.fillAlt);
    wedgeGrad.addColorStop(0.7, st.fill);
    wedgeGrad.addColorStop(1, isHit ? "#ffffff" : st.fillAlt);
    ctx.fillStyle = wedgeGrad;
    ctx.fill();

    // Crisp gold divider between wedges
    ctx.strokeStyle = isHit ? "#fef08a" : "rgba(254, 240, 138, 0.45)";
    ctx.lineWidth = isHit ? 2.5 : 1;
    ctx.stroke();

    // Wedge label positioned near the outer arc
    ctx.save();
    ctx.rotate(mid);
    ctx.translate(outerR * 0.81, 0);
    ctx.rotate(Math.PI / 2);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = w === "777"
      ? "900 12px ui-monospace, SFMono-Regular, Menlo, monospace"
      : w === "2x" || w === "7x" || w === "10" || w === "20"
        ? "900 13px ui-monospace, SFMono-Regular, Menlo, monospace"
        : "900 14px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillStyle = isHit ? "#000000" : st.text;
    ctx.fillText(st.label, 0, 0);
    ctx.restore();
  }

  // Inner concentric gold trim ring
  ctx.beginPath();
  ctx.arc(0, 0, outerR * 0.64, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(254, 240, 138, 0.28)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 4. 54 brass pegs around the outer perimeter (on every wedge boundary)
  for (let i = 0; i < SEGMENT_COUNT; i++) {
    const pa = -Math.PI / 2 + i * SEG_ANGLE + SEG_ANGLE / 2;
    const px = Math.cos(pa) * (outerR - 3);
    const py = Math.sin(pa) * (outerR - 3);
    ctx.beginPath();
    ctx.arc(px, py, 3.1, 0, Math.PI * 2);
    ctx.fillStyle = "#fef08a";
    ctx.fill();
    ctx.strokeStyle = "#78350f";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  ctx.restore();

  // 5. Center ornate brass hub medallion
  const hubGrad = ctx.createRadialGradient(cx - 8, cy - 8, 4, cx, cy, hubR);
  hubGrad.addColorStop(0, activeMult > 1 ? "#f0abfc" : "#fef08a");
  hubGrad.addColorStop(0.55, activeMult > 1 ? "#a21caf" : "#d97706");
  hubGrad.addColorStop(1, activeMult > 1 ? "#3b0764" : "#451a03");
  ctx.beginPath();
  ctx.arc(cx, cy, hubR, 0, Math.PI * 2);
  ctx.fillStyle = hubGrad;
  ctx.fill();
  ctx.strokeStyle = "#fef08a";
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = activeMult > 1 ? "#fef08a" : "#1c1917";
  ctx.font = activeMult > 1
    ? "900 22px ui-monospace, SFMono-Regular, Menlo, monospace"
    : "900 20px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(activeMult > 1 ? `${activeMult}×` : "BIG 6", cx, cy - 2);
  ctx.font = "700 9px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(activeMult > 1 ? "BONUS" : "777", cx, cy + 15);

  // 6. Spring-loaded 12 o'clock leather flapper pointer
  ctx.save();
  ctx.translate(cx, cy - rimR + 2);
  ctx.rotate(flapperAngle);

  // Flapper mount bracket
  ctx.beginPath();
  ctx.arc(0, 0, 10, 0, Math.PI * 2);
  ctx.fillStyle = "#eab308";
  ctx.fill();
  ctx.strokeStyle = "#451a03";
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Pointed leather-and-gold clapper tip extending into the pegs
  ctx.beginPath();
  ctx.moveTo(-7, 2);
  ctx.lineTo(7, 2);
  ctx.lineTo(0, 34);
  ctx.closePath();
  ctx.fillStyle = "#dc2626";
  ctx.fill();
  ctx.strokeStyle = "#fef08a";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.restore();
}
