import * as THREE from 'three';

// One translucent draw per batch. Fade out above the supporting surface so
// the broad contact shadow never follows an airborne object up a wall.
export class ContactShadows {
  private batch: THREE.InstancedMesh;
  private readonly transform = new THREE.Object3D();

  constructor(scene: THREE.Scene, capacity: number) {
    const material = new THREE.ShaderMaterial({
      // Include contact shading in the opaque snapshot sampled by glass.
      // Draw after the floor with explicit blending and no depth writes.
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      depthWrite: false,
      vertexShader: `
        varying vec2 offset;
        varying float strength;
        void main() {
          offset = uv * 2.0 - 1.0;
          strength = instanceColor.r;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
        }`,
      fragmentShader: `
        varying vec2 offset;
        varying float strength;
        void main() {
          float falloff = max(0., 1. - dot(offset, offset));
          gl_FragColor = vec4(0., 0., 0., strength * falloff * falloff);
        }`,
    });
    this.batch = new THREE.InstancedMesh(new THREE.PlaneGeometry(), material, capacity);
    this.batch.setColorAt(0, new THREE.Color());
    this.batch.renderOrder = 10;
    this.batch.frustumCulled = false;
    this.batch.count = 0;
    scene.add(this.batch);
  }

  public clear(): void {
    this.batch.count = 0;
  }

  public add(position: THREE.Vector3, floor: number, width: number, depth: number, angle: number, alpha: number): void {
    if (alpha <= 0) return;
    if (this.batch.count === this.batch.instanceMatrix.count) {
      const old = this.batch;
      this.batch = new THREE.InstancedMesh(old.geometry, old.material, old.count * 2);
      this.batch.count = old.count;
      this.batch.renderOrder = old.renderOrder;
      this.batch.frustumCulled = false;
      this.batch.instanceMatrix.array.set(old.instanceMatrix.array);
      this.batch.setColorAt(0, new THREE.Color());
      this.batch.instanceColor!.array.set(old.instanceColor!.array);
      old.parent?.add(this.batch);
      old.removeFromParent();
      old.dispose();
    }
    const index = this.batch.count++;
    this.transform.position.set(position.x, floor + 0.0015, position.z);
    this.transform.rotation.set(-Math.PI / 2, -angle, 0, 'YXZ');
    this.transform.scale.set(width, depth, 1);
    this.transform.updateMatrix();
    this.batch.setMatrixAt(index, this.transform.matrix);
    this.batch.instanceMatrix.needsUpdate = true;
    const colors = this.batch.instanceColor!;
    colors.setX(index, alpha);
    colors.needsUpdate = true;
  }
}
