const DESKTOP_ITEMS = [
  { id: 'explorer', name: 'My Computer', icon: '💻', arg: '/' },
  { id: 'explorer', name: 'My Documents', icon: '📁', arg: 'C:\\My Documents' },
  { id: 'explorer', name: 'Network Neighborhood', icon: '🌐', arg: '/Network_Bridge' },
  { id: 'explorer', name: 'Recycle Bin', icon: '🗑️', arg: 'C:\\RECYCLED' },
  { id: 'browser', name: 'Internet Explorer', icon: '🌍', url: './apps/browser.html' },
  { id: 'winamp', name: 'Winamp', icon: '⚡', url: './apps/winamp.html' },
  { id: 'netguard', name: 'NetGuard Security', icon: '🛡️', url: './apps/netguard.html' },
  { id: 'pkg_studio', name: 'App Store & Studio', icon: '📦', url: './apps/pkg_studio.html' },
  { id: 'ai_console', name: 'AI Assistant', icon: '🤖', url: './apps/ai_console.html' },
  { id: 'dos', name: 'MS-DOS Prompt', icon: '⬛' }
];

export async function boot(kernel) {
  const { vfs, wm, pkg, audio, compiler, desktop } = kernel;
  wm.setInsets({ top: 0, right: 0, bottom: 28, left: 0 });
  audio?.init(vfs);

  desktop.innerHTML = `
    <div class="w9x-desktop" id="w9x-root">
      <div class="w9x-icons" id="w9x-icons"></div>
      <div class="w9x-startmenu w9x-outset" id="w9x-start">
        <div class="w9x-banner">Windows<span style="font-weight:normal">98</span></div>
        <div class="w9x-menulist" id="w9x-start-items"></div>
      </div>
      <div class="w9x-ctx w9x-outset" id="w9x-ctx"></div>
      <div class="w9x-taskbar">
        <button class="w9x-btn w9x-startbtn" id="w9x-startbtn"><span>🪟</span><span>Start</span></button>
        <div class="w9x-qlaunch">
          <button class="w9x-qbtn" title="Internet Explorer" data-launch="browser">🌍</button>
          <button class="w9x-qbtn" title="Windows Explorer" data-launch="explorer">📁</button>
          <button class="w9x-qbtn" title="Winamp" data-launch="winamp">⚡</button>
          <button class="w9x-qbtn" title="NetGuard" data-launch="netguard">🛡️</button>
        </div>
        <div class="w9x-tasks" id="w9x-tasks"></div>
        <div class="w9x-tray">
          <span id="w9x-vol" title="Toggle Sound" style="cursor:pointer">🔊</span>
          <span id="w9x-clock">12:00 PM</span>
        </div>
      </div>
    </div>`;

  const root = desktop.querySelector('#w9x-root');
  const iconsEl = desktop.querySelector('#w9x-icons');
  const startMenu = desktop.querySelector('#w9x-start');
  const startBtn = desktop.querySelector('#w9x-startbtn');
  const startItems = desktop.querySelector('#w9x-start-items');
  const tasksEl = desktop.querySelector('#w9x-tasks');
  const ctxEl = desktop.querySelector('#w9x-ctx');

  const shell = { kernel, root, createWindow, openApp, refreshStartMenu, renderIcons };

  function createWindow(opts = {}) {
    const el = document.createElement('div');
    el.className = 'w9x-win w9x-outset';
    const menuHtml = (opts.menus || []).map((m) => `
      <div class="w9x-mbar-item">${m.label}
        <div class="w9x-mbar-drop w9x-outset">${(m.items || []).map((i) => `<div class="w9x-mitem" data-mid="${i.id}">${i.label}</div>`).join('')}</div>
      </div>`).join('');
    el.innerHTML = `
      <div class="w9x-titlebar">
        <div class="w9x-title-left"><span>${opts.icon || '📄'}</span><span class="w9x-title">${opts.title || 'Window'}</span></div>
        <div class="w9x-winctrls">
          <button class="w9x-btn w9x-ctrl" data-act="min">_</button>
          <button class="w9x-btn w9x-ctrl" data-act="max">□</button>
          <button class="w9x-btn w9x-ctrl" data-act="close">✕</button>
        </div>
      </div>
      ${menuHtml ? `<div class="w9x-menubar">${menuHtml}</div>` : ''}
      <div class="w9x-body"></div>
      <div class="w9x-resize"></div>`;
    root.appendChild(el);
    const body = el.querySelector('.w9x-body');
    if (opts.contentEl) body.appendChild(opts.contentEl);

    const win = wm.createWindow({ ...opts, el });
    wm.attachDrag(win.pid, el.querySelector('.w9x-titlebar'));
    wm.attachResize(win.pid, el.querySelector('.w9x-resize'));

    el.querySelector('[data-act="min"]').onclick = () => wm.minimize(win.pid);
    el.querySelector('[data-act="max"]').onclick = () => wm.maximize(win.pid);
    el.querySelector('[data-act="close"]').onclick = () => wm.close(win.pid);
    el.querySelector('.w9x-titlebar').ondblclick = (e) => { if (!e.target.closest('button')) wm.maximize(win.pid); };
    el.querySelectorAll('.w9x-mbar-drop .w9x-mitem').forEach((item) => {
      item.onclick = () => opts.onMenu?.(item.dataset.mid, win);
    });
    return { win, body, el };
  }

  async function openApp(id, arg) {
    startMenu.classList.remove('open');
    startBtn.classList.remove('active');
    if (['explorer', 'dos', 'notepad', 'control'].includes(id)) {
      const mod = await import('./win9x_explorer.js').catch(() => null);
      if (mod?.openNative) return mod.openNative(shell, id, arg);
      return alert(`Win9x module ./win9x_explorer.js not yet loaded for "${id}".`);
    }
    const resolved = pkg ? await pkg.resolveAppSource(id) : null;
    const fallback = DESKTOP_ITEMS.find((x) => x.id === id);
    const app = resolved?.app || fallback;
    if (!app) return;
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-downloads');
    if (resolved?.html) frame.srcdoc = resolved.html;
    else frame.src = resolved?.url || app.url || `./apps/${id}.html`;
    createWindow({
      appId: id, title: app.name, icon: app.icon, w: app.width || 680, h: app.height || 460, contentEl: frame,
      menus: [{ label: 'File', items: [{ id: 'close', label: 'Exit' }] }, { label: 'Help', items: [{ id: 'about', label: 'About' }] }],
      onMenu: (mid, w) => { if (mid === 'close') wm.close(w.pid); else alert(`${app.name}\nWebOS Win9x Application`); }
    });
  }

  function renderIcons() {
    iconsEl.innerHTML = '';
    for (const item of DESKTOP_ITEMS) {
      const d = document.createElement('div');
      d.className = 'w9x-icon';
      d.innerHTML = `<span class="ico">${item.icon}</span><span class="lbl">${item.name}</span>`;
      d.onclick = (e) => {
        e.stopPropagation();
        iconsEl.querySelectorAll('.w9x-icon').forEach((n) => n.classList.remove('selected'));
        d.classList.add('selected');
      };
      d.ondblclick = () => openApp(item.id, item.arg);
      iconsEl.appendChild(d);
    }
  }

  function refreshStartMenu() {
    const installed = (pkg?.listApps() || []).filter((a) => !DESKTOP_ITEMS.some((d) => d.id === a.id));
    const progItems = [
      { id: 'explorer', name: 'Windows Explorer', icon: '📁', arg: 'C:\\' },
      { id: 'dos', name: 'MS-DOS Prompt', icon: '⬛' },
      { id: 'notepad', name: 'Notepad', icon: '📝' },
      ...DESKTOP_ITEMS.filter((d) => ['browser', 'winamp', 'netguard', 'pkg_studio', 'ai_console'].includes(d.id)),
      ...installed
    ];
    startItems.innerHTML = `
      <div class="w9x-mitem"><span>📂 Programs</span><span>▶</span>
        <div class="w9x-submenu w9x-outset">${progItems.map((p) => `<div class="w9x-mitem" data-id="${p.id}" data-arg="${p.arg || ''}"><span>${p.icon} ${p.name}</span></div>`).join('')}</div>
      </div>
      <div class="w9x-mitem" data-id="explorer" data-arg="C:\\My Documents"><span>📄 Documents</span></div>
      <div class="w9x-mitem" data-id="control"><span>⚙️ Settings / Control Panel</span></div>
      <div class="w9x-mitem" data-act="export"><span>💾 Export Portable WebOS</span></div>
      <div class="w9x-sep"></div>
      <div class="w9x-mitem" data-act="shutdown"><span>🔌 Shut Down (BIOS)...</span></div>`;
    startItems.querySelectorAll('[data-id]').forEach((el) => {
      el.onclick = (e) => { e.stopPropagation(); openApp(el.dataset.id, el.dataset.arg || undefined); };
    });
    startItems.querySelector('[data-act="export"]').onclick = () => {
      startMenu.classList.remove('open');
      compiler?.exportSnapshot ? compiler.exportSnapshot(kernel) : alert('Portable Compiler not loaded.');
    };
    startItems.querySelector('[data-act="shutdown"]').onclick = () => { location.href = 'boot.html?bios=1'; };
  }

  function renderTasks() {
    tasksEl.innerHTML = '';
    for (const w of wm.listProcesses()) {
      const b = document.createElement('button');
      b.className = `w9x-btn w9x-taskbtn ${w.pid === wm.activePid ? 'active' : ''}`;
      b.innerHTML = `<span>${w.icon}</span><span style="overflow:hidden;text-overflow:ellipsis">${w.title}</span>`;
      b.onclick = () => (w.pid === wm.activePid && w.state !== 'minimized' ? wm.minimize(w.pid) : wm.focus(w.pid));
      tasksEl.appendChild(b);
    }
  }

  root.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    ctxEl.innerHTML = `
      <div class="w9x-mitem" data-c="newtxt">New Text Document</div>
      <div class="w9x-mitem" data-c="bridge">Open /Network_Bridge/</div>
      <div class="w9x-sep"></div>
      <div class="w9x-mitem" data-c="refresh">Refresh</div>
      <div class="w9x-mitem" data-c="props">Properties</div>`;
    ctxEl.style.left = Math.min(e.clientX, innerWidth - 170) + 'px';
    ctxEl.style.top = Math.min(e.clientY, innerHeight - 130) + 'px';
    ctxEl.classList.add('open');
    ctxEl.querySelector('[data-c="newtxt"]').onclick = async () => {
      await vfs.write(`C:\\My Documents\\Note_${Date.now().toString().slice(-4)}.txt`, 'New Win9x Document\n');
      openApp('explorer', 'C:\\My Documents');
    };
    ctxEl.querySelector('[data-c="bridge"]').onclick = () => openApp('explorer', '/Network_Bridge');
    ctxEl.querySelector('[data-c="refresh"]').onclick = renderIcons;
    ctxEl.querySelector('[data-c="props"]').onclick = () => openApp('control');
  });

  startBtn.onclick = (e) => {
    e.stopPropagation();
    const open = startMenu.classList.toggle('open');
    startBtn.classList.toggle('active', open);
    ctxEl.classList.remove('open');
  };
  root.onclick = () => {
    startMenu.classList.remove('open');
    startBtn.classList.remove('active');
    ctxEl.classList.remove('open');
    iconsEl.querySelectorAll('.w9x-icon').forEach((n) => n.classList.remove('selected'));
  };
  desktop.querySelectorAll('[data-launch]').forEach((b) => { b.onclick = () => openApp(b.dataset.launch); });
  desktop.querySelector('#w9x-vol').onclick = (e) => {
    const muted = !audio?.muted;
    audio?.setMuted(muted);
    e.target.textContent = muted ? '🔇' : '🔊';
  };
  window.addEventListener('blur', () => {
    const f = document.activeElement;
    if (f?.tagName === 'IFRAME') {
      const w = wm.listProcesses().find((p) => p.el?.contains(f));
      if (w) wm.focus(w.pid);
    }
  });
  window.addEventListener('os:process-update', renderTasks);
  window.addEventListener('os:focus-change', renderTasks);
  window.addEventListener('os:pkg-update', refreshStartMenu);
  pkg?.bindDesktopDrop(root, (res) => { if (!res.error) refreshStartMenu(); });

  const updateClock = () => {
    desktop.querySelector('#w9x-clock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };
  updateClock();
  setInterval(updateClock, 15000);
  renderIcons();
  refreshStartMenu();
  audio?.play('win9x:startup');
}
