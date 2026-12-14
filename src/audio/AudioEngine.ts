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

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
        // Subtle early reflections in first 60ms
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
    const intensity = THREE.MathUtils.clamp(impactSpeed / 10, 0.5, 1.4);

    // 1. Sharp high-frequency crack transient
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

    // 2. Low-mid structural thud
    const thudOsc = this.ctx.createOscillator();
    thudOsc.type = 'triangle';
    thudOsc.frequency.setValueAtTime(145, now);
    thudOsc.frequency.exponentialRampToValueAtTime(42, now + 0.16);
    const thudGain = this.ctx.createGain();
    thudGain.gain.setValueAtTime(0.65 * intensity, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    thudOsc.connect(thudGain).connect(panner);
    thudOsc.start(now);
    thudOsc.stop(now + 0.19);

    // 3. Crystalline cascade (staggered modal pings)
    const freqs = [2400, 3150, 4200, 5600, 6800, 8100, 9400];
    for (let i = 0; i < 12; i++) {
      const delay = Math.random() * 0.16;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      const baseF = freqs[i % freqs.length] * (0.85 + Math.random() * 0.35);
      osc.frequency.setValueAtTime(baseF, now + delay);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.09 * intensity, now + delay);
      g.gain.exponentialRampToValueAtTime(0.0005, now + delay + 0.18 + Math.random() * 0.15);

      osc.connect(g).connect(panner);
      osc.start(now + delay);
      osc.stop(now + delay + 0.35);
    }
  }

  public playShardClink(shardHandle: number, pos: THREE.Vector3, speed: number, area: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (this.activeShardVoices >= this.maxShardVoices) return;

    const nowMs = performance.now();
    const last = this.shardCooldowns.get(shardHandle) ?? 0;
    if (nowMs - last < 55) return;
    this.shardCooldowns.set(shardHandle, nowMs);

    this.activeShardVoices++;
    const now = this.ctx.currentTime;
    const panner = this.createPanner(pos);

    // Smaller shards ring higher
    const sizeFactor = THREE.MathUtils.clamp(0.035 / Math.max(area, 0.004), 0.6, 2.2);
    const freq = (2600 + Math.random() * 2400) * sizeFactor;
    const gainVal = THREE.MathUtils.clamp((speed / 8) * 0.16, 0.02, 0.22);

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(Math.min(freq, 11500), now);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainVal, now);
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
    const vol = THREE.MathUtils.clamp(speed / 9, 0.12, 0.85);

    // Hollow steel cylinder ring
    const freqs = [215, 490, 820];
    freqs.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f * (0.96 + Math.random() * 0.08), now);
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime((0.28 / (idx + 1)) * vol, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + (0.28 - idx * 0.06));
      osc.connect(g).connect(panner);
      osc.start(now);
      osc.stop(now + 0.3);
    });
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
