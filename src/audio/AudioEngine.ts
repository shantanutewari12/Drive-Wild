export class AudioEngine {
  private ctx: AudioContext | null = null;
  private engine: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private skidGain: GainNode | null = null;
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
  }

  private startEngine(): void {
    if (!this.ctx) return;
    this.engine = this.ctx.createOscillator();
    this.engine.type = 'sawtooth';
    this.engine.frequency.value = 70;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 600;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0.0;
    this.engine.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);
    this.engine.start();
  }

  private startNoise(kind: 'rain' | 'ambient' | 'skid'): void {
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

  update(speed: number, throttle: number, raining: boolean, skidding: boolean, ambientLevel: number): void {
    if (!this.ctx || this.muted) {
      if (this.engineGain) this.engineGain.gain.value = 0;
      return;
    }
    const rpm = 70 + Math.abs(speed) * 8 + throttle * 40;
    if (this.engine) this.engine.frequency.setTargetAtTime(rpm, this.ctx.currentTime, 0.08);
    if (this.engineGain) this.engineGain.gain.setTargetAtTime(0.03 + throttle * 0.05 + Math.min(0.04, Math.abs(speed) * 0.0015), this.ctx.currentTime, 0.1);
    if (this.rainGain) this.rainGain.gain.setTargetAtTime(raining ? 0.05 : 0, this.ctx.currentTime, 0.3);
    if (this.ambientGain) this.ambientGain.gain.setTargetAtTime(ambientLevel, this.ctx.currentTime, 0.3);
    if (this.skidGain) this.skidGain.gain.setTargetAtTime(skidding ? 0.06 : 0, this.ctx.currentTime, 0.05);
  }
}
