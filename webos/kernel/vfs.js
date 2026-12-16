export class WebOSVFS {
  constructor(dbName = 'WebOS_VFS', lsKey = 'WebOS_VFS_Nodes') {
    this.dbName = dbName;
    this.lsKey = lsKey;
    this.db = null;
    this.useLS = false;
    this.mem = new Map();
    this.ready = false;
  }

  normalize(raw = '/') {
    let p = String(raw || '/').trim();
    if (/^[A-Za-z]:/.test(p)) {
      p = '/' + p[0].toUpperCase() + p.slice(2).replace(/\\/g, '/');
    } else if (/^(Macintosh HD|Trash)(:|$)/i.test(p)) {
      p = '/' + p.replace(/:/g, '/');
    }
    p = p.replace(/\\/g, '/').replace(/\/+/g, '/');
    if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
    return p.startsWith('/') ? p : '/' + p;
  }

  toNative(raw, os = 'linux') {
    const p = this.normalize(raw);
    if (os === 'win9x' || os === 'winxp') {
      const m = p.match(/^\/([A-Za-z])(\/.*)?$/);
      if (m) return `${m[1].toUpperCase()}:${(m[2] || '\\').replace(/\//g, '\\')}`;
      return p.replace(/\//g, '\\');
    }
    if (os === 'macos9') {
      if (p === '/Trash' || p.startsWith('/Trash/')) return p.slice(1).replace(/\//g, ':');
      if (p === '/Macintosh HD') return 'Macintosh HD:';
      if (p.startsWith('/Macintosh HD/')) return p.slice(1).replace(/\//g, ':');
    }
    return p;
  }

  _parts(id) {
    if (id === '/') return { parent: null, name: '/' };
    const idx = id.lastIndexOf('/');
    return { parent: idx === 0 ? '/' : id.slice(0, idx), name: id.slice(idx + 1) };
  }

  async init() {
    if (this.ready) return this;
    try {
      this.db = await new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') return reject(new Error('No IDB'));
        const req = indexedDB.open(this.dbName, 1);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains('nodes')) db.createObjectStore('nodes', { keyPath: 'id' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    } catch {
      this.useLS = true;
      try {
        const raw = JSON.parse(localStorage.getItem(this.lsKey) || '[]');
        raw.forEach((n) => this.mem.set(n.id, n));
      } catch { this.mem.clear(); }
    }
    this.ready = true;
    if (!(await this.stat('/'))) await this._seed();
    return this;
  }

  _idb(mode, fn) {
    if (this.useLS) return null;
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction('nodes', mode);
      const req = fn(tx.objectStore('nodes'));
      let res;
      req.onsuccess = () => { res = req.result; };
      tx.oncomplete = () => resolve(res);
      tx.onerror = () => reject(tx.error || req.error);
    });
  }

  _saveLS() {
    try { localStorage.setItem(this.lsKey, JSON.stringify([...this.mem.values()])); } catch {}
  }

  async _get(id) {
    return this.useLS ? (this.mem.get(id) || null) : (await this._idb('readonly', (s) => s.get(id))) || null;
  }

  async _put(node) {
    if (this.useLS) { this.mem.set(node.id, node); this._saveLS(); return node; }
    await this._idb('readwrite', (s) => s.put(node));
    return node;
  }

  async _del(id) {
    if (this.useLS) { this.mem.delete(id); this._saveLS(); return; }
    await this._idb('readwrite', (s) => s.delete(id));
  }

  async _all() {
    return this.useLS ? [...this.mem.values()] : await this._idb('readonly', (s) => s.getAll());
  }

  async _seed() {
    const now = Date.now();
    await this._put({ id: '/', parent: null, name: '/', mime: 'inode/directory', content: null, created: now, modified: now, meta: {} });
    const dirs = [
      'C:\\WINDOWS\\SYSTEM', 'C:\\My Documents', 'C:\\Program Files', 'C:\\RECYCLED',
      'Macintosh HD:System Folder:Extensions', 'Macintosh HD:System Folder:Control Panels',
      'Macintosh HD:System Folder:Preferences', 'Macintosh HD:System Folder:Apple Menu Items',
      'Macintosh HD:Documents', 'Macintosh HD:Applications (Mac OS 9)', 'Trash',
      '/home/user', '/etc', '/usr/bin', '/var/log', '/Network_Bridge'
    ];
    for (const d of dirs) await this.mkdir(d);
    await this.write('/Network_Bridge/README.txt', 'WebOS Shared Network Bridge\nDrop files here to share across Win9x, Mac OS 9, and Linux.\n', 'text/plain');
  }

  _emit(op, path) {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('os:vfs-change', { detail: { op, path } }));
  }

  async stat(path) {
    await this.init();
    return this._get(this.normalize(path));
  }

  async read(path) { return this.stat(path); }

  async mkdir(path, meta = {}) {
    await this.init();
    const id = this.normalize(path);
    const existing = await this._get(id);
    if (existing) return existing;
    const { parent, name } = this._parts(id);
    if (parent && !(await this._get(parent))) await this.mkdir(parent);
    const now = Date.now();
    const node = await this._put({ id, parent, name, mime: 'inode/directory', content: null, created: now, modified: now, meta });
    this._emit('mkdir', id);
    return node;
  }

  async write(path, content, mime = 'text/plain', meta = {}) {
    await this.init();
    const id = this.normalize(path);
    if (id === '/') throw new Error('Cannot overwrite root');
    const { parent, name } = this._parts(id);
    if (parent && !(await this._get(parent))) await this.mkdir(parent);
    const existing = await this._get(id);
    const now = Date.now();
    const node = await this._put({
      id, parent, name, mime, content,
      created: existing ? existing.created : now,
      modified: now,
      meta: { ...(existing?.meta || {}), ...meta }
    });
    this._emit('write', id);
    return node;
  }

  async list(dirPath = '/') {
    await this.init();
    const id = this.normalize(dirPath);
    const all = await this._all();
    return all
      .filter((n) => n.parent === id)
      .sort((a, b) => (a.mime === 'inode/directory') === (b.mime === 'inode/directory')
        ? a.name.localeCompare(b.name)
        : a.mime === 'inode/directory' ? -1 : 1);
  }

  async rm(path, recursive = true) {
    await this.init();
    const id = this.normalize(path);
    if (id === '/') throw new Error('Cannot remove root');
    const all = await this._all();
    const targets = recursive ? all.filter((n) => n.id === id || n.id.startsWith(id + '/')) : all.filter((n) => n.id === id);
    for (const t of targets) await this._del(t.id);
    this._emit('rm', id);
    return targets.length;
  }

  async mv(srcPath, destPath) {
    await this.init();
    const src = this.normalize(srcPath);
    const dst = this.normalize(destPath);
    if (src === '/' || dst === '/' || src === dst) return null;
    const all = await this._all();
    const moving = all.filter((n) => n.id === src || n.id.startsWith(src + '/'));
    if (!moving.length) return null;
    const { parent: dstParent } = this._parts(dst);
    if (dstParent && !(await this._get(dstParent))) await this.mkdir(dstParent);
    const now = Date.now();
    for (const n of moving) {
      const newId = dst + n.id.slice(src.length);
      const { parent, name } = this._parts(newId);
      await this._del(n.id);
      await this._put({ ...n, id: newId, parent, name, modified: now });
    }
    this._emit('mv', dst);
    return this._get(dst);
  }

  async exportAll() { await this.init(); return this._all(); }

  async importAll(nodes = []) {
    await this.init();
    for (const n of nodes) await this._put(n);
    this._emit('import', '/');
  }
}

export const vfs = new WebOSVFS();
if (typeof window !== 'undefined') window.WebOS_VFS = vfs;
export default vfs;
