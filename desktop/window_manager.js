// =========================================================================
// eSevaDraft Desktop App — Window Manager & Anti-Tamper Shield
// =========================================================================
const { app, BrowserWindow, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const localServer = require('./local_server');

let mainWindow = null;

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
        const isGovtPortal = url.includes('tnpds.gov.in') || url.includes('esevai.elcot.in') || url.includes('tnreginet.gov.in');
        if (!isAllowed) {
            event.preventDefault();
            if (isGovtPortal) {
                shell.openExternal(url);
            }
        }
    });

    // 4. window.open() calls (target="_blank") — open govt portals in system browser, open documents in clean viewer
    win.webContents.setWindowOpenHandler(({ url }) => {
        const isGovtPortal = url.includes('tnpds.gov.in') || url.includes('esevai.elcot.in') || url.includes('tnreginet.gov.in');
        const isEsevaDraft = url.includes('esevadraft.in') || url.includes('localhost') || url.includes('127.0.0.1');
        if (isGovtPortal) {
            shell.openExternal(url);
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
    mainWindow = new BrowserWindow({
        width: 1366,
        height: 850,
        minWidth: 1024,
        minHeight: 700,
        show: false,
        title: 'eSevaDraft — தமிழ்நாடு அரசு சேவைகள் ஏஐ',
        icon: appIcon,
        backgroundColor: '#0f172a',
        autoHideMenuBar: true,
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

    let windowRevealed = false;
    const revealOncePainted = () => {
        if (windowRevealed) return;
        windowRevealed = true;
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

    mainWindow.on('closed', () => {
        mainWindow = null;
    });

    return mainWindow;
}

function getMainWindow() {
    return mainWindow;
}

module.exports = {
    createMainWindow,
    getMainWindow,
    applyAntiTamperShield
};
