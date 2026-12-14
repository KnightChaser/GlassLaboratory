import * as THREE from 'three';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;

  public isMuted = false;
  private activeShardVoices = 0;
  private readonly maxShardVoices = 16;
  private lastThud = -Infinity;
  private lastBreak = -Infinity;

  public resetImpacts(): void {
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
    this.wetGain.gain.value = 0.38;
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
      this.loadBuffer('/assets/audio/footstep_1.mp3'),
      this.loadBuffer('/assets/audio/footstep_2.mp3'),
      this.loadBuffer('/assets/audio/footstep_3.mp3'),
      this.loadBuffer('/assets/audio/glass_hit_1.ogg'),
      this.loadBuffer('/assets/audio/shatter_1.wav'),
      this.loadBuffer('/assets/audio/shatter_2.mp3'),
      this.loadBuffer('/assets/audio/shatter_3.mp3'),
      this.loadBuffer('/assets/audio/shatter_4.wav'),
      this.loadBuffer('/assets/audio/shatter_5.ogg'),
      this.loadBuffer('/assets/audio/debris_1.mp3'),
      this.loadBuffer('/assets/audio/debris_2.mp3'),
      this.loadBuffer('/assets/audio/ext_handling.flac'),
      this.loadBuffer('/assets/audio/ext_impact_light.wav'),
      this.loadBuffer('/assets/audio/ext_impact_med.mp3'),
      this.loadBuffer('/assets/audio/ext_impact_heavy.mp3'),
      this.loadBuffer('/assets/audio/whoosh.mp3'),
      this.loadBuffer('/assets/audio/whoosh_heavy.mp3'),
      this.loadBuffer('/assets/audio/room_tone.mp3'),
    ]);

    this.footstepBuffers = [f1, f2, f3].filter((b): b is AudioBuffer => b !== null);
    this.glassHitBuffer = gh1;
    this.shatterBuffers = [s1, s2, s3, s4, s5].filter((b): b is AudioBuffer => b !== null);
    this.debrisBuffers = [d1, d2].filter((b): b is AudioBuffer => b !== null);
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
    const pos = camera.position;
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
    panner.connect(this.dryGain!);
    if (this.convolver?.buffer) {
      panner.connect(this.convolver);
    }
    return panner;
  }

  public playFootstep(isSprinting: boolean): void {
    if (!this.ctx || this.ctx.state !== 'running' || this.footstepBuffers.length === 0) return;
    const now = this.ctx.currentTime;
    const buf = this.footstepBuffers[Math.floor(Math.random() * this.footstepBuffers.length)];
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = (isSprinting ? 1.08 : 0.94) + Math.random() * 0.14;

    const g = this.ctx.createGain();
    const peak = isSprinting ? 0.24 : 0.16;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

    src.connect(g).connect(this.dryGain!);
    const offset = Math.random() * Math.max(0, buf.duration - 0.3);
    src.start(now, offset, 0.25);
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
    source.start(now);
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
        hit.start(now);
      }
      if (this.debrisBuffers.length > 0) {
        const deb = this.debrisBuffers[Math.floor(Math.random() * this.debrisBuffers.length)];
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
      hitSrc.start(now);
    }

    // 2. Main glass shattering event
    if (this.shatterBuffers.length > 0) {
      const buf = this.shatterBuffers[Math.floor(Math.random() * this.shatterBuffers.length)];
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 0.94 + Math.random() * 0.12;
      const g = this.ctx.createGain();
      g.gain.value = 0.92 * intensity;
      src.connect(g).connect(panner);
      src.start(now + 0.015);
    }

    // 3. Subtle structural impact thud
    if (this.extLightBuffer) {
      const thud = this.ctx.createBufferSource();
      thud.buffer = this.extLightBuffer;
      thud.playbackRate.value = 0.85;
      const g = this.ctx.createGain();
      g.gain.value = 0.35 * intensity;
      thud.connect(g).connect(panner);
      thud.start(now);
    }
  }

  public playShardClink(shardHandle: number, pos: THREE.Vector3, speed: number, area: number): void {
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
    const gainVal = THREE.MathUtils.clamp(speed * 0.03 / Math.sqrt(sizeFactor), 0.012, 0.34);

    const buf = this.debrisBuffers[Math.floor(Math.random() * this.debrisBuffers.length)];
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = THREE.MathUtils.clamp(0.85 * sizeFactor + Math.random() * 0.22, 0.65, 1.85);

    const duration = Math.min(0.24, buf.duration);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(g).connect(panner);
    const offset = Math.random() * Math.max(0, buf.duration - duration);
    src.start(now, offset, duration);
    src.onended = () => {
      this.activeShardVoices = Math.max(0, this.activeShardVoices - 1);
    };
  }

  public playDebrisBreak(pos: THREE.Vector3, speed: number, area: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    // One strike can crush several pieces and touch the floor in the same tick.
    if (now - this.lastBreak < 0.075) return;
    this.lastBreak = now;
    const when = now + 0.01;
    this.playExtinguisherImpact(pos, speed, false, when);
    const clips = this.shatterBuffers.length ? this.shatterBuffers : this.debrisBuffers;
    const clip = clips[Math.floor(Math.random() * clips.length)] ?? this.glassHitBuffer;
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
    source.start(when);
    source.stop(when + duration);
  }

  public playExtinguisherImpact(
    pos: THREE.Vector3,
    speed: number,
    onWood = true,
    when?: number
  ): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = when ?? this.ctx.currentTime;
    if (now - this.lastThud < 0.055) return;
    this.lastThud = now;
    const panner = this.createPanner(pos);
    const vol = THREE.MathUtils.clamp(speed / 9, 0.05, 0.92);

    const buf =
      speed > 5.5
        ? this.extHeavyBuffer ?? this.extMedBuffer
        : speed < 3.0
          ? this.extLightBuffer ?? this.extMedBuffer
          : this.extMedBuffer ?? this.extHeavyBuffer;

    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = (onWood ? 0.96 : 1.06) + Math.random() * 0.1;
      const g = this.ctx.createGain();
      g.gain.value = vol;
      src.connect(g).connect(panner);
      src.start(now);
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
