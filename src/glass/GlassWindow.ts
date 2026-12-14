import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { EXTINGUISHER_MASS, GLASS_DENSITY, PhysicsWorld } from '../physics/PhysicsWorld';
import { WINDOW_SPEC } from '../scene/RoomBuilder';
import { extrude, fracture, supported } from './GlassFracture';

interface ActiveShard {
  mesh: THREE.Mesh;
  body: RAPIER.RigidBody;
  area: number;
  isStatic: boolean;
  quiet?: { anchor: THREE.Vector3; orientation: THREE.Quaternion; time: number };
}

export class GlassWindow {
  private readonly scene: THREE.Scene;
  private readonly physics: PhysicsWorld;
  private readonly glassMat: THREE.MeshPhysicalMaterial;
  private readonly edgeMat: THREE.MeshPhysicalMaterial;

  private intactMesh: THREE.Mesh | null = null;
  private intactBody: RAPIER.RigidBody | null = null;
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
    this.scene = scene;
    this.physics = physics;

    const smudgeTex = new THREE.TextureLoader().load('/assets/textures/glass_smudges.jpg');
    smudgeTex.wrapS = THREE.RepeatWrapping;
    smudgeTex.wrapT = THREE.RepeatWrapping;
    smudgeTex.repeat.set(1.5, 1.0);

    this.glassMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      transmission: 0.95,
      ior: 1.52,
      thickness: WINDOW_SPEC.thickness,
      roughness: 0.055,
      roughnessMap: smudgeTex,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      metalness: 0.0,
      envMapIntensity: 2.1,
      attenuationColor: new THREE.Color('#cfeae0'),
      attenuationDistance: 0.45,
    });

    this.edgeMat = new THREE.MeshPhysicalMaterial({
      color: '#9ad4c2',
      transmission: 0.55,
      ior: 1.52,
      roughness: 0.16,
      clearcoat: 0.85,
      clearcoatRoughness: 0.08,
      metalness: 0.0,
      envMapIntensity: 2.0,
    });

    this.attached = new THREE.Mesh(new THREE.BufferGeometry(), [this.glassMat, this.edgeMat]);
    this.attached.receiveShadow = true;
    this.createIntactPane();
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

  public shatter(worldImpactPoint: THREE.Vector3, impactSpeed: number): void {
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

    this.pattern = fracture(paneW, paneH, new THREE.Vector2(impactU, impactV), impactSpeed);
    for (const f of this.pattern.fragments) {
      const { geometry, hull } = extrude(f, paneW, paneH, WINDOW_SPEC.thickness);
      const mesh = new THREE.Mesh(geometry, [this.glassMat, this.edgeMat]);
      mesh.position.set(paneLeft + f.center.x, paneBottom + f.center.y, WINDOW_SPEC.z);
      mesh.receiveShadow = true;

      const body = this.physics.createShardBody(mesh.position, mesh.quaternion, hull, true);
      const shard = { mesh, body, area: f.area, isStatic: true };
      this.shards.push(shard);
      this.shardByHandle.set(body.handle, shard);
    }
    this.cracks.position.set(paneLeft, paneBottom, WINDOW_SPEC.z);
    this.scene.add(this.cracks, this.attached);
    this.damage(worldImpactPoint, impactSpeed);
  }

  public hitAttachedShard(handle: number, point: THREE.Vector3, speed: number): boolean {
    const target = this.shardByHandle.get(handle);
    if (!target?.isStatic) return false;
    this.damage(point, speed, target);
    return true;
  }

  private damage(point: THREE.Vector3, speed: number, target?: ActiveShard): void {
    const { fragments, seams } = this.pattern!;
    const radius = THREE.MathUtils.clamp(0.13 + speed * 0.027, 0.2, 0.61) * (target ? 0.82 : 1);
    const loose = new Set<number>();
    this.shards.forEach((s, i) => {
      const p = s.mesh.position;
      if (!s.isStatic || s === target || Math.hypot(p.x - point.x, p.y - point.y) < radius) {
        loose.add(i);
      }
    });
    const remaining = supported(fragments, loose);
    // Share a finite fraction of the strike across newly released glass.
    // Already loose pieces get their impulses exclusively from Rapier.
    const releasedMass = this.shards.reduce((total, s, i) =>
      total + (s.isStatic && loose.has(i) ? s.area * WINDOW_SPEC.thickness * GLASS_DENSITY : 0), 0);
    const transfer = EXTINGUISHER_MASS / (EXTINGUISHER_MASS + releasedMass);
    const launchSpeed = Math.min(7, speed * 0.48, speed * transfer);
    this.shards.forEach((s, i) => {
      if (!s.isStatic || remaining.has(i)) return;
      s.isStatic = false;
      this.scene.add(s.mesh);
      s.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      // Unsupported plates start from rest and fall under gravity.
      if (!loose.has(i)) return;
      const dx = s.mesh.position.x - point.x, dy = s.mesh.position.y - point.y;
      const distance = Math.max(0.06, Math.hypot(dx, dy));
      const kick = launchSpeed / (1 + 2 * distance);
      const spin = THREE.MathUtils.randFloatSpread;
      s.body.setLinvel({
        x: kick * (dx / distance * 0.52 + spin(0.15)),
        y: kick * (dy / distance * 0.42 + spin(0.15)),
        z: -kick * (1 + spin(0.48)),
      }, true);
      const rotation = Math.min(16, kick / Math.sqrt(s.area));
      s.body.setAngvel({ x: spin(rotation), y: spin(rotation), z: spin(rotation) }, true);
    });

    this.batchAttached(remaining);

    // Fade across intact seams and catch light along newly exposed rims.
    const lines: number[] = [];
    const colors: number[] = [];
    for (const { a, b, left, right } of seams) {
      if (!remaining.has(left) && !remaining.has(right)) continue;
      const exposed = remaining.has(left) !== remaining.has(right);
      const alpha = exposed ? 0.96 : 0.22 + 0.28 * Math.abs(Math.sin(37 * a.x + b.y));
      for (const z of [-1, 1]) {
        const depth = z * (WINDOW_SPEC.thickness / 2 + 0.0001);
        lines.push(a.x, a.y, depth, b.x, b.y, depth);
        colors.push(0.68, 1, 0.94, alpha, 0.88, 1, 1, exposed ? 0.86 : alpha * 0.55);
      }
    }
    this.cracks.geometry.dispose();
    this.cracks.geometry = new THREE.BufferGeometry();
    this.cracks.geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
    this.cracks.geometry.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  }

  // Fixed pieces share two draw calls until the next hit. Keep the original
  // mesh off-scene until it detaches so it can immediately follow its body.
  private batchAttached(remaining: Set<number>): void {
    this.attached.geometry.dispose();
    const batch = new THREE.BufferGeometry();
    this.attached.geometry = batch;
    this.attached.visible = remaining.size > 0;
    if (!remaining.size) return;

    const positions: number[] = [], normals: number[] = [], uvs: number[] = [];
    for (const material of [0, 1]) {
      const start = positions.length / 3;
      for (const index of remaining) {
        const mesh = this.shards[index].mesh;
        const { position, normal, uv } = mesh.geometry.attributes;
        const group = mesh.geometry.groups[material];
        for (let i = group.start; i < group.start + group.count; i++) {
          positions.push(position.getX(i) + mesh.position.x, position.getY(i) + mesh.position.y,
            position.getZ(i) + mesh.position.z);
          normals.push(normal.getX(i), normal.getY(i), normal.getZ(i));
          uvs.push(uv.getX(i), uv.getY(i));
        }
      }
      batch.addGroup(start, positions.length / 3 - start, material);
    }
    batch.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    batch.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    batch.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  }

  public getShardArea(bodyHandle: number): number {
    return this.shardByHandle.get(bodyHandle)?.area ?? 0.03;
  }

  public updateDebris(playerPos: THREE.Vector3, playerVel: THREE.Vector3, dt: number): void {
    const speed = Math.hypot(playerVel.x, playerVel.z);
    if (!this.isShattered) return;

    for (const s of this.shards) {
      if (s.isStatic) continue;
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
    for (const s of this.shards) {
      if (s.isStatic) continue;
      const t = s.body.translation();
      const r = s.body.rotation();
      s.mesh.position.set(t.x, t.y, t.z);
      s.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }

  public reset(): void {
    for (const s of this.shards) {
      this.scene.remove(s.mesh);
      s.mesh.geometry.dispose();
      this.physics.removeBody(s.body);
    }
    this.shards = [];
    this.shardByHandle.clear();
    this.isShattered = false;

    this.scene.remove(this.cracks, this.attached);
    this.attached.geometry.dispose();
    this.cracks.geometry.dispose();
    this.pattern = undefined;
    if (!this.intactMesh) this.createIntactPane();
  }
}
