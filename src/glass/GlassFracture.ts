import { Delaunay } from 'd3-delaunay';
import * as THREE from 'three';

export interface ShardSpec {
  geometry: THREE.ExtrudeGeometry;
  localCenter: THREE.Vector2;
  area: number;
  isEdgeAnchored: boolean;
  hullVertices: Float32Array;
}

/**
 * Generates radial-ray-aligned Voronoi glass shards centered around an impact point (u, v)
 * in pane coordinates [0, width] x [0, height], scaled by impactSpeed.
 */
export function generateGlassShards(
  width: number,
  height: number,
  thickness: number,
  impactU: number,
  impactV: number,
  impactSpeed = 8.0
): ShardSpec[] {
  const points: [number, number][] = [];

  const clampU = THREE.MathUtils.clamp(impactU, 0.08, width - 0.08);
  const clampV = THREE.MathUtils.clamp(impactV, 0.08, height - 0.08);

  // Impact center
  points.push([clampU, clampV]);

  // 13 primary radial crack rays with organic angular jitter
  const rayCount = 13;
  const baseAngle = Math.random() * Math.PI * 2;
  const rays: number[] = [];
  for (let r = 0; r < rayCount; r++) {
    rays.push(baseAngle + (r / rayCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.22);
  }

  // Concentric rings aligned along radial rays for authentic spiderweb fracture
  const ringRadii = [0.04, 0.10, 0.20, 0.36, 0.60, 0.95];
  for (const baseR of ringRadii) {
    for (const rayAngle of rays) {
      const a = rayAngle + (Math.random() - 0.5) * 0.14;
      const r = baseR * (0.86 + Math.random() * 0.28);
      const px = clampU + Math.cos(a) * r;
      const py = clampV + Math.sin(a) * r;
      if (px > 0.02 && px < width - 0.02 && py > 0.02 && py < height - 0.02) {
        points.push([px, py]);
      }
    }
  }

  // Outer irregular points covering the rest of the pane
  const outerCount = 28;
  for (let i = 0; i < outerCount; i++) {
    const px = 0.04 + Math.random() * (width - 0.08);
    const py = 0.04 + Math.random() * (height - 0.08);
    const dist = Math.hypot(px - clampU, py - clampV);
    if (dist > 0.65) {
      points.push([px, py]);
    }
  }

  const delaunay = Delaunay.from(points);
  const voronoi = delaunay.voronoi([0, 0, width, height]);

  const breakRadius = THREE.MathUtils.clamp(0.45 + impactSpeed * 0.065, 0.55, 1.25);
  const shards: ShardSpec[] = [];

  for (let i = 0; i < points.length; i++) {
    const poly = voronoi.cellPolygon(i);
    if (!poly || poly.length < 4) continue;

    const verts = poly.slice(0, poly.length - 1);
    if (verts.length < 3) continue;

    let cx = 0;
    let cy = 0;
    let area = 0;
    for (let j = 0; j < verts.length; j++) {
      const [x0, y0] = verts[j];
      const [x1, y1] = verts[(j + 1) % verts.length];
      const cross = x0 * y1 - x1 * y0;
      area += cross;
      cx += (x0 + x1) * cross;
      cy += (y0 + y1) * cross;
    }
    area *= 0.5;
    if (Math.abs(area) < 0.0003) continue;

    cx /= 6 * area;
    cy /= 6 * area;
    area = Math.abs(area);

    const shape = new THREE.Shape();
    verts.forEach(([vx, vy], idx) => {
      const lx = vx - cx;
      const ly = vy - cy;
      if (idx === 0) shape.moveTo(lx, ly);
      else shape.lineTo(lx, ly);
    });
    shape.closePath();

    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: false,
      curveSegments: 1,
    });
    geometry.translate(0, 0, -thickness * 0.5);

    const hullVertices = new Float32Array(verts.length * 2 * 3);
    const halfT = thickness * 0.5;
    verts.forEach(([vx, vy], idx) => {
      const lx = vx - cx;
      const ly = vy - cy;
      const baseFront = idx * 3;
      hullVertices[baseFront] = lx;
      hullVertices[baseFront + 1] = ly;
      hullVertices[baseFront + 2] = halfT;

      const baseBack = (verts.length + idx) * 3;
      hullVertices[baseBack] = lx;
      hullVertices[baseBack + 1] = ly;
      hullVertices[baseBack + 2] = -halfT;
    });

    const touchesFrame = verts.some(
      ([vx, vy]) => vx <= 0.02 || vx >= width - 0.02 || vy <= 0.02 || vy >= height - 0.02
    );
    const distFromImpact = Math.hypot(cx - clampU, cy - clampV);
    const isEdgeAnchored = touchesFrame && distFromImpact > breakRadius;

    shards.push({
      geometry,
      localCenter: new THREE.Vector2(cx, cy),
      area,
      isEdgeAnchored,
      hullVertices,
    });
  }

  return shards;
}
