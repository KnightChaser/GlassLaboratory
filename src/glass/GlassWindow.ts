import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { WINDOW_SPEC } from '../scene/RoomBuilder';
import {
  createSpiderwebCrackTextures,
  generateGlassShards,
  SpiderwebTextures,
} from './GlassFracture';

interface ActiveShard {
  mesh: THREE.Mesh;
  body: RAPIER.RigidBody;
  area: number;
  isStatic: boolean;
}

export class GlassWindow {
  private readonly scene: THREE.Scene;
  private readonly physics: PhysicsWorld;
  private readonly glassMat: THREE.MeshPhysicalMaterial;
  private readonly shardFaceMat: THREE.MeshPhysicalMaterial;
  private readonly edgeMat: THREE.MeshPhysicalMaterial;
  private readonly attachedShardMat: THREE.MeshPhysicalMaterial;

  private intactMesh: THREE.Mesh | null = null;
  private intactBody: RAPIER.RigidBody | null = null;
  private crackTextures: SpiderwebTextures | null = null;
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
      thickness: 0.018,
      roughness: 0.055,
      roughnessMap: smudgeTex,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      metalness: 0.0,
      envMapIntensity: 2.1,
      attenuationColor: new THREE.Color('#cfeae0'),
      attenuationDistance: 0.45,
    });

    this.shardFaceMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      transmission: 0.96,
      ior: 1.52,
      thickness: 0.014,
      roughness: 0.03,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      metalness: 0.0,
      envMapIntensity: 2.3,
      attenuationColor: new THREE.Color('#c8e8dc'),
      attenuationDistance: 0.4,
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

    const placeholderTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    placeholderTex.needsUpdate = true;

    this.attachedShardMat = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      transmission: 0.92,
      ior: 1.52,
      thickness: 0.014,
      roughness: 0.14,
      roughnessMap: placeholderTex,
      bumpMap: placeholderTex,
      bumpScale: 0.015,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      metalness: 0.0,
      envMapIntensity: 2.2,
      attenuationColor: new THREE.Color('#c8e8dc'),
      attenuationDistance: 0.4,
    });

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

    this.crackTextures = createSpiderwebCrackTextures(paneW, paneH, impactU, impactV);
    this.attachedShardMat.roughnessMap = this.crackTextures.roughnessMap;
    this.attachedShardMat.bumpMap = this.crackTextures.bumpMap;
    this.attachedShardMat.needsUpdate = true;

    const specs = generateGlassShards(
      paneW,
      paneH,
      WINDOW_SPEC.thickness,
      impactU,
      impactV,
      impactSpeed
    );

    const identityQuat = new THREE.Quaternion();
    const impulseScale = THREE.MathUtils.clamp(impactSpeed * 0.45, 1.5, 6.5);

    for (const spec of specs) {
      const wx = paneLeft + spec.localCenter.x;
      const wy = paneBottom + spec.localCenter.y;
      const wz = WINDOW_SPEC.z;

      const faceMat = spec.isEdgeAnchored ? this.attachedShardMat : this.shardFaceMat;
      const mesh = new THREE.Mesh(spec.geometry, [faceMat, this.edgeMat]);
      mesh.position.set(wx, wy, wz);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      this.scene.add(mesh);

      const body = this.physics.createShardBody(
        new THREE.Vector3(wx, wy, wz),
        identityQuat,
        spec.hullVertices,
        spec.isEdgeAnchored
      );

      if (!spec.isEdgeAnchored) {
        const dx = wx - worldImpactPoint.x;
        const dy = wy - worldImpactPoint.y;
        const dist = Math.max(0.08, Math.hypot(dx, dy));
        const falloff = 1.0 / (1.0 + dist * 1.4);

        const vx = (dx / dist) * impulseScale * falloff * 0.65 + (Math.random() - 0.5) * 0.8;
        const vy = (dy / dist) * impulseScale * falloff * 0.45 + (Math.random() - 0.3) * 0.6;
        const vz = -impulseScale * (0.45 + falloff * 0.9) - Math.random() * 1.2;

        body.setLinvel({ x: vx, y: vy, z: vz }, true);
        body.setAngvel(
          {
            x: (Math.random() - 0.5) * 14,
            y: (Math.random() - 0.5) * 14,
            z: (Math.random() - 0.5) * 14,
          },
          true
        );
      }

      const shard: ActiveShard = {
        mesh,
        body,
        area: spec.area,
        isStatic: spec.isEdgeAnchored,
      };
      this.shards.push(shard);
      this.shardByHandle.set(body.handle, shard);
    }

    // Spawn 14 tiny micro-splinters right at the impact point
    const splinterCount = 14;
    for (let i = 0; i < splinterCount; i++) {
      const s = 0.012 + Math.random() * 0.018;
      const shape = new THREE.Shape();
      shape.moveTo(-s, -s * 0.5);
      shape.lineTo(s * 0.8, -s * 0.3);
      shape.lineTo(s * 0.2, s);
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: WINDOW_SPEC.thickness * 0.8,
        bevelEnabled: false,
      });
      geo.translate(0, 0, -WINDOW_SPEC.thickness * 0.4);

      const sx = worldImpactPoint.x + (Math.random() - 0.5) * 0.22;
      const sy = worldImpactPoint.y + (Math.random() - 0.5) * 0.22;
      const sz = WINDOW_SPEC.z + (Math.random() - 0.5) * 0.02;

      const mesh = new THREE.Mesh(geo, [this.shardFaceMat, this.edgeMat]);
      mesh.position.set(sx, sy, sz);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      this.scene.add(mesh);

      const hull = new Float32Array([
        -s, -s * 0.5, 0.005,
        s * 0.8, -s * 0.3, 0.005,
        s * 0.2, s, 0.005,
        -s, -s * 0.5, -0.005,
        s * 0.8, -s * 0.3, -0.005,
        s * 0.2, s, -0.005,
      ]);
      const body = this.physics.createShardBody(
        new THREE.Vector3(sx, sy, sz),
        identityQuat,
        hull,
        false
      );
      body.setLinvel(
        {
          x: (Math.random() - 0.5) * 3.2,
          y: (Math.random() - 0.2) * 2.4,
          z: -impulseScale * (0.6 + Math.random() * 0.8),
        },
        true
      );
      body.setAngvel(
        {
          x: (Math.random() - 0.5) * 22,
          y: (Math.random() - 0.5) * 22,
          z: (Math.random() - 0.5) * 22,
        },
        true
      );

      const splinter: ActiveShard = { mesh, body, area: s * s, isStatic: false };
      this.shards.push(splinter);
      this.shardByHandle.set(body.handle, splinter);
    }
  }

  public hitAttachedShard(
    bodyHandle: number,
    impactPoint: THREE.Vector3,
    impactSpeed: number
  ): boolean {
    const target = this.shardByHandle.get(bodyHandle);
    if (!target || !target.isStatic) return false;

    const impulseScale = THREE.MathUtils.clamp(impactSpeed * 0.4, 1.2, 5.0);
    let knockedAny = false;

    for (const s of this.shards) {
      if (!s.isStatic) continue;
      const p = s.body.translation();
      const dist = Math.hypot(p.x - impactPoint.x, p.y - impactPoint.y);
      if (s === target || dist <= 0.42) {
        s.isStatic = false;
        s.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
        s.body.setLinvel(
          {
            x: (p.x - impactPoint.x) * 1.5 + (Math.random() - 0.5) * 0.8,
            y: (p.y - impactPoint.y) * 1.2 + 0.3,
            z: -impulseScale * (0.5 + Math.random() * 0.5),
          },
          true
        );
        s.body.setAngvel(
          {
            x: (Math.random() - 0.5) * 10,
            y: (Math.random() - 0.5) * 10,
            z: (Math.random() - 0.5) * 10,
          },
          true
        );
        knockedAny = true;
      }
    }

    return knockedAny;
  }

  public getShardArea(bodyHandle: number): number {
    return this.shardByHandle.get(bodyHandle)?.area ?? 0.03;
  }

  public nudgeShardsNear(playerPos: THREE.Vector3, playerVel: THREE.Vector3): void {
    const speed = Math.hypot(playerVel.x, playerVel.z);
    if (speed < 0.2 || !this.isShattered) return;

    for (const s of this.shards) {
      if (s.isStatic) continue;
      const p = s.body.translation();
      if (p.y > 0.35) continue;
      const dx = p.x - playerPos.x;
      const dz = p.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.48 && dist > 0.02) {
        const push = (0.48 - dist) * 2.2;
        s.body.applyImpulse(
          {
            x: (dx / dist) * push * 0.02 + playerVel.x * 0.004,
            y: 0.004,
            z: (dz / dist) * push * 0.02 + playerVel.z * 0.004,
          },
          true
        );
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

    if (this.crackTextures) {
      this.crackTextures.bumpMap.dispose();
      this.crackTextures.roughnessMap.dispose();
      this.crackTextures = null;
    }

    if (!this.intactMesh) {
      this.createIntactPane();
    }
  }
}
