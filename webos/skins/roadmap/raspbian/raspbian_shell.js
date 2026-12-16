const DESKTOP_APPS = [
  { id: 'files', name: 'File Manager', icon: '📁', arg: '/home/user' },
  { id: 'term', name: 'LXTerminal', icon: '🖥️' },
  { id: 'browser', name: 'Chromium', icon: '🌐', url: './apps/browser.html' },
  { id: 'netguard', name: 'NetGuard', icon: '🛡️', url: './apps/netguard.html' },
  { id: 'winamp', name: 'Winamp', icon: '⚡', url: './apps/winamp.html' },
  { id: 'pkg_studio', name: 'App Studio', icon: '📦', url: './apps/pkg_studio.html' },
  { id: 'ai_console', name: 'AI Console', icon: '🤖', url: './apps/ai_console.html' }
];

const GPIO_PINS = [
  { p: 1, lbl: '3V3', pwr: true }, { p: 2, lbl: '5V', pwr: true },
  { p: 3, lbl: 'GPIO2' }, { p: 4, lbl: '5V', pwr: true },
  { p: 5, lbl: 'GPIO3' }, { p: 6, lbl: 'GND', pwr: true },
  { p: 7, lbl: 'GPIO4' }, { p: 8, lbl: 'GPIO14' },
  { p: 11, lbl: 'GPIO17' }, { p: 12, lbl: 'GPIO18' },
  { p: 13, lbl: 'GPIO27' }, { p: 16, lbl: 'GPIO23' }
];

export async function boot(kernel) {
  const { vfs, wm, pkg, audio, net, compiler, desktop } = kernel;
  wm.setInsets({ top: 28, right: 0, bottom: 0, left: 0 });
  audio?.init(vfs);

  let gpioState = {};
  try { const g = await vfs.read('/etc/gpio_state.json'); if (g?.content) gpioState = JSON.parse(g.content); } catch {}

  desktop.innerHTML = `
    <div class="rpi-desktop" id="rpi-root">
      <header class="rpi-panel">
        <button class="rpi-mbtn" id="rpi-sbtn">🍓 Menu</button>
        <button class="rpi-mbtn" data-launch="files" title="File Manager">📁</button>
        <button class="rpi-mbtn" data-launch="term" title="LXTerminal">🖥️</button>
        <button class="rpi-mbtn" data-launch="browser" title="Browser">🌐</button>
        <div class="rpi-tasks" id="rpi-tasks"></div>
        <div class="rpi-tray">
          <span id="rpi-tel">46°C | CPU 2%</span>
          <button class="rpi-mbtn" id="rpi-kiosk" title="Toggle Kiosk Mode">⛶ Kiosk</button>
          <span id="rpi-clk">12:00</span>
        </div>
      </header>
      <div class="rpi-menu" id="rpi-menu"></div>
      <div class="rpi-icons" id="rpi-icons"></div>
      <aside class="rpi-widget" id="rpi-widget">
        <div style="display:flex;justify-content:space-between;color:#f43f5e;font-weight:bold"><span>🍓 RPi Telemetry &amp; GPIO</span><span id="rpi-temp">46.2°C</span></div>
        <div id="rpi-ram" style="color:#94a3b8;margin-top:3px">RAM: -- / 128 MB</div>
        <div class="rpi-gpio" id="rpi-gpio"></div>
      </aside>
      <button class="rpi-kiosk-exit" id="rpi-kexit">Exit Kiosk [Esc]</button>
    </div>`;

  const root = desktop.querySelector('#rpi-root');
  const menuEl = desktop.querySelector('#rpi-menu');

  function createWindow(opts = {}) {
    const el = document.createElement('div');
    el.className = 'rpi-win';
    el.innerHTML = `
      <div class="rpi-titlebar">
        <span>${opts.icon || '📄'} ${opts.title || 'Window'}</span>
        <div class="rpi-ctrls">
          <button class="rpi-cbtn" data-act="min">_</button>
          <button class="rpi-cbtn" data-act="max">□</button>
          <button class="rpi-cbtn" data-act="close">×</button>
        </div>
      </div>
      <div class="rpi-body"></div><div class="rpi-resize"></div>`;
    root.appendChild(el);
    if (opts.contentEl) el.querySelector('.rpi-body').appendChild(opts.contentEl);
    const win = wm.createWindow({ ...opts, el });
    wm.attachDrag(win.pid, el.querySelector('.rpi-titlebar'));
    wm.attachResize(win.pid, el.querySelector('.rpi-resize'));
    el.querySelector('[data-act="min"]').onclick = () => wm.minimize(win.pid);
    el.querySelector('[data-act="max"]').onclick = () => wm.maximize(win.pid);
    el.querySelector('[data-act="close"]').onclick = () => wm.close(win.pid);
    return { win, el };
  }

  function openFiles(start = '/home/user') {
    let cwd = vfs.normalize(start);
    const el = document.createElement('div');
    el.style.cssText = 'display:flex;flex-direction:column;height:100%';
    el.innerHTML = `<div style="padding:4px;background:#e4e4e4;border-bottom:1px solid #bbb;display:flex;gap:4px"><button data-u>⬆</button><button data-b>Bridge</button><input data-p style="flex:1;padding:2px 5px"></div><div data-l style="flex:1;overflow:auto;padding:8px;display:flex;flex-wrap:wrap;gap:10px;align-content:flex-start"></div>`;
    const pIn = el.querySelector('[data-p]'), lEl = el.querySelector('[data-l]');
    createWindow({ appId: 'files', title: 'PCManFM', icon: '📁', w: 500, h: 340, contentEl: el });
    const render = async () => {
      pIn.value = cwd;
      const items = await vfs.list(cwd);
      lEl.innerHTML = items.map((n, i) => `<div data-i="${i}" style="width:76px;text-align:center;cursor:pointer"><div style="font-size:24px">${n.mime === 'inode/directory' ? '📁' : '📄'}</div><div>${n.name}</div></div>`).join('');
      lEl.querySelectorAll('[data-i]').forEach((d) => d.ondblclick = () => {
        const n = items[d.dataset.i];
        if (n.mime === 'inode/directory') { cwd = n.id; render(); } else alert(`${n.id}\n\n${(n.content || '').slice(0, 600)}`);
      });
    };
    el.querySelector('[data-u]').onclick = () => { cwd = cwd.slice(0, cwd.lastIndexOf('/')) || '/'; render(); };
    el.querySelector('[data-b]').onclick = () => { cwd = '/Network_Bridge'; render(); };
    render();
  }

  function openTerm() {
    let cwd = '/home/user';
    const el = document.createElement('div');
    el.style.cssText = 'background:#111;color:#d0ffd0;font:12px/1.4 monospace;height:100%;display:flex;flex-direction:column;padding:6px';
    el.innerHTML = `<div data-o style="flex:1;overflow:auto;white-space:pre-wrap">Raspberry Pi OS LXTerminal (WebOS HAL)\n</div><div style="display:flex;gap:4px"><span>pi@webos:$</span><input data-i style="flex:1;background:transparent;border:0;outline:0;color:#fff;font:inherit" autofocus></div>`;
    const out = el.querySelector('[data-o]'), inp = el.querySelector('[data-i]');
    const { win } = createWindow({ appId: 'term', title: 'LXTerminal', icon: '🖥️', w: 540, h: 330, contentEl: el });
    inp.onkeydown = async (e) => {
      if (e.key !== 'Enter') return;
      const [c, ...r] = inp.value.trim().split(/\s+/); inp.value = ''; const a = r.join(' ');
      out.textContent += `pi@webos:$ ${c} ${a}\n`;
      if (c === 'ls') out.textContent += (await vfs.list(cwd)).map((x) => x.name).join('  ') + '\n';
      else if (c === 'gpio') out.textContent += JSON.stringify(gpioState) + '\n';
      else if (c === 'ping' && net) { const p = await net.ping(a || 'https://raspberrypi.com'); out.textContent += `${p.url}: ${p.rttMs}ms\n`; }
      else if (c === 'exit') wm.close(win.pid);
      else if (c) out.textContent += `Commands: ls, gpio, ping <url>, exit\n`;
      out.scrollTop = out.scrollHeight;
    };
  }

  async function openApp(id, arg) {
    menuEl.classList.remove('open');
    if (id === 'files') return openFiles(arg);
    if (id === 'term') return openTerm();
    const res = pkg ? await pkg.resolveAppSource(id) : null;
    const app = res?.app || DESKTOP_APPS.find((a) => a.id === id);
    if (!app) return;
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-downloads');
    if (res?.html) f.srcdoc = res.html;
    else f.src = res?.url || app.url || `./apps/${id}.html`;
    createWindow({ appId: id, title: app.name, icon: app.icon, w: app.width || 680, h: app.height || 460, contentEl: f });
  }

  function renderGpio() {
    const gEl = desktop.querySelector('#rpi-gpio');
    gEl.innerHTML = GPIO_PINS.map((pin) => {
      const hi = Boolean(gpioState[pin.p]);
      return `<div class="rpi-pin ${hi ? 'hi' : ''}" data-p="${pin.p}"><span>${pin.p}:${pin.lbl}</span><span>${pin.pwr ? 'PWR' : hi ? '●HI' : '○LO'}</span></div>`;
    }).join('');
    gEl.querySelectorAll('[data-p]').forEach((el) => el.onclick = async () => {
      const pin = GPIO_PINS.find((x) => x.p === Number(el.dataset.p));
      if (!pin || pin.pwr) return;
      gpioState[pin.p] = !gpioState[pin.p];
      await vfs.write('/etc/gpio_state.json', JSON.stringify(gpioState), 'application/json');
      renderGpio();
    });
  }

  function setKiosk(on) {
    root.classList.toggle('kiosk', on);
    wm.setInsets({ top: on ? 0 : 28, right: 0, bottom: 0, left: 0 });
    const f = wm.getFocused() || wm.listProcesses()[0];
    if (on && f && f.state !== 'maximized') wm.maximize(f.pid);
  }

  function renderAll() {
    const allApps = [...DESKTOP_APPS, ...(pkg?.listApps() || []).filter((a) => !DESKTOP_APPS.some((x) => x.id === a.id))];
    menuEl.innerHTML = allApps.map((a) => `<div class="rpi-mitem" data-id="${a.id}">${a.icon} ${a.name}</div>`).join('') +
      `<div class="rpi-sep"></div><div class="rpi-mitem" data-act="kiosk">⛶ Toggle Kiosk Mode</div><div class="rpi-mitem" data-act="exp">💾 Export Portable HTML</div><div class="rpi-mitem" data-act="bios">🔌 Shutdown (BIOS)</div>`;
    menuEl.querySelectorAll('[data-id]').forEach((n) => n.onclick = () => openApp(n.dataset.id));
    menuEl.querySelector('[data-act="kiosk"]').onclick = () => { menuEl.classList.remove('open'); setKiosk(!root.classList.contains('kiosk')); };
    menuEl.querySelector('[data-act="exp"]').onclick = () => compiler?.exportSnapshot(kernel);
    menuEl.querySelector('[data-act="bios"]').onclick = () => { location.href = 'boot.html?bios=1'; };

    const tEl = desktop.querySelector('#rpi-tasks');
    tEl.innerHTML = '';
    wm.listProcesses().forEach((w) => {
      const b = document.createElement('button');
      b.className = `rpi-tbtn ${w.pid === wm.activePid ? 'act' : ''}`;
      b.textContent = `${w.icon} ${w.title}`;
      b.onclick = () => (w.pid === wm.activePid && w.state !== 'minimized' ? wm.minimize(w.pid) : wm.focus(w.pid));
      tEl.appendChild(b);
    });
    const st = wm.getStats();
    const temp = (42 + st.cpuPct * 0.45).toFixed(1);
    desktop.querySelector('#rpi-tel').textContent = `${temp}°C | CPU ${st.cpuPct}%`;
    desktop.querySelector('#rpi-temp').textContent = `${temp}°C`;
    desktop.querySelector('#rpi-ram').textContent = `RAM: ${Math.round(st.usedMemKB / 1024)} / ${Math.round(st.totalRamKB / 1024)} MB`;
  }

  const iconsEl = desktop.querySelector('#rpi-icons');
  DESKTOP_APPS.forEach((a) => {
    const d = document.createElement('div'); d.className = 'rpi-icon';
    d.innerHTML = `<span class="ico">${a.icon}</span><div>${a.name}</div>`;
    d.onclick = (e) => { e.stopPropagation(); iconsEl.querySelectorAll('.rpi-icon').forEach((x) => x.classList.remove('sel')); d.classList.add('sel'); };
    d.ondblclick = () => openApp(a.id, a.arg);
    iconsEl.appendChild(d);
  });

  desktop.querySelector('#rpi-sbtn').onclick = (e) => { e.stopPropagation(); menuEl.classList.toggle('open'); };
  desktop.querySelectorAll('[data-launch]').forEach((b) => b.onclick = () => openApp(b.dataset.launch));
  desktop.querySelector('#rpi-kiosk').onclick = () => setKiosk(true);
  desktop.querySelector('#rpi-kexit').onclick = () => setKiosk(false);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.classList.contains('kiosk')) setKiosk(false); });
  root.onclick = () => { menuEl.classList.remove('open'); iconsEl.querySelectorAll('.rpi-icon').forEach((x) => x.classList.remove('sel')); };
  window.addEventListener('os:process-update', renderAll);
  window.addEventListener('os:focus-change', renderAll);
  window.addEventListener('os:pkg-update', renderAll);
  pkg?.bindDesktopDrop(root, () => renderAll());
  const clk = () => { desktop.querySelector('#rpi-clk').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
  clk(); setInterval(clk, 15000);
  renderGpio(); renderAll();
  if (new URLSearchParams(location.search).get('kiosk') === '1') setKiosk(true);
}
