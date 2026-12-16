const APPS = [
  { id: 'files', name: 'Files', icon: '📁', arg: '/home/user' },
  { id: 'term', name: 'Terminal', icon: '🐧' },
  { id: 'browser', name: 'Firefox / Web', icon: '🦊', url: './apps/browser.html' },
  { id: 'winamp', name: 'Winamp', icon: '⚡', url: './apps/winamp.html' },
  { id: 'netguard', name: 'NetGuard', icon: '🛡️', url: './apps/netguard.html' },
  { id: 'pkg_studio', name: 'App Studio', icon: '📦', url: './apps/pkg_studio.html' },
  { id: 'ai_console', name: 'AI Console', icon: '🤖', url: './apps/ai_console.html' }
];

export async function boot(kernel) {
  const { vfs, wm, pkg, audio, net, compiler, desktop } = kernel;
  wm.setInsets({ top: 26, right: 0, bottom: 0, left: 56 });
  audio?.init(vfs);

  desktop.innerHTML = `
    <div class="ub-desktop" id="ub-root">
      <header class="ub-panel">
        <div style="display:flex;gap:8px;align-items:center">
          <button class="ub-pbtn" id="ub-act">Activities</button>
          <span id="ub-active" style="opacity:0.8">Ubuntu GNOME</span>
        </div>
        <div id="ub-clk" style="font-weight:600">12:00</div>
        <div style="display:flex;gap:8px;align-items:center">
          <span id="ub-sys" style="font-size:11px;opacity:0.85">MEM --</span>
          <button class="ub-pbtn" id="ub-exp" title="Export Portable HTML">💾</button>
          <button class="ub-pbtn" id="ub-bios">⏻ BIOS</button>
        </div>
      </header>
      <aside class="ub-dock" id="ub-dock"></aside>
      <div class="ub-drawer" id="ub-drawer">
        <h3 style="color:#fff">Show Applications (Ubuntu Desktop)</h3>
        <div class="ub-grid" id="ub-grid"></div>
      </div>
    </div>`;

  const root = desktop.querySelector('#ub-root');
  const dockEl = desktop.querySelector('#ub-dock');
  const drawerEl = desktop.querySelector('#ub-drawer');

  function createWindow(opts = {}) {
    const el = document.createElement('div');
    el.className = 'ub-win';
    el.innerHTML = `
      <div class="ub-titlebar">
        <span>${opts.icon || '📄'} ${opts.title || 'Window'}</span>
        <div class="ub-ctrls">
          <button class="ub-cbtn" data-act="min">–</button>
          <button class="ub-cbtn" data-act="max">□</button>
          <button class="ub-cbtn" data-act="close">×</button>
        </div>
      </div>
      <div class="ub-body"></div><div class="ub-resize"></div>`;
    root.appendChild(el);
    if (opts.contentEl) el.querySelector('.ub-body').appendChild(opts.contentEl);
    const win = wm.createWindow({ ...opts, el });
    wm.attachDrag(win.pid, el.querySelector('.ub-titlebar'));
    wm.attachResize(win.pid, el.querySelector('.ub-resize'));
    el.querySelector('[data-act="min"]').onclick = () => wm.minimize(win.pid);
    el.querySelector('[data-act="max"]').onclick = () => wm.maximize(win.pid);
    el.querySelector('[data-act="close"]').onclick = () => wm.close(win.pid);
    return { win, el };
  }

  function openFiles(start = '/home/user') {
    let cwd = vfs.normalize(start);
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;height:100%;background:#fafafa;color:#222';
    wrap.innerHTML = `
      <div style="padding:6px;background:#e8e8e8;border-bottom:1px solid #ccc;display:flex;gap:5px">
        <button data-b="up">⬆ Up</button><button data-b="home">🏠 /home/user</button><button data-b="br">🌐 Bridge</button>
        <input data-p style="flex:1;padding:2px 6px" /><button data-b="nf">+Folder</button>
      </div>
      <div data-l style="flex:1;overflow:auto;padding:8px;display:flex;flex-wrap:wrap;align-content:flex-start;gap:10px"></div>`;
    const pIn = wrap.querySelector('[data-p]'), lEl = wrap.querySelector('[data-l]');
    createWindow({ appId: 'files', title: 'Files (GNOME)', icon: '📁', w: 540, h: 360, contentEl: wrap });
    async function render() {
      pIn.value = cwd;
      const items = await vfs.list(cwd);
      lEl.innerHTML = items.map((n, i) => `<div data-i="${i}" style="width:82px;text-align:center;padding:5px;cursor:pointer">
        <div style="font-size:26px">${n.mime === 'inode/directory' ? '📁' : '📄'}</div><div style="word-break:break-word">${n.name}</div></div>`).join('');
      lEl.querySelectorAll('[data-i]').forEach((d) => {
        d.ondblclick = async () => {
          const n = items[d.dataset.i];
          if (n.mime === 'inode/directory') { cwd = n.id; render(); }
          else alert(`${n.id}\n\n${(n.content || '').slice(0, 800)}`);
        };
      });
    }
    wrap.querySelector('[data-b="up"]').onclick = () => { cwd = cwd.slice(0, cwd.lastIndexOf('/')) || '/'; render(); };
    wrap.querySelector('[data-b="home"]').onclick = () => { cwd = '/home/user'; render(); };
    wrap.querySelector('[data-b="br"]').onclick = () => { cwd = '/Network_Bridge'; render(); };
    wrap.querySelector('[data-b="nf"]').onclick = async () => { const n = prompt('Folder name:'); if (n) { await vfs.mkdir(`${cwd}/${n}`); render(); } };
    pIn.onkeydown = (e) => { if (e.key === 'Enter') { cwd = vfs.normalize(pIn.value); render(); } };
    render();
  }

  function openTerm() {
    let cwd = '/home/user';
    const el = document.createElement('div');
    el.style.cssText = 'background:#300a24;color:#f5f5f5;font:12px/1.4 "Ubuntu Mono",monospace;height:100%;display:flex;flex-direction:column;padding:8px';
    el.innerHTML = `<div data-o style="flex:1;overflow:auto;white-space:pre-wrap">Ubuntu 24.04 LTS (WebOS HAL) — type 'help'\n\n</div>
      <div style="display:flex;gap:5px"><span data-pr style="color:#8ae234">user@webos:~$</span><input data-i style="flex:1;background:transparent;border:0;outline:0;color:#fff;font:inherit" autofocus /></div>`;
    const out = el.querySelector('[data-o]'), pr = el.querySelector('[data-pr]'), inp = el.querySelector('[data-i]');
    const { win } = createWindow({ appId: 'term', title: 'GNOME Terminal', icon: '🐧', w: 560, h: 350, contentEl: el });
    const log = (t) => { out.textContent += t + '\n'; out.scrollTop = out.scrollHeight; };
    inp.onkeydown = async (e) => {
      if (e.key !== 'Enter') return;
      const line = inp.value.trim(); inp.value = '';
      log(`${pr.textContent} ${line}`);
      const [cmd, ...rest] = line.split(/\s+/); const arg = rest.join(' ');
      if (!cmd) return;
      if (cmd === 'help') log('Commands: ls, cd, pwd, cat, mkdir, rm, uname, ping, ai, clear, exit');
      else if (cmd === 'clear') out.textContent = '';
      else if (cmd === 'pwd') log(cwd);
      else if (cmd === 'uname') log('Linux webos-hal 6.8.0-generic x86_64 GNU/Linux');
      else if (cmd === 'exit') wm.close(win.pid);
      else if (cmd === 'ls') log((await vfs.list(cwd)).map((i) => (i.mime === 'inode/directory' ? i.name + '/' : i.name)).join('  '));
      else if (cmd === 'cd') {
        const t = arg === '..' ? (cwd.slice(0, cwd.lastIndexOf('/')) || '/') : vfs.normalize(arg.startsWith('/') ? arg : `${cwd}/${arg}`);
        if ((await vfs.stat(t))?.mime === 'inode/directory') { cwd = t; pr.textContent = `user@webos:${cwd}$`; } else log('cd: no such directory');
      } else if (cmd === 'cat') log((await vfs.read(arg.startsWith('/') ? arg : `${cwd}/${arg}`))?.content || 'cat: not found');
      else if (cmd === 'mkdir') await vfs.mkdir(arg.startsWith('/') ? arg : `${cwd}/${arg}`);
      else if (cmd === 'rm') await vfs.rm(arg.startsWith('/') ? arg : `${cwd}/${arg}`);
      else if (cmd === 'ping' && net) { const r = await net.ping(arg || 'https://ubuntu.com'); log(`${r.url}: ${r.reachable ? r.rttMs + ' ms' : r.error}`); }
      else if (cmd === 'ai' && net) { try { log((await net.ollama(arg)).text); } catch (err) { log('AI err: ' + err.message); } }
      else log(`${cmd}: command not found`);
    };
  }

  async function openApp(id, arg) {
    drawerEl.classList.remove('open');
    if (id === 'files') return openFiles(arg);
    if (id === 'term') return openTerm();
    const res = pkg ? await pkg.resolveAppSource(id) : null;
    const app = res?.app || APPS.find((a) => a.id === id);
    if (!app) return;
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-downloads');
    if (res?.html) f.srcdoc = res.html;
    else f.src = res?.url || app.url || `./apps/${id}.html`;
    createWindow({ appId: id, title: app.name, icon: app.icon, w: app.width || 680, h: app.height || 460, contentEl: f });
  }

  function renderUI() {
    const procs = wm.listProcesses();
    const allApps = [...APPS, ...(pkg?.listApps() || []).filter((a) => !APPS.some((x) => x.id === a.id))];
    dockEl.innerHTML = allApps.map((a) => {
      const running = procs.some((p) => p.appId === a.id);
      const focused = procs.some((p) => p.appId === a.id && p.pid === wm.activePid);
      return `<button class="ub-dicon ${running ? 'running' : ''} ${focused ? 'focused' : ''}" data-id="${a.id}" title="${a.name}">${a.icon}</button>`;
    }).join('') + `<button class="ub-dicon" id="ub-gridbtn" style="margin-top:auto" title="Show Applications">⠿</button>`;
    dockEl.querySelectorAll('[data-id]').forEach((b) => {
      b.onclick = () => {
        const w = procs.find((p) => p.appId === b.dataset.id);
        w ? wm.focus(w.pid) : openApp(b.dataset.id, APPS.find((x) => x.id === b.dataset.id)?.arg);
      };
    });
    dockEl.querySelector('#ub-gridbtn').onclick = () => drawerEl.classList.toggle('open');

    desktop.querySelector('#ub-grid').innerHTML = allApps.map((a) => `<div class="ub-app" data-id="${a.id}"><div style="font-size:28px">${a.icon}</div><div style="margin-top:6px">${a.name}</div></div>`).join('');
    desktop.querySelectorAll('#ub-grid [data-id]').forEach((c) => { c.onclick = () => openApp(c.dataset.id); });

    const act = wm.getFocused();
    desktop.querySelector('#ub-active').textContent = act ? `${act.icon} ${act.title}` : 'Ubuntu GNOME';
    const st = wm.getStats();
    desktop.querySelector('#ub-sys').textContent = `CPU ${st.cpuPct}% | RAM ${Math.round(st.usedMemKB / 1024)}M`;
  }

  desktop.querySelector('#ub-act').onclick = () => drawerEl.classList.toggle('open');
  desktop.querySelector('#ub-exp').onclick = () => compiler?.exportSnapshot(kernel);
  desktop.querySelector('#ub-bios').onclick = () => { location.href = 'boot.html?bios=1'; };
  window.addEventListener('os:process-update', renderUI);
  window.addEventListener('os:focus-change', renderUI);
  window.addEventListener('os:pkg-update', renderUI);
  pkg?.bindDesktopDrop(root, () => renderUI());
  const clk = () => { desktop.querySelector('#ub-clk').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
  clk(); setInterval(clk, 15000);
  renderUI();
}
