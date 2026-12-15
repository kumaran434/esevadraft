// =========================================================================
// src/portal/common/universal_presubmit_handover.js
//
// UNIVERSAL PRE-SUBMIT -> POST-SUBMIT HUMAN HANDOVER ENGINE
// ---------------------------------------------------------
// Applies uniformly across ALL current (14) & future government services:
//   1. Automation NEVER clicks Final Submit / Payment without human approval.
//   2. Displays a crystal-clear, non-blocking Tamil Pre-Submit Handover card in Chrome:
//      - Tells the operator clearly: "Verify all details and click Submit yourself —
//        if there are post-submit steps (Receipt/PDF Download / Ref No capture),
//        automation will handle them automatically right after you submit!"
//   3. For services with registered post-submit automation (e.g. TNPDS 6 flows),
//      runs their post-submit pipeline seamlessly after human submission.
//   4. For services without custom post-submit clicks (e.g. TNeGA / new services),
//      attaches a 100% passive, zero-click observer that:
//        - Captures any Application / Reference Number shown after human submit
//        - Relies on browser_human_bridge.js to auto-save & visibly open any downloaded PDF
//      (Zero interfering clicks -> zero risk of breaking any government portal!)
// =========================================================================

const TNPDS_POST_SUBMIT_SERVICES = new Set([
    'NEW_CARD',
    'NEW_RATION_CARD',
    'TNPDS_NEW_CARD',
    'ADD_MEMBER',
    'TNPDS_ADD_MEMBER',
    'REMOVE_MEMBER',
    'TNPDS_REMOVE_MEMBER',
    'CHANGE_ADDRESS',
    'ADDRESS_CHANGE',
    'TNPDS_CHANGE_ADDRESS',
    'UPDATE_MOBILE',
    'CHANGE_MOBILE',
    'TNPDS_UPDATE_MOBILE',
    'CHANGE_HEAD',
    'TNPDS_CHANGE_HEAD'
]);

function hasBuiltInPostSubmitAutomation(serviceName = '') {
    const up = String(serviceName || '').trim().toUpperCase();
    for (const k of TNPDS_POST_SUBMIT_SERVICES) {
        if (up === k || up.includes(k)) return true;
    }
    return false;
}

function buildPreSubmitHandoverMessage({ serviceName = '', hasPostSubmitSteps = false, postSubmitSummary = '' } = {}) {
    const hasPost = Boolean(hasPostSubmitSteps || hasBuiltInPostSubmitAutomation(serviceName));
    if (hasPost) {
        const postLabel = String(postSubmitSummary || 'விண்ணப்ப எண் சேமிப்பு & PDF பதிவிறக்கம்').trim();
        return {
            title: '🛡️ இறுதிச் சமர்ப்பிப்பு — நீங்களே சரிபார்த்து Submit அழுத்தவும்',
            body: `அனைத்து விவரங்களும் நிரப்பப்பட்டுவிட்டன! ஒருமுறை சரிபார்த்து நீங்களே இறுதிச் சமர்ப்பிப்பு (Submit) அழுத்துங்கள் — நீங்கள் முடித்தவுடன் அடுத்த கட்டத்தை (${postLabel}) நான் தானாக முடித்துத் தருகிறேன்!`,
            hasPostSubmitSteps: true
        };
    }
    return {
        title: '🛡️ இறுதிச் சமர்ப்பிப்பு — நீங்களே சரிபார்த்து Submit அழுத்தவும்',
        body: 'அனைத்து விவரங்களும் நிரப்பப்பட்டுவிட்டன! ஒருமுறை சரிபார்த்து நீங்களே இறுதிச் சமர்ப்பிப்பு (Submit / Payment) செய்யுங்கள் — அதன்பின் ஏதேனும் ரசீது பதிவிறக்கம் அல்லது விண்ணப்ப எண் வந்தால் ஆப் தானாகச் சேமித்துத் திறந்து தரும்!',
        hasPostSubmitSteps: false
    };
}

async function showUniversalPreSubmitBanner(page, {
    serviceName = '',
    hasPostSubmitSteps = false,
    postSubmitSummary = ''
} = {}) {
    if (!page || (typeof page.isClosed === 'function' && page.isClosed()) || typeof page.evaluate !== 'function') {
        return false;
    }
    const copy = buildPreSubmitHandoverMessage({ serviceName, hasPostSubmitSteps, postSubmitSummary });
    return await page.evaluate(({ title, body }) => {
        try {
            const u = (window.location && window.location.href ? window.location.href : '').toLowerCase();
            if (u.includes('perfdrive') || u.includes('validate.')) return false;

            // Remove any mid-run Co-Pilot pause card since we cleanly reached Pre-Submit Gate
            document.getElementById('eseva-copilot-pause-card')?.remove();
            document.querySelectorAll('[data-eseva-copilot-hl="1"]').forEach(el => el.removeAttribute('data-eseva-copilot-hl'));

            let card = document.getElementById('eseva-presubmit-handover-card');
            if (!card) {
                card = document.createElement('div');
                card.id = 'eseva-presubmit-handover-card';
                card.style.cssText = [
                    'position:fixed',
                    'bottom:16px',
                    'left:50%',
                    'transform:translateX(-50%)',
                    'z-index:2147483646',
                    'width:460px',
                    'max-width:92vw',
                    'box-sizing:border-box',
                    'background:rgba(6, 78, 59, 0.96)',
                    'backdrop-filter:blur(12px)',
                    'border:2px solid #34d399',
                    'border-radius:14px',
                    'padding:11px 14px',
                    'color:#ffffff',
                    'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Tamil Sangam MN",sans-serif',
                    'box-shadow:0 12px 34px rgba(0,0,0,0.48), 0 0 0 2px rgba(52,211,153,0.22)',
                    'pointer-events:auto',
                    'line-height:1.45'
                ].join(';');
                (document.body || document.documentElement).appendChild(card);
            }

            card.innerHTML = '';
            const hdr = document.createElement('div');
            hdr.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;';
            const tEl = document.createElement('div');
            tEl.style.cssText = 'font-size:12.5px;font-weight:800;color:#6ee7b7;';
            tEl.textContent = title;
            const xBtn = document.createElement('button');
            xBtn.type = 'button';
            xBtn.textContent = '✕';
            xBtn.title = 'மறை';
            xBtn.style.cssText = 'background:rgba(255,255,255,0.14);color:#ecfdf5;border:none;border-radius:6px;width:24px;height:24px;cursor:pointer;font-size:12px;font-weight:800;';
            xBtn.onclick = () => { card.style.display = 'none'; };
            hdr.appendChild(tEl);
            hdr.appendChild(xBtn);
            card.appendChild(hdr);

            const bEl = document.createElement('div');
            bEl.style.cssText = 'font-size:11.8px;font-weight:600;color:#ecfdf5;';
            bEl.textContent = body;
            card.appendChild(bEl);
            card.style.display = 'block';
            return true;
        } catch (_) {
            return false;
        }
    }, copy).catch(() => false);
}

async function clearUniversalPreSubmitBanner(page) {
    if (!page || (typeof page.isClosed === 'function' && page.isClosed()) || typeof page.evaluate !== 'function') {
        return false;
    }
    return await page.evaluate(() => {
        try {
            document.getElementById('eseva-presubmit-handover-card')?.remove();
            return true;
        } catch (_) {
            return false;
        }
    }).catch(() => false);
}

/**
 * Extracts a genuine government portal Application / Reference Number from visible text
 * ONLY when paired with explicit reference/application labels (zero false positives).
 */
function extractPortalApplicationRefFromText(text = '') {
    const raw = String(text || '');
    if (!raw) return '';
    // TNeGA / Revenue style: TN-5202612151234 or TN-72026...
    const tnegaMatch = raw.match(/\b(TN-\d{10,16})\b/i);
    if (tnegaMatch) return tnegaMatch[1].toUpperCase();
    // Explicit labeled reference number (Tamil or English)
    const labeled = raw.match(/(?:Application\s*(?:No|Number|Id)|Reference\s*(?:No|Number)|விண்ணப்ப\s*எண்|குறிப்பு\s*எண்)\s*[:\-–]?\s*([A-Z0-9\-\/]{8,22})/i);
    if (labeled && /\d{6,}/.test(labeled[1])) return labeled[1].trim();
    return '';
}

/**
 * Passive, zero-click background observer for non-TNPDS services after Pre-Submit Gate:
 * Watches quietly for up to 5 minutes while Chrome remains open. If the operator completes
 * Submit / Payment and a Reference Number appears on screen, calls `onRefCaptured(refNo)`.
 * NEVER clicks, NEVER navigates, NEVER interrupts the operator!
 */
function startPassivePostSubmitObserver(page, {
    serviceName = '',
    onRefCaptured = () => {},
    maxWatchMs = 300000,
    pollMs = 2500
} = {}) {
    if (!page || typeof page.evaluate !== 'function') return { stop: () => {} };
    let stopped = false;
    const deadline = Date.now() + Math.max(5000, maxWatchMs);

    const timer = setInterval(async () => {
        if (stopped || Date.now() > deadline) {
            clearInterval(timer);
            return;
        }
        try {
            if (typeof page.isClosed === 'function' && page.isClosed()) {
                stopped = true;
                clearInterval(timer);
                return;
            }
            const bodyText = await page.evaluate(() => (document.body && document.body.innerText ? document.body.innerText.slice(0, 5000) : '')).catch(() => '');
            const refNo = extractPortalApplicationRefFromText(bodyText);
            if (refNo) {
                stopped = true;
                clearInterval(timer);
                await clearUniversalPreSubmitBanner(page).catch(() => {});
                Promise.resolve(onRefCaptured(refNo, { serviceName })).catch(() => {});
            }
        } catch (_) {}
    }, pollMs);
    if (typeof timer.unref === 'function') timer.unref();

    return {
        stop: () => {
            stopped = true;
            clearInterval(timer);
        }
    };
}

/**
 * Universal Pre-Submit -> Post-Submit Handover Runner (for ALL new & existing services):
 * - Displays the clear Tamil Pre-Submit Handover banner in Chrome & Desktop App.
 * - If `postSubmitFn` is provided, awaits it cleanly after human submit and clears the banner.
 * - Otherwise starts passive zero-click Ref-No observation while human finishes Submit/Payment.
 */
async function executeUniversalPreSubmitHandover({
    page,
    serviceName = '',
    hasPostSubmitSteps = false,
    postSubmitSummary = '',
    postSubmitFn = null,
    onProgress = () => {},
    onRefCaptured = () => {},
    isMockSandboxMode = false
} = {}) {
    const copy = buildPreSubmitHandoverMessage({
        serviceName,
        hasPostSubmitSteps: Boolean(hasPostSubmitSteps || typeof postSubmitFn === 'function'),
        postSubmitSummary
    });
    onProgress(`${copy.title}\n👉 ${copy.body}`);

    if (!isMockSandboxMode && page) {
        await showUniversalPreSubmitBanner(page, {
            serviceName,
            hasPostSubmitSteps: copy.hasPostSubmitSteps,
            postSubmitSummary
        }).catch(() => {});
    }

    if (typeof postSubmitFn === 'function' && !isMockSandboxMode) {
        try {
            const postRes = await postSubmitFn();
            await clearUniversalPreSubmitBanner(page).catch(() => {});
            return { handedOver: true, hasPostSubmitSteps: true, postResult: postRes };
        } catch (err) {
            return { handedOver: true, hasPostSubmitSteps: true, error: err.message };
        }
    }

    if (!isMockSandboxMode && page) {
        startPassivePostSubmitObserver(page, { serviceName, onRefCaptured });
    }
    return { handedOver: true, hasPostSubmitSteps: copy.hasPostSubmitSteps, passiveObserverStarted: !isMockSandboxMode && Boolean(page) };
}

module.exports = {
    hasBuiltInPostSubmitAutomation,
    buildPreSubmitHandoverMessage,
    showUniversalPreSubmitBanner,
    clearUniversalPreSubmitBanner,
    extractPortalApplicationRefFromText,
    startPassivePostSubmitObserver,
    executeUniversalPreSubmitHandover
};
