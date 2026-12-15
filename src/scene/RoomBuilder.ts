import * as THREE from 'three';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildCourtyard } from './Courtyard';
import { PhysicsWorld } from '../physics/PhysicsWorld';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';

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

  const [courtyard, sky] = await Promise.allSettled([
    new EXRLoader().loadAsync('/assets/env/urban_courtyard_4k.exr'),
    new RGBELoader().loadAsync('/assets/sky_1k.hdr'),
  ]);
  scene.background = new THREE.Color('#bfd4e6');
  if (sky.status === 'fulfilled') {
    sky.value.mapping = THREE.EquirectangularReflectionMapping;
    scene.background = sky.value;
    scene.backgroundIntensity = 0.62;
  }
  // Keep the photographed street out of the view, even when the sky fails.
  const source = courtyard.status === 'fulfilled' ? courtyard.value :
    sky.status === 'fulfilled' ? sky.value : null;
  if (source) {
    scene.environment = pmrem.fromEquirectangular(source).texture;
    scene.environmentIntensity = 0.56;
    if (source !== scene.background) source.dispose();
  }
  pmrem.dispose();
}

export function buildRoom(scene: THREE.Scene, physics: PhysicsWorld): void {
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

  const surface = (name: string, strength: number) => ({
    map: loadTex('/assets/textures/' + name + '_diff.jpg', 1, 1, true),
    normalMap: loadTex('/assets/textures/' + name + '_normal.jpg', 1, 1, false),
    normalScale: new THREE.Vector2(strength, strength),
    roughnessMap: loadTex('/assets/textures/' + name + '_rough.jpg', 1, 1, false),
  });
  const concrete = surface('concrete', 0.32);
  const metalColor = loadTex('/assets/textures/metal_color.png', 1, 1, true);
  const metalRough = loadTex('/assets/textures/metal_rough.png', 1, 1, false);

  const wallMat = new THREE.MeshStandardMaterial(surface('plaster', 0.38));
  const floorMat = new THREE.MeshStandardMaterial(surface('wood', 0.65));

  const ceilingMat = new THREE.MeshStandardMaterial({
    color: '#e6e5e0',
    roughness: 0.9,
    metalness: 0.0,
  });

  // Approximate short-range occlusion at the room's fixed wall junctions.
  // Exclude the surface's own axis to keep broad faces evenly illuminated.
  for (const mat of [wallMat, floorMat, ceilingMat]) {
    mat.onBeforeCompile = shader => {
      shader.vertexShader = 'varying vec3 roomPosition; varying vec3 roomAxis;\n' +
        shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          roomPosition = (modelMatrix * vec4(position, 1.)).xyz;
          roomAxis = abs(normal);`);
      shader.fragmentShader = 'varying vec3 roomPosition; varying vec3 roomAxis;\n' +
        shader.fragmentShader.replace('#include <aomap_fragment>', `#include <aomap_fragment>
          vec3 gap = vec3(3.6, 1.65, 3.2) - abs(roomPosition - vec3(0.,1.65,0.));
          vec3 occlusion = (1. - roomAxis) * exp(-max(gap, vec3(0.)) * 6.);
          float corner = dot(occlusion, vec3(1.));
          float trim = exp(-abs(roomPosition.y - .11) * 32.) * (1. - roomAxis.y);
          float ambient = exp(-.36 * corner - .28 * trim);
          reflectedLight.indirectDiffuse *= ambient;
          reflectedLight.indirectSpecular *= ambient;`);
    };
  }
  wallMat.shadowSide = THREE.DoubleSide;

  const darkMetalMat = new THREE.MeshStandardMaterial({
    map: metalColor,
    roughnessMap: metalRough,
    color: '#ecf1f4',
    roughness: 1,
    metalness: 0.55,
  });

  const sillMat = new THREE.MeshStandardMaterial({
    ...concrete,
    color: '#e7e3da',
    roughness: 1,
  });

  const pedestalMat = new THREE.MeshStandardMaterial({
    map: metalColor,
    roughnessMap: metalRough,
    color: '#ffffff',
    roughness: 1,
    metalness: 0.52,
  });

  // Metal029's albedo is already near black. Blend in the anodized finish
  // in linear space instead of multiplying by another dark paint color.
  for (const mat of [darkMetalMat, pedestalMat]) {
    mat.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
        '#include <map_fragment>\ndiffuseColor.rgb = diffuseColor.rgb * 0.55 + vec3(0.048, 0.056, 0.063);');
    };
  }

  const scaleBoxUVs = (geo: THREE.BoxGeometry, x: number, y: number, z: number, tileMeters: number) => {
    const uv = geo.attributes.uv;
    const norm = geo.attributes.normal;
    const pos = geo.attributes.position;
    for (let i = 0; i < uv.count; i++) {
      const nx = Math.abs(norm.getX(i));
      const ny = Math.abs(norm.getY(i));
      const px = pos.getX(i) + x;
      const py = pos.getY(i) + y;
      const pz = pos.getZ(i) + z;
      if (nx > 0.5) {
        uv.setXY(i, pz / tileMeters, py / tileMeters);
      } else if (ny > 0.5) {
        uv.setXY(i, px / tileMeters, -pz / tileMeters);
      } else {
        uv.setXY(i, px / tileMeters, py / tileMeters);
      }
    }
    uv.needsUpdate = true;
  };

  const batches = new Map<string, {
    mat: THREE.Material; castShadow: boolean; receiveShadow: boolean; parts: THREE.BufferGeometry[];
  }>();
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
    withPhysics = true,
    worldTileMeters = 0
  ) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    const tile = mat === wallMat ? 2.5 : mat === floorMat ? 2.65 : mat === sillMat ? 1.2 :
      mat === darkMetalMat || mat === pedestalMat ? 1 : worldTileMeters;
    if (tile > 0) {
      scaleBoxUVs(geo, x, y, z, tile);
    }
    const key = [mat.id, castShadow, receiveShadow].join('/');
    const batch = batches.get(key) ?? { mat, castShadow, receiveShadow, parts: [] };
    batch.parts.push(geo.translate(x, y, z));
    batches.set(key, batch);
    if (withPhysics) {
      physics.addStaticBox(
        new THREE.Vector3(x, y, z),
        new THREE.Vector3(w * 0.5, h * 0.5, d * 0.5),
        'world', 0.7, 0.06,
        mat === floorMat ? 'wood' : mat === darkMetalMat || mat === pedestalMat ? 'metal' : 'masonry'
      );
    }
  };

  // Floor (extended past walls to prevent corner light leaks)
  addBox(ROOM_BOUNDS.width + 0.52, 0.2, ROOM_BOUNDS.depth + 0.52, 0, -0.1, -0.06, floorMat, false, true, true);

  // Ceiling (extended past walls to prevent corner light leaks)
  addBox(
    ROOM_BOUNDS.width + 0.52,
    0.2,
    ROOM_BOUNDS.depth + 0.52,
    0,
    ROOM_BOUNDS.height + 0.1,
    -0.06,
    ceilingMat,
    false,
    true,
    true
  );

  // Left, Right, Back walls (extended in Z to overlap front/back walls cleanly)
  addBox(0.24, ROOM_BOUNDS.height, ROOM_BOUNDS.depth + 0.52, -ROOM_BOUNDS.halfW - 0.12, ROOM_BOUNDS.height * 0.5, -0.06, wallMat);
  addBox(0.24, ROOM_BOUNDS.height, ROOM_BOUNDS.depth + 0.52, ROOM_BOUNDS.halfW + 0.12, ROOM_BOUNDS.height * 0.5, -0.06, wallMat);
  addBox(ROOM_BOUNDS.width + 0.48, ROOM_BOUNDS.height, 0.24, 0, ROOM_BOUNDS.height * 0.5, ROOM_BOUNDS.halfD + 0.12, wallMat);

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
  addBox(ROOM_BOUNDS.width, openBottom, 0.24, 0, openBottom * 0.5, wallZ, wallMat, true, true, true, 2.5);
  // Above rough opening
  const topH = ROOM_BOUNDS.height - openTop;
  addBox(ROOM_BOUNDS.width, topH, 0.24, 0, openTop + topH * 0.5, wallZ, wallMat, true, true, true, 2.5);
  // Left of rough opening
  const leftW = ROOM_BOUNDS.halfW + openLeft;
  addBox(leftW, openH, 0.24, -ROOM_BOUNDS.halfW + leftW * 0.5, openCenterY, wallZ, wallMat, true, true, true, 2.5);
  // Right of rough opening
  const rightW = ROOM_BOUNDS.halfW - openRight;
  addBox(rightW, openH, 0.24, ROOM_BOUNDS.halfW - rightW * 0.5, openCenterY, wallZ, wallMat, true, true, true, 2.5);

  // Anodized dark aluminum window frame (non-overlapping inside rough opening)
  addBox(WINDOW_SPEC.width + frameT * 2, frameT, frameD, 0, winTop + frameT * 0.5, WINDOW_SPEC.z, darkMetalMat);
  addBox(WINDOW_SPEC.width + frameT * 2, frameT, frameD, 0, winBottom - frameT * 0.5, WINDOW_SPEC.z, darkMetalMat);
  addBox(frameT, WINDOW_SPEC.height, frameD, winLeft - frameT * 0.5, WINDOW_SPEC.centerY, WINDOW_SPEC.z, darkMetalMat);
  addBox(frameT, WINDOW_SPEC.height, frameD, winRight + frameT * 0.5, WINDOW_SPEC.centerY, WINDOW_SPEC.z, darkMetalMat);

  // Stone/concrete window sill cleanly below the bottom frame
  addBox(WINDOW_SPEC.width + frameT * 2 + 0.14, sillH, 0.34, 0, winBottom - frameT - sillH * 0.5, WINDOW_SPEC.z + 0.01, sillMat);

  // Recessed glazing beads, a narrow seal, and a projecting stone nose.
  const seal = new THREE.MeshStandardMaterial({ color: '#202528', roughness: 0.78 });
  const bead = new THREE.MeshStandardMaterial({ color: '#899196', metalness: 0.62, roughness: 0.38 });
  for (const [mat, width, z] of [[seal, 0.012, -3.228], [bead, 0.018, -3.197]] as const) {
    const lip = mat === seal ? 0.009 : 0.003;
    for (const side of [-1, 1]) {
      addBox(width, WINDOW_SPEC.height, 0.018, side * (winRight + width / 2 - lip),
        WINDOW_SPEC.centerY, z, mat, false, true, false);
      addBox(WINDOW_SPEC.width, width, 0.018, 0,
        WINDOW_SPEC.centerY + side * (WINDOW_SPEC.height / 2 + width / 2 - lip),
        z, mat, false, true, false);
    }
  }
  addBox(WINDOW_SPEC.width + 0.24, 0.012, 0.12, 0, openBottom - 0.006, -3.13, seal, false, true, false);
  addBox(WINDOW_SPEC.width + 0.25, 0.034, 0.026, 0, openBottom + 0.023, -3.049, sillMat, false, true, false);

  // Matte trim avoids a continuous mirror highlight along the top edge.
  addBox(0.03, 0.11, ROOM_BOUNDS.depth - 0.06, -ROOM_BOUNDS.halfW + 0.015, 0.055, 0, seal, false, true, false);
  addBox(0.03, 0.11, ROOM_BOUNDS.depth - 0.06, ROOM_BOUNDS.halfW - 0.015, 0.055, 0, seal, false, true, false);
  addBox(ROOM_BOUNDS.width, 0.11, 0.03, 0, 0.055, ROOM_BOUNDS.halfD - 0.015, seal, false, true, false);

  addBox(ROOM_BOUNDS.width, 0.11, 0.03, 0, 0.055, -ROOM_BOUNDS.halfD + 0.015, seal, false, true, false);

  // Ceiling linear LED fixtures
  const ledMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#fff2de',
    emissiveIntensity: 1.3,
    roughness: 0.2,
  });
  addBox(2.4, 0.04, 0.14, 0, ROOM_BOUNDS.height - 0.02, -0.9, ledMat, false, false, false);
  addBox(2.4, 0.04, 0.14, 0, ROOM_BOUNDS.height - 0.02, 1.3, ledMat, false, false, false);

  // Minimalist brushed steel pedestal for the fire extinguisher
  addBox(0.46, 0.04, 0.46, 1.05, 0.02, -0.85, pedestalMat, true, true, true);

  // Exterior terrace & architectural backdrop beyond the window
  const exteriorDeckMat = new THREE.MeshStandardMaterial({
    ...concrete,
    color: '#c6cbd0',
    roughness: 1,
  });
  exteriorDeckMat.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>',
      '#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.19, 0.20, 0.205), 0.46);');
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>',
      '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.50, 1.0, roughnessFactor);');
  };
  addBox(16, 0.2, 10, 0, -0.1, -8.45, exteriorDeckMat, false, true, true, 3.0);
  // Low exterior parapet + coping + balcony railing
  addBox(16, 0.65, 0.25, 0, 0.325, -13.2, exteriorDeckMat, true, true, true, 3.0);
  addBox(16.2, 0.06, 0.32, 0, 0.68, -13.2, sillMat, true, true, false);
  addBox(16, 0.035, 0.04, 0, 1.05, -13.2, darkMetalMat, true, true, false);
  for (let rx = -6; rx <= 6; rx += 2) {
    addBox(0.035, 0.37, 0.035, rx, 0.865, -13.2, darkMetalMat, true, true, false);
  }
  // Invisible exterior boundary colliders so thrown extinguisher stays on the terrace
  physics.addStaticBox(new THREE.Vector3(-7.9, 2.0, -8.45), new THREE.Vector3(0.2, 2.5, 5.0), 'world');
  physics.addStaticBox(new THREE.Vector3(7.9, 2.0, -8.45), new THREE.Vector3(0.2, 2.5, 5.0), 'world');
  physics.addStaticBox(new THREE.Vector3(0, 2.5, -13.25), new THREE.Vector3(8.0, 2.5, 0.2), 'world');

  // Only render geometry is merged. Collision shapes stay separate.
  for (const { mat, castShadow, receiveShadow, parts } of batches.values()) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    scene.add(mesh);
    for (const geo of parts) geo.dispose();
  }
  buildCourtyard(scene);

  // Lighting
  const hemi = new THREE.HemisphereLight('#e0edff', '#ffe6ca', 0.69);
  scene.add(hemi);

  // Sunlight streaming through the window
  const sun = new THREE.DirectionalLight('#fff1da', 3.2);
  sun.position.set(4.5, 6.8, -9.5);
  sun.target.position.set(-0.4, 0.0, 0.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1.0;
  sun.shadow.camera.far = 22.0;
  sun.shadow.camera.left = -5.6;
  sun.shadow.camera.right = 5.6;
  sun.shadow.camera.top = 5.6;
  sun.shadow.camera.bottom = -5.6;
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.003;
  sun.shadow.radius = 3;
  scene.add(sun);
  scene.add(sun.target);

  // Downward emitters follow the strips. A broad window source approximates
  // diffuse daylight entering the room without lighting the exterior walls.
  RectAreaLightUniformsLib.init();
  for (const z of [-0.9, 1.3]) {
    const strip = new THREE.RectAreaLight('#fff5e6', 16, 2.4, 0.14);
    strip.position.set(0, 3.25, z);
    strip.rotation.x = -Math.PI / 2;
    scene.add(strip);
  }
  const skyFill = new THREE.RectAreaLight('#dceeff', 1.65, WINDOW_SPEC.width, WINDOW_SPEC.height);
  skyFill.position.set(0, WINDOW_SPEC.centerY, WINDOW_SPEC.z + 0.03);
  skyFill.rotation.y = Math.PI;
  scene.add(skyFill);
}
