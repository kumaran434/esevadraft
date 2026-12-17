/**
 * TNPDS Strict Human-Only Final Submit Gate & Official Post-Submit Application PDF Downloader
 *
 * Golden Rule 25 (Absolute Pre-Submit Human Separation):
 * 1. Automation NEVER clicks TNPDS's Final Submit / Confirm button in live production!
 * 2. Only the human operator reviews the filled Chrome form and clicks Final Submit directly on Chrome.
 * 3. Once the human operator submits and TNPDS displays the Reference / Application Number,
 *    automation captures that exact Reference Number and automatically downloads the official
 *    TNPDS Application PDF (direct button if present, or via TNPDS Application Status lookup).
 */
const fs = require('fs');
const path = require('path');
const {
    getUserDownloadsDir,
    resolveUniqueDownloadPath,
    openDownloadedFileVisibly
} = require('../../common/browser_human_bridge');

function deliverSavedReceiptToUserDownloads(savePath, saveFilename) {
    try {
        if (!savePath || !fs.existsSync(savePath) || fs.statSync(savePath).size < 200) return null;
        if (process.env.NODE_ENV === 'test' || process.env.REGRESSION_TEST === 'true') return savePath;
        const dlDir = getUserDownloadsDir();
        const userCopyPath = resolveUniqueDownloadPath(dlDir, saveFilename || path.basename(savePath));
        fs.copyFileSync(savePath, userCopyPath);
        openDownloadedFileVisibly(userCopyPath);
        return userCopyPath;
    } catch (_) {
        try { openDownloadedFileVisibly(savePath); } catch (__) {}
        return savePath;
    }
}

/**
 * Extracts a genuine TNPDS Government Reference / Application Number from the live DOM.
 * Guards against false positives (e.g. mobile numbers, Aadhaar numbers, static labels).
 */
function parseTnpdsRefFromText(bodyText) {
    const text = String(bodyText || '').replace(/\s+/g, ' ');
    if (!text) return '';

    const labeledPatterns = [
        /(?:குறிப்பு\s*எண்|கோரிக்கை\s*எண்|கோரிக்கை\s*எண்|விண்ணப்ப\s*(?:குறிப்பு\s*)?எண்|Reference\s*(?:No|Number)|Application\s*(?:No|Number)|Acknowledgement\s*(?:No|Number))\s*[:\-–]?\s*([A-Z]?\d{9,18}|[A-Z]{1,3}\d{8,16})/i
    ];
    for (const re of labeledPatterns) {
        const m = text.match(re);
        if (m && m[1]) return m[1].trim();
    }

    const knownPrefixMatch = text.match(/\b(352\d{11}|N\d{10,16})\b/);
    if (knownPrefixMatch && knownPrefixMatch[1]) {
        return knownPrefixMatch[1].trim();
    }

    // 14-digit TNPDS numeric reference number (only when submission confirmation text is visible)
    if (/வெற்றிகரமாக|சமர்ப்பிக்கப்பட்டது|பதிவு\s*செய்யப்பட்டது|submitted\s*successfully|acknowledgement|குறிப்பு\s*எண்|விண்ணப்ப\s*எண்/i.test(text)) {
        const longNum = text.match(/\b(\d{13,16})\b/);
        if (longNum && longNum[1]) return longNum[1].trim();
    }

    return '';
}

async function extractTnpdsReferenceNumber(page) {
    if (!page || (typeof page.isClosed === 'function' && page.isClosed())) return '';
    try {
        const domSnapshot = await page.evaluate(() => {
            const hud = document.getElementById('esevadraft-browser-hud');
            const hudText = hud ? (hud.innerText || '') : '';
            const bodyText = (document.body ? document.body.innerText : '').replace(hudText, '');
            const refSelectors = [
                'span.ref-number', '.app-no', '.swal2-html-container', '.swal2-title',
                '.alert-success', '.toast-success', '.toast-message',
                '.modal.show .modal-body', '.card-body strong', '.card-body b'
            ];
            const refElText = Array.from(document.querySelectorAll(refSelectors.join(', ')))
                .map(el => (el.innerText || '').trim())
                .filter(Boolean)
                .join(' ');
            return { bodyText, refElText };
        }).catch(() => ({ bodyText: '', refElText: '' }));

        return parseTnpdsRefFromText(domSnapshot.refElText) || parseTnpdsRefFromText(domSnapshot.bodyText) || '';
    } catch (_) {
        return '';
    }
}

/**
 * Strictly waits for the HUMAN OPERATOR to inspect and click Final Submit directly in Chrome.
 * NEVER clicks Submit or Confirm itself in live production!
 */
async function waitForHumanFinalSubmitOnly(page, {
    serviceLabel = 'TNPDS குடும்ப அட்டை விண்ணப்பம்',
    onProgress = () => {},
    showBrowserHud = async () => {},
    isMockSandboxMode = false,
    timeoutMs = 1800000, // 30 minutes generous human review window
    pollIntervalMs = 1000
} = {}) {
    if (isMockSandboxMode) {
        return { submitted: false, reason: 'mock_sandbox', refNo: '' };
    }
    if (!page || (typeof page.isClosed === 'function' && page.isClosed())) {
        return { submitted: false, reason: 'browser_closed', refNo: '' };
    }

    const hudTitle = '🛡️ இறுதிச் சமர்ப்பிப்பு (Submit)';
    const hudSub = 'நீங்களே சரிபார்த்து Submit அழுத்துங்கள் — முடிந்ததும் அப்ளிகேஷன் பிரிண்ட்/PDF-ஐ நானே எடுத்துத் தருகிறேன்!';

    await showBrowserHud(hudTitle, hudSub, 'approval', page).catch(() => {});
    onProgress(
        `🛡️ **இறுதிச் சமர்ப்பிப்பு:** நீங்களே சரிபார்த்து **"பதிவு செய் / Submit"** அழுத்துங்கள் — முடிந்ததும் அப்ளிகேஷன் பிரிண்ட்/PDF-ஐ நானே எடுத்துத் தருகிறேன்!`
    );

    const deadline = Date.now() + timeoutMs;
    const waitStep = Math.max(20, Math.min(pollIntervalMs, 1500));
    let lastHudRefreshAt = Date.now();

    while (Date.now() < deadline) {
        if (typeof page.isClosed === 'function' && page.isClosed()) {
            return { submitted: false, reason: 'browser_closed', refNo: '' };
        }

        // Check duplicate Aadhaar / portal refusal modal after human clicks Submit
        const dupMsg = await page.evaluate(() => {
            const hud = document.getElementById('esevadraft-browser-hud');
            const hudTxt = hud ? (hud.innerText || '') : '';
            const txt = (document.body ? document.body.innerText : '').replace(hudTxt, '');
            if (txt.includes('ஏற்கனவே வேறொரு குடும்ப அட்டையுடன் இணைக்கப்பட்டுள்ளது') ||
                txt.includes('ஏற்கனவே மற்றொரு குடும்ப அட்டையுடன் இணைக்கப்பட்டுள்ளது') ||
                txt.includes('ஏற்கனவே மற்றொரு குடும்ப அட்டையில்')) {
                return 'ஆதார் எண் ஏற்கனவே வேறொரு குடும்ப அட்டையுடன் இணைக்கப்பட்டுள்ளது.';
            }
            return '';
        }).catch(() => '');

        if (typeof dupMsg === 'string' && dupMsg) {
            return { submitted: false, reason: 'duplicate_aadhaar', duplicateMessage: dupMsg, refNo: '' };
        }

        // Check if official Reference / Application Number has appeared AFTER human clicked Final Submit
        const refNo = await extractTnpdsReferenceNumber(page);
        if (refNo) {
            onProgress(`⚡ **[ஆபரேட்டர் சமர்ப்பிப்பு உணரப்பட்டது]** அரசு குறிப்பு எண் 👉 **${refNo}** பெறப்பட்டது! இப்போது அதிகாரப்பூர்வ விண்ணப்ப PDF பதிவிறக்கப்படுகிறது...`);
            await showBrowserHud('🎉 சமர்ப்பிப்பு உறுதி — PDF பதிவிறக்கம்', `குறிப்பு எண்: ${refNo} • விண்ணப்ப PDF தானாகப் பதிவிறக்கப்படுகிறது...`, 'success', page).catch(() => {});
            return { submitted: true, reason: 'human_submitted_on_portal', refNo };
        }

        if (Date.now() - lastHudRefreshAt >= 20000) {
            lastHudRefreshAt = Date.now();
            await showBrowserHud(hudTitle, hudSub, 'approval', page).catch(() => {});
        }

        if (typeof page.waitForTimeout === 'function') {
            await page.waitForTimeout(waitStep).catch(() => {});
        } else {
            await new Promise((r) => setTimeout(r, waitStep));
        }
    }

    return { submitted: false, reason: 'timeout', refNo: '' };
}

/**
 * Ensures TNPDS portal pages (Home, Application Status, Print/Popup tab) are rendered in Tamil
 * before triggering Print / Application PDF capture.
 * Safely clicks ONLY the top header "தமிழ்" language toggle (never clicks "English" or body links).
 */
async function ensureTnpdsTamilLanguage(targetPage, { allowNavigation = true } = {}) {
    if (!targetPage || (typeof targetPage.isClosed === 'function' && targetPage.isClosed())) {
        return false;
    }
    try {
        const switched = await targetPage.evaluate((canNav) => {
            const candidates = Array.from(document.querySelectorAll('a, button, span, li'));
            for (const el of candidates) {
                const txt = String(el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
                if (!/^(?:தமிழ்|தமிழ்\s*\(Tamil\))$/i.test(txt)) continue;
                const rect = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
                if (!rect || rect.width < 10 || rect.height < 10 || rect.top > 220) continue;
                const style = window.getComputedStyle ? window.getComputedStyle(el) : null;
                if (style && (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0')) continue;
                const href = String(el.getAttribute('href') || '').trim();
                if (!canNav && href && !href.startsWith('#') && !/^javascript:/i.test(href)) {
                    continue;
                }
                el.click();
                return true;
            }
            return false;
        }, Boolean(allowNavigation)).catch(() => false);

        if (switched) {
            if (typeof targetPage.waitForTimeout === 'function') {
                await targetPage.waitForTimeout(1000).catch(() => {});
            } else {
                await new Promise((r) => setTimeout(r, 1000));
            }
        }
        return Boolean(switched);
    } catch (_) {
        return false;
    }
}

/**
 * Automatically downloads the official TNPDS Application PDF using the captured Reference Number.
 * Strategy:
 *  1. First checks if a direct Download / Print button is already visible on the confirmation page.
 *  2. Otherwise navigates to TNPDS Application Status lookup ("மின்னணு அட்டை விண்ணப்பத்தின் நிலை"),
 *     ensures Tamil UI language, enters the Reference Number, submits the status check, and clicks Download Application PDF.
 */
async function downloadOfficialTnpdsApplicationPdf(page, appRefNo, {
    receiptsDir,
    onProgress = () => {},
    showBrowserHud = async () => {},
    serviceType = 'NEW_CARD'
} = {}) {
    const cleanRef = String(appRefNo || '').trim();
    if (!cleanRef || !page || (typeof page.isClosed === 'function' && page.isClosed())) {
        return { downloaded: false, pdfUrl: null, pdfPath: null };
    }

    const targetDir = receiptsDir || path.join(process.cwd(), 'public', 'receipts');
    try { if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true }); } catch (_) {}
    const saveFilename = `Application_${cleanRef}.pdf`;
    const savePath = path.join(targetDir, saveFilename);

    const tryClickDownloadButton = async () => {
        const dlBtn = page.locator([
            'a:has-text("Download Application")',
            'button:has-text("Download Application")',
            'a:has-text("விண்ணப்ப பதிவிறக்கம்")',
            'button:has-text("விண்ணப்ப பதிவிறக்கம்")',
            'a:has-text("விண்ணப்பத்தைப் பதிவிறக்க")',
            'button:has-text("விண்ணப்பத்தைப் பதிவிறக்க")',
            'a:has-text("விண்ணப்பப் படிவம்")',
            'button:has-text("விண்ணப்பப் படிவம்")',
            'a:has-text("பதிவிறக்கம்")',
            'button:has-text("பதிவிறக்கம்")',
            'a:has-text("PDF")',
            'button:has-text("PDF")',
            'button:has-text("Download")',
            'a:has-text("Download")',
            'button:has-text("அச்சிடு")',
            'a:has-text("அச்சிடு")',
            'button:has-text("Print")',
            'a:has-text("Print")',
            'button:has-text("ஒப்புகை")',
            'a:has-text("ஒப்புகை")',
            'button:has(i.fa-download)',
            'a:has(i.fa-download)',
            'button:has(i.fa-print)',
            'a:has(i.fa-print)',
            'button:has(i.fa-file-pdf)',
            'a:has(i.fa-file-pdf)',
            '[title*="Download" i]',
            '[title*="Print" i]',
            '[title*="பதிவிறக்க"]'
        ].join(', ')).first();

        if (await dlBtn.count().catch(() => 0) > 0 && await dlBtn.isVisible().catch(() => false)) {
            const ctx = typeof page.context === 'function' ? page.context() : null;
            const downloadPromise = page.waitForEvent('download', { timeout: 15000 }).catch(() => null);
            const popupPromise = ctx ? ctx.waitForEvent('page', { timeout: 12000 }).catch(() => null) : Promise.resolve(null);
            await dlBtn.click({ force: true }).catch(() => {});

            const download = await downloadPromise;
            if (download) {
                await download.saveAs(savePath);
                if (fs.existsSync(savePath) && fs.statSync(savePath).size > 200) {
                    return true;
                }
            }

                    // Handle case where TNPDS opens official PDF / Printable Application in a new tab
            const popupPage = await popupPromise;
            if (popupPage && !popupPage.isClosed()) {
                try {
                    await popupPage.waitForLoadState('domcontentloaded', { timeout: 12000 }).catch(() => {});
                    await popupPage.waitForTimeout(1200).catch(() => {});
                    const popUrl = popupPage.url() || '';
                    if (/\.pdf($|\?)|blob:|application\/pdf/i.test(popUrl)) {
                        const pdfBytes = await popupPage.evaluate(async (u) => {
                            try {
                                const r = await fetch(u);
                                const ab = await r.arrayBuffer();
                                return Array.from(new Uint8Array(ab));
                            } catch (_) { return null; }
                        }, popUrl).catch(() => null);
                        if (Array.isArray(pdfBytes) && pdfBytes.length > 200) {
                            fs.writeFileSync(savePath, Buffer.from(pdfBytes));
                            await popupPage.close().catch(() => {});
                            return true;
                        }
                    }
                    // Ensure printable TNPDS tab displays in Tamil before capturing PDF
                    await ensureTnpdsTamilLanguage(popupPage, { allowNavigation: true }).catch(() => {});
                    // Render printable tab cleanly to PDF (via screenshot -> PDFKit so it works in headed Chrome too)
                    const pngBuf = await popupPage.screenshot({ fullPage: true }).catch(() => null);
                    if (pngBuf && pngBuf.length > 500) {
                        const PDFDocument = require('pdfkit');
                        await new Promise((resolve) => {
                            const doc = new PDFDocument({ size: 'A4', margin: 20 });
                            const ws = fs.createWriteStream(savePath);
                            doc.pipe(ws);
                            doc.image(pngBuf, 20, 20, { fit: [555, 800], align: 'center', valign: 'top' });
                            doc.end();
                            ws.on('finish', resolve);
                            ws.on('error', resolve);
                        });
                        if (fs.existsSync(savePath) && fs.statSync(savePath).size > 500) {
                            await popupPage.close().catch(() => {});
                            return true;
                        }
                    }
                } catch (_) {}
            }
        }
        return false;
    };

    try {
        onProgress(`📥 அரசு குறிப்பு எண் (**${cleanRef}**) மூலம் அதிகாரப்பூர்வ TNPDS விண்ணப்ப PDF பதிவிறக்கப்படுகிறது...`);
        await showBrowserHud('📥 அதிகாரப்பூர்வ PDF பதிவிறக்கம்', `குறிப்பு எண் ${cleanRef} — விண்ணப்ப PDF பெறப்படுகிறது...`, 'info', page).catch(() => {});

        // Fast path: switch in-place Angular UI to Tamil if currently English, then click direct download button on confirmation page
        await ensureTnpdsTamilLanguage(page, { allowNavigation: false }).catch(() => {});
        if (await tryClickDownloadButton()) {
            const userDlCopy = deliverSavedReceiptToUserDownloads(savePath, saveFilename);
            onProgress(`✅ **அதிகாரப்பூர்வ TNPDS விண்ணப்ப PDF (${saveFilename}) நேரடியாகப் பதிவிறக்கப்பட்டு திறக்கப்பட்டது!** 📄`);
            await showBrowserHud('✅ விண்ணப்ப PDF பதிவிறக்கம் முடிந்தது!', `குறிப்பு எண்: ${cleanRef} • Downloads ஃபோல்டரில் சேமிக்கப்பட்டு திறக்கப்பட்டது`, 'success', page).catch(() => {});
            return { downloaded: true, pdfUrl: `/receipts/${saveFilename}`, pdfPath: savePath, userDownloadsPath: userDlCopy };
        }

        // Capture a guaranteed backup PDF of the official confirmation screen BEFORE leaving confirmation page
        let confirmationBackupSaved = false;
        try {
            const confPng = await page.screenshot({ fullPage: true }).catch(() => null);
            if (confPng && confPng.length > 500) {
                const PDFDocument = require('pdfkit');
                await new Promise((resolve) => {
                    const doc = new PDFDocument({ size: 'A4', margin: 20 });
                    const ws = fs.createWriteStream(savePath);
                    doc.pipe(ws);
                    doc.image(confPng, 20, 20, { fit: [555, 800], align: 'center', valign: 'top' });
                    doc.end();
                    ws.on('finish', resolve);
                    ws.on('error', resolve);
                });
                if (fs.existsSync(savePath) && fs.statSync(savePath).size > 500) {
                    confirmationBackupSaved = true;
                }
            }
        } catch (_) {}

        // Standard TNPDS Post-Submit Schedule: Home -> Ensure Tamil -> Smart Card Application Status -> Enter Reference Number -> Download Application
        await page.goto('https://www.tnpds.gov.in/pages/home', { waitUntil: 'networkidle', timeout: 35000 }).catch(() => {});
        await page.waitForTimeout(1200).catch(() => {});
        await ensureTnpdsTamilLanguage(page, { allowNavigation: true }).catch(() => {});

        const statusCardSelectors = serviceType === 'NEW_CARD'
            ? [
                'text=மின்னணு அட்டை விண்ணப்பத்தின் நிலை',
                'text=Smart Card Application Status',
                'text=அட்டை தொடர்பான சேவை நிலை',
                'text=Card Related Service Status'
            ]
            : [
                'text=அட்டை தொடர்பான சேவை நிலை',
                'text=Card Related Service Status',
                'text=மின்னணு அட்டை விண்ணப்பத்தின் நிலை',
                'text=Smart Card Application Status'
            ];

        for (const sel of statusCardSelectors) {
            const card = page.locator(sel).first();
            if (await card.count().catch(() => 0) > 0 && await card.isVisible().catch(() => false)) {
                await card.click({ force: true }).catch(() => {});
                await page.waitForTimeout(2500).catch(() => {});
                break;
            }
        }

        const refInput = page.locator([
            'input[formcontrolname="ReferencNumber"]',
            'input[formcontrolname="referenceNumber"]',
            'input[formcontrolname="refNo"]',
            'input[placeholder*="குறிப்பு"]',
            'input[placeholder*="Reference" i]',
            'input[type="text"]'
        ].join(', ')).first();

        if (await refInput.count().catch(() => 0) > 0 && await refInput.isVisible().catch(() => false)) {
            await refInput.fill(cleanRef).catch(() => {});
            await refInput.dispatchEvent('input').catch(() => {});
            await refInput.dispatchEvent('change').catch(() => {});
            await page.waitForTimeout(500).catch(() => {});

            // Co-Pilot Guard: if Status page shows a Captcha input, allow operator up to 45s to enter it OR auto-click Submit if no captcha
            const captchaInp = page.locator('input[formcontrolname*="captcha" i], input[name*="captcha" i], input[placeholder*="captcha" i], input[placeholder*="குறியீடு"]').first();
            const hasStatusCaptcha = await captchaInp.count().catch(() => 0) > 0 && await captchaInp.isVisible().catch(() => false);
            if (hasStatusCaptcha) {
                onProgress('🧩 [Co-Pilot] நிலைப் பக்கத்தில் Captcha இருந்தால் உள்ளிட்டு சமர்ப்பி அழுத்தவும் — உடனே விண்ணப்ப PDF ஆப்பில் சேமிக்கப்படும்!');
                await showBrowserHud('🧩 Status Captcha — Co-Pilot', `குறிப்பு எண் ${cleanRef} நிரப்பப்பட்டது • Captcha உள்ளிட்டு "பதிவு செய்ய" அழுத்தவும்`, 'warning', page).catch(() => {});
                const capDeadline = Date.now() + 45000;
                while (Date.now() < capDeadline && !page.isClosed()) {
                    if (await tryClickDownloadButton()) {
                        const userDlCopy = deliverSavedReceiptToUserDownloads(savePath, saveFilename);
                        onProgress(`✅ **அதிகாரப்பூர்வ TNPDS விண்ணப்பப் படிவம் (${saveFilename}) வெற்றிகரமாகப் பதிவிறக்கப்பட்டு திறக்கப்பட்டது!** 📄`);
                        await showBrowserHud('✅ விண்ணப்ப PDF பதிவிறக்கம் முடிந்தது!', `குறிப்பு எண்: ${cleanRef} • Downloads ஃபோல்டரில் சேமிக்கப்பட்டு திறக்கப்பட்டது`, 'success', page).catch(() => {});
                        return { downloaded: true, pdfUrl: `/receipts/${saveFilename}`, pdfPath: savePath, userDownloadsPath: userDlCopy };
                    }
                    await page.waitForTimeout(600).catch(() => {});
                }
            } else {
                const checkBtn = page.locator('button:has-text("பதிவு செய்ய"), button:has-text("சமர்ப்பி"), button:has-text("Submit"), button[type="submit"]').first();
                if (await checkBtn.count().catch(() => 0) > 0) {
                    await checkBtn.click({ force: true }).catch(() => {});
                    await page.waitForTimeout(3500).catch(() => {});
                    await ensureTnpdsTamilLanguage(page, { allowNavigation: false }).catch(() => {});
                }

                // Poll up to 8s for Download Application button to appear after status lookup
                for (let attempt = 0; attempt < 4; attempt++) {
                    if (await tryClickDownloadButton()) {
                        const userDlCopy = deliverSavedReceiptToUserDownloads(savePath, saveFilename);
                        onProgress(`✅ **அதிகாரப்பூர்வ TNPDS விண்ணப்பப் படிவம் (${saveFilename}) வெற்றிகரமாகப் பதிவிறக்கப்பட்டு திறக்கப்பட்டது!** 📄`);
                        await showBrowserHud('✅ விண்ணப்ப PDF பதிவிறக்கம் முடிந்தது!', `குறிப்பு எண்: ${cleanRef} • Downloads ஃபோல்டரில் சேமிக்கப்பட்டு திறக்கப்பட்டது`, 'success', page).catch(() => {});
                        return { downloaded: true, pdfUrl: `/receipts/${saveFilename}`, pdfPath: savePath, userDownloadsPath: userDlCopy };
                    }
                    await page.waitForTimeout(1500).catch(() => {});
                }
            }
        }
    } catch (dlErr) {
        onProgress(`⚠️ [PDF பதிவிறக்க எச்சரிக்கை] அரசு நிலைப் பக்கத்தில் நேரடி PDF பதிவிறக்கம் கிடைக்கவில்லை (${dlErr.message}) — குறிப்பு எண் **${cleanRef}** பாதுகாப்பாகச் சேமிக்கப்பட்டது.`);
    }

    // If official confirmation screen backup PDF was saved, deliver it cleanly to Windows Downloads & open visibly!
    if (fs.existsSync(savePath) && fs.statSync(savePath).size > 500) {
        const userDlCopy = deliverSavedReceiptToUserDownloads(savePath, saveFilename);
        onProgress(`✅ **அதிகாரப்பூர்வ TNPDS ஒப்புகை ரசீது PDF (${saveFilename}) சேமிக்கப்பட்டு திறக்கப்பட்டது!** 📄`);
        await showBrowserHud('✅ ஒப்புகை ரசீது PDF சேமிக்கப்பட்டது!', `குறிப்பு எண்: ${cleanRef} • Downloads ஃபோல்டரில் உள்ளது`, 'success', page).catch(() => {});
        return { downloaded: true, pdfUrl: `/receipts/${saveFilename}`, pdfPath: savePath, userDownloadsPath: userDlCopy };
    }

    return { downloaded: false, pdfUrl: null, pdfPath: null };
}

module.exports = {
    parseTnpdsRefFromText,
    extractTnpdsReferenceNumber,
    waitForHumanFinalSubmitOnly,
    ensureTnpdsTamilLanguage,
    downloadOfficialTnpdsApplicationPdf
};
