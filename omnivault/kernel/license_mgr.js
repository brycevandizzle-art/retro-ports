// kernel/license_mgr.js — OmniVault RBAC, Web Crypto AES-GCM Vault & Licensing

export const ROLES = Object.freeze({
  owner: { level: 3, label: 'Owner / Manager', permissions: ['*'] },
  clerk: { level: 2, label: 'Stock Clerk', permissions: ['inventory.read', 'inventory.write', 'orders.pick', 'transfers.create'] },
  cashier: { level: 1, label: 'Cashier', permissions: ['pos.checkout', 'pos.shift.own', 'inventory.read', 'customers.read'] }
});

export const DEMO_LIMITS = Object.freeze({ containers: 2, items: 25 });

const b64 = {
  enc: (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))),
  dec: (str) => Uint8Array.from(atob(str), (c) => c.charCodeAt(0))
};

export class LicenseManager {
  constructor() {
    this.kernel = null;
    this.session = { unlocked: false, userId: null, name: 'Locked', role: null, unlockedAt: 0 };
    this.entitlement = { tier: 'demo', pro: false, provider: null, licenseMask: null, verifiedAt: 0 };
    this.autoLockMs = 5 * 60 * 1000;
    this._lockTimer = null;
    this._deviceSecret = null;
  }

  async init(kernel) {
    this.kernel = kernel;
    await this._ensureDeviceSecret();
    await this._ensureDefaultUsers();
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

  async _deriveKey(passphrase, saltBytes, usages = ['encrypt', 'decrypt']) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: saltBytes, iterations: 100000, hash: 'SHA-256' },
      base,
      { name: 'AES-GCM', length: 256 },
      false,
      usages
    );
  }

  async hashPin(pin, saltStr = null) {
    if (!/^\d{4,8}$/.test(String(pin))) throw new Error('PIN must be 4-8 digits');
    const salt = saltStr ? b64.dec(saltStr) : crypto.getRandomValues(new Uint8Array(16));
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(pin)), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' }, base, 256);
    return { salt: b64.enc(salt), hash: b64.enc(bits) };
  }

  async encryptJson(obj, passphrase = this._deviceSecret) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await this._deriveKey(passphrase, salt);
    const pt = new TextEncoder().encode(JSON.stringify(obj));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, pt);
    return { v: 1, alg: 'PBKDF2-SHA256+AES-256-GCM', salt: b64.enc(salt), iv: b64.enc(iv), ct: b64.enc(ct) };
  }

  async decryptJson(envelope, passphrase = this._deviceSecret) {
    if (!envelope?.ct || !envelope?.iv || !envelope?.salt) throw new Error('Invalid encrypted envelope');
    const key = await this._deriveKey(passphrase, b64.dec(envelope.salt));
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64.dec(envelope.iv) }, key, b64.dec(envelope.ct));
    return JSON.parse(new TextDecoder().decode(pt));
  }

  async setSecret(id, value) {
    const encrypted = await this.encryptJson({ value, updatedAt: Date.now() });
    await this.kernel.vfs.putRecord('vault_secrets', { id: `sec_${id}`, ...encrypted });
    return true;
  }

  async getSecret(id) {
    const rec = await this.kernel.vfs.getRecord('vault_secrets', `sec_${id}`);
    if (!rec) return null;
    try { return (await this.decryptJson(rec)).value; } catch { return null; }
  }

  async _ensureDefaultUsers() {
    const existing = await this.getSecret('rbac_users');
    if (Array.isArray(existing) && existing.length) return;
    const ownerPin = await this.hashPin('0000');
    await this.setSecret('rbac_users', [
      { id: 'usr_owner', name: 'Owner', role: 'owner', ...ownerPin, mustChangePin: true, active: true }
    ]);
  }

  async listUsers() {
    const users = (await this.getSecret('rbac_users')) || [];
    return users.map(({ hash, salt, ...pub }) => pub);
  }

  async upsertUser({ id, name, role = 'cashier', pin, active = true }) {
    this.requireRole('owner');
    if (!ROLES[role]) throw new Error(`Invalid role: ${role}`);
    const users = (await this.getSecret('rbac_users')) || [];
    const uid = id || `usr_${Date.now()}`;
    const idx = users.findIndex((u) => u.id === uid);
    const pinData = pin ? await this.hashPin(pin) : (idx >= 0 ? { salt: users[idx].salt, hash: users[idx].hash } : null);
    if (!pinData) throw new Error('PIN required for new user');
    const record = { id: uid, name: String(name || role).trim(), role, ...pinData, mustChangePin: false, active };
    if (idx >= 0) users[idx] = record; else users.push(record);
    await this.setSecret('rbac_users', users);
    await this.kernel.vfs.appendAudit({ actor_id: this.session.userId, role: this.session.role, entity: 'rbac_users', entity_id: uid, action: 'upsert', after: { name: record.name, role } });
    return { id: uid, name: record.name, role, active };
  }

  async verifyPin(pin, requiredRole = null) {
    const users = (await this.getSecret('rbac_users')) || [];
    for (const u of users) {
      if (!u.active) continue;
      const check = await this.hashPin(pin, u.salt);
      if (check.hash === u.hash) {
        if (requiredRole && ROLES[u.role].level < ROLES[requiredRole].level) continue;
        return { ok: true, user: { id: u.id, name: u.name, role: u.role, mustChangePin: Boolean(u.mustChangePin) } };
      }
    }
    return { ok: false, error: requiredRole ? `Invalid PIN or requires ${requiredRole} role` : 'Invalid PIN' };
  }

  async loginWithPin(pin) {
    const res = await this.verifyPin(pin);
    if (!res.ok) return res;
    this.session = { unlocked: true, userId: res.user.id, name: res.user.name, role: res.user.role, mustChangePin: res.user.mustChangePin, unlockedAt: Date.now() };
    this._resetAutoLock();
    this._emit('os:session-changed', this.getSession());
    return { ok: true, session: this.getSession() };
  }

  lockSession(reason = 'manual') {
    clearTimeout(this._lockTimer);
    this.session = { unlocked: false, userId: null, name: 'Locked', role: null, unlockedAt: 0 };
    this._emit('os:session-locked', { reason });
    this._emit('os:session-changed', this.getSession());
  }

  getSession() { return { ...this.session }; }

  hasPermission(perm) {
    if (!this.session.unlocked || !this.session.role) return false;
    const perms = ROLES[this.session.role]?.permissions || [];
    return perms.includes('*') || perms.includes(perm);
  }

  requireRole(minRole = 'cashier') {
    if (!this.session.unlocked || !this.session.role) throw new Error('Session locked: PIN required');
    if (ROLES[this.session.role].level < ROLES[minRole].level) throw new Error(`Access denied: requires ${minRole}`);
    return true;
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
    let meta = {};
    if (provider === 'gumroad') {
      const body = new URLSearchParams({ product_id: productId, license_key: key, increment_uses_count: 'false' });
      const res = await fetch('https://api.gumroad.com/v2/licenses/verify', { method: 'POST', body });
      const data = await res.json();
      verified = Boolean(data.success && !data.purchase?.refunded && !data.purchase?.chargebacked);
      meta = { email: data.purchase?.email || null, uses: data.uses || 1 };
    } else if (provider === 'lemonsqueezy') {
      const res = await fetch('https://api.lemonsqueezy.com/v1/licenses/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ license_key: key, instance_name: this.kernel.vfs.getDeviceId() })
      });
      const data = await res.json();
      verified = Boolean(data.activated || data.valid);
      meta = { instanceId: data.instance?.id || null };
    } else {
      throw new Error(`Unsupported license provider: ${provider}`);
    }
    if (!verified) throw new Error('License verification failed or refunded');
    this.entitlement = {
      tier: 'pro', pro: true, provider,
      licenseMask: `${key.slice(0, 4)}••••${key.slice(-4)}`,
      verifiedAt: Date.now(), meta
    };
    await this.setSecret('license_entitlement', this.entitlement);
    this._emit('os:license-changed', this.getEntitlement());
    return this.getEntitlement();
  }

  async exportEncryptedBackup(passphrase) {
    if (!passphrase || passphrase.length < 6) throw new Error('Backup passphrase must be at least 6 characters');
    const vault = await this.kernel.vfs.exportVault();
    return { omnivault_backup: true, ...(await this.encryptJson(vault, passphrase)) };
  }

  async importEncryptedBackup(encryptedBundle, passphrase) {
    if (!encryptedBundle?.omnivault_backup) throw new Error('Invalid OmniVault encrypted backup file');
    const vault = await this.decryptJson(encryptedBundle, passphrase);
    await this.kernel.vfs.createSnapshot('pre_backup_restore');
    await this.kernel.vfs.importVault(vault);
    await this._loadEntitlement();
    return true;
  }

  _emit(name, detail) { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(name, { detail })); }
}

export const licenseMgr = new LicenseManager();
if (typeof window !== 'undefined') window.WebOS_License = licenseMgr;
export default licenseMgr;
