const ITEMS = [
  { id: 'explorer', name: 'My Computer', icon: '💻', arg: 'C:\\' },
  { id: 'explorer', name: 'My Documents', icon: '📁', arg: 'C:\\My Documents' },
  { id: 'explorer', name: 'Network Bridge', icon: '🌐', arg: '/Network_Bridge' },
  { id: 'browser', name: 'Internet Explorer', icon: '🌍', url: './apps/browser.html' },
  { id: 'winamp', name: 'Winamp', icon: '⚡', url: './apps/winamp.html' },
  { id: 'netguard', name: 'NetGuard', icon: '🛡️', url: './apps/netguard.html' },
  { id: 'pkg_studio', name: 'App Studio', icon: '📦', url: './apps/pkg_studio.html' },
  { id: 'ai_console', name: 'AI Assistant', icon: '🤖', url: './apps/ai_console.html' }
];

export async function boot(kernel) {
  const { vfs, wm, pkg, audio, compiler, desktop } = kernel;
  wm.setInsets({ top: 0, right: 0, bottom: 30, left: 0 });
  audio?.init(vfs);

  desktop.innerHTML = `
    <div class="xp-desktop" id="xp-root">
      <div class="xp-icons" id="xp-icons"></div>
      <div class="xp-start" id="xp-start">
        <div class="xp-shdr"><span>👤</span><span>WebOS User (Luna)</span></div>
        <div class="xp-scols">
          <div class="xp-scol-l" id="xp-sl"></div>
          <div class="xp-scol-r" id="xp-sr">
            <div class="xp-sitem" data-id="explorer" data-arg="C:\\My Documents">📁 My Documents</div>
            <div class="xp-sitem" data-id="explorer" data-arg="C:\\">💻 My Computer</div>
            <div class="xp-sitem" data-id="explorer" data-arg="/Network_Bridge">🌐 Network Bridge</div>
            <div class="xp-sitem" data-theme="blue">🎨 Theme: Luna Blue</div>
            <div class="xp-sitem" data-theme="olive">🎨 Theme: Olive Green</div>
            <div class="xp-sitem" data-theme="silver">🎨 Theme: Silver</div>
            <div class="xp-sitem" data-act="export">💾 Export Portable HTML</div>
          </div>
        </div>
        <div class="xp-sftr">
          <button id="xp-bios" style="padding:3px 10px;cursor:pointer">🔌 Turn Off / BIOS</button>
        </div>
      </div>
      <div class="xp-taskbar">
        <button class="xp-startbtn" id="xp-sbtn">🪟 start</button>
        <div class="xp-tasks" id="xp-tasks"></div>
        <div class="xp-tray"><span id="xp-clk">12:00 PM</span></div>
      </div>
    </div>`;

  const root = desktop.querySelector('#xp-root');
  const startEl = desktop.querySelector('#xp-start');
  const shell = { kernel, root, createWindow, openApp };

  function createWindow(opts = {}) {
    const el = document.createElement('div');
    el.className = 'xp-win';
    el.innerHTML = `
      <div class="xp-titlebar">
        <span>${opts.icon || '📄'} <span class="w9x-title">${opts.title || 'Window'}</span></span>
        <div class="xp-ctrls">
          <button class="xp-cbtn" data-act="min">_</button>
          <button class="xp-cbtn" data-act="max">□</button>
          <button class="xp-cbtn" data-act="close">✕</button>
        </div>
      </div>
      <div class="xp-body"></div><div class="xp-resize"></div>`;
    root.appendChild(el);
    if (opts.contentEl) el.querySelector('.xp-body').appendChild(opts.contentEl);
    const win = wm.createWindow({ ...opts, el });
    wm.attachDrag(win.pid, el.querySelector('.xp-titlebar'));
    wm.attachResize(win.pid, el.querySelector('.xp-resize'));
    el.querySelector('[data-act="min"]').onclick = () => wm.minimize(win.pid);
    el.querySelector('[data-act="max"]').onclick = () => wm.maximize(win.pid);
    el.querySelector('[data-act="close"]').onclick = () => wm.close(win.pid);
    return { win, el };
  }

  async function openApp(id, arg) {
    startEl.classList.remove('open');
    if (['explorer', 'dos', 'notepad', 'control'].includes(id)) {
      const mod = await import('../../win9x/win9x_explorer.js').catch(() => null);
      if (mod?.openNative) return mod.openNative(shell, id, arg);
    }
    const res = pkg ? await pkg.resolveAppSource(id) : null;
    const app = res?.app || ITEMS.find((i) => i.id === id);
    if (!app) return;
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-downloads');
    if (res?.html) f.srcdoc = res.html;
    else f.src = res?.url || app.url || `./apps/${id}.html`;
    createWindow({ appId: id, title: app.name, icon: app.icon, w: app.width || 680, h: app.height || 460, contentEl: f });
  }

  function renderStartLeft() {
    const apps = [...ITEMS.filter((i) => i.url), ...(pkg?.listApps() || []).filter((a) => !ITEMS.some((i) => i.id === a.id))];
    desktop.querySelector('#xp-sl').innerHTML = apps.map((a) => `<div class="xp-sitem" data-id="${a.id}">${a.icon} ${a.name}</div>`).join('') +
      `<div class="xp-sitem" data-id="dos">⬛ Command Prompt</div>`;
    desktop.querySelectorAll('#xp-start [data-id]').forEach((n) => {
      n.onclick = () => openApp(n.dataset.id, n.dataset.arg);
    });
  }

  const iconsEl = desktop.querySelector('#xp-icons');
  ITEMS.forEach((it) => {
    const d = document.createElement('div');
    d.className = 'xp-icon';
    d.innerHTML = `<span class="ico">${it.icon}</span><span class="lbl">${it.name}</span>`;
    d.onclick = (e) => { e.stopPropagation(); iconsEl.querySelectorAll('.xp-icon').forEach((x) => x.classList.remove('sel')); d.classList.add('sel'); };
    d.ondblclick = () => openApp(it.id, it.arg);
    iconsEl.appendChild(d);
  });

  desktop.querySelectorAll('[data-theme]').forEach((b) => {
    b.onclick = () => {
      document.body.classList.remove('xp-olive', 'xp-silver');
      if (b.dataset.theme !== 'blue') document.body.classList.add('xp-' + b.dataset.theme);
    };
  });
  desktop.querySelector('[data-act="export"]').onclick = () => compiler?.exportSnapshot(kernel);
  desktop.querySelector('#xp-bios').onclick = () => { location.href = 'boot.html?bios=1'; };
  desktop.querySelector('#xp-sbtn').onclick = (e) => { e.stopPropagation(); startEl.classList.toggle('open'); };
  root.onclick = () => { startEl.classList.remove('open'); iconsEl.querySelectorAll('.xp-icon').forEach((x) => x.classList.remove('sel')); };

  const renderTasks = () => {
    const tEl = desktop.querySelector('#xp-tasks');
    tEl.innerHTML = '';
    wm.listProcesses().forEach((w) => {
      const b = document.createElement('button');
      b.className = `xp-tbtn ${w.pid === wm.activePid ? 'act' : ''}`;
      b.textContent = `${w.icon} ${w.title}`;
      b.onclick = () => (w.pid === wm.activePid && w.state !== 'minimized' ? wm.minimize(w.pid) : wm.focus(w.pid));
      tEl.appendChild(b);
    });
  };
  window.addEventListener('os:process-update', renderTasks);
  window.addEventListener('os:focus-change', renderTasks);
  window.addEventListener('os:pkg-update', renderStartLeft);
  pkg?.bindDesktopDrop(root, () => renderStartLeft());
  const clk = () => { desktop.querySelector('#xp-clk').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
  clk(); setInterval(clk, 15000);
  renderStartLeft();
  audio?.play('win9x:startup');
}
