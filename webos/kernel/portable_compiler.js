export class PortableCompiler {
  async _fetchText(path) {
    try {
      const r = await fetch(path, { cache: 'no-cache' });
      return r.ok ? await r.text() : null;
    } catch { return null; }
  }

  _collectCssFallback() {
    const out = [];
    for (const s of [...document.styleSheets]) {
      try { out.push([...s.cssRules].map((r) => r.cssText).join('\n')); } catch {}
    }
    return out.join('\n');
  }

  _safeJson(obj) {
    return JSON.stringify(obj).replace(/<\//g, '<\\/');
  }

  async exportSnapshot(kernel, filename = 'My_Portable_WebOS.html') {
    const os = kernel.os === 'macos9' ? 'macos9' : 'win9x';
    const vfsNodes = await kernel.vfs.exportAll();
    const skinCss = (await this._fetchText(`./skins/${os}/${os}.css`)) || this._collectCssFallback();
    const manifestRaw = await this._fetchText('./registry/manifest.json');

    const modPaths = [
      './kernel/vfs.js', './kernel/wm.js', './kernel/net_bridge.js',
      './kernel/audio_synth.js', './kernel/portable_compiler.js', './kernel/pkg_manager.js',
      os === 'win9x' ? './skins/win9x/win9x_explorer.js' : './skins/macos9/macos9_finder.js',
      `./skins/${os}/${os}_shell.js`
    ];

    const modules = {};
    for (const p of modPaths) {
      const code = await this._fetchText(p);
      if (code) modules[p] = code;
    }

    const apps = {};
    for (const id of ['winamp', 'netguard', 'browser', 'pkg_studio', 'ai_console']) {
      const html = await this._fetchText(`./apps/${id}.html`);
      if (html) apps[`./apps/${id}.html`] = html;
    }

    const snapshot = {
      exportedAt: new Date().toISOString(),
      os,
      netCfg: kernel.net?.getConfig() || {},
      vfsNodes,
      manifest: manifestRaw ? JSON.parse(manifestRaw) : { apps: [], skins: [] },
      apps
    };

    const html = this._buildHtml(snapshot, skinCss, modules);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    return { filename, bytes: blob.size, nodeCount: vfsNodes.length, fullBundle: Object.keys(modules).length >= 6 };
  }

  _buildHtml(snapshot, css, modules) {
    const endScr = '<' + '/script>';
    const bootScript = Object.keys(modules).length >= 6
      ? this._fullBootScript(snapshot.os)
      : this._fallbackViewerScript();

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>My Portable WebOS (${snapshot.os})</title>
  <style>*{box-sizing:border-box;margin:0;padding:0}html,body,#os-desktop{width:100%;height:100%;overflow:hidden}${css}</style>
</head>
<body>
  <div id="os-desktop"></div>
  <script id="webos-snap" type="application/json">${this._safeJson(snapshot)}${endScr}
  <script id="webos-mods" type="application/json">${this._safeJson(modules)}${endScr}
  <script type="module">${bootScript}${endScr}
</body>
</html>`;
  }

  _fullBootScript(os) {
    const shellPath = `./skins/${os}/${os}_shell.js`;
    const utilPath = os === 'win9x' ? './skins/win9x/win9x_explorer.js' : './skins/macos9/macos9_finder.js';
    return `
      const snap = JSON.parse(document.getElementById('webos-snap').textContent);
      const mods = JSON.parse(document.getElementById('webos-mods').textContent);
      const urls = {};
      const order = ['./kernel/vfs.js','./kernel/wm.js','./kernel/net_bridge.js','./kernel/audio_synth.js','./kernel/portable_compiler.js','./kernel/pkg_manager.js','${utilPath}','${shellPath}'];
      const rewrite = (src) => src
        .replace(/(['"])\\.\\/([^'"]+)\\1/g, (m, q, rel) => {
          const k1 = './' + rel, k2 = './kernel/' + rel, k3 = './skins/${os}/' + rel;
          const hit = urls[k1] || urls[k2] || urls[k3];
          return hit ? q + hit + q : m;
        });
      for (const k of order) {
        if (!mods[k]) continue;
        urls[k] = URL.createObjectURL(new Blob([rewrite(mods[k])], { type: 'text/javascript' }));
      }
      const origFetch = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const key = typeof input === 'string' ? input : input?.url;
        if (key === './registry/manifest.json') return new Response(JSON.stringify(snap.manifest), { status: 200 });
        if (snap.apps[key]) return new Response(snap.apps[key], { status: 200, headers: { 'Content-Type': 'text/html' } });
        return origFetch(input, init);
      };
      const [{ vfs }, { wm }, { netBridge }, { audioSynth }, { portableCompiler }, { pkgManager }, shell] = await Promise.all([
        import(urls['./kernel/vfs.js']), import(urls['./kernel/wm.js']),
        import(urls['./kernel/net_bridge.js']), import(urls['./kernel/audio_synth.js']),
        import(urls['./kernel/portable_compiler.js']), import(urls['./kernel/pkg_manager.js']),
        import(urls['${shellPath}'])
      ]);
      await vfs.init();
      await vfs.importAll(snap.vfsNodes);
      netBridge.setConfig(snap.netCfg);
      const kernel = { os: snap.os, vfs, wm, net: netBridge, audio: audioSynth, compiler: portableCompiler, pkg: pkgManager, desktop: document.getElementById('os-desktop') };
      const origResolve = pkgManager.resolveAppSource.bind(pkgManager);
      pkgManager.resolveAppSource = async (id) => {
        const r = await origResolve(id);
        if (r?.url && snap.apps[r.url]) return { app: r.app, html: snap.apps[r.url], url: null };
        return r;
      };
      await pkgManager.init(kernel);
      await shell.boot(kernel);`;
  }

  _fallbackViewerScript() {
    return `
      const snap = JSON.parse(document.getElementById('webos-snap').textContent);
      const d = document.getElementById('os-desktop');
      d.style.cssText = 'padding:20px;font-family:monospace;background:#111;color:#0f0;overflow:auto';
      d.innerHTML = '<h2>Portable WebOS Snapshot (' + snap.os + ')</h2><p>Exported: ' + snap.exportedAt + ' | VFS Nodes: ' + snap.vfsNodes.length + '</p><hr style="margin:10px 0">' +
        snap.vfsNodes.filter(n => n.mime !== 'inode/directory').map(n => '<details style="margin:6px 0"><summary>' + n.id + ' (' + n.mime + ')</summary><pre style="color:#ccc;padding:8px;background:#222">' + String(n.content || '').replace(/</g,'&lt;') + '</pre></details>').join('');`;
  }
}

export const portableCompiler = new PortableCompiler();
if (typeof window !== 'undefined') window.WebOS_Compiler = portableCompiler;
export default portableCompiler;
