import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { ContactShadows } from './ContactShadows';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { createExtinguisherLabelTexture, createPressureGaugeTexture } from './Textures';

export class FireExtinguisher {
  public readonly group: THREE.Group;
  public readonly body: RAPIER.RigidBody;
  public readonly initialPosition = new THREE.Vector3(1.05, 0.295, -0.85);
  private readonly shadow: ContactShadows;
  public isHeld = false;

  constructor(scene: THREE.Scene, physics: PhysicsWorld) {
    this.shadow = new ContactShadows(scene, 1);
    this.group = new THREE.Group();
    this.group.position.copy(this.initialPosition);
    scene.add(this.group);

    this.body = physics.createExtinguisherBody(this.initialPosition);
    void this.loadModel();
  }

  private async loadModel(): Promise<void> {
    try {
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync('/assets/models/fire_extinguisher.glb');
      const model = gltf.scene;

      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const targetHeight = 0.54;
      const scale = targetHeight / Math.max(size.y, 0.001);
      model.scale.setScalar(scale);

      // Recompute bounds after scaling and align bottom to -0.25m (matching Rapier cylinder halfHeight)
      model.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(model);
      const scaledCenter = new THREE.Vector3();
      scaledBox.getCenter(scaledCenter);

      model.position.x -= scaledCenter.x;
      model.position.z -= scaledCenter.z;
      model.position.y -= scaledBox.min.y + 0.25;

      model.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.castShadow = true;
          m.receiveShadow = true;
        }
      });

      this.group.add(model);
    } catch (err) {
      console.warn('Failed to load fire_extinguisher.glb, using procedural fallback:', err);
      this.group.add(this.buildMesh());
    }
  }

  private buildMesh(): THREE.Group {
    const root = new THREE.Group();

    const redEnamel = new THREE.MeshPhysicalMaterial({
      color: '#b81818',
      roughness: 0.22,
      metalness: 0.14,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
    });

    const brassMat = new THREE.MeshStandardMaterial({
      color: '#c9a64b',
      roughness: 0.28,
      metalness: 0.88,
    });

    const blackSteelMat = new THREE.MeshStandardMaterial({
      color: '#1b1e23',
      roughness: 0.42,
      metalness: 0.65,
    });

    const rubberMat = new THREE.MeshStandardMaterial({
      color: '#15171a',
      roughness: 0.82,
      metalness: 0.04,
    });

    const chromeMat = new THREE.MeshStandardMaterial({
      color: '#e5e7eb',
      roughness: 0.18,
      metalness: 0.95,
    });

    // Lathed cylinder body (centered around y=0, total height ~0.52m)
    const profile: THREE.Vector2[] = [
      new THREE.Vector2(0.0, -0.25),
      new THREE.Vector2(0.074, -0.25),
      new THREE.Vector2(0.076, -0.235),
      new THREE.Vector2(0.076, 0.11),
      new THREE.Vector2(0.072, 0.145),
      new THREE.Vector2(0.056, 0.175),
      new THREE.Vector2(0.028, 0.195),
      new THREE.Vector2(0.024, 0.21),
      new THREE.Vector2(0.0, 0.21),
    ];
    const tankGeo = new THREE.LatheGeometry(profile, 32);
    const tank = new THREE.Mesh(tankGeo, redEnamel);
    tank.castShadow = true;
    tank.receiveShadow = true;
    root.add(tank);

    // Bottom rubber/metal skirt
    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.077, 0.078, 0.025, 28),
      blackSteelMat
    );
    skirt.position.y = -0.24;
    skirt.castShadow = true;
    root.add(skirt);

    // Technical label wrapped around cylinder
    const labelTex = createExtinguisherLabelTexture();
    const labelMat = new THREE.MeshStandardMaterial({
      map: labelTex,
      roughness: 0.35,
      metalness: 0.05,
    });
    const labelMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0768, 0.0768, 0.22, 32, 1, true),
      labelMat
    );
    labelMesh.position.y = -0.05;
    labelMesh.rotation.y = -Math.PI * 0.5;
    root.add(labelMesh);

    // Brass valve neck & block
    const valveCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.028, 0.024, 20),
      brassMat
    );
    valveCollar.position.y = 0.218;
    valveCollar.castShadow = true;
    root.add(valveCollar);

    const valveBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.042, 0.044, 0.048),
      brassMat
    );
    valveBody.position.y = 0.248;
    valveBody.castShadow = true;
    root.add(valveBody);

    // Carry handle (lower) & squeeze lever (upper)
    const carryHandle = new THREE.Mesh(
      new THREE.BoxGeometry(0.016, 0.012, 0.115),
      blackSteelMat
    );
    carryHandle.position.set(0, 0.246, -0.052);
    carryHandle.castShadow = true;
    root.add(carryHandle);

    const squeezeLever = new THREE.Mesh(
      new THREE.BoxGeometry(0.016, 0.011, 0.115),
      blackSteelMat
    );
    squeezeLever.position.set(0, 0.278, -0.048);
    squeezeLever.rotation.x = 0.16;
    squeezeLever.castShadow = true;
    root.add(squeezeLever);

    // Safety pin ring
    const pinRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.013, 0.0022, 10, 24),
      chromeMat
    );
    pinRing.position.set(0.028, 0.262, -0.01);
    pinRing.rotation.y = Math.PI * 0.5;
    root.add(pinRing);

    // Pressure gauge
    const gaugeBezel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.012, 20),
      chromeMat
    );
    gaugeBezel.rotation.x = Math.PI * 0.5;
    gaugeBezel.position.set(0, 0.248, 0.026);
    root.add(gaugeBezel);

    const gaugeDial = new THREE.Mesh(
      new THREE.CircleGeometry(0.015, 20),
      new THREE.MeshBasicMaterial({ map: createPressureGaugeTexture() })
    );
    gaugeDial.position.set(0, 0.248, 0.0325);
    root.add(gaugeDial);

    // Discharge hose (curved tube from valve side down along tank)
    const hoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.022, 0.246, 0.008),
      new THREE.Vector3(-0.075, 0.23, 0.025),
      new THREE.Vector3(-0.095, 0.12, 0.03),
      new THREE.Vector3(-0.092, -0.05, 0.025),
      new THREE.Vector3(-0.088, -0.17, 0.015),
    ]);
    const hoseGeo = new THREE.TubeGeometry(hoseCurve, 24, 0.0105, 12, false);
    const hose = new THREE.Mesh(hoseGeo, rubberMat);
    hose.castShadow = true;
    root.add(hose);

    // Flared discharge nozzle
    const nozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.024, 0.065, 16),
      rubberMat
    );
    nozzle.position.set(-0.088, -0.20, 0.015);
    nozzle.castShadow = true;
    root.add(nozzle);

    return root;
  }

  public followGrip(target: THREE.Vector3, orientation: THREE.Quaternion, dt: number): void {
    const b = this.body;
    const velocity = new THREE.Vector3().copy(b.linvel());
    const correction = target.clone().sub(b.translation()).multiplyScalar(15).clampLength(0, 6);
    // Limit pickup acceleration, compensate gravity and leave collision response to Rapier.
    correction.sub(velocity).multiplyScalar(1 - Math.exp(-44 * dt)).clampLength(0, 52 * dt);
    correction.y += 9.81 * dt;
    b.applyImpulse(correction.multiplyScalar(b.mass()), true);

    const q = b.rotation();
    const error = orientation.clone().multiply(new THREE.Quaternion(q.x, q.y, q.z, q.w).invert());
    const axis = new THREE.Vector3(error.x, error.y, error.z);
    const angle = 2 * Math.atan2(axis.length(), Math.abs(error.w));
    axis.normalize().multiplyScalar((error.w < 0 ? -1 : 1) * Math.min(9, 14 * angle));
    const spin = new THREE.Vector3().copy(b.angvel());
    b.setAngvel(spin.lerp(axis, 1 - Math.exp(-38 * dt)), true);
  }

  public syncFromPhysics(): void {
    const t = this.body.translation();
    const r = this.body.rotation();
    this.group.position.set(t.x, t.y, t.z);
    this.group.quaternion.set(r.x, r.y, r.z, r.w);
    this.shadow.clear();
    const onStand = Math.abs(t.x - this.initialPosition.x) < 0.23 && Math.abs(t.z - this.initialPosition.z) < 0.23;
    const floor = onStand ? 0.04 : 0;
    const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(this.group.quaternion);
    const tilt = Math.hypot(axis.x, axis.z);
    const gap = t.y - floor - 0.25 * Math.abs(axis.y) - 0.10 * tilt;
    this.shadow.add(this.group.position, floor, 0.45 + 0.45 * tilt, 0.44,
      Math.atan2(axis.z, axis.x), 0.65 * (1 - THREE.MathUtils.smoothstep(gap, 0, 0.3)));
  }

  public reset(): void {
    this.isHeld = false;
    this.body.setTranslation(
      { x: this.initialPosition.x, y: this.initialPosition.y, z: this.initialPosition.z },
      true
    );
    this.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.syncFromPhysics();
  }
}
