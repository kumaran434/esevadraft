// =========================================================================
// eSevaDraft Windows Desktop App — Core Orchestrator
// Commercial-Grade Intellectual Property Protection Enabled
// =========================================================================
const { app, BrowserWindow, Menu } = require('electron');
const path = require('path');
const fs = require('fs');

// Strip default Windows application menu & set explicit AppUserModelId for native Windows Toast Notifications
Menu.setApplicationMenu(null);
try {
    if (app && typeof app.setAppUserModelId === 'function') {
        app.setAppUserModelId('in.esevadraft.desktop');
    }
} catch (_) {}

// Windows 10 CoreMessaging.dll (0xc0000602) & Native Window Occlusion crash shield
try {
    if (app && app.commandLine && typeof app.commandLine.appendSwitch === 'function') {
        app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion,WinUseBrowserSpellChecker');
    }
} catch (_) {}

function logDesktopCrashEvent(tag, details) {
    try {
        const uData = (typeof app !== 'undefined' && app.getPath) ? app.getPath('userData') : '';
        if (!uData) return;
        const lDir = path.join(uData, 'logs');
        if (!fs.existsSync(lDir)) fs.mkdirSync(lDir, { recursive: true });
        fs.appendFileSync(path.join(lDir, 'electron_crash.log'), `[${new Date().toISOString()}] [${tag}] ${JSON.stringify(details)}\n`, 'utf8');
    } catch (_) {}
}

if (typeof app !== 'undefined' && app.on) {
    app.on('render-process-gone', (_event, _webContents, details) => {
        logDesktopCrashEvent('render-process-gone', details);
        const w = typeof getMainWindow === 'function' ? getMainWindow() : null;
        if (w && !w.isDestroyed() && details?.reason !== 'clean-exit') {
            setTimeout(() => { try { if (!w.isDestroyed()) w.reload(); } catch (_) {} }, 500);
        }
    });
    app.on('child-process-gone', (_event, details) => {
        logDesktopCrashEvent('child-process-gone', details);
    });
}

// Fast single-pass .env loader (only invokes dotenv on paths that physically exist)
try {
    const dotenv = require('dotenv');
    const uDataEnv = (typeof app !== 'undefined' && app.getPath) ? path.join(app.getPath('userData'), '.env') : '';
    const envCandidates = [
        path.join(__dirname, '..', '.env'),
        process.resourcesPath ? path.join(process.resourcesPath, '.env') : '',
        uDataEnv
    ].filter((p, idx, arr) => p && arr.indexOf(p) === idx);
    for (const envPath of envCandidates) {
        if (fs.existsSync(envPath)) {
            dotenv.config({ path: envPath });
        }
    }
} catch (_) {}

const { createMainWindow, getMainWindow } = require('./window_manager');
const { startLocalServer } = require('./local_server');
const { registerIpcHandlers } = require('./ipc_handlers');

// Deferred non-critical background modules (lazy-loaded AFTER main window paints for faster cold boot)
const getDesktopServices = () => require('./desktop_services');
const getAssetSyncService = () => require('./asset_sync_service');
const getRuntimeWatchdog = () => require('./app_runtime_watchdog');

let activeAutomationModule = null;

// Register all Desktop IPC channels
registerIpcHandlers({
    getMainWindow,
    getActiveModule: () => activeAutomationModule,
    setActiveModule: (mod) => { activeAutomationModule = mod; }
});

// Single-Instance Mutex Enforcement: Prevents duplicate process race conditions
const gotTheLock = (typeof app !== 'undefined' && app.requestSingleInstanceLock) ? app.requestSingleInstanceLock() : true;

if (!gotTheLock) {
    console.log('🔒 [Single Instance] Another instance of eSevaDraft is already running. Quitting.');
    app.quit();
} else {
    if (typeof app !== 'undefined' && app.on) {
        app.on('second-instance', () => {
            let myWin = getMainWindow();
            if (myWin && !myWin.isDestroyed()) {
                if (myWin.isMinimized()) myWin.restore();
                myWin.show();
                myWin.setAlwaysOnTop(true);
                myWin.focus();
                setTimeout(() => {
                    if (myWin && !myWin.isDestroyed()) myWin.setAlwaysOnTop(false);
                }, 1000);
            } else {
                createMainWindow();
            }
        });
    }

    // Process-level crash immunizer
    process.on('unhandledRejection', (reason) => {
        console.warn('⚠️ [Desktop Runtime] Caught unhandled promise rejection:', reason ? (reason.message || reason) : 'Unknown');
    });
    process.on('uncaughtException', (err) => {
        console.error('⚠️ [Desktop Runtime] Caught uncaught exception:', err ? (err.message || err) : 'Unknown');
    });

    // App Lifecycle — Window-First Instant Cold Boot
    app.whenReady().then(() => {
        // 1. Minimal version-transition cache guard (only runs disk purge when version actually changed)
        try {
            const userData = (typeof app !== 'undefined' && app.getPath) ? app.getPath('userData') : '';
            const currentVer = app.getVersion() || '1.1.24';
            if (userData) {
                const verFile = path.join(userData, '.installed_version');
                let prevVer = '';
                try { if (fs.existsSync(verFile)) prevVer = fs.readFileSync(verFile, 'utf8').trim(); } catch (_) {}
                if (prevVer !== currentVer) {
                    console.log(`🚀 [Version Transition] Upgraded from ${prevVer || 'prior'} to ${currentVer}. Purging stale cache...`);
                    const userPublic = path.join(userData, 'public');
                    if (fs.existsSync(userPublic)) {
                        try { fs.rmSync(userPublic, { recursive: true, force: true }); } catch (_) {}
                    }
                    const userIndexedDb = path.join(userData, 'IndexedDB');
                    if (fs.existsSync(userIndexedDb)) {
                        try { fs.rmSync(userIndexedDb, { recursive: true, force: true }); } catch (_) {}
                    }
                    try { fs.writeFileSync(verFile, currentVer, 'utf8'); } catch (_) {}
                }
            }
        } catch (e) {
            console.warn('[Version Cache Purge Error]:', e.message);
        }

        // 2. Immediately boot local UI server & show main window (zero blocking disk scans before paint!)
        startLocalServer(() => activeAutomationModule, (mod) => { activeAutomationModule = mod; });
        createMainWindow();

        // 3. Gentle Idle Fallback Pre-Warm (25s after boot — NEVER runs during cold startup!):
        // Normal pre-warm runs on-demand the moment the operator selects a service or uploads/scans a document.
        setTimeout(() => {
            try {
                const { prewarmAutomationEngines } = require('./automation_runner');
                if (typeof prewarmAutomationEngines === 'function') prewarmAutomationEngines();
            } catch (_) {}
        }, 25000);

        // 4. Defer legacy artifact/leakage hygiene until AFTER UI is painted & interactive
        setTimeout(() => {
            try {
                const userData = (typeof app !== 'undefined' && app.getPath) ? app.getPath('userData') : '';
                const resData = path.join(process.resourcesPath || '', 'data');
                if (fs.existsSync(resData)) {
                    const resDrafts = path.join(resData, 'drafts');
                    if (fs.existsSync(resDrafts)) {
                        try { fs.rmSync(resDrafts, { recursive: true, force: true }); } catch (_) {}
                    }
                    const resVault = path.join(resData, 'operator_vault.json');
                    if (fs.existsSync(resVault)) {
                        try { fs.unlinkSync(resVault); } catch (_) {}
                    }
                    const resCitizens = path.join(resData, 'citizens.json');
                    if (fs.existsSync(resCitizens)) {
                        try { fs.writeFileSync(resCitizens, '{}', 'utf8'); } catch (_) {}
                    }
                    const resSessions = path.join(resData, 'sessions.json');
                    if (fs.existsSync(resSessions)) {
                        try { fs.writeFileSync(resSessions, '{}', 'utf8'); } catch (_) {}
                    }
                }

                const isLocalDevPC = process.env.USERNAME === 'ADMIN' && fs.existsSync('d:\\downloads\\ai assitant 2');
                if (!isLocalDevPC && userData) {
                    const uDrafts = path.join(userData, 'data', 'drafts');
                    const leakedDraft = path.join(uDrafts, '9790170026.json');
                    if (fs.existsSync(leakedDraft)) {
                        try { fs.unlinkSync(leakedDraft); } catch (_) {}
                    }
                }
            } catch (e) {
                console.warn('[Deferred Startup Hygiene Notice]:', e.message);
            }
        }, 3500);

        // 4. Defer non-critical background services (lazy-required only after UI is responsive)
        setTimeout(() => {
            try {
                const { detectOrphanedMidRunOnStartup, setupAutoUpdater } = getDesktopServices();
                detectOrphanedMidRunOnStartup();
                setupAutoUpdater(getMainWindow);
            } catch (e) {
                console.warn('[Background Services Init Notice]:', e.message);
            }
        }, 4500);

        setTimeout(() => {
            try {
                const { startDesktopRuntimeWatchdog } = getRuntimeWatchdog();
                startDesktopRuntimeWatchdog(getMainWindow);
            } catch (_) {}
        }, 8000);

        // Silent 1-time-per-version APP_FIRST_LAUNCH ping for Download-to-Install Funnel analytics
        setTimeout(() => {
            try {
                const isTestEnv = process.env.REGRESSION_TEST === 'true' || process.env.NODE_ENV === 'test';
                if (isTestEnv) return;
                const userData = (typeof app !== 'undefined' && app.getPath) ? app.getPath('userData') : '';
                const curVer = (typeof app !== 'undefined' && app.getVersion) ? app.getVersion() : '1.1.70';
                const markerPath = userData ? path.join(userData, 'first_launch_reported.json') : '';
                let marker = {};
                if (markerPath && fs.existsSync(markerPath)) {
                    try { marker = JSON.parse(fs.readFileSync(markerPath, 'utf8')) || {}; } catch (_) {}
                }
                if (marker.lastReportedVersion === curVer) return;
                const httpsMod = require('https');
                const bodyStr = JSON.stringify({
                    eventType: 'APP_FIRST_LAUNCH',
                    os: process.platform === 'win32' ? 'Windows' : process.platform,
                    arch: process.arch === 'x64' ? '64-bit' : process.arch,
                    appVersion: curVer,
                    source: process.windowsStore ? 'microsoft_store' : 'direct_exe'
                });
                const req = httpsMod.request({
                    hostname: 'esevadraft.in',
                    path: '/api/download/telemetry',
                    method: 'POST',
                    timeout: 5000,
                    headers: {
                        'Content-Type': 'application/json',
                        'Content-Length': Buffer.byteLength(bodyStr)
                    }
                }, () => {
                    try {
                        if (markerPath) fs.writeFileSync(markerPath, JSON.stringify({ lastReportedVersion: curVer, at: new Date().toISOString() }), 'utf8');
                    } catch (_) {}
                });
                req.on('error', () => {});
                req.on('timeout', () => { try { req.destroy(); } catch (_) {} });
                req.write(bodyStr);
                req.end();
            } catch (_) {}
        }, 12000);

        setTimeout(() => {
            try {
                const { startAssetSyncService } = getAssetSyncService();
                startAssetSyncService();
            } catch (_) {}
        }, 20000);

        app.on('activate', () => {
            if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
        });
    });
}

function flushAllBrowserStorage() {
    try {
        const { session } = require('electron');
        if (session && session.defaultSession && typeof session.defaultSession.flushStorageData === 'function') {
            session.defaultSession.flushStorageData();
        }
        BrowserWindow.getAllWindows().forEach(w => {
            try {
                if (!w.isDestroyed() && w.webContents && w.webContents.session) {
                    w.webContents.session.flushStorageData();
                }
            } catch (_) {}
        });
    } catch (_) {}
}

async function cleanupAutomation() {
    flushAllBrowserStorage();
    try {
        if (activeAutomationModule && typeof activeAutomationModule.stopTnpdsAutomation === 'function') {
            await activeAutomationModule.stopTnpdsAutomation();
        } else {
            const tnpds = require('../tnpds_automation');
            if (tnpds && typeof tnpds.stopTnpdsAutomation === 'function') {
                await tnpds.stopTnpdsAutomation();
            }
        }
        try {
            const tnega = require('../tnega_can_automation');
            if (tnega && typeof tnega.stopTnegaAutomation === 'function') {
                await tnega.stopTnegaAutomation();
            }
        } catch (_) {}
    } catch (_) {}
}

app.on('before-quit', () => {
    global.__esevaForceQuit = true;
    try {
        const wm = require('./window_manager');
        if (typeof wm.destroySystemTray === 'function') wm.destroySystemTray();
    } catch (_) {}
    flushAllBrowserStorage();
    cleanupAutomation();
    try {
        const { stopLocalServer } = require('./local_server');
        if (typeof stopLocalServer === 'function') stopLocalServer();
    } catch (_) {}
});

app.on('window-all-closed', () => {
    flushAllBrowserStorage();
    try { cleanupAutomation(); } catch (_) {}
    try {
        const { stopLocalServer } = require('./local_server');
        if (typeof stopLocalServer === 'function') stopLocalServer();
    } catch (_) {}
    if (process.platform !== 'darwin') {
        app.quit();
        if (!global.__esevaUpdating) {
            setTimeout(() => {
                if (!global.__esevaUpdating) process.exit(0);
            }, 1200);
        }
    }
});

process.on('SIGINT', () => { cleanupAutomation().finally(() => process.exit(0)); });
process.on('SIGTERM', () => { cleanupAutomation().finally(() => process.exit(0)); });
