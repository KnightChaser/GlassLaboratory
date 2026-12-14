import * as THREE from 'three';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;

  public isMuted = false;
  private activeShardVoices = 0;
  private readonly maxShardVoices = 18;
  private readonly shardCooldowns = new Map<number, number>();

  private shatterBuffers: AudioBuffer[] = [];
  private debrisBuffers: AudioBuffer[] = [];
  private extHeavyBuffer: AudioBuffer | null = null;
  private extLightBuffer: AudioBuffer | null = null;
  private whooshBuffer: AudioBuffer | null = null;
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

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.isMuted ? 0 : 0.85;
    this.masterGain.connect(this.ctx.destination);

    this.dryGain = this.ctx.createGain();
    this.dryGain.gain.value = 0.78;
    this.dryGain.connect(this.masterGain);

    this.wetGain = this.ctx.createGain();
    this.wetGain.gain.value = 0.42;
    this.convolver = this.ctx.createConvolver();
    this.convolver.buffer = this.createRoomImpulseResponse(1.15, 2.8);
    this.convolver.connect(this.wetGain);
    this.wetGain.connect(this.masterGain);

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

    const [s1, s2, s3, d1, d2, eh, el, wh, rt] = await Promise.all([
      this.loadBuffer('/assets/audio/shatter_1.wav'),
      this.loadBuffer('/assets/audio/shatter_2.mp3'),
      this.loadBuffer('/assets/audio/shatter_3.mp3'),
      this.loadBuffer('/assets/audio/debris_1.mp3'),
      this.loadBuffer('/assets/audio/debris_2.mp3'),
      this.loadBuffer('/assets/audio/ext_impact_heavy.mp3'),
      this.loadBuffer('/assets/audio/ext_impact_light.wav'),
      this.loadBuffer('/assets/audio/whoosh.mp3'),
      this.loadBuffer('/assets/audio/room_tone.mp3'),
    ]);

    this.shatterBuffers = [s1, s2, s3].filter((b): b is AudioBuffer => b !== null);
    this.debrisBuffers = [d1, d2].filter((b): b is AudioBuffer => b !== null);
    this.extHeavyBuffer = eh;
    this.extLightBuffer = el;
    this.whooshBuffer = wh;

    if (rt && !this.roomToneStarted && this.ctx && this.dryGain) {
      this.roomToneStarted = true;
      const src = this.ctx.createBufferSource();
      src.buffer = rt;
      src.loop = true;
      const g = this.ctx.createGain();
      g.gain.value = 0.035;
      src.connect(g).connect(this.dryGain);
      src.start();
    }
  }

  public toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.isMuted ? 0 : 0.85, this.ctx.currentTime, 0.02);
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

  private createRoomImpulseResponse(duration: number, decay: number): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * duration);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay);
        const early = i < ctx.sampleRate * 0.06 && i % 430 < 6 ? 1.4 : 1.0;
        data[i] = (Math.random() * 2 - 1) * env * early;
      }
    }
    return impulse;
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
    panner.connect(this.convolver!);
    return panner;
  }

  public playShatter(pos: THREE.Vector3, impactSpeed: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const panner = this.createPanner(pos);
    const intensity = THREE.MathUtils.clamp(impactSpeed / 10, 0.55, 1.35);

    if (this.shatterBuffers.length > 0) {
      const buf = this.shatterBuffers[Math.floor(Math.random() * this.shatterBuffers.length)];
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 0.94 + Math.random() * 0.12;
      const g = this.ctx.createGain();
      g.gain.value = 0.95 * intensity;
      src.connect(g).connect(panner);
      src.start(now);
      return;
    }

    // Procedural fallback
    const crackLen = Math.floor(this.ctx.sampleRate * 0.14);
    const crackBuf = this.ctx.createBuffer(1, crackLen, this.ctx.sampleRate);
    const crackData = crackBuf.getChannelData(0);
    for (let i = 0; i < crackLen; i++) {
      crackData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.018));
    }
    const crackSrc = this.ctx.createBufferSource();
    crackSrc.buffer = crackBuf;
    const crackFilter = this.ctx.createBiquadFilter();
    crackFilter.type = 'bandpass';
    crackFilter.frequency.value = 3400;
    crackFilter.Q.value = 0.8;
    const crackGain = this.ctx.createGain();
    crackGain.gain.value = 1.1 * intensity;
    crackSrc.connect(crackFilter).connect(crackGain).connect(panner);
    crackSrc.start(now);
  }

  public playShardClink(shardHandle: number, pos: THREE.Vector3, speed: number, area: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (this.activeShardVoices >= this.maxShardVoices) return;

    const nowMs = performance.now();
    const last = this.shardCooldowns.get(shardHandle) ?? 0;
    if (nowMs - last < 65) return;
    this.shardCooldowns.set(shardHandle, nowMs);

    this.activeShardVoices++;
    const now = this.ctx.currentTime;
    const panner = this.createPanner(pos);
    const sizeFactor = THREE.MathUtils.clamp(0.035 / Math.max(area, 0.004), 0.7, 1.8);
    const gainVal = THREE.MathUtils.clamp((speed / 8) * 0.22, 0.025, 0.32);

    if (this.debrisBuffers.length > 0) {
      const buf = this.debrisBuffers[Math.floor(Math.random() * this.debrisBuffers.length)];
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = THREE.MathUtils.clamp(0.85 * sizeFactor + Math.random() * 0.25, 0.65, 1.9);
      const g = this.ctx.createGain();
      g.gain.value = gainVal;
      src.connect(g).connect(panner);
      const duration = Math.min(0.28, buf.duration);
      src.start(now, Math.random() * Math.max(0, buf.duration - duration), duration);
      src.onended = () => {
        this.activeShardVoices = Math.max(0, this.activeShardVoices - 1);
      };
      return;
    }

    // Procedural fallback
    const freq = (2600 + Math.random() * 2400) * sizeFactor;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(Math.min(freq, 11500), now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal * 0.6, now);
    g.gain.exponentialRampToValueAtTime(0.0004, now + 0.11);

    osc.connect(g).connect(panner);
    osc.start(now);
    osc.stop(now + 0.12);
    osc.onended = () => {
      this.activeShardVoices = Math.max(0, this.activeShardVoices - 1);
    };
  }

  public playExtinguisherImpact(pos: THREE.Vector3, speed: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const panner = this.createPanner(pos);
    const vol = THREE.MathUtils.clamp(speed / 9, 0.15, 0.9);

    const buf = speed > 4.0 ? this.extHeavyBuffer : this.extLightBuffer;
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = 0.94 + Math.random() * 0.12;
      const g = this.ctx.createGain();
      g.gain.value = vol;
      src.connect(g).connect(panner);
      src.start(now);
      return;
    }

    // Procedural fallback
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(215, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28 * vol, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 0.25);
    osc.connect(g).connect(panner);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playPickup(): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.05);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g).connect(this.dryGain!);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playThrow(charge: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    if (this.whooshBuffer) {
      const src = this.ctx.createBufferSource();
      src.buffer = this.whooshBuffer;
      src.playbackRate.value = 0.9 + charge * 0.3;
      const g = this.ctx.createGain();
      g.gain.value = 0.35 + charge * 0.35;
      src.connect(g).connect(this.dryGain!);
      src.start(now);
      return;
    }

    const len = Math.floor(this.ctx.sampleRate * 0.14);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.sin((i / len) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(380 + charge * 420, now);
    filter.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.value = 0.25 + charge * 0.25;
    src.connect(filter).connect(g).connect(this.dryGain!);
    src.start(now);
  }
}
