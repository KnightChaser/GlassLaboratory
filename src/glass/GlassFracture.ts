import { glassRules, openingRadius } from './GlassRules.ts';
import * as THREE from 'three';

type Point = THREE.Vector2;
type Polygon = Point[];

export interface Fragment {
  vertices: Polygon;
  center: Point;
  area: number;
  frameLength: number;
  neighbors: number[];
}

export interface Seam {
  a: Point;
  b: Point;
  left: number;
  right: number;
}

const random = THREE.MathUtils.randFloat;
const eps = 1e-6;

// Cut both children at exactly the same intersection. All pieces stay convex,
// so the rendered outline is also the collision hull.
function split(poly: Polygon, origin: Point, angle: number): Polygon[] {
  const normal = new THREE.Vector2(Math.cos(angle), Math.sin(angle));
  const offset = origin.dot(normal);
  const sides: Polygon[] = [[], []];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const da = a.dot(normal) - offset;
    const db = b.dot(normal) - offset;
    if (da <= eps) sides[0].push(a);
    if (da >= -eps) sides[1].push(a);
    if (Math.min(da, db) < -eps && Math.max(da, db) > eps) {
      const p = a.clone().lerp(b, da / (da - db));
      sides[0].push(p);
      sides[1].push(p);
    }
  });
  if (sides.some(side => THREE.ShapeUtils.area(side) < glassRules.minChildArea)) return [poly];
  return sides;
}

// Transverse cracks often terminate at a longer radial crack. Match the
// overlapping interval, even when the two edges have different endpoints.
function sharedEdge(a: Point, b: Point, c: Point, d: Point): Point[] | undefined {
  const dir = b.clone().sub(a);
  const length = dir.length();
  dir.normalize();
  const u = c.clone().sub(a), v = d.clone().sub(a);
  if (Math.abs(dir.cross(u)) > eps || Math.abs(dir.cross(v)) > eps) return;
  const start = Math.max(0, dir.dot(v));
  const end = Math.min(length, dir.dot(u));
  if (end - start > eps) return [a.clone().addScaledVector(dir, start), a.clone().addScaledVector(dir, end)];
}

function fragment(vertices: Polygon, width?: number, height?: number): Fragment {
  const center = new THREE.Vector2();
  const area = THREE.ShapeUtils.area(vertices);
  let frameLength = 0;
  vertices.forEach((a, i) => {
    const b = vertices[(i + 1) % vertices.length];
    center.addScaledVector(a.clone().add(b), a.cross(b) / (6 * area));
    if (width !== undefined && height !== undefined && a.distanceTo(b) > 0.004 && (
      (a.x === b.x && (a.x === 0 || a.x === width)) ||
      (a.y === b.y && (a.y === 0 || a.y === height)))) frameLength += a.distanceTo(b);
  });
  return { vertices, center, area, frameLength, neighbors: [] };
}

// Split the actual outline in its original pane coordinates so UVs survive
// every generation. Move edge contacts inward enough to avoid needle slivers.
export function subdivide(parent: Fragment, hit: Point, speed: number, maxPieces = 4): Fragment[] {
  const pivot = hit.clone().lerp(parent.center, 0.32);
  const phase = random(0, Math.PI);
  let pieces = [parent.vertices];
  const cuts = speed >= 3.6 && parent.area > 0.006 ? 2 : 1;
  for (let i = 0; i < cuts; i++) {
    const angle = phase + i * random(1.05, 2.08);
    let remaining = maxPieces - pieces.length;
    pieces = pieces.flatMap(poly => {
      if (!remaining) return [poly];
      const halves = split(poly, pivot, angle);
      remaining -= halves.length - 1;
      return halves;
    });
  }
  if (pieces.length === 1) pieces = split(parent.vertices, parent.center, phase + Math.PI / 2);
  return pieces.map(poly => fragment(poly));
}

// Leave room for fixed bodies even at the lowest total budget. Keep the
// quadratic pane support graph bounded independently of loose debris.
const maxPanePieces = 176;

export function fracture(width: number, height: number, hit: Point, speed: number) {
  const origin = hit.clone().clamp(new THREE.Vector2(0.035, 0.035), new THREE.Vector2(width - 0.035, height - 0.035));
  const pane = [new THREE.Vector2(), new THREE.Vector2(width, 0),
    new THREE.Vector2(width, height), new THREE.Vector2(0, height)];
  const energy = THREE.MathUtils.clamp(speed / 17, 0, 1);
  const count = 7 + Math.round(energy * 4);
  const phase = random(0, Math.PI);
  let sectors = [pane];
  for (let i = 0; i < count; i++) {
    const angle = phase + (i + random(-0.31, 0.31)) * Math.PI / count;
    sectors = sectors.flatMap(poly => split(poly, origin, angle));
  }

  const pieces: Polygon[] = [];
  let cutsLeft = maxPanePieces - sectors.length;
  for (const sector of sectors) {
    const direction = sector.reduce((sum, p) => sum.add(p.clone().sub(origin).normalize()), new THREE.Vector2());
    const angle = direction.angle();
    direction.normalize();
    let outer = sector;
    // Closely spaced splinters give way to long blades and broken plates.
    for (let r = random(0.07, 0.125); cutsLeft && r < 3.9; r *= random(1.65, 2.45)) {
      const cut = origin.clone().addScaledVector(direction, r);
      const halves = split(outer, cut, angle + random(-0.78, 0.78));
      if (halves.length === 1) continue;
      cutsLeft--;
      pieces.push(halves[0]);
      outer = halves[1];
    }
    pieces.push(outer);
  }

  // Stagger short cross-cracks between spokes outside the punch-through zone.
  // They share the attached batch and do not add bodies to the initial spray.
  const radius = openingRadius(speed);
  function branch(poly: Polygon, pivot: Point, angle: number) {
    if (!cutsLeft) return [poly];
    const halves = split(poly, pivot, angle);
    cutsLeft -= halves.length - 1;
    return halves;
  }
  const web = pieces.flatMap(poly => {
    const plate = fragment(poly);
    if (plate.area < 0.032 || poly.some(p => p.distanceTo(origin) < radius) ||
        Math.random() > 0.54 + energy * 0.18) return [poly];
    const radial = plate.center.clone().sub(origin).angle();
    return branch(poly, plate.center, radial + random(-0.48, 0.48));
  });
  // Branch across broad plates, leaving some long blades intact.
  const branched = web.flatMap(poly => {
    if (THREE.ShapeUtils.area(poly) < 0.105 || Math.random() > 0.66) return [poly];
    const pivot = poly.reduce((sum, p) => sum.add(p), new THREE.Vector2()).divideScalar(poly.length);
    const radial = pivot.clone().sub(origin).angle();
    return branch(poly, pivot, radial + Math.PI / 2 + random(-0.65, 0.65));
  });
  return connect(branched, width, height);
}

export type Pattern = { fragments: Fragment[]; seams: Seam[] };

// Refine an existing region without deleting the boundaries of earlier cracks.
export function branchAt(pattern: Pattern, hit: Point, width: number, height: number): Pattern {
  const pieces = pattern.fragments.map(f => f.vertices);
  const phase = random(0, Math.PI);
  for (let i = 0; i < 5 && pieces.length < maxPanePieces; i++) {
    const angle = phase + i * Math.PI / 5;
    for (let j = pieces.length - 1; j >= 0 && pieces.length < maxPanePieces; j--) {
      const vertices = pieces[j];
      const bounds = new THREE.Box2().setFromPoints(vertices);
      if (bounds.distanceToPoint(hit) > 0.12) continue;
      const halves = split(vertices, hit, angle);
      if (halves.length === 2) pieces.splice(j, 1, ...halves);
    }
  }
  return connect(pieces, width, height);
}

function connect(branched: Polygon[], width: number, height: number): Pattern {
  const seams: Seam[] = [];
  const fragments: Fragment[] = branched.map(vertices => {
    return fragment(vertices, width, height);
  });

  const bounds = branched.map(vertices => new THREE.Box2().setFromPoints(vertices).expandByScalar(eps));
  fragments.forEach((f, left) => {
    for (let right = 0; right < left; right++) {
      if (!bounds[left].intersectsBox(bounds[right])) continue;
      const g = fragments[right];
      f.vertices.forEach((p, i, ps) => {
        g.vertices.forEach((q, j, qs) => {
          const edge = sharedEdge(p, ps[(i + 1) % ps.length], q, qs[(j + 1) % qs.length]);
          if (!edge) return;
          const [a, b] = edge;
          seams.push({ a, b, left, right });
          if (a.distanceTo(b) >= glassRules.minBridge) {
            f.neighbors.push(right);
            g.neighbors.push(left);
          }
        });
      });
    }
  });
  return { fragments, seams };
}

export function supported(fragments: Fragment[], loose: Set<number>): Set<number> {
  const connected = new Set<number>();
  fragments.forEach((f, i) => {
    if (f.frameLength > 0 && !loose.has(i)) connected.add(i);
  });
  // Set iteration visits newly added neighbors too.
  for (const i of connected) {
    for (const j of fragments[i].neighbors) if (!loose.has(j)) connected.add(j);
  }
  return connected;
}

export function extrude(f: Fragment, width: number, height: number, thickness: number) {
  // All cuts preserve convex winding. A triangle fan avoids path sampling,
  // triangulation and intermediate bevel data for each small polygon.
  const n = f.vertices.length;
  const faces = 6 * (n - 2);
  const count = faces + n * 6;
  const positions = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  const normals = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  const uv = new THREE.BufferAttribute(new Float32Array(count * 2), 2);
  const hull = new Float32Array(n * 6);
  const half = thickness / 2;
  let cursor = 0;
  function vertex(i: number, side: number, nx = 0, ny = 0, nz = side) {
    const p = f.vertices[i];
    positions.setXYZ(cursor, p.x - f.center.x, p.y - f.center.y, side * half);
    normals.setXYZ(cursor, nx, ny, nz);
    uv.setXY(cursor++, p.x / width, p.y / height);
  }
  for (let i = 1; i < n - 1; i++) {
    vertex(0, 1); vertex(i, 1); vertex(i + 1, 1);
    vertex(0, -1); vertex(i + 1, -1); vertex(i, -1);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = f.vertices[i], b = f.vertices[j];
    const x = a.x - f.center.x, y = a.y - f.center.y;
    hull.set([x, y, -half, x, y, half], i * 6);
    const length = a.distanceTo(b);
    const nx = (b.y - a.y) / length, ny = (a.x - b.x) / length;
    vertex(i, -1, nx, ny, 0); vertex(j, -1, nx, ny, 0); vertex(j, 1, nx, ny, 0);
    vertex(i, -1, nx, ny, 0); vertex(j, 1, nx, ny, 0); vertex(i, 1, nx, ny, 0);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', positions);
  geometry.setAttribute('normal', normals);
  geometry.setAttribute('uv', uv);
  geometry.addGroup(0, faces, 0);
  geometry.addGroup(faces, count - faces, 1);
  return { geometry, hull };
}
