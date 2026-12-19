/*
Copyright (c) 2026 Bryce VandeZande. All Rights Reserved.
PROPRIETARY AND CONFIDENTIAL.
This software, source code, architecture, and associated documentation are the exclusive intellectual property of Bryce VandeZande. Unauthorized copying, modification, distribution, reverse engineering, or commercial use of this file, via any medium, is strictly prohibited without express written permission from the copyright holder.
*/

// kernel/storage_adapter.js (Part 1 of 2) — IDB v3, Tauri 2 / WSS Adapter & VFS

import { SUPREME_STORES, Money, validateRecord } from './schema.js';

export class StorageAdapter {
  constructor(dbName = 'WebOS_VFS', lsKey = 'WebOS_VFS_Nodes') {
    this.dbName = dbName;
    this.dbVersion = 3;
    this.lsKey = lsKey;
    this.db = null;
    this.useLS = false;
    this.memStores = new Map();
    this.ready = false;
    this.persisted = false;
    this.money = Money;
    this._initPromise = null;
    this.backend = { mode: 'idb', wss: null, tauriInvoke: null };
  }

  getDeviceId() {
    try {
      let id = localStorage.getItem('omnivault_device_id');
      if (!id) {
        id = `dev_${crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2, 12)}`;
        localStorage.setItem('omnivault_device_id', id);
      }
      return id;
    } catch { return 'dev_ephemeral'; }
  }

  async init() {
    if (this.ready) return this;
    if (this._initPromise) return this._initPromise;
    this._initPromise = (async () => {
      for (const name of Object.keys(SUPREME_STORES)) this.memStores.set(name, new Map());
      if (typeof window !== 'undefined' && window.__TAURI__?.core?.invoke) {
        this.backend.mode = 'tauri2';
        this.backend.tauriInvoke = window.__TAURI__.core.invoke;
      }
      try { if (navigator.storage?.persist) this.persisted = await navigator.storage.persist(); } catch {}
      try {
        this.db = await new Promise((resolve, reject) => {
          if (typeof indexedDB === 'undefined') return reject(new Error('No IDB'));
          const req = indexedDB.open(this.dbName, this.dbVersion);
          req.onupgradeneeded = (e) => {
            const db = e.target.result, tx = e.target.transaction;
            for (const [name, cfg] of Object.entries(SUPREME_STORES)) {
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
        for (const name of Object.keys(SUPREME_STORES)) {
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

  attachLanBridge(wssClient) {
    if (wssClient && wssClient.readyState === 1) {
      this.backend.wss = wssClient;
      if (this.backend.mode === 'idb') this.backend.mode = 'wss_lan';
    }
  }

  async _replicateToBackend(op, storeName, payload) {
    if (this.backend.mode === 'tauri2' && this.backend.tauriInvoke) {
      try { await this.backend.tauriInvoke('omnivault_db_op', { op, storeName, payload }); } catch {}
    } else if (this.backend.wss?.readyState === 1) {
      try { this.backend.wss.send(JSON.stringify({ type: 'DB_OP', op, storeName, payload, deviceId: this.getDeviceId(), ts: Date.now() })); } catch {}
    }
  }

  async getStorageStats() {
    let estimate = { usage: 0, quota: 0 };
    try { if (navigator.storage?.estimate) estimate = await navigator.storage.estimate(); } catch {}
    return { persisted: this.persisted, useLS: this.useLS, backendMode: this.backend.mode, deviceId: this.getDeviceId(), ...estimate };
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
    if (!SUPREME_STORES[storeName]) throw new Error(`Unknown store: ${storeName}`);
    if (this.useLS) return this.memStores.get(storeName)?.get(id) || null;
    return (await this._idbStore(storeName, 'readonly', (s) => s.get(id))) || null;
  }

  async putRecord(storeName, record, opts = {}) {
    await this.init();
    validateRecord(storeName, record);
    if (this.useLS) {
      this.memStores.get(storeName)?.set(record.id, record);
      this._saveLSStore(storeName);
    } else {
      await this._idbStore(storeName, 'readwrite', (s) => s.put(record));
    }
    if (!opts.silent) this._emit('put', { store: storeName, id: record.id });
    this._replicateToBackend('put', storeName, record);
    return record;
  }

  async delRecord(storeName, id) {
    await this.init();
    if (!SUPREME_STORES[storeName]) throw new Error(`Unknown store: ${storeName}`);
    if (this.useLS) {
      this.memStores.get(storeName)?.delete(id);
      this._saveLSStore(storeName);
    } else {
      await this._idbStore(storeName, 'readwrite', (s) => s.delete(id));
    }
    this._emit('del', { store: storeName, id });
    this._replicateToBackend('del', storeName, { id });
  }

  async getAllRecords(storeName) {
    await this.init();
    if (!SUPREME_STORES[storeName]) throw new Error(`Unknown store: ${storeName}`);
    if (this.useLS) return [...(this.memStores.get(storeName)?.values() || [])];
    return (await this._idbStore(storeName, 'readonly', (s) => s.getAll())) || [];
  }

  async queryByIndex(storeName, indexName, value) {
    await this.init();
    if (this.useLS) return [...(this.memStores.get(storeName)?.values() || [])].filter((r) => r[indexName] === value);
    return (await this._idbStore(storeName, 'readonly', (s) => s.index(indexName).getAll(value))) || [];
  }

  normalize(raw = '/') {
    let p = String(raw || '/').trim().replace(/\\/g, '/').replace(/\/+/g, '/');
    if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
    return p.startsWith('/') ? p : '/' + p;
  }

  _parts(id) {
    if (id === '/') return { parent: null, name: '/' };
    const idx = id.lastIndexOf('/');
    return { parent: idx === 0 ? '/' : id.slice(0, idx), name: id.slice(idx + 1) };
  }

  async _seed() {
    const now = Date.now();
    await this.putRecord('nodes', { id: '/', parent: null, name: '/', mime: 'inode/directory', content: null, created: now, modified: now, meta: {} }, { silent: true });
    for (const d of ['/etc', '/var/pkg', '/var/log', '/var/snapshots', '/Network_Bridge', '/exports']) await this.mkdir(d);
  }

  _emit(op, detail) {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('os:vfs-change', { detail: { op, ...(typeof detail === 'string' ? { path: detail } : detail) } }));
  }

  async stat(path) { return this.getRecord('nodes', this.normalize(path)); }
  async read(path) { return this.stat(path); }

  async mkdir(path, meta = {}) {
    await this.init();
    const id = this.normalize(path);
    const existing = await this.stat(id);
    if (existing) return existing;
    const { parent, name } = this._parts(id);
    if (parent && !(await this.stat(parent))) await this.mkdir(parent);
    const now = Date.now();
    return this.putRecord('nodes', { id, parent, name, mime: 'inode/directory', content: null, created: now, modified: now, meta });
  }

  async write(path, content, mime = 'text/plain', meta = {}) {
    await this.init();
    const id = this.normalize(path);
    if (id === '/') throw new Error('Cannot overwrite root');
    const { parent, name } = this._parts(id);
    if (parent && !(await this.stat(parent))) await this.mkdir(parent);
    const existing = await this.stat(id);
    const now = Date.now();
    return this.putRecord('nodes', { id, parent, name, mime, content, created: existing ? existing.created : now, modified: now, meta: { ...(existing?.meta || {}), ...meta } });
  }
  /*
Copyright (c) 2026 Bryce VandeZande. All Rights Reserved.
PROPRIETARY AND CONFIDENTIAL.
This software, source code, architecture, and associated documentation are the exclusive intellectual property of Bryce VandeZande. Unauthorized copying, modification, distribution, reverse engineering, or commercial use of this file, via any medium, is strictly prohibited without express written permission from the copyright holder.
*/

// kernel/storage_adapter.js (Part 2 of 2) — Append directly after Part 1

  async list(dirPath = '/') {
    const id = this.normalize(dirPath);
    const all = await this.getAllRecords('nodes');
    return all.filter((n) => n.parent === id).sort((a, b) =>
      (a.mime === 'inode/directory') === (b.mime === 'inode/directory')
        ? a.name.localeCompare(b.name)
        : a.mime === 'inode/directory' ? -1 : 1
    );
  }

  async rm(path, recursive = true) {
    const id = this.normalize(path);
    if (id === '/') throw new Error('Cannot remove root');
    const all = await this.getAllRecords('nodes');
    const targets = recursive ? all.filter((n) => n.id === id || n.id.startsWith(id + '/')) : all.filter((n) => n.id === id);
    for (const t of targets) await this.delRecord('nodes', t.id);
    return targets.length;
  }

  async mv(srcPath, destPath) {
    const src = this.normalize(srcPath), dst = this.normalize(destPath);
    if (src === '/' || dst === '/' || src === dst) return null;
    const moving = (await this.getAllRecords('nodes')).filter((n) => n.id === src || n.id.startsWith(src + '/'));
    if (!moving.length) return null;
    const { parent: dstParent } = this._parts(dst);
    if (dstParent && !(await this.stat(dstParent))) await this.mkdir(dstParent);
    const now = Date.now();
    for (const n of moving) {
      const newId = dst + n.id.slice(src.length);
      const { parent, name } = this._parts(newId);
      await this.delRecord('nodes', n.id);
      await this.putRecord('nodes', { ...n, id: newId, parent, name, modified: now });
    }
    return this.stat(dst);
  }

  async exportAll() { return this.getAllRecords('nodes'); }
  async importAll(nodes = []) { for (const n of nodes) await this.putRecord('nodes', n); }

  async sha256Hex(input) {
    const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
    const buf = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  async _appendChained(storeName, payload) {
    const all = (await this.getAllRecords(storeName)).sort((a, b) => (a.seq || 0) - (b.seq || 0));
    const last = all[all.length - 1];
    const seq = last ? (last.seq || 0) + 1 : 1;
    const prev_hash = last?.sha256_hash || 'GENESIS';
    const body = { ...payload, seq, ts: payload.ts || Date.now(), device_id: this.getDeviceId(), prev_hash };
    const sha256_hash = await this.sha256Hex(`${prev_hash}|${JSON.stringify(body)}`);
    const record = { ...body, sha256_hash };
    await this.putRecord(storeName, record);
    return record;
  }

  async _verifyChain(storeName) {
    const all = (await this.getAllRecords(storeName)).sort((a, b) => (a.seq || 0) - (b.seq || 0));
    let expectedPrev = 'GENESIS';
    for (const r of all) {
      if (r.prev_hash !== expectedPrev) return { ok: false, store: storeName, brokenAt: r.id, reason: 'prev_hash_mismatch' };
      const { sha256_hash, ...body } = r;
      const digest = await this.sha256Hex(`${r.prev_hash}|${JSON.stringify(body)}`);
      if (digest !== sha256_hash) return { ok: false, store: storeName, brokenAt: r.id, reason: 'digest_mismatch' };
      expectedPrev = sha256_hash;
    }
    return { ok: true, store: storeName, count: all.length, headHash: expectedPrev };
  }

  async appendAudit({ userId = 'system', approverId = null, reasonCode = 'SYSTEM', entity, entity_id, action, before = null, after = null }) {
    const id = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    return this._appendChained('audit_log', { id, userId, approverId, reasonCode, entity, entity_id, action, before, after });
  }

  verifyAuditChain() { return this._verifyChain('audit_log'); }

  async recordReceipt(receipt) {
    Money.assertCents(receipt.total_cents ?? 0, 'receipt.total_cents');
    const rec = await this._appendChained('receipts', receipt);
    this._emit('receipt', { id: rec.id, seq: rec.seq });
    return rec;
  }

  verifyReceiptChain() { return this._verifyChain('receipts'); }

  async applyStockDelta({ item_id, delta_qty = 0, delta_subunits = 0, reason = 'adjustment', ref_id = null, actor_id = 'system', approver_id = null }) {
    if ((!Number.isInteger(delta_qty) || delta_qty === 0) && (!Number.isFinite(delta_subunits) || delta_subunits === 0)) {
      throw new Error('Non-zero delta_qty or delta_subunits required');
    }
    const item = await this.getRecord('items', item_id);
    if (!item) throw new Error(`Item not found: ${item_id}`);
    const prevQty = Number.isInteger(item.qty) ? item.qty : 0;
    const prevSub = Number.isFinite(item.subUnitQty) ? item.subUnitQty : 0;
    const nextQty = Math.max(0, prevQty + delta_qty);
    const nextSub = Math.max(0, Number((prevSub + delta_subunits).toFixed(4)));
    const delta = {
      id: `dlt_${this.getDeviceId()}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      item_id, container_id: item.container_id || null, delta_qty, delta_subunits,
      reason, ref_id, actor_id, device_id: this.getDeviceId(), ts: Date.now(), synced: 0
    };
    await this.putRecord('deltas', delta, { silent: true });
    await this.putRecord('items', { ...item, qty: nextQty, subUnitQty: nextSub, updated_at: delta.ts });
    await this.appendAudit({
      userId: actor_id, approverId: approver_id, reasonCode: reason,
      entity: 'items', entity_id: item_id, action: `delta:${reason}`,
      before: { qty: prevQty, subUnitQty: prevSub }, after: { qty: nextQty, subUnitQty: nextSub }
    });
    return { delta, item: { ...item, qty: nextQty, subUnitQty: nextSub } };
  }

  async deductSaleLines(lines = [], refId = null, actorId = 'system') {
    const boms = await this.getAllRecords('recipes_bom');
    for (const line of lines) {
      const item = await this.getRecord('items', line.item_id);
      if (!item) continue;
      const q = Math.max(1, parseInt(line.qty, 10) || 1);
      if (item.archetype === 'recipe_bom') {
        const bom = boms.find((b) => b.parent_item_id === item.id);
        for (const ing of (bom?.ingredients || [])) {
          let mult = 1;
          const mod = (line.modifiers || []).find((m) => m.ingredientId === ing.itemId);
          if (mod?.prefix === 'NO') mult = 0;
          else if (mod?.prefix === 'LT') mult = 0.5;
          else if (mod?.prefix === 'EX') mult = 1.5;
          if (mod?.half === 'L' || mod?.half === 'R') mult *= 0.5;
          if (mult > 0) await this.applyStockDelta({ item_id: ing.itemId, delta_subunits: -(ing.subUnits * q * mult), reason: 'bom_sale', ref_id: refId, actor_id: actorId });
        }
      } else if (item.archetype === 'liquid_yield') {
        const pourMl = line.pourMl || item.tareConfig?.pourYieldMl || 44;
        await this.applyStockDelta({ item_id: item.id, delta_subunits: -(pourMl * q), reason: 'liquid_pour', ref_id: refId, actor_id: actorId });
      } else if (item.archetype === 'bulk_tare') {
        const grams = line.netGrams || 0;
        if (grams > 0) await this.applyStockDelta({ item_id: item.id, delta_subunits: -grams, reason: 'bulk_tare_sale', ref_id: refId, actor_id: actorId });
      } else if (item.archetype !== 'metered_rental') {
        await this.applyStockDelta({ item_id: item.id, delta_qty: -q, reason: 'pos_sale', ref_id: refId, actor_id: actorId });
      }
    }
  }

  async mergeRemoteDeltas(remoteDeltas = []) {
    let applied = 0;
    for (const d of remoteDeltas) {
      if (!d?.id || !d.item_id || await this.getRecord('deltas', d.id)) continue;
      const item = await this.getRecord('items', d.item_id);
      if (item) {
        await this.putRecord('items', {
          ...item,
          qty: Math.max(0, (item.qty || 0) + (d.delta_qty || 0)),
          subUnitQty: Math.max(0, Number(((item.subUnitQty || 0) + (d.delta_subunits || 0)).toFixed(4))),
          updated_at: Math.max(item.updated_at || 0, d.ts || 0)
        });
      }
      await this.putRecord('deltas', { ...d, synced: 1 }, { silent: true });
      applied++;
    }
    return { applied };
  }

  async createSnapshot(label = 'auto') {
    const data = await this.exportVault();
    const snap = { id: `snap_${Date.now()}`, label, ts: Date.now(), data };
    await this.putRecord('snapshots', snap, { silent: true });
    return snap.id;
  }

  async restoreSnapshot(snapshotId) {
    const snap = await this.getRecord('snapshots', snapshotId);
    if (!snap?.data) throw new Error(`Snapshot not found: ${snapshotId}`);
    await this.importVault(snap.data);
    await this.appendAudit({ entity: 'snapshots', entity_id: snapshotId, action: 'restore', reasonCode: 'SYSTEM', after: { label: snap.label } });
    return true;
  }

  async exportVault() {
    const stores = {};
    for (const name of Object.keys(SUPREME_STORES)) {
      if (name !== 'snapshots') stores[name] = await this.getAllRecords(name);
    }
    return { schema: 'omnivault.supreme.v3', exported_at: Date.now(), device_id: this.getDeviceId(), stores };
  }

  async importVault(bundle) {
    if (!bundle?.stores) throw new Error('Invalid vault bundle');
    for (const [name, records] of Object.entries(bundle.stores)) {
      if (!SUPREME_STORES[name] || !Array.isArray(records)) continue;
      for (const existing of await this.getAllRecords(name)) await this.delRecord(name, existing.id);
      for (const rec of records) await this.putRecord(name, rec, { silent: true });
    }
    this._emit('import', '/');
  }
}

export const storageAdapter = new StorageAdapter();
export const vfs = storageAdapter;
if (typeof window !== 'undefined') window.WebOS_VFS = storageAdapter;
export default storageAdapter;
