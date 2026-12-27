// =========================================================================
// eSevaDraft Desktop App — IPC Handlers Bridge
// =========================================================================
const { ipcMain, shell, app } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
// Lazy-load heavy automation_runner only when an automation IPC is actually invoked (speeds up cold boot!)
let _automationRunnerCache = null;
function getAutomationRunner() {
    if (!_automationRunnerCache) {
        _automationRunnerCache = require('./automation_runner');
    }
    return _automationRunnerCache;
}

function registerIpcHandlers({ getMainWindow, getActiveModule, setActiveModule }) {
    // Custom frameless window controls
    ipcMain.on('window-minimize', () => {
        const win = getMainWindow();
        if (win && !win.isDestroyed()) win.minimize();
    });
    ipcMain.on('window-maximize', () => {
        const win = getMainWindow();
        if (win && !win.isDestroyed()) {
            if (win.isMaximized()) win.unmaximize();
            else win.maximize();
        }
    });
    ipcMain.on('window-close', () => {
        const win = getMainWindow();
        if (win && !win.isDestroyed()) win.close();
    });
    ipcMain.handle('window-is-maximized', () => {
        const win = getMainWindow();
        return win && !win.isDestroyed() ? win.isMaximized() : false;
    });

    // Start Live Automation
    ipcMain.handle('start-live-automation', async (_event, draftData) => {
        return getAutomationRunner().executeLiveDesktopAutomation(draftData, getMainWindow(), getActiveModule, setActiveModule);
    });

    // Silent In-Between Gap Pre-Warm (triggered when operator selects a service or uploads/scans a document)
    ipcMain.handle('prewarm-automation-engines', async () => {
        try {
            const runner = getAutomationRunner();
            if (runner && typeof runner.prewarmAutomationEngines === 'function') {
                runner.prewarmAutomationEngines();
            }
            return { success: true };
        } catch (_) {
            return { success: false };
        }
    });

    // Stop Live Automation
    ipcMain.handle('stop-live-automation', async (_event, payload) => {
        try {
            const isSilent = Boolean(payload && payload.silent);
            const activeMod = getActiveModule() || getAutomationRunner().loadAutomationModule();
            let wasRunning = false;
            if (activeMod) {
                if (typeof activeMod.isAutomationRunning === 'function') {
                    wasRunning = activeMod.isAutomationRunning();
                } else if (activeMod.activeSessions && activeMod.activeSessions.size > 0) {
                    wasRunning = true;
                }
                if (activeMod.stopTnpdsAutomation) {
                    const stopRes = await activeMod.stopTnpdsAutomation();
                    if (stopRes && stopRes.wasRunning !== undefined) {
                        wasRunning = wasRunning || stopRes.wasRunning;
                    }
                }
            }
            try {
                const tnegaMod = require('../tnega_can_automation');
                if (tnegaMod && typeof tnegaMod.stopTnegaAutomation === 'function') {
                    const tStop = await tnegaMod.stopTnegaAutomation();
                    if (tStop && tStop.wasRunning) wasRunning = true;
                }
            } catch (_) {}
            const { reportMidRunStopIfNeeded } = require('./automation_runner');
            const midMeta = reportMidRunStopIfNeeded({
                silent: isSilent,
                reason: 'Operator clicked Stop button before reaching Pre-Submit Gate'
            });
            const win = getMainWindow();
            // Invariant: ONLY send stopped broadcast if an automation was ACTUALLY running and it's NOT a silent reset!
            if (win && !win.isDestroyed() && !isSilent && wasRunning) {
                win.webContents.send('automation-step-update', '🛑 ஆட்டோமேஷன் நிறுத்தப்பட்டது.');
                win.webContents.send('automation-finished', {
                    success: false,
                    stopped: true,
                    wasRunning: true,
                    ...(midMeta || {}),
                    message: 'ஆட்டோமேஷன் நிறுத்தப்பட்டது.'
                });
            }
            return { success: true, wasRunning };
        } catch (e) {
            return { success: false, error: e.message };
        }
    });

    // Approve Final Submit
    ipcMain.handle('approve-final-submit', async (_event, payload) => {
        try {
            const proceedSubmit = (payload && typeof payload === 'object') ? payload.proceedSubmit !== false : true;
            const action = (payload && payload.action) || (proceedSubmit ? 'submit' : 'halt_dry_run');
            const activeMod = getActiveModule() || getAutomationRunner().loadAutomationModule();
            if (activeMod && activeMod.provideOperatorApproval) {
                return activeMod.provideOperatorApproval(true, proceedSubmit, action);
            }
        } catch (e) {
            console.warn('Approve submit error in main:', e.message);
        }
        return false;
    });

    // Provide Live OTP
    ipcMain.handle('provide-live-otp', async (_event, otp) => {
        try {
            const clean = String(otp || '').replace(/\D/g, '').trim();
            let handled = false;
            const activeMod = getActiveModule() || getAutomationRunner().loadAutomationModule();
            if (activeMod && typeof activeMod.provideOtp === 'function') {
                handled = activeMod.provideOtp(clean);
            }
            try {
                const tnegaMod = require('../tnega_can_automation');
                if (tnegaMod && typeof tnegaMod.provideCanOtp === 'function') {
                    const tStatus = typeof tnegaMod.getLiveTnegaStatus === 'function' ? tnegaMod.getLiveTnegaStatus() : null;
                    if (!tStatus || tStatus.isWaitingForCanOtp) {
                        const tHandled = tnegaMod.provideCanOtp(clean);
                        if (tHandled) handled = true;
                    }
                }
            } catch (_) {}
            const diskLocations = [
                path.join(__dirname, '..', 'data', 'pending_otp.txt'),
                path.join(app.getPath('userData'), 'data', 'pending_otp.txt'),
                path.join(app.getPath('userData'), 'pending_otp.txt')
            ];
            for (const loc of diskLocations) {
                try {
                    fs.mkdirSync(path.dirname(loc), { recursive: true });
                    fs.writeFileSync(loc, clean, 'utf8');
                } catch (_) {}
            }
            return { success: true, handled };
        } catch (e) {
            return { success: false, error: e.message };
        }
    });

    // Download TNPDS PDF
    ipcMain.handle('download-tnpds-pdf', async (_event, refNo) => {
        try {
            const cleanRef = String(refNo || '').replace(/\D/g, '').trim();
            if (!cleanRef) return { success: false, message: 'சரியான விண்ணப்ப குறிப்பு எண் தேவை.' };

            const saveFilename = `Application_${cleanRef}.pdf`;
            const candidatePaths = [
                path.join(os.tmpdir(), 'esevadraft', 'receipts', saveFilename),
                path.join(app.getPath('userData'), 'receipts', saveFilename),
                path.join(process.resourcesPath || '', 'public', 'receipts', saveFilename),
                path.join(__dirname, '..', 'public', 'receipts', saveFilename)
            ];

            for (const p of candidatePaths) {
                if (fs.existsSync(p)) {
                    shell.openPath(p);
                    return { success: true, pdfPath: p, fromCache: true };
                }
            }

            const autoMod = getActiveModule() || getAutomationRunner().loadAutomationModule();
            if (autoMod && autoMod.downloadTnpdsApplicationPdf) {
                const res = await autoMod.downloadTnpdsApplicationPdf(cleanRef);
                if (res && res.success && res.pdfPath) {
                    shell.openPath(res.pdfPath);
                }
                return res;
            }
        } catch (e) {
            return { success: false, message: e.message };
        }
        return { success: false, message: 'பதிவிறக்க தொகுதி கிடைக்கவில்லை.' };
    });

    ipcMain.handle('get-automation-status', async () => {
        return { isRunning: false, timestamp: Date.now() };
    });

    ipcMain.handle('scan-document-direct', async () => {
        return { success: true, message: 'ஸ்கேனர் தயார் நிலையில் உள்ளது.' };
    });

    ipcMain.handle('save-file-direct', async (_event, payload) => {
        try {
            const { base64Data, filename } = payload || {};
            if (!base64Data || !filename) return { success: false, error: 'Data and filename required' };
            const cleanBase64 = base64Data.replace(/^data:[^;]+;base64,/, '');
            const buffer = Buffer.from(cleanBase64, 'base64');
            const safeFilename = filename.replace(/[<>:"/\\|?*]+/g, '_');
            let downloadsDir = 'C:\\Users\\ADMIN\\Downloads';
            try {
                if (typeof app !== 'undefined' && app.getPath) downloadsDir = app.getPath('downloads');
            } catch (_) {}

            let savePath = path.join(downloadsDir, safeFilename);
            if (fs.existsSync(savePath)) {
                const ext = path.extname(safeFilename);
                const base = path.basename(safeFilename, ext);
                savePath = path.join(downloadsDir, `${base}_${Date.now()}${ext}`);
            }

            fs.writeFileSync(savePath, buffer);
            try { shell.showItemInFolder(savePath); } catch (_) {}
            return { success: true, savePath, fileName: path.basename(savePath) };
        } catch (e) {
            return { success: false, error: e.message };
        }
    });

    ipcMain.handle('copy-file-to-clipboard', async (_event, payload) => {
        try {
            const { base64Data, filename } = payload || {};
            if (!base64Data || !filename) return { success: false, error: 'Data and filename required' };
            const cleanBase64 = String(base64Data).replace(/^data:[^;]+;base64,/, '');
            const buffer = Buffer.from(cleanBase64, 'base64');
            if (!buffer || buffer.length < 100) return { success: false, error: 'Empty PDF payload' };

            const os = require('os');
            const { execFile } = require('child_process');
            const shareDir = path.join(os.tmpdir(), 'esevadraft_whatsapp_share');
            if (!fs.existsSync(shareDir)) fs.mkdirSync(shareDir, { recursive: true });
            const safeFilename = String(filename).replace(/[^a-zA-Z0-9._-]+/g, '_');
            const targetPath = path.join(shareDir, safeFilename);
            fs.writeFileSync(targetPath, buffer);

            if (process.platform === 'win32') {
                const psCmd = "Add-Type -AssemblyName System.Windows.Forms; $col = New-Object System.Collections.Specialized.StringCollection; [void]$col.Add($env:ESEVA_CLIP_PATH); [System.Windows.Forms.Clipboard]::SetFileDropList($col)";
                await new Promise((resolve, reject) => {
                    execFile('powershell.exe', ['-NoProfile', '-STA', '-Command', psCmd], {
                        env: { ...process.env, ESEVA_CLIP_PATH: targetPath },
                        windowsHide: true,
                        timeout: 8000
                    }, (err) => {
                        if (err) reject(err);
                        else resolve();
                    });
                });
            }
            return { success: true, filePath: targetPath, fileName: safeFilename };
        } catch (e) {
            return { success: false, error: e.message };
        }
    });

    ipcMain.handle('print-document-direct', async (_event, payload) => {
        try {
            const { BrowserWindow } = require('electron');
            const os = require('os');
            const { html, pdfBase64, title = 'eSevaDraft Print', landscape = false } = payload || {};

            // Mode A: High-precision HTML print (Images, Passport Photo Sheets, ID Card A4, rendered PDF pages)
            if (html && typeof html === 'string') {
                const printDir = path.join(os.tmpdir(), 'esevadraft_print_jobs');
                if (!fs.existsSync(printDir)) fs.mkdirSync(printDir, { recursive: true });
                const tempHtmlPath = path.join(printDir, `print_${Date.now()}.html`);
                fs.writeFileSync(tempHtmlPath, html, 'utf8');

                const printWin = new BrowserWindow({
                    show: false,
                    width: 900,
                    height: 1100,
                    title,
                    webPreferences: {
                        sandbox: true,
                        contextIsolation: true,
                        nodeIntegration: false
                    }
                });

                const cleanupTemp = () => {
                    try { if (!printWin.isDestroyed()) printWin.destroy(); } catch (_) {}
                    try { if (fs.existsSync(tempHtmlPath)) fs.unlinkSync(tempHtmlPath); } catch (_) {}
                };

                await printWin.loadFile(tempHtmlPath);
                await new Promise(r => setTimeout(r, 350));

                return await new Promise((resolve) => {
                    printWin.webContents.print({
                        silent: false,
                        printBackground: true,
                        landscape: Boolean(landscape)
                    }, (success, failureReason) => {
                        setTimeout(cleanupTemp, 500);
                        if (!success && failureReason && failureReason !== 'cancelled') {
                            resolve({ success: false, error: failureReason });
                        } else {
                            resolve({ success: true, cancelled: failureReason === 'cancelled' });
                        }
                    });
                });
            }

            // Mode B: Fallback large PDF viewer window (for >20-page PDFs with Chromium native PDF print button)
            if (pdfBase64 && typeof pdfBase64 === 'string') {
                const cleanBase64 = pdfBase64.replace(/^data:[^;]+;base64,/, '');
                const buffer = Buffer.from(cleanBase64, 'base64');
                const printDir = path.join(os.tmpdir(), 'esevadraft_print_jobs');
                if (!fs.existsSync(printDir)) fs.mkdirSync(printDir, { recursive: true });
                const tempPdfPath = path.join(printDir, `doc_${Date.now()}.pdf`);
                fs.writeFileSync(tempPdfPath, buffer);

                const pdfWin = new BrowserWindow({
                    show: true,
                    width: 980,
                    height: 760,
                    title: `🖨️ ${title} — அச்சு முன்னோட்டம் (Ctrl+P)`,
                    autoHideMenuBar: true,
                    webPreferences: {
                        plugins: true,
                        contextIsolation: true
                    }
                });
                pdfWin.on('closed', () => {
                    try { if (fs.existsSync(tempPdfPath)) fs.unlinkSync(tempPdfPath); } catch (_) {}
                });
                await pdfWin.loadFile(tempPdfPath);
                return { success: true, mode: 'pdf-preview-window' };
            }

            return { success: false, error: 'Nothing to print' };
        } catch (e) {
            return { success: false, error: e.message };
        }
    });

    ipcMain.handle('restore-focus', async () => {
        try {
            const win = getMainWindow();
            if (win && !win.isDestroyed()) {
                if (win.isMinimized()) win.restore();
                // Win32 Electron focus-reset trick: blur -> focus restores dead Chromium keyboard focus after native dialogs
                win.blur();
                win.focus();
                if (win.webContents) win.webContents.focus();
            }
            return { success: true };
        } catch (e) {
            return { success: false, error: e.message };
        }
    });

    // Antigravity-style 1-Click Silent Update & Restart IPC
    ipcMain.handle('get-app-update-state', async () => {
        try {
            const ds = require('./desktop_services');
            if (typeof ds.getAppUpdateState === 'function') {
                return ds.getAppUpdateState();
            }
        } catch (_) {}
        return { status: 'idle', version: null, percent: 0 };
    });

    ipcMain.handle('install-app-update', async () => {
        try {
            const ds = require('./desktop_services');
            if (typeof ds.installDownloadedUpdateNow === 'function') {
                return ds.installDownloadedUpdateNow();
            }
        } catch (e) {
            return { success: false, error: e.message };
        }
        return { success: false, error: 'Updater unavailable' };
    });

    ipcMain.handle('check-for-app-updates', async () => {
        try {
            const ds = require('./desktop_services');
            if (typeof ds.checkForAppUpdatesNow === 'function') {
                return await ds.checkForAppUpdatesNow();
            }
        } catch (e) {
            return { success: false, error: e.message };
        }
        return { success: false, error: 'Updater unavailable' };
    });

    // Native Windows Toast Notification + Taskbar Unread Badge + Optional Background Tray
    ipcMain.handle('show-native-notification', async (_event, payload = {}) => {
        try {
            const { Notification } = require('electron');
            const wm = require('./window_manager');
            if (!Notification || typeof Notification.isSupported !== 'function' || !Notification.isSupported()) {
                return { success: false, reason: 'unsupported' };
            }
            const title = String(payload.title || 'eSevaDraft அறிவிப்பு').trim().slice(0, 140);
            const body = String(payload.body || '').trim().slice(0, 300);
            const notif = new Notification({
                title,
                body,
                icon: wm.resolveAppIconPath ? wm.resolveAppIconPath() : undefined,
                silent: Boolean(payload.silent)
            });
            notif.on('click', () => {
                if (typeof wm.restoreMainWindowFromTray === 'function') {
                    wm.restoreMainWindowFromTray(true);
                } else {
                    const win = getMainWindow();
                    if (win && !win.isDestroyed()) {
                        if (win.isMinimized()) win.restore();
                        win.show();
                        win.focus();
                        try { win.webContents.send('open-notifications-drawer'); } catch (_) {}
                    }
                }
            });
            notif.show();
            return { success: true };
        } catch (e) {
            return { success: false, error: e.message };
        }
    });

    ipcMain.handle('set-taskbar-badge', async (_event, payload = {}) => {
        try {
            const { nativeImage } = require('electron');
            const win = getMainWindow();
            if (!win || win.isDestroyed() || typeof win.setOverlayIcon !== 'function') {
                return { success: false };
            }
            const count = Math.max(0, Number(payload?.count || 0));
            const dataUrl = String(payload?.badgeDataUrl || '');
            if (count <= 0) {
                win.setOverlayIcon(null, '');
                return { success: true, count: 0 };
            }
            if (dataUrl.startsWith('data:image/')) {
                const img = nativeImage.createFromDataURL(dataUrl);
                win.setOverlayIcon(img, `${count} புதிய அறிவிப்புகள்`);
                return { success: true, count };
            }
            return { success: false };
        } catch (e) {
            return { success: false, error: e.message };
        }
    });

    ipcMain.handle('get-background-tray-pref', async () => {
        try {
            const wm = require('./window_manager');
            return { enabled: typeof wm.getBackgroundTrayPref === 'function' ? wm.getBackgroundTrayPref() : false };
        } catch (_) {
            return { enabled: false };
        }
    });

    ipcMain.handle('set-background-tray-pref', async (_event, enabled) => {
        try {
            const wm = require('./window_manager');
            const saved = typeof wm.setBackgroundTrayPref === 'function' ? wm.setBackgroundTrayPref(Boolean(enabled)) : false;
            return { success: true, enabled: saved };
        } catch (e) {
            return { success: false, error: e.message };
        }
    });
}

module.exports = { registerIpcHandlers };
