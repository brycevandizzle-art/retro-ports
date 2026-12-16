export class WindowManager {
  constructor() {
    this.windows = new Map();
    this.nextPid = 100;
    this.topZ = 100;
    this.activePid = null;
    this.insets = { top: 0, right: 0, bottom: 0, left: 0 };
    this.totalRamKB = 131072;
    this.baseMemKB = 14336;
    this._timer = null;
  }

  setInsets(insets = {}) {
    this.insets = { ...this.insets, ...insets };
    for (const w of this.windows.values()) {
      if (w.state === 'maximized') this._applyRect(w, this._maxRect());
      else this._applyRect(w, this._clamp(w.x, w.y, w.w, w.h, w.minW, w.minH));
    }
  }

  _vp() {
    return {
      vw: typeof window !== 'undefined' ? window.innerWidth : 1024,
      vh: typeof window !== 'undefined' ? window.innerHeight : 768
    };
  }

  _maxRect() {
    const { vw, vh } = this._vp();
    const { top, right, bottom, left } = this.insets;
    return { x: left, y: top, w: Math.max(200, vw - left - right), h: Math.max(120, vh - top - bottom) };
  }

  _clamp(x, y, w, h, minW = 180, minH = 110) {
    const { vw, vh } = this._vp();
    const { top, right, bottom, left } = this.insets;
    const cw = Math.min(Math.max(w, minW), vw - left - right);
    const ch = Math.min(Math.max(h, minH), vh - top - bottom);
    const cx = Math.min(Math.max(x, left - cw + 64), vw - right - 64);
    const cy = Math.min(Math.max(y, top), vh - bottom - 28);
    return { x: Math.round(cx), y: Math.round(cy), w: Math.round(cw), h: Math.round(ch) };
  }

  _applyRect(win, r) {
    win.x = r.x; win.y = r.y; win.w = r.w; win.h = r.h;
    if (!win.el) return;
    win.el.style.left = r.x + 'px';
    win.el.style.top = r.y + 'px';
    win.el.style.width = r.w + 'px';
    if (win.state !== 'shaded') win.el.style.height = r.h + 'px';
  }

  _emit(name, detail) {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(name, { detail }));
  }

  createWindow(opts = {}) {
    const pid = this.nextPid++;
    const offset = ((pid - 100) % 8) * 24;
    const rect = this._clamp(
      opts.x ?? 60 + offset,
      opts.y ?? Math.max(this.insets.top + 16, 48 + offset),
      opts.w ?? 520,
      opts.h ?? 360,
      opts.minW ?? 180,
      opts.minH ?? 110
    );
    const win = {
      pid,
      appId: opts.appId || 'app',
      title: opts.title || 'Untitled',
      icon: opts.icon || '📄',
      el: opts.el || null,
      ...rect,
      minW: opts.minW ?? 180,
      minH: opts.minH ?? 110,
      z: ++this.topZ,
      state: 'normal',
      prev: null,
      menus: opts.menus || [],
      memKB: opts.memKB || (2048 + Math.floor(Math.random() * 6144)),
      cpuPct: 0.4,
      meta: opts.meta || {},
      onClose: opts.onClose || null
    };
    this.windows.set(pid, win);
    if (win.el) {
      win.el.dataset.pid = String(pid);
      win.el.dataset.state = win.state;
      win.el.style.position = 'absolute';
      win.el.style.zIndex = String(win.z);
      this._applyRect(win, rect);
      win.el.addEventListener('pointerdown', () => this.focus(pid), true);
    }
    this._startTelemetry();
    this.focus(pid);
    this._emit('os:process-update', this.getStats());
    return win;
  }

  focus(pid) {
    const win = this.windows.get(pid);
    if (!win) return null;
    if (win.state === 'minimized') this.restore(pid);
    win.z = ++this.topZ;
    this.activePid = pid;
    for (const w of this.windows.values()) {
      if (w.el) {
        w.el.dataset.focused = String(w.pid === pid);
        if (w.pid === pid) w.el.style.zIndex = String(w.z);
      }
    }
    this._emit('os:focus-change', { pid, win });
    return win;
  }

  minimize(pid) {
    const w = this.windows.get(pid);
    if (!w) return;
    if (w.state === 'normal') w.prev = { x: w.x, y: w.y, w: w.w, h: w.h };
    w.state = 'minimized';
    if (w.el) { w.el.dataset.state = 'minimized'; w.el.style.display = 'none'; }
    if (this.activePid === pid) this._focusNext(pid);
    this._emit('os:process-update', this.getStats());
  }

  maximize(pid) {
    const w = this.windows.get(pid);
    if (!w) return;
    if (w.state === 'maximized') return this.restore(pid);
    if (w.state === 'normal') w.prev = { x: w.x, y: w.y, w: w.w, h: w.h };
    w.state = 'maximized';
    if (w.el) { w.el.style.display = ''; w.el.dataset.state = 'maximized'; }
    this._applyRect(w, this._maxRect());
    this.focus(pid);
    this._emit('os:process-update', this.getStats());
  }

  shade(pid) {
    const w = this.windows.get(pid);
    if (!w) return;
    w.state = w.state === 'shaded' ? 'normal' : 'shaded';
    if (w.el) {
      w.el.dataset.state = w.state;
      w.el.style.height = w.state === 'shaded' ? 'auto' : w.h + 'px';
    }
    this.focus(pid);
  }

  restore(pid) {
    const w = this.windows.get(pid);
    if (!w) return;
    w.state = 'normal';
    if (w.el) { w.el.style.display = ''; w.el.dataset.state = 'normal'; }
    this._applyRect(w, this._clamp(...Object.values(w.prev || { x: w.x, y: w.y, w: w.w, h: w.h }), w.minW, w.minH));
    this.focus(pid);
    this._emit('os:process-update', this.getStats());
  }

  close(pid) {
    const w = this.windows.get(pid);
    if (!w) return;
    if (typeof w.onClose === 'function' && w.onClose(w) === false) return;
    this.windows.delete(pid);
    if (w.el && w.el.parentNode) w.el.parentNode.removeChild(w.el);
    if (this.activePid === pid) this._focusNext(pid);
    if (this.windows.size === 0 && this._timer) { clearInterval(this._timer); this._timer = null; }
    this._emit('os:process-update', this.getStats());
  }

  _focusNext(excludePid) {
    const candidates = [...this.windows.values()]
      .filter((w) => w.pid !== excludePid && w.state !== 'minimized')
      .sort((a, b) => b.z - a.z);
    if (candidates[0]) this.focus(candidates[0].pid);
    else { this.activePid = null; this._emit('os:focus-change', { pid: null, win: null }); }
  }

  attachDrag(pid, handleEl) {
    const w = this.windows.get(pid);
    if (!w || !handleEl) return;
    handleEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || e.target.closest('button, a, input, [data-no-drag]')) return;
      if (w.state === 'maximized') return;
      e.preventDefault();
      this.focus(pid);
      const sx = e.clientX, sy = e.clientY, ox = w.x, oy = w.y;
      const onMove = (ev) => {
        let nx = ox + (ev.clientX - sx), ny = oy + (ev.clientY - sy);
        if (Math.abs(nx - this.insets.left) < 10) nx = this.insets.left;
        this._applyRect(w, this._clamp(nx, ny, w.w, w.h, w.minW, w.minH));
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  attachResize(pid, handleEl) {
    const w = this.windows.get(pid);
    if (!w || !handleEl) return;
    handleEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || w.state === 'maximized' || w.state === 'shaded') return;
      e.preventDefault(); e.stopPropagation();
      this.focus(pid);
      const sx = e.clientX, sy = e.clientY, ow = w.w, oh = w.h;
      const onMove = (ev) => this._applyRect(w, this._clamp(w.x, w.y, ow + (ev.clientX - sx), oh + (ev.clientY - sy), w.minW, w.minH));
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });
  }

  _startTelemetry() {
    if (this._timer || typeof window === 'undefined') return;
    this._timer = setInterval(() => {
      for (const w of this.windows.values()) {
        const activeBoost = w.pid === this.activePid ? 1.8 : 0.2;
        w.cpuPct = Number((activeBoost + Math.random() * 2.4).toFixed(1));
      }
      this._emit('os:process-update', this.getStats());
    }, 2000);
  }

  getFocused() { return this.windows.get(this.activePid) || null; }
  listProcesses() { return [...this.windows.values()]; }

  getStats() {
    const procs = this.listProcesses();
    const usedMemKB = this.baseMemKB + procs.reduce((s, p) => s + p.memKB, 0);
    const cpuTotal = Math.min(99.9, Number(procs.reduce((s, p) => s + p.cpuPct, 0.5).toFixed(1)));
    return { count: procs.length, usedMemKB, totalRamKB: this.totalRamKB, cpuPct: cpuTotal, processes: procs };
  }
}

export const wm = new WindowManager();
if (typeof window !== 'undefined') window.WebOS_WM = wm;
export default wm;
