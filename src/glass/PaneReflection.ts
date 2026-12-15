import * as THREE from 'three';
import { WINDOW_SPEC } from '../scene/RoomBuilder';

// The pane is the near rectangle of an off-axis camera behind the window.
// Turning in place leaves the image unchanged. Only eye and object motion matter.
export class PaneReflection {
  private readonly mirror = new THREE.PerspectiveCamera();
  private readonly target = new THREE.WebGLRenderTarget(320, 202, { type: THREE.HalfFloatType });
  private readonly eye = new THREE.Vector3();
  private readonly position = new THREE.Vector3();
  private readonly rotation = new THREE.Quaternion();
  private readonly frustum = new THREE.Frustum();
  private readonly matrix = new THREE.Matrix4();
  private readonly pane = new THREE.Box3().setFromCenterAndSize(
    new THREE.Vector3(WINDOW_SPEC.centerX, WINDOW_SPEC.centerY, WINDOW_SPEC.z),
    new THREE.Vector3(WINDOW_SPEC.width, WINDOW_SPEC.height, WINDOW_SPEC.thickness));
  private last = -Infinity;
  private readonly active = { value: false };

  constructor(material: THREE.MeshPhysicalMaterial) {
    this.mirror.rotation.y = Math.PI;
    const base = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      base.call(material, shader, renderer);
      shader.uniforms.roomReflection = { value: this.target.texture };
      shader.uniforms.useRoom = this.active;
      shader.uniforms.paneBounds = { value: new THREE.Vector4(WINDOW_SPEC.centerX,
        WINDOW_SPEC.centerY, WINDOW_SPEC.width, WINDOW_SPEC.height) };
      shader.fragmentShader = 'uniform sampler2D roomReflection; uniform bool useRoom; uniform vec4 paneBounds;\n' +
        shader.fragmentShader.replace('#include <transmission_fragment>', `#include <transmission_fragment>
          if (useRoom && n.z > .99) {
            vec2 uvRoom = .5 + (pos.xy - paneBounds.xy) * vec2(-1.,1.) / paneBounds.zw;
            float fresnel = .042 + .958 * pow(1. - clamp(dot(n,v),0.,1.), 5.);
            vec3 local = texture2D(roomReflection, uvRoom).rgb;
            // Sum the front and back interface reflections of a thin slab.
            float slab = 2. * fresnel / (1. + fresnel);
            totalDiffuse /= 1. + fresnel;
            totalSpecular = mix(totalSpecular, local * slab, .94);
          }`);
    };
  }

  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera,
    tank: THREE.Object3D, excluded: THREE.Material[], now: number): void {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const { centerX, centerY, width, height, z, thickness } = WINDOW_SPEC;
    const face = z + thickness / 2;
    const d = camera.position.z - face;
    if (d < .04 || !this.frustum.intersectsBox(this.pane)) {
      this.active.value = false;
      return;
    }
    const elapsed = now - this.last;
    const travel = this.eye.distanceToSquared(camera.position);
    const motion = this.position.distanceToSquared(tank.position);
    const turn = this.rotation.angleTo(tank.quaternion);
    // Refresh immediately on recovery or reset, even within the 30 Hz budget.
    if (this.active.value && travel < .04 && motion < .09 && turn < .6) {
      if (elapsed < 33 || (elapsed < 1500 && travel < .000004 && motion < .000004 && turn < .01)) return;
    }
    const cam = this.mirror;
    this.eye.copy(camera.position);
    this.position.copy(tank.position);
    this.rotation.copy(tank.quaternion);
    cam.position.set(this.eye.x, this.eye.y, face - d);
    const x = this.eye.x - centerX, y = centerY - this.eye.y;
    cam.near = d;
    cam.far = d + 9;
    cam.projectionMatrix.makePerspective(x - width/2, x + width/2, y + height/2, y - height/2, cam.near, cam.far);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const previous = renderer.getRenderTarget();
    const shadows = renderer.shadowMap.autoUpdate;
    try {
      for (const mat of excluded) mat.visible = false;
      renderer.shadowMap.autoUpdate = shadows && this.last === -Infinity;
      renderer.setRenderTarget(this.target);
      renderer.render(scene, cam);
      this.active.value = true;
      this.last = now;
    } finally {
      renderer.setRenderTarget(previous);
      renderer.shadowMap.autoUpdate = shadows;
      for (const mat of excluded) mat.visible = true;
    }
  }
}
