import * as THREE from 'three';

// A stepped courtyard beyond the playable terrace. Group repeated details
// by finish so additional bays do not add per-window draw calls.
export function buildCourtyard(scene: THREE.Scene): void {
  const sky = scene.background instanceof THREE.Texture ? scene.background : null;
  const finishes = {
    stone: new THREE.MeshStandardMaterial({ roughness: 0.86 }),
    trim: new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.24 }),
    window: new THREE.MeshStandardMaterial({ roughness: 0.26, metalness: 0.44, envMap: sky, envMapIntensity: 0.85 }),
  };
  type Finish = keyof typeof finishes;
  const parts: Record<Finish, { matrix: THREE.Matrix4; color: THREE.Color }[]> = {
    stone: [], trim: [], window: [],
  };
  function block(finish: Finish, color: string, x: number, y: number, z: number,
    w: number, h: number, d: number) {
    parts[finish].push({
      matrix: new THREE.Matrix4().makeScale(w, h, d).setPosition(x, y, z),
      color: new THREE.Color(color),
    });
  }

  function wing(x: number, z: number, bays: number, floors: number, wall: string) {
    const span = 2.85, width = span * bays;
    const roof = floors * 3.35 - 3.35;
    block('stone', wall, x, roof / 2 - 1.7, z - 3, width, roof + 3.4, 6);
    block('stone', '#e4dfd2', x, roof, z - 2.9, width + 0.22, 0.18, 6.55);
    block('trim', '#687579', x, roof + 0.13, z - 2.9, width + 0.24, 0.08, 6.58);
    block('stone', '#adb5b6', x + width * 0.16, roof + 0.58, z - 3, width * 0.32, 1.1, 3);
    for (let floor = 0; floor < floors; floor++) {
      const y = floor * 3.35 - 1.67;
      block('trim', '#899193', x, y - 1.3, z + 0.07, width, 0.08, 0.19);
      block('stone', '#e2ded4', x, y + 1.22, z + 0.19, width, 0.18, 0.55);
      for (let bay = 0; bay < bays; bay++) {
        const cx = x - width / 2 + (bay + 0.5) * span;
        // Keep mullions aligned vertically but vary the rhythm by wing.
        const split = x > 0 ? -0.38 : x < 0 ? 0.38 : 0;
        const pier = (bay + (x > 0 ? 1 : 0)) % 3 === 0;
        const tint = ['#859ea8', '#566d7b', '#8fa3a6', '#58717a', '#708588'][(bay * 7 + floor * 3) % 5];
        block('trim', '#313b42', cx, y, z + 0.05, 2.53, 2.32, 0.12);
        block('window', tint, cx, y, z + 0.12, 2.38, 2.16, 0.04);
        block('trim', '#38444b', cx + split, y, z + 0.16, 0.065, 2.2, 0.08);
        if (x <= 0 || pier) block('trim', '#404d54', cx, y + 0.58, z + 0.16, 2.4, 0.055, 0.08);
        block('stone', wall, cx - 1.34, y, z + 0.19, pier ? 0.3 : 0.17, 2.5, pier ? 0.76 : 0.47);
        // Recessed reveals and staggered interior blinds give the bays depth.
        if ((bay * 3 + floor + bays) % 4 !== 2) {
          const drop = 0.24 + ((bay * 7 + floor * 5) % 6) * 0.27;
          block('stone', '#a4a49e', cx - Math.sign(split) * 0.41, y + 1.05 - drop / 2, z + 0.148, split ? 1.5 : 2.32, drop, 0.01);
        }
        block('trim', '#56636b', cx, y - 1.17, z + 0.17, 2.6, 0.075, 0.42);
      }
    }
  }

  wing(-12, -18, 6, 4, '#cdbda7');
  wing(14, -22, 7, 4, '#bcc5c6');
  wing(0, -32, 7, 2, '#d4d1c5');
  // Narrow horizontal expansion joints over the deck, flush with the surface.
  for (let i = 1; i < 8; i++) {
    block('trim', '#626465', -8 + i * 2, 0.0006, -8.3, 0.009, 0.001, 9.5);
  }
  for (let i = 1; i < 5; i++) {
    block('trim', '#626465', 0, 0.0006, -3.45 - i * 2, 15.6, 0.001, 0.009);
  }
  // Solid returns at the sides close the gap under the sky at grazing angles.
  for (const sign of [-1, 1]) {
    block('stone', '#bcb9af', sign * 10, 0.2, -9, 0.4, 4, 13);
    block('trim', '#687579', sign * 10, 2.22, -9, 0.55, 0.08, 13);
    block('stone', '#adaeaa', sign * 7.94, 0.32, -8.36, 0.28, 0.64, 9.56);
    block('trim', '#777f80', sign * 7.94, 0.67, -8.36, 0.34, 0.065, 9.56);
  }
  for (const finish of Object.keys(parts) as Finish[]) {
    const entries = parts[finish];
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), finishes[finish], entries.length);
    entries.forEach(({ matrix, color }, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color);
    });
    scene.add(mesh);
  }
}
