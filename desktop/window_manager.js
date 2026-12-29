// =========================================================================
// eSevaDraft Desktop App — Window Manager & Anti-Tamper Shield
// =========================================================================
const { app, BrowserWindow, shell, screen, Tray, Menu, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const localServer = require('./local_server');

let mainWindow = null;
let appTray = null;
let trayHintShown = false;

function getTrayPrefPath() {
    try {
        if (typeof app !== 'undefined' && app.getPath) {
            return path.join(app.getPath('userData'), 'tray_prefs.json');
        }
    } catch (_) {}
    return path.join(__dirname, 'tray_prefs.json');
}

function getBackgroundTrayPref() {
    try {
        const p = getTrayPrefPath();
        if (fs.existsSync(p)) {
            const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
            if (parsed && typeof parsed.enabled === 'boolean') {
                return parsed.enabled;
            }
        }
    } catch (_) {}
    // Default ON so operators receive mobile-style Windows Toast notifications even when closed!
    // Operators can still disable anytime with 1 click inside the Notification Bell drawer.
    return true;
}

function isSilentStartupLaunch() {
    try {
        return Array.isArray(process.argv) && process.argv.includes('--hidden');
    } catch (_) {
        return false;
    }
}

function syncWindowsLoginAutoStart(enabled) {
    try {
        if (!app || typeof app.setLoginItemSettings !== 'function') return;
        if (!app.isPackaged) return;
        const val = Boolean(enabled);
        app.setLoginItemSettings({
            openAtLogin: val,
            openAsHidden: true,
            path: process.execPath,
            args: ['--hidden']
        });
    } catch (_) {}
}

function setBackgroundTrayPref(enabled) {
    const val = Boolean(enabled);
    try {
        const p = getTrayPrefPath();
        fs.writeFileSync(p, JSON.stringify({ enabled: val, updatedAt: new Date().toISOString() }), 'utf8');
    } catch (_) {}
    syncWindowsLoginAutoStart(val);
    if (val) {
        ensureSystemTray();
    } else {
        destroySystemTray();
    }
    return val;
}

function restoreMainWindowFromTray(openNotifs = false) {
    if (!mainWindow || mainWindow.isDestroyed()) {
        createMainWindow();
        return;
    }
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.moveTop();
    mainWindow.focus();
    if (openNotifs && mainWindow.webContents) {
        try { mainWindow.webContents.send('open-notifications-drawer'); } catch (_) {}
    }
}

function ensureSystemTray() {
    if (appTray && !appTray.isDestroyed()) return appTray;
    try {
        const iconPath = resolveAppIconPath();
        if (!iconPath) return null;
        appTray = new Tray(iconPath);
        appTray.setToolTip('eSevaDraft — தமிழ்நாடு அரசு சேவைகள் ஏஐ');
        const menu = Menu.buildFromTemplate([
            { label: 'eSevaDraft திற (Open App)', click: () => restoreMainWindowFromTray(false) },
            { label: '🔔 அறிவிப்புகள் பார் (Notifications)', click: () => restoreMainWindowFromTray(true) },
            { type: 'separator' },
            {
                label: 'முழுமையாக வெளியேறு (Quit)',
                click: () => {
                    global.__esevaForceQuit = true;
                    destroySystemTray();
                    app.quit();
                }
            }
        ]);
        appTray.setContextMenu(menu);
        appTray.on('click', () => restoreMainWindowFromTray(false));
        appTray.on('double-click', () => restoreMainWindowFromTray(false));
        return appTray;
    } catch (_) {
        return null;
    }
}

function destroySystemTray() {
    try {
        if (appTray && !appTray.isDestroyed()) {
            appTray.destroy();
        }
    } catch (_) {}
    appTray = null;
}

function resolveAppIconPath() {
    const candidates = [
        path.join(process.resourcesPath || '', 'icon.ico'),
        path.join(process.resourcesPath || '', 'icon.png'),
        path.join(process.resourcesPath || '', 'public', 'favicon.ico'),
        path.join(__dirname, 'build', 'icon.ico'),
        path.join(__dirname, 'build', 'icon.png'),
        path.join(__dirname, '..', 'public', 'favicon.ico')
    ];
    for (const c of candidates) {
        try {
            if (c && fs.existsSync(c)) return c;
        } catch (_) {}
    }
    return undefined;
}

function applyAntiTamperShield(win) {
    // 1. Prevent DevTools from opening
    win.webContents.on('devtools-opened', () => {
        win.webContents.closeDevTools();
    });

    // 2. Block inspection key shortcuts (F12, Ctrl+Shift+I, Ctrl+Shift+J, Ctrl+U)
    win.webContents.on('before-input-event', (event, input) => {
        if (input.key === 'F12' ||
            (input.control && input.shift && (input.key.toLowerCase() === 'i' || input.key.toLowerCase() === 'j')) ||
            (input.control && input.key.toLowerCase() === 'u')) {
            event.preventDefault();
        }
    });

    // 3. Navigation guard: keep eSevaDraft inside Electron; open govt portals in system browser
    win.webContents.on('will-navigate', (event, url) => {
        // Essential: Allow blob: and data: URLs so file downloads, photo crops and signatures work smoothly!
        if (url.startsWith('blob:') || url.startsWith('data:')) {
            return;
        }
        const allowedOrigins = ['https://esevadraft.in', 'https://gen-lang-client-0792225149.web.app', 'http://localhost:3000', 'http://127.0.0.1:3000'];
        const isAllowed = allowedOrigins.some(origin => url.startsWith(origin)) || /^http:\/\/(127\.0\.0\.1|localhost):300\d/.test(url);
        const isExternalAllowed =
            url.includes('tnpds.gov.in') ||
            url.includes('esevai.elcot.in') ||
            url.includes('tnreginet.gov.in') ||
            url.includes('wa.me/') ||
            url.includes('api.whatsapp.com') ||
            url.includes('web.whatsapp.com') ||
            url.startsWith('whatsapp://');
        if (!isAllowed) {
            event.preventDefault();
            if (isExternalAllowed) {
                shell.openExternal(url).catch(() => {});
            }
        }
    });

    // 4. window.open() calls (target="_blank") — open govt portals & WhatsApp in system browser/app, open documents in clean viewer
    win.webContents.setWindowOpenHandler(({ url }) => {
        const isExternalAllowed =
            url.includes('tnpds.gov.in') ||
            url.includes('esevai.elcot.in') ||
            url.includes('tnreginet.gov.in') ||
            url.includes('wa.me/') ||
            url.includes('api.whatsapp.com') ||
            url.includes('web.whatsapp.com') ||
            url.startsWith('whatsapp://');
        const isEsevaDraft = url.includes('esevadraft.in') || url.includes('localhost') || url.includes('127.0.0.1');
        if (isExternalAllowed) {
            shell.openExternal(url).catch(() => {});
            return { action: 'deny' };
        }
        if (isEsevaDraft) {
            return {
                action: 'allow',
                overrideBrowserWindowOptions: {
                    width: 920,
                    height: 780,
                    title: 'eSevaDraft — ஆவணப் பார்வை (Document Viewer)',
                    icon: resolveAppIconPath(),
                    autoHideMenuBar: true,
                    backgroundColor: '#0f172a'
                }
            };
        }
        return { action: 'deny' };
    });
}

function createMainWindow() {
    const appIcon = resolveAppIconPath();
    let restoreW = 1040;
    let restoreH = 640;
    try {
        const wa = screen.getPrimaryDisplay()?.workAreaSize;
        if (wa && wa.width && wa.height) {
            restoreW = Math.max(760, Math.min(1140, Math.round(wa.width * 0.78)));
            restoreH = Math.max(540, Math.min(720, Math.round(wa.height * 0.82)));
        }
    } catch (_) {}

    mainWindow = new BrowserWindow({
        width: restoreW,
        height: restoreH,
        minWidth: 720,
        minHeight: 520,
        center: true,
        resizable: true,
        maximizable: true,
        minimizable: true,
        show: false,
        title: 'eSevaDraft — தமிழ்நாடு அரசு சேவைகள் ஏஐ',
        icon: appIcon,
        backgroundColor: '#ffffff',
        autoHideMenuBar: true,
        titleBarStyle: 'hidden',
        titleBarOverlay: {
            color: '#ffffff',
            symbolColor: '#334155',
            height: 55
        },
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false,
            webSecurity: true,
            devTools: false
        }
    });

    mainWindow.removeMenu();
    mainWindow.setMenuBarVisibility(false);

    // Automatic Native Downloads Handler: Saves directly to Windows Downloads folder & opens in Explorer
    mainWindow.webContents.session.on('will-download', (event, item, webContents) => {
        const rawFilename = item.getFilename() || 'download.pdf';
        const safeFilename = rawFilename.replace(/[<>:"/\\|?*]+/g, '_');
        let downloadsDir = 'C:\\Users\\ADMIN\\Downloads';
        try {
            if (typeof app !== 'undefined' && app.getPath) {
                downloadsDir = app.getPath('downloads');
            }
        } catch (_) {}

        let savePath = path.join(downloadsDir, safeFilename);
        if (fs.existsSync(savePath)) {
            const ext = path.extname(safeFilename);
            const base = path.basename(safeFilename, ext);
            savePath = path.join(downloadsDir, `${base}_${Date.now()}${ext}`);
        }

        item.setSavePath(savePath);

        item.once('done', (event, state) => {
            if (state === 'completed') {
                console.log(`✅ [Desktop Engine] Download complete: ${savePath}`);
                try {
                    shell.showItemInFolder(savePath);
                } catch (_) {}
                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.webContents.send('download-completed', {
                        fileName: path.basename(savePath),
                        savePath: savePath
                    });
                }
            } else {
                console.warn(`⚠️ [Desktop Engine] Download ${state}: ${safeFilename}`);
            }
        });
    });

    try {
        mainWindow.webContents.setUserAgent(mainWindow.webContents.getUserAgent() + ' eSevaDraft-Desktop/' + (app.getVersion() || '1.1.24'));
    } catch (_) {}

    const forceVisibleForeground = () => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.moveTop();
        mainWindow.setAlwaysOnTop(true);
        mainWindow.focus();
        setTimeout(() => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.setAlwaysOnTop(false);
            }
        }, 1500);
    };

    const silentBoot = isSilentStartupLaunch();
    let windowRevealed = false;
    const revealOncePainted = () => {
        if (windowRevealed) return;
        windowRevealed = true;
        if (silentBoot) {
            // Started quietly by Windows login (--hidden): stay in System Tray with ZERO screen interruption!
            ensureSystemTray();
            try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.hide(); } catch (_) {}
            return;
        }
        try { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.maximize(); } catch (_) {}
        forceVisibleForeground();
    };

    // Never sit on a blank white screen before first paint; reveal immediately on ready-to-show (with 1.8s safety guard)
    const fallbackRevealTimer = setTimeout(revealOncePainted, 1800);

    mainWindow.on('page-title-updated', (event, title) => {
        if (title && (title.includes('http://') || title.includes('https://') || title.includes('.in'))) {
            event.preventDefault();
            mainWindow.setTitle('eSevaDraft — தமிழ்நாடு அரசு சேவைகள் ஏஐ');
        }
    });

    mainWindow.on('maximize', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('window-maximize-changed', true);
        }
    });
    mainWindow.on('unmaximize', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('window-maximize-changed', false);
        }
    });

    applyAntiTamperShield(mainWindow);

    mainWindow.once('ready-to-show', () => {
        clearTimeout(fallbackRevealTimer);
        revealOncePainted();
    });

    mainWindow.webContents.on('did-finish-load', () => {
        clearTimeout(fallbackRevealTimer);
        revealOncePainted();
        // Only warm up heavy Express backend AFTER the main UI has 100% painted (zero white-screen freeze!)
        if (typeof localServer.notifyMainUiPainted === 'function') {
            localServer.notifyMainUiPainted();
        }
    });

    (async () => {
        let targetUrl = process.env.ESEVA_DEV_URL || 'http://127.0.0.1:3000';
        if (!process.env.ESEVA_DEV_URL && typeof localServer.whenServerReady === 'function') {
            try {
                targetUrl = await Promise.race([
                    localServer.whenServerReady(),
                    new Promise(r => setTimeout(() => r(localServer.getActiveServerUrl()), 3000))
                ]) || targetUrl;
            } catch (_) {}
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
            try {
                await mainWindow.loadURL(targetUrl);
            } catch (err) {
                console.warn('[Window Manager] Local server initial load retry:', err.message);
                await new Promise(r => setTimeout(r, 200));
                if (mainWindow && !mainWindow.isDestroyed()) {
                    await mainWindow.loadURL(targetUrl).catch(() => {
                        mainWindow.loadURL('https://esevadraft.in');
                    });
                }
            }
        }
    })();

    mainWindow.on('close', (event) => {
        if (!global.__esevaForceQuit && !global.__esevaUpdating && getBackgroundTrayPref()) {
            event.preventDefault();
            ensureSystemTray();
            mainWindow.hide();
            if (!trayHintShown && Notification && typeof Notification.isSupported === 'function' && Notification.isSupported()) {
                trayHintShown = true;
                try {
                    const hint = new Notification({
                        title: 'eSevaDraft பின்னணியில் இயங்குகிறது 🔔',
                        body: 'புதிய அறிவிப்புகள் வந்தவுடன் உடனே தெரிவிப்போம்! திறக்க Tray ஐகானை கிளிக் செய்யவும்.',
                        icon: resolveAppIconPath(),
                        silent: true
                    });
                    hint.on('click', () => restoreMainWindowFromTray(false));
                    hint.show();
                } catch (_) {}
            }
        }
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });

    const trayOn = getBackgroundTrayPref();
    if (trayOn) {
        ensureSystemTray();
        syncWindowsLoginAutoStart(true);
    }

    return mainWindow;
}

function getMainWindow() {
    return mainWindow;
}

module.exports = {
    createMainWindow,
    getMainWindow,
    applyAntiTamperShield,
    resolveAppIconPath,
    getBackgroundTrayPref,
    setBackgroundTrayPref,
    syncWindowsLoginAutoStart,
    isSilentStartupLaunch,
    ensureSystemTray,
    destroySystemTray,
    restoreMainWindowFromTray
};
