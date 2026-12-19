/*
Copyright (c) 2026 Bryce VandeZande. All Rights Reserved.
PROPRIETARY AND CONFIDENTIAL.
This software, source code, architecture, and associated documentation are the exclusive intellectual property of Bryce VandeZande. Unauthorized copying, modification, distribution, reverse engineering, or commercial use of this file, via any medium, is strictly prohibited without express written permission from the copyright holder.
*/

// kernel/schema.js — OmniVault Supreme Edition Unified Schema, Math & Zero-Trust DTO Guard

export const RBAC_LEVELS = Object.freeze({
  1: { level: 1, key: 'L1_TRAINEE', label: 'Trainee / Prep / Driver' },
  2: { level: 2, key: 'L2_CASHIER', label: 'Cashier / Server' },
  3: { level: 3, key: 'L3_LEAD', label: 'Shift Lead / Expo' },
  4: { level: 4, key: 'L4_MANAGER', label: 'Store / Dept Manager' },
  5: { level: 5, key: 'L5_OWNER_IT', label: 'Owner / IT Admin' }
});

export const PRODUCT_ARCHETYPES = Object.freeze([
  'discrete_variant', // Size/Color/Style + Tote/Bin + eBay/Etsy SKU
  'recipe_bom',       // Sub-unit BOM (slices, scoops, pumps, oz/g)
  'liquid_yield',     // Kegs/bottles + shots/pours + Tare vs Scale weight
  'metered_rental',   // Bowling lanes, pool tables, shoe/gear timers
  'bulk_tare'         // Live scale weight minus container tare weight
]);

export const REASON_CODES = Object.freeze([
  'CUSTOMER_CHANGED_MIND', 'KITCHEN_MISTAKE', 'QUALITY_REMAKE',
  'MANAGER_COMP', 'PRICE_MATCH', 'NO_SALE_CHANGE', 'ITEM_86', 'TRAINING_ERROR'
]);

export const SUPREME_STORES = Object.freeze({
  nodes: { keyPath: 'id', indexes: [] },
  zones: { keyPath: 'id', indexes: [['name', 'name', false]] },
  racks: { keyPath: 'id', indexes: [['zone_id', 'zone_id', false]] },
  containers: { keyPath: 'id', indexes: [['rack_id', 'rack_id', false], ['barcode', 'barcode', false]] },
  items: { keyPath: 'id', indexes: [['container_id', 'container_id', false], ['sku', 'sku', false], ['upc', 'upc', false], ['archetype', 'archetype', false]] },
  recipes_bom: { keyPath: 'id', indexes: [['parent_item_id', 'parent_item_id', false]] },
  floor_tables: { keyPath: 'id', indexes: [['zone', 'zone', false], ['status', 'status', false]] },
  kds_tickets: { keyPath: 'id', indexes: [['stage', 'stage', false], ['order_id', 'order_id', false]] },
  driver_queue: { keyPath: 'id', indexes: [['status', 'status', false], ['queuedAt', 'queuedAt', false]] },
  users: { keyPath: 'id', indexes: [['roleLevel', 'roleLevel', false], ['active', 'active', false]] },
  time_punches: { keyPath: 'id', indexes: [['userId', 'userId', false], ['clockIn', 'clockIn', false]] },
  cashouts: { keyPath: 'id', indexes: [['userId', 'userId', false], ['business_date', 'business_date', false]] },
  deltas: { keyPath: 'id', indexes: [['item_id', 'item_id', false], ['synced', 'synced', false]] },
  audit_log: { keyPath: 'id', indexes: [['seq', 'seq', true], ['ts', 'ts', false], ['userId', 'userId', false], ['reasonCode', 'reasonCode', false]] },
  receipts: { keyPath: 'id', indexes: [['seq', 'seq', true], ['shift_id', 'shift_id', false], ['business_date', 'business_date', false]] },
  shifts: { keyPath: 'id', indexes: [['status', 'status', false], ['business_date', 'business_date', false]] },
  orders: { keyPath: 'id', indexes: [['stage', 'stage', false], ['source', 'source', false]] },
  customers: { keyPath: 'id', indexes: [['phone', 'phone', false], ['email', 'email', false]] },
  loyalty_accounts: { keyPath: 'id', indexes: [['customer_id', 'customer_id', false]] },
  tax_vault: { keyPath: 'id', indexes: [['type', 'type', false]] },
  ui_layouts: { keyPath: 'id', indexes: [['roleLevel', 'roleLevel', false]] },
  snapshots: { keyPath: 'id', indexes: [['ts', 'ts', false]] },
  vault_secrets: { keyPath: 'id', indexes: [] },
  wal_cart: { keyPath: 'id', indexes: [] }
});

export const Money = {
  assertCents(v, label = 'amount') {
    const n = Number(v);
    if (!Number.isSafeInteger(n)) throw new Error(`Integer cents required for ${label}: ${v}`);
    return n;
  },
  dollarsToCents(raw) {
    if (typeof raw === 'number') {
      if (!Number.isFinite(raw)) throw new Error(`Invalid dollar value: ${raw}`);
      raw = raw.toFixed(2);
    }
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
    const amt = this.assertCents(amountCents, 'taxable');
    const bps = this.assertCents(rateBps, 'rateBps');
    if (bps <= 0 || amt === 0) return 0;
    return inclusive ? amt - Math.round((amt * 10000) / (10000 + bps)) : Math.round((amt * bps) / 10000);
  },
  convertMicros(amountCents, rateMicros = 1000000) {
    return Math.round((this.assertCents(amountCents, 'fx') * this.assertCents(rateMicros, 'rateMicros')) / 1000000);
  }
};

export function validateRecord(storeName, rec) {
  if (!SUPREME_STORES[storeName]) throw new Error(`Unknown store: ${storeName}`);
  if (!rec || typeof rec !== 'object' || !rec.id) throw new Error(`Invalid record for ${storeName}: missing id`);
  if (storeName === 'items') {
    if (rec.archetype && !PRODUCT_ARCHETYPES.includes(rec.archetype)) {
      throw new Error(`Invalid product archetype: ${rec.archetype}`);
    }
    if (rec.retail_price_cents !== undefined) Money.assertCents(rec.retail_price_cents, 'retail_price_cents');
    if (rec.unit_cost_cents !== undefined) Money.assertCents(rec.unit_cost_cents, 'unit_cost_cents');
  }
  if (storeName === 'users' && rec.roleLevel !== undefined) {
    if (!RBAC_LEVELS[rec.roleLevel]) throw new Error(`Invalid RBAC roleLevel: ${rec.roleLevel}`);
  }
  if (storeName === 'receipts' && rec.tenders) {
    for (const t of rec.tenders) {
      if (t.pan || t.cvv || t.track1 || t.track2) throw new Error('PCI-DSS VIOLATION: Raw card data rejected');
    }
  }
  return rec;
}

function maskPii(val, keepLast = 4) {
  const s = String(val || '');
  return s.length <= keepLast ? '••••' : '••••' + s.slice(-keepLast);
}

// Zero-Trust DTO Data Stripping: L1-L3 never receive costs, margins, tax vault, pay rates, or raw PII
export function stripDtoForLevel(storeName, rec, roleLevel = 1) {
  if (!rec || typeof rec !== 'object') return rec;
  const lvl = Number(roleLevel) || 1;
  if (lvl >= 4) {
    if (storeName === 'users') {
      const { pinHash, pinSalt, ...safeUser } = rec;
      return lvl === 5 ? safeUser : { ...safeUser, inStoreRateCents: undefined, onRoadRateCents: undefined };
    }
    return rec;
  }

  if (storeName === 'tax_vault' || storeName === 'vault_secrets') return null;

  if (storeName === 'items' || storeName === 'recipes_bom') {
    const { unit_cost_cents, supplier_cost_cents, plate_cost_cents, margin_bps, valuation_history, network_policy, ...pub } = rec;
    return pub;
  }
  if (storeName === 'users') {
    return { id: rec.id, name: rec.name, roleLevel: rec.roleLevel, positions: rec.positions || [], active: Boolean(rec.active) };
  }
  if (storeName === 'time_punches') {
    const { rateCents, calculatedPayCents, ...pub } = rec;
    return pub;
  }
  if (storeName === 'customers') {
    return {
      id: rec.id, name: rec.name, phone: maskPii(rec.phone, 4), email: rec.email ? '***@***' : '',
      loyaltyPoints: rec.loyaltyPoints || 0, store_credit_cents: rec.store_credit_cents || 0,
      hasResaleCert: Boolean(rec.resale_cert_id)
    };
  }
  if (storeName === 'receipts') {
    const { profit_cents, cost_basis_cents, ...pub } = rec;
    return pub;
  }
  return rec;
}

export function stripListForLevel(storeName, list = [], roleLevel = 1) {
  if (Number(roleLevel) < 4 && (storeName === 'tax_vault' || storeName === 'vault_secrets')) {
    throw new Error(`RBAC 403: Level ${roleLevel} denied access to ${storeName}`);
  }
  return list.map((r) => stripDtoForLevel(storeName, r, roleLevel)).filter(Boolean);
}
