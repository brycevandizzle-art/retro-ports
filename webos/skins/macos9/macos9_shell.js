const DESKTOP_ITEMS = [
  { id: 'finder', name: 'Macintosh HD', icon: '🖥️', arg: 'Macintosh HD:' },
  { id: 'finder', name: 'Documents', icon: '📁', arg: 'Macintosh HD:Documents:' },
  { id: 'finder', name: 'Network Bridge', icon: '🌐', arg: '/Network_Bridge' },
  { id: 'browser', name: 'Netscape 4', icon: '🧭', url: './apps/browser.html?skin=macos9' },
  { id: 'winamp', name: 'Winamp', icon: '⚡', url: './apps/winamp.html' },
  { id: 'netguard', name: 'NetGuard', icon: '🛡️', url: './apps/netguard.html' },
  { id: 'pkg_studio', name: 'App Studio', icon: '📦', url: './apps/pkg_studio.html' },
  { id: 'ai_console', name: 'Sherlock AI', icon: '🔍', url: './apps/ai_console.html' },
  { id: 'finder', name: 'Trash', icon: '🗑️', arg: 'Trash', cls: 'mac-trash' }
];

export async function boot(kernel) {
  const { vfs, wm, pkg, audio, compiler, desktop } = kernel;
  wm.setInsets({ top: 22, right: 0, bottom: 0, left: 0 });
  audio?.init(vfs);

  desktop.innerHTML = `
    <div class="mac-desktop" id="mac-root">
      <header class="mac-menubar" id="mac-menubar">
        <div class="mac-mleft" id="mac-mleft"></div>
        <div class="mac-mright" id="mac-mright"></div>
      </header>
      <div class="mac-icons" id="mac-icons"></div>
    </div>`;

  const root = desktop.querySelector('#mac-root');
  const mLeft = desktop.querySelector('#mac-mleft');
  const mRight = desktop.querySelector('#mac-mright');
  const iconsEl = desktop.querySelector('#mac-icons');
  const shell = { kernel, root, createWindow, openApp, renderMenuBar, renderIcons };

  const finderMenus = [
    { label: 'File', items: [
      { id: 'new_folder', label: 'New Folder' },
      { id: 'open_hd', label: 'Open Macintosh HD' },
      { id: 'close_win', label: 'Close Window' }
    ]},
    { label: 'Edit', items: [{ id: 'select_all', label: 'Select All' }] },
    { label: 'View', items: [{ id: 'view_icons', label: 'as Icons' }, { id: 'view_list', label: 'as List' }] },
    { label: 'Special', items: [
      { id: 'empty_trash', label: 'Empty Trash' },
      { id: 'bios', label: 'Shut Down (BIOS)...' }
    ]},
    { label: 'Help', items: [{ id: 'about', label: 'Mac OS 9 Help' }] }
  ];

  function createWindow(opts = {}) {
    const el = document.createElement('div');
    el.className = 'mac-win';
    el.innerHTML = `
      <div class="mac-titlebar">
        <button class="mac-box" data-act="close" title="Close"></button>
        <div class="mac-stripes"><span class="mac-title">${opts.title || 'Untitled'}</span></div>
        <button class="mac-box" data-act="zoom" title="Zoom"></button>
        <button class="mac-box" data-act="shade" title="WindowShade"></button>
      </div>
      <div class="mac-body"></div>
      <div class="mac-resize"></div>`;
    root.appendChild(el);
    const body = el.querySelector('.mac-body');
    if (opts.contentEl) body.appendChild(opts.contentEl);

    const win = wm.createWindow({ ...opts, el, meta: { ...(opts.meta || {}), onMenu: opts.onMenu } });
    wm.attachDrag(win.pid, el.querySelector('.mac-titlebar'));
    wm.attachResize(win.pid, el.querySelector('.mac-resize'));

    el.querySelector('[data-act="close"]').onclick = () => { audio?.play('macos9:click'); wm.close(win.pid); };
    el.querySelector('[data-act="zoom"]').onclick = () => { audio?.play('macos9:click'); wm.maximize(win.pid); };
    el.querySelector('[data-act="shade"]').onclick = () => { audio?.play('macos9:shade'); wm.shade(win.pid); };
    el.querySelector('.mac-titlebar').ondblclick = (e) => {
      if (!e.target.closest('button')) { audio?.play('macos9:shade'); wm.shade(win.pid); }
    };
    return { win, body, el };
  }

  async function openApp(id, arg) {
    if (['finder', 'control', 'simpletext'].includes(id)) {
      const mod = await import('./macos9_finder.js').catch(() => null);
      if (mod?.openNative) return mod.openNative(shell, id, arg);
      return alert(`Mac OS 9 module ./macos9_finder.js not yet loaded for "${id}".`);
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
      menus: [
        { label: 'File', items: [{ id: 'close', label: 'Close Window' }, { id: 'quit', label: 'Quit (Cmd+Q)' }] },
        { label: 'Edit', items: [{ id: 'copy', label: 'Copy' }] },
        { label: 'Help', items: [{ id: 'about', label: `About ${app.name}` }] }
      ],
      onMenu: (mid, w) => { if (mid === 'close' || mid === 'quit') wm.close(w.pid); else alert(`${app.name}\nMac OS 9 Platinum Edition`); }
    });
  }

  async function handleFinderMenu(mid) {
    const active = wm.getFocused();
    if (mid === 'close_win' && active) return wm.close(active.pid);
    if (mid === 'open_hd') return openApp('finder', 'Macintosh HD:');
    if (mid === 'new_folder') {
      await vfs.mkdir(`Macintosh HD:Documents:Untitled Folder ${Date.now().toString().slice(-3)}`);
      return openApp('finder', 'Macintosh HD:Documents:');
    }
    if (mid === 'empty_trash') {
      const items = await vfs.list('/Trash');
      for (const it of items) await vfs.rm(it.id);
      audio?.play('macos9:trash');
      return;
    }
    if (mid === 'bios') location.href = 'boot.html?bios=1';
    if (mid === 'about') alert('Mac OS 9.2 Platinum\nWebOS Modular HAL');
  }

  function renderMenuBar() {
    const active = wm.getFocused();
    const installed = (pkg?.listApps() || []).filter((a) => !DESKTOP_ITEMS.some((d) => d.id === a.id));
    const appMenus = active?.menus?.length ? active.menus : finderMenus;
    const appleItems = [
      { id: 'about_mac', label: 'About This Computer...' },
      { sep: true },
      { id: 'ctrl_appear', label: 'Control Panels: Appearance' },
      { id: 'ctrl_mem', label: 'Control Panels: Memory' },
      { id: 'simpletext', label: 'SimpleText' },
      { id: 'ai_console', label: 'Sherlock 2 / AI Search' },
      ...installed.map((a) => ({ id: `app:${a.id}`, label: `${a.icon} ${a.name}` })),
      { sep: true },
      { id: 'export', label: 'Export Portable WebOS...' },
      { id: 'shutdown', label: 'Shut Down (BIOS)...' }
    ];

    const mkDrop = (items, cls = '') => `<div class="mac-mdrop ${cls}">${items.map((i) => i.sep
      ? '<div class="mac-dsep"></div>'
      : `<div class="mac-ditem" data-mid="${i.id}"><span>${i.label}</span></div>`).join('')}</div>`;

    mLeft.innerHTML = `<div class="mac-mitem" data-top="apple"><span></span>${mkDrop(appleItems)}</div>` +
      appMenus.map((m) => `<div class="mac-mitem" data-top="app"><span>${m.label}</span>${mkDrop(m.items || [])}</div>`).join('');

    const procs = wm.listProcesses();
    const swItems = [{ id: 'sw:finder', label: '😀 Finder' }, ...procs.map((p) => ({ id: `sw:${p.pid}`, label: `${p.icon} ${p.title}` }))];
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    mRight.innerHTML = `<div class="mac-mitem" style="font-weight:normal">${timeStr}</div>
      <div class="mac-mitem" data-top="switcher"><span>${active ? `${active.icon} ${active.title}` : '😀 Finder'}</span>${mkDrop(swItems, 'right')}</div>`;

    desktop.querySelectorAll('.mac-mitem[data-top]').forEach((el) => {
      el.onclick = (e) => {
        e.stopPropagation();
        if (e.target.closest('.mac-ditem')) return;
        const was = el.classList.contains('open');
        desktop.querySelectorAll('.mac-mitem.open').forEach((n) => n.classList.remove('open'));
        if (!was) { el.classList.add('open'); audio?.play('macos9:click'); }
      };
    });

    desktop.querySelectorAll('.mac-ditem').forEach((d) => {
      d.onclick = (e) => {
        e.stopPropagation();
        desktop.querySelectorAll('.mac-mitem.open').forEach((n) => n.classList.remove('open'));
        const id = d.dataset.mid;
        if (id === 'about_mac' || id === 'ctrl_mem') return openApp('control', 'memory');
        if (id === 'ctrl_appear') return openApp('control', 'appearance');
        if (id === 'simpletext') return openApp('simpletext');
        if (id === 'ai_console') return openApp('ai_console');
        if (id === 'export') return compiler?.exportSnapshot ? compiler.exportSnapshot(kernel) : alert('Compiler not loaded.');
        if (id === 'shutdown') return (location.href = 'boot.html?bios=1');
        if (id.startsWith('app:')) return openApp(id.slice(4));
        if (id === 'sw:finder') { wm.activePid = null; wm.listProcesses().forEach((p) => p.el && (p.el.dataset.focused = 'false')); return renderMenuBar(); }
        if (id.startsWith('sw:')) return wm.focus(Number(id.slice(3)));
        if (active?.meta?.onMenu) active.meta.onMenu(id, active);
        else handleFinderMenu(id);
      };
    });
  }

  function renderIcons() {
    iconsEl.innerHTML = '';
    for (const item of DESKTOP_ITEMS) {
      const d = document.createElement('div');
      d.className = `mac-icon ${item.cls || ''}`;
      d.innerHTML = `<span class="ico">${item.icon}</span><span class="lbl">${item.name}</span>`;
      d.onclick = (e) => {
        e.stopPropagation();
        iconsEl.querySelectorAll('.mac-icon').forEach((n) => n.classList.remove('selected'));
        d.classList.add('selected');
        audio?.play('macos9:click');
      };
      d.ondblclick = () => openApp(item.id, item.arg);
      iconsEl.appendChild(d);
    }
  }

  root.onclick = () => {
    desktop.querySelectorAll('.mac-mitem.open').forEach((n) => n.classList.remove('open'));
    iconsEl.querySelectorAll('.mac-icon').forEach((n) => n.classList.remove('selected'));
  };
  window.addEventListener('blur', () => {
    const f = document.activeElement;
    if (f?.tagName === 'IFRAME') {
      const w = wm.listProcesses().find((p) => p.el?.contains(f));
      if (w) wm.focus(w.pid);
    }
  });
  window.addEventListener('os:focus-change', renderMenuBar);
  window.addEventListener('os:process-update', renderMenuBar);
  window.addEventListener('os:pkg-update', renderMenuBar);
  pkg?.bindDesktopDrop(root, (res) => { if (!res.error) renderMenuBar(); });
  setInterval(renderMenuBar, 20000);
  renderIcons();
  renderMenuBar();
  audio?.play('macos9:boot');
}
