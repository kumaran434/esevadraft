// =========================================================================
// TNPDS Change Family Head — Browser Setup & Persistent Operator Chrome
// Mirrors battle-tested remove_browser_setup.js (100% crash-free on Windows)
// =========================================================================
const fs = require('fs');
const path = require('path');
const { injectRadwareStealthShield } = require('../../../common/universal_radware_resumption');
const { getOperatorProfilePath } = require('../../../common/operator_browser_manager');

const cookiePath = path.join(__dirname, '..', '..', '..', '..', 'data', 'tnpds_cookies.json');

async function setupChangeHeadBrowser({ options = {}, chromium, onProgress = () => {}, isProduction = true, sharedContext = {} }) {
    const {
        getExistingBrowserSession = () => null,
        setBrowser = () => {},
        setPage = () => {},
        setContext = () => {},
        showBrowserHud = async () => {},
        forceWindowToFront = () => {}
    } = sharedContext;

    let browser = null;
    let context = null;
    let page = null;
    let isAttached = false;

    const isHeadless = options.headless !== undefined
        ? Boolean(options.headless)
        : (process.platform === 'linux' && !process.env.DISPLAY ? true : (process.env.HEADLESS === 'true'));

    let activeChromium = options.chromium || chromium;
    if (!activeChromium) {
        try { activeChromium = require('playwright-core').chromium; } catch (_) {}
    }
    if (!activeChromium) {
        try { activeChromium = require('playwright').chromium; } catch (_) {}
    }
    if (!activeChromium) {
        throw new Error('Playwright Chromium module not found.');
    }

    // Reuse already-open active session if alive
    const existingSession = typeof getExistingBrowserSession === 'function' ? getExistingBrowserSession() : null;
    if (existingSession && existingSession.page && !existingSession.page.isClosed()) {
        browser = existingSession.browser;
        context = existingSession.context;
        page = existingSession.page;
        isAttached = true;
        onProgress('🔄 [அமர்வு தொடர்ச்சி] ஏற்கனவே இயங்கும் Chrome உலாவி சாளரம் இணைக்கப்பட்டது.');
    }

    // Only attempt CDP attach on non-production dev runs (matches certified remove_browser_setup.js)
    if (!isAttached && !isProduction) {
        try {
            const cdpBrowser = await activeChromium.connectOverCDP('http://127.0.0.1:9222', { timeout: 1500 });
            if (cdpBrowser && cdpBrowser.isConnected()) {
                browser = cdpBrowser;
                const existingContexts = browser.contexts();
                context = existingContexts.length > 0 ? existingContexts[0] : await browser.newContext();
                const existingPages = context.pages().filter(p => !p.isClosed());
                page = existingPages.find(p => p.url().includes('service-request')) ||
                       existingPages.find(p => p.url().includes('tnpds.gov.in')) ||
                       existingPages[0] ||
                       (await context.newPage());
                await page.bringToFront().catch(() => {});
                isAttached = true;
                onProgress('⚡ [நேரடி குரோம் இணைப்பு] இயங்கிக் கொண்டிருக்கும் Google Chrome சாளரத்துடன் இணைக்கப்பட்டது.');
            }
        } catch (_) {}
    }

    if (!isAttached) {
        const launchArgs = [
            '--start-maximized',
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-blink-features=AutomationControlled',
            '--remote-debugging-port=9222'
        ];

        const persistentProfileDir = getOperatorProfilePath();
        onProgress('🌐 [ஆபரேட்டர் குரோம்] உங்கள் நிரந்தர சுயவிவரத்துடன் Google Chrome திறக்கப்படுகிறது...');

        const persistentOptions = {
            channel: 'chrome',
            headless: isHeadless,
            ignoreDefaultArgs: ['--enable-automation'],
            args: launchArgs,
            viewport: null,
            permissions: ['geolocation'],
            geolocation: { latitude: 12.9716, longitude: 79.1586 }
        };

        try {
            context = await activeChromium.launchPersistentContext(persistentProfileDir, persistentOptions);
            browser = context.browser ? context.browser() : null;
        } catch (launchErr) {
            console.warn('[Change Head] Real Chrome persistent launch fallback:', launchErr.message);
            try {
                delete persistentOptions.channel;
                context = await activeChromium.launchPersistentContext(persistentProfileDir, persistentOptions);
                browser = context.browser ? context.browser() : null;
            } catch (err2) {
                console.warn('[Change Head] Non-persistent launch fallback:', err2.message);
                browser = await activeChromium.launch({
                    channel: 'chrome',
                    headless: isHeadless,
                    ignoreDefaultArgs: ['--enable-automation'],
                    args: launchArgs
                });
                context = await browser.newContext({
                    viewport: null,
                    permissions: ['geolocation'],
                    geolocation: { latitude: 12.9716, longitude: 79.1586 }
                });
            }
        }

        const pages = context.pages().filter(p => !p.isClosed());
        page = pages.length > 0 ? pages[0] : await context.newPage();
    }

    setBrowser(browser);
    setContext(context);
    setPage(page);

    page.setDefaultTimeout(30000);
    page.setDefaultNavigationTimeout(35000);

    await page.addInitScript(() => {
        Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
        window.chrome = { runtime: {} };
    }).catch(() => {});

    await injectRadwareStealthShield(page).catch(() => {});

    if (fs.existsSync(cookiePath)) {
        try {
            const raw = fs.readFileSync(cookiePath, 'utf8');
            const parsed = JSON.parse(raw);
            if (parsed && Array.isArray(parsed.cookies)) {
                await context.addCookies(parsed.cookies).catch(() => {});
            }
        } catch (_) {}
    }

    await page.bringToFront().catch(() => {});
    forceWindowToFront();
    await showBrowserHud('👑 TNPDS குடும்பத் தலைவர் மாற்றம்', 'அரசு போர்ட்டல் தயாராகிறது...');

    return { browser, context, page };
}

module.exports = {
    setupChangeHeadBrowser
};
