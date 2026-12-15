import * as THREE from 'three';
import { GlassWindow } from '../glass/GlassWindow';
import type { World } from '@dimforge/rapier3d-compat';
import type { FireExtinguisher } from '../scene/FireExtinguisher';

export class DebugOverlay {
  private readonly panel = document.createElement('div');
  private readonly stats = document.createElement('div');
  private readonly status = document.createElement('div');
  private readonly overlay = new THREE.Scene();
  private readonly lines = new THREE.LineSegments(new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85,
      depthTest: false, depthWrite: false, toneMapped: false }));
  private borders = false;
  private start = 0;
  private frames = 0;

  constructor(root: HTMLElement, private readonly world: World, private readonly glass: GlassWindow) {
    this.panel.className = 'debug-panel';
    this.panel.hidden = true;
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = String(GlassWindow.minBodies);
    slider.max = String(GlassWindow.maxBodies);
    slider.setAttribute('aria-label', 'Maximum physics bodies');
    slider.addEventListener('mousedown', e => e.stopPropagation());
    slider.addEventListener('change', () => slider.blur());
    const adjust = (value: number) => {
      glass.bodyLimit = value;
      slider.value = String(glass.bodyLimit);
      this.showLimit();
    };
    slider.addEventListener('input', () => adjust(slider.valueAsNumber));
    const hint = document.createElement('div');
    hint.textContent = '[ ] ±100 · Shift ±1k · Home / End';
    this.panel.append(this.stats, this.status, slider, hint);
    adjust(glass.bodyLimit);
    root.append(this.panel);
    this.lines.frustumCulled = false;
    this.overlay.add(this.lines);
    window.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (!this.panel.hidden) {
        const step = event.shiftKey ? 1000 : 100;
        const keys: Record<string, number> = {
          BracketLeft: glass.bodyLimit - step, BracketRight: glass.bodyLimit + step,
          Home: GlassWindow.minBodies, End: GlassWindow.maxBodies,
        };
        if (Object.prototype.hasOwnProperty.call(keys, event.code)) {
          event.preventDefault();
          adjust(keys[event.code]);
          return;
        }
      }
      if (event.shiftKey) return;
      if (event.code !== 'F3' && event.code !== 'F4') return;
      event.preventDefault();
      if (event.repeat) return;
      if (event.code === 'F4') this.borders = !this.borders;
      else this.panel.hidden = !this.panel.hidden;
      this.frames = 0;
    });
    document.addEventListener('visibilitychange', () => { this.frames = 0; });
  }

  private showLimit(): void {
    const limit = this.glass.bodyLimit;
    const full = this.world.bodies.len() >= limit;
    this.status.textContent = 'Body limit ' + limit.toLocaleString('en-US') +
      (full ? ' · Splits paused' : limit >= 2000 ? ' · FPS risk' : '');
    this.status.classList.toggle('warning', full || limit >= 2000);
  }

  draw(renderer: THREE.WebGLRenderer, camera: THREE.Camera, tank: FireExtinguisher, now: number): void {
    if (!this.panel.hidden) {
      if (!this.frames) this.start = now;
      const elapsed = now - this.start;
      if (!this.frames || elapsed >= 300) {
        let movable = 0, sleeping = 0;
        this.world.forEachRigidBody(body => {
          if (!body.isDynamic()) return;
          movable++;
          if (body.isSleeping()) sleeping++;
        });
        const v = tank.body.linvel();
        const timing = this.frames
          ? `${Math.round(this.frames * 1000 / elapsed)} FPS   ${(elapsed / this.frames).toFixed(1)} ms/frame`
          : 'Sampling FPS…';
        this.showLimit();
        this.stats.textContent = [
          timing,
          `Movable ${movable}   Awake ${movable - sleeping}   Asleep ${sleeping}`,
          `Bodies ${this.world.bodies.len()}   Colliders ${this.world.colliders.len()}`,
          `Tank ${tank.isHeld ? 'held' : 'free'}   ${Math.hypot(v.x,v.y,v.z).toFixed(2)} m/s`,
          `Eye XYZ  ${camera.position.toArray().map(n => n.toFixed(2)).join('  ')} m`,
          `F3 Stats   F4 Colliders ${this.borders ? 'ON' : 'OFF'}`,
        ].join('\n');
        this.frames = 0;
        this.start = now;
      }
      this.frames++;
    }
    if (!this.borders) return;

    // Use the solver's actual hulls, including compound and batched objects.
    const { vertices, colors } = this.world.debugRender();
    const count = vertices.length / 3;
    if (!count) return;
    let geometry = this.lines.geometry;
    if (!geometry.attributes.position || geometry.attributes.position.count < count) {
      geometry.dispose();
      geometry = this.lines.geometry = new THREE.BufferGeometry();
      const capacity = THREE.MathUtils.ceilPowerOfTwo(count);
      for (const [name, size] of [['position', 3], ['color', 4]] as const) {
        geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(capacity * size), size)
          .setUsage(THREE.DynamicDrawUsage));
      }
    }
    geometry.attributes.position.array.set(vertices);
    geometry.attributes.color.array.set(colors);
    geometry.attributes.position.needsUpdate = geometry.attributes.color.needsUpdate = true;
    geometry.setDrawRange(0, count);
    // Keep outlines out of the reflection and refraction passes.
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    try { renderer.render(this.overlay, camera); }
    finally { renderer.autoClear = clear; }
  }
}
