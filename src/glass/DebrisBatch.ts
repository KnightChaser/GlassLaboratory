import * as THREE from 'three';

// Two material groups across all moving and sleeping pieces. Local geometry
// stays available for Rapier and for rebuilding the batch after subdivision.
export class DebrisBatch {
  private readonly mesh: THREE.Mesh;
  private readonly v = new THREE.Vector3();
  private offsets = new Map<THREE.Mesh, number[]>();

  constructor(scene: THREE.Scene, materials: THREE.Material[]) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), materials);
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  public rebuild(parts: THREE.Mesh[]): void {
    this.mesh.geometry.dispose();
    this.offsets.clear();
    this.mesh.visible = parts.length > 0;
    const geometry = this.mesh.geometry = new THREE.BufferGeometry();
    if (!parts.length) return;
    const count = parts.reduce((n,p) => n + p.geometry.attributes.position.count, 0);
    for (const key of ['position', 'normal']) {
      geometry.setAttribute(key, new THREE.BufferAttribute(new Float32Array(count * 3), 3)
        .setUsage(THREE.DynamicDrawUsage));
    }
    const uv = new THREE.BufferAttribute(new Float32Array(count * 2), 2);
    geometry.setAttribute('uv', uv);
    let cursor = 0;
    for (let m = 0; m < 2; m++) {
      const start = cursor;
      for (const part of parts) {
        const group = part.geometry.groups[m];
        const offsets = this.offsets.get(part) ?? [];
        offsets[m] = cursor;
        this.offsets.set(part, offsets);
        const src = part.geometry.attributes.uv.array;
        uv.array.set(src.subarray(group.start * 2, (group.start + group.count) * 2), cursor * 2);
        cursor += group.count;
      }
      geometry.addGroup(start, cursor - start, m);
    }
  }

  public update(part: THREE.Mesh): void {
    const target = this.mesh.geometry.attributes;
    const src = part.geometry.attributes;
    const offsets = this.offsets.get(part)!;
    for (let m = 0; m < 2; m++) {
      const group = part.geometry.groups[m];
      for (let i = 0; i < group.count; i++) {
        const index = offsets[m] + i;
        const v = this.v.fromBufferAttribute(src.position, group.start + i)
          .applyQuaternion(part.quaternion).add(part.position);
        target.position.setXYZ(index, v.x, v.y, v.z);
        v.fromBufferAttribute(src.normal, group.start + i).applyQuaternion(part.quaternion);
        target.normal.setXYZ(index, v.x, v.y, v.z);
      }
    }
    target.position.needsUpdate = target.normal.needsUpdate = true;
  }
}
