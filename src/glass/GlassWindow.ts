import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { WINDOW_SPEC } from '../scene/RoomBuilder';
import { generateGlassShards } from './GlassFracture';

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
  private readonly edgeMat: THREE.MeshPhysicalMaterial;

  private intactMesh: THREE.Mesh | null = null;
  private intactBody: RAPIER.RigidBody | null = null;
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
      roughness: 0.09,
      roughnessMap: smudgeTex,
      metalness: 0.0,
      envMapIntensity: 1.9,
      attenuationColor: new THREE.Color('#ccebe0'),
      attenuationDistance: 0.55,
    });

    this.edgeMat = new THREE.MeshPhysicalMaterial({
      color: '#b7dcd0',
      transmission: 0.72,
      ior: 1.52,
      roughness: 0.28,
      metalness: 0.0,
      envMapIntensity: 1.3,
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

    const specs = generateGlassShards(
      paneW,
      paneH,
      WINDOW_SPEC.thickness,
      impactU,
      impactV
    );

    const identityQuat = new THREE.Quaternion();
    const impulseScale = THREE.MathUtils.clamp(impactSpeed * 0.45, 1.5, 6.5);

    for (const spec of specs) {
      const wx = paneLeft + spec.localCenter.x;
      const wy = paneBottom + spec.localCenter.y;
      const wz = WINDOW_SPEC.z;

      const mesh = new THREE.Mesh(spec.geometry, [this.glassMat, this.edgeMat]);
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
  }

  public getShardArea(bodyHandle: number): number {
    return this.shardByHandle.get(bodyHandle)?.area ?? 0.03;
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

    if (!this.intactMesh) {
      this.createIntactPane();
    }
  }
}
