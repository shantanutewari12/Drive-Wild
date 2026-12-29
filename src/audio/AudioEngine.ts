export class AudioEngine {
  private ctx: AudioContext | null = null;
  private low: OscillatorNode | null = null;
  private mid: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private skidGain: GainNode | null = null;
  private nitroGain: GainNode | null = null;
  private started = false;
  muted = false;

  async unlock(): Promise<void> {
    if (this.started) return;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctx();
    await this.ctx.resume();
    this.started = true;
    this.startEngine();
    this.startNoise('rain');
    this.startNoise('ambient');
    this.startNoise('skid');
    this.startNoise('nitro');
  }

  private startEngine(): void {
    if (!this.ctx) return;
    this.low = this.ctx.createOscillator();
    this.low.type = 'sine';
    this.low.frequency.value = 42;
    this.mid = this.ctx.createOscillator();
    this.mid.type = 'triangle';
    this.mid.frequency.value = 84;
    const midGain = this.ctx.createGain();
    midGain.gain.value = 0.22;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;
    filter.Q.value = 0.7;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.low.connect(filter);
    this.mid.connect(midGain);
    midGain.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);
    this.low.start();
    this.mid.start();
  }

  /** Cut every voice immediately. Used when leaving or pausing a drive. */
  stop(): void {
    this.muted = true;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const gain of [this.engineGain, this.rainGain, this.ambientGain, this.skidGain, this.nitroGain]) {
      if (!gain) continue;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(0, t);
    }
  }

  play(): void {
    this.muted = false;
  }

  private startNoise(kind: 'rain' | 'ambient' | 'skid' | 'nitro'): void {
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

  update(speed: number, throttle: number, raining: boolean, skidding: boolean, ambientLevel: number, nitro = false): void {
    if (!this.ctx || this.muted) {
      if (this.engineGain) this.engineGain.gain.value = 0;
      return;
    }
    const idle = 38 + throttle * 18;
    const revs = idle + Math.min(55, Math.abs(speed) * 1.6);
    if (this.low) this.low.frequency.setTargetAtTime(revs, this.ctx.currentTime, 0.12);
    if (this.mid) this.mid.frequency.setTargetAtTime(revs * 2, this.ctx.currentTime, 0.12);
    if (this.engineGain) {
      this.engineGain.gain.setTargetAtTime(0.045 + throttle * 0.05 + Math.min(0.04, Math.abs(speed) * 0.0012), this.ctx.currentTime, 0.08);
    }
    if (this.rainGain) this.rainGain.gain.setTargetAtTime(raining ? 0.05 : 0, this.ctx.currentTime, 0.3);
    if (this.ambientGain) this.ambientGain.gain.setTargetAtTime(ambientLevel, this.ctx.currentTime, 0.3);
    if (this.skidGain) this.skidGain.gain.setTargetAtTime(skidding ? 0.06 : 0, this.ctx.currentTime, 0.05);
    if (this.nitroGain) this.nitroGain.gain.setTargetAtTime(nitro ? 0.08 : 0, this.ctx.currentTime, 0.06);
  }
}
