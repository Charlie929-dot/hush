import type { SoundKey } from './types';

/**
 * Tiny in-browser ambient synthesiser (no audio files, no network).
 * rain  · filtered white noise with a slow drifting band
 * space · deep brown noise with a warm low drone
 * ember · soft low rumble with sparse crackles
 */
class AmbientEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sources: AudioScheduledSourceNode[] = [];
  private nodes: AudioNode[] = [];
  private crackleTimer: number | null = null;
  private whiteBuffer: AudioBuffer | null = null;
  private brownBuffer: AudioBuffer | null = null;
  private kind: SoundKey = 'none';
  private volume = 0.45;
  private started = false;

  private ensureContext() {
    if (this.ctx) return this.ctx;
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(this.ctx.destination);
      this.whiteBuffer = this.makeNoise('white');
      this.brownBuffer = this.makeNoise('brown');
    } catch {
      this.ctx = null;
    }
    return this.ctx;
  }

  private makeNoise(type: 'white' | 'brown'): AudioBuffer | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    const length = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      if (type === 'white') {
        data[i] = white * 0.6;
      } else {
        last = (last + 0.02 * white) / 1.02;
        data[i] = last * 3.2;
      }
    }
    return buffer;
  }

  private trackSource<T extends AudioScheduledSourceNode>(node: T): T {
    this.sources.push(node);
    return node;
  }

  private trackNode<T extends AudioNode>(node: T): T {
    this.nodes.push(node);
    return node;
  }

  private clearGraph() {
    if (this.crackleTimer !== null) {
      window.clearInterval(this.crackleTimer);
      this.crackleTimer = null;
    }
    for (const src of this.sources) {
      try {
        src.stop();
      } catch {
        /* already stopped */
      }
      try {
        src.disconnect();
      } catch {
        /* noop */
      }
    }
    for (const node of this.nodes) {
      try {
        node.disconnect();
      } catch {
        /* noop */
      }
    }
    this.sources = [];
    this.nodes = [];
  }

  private noiseSource(buffer: AudioBuffer | null): AudioBufferSourceNode | null {
    const ctx = this.ctx;
    if (!ctx || !buffer) return null;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    this.trackSource(src);
    return src;
  }

  private gain(value: number): GainNode | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    const g = ctx.createGain();
    g.gain.value = value;
    return this.trackNode(g);
  }

  private filter(type: BiquadFilterType, frequency: number, q = 0.7): BiquadFilterNode | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = q;
    return this.trackNode(f);
  }

  private oscillator(frequency: number, type: OscillatorType = 'sine'): OscillatorNode | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = frequency;
    this.trackSource(osc);
    return osc;
  }

  private lfo(rate: number, depth: number, target: AudioParam): OscillatorNode | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    const osc = this.oscillator(rate, 'sine');
    const g = this.gain(depth);
    if (!osc || !g) return null;
    osc.connect(g);
    g.connect(target);
    return osc;
  }

  private buildRain() {
    const master = this.master;
    if (!master) return;
    const src = this.noiseSource(this.whiteBuffer);
    const hp = this.filter('highpass', 420);
    const lp = this.filter('lowpass', 2100, 0.4);
    const g = this.gain(0.42);
    if (src && hp && lp && g) {
      src.connect(hp);
      hp.connect(lp);
      lp.connect(g);
      g.connect(master);
      this.lfo(0.06, 0.1, g.gain);
      src.start();
    }
    const src2 = this.noiseSource(this.whiteBuffer);
    const bp = this.filter('bandpass', 3400, 0.7);
    const g2 = this.gain(0.07);
    if (src2 && bp && g2) {
      src2.connect(bp);
      bp.connect(g2);
      g2.connect(master);
      this.lfo(0.11, 0.035, g2.gain);
      src2.start();
    }
  }

  private buildSpace() {
    const master = this.master;
    if (!master) return;
    const src = this.noiseSource(this.brownBuffer);
    const lp = this.filter('lowpass', 260, 0.5);
    const g = this.gain(0.55);
    if (src && lp && g) {
      src.connect(lp);
      lp.connect(g);
      g.connect(master);
      this.lfo(0.045, 0.12, g.gain);
      src.start();
    }
    const drone = this.gain(0.06);
    const osc1 = this.oscillator(55, 'sine');
    const osc2 = this.oscillator(82.41, 'sine');
    if (drone && osc1 && osc2) {
      osc1.connect(drone);
      osc2.connect(drone);
      drone.connect(master);
      this.lfo(0.08, 0.02, drone.gain);
      osc1.start();
      osc2.start();
    }
  }

  private crackle() {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || !this.brownBuffer || this.kind !== 'ember') return;
    try {
      const src = ctx.createBufferSource();
      src.buffer = this.whiteBuffer;
      const offset = Math.random() * 3;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.value = 1400 + Math.random() * 2200;
      hp.Q.value = 1.2;
      const g = ctx.createGain();
      const now = ctx.currentTime;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.05 + Math.random() * 0.07, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05 + Math.random() * 0.07);
      src.connect(hp);
      hp.connect(g);
      g.connect(master);
      src.start(now, offset, 0.16);
    } catch {
      /* ignore single crackle failure */
    }
  }

  private buildEmber() {
    const master = this.master;
    if (!master) return;
    const src = this.noiseSource(this.brownBuffer);
    const lp = this.filter('lowpass', 620, 0.6);
    const g = this.gain(0.4);
    if (src && lp && g) {
      src.connect(lp);
      lp.connect(g);
      g.connect(master);
      this.lfo(0.09, 0.06, g.gain);
      src.start();
    }
    this.crackleTimer = window.setInterval(() => {
      if (Math.random() < 0.55) this.crackle();
    }, 320);
  }

  private rebuild() {
    const ctx = this.ensureContext();
    if (!ctx || !this.master) return;
    this.clearGraph();
    if (this.kind === 'none') {
      this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
      return;
    }
    this.master.gain.setTargetAtTime(this.volume * 0.55, ctx.currentTime, 0.4);
    if (this.kind === 'rain') this.buildRain();
    else if (this.kind === 'space') this.buildSpace();
    else if (this.kind === 'ember') this.buildEmber();
  }

  setKind(kind: SoundKey) {
    this.kind = kind;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    this.started = true;
    this.rebuild();
  }

  setVolume(volume: number) {
    this.volume = Math.max(0, Math.min(1, volume));
    const ctx = this.ctx;
    if (ctx && this.master && this.kind !== 'none') {
      this.master.gain.setTargetAtTime(this.volume * 0.55, ctx.currentTime, 0.15);
    }
  }

  stop() {
    this.kind = 'none';
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    this.clearGraph();
    this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
  }

  get isStarted() {
    return this.started;
  }
}

export const ambient = new AmbientEngine();
