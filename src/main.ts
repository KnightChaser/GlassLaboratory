import { glassRules } from './glass/GlassRules';
import * as THREE from 'three';
import { AudioEngine } from './audio/AudioEngine';
import { GlassWindow } from './glass/GlassWindow';
import { PhysicsWorld } from './physics/PhysicsWorld';
import { FirstPersonController } from './player/FirstPersonController';
import { FireExtinguisher } from './scene/FireExtinguisher';
import { buildRoom, loadEnvironment } from './scene/RoomBuilder';
import './style.css';
import { DebugOverlay } from './ui/DebugOverlay';
import { HUD } from './ui/HUD';

async function bootstrap(): Promise<void> {
  const app = document.getElementById('app')!;

  // Renderer
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.94;
  app.appendChild(renderer.domElement);

  // Scene & Camera
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.05, 80);

  // Environment HDRI
  await loadEnvironment(scene, renderer);

  // Physics
  const physics = await PhysicsWorld.create();

  // Room, Extinguisher, Glass Window
  buildRoom(scene, physics);
  const extinguisher = new FireExtinguisher(scene, physics);
  const glassWindow = new GlassWindow(scene, physics);
  const audio = new AudioEngine((listener, source) => glassWindow.soundPath(listener, source));

  // Pre-compile all shaders to avoid any hitch on first glass shatter
  renderer.compile(scene, camera);

  // Physics collision callbacks
  physics.setCallbacks({
    onExtinguisherGlassImpact: (impact) => {
      const result = glassWindow.strike(impact.point, impact.speed, impact.direction);
      if (result === 'break') audio.playShatter(impact.point, impact.speed);
      else if (result !== 'ignored') audio.playPaneContact(impact.point, impact.speed, result);
    },
    onExtinguisherShardImpact: (shardHandle, impact) => {
      const { point, speed } = impact;
      const area = glassWindow.getShardArea(shardHandle);
      if (glassWindow.breakLooseShard(shardHandle, point, speed)) {
        audio.playDebrisBreak(point, speed, area, impact.impulse);
      } else if (speed >= glassRules.attachedSpeed && glassWindow.hitAttachedShard(shardHandle, point, speed, impact.direction)) {
        audio.playShatter(impact.point, impact.speed * 0.75, true);
      } else {
        audio.playShardClink(shardHandle, point, speed, area, impact.impulse, 'metal');
      }
    },
    onExtinguisherImpact: (impact) => {
      audio.playExtinguisherImpact(impact.point, impact.speed, impact.surface, impact.impulse);
    },
    onShardImpact: (shardHandle, impact) => {
      const area = glassWindow.getShardArea(shardHandle);
      audio.playShardClink(shardHandle, impact.point, impact.speed, area, impact.impulse, impact.surface);
    },
  });

  const resetAll = () => {
    audio.resetImpacts();
    glassWindow.reset();
    extinguisher.reset();
    controller.reset();
  };

  const retrieveExtinguisher = () => {
    extinguisher.reset();
    controller.reset();
  };

  let hud: HUD;
  const controller = new FirstPersonController(camera, renderer.domElement, extinguisher, {
    onPickup: () => audio.playPickup(),
    onDrop: () => audio.playDrop(),
    onThrow: (charge) => audio.playThrow(charge),
    onFootstep: (isSprinting) => audio.playFootstep(isSprinting),
    onRetrieveExtinguisher: retrieveExtinguisher,
    onReset: resetAll,
    onToggleMute: () => {
      const muted = audio.toggleMute();
      hud.setMuted(muted);
    },
    onPointerLockChange: (locked) => {
      hud.setLocked(locked);
    },
  });

  hud = new HUD(
    app,
    () => {
      audio.init();
      controller.requestLock();
    },
    resetAll,
    retrieveExtinguisher,
    () => {
      audio.init();
      const muted = audio.toggleMute();
      hud.setMuted(muted);
    }
  );

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  document.addEventListener('visibilitychange', () => audio.updateMotion());

  const debug = new DebugOverlay(app, physics.world, glassWindow);

  // Main loop
  let lastTime = performance.now();
  function animate(now: number): void {
    requestAnimationFrame(animate);
    physics.advance((now - lastTime) / 1000, dt => {
      controller.update(dt);
      glassWindow.updateDebris(camera.position, controller.playerVel, dt);
    });
    lastTime = now;
    extinguisher.syncFromPhysics();
    glassWindow.syncFromPhysics();
    audio.updateListener(camera);
    audio.updateMotion(extinguisher.isHeld ? undefined : physics.surfaceMotion(extinguisher.body));
    hud.update(
      controller.isAimingAtExtinguisher,
      extinguisher.isHeld,
      controller.isChargingThrow,
      controller.throwCharge
    );

    glassWindow.reflect(renderer, camera, extinguisher.group, now);
    renderer.render(scene, camera);
    debug.draw(renderer, camera, extinguisher, now);
  }

  requestAnimationFrame(animate);
}

bootstrap().catch((err) => {
  console.error('Failed to initialize Glass Laboratory:', err);
});
