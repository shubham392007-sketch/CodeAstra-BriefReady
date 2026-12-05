import {
  CURSOR_ASSETS,
  CursorAssetConfig,
  CursorAssetKey,
} from "@/components/cursor/cursorConfig";

export type Quadrant = "ul" | "ur" | "ll" | "lr";

export interface BurstParticle {
  id: string;
  asset: CursorAssetConfig;
  quadrant: Quadrant;
  startX: number;
  startY: number;
  midX: number;
  midY: number;
  endX: number;
  endY: number;
  size: number;
  initialRotate: number;
  endRotate: number;
  delayFrac: number;
}

export interface ParticleBurst {
  id: string;
  originX: number;
  originY: number;
  durationMs: number;
  particles: BurstParticle[];
}

const ALL_ASSET_KEYS = Object.keys(CURSOR_ASSETS) as CursorAssetKey[];
const QUADRANTS: Quadrant[] = ["ul", "ur", "ll", "lr"];

const QUADRANT_ANGLES: Record<Quadrant, [number, number]> = {
  ul: [195, 255],
  ur: [285, 345],
  ll: [105, 165],
  lr: [15, 75],
};

// Keep short history of recent burst combinations to prevent immediate repetition
const recentSignatures: string[] = [];
const MAX_HISTORY = 4;

/**
 * Optional deterministic PRNG (Mulberry32) for testing when a fixed seed is supplied.
 */
function createRng(seed?: number): () => number {
  if (seed === undefined) return Math.random;
  let state = seed >>> 0;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], rand: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickUniqueAssets(count: number, rand: () => number): CursorAssetConfig[] {
  const clampedCount = Math.min(count, ALL_ASSET_KEYS.length);

  for (let attempt = 0; attempt < 6; attempt++) {
    const pickedKeys = shuffle(ALL_ASSET_KEYS, rand).slice(0, clampedCount);
    const signature = [...pickedKeys].sort().join("|");
    if (!recentSignatures.includes(signature) || attempt === 5) {
      recentSignatures.push(signature);
      if (recentSignatures.length > MAX_HISTORY) {
        recentSignatures.shift();
      }
      return pickedKeys.map((k) => CURSOR_ASSETS[k]);
    }
  }

  return ALL_ASSET_KEYS.slice(0, clampedCount).map((k) => CURSOR_ASSETS[k]);
}

export function createParticleBurst(options: {
  x: number;
  y: number;
  durationMs: number;
  shockRadius: number;
  isCompactViewport: boolean;
  seed?: number;
}): ParticleBurst {
  const { x, y, durationMs, shockRadius, isCompactViewport, seed } = options;
  const rand = createRng(seed);

  const count = isCompactViewport
    ? 5 + Math.floor(rand() * 2) // 5-6 on mobile
    : 9 + Math.floor(rand() * 3); // 9-11 (~10) on desktop

  const selectedAssets = pickUniqueAssets(count, rand);

  // Guarantee coverage across all 4 directional quadrants first
  const quadrantPlan: Quadrant[] = shuffle(QUADRANTS, rand);
  while (quadrantPlan.length < count) {
    quadrantPlan.push(QUADRANTS[Math.floor(rand() * QUADRANTS.length)]);
  }
  const finalQuadrants = shuffle(quadrantPlan, rand);

  const minDist = isCompactViewport
    ? Math.max(54, shockRadius * 0.18)
    : Math.max(90, shockRadius * 0.28);
  const maxDist = isCompactViewport
    ? Math.max(105, shockRadius * 0.34)
    : Math.max(185, shockRadius * 0.54);

  const particles: BurstParticle[] = selectedAssets.map((asset, idx) => {
    const quadrant = finalQuadrants[idx];
    const [minDeg, maxDeg] = QUADRANT_ANGLES[quadrant];
    const deg = minDeg + rand() * (maxDeg - minDeg);
    const rad = (deg * Math.PI) / 180;

    const dist = minDist + rand() * (maxDist - minDist);
    const startJitter = 6 + rand() * 8;
    const startX = Math.cos(rad) * startJitter;
    const startY = Math.sin(rad) * startJitter;

    const endX = Math.cos(rad) * dist;
    const endY = Math.sin(rad) * dist;

    // Slight perpendicular curve offset mid-flight for organic trajectory
    const perpAngle = rad + (rand() > 0.5 ? Math.PI / 2 : -Math.PI / 2);
    const curveAmp = (8 + rand() * 14) * (isCompactViewport ? 0.6 : 1);
    const midX = (startX + endX) * 0.54 + Math.cos(perpAngle) * curveAmp;
    const midY = (startY + endY) * 0.54 + Math.sin(perpAngle) * curveAmp;

    const baseSize = isCompactViewport
      ? 28 + rand() * 12 // 28-40px on mobile
      : 38 + rand() * 18; // 38-56px on desktop

    const initialRotate = -18 + rand() * 36;
    const rotateDelta = (rand() > 0.5 ? 1 : -1) * (20 + rand() * 35);

    return {
      id: `${Date.now()}-${idx}-${Math.round(rand() * 10000)}`,
      asset,
      quadrant,
      startX,
      startY,
      midX,
      midY,
      endX,
      endY,
      size: Math.round(baseSize),
      initialRotate,
      endRotate: initialRotate + rotateDelta,
      delayFrac: rand() * 0.06,
    };
  });

  return {
    id: `burst-${Date.now()}-${Math.round(rand() * 100000)}`,
    originX: x,
    originY: y,
    durationMs,
    particles,
  };
}
