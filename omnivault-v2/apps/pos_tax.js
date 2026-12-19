// apps/pos_tax.js — Multi-Tier Integer-Cent Tax & Micro-Unit Currency Engine

export const DEFAULT_TAX_PROFILES = [
  { id: 'us_std_825', name: 'US Sales Tax (8.25% Excl.)', standardBps: 825, reducedBps: 200, inclusive: false },
  { id: 'us_nyc_8875', name: 'US NY Metro (8.875% Excl.)', standardBps: 888, reducedBps: 400, inclusive: false },
  { id: 'us_zero', name: 'Tax-Free Jurisdiction (0%)', standardBps: 0, reducedBps: 0, inclusive: false },
  { id: 'uk_vat_20', name: 'UK / EU VAT (20% Incl.)', standardBps: 2000, reducedBps: 500, inclusive: true },
  { id: 'ca_hst_13', name: 'Canada ON HST (13% Excl.)', standardBps: 1300, reducedBps: 500, inclusive: false }
];

export const DEFAULT_FX_RATES_MICROS = {
  USD: 1000000,
  CAD: 1380000,
  EUR: 920000,
  GBP: 790000,
  MXN: 19850000
};

export async function loadTaxAndFxConfig() {
  let profiles = [...DEFAULT_TAX_PROFILES];
  let activeProfileId = 'us_std_825';
  let fxMicros = { ...DEFAULT_FX_RATES_MICROS };
  let baseCurrency = 'USD';

  try {
    const prof = await WebOS.vfs.read('/etc/store_profile.json');
    if (prof?.content) {
      const p = JSON.parse(prof.content);
      baseCurrency = p.currency || 'USD';
      if (Number.isInteger(p.defaultTaxBps)) {
        profiles[0] = {
          id: 'store_default',
          name: `Store Default (${(p.defaultTaxBps / 100).toFixed(2)}% ${p.taxInclusive ? 'Incl.' : 'Excl.'})`,
          standardBps: p.defaultTaxBps,
          reducedBps: Math.round(p.defaultTaxBps / 2),
          inclusive: Boolean(p.taxInclusive)
        };
        activeProfileId = 'store_default';
      }
    }
    const fxNode = await WebOS.vfs.read('/etc/fx_rates.json');
    if (fxNode?.content) fxMicros = { ...fxMicros, ...JSON.parse(fxNode.content) };
  } catch {}

  return { profiles, activeProfileId, fxMicros, baseCurrency };
}

export async function refreshLiveFxRates(baseCurrency = 'USD') {
  try {
    const res = await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(baseCurrency)}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`FX HTTP ${res.status}`);
    const data = await res.json();
    const rates = data?.rates || {};
    const micros = {};
    for (const code of ['USD', 'CAD', 'EUR', 'GBP', 'MXN', 'AUD']) {
      if (typeof rates[code] === 'number' && rates[code] > 0) {
        micros[code] = Math.round(rates[code] * 1000000);
      }
    }
    if (Object.keys(micros).length) {
      await WebOS.vfs.write('/etc/fx_rates.json', JSON.stringify(micros, null, 2), 'application/json');
    }
    return micros;
  } catch {
    return null; // Graceful offline fallback
  }
}

export function getRateBpsForItem(taxClass = 'standard', profile, { taxExemptResale = false, marketplaceRemitted = false } = {}) {
  if (taxExemptResale || marketplaceRemitted || taxClass === 'exempt') return 0;
  if (taxClass === 'reduced') return profile.reducedBps ?? 0;
  return profile.standardBps ?? 0;
}

export function computeCartTotals({
  lines = [],
  orderDiscountPct = 0,
  orderDiscountCents = 0,
  profile = DEFAULT_TAX_PROFILES[0],
  taxExemptResale = false,
  marketplaceRemitted = false,
  fxCurrency = 'USD',
  fxRateMicros = 1000000
}) {
  const money = WebOS.money;
  let grossCents = 0;
  let itemDiscTotal = 0;

  const baseLines = lines.map((line) => {
    const qty = Math.max(1, parseInt(line.qty, 10) || 1);
    const unitCents = Number.isSafeInteger(line.unit_price_cents) ? line.unit_price_cents : 0;
    const rawLine = unitCents * qty;
    const lineDisc = Math.min(rawLine, Math.max(0, line.discount_cents || 0));
    grossCents += rawLine;
    itemDiscTotal += lineDisc;
    return { ...line, qty, unit_price_cents: unitCents, raw_cents: rawLine, line_discount_cents: lineDisc, after_item_disc: rawLine - lineDisc };
  });

  const afterItemDiscSum = baseLines.reduce((s, l) => s + l.after_item_disc, 0);
  const pctDisc = orderDiscountPct > 0 ? Math.round((afterItemDiscSum * Math.min(100, orderDiscountPct)) / 100) : 0;
  const extraOrderDisc = Math.min(afterItemDiscSum, Math.max(0, pctDisc + (orderDiscountCents || 0)));

  let allocatedOrderDisc = 0;
  let subtotalExTaxCents = 0;
  let taxCents = 0;
  let totalCents = 0;

  const computedLines = baseLines.map((l, idx) => {
    let share = 0;
    if (afterItemDiscSum > 0 && extraOrderDisc > 0) {
      share = idx === baseLines.length - 1
        ? (extraOrderDisc - allocatedOrderDisc)
        : Math.round((extraOrderDisc * l.after_item_disc) / afterItemDiscSum);
      allocatedOrderDisc += share;
    }
    const taxableBase = Math.max(0, l.after_item_disc - share);
    const bps = getRateBpsForItem(l.tax_class, profile, { taxExemptResale, marketplaceRemitted });
    const lineTax = money.calcTaxCents(taxableBase, bps, profile.inclusive);
    const exTax = profile.inclusive ? Math.max(0, taxableBase - lineTax) : taxableBase;
    const lineTotal = profile.inclusive ? taxableBase : taxableBase + lineTax;
    subtotalExTaxCents += exTax;
    taxCents += lineTax;
    totalCents += lineTotal;
    return {
      ...l,
      discount_cents: l.line_discount_cents + share,
      tax_rate_bps: bps,
      tax_cents: lineTax,
      line_total_cents: lineTotal
    };
  });

  const fxTotalCents = money.convertMicros(totalCents, fxRateMicros);
  return {
    gross_cents: grossCents,
    discount_cents: itemDiscTotal + extraOrderDisc,
    subtotal_cents: subtotalExTaxCents,
    tax_cents: taxCents,
    total_cents: totalCents,
    tax_inclusive: Boolean(profile.inclusive),
    tax_exempt_resale: Boolean(taxExemptResale),
    marketplace_remitted: Boolean(marketplaceRemitted),
    fx_currency: fxCurrency,
    fx_rate_micros: fxRateMicros,
    fx_total_cents: fxTotalCents,
    lines: computedLines
  };
}
