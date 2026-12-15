import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { EXTINGUISHER_MASS, GLASS_DENSITY, PhysicsWorld } from '../physics/PhysicsWorld';
import { ContactShadows } from '../scene/ContactShadows';
import { WINDOW_SPEC } from '../scene/RoomBuilder';
import { extrude, fracture, Fragment, subdivide, supported } from './GlassFracture';

import { DebrisBatch } from './DebrisBatch';
import { PaneReflection } from './PaneReflection';
import { PaneSupport } from './PaneSupport';
import { PaneDamage } from './PaneDamage';

const width = WINDOW_SPEC.width - 0.004;
const height = WINDOW_SPEC.height - 0.004;
const left = WINDOW_SPEC.centerX - width / 2;
const bottom = WINDOW_SPEC.centerY - height / 2;

interface ActiveShard {
  mesh: THREE.Mesh;
  body: RAPIER.RigidBody;
  shape: Fragment;
  age: number;
  sleeping?: boolean;
  axis?: THREE.Vector3;
  isStatic: boolean;
  quiet?: { anchor: THREE.Vector3; orientation: THREE.Quaternion; time: number };
}

export class GlassWindow {
  static readonly minBodies = 200;
  static readonly maxBodies = 20_000;
  private limit = 213;

  get bodyLimit(): number { return this.limit; }
  set bodyLimit(value: number) {
    if (Number.isFinite(value)) {
      this.limit = THREE.MathUtils.clamp(Math.round(value), GlassWindow.minBodies, GlassWindow.maxBodies);
    }
  }

  private readonly debris: DebrisBatch;
  private layoutDirty = false;
  private readonly axis = new THREE.Vector3();
  private readonly shadows: ContactShadows;
  private readonly scene: THREE.Scene;
  private readonly physics: PhysicsWorld;
  private readonly reflection: PaneReflection;
  private readonly excluded: THREE.Material[];
  private readonly glassMat: THREE.MeshPhysicalMaterial;
  private readonly edgeMat: THREE.MeshPhysicalMaterial;

  private intactMesh: THREE.Mesh | null = null;
  private intactBody: RAPIER.RigidBody | null = null;
  private releaseSide = -1;
  private support = new PaneSupport();
  private damageHistory = new PaneDamage(width, height);
  private pattern?: ReturnType<typeof fracture>;
  private readonly attached: THREE.Mesh;
  private readonly cracks = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })
  );
  private shards: ActiveShard[] = [];
  private shardByHandle = new Map<number, ActiveShard>();

  public isShattered = false;

  constructor(scene: THREE.Scene, physics: PhysicsWorld) {
    this.shadows = new ContactShadows(scene, 192);
    this.scene = scene;
    this.physics = physics;

    const smudgeTex = new THREE.TextureLoader().load('/assets/textures/glass_smudges.jpg');
    smudgeTex.wrapS = THREE.RepeatWrapping;
    smudgeTex.wrapT = THREE.RepeatWrapping;
    smudgeTex.repeat.set(1.5, 1.0);

    this.glassMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      transmission: 0.992,
      ior: 1.52,
      thickness: WINDOW_SPEC.thickness,
      roughness: 0.045,
      roughnessMap: smudgeTex,
      specularIntensity: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.85,
      attenuationColor: new THREE.Color('#cfeae0'),
      attenuationDistance: 1.6,
    });

    // Flat 12 mm panes need little blur. Sample the existing transmission
    // buffer once, avoiding the wide bicubic filter on fine facade details.
    this.glassMat.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <transmission_pars_fragment>',
        THREE.ShaderChunk.transmission_pars_fragment.replace(
          'textureBicubic( transmissionSamplerMap, fragCoord.xy, lod )',
          'textureLod( transmissionSamplerMap, fragCoord.xy, lod )'));
    };

    this.edgeMat = new THREE.MeshPhysicalMaterial({
      color: '#c4e0d8',
      transmission: 0.79,
      thickness: 0.019,
      ior: 1.52,
      roughness: 0.14,
      metalness: 0.0,
      envMapIntensity: 0.78,
    });

    const loose = this.glassMat.clone();
    loose.onBeforeCompile = this.glassMat.onBeforeCompile;
    this.reflection = new PaneReflection(this.glassMat);
    this.excluded = [this.glassMat, loose, this.edgeMat, this.cracks.material];
    this.debris = new DebrisBatch(scene, [loose, this.edgeMat]);
    this.attached = new THREE.Mesh(new THREE.BufferGeometry(), [this.glassMat, this.edgeMat]);
    this.attached.receiveShadow = true;
    this.createIntactPane();
  }

  public reflect(renderer: THREE.WebGLRenderer, camera: THREE.Camera, tank: THREE.Object3D, now: number): void {
    if (this.intactMesh || this.attached.visible) {
      this.reflection.update(renderer, this.scene, camera, tank, this.excluded, now);
    }
  }

  private createIntactPane(): void {
    const inset = 0.004;
    const geo = new THREE.BoxGeometry(
      WINDOW_SPEC.width - inset,
      WINDOW_SPEC.height - inset,
      WINDOW_SPEC.thickness
    );
    this.intactMesh = new THREE.Mesh(geo, this.glassMat);
    this.intactMesh.position.set(WINDOW_SPEC.centerX, WINDOW_SPEC.centerY, WINDOW_SPEC.z);
    this.intactMesh.receiveShadow = true;
    this.scene.add(this.intactMesh);

    this.intactBody = this.physics.addStaticBox(
      new THREE.Vector3(WINDOW_SPEC.centerX, WINDOW_SPEC.centerY, WINDOW_SPEC.z),
      new THREE.Vector3(
        WINDOW_SPEC.width * 0.5,
        WINDOW_SPEC.height * 0.5,
        WINDOW_SPEC.thickness * 0.5
      ),
      'glass_pane',
      0.1,
      0.1
    );
  }

  public strike(point: THREE.Vector3, speed: number, direction?: THREE.Vector3) {
    if (this.isShattered) return 'ignored';
    const local = new THREE.Vector2(point.x - left, point.y - bottom)
      .clamp(new THREE.Vector2(0.035, 0.035), new THREE.Vector2(width - 0.035, height - 0.035));
    const result = this.damageHistory.hit(local, speed);
    if (result === 'break') {
      this.shatter(point, speed, direction);
    } else if (result === 'chip' || result === 'crack') {
      const positions: number[] = [], colors: number[] = [];
      for (const v of this.damageHistory.lines()) {
        positions.push(v.x, v.y, WINDOW_SPEC.thickness / 2 + 0.0004);
        colors.push(0.86, 0.97, 1, 0.7);
      }
      this.cracks.geometry.dispose();
      this.cracks.geometry = new THREE.BufferGeometry();
      this.cracks.geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      this.cracks.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
      this.cracks.position.set(left, bottom, WINDOW_SPEC.z);
      if (!this.cracks.parent) this.scene.add(this.cracks);
    }
    return result;
  }

  public shatter(worldImpactPoint: THREE.Vector3, impactSpeed: number, direction?: THREE.Vector3): void {
    if (this.isShattered) return;
    this.isShattered = true;

    // Remove intact pane
    if (this.intactMesh) {
      this.scene.remove(this.intactMesh);
      this.intactMesh.geometry.dispose();
      this.intactMesh = null;
    }
    if (this.intactBody) {
      this.physics.removeBody(this.intactBody);
      this.intactBody = null;
    }

    // Convert world impact to pane [0..width] x [0..height]
    const inset = 0.004;
    const paneW = WINDOW_SPEC.width - inset;
    const paneH = WINDOW_SPEC.height - inset;
    const paneLeft = WINDOW_SPEC.centerX - paneW * 0.5;
    const paneBottom = WINDOW_SPEC.centerY - paneH * 0.5;
    const impactU = worldImpactPoint.x - paneLeft;
    const impactV = worldImpactPoint.y - paneBottom;

    this.pattern = this.damageHistory.pattern ?? fracture(paneW, paneH, new THREE.Vector2(impactU, impactV), impactSpeed);
    for (const f of this.pattern.fragments) {
      const { geometry, hull } = extrude(f, paneW, paneH, WINDOW_SPEC.thickness);
      const mesh = new THREE.Mesh(geometry, [this.glassMat, this.edgeMat]);
      mesh.position.set(paneLeft + f.center.x, paneBottom + f.center.y, WINDOW_SPEC.z);
      mesh.receiveShadow = true;

      const body = this.physics.createShardBody(mesh.position, mesh.quaternion, hull, true);
      const shard = { mesh, body, shape: f, age: 0, isStatic: true };
      this.shards.push(shard);
      this.shardByHandle.set(body.handle, shard);
    }
    this.cracks.position.set(paneLeft, paneBottom, WINDOW_SPEC.z);
    this.scene.add(this.cracks, this.attached);
    // A distant hit may land on a long plate whose centroid is outside the opening.
    const hit = new THREE.Vector2(impactU, impactV);
    const index = this.pattern.fragments.findIndex(f => f.vertices.every((a, i, vs) =>
      vs[(i + 1) % vs.length].clone().sub(a).cross(hit.clone().sub(a)) >= -1e-7));
    this.damage(worldImpactPoint, impactSpeed, this.shards[index], false, direction);
  }

  public hitAttachedShard(handle: number, point: THREE.Vector3, speed: number, direction?: THREE.Vector3): boolean {
    const target = this.shardByHandle.get(handle);
    if (!target?.isStatic) return false;
    this.damage(point, speed, target, true, direction);
    return true;
  }

  public breakLooseShard(handle: number, contact: THREE.Vector3, speed: number): boolean {
    const parent = this.shardByHandle.get(handle);
    const available = this.limit - this.physics.world.bodies.len();
    // Do not fracture fresh children again in the same contact burst.
    if (!parent || parent.isStatic || parent.age < 0.12 || speed < 2.1 ||
        parent.shape.area < 0.0012 || available <= 0) return false;

    const body = parent.body;
    const position = new THREE.Vector3().copy(body.translation());
    const r = body.rotation();
    const rotation = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    const local = contact.clone().sub(position).applyQuaternion(rotation.clone().invert());
    const hit = parent.shape.center.clone().add(new THREE.Vector2(local.x, local.y));
    const pieces = subdivide(parent.shape, hit, speed, available + 1);
    if (pieces.length < 2 || pieces.length - 1 > available) return false;

    const velocity = new THREE.Vector3().copy(body.linvel());
    const spin = new THREE.Vector3().copy(body.angvel());
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(rotation);
    if (normal.y < 0) normal.negate();
    const grounded = position.y < 0.09 && normal.y > 0.7;
    const scatter = Math.min(2.3, speed * 0.32);

    // Keep the original array slot occupied by a loose piece. Indices used
    // by the pane support graph must never shift when debris breaks.
    const slot = this.shards.indexOf(parent);
    this.shardByHandle.delete(handle);
    this.physics.removeBody(body);
    parent.mesh.geometry.dispose();
    pieces.forEach((shape, i) => {
      const { geometry, hull } = extrude(shape, WINDOW_SPEC.width - 0.004,
        WINDOW_SPEC.height - 0.004, WINDOW_SPEC.thickness);
      const offset = new THREE.Vector3(shape.center.x - parent.shape.center.x,
        shape.center.y - parent.shape.center.y, 0).applyQuaternion(rotation);
      const mesh = new THREE.Mesh(geometry, [this.glassMat, this.edgeMat]);
      mesh.position.copy(position).add(offset);
      mesh.quaternion.copy(rotation);
      mesh.receiveShadow = true;
      this.layoutDirty = true;
      const child = this.physics.createShardBody(mesh.position, rotation, hull, false);
      const v = velocity.clone().add(new THREE.Vector3().crossVectors(spin, offset));
      v.addScaledVector(offset.clone().normalize(), scatter);
      if (grounded) v.y = Math.max(0, v.y) + scatter * THREE.MathUtils.randFloat(0.35, 0.85);
      child.setLinvel(v, true);
      child.setAngvel(spin.clone().addScaledVector(new THREE.Vector3().randomDirection(),
        Math.min(12, scatter / Math.sqrt(shape.area))), true);
      const shard = { mesh, body: child, shape, age: 0, isStatic: false };
      if (i === 0) this.shards[slot] = shard;
      else this.shards.push(shard);
      this.shardByHandle.set(child.handle, shard);
    });
    return true;
  }

  private damage(point: THREE.Vector3, speed: number, target?: ActiveShard, secondary = true,
    direction = new THREE.Vector3(0, 0, -1)): void {
    const hit = new THREE.Vector2(point.x - left, point.y - bottom);
    const drift = new THREE.Vector2(direction.x, direction.y);
    this.releaseSide = direction.z > 0 ? 1 : -1;
    this.support.stress(this.pattern!, hit, drift, speed);
    const radius = THREE.MathUtils.clamp(0.13 + speed * 0.027, 0.2, 0.61) * (secondary ? 0.82 : 1);
    const loose = new Set<number>();
    this.shards.forEach((s, i) => {
      const offset = s.shape.center.clone().sub(hit);
      const distance = offset.length();
      const reach = radius * (1 + 0.48 * drift.dot(offset.normalize()));
      if (!s.isStatic || s === target || distance < reach) {
        loose.add(i);
      }
    });
    this.release(loose, { point, speed, direction });
  }

  private release(loose: Set<number>, strike?: {
    point: THREE.Vector3; speed: number; direction: THREE.Vector3;
  }): void {
    const { fragments, seams } = this.pattern!;
    const remaining = supported(fragments, loose);
    this.support.evaluate(this.pattern!, remaining);
    const speed = strike?.speed ?? 0;
    // Share a finite fraction of the strike across newly released glass.
    // Already loose pieces get their impulses exclusively from Rapier.
    const releasedMass = this.shards.reduce((total, s, i) =>
      total + (s.isStatic && loose.has(i) ? s.shape.area * WINDOW_SPEC.thickness * GLASS_DENSITY : 0), 0);
    const transfer = EXTINGUISHER_MASS / (EXTINGUISHER_MASS + releasedMass);
    const launchSpeed = Math.min(7, speed * 0.48, speed * transfer);
    this.shards.forEach((s, i) => {
      if (!s.isStatic || remaining.has(i)) return;
      s.isStatic = false;
      this.layoutDirty = true;
      s.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      if (!strike || !loose.has(i)) {
        // Slight out-of-plane tipping clears the 12 mm interlocking rims.
        s.body.setLinvel({ x: 0, y: 0, z: this.releaseSide * 0.24 }, true);
        return;
      }
      const { point, direction } = strike;
      const dx = s.mesh.position.x - point.x, dy = s.mesh.position.y - point.y;
      const distance = Math.max(0.06, Math.hypot(dx, dy));
      const kick = launchSpeed / (1 + 2 * distance);
      const spin = THREE.MathUtils.randFloatSpread;
      s.body.setLinvel({
        x: kick * (dx / distance * 0.52 + direction.x * 0.55 + spin(0.15)),
        y: kick * (dy / distance * 0.42 + direction.y * 0.55 + spin(0.15)),
        z: kick * direction.z * (1 + spin(0.48)),
      }, true);
      const rotation = Math.min(16, kick / Math.sqrt(s.shape.area));
      s.body.setAngvel({ x: spin(rotation), y: spin(rotation), z: spin(rotation) }, true);
    });

    this.batchAttached(remaining);

    // Fade across intact seams and catch light along newly exposed rims.
    const lines: number[] = [];
    const colors: number[] = [];
    for (const { a, b, left, right } of seams) {
      if (!remaining.has(left) && !remaining.has(right)) continue;
      const exposed = remaining.has(left) !== remaining.has(right);
      const alpha = exposed ? 0.72 : 0.20 + 0.24 * Math.abs(Math.sin(37 * a.x + b.y));
      for (const z of [-1, 1]) {
        const depth = z * (WINDOW_SPEC.thickness / 2 + 0.0001);
        lines.push(a.x, a.y, depth, b.x, b.y, depth);
        colors.push(0.68, 1, 0.94, alpha, 0.88, 1, 1, exposed ? 0.56 : alpha * 0.55);
      }
    }
    this.cracks.geometry.dispose();
    this.cracks.geometry = new THREE.BufferGeometry();
    this.cracks.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
    this.cracks.geometry.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  }

  // The pane and loose debris each have their own face and edge batch.
  private batchAttached(remaining: Set<number>): void {
    this.attached.geometry.dispose();
    const batch = new THREE.BufferGeometry();
    this.attached.geometry = batch;
    this.attached.visible = remaining.size > 0;
    if (!remaining.size) return;

    const positions: number[] = [], normals: number[] = [], uvs: number[] = [];
    // The intact portion has two continuous faces. Internal sidewalls at a
    // shared cut would refract the background again at grazing angles.
    for (const index of remaining) {
      const mesh = this.shards[index].mesh;
      const { position, normal, uv } = mesh.geometry.attributes;
      const group = mesh.geometry.groups[0];
      for (let i = group.start; i < group.start + group.count; i++) {
        positions.push(position.getX(i) + mesh.position.x, position.getY(i) + mesh.position.y,
          position.getZ(i) + mesh.position.z);
        normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
        uvs.push(uv.getX(i), uv.getY(i));
      }
    }
    batch.addGroup(0, positions.length / 3, 0);
    const edgeStart = positions.length / 3;
    const half = WINDOW_SPEC.thickness / 2;
    for (const { a, b, left, right } of this.pattern!.seams) {
      if (remaining.has(left) === remaining.has(right)) continue;
      const [p, q] = remaining.has(left) ? [a, b] : [b, a];
      const n = new THREE.Vector2(q.y - p.y, p.x - q.x).normalize();
      for (const [v, z] of [[p, -half], [q, -half], [q, half], [p, -half], [q, half], [p, half]] as const) {
        positions.push(v.x + this.cracks.position.x, v.y + this.cracks.position.y, WINDOW_SPEC.z + z);
        normals.push(n.x, n.y, 0);
        uvs.push(0, 0);
      }
    }
    batch.addGroup(edgeStart, positions.length / 3 - edgeStart, 1);
    batch.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    batch.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    batch.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  }

  // Transmission for the direct sound path. Use the retained polygons rather
  // than treating the entire wall as open after the first fracture.
  public soundPath(listener: THREE.Vector3, source: THREE.Vector3): 'clear' | 'pane' | 'wall' {
    if (source.z >= WINDOW_SPEC.z - 0.03 || listener.z <= WINDOW_SPEC.z) return 'clear';
    const t = (WINDOW_SPEC.z - listener.z) / (source.z - listener.z);
    const x = listener.x + t * (source.x - listener.x) - left;
    const y = listener.y + t * (source.y - listener.y) - bottom;
    if (x < 0 || y < 0 || x > width || y > height) return 'wall';
    if (!this.isShattered) return 'pane';
    for (const shard of this.shards) {
      if (!shard.isStatic) continue;
      const inside = shard.shape.vertices.every((a, i, vertices) => {
        const b = vertices[(i + 1) % vertices.length];
        return (b.x - a.x) * (y - a.y) >= (b.y - a.y) * (x - a.x);
      });
      if (inside) return 'pane';
    }
    return 'clear';
  }

  public getShardArea(bodyHandle: number): number {
    return this.shardByHandle.get(bodyHandle)?.shape.area ?? 0.03;
  }

  public updateDebris(playerPos: THREE.Vector3, playerVel: THREE.Vector3, dt: number): void {
    const speed = Math.hypot(playerVel.x, playerVel.z);
    if (!this.isShattered) {
      this.damageHistory.advance(dt);
      return;
    }

    const failed = this.support.advance(dt);
    if (failed) {
      this.shards.forEach((s, i) => { if (!s.isStatic) failed.add(i); });
      this.release(failed);
    }
    for (const s of this.shards) {
      if (s.isStatic) continue;
      if (s.age < 0.12) s.age += dt;
      if (speed < 0.2 && s.body.isSleeping()) continue;
      const p = s.body.translation();
      if (p.y > 0.35) continue;
      // Thin stacks may rock by tiny amounts indefinitely. Only sleep a plate
      // after a sustained stable pose, never on a single slow frame.
      if (!s.body.isSleeping()) {
        const r = s.body.rotation();
        const q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
        const v = s.body.linvel();
        const w = s.body.angvel();
        if (Math.hypot(v.x, v.y, v.z) > 0.06 || Math.hypot(w.x, w.y, w.z) > 0.9) {
          s.quiet = undefined;
        } else if (!s.quiet || s.quiet.anchor.distanceTo(p) > 0.003 ||
          Math.abs(s.quiet.orientation.dot(q)) < 0.99985) {
          s.quiet = { anchor: new THREE.Vector3().copy(p),
            orientation: q, time: 0 };
        } else if ((s.quiet.time += dt) >= 1.25) {
          s.body.sleep();
          s.quiet = undefined;
        }
      }
      if (speed < 0.2) continue;
      const dx = p.x - playerPos.x;
      const dz = p.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.48 && dist > 0.02) {
        // Bound foot contact by acceleration for chips and force for heavy plates.
        const scale = dt * Math.min(8 * s.body.mass(), 6) * (1 - dist / 0.48);
        s.body.applyImpulse({
          x: scale * (2 * dx / dist + playerVel.x),
          y: scale * 0.6,
          z: scale * (2 * dz / dist + playerVel.z),
        }, true);
      }
    }
  }

  public syncFromPhysics(): void {
    let changed = this.layoutDirty;
    if (this.layoutDirty) this.debris.rebuild(this.shards.filter(s => !s.isStatic).map(s => s.mesh));
    for (const s of this.shards) {
      if (s.isStatic) continue;
      const sleeping = s.body.isSleeping();
      if (!this.layoutDirty && sleeping && s.sleeping) continue;
      s.sleeping = sleeping;
      changed = true;
      const t = s.body.translation();
      const r = s.body.rotation();
      s.mesh.position.set(t.x, t.y, t.z);
      s.mesh.quaternion.set(r.x, r.y, r.z, r.w);
      this.debris.update(s.mesh);
    }
    this.layoutDirty = false;
    if (!changed) return;
    this.shadows.clear();
    for (const s of this.shards) {
      if (s.isStatic) continue;
      const t = s.mesh.position;
      if (t.y < 0.085) {
        const { vertices, center, area } = s.shape;
        if (!s.axis) {
          const end = vertices.reduce((a, b) => a.distanceToSquared(center) > b.distanceToSquared(center) ? a : b);
          s.axis = new THREE.Vector3(end.x - center.x, end.y - center.y, 0);
        }
        const axis = this.axis.copy(s.axis).applyQuaternion(s.mesh.quaternion);
        const length = Math.max(Math.sqrt(area), 1.7 * Math.hypot(axis.x, axis.z));
        this.shadows.add(s.mesh.position, 0, length * 1.6, area / length * 2.1,
          Math.atan2(axis.z, axis.x), 0.29 * (1 - THREE.MathUtils.smoothstep(t.y, 0.006, 0.085)));
      }
    }
  }

  public reset(): void {
    this.support = new PaneSupport();
    this.shadows.clear();
    for (const s of this.shards) {
      s.mesh.geometry.dispose();
      this.physics.removeBody(s.body);
    }
    this.shards = [];
    this.debris.rebuild([]);
    this.layoutDirty = false;
    this.shardByHandle.clear();
    this.isShattered = false;

    this.scene.remove(this.cracks, this.attached);
    this.attached.geometry.dispose();
    this.cracks.geometry.dispose();
    this.pattern = undefined;
    this.damageHistory = new PaneDamage(width, height);
    if (!this.intactMesh) this.createIntactPane();
  }
}
