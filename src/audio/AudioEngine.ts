import type { EngineSound } from '../config/cars';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private voice: OscillatorNode | null = null;
  private sub: OscillatorNode | null = null;
  private whine: OscillatorNode | null = null;
  private tone: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private knockGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private skidGain: GainNode | null = null;
  private nitroGain: GainNode | null = null;
  private waterGain: GainNode | null = null;
  private hornUntil = 0;
  private profile: EngineSound | null = null;
  private started = false;
  muted = false;

  async unlock(): Promise<void> {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!this.ctx) this.ctx = new Ctx();
    if (this.ctx.state !== 'running') {
      try {
        await this.ctx.resume();
      } catch {
        /* a tap may still be required */
      }
    }
    if (!this.started) {
      this.startEngine();
      this.startNoise('rain');
      this.startNoise('ambient');
      this.startNoise('skid');
      this.startNoise('nitro');
      this.startNoise('water');
      this.started = true;
    }
    this.playSilentUnlock();
  }

  horn(bike: boolean): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now < this.hornUntil) return;
    this.hornUntil = now + (bike ? 0.28 : 0.42);
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = bike ? 'square' : 'sawtooth';
    osc.frequency.setValueAtTime(bike ? 740 : 392, now);
    osc.frequency.exponentialRampToValueAtTime(bike ? 620 : 330, now + (bike ? 0.22 : 0.36));
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(bike ? 0.05 : 0.07, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (bike ? 0.26 : 0.4));
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + (bike ? 0.28 : 0.42));
    if (!bike) {
      const low = this.ctx.createOscillator();
      const lowGain = this.ctx.createGain();
      low.type = 'triangle';
      low.frequency.setValueAtTime(196, now);
      lowGain.gain.setValueAtTime(0.04, now);
      lowGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
      low.connect(lowGain);
      lowGain.connect(this.ctx.destination);
      low.start(now);
      low.stop(now + 0.42);
    }
  }

  setCar(profile: EngineSound): void {
    this.profile = profile;
    if (this.voice) this.voice.type = profile.wave;
  }

  private playSilentUnlock(): void {
    if (!this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
    src.connect(this.ctx.destination);
    src.start();
  }

  private startEngine(): void {
    if (!this.ctx) return;
    this.voice = this.ctx.createOscillator();
    this.voice.type = 'sawtooth';
    this.sub = this.ctx.createOscillator();
    this.sub.type = 'sine';
    this.whine = this.ctx.createOscillator();
    this.whine.type = 'sine';
    this.tone = this.ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 700;
    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.55;
    const whineGain = this.ctx.createGain();
    whineGain.gain.value = 0.12;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.knockGain = this.ctx.createGain();
    this.knockGain.gain.value = 0;
    this.voice.connect(this.tone);
    this.sub.connect(subGain);
    subGain.connect(this.tone);
    this.whine.connect(whineGain);
    whineGain.connect(this.tone);
    this.tone.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);
    this.voice.start();
    this.sub.start();
    this.whine.start();

    const knock = this.ctx.createBufferSource();
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    knock.buffer = buffer;
    knock.loop = true;
    const knockFilter = this.ctx.createBiquadFilter();
    knockFilter.type = 'bandpass';
    knockFilter.frequency.value = 180;
    knock.connect(knockFilter);
    knockFilter.connect(this.knockGain);
    this.knockGain.connect(this.ctx.destination);
    knock.start();
  }

  stop(): void {
    this.muted = true;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const gain of [this.engineGain, this.knockGain, this.rainGain, this.ambientGain, this.skidGain, this.nitroGain]) {
      if (!gain) continue;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(0, t);
    }
    if (this.waterGain) {
      this.waterGain.gain.cancelScheduledValues(t);
      this.waterGain.gain.setValueAtTime(0, t);
    }
  }

  play(): void {
    this.muted = false;
  }

  state(): string {
    return this.ctx?.state ?? 'none';
  }

  private startNoise(kind: 'rain' | 'ambient' | 'skid' | 'nitro' | 'water'): void {
    if (!this.ctx) return;
    const buffer = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    if (kind === 'rain') {
      filter.type = 'highpass';
      filter.frequency.value = 800;
      this.rainGain = gain;
    } else if (kind === 'skid') {
      filter.type = 'bandpass';
      filter.frequency.value = 1400;
      this.skidGain = gain;
    } else if (kind === 'nitro') {
      filter.type = 'bandpass';
      filter.frequency.value = 680;
      filter.Q.value = 0.7;
      this.nitroGain = gain;
    } else if (kind === 'water') {
      filter.type = 'bandpass';
      filter.frequency.value = 520;
      filter.Q.value = 0.6;
      this.waterGain = gain;
    } else {
      filter.type = 'lowpass';
      filter.frequency.value = 400;
      this.ambientGain = gain;
    }
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
  }

  update(speed: number, topSpeed: number, throttle: number, raining: boolean, skidding: boolean, ambientLevel: number, nitro = false, waterSpeed = 0): void {
    if (!this.ctx || this.muted || !this.profile) {
      if (this.engineGain) this.engineGain.gain.value = 0;
      return;
    }
    if (this.ctx.state !== 'running') void this.ctx.resume();
    const p = this.profile;
    const pace = Math.min(1, Math.abs(speed) / Math.max(8, topSpeed / 3.6));
    const gear = p.gears <= 1 ? pace : (pace * p.gears) % 1;
    const revs = p.idle + (p.max - p.idle) * (0.18 + 0.82 * (p.gears <= 1 ? pace : gear) + throttle * 0.08);
    const now = this.ctx.currentTime;
    this.voice?.frequency.setTargetAtTime(revs, now, 0.06);
    this.sub?.frequency.setTargetAtTime(revs * 0.5, now, 0.06);
    this.whine?.frequency.setTargetAtTime(revs * (1.6 + p.whine), now, 0.08);
    if (this.sub) this.sub.detune.setTargetAtTime(p.sub * 8, now, 0.1);
    const bright = p.bright[0] + (p.bright[1] - p.bright[0]) * Math.min(1, throttle * 0.7 + pace * 0.5);
    this.tone?.frequency.setTargetAtTime(bright, now, 0.08);
    this.engineGain?.gain.setTargetAtTime(0.035 + throttle * 0.045 + pace * 0.03, now, 0.06);
    this.knockGain?.gain.setTargetAtTime(p.knock * (0.02 + throttle * 0.03), now, 0.08);
    this.rainGain?.gain.setTargetAtTime(raining ? 0.05 : 0, now, 0.3);
    this.ambientGain?.gain.setTargetAtTime(ambientLevel, now, 0.3);
    this.skidGain?.gain.setTargetAtTime(skidding ? 0.05 : 0, now, 0.05);
    this.nitroGain?.gain.setTargetAtTime(nitro ? 0.07 : 0, now, 0.06);
    this.waterGain?.gain.setTargetAtTime(waterSpeed > 0.4 ? Math.min(0.09, 0.02 + waterSpeed * 0.004) : 0, now, 0.08);
  }
}
