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
 * Generates radial + irregular Voronoi glass shards centered around an impact point (u, v)
 * in pane coordinates [0, width] x [0, height].
 */
export function generateGlassShards(
  width: number,
  height: number,
  thickness: number,
  impactU: number,
  impactV: number
): ShardSpec[] {
  const points: [number, number][] = [];

  const clampU = THREE.MathUtils.clamp(impactU, 0.08, width - 0.08);
  const clampV = THREE.MathUtils.clamp(impactV, 0.08, height - 0.08);

  // Impact center
  points.push([clampU, clampV]);

  // Concentric radial rings around impact for spiderweb fracture
  const rings = [
    { radius: 0.065, count: 7 },
    { radius: 0.16, count: 11 },
    { radius: 0.32, count: 14 },
    { radius: 0.58, count: 16 },
  ];

  for (const ring of rings) {
    const angleOffset = Math.random() * Math.PI * 2;
    for (let i = 0; i < ring.count; i++) {
      const a = angleOffset + (i / ring.count) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
      const r = ring.radius * (0.82 + Math.random() * 0.36);
      const px = clampU + Math.cos(a) * r;
      const py = clampV + Math.sin(a) * r;
      if (px > 0.02 && px < width - 0.02 && py > 0.02 && py < height - 0.02) {
        points.push([px, py]);
      }
    }
  }

  // Outer irregular points covering the rest of the pane
  const outerCount = 34;
  for (let i = 0; i < outerCount; i++) {
    const px = 0.04 + Math.random() * (width - 0.08);
    const py = 0.04 + Math.random() * (height - 0.08);
    const dist = Math.hypot(px - clampU, py - clampV);
    if (dist > 0.45) {
      points.push([px, py]);
    }
  }

  const delaunay = Delaunay.from(points);
  const voronoi = delaunay.voronoi([0, 0, width, height]);

  const shards: ShardSpec[] = [];

  for (let i = 0; i < points.length; i++) {
    const poly = voronoi.cellPolygon(i);
    if (!poly || poly.length < 4) continue;

    // Remove closing duplicate vertex
    const verts = poly.slice(0, poly.length - 1);
    if (verts.length < 3) continue;

    // Compute centroid & area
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
    if (Math.abs(area) < 0.0004) continue;

    cx /= 6 * area;
    cy /= 6 * area;
    area = Math.abs(area);

    // Build 2D shape relative to centroid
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
    // Center along Z
    geometry.translate(0, 0, -thickness * 0.5);

    // Convex hull vertices for Rapier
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

    // Check if shard touches the outer frame and is far enough from impact to stay anchored
    const touchesFrame = verts.some(
      ([vx, vy]) => vx <= 0.015 || vx >= width - 0.015 || vy <= 0.015 || vy >= height - 0.015
    );
    const distFromImpact = Math.hypot(cx - clampU, cy - clampV);
    const isEdgeAnchored = touchesFrame && distFromImpact > 0.72;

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
