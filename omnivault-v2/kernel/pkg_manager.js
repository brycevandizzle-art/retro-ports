/*
Copyright (c) 2026 Bryce VandeZande. All Rights Reserved.
PROPRIETARY AND CONFIDENTIAL.
This software, source code, architecture, and associated documentation are the exclusive intellectual property of Bryce VandeZande. Unauthorized copying, modification, distribution, reverse engineering, or commercial use of this file, via any medium, is strictly prohibited without express written permission from the copyright holder.
*/

// kernel/pkg_manager.js — OmniVault Supreme Edition OTA Package Manager

export function compareSemver(a = '0.0.0', b = '0.0.0') {
  const pa = String(a).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

export class PackageManager {
  constructor() {
    this.kernel = null;
    this.apps = new Map();
    this.associations = new Map();
    this.manifest = { os_version: '3.0.0', packages: [], skins: [] };
  }

  async init(kernel) {
    this.kernel = kernel;
    await this._loadInstalled();
    await this.syncRegistry();
    return this;
  }

  async _loadInstalled() {
    const idx = await this.kernel.vfs.read('/etc/webos_pkg.json');
    if (!idx?.content) return;
    try { for (const p of JSON.parse(idx.content)) this._registerApp(p, false); } catch {}
  }

  async _saveInstalled() {
    const list = [...this.apps.values()].map(({ html, payload, ...meta }) => meta);
    await this.kernel.vfs.write('/etc/webos_pkg.json', JSON.stringify(list, null, 2), 'application/json');
  }

  _registerApp(pkg, isUser = true) {
    if (!pkg?.id) return null;
    const prev = this.apps.get(pkg.id);
    if (prev?.source === 'user' && !isUser && compareSemver(pkg.version, prev.version) <= 0) return prev;
    const entry = {
      id: pkg.id,
      name: pkg.name || pkg.id,
      icon: pkg.icon || '📦',
      version: pkg.version || '3.0.0',
      url: pkg.entry || pkg.url || null,
      vfsPath: pkg.vfsPath || null,
      sha256: pkg.sha256 || null,
      minLevel: Number(pkg.minLevel) || 1,
      width: pkg.window?.width || pkg.width || 900,
      height: pkg.window?.height || pkg.height || 620,
      resizable: pkg.window?.resizable ?? true,
      associations: Array.isArray(pkg.associations) ? pkg.associations : [],
      source: isUser ? 'user' : (pkg.source || 'registry'),
      category: pkg.category || 'Operations'
    };
    this.apps.set(entry.id, entry);
    for (const ext of entry.associations) {
      this.associations.set(ext.toLowerCase().replace(/^\./, ''), entry.id);
    }
    return entry;
  }

  async syncRegistry(url = './registry/manifest.json') {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) return this.manifest;
      const data = await res.json();
      const pkgs = data.packages || data.apps || [];
      this.manifest = { os_version: data.os_version || '3.0.0', packages: pkgs, skins: data.skins || [] };
      for (const app of pkgs) {
        if (!this.apps.has(app.id)) this._registerApp({ ...app, source: 'registry' }, false);
      }
      this._emit('os:pkg-update', this.listApps());
    } catch {}
    return this.manifest;
  }

  checkUpdates() {
    const updates = [];
    for (const remote of this.manifest.packages || []) {
      const local = this.apps.get(remote.id);
      if (!local || compareSemver(remote.version, local.version) > 0) {
        updates.push({ id: remote.id, name: remote.name || remote.id, current: local?.version || '0.0.0', next: remote.version, sha256: remote.sha256 || null });
      }
    }
    return updates;
  }

  async verifySha256(content, expectedHash) {
    if (!expectedHash) return true;
    const actual = await this.kernel.vfs.sha256Hex(content);
    if (actual.toLowerCase() !== String(expectedHash).toLowerCase()) {
      throw new Error(`SHA-256 signature mismatch for package`);
    }
    return true;
  }

  async updatePackage(appId) {
    const remote = (this.manifest.packages || []).find((p) => p.id === appId);
    if (!remote) throw new Error(`Package not in manifest: ${appId}`);
    const snapId = await this.kernel.vfs.createSnapshot(`pre_update_${appId}_${remote.version}`);
    await this.kernel.vfs.write('/etc/last_update_snapshot.json', JSON.stringify({ snapId, appId, version: remote.version, ts: Date.now() }), 'application/json');
    let html = remote.html || null;
    const targetUrl = remote.entry || remote.url;
    if (!html && targetUrl) {
      const res = await fetch(targetUrl, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`OTA fetch failed (${res.status}) for ${appId}`);
      html = await res.text();
    }
    if (remote.sha256 && html) await this.verifySha256(html, remote.sha256);
    return this.installPackage({ ...remote, html, source: 'registry' }, { expectedSha256: remote.sha256, snapshotTaken: true });
  }

  async rollbackLastUpdate() {
    const node = await this.kernel.vfs.read('/etc/last_update_snapshot.json');
    if (!node?.content) throw new Error('No pre-update snapshot available');
    const { snapId } = JSON.parse(node.content);
    await this.kernel.vfs.restoreSnapshot(snapId);
    await this._loadInstalled();
    this._emit('os:pkg-update', this.listApps());
    return snapId;
  }

  async installPackage(pkg, opts = {}) {
    if (!pkg || typeof pkg !== 'object') throw new Error('Invalid .wospkg payload');
    const id = String(pkg.id || pkg.name || `app_${Date.now()}`).toLowerCase().replace(/[^a-z0-9._-]/g, '_');
    const bodyHtml = pkg.html || pkg.payload || null;
    if (bodyHtml && (opts.expectedSha256 || pkg.sha256)) {
      await this.verifySha256(bodyHtml, opts.expectedSha256 || pkg.sha256);
    }
    if (this.apps.has(id) && !opts.snapshotTaken) await this.kernel.vfs.createSnapshot(`pre_install_${id}`);
    const pkgPath = `/var/pkg/${id}.wospkg`;
    const payload = { ...pkg, id, name: pkg.name || id, html: bodyHtml, vfsPath: pkgPath };
    await this.kernel.vfs.write(pkgPath, JSON.stringify(payload), 'application/vnd.webos.pkg', { appId: id });
    const entry = this._registerApp(payload, pkg.source !== 'registry');
    await this._saveInstalled();
    this._emit('os:pkg-install', entry);
    this._emit('os:pkg-update', this.listApps());
    return entry;
  }

  async installFile(file) {
    const text = await file.text();
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.wospkg')) return this.installPackage(JSON.parse(text));
    if (lower.endsWith('.html') || lower.endsWith('.htm')) {
      const base = file.name.replace(/\.html?$/i, '');
      return this.installPackage({ id: base, name: base, icon: '🌐', version: '1.0.0', html: text });
    }
    await this.kernel.vfs.write(`/Network_Bridge/${file.name}`, text, file.type || 'text/plain');
    return { bridged: true, path: `/Network_Bridge/${file.name}` };
  }

  async resolveAppSource(appId) {
    const app = this.apps.get(appId);
    if (!app) return null;
    if (app.vfsPath) {
      const node = await this.kernel.vfs.read(app.vfsPath);
      if (node?.content) {
        const parsed = JSON.parse(node.content);
        const body = parsed.html || parsed.payload || null;
        if (body) {
          if (app.sha256) await this.verifySha256(body, app.sha256);
          return { app, html: body, url: null };
        }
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
        } catch (err) { if (onResult) onResult({ error: err.message }, file); }
      }
    });
  }

  broadcastEvent(type, detail = {}) { return this.kernel?.bus?.emit(type, detail); }
  getByExtension(ext) {
    const id = this.associations.get(String(ext || '').toLowerCase().replace(/^\./, ''));
    return id ? this.apps.get(id) || null : null;
  }
  listApps() { return [...this.apps.values()]; }
  _emit(name, detail) { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(name, { detail })); }
}

export const pkgManager = new PackageManager();
if (typeof window !== 'undefined') window.WebOS_PKG = pkgManager;
export default pkgManager;
