// apps/inventory_ai.js — Voice Dictation & 3-Path Optional AI Vision Engine

const NUM_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, a: 1, an: 1 };

export function parseTranscriptToChips(raw = '') {
  const parts = String(raw)
    .split(/[,;\n]|\band\b|\bnext\b/i)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.map((chunk, idx) => {
    const tokens = chunk.split(/\s+/);
    let qty = 1;
    const first = (tokens[0] || '').toLowerCase();
    if (/^\d+$/.test(first)) { qty = Math.max(1, parseInt(first, 10)); tokens.shift(); }
    else if (NUM_WORDS[first]) { qty = NUM_WORDS[first]; tokens.shift(); }
    const name = tokens.join(' ').trim() || `Item ${idx + 1}`;
    return { id: `chip_${Date.now()}_${idx}`, name, qty, color: '', ocr_text: '', tags: [], est_resale_cents: 0, verified: false };
  });
}

export function startVoiceDictation({ onInterim, onFinal, onError } = {}) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    onError?.(new Error('SpeechRecognition not supported in this browser — use manual entry.'));
    return null;
  }
  const rec = new SR();
  rec.lang = 'en-US';
  rec.continuous = false;
  rec.interimResults = true;
  rec.onresult = (ev) => {
    let text = '';
    for (let i = 0; i < ev.results.length; i++) text += ev.results[i][0].transcript + ' ';
    const last = ev.results[ev.results.length - 1];
    if (last?.isFinal) onFinal?.(text.trim(), parseTranscriptToChips(text));
    else onInterim?.(text.trim());
  };
  rec.onerror = (e) => onError?.(new Error(e.error || 'Voice dictation error'));
  rec.start();
  return rec;
}

function extractJsonArray(text = '') {
  const clean = String(text).replace(/```json|```/gi, '').trim();
  const m = clean.match(/\[[\s\S]*\]/);
  if (!m) return [];
  const parsed = JSON.parse(m[0]);
  if (!Array.isArray(parsed)) return [];
  return parsed.map((row, idx) => ({
    id: `ai_${Date.now()}_${idx}`,
    name: String(row.name || row.item || 'Detected Item').slice(0, 90),
    qty: Math.max(1, parseInt(row.qty || row.quantity || 1, 10) || 1),
    color: String(row.color || '').slice(0, 30),
    ocr_text: String(row.ocr_text || row.model || '').slice(0, 60),
    tags: Array.isArray(row.tags) ? row.tags.slice(0, 6).map((t) => String(t).slice(0, 24)) : [],
    est_resale_cents: Number.isInteger(row.est_resale_cents) ? row.est_resale_cents : 0,
    verified: false
  }));
}

const VISION_PROMPT = `Identify all distinct physical items visible in this tote/shelf photo.
Return ONLY a JSON array of objects: [{"name":"string","qty":1,"color":"string","ocr_text":"model or label text","tags":["tag1"]}].`;

export async function analyzePhotoWithAI({ dataUrl, engine = 'gemini', apiKey = '', ollamaModel = 'llama3.2-vision' }) {
  if (!dataUrl) throw new Error('Capture or upload a layer photo first.');
  const base64 = dataUrl.split(',')[1] || '';
  const mime = (dataUrl.match(/^data:([^;]+);/) || [])[1] || 'image/jpeg';

  if (engine === 'gemini') {
    if (!apiKey) throw new Error('Gemini API key not configured. Enter your key or switch to Local Ollama / Manual.');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: VISION_PROMPT }, { inline_data: { mime_type: mime, data: base64 } }] }]
      })
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = await res.json();
    const txt = data.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
    return extractJsonArray(txt);
  }

  if (engine === 'ollama') {
    const res = await window.WebOS.net.ollama(VISION_PROMPT, { model: ollamaModel, images: [base64] });
    return extractJsonArray(res.text || '[]');
  }

  if (engine === 'webgpu') {
    if (!navigator.gpu) throw new Error('WebGPU not supported on this browser — use Gemini Flash, Ollama, or Manual.');
    try {
      const mod = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.1.2/dist/transformers.min.js');
      const detector = await mod.pipeline('object-detection', 'Xenova/detr-resnet-50', { device: 'webgpu' });
      const hits = await detector(dataUrl, { threshold: 0.45 });
      const counts = new Map();
      for (const h of hits || []) {
        const lbl = String(h.label || 'object');
        counts.set(lbl, (counts.get(lbl) || 0) + 1);
      }
      return [...counts.entries()].map(([name, qty], i) => ({
        id: `gpu_${Date.now()}_${i}`, name, qty, color: '', ocr_text: 'WebGPU DETR', tags: ['webgpu'], est_resale_cents: 0, verified: false
      }));
    } catch (err) {
      throw new Error(`WebGPU offline model unavailable (${err.message}).`);
    }
  }

  throw new Error(`Unknown AI engine: ${engine}`);
}

export async function fileToCompressedDataUrl(file, maxDim = 960, quality = 0.78) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    URL.revokeObjectURL(url);
  }
}
