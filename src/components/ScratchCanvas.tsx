"use client";
import { useEffect, useRef, useCallback } from "react";
import { ScratchThemeId } from "@/lib/scratchCards";
import { playScratch, playQuickReveal } from "@/lib/sounds";

interface ScratchCanvasProps {
  theme: ScratchThemeId;
  /** Changes whenever a brand-new card is bought or reset to intact foil */
  cardKey: number;
  /** True while player can actively rub off the foil */
  active: boolean;
  /** True after the card is fully revealed */
  revealed: boolean;
  /** Increment to trigger an animated quick-reveal sweep (e.g. Spacebar) */
  quickRevealNonce: number;
  onProgress?: (percent: number) => void;
  onRevealComplete: () => void;
}

interface Flake {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  alpha: number;
  color: string;
}

const AUTO_REVEAL_THRESHOLD = 0.72;

const FLAKE_COLORS: Record<ScratchThemeId, string[]> = {
  lucky7s: ["#fef08a", "#facc15", "#eab308", "#ffffff", "#ca8a04"],
  match3:  ["#ffffff", "#e2e8f0", "#cbd5e1", "#bae6fd", "#f5d0fe"],
  vault:   ["#f4f4f5", "#d4d4d8", "#fde68a", "#fbbf24", "#a1a1aa"],
};

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function paintMetallicFoil(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: ScratchThemeId,
  active: boolean
) {
  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.clearRect(0, 0, w, h);

  // 1. Multi-stop diagonal metallic base gradient
  const grad = ctx.createLinearGradient(0, 0, w, h);
  if (theme === "lucky7s") {
    grad.addColorStop(0.0,  "#854d0e");
    grad.addColorStop(0.18, "#eab308");
    grad.addColorStop(0.35, "#fef08a");
    grad.addColorStop(0.52, "#ca8a04");
    grad.addColorStop(0.70, "#fde047");
    grad.addColorStop(0.86, "#a16207");
    grad.addColorStop(1.0,  "#713f12");
  } else if (theme === "match3") {
    grad.addColorStop(0.0,  "#475569");
    grad.addColorStop(0.18, "#cbd5e1");
    grad.addColorStop(0.36, "#f8fafc");
    grad.addColorStop(0.54, "#94a3b8");
    grad.addColorStop(0.72, "#e2e8f0");
    grad.addColorStop(0.88, "#64748b");
    grad.addColorStop(1.0,  "#334155");
  } else {
    grad.addColorStop(0.0,  "#3f3f46");
    grad.addColorStop(0.20, "#a1a1aa");
    grad.addColorStop(0.38, "#f4f4f5");
    grad.addColorStop(0.54, "#d4af37");
    grad.addColorStop(0.72, "#e4e4e7");
    grad.addColorStop(0.88, "#71717a");
    grad.addColorStop(1.0,  "#27272a");
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 2. Holographic iridescent shimmer band for Match-3
  if (theme === "match3") {
    const holo = ctx.createLinearGradient(w * 0.1, h, w * 0.9, 0);
    holo.addColorStop(0.0,  "rgba(56, 189, 248, 0.0)");
    holo.addColorStop(0.25, "rgba(56, 189, 248, 0.16)");
    holo.addColorStop(0.48, "rgba(244, 114, 182, 0.16)");
    holo.addColorStop(0.72, "rgba(74, 222, 128, 0.16)");
    holo.addColorStop(1.0,  "rgba(167, 139, 250, 0.0)");
    ctx.fillStyle = holo;
    ctx.fillRect(0, 0, w, h);
  }

  // 3. Brushed metal micro-grain streaks
  for (let i = 0; i < 120; i++) {
    const y = (i / 120) * h + ((i * 37) % 7) * 0.4;
    ctx.strokeStyle = i % 2 === 0 ? "rgba(255,255,255,0.09)" : "rgba(0,0,0,0.07)";
    ctx.lineWidth = i % 5 === 0 ? 1.5 : 0.8;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y + ((i % 3) - 1) * 4);
    ctx.stroke();
  }

  // 4. Fine diagonal guilloché hatch pattern
  ctx.strokeStyle = "rgba(255,255,255,0.11)";
  ctx.lineWidth = 1;
  const step = 20;
  for (let x = -h; x < w + h; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + h, h);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(0,0,0,0.07)";
  for (let x = -h; x < w + h; x += step) {
    ctx.beginPath();
    ctx.moveTo(x + h, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  // 5. Specular diagonal gloss reflection
  const sheen = ctx.createLinearGradient(w * 0.15, 0, w * 0.55, h);
  sheen.addColorStop(0.0, "rgba(255,255,255,0)");
  sheen.addColorStop(0.45, "rgba(255,255,255,0.22)");
  sheen.addColorStop(0.55, "rgba(255,255,255,0.04)");
  sheen.addColorStop(1.0, "rgba(255,255,255,0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);

  // 6. Embossed zone stamps matching the ticket layout underneath
  const pad = Math.max(10, Math.min(18, w * 0.032));
  const gap = Math.max(8, Math.min(12, w * 0.02));
  const darkInk = "rgba(0,0,0,0.26)";
  const lightInk = "rgba(255,255,255,0.34)";

  if (theme === "lucky7s" || theme === "match3") {
    const cellW = (w - pad * 2 - gap * 2) / 3;
    const cellH = (h - pad * 2 - gap * 2) / 3;
    const glyph = theme === "lucky7s" ? "7" : "★";
    const fontSize = Math.max(22, Math.min(38, Math.min(cellW, cellH) * 0.44));

    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const cx = pad + c * (cellW + gap);
        const cy = pad + r * (cellH + gap);
        drawRoundedRectPath(ctx, cx, cy, cellW, cellH, 12);
        ctx.strokeStyle = darkInk;
        ctx.lineWidth = 2;
        ctx.stroke();
        drawRoundedRectPath(ctx, cx + 1.5, cy + 1.5, cellW - 3, cellH - 3, 11);
        ctx.strokeStyle = lightInk;
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = lightInk;
        ctx.fillText(glyph, cx + cellW / 2 + 1, cy + cellH / 2 + 1);
        ctx.fillStyle = darkInk;
        ctx.fillText(glyph, cx + cellW / 2, cy + cellH / 2);
      }
    }
  } else {
    // Multiplier Vault: top winning codes strip, middle 2×3 spots, bottom multiplier seal
    const topH = h * 0.24;
    const botH = h * 0.22;
    const midY = pad + topH + gap;
    const midH = h - pad * 2 - topH - botH - gap * 2;
    const botY = midY + midH + gap;

    // Top bar
    drawRoundedRectPath(ctx, pad, pad, w - pad * 2, topH, 12);
    ctx.strokeStyle = darkInk;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.font = `900 ${Math.max(12, Math.min(17, topH * 0.26))}px monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = lightInk;
    ctx.fillText("WINNING VAULT CODES", w / 2 + 1, pad + topH / 2 + 1);
    ctx.fillStyle = darkInk;
    ctx.fillText("WINNING VAULT CODES", w / 2, pad + topH / 2);

    // Middle 2×3 cells
    const cellW = (w - pad * 2 - gap * 2) / 3;
    const cellH = (midH - gap) / 2;
    const glyphSize = Math.max(18, Math.min(30, cellH * 0.44));
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) {
        const cx = pad + c * (cellW + gap);
        const cy = midY + r * (cellH + gap);
        drawRoundedRectPath(ctx, cx, cy, cellW, cellH, 10);
        ctx.strokeStyle = darkInk;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.font = `900 ${glyphSize}px monospace`;
        ctx.fillStyle = lightInk;
        ctx.fillText("?", cx + cellW / 2 + 1, cy + cellH / 2 + 1);
        ctx.fillStyle = darkInk;
        ctx.fillText("?", cx + cellW / 2, cy + cellH / 2);
      }
    }

    // Bottom multiplier seal
    drawRoundedRectPath(ctx, pad, botY, w - pad * 2, botH, 12);
    ctx.strokeStyle = darkInk;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.font = `900 ${Math.max(12, Math.min(17, botH * 0.3))}px monospace`;
    ctx.fillStyle = lightInk;
    ctx.fillText("VAULT MULTIPLIER SEAL", w / 2 + 1, botY + botH / 2 + 1);
    ctx.fillStyle = darkInk;
    ctx.fillText("VAULT MULTIPLIER SEAL", w / 2, botY + botH / 2);
  }

  // 7. Subtle center prompt pill embossed on top
  const label = active ? "RUB FOIL TO SCRATCH" : "BUY CARD TO SCRATCH";
  const pillFont = Math.max(11, Math.min(14, w * 0.03));
  ctx.font = `900 ${pillFont}px monospace`;
  const textW = ctx.measureText(label).width;
  const pillW = textW + 26;
  const pillH = pillFont + 14;
  const pillX = (w - pillW) / 2;
  const pillY = (h - pillH) / 2;

  drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 999);
  ctx.fillStyle = "rgba(0,0,0,0.42)";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(label, w / 2, h / 2 + 0.5);

  ctx.restore();
}

export default function ScratchCanvas({
  theme,
  cardKey,
  active,
  revealed,
  quickRevealNonce,
  onProgress,
  onRevealComplete,
}: ScratchCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const foilCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const sizeRef = useRef({ w: 0, h: 0, dpr: 1 });
  const isDrawingRef = useRef(false);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);
  const hasScratchedRef = useRef(false);
  const completedRef = useRef(false);
  const sweepingRef = useRef(false);
  const lastSampleTimeRef = useRef(0);
  const lastSoundTimeRef = useRef(0);
  const lastQuickNonceRef = useRef(quickRevealNonce);

  // Sparkle flakes & quick-reveal sweep animation refs
  const flakesRef = useRef<Flake[]>([]);
  const fxRafRef = useRef<number>(0);
  const sweepRafRef = useRef<number>(0);

  // Keep latest callbacks in refs so long-lived animations never go stale
  const onProgressRef = useRef(onProgress);
  const onRevealCompleteRef = useRef(onRevealComplete);
  useEffect(() => {
    onProgressRef.current = onProgress;
    onRevealCompleteRef.current = onRevealComplete;
  }, [onProgress, onRevealComplete]);

  const runFxLoop = useCallback(() => {
    if (fxRafRef.current) return;
    const step = () => {
      const fx = fxCanvasRef.current;
      const flakes = flakesRef.current;
      if (!fx || flakes.length === 0) {
        if (fx) {
          const ctx = fx.getContext("2d");
          ctx?.clearRect(0, 0, fx.width, fx.height);
        }
        fxRafRef.current = 0;
        return;
      }
      const ctx = fx.getContext("2d");
      if (!ctx) {
        fxRafRef.current = 0;
        return;
      }
      const { dpr } = sizeRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, sizeRef.current.w, sizeRef.current.h);

      for (let i = flakes.length - 1; i >= 0; i--) {
        const f = flakes[i];
        f.x += f.vx;
        f.y += f.vy;
        f.vy += 0.16; // light gravity for foil shavings
        f.rot += f.vrot;
        f.alpha -= 0.032;
        if (f.alpha <= 0) {
          flakes.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rot);
        ctx.globalAlpha = Math.max(0, f.alpha);
        ctx.fillStyle = f.color;
        ctx.fillRect(-f.size / 2, -f.size / 2, f.size, f.size * 0.65);
        ctx.restore();
      }

      if (flakes.length > 0) {
        fxRafRef.current = requestAnimationFrame(step);
      } else {
        ctx.clearRect(0, 0, sizeRef.current.w, sizeRef.current.h);
        fxRafRef.current = 0;
      }
    };
    fxRafRef.current = requestAnimationFrame(step);
  }, []);

  const spawnFlakes = useCallback(
    (x: number, y: number, count: number) => {
      const palette = FLAKE_COLORS[theme];
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 1 + Math.random() * 3.2;
        flakesRef.current.push({
          x: x + (Math.random() - 0.5) * 14,
          y: y + (Math.random() - 0.5) * 14,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 1.2,
          size: 3 + Math.random() * 4.5,
          rot: Math.random() * Math.PI,
          vrot: (Math.random() - 0.5) * 0.35,
          alpha: 0.95,
          color: palette[Math.floor(Math.random() * palette.length)],
        });
      }
      if (flakesRef.current.length > 140) {
        flakesRef.current.splice(0, flakesRef.current.length - 140);
      }
      runFxLoop();
    },
    [theme, runFxLoop]
  );

  const finishReveal = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    sweepingRef.current = false;
    isDrawingRef.current = false;
    lastPosRef.current = null;
    const canvas = foilCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    }
    onProgressRef.current?.(100);
    onRevealCompleteRef.current();
  }, []);

  const startSweepReveal = useCallback(() => {
    if (completedRef.current || sweepingRef.current) return;
    sweepingRef.current = true;
    isDrawingRef.current = false;
    lastPosRef.current = null;
    playQuickReveal();

    const canvas = foilCanvasRef.current;
    if (!canvas) {
      finishReveal();
      return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      finishReveal();
      return;
    }

    const start = performance.now();
    const duration = 310;
    const { w, h, dpr } = sizeRef.current;
    const maxDiag = w + h + 80;

    const animate = (now: number) => {
      if (completedRef.current) return;
      const t = Math.min(1, (now - start) / duration);
      // Smooth ease-out diagonal curtain wipe
      const eased = 1 - Math.pow(1 - t, 2.2);
      const diag = eased * maxDiag;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "destination-out";
      ctx.beginPath();
      ctx.moveTo(-40, -40);
      ctx.lineTo(diag, -40);
      ctx.lineTo(-40, diag);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Shed sparkles along the diagonal sweep edge
      if (t < 0.92) {
        const edgeFrac = Math.random();
        const sx = Math.max(0, Math.min(w, diag * edgeFrac));
        const sy = Math.max(0, Math.min(h, diag * (1 - edgeFrac)));
        spawnFlakes(sx, sy, 3);
      }

      onProgressRef.current?.(Math.min(99, Math.round(eased * 100)));

      if (t < 1) {
        sweepRafRef.current = requestAnimationFrame(animate);
      } else {
        sweepRafRef.current = 0;
        finishReveal();
      }
    };
    sweepRafRef.current = requestAnimationFrame(animate);
  }, [finishReveal, spawnFlakes]);

  // Paint or resize foil canvas
  const syncCanvas = useCallback(
    (forceRepaint: boolean) => {
      const container = containerRef.current;
      const foil = foilCanvasRef.current;
      const fx = fxCanvasRef.current;
      if (!container || !foil || !fx) return;

      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(rect.width * dpr);
      const targetH = Math.round(rect.height * dpr);
      const sizeChanged = foil.width !== targetW || foil.height !== targetH;

      // Preserve partially scratched bitmap across minor viewport resizes
      let snapshot: HTMLCanvasElement | null = null;
      if (!forceRepaint && sizeChanged && hasScratchedRef.current && foil.width > 0 && foil.height > 0) {
        snapshot = document.createElement("canvas");
        snapshot.width = foil.width;
        snapshot.height = foil.height;
        const sctx = snapshot.getContext("2d");
        sctx?.drawImage(foil, 0, 0);
      }

      if (sizeChanged) {
        foil.width = targetW;
        foil.height = targetH;
        fx.width = targetW;
        fx.height = targetH;
      }
      sizeRef.current = { w: rect.width, h: rect.height, dpr };

      const ctx = foil.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;

      if (revealed) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, foil.width, foil.height);
        return;
      }

      if (snapshot) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, foil.width, foil.height);
        ctx.drawImage(snapshot, 0, 0, foil.width, foil.height);
      } else if (forceRepaint || sizeChanged) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        paintMetallicFoil(ctx, rect.width, rect.height, theme, active);
      }
    },
    [theme, active, revealed]
  );

  // Reset & repaint intact foil whenever a new card starts or theme changes in betting phase
  useEffect(() => {
    if (sweepRafRef.current) {
      cancelAnimationFrame(sweepRafRef.current);
      sweepRafRef.current = 0;
    }
    hasScratchedRef.current = false;
    completedRef.current = revealed;
    sweepingRef.current = false;
    isDrawingRef.current = false;
    lastPosRef.current = null;
    syncCanvas(true);
  }, [cardKey, theme, active, revealed, syncCanvas]);

  // Observe container resize
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver(() => syncCanvas(false));
    ro.observe(container);
    return () => ro.disconnect();
  }, [syncCanvas]);

  // Cleanup animation frames on unmount
  useEffect(() => {
    return () => {
      if (fxRafRef.current) cancelAnimationFrame(fxRafRef.current);
      if (sweepRafRef.current) cancelAnimationFrame(sweepRafRef.current);
    };
  }, []);

  // Trigger quick-reveal sweep when quickRevealNonce increments
  useEffect(() => {
    if (quickRevealNonce !== lastQuickNonceRef.current) {
      lastQuickNonceRef.current = quickRevealNonce;
      if (active && !revealed) {
        startSweepReveal();
      }
    }
  }, [quickRevealNonce, active, revealed, startSweepReveal]);

  const sampleCoverage = useCallback(
    (force = false) => {
      if (completedRef.current || sweepingRef.current) return;
      const now = performance.now();
      if (!force && now - lastSampleTimeRef.current < 75) return;
      lastSampleTimeRef.current = now;

      const foil = foilCanvasRef.current;
      if (!foil || foil.width === 0 || foil.height === 0) return;
      const ctx = foil.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;

      const { width, height } = foil;
      const data = ctx.getImageData(0, 0, width, height).data;
      const stride = Math.max(4, Math.round(8 * sizeRef.current.dpr));

      let cleared = 0;
      let total = 0;
      for (let y = 0; y < height; y += stride) {
        const rowOffset = y * width * 4;
        for (let x = 0; x < width; x += stride) {
          total++;
          if (data[rowOffset + x * 4 + 3] < 40) cleared++;
        }
      }

      if (total === 0) return;
      const ratio = cleared / total;
      onProgressRef.current?.(Math.min(100, Math.round(ratio * 100)));

      if (ratio >= AUTO_REVEAL_THRESHOLD) {
        startSweepReveal();
      }
    },
    [startSweepReveal]
  );

  const scratchAt = useCallback(
    (x: number, y: number, from: { x: number; y: number } | null) => {
      const foil = foilCanvasRef.current;
      if (!foil) return;
      const ctx = foil.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;

      const { w, dpr } = sizeRef.current;
      const radius = Math.max(22, Math.min(34, w * 0.068));

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "destination-out";

      if (from) {
        ctx.lineWidth = radius * 2;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(x, y);
        ctx.stroke();
      }

      // Main circular rub + tiny organic edge dabs so it looks like scraped latex/foil
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < 3; i++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = radius * (0.65 + Math.random() * 0.45);
        ctx.beginPath();
        ctx.arc(x + Math.cos(ang) * dist, y + Math.sin(ang) * dist, radius * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      hasScratchedRef.current = true;
      spawnFlakes(x, y, from ? 2 : 5);

      const now = performance.now();
      if (now - lastSoundTimeRef.current > 62) {
        lastSoundTimeRef.current = now;
        playScratch();
      }
    },
    [spawnFlakes]
  );

  const getLocalPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!active || revealed || completedRef.current || sweepingRef.current) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const pos = getLocalPos(e);
    isDrawingRef.current = true;
    lastPosRef.current = pos;
    scratchAt(pos.x, pos.y, null);
    sampleCoverage(false);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !active || revealed || completedRef.current || sweepingRef.current) {
      return;
    }
    e.preventDefault();
    const pos = getLocalPos(e);
    const prev = lastPosRef.current;
    if (prev && Math.hypot(pos.x - prev.x, pos.y - prev.y) < 2) return;
    scratchAt(pos.x, pos.y, prev);
    lastPosRef.current = pos;
    sampleCoverage(false);
  };

  const handlePointerEnd = () => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    lastPosRef.current = null;
    sampleCoverage(true);
  };

  return (
    <div
      ref={containerRef}
      className={`absolute inset-0 rounded-2xl overflow-hidden transition-opacity duration-300 ${
        revealed ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      {/* Metallic foil layer */}
      <canvas
        ref={foilCanvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        style={{ touchAction: "none" }}
        className={`absolute inset-0 w-full h-full select-none ${
          active ? "cursor-crosshair" : "cursor-default"
        }`}
      />
      {/* Metallic dust shavings overlay */}
      <canvas
        ref={fxCanvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none select-none"
      />
    </div>
  );
}
