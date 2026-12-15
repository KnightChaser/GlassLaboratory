import * as THREE from 'three';
import type { Seam } from './GlassFracture';

// Only exposed cuts get side walls. Attached and loose batches share materials.
export function attachedGeometry(shards: readonly { mesh: THREE.Mesh }[], seams: Seam[],
  remaining: Set<number>, origin: THREE.Vector3, thickness: number): THREE.BufferGeometry {
  const batch = new THREE.BufferGeometry();
  if (!remaining.size) return batch;
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [];
  // The intact portion has two continuous faces. Internal sidewalls at a
  // shared cut would refract the background again at grazing angles.
  for (const index of remaining) {
    const mesh = shards[index].mesh;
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
  const half = thickness / 2;
  for (const { a, b, left, right } of seams) {
    if (remaining.has(left) === remaining.has(right)) continue;
    const [p, q] = remaining.has(left) ? [a, b] : [b, a];
    const n = new THREE.Vector2(q.y - p.y, p.x - q.x).normalize();
    for (const [v, z] of [[p, -half], [q, -half], [q, half], [p, -half], [q, half], [p, half]] as const) {
      positions.push(v.x + origin.x, v.y + origin.y, origin.z + z);
      normals.push(n.x, n.y, 0);
      uvs.push(0, 0);
    }
  }
  batch.addGroup(edgeStart, positions.length / 3 - edgeStart, 1);
  batch.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  batch.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  batch.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return batch;
}
