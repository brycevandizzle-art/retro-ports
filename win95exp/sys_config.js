/**
 * ==========================================================================
 * SYSTEM REGISTRY ENVIRONMENT DATA CONFIGURATION MATRIX
 * ==========================================================================
 * Modifying this structured schema file re-configures the entire global OS 
 * deployment footprint, settings panels, and shortcut execution mapping.
 */

window.SYS_CONFIG = {
    // Default Global System Settings Profiles
    system: {
        osName: "WebOS Terminal",
        currentTheme: "classic",      // Options: 'classic' | 'dark-mode' | 'cyberpunk'
        crtEffectActive: true,        // Toggleable vacuum tube retro display matrix
        backgroundMusicUrl: "",       // Stream path for MIDI/BGM layer integrations
        soundEffectsEnabled: true     // Global audio trigger flag
    },

    // Desktop Shortcut Links Deployment Grid Arrays
    shortcuts: [
        {
            id: "aim_emulator",
            title: "AIM Dial-up Emulator.lnk",
            iconSymbol: "💬",
            path: "v2/index.html",
            launchMode: "windowed",    // Execution options: 'windowed' | 'fullscreen_os' | 'breakout'
            windowWidth: 850,
            windowHeight: 600
        },
        {
            id: "tank_arena",
            title: "Tank Arena v2.0.lnk",
            iconSymbol: "🪖",
            path: "games/tank/index.html",
            launchMode: "fullscreen_os",
            windowWidth: 1024,
            windowHeight: 768
        },
        {
            id: "historical_v1",
            title: "AIM Archive v1.0.lnk",
            iconSymbol: "🗄️",
            path: "v1/index.html",
            launchMode: "windowed",
            windowWidth: 600,
            windowHeight: 450
        }
    ],

    // Start Menu Cascade Branch Categories & Hierarchy Mapping
    startMenu: {
        categories: [
            {
                name: "Programs",
                iconSymbol: "📁",
                apps: ["aim_emulator", "tank_arena"]
            },
            {
                name: "System Tools",
                iconSymbol: "🛠️",
                apps: ["control_panel", "link_installer"]
            },
            {
                name: "Historical Archives",
                iconSymbol: "📁",
                apps: ["historical_v1"]
            }
        ]
    },

    // Internal Native Core System Applications Mapping Registry
    nativeApps: {
        control_panel: {
            id: "control_panel",
            title: "System Control Panel",
            iconSymbol: "🎛️",
            path: "apps/control_panel.html", 
            launchMode: "windowed",
            windowWidth: 500,
            windowHeight: 400
        },
        link_installer: {
            id: "link_installer",
            title: "Link Application Installer Wizard",
            iconSymbol: "📥",
            path: "apps/link_installer.html",
            launchMode: "windowed",
            windowWidth: 550,
            windowHeight: 450
        }
    }
};
