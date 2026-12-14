import { Delaunay } from 'd3-delaunay';
import * as THREE from 'three';

export interface ShardSpec {
  geometry: THREE.ExtrudeGeometry;
  localCenter: THREE.Vector2;
  area: number;
  isEdgeAnchored: boolean;
  hullVertices: Float32Array;
}

export interface SpiderwebTextures {
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Subdivides long polygon edges with subtle perpendicular micro-jitter
 * so broken glass silhouettes look sharp and irregular rather than straight Voronoi lines.
 */
function jaggedizePolygon(verts: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < verts.length; i++) {
    const [x0, y0] = verts[i];
    const [x1, y1] = verts[(i + 1) % verts.length];
    out.push([x0, y0]);

    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len > 0.07) {
      const segs = Math.min(4, Math.floor(len / 0.055));
      const nx = -dy / len;
      const ny = dx / len;
      for (let s = 1; s < segs; s++) {
        const t = s / segs;
        const jitter = (Math.random() - 0.5) * Math.min(0.016, len * 0.08);
        out.push([x0 + dx * t + nx * jitter, y0 + dy * t + ny * jitter]);
      }
    }
  }
  return out;
}

/**
 * Generates a 1024x640 procedural spiderweb crack bumpMap + roughnessMap
 * centered at exact (impactU, impactV) in pane coordinates.
 */
export function createSpiderwebCrackTextures(
  width: number,
  height: number,
  impactU: number,
  impactV: number
): SpiderwebTextures {
  const w = 1024;
  const h = 640;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d')!;

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  rCtx.fillStyle = '#0d0d0d';
  rCtx.fillRect(0, 0, w, h);

  const cx = (impactU / width) * w;
  const cy = (1 - impactV / height) * h;

  const drawCrackLine = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    lineWidth: number,
    alpha: number
  ) => {
    const steps = 6;
    bCtx.beginPath();
    rCtx.beginPath();
    bCtx.moveTo(x0, y0);
    rCtx.moveTo(x0, y0);

    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const j = (Math.random() - 0.5) * 9;
      const px = x0 + (x1 - x0) * t + j;
      const py = y0 + (y1 - y0) * t + j;
      bCtx.lineTo(px, py);
      rCtx.lineTo(px, py);
    }
    bCtx.lineTo(x1, y1);
    rCtx.lineTo(x1, y1);

    bCtx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
    bCtx.lineWidth = lineWidth;
    bCtx.stroke();

    rCtx.strokeStyle = `rgba(235, 235, 235, ${alpha * 0.9})`;
    rCtx.lineWidth = lineWidth * 1.15;
    rCtx.stroke();
  };

  // 22 radial cracks radiating from impact point
  const rayCount = 22;
  const maxDist = Math.hypot(w, h);
  for (let i = 0; i < rayCount; i++) {
    const angle = (i / rayCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.18;
    const len = maxDist * (0.45 + Math.random() * 0.55);
    const ex = cx + Math.cos(angle) * len;
    const ey = cy + Math.sin(angle) * len;
    drawCrackLine(cx, cy, ex, ey, 1.4 + Math.random() * 1.2, 0.85);

    // Secondary branching stress crack
    if (Math.random() > 0.3) {
      const bt = 0.15 + Math.random() * 0.35;
      const bx = cx + Math.cos(angle) * len * bt;
      const by = cy + Math.sin(angle) * len * bt;
      const bAngle = angle + (Math.random() > 0.5 ? 1 : -1) * (0.25 + Math.random() * 0.45);
      const bLen = len * (0.2 + Math.random() * 0.25);
      drawCrackLine(bx, by, bx + Math.cos(bAngle) * bLen, by + Math.sin(bAngle) * bLen, 1.0, 0.65);
    }
  }

  // 7 irregular concentric fracture rings
  const ringRadiiPx = [55, 95, 145, 210, 290, 390, 510];
  for (const rPx of ringRadiiPx) {
    const segs = 26;
    for (let s = 0; s < segs; s++) {
      if (Math.random() < 0.18) continue;
      const a0 = (s / segs) * Math.PI * 2;
      const a1 = ((s + 1) / segs) * Math.PI * 2;
      const r0 = rPx * (0.92 + Math.random() * 0.16);
      const r1 = rPx * (0.92 + Math.random() * 0.16);
      drawCrackLine(
        cx + Math.cos(a0) * r0,
        cy + Math.sin(a0) * r0,
        cx + Math.cos(a1) * r1,
        cy + Math.sin(a1) * r1,
        1.1,
        0.72
      );
    }
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.needsUpdate = true;

  return { bumpMap, roughnessMap };
}

/**
 * Generates radial-ray-aligned Voronoi glass shards centered around an impact point (u, v)
 * in pane coordinates [0, width] x [0, height], with localized punch-through and frame retention.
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

  points.push([clampU, clampV]);

  const rayCount = 14;
  const baseAngle = Math.random() * Math.PI * 2;
  const rays: number[] = [];
  for (let r = 0; r < rayCount; r++) {
    rays.push(baseAngle + (r / rayCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.2);
  }

  const ringRadii = [0.04, 0.095, 0.18, 0.30, 0.48, 0.76, 1.15];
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

  const outerCount = 24;
  for (let i = 0; i < outerCount; i++) {
    const px = 0.04 + Math.random() * (width - 0.08);
    const py = 0.04 + Math.random() * (height - 0.08);
    const dist = Math.hypot(px - clampU, py - clampV);
    if (dist > 0.7) {
      points.push([px, py]);
    }
  }

  const delaunay = Delaunay.from(points);
  const voronoi = delaunay.voronoi([0, 0, width, height]);

  // Tighter punch-through hole so ~60-75% of the pane remains attached as jagged remnants
  const holeRadius = THREE.MathUtils.clamp(0.24 + impactSpeed * 0.022, 0.28, 0.54);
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
    if (Math.abs(area) < 0.00025) continue;

    cx /= 6 * area;
    cy /= 6 * area;
    area = Math.abs(area);

    const jaggedVerts = jaggedizePolygon(verts);
    const shape = new THREE.Shape();
    jaggedVerts.forEach(([vx, vy], idx) => {
      const lx = vx - cx;
      const ly = vy - cy;
      if (idx === 0) shape.moveTo(lx, ly);
      else shape.lineTo(lx, ly);
    });
    shape.closePath();

    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: thickness,
      bevelEnabled: true,
      bevelThickness: 0.0015,
      bevelSize: 0.0012,
      bevelSegments: 1,
      curveSegments: 1,
    });
    geometry.translate(0, 0, -thickness * 0.5);

    // Assign normalized pane UVs [0..1] x [0..1] so spiderweb crack texture aligns across shards
    const uvAttr = geometry.attributes.uv;
    const posAttr = geometry.attributes.position;
    for (let k = 0; k < posAttr.count; k++) {
      const wx = cx + posAttr.getX(k);
      const wy = cy + posAttr.getY(k);
      uvAttr.setXY(k, wx / width, wy / height);
    }
    uvAttr.needsUpdate = true;

    // Use un-jagged Voronoi vertices for clean Rapier convex hull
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

    const distFromImpact = Math.hypot(cx - clampU, cy - clampV);
    const isEdgeAnchored = distFromImpact > holeRadius;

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
