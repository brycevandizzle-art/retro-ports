// kernel/sys_doctor.js — OmniVault Self-Healing, Crash Recovery & Diagnostics

export const TROUBLESHOOTING_GUIDE = [
  {
    id: 'printer_usb',
    title: 'Thermal Receipt Printer Not Printing',
    steps: [
      'Ensure OmniVault is running on HTTPS (or localhost) so WebUSB/Web Serial permissions work.',
      'Check Settings → Hardware Mode is set to Hardware (not Emulator), or open Card/HW Emulator to test virtually.',
      'Unplug USB cable for 3 seconds, click "Soft Reboot Hardware", then re-pair via WebUSB.'
    ],
    actionLabel: 'Test ESC/POS Feed',
    actionKey: 'test_printer'
  },
  {
    id: 'cash_drawer',
    title: 'RJ11 Cash Drawer Will Not Open',
    steps: [
      'Verify the RJ11 cable is plugged into the thermal printer DK/kick port (not an Ethernet/phone jack).',
      'Confirm the drawer key switch is vertical/unlocked (manual/electronic position).',
      'Send a Pin-2 pulse (0x1B 0x70 0x00) using the diagnostic button below.'
    ],
    actionLabel: 'Pulse Cash Drawer (0x1B 70 00)',
    actionKey: 'test_drawer'
  },
  {
    id: 'barcode_scanner',
    title: 'Barcode Scanner Not Triggering Checkout',
    steps: [
      'Ensure scanner is programmed for USB HID Keyboard-Wedge with Suffix: ENTER (CR).',
      'If scanning outside an input field, keep burst speed fast (<50ms/char) — standard scanner default.',
      'Use "Fire Test Scan" or scan any label while this panel is open to confirm HAL capture.'
    ],
    actionLabel: 'Simulate Test Barcode',
    actionKey: 'test_scan'
  },
  {
    id: 'terminal_stuck',
    title: 'Card Terminal Hung or Timing Out',
    steps: [
      'Click "Soft Reboot & Unstick Hardware" to abort hung payment promises and close stale WebSockets.',
      'Verify terminal local WebSocket URL or switch temporarily to Emulator mode for dry-run testing.',
      'Check receipt ledger chain integrity before re-running customer card.'
    ],
    actionLabel: 'Verify Receipt Chain',
    actionKey: 'verify_chain'
  },
  {
    id: 'lan_sync',
    title: 'Back-Room Phone & Front Counter Not Syncing',
    steps: [
      'Confirm both devices are on the same local Wi-Fi subnet without client isolation.',
      'Re-pair via QR/PIN token in Network Sync if a browser tab slept for >15 minutes.',
      'Click "Flush Delta Queue" to push pending offline +N/-N stock adjustments.'
    ],
    actionLabel: 'Flush Delta Queue',
    actionKey: 'flush_sync'
  }
];

export class SysDoctor {
  constructor() {
    this.kernel = null;
    this.errors = [];
  }

  async init(kernel) {
    this.kernel = kernel;
    this._bindGlobalErrors();
    return this;
  }

  _bindGlobalErrors() {
    if (typeof window === 'undefined') return;
    window.addEventListener('error', (e) => {
      this._recordError('window.error', e.message || 'Script error');
    });
    window.addEventListener('unhandledrejection', (e) => {
      this._recordError('promise.rejection', e.reason?.message || String(e.reason));
    });
  }

  _recordError(source, message) {
    this.errors.push({ ts: Date.now(), source, message: String(message).slice(0, 240) });
    if (this.errors.length > 50) this.errors.shift();
  }

  async saveCartWAL(cartState, registerId = 'main') {
    const rec = { id: `wal_${registerId}`, registerId, cart: cartState, ts: Date.now() };
    await this.kernel.vfs.putRecord('wal_cart', rec);
    try { localStorage.setItem(`omnivault_wal_${registerId}`, JSON.stringify(rec)); } catch {}
    return rec;
  }

  async recoverCartWAL(registerId = 'main') {
    const rec = await this.kernel.vfs.getRecord('wal_cart', `wal_${registerId}`);
    if (rec?.cart?.lines?.length) return rec;
    try {
      const ls = JSON.parse(localStorage.getItem(`omnivault_wal_${registerId}`) || 'null');
      if (ls?.cart?.lines?.length) return ls;
    } catch {}
    return null;
  }

  async clearCartWAL(registerId = 'main') {
    await this.kernel.vfs.delRecord('wal_cart', `wal_${registerId}`);
    try { localStorage.removeItem(`omnivault_wal_${registerId}`); } catch {}
    return true;
  }

  async softRebootHardware() {
    const halStatus = await this.kernel.hal.resetAllTransports();
    const chain = await this.kernel.vfs.verifyReceiptChain();
    const storage = await this.kernel.vfs.getStorageStats();
    await this.kernel.vfs.appendAudit({
      actor_id: this.kernel.license?.getSession()?.userId || 'system',
      entity: 'system',
      entity_id: 'sys_doctor',
      action: 'soft_reboot_hardware',
      after: { halStatus, chainOk: chain.ok }
    });
    this._emit('doctor:reboot', { halStatus, chain, storage, ts: Date.now() });
    return { ok: true, halStatus, chain, storage };
  }

  async runDiagnostic(actionKey) {
    switch (actionKey) {
      case 'test_printer':
        return this.kernel.hal.printReceipt({ header: 'OMNIVAULT TEST', lines: ['Diagnostic Print OK', new Date().toISOString()], footer: 'Hardware Check Passed' });
      case 'test_drawer':
        return this.kernel.hal.kickCashDrawer(0);
      case 'test_scan':
        return this.kernel.hal.emitScan('TEST-SCAN-0001', 'CODE128');
      case 'verify_chain':
        return this.kernel.vfs.verifyReceiptChain();
      case 'flush_sync':
        return this.kernel.net.syncNow();
      default:
        throw new Error(`Unknown diagnostic action: ${actionKey}`);
    }
  }

  getGuide() { return TROUBLESHOOTING_GUIDE; }

  _anonymizeRecord(rec) {
    const clone = { ...rec };
    for (const k of ['email', 'phone', 'name', 'customer_name', 'pin', 'hash', 'salt', 'ct', 'iv', 'apiKey', 'token', 'licenseMask']) {
      if (k in clone) clone[k] = '[REDACTED]';
    }
    return clone;
  }

  async exportSupportBundle() {
    const storage = await this.kernel.vfs.getStorageStats();
    const chain = await this.kernel.vfs.verifyReceiptChain();
    const hal = this.kernel.hal.getStatus();
    const net = this.kernel.net.getStatus();
    const deltas = await this.kernel.vfs.getAllRecords('deltas');
    const audits = (await this.kernel.vfs.getAllRecords('audit_log')).slice(-50).map((a) => this._anonymizeRecord(a));
    const counts = {
      zones: (await this.kernel.vfs.getAllRecords('zones')).length,
      racks: (await this.kernel.vfs.getAllRecords('racks')).length,
      containers: (await this.kernel.vfs.getAllRecords('containers')).length,
      items: (await this.kernel.vfs.getAllRecords('items')).length,
      receipts: (await this.kernel.vfs.getAllRecords('receipts')).length,
      unsyncedDeltas: deltas.filter((d) => !d.synced).length
    };
    return {
      bundle_version: '2.0.0',
      generated_at: new Date().toISOString(),
      user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
      storage,
      hal,
      net,
      receipt_chain: chain,
      counts,
      packages: (this.kernel.pkg?.listApps() || []).map((a) => ({ id: a.id, version: a.version, source: a.source })),
      recent_errors: this.errors,
      recent_audit_anonymized: audits
    };
  }

  _emit(name, detail) { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(name, { detail })); }
}

export const sysDoctor = new SysDoctor();
if (typeof window !== 'undefined') window.WebOS_Doctor = sysDoctor;
export default sysDoctor;
