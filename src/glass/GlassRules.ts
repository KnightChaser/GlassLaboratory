// Gameplay thresholds in metres, seconds, m/s and square metres.
export const glassRules = {
  tapSpeed: 1.15,
  breakSpeed: 6.4,
  attachedSpeed: 1.6,
  splitSpeed: 2.1,
  minSplitAge: 0.12,
  minSplitArea: 0.0012,
  minChildArea: 0.00022,
  minBridge: 0.006,
  contactCooldown: 0.09,
  zoneRadius: 0.24,
} as const;

export function openingRadius(speed: number): number {
  return Math.min(0.61, Math.max(0.2, 0.13 + speed * 0.027));
}
