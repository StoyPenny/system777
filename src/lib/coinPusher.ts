/**
 * Coin Pusher (Arcade Dozer) 2.5D physics & game simulation.
 * Pure TypeScript — zero React dependencies so it runs cleanly inside requestAnimationFrame.
 */

export const CANVAS_W = 640;
export const CANVAS_H = 560;

export const DECK_LEFT = 76;
export const DECK_RIGHT = 564;
export const DECK_W = DECK_RIGHT - DECK_LEFT;

export const BACK_WALL_Y = 104;
export const DROP_Y = 128;
export const PUSHER_MIN_Y = 156;
export const PUSHER_MAX_Y = 264;
export const PUSHER_PERIOD = 3.2; // seconds per full back-and-forth stroke

export const GUTTER_START_Y = 372;
export const FRONT_EDGE_Y = 474;
export const TRAY_Y = 542;

export const MAX_ACTIVE_ITEMS = 78;
export const NUDGE_COOLDOWN = 8; // seconds
export const WALLS_BONUS_DURATION = 12; // seconds

export const STAKE_OPTIONS = [1, 5, 10, 25, 50, 100] as const;

export type ItemKind = "coin" | "silver" | "ruby" | "sapphire" | "goldbar" | "bonus777";
export type ItemTier = "upper" | "lower" | "falling";

export interface ItemSpec {
  kind: ItemKind;
  r: number;
  mass: number;
  valueMult: number;
  label: string;
  isPrize: boolean;
}

export const ITEM_SPECS: Record<ItemKind, ItemSpec> = {
  coin:     { kind: "coin",     r: 18.5, mass: 1.0,  valueMult: 1,  label: "GOLD COIN",    isPrize: false },
  silver:   { kind: "silver",   r: 20.5, mass: 1.2,  valueMult: 2,  label: "SILVER TOKEN", isPrize: true },
  ruby:     { kind: "ruby",     r: 21.5, mass: 1.35, valueMult: 5,  label: "RUBY CHIP",    isPrize: true },
  sapphire: { kind: "sapphire", r: 22.5, mass: 1.5,  valueMult: 10, label: "SAPPHIRE GEM", isPrize: true },
  goldbar:  { kind: "goldbar",  r: 24.5, mass: 2.0,  valueMult: 25, label: "GOLD BULLION", isPrize: true },
  bonus777: { kind: "bonus777", r: 21.5, mass: 1.3,  valueMult: 3,  label: "777 FEVER",    isPrize: true },
};

export interface PusherItem {
  id: number;
  kind: ItemKind;
  tier: ItemTier;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  mass: number;
  credits: number;
  angle: number;
  spin: number;
  /** Visual height above its deck surface (for drop-in bounce) */
  dropZ: number;
  dropVz: number;
  /** Falling state once pushed off front lip or side gutter */
  fallProgress: number;
  fallTarget: "win" | "gutter" | null;
  shimmerOffset: number;
}

export interface FloatingText {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  large?: boolean;
}

export interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
  size: number;
}

export interface StepEvents {
  collected: { kind: ItemKind; credits: number; label: string; isPrize: boolean }[];
  gutterLost: number;
  clinked: boolean;
  feverTriggered: boolean;
}

export interface PusherState {
  stake: number;
  time: number;
  pusherY: number;
  pusherVelY: number;
  aimX: number;
  items: PusherItem[];
  texts: FloatingText[];
  sparks: Spark[];
  nextId: number;
  dropsCount: number;
  wallsTimer: number;
  nudgeCooldown: number;
  shakeTimer: number;
  pendingBonusDrops: number;
  bonusDropDelay: number;
  lastDropAt: number;
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function makeItem(
  state: PusherState,
  kind: ItemKind,
  tier: ItemTier,
  x: number,
  y: number,
  dropZ = 0
): PusherItem {
  const spec = ITEM_SPECS[kind];
  return {
    id: state.nextId++,
    kind,
    tier,
    x,
    y,
    vx: 0,
    vy: 0,
    r: spec.r,
    mass: spec.mass,
    credits: state.stake * spec.valueMult,
    angle: Math.random() * Math.PI * 2,
    spin: (Math.random() - 0.5) * 0.6,
    dropZ,
    dropVz: 0,
    fallProgress: 0,
    fallTarget: null,
    shimmerOffset: Math.random() * Math.PI * 2,
  };
}

export function pusherPositionAt(t: number): { y: number; velY: number } {
  const omega = (Math.PI * 2) / PUSHER_PERIOD;
  const amp = (PUSHER_MAX_Y - PUSHER_MIN_Y) / 2;
  const mid = (PUSHER_MAX_Y + PUSHER_MIN_Y) / 2;
  const y = mid - amp * Math.cos(omega * t);
  const velY = amp * omega * Math.sin(omega * t);
  return { y, velY };
}

/** Create a freshly stocked Coin Pusher cabinet scaled to the chosen credit stake. */
export function createInitialState(stake: number): PusherState {
  const { y, velY } = pusherPositionAt(0);
  const state: PusherState = {
    stake,
    time: 0,
    pusherY: y,
    pusherVelY: velY,
    aimX: CANVAS_W / 2,
    items: [],
    texts: [],
    sparks: [],
    nextId: 1,
    dropsCount: 0,
    wallsTimer: 0,
    nudgeCooldown: 0,
    shakeTimer: 0,
    pendingBonusDrops: 0,
    bonusDropDelay: 0,
    lastDropAt: -1,
  };

  // Seed upper pusher shelf with coins ready to tumble over on retraction
  for (let i = 0; i < 9; i++) {
    const x = DECK_LEFT + 44 + (i / 8) * (DECK_W - 88) + (Math.random() - 0.5) * 16;
    const iy = BACK_WALL_Y + 24 + (i % 2) * 16;
    state.items.push(makeItem(state, "coin", "upper", x, iy, 0));
  }

  // Seed lower playfield with inviting rows of gold coins
  const rows = [
    { y: 288, count: 9 },
    { y: 332, count: 9 },
    { y: 376, count: 9 },
    { y: 420, count: 8 },
    { y: 454, count: 6 }, // tantalizingly close to the front ledge!
  ];
  for (const row of rows) {
    for (let i = 0; i < row.count; i++) {
      const margin = row.y > 430 ? 64 : 42;
      const frac = row.count === 1 ? 0.5 : i / (row.count - 1);
      const x = DECK_LEFT + margin + frac * (DECK_W - margin * 2) + (Math.random() - 0.5) * 18;
      const iy = row.y + (Math.random() - 0.5) * 12;
      state.items.push(makeItem(state, "coin", "lower", x, iy, 0));
    }
  }

  // Place featured prizes & 777 Fever token across the deck
  state.items.push(makeItem(state, "silver", "lower", DECK_LEFT + 135, 392, 0));
  state.items.push(makeItem(state, "ruby", "lower", CANVAS_W / 2 - 75, 356, 0));
  state.items.push(makeItem(state, "sapphire", "lower", CANVAS_W / 2 + 45, 316, 0));
  state.items.push(makeItem(state, "goldbar", "lower", CANVAS_W / 2 - 12, 276, 0));
  state.items.push(makeItem(state, "bonus777", "lower", CANVAS_W / 2 + 92, 384, 0));

  // Silently resolve initial overlaps without advancing the pusher clock
  for (let iter = 0; iter < 30; iter++) {
    resolveCollisions(state, true);
  }
  for (const item of state.items) {
    item.vx = 0;
    item.vy = 0;
  }

  return state;
}

/** Spawn a new player coin from the dispenser at `x` (returns the dropped item or null if throttled). */
export function dropPlayerCoin(state: PusherState, x: number): PusherItem | null {
  const minX = DECK_LEFT + 26;
  const maxX = DECK_RIGHT - 26;
  const clampedX = clamp(x, minX, maxX);
  state.aimX = clampedX;
  state.lastDropAt = state.time;
  state.dropsCount++;

  const jitterX = (Math.random() - 0.5) * 6;
  const startY = DROP_Y + (Math.random() - 0.5) * 4;
  const tier: ItemTier = startY < state.pusherY - 6 ? "upper" : "lower";
  const coin = makeItem(state, "coin", tier, clamp(clampedX + jitterX, minX, maxX), startY, 34);
  coin.vy = 26 + Math.random() * 14;
  coin.vx = (Math.random() - 0.5) * 18;
  state.items.push(coin);

  // Periodically replenish special prizes onto the upper shelf so the machine stays rich
  const activeCount = state.items.filter(i => i.tier !== "falling").length;
  if (activeCount < MAX_ACTIVE_ITEMS) {
    maybeSpawnPrize(state);
  }

  return coin;
}

function maybeSpawnPrize(state: PusherState) {
  const countKind = (k: ItemKind) => state.items.filter(i => i.kind === k && i.tier !== "falling").length;
  const spawnX = DECK_LEFT + 70 + Math.random() * (DECK_W - 140);
  const spawnY = BACK_WALL_Y + 26;

  // Tuned spawn rhythm balances excitement with ~94–98% long-run return
  if (state.dropsCount % 95 === 0 && countKind("goldbar") < 1) {
    const bar = makeItem(state, "goldbar", "upper", spawnX, spawnY, 40);
    state.items.push(bar);
    addText(state, spawnX, spawnY + 12, "GOLD BAR DROPPED!", "#facc15", true);
  } else if (state.dropsCount % 45 === 0 && countKind("bonus777") < 1) {
    const tok = makeItem(state, "bonus777", "upper", spawnX, spawnY, 40);
    state.items.push(tok);
    addText(state, spawnX, spawnY + 12, "777 TOKEN!", "#e879f9", false);
  } else if (state.dropsCount % 55 === 0 && countKind("sapphire") < 1) {
    state.items.push(makeItem(state, "sapphire", "upper", spawnX, spawnY, 40));
  } else if (state.dropsCount % 32 === 0 && countKind("ruby") < 2) {
    state.items.push(makeItem(state, "ruby", "upper", spawnX, spawnY, 40));
  } else if (state.dropsCount % 16 === 0 && countKind("silver") < 2) {
    state.items.push(makeItem(state, "silver", "upper", spawnX, spawnY, 40));
  }
}

/** Apply a gentle mechanical cabinet nudge (with cooldown so it's fun, not an exploit). */
export function nudgeCabinet(state: PusherState): boolean {
  if (state.nudgeCooldown > 0) return false;
  state.nudgeCooldown = NUDGE_COOLDOWN;
  state.shakeTimer = 0.32;
  for (const item of state.items) {
    if (item.tier === "falling") continue;
    item.vy += 45 + Math.random() * 45;
    item.vx += (Math.random() - 0.5) * 70;
    item.dropZ = Math.max(item.dropZ, 3 + Math.random() * 4);
  }
  addText(state, CANVAS_W / 2, 340, "NUDGE!", "#fde047", true);
  return true;
}

function addText(state: PusherState, x: number, y: number, text: string, color: string, large = false) {
  state.texts.push({ id: state.nextId++, x, y, text, color, life: 0, maxLife: large ? 1.5 : 1.15, large });
}

function addSparks(state: PusherState, x: number, y: number, color: string, count: number) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = 45 + Math.random() * 140;
    state.sparks.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd - 40,
      color,
      life: 0,
      maxLife: 0.45 + Math.random() * 0.35,
      size: 2.5 + Math.random() * 3,
    });
  }
}

function resolveCollisions(state: PusherState, silent = false): boolean {
  let clinked = false;
  const active = state.items.filter(i => i.tier !== "falling");

  // 6 relaxation passes propagate pusher forces smoothly through chains of coins
  for (let pass = 0; pass < 6; pass++) {
    for (let i = 0; i < active.length; i++) {
      const a = active[i];
      for (let j = i + 1; j < active.length; j++) {
        const b = active[j];
        if (a.tier !== b.tier) continue;

        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distSq = dx * dx + dy * dy;
        const minDist = a.r + b.r;

        if (distSq < minDist * minDist) {
          if (distSq < 0.0001) {
            dx = (Math.random() - 0.5) * 0.5;
            dy = 0.5;
            distSq = dx * dx + dy * dy;
          }
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = minDist - dist;

          const invA = 1 / a.mass;
          const invB = 1 / b.mass;
          const invSum = invA + invB;

          a.x -= nx * overlap * (invA / invSum);
          a.y -= ny * overlap * (invA / invSum);
          b.x += nx * overlap * (invB / invSum);
          b.y += ny * overlap * (invB / invSum);

          // Velocity impulse on first pass
          if (pass === 0) {
            const rvx = b.vx - a.vx;
            const rvy = b.vy - a.vy;
            const velAlongNormal = rvx * nx + rvy * ny;
            if (velAlongNormal < 0) {
              const restitution = 0.16;
              const imp = (-(1 + restitution) * velAlongNormal) / invSum;
              a.vx -= imp * nx * invA;
              a.vy -= imp * ny * invA;
              b.vx += imp * nx * invB;
              b.vy += imp * ny * invB;
              if (!silent && Math.abs(velAlongNormal) > 36) clinked = true;
            }
          }
        }
      }
    }

    // Re-enforce hard deck boundaries every pass so coins never clip behind walls or pusher
    for (const item of active) {
      if (item.tier === "upper") {
        if (item.y < BACK_WALL_Y + item.r) {
          item.y = BACK_WALL_Y + item.r;
          if (item.vy < 0) item.vy = 0;
        }
        item.x = clamp(item.x, DECK_LEFT + item.r, DECK_RIGHT - item.r);
      } else {
        // Lower tier: pusher front bumper bulldozes coins forward
        if (item.y < state.pusherY + item.r) {
          item.y = state.pusherY + item.r;
          item.vy = Math.max(item.vy, state.pusherVelY * 1.04);
        }
        const inGutterZone = item.y >= GUTTER_START_Y && state.wallsTimer <= 0;
        if (!inGutterZone) {
          if (item.x < DECK_LEFT + item.r) {
            item.x = DECK_LEFT + item.r;
            if (item.vx < 0) item.vx *= -0.25;
          } else if (item.x > DECK_RIGHT - item.r) {
            item.x = DECK_RIGHT - item.r;
            if (item.vx > 0) item.vx *= -0.25;
          }
        } else {
          // Soft gutter boundary so coins can squeeze over the edge when crowded laterally
          const softMin = DECK_LEFT + item.r * 0.42;
          const softMax = DECK_RIGHT - item.r * 0.42;
          if (item.x < softMin) item.x = softMin;
          if (item.x > softMax) item.x = softMax;
        }
      }
    }
  }

  return clinked;
}

/** Advance simulation by `dt` seconds and return collected wins & audio cues. */
export function stepSimulation(state: PusherState, rawDt: number): StepEvents {
  const dt = Math.min(rawDt, 0.05);
  const events: StepEvents = { collected: [], gutterLost: 0, clinked: false, feverTriggered: false };

  if (state.wallsTimer > 0) state.wallsTimer = Math.max(0, state.wallsTimer - dt);
  if (state.nudgeCooldown > 0) state.nudgeCooldown = Math.max(0, state.nudgeCooldown - dt);
  if (state.shakeTimer > 0) state.shakeTimer = Math.max(0, state.shakeTimer - dt);

  // Drip free bonus coins from 777 Fever showers
  if (state.pendingBonusDrops > 0) {
    state.bonusDropDelay -= dt;
    if (state.bonusDropDelay <= 0) {
      state.pendingBonusDrops--;
      state.bonusDropDelay = 0.16;
      const bx = DECK_LEFT + 60 + Math.random() * (DECK_W - 120);
      const bTier: ItemTier = DROP_Y < state.pusherY - 6 ? "upper" : "lower";
      const bonusCoin = makeItem(state, "coin", bTier, bx, DROP_Y, 38);
      bonusCoin.vy = 35;
      bonusCoin.vx = (Math.random() - 0.5) * 30;
      state.items.push(bonusCoin);
      events.clinked = true;
    }
  }

  const subSteps = 4;
  const subDt = dt / subSteps;

  for (let s = 0; s < subSteps; s++) {
    state.time += subDt;
    const prevPusherY = state.pusherY;
    const nextP = pusherPositionAt(state.time);
    state.pusherY = nextP.y;
    state.pusherVelY = nextP.velY;
    const pusherDeltaY = state.pusherY - prevPusherY;

    for (const item of state.items) {
      if (item.tier === "falling") {
        item.fallProgress += subDt * 2.4;
        if (item.fallTarget === "win") {
          item.y += (160 + item.fallProgress * 220) * subDt;
        } else {
          const dir = item.x < CANVAS_W / 2 ? -1 : 1;
          item.x += dir * 95 * subDt;
          item.y += 90 * subDt;
        }
        item.angle += item.spin * 4 * subDt;
        continue;
      }

      // Drop-in vertical bounce animation
      if (item.dropZ > 0 || item.dropVz !== 0) {
        item.dropVz -= 520 * subDt;
        item.dropZ += item.dropVz * subDt;
        if (item.dropZ <= 0) {
          item.dropZ = 0;
          if (Math.abs(item.dropVz) > 65) {
            item.dropVz = -item.dropVz * 0.3;
            events.clinked = true;
          } else {
            item.dropVz = 0;
          }
        }
      }

      // Upper shelf coins ride with the moving blade
      if (item.tier === "upper") {
        item.y += pusherDeltaY * (pusherDeltaY > 0 ? 0.92 : 0.85);
      }

      // Integrate velocity with realistic metallic table friction
      item.x += item.vx * subDt;
      item.y += item.vy * subDt;
      const damp = Math.pow(0.015, subDt); // crisp high friction so coins settle naturally
      item.vx *= damp;
      item.vy *= damp;
      if (Math.abs(item.vx) < 0.8) item.vx = 0;
      if (Math.abs(item.vy) < 0.8) item.vy = 0;

      // Subtle tilt rotation while moving
      item.angle += (item.vx * 0.002 + item.vy * 0.001) * subDt;

      // Upper shelf → lower playfield drop-off when back wall scrapes coin off retreating pusher
      if (item.tier === "upper" && item.y > state.pusherY - item.r * 0.15) {
        item.tier = "lower";
        item.dropZ = 14;
        item.dropVz = 10;
        item.vy = Math.max(item.vy, 38);
        events.clinked = true;
      }
    }

    if (resolveCollisions(state, false)) events.clinked = true;

    // Check front payout ledge & side gutter drops
    for (const item of state.items) {
      if (item.tier !== "lower") continue;

      // Front payout lip — WIN!
      if (item.y > FRONT_EDGE_Y + item.r * 0.22) {
        item.tier = "falling";
        item.fallTarget = "win";
        item.fallProgress = 0;

        const spec = ITEM_SPECS[item.kind];
        events.collected.push({
          kind: item.kind,
          credits: item.credits,
          label: spec.label,
          isPrize: spec.isPrize,
        });

        const color =
          item.kind === "goldbar" ? "#fde047" :
          item.kind === "sapphire" ? "#38bdf8" :
          item.kind === "ruby" ? "#fb7185" :
          item.kind === "bonus777" ? "#e879f9" :
          item.kind === "silver" ? "#e2e8f0" : "#facc15";

        const label = item.kind === "bonus777"
          ? `777 FEVER! +${item.credits.toLocaleString()}`
          : `+${item.credits.toLocaleString()}`;
        addText(state, item.x, FRONT_EDGE_Y - 6, label, color, spec.isPrize);
        addSparks(state, item.x, FRONT_EDGE_Y, color, spec.isPrize ? 18 : 7);

        if (item.kind === "bonus777") {
          state.wallsTimer = WALLS_BONUS_DURATION;
          state.pendingBonusDrops += 6;
          state.bonusDropDelay = 0.05;
          events.feverTriggered = true;
          addText(state, CANVAS_W / 2, 240, "WALLS UP + 6 BONUS COINS!", "#e879f9", true);
        }
        continue;
      }

      // Narrow side corner gutters (only when Side Walls are NOT active)
      if (item.y >= GUTTER_START_Y && state.wallsTimer <= 0) {
        const hitLeftGutter = item.x <= DECK_LEFT + item.r * 0.52;
        const hitRightGutter = item.x >= DECK_RIGHT - item.r * 0.52;
        if (hitLeftGutter || hitRightGutter) {
          item.tier = "falling";
          item.fallTarget = "gutter";
          item.fallProgress = 0;
          events.gutterLost++;
        }
      }
    }
  }

  // Prune finished falling items
  state.items = state.items.filter(i => !(i.tier === "falling" && i.fallProgress >= 1));

  // Update floating popups & sparks
  for (const t of state.texts) {
    t.life += dt;
    t.y -= 36 * dt;
  }
  state.texts = state.texts.filter(t => t.life < t.maxLife);

  for (const p of state.sparks) {
    p.life += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 260 * dt;
  }
  state.sparks = state.sparks.filter(p => p.life < p.maxLife);

  return events;
}
