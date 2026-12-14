import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

export type BodyTag = 'world' | 'extinguisher' | 'glass_pane' | 'glass_shard';

export interface CollisionImpact {
  point: THREE.Vector3;
  speed: number;
}

export interface PhysicsCallbacks {
  onExtinguisherGlassImpact?: (impact: CollisionImpact) => void;
  onExtinguisherShardImpact?: (shardHandle: number, impact: CollisionImpact) => void;
  onExtinguisherImpact?: (impact: CollisionImpact) => void;
  onShardImpact?: (shardHandle: number, impact: CollisionImpact) => void;
}

export class PhysicsWorld {
  public readonly world: RAPIER.World;
  private readonly eventQueue: RAPIER.EventQueue;
  private readonly colliderTags = new Map<number, BodyTag>();
  private readonly colliderToBody = new Map<number, RAPIER.RigidBody>();
  private extinguisher?: RAPIER.RigidBody;
  private accumulated = 0;
  public static readonly dt = 1 / 120;
  private callbacks: PhysicsCallbacks = {};

  private constructor(world: RAPIER.World) {
    this.world = world;
    world.timestep = PhysicsWorld.dt;
    this.eventQueue = new RAPIER.EventQueue(true);
  }

  public static async create(): Promise<PhysicsWorld> {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    return new PhysicsWorld(world);
  }

  public setCallbacks(callbacks: PhysicsCallbacks): void {
    this.callbacks = callbacks;
  }

  public addStaticBox(
    center: THREE.Vector3,
    halfExtents: THREE.Vector3,
    tag: BodyTag = 'world',
    friction = 0.7,
    restitution = 0.06
  ): RAPIER.RigidBody {
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(center.x, center.y, center.z);
    const body = this.world.createRigidBody(bodyDesc);
    const colliderDesc = RAPIER.ColliderDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z)
      .setFriction(friction)
      .setRestitution(restitution)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);

    const collider = this.world.createCollider(colliderDesc, body);
    this.colliderTags.set(collider.handle, tag);
    this.colliderToBody.set(collider.handle, body);
    return body;
  }

  public createExtinguisherBody(position: THREE.Vector3): RAPIER.RigidBody {
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(position.x, position.y, position.z)
      .setCcdEnabled(true)
      .setLinearDamping(0.12)
      .setAngularDamping(0.72);

    const body = this.world.createRigidBody(bodyDesc);

    // Main cylinder collider (radius 0.076m, half-height 0.25m)
    this.extinguisher = body;
    // Six kg total, weighted toward the base. Explicit masses avoid double-counting overlapping volumes.
    const cylDesc = RAPIER.ColliderDesc.cylinder(0.25, 0.076)
      .setMass(5.25)
      .setFriction(0.68)
      .setRestitution(0.07)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);

    const collider = this.world.createCollider(cylDesc, body);
    this.colliderTags.set(collider.handle, 'extinguisher');
    this.colliderToBody.set(collider.handle, body);

    // Compound square base cradle collider so the rectangular stand never clips into floors/walls
    const baseDesc = RAPIER.ColliderDesc.cuboid(0.115, 0.045, 0.115)
      .setTranslation(0, -0.205, 0)
      .setMass(0.75)
      .setFriction(0.72)
      .setRestitution(0.035)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    const baseCol = this.world.createCollider(baseDesc, body);
    this.colliderTags.set(baseCol.handle, 'extinguisher');
    this.colliderToBody.set(baseCol.handle, body);
    return body;
  }

  public createShardBody(
    position: THREE.Vector3,
    quaternion: THREE.Quaternion,
    vertices: Float32Array,
    isStatic: boolean
  ): RAPIER.RigidBody {
    const bodyDesc = isStatic
      ? RAPIER.RigidBodyDesc.fixed()
      : RAPIER.RigidBodyDesc.dynamic();
    // Fixed remnants inherit these coefficients when they become dynamic.
    bodyDesc.setLinearDamping(0.08).setAngularDamping(0.52);

    bodyDesc
      .setTranslation(position.x, position.y, position.z)
      .setRotation({ x: quaternion.x, y: quaternion.y, z: quaternion.z, w: quaternion.w });

    const body = this.world.createRigidBody(bodyDesc);

    let colliderDesc = RAPIER.ColliderDesc.convexHull(vertices);
    if (!colliderDesc) {
      colliderDesc = RAPIER.ColliderDesc.cuboid(0.04, 0.04, 0.006);
    }

    colliderDesc
      .setDensity(2500) // kg/m³
      .setFriction(0.65)
      .setRestitution(0.09)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);

    const collider = this.world.createCollider(colliderDesc, body);
    this.colliderTags.set(collider.handle, 'glass_shard');
    this.colliderToBody.set(collider.handle, body);
    return body;
  }

  public removeBody(body: RAPIER.RigidBody): void {
    const numColliders = body.numColliders();
    for (let i = 0; i < numColliders; i++) {
      const col = body.collider(i);
      this.colliderTags.delete(col.handle);
      this.colliderToBody.delete(col.handle);
    }
    this.world.removeRigidBody(body);
  }

  public advance(elapsed: number, beforeStep: (dt: number) => void): void {
    // Discard long background pauses and bound work after a slow frame.
    this.accumulated += Math.min(Math.max(elapsed, 0), 0.1);
    while (this.accumulated + 1e-10 >= PhysicsWorld.dt) {
      beforeStep(PhysicsWorld.dt);
      this.step();
      this.accumulated -= PhysicsWorld.dt;
    }
  }

  private step(): void {
    const incoming = this.extinguisher?.linvel();
    this.world.step(this.eventQueue);

    this.eventQueue.drainCollisionEvents((handle1, handle2, started) => {
      if (!started) return;

      const tag1 = this.colliderTags.get(handle1);
      const tag2 = this.colliderTags.get(handle2);
      const body1 = this.colliderToBody.get(handle1);
      const body2 = this.colliderToBody.get(handle2);
      if (!tag1 || !tag2 || !body1 || !body2) return;

      const v1 = body1.linvel();
      const v2 = body2.linvel();
      const relSpeed = Math.hypot(v1.x - v2.x, v1.y - v2.y, v1.z - v2.z);

      // Extinguisher hitting intact glass pane
      const other = tag1 === 'extinguisher' ? tag2 : tag2 === 'extinguisher' ? tag1 : undefined;
      if (other === 'glass_pane' || other === 'glass_shard') {
        const glass = tag1 === 'extinguisher' ? body2 : body1;
        const fixed = glass.isFixed();
        const speed = fixed && incoming ? Math.abs(incoming.z) : relSpeed;
        if (other === 'glass_shard' && speed < 1.6) return;
        const p = this.extinguisher!.translation();
        const point = new THREE.Vector3(p.x, p.y, glass.translation().z);
        this.world.contactPair(this.world.getCollider(handle1), this.world.getCollider(handle2), manifold => {
          if (manifold.numSolverContacts()) {
            const contact = manifold.solverContactPoint(0);
            point.set(contact.x, contact.y, contact.z);
          }
        });
        if (other === 'glass_pane') this.callbacks.onExtinguisherGlassImpact?.({ point, speed });
        else this.callbacks.onExtinguisherShardImpact?.(glass.handle, { point, speed });
        return;
      }

      if (
        (tag1 === 'extinguisher' && tag2 === 'world') ||
        (tag2 === 'extinguisher' && tag1 === 'world')
      ) {
        if (relSpeed > 0.85) {
          const extBody = tag1 === 'extinguisher' ? body1 : body2;
          const ep = extBody.translation();
          this.callbacks.onExtinguisherImpact?.({
            point: new THREE.Vector3(ep.x, ep.y, ep.z),
            speed: relSpeed,
          });
        }
        return;
      }

      // Glass shard hitting world or another shard
      if (tag1 === 'glass_shard' || tag2 === 'glass_shard') {
        if (relSpeed > 0.7) {
          const shardBody = tag1 === 'glass_shard' ? body1 : body2;
          const sp = shardBody.translation();
          this.callbacks.onShardImpact?.(shardBody.handle, {
            point: new THREE.Vector3(sp.x, sp.y, sp.z),
            speed: relSpeed,
          });
        }
      }
    });
  }
}
