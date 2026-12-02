/**
 * Rich 2.5D HTML5 Canvas renderer for the Coin Pusher (Arcade Dozer) cabinet.
 */
import {
  BACK_WALL_Y,
  CANVAS_H,
  CANVAS_W,
  DECK_LEFT,
  DECK_RIGHT,
  DECK_W,
  DROP_Y,
  FRONT_EDGE_Y,
  GUTTER_START_Y,
  PusherItem,
  PusherState,
  TRAY_Y,
  WALLS_BONUS_DURATION,
} from "@/lib/coinPusher";

export function renderCoinPusher(ctx: CanvasRenderingContext2D, state: PusherState) {
  ctx.save();

  // Mechanical cabinet rattle on Nudge
  if (state.shakeTimer > 0) {
    const mag = (state.shakeTimer / 0.32) * 5.5;
    ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
  }

  // 1. Cabinet outer casing
  const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
  bg.addColorStop(0, "#1c1208");
  bg.addColorStop(0.5, "#140b06");
  bg.addColorStop(1, "#090604");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // 2. Top arcade marquee + chase lights
  drawMarquee(ctx, state);

  // 3. Lower playfield surface (rich casino felt + spotlight)
  drawLowerDeck(ctx, state);

  // 4. Lower-tier & falling-to-win items (sorted back-to-front by Y for natural 2.5D overlap)
  const lowerItems = state.items
    .filter(i => i.tier === "lower" || i.tier === "falling")
    .sort((a, b) => a.y - b.y);
  for (const item of lowerItems) {
    drawItem(ctx, item, state.time);
  }

  // 5. Front payout chute & chrome lip overlay (gives depth as coins tumble over)
  drawFrontChute(ctx, state);

  // 6. Moving upper pusher shelf (drawn over lower deck, under upper-tier coins)
  drawPusherShelf(ctx, state);

  // 7. Upper-tier coins riding on the pusher shelf
  const upperItems = state.items
    .filter(i => i.tier === "upper")
    .sort((a, b) => a.y - b.y);
  for (const item of upperItems) {
    drawItem(ctx, item, state.time);
  }

  // 8. Fixed backstop glass wall & aimable coin dispenser nozzle
  drawBackWallAndDispenser(ctx, state);

  // 9. Side rails & active Fever laser walls
  drawSideRails(ctx, state);

  // 10. Sparks & floating win popups
  drawEffects(ctx, state);

  ctx.restore();
}

function drawMarquee(ctx: CanvasRenderingContext2D, state: PusherState) {
  const fever = state.wallsTimer > 0;

  // Marquee header box
  const grad = ctx.createLinearGradient(0, 4, 0, 56);
  grad.addColorStop(0, fever ? "#581c87" : "#451a03");
  grad.addColorStop(0.5, fever ? "#3b0764" : "#291002");
  grad.addColorStop(1, "#140a04");
  ctx.fillStyle = grad;
  ctx.fillRect(16, 6, CANVAS_W - 32, 48);

  ctx.strokeStyle = fever ? "#e879f9" : "#d97706";
  ctx.lineWidth = 3;
  ctx.strokeRect(16, 6, CANVAS_W - 32, 48);

  // Animated chase bulbs along top and bottom of marquee
  const bulbCount = 19;
  const tick = Math.floor(state.time * (fever ? 10 : 4));
  for (let i = 0; i < bulbCount; i++) {
    const bx = 30 + (i / (bulbCount - 1)) * (CANVAS_W - 60);
    const lit = (i + tick) % 3 === 0;
    const color = fever
      ? (i % 2 === 0 ? "#f0abfc" : "#fde047")
      : (i % 2 === 0 ? "#fde047" : "#fb923c");
    for (const by of [12, 48]) {
      ctx.beginPath();
      ctx.arc(bx, by, lit ? 3.2 : 2.1, 0, Math.PI * 2);
      ctx.fillStyle = lit ? color : "#3f2e18";
      ctx.fill();
      if (lit) {
        ctx.beginPath();
        ctx.arc(bx, by, 6, 0, Math.PI * 2);
        ctx.fillStyle = fever ? "rgba(232,121,249,0.28)" : "rgba(250,204,21,0.28)";
        ctx.fill();
      }
    }
  }

  // Title text
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 18px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillStyle = fever ? "#f5d0fe" : "#fde047";
  ctx.fillText(
    fever ? `★ 777 FEVER — SIDE WALLS ${Math.ceil(state.wallsTimer)}s ★` : "★ COIN DOZER 777 ★",
    CANVAS_W / 2,
    30
  );
}

function drawLowerDeck(ctx: CanvasRenderingContext2D, state: PusherState) {
  // Recessed felt bed
  const bedGrad = ctx.createRadialGradient(
    CANVAS_W / 2, 340, 30,
    CANVAS_W / 2, 340, 290
  );
  bedGrad.addColorStop(0, "#3d1218");
  bedGrad.addColorStop(0.65, "#230a0e");
  bedGrad.addColorStop(1, "#120507");
  ctx.fillStyle = bedGrad;
  ctx.fillRect(DECK_LEFT, BACK_WALL_Y, DECK_W, FRONT_EDGE_Y - BACK_WALL_Y);

  // Subtle metallic lane lines to help aim drops
  ctx.strokeStyle = "rgba(250, 204, 21, 0.08)";
  ctx.lineWidth = 1;
  for (let i = 1; i < 5; i++) {
    const lx = DECK_LEFT + (DECK_W / 5) * i;
    ctx.beginPath();
    ctx.moveTo(lx, BACK_WALL_Y);
    ctx.lineTo(lx, FRONT_EDGE_Y);
    ctx.stroke();
  }

  // Subtle horizontal depth ribs on the lower deck
  ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
  for (let y = 285; y < FRONT_EDGE_Y; y += 38) {
    ctx.beginPath();
    ctx.moveTo(DECK_LEFT + 6, y);
    ctx.lineTo(DECK_RIGHT - 6, y);
    ctx.stroke();
  }

  // Side corner gutter slots (visual house drain indicators when walls are down)
  const wallsUp = state.wallsTimer > 0;
  for (const side of ["left", "right"] as const) {
    const gx = side === "left" ? DECK_LEFT - 26 : DECK_RIGHT;
    ctx.fillStyle = wallsUp ? "#2e1065" : "#0b0405";
    ctx.fillRect(gx, GUTTER_START_Y, 26, FRONT_EDGE_Y - GUTTER_START_Y);
    ctx.strokeStyle = wallsUp ? "#e879f9" : "#7f1d1d";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(gx, GUTTER_START_Y, 26, FRONT_EDGE_Y - GUTTER_START_Y);

    ctx.save();
    ctx.translate(gx + 13, (GUTTER_START_Y + FRONT_EDGE_Y) / 2);
    ctx.rotate(side === "left" ? -Math.PI / 2 : Math.PI / 2);
    ctx.font = "700 9px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = wallsUp ? "#f0abfc" : "rgba(248, 113, 113, 0.65)";
    ctx.fillText(wallsUp ? "BLOCKED" : "DRAIN", 0, 0);
    ctx.restore();
  }

  // Front payout tray pit below FRONT_EDGE_Y
  const pitGrad = ctx.createLinearGradient(0, FRONT_EDGE_Y, 0, CANVAS_H);
  pitGrad.addColorStop(0, "#051a11");
  pitGrad.addColorStop(0.45, "#07291b");
  pitGrad.addColorStop(1, "#020d08");
  ctx.fillStyle = pitGrad;
  ctx.fillRect(DECK_LEFT - 8, FRONT_EDGE_Y, DECK_W + 16, CANVAS_H - FRONT_EDGE_Y - 10);
}

function drawFrontChute(ctx: CanvasRenderingContext2D, state: PusherState) {
  // Glowing golden-emerald edge rail right at FRONT_EDGE_Y
  const lipGrad = ctx.createLinearGradient(0, FRONT_EDGE_Y - 4, 0, FRONT_EDGE_Y + 8);
  lipGrad.addColorStop(0, "#fef08a");
  lipGrad.addColorStop(0.5, "#d97706");
  lipGrad.addColorStop(1, "#78350f");
  ctx.fillStyle = lipGrad;
  ctx.fillRect(DECK_LEFT - 4, FRONT_EDGE_Y - 3, DECK_W + 8, 8);

  // Subtle pulsing emerald glow inside win chute
  const glowAlpha = 0.14 + 0.06 * Math.sin(state.time * 3);
  const chuteGlow = ctx.createLinearGradient(0, FRONT_EDGE_Y + 5, 0, TRAY_Y);
  chuteGlow.addColorStop(0, `rgba(16, 185, 129, ${glowAlpha})`);
  chuteGlow.addColorStop(1, "rgba(16, 185, 129, 0)");
  ctx.fillStyle = chuteGlow;
  ctx.fillRect(DECK_LEFT, FRONT_EDGE_Y + 5, DECK_W, TRAY_Y - FRONT_EDGE_Y);

  // Win tray label
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 12px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillStyle = "rgba(110, 231, 183, 0.55)";
  ctx.fillText("▼  WIN PAYOUT CHUTE  ▼", CANVAS_W / 2, TRAY_Y - 12);

  // Bottom chrome trim
  ctx.strokeStyle = "#92400e";
  ctx.lineWidth = 3;
  ctx.strokeRect(DECK_LEFT - 8, FRONT_EDGE_Y, DECK_W + 16, CANVAS_H - FRONT_EDGE_Y - 10);
}

function drawPusherShelf(ctx: CanvasRenderingContext2D, state: PusherState) {
  const py = state.pusherY;

  // Cast shadow onto lower playfield beneath pusher lip
  const shadow = ctx.createLinearGradient(0, py, 0, py + 24);
  shadow.addColorStop(0, "rgba(0, 0, 0, 0.65)");
  shadow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = shadow;
  ctx.fillRect(DECK_LEFT, py, DECK_W, 24);

  // Upper moving steel shelf deck
  const shelfGrad = ctx.createLinearGradient(0, BACK_WALL_Y, 0, py);
  shelfGrad.addColorStop(0, "#334155");
  shelfGrad.addColorStop(0.55, "#475569");
  shelfGrad.addColorStop(0.9, "#64748b");
  shelfGrad.addColorStop(1, "#94a3b8");
  ctx.fillStyle = shelfGrad;
  ctx.fillRect(DECK_LEFT, BACK_WALL_Y, DECK_W, Math.max(0, py - BACK_WALL_Y));

  // Brushed horizontal metal grooves moving with the pusher
  ctx.strokeStyle = "rgba(255, 255, 255, 0.09)";
  ctx.lineWidth = 1;
  for (let offset = 18; offset < py - BACK_WALL_Y - 12; offset += 18) {
    const gy = py - offset;
    ctx.beginPath();
    ctx.moveTo(DECK_LEFT + 6, gy);
    ctx.lineTo(DECK_RIGHT - 6, gy);
    ctx.stroke();
  }

  // Thick front pusher bumper wall (brass & gold bevel)
  const bumperH = 12;
  const bumperGrad = ctx.createLinearGradient(0, py - bumperH, 0, py);
  bumperGrad.addColorStop(0, "#fde047");
  bumperGrad.addColorStop(0.45, "#d97706");
  bumperGrad.addColorStop(1, "#78350f");
  ctx.fillStyle = bumperGrad;
  ctx.fillRect(DECK_LEFT, py - bumperH, DECK_W, bumperH);

  // Specular highlight along pusher front edge
  ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
  ctx.fillRect(DECK_LEFT + 2, py - bumperH, DECK_W - 4, 2);

  // Pusher rivets
  ctx.fillStyle = "#451a03";
  for (let rx = DECK_LEFT + 22; rx <= DECK_RIGHT - 22; rx += 54) {
    ctx.beginPath();
    ctx.arc(rx, py - bumperH / 2, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBackWallAndDispenser(ctx: CanvasRenderingContext2D, state: PusherState) {
  // Top dispenser rail housing
  const railGrad = ctx.createLinearGradient(0, 58, 0, BACK_WALL_Y);
  railGrad.addColorStop(0, "#1f2937");
  railGrad.addColorStop(0.5, "#111827");
  railGrad.addColorStop(1, "#090d16");
  ctx.fillStyle = railGrad;
  ctx.fillRect(DECK_LEFT - 10, 58, DECK_W + 20, BACK_WALL_Y - 58);

  // Lane markers [1]..[5] along the rail for arcade button users
  ctx.font = "700 10px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 0; i < 5; i++) {
    const lx = DECK_LEFT + (DECK_W / 5) * (i + 0.5);
    ctx.fillStyle = "rgba(250, 204, 21, 0.35)";
    ctx.fillText(`[${i + 1}]`, lx, 71);
  }

  // Fixed acrylic/brass backstop bar that scrapes coins off the retreating pusher
  const barGrad = ctx.createLinearGradient(0, BACK_WALL_Y - 6, 0, BACK_WALL_Y + 3);
  barGrad.addColorStop(0, "#fbbf24");
  barGrad.addColorStop(0.5, "#b45309");
  barGrad.addColorStop(1, "#451a03");
  ctx.fillStyle = barGrad;
  ctx.fillRect(DECK_LEFT - 4, BACK_WALL_Y - 5, DECK_W + 8, 7);

  // Aiming beam down to drop target
  const ax = state.aimX;
  ctx.save();
  ctx.setLineDash([4, 5]);
  ctx.strokeStyle = "rgba(250, 204, 21, 0.32)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(ax, BACK_WALL_Y + 2);
  ctx.lineTo(ax, DROP_Y + 14);
  ctx.stroke();
  ctx.restore();

  // Target reticle ring on the drop zone
  ctx.beginPath();
  ctx.arc(ax, DROP_Y, 16, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(250, 204, 21, 0.35)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Sliding metallic coin dispenser carriage
  const recoil = Math.max(0, 1 - (state.time - state.lastDropAt) * 7) * 5;
  const nozzleY = 84 + recoil;
  ctx.fillStyle = "#334155";
  ctx.strokeStyle = "#facc15";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(ax - 24, nozzleY - 12, 48, 22, 6);
  ctx.fill();
  ctx.stroke();

  // Coin peeking out of the dispenser slot
  ctx.beginPath();
  ctx.arc(ax, nozzleY + 10, 11, 0, Math.PI);
  ctx.fillStyle = "#facc15";
  ctx.fill();
  ctx.strokeStyle = "#a16207";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Dispenser center arrow
  ctx.fillStyle = "#fef08a";
  ctx.beginPath();
  ctx.moveTo(ax - 5, nozzleY - 4);
  ctx.lineTo(ax + 5, nozzleY - 4);
  ctx.lineTo(ax, nozzleY + 3);
  ctx.closePath();
  ctx.fill();
}

function drawSideRails(ctx: CanvasRenderingContext2D, state: PusherState) {
  const wallsUp = state.wallsTimer > 0;
  const railH = GUTTER_START_Y - BACK_WALL_Y;

  // Solid brass side walls above gutter zone
  for (const rx of [DECK_LEFT - 10, DECK_RIGHT]) {
    const rg = ctx.createLinearGradient(rx, 0, rx + 10, 0);
    rg.addColorStop(0, "#78350f");
    rg.addColorStop(0.5, "#f59e0b");
    rg.addColorStop(1, "#78350f");
    ctx.fillStyle = rg;
    ctx.fillRect(rx, BACK_WALL_Y - 5, 10, railH + 5);
  }

  // Animated neon Side Wall guards over the corner gutters during 777 Fever
  if (wallsUp) {
    const frac = state.wallsTimer / WALLS_BONUS_DURATION;
    const pulse = 0.75 + 0.25 * Math.sin(state.time * 12);
    for (const rx of [DECK_LEFT - 6, DECK_RIGHT]) {
      ctx.save();
      ctx.shadowColor = "#e879f9";
      ctx.shadowBlur = 14 * pulse;
      ctx.fillStyle = `rgba(240, 171, 252, ${0.85 * pulse})`;
      ctx.fillRect(rx, GUTTER_START_Y, 6, (FRONT_EDGE_Y - GUTTER_START_Y) * Math.min(1, frac * 8));
      ctx.restore();
    }
  }
}

function drawItem(ctx: CanvasRenderingContext2D, item: PusherItem, time: number) {
  ctx.save();

  // Falling shrink/fade animation
  let alpha = 1;
  let scale = 1 + item.dropZ * 0.008;
  let tilt = 0;

  if (item.tier === "falling") {
    alpha = Math.max(0, 1 - item.fallProgress * 0.85);
    scale = Math.max(0.65, 1 - item.fallProgress * 0.25);
  } else if (item.tier === "lower" && item.y > FRONT_EDGE_Y - item.r * 0.8) {
    // Subtle teeter over the front edge!
    const over = Math.max(0, (item.y - (FRONT_EDGE_Y - item.r * 0.8)) / (item.r * 1.1));
    tilt = over * 0.14;
  }

  ctx.globalAlpha = alpha;
  const drawX = item.x;
  const drawY = item.y - item.dropZ;

  // Drop shadow on deck
  ctx.beginPath();
  ctx.ellipse(
    item.x + 2,
    item.y + 4 + item.dropZ * 0.15,
    item.r * (0.98 - item.dropZ * 0.004),
    item.r * (0.92 - item.dropZ * 0.004),
    0, 0, Math.PI * 2
  );
  ctx.fillStyle = `rgba(0, 0, 0, ${Math.max(0.18, 0.48 - item.dropZ * 0.008)})`;
  ctx.fill();

  ctx.translate(drawX, drawY);
  ctx.scale(scale, scale * (1 - tilt));

  const shimmer = 0.5 + 0.5 * Math.sin(time * 3.5 + item.shimmerOffset);

  if (item.kind === "goldbar") {
    drawGoldBar(ctx, item.r, shimmer);
  } else if (item.kind === "sapphire") {
    drawSapphireGem(ctx, item.r, shimmer);
  } else if (item.kind === "ruby") {
    drawCasinoChip(ctx, item.r, "#dc2626", "#991b1b", "#fecaca", "5×");
  } else if (item.kind === "bonus777") {
    drawBonus777(ctx, item.r, shimmer);
  } else if (item.kind === "silver") {
    drawMetalCoin(ctx, item.r, "#f8fafc", "#cbd5e1", "#64748b", "#334155", "2×", shimmer);
  } else {
    drawMetalCoin(ctx, item.r, "#fef08a", "#facc15", "#ca8a04", "#854d0e", "$", shimmer);
  }

  ctx.restore();
}

function drawMetalCoin(
  ctx: CanvasRenderingContext2D,
  r: number,
  light: string,
  mid: string,
  dark: string,
  rim: string,
  symbol: string,
  shimmer: number
) {
  // 2.5D coin thickness edge
  ctx.beginPath();
  ctx.arc(0, 3.2, r, 0, Math.PI * 2);
  ctx.fillStyle = rim;
  ctx.fill();

  // Metallic face gradient
  const g = ctx.createRadialGradient(-r * 0.32, -r * 0.35, r * 0.1, 0, 0, r);
  g.addColorStop(0, light);
  g.addColorStop(0.55, mid);
  g.addColorStop(1, dark);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = light;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Inner embossed ring
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.74, 0, Math.PI * 2);
  ctx.strokeStyle = rim;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Embossed center symbol
  ctx.fillStyle = rim;
  ctx.font = `900 ${Math.round(r * 0.78)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(symbol, 0, 0.8);

  // Specular glint
  ctx.beginPath();
  ctx.arc(-r * 0.34, -r * 0.34, r * 0.24, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(255, 255, 255, ${0.22 + shimmer * 0.25})`;
  ctx.fill();
}

function drawCasinoChip(
  ctx: CanvasRenderingContext2D,
  r: number,
  body: string,
  rim: string,
  accent: string,
  label: string
) {
  ctx.beginPath();
  ctx.arc(0, 3.5, r, 0, Math.PI * 2);
  ctx.fillStyle = "#450a0a";
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = body;
  ctx.fill();

  // 6 white edge stripes around the casino chip
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3.5;
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    ctx.beginPath();
    ctx.arc(0, 0, r - 2, a - 0.14, a + 0.14);
    ctx.stroke();
  }

  // Center inlay
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
  ctx.fillStyle = rim;
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.font = `900 ${Math.round(r * 0.65)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 0, 0.5);
}

function drawSapphireGem(ctx: CanvasRenderingContext2D, r: number, shimmer: number) {
  // 8-sided faceted gem
  const drawOct = (oy: number, rad: number) => {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad + oy;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  };

  drawOct(3.8, r);
  ctx.fillStyle = "#0c4a6e";
  ctx.fill();

  drawOct(0, r);
  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
  g.addColorStop(0, "#e0f2fe");
  g.addColorStop(0.45, "#38bdf8");
  g.addColorStop(1, "#0369a1");
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = "#bae6fd";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Inner facet table
  drawOct(0, r * 0.58);
  ctx.fillStyle = `rgba(224, 242, 254, ${0.28 + shimmer * 0.2})`;
  ctx.fill();

  ctx.fillStyle = "#082f49";
  ctx.font = `900 ${Math.round(r * 0.54)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("10×", 0, 0.5);
}

function drawGoldBar(ctx: CanvasRenderingContext2D, r: number, shimmer: number) {
  const w = r * 1.85;
  const h = r * 1.15;

  // Base shadow / thickness
  ctx.fillStyle = "#713f12";
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2 + 4, w, h, 5);
  ctx.fill();

  // Outer beveled gold ingot
  const g = ctx.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
  g.addColorStop(0, "#fef9c3");
  g.addColorStop(0.35, "#facc15");
  g.addColorStop(0.7, "#eab308");
  g.addColorStop(1, "#a16207");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, 5);
  ctx.fill();
  ctx.strokeStyle = "#fef08a";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Inner stamped top face
  ctx.fillStyle = `rgba(254, 240, 138, ${0.28 + shimmer * 0.25})`;
  ctx.beginPath();
  ctx.roundRect(-w * 0.38, -h * 0.34, w * 0.76, h * 0.68, 3);
  ctx.fill();

  ctx.fillStyle = "#713f12";
  ctx.font = `900 ${Math.round(r * 0.56)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("25×", 0, 0.5);
}

function drawBonus777(ctx: CanvasRenderingContext2D, r: number, shimmer: number) {
  // Glowing halo
  ctx.beginPath();
  ctx.arc(0, 0, r + 4, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(232, 121, 249, ${0.18 + shimmer * 0.22})`;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 3.5, r, 0, Math.PI * 2);
  ctx.fillStyle = "#4a044e";
  ctx.fill();

  const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 2, 0, 0, r);
  g.addColorStop(0, "#f5d0fe");
  g.addColorStop(0.45, "#c026d3");
  g.addColorStop(1, "#701a75");
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = "#fde047";
  ctx.lineWidth = 2.2;
  ctx.stroke();

  ctx.fillStyle = "#fef08a";
  ctx.font = `900 ${Math.round(r * 0.56)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("777", 0, 0.5);
}

function drawEffects(ctx: CanvasRenderingContext2D, state: PusherState) {
  // Sparks
  for (const p of state.sparks) {
    const a = Math.max(0, 1 - p.life / p.maxLife);
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Floating payout numbers
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const t of state.texts) {
    const a = Math.max(0, 1 - Math.pow(t.life / t.maxLife, 1.8));
    ctx.globalAlpha = a;
    ctx.font = t.large
      ? "900 18px ui-monospace, SFMono-Regular, Menlo, monospace"
      : "900 14px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(0, 0, 0, 0.85)";
    ctx.strokeText(t.text, t.x, t.y);
    ctx.fillStyle = t.color;
    ctx.fillText(t.text, t.x, t.y);
  }
  ctx.globalAlpha = 1;
}
