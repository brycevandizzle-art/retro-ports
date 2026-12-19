/*
Copyright (c) 2026 Bryce VandeZande. All Rights Reserved.
PROPRIETARY AND CONFIDENTIAL.
This software, source code, architecture, and associated documentation are the exclusive intellectual property of Bryce VandeZande. Unauthorized copying, modification, distribution, reverse engineering, or commercial use of this file, via any medium, is strictly prohibited without express written permission from the copyright holder.
*/

// kernel/hal_bridge.js — OmniVault Supreme Universal Hardware Abstraction Layer (HAL)

const ESC_INIT = [0x1b, 0x40];
const ESC_CUT = [0x1d, 0x56, 0x42, 0x00];
const RJ11_KICK_PIN2 = [0x1b, 0x70, 0x00, 0x19, 0xfa];
const RJ11_KICK_PIN5 = [0x1b, 0x70, 0x01, 0x19, 0xfa];

export class HALBridge {
  constructor() {
    this.kernel = null;
    this.mode = 'emulator';
    this.devices = { usb: null, serial: null, serialWriter: null, bleChar: null, ws: null };
    this.terminalHandler = null;
    this.emulatorConfig = { latencyMs: 350, nextOutcome: null };
    this.simulatedScaleGrams = 825;
    this._pendingReqs = new Map();
    this._wedgeBuf = '';
    this._wedgeLastTs = 0;
    this._wedgeBound = false;
  }

  async init(kernel) {
    this.kernel = kernel;
    const saved = await this.kernel.vfs.read('/etc/hal_config.json');
    if (saved?.content) {
      try {
        const cfg = JSON.parse(saved.content);
        if (cfg.mode) this.mode = cfg.mode;
      } catch {}
    }
    this._bindKeyboardWedge();
    this._bindEmulatorChannel();
    return this;
  }

  async setMode(mode = 'emulator') {
    this.mode = mode === 'hardware' ? 'hardware' : 'emulator';
    await this.kernel.vfs.write('/etc/hal_config.json', JSON.stringify({ mode: this.mode }), 'application/json');
    this._emit('hal:mode-changed', { mode: this.mode });
    return this.mode;
  }

  getStatus() {
    return {
      mode: this.mode,
      usbConnected: Boolean(this.devices.usb?.opened),
      serialConnected: Boolean(this.devices.serialWriter),
      bleConnected: Boolean(this.devices.bleChar),
      wsConnected: this.devices.ws?.readyState === 1,
      wedgeActive: this._wedgeBound
    };
  }

  setSimulatedScaleGrams(grams = 825) {
    this.simulatedScaleGrams = Math.max(0, parseInt(grams, 10) || 0);
    return this.simulatedScaleGrams;
  }

  async readScaleWeight() {
    if (this.mode === 'hardware' && this.devices.serial?.readable) {
      try {
        const reader = this.devices.serial.readable.getReader();
        const { value } = await Promise.race([
          reader.read(),
          new Promise((_, rej) => setTimeout(() => rej(new Error('Scale timeout')), 1500))
        ]);
        reader.releaseLock();
        const txt = new TextDecoder().decode(value || new Uint8Array());
        const m = txt.match(/(\d+(?:\.\d+)?)\s*(g|kg|oz|lb)?/i);
        if (m) {
          let g = parseFloat(m[1]);
          const u = (m[2] || 'g').toLowerCase();
          if (u === 'kg') g *= 1000;
          else if (u === 'oz') g *= 28.3495;
          else if (u === 'lb') g *= 453.592;
          const grams = Math.round(g);
          this.kernel?.bus?.emit('SCALE_WEIGHT_READ', { grams, simulated: false });
          return { grams, oz: Number((grams / 28.3495).toFixed(2)), simulated: false };
        }
      } catch {}
    }
    const grams = this.simulatedScaleGrams;
    const payload = { grams, oz: Number((grams / 28.3495).toFixed(2)), simulated: true };
    this.kernel?.bus?.emit('SCALE_WEIGHT_READ', payload);
    return payload;
  }

  _bindKeyboardWedge() {
    if (this._wedgeBound || typeof window === 'undefined') return;
    this._wedgeBound = true;
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const now = performance.now();
      const gap = now - this._wedgeLastTs;
      this._wedgeLastTs = now;
      if (e.key === 'Enter' || e.key === 'Tab') {
        if (this._wedgeBuf.length >= 4 && gap < 60) {
          const code = this._wedgeBuf;
          this._wedgeBuf = '';
          const tag = document.activeElement?.tagName;
          if (tag === 'INPUT' || tag === 'TEXTAREA') return;
          e.preventDefault();
          this.emitScan(code, 'KEYBOARD_WEDGE');
        } else this._wedgeBuf = '';
        return;
      }
      if (e.key.length === 1) this._wedgeBuf = gap < 50 ? this._wedgeBuf + e.key : e.key;
    });
  }

  _bindEmulatorChannel() {
    if (typeof window === 'undefined') return;
    window.addEventListener('message', (e) => {
      const d = e.data;
      if (d?.channel === 'HAL_EMULATOR_RES' && d.reqId && this._pendingReqs.has(d.reqId)) {
        const { resolve, timer } = this._pendingReqs.get(d.reqId);
        clearTimeout(timer);
        this._pendingReqs.delete(d.reqId);
        resolve(d.payload);
      }
    });
  }

  emitScan(code, symbology = 'AUTO') {
    const clean = String(code || '').trim();
    if (!clean) return null;
    const payload = { code: clean, symbology, ts: Date.now(), source: this.mode };
    this._emit('hal:scan', payload);
    if (this.kernel?.bus) this.kernel.bus.emit('BARCODE_SCANNED', payload);
    else this.kernel?.pkg?.broadcastEvent?.('BARCODE_SCANNED', payload);
    return payload;
  }

  async connectUSB(filters = []) {
    if (!navigator.usb) throw new Error('WebUSB not supported in this browser');
    const dev = await navigator.usb.requestDevice({ filters });
    await dev.open();
    if (dev.configuration === null) await dev.selectConfiguration(1);
    const iface = dev.configuration.interfaces[0];
    await dev.claimInterface(iface.interfaceNumber);
    const outEp = iface.alternate.endpoints.find((ep) => ep.direction === 'out')?.endpointNumber || 1;
    this.devices.usb = dev;
    this.devices.usbOutEndpoint = outEp;
    this._emit('hal:connected', { transport: 'webusb', name: dev.productName || 'USB Device' });
    return { ok: true, name: dev.productName };
  }

  async connectSerial(baudRate = 9600) {
    if (!navigator.serial) throw new Error('Web Serial not supported in this browser');
    const port = await navigator.serial.requestPort();
    await port.open({ baudRate });
    this.devices.serial = port;
    this.devices.serialWriter = port.writable.getWriter();
    this._emit('hal:connected', { transport: 'webserial', baudRate });
    return { ok: true, baudRate };
  }

  async connectBLE(serviceUuid = '000018f0-0000-1000-8000-00805f9b34fb', charUuid = '00002af1-0000-1000-8000-00805f9b34fb') {
    if (!navigator.bluetooth) throw new Error('Web Bluetooth not supported in this browser');
    const dev = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: [serviceUuid] });
    const server = await dev.gatt.connect();
    const svc = await server.getPrimaryService(serviceUuid);
    this.devices.bleChar = await svc.getCharacteristic(charUuid);
    this._emit('hal:connected', { transport: 'webble', name: dev.name || 'BLE Printer' });
    return { ok: true, name: dev.name };
  }

  connectWebSocket(url = 'ws://localhost:8088') {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.onopen = () => {
        this.devices.ws = ws;
        this._emit('hal:connected', { transport: 'websocket', url });
        resolve({ ok: true, url });
      };
      ws.onerror = () => reject(new Error(`WebSocket terminal bridge failed: ${url}`));
      ws.onmessage = (msg) => { try { this._emit('hal:ws-message', JSON.parse(msg.data)); } catch {} };
    });
  }

  async writeRawBytes(bytes) {
    const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (this.mode === 'emulator' || (!this.devices.usb && !this.devices.serialWriter && !this.devices.bleChar)) {
      this._emit('hal:raw-bytes', { hex: [...data].map((b) => b.toString(16).padStart(2, '0')).join(' '), len: data.length });
      return { emulated: true, bytes: data.length };
    }
    if (this.devices.usb?.opened) { await this.devices.usb.transferOut(this.devices.usbOutEndpoint || 1, data); return { transport: 'webusb', bytes: data.length }; }
    if (this.devices.serialWriter) { await this.devices.serialWriter.write(data); return { transport: 'webserial', bytes: data.length }; }
    if (this.devices.bleChar) {
      for (let i = 0; i < data.length; i += 20) await this.devices.bleChar.writeValue(data.slice(i, i + 20));
      return { transport: 'webble', bytes: data.length };
    }
    return { ok: false };
  }

  encodeEscPos({ header = 'OMNIVAULT POS', lines = [], footer = 'Thank you!', cut = true } = {}) {
    const enc = new TextEncoder();
    const text = `${header}\n${'-'.repeat(32)}\n${lines.join('\n')}\n${'-'.repeat(32)}\n${footer}\n\n\n`;
    return new Uint8Array([...ESC_INIT, ...enc.encode(text), ...(cut ? ESC_CUT : [])]);
  }

  async printReceipt(payload = {}) {
    const bytes = payload instanceof Uint8Array ? payload : this.encodeEscPos(payload);
    const res = await this.writeRawBytes(bytes);
    this._emit('hal:receipt-printed', { payload, res, ts: Date.now() });
    return { ok: true, ...res };
  }

  async kickCashDrawer(pin = 0) {
    const pulse = pin === 1 ? RJ11_KICK_PIN5 : RJ11_KICK_PIN2;
    const res = await this.writeRawBytes(pulse);
    this._emit('hal:drawer-kicked', { pin, pulseHex: '1B 70 ' + (pin === 1 ? '01' : '00'), ts: Date.now() });
    return { ok: true, ...res };
  }

  async updatePoleDisplay(line1 = '', line2 = '') {
    const l1 = String(line1).slice(0, 20).padEnd(20, ' ');
    const l2 = String(line2).slice(0, 20).padEnd(20, ' ');
    const res = await this.writeRawBytes(new Uint8Array([0x0c, ...new TextEncoder().encode(l1 + l2)]));
    this._emit('hal:pole-display', { line1: l1, line2: l2 });
    return { ok: true, ...res };
  }

  async chargeTerminal({ amount_cents, currency = 'USD', invoice_id = '', allow_partial = false }) {
    if (!Number.isSafeInteger(amount_cents) || amount_cents <= 0) throw new Error('Invalid integer amount_cents');
    const req = { reqId: `pay_${Date.now()}`, type: 'CHARGE', amount_cents, currency, invoice_id, allow_partial };
    if (this.mode === 'hardware' && this.devices.ws?.readyState === 1) this.devices.ws.send(JSON.stringify(req));
    if (typeof this.terminalHandler === 'function') return this.terminalHandler(req);
    return this._dispatchToEmulator(req, 15000);
  }

  async settleBatch({ business_date, expected_total_cents = 0 }) {
    const req = { reqId: `batch_${Date.now()}`, type: 'BATCH_SETTLE', business_date, expected_total_cents };
    if (typeof this.terminalHandler === 'function') return this.terminalHandler(req);
    return this._dispatchToEmulator(req, 15000);
  }

  _dispatchToEmulator(req) {
    this._emit('hal:terminal-req', req);
    document.querySelectorAll('iframe').forEach((f) => {
      try { f.contentWindow?.postMessage({ channel: 'HAL_EMULATOR_REQ', payload: req }, '*'); } catch {}
    });
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this._pendingReqs.delete(req.reqId);
        if (req.type === 'BATCH_SETTLE') {
          resolve({ status: 'settled', batch_id: `BAT_${Date.now().toString().slice(-6)}`, settled_cents: req.expected_total_cents, ts: Date.now() });
        } else {
          resolve({
            status: 'approved', approved_cents: req.amount_cents,
            payment_intent_id: `pi_sim_${Date.now()}`, card_brand: 'Visa', last4: '4242',
            auth_code: String(Math.floor(100000 + Math.random() * 899999)), entry_mode: 'emv_chip'
          });
        }
      }, this.emulatorConfig.latencyMs || 350);
      this._pendingReqs.set(req.reqId, { resolve, timer });
    });
  }

  async dispatch(target, cmd, data = {}) {
    if (target === 'printer' && cmd === 'print') return this.printReceipt(data);
    if (target === 'drawer' && cmd === 'kick') return this.kickCashDrawer(data.pin || 0);
    if (target === 'pole' && cmd === 'display') return this.updatePoleDisplay(data.line1, data.line2);
    if (target === 'terminal' && cmd === 'charge') return this.chargeTerminal(data);
    if (target === 'terminal' && cmd === 'settle') return this.settleBatch(data);
    if (target === 'scanner' && cmd === 'scan') return this.emitScan(data.code, data.symbology);
    if (target === 'scale' && cmd === 'read') return this.readScaleWeight();
    throw new Error(`Unsupported HAL command: ${target}.${cmd}`);
  }

  async resetAllTransports() {
    for (const { timer } of this._pendingReqs.values()) clearTimeout(timer);
    this._pendingReqs.clear();
    this._wedgeBuf = '';
    try { if (this.devices.serialWriter) this.devices.serialWriter.releaseLock(); } catch {}
    try { if (this.devices.serial) await this.devices.serial.close(); } catch {}
    try { if (this.devices.usb?.opened) await this.devices.usb.close(); } catch {}
    try { if (this.devices.ws) this.devices.ws.close(); } catch {}
    this.devices = { usb: null, serial: null, serialWriter: null, bleChar: null, ws: null };
    this._emit('hal:reset', { ts: Date.now() });
    return this.getStatus();
  }

  _emit(name, detail) { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(name, { detail })); }
}

export const halBridge = new HALBridge();
if (typeof window !== 'undefined') window.WebOS_HAL = halBridge;
export default halBridge;
