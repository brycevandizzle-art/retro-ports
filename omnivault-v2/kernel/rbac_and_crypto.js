/*
Copyright (c) 2026 Bryce VandeZande. All Rights Reserved.
PROPRIETARY AND CONFIDENTIAL.
This software, source code, architecture, and associated documentation are the exclusive intellectual property of Bryce VandeZande. Unauthorized copying, modification, distribution, reverse engineering, or commercial use of this file, via any medium, is strictly prohibited without express written permission from the copyright holder.
*/

// kernel/rbac_and_crypto.js (Part 1 of 2) — 5-Tier RBAC, AES-256-GCM & Zero-PCI Guard

import { RBAC_LEVELS, REASON_CODES } from './schema.js';

export const DEMO_LIMITS = Object.freeze({ containers: 2, items: 25 });

const b64 = {
  enc: (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))),
  dec: (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0))
};

export const PaymentGatewayAdapter = Object.freeze({
  sanitizeTokenResponse(raw = {}) {
    if (raw.pan || raw.cardNumber || raw.cvv || raw.cvc || raw.track1 || raw.track2) {
      throw new Error('ZERO-PCI VIOLATION: Raw PAN/CVV/Track data cannot enter PaymentGatewayAdapter');
    }
    const amountCents = Number.isSafeInteger(raw.approved_cents ?? raw.amountCents) ? (raw.approved_cents ?? raw.amountCents) : 0;
    return {
      status: String(raw.status || 'declined'),
      amountCents,
      last4: String(raw.last4 || '').replace(/\D/g, '').slice(-4),
      cardBrand: String(raw.card_brand || raw.cardBrand || 'Card').slice(0, 24),
      authCode: String(raw.auth_code || raw.authCode || '').slice(0, 16),
      processorToken: String(raw.payment_intent_id || raw.processorToken || '').slice(0, 96),
      entryMode: String(raw.entry_mode || raw.entryMode || 'emv_chip').slice(0, 24),
      reason: raw.reason ? String(raw.reason).slice(0, 120) : null
    };
  }
});

export class RBACAndCryptoManager {
  constructor() {
    this.kernel = null;
    this.session = { unlocked: false, userId: null, name: 'Locked', roleLevel: 0, roleKey: 'LOCKED', positions: [], unlockedAt: 0 };
    this.entitlement = { tier: 'demo', pro: false, provider: null, licenseMask: null, verifiedAt: 0 };
    this.autoLockMs = 5 * 60 * 1000;
    this._lockTimer = null;
    this._deviceSecret = null;
  }

  async init(kernel) {
    this.kernel = kernel;
    await this._ensureDeviceSecret();
    await this._ensureDefaultOwner();
    await this._loadEntitlement();
    this._bindActivityWatchers();
    return this;
  }

  async _ensureDeviceSecret() {
    const devId = this.kernel.vfs.getDeviceId();
    let pepperNode = await this.kernel.vfs.read('/etc/vault_pepper');
    if (!pepperNode?.content) {
      const rand = b64.enc(crypto.getRandomValues(new Uint8Array(32)));
      await this.kernel.vfs.write('/etc/vault_pepper', rand, 'text/plain');
      pepperNode = { content: rand };
    }
    this._deviceSecret = `${devId}::${pepperNode.content}`;
  }

  async _deriveKey(passphrase, saltBytes) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
    );
  }

  async hashPin(pin, saltStr = null) {
    if (!/^\d{4,8}$/.test(String(pin))) throw new Error('PIN must be 4–8 digits');
    const salt = saltStr ? b64.dec(saltStr) : crypto.getRandomValues(new Uint8Array(16));
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(pin)), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, base, 256);
    return { pinSalt: b64.enc(salt), pinHash: b64.enc(bits) };
  }

  async encryptJson(obj, passphrase = this._deviceSecret) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await this._deriveKey(passphrase, salt);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
    return { v: 2, alg: 'PBKDF2-SHA256+AES-256-GCM', salt: b64.enc(salt), iv: b64.enc(iv), ct: b64.enc(ct) };
  }

  async decryptJson(envelope, passphrase = this._deviceSecret) {
    if (!envelope?.ct || !envelope?.iv || !envelope?.salt) throw new Error('Invalid encrypted envelope');
    const key = await this._deriveKey(passphrase, b64.dec(envelope.salt));
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64.dec(envelope.iv) }, key, b64.dec(envelope.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  }

  async setSecret(id, value) {
    const encrypted = await this.encryptJson({ value, updatedAt: Date.now() });
    await this.kernel.vfs.putRecord('vault_secrets', { id: `sec_${id}`, ...encrypted }, { silent: true });
    return true;
  }

  async getSecret(id) {
    const rec = await this.kernel.vfs.getRecord('vault_secrets', `sec_${id}`);
    if (!rec) return null;
    try { return (await this.decryptJson(rec)).value; } catch { return null; }
  }

  async _ensureDefaultOwner() {
    const users = await this.kernel.vfs.getAllRecords('users');
    if (users.length) return;
    const pinData = await this.hashPin('0000');
    await this.kernel.vfs.putRecord('users', {
      id: 'usr_owner', name: 'Owner Admin', roleLevel: 5, positions: ['Owner', 'Manager', 'Cashier'],
      ...pinData, inStoreRateCents: 0, onRoadRateCents: 0, mileageRateCents: 0, tipPoolWeightBps: 0,
      mustChangePin: true, active: true, createdAt: Date.now()
    }, { silent: true });
  }

  async upsertUser(data) {
    this.requireLevel(4);
    const lvl = Number(data.roleLevel || 2);
    if (!RBAC_LEVELS[lvl]) throw new Error(`Invalid RBAC level: ${lvl}`);
    if (lvl === 5 && this.session.roleLevel < 5 && this.session.userId !== 'usr_owner') {
      throw new Error('Only Level 5 Owner/IT Admin can create or edit Level 5 accounts');
    }
    const uid = data.id || `usr_${Date.now()}`;
    const prev = await this.kernel.vfs.getRecord('users', uid);
    const pinData = data.pin ? await this.hashPin(data.pin) : (prev ? { pinSalt: prev.pinSalt, pinHash: prev.pinHash } : null);
    if (!pinData) throw new Error('PIN required for new user');
    const rec = {
      ...(prev || {}),
      id: uid,
      name: String(data.name || 'Staff').trim(),
      roleLevel: lvl,
      positions: Array.isArray(data.positions) ? data.positions : (prev?.positions || [RBAC_LEVELS[lvl].label]),
      ...pinData,
      inStoreRateCents: Number.isSafeInteger(data.inStoreRateCents) ? data.inStoreRateCents : (prev?.inStoreRateCents || 1500),
      onRoadRateCents: Number.isSafeInteger(data.onRoadRateCents) ? data.onRoadRateCents : (prev?.onRoadRateCents || 1000),
      mileageRateCents: Number.isSafeInteger(data.mileageRateCents) ? data.mileageRateCents : (prev?.mileageRateCents || 45),
      tipPoolWeightBps: Number.isSafeInteger(data.tipPoolWeightBps) ? data.tipPoolWeightBps : (prev?.tipPoolWeightBps || 10000),
      mustChangePin: false,
      active: data.active !== false
    };
    await this.kernel.vfs.putRecord('users', rec);
    await this.kernel.vfs.appendAudit({
      userId: this.session.userId || 'system', approverId: this.session.userId,
      reasonCode: 'USER_ADMIN', entity: 'users', entity_id: uid, action: 'upsert_user',
      after: { name: rec.name, roleLevel: rec.roleLevel, active: rec.active }
    });
    return { id: rec.id, name: rec.name, roleLevel: rec.roleLevel, positions: rec.positions, active: rec.active };
  }

  async verifyPin(pin, minLevel = 1) {
    const users = await this.kernel.vfs.getAllRecords('users');
    for (const u of users) {
      if (!u.active) continue;
      const check = await this.hashPin(pin, u.pinSalt);
      if (check.pinHash === u.pinHash) {
        if ((u.roleLevel || 1) < minLevel) continue;
        return {
          ok: true,
          user: { id: u.id, name: u.name, roleLevel: u.roleLevel, roleKey: RBAC_LEVELS[u.roleLevel].key, positions: u.positions || [], mustChangePin: Boolean(u.mustChangePin) }
        };
      }
    }
    return { ok: false, error: minLevel > 1 ? `Invalid PIN or requires Level ${minLevel}+ (${RBAC_LEVELS[minLevel]?.label})` : 'Invalid PIN' };
  }
  /*
Copyright (c) 2026 Bryce VandeZande. All Rights Reserved.
PROPRIETARY AND CONFIDENTIAL.
This software, source code, architecture, and associated documentation are the exclusive intellectual property of Bryce VandeZande. Unauthorized copying, modification, distribution, reverse engineering, or commercial use of this file, via any medium, is strictly prohibited without express written permission from the copyright holder.
*/

// kernel/rbac_and_crypto.js (Part 2 of 2) — Append directly after Part 1

  async loginWithPin(pin) {
    const res = await this.verifyPin(pin, 1);
    if (!res.ok) return res;
    this.session = {
      unlocked: true, userId: res.user.id, name: res.user.name,
      roleLevel: res.user.roleLevel, roleKey: res.user.roleKey,
      role: res.user.roleLevel >= 4 ? 'owner' : (res.user.roleLevel === 3 ? 'clerk' : 'cashier'),
      positions: res.user.positions, mustChangePin: res.user.mustChangePin, unlockedAt: Date.now()
    };
    this._resetAutoLock();
    this._emit('os:session-changed', this.getSession());
    return { ok: true, session: this.getSession() };
  }

  async switchUserByPin(pin) {
    const prevUser = this.session.userId;
    const res = await this.loginWithPin(pin);
    if (res.ok) {
      await this.kernel.vfs.appendAudit({
        userId: res.session.userId, approverId: res.session.userId,
        reasonCode: 'FAST_PIN_SWITCH', entity: 'session', entity_id: res.session.userId,
        action: 'switch_user', before: { userId: prevUser }, after: { userId: res.session.userId, roleLevel: res.session.roleLevel }
      });
    }
    return res;
  }

  lockSession(reason = 'manual') {
    clearTimeout(this._lockTimer);
    this.session = { unlocked: false, userId: null, name: 'Locked', roleLevel: 0, roleKey: 'LOCKED', role: null, positions: [], unlockedAt: 0 };
    this._emit('os:session-locked', { reason });
    this._emit('os:session-changed', this.getSession());
  }

  getSession() { return { ...this.session }; }
  getRoleLevel() { return this.session.unlocked ? (this.session.roleLevel || 0) : 0; }

  requireLevel(minLevel = 1) {
    if (!this.session.unlocked) throw new Error('Session locked: PIN required');
    if ((this.session.roleLevel || 0) < minLevel) {
      throw new Error(`RBAC 403: Requires Level ${minLevel}+ (${RBAC_LEVELS[minLevel]?.label || ''})`);
    }
    return true;
  }

  async requestOverride({ minLevel = 3, action = 'restricted_action', entity = 'pos', entityId = '', defaultReason = 'MANAGER_COMP', requireReason = true } = {}) {
    if (!this.session.unlocked) throw new Error('Session locked');
    const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const alreadyAuthorized = this.session.roleLevel >= minLevel;

    return new Promise((resolve) => {
      const bd = document.createElement('div');
      bd.className = 'os-backdrop';
      bd.style.zIndex = '9998';
      let pin = '';
      bd.innerHTML = `<div class="os-modal" style="max-width:410px">
        <h2>🔐 ${alreadyAuthorized ? 'Reason Code Required' : `Level ${minLevel}+ PIN Override`}</h2>
        <p class="muted">Action: <strong>${esc(action)}</strong> · Operator: ${esc(this.session.name)} (L${this.session.roleLevel})</p>
        <label style="font-size:12px;font-weight:600">Audit Reason Code</label>
        <select class="os-field" id="ovr-reason">${REASON_CODES.map((c) => `<option value="${c}" ${c === defaultReason ? 'selected' : ''}>${c}</option>`).join('')}</select>
        ${alreadyAuthorized ? '' : `
          <div class="os-pin-dots" id="ovr-dots">••••</div>
          <div class="os-keypad" id="ovr-pad">${[1,2,3,4,5,6,7,8,9,'CLR',0,'OK'].map((k) => `<button type="button" data-k="${k}">${k}</button>`).join('')}</div>
        `}
        <div id="ovr-err" style="color:var(--danger);font-size:12px;margin-top:8px;min-height:16px"></div>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px">
          <button type="button" class="os-pill" id="ovr-cancel">Cancel</button>
          ${alreadyAuthorized ? `<button type="button" class="os-pill primary" id="ovr-confirm">Confirm &amp; Log</button>` : ''}
        </div></div>`;
      document.body.appendChild(bd);

      const finish = async (approved, approver = null, reasonCode = defaultReason) => {
        bd.remove();
        if (approved) {
          await this.kernel.vfs.appendAudit({
            userId: this.session.userId, approverId: approver?.id || this.session.userId,
            reasonCode, entity, entity_id: entityId || action, action: `override:${action}`
          });
          resolve({ approved: true, userId: this.session.userId, approverId: approver?.id || this.session.userId, approverName: approver?.name || this.session.name, reasonCode, timestamp: Date.now() });
        } else {
          resolve({ approved: false, reasonCode });
        }
      };

      bd.querySelector('#ovr-cancel').onclick = () => finish(false);
      if (alreadyAuthorized && !requireReason) return finish(true, { id: this.session.userId, name: this.session.name }, defaultReason);
      if (alreadyAuthorized) {
        bd.querySelector('#ovr-confirm').onclick = () => finish(true, { id: this.session.userId, name: this.session.name }, bd.querySelector('#ovr-reason').value);
        return;
      }

      const dots = bd.querySelector('#ovr-dots');
      const err = bd.querySelector('#ovr-err');
      const submitPin = async () => {
        const check = await this.verifyPin(pin, minLevel);
        if (check.ok) {
          this.kernel.audio?.play('chime');
          await finish(true, check.user, bd.querySelector('#ovr-reason').value);
        } else {
          this.kernel.audio?.play('error');
          err.textContent = check.error;
          pin = ''; dots.textContent = '••••';
        }
      };
      bd.querySelectorAll('#ovr-pad button').forEach((b) => {
        b.onclick = () => {
          const k = b.dataset.k;
          if (k === 'CLR') pin = '';
          else if (k === 'OK') return submitPin();
          else if (pin.length < 6) pin += k;
          dots.textContent = pin ? '●'.repeat(pin.length) : '••••';
        };
      });
    });
  }

  setAutoLockMinutes(mins = 5) {
    this.autoLockMs = Math.max(1, Number(mins) || 5) * 60 * 1000;
    if (this.session.unlocked) this._resetAutoLock();
  }

  _resetAutoLock() {
    clearTimeout(this._lockTimer);
    if (this.session.unlocked) this._lockTimer = setTimeout(() => this.lockSession('timeout'), this.autoLockMs);
  }

  _bindActivityWatchers() {
    if (typeof window === 'undefined') return;
    const bump = () => { if (this.session.unlocked) this._resetAutoLock(); };
    ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, bump, { passive: true }));
  }

  async _loadEntitlement() {
    const cached = await this.getSecret('license_entitlement');
    if (cached?.pro) this.entitlement = cached;
  }

  getEntitlement() { return { ...this.entitlement, limits: this.entitlement.pro ? null : DEMO_LIMITS }; }

  async checkDemoLimit(storeName, currentCount = null) {
    if (this.entitlement.pro) return { allowed: true, tier: 'pro' };
    const limit = DEMO_LIMITS[storeName];
    if (!limit) return { allowed: true, tier: 'demo' };
    const count = currentCount ?? (await this.kernel.vfs.getAllRecords(storeName)).length;
    return { allowed: count < limit, count, limit, tier: 'demo' };
  }

  async activateLicense({ provider = 'gumroad', licenseKey, productId = '' }) {
    const key = String(licenseKey || '').trim();
    if (!key) throw new Error('License key is required');
    let verified = false;
    if (provider === 'gumroad') {
      const res = await fetch('https://api.gumroad.com/v2/licenses/verify', { method: 'POST', body: new URLSearchParams({ product_id: productId, license_key: key, increment_uses_count: 'false' }) });
      const data = await res.json();
      verified = Boolean(data.success && !data.purchase?.refunded && !data.purchase?.chargebacked);
    } else if (provider === 'lemonsqueezy') {
      const res = await fetch('https://api.lemonsqueezy.com/v1/licenses/activate', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ license_key: key, instance_name: this.kernel.vfs.getDeviceId() })
      });
      const data = await res.json();
      verified = Boolean(data.activated || data.valid);
    } else throw new Error(`Unsupported provider: ${provider}`);
    if (!verified) throw new Error('License verification failed or refunded');
    this.entitlement = { tier: 'pro', pro: true, provider, licenseMask: `${key.slice(0, 4)}••••${key.slice(-4)}`, verifiedAt: Date.now() };
    await this.setSecret('license_entitlement', this.entitlement);
    this._emit('os:license-changed', this.getEntitlement());
    return this.getEntitlement();
  }

  async exportEncryptedBackup(passphrase) {
    this.requireLevel(4);
    if (!passphrase || passphrase.length < 6) throw new Error('Backup passphrase must be at least 6 characters');
    return { omnivault_backup: true, ...(await this.encryptJson(await this.kernel.vfs.exportVault(), passphrase)) };
  }

  async importEncryptedBackup(encryptedBundle, passphrase) {
    if (!encryptedBundle?.omnivault_backup) throw new Error('Invalid encrypted backup file');
    const vault = await this.decryptJson(encryptedBundle, passphrase);
    await this.kernel.vfs.createSnapshot('pre_backup_restore');
    await this.kernel.vfs.importVault(vault);
    await this._loadEntitlement();
    return true;
  }

  _emit(name, detail) { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(name, { detail })); }
}

export const rbacManager = new RBACAndCryptoManager();
export const licenseMgr = rbacManager;
if (typeof window !== 'undefined') { window.WebOS_RBAC = rbacManager; window.WebOS_License = rbacManager; }
export default rbacManager;
