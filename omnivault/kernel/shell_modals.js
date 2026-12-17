// kernel/shell_modals.js (Part 1 of 2) — Setup Wizard, Demo Store & PIN Lockscreen

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export class ShellModals {
  constructor() {
    this.kernel = null;
    this.activeBackdrop = null;
  }

  init(kernel) {
    this.kernel = kernel;
    window.addEventListener('os:session-locked', () => this.showPinModal());
    return this;
  }

  close() {
    this.activeBackdrop?.remove();
    this.activeBackdrop = null;
  }

  _openModal(html) {
    this.close();
    const bd = document.createElement('div');
    bd.className = 'os-backdrop';
    bd.innerHTML = `<div class="os-modal">${html}</div>`;
    document.body.appendChild(bd);
    this.activeBackdrop = bd;
    return bd;
  }

  async checkFirstRun() {
    const profile = await this.kernel.vfs.read('/etc/store_profile.json');
    if (!profile?.content) {
      await this.kernel.license.loginWithPin('0000');
      this.showSetupWizard();
      return true;
    }
    const wal = await this.kernel.doctor.recoverCartWAL();
    if (wal?.cart?.lines?.length) {
      this.kernel.wm.notify('Crash Recovery Ready', `Recovered ${wal.cart.lines.length} item(s) in POS cart WAL.`, 'warn');
    }
    this.showPinModal();
    return false;
  }

  showSetupWizard() {
    let preset = 'retail';
    const bd = this._openModal(`
      <h2>🚀 OmniVault First-Launch Setup</h2>
      <p class="muted">Configure your workspace in under 3 minutes. Works 100% offline.</p>
      <label style="font-size:12px;font-weight:600">1. Choose Primary Workflow</label>
      <div class="os-preset-grid">
        <button class="os-preset-btn" data-p="collector"><strong>🏠 Home / Collector Vault</strong><div class="muted" style="margin:2px 0 0">Tote tracking, multi-layer photos, insurance PDF valuation</div></button>
        <button class="os-preset-btn" data-p="reseller"><strong>📦 eBay / Reseller Fulfillment</strong><div class="muted" style="margin:2px 0 0">Tote vault + CSV Order Bridge pick-lists &amp; shipping floor</div></button>
        <button class="os-preset-btn selected" data-p="retail"><strong>💳 Enterprise Retail POS + Warehouse</strong><div class="muted" style="margin:2px 0 0">Full POS Register, Blind Shift Close, Tax Engine, Vault &amp; Orders</div></button>
      </div>
      <label style="font-size:12px;font-weight:600">Store / Vault Name</label>
      <input class="os-field" id="wiz-name" value="OmniVault Flagship" />
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div><label style="font-size:12px;font-weight:600">Owner 4-Digit PIN</label><input class="os-field" id="wiz-pin" value="1234" maxlength="6" inputmode="numeric" /></div>
        <div><label style="font-size:12px;font-weight:600">Default Tax Rate (%)</label><input class="os-field" id="wiz-tax" value="8.25" /></div>
      </div>
      <label style="display:flex;align-items:center;gap:8px;font-size:13px;margin:4px 0 14px;cursor:pointer">
        <input type="checkbox" id="wiz-demo" checked /> Load Sample Demo Store Sandbox (2 Totes, 6 SKUs, 1 Order)
      </label>
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button class="os-pill primary" id="wiz-finish">Complete Setup &amp; Launch →</button>
      </div>`);

    bd.querySelectorAll('.os-preset-btn').forEach((b) => {
      b.onclick = () => {
        preset = b.dataset.p;
        bd.querySelectorAll('.os-preset-btn').forEach((x) => x.classList.toggle('selected', x === b));
      };
    });

    bd.querySelector('#wiz-finish').onclick = async () => {
      const storeName = bd.querySelector('#wiz-name').value.trim() || 'OmniVault Store';
      const pin = bd.querySelector('#wiz-pin').value.trim();
      const taxPct = parseFloat(bd.querySelector('#wiz-tax').value) || 0;
      const rateBps = Math.round(taxPct * 100);
      if (!/^\d{4,6}$/.test(pin)) return alert('Owner PIN must be 4-6 digits.');
      await this.kernel.license.upsertUser({ id: 'usr_owner', name: 'Owner', role: 'owner', pin });
      await this.kernel.license.loginWithPin(pin);
      const profile = { storeName, preset, currency: 'USD', defaultTaxBps: rateBps, taxInclusive: false, setupAt: Date.now() };
      await this.kernel.vfs.write('/etc/store_profile.json', JSON.stringify(profile, null, 2), 'application/json');
      if (bd.querySelector('#wiz-demo').checked) await this.loadSampleDemoStore();
      this.close();
      this.kernel.wm.notify('Workspace Ready', `${storeName} initialized (${preset}).`, 'info');
      const startApp = preset === 'retail' ? 'com.omnivault.pos' : 'com.omnivault.inventory';
      this.kernel.wm.openApp(startApp);
    };
  }

  async loadSampleDemoStore() {
    const vfs = this.kernel.vfs;
    const now = Date.now();
    await vfs.putRecord('zones', { id: 'zone_wh1', name: 'Main Warehouse', code: 'WH-A', created_at: now });
    await vfs.putRecord('racks', { id: 'rack_a1', zone_id: 'zone_wh1', name: 'Rack A1 (Electronics & Retro)', levels: 4 });
    await vfs.putRecord('containers', { id: 'tote_01', zone_id: 'zone_wh1', rack_id: 'rack_a1', name: 'Tote A1-01 (Handhelds)', barcode: 'TOTE-A1-01', fullness: 75, tags: ['Fragile'], photos: [] });
    await vfs.putRecord('containers', { id: 'tote_02', zone_id: 'zone_wh1', rack_id: 'rack_a1', name: 'Tote A1-02 (Retail Accessories)', barcode: 'TOTE-A1-02', fullness: 50, tags: [], photos: [] });

    const sampleItems = [
      { id: 'itm_101', container_id: 'tote_01', sku: 'GBC-ATOMIC-01', upc: '045496730819', name: 'Game Boy Color Atomic Purple', category: 'Collectibles', qty: 3, unit_cost_cents: 4200, est_resale_cents: 8500, retail_price_cents: 8999, tax_class: 'standard', status: 'in_storage', external_ids: { upc: '045496730819', ebay_sku: 'GBC-ATOMIC-01' }, valuation_history: [], seo_meta: {}, network_policy: { visibility: 'private' } },
      { id: 'itm_102', container_id: 'tote_01', sku: 'GBA-SP-101', upc: '045496715557', name: 'Game Boy Advance SP AGS-101', category: 'Collectibles', qty: 2, unit_cost_cents: 7500, est_resale_cents: 13500, retail_price_cents: 14500, tax_class: 'standard', status: 'in_storage', external_ids: { upc: '045496715557' }, valuation_history: [], seo_meta: {}, network_policy: { visibility: 'private' } },
      { id: 'itm_103', container_id: 'tote_02', sku: 'USBC-GAN-65W', upc: '880011223344', name: '65W GaN Fast USB-C Charger', category: 'Accessories', qty: 12, unit_cost_cents: 1150, est_resale_cents: 2499, retail_price_cents: 2999, tax_class: 'standard', status: 'on_floor', external_ids: { upc: '880011223344' }, valuation_history: [], seo_meta: {}, network_policy: { visibility: 'public', wholesale_price_cents: 1800 } },
      { id: 'itm_104', container_id: 'tote_02', sku: 'THERMAL-ROLL-80', upc: '880099887766', name: '80mm Thermal Receipt Paper (5-Pack)', category: 'Supplies', qty: 8, unit_cost_cents: 600, est_resale_cents: 1400, retail_price_cents: 1599, tax_class: 'standard', status: 'on_floor', external_ids: { upc: '880099887766' }, valuation_history: [], seo_meta: {}, network_policy: { visibility: 'private' } }
    ];
    for (const it of sampleItems) await vfs.putRecord('items', { ...it, updated_at: now });
    await vfs.putRecord('orders', { id: 'ord_ebay_9001', source: 'eBay', external_order_id: '14-09821-55210', buyer_name: 'Alex Mercer', sku: 'GBC-ATOMIC-01', item_id: 'itm_101', qty: 1, total_cents: 8999, marketplace_remitted_tax: true, stage: 'needs_pull', created_at: now });
    await vfs.appendAudit({ actor_id: 'system', entity: 'demo', entity_id: 'sandbox', action: 'load_sample_demo' });
    this.kernel.pkg.broadcastEvent('os:vfs-change', { op: 'demo-seed' });
    this.kernel.wm.notify('Demo Store Loaded', '2 Totes, 4 SKUs & 1 eBay Pick Order added.', 'info');
  }

  showPinModal() {
    let pin = '';
    const bd = this._openModal(`
      <h2>🔐 Operator PIN Unlock</h2>
      <p class="muted" id="pin-msg">Enter your 4–6 digit operator PIN (Default first-run: 0000).</p>
      <div class="os-pin-dots" id="pin-dots">••••</div>
      <div class="os-keypad" id="pin-pad">
        ${[1,2,3,4,5,6,7,8,9,'CLR',0,'OK'].map((k) => `<button data-k="${k}">${k}</button>`).join('')}
      </div>`);
    const dots = bd.querySelector('#pin-dots');
    const msg = bd.querySelector('#pin-msg');
    const render = () => { dots.textContent = pin ? '●'.repeat(pin.length) : '••••'; };
    const submit = async () => {
      if (pin.length < 4) { msg.textContent = 'Enter at least 4 digits.'; return; }
      const res = await this.kernel.license.loginWithPin(pin);
      if (res.ok) {
        this.kernel.audio?.play('chime');
        this.close();
      } else {
        this.kernel.audio?.play('error');
        msg.textContent = res.error || 'Invalid PIN';
        pin = ''; render();
      }
    };
    bd.querySelectorAll('#pin-pad button').forEach((b) => {
      b.onclick = () => {
        const k = b.dataset.k;
        if (k === 'CLR') pin = '';
        else if (k === 'OK') return submit();
        else if (pin.length < 6) pin += k;
        render();
      };
    });
    render();
  }
  // kernel/shell_modals.js (Part 2 of 2) — Append directly after Part 1

  async showDoctorModal() {
    const ent = this.kernel.license.getEntitlement();
    const updates = this.kernel.pkg.checkUpdates();
    const guide = this.kernel.doctor.getGuide();
    const bd = this._openModal(`
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
        <h2>🩺 SysDoctor, Security &amp; Backups</h2>
        <button class="os-pill" id="doc-close">✕</button>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px">
        <button class="os-pill primary" id="doc-reboot">🔌 Soft Reboot &amp; Unstick HW</button>
        <button class="os-pill" id="doc-bundle">📋 Support Bundle</button>
        <button class="os-pill" id="doc-demo">🧪 Load Demo Store</button>
        <button class="os-pill" id="doc-wizard">🧭 Setup Wizard</button>
      </div>
      <div id="doc-out" class="muted" style="padding:8px;background:var(--bg-elevated);border-radius:8px;margin-bottom:14px">System ready. Offline-first IndexedDB active.</div>

      <h3 style="font-size:14px;margin-bottom:6px">🔐 Encrypted Full-Vault Backup / Restore (AES-GCM)</h3>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">
        <input class="os-field" id="bak-pass" type="password" placeholder="Backup Passphrase (min 6 chars)" style="flex:1;margin:0" />
        <button class="os-pill" id="bak-export">⬇ Export Encrypted</button>
        <label class="os-pill" style="cursor:pointer">⬆ Restore<input type="file" id="bak-import" accept=".json" hidden /></label>
      </div>

      <h3 style="font-size:14px;margin-bottom:6px">🔑 License (${ent.pro ? 'PRO LIFETIME UNLOCKED' : 'FREE DEMO: 2 Containers / 25 Items'})</h3>
      <div style="display:grid;grid-template-columns:110px 1fr auto;gap:6px;margin-bottom:14px">
        <select class="os-field" id="lic-prov" style="margin:0"><option value="gumroad">Gumroad</option><option value="lemonsqueezy">LemonSqueezy</option></select>
        <input class="os-field" id="lic-key" placeholder="Enter Pro License Key" style="margin:0" />
        <button class="os-pill primary" id="lic-act">Activate</button>
      </div>

      <h3 style="font-size:14px;margin-bottom:6px">🔄 OTA Package Updates (${updates.length} available)</h3>
      <div style="display:flex;gap:8px;margin-bottom:14px">
        <button class="os-pill" id="ota-check">Check Manifest</button>
        <button class="os-pill warn" id="ota-rollback">↩ 1-Click Rollback</button>
      </div>

      <h3 style="font-size:14px;margin-bottom:6px">🛠 Offline Troubleshooting Guide</h3>
      <div style="display:flex;flex-direction:column;gap:8px">
        ${guide.map((g) => `
          <details style="background:var(--bg-elevated);padding:10px;border-radius:8px;border:1px solid var(--border)">
            <summary style="font-weight:600;font-size:13px;cursor:pointer">${esc(g.title)}</summary>
            <ol style="margin:8px 0 8px 18px;font-size:12px;color:var(--text-muted)">${g.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
            <button class="os-pill" data-diag="${esc(g.actionKey)}">${esc(g.actionLabel)}</button>
          </details>`).join('')}
      </div>`);

    const out = bd.querySelector('#doc-out');
    bd.querySelector('#doc-close').onclick = () => this.close();
    bd.querySelector('#doc-demo').onclick = async () => { await this.loadSampleDemoStore(); out.textContent = 'Sample Demo Store loaded.'; };
    bd.querySelector('#doc-wizard').onclick = () => this.showSetupWizard();
    bd.querySelector('#doc-reboot').onclick = async () => {
      const r = await this.kernel.doctor.softRebootHardware();
      out.textContent = `Hardware reset complete. Receipt chain: ${r.chain.ok ? 'VALID' : 'ERROR'} (${r.chain.count} receipts).`;
    };
    bd.querySelector('#doc-bundle').onclick = async () => {
      const bundle = await this.kernel.doctor.exportSupportBundle();
      this._downloadJson(bundle, `OmniVault_Support_Bundle_${Date.now()}.json`);
      out.textContent = 'Anonymized diagnostic support bundle downloaded.';
    };
    bd.querySelector('#bak-export').onclick = async () => {
      try {
        const pass = bd.querySelector('#bak-pass').value;
        const enc = await this.kernel.license.exportEncryptedBackup(pass);
        this._downloadJson(enc, `OmniVault_Encrypted_Backup_${new Date().toISOString().slice(0, 10)}.json`);
        out.textContent = 'Encrypted AES-GCM full-vault backup exported.';
      } catch (err) { out.textContent = `Backup error: ${err.message}`; }
    };
    bd.querySelector('#bak-import').onchange = async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const pass = bd.querySelector('#bak-pass').value;
        const json = JSON.parse(await f.text());
        await this.kernel.license.importEncryptedBackup(json, pass);
        out.textContent = 'Vault restored cleanly from encrypted backup!';
      } catch (err) { out.textContent = `Restore failed: ${err.message}`; }
    };
    bd.querySelector('#lic-act').onclick = async () => {
      try {
        const res = await this.kernel.license.activateLicense({
          provider: bd.querySelector('#lic-prov').value,
          licenseKey: bd.querySelector('#lic-key').value
        });
        out.textContent = `Pro License Active (${res.licenseMask})`;
      } catch (err) { out.textContent = `License error: ${err.message}`; }
    };
    bd.querySelector('#ota-check').onclick = async () => {
      await this.kernel.pkg.syncRegistry();
      const up = this.kernel.pkg.checkUpdates();
      out.textContent = up.length ? `Updates found: ${up.map((u) => `${u.id}@${u.next}`).join(', ')}` : 'All .wospkg modules are up to date.';
    };
    bd.querySelector('#ota-rollback').onclick = async () => {
      try {
        const snap = await this.kernel.pkg.rollbackLastUpdate();
        out.textContent = `Rolled back to snapshot ${snap}.`;
      } catch (err) { out.textContent = err.message; }
    };
    bd.querySelectorAll('[data-diag]').forEach((btn) => {
      btn.onclick = async () => {
        try {
          const res = await this.kernel.doctor.runDiagnostic(btn.dataset.diag);
          out.textContent = `Diagnostic [${btn.dataset.diag}]: ${JSON.stringify(res)}`;
        } catch (err) { out.textContent = `Diagnostic failed: ${err.message}`; }
      };
    });
  }

  showSyncModal() {
    const st = this.kernel.net.getStatus();
    const cfg = this.kernel.net.getConfig();
    const bd = this._openModal(`
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
        <h2>🔄 Local Wi-Fi &amp; Multi-Store Sync</h2>
        <button class="os-pill" id="syn-close">✕</button>
      </div>
      <p class="muted">Zero-config LAN BroadcastChannel + serverless WebRTC pairing (Back-Room Phone ↔ Counter Tablet) or encrypted WSS multi-store relay.</p>
      <div id="syn-status" style="padding:8px;background:var(--bg-elevated);border-radius:8px;font-size:12px;margin-bottom:12px">
        Online: ${st.online} | WebRTC: ${esc(st.rtcState)} | WSS Relay: ${esc(st.relayState)}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <button class="os-pill primary" id="syn-now">⚡ Flush Delta Queue Now</button>
        <button class="os-pill" id="syn-offer">1. Create LAN Offer Token</button>
        <button class="os-pill" id="syn-accept">2. Accept Offer → Answer</button>
        <button class="os-pill" id="syn-complete">3. Complete Pairing</button>
      </div>
      <textarea class="os-field" id="syn-tok" placeholder="Paste or copy WebRTC Offer/Answer token here..." style="height:76px;padding:8px"></textarea>
      <h3 style="font-size:14px;margin:8px 0 6px">🌐 Encrypted WSS Multi-Store Relay</h3>
      <input class="os-field" id="wss-url" placeholder="wss://relay.yourdomain.com" value="${esc(cfg.relayUrl || '')}" />
      <input class="os-field" id="wss-sec" type="password" placeholder="Shared Store Group Encryption Secret" />
      <button class="os-pill" id="wss-conn">Connect Encrypted Relay</button>`);

    const out = bd.querySelector('#syn-status');
    const tok = bd.querySelector('#syn-tok');
    bd.querySelector('#syn-close').onclick = () => this.close();
    bd.querySelector('#syn-now').onclick = async () => {
      const r = await this.kernel.net.syncNow();
      out.textContent = `Delta sync pushed ${r.pushed} change(s).`;
    };
    bd.querySelector('#syn-offer').onclick = async () => {
      tok.value = await this.kernel.net.createPairingOffer();
      out.textContent = 'Offer created! Copy token to second device and click "Accept Offer".';
    };
    bd.querySelector('#syn-accept').onclick = async () => {
      try {
        tok.value = await this.kernel.net.acceptPairingOffer(tok.value);
        out.textContent = 'Answer generated! Copy this answer token back to Device 1 and click "Complete Pairing".';
      } catch (err) { out.textContent = err.message; }
    };
    bd.querySelector('#syn-complete').onclick = async () => {
      try {
        await this.kernel.net.completePairingAnswer(tok.value);
        out.textContent = 'WebRTC LAN peer paired!';
      } catch (err) { out.textContent = err.message; }
    };
    bd.querySelector('#wss-conn').onclick = async () => {
      try {
        const url = bd.querySelector('#wss-url').value.trim();
        const secret = bd.querySelector('#wss-sec').value;
        await this.kernel.license.setSecret('wss_relay_url', url);
        await this.kernel.license.setSecret('wss_relay_key', secret);
        await this.kernel.net.connectRelay({ url, relaySecret: secret });
        out.textContent = 'Encrypted WSS Relay connected!';
      } catch (err) { out.textContent = `WSS error: ${err.message}`; }
    };
  }

  _downloadJson(obj, filename) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1200);
  }
}

export const shellModals = new ShellModals();
if (typeof window !== 'undefined') window.WebOS_Modals = shellModals;
export default shellModals;
