// apps/inventory_labels.js — Offline Code39 SVG Labels (2x1, 4x6, Avery 5160) & Camera Scan

const CODE39 = {
  '0': 'nnnwwnwnn', '1': 'wnnwnnnnw', '2': 'nnwwnnnnw', '3': 'wnwwnnnnn', '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn', '6': 'nnwwwnnnn', '7': 'nnnwnnwnw', '8': 'wnnwnnwnn', '9': 'nnwwnnwnn',
  'A': 'wnnnnwnnw', 'B': 'nnwnnwnnw', 'C': 'wnwnnwnnn', 'D': 'nnnnwwnnw', 'E': 'wnnnwwnnn',
  'F': 'nnwnwwnnn', 'G': 'nnnnnwwnw', 'H': 'wnnnnwwnn', 'I': 'nnwnnwwnn', 'J': 'nnnnwwwnn',
  'K': 'wnnnnnnww', 'L': 'nnwnnnnww', 'M': 'wnwnnnnwn', 'N': 'nnnnwnnww', 'O': 'wnnnwnnwn',
  'P': 'nnwnwnnwn', 'Q': 'nnnnnnwww', 'R': 'wnnnnnwwn', 'S': 'nnwnnnwwn', 'T': 'nnnnwnwwn',
  'U': 'wwnnnnnnw', 'V': 'nwwnnnnnw', 'W': 'wwwnnnnnn', 'X': 'nwnnwnnnw', 'Y': 'wwnnwnnnn',
  'Z': 'nwwnwnnnn', '-': 'nwnnnnwnw', '.': 'wwnnnnwnn', ' ': 'nwwnnnwnn', '$': 'nwnwnwnnn',
  '/': 'nwnwnnnwn', '+': 'nwnnnwnwn', '%': 'nnnwnwnwn', '*': 'nwnnwnwnn'
};

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function renderCode39Svg(raw = '', height = 38) {
  const clean = `*${String(raw || 'OMNI').toUpperCase().replace(/[^0-9A-Z\-. $/+%]/g, '-').slice(0, 24)}*`;
  let x = 4;
  const rects = [];
  for (const ch of clean) {
    const pat = CODE39[ch] || CODE39['-'];
    for (let i = 0; i < 9; i++) {
      const w = pat[i] === 'w' ? 3 : 1;
      if (i % 2 === 0) rects.push(`<rect x="${x}" y="2" width="${w}" height="${height}" fill="#000"/>`);
      x += w;
    }
    x += 2; // inter-character narrow gap
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x + 4} ${height + 4}" style="width:100%;max-height:${height}px;background:#fff">${rects.join('')}</svg>`;
}

export function openPrintLabels(records = [], format = '2x1') {
  if (!records.length) throw new Error('Select at least one container or item to print labels.');
  let pageCss = '@page{size:2in 1in;margin:0.05in}.sheet{display:block}.lbl{width:1.9in;height:0.9in;padding:4px;page-break-after:always}';
  if (format === '4x6') {
    pageCss = '@page{size:4in 6in;margin:0.15in}.sheet{display:block}.lbl{width:3.7in;height:5.6in;padding:12px;border:2px solid #000;page-break-after:always;display:flex;flex-direction:column;justify-content:space-between}';
  } else if (format === 'avery5160') {
    pageCss = '@page{size:letter;margin:0.5in 0.19in}.sheet{display:grid;grid-template-columns:repeat(3,2.625in);gap:0 0.125in}.lbl{width:2.625in;height:1in;padding:4px 6px;overflow:hidden;border:1px dotted #ccc}';
  }

  const cards = records.map((r) => {
    const code = r.barcode || r.sku || r.upc || r.id;
    const svg = renderCode39Svg(code, format === '4x6' ? 68 : 30);
    return `<div class="lbl">
      <div class="hd"><strong>${esc(r.title || r.name)}</strong></div>
      <div class="meta">${esc(r.subtitle || '')}</div>
      <div class="bar">${svg}</div>
      <div class="ft"><span>${esc(code)}</span><span>${esc(r.priceText || '')}</span></div>
    </div>`;
  }).join('');

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>OmniVault Labels (${esc(format)})</title>
    <style>
      *{box-sizing:border-box;margin:0;padding:0;font-family:system-ui,sans-serif}
      .lbl{display:flex;flex-direction:column;justify-content:space-between;background:#fff;color:#000}
      .hd{font-size:${format === '4x6' ? '18px' : '10px'};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .meta{font-size:${format === '4x6' ? '13px' : '8px'};color:#333;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      .ft{display:flex;justify-content:space-between;font-size:${format === '4x6' ? '14px' : '8px'};font-family:monospace;font-weight:700}
      .bar-ctrl{padding:10px;background:#0f172a;color:#fff;display:flex;gap:10px;align-items:center}
      .bar-ctrl button{padding:6px 14px;border:none;border-radius:6px;background:#3b82f6;color:#fff;font-weight:700;cursor:pointer}
      ${pageCss}
      @media print{.bar-ctrl{display:none!important}.lbl{border-color:transparent}}
    </style></head><body>
    <div class="bar-ctrl"><span>Format: ${esc(format.toUpperCase())} (${records.length} label${records.length > 1 ? 's' : ''})</span><button onclick="window.print()">🖨 Print Labels</button></div>
    <div class="sheet">${cards}</div>
    </body></html>`;

  const w = window.open('', '_blank', 'width=820,height=640');
  if (w) { w.document.open(); w.document.write(html); w.document.close(); }
  else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    a.download = `OmniVault_Labels_${format}.html`;
    a.click();
  }
}

export async function startCameraScan(videoEl, onCode, onError) {
  if (!navigator.mediaDevices?.getUserMedia) {
    onError?.(new Error('Camera access unavailable in this context.'));
    return () => {};
  }
  let stream = null;
  let active = true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    videoEl.srcObject = stream;
    await videoEl.play();
    const detector = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'upc_a'] }) : null;
    if (!detector) {
      onError?.(new Error('Camera live! Native BarcodeDetector unavailable on this browser — type or use USB scanner.'));
    } else {
      const tick = async () => {
        if (!active) return;
        try {
          const hits = await detector.detect(videoEl);
          if (hits?.length && hits[0].rawValue) {
            onCode?.(hits[0].rawValue);
            return;
          }
        } catch {}
        if (active) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  } catch (err) {
    onError?.(err);
  }
  return () => {
    active = false;
    stream?.getTracks().forEach((t) => t.stop());
    if (videoEl) videoEl.srcObject = null;
  };
}
