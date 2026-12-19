/*
Copyright (c) 2026 Bryce VandeZande. All Rights Reserved.
PROPRIETARY AND CONFIDENTIAL.
This software, source code, architecture, and associated documentation are the exclusive intellectual property of Bryce VandeZande. Unauthorized copying, modification, distribution, reverse engineering, or commercial use of this file, via any medium, is strictly prohibited without express written permission from the copyright holder.
*/

// kernel/shell_modals.js (Part 1 of 2) — Polymorphic Wizard, Demo Seeder & PIN Switch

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
    const bd = this._openModal(`
      <h2>🚀 OmniVault Supreme — Industry Setup</h2>
      <p class="muted">Combine one or more business presets below. Everything runs local-first &amp; offline.</p>
      <label style="font-size:12px;font-weight:600">Select Active Industry Modules (Combinable)</label>
      <div class="os-preset-grid" id="wiz-industries">
        <label class="os-preset-btn selected"><input type="checkbox" value="restaurant_pizza" checked /> <strong>🍕 Restaurant / Pizza / KDS</strong> <span class="muted">Makeline codes, BOM recipes, Hold/Fire courses, Driver FIFO</span></label>
        <label class="os-preset-btn selected"><input type="checkbox" value="bar_nightclub" checked /> <strong>🍸 Bar / Nightclub</strong> <span class="muted">Liquid yield pours, bottle tare weights, repeat rounds, tabs</span></label>
        <label class="os-preset-btn selected"><input type="checkbox" value="retail_apparel" checked /> <strong>👕 Retail / Clothing / Bulk</strong> <span class="muted">Size/color variant matrices, scale weight-by-tare</span></label>
        <label class="os-preset-btn"><input type="checkbox" value="metered_entertainment" /> <strong>🎳 Bowling / Pool / Rentals</strong> <span class="muted">Live metered lane/table timers &amp; gear rentals</span></label>
        <label class="os-preset-btn"><input type="checkbox" value="ebay_ecommerce" checked /> <strong>📦 eBay / E-Commerce Vault</strong> <span class="muted">4-tier totes, CSV order bridge, insurance valuation</span></label>
      </div>
      <label style="font-size:12px;font-weight:600">Business Name</label>
      <input class="os-field" id="wiz-name" value="OmniVault Supreme Flagship" />
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div><label style="font-size:12px;font-weight:600">Level 5 Owner PIN</label><input class="os-field" id="wiz-pin" value="1234" maxlength="6" inputmode="numeric" /></div>
        <div><label style="font-size:12px;font-weight:600">Default Tax Rate (%)</label><input class="os-field" id="wiz-tax" value="8.25" /></div>
      </div>
      <label style="display:flex;align-items:center;gap:8px;font-size:13px;margin:4px 0 14px;cursor:pointer">
        <input type="checkbox" id="wiz-demo" checked /> Load Supreme Demo Sandbox (5 Staff PINs, 5 Archetypes, Tables &amp; KDS)
      </label>
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button class="os-pill primary" id="wiz-finish">Complete Setup &amp; Boot →</button>
      </div>`);

    bd.querySelectorAll('#wiz-industries input').forEach((chk) => {
      chk.onchange = () => chk.closest('.os-preset-btn').classList.toggle('selected', chk.checked);
    });

    bd.querySelector('#wiz-finish').onclick = async () => {
      const industries = [...bd.querySelectorAll('#wiz-industries input:checked')].map((c) => c.value);
      const storeName = bd.querySelector('#wiz-name').value.trim() || 'OmniVault Store';
      const pin = bd.querySelector('#wiz-pin').value.trim();
      const rateBps = Math.round((parseFloat(bd.querySelector('#wiz-tax').value) || 0) * 100);
      if (!/^\d{4,6}$/.test(pin)) return alert('Owner PIN must be 4–6 digits.');
      await this.kernel.license.upsertUser({ id: 'usr_owner', name: 'Owner Admin', roleLevel: 5, positions: ['Owner', 'IT Admin'], pin });
      await this.kernel.license.loginWithPin(pin);
      const profile = { storeName, industries: industries.length ? industries : ['retail_apparel'], currency: 'USD', defaultTaxBps: rateBps, taxInclusive: false, setupAt: Date.now() };
      await this.kernel.vfs.write('/etc/store_profile.json', JSON.stringify(profile, null, 2), 'application/json');
      if (bd.querySelector('#wiz-demo').checked) await this.loadSampleDemoStore();
      this.close();
      this.kernel.wm.notify('Supreme OS Ready', `${storeName} configured.`, 'info');
      this.kernel.wm.renderLauncher();
    };
  }

  async loadSampleDemoStore() {
    const vfs = this.kernel.vfs;
    const lic = this.kernel.license;
    const now = Date.now();
    // Seed L1-L4 Staff Accounts (L5 Owner already set)
    await lic.upsertUser({ id: 'usr_mgr', name: 'Maya (Mgr)', roleLevel: 4, positions: ['Manager'], pin: '4444', inStoreRateCents: 2800 });
    await lic.upsertUser({ id: 'usr_lead', name: 'Alex (Expo)', roleLevel: 3, positions: ['Shift Lead', 'Expo'], pin: '3333', inStoreRateCents: 2100 });
    await lic.upsertUser({ id: 'usr_srv', name: 'Sam (Server)', roleLevel: 2, positions: ['Server', 'Cashier'], pin: '2222', inStoreRateCents: 1500, tipPoolWeightBps: 10000 });
    await lic.upsertUser({ id: 'usr_drv', name: 'Devon (Driver)', roleLevel: 1, positions: ['Driver', 'Prep'], pin: '1111', inStoreRateCents: 1400, onRoadRateCents: 950, mileageRateCents: 55 });

    await vfs.putRecord('zones', { id: 'zone_main', name: 'Main Kitchen & Floor', code: 'MAIN', created_at: now });
    await vfs.putRecord('racks', { id: 'rack_k1', zone_id: 'zone_main', name: 'Walk-In & Dry Storage' });
    await vfs.putRecord('containers', { id: 'tote_01', zone_id: 'zone_main', rack_id: 'rack_k1', name: 'Makeline & Walk-In', barcode: 'TOTE-MAIN-01', fullness: 75, tags: [] });
    await vfs.putRecord('containers', { id: 'tote_02', zone_id: 'zone_main', rack_id: 'rack_k1', name: 'Bar & Retail Vault', barcode: 'TOTE-BAR-01', fullness: 60, tags: ['Fragile'] });

    const demoItems = [
      { id: 'ing_dough', container_id: 'tote_01', archetype: 'recipe_bom', fullName: '14" Pizza Dough Ball', posShortName: '14" Dough', kdsCode: 'DG14', name: '14" Pizza Dough Ball', category: 'Ingredient', sku: 'ING-DG14', qty: 40, subUnitQty: 40, subUnitName: 'balls', unit_cost_cents: 85, retail_price_cents: 0, taxBucket: 'exempt' },
      { id: 'ing_pep', container_id: 'tote_01', archetype: 'recipe_bom', fullName: 'Sliced Pepperoni (oz)', posShortName: 'Pepperoni', kdsCode: 'PE', name: 'Sliced Pepperoni (oz)', category: 'Ingredient', sku: 'ING-PEP', qty: 10, subUnitQty: 320, subUnitName: 'oz', unit_cost_cents: 22, retail_price_cents: 150, taxBucket: 'food' },
      { id: 'ing_saus', container_id: 'tote_01', archetype: 'recipe_bom', fullName: 'Italian Sausage (oz)', posShortName: 'Ital Saus', kdsCode: 'IT', name: 'Italian Sausage (oz)', category: 'Ingredient', sku: 'ING-SAUS', qty: 10, subUnitQty: 240, subUnitName: 'oz', unit_cost_cents: 26, retail_price_cents: 175, taxBucket: 'food' },
      { id: 'menu_pep_piz', container_id: 'tote_01', archetype: 'recipe_bom', fullName: '14" Classic Pepperoni Pizza', posShortName: '14" Pep Pizza', kdsCode: '14-PE', name: '14" Classic Pepperoni Pizza', category: 'Pizza', sku: 'PIZ-14-PE', qty: 99, unit_cost_cents: 345, est_resale_cents: 1899, retail_price_cents: 1899, taxBucket: 'food', station: 'makeline' },
      { id: 'bar_bourbon', container_id: 'tote_02', archetype: 'liquid_yield', fullName: 'Craft Bourbon (1.5oz Pour)', posShortName: 'Bourbon 1.5oz', kdsCode: 'BRB', name: 'Craft Bourbon (1.5oz Pour)', category: 'Bar', sku: 'BAR-BRB-750', qty: 4, subUnitQty: 750, subUnitName: 'ml', tareConfig: { emptyTareGrams: 460, fullWeightGrams: 1185, pourYieldMl: 44 }, unit_cost_cents: 210, retail_price_cents: 1200, taxBucket: 'alcohol', station: 'bar' },
      { id: 'ret_hoodie', container_id: 'tote_02', archetype: 'discrete_variant', fullName: 'OmniVault Heavyweight Hoodie', posShortName: 'OV Hoodie', kdsCode: 'HD-BLK', name: 'OmniVault Heavyweight Hoodie', category: 'Apparel', sku: 'APP-OV-BLK-L', upc: '880011223344', qty: 14, unit_cost_cents: 1800, est_resale_cents: 4500, retail_price_cents: 4999, taxBucket: 'retail', variants: ['S', 'M', 'L', 'XL'], external_ids: { ebay_sku: 'APP-OV-BLK-L' } },
      { id: 'rent_lane1', container_id: 'tote_02', archetype: 'metered_rental', fullName: 'Bowling Lane Hourly Rental', posShortName: 'Lane Rental', kdsCode: 'LANE', name: 'Bowling Lane Hourly Rental', category: 'Entertainment', sku: 'RENT-LANE', qty: 1, rentalConfig: { rateCentsPerMin: 75, gearFeeCents: 450 }, unit_cost_cents: 0, retail_price_cents: 4500, taxBucket: 'entertainment' },
      { id: 'bulk_coffee', container_id: 'tote_02', archetype: 'bulk_tare', fullName: 'Artisan Roast Coffee (Bulk g)', posShortName: 'Bulk Coffee', kdsCode: 'COFF', name: 'Artisan Roast Coffee (Bulk g)', category: 'Bulk', sku: 'BLK-COFF', qty: 5, subUnitQty: 4500, subUnitName: 'g', tareConfig: { emptyTareGrams: 35, pricePerGramCents: 4 }, unit_cost_cents: 1, retail_price_cents: 1800, taxBucket: 'food' }
    ];
    for (const it of demoItems) await vfs.putRecord('items', { ...it, updated_at: now });
    await vfs.putRecord('recipes_bom', { id: 'bom_pep', parent_item_id: 'menu_pep_piz', ingredients: [{ itemId: 'ing_dough', kdsCode: 'DG14', subUnits: 1 }, { itemId: 'ing_pep', kdsCode: 'PE', subUnits: 5 }] });
    await vfs.putRecord('floor_tables', { id: 'tbl_1', zone: 'Dining', label: 'Table 1', kind: 'table', seats: 4, status: 'open', activeOrderId: null });
    await vfs.putRecord('floor_tables', { id: 'tbl_2', zone: 'Bar', label: 'Bar Tab 1', kind: 'bar', seats: 2, status: 'open', activeOrderId: null });
    await vfs.putRecord('floor_tables', { id: 'lane_01', zone: 'Arcade/Lanes', label: 'Lane 01', kind: 'lane', seats: 6, status: 'open', timer: { running: false, startedAt: 0, accumulatedMs: 0, rateCentsPerMin: 75 } });
    await vfs.putRecord('driver_queue', { id: 'dq_devon', driverId: 'usr_drv', driverName: 'Devon (Driver)', queuedAt: now, status: 'queued', orderIds: [], mileageTenths: 0 });
    this.kernel.bus.emit('os:vfs-change', { op: 'demo-seed' });
    this.kernel.wm.notify('Supreme Demo Loaded', 'PINs: 1111(L1), 2222(L2), 3333(L3), 4444(L4).', 'info');
  }

  showPinModal() {
    let pin = '';
    const bd = this._openModal(`
      <h2>🔐 Fast Operator PIN Switch</h2>
      <p class="muted" id="pin-msg">Enter 4–6 digit PIN (Demo PINs: 1111=L1, 2222=L2, 3333=L3, 4444=L4, Owner=Your PIN).</p>
      <div class="os-pin-dots" id="pin-dots">••••</div>
      <div class="os-keypad" id="pin-pad">${[1,2,3,4,5,6,7,8,9,'CLR',0,'OK'].map((k) => `<button data-k="${k}">${k}</button>`).join('')}</div>`);
    const dots = bd.querySelector('#pin-dots'), msg = bd.querySelector('#pin-msg');
    const submit = async () => {
      const res = await this.kernel.license.switchUserByPin(pin);
      if (res.ok) { this.kernel.audio?.play('chime'); this.close(); }
      else { this.kernel.audio?.play('error'); msg.textContent = res.error || 'Invalid PIN'; pin = ''; dots.textContent = '••••'; }
    };
    bd.querySelectorAll('#pin-pad button').forEach((b) => {
      b.onclick = () => {
        const k = b.dataset.k;
        if (k === 'CLR') pin = ''; else if (k === 'OK') return submit(); else if (pin.length < 6) pin += k;
        dots.textContent = pin ? '●'.repeat(pin.length) : '••••';
      };
    });
  }
  /*
Copyright (c) 2026 Bryce VandeZande. All Rights Reserved.
PROPRIETARY AND CONFIDENTIAL.
This software, source code, architecture, and associated documentation are the exclusive intellectual property of Bryce VandeZande. Unauthorized copying, modification, distribution, reverse engineering, or commercial use of this file, via any medium, is strictly prohibited without express written permission from the copyright holder.
*/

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
        <button class="os-pill primary" id="doc-reboot">🔌 Soft Reboot HAL</button>
        <button class="os-pill" id="doc-chains">🔐 Verify Dual SHA-256</button>
        <button class="os-pill" id="doc-bundle">📋 Support Bundle</button>
        <button class="os-pill" id="doc-demo">🧪 Demo Sandbox</button>
        <button class="os-pill" id="doc-wizard">🧭 Industry Wizard</button>
      </div>
      <div id="doc-out" class="muted" style="padding:8px;background:var(--bg-elevated);border-radius:8px;margin-bottom:14px">System ready. Zero-Trust DTO &amp; Dual SHA-256 active.</div>

      <h3 style="font-size:14px;margin-bottom:6px">🔐 Encrypted Full-Vault Backup / Restore (AES-256-GCM)</h3>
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
    bd.querySelector('#doc-demo').onclick = async () => { await this.loadSampleDemoStore(); out.textContent = 'Supreme Demo Store seeded.'; };
    bd.querySelector('#doc-wizard').onclick = () => this.showSetupWizard();
    bd.querySelector('#doc-chains').onclick = async () => {
      const [rcp, aud] = await Promise.all([this.kernel.vfs.verifyReceiptChain(), this.kernel.vfs.verifyAuditChain()]);
      out.textContent = `Receipts: ${rcp.ok ? 'VALID' : 'BROKEN'} (${rcp.count}) | Audit Log: ${aud.ok ? 'VALID' : 'BROKEN'} (${aud.count})`;
    };
    bd.querySelector('#doc-reboot').onclick = async () => {
      const r = await this.kernel.doctor.softRebootHardware();
      out.textContent = `Hardware reset complete. Receipt chain: ${r.chain.ok ? 'VALID' : 'ERROR'} (${r.chain.count}).`;
    };
    bd.querySelector('#doc-bundle').onclick = async () => {
      const bundle = await this.kernel.doctor.exportSupportBundle();
      this._downloadJson(bundle, `OmniVault_Support_Bundle_${Date.now()}.json`);
      out.textContent = 'Anonymized diagnostic support bundle downloaded.';
    };
    bd.querySelector('#bak-export').onclick = async () => {
      try {
        const enc = await this.kernel.license.exportEncryptedBackup(bd.querySelector('#bak-pass').value);
        this._downloadJson(enc, `OmniVault_Encrypted_Backup_${new Date().toISOString().slice(0, 10)}.json`);
        out.textContent = 'Encrypted AES-256-GCM backup exported.';
      } catch (err) { out.textContent = `Backup error: ${err.message}`; }
    };
    bd.querySelector('#bak-import').onchange = async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      try {
        await this.kernel.license.importEncryptedBackup(JSON.parse(await f.text()), bd.querySelector('#bak-pass').value);
        out.textContent = 'Vault restored cleanly from encrypted backup!';
      } catch (err) { out.textContent = `Restore failed: ${err.message}`; }
    };
    bd.querySelector('#lic-act').onclick = async () => {
      try {
        const res = await this.kernel.license.activateLicense({ provider: bd.querySelector('#lic-prov').value, licenseKey: bd.querySelector('#lic-key').value });
        out.textContent = `Pro License Active (${res.licenseMask})`;
      } catch (err) { out.textContent = `License error: ${err.message}`; }
    };
    bd.querySelector('#ota-check').onclick = async () => {
      await this.kernel.pkg.syncRegistry();
      const up = this.kernel.pkg.checkUpdates();
      out.textContent = up.length ? `Updates found: ${up.map((u) => `${u.id}@${u.next}`).join(', ')}` : 'All .wospkg modules are up to date.';
    };
    bd.querySelector('#ota-rollback').onclick = async () => {
      try { out.textContent = `Rolled back to snapshot ${await this.kernel.pkg.rollbackLastUpdate()}.`; }
      catch (err) { out.textContent = err.message; }
    };
    bd.querySelectorAll('[data-diag]').forEach((btn) => {
      btn.onclick = async () => {
        try { out.textContent = `Diagnostic [${btn.dataset.diag}]: ${JSON.stringify(await this.kernel.doctor.runDiagnostic(btn.dataset.diag))}`; }
        catch (err) { out.textContent = `Diagnostic failed: ${err.message}`; }
      };
    });
  }

  showSyncModal() {
    const st = this.kernel.net.getStatus(), cfg = this.kernel.net.getConfig();
    const bd = this._openModal(`
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
        <h2>🔄 Local Wi-Fi &amp; Hardened WSS Sync</h2>
        <button class="os-pill" id="syn-close">✕</button>
      </div>
      <p class="muted">Zero-config LAN BroadcastChannel + serverless WebRTC pairing or encrypted WSS / Tauri 2 local backend sync.</p>
      <div id="syn-status" style="padding:8px;background:var(--bg-elevated);border-radius:8px;font-size:12px;margin-bottom:12px">
        Online: ${st.online} | WebRTC: ${esc(st.rtcState)} | WSS Relay: ${esc(st.relayState)} | Backend: ${esc(this.kernel.vfs.backend?.mode || 'idb')}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
        <button class="os-pill primary" id="syn-now">⚡ Flush Delta Queue</button>
        <button class="os-pill" id="syn-offer">1. Create Offer</button>
        <button class="os-pill" id="syn-accept">2. Accept Offer → Answer</button>
        <button class="os-pill" id="syn-complete">3. Complete Pairing</button>
      </div>
      <textarea class="os-field" id="syn-tok" placeholder="Paste or copy WebRTC Offer/Answer token..." style="height:76px;padding:8px"></textarea>
      <h3 style="font-size:14px;margin:8px 0 6px">🌐 Encrypted WSS LAN / Multi-Store Relay</h3>
      <input class="os-field" id="wss-url" placeholder="wss://localhost:8443 or wss://relay.yourdomain.com" value="${esc(cfg.relayUrl || '')}" />
      <input class="os-field" id="wss-sec" type="password" placeholder="Shared Store Group Encryption Secret" />
      <button class="os-pill" id="wss-conn">Connect Encrypted WSS</button>`);

    const out = bd.querySelector('#syn-status'), tok = bd.querySelector('#syn-tok');
    bd.querySelector('#syn-close').onclick = () => this.close();
    bd.querySelector('#syn-now').onclick = async () => { const r = await this.kernel.net.syncNow(); out.textContent = `Delta sync pushed ${r.pushed} change(s).`; };
    bd.querySelector('#syn-offer').onclick = async () => { tok.value = await this.kernel.net.createPairingOffer(); out.textContent = 'Offer created!'; };
    bd.querySelector('#syn-accept').onclick = async () => { try { tok.value = await this.kernel.net.acceptPairingOffer(tok.value); out.textContent = 'Answer generated!'; } catch (e) { out.textContent = e.message; } };
    bd.querySelector('#syn-complete').onclick = async () => { try { await this.kernel.net.completePairingAnswer(tok.value); out.textContent = 'WebRTC LAN peer paired!'; } catch (e) { out.textContent = e.message; } };
    bd.querySelector('#wss-conn').onclick = async () => {
      try {
        const url = bd.querySelector('#wss-url').value.trim(), secret = bd.querySelector('#wss-sec').value;
        await this.kernel.license.setSecret('wss_relay_url', url);
        await this.kernel.license.setSecret('wss_relay_key', secret);
        await this.kernel.net.connectRelay({ url, relaySecret: secret });
        this.kernel.vfs.attachLanBridge(this.kernel.net.relayWs);
        out.textContent = 'Encrypted WSS Bridge connected!';
      } catch (e) { out.textContent = `WSS error: ${e.message}`; }
    };
  }

  _downloadJson(obj, filename) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1200);
  }
}

export const shellModals = new ShellModals();
if (typeof window !== 'undefined') window.WebOS_Modals = shellModals;
export default shellModals;
