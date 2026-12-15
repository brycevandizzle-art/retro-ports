/**
 * TANK ARENA // UNIFIED BUILD MANIFEST
 * Single source of truth shared by Angle 1 (index.html) and Phase 2 POCs (concepts/).
 *
 * HOW TO ADD A NEW VERSION OR HISTORIC BUILD:
 * 1. Upload your build folder (e.g., tank-arena-mmo/v4/index.html or tank-arena-97/v2/index.html).
 * 2. Copy one object inside `builds` below and update `id`, `version`, `title`, `path`, etc.
 * 3. Move `latest: true` to the newest build in that track (and set older ones to `latest: false`).
 *
 * Valid `track` values: "dosbox" | "port97" | "mmo"
 * Valid `status` values: "production" | "dev" | "archive" | "upcoming"
 */
window.TANK_ARENA_BUILDS = {
  tracks: [
    {
      id: "dosbox",
      name: "1997 Original (MS-DOS)",
      shortName: "1997 MS-DOS",
      badge: "AUTHENTIC 1997",
      accent: "cyan",
      icon: "💾",
      tagline: "The original 1997 TANK.EXE executable running inside a 100% self-hosted js-dos 8.5.4 VM.",
      specs: ["TANK.EXE", "DOSBox WASM", "4:3 CRT Aspect", "Self-Hosted"]
    },
    {
      id: "port97",
      name: "Tank Arena '97 (HTML5 Vector)",
      shortName: "HTML5 '97",
      badge: "ARCADE VECTOR PORT",
      accent: "green",
      icon: "🕹️",
      tagline: "Native browser HTML5 Canvas port featuring authentic physics curves, split-screen, and WebRTC P2P.",
      specs: ["HTML5 Canvas", "Split-Screen", "WebRTC P2P", "Zero Emulation"]
    },
    {
      id: "mmo",
      name: "Tank Arena '97: MMO Edition",
      shortName: "MMO Edition",
      badge: "FLAGSHIP PROJECT",
      accent: "gold",
      icon: "🌐",
      tagline: "Sprite-true persistent 2D world with modular upgrade trees, loot pools, trade hubs, and factions.",
      specs: ["Persistent World", "Upgrade Trees", "Factions & Loot", "Active Lineage"]
    }
  ],

  builds: [
    {
      id: "dosbox-1997",
      track: "dosbox",
      version: "1997.DOS",
      title: "Original MS-DOS Release",
      era: "Original Hardware Era",
      status: "production",
      latest: true,
      path: "../tank-arena-dosbox/index.html",
      date: "1997 / Ported 2026",
      desc: "Authentic 1997 MS-DOS TANK.EXE auto-mounted and launched via self-hosted js-dos v8.5.4.",
      changelog: [
        "100% self-hosted emulators & tankarena.zip",
        "Auto-executes TANK.EXE with 4:3 CRT aspect scaling"
      ]
    },
    {
      id: "port97-v1",
      track: "port97",
      version: "v1.0.0",
      title: "HTML5 Vector Port",
      era: "HTML5 Arcade Era",
      status: "production",
      latest: true,
      path: "../tank-arena-97/index.html",
      date: "Current",
      desc: "Direct HTML5 Canvas port with split-screen combat and WebRTC peer-to-peer matchmaking.",
      changelog: [
        "Hardware-accelerated 2D canvas vector rendering",
        "Split-screen local & WebRTC peer matchmaking"
      ]
    },
    {
      id: "mmo-v3",
      track: "mmo",
      version: "v3.0.0",
      title: "Weapon Array Integration",
      era: "MMO Era // Live Pipeline",
      status: "dev",
      latest: true,
      path: "../tank-arena-mmo/v3/index.html",
      date: "Latest Build",
      desc: "Next-gen experimental combat tracking, advanced ordnance structures, and reactive physics partitions.",
      changelog: [
        "Experimental projectile models",
        "Live matrix layout testing"
      ]
    },
    {
      id: "mmo-v2",
      track: "mmo",
      version: "v2.0.0",
      title: "Complete Engine Expansion",
      era: "MMO Era // Core Engine",
      status: "production",
      latest: false,
      path: "../tank-arena-mmo/v2/index.html",
      date: "Stable Release",
      desc: "Custom structural movement setups, spatial sound arrays, state engines, and precision gameplay matrices.",
      changelog: [
        "Full game loop integration",
        "Sound spatial mechanics asset pool",
        "Extended enemy logic loops"
      ]
    },
    {
      id: "mmo-v1",
      track: "mmo",
      version: "v1.0.0",
      title: "Structural Genesis Frame",
      era: "MMO Era // Genesis",
      status: "archive",
      latest: false,
      path: "../tank-arena-mmo/v1/index.html",
      date: "Genesis",
      desc: "Clean boilerplate workspace, absolute vector initialization, hardware canvas mapping, and viewport auto-scaling.",
      changelog: [
        "Base configuration initialized",
        "Anti-aliasing canvas scaling normalization"
      ]
    }
  ]
};
