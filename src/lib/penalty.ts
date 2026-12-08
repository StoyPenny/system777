/**
 * Penalty Shootout (5-shot escalating push-your-luck soccer shootout)
 * 3 keeper difficulties calibrated to 97.0% exact RTP at every shot.
 */

export const MAX_SHOTS = 5;

export type DifficultyId = "rookie" | "pro" | "worldclass";

export interface TargetZone {
  id: number;
  key: string;
  label: string;
  short: string;
  /** SVG viewBox (600×350) coordinates inside the goal */
  x: number;
  y: number;
  /** Goalkeeper dive transform offset & tilt */
  diveX: number;
  diveY: number;
  diveRot: number;
}

export const TARGET_ZONES: readonly TargetZone[] = [
  { id: 0, key: "1", label: "Top Left",     short: "TL", x: 148, y: 94,  diveX: -125, diveY: -45, diveRot: -55 },
  { id: 1, key: "2", label: "Top Center",   short: "TC", x: 300, y: 84,  diveX: 0,    diveY: -56, diveRot: 0 },
  { id: 2, key: "3", label: "Top Right",    short: "TR", x: 452, y: 94,  diveX: 125,  diveY: -45, diveRot: 55 },
  { id: 3, key: "4", label: "Bottom Left",  short: "BL", x: 158, y: 196, diveX: -122, diveY: 22,  diveRot: -75 },
  { id: 4, key: "5", label: "Bottom Right", short: "BR", x: 442, y: 196, diveX: 122,  diveY: 22,  diveRot: 75 },
];

export interface DifficultyConfig {
  id: DifficultyId;
  name: string;
  blocks: number; // number of zones covered by keeper out of 5
  scorePct: number;
  multipliers: number[];
  badge: string;
}

function buildMultipliers(blocks: number): number[] {
  const p = (5 - blocks) / 5;
  return Array.from({ length: MAX_SHOTS }, (_, k) =>
    Math.floor((0.97 / p ** (k + 1)) * 100) / 100
  );
}

export const DIFFICULTIES: Record<DifficultyId, DifficultyConfig> = {
  rookie: {
    id: "rookie",
    name: "Rookie",
    blocks: 1,
    scorePct: 80,
    multipliers: buildMultipliers(1), // [1.21, 1.51, 1.89, 2.36, 2.96]
    badge: "text-emerald-300 border-emerald-500",
  },
  pro: {
    id: "pro",
    name: "Pro",
    blocks: 2,
    scorePct: 60,
    multipliers: buildMultipliers(2), // [1.61, 2.69, 4.49, 7.48, 12.47]
    badge: "text-amber-300 border-amber-500",
  },
  worldclass: {
    id: "worldclass",
    name: "World Class",
    blocks: 3,
    scorePct: 40,
    multipliers: buildMultipliers(3), // [2.42, 6.06, 15.15, 37.89, 94.72]
    badge: "text-rose-300 border-rose-500",
  },
};

export const DIFFICULTY_LIST: readonly DifficultyConfig[] = [
  DIFFICULTIES.rookie,
  DIFFICULTIES.pro,
  DIFFICULTIES.worldclass,
];

/** Pick `blocks` distinct zones covered by the goalkeeper on a shot. */
export function resolvePenaltyShot(
  shotZone: number,
  difficulty: DifficultyId
): { scored: boolean; keeperZones: number[]; diveZone: number } {
  const { blocks } = DIFFICULTIES[difficulty];
  const pool = [0, 1, 2, 3, 4];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const keeperZones = pool.slice(0, blocks);
  const scored = !keeperZones.includes(shotZone);
  // Visually dive straight to the ball if saved, or to one of the keeper's covered zones if scored
  const diveZone = scored ? keeperZones[0] : shotZone;
  return { scored, keeperZones, diveZone };
}
