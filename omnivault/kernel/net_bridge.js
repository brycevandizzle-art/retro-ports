// kernel/net_bridge.js — OmniVault NetBridge, WebRTC LAN Sync & Encrypted WSS Relay

const DEFAULT_CFG = {
  ollamaUrl: 'http://localhost:11434',
  ollamaModel: 'llama3.2',
  openWebUIUrl: 'http://localhost:3000',
  corsProxy: '',
  dohProvider: 'cloudflare',
  relayUrl: '',
  storeGroupId: 'default-store'
};

export class NetBridge {
  constructor() {
    this.kernel = null;
    this.cfg = { ...DEFAULT_CFG };
    this.bc = null;
    this.rtc = null;
    this.dc = null;
    this.relayWs = null;
    this.lastSyncAt = 0;
    this.peers = new Map();
    this._loadLocal();
  }

  async init(kernel) {
    this.kernel = kernel;
    this._initBroadcastChannel();
    const relayUrl = await this.kernel.license?.getSecret?.('wss_relay_url');
    const relayKey = await this.kernel.license?.getSecret?.('wss_relay_key');
    if (relayUrl && relayKey) {
      this.connectRelay({ url: relayUrl, relaySecret: relayKey }).catch(() => {});
    }
    return this;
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

  getStatus() {
    return {
      online: typeof navigator !== 'undefined' ? navigator.onLine : true,
      rtcState: this.dc?.readyState || 'closed',
      relayState: this.relayWs?.readyState === 1 ? 'connected' : 'disconnected',
      peerCount: this.peers.size,
      lastSyncAt: this.lastSyncAt
    };
  }

  _initBroadcastChannel() {
    if (typeof BroadcastChannel === 'undefined' || this.bc) return;
    this.bc = new BroadcastChannel('omnivault_lan_sync');
    this.bc.onmessage = async (ev) => {
      const msg = ev.data;
      if (!msg || msg.from === this.kernel?.vfs?.getDeviceId()) return;
      if (msg.type === 'DELTAS' && Array.isArray(msg.deltas)) {
        await this.kernel?.vfs?.mergeRemoteDeltas(msg.deltas);
        this.lastSyncAt = Date.now();
      } else if (msg.type === 'EVENT') {
        this.kernel?.pkg?.broadcastEvent(msg.event, msg.detail);
      }
    };
  }

  async syncNow() {
    if (!this.kernel?.vfs) return { pushed: 0 };
    const all = await this.kernel.vfs.getAllRecords('deltas');
    const unsynced = all.filter((d) => !d.synced);
    if (!unsynced.length) return { pushed: 0 };
    const packet = { type: 'DELTAS', from: this.kernel.vfs.getDeviceId(), storeId: this.cfg.storeGroupId, deltas: unsynced, ts: Date.now() };
    this.bc?.postMessage(packet);
    if (this.dc?.readyState === 'open') this.dc.send(JSON.stringify(packet));
    if (this.relayWs?.readyState === 1 && this._relaySecret) {
      const enc = await this.kernel.license.encryptJson(packet, this._relaySecret);
      this.relayWs.send(JSON.stringify({ storeId: this.cfg.storeGroupId, enc }));
    }
    for (const d of unsynced) await this.kernel.vfs.putRecord('deltas', { ...d, synced: 1 });
    this.lastSyncAt = Date.now();
    this._emit('net:synced', { count: unsynced.length, ts: this.lastSyncAt });
    return { pushed: unsynced.length, ts: this.lastSyncAt };
  }

  async _gatherIce(pc, timeoutMs = 1500) {
    if (pc.iceGatheringState === 'complete') return;
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, timeoutMs);
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') { clearTimeout(timer); resolve(); }
      };
    });
  }

  _wireDataChannel(dc) {
    this.dc = dc;
    dc.onopen = () => {
      this.peers.set('lan_peer', { state: 'open', connectedAt: Date.now() });
      this._emit('net:peer-open', { peer: 'lan_peer' });
      this.syncNow().catch(() => {});
    };
    dc.onclose = () => {
      this.peers.delete('lan_peer');
      this._emit('net:peer-close', { peer: 'lan_peer' });
    };
    dc.onmessage = async (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'DELTAS' && Array.isArray(msg.deltas)) {
          await this.kernel?.vfs?.mergeRemoteDeltas(msg.deltas);
          this.lastSyncAt = Date.now();
        }
      } catch {}
    };
  }

  async createPairingOffer() {
    this.rtc?.close();
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    this.rtc = pc;
    this._wireDataChannel(pc.createDataChannel('omnivault_deltas'));
    await pc.setLocalDescription(await pc.createOffer());
    await this._gatherIce(pc);
    return btoa(JSON.stringify({ t: 'offer', sdp: pc.localDescription, dev: this.kernel?.vfs?.getDeviceId() }));
  }

  async acceptPairingOffer(offerToken) {
    const parsed = JSON.parse(atob(String(offerToken).trim()));
    if (parsed.t !== 'offer' || !parsed.sdp) throw new Error('Invalid pairing offer token');
    this.rtc?.close();
    const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    this.rtc = pc;
    pc.ondatachannel = (ev) => this._wireDataChannel(ev.channel);
    await pc.setRemoteDescription(parsed.sdp);
    await pc.setLocalDescription(await pc.createAnswer());
    await this._gatherIce(pc);
    return btoa(JSON.stringify({ t: 'answer', sdp: pc.localDescription, dev: this.kernel?.vfs?.getDeviceId() }));
  }

  async completePairingAnswer(answerToken) {
    const parsed = JSON.parse(atob(String(answerToken).trim()));
    if (parsed.t !== 'answer' || !parsed.sdp || !this.rtc) throw new Error('Invalid pairing answer token');
    await this.rtc.setRemoteDescription(parsed.sdp);
    return { ok: true, peer: parsed.dev };
  }

  connectRelay({ url, relaySecret, storeGroupId }) {
    if (!url || !relaySecret) throw new Error('Relay URL and encryption secret required');
    this._relaySecret = relaySecret;
    if (storeGroupId) this.setConfig({ storeGroupId, relayUrl: url });
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      ws.onopen = () => {
        this.relayWs = ws;
        ws.send(JSON.stringify({ hello: true, storeId: this.cfg.storeGroupId, deviceId: this.kernel?.vfs?.getDeviceId() }));
        this._emit('net:relay-open', { url });
        resolve({ ok: true });
      };
      ws.onerror = () => reject(new Error(`WSS relay failed: ${url}`));
      ws.onmessage = async (ev) => {
        try {
          const pkt = JSON.parse(ev.data);
          if (pkt.enc && this._relaySecret) {
            const msg = await this.kernel.license.decryptJson(pkt.enc, this._relaySecret);
            if (msg.from !== this.kernel.vfs.getDeviceId() && Array.isArray(msg.deltas)) {
              await this.kernel.vfs.mergeRemoteDeltas(msg.deltas);
              this.lastSyncAt = Date.now();
            }
          }
        } catch {}
      };
    });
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
    } finally { clearTimeout(timer); }
  }

  async listOllamaModels(baseUrl = this.cfg.ollamaUrl) {
    const { res } = await this._fetchTimed(`${baseUrl.replace(/\/+$/, '')}/api/tags`, {}, 5000);
    if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
    return ((await res.json()).models || []).map((m) => m.name);
  }

  async ollama(prompt, opts = {}) {
    const base = (opts.baseUrl || this.cfg.ollamaUrl).replace(/\/+$/, '');
    const model = opts.model || this.cfg.ollamaModel;
    if (opts.provider === 'openwebui') {
      const owUrl = `${(opts.openWebUIUrl || this.cfg.openWebUIUrl).replace(/\/+$/, '')}/api/chat/completions`;
      const headers = { 'Content-Type': 'application/json' };
      if (opts.apiKey) headers.Authorization = `Bearer ${opts.apiKey}`;
      const { res, rttMs } = await this._fetchTimed(owUrl, { method: 'POST', headers, body: JSON.stringify({ model, messages: [{ role: 'user', content: prompt }] }) }, 30000);
      if (!res.ok) throw new Error(`OpenWebUI HTTP ${res.status}`);
      const data = await res.json();
      return { text: data.choices?.[0]?.message?.content || '', model, rttMs, raw: data };
    }
    const payload = { model, prompt, system: opts.system || '', stream: false, ...(opts.images ? { images: opts.images } : {}) };
    const { res, rttMs } = await this._fetchTimed(`${base}/api/generate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }, 45000);
    if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
    const data = await res.json();
    return { text: data.response || '', model, rttMs, raw: data };
  }

  async doh(domain, type = 'A', provider = this.cfg.dohProvider) {
    const qName = String(domain || '').trim().replace(/^https?:\/\//i, '').split('/')[0];
    const qType = String(type || 'A').toUpperCase();
    const ep = provider === 'google'
      ? `https://dns.google/resolve?name=${encodeURIComponent(qName)}&type=${encodeURIComponent(qType)}`
      : `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(qName)}&type=${encodeURIComponent(qType)}`;
    const { res, rttMs } = await this._fetchTimed(ep, { headers: { Accept: 'application/dns-json' } }, 7000);
    if (!res.ok) throw new Error(`DoH HTTP ${res.status}`);
    const data = await res.json();
    return { ok: data.Status === 0, status: data.Status, provider, domain: qName, type: qType, rttMs, answers: data.Answer || [] };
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
    return { title: doc.title || 'Untitled Page', text: (doc.body?.innerText || doc.body?.textContent || '').replace(/\n{3,}/g, '\n\n').trim() };
  }

  async smartFetch(rawUrl, opts = {}) {
    const url = this.normalizeUrl(rawUrl);
    const tryFetch = async (target, modeLabel) => {
      const { res, rttMs } = await this._fetchTimed(target, { cache: 'no-store' }, 9000);
      const headers = {};
      res.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
      const body = await res.text();
      return { ok: res.ok, status: res.status, url, mode: modeLabel, rttMs, headers, frameBlocked: this.isFrameBlocked(headers), body, readable: this.extractText(body) };
    };
    try { return await tryFetch(url, 'direct'); }
    catch (err) {
      const proxy = opts.proxyUrl || this.cfg.corsProxy;
      if (proxy) { try { return await tryFetch(`${proxy}${encodeURIComponent(url)}`, 'proxy'); } catch {} }
      return { ok: false, status: 0, url, mode: 'blocked', corsBlocked: true, frameBlocked: true, error: err.message };
    }
  }

  _emit(name, detail) { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(name, { detail })); }
}

export const netBridge = new NetBridge();
if (typeof window !== 'undefined') window.WebOS_Net = netBridge;
export default netBridge;
