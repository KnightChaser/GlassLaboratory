import { glassRules } from './GlassRules.ts';
import type { Pattern } from './GlassFracture';
import type { Vector2 } from 'three';

// Uniform thickness and density let us express weight as equivalent pane area.
// Strengths are tuned for cracked glass, not engineering material constants.
export class PaneSupport {
  private readonly fatigue = new Map<number, number>();
  private weak = new Set<number>();
  private delay = 0;

  stress(pattern: Pattern, point: Vector2, direction: Vector2, speed: number): void {
    pattern.seams.forEach(({ a, b }, i) => {
      const offset = a.clone().lerp(b, 0.5).sub(point);
      const distance = offset.length();
      const bias = 1 + 0.55 * offset.normalize().dot(direction);
      const damage = Math.min(1, speed / 10) * bias * Math.exp(-distance / 0.52);
      this.fatigue.set(i, Math.min(0.94, (this.fatigue.get(i) ?? 0) + damage));
    });
  }

  // Route each fragment's weight to the frame. Residual reverse edges let
  // alternate paths share the load even when a shorter path fills first.
  evaluate({ fragments, seams }: Pattern, attached: Set<number>): void {
    const source = fragments.length, frame = source + 1, n = frame + 1;
    const capacity = new Float64Array(n * n);
    const links = Array.from({ length: n }, (): number[] => []);
    function link(i: number, j: number, strength: number, reverse = 0) {
      links[i].push(j);
      links[j].push(i);
      capacity[i * n + j] += strength;
      capacity[j * n + i] += reverse;
    }
    for (const i of attached) {
      const f = fragments[i];
      link(source, i, f.area);
      if (f.frameLength) link(i, frame, 2.4 * f.frameLength);
    }
    seams.forEach(({ left, right, a, b }, i) => {
      if (!attached.has(left) || !attached.has(right)) return;
      const length = a.distanceTo(b);
      if (length < glassRules.minBridge) return;
      // Horizontal seams carry more vertical load than side cantilevers.
      const strength = (0.256 * length + 0.149 * Math.abs(a.x - b.x)) * (1 - (this.fatigue.get(i) ?? 0));
      link(left, right, strength, strength);
    });

    const parent = new Int32Array(n);
    const queue = new Int32Array(n);
    let deficit = 0;
    for (;;) {
      parent.fill(-1);
      parent[source] = source;
      queue[0] = source;
      let count = 1;
      for (let k = 0; k < count && parent[frame] < 0; k++) {
        const i = queue[k];
        for (const j of links[i]) {
          if (parent[j] >= 0 || capacity[i * n + j] < 1e-9) continue;
          parent[j] = i;
          queue[count++] = j;
        }
      }
      if (parent[frame] < 0) break;
      let flow = Infinity;
      for (let j = frame; j !== source; j = parent[j]) {
        flow = Math.min(flow, capacity[parent[j] * n + j]);
      }
      for (let j = frame; j !== source; j = parent[j]) {
        capacity[parent[j] * n + j] -= flow;
        capacity[j * n + parent[j]] += flow;
      }
    }
    // The last search reaches the overloaded side of the minimum cut.
    this.weak.clear();
    let area = 0;
    for (const i of attached) {
      if (parent[i] < 0) continue;
      this.weak.add(i);
      area += fragments[i].area;
      deficit += capacity[source * n + i];
    }
    const delay = area ? 0.1 + 0.55 * (1 - deficit / area) : 0;
    this.delay = this.delay ? Math.min(this.delay, delay) : delay;
  }

  advance(dt: number): Set<number> | undefined {
    if (!this.weak.size || (this.delay -= dt) > 0) return;
    const failed = this.weak;
    this.weak = new Set();
    this.delay = 0;
    return failed;
  }
}
