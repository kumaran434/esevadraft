/**
 * src/portal/common/browser_human_bridge.js
 *
 * UNIVERSAL HUMAN-FRIENDLY CHROME BRIDGE (Downloads + Dialogs + Anti-Bot Stealth)
 * -------------------------------------------------------------------------------
 * Solves two notorious Playwright-launched Chrome pitfalls across eSevaDraft Desktop
 * (Field Lab Recorder + all 14 TNPDS/TNeGA automation flows):
 *
 * 1. Downloads: Playwright hijacks Chrome's download behavior to a hidden %TEMP% folder
 *    and hides Chrome's download bar, making manual clicks on portal "Download" buttons
 *    appear completely broken. This bridge:
 *      - Forces `acceptDownloads: true` on all contexts.
 *      - Saves EVERY browser download directly into the operator's real Windows Downloads
 *        folder (`~/Downloads`) with collision-safe unique naming (`file (1).pdf`).
 *      - Displays a clear green in-browser confirmation toast showing the saved filename.
 *      - Never interferes with existing automation `waitForEvent('download')` listeners.
 *
 * 2. Dialogs (`confirm` / `alert` / `prompt`): Playwright silently DISMISSES (clicks Cancel!)
 *    on every `window.confirm(...)` popup when no `page.on('dialog')` handler is attached,
 *    causing portal submit buttons like TNeGA CAN "Register" to silently fail.
 *    This bridge:
 *      - In `interactive` mode (Field Lab): displays a real native Windows OK / Cancel dialog
 *        via Electron (or cleanly accepts in non-Electron fallback) so human confirmation works.
 *      - In `automation` mode: yields automatically if the active automation already registered
 *        its own `dialog` listener (`page.listenerCount('dialog') > 1`), otherwise protects
 *        manual operator clicks from Playwright's silent auto-Cancel.
 *
 * 3. Native Chrome CDP Launcher (Field Lab): Launches genuine installed Chrome/Edge with
 *    zero `--enable-automation` banner so native Chrome Downloads, Print, PDF Viewer, and
 *    anti-bot checks work 100% identically to normal user Chrome.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

function getUserDownloadsDir() {
    const home = os.homedir() || process.env.USERPROFILE || process.cwd();
    const downloadsDir = path.join(home, 'Downloads');
    try {
        if (!fs.existsSync(downloadsDir)) {
            fs.mkdirSync(downloadsDir, { recursive: true });
        }
    } catch (_) {}
    return downloadsDir;
}

function sanitizeFilename(rawName) {
    const base = path.basename(String(rawName || 'download.pdf')).trim();
    const cleaned = base.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').replace(/\.+$/g, '').trim();
    return cleaned || `eseva_download_${Date.now()}.pdf`;
}

function resolveUniqueDownloadPath(downloadsDir, rawFilename) {
    const safeName = sanitizeFilename(rawFilename);
    const ext = path.extname(safeName);
    const stem = ext ? safeName.slice(0, -ext.length) : safeName;
    let candidate = path.join(downloadsDir, safeName);
    let counter = 1;
    while (fs.existsSync(candidate) && counter < 200) {
        candidate = path.join(downloadsDir, `${stem} (${counter})${ext}`);
        counter++;
    }
    return candidate;
}

function findLocalChromeExecutable() {
    if (process.platform !== 'win32') return null;
    const localApp = process.env.LOCALAPPDATA || '';
    const candidates = [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        localApp ? path.join(localApp, 'Google', 'Chrome', 'Application', 'chrome.exe') : '',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
    ].filter(Boolean);

    for (const exe of candidates) {
        try {
            if (fs.existsSync(exe)) return exe;
        } catch (_) {}
    }
    return null;
}

async function launchNativeChromeForCdp({
    chromium,
    port = 9225,
    userDataDir,
    startUrl = 'about:blank',
    timeoutMs = 12000
} = {}) {
    if (!chromium || typeof chromium.connectOverCDP !== 'function') return null;

    // 1. Try connecting if a Chrome instance is already listening on this dedicated port
    try {
        const existingBrowser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 1200 });
        if (existingBrowser && existingBrowser.isConnected()) {
            const existingContext = existingBrowser.contexts()[0] || null;
            if (existingContext) {
                return { browser: existingBrowser, context: existingContext, isNativeCdp: true };
            }
        }
    } catch (_) {}

    const chromeExe = findLocalChromeExecutable();
    if (!chromeExe) return null;

    const launchArgs = [
        `--remote-debugging-port=${port}`,
        ...(userDataDir ? [`--user-data-dir=${userDataDir}`] : []),
        '--start-maximized',
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-blink-features=AutomationControlled',
        startUrl
    ];

    try {
        const child = spawn(chromeExe, launchArgs, {
            detached: true,
            stdio: 'ignore',
            windowsHide: false
        });
        child.unref();
    } catch (_) {
        return null;
    }

    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        await new Promise(r => setTimeout(r, 450));
        try {
            const cdpBrowser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 1500 });
            if (cdpBrowser && cdpBrowser.isConnected()) {
                const cdpContext = cdpBrowser.contexts()[0] || (await cdpBrowser.newContext({ viewport: null }));
                return { browser: cdpBrowser, context: cdpContext, isNativeCdp: true };
            }
        } catch (_) {}
    }
    return null;
}

async function showBrowserToast(page, { title = '', subtitle = '', accent = '#10b981' } = {}) {
    if (!page || page.isClosed()) return;
    await page.evaluate(({ t, s, c }) => {
        try {
            const old = document.getElementById('eseva-human-bridge-toast');
            if (old) old.remove();
            const toast = document.createElement('div');
            toast.id = 'eseva-human-bridge-toast';
            toast.style.cssText =
                'position:fixed;bottom:16px;left:16px;z-index:2147483647;max-width:360px;' +
                'background:rgba(15,23,42,0.95);color:#f8fafc;border:1.5px solid ' + c + ';' +
                'border-radius:12px;padding:10px 14px;font-family:system-ui,-apple-system,sans-serif;' +
                'font-size:12.5px;line-height:1.45;box-shadow:0 10px 28px rgba(0,0,0,0.4);' +
                'transition:opacity 0.35s ease;pointer-events:auto;cursor:pointer;';
            const titleEl = document.createElement('div');
            titleEl.style.cssText = 'font-weight:700;color:#6ee7b7;margin-bottom:2px;';
            titleEl.textContent = t;
            const subEl = document.createElement('div');
            subEl.style.cssText = 'font-size:11.5px;color:#cbd5e1;word-break:break-word;';
            subEl.textContent = s;
            toast.appendChild(titleEl);
            if (s) toast.appendChild(subEl);
            toast.onclick = () => toast.remove();
            (document.body || document.documentElement).appendChild(toast);
            setTimeout(() => {
                if (toast && toast.parentNode) {
                    toast.style.opacity = '0';
                    setTimeout(() => { if (toast && toast.parentNode) toast.remove(); }, 400);
                }
            }, 6500);
        } catch (_) {}
    }, { t: title, s: subtitle, c: accent }).catch(() => {});
}

function getElectronDialogIfAvailable() {
    if (process.env.NODE_ENV === 'test' || process.env.REGRESSION_TEST === 'true') return null;
    try {
        const electron = require('electron');
        if (electron && electron.dialog && typeof electron.dialog.showMessageBox === 'function') {
            return electron.dialog;
        }
    } catch (_) {}
    return null;
}

let _lastVisibleOpenAt = 0;
function openDownloadedFileVisibly(filePath) {
    if (!filePath || process.env.NODE_ENV === 'test' || process.env.REGRESSION_TEST === 'true') {
        return false;
    }
    try {
        if (!fs.existsSync(filePath)) return false;
        const now = Date.now();
        if (now - _lastVisibleOpenAt < 3000) return true;
        _lastVisibleOpenAt = now;
        try {
            const electron = require('electron');
            if (electron && electron.shell && typeof electron.shell.openPath === 'function') {
                electron.shell.openPath(filePath).catch(() => {});
                return true;
            }
        } catch (_) {}

        if (process.platform === 'win32') {
            const child = spawn('cmd.exe', ['/c', 'start', '""', filePath], {
                detached: true,
                stdio: 'ignore',
                windowsHide: true
            });
            child.unref();
            return true;
        }
    } catch (_) {}
    return false;
}

function attachHumanDownloadBridge(page, { showToast = true, autoOpen = true } = {}) {
    if (!page || typeof page.on !== 'function' || page.__esevaHumanDownloadBridgeAttached) return;
    page.__esevaHumanDownloadBridgeAttached = true;

    page.on('download', async (download) => {
        try {
            if (!download) return;
            const suggested = typeof download.suggestedFilename === 'function'
                ? download.suggestedFilename()
                : `eseva_download_${Date.now()}.pdf`;
            const downloadsDir = getUserDownloadsDir();
            const destPath = resolveUniqueDownloadPath(downloadsDir, suggested);
            await download.saveAs(destPath);
            const savedFileName = path.basename(destPath);
            console.log(`📥 [Human Download Bridge] Saved to Downloads: ${destPath}`);
            const opened = autoOpen ? openDownloadedFileVisibly(destPath) : false;
            if (showToast) {
                await showBrowserToast(page, {
                    title: opened
                        ? '📥 பதிவிறக்கம் சேமிக்கப்பட்டு திறக்கப்பட்டது'
                        : '📥 பதிவிறக்கம் சேமிக்கப்பட்டது (Download Saved)',
                    subtitle: `${savedFileName} — உங்கள் Windows Downloads ஃபோல்டரில் உள்ளது`
                });
            }
        } catch (err) {
            console.warn(`⚠️ [Human Download Bridge] Download save notice: ${err && err.message ? err.message : err}`);
        }
    });
}

function attachHumanDialogBridge(page, { mode = 'interactive' } = {}) {
    if (!page || typeof page.on !== 'function' || page.__esevaHumanDialogBridgeAttached) return;
    page.__esevaHumanDialogBridgeAttached = true;

    page.on('dialog', async (dlg) => {
        try {
            if (!dlg) return;
            // In automation mode, if the running automation step already attached its own dialog
            // handler (listenerCount > 1), yield immediately so we never double-handle a dialog.
            if (mode === 'automation' && typeof page.listenerCount === 'function' && page.listenerCount('dialog') > 1) {
                return;
            }

            const dlgType = typeof dlg.type === 'function' ? dlg.type() : 'alert';
            const dlgMsg = typeof dlg.message === 'function' ? String(dlg.message() || '') : '';
            console.log(`🔔 [Human Dialog Bridge] (${mode}/${dlgType}): "${dlgMsg.slice(0, 140)}"`);

            if (dlgType === 'confirm') {
                const electronDialog = getElectronDialogIfAvailable();
                if (electronDialog) {
                    const res = await electronDialog.showMessageBox({
                        type: 'question',
                        title: 'போர்ட்டல் உறுதிப்படுத்தல் (Portal Confirmation)',
                        message: dlgMsg || 'இந்த நடவடிக்கையை உறுதி செய்கிறீர்களா?',
                        buttons: ['✅ சரி (OK)', '❌ ரத்து (Cancel)'],
                        defaultId: 0,
                        cancelId: 1,
                        noLink: true
                    });
                    if (res && res.response === 1) {
                        await dlg.dismiss().catch(() => {});
                    } else {
                        await dlg.accept().catch(() => {});
                    }
                    return;
                }
                // Non-Electron fallback: NEVER silently Cancel a user-triggered confirm (e.g. CAN Register!)
                await dlg.accept().catch(() => {});
                return;
            }

            if (dlgType === 'prompt') {
                const defVal = typeof dlg.defaultValue === 'function' ? (dlg.defaultValue() || '') : '';
                await dlg.accept(defVal).catch(() => {});
                return;
            }

            // alert / beforeunload
            await dlg.accept().catch(() => {});
            if (dlgMsg && mode === 'interactive') {
                await showBrowserToast(page, {
                    title: '🔔 போர்ட்டல் அறிவிப்பு (Portal Alert)',
                    subtitle: dlgMsg.slice(0, 180),
                    accent: '#f59e0b'
                });
            }
        } catch (_) {
            try { await dlg.accept().catch(() => {}); } catch (__) {}
        }
    });
}

async function applyStealthWebdriverMask(context) {
    if (!context || typeof context.addInitScript !== 'function' || context.__esevaStealthApplied) return;
    context.__esevaStealthApplied = true;
    await context.addInitScript(() => {
        try {
            Object.defineProperty(navigator, 'webdriver', { get: () => false });
        } catch (_) {}
    }).catch(() => {});
}

function isBlankStartupTabUrl(url) {
    const u = String(url || '').trim().toLowerCase();
    return u === '' || u === 'about:blank' || u === 'chrome://newtab/' || u === 'chrome://newtab' || u === 'edge://newtab/' || u === 'edge://newtab';
}

function attachSingleBlankTabReuse(context) {
    if (!context || context.__esevaSingleBlankTabReuseAttached) return;
    context.__esevaSingleBlankTabReuseAttached = true;

    if (typeof context.newPage === 'function') {
        const origNewPage = context.newPage.bind(context);
        context.newPage = async function (...args) {
            try {
                const openPages = typeof context.pages === 'function'
                    ? context.pages().filter(p => p && (typeof p.isClosed !== 'function' || !p.isClosed()))
                    : [];
                if (openPages.length === 1) {
                    const onlyPage = openPages[0];
                    const curUrl = typeof onlyPage.url === 'function' ? onlyPage.url() : '';
                    if (!onlyPage.__esevaBlankTabClaimed && isBlankStartupTabUrl(curUrl)) {
                        onlyPage.__esevaBlankTabClaimed = true;
                        console.log('⚡ [Single-Tab Guard] Reusing Chrome initial blank tab instead of opening a duplicate 2nd tab.');
                        return onlyPage;
                    }
                }
            } catch (_) {}
            return origNewPage(...args);
        };
    }

    // Safety net: if Chrome opens a real automation tab while an unused blank startup tab lingers beside it, close the empty blank tab
    if (typeof context.on === 'function') {
        context.on('page', (newPage) => {
            setTimeout(() => {
                try {
                    const openPages = typeof context.pages === 'function'
                        ? context.pages().filter(p => p && (typeof p.isClosed !== 'function' || !p.isClosed()))
                        : [];
                    if (openPages.length < 2) return;
                    for (const p of openPages) {
                        if (p === newPage || p.__esevaBlankTabClaimed) continue;
                        const u = typeof p.url === 'function' ? p.url() : '';
                        if (isBlankStartupTabUrl(u) && typeof p.close === 'function') {
                            p.close().catch(() => {});
                        }
                    }
                } catch (_) {}
            }, 350);
        });
    }
}

let _lastActivePortalPage = null;
function getLastActivePortalPage() {
    try {
        if (_lastActivePortalPage && (typeof _lastActivePortalPage.isClosed !== 'function' || !_lastActivePortalPage.isClosed())) {
            return _lastActivePortalPage;
        }
    } catch (_) {}
    return null;
}

function attachHumanContextBridge(context, {
    dialogMode = 'automation',
    enableDownloadSaver = true,
    stealth = false,
    reuseBlankTab = true
} = {}) {
    if (!context || context.__esevaHumanContextBridgeAttached) return;
    context.__esevaHumanContextBridgeAttached = true;

    if (reuseBlankTab) {
        attachSingleBlankTabReuse(context);
    }

    if (stealth) {
        applyStealthWebdriverMask(context).catch(() => {});
    }

    const bindPage = (p) => {
        if (!p) return;
        _lastActivePortalPage = p;
        if (typeof p.on === 'function' && !p.__esevaActiveTrackerAttached) {
            p.__esevaActiveTrackerAttached = true;
            p.on('framenavigated', () => { _lastActivePortalPage = p; });
            p.on('domcontentloaded', () => { _lastActivePortalPage = p; });
        }
        if (enableDownloadSaver) attachHumanDownloadBridge(p, { showToast: true });
        attachHumanDialogBridge(p, { mode: dialogMode });
    };

    try {
        const existingPages = typeof context.pages === 'function' ? context.pages() : [];
        for (const p of existingPages) bindPage(p);
    } catch (_) {}

    if (typeof context.on === 'function') {
        context.on('page', (newPage) => {
            bindPage(newPage);
        });
    }
}

function ensureAcceptDownloadsAndStealthOptions(opts = {}) {
    const next = { ...(opts || {}) };
    if (next.acceptDownloads === undefined) {
        next.acceptDownloads = true;
    }
    return next;
}

function ensureBrowserLaunchOptions(opts = {}) {
    const next = { ...(opts || {}) };
    const existingIgnore = Array.isArray(next.ignoreDefaultArgs) ? [...next.ignoreDefaultArgs] : [];
    if (!existingIgnore.includes('--enable-automation')) {
        existingIgnore.push('--enable-automation');
    }
    next.ignoreDefaultArgs = existingIgnore;
    return next;
}

function ensurePersistentLaunchOptions(opts = {}) {
    return ensureAcceptDownloadsAndStealthOptions(ensureBrowserLaunchOptions(opts));
}

function wrapChromiumWithHumanBridge(baseChromium, {
    dialogMode = 'automation',
    onContextClose = null,
    onBrowserDisconnected = null
} = {}) {
    if (!baseChromium) return baseChromium;
    return new Proxy(baseChromium, {
        get(target, prop, receiver) {
            const orig = Reflect.get(target, prop, receiver);

            if (prop === 'launchPersistentContext' && typeof orig === 'function') {
                return async function (userDataDir, options, ...rest) {
                    const patchedOpts = ensurePersistentLaunchOptions(options);
                    const ctx = await orig.call(target, userDataDir, patchedOpts, ...rest);
                    try {
                        attachHumanContextBridge(ctx, { dialogMode, enableDownloadSaver: true, stealth: true });
                        if (onContextClose && ctx && typeof ctx.on === 'function') {
                            ctx.on('close', onContextClose);
                        }
                        const b = ctx && typeof ctx.browser === 'function' ? ctx.browser() : null;
                        if (onBrowserDisconnected && b && typeof b.on === 'function') {
                            b.on('disconnected', onBrowserDisconnected);
                        }
                    } catch (_) {}
                    return ctx;
                };
            }

            if (prop === 'launch' && typeof orig === 'function') {
                return async function (options, ...rest) {
                    const patchedOpts = ensureBrowserLaunchOptions(options);
                    const br = await orig.call(target, patchedOpts, ...rest);
                    try {
                        if (onBrowserDisconnected && br && typeof br.on === 'function') {
                            br.on('disconnected', onBrowserDisconnected);
                        }
                        if (br && typeof br.newContext === 'function' && !br.__esevaNewContextWrapped) {
                            br.__esevaNewContextWrapped = true;
                            const origNewContext = br.newContext.bind(br);
                            br.newContext = async function (ctxOpts, ...ctxRest) {
                                const patchedCtxOpts = ensureAcceptDownloadsAndStealthOptions(ctxOpts);
                                const ctx = await origNewContext(patchedCtxOpts, ...ctxRest);
                                try {
                                    attachHumanContextBridge(ctx, { dialogMode, enableDownloadSaver: true, stealth: true });
                                } catch (_) {}
                                return ctx;
                            };
                        }
                    } catch (_) {}
                    return br;
                };
            }

            if (prop === 'connectOverCDP' && typeof orig === 'function') {
                return async function (...args) {
                    const br = await orig.apply(target, args);
                    try {
                        if (br && typeof br.contexts === 'function') {
                            for (const ctx of br.contexts()) {
                                // Native CDP Chrome already saves downloads natively to Windows Downloads;
                                // still attach dialog protection so confirm() is never silently cancelled!
                                attachHumanContextBridge(ctx, { dialogMode, enableDownloadSaver: false, stealth: false });
                            }
                        }
                    } catch (_) {}
                    return br;
                };
            }

            return typeof orig === 'function' ? orig.bind(target) : orig;
        }
    });
}

module.exports = {
    getUserDownloadsDir,
    sanitizeFilename,
    resolveUniqueDownloadPath,
    findLocalChromeExecutable,
    launchNativeChromeForCdp,
    openDownloadedFileVisibly,
    attachHumanDownloadBridge,
    attachHumanDialogBridge,
    isBlankStartupTabUrl,
    attachSingleBlankTabReuse,
    attachHumanContextBridge,
    getLastActivePortalPage,
    ensureAcceptDownloadsAndStealthOptions,
    ensurePersistentLaunchOptions,
    wrapChromiumWithHumanBridge
};
