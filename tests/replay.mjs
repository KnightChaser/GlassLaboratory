// Test-only synchronous scopes keep unrelated rendering and audio out of the seed.
export function seeded(fn, seed = 1007) {
  const previous = Math.random;
  Math.random = () => (seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  try { return fn(); } finally { Math.random = previous; }
}

// Tick, world X/Y and normal speed. Includes a duplicate and an offset crack.
export const strikes = [
  [0, 0, 1.7, 0.6],
  [30, 0, 1.7, 4.2],
  [31, 0, 1.7, 4.2],
  [60, 0.8, 1.8, 4.2],
  [90, 0, 1.7, 4.2],
  [120, 0, 1.7, 4.2],
];

export function replay(step, hit, seed = 1007) {
  let last = 0;
  return seeded(() => strikes.map(([tick,x,y,speed]) => {
    step(tick - last);
    last = tick;
    return hit(x,y,speed);
  }), seed);
}
