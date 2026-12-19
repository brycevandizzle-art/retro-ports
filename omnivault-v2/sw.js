/*
Copyright (c) 2026 Bryce VandeZande. All Rights Reserved.
PROPRIETARY AND CONFIDENTIAL.
This software, source code, architecture, and associated documentation are the exclusive intellectual property of Bryce VandeZande. Unauthorized copying, modification, distribution, reverse engineering, or commercial use of this file, via any medium, is strictly prohibited without express written permission from the copyright holder.
*/

// sw.js — OmniVault Supreme Edition Offline-First PWA Service Worker

const CACHE_NAME = 'omnivault-supreme-v3.0.0';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './styles/os_shell.css',
  './registry/manifest.json',
  './kernel/schema.js',
  './kernel/storage_adapter.js',
  './kernel/rbac_and_crypto.js',
  './kernel/event_bus.js',
  './kernel/hal_bridge.js',
  './kernel/net_bridge.js',
  './kernel/sys_doctor.js',
  './kernel/pkg_manager.js',
  './kernel/app_sdk.js',
  './kernel/audio_synth.js',
  './kernel/portable_compiler.js',
  './kernel/wm.js',
  './kernel/shell_modals.js',
  './apps/pos_register.html',
  './apps/server_pos.html',
  './apps/kds_makeline.html',
  './apps/driver_dispatch.html',
  './apps/inventory_bom.html',
  './apps/timeclock_cashout.html',
  './apps/order_bridge.html',
  './apps/ui_designer.html',
  './apps/reports_hq.html',
  './apps/cc_emulator.html',
  './apps/inventory_ai.js',
  './apps/inventory_labels.js',
  './apps/pos_tax.js',
  './tools/packer.html'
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
