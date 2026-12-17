// sw.js — OmniVault Offline-First PWA Service Worker

const CACHE_NAME = 'omnivault-os-v2.0.0';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './styles/os_shell.css',
  './registry/manifest.json',
  './kernel/vfs.js',
  './kernel/pkg_manager.js',
  './kernel/license_mgr.js',
  './kernel/hal_bridge.js',
  './kernel/net_bridge.js',
  './kernel/sys_doctor.js',
  './kernel/app_sdk.js',
  './kernel/audio_synth.js',
  './kernel/portable_compiler.js',
  './kernel/wm.js',
  './kernel/shell_modals.js',
  './apps/inventory.html',
  './apps/pos.html',
  './apps/shift_control.html',
  './apps/order_bridge.html',
  './apps/cc_emulator.html'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS).catch(() => {})).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Network-first for OTA manifest so version updates are detected immediately online
  if (url.pathname.endsWith('/registry/manifest.json')) {
    event.respondWith(
      fetch(event.request).then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(event.request, clone));
        return res;
      }).catch(() => caches.match(event.request))
    );
    return;
  }

  // Cache-first with background refresh for OS shell & app modules
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request).then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(event.request, clone));
        }
        return res;
      }).catch(() => cached);
      return cached || networkFetch;
    })
  );
});
