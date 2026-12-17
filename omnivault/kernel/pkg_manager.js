// kernel/pkg_manager.js (Part 1 of 2) — OmniVault Web OS v2 OTA Package Manager

export const OS_EVENTS = Object.freeze({
  SALE_COMPLETED: 'SALE_COMPLETED',
  PULL_REQUESTED: 'PULL_REQUESTED',
  BARCODE_SCANNED: 'BARCODE_SCANNED',
  SHIFT_CLOSED: 'SHIFT_CLOSED'
});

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
    this.manifest = { os_version: '2.0.0', packages: [], skins: [] };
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
    const idx = await this.kernel.vfs.read('/etc/webos_pkg.json');
    if (!idx?.content) return;
    try {
      for (const p of JSON.parse(idx.content)) this._registerApp(p, false);
    } catch {}
  }

  async _saveInstalled() {
    const list = [...this.apps.values()].map(({ html, ...meta }) => meta);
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
      version: pkg.version || '1.0.0',
      url: pkg.entry || pkg.url || null,
      vfsPath: pkg.vfsPath || null,
      sha256: pkg.sha256 || null,
      width: pkg.window?.width || pkg.width || 720,
      height: pkg.window?.height || pkg.height || 520,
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
      this.manifest = { os_version: data.os_version || '2.0.0', packages: pkgs, skins: data.skins || [] };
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
        updates.push({
          id: remote.id,
          name: remote.name || remote.id,
          current: local?.version || '0.0.0',
          next: remote.version,
          sha256: remote.sha256 || null
        });
      }
    }
    return updates;
  }

  async verifySha256(content, expectedHash) {
    if (!expectedHash) return true;
    const actual = await this.kernel.vfs.sha256Hex(content);
    if (actual.toLowerCase() !== String(expectedHash).toLowerCase()) {
      throw new Error(`SHA-256 signature mismatch: expected ${expectedHash.slice(0, 12)}..., got ${actual.slice(0, 12)}...`);
    }
    return true;
  }

  async updatePackage(appId) {
    const remote = (this.manifest.packages || []).find((p) => p.id === appId);
    if (!remote) throw new Error(`Package not in manifest: ${appId}`);
    const snapId = await this.kernel.vfs.createSnapshot(`pre_update_${appId}_${remote.version}`);
    await this.kernel.vfs.write(
      '/etc/last_update_snapshot.json',
      JSON.stringify({ snapId, appId, version: remote.version, ts: Date.now() }),
      'application/json'
    );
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
    if (pkg.html && (opts.expectedSha256 || pkg.sha256)) {
      await this.verifySha256(pkg.html, opts.expectedSha256 || pkg.sha256);
    }
    if (this.apps.has(id) && !opts.snapshotTaken) {
      await this.kernel.vfs.createSnapshot(`pre_install_${id}`);
    }
    const pkgPath = `/var/pkg/${id}.wospkg`;
    const payload = { ...pkg, id, name: pkg.name || id, vfsPath: pkgPath };
    await this.kernel.vfs.write(pkgPath, JSON.stringify(payload), 'application/vnd.webos.pkg', { appId: id });
    const entry = this._registerApp(payload, pkg.source !== 'registry');
    await this._saveInstalled();
    this._emit('os:pkg-install', entry);
    this._emit('os:pkg-update', this.listApps());
    return entry;
  }
  // kernel/pkg_manager.js (Part 2 of 2) — Append directly after Part 1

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
        if (parsed.html) {
          if (app.sha256) await this.verifySha256(parsed.html, app.sha256);
          return { app, html: parsed.html, url: null };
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
        } catch (err) {
          if (onResult) onResult({ error: err.message }, file);
        }
      }
    });
  }

  broadcastEvent(type, detail = {}) {
    this._emit(type, detail);
    if (typeof document !== 'undefined') {
      document.querySelectorAll('iframe').forEach((f) => {
        try { f.contentWindow?.postMessage({ channel: 'WEBOS_EVENT', type, detail }, '*'); } catch {}
      });
    }
    return { broadcasted: type, ts: Date.now() };
  }

  _bindIPC() {
    if (this._ipcBound || typeof window === 'undefined') return;
    this._ipcBound = true;
    window.addEventListener('message', async (e) => {
      const d = e.data;
      if (!d || typeof d !== 'object') return;
      const isSdk = d.channel === 'WEBOS_IPC_REQ';
      const action = d.action || d.method;
      if (!action) return;
      const id = d.id ?? d.rpcId;
      const p = d.params || d.payload || {};
      try {
        const result = await this._dispatchIPC(action, p, e);
        if (id !== undefined) {
          e.source?.postMessage(
            isSdk ? { channel: 'WEBOS_IPC_RES', id, ok: true, payload: result } : { id, ok: true, result },
            '*'
          );
        }
      } catch (err) {
        if (id !== undefined) {
          e.source?.postMessage(
            isSdk ? { channel: 'WEBOS_IPC_RES', id, ok: false, error: err.message, payload: { error: err.message } } : { id, ok: false, error: err.message },
            '*'
          );
        }
      }
    });
  }

  async _dispatchIPC(action, p, e) {
    const { vfs, wm, net, hal, license, doctor, audio } = this.kernel;
    switch (action) {
      case 'GET_ENV': case 'sys.info':
        return {
          deviceId: vfs.getDeviceId(),
          session: license?.getSession?.() || { role: 'owner', name: 'Local Admin' },
          entitlement: license?.getEntitlement?.() || { tier: 'demo', pro: false },
          storage: await vfs.getStorageStats(),
          stats: wm?.getStats?.() || {}
        };
      case 'sys.export': return vfs.exportVault();
      case 'sys.import': return vfs.importVault(p.bundle);

      case 'VFS_READ': case 'vfs.read': return vfs.read(p.path || p.filename);
      case 'VFS_WRITE': case 'vfs.write': return vfs.write(p.path || p.filename, p.content ?? p.data, p.mime, p.meta);
      case 'vfs.list': return vfs.list(p.path || '/');
      case 'vfs.mkdir': return vfs.mkdir(p.path);
      case 'vfs.rm': return vfs.rm(p.path, p.recursive ?? true);
      case 'vfs.stat': return vfs.stat(p.path);
      case 'vfs.get': return vfs.getRecord(p.store, p.id);
      case 'vfs.put': return vfs.putRecord(p.store, p.record);
      case 'vfs.del': return vfs.delRecord(p.store, p.id);
      case 'vfs.all': return vfs.getAllRecords(p.store);
      case 'vfs.query': return vfs.queryByIndex(p.store, p.index, p.value);
      case 'vfs.delta': return vfs.applyStockDelta(p);
      case 'vfs.mergeDeltas': return vfs.mergeRemoteDeltas(p.deltas || []);
      case 'vfs.receipt': return vfs.recordReceipt(p);
      case 'vfs.verifyChain': return vfs.verifyReceiptChain();
      case 'vfs.audit': return vfs.appendAudit(p);
      case 'vfs.snapshot': return vfs.createSnapshot(p.label || 'manual');
      case 'vfs.restore': return vfs.restoreSnapshot(p.snapshotId);

      case 'pkg.list': return this.listApps();
      case 'pkg.install': return this.installPackage(p.pkg || p);
      case 'pkg.uninstall': return this.uninstall(p.id);
      case 'pkg.sync': return this.syncRegistry(p.url);
      case 'pkg.updates': return this.checkUpdates();
      case 'pkg.update': return this.updatePackage(p.id);
      case 'pkg.rollback': return this.rollbackLastUpdate();

      case 'hal.cmd': return hal?.dispatch(p.target, p.cmd, p.data);
      case 'hal.status': return hal?.getStatus?.() || {};
      case 'hal.charge': return hal?.chargeTerminal(p);
      case 'hal.print': return hal?.printReceipt(p.escpos || p.lines || p);
      case 'hal.kickDrawer': return hal?.kickCashDrawer(p.pin || 0);
      case 'hal.scan': return hal?.emitScan(p.code, p.symbology);

      case 'license.session': return license?.getSession?.();
      case 'license.entitlement': return license?.getEntitlement?.();
      case 'license.checkLimit': return license?.checkDemoLimit?.(p.store, p.count);
      case 'license.verifyPin': return license?.verifyPin?.(p.pin, p.requiredRole);
      case 'license.secretGet': return license?.getSecret?.(p.key);
      case 'license.secretSet': return license?.setSecret?.(p.key, p.value);

      case 'net.ollama': return net?.ollama(p.prompt, p);
      case 'net.doh': return net?.doh(p.domain, p.type);
      case 'net.fetch': return net?.smartFetch(p.url, p);
      case 'net.sync': return net?.syncNow?.();
      case 'net.status': return net?.getStatus?.();

      case 'doctor.wal': return doctor?.saveCartWAL?.(p.cart);
      case 'doctor.recover': return doctor?.recoverCartWAL?.();
      case 'doctor.reboot': return doctor?.softRebootHardware?.();
      case 'doctor.bundle': return doctor?.exportSupportBundle?.();

      case 'OS_NOTIFY': return wm?.notify?.(p.title, p.text, p.level);
      case 'AUDIO_PLAY': case 'audio.play': return audio?.play?.(p.soundKey || p.sound || 'notify');
      case 'os.emit': return this.broadcastEvent(p.type, p.detail);
      case 'WM_TITLE': return wm?.setTitleBySource?.(e.source, p.title);
      case 'wm.open': return wm?.openApp?.(p.appId, p.params);
      case 'wm.close': return wm?.closeBySource?.(e.source);
      default: throw new Error(`Unknown OmniVault IPC action: ${action}`);
    }
  }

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
