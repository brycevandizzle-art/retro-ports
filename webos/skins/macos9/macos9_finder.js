const PREFS_PATH = '/Macintosh HD/System Folder/Preferences/Finder Preferences';
const LABELS = [
  { id: 0, name: 'None', color: 'transparent' },
  { id: 1, name: 'Essential', color: '#ff7700' },
  { id: 2, name: 'Hot', color: '#dd1122' },
  { id: 3, name: 'In Progress', color: '#cc3399' },
  { id: 4, name: 'Cool', color: '#3399ff' },
  { id: 5, name: 'Personal', color: '#3355bb' },
  { id: 6, name: 'Project 1', color: '#339944' },
  { id: 7, name: 'Project 2', color: '#885522' }
];

async function getPrefs(vfs) {
  const n = await vfs.read(PREFS_PATH);
  try { return n?.content ? JSON.parse(n.content) : { folders: {}, labels: {} }; }
  catch { return { folders: {}, labels: {} }; }
}

async function putPrefs(vfs, prefs) {
  await vfs.write(PREFS_PATH, JSON.stringify(prefs), 'application/json');
}

export function openNative(shell, id, arg) {
  if (id === 'finder') return openFinder(shell, arg || 'Macintosh HD:');
  if (id === 'control') return openControl(shell, arg || 'appearance');
  if (id === 'simpletext') return openSimpleText(shell, arg);
}

async function openFinder(shell, rawPath) {
  const { vfs, wm, audio } = shell.kernel;
  const cwd = vfs.normalize(rawPath);
  const existing = wm.listProcesses().find((p) => p.appId === 'finder' && p.meta?.path === cwd);
  if (existing) return wm.focus(existing.pid);

  const prefs = await getPrefs(vfs);
  const saved = prefs.folders[cwd] || {};
  let view = saved.view || 'icons';
  let selected = null;

  const el = document.createElement('div');
  el.style.cssText = 'display:flex;flex-direction:column;height:100%;background:#fff';
  el.innerHTML = `
    <div style="background:#eee;border-bottom:1px solid #999;padding:3px 6px;display:flex;gap:5px;align-items:center;flex-wrap:wrap">
      <button data-b="up" style="padding:1px 6px;font:inherit">⬆ Parent</button>
      <button data-b="newf" style="padding:1px 6px;font:inherit">+Folder</button>
      <button data-b="info" style="padding:1px 6px;font:inherit">Get Info (⌘I)</button>
      <button data-b="view" style="padding:1px 6px;font:inherit">View</button>
      <button data-b="trash" style="padding:1px 6px;font:inherit">🗑️</button>
      <span data-cnt style="margin-left:auto;color:#444"></span>
    </div>
    <div data-list style="flex:1;overflow:auto;padding:8px"></div>`;

  const listEl = el.querySelector('[data-list]');
  const cntEl = el.querySelector('[data-cnt]');
  const { win } = shell.createWindow({
    appId: 'finder', title: cwd === '/' ? 'Computer' : vfs.toNative(cwd, 'macos9'), icon: cwd === '/Trash' ? '🗑️' : '📁',
    x: saved.x, y: saved.y, w: saved.w || 460, h: saved.h || 310, contentEl: el, meta: { path: cwd },
    menus: [
      { label: 'File', items: [{ id: 'newf', label: 'New Folder' }, { id: 'info', label: 'Get Info (Cmd+I)' }, { id: 'close', label: 'Close Window' }] },
      { label: 'View', items: [{ id: 'icons', label: 'as Icons' }, { id: 'list', label: 'as List' }] },
      { label: 'Special', items: [{ id: 'trash', label: 'Move to Trash' }] }
    ],
    onMenu: async (mid, w) => {
      if (mid === 'close') return wm.close(w.pid);
      if (mid === 'icons' || mid === 'list') { view = mid; saveRect(); return render(); }
      if (mid === 'newf') return createFolder();
      if (mid === 'info' && selected) return openGetInfo(shell, selected, render);
      if (mid === 'trash' && selected) return moveToTrash();
    },
    onClose: () => { saveRect(); }
  });

  const saveRect = async () => {
    const p = await getPrefs(vfs);
    p.folders[cwd] = { x: win.x, y: win.y, w: win.w, h: win.h, view };
    await putPrefs(vfs, p);
  };
  win.el.addEventListener('pointerup', () => saveRect());

  async function render() {
    selected = null;
    const p = await getPrefs(vfs);
    const items = await vfs.list(cwd);
    cntEl.textContent = `${items.length} items`;
    listEl.style.display = view === 'icons' ? 'flex' : 'block';
    listEl.style.flexWrap = 'wrap';
    listEl.style.alignContent = 'flex-start';
    listEl.style.gap = '10px';
    listEl.innerHTML = '';

    for (const n of items) {
      const lbl = LABELS[p.labels[n.id] || 0];
      const row = document.createElement('div');
      const ico = n.mime === 'inode/directory' ? '📁' : n.mime === 'application/x-webos-alias' ? '📦' : '📄';
      if (view === 'icons') {
        row.style.cssText = 'width:82px;text-align:center;padding:4px;cursor:default';
        row.innerHTML = `<div style="font-size:24px;filter:${lbl.id ? `drop-shadow(0 0 3px ${lbl.color})` : 'none'}">${ico}</div>
          <div data-nm style="margin-top:2px;padding:1px 3px;word-break:break-word;background:${lbl.id ? lbl.color : 'transparent'};color:${lbl.id ? '#fff' : '#000'}">${n.name}</div>`;
      } else {
        row.style.cssText = `display:flex;justify-content:space-between;padding:3px 6px;border-bottom:1px solid #eee;background:${lbl.id ? lbl.color + '22' : ''}`;
        row.innerHTML = `<span>${ico} ${n.name}</span><span style="color:#666">${n.mime === 'inode/directory' ? 'Folder' : (n.content || '').length + ' B'}</span>`;
      }
      row.onclick = (e) => {
        e.stopPropagation();
        selected = n;
        listEl.querySelectorAll('[data-sel]').forEach((x) => { x.removeAttribute('data-sel'); x.style.outline = ''; });
        row.setAttribute('data-sel', '1');
        row.style.outline = '1px solid #333399';
        audio?.play('macos9:click');
      };
      row.ondblclick = () => {
        if (n.mime === 'inode/directory') openFinder(shell, n.id);
        else if (n.mime === 'application/x-webos-alias') { try { shell.openApp(JSON.parse(n.content).appId); } catch {} }
        else openSimpleText(shell, n.id);
      };
      listEl.appendChild(row);
    }
  }

  const createFolder = async () => { const n = prompt('New folder name:'); if (n) { await vfs.mkdir(`${cwd}/${n}`); render(); } };
  const moveToTrash = async () => {
    if (!selected) return;
    if (cwd === '/Trash') await vfs.rm(selected.id);
    else await vfs.mv(selected.id, `/Trash/${selected.name}`);
    audio?.play('macos9:trash');
    render();
  };

  el.querySelector('[data-b="up"]').onclick = () => { const up = cwd.slice(0, cwd.lastIndexOf('/')) || '/'; if (up !== cwd) openFinder(shell, up); };
  el.querySelector('[data-b="newf"]').onclick = createFolder;
  el.querySelector('[data-b="info"]').onclick = () => { if (selected) openGetInfo(shell, selected, render); };
  el.querySelector('[data-b="view"]').onclick = () => { view = view === 'icons' ? 'list' : 'icons'; saveRect(); render(); };
  el.querySelector('[data-b="trash"]').onclick = moveToTrash;
  el.tabIndex = 0;
  el.onkeydown = (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i' && selected) { e.preventDefault(); openGetInfo(shell, selected, render); } };
  const onChg = () => { if (document.body.contains(el)) render(); else window.removeEventListener('os:vfs-change', onChg); };
  window.addEventListener('os:vfs-change', onChg);
  render();
}

async function openGetInfo(shell, node, onChange) {
  const { vfs, wm } = shell.kernel;
  const prefs = await getPrefs(vfs);
  const el = document.createElement('div');
  el.style.cssText = 'padding:10px;background:#dddddd;height:100%;display:flex;flex-direction:column;gap:8px';
  el.innerHTML = `
    <div style="font-weight:bold;border-bottom:1px solid #999;padding-bottom:4px">📄 ${node.name} Info</div>
    <div><b>Where:</b> ${vfs.toNative(node.id, 'macos9')}</div>
    <div><b>Kind:</b> ${node.mime}</div>
    <div><b>Size:</b> ${node.content ? node.content.length + ' bytes' : 'Folder'}</div>
    <div><b>Modified:</b> ${new Date(node.modified).toLocaleString()}</div>
    <label><b>Label:</b> <select id="gi-lbl" style="font:inherit">${LABELS.map((l) => `<option value="${l.id}" ${(prefs.labels[node.id] || 0) === l.id ? 'selected' : ''}>${l.name}</option>`).join('')}</select></label>
    <button id="gi-ok" style="margin-top:auto;align-self:flex-end;padding:3px 12px;font:inherit">Save Label</button>`;
  const { win } = shell.createWindow({ appId: 'getinfo', title: `${node.name} Info`, icon: 'ℹ️', w: 300, h: 240, contentEl: el });
  el.querySelector('#gi-ok').onclick = async () => {
    const p = await getPrefs(vfs);
    p.labels[node.id] = Number(el.querySelector('#gi-lbl').value);
    await putPrefs(vfs, p);
    onChange?.();
    wm.close(win.pid);
  };
}

async function openSimpleText(shell, filePath) {
  const { vfs, wm } = shell.kernel;
  let cur = filePath || null;
  const ta = document.createElement('textarea');
  ta.style.cssText = 'flex:1;width:100%;border:0;outline:0;padding:8px;font:12px/1.45 "Geneva",sans-serif;resize:none';
  if (cur) ta.value = (await vfs.read(cur))?.content || '';
  shell.createWindow({
    appId: 'simpletext', title: cur ? vfs.toNative(cur, 'macos9') : 'Untitled - SimpleText', icon: '📝', w: 460, h: 330, contentEl: ta,
    menus: [{ label: 'File', items: [{ id: 'save', label: 'Save' }, { id: 'saveas', label: 'Save As...' }, { id: 'close', label: 'Close' }] }],
    onMenu: async (mid, w) => {
      if (mid === 'close') return wm.close(w.pid);
      if (mid === 'saveas' || !cur) { const p = prompt('Save path:', cur || 'Macintosh HD:Documents:Note'); if (!p) return; cur = vfs.normalize(p); }
      await vfs.write(cur, ta.value, 'text/plain');
      w.el.querySelector('.mac-title').textContent = vfs.toNative(cur, 'macos9');
    }
  });
}

function openControl(shell, tab = 'appearance') {
  const { wm, net, audio, compiler } = shell.kernel;
  const st = wm.getStats();
  const cfg = net?.getConfig() || {};
  const el = document.createElement('div');
  el.style.cssText = 'padding:10px;background:#dddddd;height:100%;display:flex;flex-direction:column;gap:8px;overflow:auto';
  el.innerHTML = `
    <div style="display:flex;gap:4px">
      <button data-t="appearance" style="padding:3px 8px;font:inherit">Appearance</button>
      <button data-t="memory" style="padding:3px 8px;font:inherit">Memory</button>
      <button data-t="startup" style="padding:3px 8px;font:inherit">Startup Disk &amp; AI</button>
    </div>
    <div data-pane style="flex:1;background:#eee;border:1px solid #888;padding:8px"></div>`;
  shell.createWindow({ appId: 'control', title: 'Control Panels', icon: '🎛️', w: 430, h: 320, contentEl: el });
  const pane = el.querySelector('[data-pane]');
  const show = (t) => {
    if (t === 'appearance') {
      pane.innerHTML = `<b>Desktop Pattern:</b><div style="display:flex;gap:6px;margin:8px 0;flex-wrap:wrap">
        <button data-bg="repeating-linear-gradient(45deg,#5b7ea2 0 2px,#6488ad 2px 4px)">Mac OS 9 Blue</button>
        <button data-bg="#3a6ea5">Bondi Blue</button><button data-bg="#7f7f7f">Platinum Gray</button><button data-bg="#2f4f4f">Graphite</button></div>
        <label>Sound Volume: <input type="range" id="mv" min="0" max="1" step="0.05" value="${audio?.volume ?? 0.35}"></label>`;
      pane.querySelectorAll('[data-bg]').forEach((b) => { b.onclick = () => document.documentElement.style.setProperty('--mac-bg', b.dataset.bg); });
      pane.querySelector('#mv').oninput = (e) => audio?.setVolume(e.target.value);
    } else if (t === 'memory') {
      const pct = Math.min(100, Math.round((st.usedMemKB / st.totalRamKB) * 100));
      pane.innerHTML = `<b>Built-in Memory:</b> ${Math.round(st.totalRamKB / 1024)} MB | <b>Used:</b> ${Math.round(st.usedMemKB / 1024)} MB (${pct}%)
        <div style="height:14px;border:1px solid #333;background:#fff;margin:6px 0"><div style="height:100%;width:${pct}%;background:#333399"></div></div>
        ${st.processes.map((p) => `<div style="display:flex;justify-content:space-between;padding:2px 0">${p.icon} ${p.title}<span>${Math.round(p.memKB / 1024)} MB</span></div>`).join('')}`;
    } else {
      pane.innerHTML = `<div style="display:grid;grid-template-columns:100px 1fr;gap:6px;align-items:center">
        <span>Boot Disk:</span><select id="sd-os"><option value="macos9">Mac OS 9.2</option><option value="win9x">Windows 98</option></select>
        <span>Ollama URL:</span><input id="sd-ol" value="${cfg.ollamaUrl || ''}">
        <span>Model:</span><input id="sd-md" value="${cfg.ollamaModel || ''}"></div>
        <div style="margin-top:10px;display:flex;gap:8px"><button id="sd-sv">Save Config</button><button id="sd-ex">Export Portable HTML</button></div>`;
      pane.querySelector('#sd-sv').onclick = () => {
        localStorage.setItem('webos_default_os', pane.querySelector('#sd-os').value);
        net?.setConfig({ ollamaUrl: pane.querySelector('#sd-ol').value, ollamaModel: pane.querySelector('#sd-md').value });
        audio?.play('macos9:click');
      };
      pane.querySelector('#sd-ex').onclick = () => compiler?.exportSnapshot(shell.kernel);
    }
  };
  el.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => show(b.dataset.t); });
  show(tab);
}
