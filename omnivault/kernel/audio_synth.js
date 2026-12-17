// kernel/audio_synth.js — OmniVault Zero-Asset POS & Warehouse Audio Engine

export class AudioSynth {
  constructor() {
    this.ctx = null;
    this.vfs = null;
    this.muted = false;
    this.volume = 0.35;
  }

  init(vfs) {
    this.vfs = vfs;
    return this;
  }

  setMuted(m) { this.muted = Boolean(m); }
  setVolume(v) { this.volume = Math.max(0, Math.min(1, Number(v) || 0)); }

  _ensureCtx() {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  _tone(ctx, freq, start, dur, type = 'sine', gainVal = 0.25, endFreq = null) {
    const t0 = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    const level = Math.max(0.001, gainVal * this.volume);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(level, t0 + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  async play(name = 'notify') {
    if (this.muted || this.volume <= 0) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;

    switch (name) {
      case 'scan': // Crisp laser barcode confirmation beep
        this._tone(ctx, 2100, 0, 0.065, 'square', 0.16);
        break;
      case 'sale':
      case 'chime': // Dual-tone register approval chime
        this._tone(ctx, 987.77, 0, 0.09, 'sine', 0.24);
        this._tone(ctx, 1318.51, 0.075, 0.22, 'sine', 0.26);
        break;
      case 'drawer': // Cash drawer solenoid pop confirmation
        this._tone(ctx, 180, 0, 0.05, 'triangle', 0.3, 95);
        this._tone(ctx, 1174.66, 0.04, 0.12, 'sine', 0.18);
        break;
      case 'tap':
        this._tone(ctx, 1200, 0, 0.018, 'triangle', 0.12, 650);
        break;
      case 'error':
      case 'decline': // Double low warning buzz
        this._tone(ctx, 196, 0, 0.11, 'sawtooth', 0.18);
        this._tone(ctx, 165, 0.13, 0.18, 'sawtooth', 0.18);
        break;
      case 'notify':
      default:
        this._tone(ctx, 880, 0, 0.09, 'sine', 0.2);
        this._tone(ctx, 1174.66, 0.07, 0.16, 'sine', 0.18);
        break;
    }
  }
}

export const audioSynth = new AudioSynth();
if (typeof window !== 'undefined') window.WebOS_Audio = audioSynth;
export default audioSynth;
