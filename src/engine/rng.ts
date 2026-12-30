/** Deterministic seeded RNG (mulberry32). State is a single uint32 stored in GameState.rng. */

export function nextRandom(state: number): { value: number; state: number } {
  let t = (state + 0x6d2b79f5) >>> 0;
  const next = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, state: next };
}

export interface Rng {
  rng: number;
}

/** Draw a float in [0,1) and advance the generator held by `holder`. */
export function rand(holder: Rng): number {
  const r = nextRandom(holder.rng);
  holder.rng = r.state;
  return r.value;
}

export function randInt(holder: Rng, n: number): number {
  return Math.floor(rand(holder) * n);
}

/** In-place Fisher-Yates shuffle. */
export function shuffle<T>(holder: Rng, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(holder, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function randomSeed(): number {
  return (Math.random() * 0xffffffff) >>> 0;
}
