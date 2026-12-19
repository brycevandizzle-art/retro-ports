/*
Copyright (c) 2026 Bryce VandeZande. All Rights Reserved.
PROPRIETARY AND CONFIDENTIAL.
This software, source code, architecture, and associated documentation are the exclusive intellectual property of Bryce VandeZande. Unauthorized copying, modification, distribution, reverse engineering, or commercial use of this file, via any medium, is strictly prohibited without express written permission from the copyright holder.
*/

// kernel/portable_compiler.js — OmniVault Valuation Catalog & Z-Report Compiler

import { Money } from './schema.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function downloadFile(content, filename, mime = 'text/html;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  return { filename, bytes: blob.size };
}

const PRINT_CSS = `
  *{box-sizing:border-box}
  body{font-family:system-ui,-apple-system,sans-serif;margin:24px;color:#0f172a;background:#fff;line-height:1.45}
  h1,h2,h3{margin:0 0 8px} .muted{color:#64748b;font-size:13px}
  .bar{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #0f172a;padding-bottom:12px;margin-bottom:20px}
  .kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin-bottom:20px}
  .kpi{border:1px solid #cbd5e1;border-radius:8px;padding:12px;background:#f8fafc}
  .kpi .lbl{font-size:12px;color:#475569;text-transform:uppercase} .kpi .val{font-size:20px;font-weight:700;margin-top:4px}
  table{width:100%;border-collapse:collapse;margin:12px 0 24px;font-size:13px}
  th,td{border:1px solid #cbd5e1;padding:7px 9px;text-align:left}
  th{background:#f1f5f9;font-weight:600} .num{text-align:right;font-variant-numeric:tabular-nums}
  .btn{padding:8px 14px;background:#0f172a;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:600}
  @media print{.no-print{display:none!important} body{margin:10mm}}
`;

export class PortableCompiler {
  async exportInsuranceCatalog(vfs, opts = {}) {
    const currency = opts.currency || 'USD';
    const [zones, racks, containers, items] = await Promise.all([
      vfs.getAllRecords('zones'), vfs.getAllRecords('racks'),
      vfs.getAllRecords('containers'), vfs.getAllRecords('items')
    ]);
    const zoneMap = new Map(zones.map((z) => [z.id, z]));
    const rackMap = new Map(racks.map((r) => [r.id, r]));
    const contMap = new Map(containers.map((c) => [c.id, c]));

    let totalQty = 0, totalCost = 0, totalIns = 0, totalRetail = 0;
    const rowsHtml = items.map((it) => {
      const qty = Number.isInteger(it.qty) ? it.qty : 0;
      const cost = (it.unit_cost_cents || 0) * qty;
      const ins = (it.est_resale_cents || 0) * qty;
      const ret = (it.retail_price_cents || 0) * qty;
      totalQty += qty; totalCost += cost; totalIns += ins; totalRetail += ret;
      const cont = contMap.get(it.container_id);
      const rack = cont ? rackMap.get(cont.rack_id) : null;
      const zone = rack ? zoneMap.get(rack.zone_id) : (cont ? zoneMap.get(cont.zone_id) : null);
      const loc = [zone?.name, rack?.name, cont?.name].filter(Boolean).join(' › ') || 'Unassigned';
      return `<tr>
        <td>${esc(it.sku || it.id)}</td>
        <td><strong>${esc(it.fullName || it.name)}</strong><div class="muted">${esc(it.category || '')} · ${esc(it.archetype || '')}</div></td>
        <td>${esc(loc)}</td>
        <td class="num">${qty}</td>
        <td class="num">${esc(Money.format(cost, currency))}</td>
        <td class="num">${esc(Money.format(ins, currency))}</td>
        <td class="num">${esc(Money.format(ret, currency))}</td>
      </tr>`;
    }).join('');

    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
      <title>OmniVault Insurance &amp; Valuation Catalog</title><style>${PRINT_CSS}</style></head><body>
      <div class="bar">
        <div><h1>OmniVault Inventory &amp; Insurance Valuation Catalog</h1>
        <div class="muted">Generated ${esc(new Date().toLocaleString())} | Device ${esc(vfs.getDeviceId())} | Zones: ${zones.length} | Containers: ${containers.length}</div></div>
        <button class="btn no-print" onclick="window.print()">Print / Save PDF</button>
      </div>
      <div class="kpis">
        <div class="kpi"><div class="lbl">Total Units</div><div class="val">${totalQty}</div></div>
        <div class="kpi"><div class="lbl">Total Cost Basis</div><div class="val">${esc(Money.format(totalCost, currency))}</div></div>
        <div class="kpi"><div class="lbl">Est. Resale / Insurance</div><div class="val">${esc(Money.format(totalIns, currency))}</div></div>
        <div class="kpi"><div class="lbl">Total Retail Value</div><div class="val">${esc(Money.format(totalRetail, currency))}</div></div>
      </div>
      <table><thead><tr><th>SKU</th><th>Item</th><th>Location (Zone › Rack › Tote)</th><th class="num">Qty</th><th class="num">Cost Basis</th><th class="num">Insurance Value</th><th class="num">Retail Value</th></tr></thead>
      <tbody>${rowsHtml || '<tr><td colspan="7">No items recorded.</td></tr>'}</tbody></table>
      </body></html>`;
    const fname = `OmniVault_Insurance_Catalog_${new Date().toISOString().slice(0, 10)}.html`;
    return { ...downloadFile(html, fname), totalQty, totalCost, totalIns, totalRetail };
  }

  async exportZReport(vfs, { businessDate, currency = 'USD', batchResult = null } = {}) {
    const targetDate = businessDate || new Date().toISOString().slice(0, 10);
    const [allShifts, allReceipts, rcpChain, audChain] = await Promise.all([
      vfs.getAllRecords('shifts'), vfs.getAllRecords('receipts'),
      vfs.verifyReceiptChain(), vfs.verifyAuditChain()
    ]);
    const shifts = allShifts.filter((s) => s.business_date === targetDate);
    const receipts = allReceipts.filter((r) => (r.business_date || new Date(r.ts).toISOString().slice(0, 10)) === targetDate);

    let gross = 0, tax = 0, disc = 0, cash = 0, card = 0, credit = 0, refunds = 0;
    for (const r of receipts) {
      if (r.type === 'return') { refunds += Math.abs(r.total_cents || 0); continue; }
      gross += r.subtotal_cents || 0;
      tax += r.tax_cents || 0;
      disc += r.discount_cents || 0;
      for (const t of (r.tenders || [])) {
        if (t.method === 'cash') cash += t.amount_cents || 0;
        else if (t.method === 'card') card += t.amount_cents || 0;
        else if (t.method === 'store_credit') credit += t.amount_cents || 0;
      }
    }
    const netSales = gross - disc + tax - refunds;
    const shiftRows = shifts.map((s) => `<tr>
      <td>${esc(s.id)}</td><td>${esc(s.cashier_name || s.cashier_id)}</td><td>${esc(s.status)}</td>
      <td class="num">${esc(Money.format(s.opening_float_cents || 0, currency))}</td>
      <td class="num">${esc(Money.format(s.counted_cash_cents ?? 0, currency))}</td>
      <td class="num">${esc(Money.format(s.variance_cents ?? 0, currency))}</td>
    </tr>`).join('');

    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
      <title>OmniVault EOD Z-Report ${esc(targetDate)}</title><style>${PRINT_CSS}</style></head><body>
      <div class="bar">
        <div><h1>End-of-Day Z-Report — ${esc(targetDate)}</h1>
        <div class="muted">Receipts Chain: ${rcpChain.ok ? 'VERIFIED' : 'ALERT'} (${rcpChain.count}) | Audit Chain: ${audChain.ok ? 'VERIFIED' : 'ALERT'} (${audChain.count}) | Head: ${esc(String(rcpChain.headHash || '').slice(0, 18))}...</div></div>
        <button class="btn no-print" onclick="window.print()">Print / Save PDF</button>
      </div>
      <div class="kpis">
        <div class="kpi"><div class="lbl">Gross Subtotal</div><div class="val">${esc(Money.format(gross, currency))}</div></div>
        <div class="kpi"><div class="lbl">Discounts / Refunds</div><div class="val">${esc(Money.format(disc + refunds, currency))}</div></div>
        <div class="kpi"><div class="lbl">Tax Collected</div><div class="val">${esc(Money.format(tax, currency))}</div></div>
        <div class="kpi"><div class="lbl">Net Collected</div><div class="val">${esc(Money.format(netSales, currency))}</div></div>
      </div>
      <h3>Tender Breakdown</h3>
      <table><thead><tr><th>Cash</th><th>Card Terminal</th><th>Store Credit</th><th>CC Batch ID</th></tr></thead>
      <tbody><tr>
        <td class="num">${esc(Money.format(cash, currency))}</td>
        <td class="num">${esc(Money.format(card, currency))}</td>
        <td class="num">${esc(Money.format(credit, currency))}</td>
        <td>${esc(batchResult?.batch_id || 'N/A')}</td>
      </tr></tbody></table>
      <h3>Cashier Shifts (${shifts.length})</h3>
      <table><thead><tr><th>Shift ID</th><th>Cashier</th><th>Status</th><th class="num">Opening Float</th><th class="num">Blind Count</th><th class="num">Over/Short</th></tr></thead>
      <tbody>${shiftRows || '<tr><td colspan="6">No shifts recorded for date.</td></tr>'}</tbody></table>
      </body></html>`;
    return downloadFile(html, `OmniVault_ZReport_${targetDate}.html`);
  }

  async exportInventoryCSV(vfs) {
    const items = await vfs.getAllRecords('items');
    const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['id', 'sku', 'upc', 'fullName', 'posShortName', 'kdsCode', 'archetype', 'category', 'container_id', 'qty', 'subUnitQty', 'unit_cost_cents', 'est_resale_cents', 'retail_price_cents'];
    const lines = [header.join(','), ...items.map((it) => header.map((k) => csvCell(it[k])).join(','))];
    return downloadFile(lines.join('\n'), `OmniVault_Inventory_${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv;charset=utf-8');
  }

  async exportSnapshot(kernel, filename = `OmniVault_Vault_${new Date().toISOString().slice(0, 10)}.json`) {
    const bundle = await kernel.vfs.exportVault();
    return downloadFile(JSON.stringify(bundle, null, 2), filename, 'application/json');
  }
}

export const portableCompiler = new PortableCompiler();
if (typeof window !== 'undefined') window.WebOS_Compiler = portableCompiler;
export default portableCompiler;
