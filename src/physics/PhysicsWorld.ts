import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

export const GLASS_DENSITY = 2500; // kg/m³
export const EXTINGUISHER_MASS = 6; // kg, including the base

export type BodyTag = 'world' | 'extinguisher' | 'glass_pane' | 'glass_shard';

export type Surface = 'wood' | 'masonry' | 'metal' | 'glass';

export interface SurfaceMotion {
  point: THREE.Vector3;
  surface: Surface;
  slip: number;
  roll: number;
}

export interface CollisionImpact {
  direction: THREE.Vector3;
  surface: Surface;
  impulse: number;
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
  private readonly surfaces = new Map<number, Surface>();
  private readonly colliderTags = new Map<number, BodyTag>();
  private readonly colliderToBody = new Map<number, RAPIER.RigidBody>();
  private readonly motion = new Map<number, {
    center: RAPIER.Vector;
    linear: RAPIER.Vector;
    angular: RAPIER.Vector;
  }>();
  private accumulated = 0;
  public static readonly dt = 1 / 120;
  private callbacks: PhysicsCallbacks = {};

  private constructor(world: RAPIER.World) {
    this.world = world;
    world.timestep = PhysicsWorld.dt;
    // The glass is only 12 mm thick. Keep stack penetration below a millimeter.
    world.integrationParameters.normalizedAllowedLinearError = 0.00035;
    world.integrationParameters.numSolverIterations = 6;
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
    restitution = 0.06,
    surface: Surface = tag === 'glass_pane' ? 'glass' : 'masonry'
  ): RAPIER.RigidBody {
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(center.x, center.y, center.z);
    const body = this.world.createRigidBody(bodyDesc);
    const colliderDesc = RAPIER.ColliderDesc.cuboid(halfExtents.x, halfExtents.y, halfExtents.z)
      .setFriction(friction)
      .setRestitution(restitution)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);

    const collider = this.world.createCollider(colliderDesc, body);
    this.surfaces.set(collider.handle, surface);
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
    // Six kg total, weighted toward the base. Explicit masses avoid double-counting overlapping volumes.
    const cylDesc = RAPIER.ColliderDesc.cylinder(0.25, 0.076)
      .setMass(EXTINGUISHER_MASS - 0.75)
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
      .setDensity(GLASS_DENSITY)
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
      this.surfaces.delete(col.handle);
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

  // Once per render, inspect only the tank's actual supporting contacts.
  public surfaceMotion(body: RAPIER.RigidBody): SurfaceMotion | undefined {
    if (body.isSleeping()) return;
    const linear = new THREE.Vector3().copy(body.linvel());
    const spin = new THREE.Vector3().copy(body.angvel());
    const center = body.worldCom();
    let best: SurfaceMotion | undefined;
    for (let i = 0; i < body.numColliders(); i++) {
      const collider = body.collider(i);
      this.world.contactPairsWith(collider, other => {
        const surface = this.surfaces.get(other.handle);
        if (!surface) return;
        this.world.contactPair(collider, other, m => {
          const normal = new THREE.Vector3().copy(m.normal());
          for (let j = 0; j < m.numSolverContacts(); j++) {
            if (m.solverContactDist(j) > 0.001) continue;
            const point = new THREE.Vector3().copy(m.solverContactPoint(j));
            const rim = spin.clone().cross(point.clone().sub(center)).projectOnPlane(normal);
            const travel = linear.clone().projectOnPlane(normal);
            const slip = rim.clone().add(travel).length();
            const roll = Math.max(0, Math.min(travel.length(), rim.length()) - slip);
            if (slip + roll < 0.13 || (best && best.slip + best.roll >= slip + roll)) continue;
            best = { point, surface, slip, roll };
          }
        });
      });
    }
    return best;
  }

  private velocityAt(body: RAPIER.RigidBody, point: THREE.Vector3): THREE.Vector3 {
    const state = this.motion.get(body.handle);
    if (!state) return new THREE.Vector3();
    return new THREE.Vector3().copy(state.angular)
      .cross(point.clone().sub(state.center)).add(state.linear);
  }

  private step(): void {
    this.motion.clear();
    this.world.forEachActiveRigidBody(body => {
      this.motion.set(body.handle, {
        center: body.worldCom(), linear: body.linvel(), angular: body.angvel(),
      });
    });
    this.world.step(this.eventQueue);

    // Keep the strongest closing contact per body pair, even for a compound base.
    // Dispatch after draining so fracture cannot invalidate the manifold being read.
    type Contact = { impact: CollisionImpact; fire: () => void; floorOrWall: boolean };
    const events = new Map<number, Map<number, Contact>>();
    this.eventQueue.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const a = this.colliderToBody.get(h1), b = this.colliderToBody.get(h2);
      if (!a || !b) return;
      const t1 = this.colliderTags.get(h1), t2 = this.colliderTags.get(h2);
      const other = t1 === 'extinguisher' ? t2 : t2 === 'extinguisher' ? t1 : undefined;
      const shard = t1 === 'glass_shard' ? a : t2 === 'glass_shard' ? b : undefined;
      if (!other && !shard) return;
      const low = Math.min(a.handle, b.handle), high = Math.max(a.handle, b.handle);
      const pairs = events.get(low) ?? new Map<number, Contact>();
      this.world.contactPair(this.world.getCollider(h1), this.world.getCollider(h2), (m, flipped) => {
        const normal = new THREE.Vector3().copy(m.normal());
        if (flipped) normal.negate();
        let measured = 0;
        for (let j = 0; j < m.numContacts(); j++) measured += m.contactImpulse(j);
        for (let i = 0; i < m.numSolverContacts(); i++) {
          const point = new THREE.Vector3().copy(m.solverContactPoint(i));
          const speed = this.velocityAt(a, point).sub(this.velocityAt(b, point)).dot(normal);
          if (speed < (other ? 0.42 : 0.72) || speed <= (pairs.get(high)?.impact.speed ?? 0)) continue;
          // CCD may report a contact before the solver has applied an impulse.
          const inverseMass = a.invMass() + b.invMass();
          const impulse = measured > 0 ? measured : speed / Math.max(inverseMass, 1e-6);
          const surface = this.surfaces.get(t1 === 'world' ? h1 : h2) ?? 'glass';
          const direction = this.velocityAt(t2 === 'extinguisher' ? b : a, point).normalize();
          const impact = { point, speed, impulse, surface, direction };
          const fire = () => {
            if (other === 'glass_pane') this.callbacks.onExtinguisherGlassImpact?.(impact);
            else if (other === 'world') this.callbacks.onExtinguisherImpact?.(impact);
            else if (shard && other) this.callbacks.onExtinguisherShardImpact?.(shard.handle, impact);
            else if (shard) this.callbacks.onShardImpact?.(shard.handle, impact);
          };
          pairs.set(high, { impact, fire, floorOrWall: other === 'world' });
          events.set(low, pairs);
        }
      });
    });
    // A glass break schedules its own synchronized thud. Give it priority
    // over the same strike's floor event, regardless of collider order.
    if (!events.size) return;
    const pending = Array.from(events.values()).flatMap(pairs => Array.from(pairs.values()));
    pending.sort((a, b) => Number(a.floorOrWall) - Number(b.floorOrWall) || b.impact.speed - a.impact.speed);
    for (const event of pending) event.fire();
  }
}
