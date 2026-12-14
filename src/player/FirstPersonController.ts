import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { FireExtinguisher } from '../scene/FireExtinguisher';
import { ROOM_BOUNDS } from '../scene/RoomBuilder';

export interface ControllerCallbacks {
  onPickup?: () => void;
  onDrop?: () => void;
  onThrow?: (charge: number) => void;
  onFootstep?: (isSprinting: boolean) => void;
  onRetrieveExtinguisher?: () => void;
  onReset?: () => void;
  onToggleMute?: () => void;
  onPointerLockChange?: (locked: boolean) => void;
}

export class FirstPersonController {
  public readonly camera: THREE.PerspectiveCamera;
  private readonly domElement: HTMLElement;
  private readonly extinguisher: FireExtinguisher;
  private readonly callbacks: ControllerCallbacks;

  private yaw = -0.10;
  private pitch = -0.08;
  private isLocked = false;
  private isFallbackActive = false;
  private isDraggingLook = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private keys = new Set<string>();

  private raycaster = new THREE.Raycaster();
  public isAimingAtExtinguisher = false;
  public isChargingThrow = false;
  public throwCharge = 0;

  private walkTime = 0;
  private lastStepIndex = 0;
  private readonly eyeHeight = 1.65;
  private readonly startPos = new THREE.Vector3(-0.2, 1.65, 1.85);
  private readonly heldPos = new THREE.Vector3();
  private readonly heldQuat = new THREE.Quaternion();
  private readonly playerVel = new THREE.Vector3();
  private lookLagX = 0;
  private lookLagY = 0;

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    extinguisher: FireExtinguisher,
    callbacks: ControllerCallbacks = {}
  ) {
    this.camera = camera;
    this.domElement = domElement;
    this.extinguisher = extinguisher;
    this.callbacks = callbacks;

    this.camera.position.copy(this.startPos);
    this.updateCameraRotation();

    this.bindEvents();
  }

  public requestLock(): void {
    try {
      const maybePromise = this.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {
          this.isFallbackActive = true;
          this.callbacks.onPointerLockChange?.(true);
        });
      }
    } catch {
      this.isFallbackActive = true;
      this.callbacks.onPointerLockChange?.(true);
    }
  }

  private bindEvents(): void {
    document.addEventListener('pointerlockchange', () => {
      this.isLocked = document.pointerLockElement === this.domElement;
      if (!this.isLocked) {
        this.keys.clear();
        this.isChargingThrow = false;
        this.throwCharge = 0;
      }
      this.callbacks.onPointerLockChange?.(this.isLocked);
    });

    window.addEventListener('mousemove', (e) => {
      if (this.isLocked) {
        const sensitivity = 0.0021;
        this.yaw -= e.movementX * sensitivity;
        this.pitch -= e.movementY * sensitivity;
        this.pitch = THREE.MathUtils.clamp(this.pitch, -Math.PI * 0.47, Math.PI * 0.47);
        this.lookLagX = THREE.MathUtils.clamp(this.lookLagX - e.movementX * 0.0005, -0.06, 0.06);
        this.lookLagY = THREE.MathUtils.clamp(this.lookLagY - e.movementY * 0.0005, -0.05, 0.05);
        this.updateCameraRotation();
      } else if (this.isFallbackActive && this.isDraggingLook) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        const sensitivity = 0.003;
        this.yaw -= dx * sensitivity;
        this.pitch -= dy * sensitivity;
        this.pitch = THREE.MathUtils.clamp(this.pitch, -Math.PI * 0.47, Math.PI * 0.47);
        this.lookLagX = THREE.MathUtils.clamp(this.lookLagX - dx * 0.0006, -0.06, 0.06);
        this.lookLagY = THREE.MathUtils.clamp(this.lookLagY - dy * 0.0006, -0.05, 0.05);
        this.updateCameraRotation();
      }
    });

    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);

      if (e.code === 'KeyR') {
        this.callbacks.onReset?.();
        return;
      }
      if (e.code === 'KeyF') {
        this.callbacks.onRetrieveExtinguisher?.();
        return;
      }
      if (e.code === 'KeyM') {
        this.callbacks.onToggleMute?.();
        return;
      }

      if (!this.isLocked && !this.isFallbackActive) return;

      if (e.code === 'KeyE') {
        if (!this.extinguisher.isHeld && this.isAimingAtExtinguisher) {
          this.pickUp();
        }
      } else if (e.code === 'KeyG') {
        if (this.extinguisher.isHeld) {
          this.drop();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('mousedown', (e) => {
      if (!this.isLocked && !this.isFallbackActive) return;

      if (this.isFallbackActive && e.button === 0) {
        this.isDraggingLook = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }

      if (e.button === 0) {
        if (this.extinguisher.isHeld) {
          this.isChargingThrow = true;
          this.throwCharge = 0;
        } else if (this.isAimingAtExtinguisher) {
          this.pickUp();
        }
      } else if (e.button === 2) {
        if (this.extinguisher.isHeld) {
          this.drop();
        }
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (this.isFallbackActive && e.button === 0) {
        this.isDraggingLook = false;
      }
      if (!this.isLocked && !this.isFallbackActive) return;
      if (e.button === 0 && this.isChargingThrow && this.extinguisher.isHeld) {
        this.throwExtinguisher(this.throwCharge);
        this.isChargingThrow = false;
        this.throwCharge = 0;
      }
    });

    window.addEventListener('contextmenu', (e) => {
      if (this.isLocked) e.preventDefault();
    });
  }

  private updateCameraRotation(): void {
    const euler = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(euler);
  }

  private pickUp(): void {
    this.extinguisher.isHeld = true;
    const t = this.extinguisher.body.translation();
    const r = this.extinguisher.body.rotation();
    this.heldPos.set(t.x, t.y, t.z);
    this.heldQuat.set(r.x, r.y, r.z, r.w);
    this.extinguisher.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    this.callbacks.onPickup?.();
  }

  private drop(): void {
    this.extinguisher.isHeld = false;
    this.isChargingThrow = false;
    this.throwCharge = 0;
    this.extinguisher.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);

    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    this.extinguisher.body.setLinvel(
      { x: forward.x * 1.4, y: 0.4, z: forward.z * 1.4 },
      true
    );
    this.callbacks.onDrop?.();
  }

  private throwExtinguisher(charge: number): void {
    this.extinguisher.isHeld = false;
    this.extinguisher.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);

    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
    const speed = THREE.MathUtils.lerp(7.2, 16.8, charge);

    // Place slightly ahead of camera to avoid self-clipping
    const releasePos = this.camera.position.clone().addScaledVector(forward, 0.55);
    releasePos.x = THREE.MathUtils.clamp(releasePos.x, -ROOM_BOUNDS.halfW + 0.25, ROOM_BOUNDS.halfW - 0.25);
    releasePos.z = THREE.MathUtils.clamp(releasePos.z, -ROOM_BOUNDS.halfD + 0.35, ROOM_BOUNDS.halfD - 0.25);

    this.extinguisher.body.setTranslation(
      { x: releasePos.x, y: releasePos.y, z: releasePos.z },
      true
    );
    this.extinguisher.body.setLinvel(
      {
        x: forward.x * speed + this.playerVel.x * 0.35,
        y: forward.y * speed + 1.15,
        z: forward.z * speed + this.playerVel.z * 0.35,
      },
      true
    );
    // Natural forward-pitch tumble around local right axis
    const tumble = right.multiplyScalar(-(2.2 + charge * 3.8));
    this.extinguisher.body.setAngvel(
      {
        x: tumble.x + (Math.random() - 0.5) * 0.8,
        y: tumble.y + (Math.random() - 0.5) * 0.8,
        z: tumble.z + (Math.random() - 0.5) * 0.8,
      },
      true
    );

    this.callbacks.onThrow?.(charge);
  }

  public update(dt: number): void {
    // Movement
    if (this.isLocked || this.isFallbackActive) {
      const forward = new THREE.Vector3(0, 0, -1).applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        this.yaw
      );
      const right = new THREE.Vector3(1, 0, 0).applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        this.yaw
      );

      const move = new THREE.Vector3();
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) move.add(forward);
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) move.sub(forward);
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) move.add(right);
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) move.sub(right);

      this.playerVel.set(0, 0, 0);
      if (move.lengthSq() > 0) {
        move.normalize();
        const isSprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
        const speed = isSprinting ? 4.8 : 3.0;
        this.playerVel.copy(move).multiplyScalar(speed);
        this.camera.position.addScaledVector(move, speed * dt);
        this.walkTime += dt * (isSprinting ? 11 : 7.5);
        const stepIndex = Math.floor(this.walkTime / Math.PI);
        if (stepIndex > this.lastStepIndex) {
          this.lastStepIndex = stepIndex;
          this.callbacks.onFootstep?.(isSprinting);
        }
      }

      // Clamp inside room
      const margin = 0.42;
      this.camera.position.x = THREE.MathUtils.clamp(
        this.camera.position.x,
        -ROOM_BOUNDS.halfW + margin,
        ROOM_BOUNDS.halfW - margin
      );
      this.camera.position.z = THREE.MathUtils.clamp(
        this.camera.position.z,
        -ROOM_BOUNDS.halfD + margin,
        ROOM_BOUNDS.halfD - margin
      );
      this.camera.position.y = this.eyeHeight;
    }

    // Raycast for extinguisher pickup
    if (!this.extinguisher.isHeld) {
      this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
      const hits = this.raycaster.intersectObject(this.extinguisher.group, true);
      this.isAimingAtExtinguisher = hits.length > 0 && hits[0].distance <= 2.75;
    } else {
      this.isAimingAtExtinguisher = false;
    }

    // Charge throw
    if (this.isChargingThrow && this.extinguisher.isHeld) {
      this.throwCharge = Math.min(1, this.throwCharge + dt * 1.15);
    }

    // Decay look inertia lag
    this.lookLagX *= Math.exp(-10 * dt);
    this.lookLagY *= Math.exp(-10 * dt);

    // Update held extinguisher kinematic target with weighted spring-damping
    if (this.extinguisher.isHeld) {
      const swayX = Math.sin(this.walkTime) * 0.011;
      const swayY = Math.abs(Math.cos(this.walkTime)) * 0.014;
      const pullBack = this.throwCharge * 0.14;

      const offset = new THREE.Vector3(
        0.28 + swayX + this.lookLagX,
        -0.22 + swayY + this.lookLagY,
        -0.52 + pullBack
      );
      offset.applyQuaternion(this.camera.quaternion);
      const targetPos = this.camera.position.clone().add(offset);
      targetPos.x = THREE.MathUtils.clamp(targetPos.x, -ROOM_BOUNDS.halfW + 0.18, ROOM_BOUNDS.halfW - 0.18);
      targetPos.z = THREE.MathUtils.clamp(targetPos.z, -ROOM_BOUNDS.halfD + 0.25, ROOM_BOUNDS.halfD - 0.18);

      const tilt = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(-0.18 + this.throwCharge * 0.35 + this.lookLagY * 1.4, 0.25 - this.lookLagX * 1.4, 0.08)
      );
      const targetQuat = this.camera.quaternion.clone().multiply(tilt);

      const posAlpha = 1 - Math.exp(-12 * dt);
      const rotAlpha = 1 - Math.exp(-10 * dt);
      this.heldPos.lerp(targetPos, posAlpha);
      this.heldQuat.slerp(targetQuat, rotAlpha);

      this.extinguisher.body.setNextKinematicTranslation({
        x: this.heldPos.x,
        y: this.heldPos.y,
        z: this.heldPos.z,
      });
      this.extinguisher.body.setNextKinematicRotation({
        x: this.heldQuat.x,
        y: this.heldQuat.y,
        z: this.heldQuat.z,
        w: this.heldQuat.w,
      });
    }
  }

  public reset(): void {
    this.isChargingThrow = false;
    this.throwCharge = 0;
  }
}
