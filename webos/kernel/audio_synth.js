export class AudioSynth {
  constructor() {
    this.ctx = null;
    this.vfs = null;
    this.muted = false;
    this.volume = 0.35;
    this.overrides = new Map();
    this.cache = new Map();
  }

  init(vfs) {
    this.vfs = vfs;
    if (typeof window !== 'undefined') {
      window.addEventListener('os:vfs-change', (e) => {
        if (e.detail?.path) this.cache.delete(e.detail.path);
      });
    }
    return this;
  }

  setMuted(m) { this.muted = Boolean(m); }
  setVolume(v) { this.volume = Math.max(0, Math.min(1, Number(v))); }
  setOverride(sound, vfsPath) { this.overrides.set(sound, vfsPath); }

  _ensureCtx() {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx?.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  async _tryVfsOverride(name) {
    if (!this.vfs) return false;
    const candidates = [
      this.overrides.get(name),
      `/C/WINDOWS/MEDIA/${name}.wav`,
      `/Macintosh HD/System Folder/Sounds/${name}.wav`
    ].filter(Boolean);
    for (const p of candidates) {
      let data = this.cache.get(p);
      if (data === undefined) {
        const node = await this.vfs.read(p).catch(() => null);
        data = node?.content || null;
        this.cache.set(p, data);
      }
      if (data) {
        try {
          const el = new Audio(data);
          el.volume = this.volume;
          await el.play();
          return true;
        } catch {}
      }
    }
    return false;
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
    g.gain.linearRampToValueAtTime(level, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  _noise(ctx, start, dur, filterHz = 1200, gainVal = 0.18) {
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = filterHz;
    const g = ctx.createGain();
    const t0 = ctx.currentTime + start;
    g.gain.setValueAtTime(Math.max(0.001, gainVal * this.volume), t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt).connect(g).connect(ctx.destination);
    src.start(t0);
  }

  async play(name = 'notify') {
    if (this.muted || this.volume <= 0) return;
    if (await this._tryVfsOverride(name)) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;

    switch (name) {
      case 'win9x:startup':
        [311.13, 466.16, 622.25, 783.99].forEach((f, i) => this._tone(ctx, f, i * 0.09, 1.3, 'triangle', 0.22));
        [415.3, 622.25, 783.99, 1046.5].forEach((f, i) => this._tone(ctx, f, 0.55 + i * 0.07, 1.6, 'sine', 0.2));
        break;
      case 'win9x:chord':
      case 'error':
        [220, 293.66, 369.99].forEach((f) => this._tone(ctx, f, 0, 0.22, 'sawtooth', 0.14));
        break;
      case 'win9x:ding':
      case 'notify':
        this._tone(ctx, 880, 0, 0.12, 'sine', 0.25);
        this._tone(ctx, 1318.5, 0.08, 0.22, 'sine', 0.22);
        break;
      case 'win9x:recycle':
        this._noise(ctx, 0, 0.12, 1600, 0.22);
        this._tone(ctx, 260, 0.04, 0.09, 'triangle', 0.15, 110);
        break;
      case 'macos9:boot':
        [185, 277.18, 369.99, 466.16, 554.37, 739.99].forEach((f) => this._tone(ctx, f, 0, 1.7, 'sawtooth', 0.11));
        break;
      case 'macos9:click':
        this._tone(ctx, 1750, 0, 0.018, 'triangle', 0.22, 520);
        break;
      case 'macos9:shade':
        this._tone(ctx, 420, 0, 0.065, 'triangle', 0.18, 980);
        break;
      case 'macos9:trash':
        this._noise(ctx, 0, 0.16, 2200, 0.25);
        break;
      case 'modem:connect':
      case 'modem:static': {
        const dtmf = [[697, 1209], [770, 1336], [852, 1477], [697, 1336]];
        dtmf.forEach(([a, b], i) => {
          this._tone(ctx, a, i * 0.09, 0.06, 'sine', 0.14);
          this._tone(ctx, b, i * 0.09, 0.06, 'sine', 0.14);
        });
        this._tone(ctx, 2100, 0.45, 0.35, 'sine', 0.18);
        this._tone(ctx, 1200, 0.85, 0.35, 'square', 0.1, 2400);
        this._noise(ctx, 1.2, 0.65, 1800, 0.22);
        break;
      }
      default:
        this._tone(ctx, 740, 0, 0.09, 'sine', 0.2);
    }
  }
}

export const audioSynth = new AudioSynth();
if (typeof window !== 'undefined') window.WebOS_Audio = audioSynth;
export default audioSynth;
