import * as THREE from 'three';

import type { Surface, SurfaceMotion } from '../physics/PhysicsWorld';

type SoundPath = 'clear' | 'pane' | 'wall';

const finishes = {
  wood: { rate: 0.91, tone: 150, color: 3, scrape: 760 },
  masonry: { rate: 1.01, tone: 1800, color: 2, scrape: 1850 },
  metal: { rate: 1.09, tone: 2850, color: 6, scrape: 3200 },
  glass: { rate: 1.05, tone: 4200, color: 3, scrape: 3700 },
};

export class AudioEngine {
  private readonly listenerPosition = new THREE.Vector3();
  private readonly previous = new Map<AudioBuffer[], number>();
  private readonly onset = new WeakMap<AudioBuffer, number>();
  private readonly path: (listener: THREE.Vector3, source: THREE.Vector3) => SoundPath;

  constructor(path: (listener: THREE.Vector3, source: THREE.Vector3) => SoundPath = () => 'clear') {
    this.path = path;
  }

  private choose(pool: AudioBuffer[]): AudioBuffer {
    const last = this.previous.get(pool);
    let index = Math.floor(Math.random() * pool.length);
    if (index === last && pool.length > 1) index = (index + 1) % pool.length;
    this.previous.set(pool, index);
    return pool[index];
  }

  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;

  public isMuted = false;
  private activeShardVoices = 0;
  private readonly maxShardVoices = 10;
  private lastThud = -Infinity;
  private lastBreak = -Infinity;

  private grain?: AudioBuffer;
  private motion?: {
    source: AudioBufferSourceNode;
    filter: BiquadFilterNode;
    gain: GainNode;
    panner: PannerNode;
    path: SoundPath;
  };

  private stopMotion(): void {
    if (!this.motion) return;
    const { gain, source } = this.motion;
    const now = source.context.currentTime;
    gain.gain.setTargetAtTime(0, now, 0.015);
    source.stop(now + 0.09);
    this.motion = undefined;
  }

  public updateMotion(contact?: SurfaceMotion): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !contact || this.isMuted || document.hidden) {
      this.stopMotion();
      return;
    }
    const { point, surface, slip, roll } = contact;
    const path = this.path(this.listenerPosition, point);
    if (this.motion?.path !== path) this.stopMotion();
    if (!this.motion) {
      if (!this.grain) {
        this.grain = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const data = this.grain.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      const source = ctx.createBufferSource();
      source.buffer = this.grain;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const panner = this.createPanner(point);
      source.connect(filter).connect(gain).connect(panner);
      source.start();
      this.motion = { source, filter, gain, panner, path };
    }
    const { source, filter, gain, panner } = this.motion;
    const now = ctx.currentTime;
    const speed = Math.min(1, (slip + roll) / 3);
    const slide = slip / Math.max(0.01, slip + roll);
    const tone = THREE.MathUtils.lerp(110 + 90 * speed, finishes[surface].scrape, slide);
    filter.frequency.setTargetAtTime(tone, now, 0.025);
    source.playbackRate.setTargetAtTime(0.65 + speed, now, 0.035);
    gain.gain.setTargetAtTime(0.085 * Math.sqrt(speed), now, 0.025);
    panner.positionX.value = point.x;
    panner.positionY.value = point.y;
    panner.positionZ.value = point.z;
  }

  public resetImpacts(): void {
    this.stopMotion();
    this.shardCooldowns.clear();
    this.lastThud = this.lastBreak = -Infinity;
  }

  private readonly shardCooldowns = new Map<number, number>();

  private footstepBuffers: AudioBuffer[] = [];
  private glassHitBuffer: AudioBuffer | null = null;
  private shatterBuffers: AudioBuffer[] = [];
  private debrisBuffers: AudioBuffer[] = [];
  private extHandlingBuffer: AudioBuffer | null = null;
  private extLightBuffer: AudioBuffer | null = null;
  private extMedBuffer: AudioBuffer | null = null;
  private extHeavyBuffer: AudioBuffer | null = null;
  private whooshBuffer: AudioBuffer | null = null;
  private whooshHeavyBuffer: AudioBuffer | null = null;
  private roomToneStarted = false;

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AudioCtx();

    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -12;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 6;
    this.compressor.attack.value = 0.004;
    this.compressor.release.value = 0.18;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.isMuted ? 0 : 0.88;
    this.compressor.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    this.dryGain = this.ctx.createGain();
    this.dryGain.gain.value = 0.82;
    this.dryGain.connect(this.compressor);

    this.wetGain = this.ctx.createGain();
    this.wetGain.gain.value = 0.25;
    this.convolver = this.ctx.createConvolver();
    this.convolver.connect(this.wetGain);
    this.wetGain.connect(this.compressor);

    void this.preloadAssets();
  }

  private async loadBuffer(url: string): Promise<AudioBuffer | null> {
    if (!this.ctx) return null;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      return await this.ctx.decodeAudioData(arr);
    } catch {
      return null;
    }
  }

  private async preloadAssets(): Promise<void> {
    if (!this.ctx) return;

    const ir = await this.loadBuffer('/assets/audio/room_ir.wav');
    if (ir && this.convolver) {
      this.convolver.buffer = ir;
    }

    const [
      f1, f2, f3,
      gh1,
      s1, s2, s3, s4, s5,
      d1, d2,
      ehd, el, em, eh,
      wh, whh,
      rt,
    ] = await Promise.all([
      this.loadBuffer('/assets/audio/footstep_1.wav'),
      this.loadBuffer('/assets/audio/footstep_2.wav'),
      this.loadBuffer('/assets/audio/footstep_3.wav'),
      this.loadBuffer('/assets/audio/glass_hit_1.ogg'),
      this.loadBuffer('/assets/audio/shatter_1.wav'),
      this.loadBuffer('/assets/audio/shatter_2.mp3'),
      this.loadBuffer('/assets/audio/shatter_3.wav'),
      this.loadBuffer('/assets/audio/shatter_4.wav'),
      this.loadBuffer('/assets/audio/shatter_5.ogg'),
      this.loadBuffer('/assets/audio/debris_1.wav'),
      this.loadBuffer('/assets/audio/debris_2.wav'),
      this.loadBuffer('/assets/audio/ext_handling.flac'),
      this.loadBuffer('/assets/audio/ext_impact_light.wav'),
      this.loadBuffer('/assets/audio/ext_impact_med.wav'),
      this.loadBuffer('/assets/audio/ext_impact_heavy.wav'),
      this.loadBuffer('/assets/audio/whoosh.wav'),
      this.loadBuffer('/assets/audio/whoosh_heavy.wav'),
      this.loadBuffer('/assets/audio/room_tone.wav'),
    ]);

    this.footstepBuffers = [f1, f2, f3].filter((b): b is AudioBuffer => b !== null);
    this.glassHitBuffer = gh1;
    this.shatterBuffers = [s1, s2, s3, s4, s5].filter((b): b is AudioBuffer => b !== null);
    this.debrisBuffers = [d1, d2].filter((b): b is AudioBuffer => b !== null);
    // Skip leading silence while retaining a few milliseconds of attack.
    for (const clip of [gh1, el, em, eh, ...this.shatterBuffers, ...this.debrisBuffers]) {
      if (!clip) continue;
      const samples = clip.getChannelData(0);
      // Debris clips contain several hits. Put a prominent one just after the clink fade-in.
      if (this.debrisBuffers.includes(clip)) {
        let peak = 0;
        for (let i = 1; i < samples.length; i++) {
          if (Math.abs(samples[i]) > Math.abs(samples[peak])) peak = i;
        }
        this.onset.set(clip, Math.max(0, peak / clip.sampleRate - 0.022));
        continue;
      }
      const first = samples.findIndex(v => Math.abs(v) > 0.018);
      this.onset.set(clip, Math.max(0, first / clip.sampleRate - 0.004));
    }
    this.extHandlingBuffer = ehd;
    this.extLightBuffer = el;
    this.extMedBuffer = em;
    this.extHeavyBuffer = eh;
    this.whooshBuffer = wh;
    this.whooshHeavyBuffer = whh;

    if (rt && !this.roomToneStarted && this.ctx && this.dryGain) {
      this.roomToneStarted = true;
      const src = this.ctx.createBufferSource();
      src.buffer = rt;
      src.loop = true;
      const g = this.ctx.createGain();
      g.gain.value = 0.025;
      src.connect(g).connect(this.dryGain);
      src.start();
    }
  }

  public toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.isMuted ? 0 : 0.88, this.ctx.currentTime, 0.02);
    }
    return this.isMuted;
  }

  public updateListener(camera: THREE.Camera): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const listener = this.ctx.listener;
    const pos = this.listenerPosition.copy(camera.position);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);

    if (listener.positionX) {
      listener.positionX.value = pos.x;
      listener.positionY.value = pos.y;
      listener.positionZ.value = pos.z;
      listener.forwardX.value = forward.x;
      listener.forwardY.value = forward.y;
      listener.forwardZ.value = forward.z;
      listener.upX.value = up.x;
      listener.upY.value = up.y;
      listener.upZ.value = up.z;
    }
  }

  private createPanner(pos: THREE.Vector3): PannerNode {
    const panner = this.ctx!.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 1.2;
    panner.maxDistance = 18;
    panner.rolloffFactor = 1.1;
    panner.positionX.value = pos.x;
    panner.positionY.value = pos.y;
    panner.positionZ.value = pos.z;
    const path = this.path(this.listenerPosition, pos);
    let output: AudioNode = panner;
    if (path !== 'clear') {
      const filter = this.ctx!.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = path === 'pane' ? 2600 : 950;
      filter.Q.value = 0.5;
      const gain = this.ctx!.createGain();
      gain.gain.value = path === 'pane' ? 0.55 : 0.26;
      output = panner.connect(filter).connect(gain);
    }
    output.connect(this.dryGain!);
    if (this.convolver?.buffer) output.connect(this.convolver);
    return panner;
  }

  public playFootstep(isSprinting: boolean): void {
    if (!this.ctx || this.ctx.state !== 'running' || this.footstepBuffers.length === 0) return;
    const now = this.ctx.currentTime;
    const buf = this.choose(this.footstepBuffers);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = (isSprinting ? 1.08 : 0.94) + Math.random() * 0.14;

    const g = this.ctx.createGain();
    const peak = isSprinting ? 0.24 : 0.16;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    src.connect(g).connect(this.dryGain!);
    // Each clip contains a single heel strike aligned with the gain attack.
    src.start(now, 0, 0.25);
  }

  public playPaneContact(pos: THREE.Vector3, speed: number, kind: 'tap' | 'chip' | 'crack'): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.glassHitBuffer) return;
    const source = ctx.createBufferSource();
    source.buffer = this.glassHitBuffer;
    source.playbackRate.value = kind === 'tap' ? 0.88 : 1.12;
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    const tail = kind === 'tap' ? 0.08 : kind === 'chip' ? 0.15 : 0.32;
    gain.gain.setValueAtTime(Math.min(0.55, speed * 0.1), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + tail);
    source.connect(gain).connect(this.createPanner(pos));
    source.start(now, this.onset.get(this.glassHitBuffer));
    source.stop(now + tail);
  }

  public playShatter(pos: THREE.Vector3, impactSpeed: number, isSecondary = false): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (isSecondary && now - this.lastBreak < 0.075) return;
    this.lastBreak = now;
    const panner = this.createPanner(pos);
    const intensity = THREE.MathUtils.clamp(impactSpeed / 10, 0.55, 1.35);

    if (isSecondary) {
      if (this.glassHitBuffer) {
        const hit = this.ctx.createBufferSource();
        hit.buffer = this.glassHitBuffer;
        hit.playbackRate.value = 0.95 + Math.random() * 0.2;
        const g = this.ctx.createGain();
        g.gain.value = 0.45 * intensity;
        hit.connect(g).connect(panner);
        hit.start(now, this.onset.get(this.glassHitBuffer));
      }
      if (this.debrisBuffers.length > 0) {
        const deb = this.choose(this.debrisBuffers);
        const src = this.ctx.createBufferSource();
        src.buffer = deb;
        src.playbackRate.value = 0.9 + Math.random() * 0.25;
        const g = this.ctx.createGain();
        g.gain.value = 0.5 * intensity;
        src.connect(g).connect(panner);
        src.start(now, 0, Math.min(0.6, deb.duration));
      }
      return;
    }

    // 1. Initial sharp window impact
    if (this.glassHitBuffer) {
      const hitSrc = this.ctx.createBufferSource();
      hitSrc.buffer = this.glassHitBuffer;
      hitSrc.playbackRate.value = 0.95 + Math.random() * 0.1;
      const hitGain = this.ctx.createGain();
      hitGain.gain.value = 0.72 * intensity;
      hitSrc.connect(hitGain).connect(panner);
      hitSrc.start(now, this.onset.get(this.glassHitBuffer));
    }

    // 2. Main glass shattering event
    if (this.shatterBuffers.length > 0) {
      const buf = this.choose(this.shatterBuffers);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 0.94 + Math.random() * 0.12;
      const g = this.ctx.createGain();
      g.gain.value = 0.92 * intensity;
      src.connect(g).connect(panner);
      src.start(now + 0.012, this.onset.get(buf));
    }

    // 3. Subtle structural impact thud
    if (this.extLightBuffer) {
      const thud = this.ctx.createBufferSource();
      thud.buffer = this.extLightBuffer;
      thud.playbackRate.value = 0.85;
      const g = this.ctx.createGain();
      g.gain.value = 0.35 * intensity;
      thud.connect(g).connect(panner);
      thud.start(now, this.onset.get(this.extLightBuffer));
    }
  }

  public playShardClink(shardHandle: number, pos: THREE.Vector3, speed: number, area: number, impulse: number, surface: Surface): void {
    if (!this.ctx || this.ctx.state !== 'running' || this.debrisBuffers.length === 0) return;
    if (this.activeShardVoices >= this.maxShardVoices) return;

    const nowMs = performance.now();
    const last = this.shardCooldowns.get(shardHandle) ?? 0;
    if (nowMs - last < 70) return;
    this.shardCooldowns.set(shardHandle, nowMs);

    this.activeShardVoices++;
    const now = this.ctx.currentTime;
    const panner = this.createPanner(pos);
    const sizeFactor = THREE.MathUtils.clamp(0.035 / Math.max(area, 0.004), 0.75, 1.7);
    const strength = 0.55 * Math.sqrt(impulse) + 0.45 * speed;
    const masking = now - this.lastBreak < 0.12 ? 0.36 : 1;
    const gainVal = masking * THREE.MathUtils.clamp(strength * 0.037 / Math.sqrt(sizeFactor), 0.009, 0.24);

    const buf = this.choose(this.debrisBuffers);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = THREE.MathUtils.clamp(0.85 * sizeFactor * finishes[surface].rate + Math.random() * 0.22, 0.65, 1.85);

    const duration = Math.min(0.24, buf.duration);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(g).connect(panner);
    const offset = this.onset.get(buf) ?? 0;
    src.start(now, offset, duration);
    src.onended = () => {
      this.activeShardVoices = Math.max(0, this.activeShardVoices - 1);
    };
  }

  public playDebrisBreak(pos: THREE.Vector3, speed: number, area: number, impulse: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    // One strike can crush several pieces and touch the floor in the same tick.
    if (now - this.lastBreak < 0.075) return;
    this.lastBreak = now;
    const when = now + 0.01;
    this.playExtinguisherImpact(pos, speed, 'glass', impulse, when);
    const clips = this.shatterBuffers.length ? this.shatterBuffers : this.debrisBuffers;
    const clip = this.choose(clips) ?? this.glassHitBuffer;
    if (!clip) return;

    const size = THREE.MathUtils.clamp(Math.sqrt(area / 0.025), 0.35, 1);
    const source = ctx.createBufferSource();
    source.buffer = clip;
    source.playbackRate.value = 1.55 - size * 0.35;
    const envelope = ctx.createGain();
    const duration = Math.min(0.16 + 0.24 * size, clip.duration / source.playbackRate.value);
    const level = THREE.MathUtils.clamp(speed / 12, 0.2, 0.58) * (0.55 + 0.45 * size);
    envelope.gain.setValueAtTime(level, when);
    envelope.gain.setValueAtTime(level, when + duration * 0.35);
    envelope.gain.exponentialRampToValueAtTime(0.001, when + duration);
    source.connect(envelope).connect(this.createPanner(pos));
    source.start(when, this.onset.get(clip));
    source.stop(when + duration);
  }

  public playExtinguisherImpact(
    pos: THREE.Vector3,
    speed: number,
    surface: Surface,
    impulse: number,
    when?: number
  ): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = when ?? this.ctx.currentTime;
    if (now - this.lastThud < 0.055) return;
    this.lastThud = now;
    const panner = this.createPanner(pos);
    const material = finishes[surface];
    const strength = 0.52 * speed + 0.48 * Math.min(impulse / 6, speed * 1.35);
    const vol = THREE.MathUtils.clamp(Math.pow(strength / 10, 0.8), 0.04, 0.84);

    const buf =
      strength > 5.5
        ? this.extHeavyBuffer ?? this.extMedBuffer
        : strength < 3.0
          ? this.extLightBuffer ?? this.extMedBuffer
          : this.extMedBuffer ?? this.extHeavyBuffer;

    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = material.rate + THREE.MathUtils.randFloatSpread(0.1);
      const color = this.ctx.createBiquadFilter();
      color.type = 'peaking';
      color.frequency.value = material.tone;
      color.Q.value = surface === 'metal' ? 4 : 0.85;
      color.gain.value = material.color;
      const g = this.ctx.createGain();
      // Fade the recorded secondary rattles. Subsequent bounces have their own contacts.
      const tail = surface === 'metal' ? 0.48 : surface === 'wood' ? 0.26 : 0.34;
      g.gain.setValueAtTime(vol, now);
      g.gain.setValueAtTime(vol, now + 0.09);
      g.gain.exponentialRampToValueAtTime(0.001, now + tail);
      src.connect(color).connect(g).connect(panner);
      src.start(now, this.onset.get(buf));
      src.stop(now + tail);
    }
  }

  public playPickup(): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const buf = this.extHandlingBuffer ?? this.extLightBuffer;
    if (!buf) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 1.15;
    const g = this.ctx.createGain();
    g.gain.value = 0.18;
    src.connect(g).connect(this.dryGain!);
    src.start(now, 0, Math.min(0.18, buf.duration));
  }

  public playDrop(): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const buf = this.extHandlingBuffer ?? this.extLightBuffer;
    if (!buf) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 0.92;
    const g = this.ctx.createGain();
    g.gain.value = 0.22;
    src.connect(g).connect(this.dryGain!);
    src.start(now, 0, Math.min(0.22, buf.duration));
  }

  public playThrow(charge: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const buf =
      charge > 0.55
        ? this.whooshHeavyBuffer ?? this.whooshBuffer
        : this.whooshBuffer ?? this.whooshHeavyBuffer;
    if (!buf) return;

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 0.92 + charge * 0.24;
    const g = this.ctx.createGain();
    g.gain.value = 0.35 + charge * 0.35;
    src.connect(g).connect(this.dryGain!);
    src.start(now);
  }
}
