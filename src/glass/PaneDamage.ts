import { glassRules } from './GlassRules.ts';
import { Vector2 } from 'three';
import { branchAt, fracture, type Pattern } from './GlassFracture.ts';

interface Zone {
  point: Vector2;
  damage: number;
}

export class PaneDamage {
  private zones: Zone[] = [];
  private cooldown = 0;
  public pattern?: Pattern;

  private readonly width: number;
  private readonly height: number;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }

  public advance(dt: number): void {
    this.cooldown = Math.max(0, this.cooldown - dt);
  }

  public hit(point: Vector2, speed: number) {
    if (this.cooldown > 0) return 'ignored';
    // Compound colliders can register over consecutive solver ticks.
    this.cooldown = glassRules.contactCooldown;
    if (speed < glassRules.tapSpeed) return 'tap';
    const previous = this.zones.find(z => z.point.distanceTo(point) < glassRules.zoneRadius);
    if (!this.pattern) {
      this.pattern = fracture(this.width, this.height, point, speed);
    } else if (!previous) {
      this.pattern = branchAt(this.pattern, point, this.width, this.height);
    }
    const zone = previous ?? { point: point.clone(), damage: 0 };
    if (!previous) this.zones.push(zone);
    // Local accumulation lets an uncharged throw mark the pane before it opens.
    zone.damage += (speed / glassRules.breakSpeed) ** 2;
    const distributed = this.zones.reduce((sum, z) => sum + (z === zone ? 0 : z.damage), 0);
    if (zone.damage + distributed * 0.12 >= 1) return 'break';
    return zone.damage < 0.16 ? 'chip' : 'crack';
  }

  public lines(): Vector2[] {
    const result: Vector2[] = [];
    // Clip actual seams to the union of growing impact circles.
    for (const {a,b} of this.pattern?.seams ?? []) {
      const dir = b.clone().sub(a);
      const length = dir.length();
      dir.normalize();
      const intervals: number[][] = [];
      for (const zone of this.zones) {
        const radius = 0.025 + zone.damage * 0.84;
        const offset = zone.point.clone().sub(a);
        const square = radius ** 2 - offset.cross(dir) ** 2;
        if (square <= 0) continue;
        const mid = offset.dot(dir), half = Math.sqrt(square);
        intervals.push([Math.max(0, mid - half), Math.min(length, mid + half)]);
      }
      let end = 0;
      for (const [lo,hi] of intervals.sort((x,y) => x[0] - y[0])) {
        const start = Math.max(end, lo);
        if (hi <= start) continue;
        result.push(a.clone().addScaledVector(dir,start), a.clone().addScaledVector(dir,hi));
        end = hi;
      }
    }
    return result;
  }
}
