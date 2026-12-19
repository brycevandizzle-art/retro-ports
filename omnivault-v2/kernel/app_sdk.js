/*
Copyright (c) 2026 Bryce VandeZande. All Rights Reserved.
PROPRIETARY AND CONFIDENTIAL.
This software, source code, architecture, and associated documentation are the exclusive intellectual property of Bryce VandeZande. Unauthorized copying, modification, distribution, reverse engineering, or commercial use of this file, via any medium, is strictly prohibited without express written permission from the copyright holder.
*/

// kernel/app_sdk.js — OmniVault Supreme Edition App SDK

(() => {
  const pending = new Map();
  const listeners = new Map();
  let reqId = 0;

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || typeof d !== 'object') return;
    if (d.channel === 'WEBOS_IPC_RES') {
      const entry = pending.get(d.id);
      if (!entry) return;
      pending.delete(d.id);
      if (d.ok === false) entry.reject(new Error(d.error || d.payload?.error || 'WebOS IPC Error'));
      else entry.resolve(d.payload);
      return;
    }
    if (d.channel === 'WEBOS_EVENT' && d.type) {
      listeners.get(d.type)?.forEach((fn) => { try { fn(d.detail); } catch {} });
      listeners.get('*')?.forEach((fn) => { try { fn({ type: d.type, detail: d.detail }); } catch {} });
    }
  });

  function callKernel(action, payload = {}, timeoutMs = 25000) {
    return new Promise((resolve, reject) => {
      if (window.parent === window) return reject(new Error('WebOS SDK requires parent kernel frame'));
      const id = ++reqId;
      const timer = setTimeout(() => {
        if (pending.has(id)) { pending.delete(id); reject(new Error(`IPC timeout for ${action}`)); }
      }, timeoutMs);
      pending.set(id, {
        resolve: (val) => { clearTimeout(timer); resolve(val); },
        reject: (err) => { clearTimeout(timer); reject(err); }
      });
      window.parent.postMessage({ channel: 'WEBOS_IPC_REQ', id, action, payload }, '*');
    });
  }

  const EVENTS = Object.freeze({
    SALE_COMPLETED: 'SALE_COMPLETED',
    PULL_REQUESTED: 'PULL_REQUESTED',
    BARCODE_SCANNED: 'BARCODE_SCANNED',
    SHIFT_CLOSED: 'SHIFT_CLOSED',
    KDS_TICKET_FIRED: 'KDS_TICKET_FIRED',
    KDS_STAGE_CHANGED: 'KDS_STAGE_CHANGED',
    ITEM_86_CHANGED: 'ITEM_86_CHANGED',
    DRIVER_DISPATCHED: 'DRIVER_DISPATCHED',
    DRIVER_RETURNED: 'DRIVER_RETURNED',
    TABLE_TIMER_UPDATED: 'TABLE_TIMER_UPDATED',
    SCALE_WEIGHT_READ: 'SCALE_WEIGHT_READ',
    USER_SWITCHED: 'USER_SWITCHED',
    LAYOUT_UPDATED: 'LAYOUT_UPDATED'
  });

  const money = {
    dollarsToCents(raw) {
      if (typeof raw === 'number') raw = Number.isFinite(raw) ? raw.toFixed(2) : '0';
      const s = String(raw ?? '0').trim().replace(/[$,\s]/g, '');
      const neg = s.startsWith('-');
      const clean = neg ? s.slice(1) : s;
      if (!/^\d*(\.\d*)?$/.test(clean) || !clean || clean === '.') return 0;
      const [w = '0', f = ''] = clean.split('.');
      const p = (f + '000').slice(0, 3);
      let c = parseInt(w || '0', 10) * 100 + parseInt(p.slice(0, 2), 10);
      if (parseInt(p[2], 10) >= 5) c += 1;
      return neg ? -c : c;
    },
    format(cents, currency = 'USD', locale = 'en-US') {
      const val = (Number.isSafeInteger(cents) ? cents : 0) / 100;
      try { return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(val); }
      catch { return `${currency} ${val.toFixed(2)}`; }
    },
    calcTaxCents(amountCents, rateBps = 0, inclusive = false) {
      if (!rateBps || !amountCents) return 0;
      return inclusive ? amountCents - Math.round((amountCents * 10000) / (10000 + rateBps)) : Math.round((amountCents * rateBps) / 10000);
    },
    convertMicros(amountCents, rateMicros = 1000000) {
      return Math.round((amountCents * rateMicros) / 1000000);
    }
  };

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  window.WebOS = {
    EVENTS,
    money,
    escapeHtml,
    callKernel,
    getEnv: () => callKernel('GET_ENV'),
    saveFile: (filename, data) => callKernel('VFS_WRITE', { filename, data }),
    loadFile: (filename) => callKernel('VFS_READ', { filename }),
    notify: (title, text, level = 'info') => callKernel('OS_NOTIFY', { title, text, level }),
    playSound: (soundKey) => callKernel('AUDIO_PLAY', { soundKey }),
    setWindowTitle: (title) => callKernel('WM_TITLE', { title }),

    events: {
      emit: (type, detail = {}) => callKernel('os.emit', { type, detail }),
      on: (type, fn) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
        return () => listeners.get(type)?.delete(fn);
      }
    },

    vfs: {
      read: (path) => callKernel('vfs.read', { path }),
      write: (path, content, mime, meta) => callKernel('vfs.write', { path, content, mime, meta }),
      list: (path) => callKernel('vfs.list', { path }),
      get: (store, id) => callKernel('vfs.get', { store, id }),
      put: (store, record) => callKernel('vfs.put', { store, record }),
      del: (store, id) => callKernel('vfs.del', { store, id }),
      all: (store) => callKernel('vfs.all', { store }),
      query: (store, index, value) => callKernel('vfs.query', { store, index, value }),
      applyDelta: (payload) => callKernel('vfs.delta', payload),
      deductSale: (lines, refId) => callKernel('vfs.deductSale', { lines, refId }),
      recordReceipt: (receipt) => callKernel('vfs.receipt', receipt),
      verifyChain: () => callKernel('vfs.verifyChain'),
      verifyAudit: () => callKernel('vfs.verifyAudit'),
      audit: (entry) => callKernel('vfs.audit', entry),
      snapshot: (label) => callKernel('vfs.snapshot', { label }),
      restore: (snapshotId) => callKernel('vfs.restore', { snapshotId })
    },

    rbac: {
      session: () => callKernel('license.session'),
      switchPin: (pin) => callKernel('rbac.switchPin', { pin }),
      override: (opts) => callKernel('rbac.override', opts, 60000),
      verifyPin: (pin, minLevel = 1) => callKernel('license.verifyPin', { pin, minLevel })
    },

    hal: {
      status: () => callKernel('hal.status'),
      charge: (req) => callKernel('hal.charge', req, 30000),
      settleBatch: (req) => callKernel('hal.cmd', { target: 'terminal', cmd: 'settle', data: req }, 30000),
      print: (escposOrLines) => callKernel('hal.print', escposOrLines),
      kickDrawer: (pin = 0) => callKernel('hal.kickDrawer', { pin }),
      poleDisplay: (line1, line2) => callKernel('hal.cmd', { target: 'pole', cmd: 'display', data: { line1, line2 } }),
      scan: (code, symbology = 'AUTO') => callKernel('hal.scan', { code, symbology }),
      readScale: () => callKernel('hal.readScale')
    },

    license: {
      session: () => callKernel('license.session'),
      entitlement: () => callKernel('license.entitlement'),
      checkLimit: (store, count) => callKernel('license.checkLimit', { store, count }),
      verifyPin: (pin, minLevel = 1) => callKernel('license.verifyPin', { pin, minLevel }),
      getSecret: (key) => callKernel('license.secretGet', { key }),
      setSecret: (key, value) => callKernel('license.secretSet', { key, value })
    },

    net: {
      ollama: (prompt, opts = {}) => callKernel('net.ollama', { prompt, ...opts }, 60000),
      fetch: (url, opts = {}) => callKernel('net.fetch', { url, ...opts }),
      syncNow: () => callKernel('net.sync'),
      status: () => callKernel('net.status')
    },

    doctor: {
      saveCartWAL: (cart) => callKernel('doctor.wal', { cart }),
      recoverCartWAL: () => callKernel('doctor.recover'),
      rebootHardware: () => callKernel('doctor.reboot'),
      exportBundle: () => callKernel('doctor.bundle')
    },

    pkg: {
      list: () => callKernel('pkg.list'),
      updates: () => callKernel('pkg.updates'),
      update: (id) => callKernel('pkg.update', { id }),
      rollback: () => callKernel('pkg.rollback')
    },

    wm: {
      open: (appId, params = {}) => callKernel('wm.open', { appId, params }),
      close: () => callKernel('wm.close')
    }
  };
})();
