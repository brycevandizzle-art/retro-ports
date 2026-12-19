// kernel/vfs.js (Part 1 of 2) — OmniVault Web OS v2 Storage & Financial Kernel

export const Money = {
  assertCents(v, label = 'amount') {
    const n = Number(v);
    if (!Number.isSafeInteger(n)) throw new Error(`Invalid integer cents for ${label}: ${v}`);
    return n;
  },
  dollarsToCents(raw) {
    if (typeof raw === 'number') {
      if (!Number.isFinite(raw)) throw new Error(`Invalid dollar amount: ${raw}`);
      raw = raw.toFixed(2);
    }
    const s = String(raw ?? '0').trim().replace(/[$,\s]/g, '');
    const neg = s.startsWith('-');
    const clean = neg ? s.slice(1) : s;
    if (!/^\d*(\.\d*)?$/.test(clean) || clean === '' || clean === '.') return 0;
    const [whole = '0', frac = ''] = clean.split('.');
    const padded = (frac + '000').slice(0, 3);
    let cents = parseInt(whole || '0', 10) * 100 + parseInt(padded.slice(0, 2), 10);
    if (parseInt(padded[2], 10) >= 5) cents += 1;
    return neg ? -cents : cents;
  },
  format(cents, currency = 'USD', locale = 'en-US') {
    const val = (Number.isSafeInteger(cents) ? cents : 0) / 100;
    try {
      return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(val);
    } catch {
      return `${currency} ${val.toFixed(2)}`;
    }
  },
  calcTaxCents(amountCents, rateBps = 0, inclusive = false) {
    const amt = this.assertCents(amountCents, 'taxable');
    const bps = this.assertCents(rateBps, 'rateBps');
    if (bps <= 0 || amt === 0) return 0;
    if (inclusive) return amt - Math.round((amt * 10000) / (10000 + bps));
    return Math.round((amt * bps) / 10000);
  },
  convertMicros(amountCents, rateMicros = 1000000) {
    const amt = this.assertCents(amountCents, 'fxAmount');
    const rate = this.assertCents(rateMicros, 'rateMicros');
    return Math.round((amt * rate) / 1000000);
  }
};

export const VFS_STORES = {
  nodes: { keyPath: 'id', indexes: [] },
  zones: { keyPath: 'id', indexes: [['name', 'name', false]] },
  racks: { keyPath: 'id', indexes: [['zone_id', 'zone_id', false]] },
  containers: { keyPath: 'id', indexes: [['rack_id', 'rack_id', false], ['zone_id', 'zone_id', false], ['barcode', 'barcode', false]] },
  items: { keyPath: 'id', indexes: [['container_id', 'container_id', false], ['sku', 'sku', false], ['upc', 'upc', false], ['status', 'status', false]] },
  deltas: { keyPath: 'id', indexes: [['item_id', 'item_id', false], ['synced', 'synced', false], ['ts', 'ts', false]] },
  audit_log: { keyPath: 'id', indexes: [['ts', 'ts', false], ['entity', 'entity', false], ['actor_id', 'actor_id', false]] },
  receipts: { keyPath: 'id', indexes: [['shift_id', 'shift_id', false], ['business_date', 'business_date', false], ['ts', 'ts', false]] },
  shifts: { keyPath: 'id', indexes: [['status', 'status', false], ['business_date', 'business_date', false]] },
  orders: { keyPath: 'id', indexes: [['stage', 'stage', false], ['source', 'source', false]] },
  customers: { keyPath: 'id', indexes: [['email', 'email', false], ['phone', 'phone', false]] },
  snapshots: { keyPath: 'id', indexes: [['ts', 'ts', false]] },
  vault_secrets: { keyPath: 'id', indexes: [] },
  wal_cart: { keyPath: 'id', indexes: [] }
};

export class WebOSVFS {
  constructor(dbName = 'WebOS_VFS', lsKey = 'WebOS_VFS_Nodes') {
    this.dbName = dbName;
    this.dbVersion = 2;
    this.lsKey = lsKey;
    this.db = null;
    this.useLS = false;
    this.memStores = new Map();
    this.mem = new Map();
    this.ready = false;
    this.persisted = false;
    this.money = Money;
    this._initPromise = null;
  }

  getDeviceId() {
    try {
      let id = localStorage.getItem('omnivault_device_id');
      if (!id) {
        id = `dev_${(crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2, 12))}`;
        localStorage.setItem('omnivault_device_id', id);
      }
      return id;
    } catch {
      return 'dev_ephemeral';
    }
  }

  async init() {
    if (this.ready) return this;
    if (this._initPromise) return this._initPromise;
    this._initPromise = (async () => {
      for (const name of Object.keys(VFS_STORES)) {
        this.memStores.set(name, name === 'nodes' ? this.mem : new Map());
      }
      try {
        if (navigator.storage?.persist) this.persisted = await navigator.storage.persist();
      } catch {}
      try {
        this.db = await new Promise((resolve, reject) => {
          if (typeof indexedDB === 'undefined') return reject(new Error('No IDB'));
          const req = indexedDB.open(this.dbName, this.dbVersion);
          req.onupgradeneeded = (e) => {
            const db = e.target.result;
            const tx = e.target.transaction;
            for (const [name, cfg] of Object.entries(VFS_STORES)) {
              const store = db.objectStoreNames.contains(name)
                ? tx.objectStore(name)
                : db.createObjectStore(name, { keyPath: cfg.keyPath });
              for (const [idxName, keyPath, unique] of cfg.indexes) {
                if (!store.indexNames.contains(idxName)) store.createIndex(idxName, keyPath, { unique });
              }
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
      } catch {
        this.useLS = true;
        for (const name of Object.keys(VFS_STORES)) {
          try {
            const key = name === 'nodes' ? this.lsKey : `${this.lsKey}_${name}`;
            const raw = JSON.parse(localStorage.getItem(key) || '[]');
            const m = this.memStores.get(name);
            raw.forEach((rec) => m.set(rec.id, rec));
          } catch {}
        }
      }
      this.ready = true;
      if (!(await this.stat('/'))) await this._seed();
      return this;
    })();
    return this._initPromise;
  }

  async getStorageStats() {
    let estimate = { usage: 0, quota: 0 };
    try {
      if (navigator.storage?.estimate) estimate = await navigator.storage.estimate();
    } catch {}
    return { persisted: this.persisted, useLS: this.useLS, deviceId: this.getDeviceId(), ...estimate };
  }

  _idbStore(storeName, mode, fn) {
    if (this.useLS) return null;
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, mode);
      const req = fn(tx.objectStore(storeName));
      let res;
      req.onsuccess = () => { res = req.result; };
      tx.oncomplete = () => resolve(res);
      tx.onerror = () => reject(tx.error || req.error);
    });
  }

  _saveLSStore(storeName) {
    try {
      const key = storeName === 'nodes' ? this.lsKey : `${this.lsKey}_${storeName}`;
      localStorage.setItem(key, JSON.stringify([...this.memStores.get(storeName).values()]));
    } catch {}
  }

  async getRecord(storeName, id) {
    await this.init();
    if (this.useLS) return this.memStores.get(storeName)?.get(id) || null;
    return (await this._idbStore(storeName, 'readonly', (s) => s.get(id))) || null;
  }

  async putRecord(storeName, record) {
    await this.init();
    if (this.useLS) {
      this.memStores.get(storeName)?.set(record.id, record);
      this._saveLSStore(storeName);
      return record;
    }
    await this._idbStore(storeName, 'readwrite', (s) => s.put(record));
    return record;
  }

  async delRecord(storeName, id) {
    await this.init();
    if (this.useLS) {
      this.memStores.get(storeName)?.delete(id);
      this._saveLSStore(storeName);
      return;
    }
    await this._idbStore(storeName, 'readwrite', (s) => s.delete(id));
  }

  async getAllRecords(storeName) {
    await this.init();
    if (this.useLS) return [...(this.memStores.get(storeName)?.values() || [])];
    return (await this._idbStore(storeName, 'readonly', (s) => s.getAll())) || [];
  }

  async queryByIndex(storeName, indexName, value) {
    await this.init();
    if (this.useLS) {
      return [...(this.memStores.get(storeName)?.values() || [])].filter((r) => r[indexName] === value);
    }
    return (await this._idbStore(storeName, 'readonly', (s) => s.index(indexName).getAll(value))) || [];
  }
  // kernel/vfs.js (Part 2 of 2) — Append directly after Part 1

  normalize(raw = '/') {
    let p = String(raw || '/').trim();
    if (/^[A-Za-z]:/.test(p)) p = '/' + p[0].toUpperCase() + p.slice(2).replace(/\\/g, '/');
    else if (/^(Macintosh HD|Trash)(:|$)/i.test(p)) p = '/' + p.replace(/:/g, '/');
    p = p.replace(/\\/g, '/').replace(/\/+/g, '/');
    if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
    return p.startsWith('/') ? p : '/' + p;
  }

  _parts(id) {
    if (id === '/') return { parent: null, name: '/' };
    const idx = id.lastIndexOf('/');
    return { parent: idx === 0 ? '/' : id.slice(0, idx), name: id.slice(idx + 1) };
  }

  _get(id) { return this.getRecord('nodes', id); }
  _put(node) { return this.putRecord('nodes', node); }
  _del(id) { return this.delRecord('nodes', id); }
  _all() { return this.getAllRecords('nodes'); }

  async _seed() {
    const now = Date.now();
    await this._put({ id: '/', parent: null, name: '/', mime: 'inode/directory', content: null, created: now, modified: now, meta: {} });
    for (const d of ['/etc', '/var/pkg', '/var/log', '/var/snapshots', '/Network_Bridge', '/exports']) {
      await this.mkdir(d);
    }
    await this.write('/Network_Bridge/README.txt', 'OmniVault Web OS Shared Network Bridge\n', 'text/plain');
  }

  _emit(op, detail) {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('os:vfs-change', { detail: { op, ...(typeof detail === 'string' ? { path: detail } : detail) } }));
  }

  async stat(path) { return this._get(this.normalize(path)); }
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
    const id = this.normalize(dirPath);
    const all = await this._all();
    return all.filter((n) => n.parent === id).sort((a, b) =>
      (a.mime === 'inode/directory') === (b.mime === 'inode/directory')
        ? a.name.localeCompare(b.name)
        : a.mime === 'inode/directory' ? -1 : 1
    );
  }

  async rm(path, recursive = true) {
    const id = this.normalize(path);
    if (id === '/') throw new Error('Cannot remove root');
    const all = await this._all();
    const targets = recursive ? all.filter((n) => n.id === id || n.id.startsWith(id + '/')) : all.filter((n) => n.id === id);
    for (const t of targets) await this._del(t.id);
    this._emit('rm', id);
    return targets.length;
  }

  async mv(srcPath, destPath) {
    const src = this.normalize(srcPath), dst = this.normalize(destPath);
    if (src === '/' || dst === '/' || src === dst) return null;
    const moving = (await this._all()).filter((n) => n.id === src || n.id.startsWith(src + '/'));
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

  async exportAll() { return this._all(); }
  async importAll(nodes = []) { for (const n of nodes) await this._put(n); this._emit('import', '/'); }

  async sha256Hex(input) {
    const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
    const buf = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  async appendAudit({ actor_id = 'system', role = 'system', entity, entity_id, action, before = null, after = null }) {
    const entry = {
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      ts: Date.now(), device_id: this.getDeviceId(),
      actor_id, role, entity, entity_id, action, before, after
    };
    return this.putRecord('audit_log', entry);
  }

  async applyStockDelta({ item_id, delta_qty, reason = 'adjustment', ref_id = null, actor_id = 'system' }) {
    if (!Number.isInteger(delta_qty) || delta_qty === 0) throw new Error('delta_qty must be a non-zero integer');
    const item = await this.getRecord('items', item_id);
    if (!item) throw new Error(`Item not found: ${item_id}`);
    const prevQty = Number.isInteger(item.qty) ? item.qty : 0;
    const nextQty = Math.max(0, prevQty + delta_qty);
    const delta = {
      id: `dlt_${this.getDeviceId()}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      item_id, container_id: item.container_id || null, delta_qty,
      reason, ref_id, actor_id, device_id: this.getDeviceId(), ts: Date.now(), synced: 0
    };
    await this.putRecord('deltas', delta);
    await this.putRecord('items', { ...item, qty: nextQty, updated_at: delta.ts });
    await this.appendAudit({ actor_id, entity: 'items', entity_id: item_id, action: `delta:${reason}`, before: { qty: prevQty }, after: { qty: nextQty } });
    this._emit('delta', { item_id, delta_qty, qty: nextQty });
    return { delta, item: { ...item, qty: nextQty } };
  }

  async mergeRemoteDeltas(remoteDeltas = []) {
    let applied = 0;
    for (const d of remoteDeltas) {
      if (!d?.id || !d.item_id || !Number.isInteger(d.delta_qty)) continue;
      if (await this.getRecord('deltas', d.id)) continue;
      const item = await this.getRecord('items', d.item_id);
      if (item) {
        const nextQty = Math.max(0, (item.qty || 0) + d.delta_qty);
        await this.putRecord('items', { ...item, qty: nextQty, updated_at: Math.max(item.updated_at || 0, d.ts || 0) });
      }
      await this.putRecord('deltas', { ...d, synced: 1 });
      applied++;
    }
    if (applied) this._emit('merge', { applied });
    return { applied };
  }

  async recordReceipt(receipt) {
    Money.assertCents(receipt.total_cents ?? 0, 'receipt.total_cents');
    const all = (await this.getAllRecords('receipts')).sort((a, b) => (a.seq || 0) - (b.seq || 0));
    const last = all[all.length - 1];
    const seq = last ? (last.seq || 0) + 1 : 1;
    const prev_hash = last?.sha256_hash || 'GENESIS';
    const body = { ...receipt, seq, ts: receipt.ts || Date.now(), device_id: this.getDeviceId(), prev_hash };
    const sha256_hash = await this.sha256Hex(`${prev_hash}|${JSON.stringify(body)}`);
    const record = { ...body, sha256_hash };
    await this.putRecord('receipts', record);
    this._emit('receipt', { id: record.id, seq });
    return record;
  }

  async verifyReceiptChain() {
    const all = (await this.getAllRecords('receipts')).sort((a, b) => (a.seq || 0) - (b.seq || 0));
    let expectedPrev = 'GENESIS';
    for (const r of all) {
      if (r.prev_hash !== expectedPrev) return { ok: false, brokenAt: r.id, reason: 'prev_hash_mismatch' };
      const { sha256_hash, ...body } = r;
      const digest = await this.sha256Hex(`${r.prev_hash}|${JSON.stringify(body)}`);
      if (digest !== sha256_hash) return { ok: false, brokenAt: r.id, reason: 'digest_mismatch' };
      expectedPrev = sha256_hash;
    }
    return { ok: true, count: all.length, headHash: expectedPrev };
  }

  async createSnapshot(label = 'auto') {
    const data = await this.exportVault();
    const snap = { id: `snap_${Date.now()}`, label, ts: Date.now(), data };
    await this.putRecord('snapshots', snap);
    return snap.id;
  }

  async restoreSnapshot(snapshotId) {
    const snap = await this.getRecord('snapshots', snapshotId);
    if (!snap?.data) throw new Error(`Snapshot not found: ${snapshotId}`);
    await this.importVault(snap.data);
    await this.appendAudit({ entity: 'snapshots', entity_id: snapshotId, action: 'restore', after: { label: snap.label } });
    return true;
  }

  async exportVault() {
    const stores = {};
    for (const name of Object.keys(VFS_STORES)) {
      if (name !== 'snapshots') stores[name] = await this.getAllRecords(name);
    }
    return { schema: 'omnivault.v2', exported_at: Date.now(), device_id: this.getDeviceId(), stores };
  }

  async importVault(bundle) {
    if (!bundle?.stores) throw new Error('Invalid vault bundle');
    for (const [name, records] of Object.entries(bundle.stores)) {
      if (!VFS_STORES[name] || !Array.isArray(records)) continue;
      for (const existing of await this.getAllRecords(name)) await this.delRecord(name, existing.id);
      for (const rec of records) await this.putRecord(name, rec);
    }
    this._emit('import', '/');
  }
}

export const vfs = new WebOSVFS();
if (typeof window !== 'undefined') window.WebOS_VFS = vfs;
export default vfs;
