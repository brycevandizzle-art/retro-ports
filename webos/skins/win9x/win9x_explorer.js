export function openNative(shell, id, arg) {
  if (id === 'explorer') return openExplorer(shell, arg || 'C:\\');
  if (id === 'dos') return openDos(shell);
  if (id === 'notepad') return openNotepad(shell, arg);
  if (id === 'control') return openControl(shell);
}

function openExplorer(shell, startPath) {
  const { vfs, wm, audio } = shell.kernel;
  let cwd = vfs.normalize(startPath);
  let selected = null;
  const el = document.createElement('div');
  el.style.cssText = 'display:flex;flex-direction:column;height:100%;gap:3px;padding:2px';
  el.innerHTML = `
    <div style="display:flex;gap:3px;align-items:center">
      <button class="w9x-btn" data-b="up" style="padding:2px 7px">⬆ Up</button>
      <button class="w9x-btn" data-b="c" style="padding:2px 6px">C:\\</button>
      <button class="w9x-btn" data-b="bridge" style="padding:2px 6px">Bridge</button>
      <button class="w9x-btn" data-b="newf" style="padding:2px 6px">+Folder</button>
      <button class="w9x-btn" data-b="newt" style="padding:2px 6px">+File</button>
      <button class="w9x-btn" data-b="del" style="padding:2px 6px">Delete</button>
    </div>
    <div style="display:flex;gap:4px;align-items:center">
      <span>Address:</span>
      <input class="w9x-inset" data-addr style="flex:1;padding:2px 4px;font:inherit" />
      <button class="w9x-btn" data-b="go" style="padding:2px 8px">Go</button>
    </div>
    <div class="w9x-inset" data-list style="flex:1;overflow:auto;padding:4px;display:flex;flex-wrap:wrap;align-content:flex-start;gap:8px"></div>
    <div data-stat style="border-top:1px solid #808080;padding:2px 4px;color:#333"></div>`;

  const addr = el.querySelector('[data-addr]');
  const listEl = el.querySelector('[data-list]');
  const statEl = el.querySelector('[data-stat]');
  const { win } = shell.createWindow({
    appId: 'explorer', title: 'Windows Explorer', icon: '📁', w: 560, h: 380, contentEl: el,
    menus: [{ label: 'File', items: [{ id: 'close', label: 'Close' }] }, { label: 'View', items: [{ id: 'ref', label: 'Refresh' }] }],
    onMenu: (m, w) => (m === 'close' ? wm.close(w.pid) : render())
  });

  async function render() {
    selected = null;
    addr.value = vfs.toNative(cwd, 'win9x');
    win.el.querySelector('.w9x-title').textContent = `Exploring - ${addr.value}`;
    const items = await vfs.list(cwd);
    listEl.innerHTML = '';
    for (const n of items) {
      const card = document.createElement('div');
      card.style.cssText = 'width:82px;text-align:center;padding:4px;cursor:default;border:1px solid transparent';
      const ico = n.mime === 'inode/directory' ? '📁' : n.name.endsWith('.wos') ? '📦' : '📄';
      card.innerHTML = `<div style="font-size:24px">${ico}</div><div style="word-break:break-word;margin-top:2px">${n.name}</div>`;
      card.onclick = () => {
        selected = n;
        listEl.querySelectorAll('div[data-sel]').forEach((x) => { x.removeAttribute('data-sel'); x.style.background = ''; x.style.color = ''; });
        card.setAttribute('data-sel', '1');
        card.style.background = '#000080';
        card.style.color = '#fff';
      };
      card.ondblclick = async () => {
        if (n.mime === 'inode/directory') { cwd = n.id; render(); }
        else if (n.name.endsWith('.wos')) {
          try { const s = JSON.parse(n.content); shell.openApp(s.appId); } catch {}
        } else openNotepad(shell, n.id);
      };
      listEl.appendChild(card);
    }
    statEl.textContent = `${items.length} object(s) | ${addr.value}`;
  }

  el.querySelector('[data-b="up"]').onclick = () => { if (cwd !== '/') { cwd = cwd.slice(0, cwd.lastIndexOf('/')) || '/'; render(); } };
  el.querySelector('[data-b="c"]').onclick = () => { cwd = '/C'; render(); };
  el.querySelector('[data-b="bridge"]').onclick = () => { cwd = '/Network_Bridge'; render(); };
  el.querySelector('[data-b="go"]').onclick = () => { cwd = vfs.normalize(addr.value); render(); };
  addr.onkeydown = (e) => { if (e.key === 'Enter') { cwd = vfs.normalize(addr.value); render(); } };
  el.querySelector('[data-b="newf"]').onclick = async () => { const n = prompt('Folder name:'); if (n) { await vfs.mkdir(`${cwd}/${n}`); render(); } };
  el.querySelector('[data-b="newt"]').onclick = async () => { const n = prompt('File name:', 'New.txt'); if (n) { await vfs.write(`${cwd}/${n}`, ''); render(); } };
  el.querySelector('[data-b="del"]').onclick = async () => {
    if (!selected) return;
    if (cwd === '/C/RECYCLED') await vfs.rm(selected.id);
    else await vfs.mv(selected.id, `/C/RECYCLED/${selected.name}`);
    audio?.play('win9x:recycle');
    render();
  };
  const onChg = () => { if (document.body.contains(el)) render(); else window.removeEventListener('os:vfs-change', onChg); };
  window.addEventListener('os:vfs-change', onChg);
  render();
}

function openDos(shell) {
  const { vfs, wm, net } = shell.kernel;
  let cwd = '/C';
  const hist = [];
  let hIdx = 0;
  const wrap = document.createElement('div');
  wrap.style.cssText = 'background:#000;color:#c0c0c0;font:12px/1.4 "Courier New",monospace;height:100%;display:flex;flex-direction:column;padding:6px;overflow:hidden';
  wrap.innerHTML = `<div data-out style="flex:1;overflow:auto;white-space:pre-wrap">Microsoft(R) Windows 98 [Version 4.10.2222]\nType HELP for commands. Type DOSBOX or TANK to launch local DOSBox.\n\n</div>
    <div style="display:flex;gap:4px;align-items:center"><span data-prm>C:\\&gt;</span><input data-in style="flex:1;background:#000;color:#c0c0c0;border:0;outline:0;font:inherit" autofocus /></div>`;
  const out = wrap.querySelector('[data-out]');
  const prm = wrap.querySelector('[data-prm]');
  const inp = wrap.querySelector('[data-in]');
  const { win } = shell.createWindow({ appId: 'dos', title: 'MS-DOS Prompt', icon: '⬛', w: 580, h: 370, contentEl: wrap });
  const print = (t = '') => { out.textContent += t + '\n'; out.scrollTop = out.scrollHeight; };
  const resPath = (p) => (!p ? cwd : (p.includes(':') || p.startsWith('/')) ? vfs.normalize(p) : vfs.normalize(`${cwd}/${p}`));

  async function run(line) {
    const promptTxt = `${vfs.toNative(cwd, 'win9x')}>`;
    print(`${promptTxt} ${line}`);
    const [rawCmd, ...rest] = line.trim().split(/\s+/);
    const cmd = (rawCmd || '').toLowerCase();
    const arg = rest.join(' ');
    if (!cmd) return;
    if (cmd === 'help') return print('Commands: DIR, CD, TYPE, MKDIR, DEL, CLS, VER, PING <url>, AI <prompt>, START <app>, DOSBOX, EXIT');
    if (cmd === 'cls') { out.textContent = ''; return; }
    if (cmd === 'ver') return print('Windows 98 [Version 4.10.2222] | WebOS VFS HAL');
    if (cmd === 'exit') return wm.close(win.pid);
    if (cmd === 'dir') {
      const items = await vfs.list(cwd);
      print(` Directory of ${vfs.toNative(cwd, 'win9x')}\n`);
      for (const i of items) print(`${i.mime === 'inode/directory' ? '<DIR>     ' : String((i.content || '').length).padStart(9) + ' '} ${i.name}`);
      return print(`         ${items.length} file(s)/dir(s)`);
    }
    if (cmd === 'cd') {
      if (!arg) return print(vfs.toNative(cwd, 'win9x'));
      const target = arg === '..' ? (cwd.slice(0, cwd.lastIndexOf('/')) || '/') : arg === '\\' ? '/C' : resPath(arg);
      const st = await vfs.stat(target);
      if (st?.mime === 'inode/directory') { cwd = target; prm.textContent = `${vfs.toNative(cwd, 'win9x')}>`; }
      else print('Invalid directory');
      return;
    }
    if (cmd === 'mkdir') { await vfs.mkdir(resPath(arg)); return; }
    if (cmd === 'del') { await vfs.rm(resPath(arg)); return; }
    if (cmd === 'type') { const f = await vfs.read(resPath(arg)); return print(f ? (f.content || '') : 'File not found'); }
    if (cmd === 'ping') {
      if (!net) return print('NetBridge unavailable');
      print(`Pinging ${arg || 'example.com'}...`);
      const r = await net.ping(arg || 'https://example.com');
      return print(r.reachable ? `Reply from ${r.url}: time=${r.rttMs}ms` : `Request timed out (${r.error})`);
    }
    if (cmd === 'ai') {
      if (!net || !arg) return print('Usage: ai <prompt>');
      print('Querying Ollama...');
      try { const r = await net.ollama(arg); print(`[${r.model} | ${r.rttMs}ms]\n${r.text}`); }
      catch (e) { print(`AI Error: ${e.message}`); }
      return;
    }
    if (cmd === 'dosbox' || cmd === 'tank') {
      const f = document.createElement('iframe');
      f.src = './apps/dosbox/index.html';
      return shell.createWindow({ appId: 'dosbox', title: 'DOSBox - Tank Arena (1997)', icon: '🎮', w: 660, h: 460, contentEl: f });
    }
    if (cmd === 'start') return shell.openApp(arg || 'browser');
    print(`Bad command or file name: ${cmd}`);
  }

  inp.onkeydown = (e) => {
    if (e.key === 'Enter') { const v = inp.value; if (v.trim()) { hist.push(v); hIdx = hist.length; } inp.value = ''; run(v); }
    else if (e.key === 'ArrowUp' && hIdx > 0) inp.value = hist[--hIdx] || '';
    else if (e.key === 'ArrowDown' && hIdx < hist.length) inp.value = hist[++hIdx] || '';
  };
  wrap.onclick = () => inp.focus();
}

async function openNotepad(shell, filePath) {
  const { vfs, wm } = shell.kernel;
  let curPath = filePath || null;
  const ta = document.createElement('textarea');
  ta.className = 'w9x-inset';
  ta.style.cssText = 'flex:1;width:100%;resize:none;padding:6px;font:12px/1.4 "Courier New",monospace;border:0;outline:0';
  if (curPath) ta.value = (await vfs.read(curPath))?.content || '';
  const { win } = shell.createWindow({
    appId: 'notepad', title: `${curPath ? vfs.toNative(curPath, 'win9x') : 'Untitled'} - Notepad`, icon: '📝', w: 480, h: 340, contentEl: ta,
    menus: [{ label: 'File', items: [{ id: 'save', label: 'Save' }, { id: 'saveas', label: 'Save As...' }, { id: 'exit', label: 'Exit' }] }],
    onMenu: async (mid, w) => {
      if (mid === 'exit') return wm.close(w.pid);
      if (mid === 'saveas' || !curPath) {
        const p = prompt('Save path:', curPath || 'C:\\My Documents\\note.txt');
        if (!p) return;
        curPath = vfs.normalize(p);
      }
      await vfs.write(curPath, ta.value, 'text/plain');
      w.el.querySelector('.w9x-title').textContent = `${vfs.toNative(curPath, 'win9x')} - Notepad`;
    }
  });
}

function openControl(shell) {
  const { wm, net, audio, compiler } = shell.kernel;
  const cfg = net?.getConfig() || {};
  const st = wm.getStats();
  const el = document.createElement('div');
  el.style.cssText = 'padding:10px;display:flex;flex-direction:column;gap:8px;overflow:auto;height:100%';
  el.innerHTML = `
    <fieldset style="padding:8px"><legend>System &amp; Memory</legend>
      <div>Processes: ${st.count} | RAM: ${Math.round(st.usedMemKB / 1024)} MB / ${Math.round(st.totalRamKB / 1024)} MB | CPU: ${st.cpuPct}%</div>
    </fieldset>
    <fieldset style="padding:8px;display:grid;grid-template-columns:110px 1fr;gap:5px;align-items:center"><legend>AI &amp; NetBridge</legend>
      <label>Ollama URL:</label><input class="w9x-inset" id="c-ol" value="${cfg.ollamaUrl || ''}" style="padding:2px 4px" />
      <label>Model:</label><input class="w9x-inset" id="c-mod" value="${cfg.ollamaModel || ''}" style="padding:2px 4px" />
      <label>CORS Proxy:</label><input class="w9x-inset" id="c-px" value="${cfg.corsProxy || ''}" placeholder="Optional proxy prefix" style="padding:2px 4px" />
    </fieldset>
    <fieldset style="padding:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap"><legend>Audio &amp; Desktop</legend>
      <label>Volume: <input type="range" id="c-vol" min="0" max="1" step="0.05" value="${audio?.volume ?? 0.35}" /></label>
      <button class="w9x-btn" id="c-chime" style="padding:3px 8px">Test Chime</button>
      <label>Wallpaper: <input type="color" id="c-bg" value="#008080" /></label>
    </fieldset>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:auto">
      <button class="w9x-btn" id="c-exp" style="padding:4px 10px">Export Portable HTML</button>
      <button class="w9x-btn" id="c-save" style="padding:4px 14px;font-weight:bold">Apply</button>
    </div>`;
  shell.createWindow({ appId: 'control', title: 'Control Panel', icon: '⚙️', w: 430, h: 330, contentEl: el });
  el.querySelector('#c-vol').oninput = (e) => audio?.setVolume(e.target.value);
  el.querySelector('#c-chime').onclick = () => audio?.play('win9x:startup');
  el.querySelector('#c-bg').oninput = (e) => { shell.root.style.background = e.target.value; };
  el.querySelector('#c-exp').onclick = () => compiler?.exportSnapshot(shell.kernel);
  el.querySelector('#c-save').onclick = () => {
    net?.setConfig({ ollamaUrl: el.querySelector('#c-ol').value, ollamaModel: el.querySelector('#c-mod').value, corsProxy: el.querySelector('#c-px').value });
    audio?.play('win9x:ding');
  };
}
