const DEFAULT_CFG = {
  ollamaUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.2',
  openWebUIUrl: 'http://localhost:3000',
  corsProxy: '',
  dohProvider: 'cloudflare'
};

export class NetBridge {
  constructor() {
    this.cfg = { ...DEFAULT_CFG };
    this._loadLocal();
  }

  _loadLocal() {
    try {
      const saved = JSON.parse(localStorage.getItem('webos_net_cfg') || 'null');
      if (saved && typeof saved === 'object') this.cfg = { ...DEFAULT_CFG, ...saved };
    } catch {}
  }

  getConfig() { return { ...this.cfg }; }

  setConfig(patch = {}) {
    this.cfg = { ...this.cfg, ...patch };
    try { localStorage.setItem('webos_net_cfg', JSON.stringify(this.cfg)); } catch {}
    return this.getConfig();
  }

  normalizeUrl(raw = '') {
    const s = String(raw).trim();
    if (!s) return '';
    return /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(s) ? s : `https://${s}`;
  }

  async _fetchTimed(url, opts = {}, timeoutMs = 9000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const t0 = performance.now();
    try {
      const res = await fetch(url, { ...opts, signal: ctrl.signal });
      return { res, rttMs: Math.round(performance.now() - t0) };
    } finally {
      clearTimeout(timer);
    }
  }

  async listOllamaModels(baseUrl = this.cfg.ollamaUrl) {
    const url = `${baseUrl.replace(/\/+$/, '')}/api/tags`;
    const { res } = await this._fetchTimed(url, {}, 5000);
    if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
    const data = await res.json();
    return (data.models || []).map((m) => m.name);
  }

  async ollama(prompt, opts = {}) {
    const base = (opts.baseUrl || this.cfg.ollamaUrl).replace(/\/+$/, '');
    const model = opts.model || this.cfg.ollamaModel;
    if (opts.provider === 'openwebui') {
      const owUrl = `${(opts.openWebUIUrl || this.cfg.openWebUIUrl).replace(/\/+$/, '')}/api/chat/completions`;
      const headers = { 'Content-Type': 'application/json' };
      if (opts.apiKey) headers.Authorization = `Bearer ${opts.apiKey}`;
      const { res, rttMs } = await this._fetchTimed(owUrl, {
        method: 'POST', headers,
        body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }] })
      }, 30000);
      if (!res.ok) throw new Error(`OpenWebUI HTTP ${res.status}`);
      const data = await res.json();
      return { text: data.choices?.[0]?.message?.content || '', model, rttMs, raw: data };
    }

    const { res, rttMs } = await this._fetchTimed(`${base}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, prompt, system: opts.system || '', stream: false })
    }, 45000);
    if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
    const data = await res.json();
    return { text: data.response || '', model, rttMs, raw: data };
  }

  async doh(domain, type = 'A', provider = this.cfg.dohProvider) {
    const qName = String(domain || '').trim().replace(/^https?:\/\//i, '').split('/')[0];
    const qType = String(type || 'A').toUpperCase();
    const endpoint = provider === 'google'
      ? `https://dns.google/resolve?name=${encodeURIComponent(qName)}&type=${encodeURIComponent(qType)}`
      : `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(qName)}&type=${encodeURIComponent(qType)}`;
    const { res, rttMs } = await this._fetchTimed(endpoint, { headers: { Accept: 'application/dns-json' } }, 7000);
    if (!res.ok) throw new Error(`DoH HTTP ${res.status}`);
    const data = await res.json();
    return {
      ok: data.Status === 0,
      status: data.Status,
      provider,
      domain: qName,
      type: qType,
      rttMs,
      answers: data.Answer || [],
      authority: data.Authority || []
    };
  }

  async ping(rawUrl) {
    const url = this.normalizeUrl(rawUrl);
    if (!url) throw new Error('Invalid URL');
    const t0 = performance.now();
    try {
      await this._fetchTimed(url, { mode: 'no-cors', cache: 'no-store' }, 5000);
      return { url, reachable: true, rttMs: Math.round(performance.now() - t0) };
    } catch (err) {
      return { url, reachable: false, rttMs: Math.round(performance.now() - t0), error: err.message };
    }
  }

  isFrameBlocked(headers = {}) {
    const xfo = String(headers['x-frame-options'] || '').toLowerCase();
    const csp = String(headers['content-security-policy'] || '').toLowerCase();
    if (xfo.includes('deny') || xfo.includes('sameorigin')) return true;
    const fa = csp.match(/frame-ancestors\s+([^;]+)/);
    return Boolean(fa && !fa[1].includes('*'));
  }

  extractText(html = '') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style, noscript, svg').forEach((n) => n.remove());
    return {
      title: doc.title || 'Untitled Page',
      text: (doc.body?.innerText || doc.body?.textContent || '').replace(/\n{3,}/g, '\n\n').trim()
    };
  }

  async smartFetch(rawUrl, opts = {}) {
    const url = this.normalizeUrl(rawUrl);
    const tryFetch = async (target, modeLabel) => {
      const { res, rttMs } = await this._fetchTimed(target, { cache: 'no-store' }, 9000);
      const headers = {};
      res.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
      const body = await res.text();
      return {
        ok: res.ok, status: res.status, url, mode: modeLabel, rttMs, headers,
        frameBlocked: this.isFrameBlocked(headers),
        body, readable: this.extractText(body)
      };
    };
    try {
      return await tryFetch(url, 'direct');
    } catch (directErr) {
      const proxy = opts.proxyUrl || this.cfg.corsProxy;
      if (proxy) {
        try { return await tryFetch(`${proxy}${encodeURIComponent(url)}`, 'proxy'); } catch {}
      }
      if (opts.allowPublicFallback) {
        try {
          return await tryFetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`, 'cors-reader');
        } catch {}
      }
      return { ok: false, status: 0, url, mode: 'blocked', corsBlocked: true, frameBlocked: true, error: directErr.message };
    }
  }
}

export const netBridge = new NetBridge();
if (typeof window !== 'undefined') window.WebOS_Net = netBridge;
export default netBridge;
