export class PackageManager {
  constructor() {
    this.kernel = null;
    this.apps = new Map();
    this.associations = new Map();
    this.manifest = { apps: [], skins: [] };
    this._ipcBound = false;
  }

  async init(kernel) {
    this.kernel = kernel;
    await this._loadInstalled();
    await this.syncRegistry();
    this._bindIPC();
    return this;
  }

  async _loadInstalled() {
    const { vfs } = this.kernel;
    const idx = await vfs.read('/etc/webos_pkg.json');
    if (idx?.content) {
      try {
        const list = JSON.parse(idx.content);
        for (const p of list) this._registerApp(p, false);
      } catch {}
    }
  }

  async _saveInstalled() {
    const { vfs } = this.kernel;
    const userApps = [...this.apps.values()].map(({ html, ...meta }) => meta);
    await vfs.write('/etc/webos_pkg.json', JSON.stringify(userApps, null, 2), 'application/json');
  }

  _registerApp(pkg, isUser = true) {
    if (!pkg?.id) return null;
    const prev = this.apps.get(pkg.id);
    if (prev?.source === 'user' && !isUser) return prev;
    const entry = {
      id: pkg.id,
      name: pkg.name || pkg.id,
      icon: pkg.icon || '📦',
      version: pkg.version || '1.0.0',
      url: pkg.url || null,
      vfsPath: pkg.vfsPath || null,
      width: pkg.width || 620,
      height: pkg.height || 440,
      associations: Array.isArray(pkg.associations) ? pkg.associations : [],
      source: isUser ? 'user' : (pkg.source || 'registry'),
      category: pkg.category || 'Accessories'
    };
    this.apps.set(entry.id, entry);
    for (const ext of entry.associations) {
      this.associations.set(ext.toLowerCase().replace(/^\./, ''), entry.id);
    }
    return entry;
  }

  async syncRegistry() {
    try {
      const res = await fetch('./registry/manifest.json', { cache: 'no-cache' });
      if (!res.ok) return this.manifest;
      const data = await res.json();
      this.manifest = { apps: data.apps || [], skins: data.skins || [] };
      for (const app of this.manifest.apps) this._registerApp({ ...app, source: 'registry' }, false);
      this._emit('os:pkg-update', this.listApps());
    } catch {}
    return this.manifest;
  }

  async installPackage(pkg) {
    if (!pkg || typeof pkg !== 'object') throw new Error('Invalid .wospkg payload');
    const id = String(pkg.id || pkg.name || `app_${Date.now()}`).toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    const name = pkg.name || id;
    const { vfs } = this.kernel;
    const pkgPath = `/var/pkg/${id}.wospkg`;
    const payload = { ...pkg, id, name, vfsPath: pkgPath };
    await vfs.write(pkgPath, JSON.stringify(payload), 'application/vnd.webos.pkg', { appId: id });
    await vfs.write(`C:\\Program Files\\${name}.wos`, JSON.stringify({ appId: id }), 'application/x-webos-shortcut');
    await vfs.write(`Macintosh HD:Applications (Mac OS 9):${name}`, JSON.stringify({ appId: id }), 'application/x-webos-alias');
    const entry = this._registerApp(payload, true);
    await this._saveInstalled();
    this._emit('os:pkg-install', entry);
    this._emit('os:pkg-update', this.listApps());
    return entry;
  }

  async installFile(file) {
    const text = await file.text();
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.wospkg')) {
      return this.installPackage(JSON.parse(text));
    }
    if (lower.endsWith('.html') || lower.endsWith('.htm')) {
      const base = file.name.replace(/\.html?$/i, '');
      return this.installPackage({ id: base, name: base, icon: '🌐', version: '1.0.0', html: text });
    }
    const { vfs } = this.kernel;
    await vfs.write(`/Network_Bridge/${file.name}`, text, file.type || 'text/plain');
    return { bridged: true, path: `/Network_Bridge/${file.name}` };
  }

  async resolveAppSource(appId) {
    const app = this.apps.get(appId);
    if (!app) return null;
    if (app.vfsPath) {
      const node = await this.kernel.vfs.read(app.vfsPath);
      if (node?.content) {
        const parsed = JSON.parse(node.content);
        if (parsed.html) return { app, html: parsed.html, url: null };
      }
    }
    return { app, html: null, url: app.url };
  }

  async uninstall(appId) {
    const app = this.apps.get(appId);
    if (!app) return false;
    this.apps.delete(appId);
    if (app.vfsPath) await this.kernel.vfs.rm(app.vfsPath);
    await this._saveInstalled();
    this._emit('os:pkg-update', this.listApps());
    return true;
  }

  bindDesktopDrop(el, onResult) {
    if (!el) return;
    el.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    el.addEventListener('drop', async (e) => {
      e.preventDefault();
      for (const file of [...(e.dataTransfer?.files || [])]) {
        try {
          const res = await this.installFile(file);
          this.kernel.audio?.play('notify');
          if (onResult) onResult(res, file);
        } catch (err) {
          if (onResult) onResult({ error: err.message }, file);
        }
      }
    });
  }

  _bindIPC() {
    if (this._ipcBound || typeof window === 'undefined') return;
    this._ipcBound = true;
    window.addEventListener('message', async (e) => {
      const d = e.data;
      if (!d || typeof d !== 'object') return;
      const action = d.action || d.method;
      if (!action) return;
      const id = d.id ?? d.rpcId;
      const p = d.params || d.payload || {};
      try {
        const result = await this._dispatchIPC(action, p, e);
        if (id !== undefined) e.source?.postMessage({ id, ok: true, result }, '*');
      } catch (err) {
        if (id !== undefined) e.source?.postMessage({ id, ok: false, error: err.message }, '*');
      }
    });
  }

  async _dispatchIPC(action, p, e) {
    const { vfs, wm, net, audio, compiler, os } = this.kernel;
    switch (action) {
      case 'sys.info': return { os, stats: wm.getStats() };
      case 'vfs.read': return vfs.read(p.path);
      case 'vfs.write': return vfs.write(p.path, p.content, p.mime, p.meta);
      case 'vfs.list': return vfs.list(p.path || '/');
      case 'vfs.mkdir': return vfs.mkdir(p.path);
      case 'vfs.rm': return vfs.rm(p.path);
      case 'vfs.stat': return vfs.stat(p.path);
      case 'audio.play': return audio?.play(p.sound || 'notify');
      case 'pkg.list': return this.listApps();
      case 'pkg.install': return this.installPackage(p.pkg || p);
      case 'pkg.sync': return this.syncRegistry();
      case 'net.ollama': return net?.ollama(p.prompt, p) || { error: 'NetBridge unavailable' };
      case 'net.doh': return net?.doh(p.domain, p.type) || { error: 'NetBridge unavailable' };
      case 'net.fetch': return net?.smartFetch(p.url, p) || { error: 'NetBridge unavailable' };
      case 'sys.export': return compiler?.exportSnapshot(this.kernel);
      case 'wm.close': {
        const win = [...wm.windows.values()].find((w) => w.el?.querySelector('iframe')?.contentWindow === e.source);
        if (win) wm.close(win.pid);
        return true;
      }
      default: throw new Error(`Unknown WebOS IPC action: ${action}`);
    }
  }

  getByExtension(ext) {
    const id = this.associations.get(String(ext || '').toLowerCase().replace(/^\./, ''));
    return id ? this.apps.get(id) || null : null;
  }

  listApps() { return [...this.apps.values()]; }

  _emit(name, detail) {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(name, { detail }));
  }
}

export const pkgManager = new PackageManager();
if (typeof window !== 'undefined') window.WebOS_PKG = pkgManager;
export default pkgManager;
