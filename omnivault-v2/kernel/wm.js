// kernel/wm.js — OmniVault Responsive Window Manager & Shell Chrome

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export class WindowManager {
  constructor() {
    this.kernel = null;
    this.windows = new Map();
    this.nextPid = 100;
    this.topZ = 100;
    this.activePid = null;
    this.insets = { top: 48, right: 0, bottom: 46, left: 0 };
    this.totalRamKB = 131072;
    this.baseMemKB = 14336;
    this._timer = null;
    this.theme = localStorage.getItem('omnivault_theme') || 'dark';
  }

  isMobile() { return typeof window !== 'undefined' && window.innerWidth < 768; }

  setTheme(mode = 'dark') {
    this.theme = mode === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', this.theme);
    try { localStorage.setItem('omnivault_theme', this.theme); } catch {}
    const btn = document.getElementById('btn-theme');
    if (btn) btn.textContent = this.theme === 'dark' ? '☀️ Light' : '🌙 Dark';
  }

  mountShell(kernel) {
    this.kernel = kernel;
    this.setTheme(this.theme);
    const root = document.getElementById('os-shell');
    root.innerHTML = `
      <header id="os-topbar">
        <div class="os-brand"><span>🔐 OmniVault OS</span><span class="badge" id="badge-tier">DEMO</span></div>
        <div class="os-bar-group">
          <button class="os-pill" id="btn-user">👤 Locked</button>
          <button class="os-pill os-hide-mobile" id="btn-hal"><span class="dot" id="dot-hal"></span>HW: Emu</button>
          <button class="os-pill os-hide-mobile" id="btn-sync">🔄 Sync</button>
          <button class="os-pill" id="btn-doctor">🩺 Doctor</button>
          <button class="os-pill os-hide-mobile" id="btn-theme">${this.theme === 'dark' ? '☀️ Light' : '🌙 Dark'}</button>
          <button class="os-pill warn" id="btn-lock">🔒 Lock</button>
        </div>
      </header>
      <main id="os-desktop"><div class="os-launcher-grid" id="os-launcher"></div></main>
      <nav id="os-dock"></nav>
      <div id="os-toasts"></div>`;
    this.desktopEl = document.getElementById('os-desktop');
    this.dockEl = document.getElementById('os-dock');
    this.launcherEl = document.getElementById('os-launcher');

    document.getElementById('btn-theme').onclick = () => this.setTheme(this.theme === 'dark' ? 'light' : 'dark');
    document.getElementById('btn-lock').onclick = () => this.kernel.license.lockSession('manual');
    document.getElementById('btn-user').onclick = () => this.kernel.modals?.showPinModal?.();
    document.getElementById('btn-doctor').onclick = () => this.kernel.modals?.showDoctorModal?.();
    document.getElementById('btn-sync').onclick = () => this.kernel.modals?.showSyncModal?.();
    document.getElementById('btn-hal').onclick = () => this.openApp('com.omnivault.cc_emulator');

    window.addEventListener('resize', () => this._handleResize());
    window.addEventListener('os:pkg-update', () => this.renderLauncher());
    window.addEventListener('os:session-changed', () => this.refreshStatusBar());
    window.addEventListener('os:license-changed', () => this.refreshStatusBar());
    window.addEventListener('hal:mode-changed', () => this.refreshStatusBar());

    this._handleResize();
    this.renderLauncher();
    this.refreshStatusBar();
    this.kernel.pkg.bindDesktopDrop(this.desktopEl, (res, f) => {
      if (res.error) this.notify('Package Error', res.error, 'error');
      else this.notify('Installed', `${f.name} ready`, 'info');
    });
  }

  _handleResize() {
    this.setInsets({ top: 48, right: 0, bottom: this.isMobile() ? 62 : 46, left: 0 });
    this.renderDock();
  }

  refreshStatusBar() {
    const sess = this.kernel?.license?.getSession();
    const ent = this.kernel?.license?.getEntitlement();
    const hal = this.kernel?.hal?.getStatus();
    const uBtn = document.getElementById('btn-user');
    const tBadge = document.getElementById('badge-tier');
    const hBtn = document.getElementById('btn-hal');
    if (uBtn) uBtn.textContent = sess?.unlocked ? `👤 ${sess.name} (${sess.role})` : '👤 Locked';
    if (tBadge) tBadge.textContent = ent?.pro ? 'PRO' : 'DEMO';
    if (hBtn) hBtn.innerHTML = `<span class="dot ${hal?.mode === 'hardware' ? '' : 'off'}"></span>HW: ${hal?.mode === 'hardware' ? 'Live' : 'Emu'}`;
  }

  renderLauncher() {
    if (!this.launcherEl || !this.kernel?.pkg) return;
    const apps = this.kernel.pkg.listApps();
    this.launcherEl.innerHTML = apps.map((a) => `
      <button class="os-app-card" data-appid="${esc(a.id)}">
        <div class="ico">${esc(a.icon || '📦')}</div>
        <div class="title">${esc(a.name)}</div>
        <div class="sub">${esc(a.category)} · v${esc(a.version)}</div>
      </button>`).join('');
    this.launcherEl.querySelectorAll('.os-app-card').forEach((btn) => {
      btn.onclick = () => this.openApp(btn.dataset.appid);
    });
  }

  renderDock() {
    if (!this.dockEl) return;
    const procs = this.listProcesses();
    if (!procs.length) {
      this.dockEl.innerHTML = `<span style="font-size:12px;color:var(--text-muted)">Tap any module card to launch · Mobile auto-collapses to tabs</span>`;
      return;
    }
    this.dockEl.innerHTML = procs.map((w) => `
      <button class="os-dock-item ${w.pid === this.activePid && w.state !== 'minimized' ? 'active' : ''}" data-pid="${w.pid}">
        <span>${esc(w.icon)}</span><span>${esc(w.title)}</span>
      </button>`).join('');
    this.dockEl.querySelectorAll('.os-dock-item').forEach((b) => {
      b.onclick = () => {
        const pid = Number(b.dataset.pid);
        const w = this.windows.get(pid);
        if (!w) return;
        if (w.state === 'minimized') this.restore(pid);
        else this.focus(pid);
      };
    });
  }

  notify(title, text, level = 'info') {
    const host = document.getElementById('os-toasts');
    if (!host) return;
    const el = document.createElement('div');
    el.className = `os-toast ${level}`;
    el.innerHTML = `<strong>${esc(title)}</strong><div style="color:var(--text-muted);margin-top:2px">${esc(text)}</div>`;
    host.appendChild(el);
    setTimeout(() => el.remove(), 4200);
  }

  async openApp(appId, params = {}) {
    const existing = [...this.windows.values()].find((w) => w.appId === appId);
    if (existing) {
      this.focus(existing.pid);
      if (params && Object.keys(params).length) {
        existing.el.querySelector('iframe')?.contentWindow?.postMessage({ channel: 'WEBOS_EVENT', type: 'APP_PARAMS', detail: params }, '*');
      }
      return existing;
    }
    const src = await this.kernel.pkg.resolveAppSource(appId);
    if (!src) { this.notify('Launch Failed', `App not found: ${appId}`, 'error'); return null; }
    const { app, html, url } = src;

    const winEl = document.createElement('section');
    winEl.className = 'os-window';
    winEl.innerHTML = `
      <div class="os-win-bar">
        <div class="os-win-title"><span>${esc(app.icon)}</span><span class="t">${esc(app.name)}</span></div>
        <div class="os-win-btns">
          <button class="hide-mob" data-act="min" title="Minimize">—</button>
          <button class="hide-mob" data-act="max" title="Maximize">▢</button>
          <button class="close" data-act="close" title="Close">✕</button>
        </div>
      </div>
      <div class="os-win-body"><iframe sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-downloads"></iframe></div>
      <div class="os-win-resize"></div>`;
    this.desktopEl.appendChild(winEl);
    const iframe = winEl.querySelector('iframe');
    if (html) iframe.srcdoc = html;
    else if (url) iframe.src = url;

    const win = this.createWindow({
      appId: app.id, title: app.name, icon: app.icon, el: winEl,
      w: app.width, h: app.height, minW: 320, minH: 240, meta: { params }
    });
    this.attachDrag(win.pid, winEl.querySelector('.os-win-bar'));
    this.attachResize(win.pid, winEl.querySelector('.os-win-resize'));
    winEl.querySelector('[data-act="min"]').onclick = () => this.minimize(win.pid);
    winEl.querySelector('[data-act="max"]').onclick = () => this.maximize(win.pid);
    winEl.querySelector('[data-act="close"]').onclick = () => this.close(win.pid);
    this.kernel.audio?.play('tap');
    return win;
  }

  setTitleBySource(source, title) {
    const win = [...this.windows.values()].find((w) => w.el?.querySelector('iframe')?.contentWindow === source);
    if (!win) return false;
    win.title = String(title || win.title);
    const t = win.el.querySelector('.os-win-title .t');
    if (t) t.textContent = win.title;
    this.renderDock();
    return true;
  }

  closeBySource(source) {
    const win = [...this.windows.values()].find((w) => w.el?.querySelector('iframe')?.contentWindow === source);
    if (win) { this.close(win.pid); return true; }
    return false;
  }

  setInsets(insets = {}) {
    this.insets = { ...this.insets, ...insets };
    if (this.isMobile()) return;
    for (const w of this.windows.values()) {
      if (w.state === 'maximized') this._applyRect(w, this._maxRect());
      else this._applyRect(w, this._clamp(w.x, w.y, w.w, w.h, w.minW, w.minH));
    }
  }

  _vp() { return { vw: window.innerWidth || 1024, vh: window.innerHeight || 768 }; }

  _maxRect() {
    const { vw, vh } = this._vp();
    const { top, right, bottom, left } = this.insets;
    return { x: left, y: top, w: Math.max(240, vw - left - right), h: Math.max(180, vh - top - bottom) };
  }

  _clamp(x, y, w, h, minW = 240, minH = 180) {
    const { vw, vh } = this._vp();
    const { top, right, bottom, left } = this.insets;
    const cw = Math.min(Math.max(w, minW), vw - left - right);
    const ch = Math.min(Math.max(h, minH), vh - top - bottom);
    const cx = Math.min(Math.max(x, left), Math.max(left, vw - right - cw));
    const cy = Math.min(Math.max(y, top), Math.max(top, vh - bottom - ch));
    return { x: Math.round(cx), y: Math.round(cy), w: Math.round(cw), h: Math.round(ch) };
  }

  _applyRect(win, r) {
    win.x = r.x; win.y = r.y; win.w = r.w; win.h = r.h;
    if (!win.el || this.isMobile()) return;
    win.el.style.left = r.x + 'px'; win.el.style.top = r.y + 'px';
    win.el.style.width = r.w + 'px'; win.el.style.height = r.h + 'px';
  }

  createWindow(opts = {}) {
    const pid = this.nextPid++;
    const off = ((pid - 100) % 6) * 26;
    const rect = this._clamp(opts.x ?? 40 + off, opts.y ?? 64 + off, opts.w ?? 820, opts.h ?? 560, opts.minW ?? 280, opts.minH ?? 200);
    const win = {
      pid, appId: opts.appId || 'app', title: opts.title || 'App', icon: opts.icon || '📦',
      el: opts.el || null, ...rect, minW: opts.minW ?? 280, minH: opts.minH ?? 200,
      z: ++this.topZ, state: 'normal', prev: null, memKB: 4096, cpuPct: 0.4, meta: opts.meta || {}, onClose: opts.onClose || null
    };
    this.windows.set(pid, win);
    if (win.el) {
      win.el.dataset.pid = String(pid); win.el.dataset.state = win.state;
      win.el.style.position = 'absolute'; win.el.style.zIndex = String(win.z);
      this._applyRect(win, rect);
      win.el.addEventListener('pointerdown', () => this.focus(pid), true);
    }
    this.focus(pid);
    this.renderDock();
    return win;
  }

  focus(pid) {
    const win = this.windows.get(pid);
    if (!win) return null;
    if (win.state === 'minimized') { this.restore(pid); return win; }
    win.z = ++this.topZ;
    this.activePid = pid;
    for (const w of this.windows.values()) {
      if (w.el) { w.el.dataset.focused = String(w.pid === pid); if (w.pid === pid) w.el.style.zIndex = String(w.z); }
    }
    this.renderDock();
    return win;
  }

  minimize(pid) {
    const w = this.windows.get(pid);
    if (!w) return;
    if (w.state === 'normal') w.prev = { x: w.x, y: w.y, w: w.w, h: w.h };
    w.state = 'minimized';
    if (w.el) { w.el.dataset.state = 'minimized'; w.el.style.display = 'none'; }
    if (this.activePid === pid) this._focusNext(pid);
    this.renderDock();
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
  }

  restore(pid) {
    const w = this.windows.get(pid);
    if (!w) return;
    const r = w.prev || w;
    w.state = 'normal';
    if (w.el) { w.el.style.display = ''; w.el.dataset.state = 'normal'; }
    this._applyRect(w, this._clamp(r.x, r.y, r.w, r.h, w.minW, w.minH));
    this.focus(pid);
  }

  close(pid) {
    const w = this.windows.get(pid);
    if (!w) return;
    if (typeof w.onClose === 'function' && w.onClose(w) === false) return;
    this.windows.delete(pid);
    w.el?.remove();
    if (this.activePid === pid) this._focusNext(pid);
    this.renderDock();
  }

  _focusNext(excludePid) {
    const next = [...this.windows.values()].filter((w) => w.pid !== excludePid && w.state !== 'minimized').sort((a, b) => b.z - a.z)[0];
    if (next) this.focus(next.pid); else this.activePid = null;
  }

  attachDrag(pid, handleEl) {
    const w = this.windows.get(pid);
    if (!w || !handleEl) return;
    handleEl.addEventListener('pointerdown', (e) => {
      if (this.isMobile() || e.button !== 0 || e.target.closest('button') || w.state === 'maximized') return;
      e.preventDefault(); this.focus(pid);
      const sx = e.clientX, sy = e.clientY, ox = w.x, oy = w.y;
      const move = (ev) => this._applyRect(w, this._clamp(ox + ev.clientX - sx, oy + ev.clientY - sy, w.w, w.h, w.minW, w.minH));
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    });
  }

  attachResize(pid, handleEl) {
    const w = this.windows.get(pid);
    if (!w || !handleEl) return;
    handleEl.addEventListener('pointerdown', (e) => {
      if (this.isMobile() || e.button !== 0 || w.state === 'maximized') return;
      e.preventDefault(); e.stopPropagation(); this.focus(pid);
      const sx = e.clientX, sy = e.clientY, ow = w.w, oh = w.h;
      const move = (ev) => this._applyRect(w, this._clamp(w.x, w.y, ow + ev.clientX - sx, oh + ev.clientY - sy, w.minW, w.minH));
      const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    });
  }

  getFocused() { return this.windows.get(this.activePid) || null; }
  listProcesses() { return [...this.windows.values()]; }
  getStats() {
    const procs = this.listProcesses();
    return { count: procs.length, usedMemKB: this.baseMemKB + procs.length * 4096, totalRamKB: this.totalRamKB, processes: procs };
  }
}

export const wm = new WindowManager();
if (typeof window !== 'undefined') window.WebOS_WM = wm;
export default wm;
