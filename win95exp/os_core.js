/**
 * ==========================================================================
 * OS CORE KERNEL ENGINE - RUNTIME INSTANCE CONTROLLER (PART 1 - FIXED)
 * ==========================================================================
 */

window.OS_State = {
    openWindows: new Map(),
    focusedWindowId: null,
    highestZIndex: 100,
    activeFullscreenApp: null
};

// Global Kernel Event Controller
window.UI = {
    init: function() {
        this.loadSavedConfiguration();
        this.applySystemSettings();
        this.renderDesktopShortcuts();
        this.renderStartMenu();
        this.startSystemClock();
        this.bindGlobalEvents();
    },

    loadSavedConfiguration: function() {
        const stored = localStorage.getItem('webos_sys_registry');
        if (stored) {
            try {
                window.SYS_CONFIG = JSON.parse(stored);
            } catch(e) {
                console.error("Registry sync collision. Restoring static configuration defaults.", e);
            }
        }
    },

    applySystemSettings: function() {
        const sys = window.SYS_CONFIG.system;
        document.documentElement.setAttribute('data-theme', sys.currentTheme || 'classic');
        if (sys.crtEffectActive) {
            document.body.classList.add('crt-active');
        } else {
            document.body.classList.remove('crt-active');
        }
    },

    renderDesktopShortcuts: function() {
        const canvas = document.getElementById('desktopCanvas');
        canvas.innerHTML = '';
        window.SYS_CONFIG.shortcuts.forEach(shortcut => {
            const el = document.createElement('div');
            el.className = 'shortcut-icon';
            el.setAttribute('tabindex', '0');
            el.setAttribute('data-id', shortcut.id);
            el.innerHTML = `
                <div class="icon-graphic">${shortcut.iconSymbol}</div>
                <div class="icon-label">${shortcut.title}</div>
            `;
            el.addEventListener('dblclick', () => this.launchApplication(shortcut.id));
            el.addEventListener('click', (e) => {
                e.stopPropagation();
                this.selectShortcut(el);
            });
            canvas.appendChild(el);
        });
    },

    selectShortcut: function(targetEl) {
        document.querySelectorAll('.shortcut-icon').forEach(el => el.classList.remove('selected'));
        targetEl.classList.add('selected');
    },

    clearSelection: function(e) {
        if (e.target.classList.contains('desktop-canvas')) {
            document.querySelectorAll('.shortcut-icon').forEach(el => el.classList.remove('selected'));
            this.closeStartMenu();
        }
    },

    renderStartMenu: function() {
        const menuContainer = document.getElementById('startMenuItems');
        menuContainer.innerHTML = '';
        
        window.SYS_CONFIG.startMenu.categories.forEach(cat => {
            const row = document.createElement('div');
            row.className = 'start-menu-row';
            row.innerHTML = `<span>${cat.iconSymbol}</span> <strong>${cat.name} ➔</strong>`;
            
            row.addEventListener('click', (e) => {
                e.stopPropagation();
                this.executeAppBranchToggle(cat, row);
            });
            menuContainer.appendChild(row);
        });

        const separator = document.createElement('div');
        separator.className = 'start-menu-separator';
        menuContainer.appendChild(separator);

        const shutdownRow = document.createElement('div');
        shutdownRow.className = 'start-menu-row';
        shutdownRow.innerHTML = `<span>❌</span> <strong>Reset Desktop Layout...</strong>`;
        shutdownRow.addEventListener('click', () => {
            if(confirm("Restore default configuration profiles? This resets browser memory data.")) {
                localStorage.removeItem('webos_sys_registry');
                location.reload();
            }
        });
        menuContainer.appendChild(shutdownRow);
    },

    executeAppBranchToggle: function(category, element) {
        // Build sub-elements on demand to bypass multi-layer folder hurdles completely
        const existingSub = element.querySelector('.sub-folder-menu');
        if (existingSub) {
            existingSub.remove();
            return;
        }
        
        document.querySelectorAll('.sub-folder-menu').forEach(menu => menu.remove());
        
        const subMenu = document.createElement('div');
        subMenu.className = 'window-frame sub-folder-menu';
        subMenu.style.position = 'absolute';
        subMenu.style.left = '100%';
        subMenu.style.top = '0';
        subMenu.style.width = '200px';
        subMenu.style.background = 'var(--bg-panel)';
        subMenu.style.zIndex = '99999';
        
        const masterAppList = [...window.SYS_CONFIG.shortcuts, ...Object.values(window.SYS_CONFIG.nativeApps)];
        
        category.apps.forEach(appId => {
            const app = masterAppList.find(a => a.id === appId);
            if (!app) return;
            
            const subRow = document.createElement('div');
            subRow.className = 'start-menu-row';
            subRow.innerHTML = `<span>${app.iconSymbol}</span> <span>${app.title}</span>`;
            subRow.addEventListener('click', (e) => {
                e.stopPropagation();
                this.launchApplication(app.id);
                this.closeStartMenu();
            });
            subMenu.appendChild(subRow);
        });
        
        element.appendChild(subMenu);
    },

    startSystemClock: function() {
        const clock = document.getElementById('systemClock');
        const updateTime = () => {
            const now = new Date();
            clock.innerText = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        };
        updateTime();
        setInterval(updateTime, 60000);
    }
};

/**
 * ==========================================================================
 * OS CORE KERNEL ENGINE - WINDOW MANAGER & EVENT DRIVERS (PART 2)
 * ==========================================================================
 */

Object.assign(window.UI, {
    bindGlobalEvents: function() {
        document.addEventListener('click', () => this.closeStartMenu());
        window.addEventListener('resize', () => this.normalizeBounds());
    },

    toggleStartMenu: function(e) {
        if (e) e.stopPropagation();
        const menu = document.getElementById('startMenu');
        const btn = document.getElementById('startBtn');
        menu.classList.toggle('open');
        btn.classList.toggle('active');
    },

    closeStartMenu: function() {
        document.getElementById('startMenu').classList.remove('open');
        document.getElementById('startBtn').classList.remove('active');
    },

    launchApplication: function(appId) {
        let app = window.SYS_CONFIG.shortcuts.find(s => s.id === appId);
        if (!app) app = window.SYS_CONFIG.nativeApps[appId];
        if (!app) return;

        if (app.launchMode === "breakout") {
            window.open(app.path, '_blank');
            return;
        }
        if (app.launchMode === "fullscreen_os") {
            this.enterFullscreenMode(app);
            return;
        }
        this.createWindow(app);
    },

    createWindow: function(app) {
        if (window.OS_State.openWindows.has(app.id)) {
            this.focusWindow(app.id);
            return;
        }

        const win = document.createElement('div');
        win.className = 'window-frame';
        win.id = `win_${app.id}`;
        win.style.width = `${app.windowWidth || 640}px`;
        win.style.height = `${app.windowHeight || 480}px`;
        win.style.left = `${50 + (window.OS_State.openWindows.size * 25)}px`;
        win.style.top = `${50 + (window.OS_State.openWindows.size * 25)}px`;

        win.innerHTML = `
            <div class="window-header" onmousedown="UI.initDrag(event, '${app.id}')">
                <span class="window-title">${app.iconSymbol} ${app.title}</span>
                <div class="window-controls">
                    <button class="win-sys-btn" onclick="UI.minimizeWindow('${app.id}')">_</button>
                    <button class="win-sys-btn" onclick="UI.toggleMaximize('${app.id}')">🗖</button>
                    <button class="win-sys-btn" onclick="UI.destroyWindow('${app.id}')" style="margin-left:2px;font-weight:bold;">X</button>
                </div>
            </div>
            <div class="window-body">
                <iframe class="window-iframe" src="${app.path}"></iframe>
            </div>
        `;

        win.addEventListener('mousedown', () => this.focusWindow(app.id));
        document.body.appendChild(win);

        window.OS_State.openWindows.set(app.id, { el: win, isMaximized: false });
        this.appendTaskTab(app);
        this.focusWindow(app.id);
    },

    focusWindow: function(appId) {
        window.OS_State.focusedWindowId = appId;
        window.OS_State.highestZIndex += 1;
        
        window.OS_State.openWindows.forEach((winObj, id) => {
            if (id === appId) {
                winObj.el.classList.add('focused');
                winObj.el.style.zIndex = window.OS_State.highestZIndex;
                const iframe = winObj.el.querySelector('iframe');
                if (iframe) iframe.contentWindow.focus();
            } else {
                winObj.el.classList.remove('focused');
            }
        });
        this.syncTaskbarTabs();
    },

    destroyWindow: function(appId) {
        const winObj = window.OS_State.openWindows.get(appId);
        if (winObj) {
            const iframe = winObj.el.querySelector('iframe');
            if (iframe) iframe.src = ""; // Purge process loop & sound footprints
            winObj.el.remove();
            window.OS_State.openWindows.delete(appId);
            this.removeTaskTab(appId);
        }
    },

    appendTaskTab: function(app) {
        const tray = document.getElementById('taskRunningApps');
        const tab = document.createElement('div');
        tab.className = 'task-tab';
        tab.id = `tab_${app.id}`;
        tab.innerHTML = `${app.iconSymbol} ${app.title}`;
        tab.addEventListener('click', () => this.focusWindow(app.id));
        tray.appendChild(tab);
    },

    removeTaskTab: function(appId) {
        const tab = document.getElementById(`tab_${appId}`);
        if (tab) tab.remove();
    },

    syncTaskbarTabs: function() {
        document.querySelectorAll('.task-tab').forEach(tab => {
            tab.classList.remove('active');
            if (tab.id === `tab_${window.OS_State.focusedWindowId}`) {
                tab.classList.add('active');
            }
        });
    },

    enterFullscreenMode: function(app) {
        window.OS_State.activeFullscreenApp = app;
        const portal = document.getElementById('fullscreenAppPortal');
        const iframe = document.getElementById('fullscreenIframe');
        document.getElementById('fullscreenAppName').innerText = `RUNNING SYSTEM ENVELOPE: ${app.title.toUpperCase()}`;
        
        iframe.src = app.path;
        portal.style.display = 'block';
        
        iframe.onload = () => iframe.contentWindow.focus();
    },

    closeFullscreen: function() {
        const portal = document.getElementById('fullscreenAppPortal');
        const iframe = document.getElementById('fullscreenIframe');
        iframe.src = "";
        portal.style.display = 'none';
        window.OS_State.activeFullscreenApp = null;
    },

    minimizeFullscreen: function() {
        alert("Fullscreen minimized. Use top bar escape panel to return or close.");
        this.closeFullscreen();
    }
});
/**
 * ==========================================================================
 * OS CORE KERNEL ENGINE - DRAG MECHANICS & LIFECYCLE REBOOT (PART 3)
 * ==========================================================================
 */

Object.assign(window.UI, {
    initDrag: function(e, appId) {
        e.preventDefault();
        const winObj = window.OS_State.openWindows.get(appId);
        if (!winObj || winObj.isMaximized) return;

        this.focusWindow(appId);
        
        let startX = e.clientX;
        let startY = e.clientY;
        let startLeft = parseInt(winObj.el.style.left, 10) || 50;
        let startTop = parseInt(winObj.el.style.top, 10) || 50;

        const doDrag = (moveEvent) => {
            const deltaX = moveEvent.clientX - startX;
            const deltaY = moveEvent.clientY - startY;
            winObj.el.style.left = `${startLeft + deltaX}px`;
            winObj.el.style.top = `${startTop + deltaY}px`;
        };

        const stopDrag = () => {
            document.removeEventListener('mousemove', doDrag);
            document.removeEventListener('mouseup', stopDrag);
        };

        document.addEventListener('mousemove', doDrag);
        document.addEventListener('mouseup', stopDrag);
    },

    toggleMaximize: function(appId) {
        const winObj = window.OS_State.openWindows.get(appId);
        if (!winObj) return;

        if (!winObj.isMaximized) {
            // Cache current placement before scaling layout bounds
            winObj.savedCoords = {
                left: winObj.el.style.left,
                top: winObj.el.style.top,
                width: winObj.el.style.width,
                height: winObj.el.style.height
            };

            winObj.el.style.top = "0px";
            winObj.el.style.left = "0px";
            winObj.el.style.width = "100%";
            winObj.el.style.height = "calc(100% - 40px)";
            winObj.isMaximized = true;
        } else {
            // Restore previous bounded box shapes
            winObj.el.style.left = winObj.savedCoords.left;
            winObj.el.style.top = winObj.savedCoords.top;
            winObj.el.style.width = winObj.savedCoords.width;
            winObj.el.style.height = winObj.savedCoords.height;
            winObj.isMaximized = false;
        }
    },

    minimizeWindow: function(appId) {
        // Toggle opacity or move out of boundary space without clearing memory cycles
        const winObj = window.OS_State.openWindows.get(appId);
        if (winObj) {
            winObj.el.style.display = winObj.el.style.display === "none" ? "flex" : "none";
            if(winObj.el.style.display !== "none") {
                this.focusWindow(appId);
            }
        }
    },

    normalizeBounds: function() {
        // Ensure viewport changes don't permanently orphan window panels out of bounds
        window.OS_State.openWindows.forEach(winObj => {
            const rightEdge = parseInt(winObj.el.style.left, 10);
            if (rightEdge > window.innerWidth) {
                winObj.el.style.left = `${window.innerWidth - 200}px`;
            }
        });
    }
});

// Trigger initial baseline system load
window.addEventListener('DOMContentLoaded', () => window.UI.init());
