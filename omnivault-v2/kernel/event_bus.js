/*
Copyright (c) 2026 Bryce VandeZande. All Rights Reserved.
PROPRIETARY AND CONFIDENTIAL.
This software, source code, architecture, and associated documentation are the exclusive intellectual property of Bryce VandeZande. Unauthorized copying, modification, distribution, reverse engineering, or commercial use of this file, via any medium, is strictly prohibited without express written permission from the copyright holder.
*/

// kernel/event_bus.js — Zero-Trust Kernel Event Bus & IPC Security Boundary

import { stripDtoForLevel, stripListForLevel } from './schema.js';
import { PaymentGatewayAdapter } from './rbac_and_crypto.js';

export const OS_EVENTS = Object.freeze({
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

export class EventBus {
  constructor() {
    this.kernel = null;
    this._bound = false;
    this.packetLog = [];
  }

  init(kernel) {
    this.kernel = kernel;
    this._bindIPC();
    return this;
  }

  _logPacket(entry) {
    this.packetLog.push({ ts: Date.now(), ...entry });
    if (this.packetLog.length > 60) this.packetLog.shift();
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('os:ipc-packet', { detail: entry }));
  }

  getPacketLog() { return [...this.packetLog]; }

  emit(type, detail = {}) {
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(type, { detail }));
    if (typeof document !== 'undefined') {
      document.querySelectorAll('iframe').forEach((f) => {
        try { f.contentWindow?.postMessage({ channel: 'WEBOS_EVENT', type, detail }, '*'); } catch {}
      });
    }
    this._logPacket({ dir: 'EVENT', action: type, roleLevel: this.kernel?.license?.getRoleLevel?.() || 0, ok: true });
    return { emitted: type, ts: Date.now() };
  }

  _bindIPC() {
    if (this._bound || typeof window === 'undefined') return;
    this._bound = true;
    window.addEventListener('message', async (e) => {
      const d = e.data;
      if (!d || typeof d !== 'object') return;
      const isSdk = d.channel === 'WEBOS_IPC_REQ';
      const action = d.action || d.method;
      if (!action) return;
      const id = d.id ?? d.rpcId;
      const p = d.params || d.payload || {};
      const roleLevel = this.kernel?.license?.getRoleLevel?.() || 0;

      try {
        const result = await this.dispatch(action, p, e.source);
        this._logPacket({ dir: 'IPC', action, roleLevel, ok: true });
        if (id !== undefined) {
          e.source?.postMessage(isSdk ? { channel: 'WEBOS_IPC_RES', id, ok: true, payload: result } : { id, ok: true, result }, '*');
        }
      } catch (err) {
        this._logPacket({ dir: 'IPC', action, roleLevel, ok: false, error: err.message });
        if (id !== undefined) {
          e.source?.postMessage(isSdk ? { channel: 'WEBOS_IPC_RES', id, ok: false, error: err.message, payload: { error: err.message } } : { id, ok: false, error: err.message }, '*');
        }
      }
    });
  }

  async dispatch(action, p = {}, sourceWindow = null) {
    const { vfs, wm, net, hal, license, doctor, pkg, audio } = this.kernel;
    const roleLevel = license.getRoleLevel();

    switch (action) {
      case 'GET_ENV': case 'sys.info':
        return {
          deviceId: vfs.getDeviceId(),
          session: license.getSession(),
          entitlement: license.getEntitlement(),
          storage: await vfs.getStorageStats(),
          stats: wm?.getStats?.() || {}
        };
      case 'sys.export': license.requireLevel(4); return vfs.exportVault();
      case 'sys.import': license.requireLevel(5); return vfs.importVault(p.bundle);

      case 'VFS_READ': case 'vfs.read': return vfs.read(p.path || p.filename);
      case 'VFS_WRITE': case 'vfs.write': return vfs.write(p.path || p.filename, p.content ?? p.data, p.mime, p.meta);
      case 'vfs.list': return vfs.list(p.path || '/');
      case 'vfs.mkdir': return vfs.mkdir(p.path);
      case 'vfs.rm': license.requireLevel(4); return vfs.rm(p.path, p.recursive ?? true);

      // Zero-Trust DTO-Stripped Reads
      case 'vfs.get': {
        if (roleLevel < 4 && (p.store === 'tax_vault' || p.store === 'vault_secrets')) throw new Error('RBAC 403: Denied');
        const rec = await vfs.getRecord(p.store, p.id);
        return stripDtoForLevel(p.store, rec, roleLevel);
      }
      case 'vfs.all': {
        const list = await vfs.getAllRecords(p.store);
        return stripListForLevel(p.store, list, roleLevel);
      }
      case 'vfs.query': {
        const list = await vfs.queryByIndex(p.store, p.index, p.value);
        return stripListForLevel(p.store, list, roleLevel);
      }
      case 'vfs.put': {
        if (['users', 'tax_vault', 'ui_layouts'].includes(p.store)) license.requireLevel(4);
        if (p.store === 'vault_secrets') license.requireLevel(5);
        return vfs.putRecord(p.store, p.record);
      }
      case 'vfs.del': {
        license.requireLevel(4);
        return vfs.delRecord(p.store, p.id);
      }
      case 'vfs.delta': return vfs.applyStockDelta({ ...p, actor_id: license.getSession().userId || 'system' });
      case 'vfs.deductSale': return vfs.deductSaleLines(p.lines, p.refId, license.getSession().userId || 'system');
      case 'vfs.receipt': return vfs.recordReceipt(p);
      case 'vfs.verifyChain': return vfs.verifyReceiptChain();
      case 'vfs.verifyAudit': return vfs.verifyAuditChain();
      case 'vfs.audit': return vfs.appendAudit({ ...p, userId: p.userId || license.getSession().userId || 'system' });
      case 'vfs.snapshot': license.requireLevel(4); return vfs.createSnapshot(p.label || 'manual');
      case 'vfs.restore': license.requireLevel(5); return vfs.restoreSnapshot(p.snapshotId);

      // RBAC & PIN Overrides
      case 'license.session': return license.getSession();
      case 'license.entitlement': return license.getEntitlement();
      case 'license.checkLimit': return license.checkDemoLimit(p.store, p.count);
      case 'license.verifyPin': return license.verifyPin(p.pin, p.minLevel || 1);
      case 'rbac.switchPin': return license.switchUserByPin(p.pin);
      case 'rbac.override': return license.requestOverride(p);
      case 'license.secretGet': license.requireLevel(4); return license.getSecret(p.key);
      case 'license.secretSet': license.requireLevel(5); return license.setSecret(p.key, p.value);

      // Zero-PCI Hardware Abstraction
      case 'hal.status': return hal.getStatus();
      case 'hal.charge': {
        const raw = await hal.chargeTerminal(p);
        return PaymentGatewayAdapter.sanitizeTokenResponse(raw);
      }
      case 'hal.cmd': return hal.dispatch(p.target, p.cmd, p.data);
      case 'hal.print': return hal.printReceipt(p.escpos || p.lines || p);
      case 'hal.kickDrawer': return hal.kickCashDrawer(p.pin || 0);
      case 'hal.scan': return hal.emitScan(p.code, p.symbology);
      case 'hal.readScale': return hal.readScaleWeight?.() || { grams: 0, simulated: true };

      // Packages, Net, Doctor, Window Manager
      case 'pkg.list': return pkg.listApps();
      case 'pkg.updates': return pkg.checkUpdates();
      case 'pkg.update': license.requireLevel(5); return pkg.updatePackage(p.id);
      case 'pkg.rollback': license.requireLevel(5); return pkg.rollbackLastUpdate();
      case 'net.ollama': return net.ollama(p.prompt, p);
      case 'net.fetch': return net.smartFetch(p.url, p);
      case 'net.sync': return net.syncNow();
      case 'net.status': return net.getStatus();
      case 'doctor.wal': return doctor.saveCartWAL(p.cart);
      case 'doctor.recover': return doctor.recoverCartWAL();
      case 'doctor.reboot': return doctor.softRebootHardware();
      case 'doctor.bundle': return doctor.exportSupportBundle();
      case 'OS_NOTIFY': return wm.notify(p.title, p.text, p.level);
      case 'AUDIO_PLAY': case 'audio.play': return audio.play(p.soundKey || p.sound || 'notify');
      case 'os.emit': return this.emit(p.type, p.detail);
      case 'WM_TITLE': return wm.setTitleBySource(sourceWindow, p.title);
      case 'wm.open': return wm.openApp(p.appId, p.params);
      case 'wm.close': return wm.closeBySource(sourceWindow);
      default: throw new Error(`Unknown Supreme IPC action: ${action}`);
    }
  }
}

export const eventBus = new EventBus();
if (typeof window !== 'undefined') window.WebOS_Bus = eventBus;
export default eventBus;
