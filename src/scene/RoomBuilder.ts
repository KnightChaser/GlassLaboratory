import * as THREE from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { createConcreteTextures, createOakFloorTextures } from './Textures';

export const ROOM_BOUNDS = {
  width: 7.2,
  depth: 6.4,
  height: 3.3,
  halfW: 3.6,
  halfD: 3.2,
};

export const WINDOW_SPEC = {
  width: 3.36,
  height: 2.12,
  centerX: 0,
  centerY: 1.82,
  z: -3.24,
  thickness: 0.012,
};

export async function loadEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer
): Promise<void> {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  try {
    const exrLoader = new EXRLoader();
    const exr = await exrLoader.loadAsync('/assets/env/urban_courtyard_4k.exr');
    exr.mapping = THREE.EquirectangularReflectionMapping;
    const envRT = pmrem.fromEquirectangular(exr);
    scene.environment = envRT.texture;
    scene.background = exr;
    scene.backgroundBlurriness = 0.03;
    scene.environmentIntensity = 0.9;
    pmrem.dispose();
  } catch (err) {
    console.warn('EXR load failed, trying fallback HDRI:', err);
    try {
      const loader = new RGBELoader();
      const hdr = await loader.loadAsync('/assets/sky_1k.hdr');
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      const envRT = pmrem.fromEquirectangular(hdr);
      scene.environment = envRT.texture;
      scene.background = hdr;
      scene.backgroundBlurriness = 0.04;
      scene.environmentIntensity = 0.85;
      pmrem.dispose();
    } catch {
      scene.background = new THREE.Color('#bfd4e6');
      pmrem.dispose();
    }
  }
}

export function buildRoom(scene: THREE.Scene, physics: PhysicsWorld): void {
  const concrete = createConcreteTextures(3, 2);
  const oak = createOakFloorTextures(4, 4);

  const texLoader = new THREE.TextureLoader();
  const loadTex = (url: string, rx: number, ry: number, isColor: boolean) => {
    const t = texLoader.load(url);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    return t;
  };

  const plasterDiff = loadTex('/assets/textures/plaster_diff.jpg', 2.5, 1.5, true);
  const woodDiff = loadTex('/assets/textures/wood_diff.jpg', 3.5, 3.5, true);
  const concreteDiff = loadTex('/assets/textures/concrete_diff.jpg', 3, 2, true);
  const concreteRough = loadTex('/assets/textures/concrete_rough.jpg', 3, 2, false);
  const metalColor = loadTex('/assets/textures/metal_color.png', 1, 1, true);
  const metalRough = loadTex('/assets/textures/metal_rough.png', 1, 1, false);

  const wallMat = new THREE.MeshStandardMaterial({
    map: plasterDiff,
    roughnessMap: concrete.roughnessMap,
    bumpMap: concrete.bumpMap,
    bumpScale: 0.006,
    roughness: 0.85,
    metalness: 0.02,
  });

  const floorMat = new THREE.MeshStandardMaterial({
    map: woodDiff,
    roughnessMap: oak.roughnessMap,
    bumpMap: oak.bumpMap,
    bumpScale: 0.01,
    roughness: 0.52,
    metalness: 0.04,
  });

  const ceilingMat = new THREE.MeshStandardMaterial({
    color: '#e6e5e0',
    roughness: 0.9,
    metalness: 0.0,
  });

  const darkMetalMat = new THREE.MeshStandardMaterial({
    map: metalColor,
    roughnessMap: metalRough,
    color: '#2b3038',
    roughness: 0.42,
    metalness: 0.78,
  });

  const sillMat = new THREE.MeshStandardMaterial({
    map: concreteDiff,
    roughnessMap: concreteRough,
    roughness: 0.65,
    metalness: 0.05,
  });

  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    castShadow = true,
    receiveShadow = true,
    withPhysics = true
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    scene.add(mesh);
    if (withPhysics) {
      physics.addStaticBox(
        new THREE.Vector3(x, y, z),
        new THREE.Vector3(w * 0.5, h * 0.5, d * 0.5),
        'world'
      );
    }
    return mesh;
  };

  // Floor
  addBox(ROOM_BOUNDS.width, 0.2, ROOM_BOUNDS.depth, 0, -0.1, 0, floorMat, false, true, true);

  // Ceiling
  addBox(
    ROOM_BOUNDS.width,
    0.2,
    ROOM_BOUNDS.depth,
    0,
    ROOM_BOUNDS.height + 0.1,
    0,
    ceilingMat,
    false,
    true,
    true
  );

  // Left, Right, Back walls
  addBox(0.24, ROOM_BOUNDS.height, ROOM_BOUNDS.depth, -ROOM_BOUNDS.halfW - 0.12, ROOM_BOUNDS.height * 0.5, 0, wallMat);
  addBox(0.24, ROOM_BOUNDS.height, ROOM_BOUNDS.depth, ROOM_BOUNDS.halfW + 0.12, ROOM_BOUNDS.height * 0.5, 0, wallMat);
  addBox(ROOM_BOUNDS.width, ROOM_BOUNDS.height, 0.24, 0, ROOM_BOUNDS.height * 0.5, ROOM_BOUNDS.halfD + 0.12, wallMat);

  // Front wall around the window rough opening (outer perimeter of frame + sill)
  const frameT = 0.055;
  const frameD = 0.16;
  const sillH = 0.05;

  const winLeft = WINDOW_SPEC.centerX - WINDOW_SPEC.width * 0.5;
  const winRight = WINDOW_SPEC.centerX + WINDOW_SPEC.width * 0.5;
  const winBottom = WINDOW_SPEC.centerY - WINDOW_SPEC.height * 0.5;
  const winTop = WINDOW_SPEC.centerY + WINDOW_SPEC.height * 0.5;

  const openLeft = winLeft - frameT;
  const openRight = winRight + frameT;
  const openBottom = winBottom - frameT - sillH;
  const openTop = winTop + frameT;
  const openH = openTop - openBottom;
  const openCenterY = (openTop + openBottom) * 0.5;
  const wallZ = -3.32;

  // Below rough opening
  addBox(ROOM_BOUNDS.width, openBottom, 0.24, 0, openBottom * 0.5, wallZ, wallMat);
  // Above rough opening
  const topH = ROOM_BOUNDS.height - openTop;
  addBox(ROOM_BOUNDS.width, topH, 0.24, 0, openTop + topH * 0.5, wallZ, wallMat);
  // Left of rough opening
  const leftW = ROOM_BOUNDS.halfW + openLeft;
  addBox(leftW, openH, 0.24, -ROOM_BOUNDS.halfW + leftW * 0.5, openCenterY, wallZ, wallMat);
  // Right of rough opening
  const rightW = ROOM_BOUNDS.halfW - openRight;
  addBox(rightW, openH, 0.24, ROOM_BOUNDS.halfW - rightW * 0.5, openCenterY, wallZ, wallMat);

  // Anodized dark aluminum window frame (non-overlapping inside rough opening)
  addBox(WINDOW_SPEC.width + frameT * 2, frameT, frameD, 0, winTop + frameT * 0.5, WINDOW_SPEC.z, darkMetalMat);
  addBox(WINDOW_SPEC.width + frameT * 2, frameT, frameD, 0, winBottom - frameT * 0.5, WINDOW_SPEC.z, darkMetalMat);
  addBox(frameT, WINDOW_SPEC.height, frameD, winLeft - frameT * 0.5, WINDOW_SPEC.centerY, WINDOW_SPEC.z, darkMetalMat);
  addBox(frameT, WINDOW_SPEC.height, frameD, winRight + frameT * 0.5, WINDOW_SPEC.centerY, WINDOW_SPEC.z, darkMetalMat);

  // Stone/concrete window sill cleanly below the bottom frame
  addBox(WINDOW_SPEC.width + frameT * 2 + 0.14, sillH, 0.34, 0, winBottom - frameT - sillH * 0.5, WINDOW_SPEC.z + 0.01, sillMat);

  // Baseboards
  addBox(0.03, 0.11, ROOM_BOUNDS.depth, -ROOM_BOUNDS.halfW + 0.015, 0.055, 0, darkMetalMat, false, true, false);
  addBox(0.03, 0.11, ROOM_BOUNDS.depth, ROOM_BOUNDS.halfW - 0.015, 0.055, 0, darkMetalMat, false, true, false);
  addBox(ROOM_BOUNDS.width, 0.11, 0.03, 0, 0.055, ROOM_BOUNDS.halfD - 0.015, darkMetalMat, false, true, false);

  // Ceiling linear LED fixtures
  const ledMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#fff6e8',
    emissiveIntensity: 2.2,
    roughness: 0.2,
  });
  addBox(2.4, 0.04, 0.14, 0, ROOM_BOUNDS.height - 0.02, -0.9, ledMat, false, false, false);
  addBox(2.4, 0.04, 0.14, 0, ROOM_BOUNDS.height - 0.02, 1.3, ledMat, false, false, false);

  // Minimalist steel/oak pedestal for the fire extinguisher
  addBox(0.46, 0.04, 0.46, 1.05, 0.02, -0.85, darkMetalMat, true, true, true);

  // Exterior terrace & architectural backdrop beyond the window
  const exteriorDeckMat = new THREE.MeshStandardMaterial({
    color: '#9ca0a6',
    roughness: 0.88,
    metalness: 0.02,
  });
  addBox(16, 0.2, 10, 0, -0.1, -8.45, exteriorDeckMat, false, true, true);
  // Low exterior parapet
  addBox(16, 0.65, 0.25, 0, 0.325, -13.2, wallMat, true, true, false);

  // Lighting
  const hemi = new THREE.HemisphereLight('#dce9f5', '#6e655c', 0.65);
  scene.add(hemi);

  // Sunlight streaming through the window
  const sun = new THREE.DirectionalLight('#fff5e4', 3.1);
  sun.position.set(4.5, 6.8, -9.5);
  sun.target.position.set(-0.4, 0.0, 0.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1.0;
  sun.shadow.camera.far = 24.0;
  sun.shadow.camera.left = -5.5;
  sun.shadow.camera.right = 5.5;
  sun.shadow.camera.top = 5.5;
  sun.shadow.camera.bottom = -5.5;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(sun.target);

  // Soft interior fill lights under ceiling fixtures
  const fill1 = new THREE.PointLight('#fff4e6', 4.5, 9, 1.6);
  fill1.position.set(0, 3.05, -0.9);
  scene.add(fill1);

  const fill2 = new THREE.PointLight('#fff4e6', 4.0, 9, 1.6);
  fill2.position.set(0, 3.05, 1.3);
  scene.add(fill2);
}
