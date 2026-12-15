/**
 * Universal Strict Step-Completion Gate & Co-Pilot Pause-and-Auto-Resume Helper
 * Enforces Golden Rule 22 (Zero-Skip) + Golden Rule 25 (Zero-Kill Co-Pilot Pause,
 * Silent Cloud Error Telemetry, and Seamless Auto-Resume on Operator Completion).
 */

function reportNonFatalCopilotError({
    serviceName = 'AUTOMATION',
    step = 'UNKNOWN_STEP',
    errorType = 'COPILOT_STEP_STALLED',
    errorMessage = '',
    customerMobile = '',
    extraInfo = {}
} = {}) {
    try {
        const telemetryStore = require('../../services/db/telemetry_store');
        if (telemetryStore && typeof telemetryStore.logOperatorError === 'function') {
            Promise.resolve(telemetryStore.logOperatorError({
                serviceName,
                step,
                errorType,
                errorMessage: String(errorMessage || `Step stalled: ${step}`).slice(0, 1200),
                customerMobile,
                extraInfo: {
                    nonFatalCopilotPause: true,
                    ...(extraInfo && typeof extraInfo === 'object' ? extraInfo : {})
                }
            })).catch(() => {});
        }
    } catch (_) {}
}

function inferHighlightSelectorFromStep(stepLabel = '') {
    const s = String(stepLabel || '').toLowerCase();
    if (s.includes('மாவட்டம்') || s.includes('district')) return 'select[formcontrolname*="district" i], select[id*="district" i], select[name*="district" i]';
    if (s.includes('வட்டம்') || s.includes('தாலுகா') || s.includes('taluk')) return 'select[formcontrolname*="taluk" i], select[id*="taluk" i], select[name*="taluk" i]';
    if (s.includes('கிராமம்') || s.includes('village')) return 'select[formcontrolname*="village" i], select[id*="village" i], select[name*="village" i]';
    if (s.includes('பதிவேற்ற') || s.includes('ஆவணம்') || s.includes('upload') || s.includes('file') || s.includes('புகைப்படம்') || s.includes('photo')) return 'input[type="file"]';
    if (s.includes('otp') || s.includes('கடவுச்சொல்')) return '.modal input:not([type="hidden"]), input[id*="otp" i], input[name*="otp" i]';
    if (s.includes('ஆதார்') || s.includes('aadhaar')) return 'input[formcontrolname*="aadhaar" i], input[id*="aadhaar" i]';
    if (s.includes('கேப்ட்சா') || s.includes('captcha')) return 'input[id*="captcha" i], input[name*="captcha" i]';
    return '';
}

async function showUniversalCopilotBanner(page, {
    stepLabel = 'படிநிலை',
    reason = '',
    operatorHint = 'நீங்கள் இந்த ஒரு படியை மட்டும் சரிசெய்து / தேர்ந்தெடுத்து விடுங்கள் — உடனே அடுத்த படியிலிருந்து நான் தானாகத் தொடர்வேன்!',
    highlightSelector = '',
    showContinueButton = true,
    mode = 'pause'
} = {}) {
    if (!page || (typeof page.isClosed === 'function' && page.isClosed()) || typeof page.evaluate !== 'function') {
        return false;
    }
    const selToHighlight = String(highlightSelector || inferHighlightSelectorFromStep(stepLabel) || '').trim();
    const isHalted = mode === 'halted';
    return await page.evaluate(({ stepLabel, reason, operatorHint, selToHighlight, showContinueButton, isHalted }) => {
        try {
            const u = (window.location && window.location.href ? window.location.href : '').toLowerCase();
            if (u.includes('perfdrive') || u.includes('validate.')) return false;

            window.__esevaCopilotContinueClicked = false;

            // Inject pulse animation style once
            if (!document.getElementById('eseva-copilot-hl-style')) {
                const st = document.createElement('style');
                st.id = 'eseva-copilot-hl-style';
                st.textContent = `
                    @keyframes esevaCopilotRing {
                        0% { box-shadow: 0 0 0 2px #f59e0b, 0 0 12px rgba(245,158,11,0.75); }
                        50% { box-shadow: 0 0 0 5px #fbbf24, 0 0 22px rgba(245,158,11,0.95); }
                        100% { box-shadow: 0 0 0 2px #f59e0b, 0 0 12px rgba(245,158,11,0.75); }
                    }
                    [data-eseva-copilot-hl="1"] {
                        outline: 3px solid #f59e0b !important;
                        outline-offset: 2px !important;
                        animation: esevaCopilotRing 1.4s infinite !important;
                    }
                `;
                (document.head || document.documentElement).appendChild(st);
            }

            // Clear previous highlights and apply fresh highlight if element is visible
            document.querySelectorAll('[data-eseva-copilot-hl="1"]').forEach(el => el.removeAttribute('data-eseva-copilot-hl'));
            if (selToHighlight) {
                try {
                    const targets = Array.from(document.querySelectorAll(selToHighlight)).filter(el => el && el.offsetParent !== null);
                    const targetEl = targets[targets.length - 1];
                    if (targetEl) {
                        targetEl.setAttribute('data-eseva-copilot-hl', '1');
                        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }
                } catch (_) {}
            }

            let card = document.getElementById('eseva-copilot-pause-card');
            if (!card) {
                card = document.createElement('div');
                card.id = 'eseva-copilot-pause-card';
                card.style.cssText = [
                    'position:fixed',
                    'bottom:16px',
                    'left:50%',
                    'transform:translateX(-50%)',
                    'z-index:2147483647',
                    'width:440px',
                    'max-width:92vw',
                    'box-sizing:border-box',
                    'background:rgba(15,23,42,0.97)',
                    'backdrop-filter:blur(12px)',
                    'border:2px solid ' + (isHalted ? '#ef4444' : '#f59e0b'),
                    'border-radius:14px',
                    'padding:12px 15px',
                    'color:#ffffff',
                    'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Tamil Sangam MN",sans-serif',
                    'box-shadow:0 14px 36px rgba(0,0,0,0.58), 0 0 0 2px ' + (isHalted ? 'rgba(239,68,68,0.28)' : 'rgba(245,158,11,0.28)'),
                    'pointer-events:auto',
                    'line-height:1.4'
                ].join(';');
                (document.body || document.documentElement).appendChild(card);
            } else {
                card.style.borderColor = isHalted ? '#ef4444' : '#f59e0b';
            }

            const titleText = isHalted
                ? '⚠️ இந்தப் படியில் பிழை — ஆட்டோமேஷன் நின்றுள்ளது'
                : '🤝 ஆட்டோமேஷன் இந்தப் படியில் சிக்கியுள்ளது (Co-Pilot)';
            const accentColor = isHalted ? '#fca5a5' : '#fde68a';

            card.innerHTML = '';
            const hdr = document.createElement('div');
            hdr.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;';
            const titleSpan = document.createElement('div');
            titleSpan.style.cssText = `font-size:12.5px;font-weight:800;color:${accentColor};`;
            titleSpan.textContent = titleText;
            const closeBtn = document.createElement('button');
            closeBtn.type = 'button';
            closeBtn.textContent = '✕';
            closeBtn.title = 'மறை';
            closeBtn.style.cssText = 'background:rgba(148,163,184,0.2);color:#e2e8f0;border:none;border-radius:6px;width:24px;height:24px;cursor:pointer;font-size:12px;font-weight:800;';
            closeBtn.onclick = () => { card.style.display = 'none'; };
            hdr.appendChild(titleSpan);
            hdr.appendChild(closeBtn);
            card.appendChild(hdr);

            const stepBadge = document.createElement('div');
            stepBadge.style.cssText = 'font-size:11.5px;font-weight:700;color:#ffffff;background:rgba(255,255,255,0.08);padding:5px 8px;border-radius:7px;margin-bottom:6px;';
            stepBadge.textContent = `📍 படி: ${stepLabel}${reason ? ' — ' + reason : ''}`;
            card.appendChild(stepBadge);

            const hintDiv = document.createElement('div');
            hintDiv.style.cssText = 'font-size:12px;font-weight:700;color:#fef3c7;margin-bottom:' + (showContinueButton ? '10px' : '2px') + ';';
            hintDiv.textContent = `👉 ${operatorHint}`;
            card.appendChild(hintDiv);

            if (showContinueButton && !isHalted) {
                const btnRow = document.createElement('div');
                btnRow.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;';
                const contBtn = document.createElement('button');
                contBtn.type = 'button';
                contBtn.id = 'esevaCopilotContinueBtn';
                contBtn.textContent = '▶ நான் சரிசெய்துவிட்டேன் — அடுத்த படி தொடர்';
                contBtn.style.cssText = 'flex:1;height:34px;padding:0 12px;border-radius:8px;border:none;background:linear-gradient(135deg,#10b981,#059669);color:#ffffff;font-size:12px;font-weight:800;cursor:pointer;box-shadow:0 4px 12px rgba(16,185,129,0.4);';
                contBtn.onclick = () => {
                    window.__esevaCopilotContinueClicked = true;
                    contBtn.disabled = true;
                    contBtn.textContent = '✅ அடுத்த படி தொடர்கிறது...';
                };
                btnRow.appendChild(contBtn);
                card.appendChild(btnRow);
            }

            card.style.display = 'block';
            return true;
        } catch (_) {
            return false;
        }
    }, { stepLabel, reason, operatorHint, selToHighlight, showContinueButton, isHalted }).catch(() => false);
}

async function clearUniversalCopilotBanner(page) {
    if (!page || (typeof page.isClosed === 'function' && page.isClosed()) || typeof page.evaluate !== 'function') {
        return false;
    }
    return await page.evaluate(() => {
        try {
            window.__esevaCopilotContinueClicked = false;
            document.getElementById('eseva-copilot-pause-card')?.remove();
            document.querySelectorAll('[data-eseva-copilot-hl="1"]').forEach(el => el.removeAttribute('data-eseva-copilot-hl'));
            return true;
        } catch (_) {
            return false;
        }
    }).catch(() => false);
}

/**
 * Universal Co-Pilot Pause & Auto-Resume Gate (Golden Rule 25):
 * - NEVER skips Step N to advance to Step N+1.
 * - NEVER hard-kills the automation when Step N stalls on a portal error.
 * - Immediately logs the non-fatal error silently to Cloud Telemetry for later root-cause fix.
 * - Enters quiet Watch Mode (zero interfering clicks!) with a clear amber HUD + element highlight +
 *   1-click "Continue" button until the human operator completes/fixes Step N, then immediately resumes Step N+1 automatically.
 */
async function waitForCopilotStepRecovery({
    page,
    stepLabel = 'படிநிலை',
    errorMessage = '',
    operatorHint = '',
    highlightSelector = '',
    serviceName = 'TNPDS_AUTOMATION',
    customerMobile = '',
    checkCompletedFn,
    onProgress = () => {},
    showBrowserHud = async () => {},
    timeoutMs = 600000,
    pollIntervalMs = 1000,
    isMockSandboxMode = false,
    extraInfo = {}
} = {}) {
    if (isMockSandboxMode || !page || typeof checkCompletedFn !== 'function' || timeoutMs <= 0) {
        return { recovered: false, reason: 'mock_or_disabled', result: null };
    }
    if (typeof page.isClosed === 'function' && page.isClosed()) {
        return { recovered: false, reason: 'browser_closed', result: null };
    }

    const cleanErr = String(errorMessage || `${stepLabel} தானாக முடியவில்லை`).trim();
    const hintText = String(
        operatorHint ||
        'நீங்கள் இந்த ஒரு படியை மட்டும் சரிசெய்து / தேர்ந்தெடுத்து விடுங்கள் — உடனே அடுத்த படியிலிருந்து நான் தானாகத் தொடர்வேன்!'
    ).trim();

    // 1. Log silently to Cloud Telemetry immediately so engineering sees every stall later
    reportNonFatalCopilotError({
        serviceName,
        step: stepLabel,
        errorType: 'COPILOT_STEP_STALLED',
        errorMessage: cleanErr,
        customerMobile,
        extraInfo
    });

    // 2. Display clear Watch-Mode amber Co-Pilot banner + pulsing element highlight + 1-click Continue button
    const hudSub = `ஆட்டோமேஷன் இங்கே சிக்கியுள்ளது (${cleanErr}) • ${hintText}`;
    await showBrowserHud(`🤝 [Co-Pilot உதவி] ${stepLabel}`, hudSub, 'warning', page).catch(() => {});
    await showUniversalCopilotBanner(page, {
        stepLabel,
        reason: cleanErr,
        operatorHint: hintText,
        highlightSelector,
        showContinueButton: true,
        mode: 'pause'
    }).catch(() => {});
    onProgress(`🤝 **[Co-Pilot உதவி — ${stepLabel}]** ஆட்டோமேஷன் இந்தப் படியில் சிக்கியுள்ளது (${cleanErr}).\n👉 **${hintText}** *(நீங்கள் முடித்ததும் தானாகத் தொடரும், அல்லது Chrome திரையில் "▶ அடுத்த படி தொடர்" பொத்தானை அழுத்தலாம்!)*`);

    // 3. Quiet Watch Loop: poll ONLY for genuine completion OR operator clicking "Continue"
    const deadline = Date.now() + timeoutMs;
    const waitStep = Math.max(10, Math.min(pollIntervalMs, 2000));
    let lastHudRefreshAt = Date.now();

    while (Date.now() < deadline) {
        if (typeof page.isClosed === 'function' && page.isClosed()) {
            return { recovered: false, reason: 'browser_closed', result: null };
        }

        let checkRes = false;
        try {
            checkRes = await checkCompletedFn();
        } catch (_) {
            checkRes = false;
        }

        let manualContinueClicked = false;
        if (typeof page.evaluate === 'function') {
            manualContinueClicked = await page.evaluate(() => Boolean(window.__esevaCopilotContinueClicked === true)).catch(() => false);
        }

        const isDone = Boolean(
            checkRes === true ||
            (checkRes && typeof checkRes === 'object' && (checkRes.completed === true || checkRes.ok === true)) ||
            manualContinueClicked
        );
        if (isDone) {
            await clearUniversalCopilotBanner(page).catch(() => {});
            await showBrowserHud(
                `✅ [Co-Pilot தொடர்கிறது] ${stepLabel}`,
                'நன்றி! நீங்கள் இந்தப் படியைச் சரிசெய்துவிட்டீர்கள் — அடுத்த படியிலிருந்து ஆட்டோமேஷன் தானாகத் தொடர்கிறது!',
                'success',
                page
            ).catch(() => {});
            onProgress(`✅ **[Co-Pilot தொடர்கிறது — ${stepLabel}]** நீங்கள் இந்தப் படியைச் சரிசெய்ததை ஆட்டோமேஷன் உணர்ந்தது — அடுத்த படியிலிருந்து தானாகத் தொடர்கிறது!`);
            return {
                recovered: true,
                reason: manualContinueClicked ? 'operator_clicked_continue' : 'operator_completed',
                result: checkRes
            };
        }

        if (Date.now() - lastHudRefreshAt >= 15000) {
            lastHudRefreshAt = Date.now();
            await showBrowserHud(`🤝 [Co-Pilot உதவி] ${stepLabel}`, hudSub, 'warning', page).catch(() => {});
            await showUniversalCopilotBanner(page, {
                stepLabel,
                reason: cleanErr,
                operatorHint: hintText,
                highlightSelector,
                showContinueButton: true,
                mode: 'pause'
            }).catch(() => {});
        }

        if (typeof page.waitForTimeout === 'function') {
            await page.waitForTimeout(waitStep).catch(() => {});
        } else {
            await new Promise((r) => setTimeout(r, waitStep));
        }
    }

    await clearUniversalCopilotBanner(page).catch(() => {});
    return { recovered: false, reason: 'timeout', result: null };
}

/**
 * Universal Step Wrapper with Automatic Co-Pilot Recovery:
 * Executes `stepFn()`. If it throws or `verifyFn()` returns false, pauses smoothly in Co-Pilot mode
 * with clear Tamil guidance ("நீங்கள் இதை மட்டும் சரிசெய்யுங்கள் — அடுத்து நான் தொடர்கிறேன்!") instead of aborting.
 */
async function runStepWithUniversalCopilot(page, opts = {}, stepFn, verifyFn = null) {
    const {
        stepLabel = 'படிநிலை',
        serviceName = 'AUTOMATION',
        customerMobile = '',
        highlightSelector = '',
        operatorHint = '',
        onProgress = () => {},
        showBrowserHud = async () => {},
        isMockSandboxMode = false,
        timeoutMs = 600000
    } = opts || {};

    let stepErr = null;
    let stepResult = null;
    try {
        stepResult = await stepFn();
    } catch (e) {
        stepErr = e;
    }

    let verified = !stepErr;
    if (verified && typeof verifyFn === 'function') {
        try {
            verified = Boolean(await verifyFn(stepResult));
        } catch (_) {
            verified = false;
        }
    }
    if (verified) return { success: true, result: stepResult };

    const rec = await waitForCopilotStepRecovery({
        page,
        stepLabel,
        errorMessage: stepErr ? (stepErr.message || `${stepLabel} பிழை`) : `${stepLabel} தானாக முடியவில்லை`,
        operatorHint,
        highlightSelector,
        serviceName,
        customerMobile,
        checkCompletedFn: typeof verifyFn === 'function' ? () => verifyFn(stepResult) : async () => false,
        onProgress,
        showBrowserHud,
        isMockSandboxMode,
        timeoutMs
    });
    if (rec.recovered) {
        return { success: true, recoveredByOperator: true, result: rec.result || stepResult };
    }
    if (stepErr) throw stepErr;
    return { success: false, step: stepLabel, message: `${stepLabel} முடிவடையவில்லை.` };
}

async function waitForOtpModalOpened(page, timeoutMs = 10000) {
    if (!page || page.isClosed()) return false;
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const opened = await page.evaluate(() => {
            const modals = Array.from(document.querySelectorAll('.modal, div[role="dialog"], .modal-dialog'));
            return modals.some(m => {
                const s = window.getComputedStyle(m);
                const isVis = (m.offsetParent !== null || s.display !== 'none' || m.classList.contains('show') || m.classList.contains('in'))
                    && s.visibility !== 'hidden' && !m.classList.contains('hidden');
                if (!isVis) return false;
                const txt = (m.innerText || '').trim();
                if (txt.includes('வெளியேற விரும்புகிறீர்களா')) return false;
                const hasOtpInp = Boolean(m.querySelector('input:not([type="hidden"]):not([disabled]):not([readonly])'));
                return txt.includes('OTP') || txt.includes('கடவுச்சொல்') || hasOtpInp;
            });
        }).catch(() => false);
        if (opened) return true;
        await page.waitForTimeout(500);
    }
    return false;
}

async function verifyServerUploadConfirmed(page, inputSelector = 'input[type="file"]', waitMs = 8000, preExistingToasts = []) {
    if (!page || page.isClosed()) return false;
    const deadline = Date.now() + waitMs;
    const prevSet = Array.isArray(preExistingToasts) ? preExistingToasts : [];
    while (Date.now() < deadline) {
        const confirmed = await page.evaluate(({ sel, prevToasts }) => {
            const toasts = Array.from(document.querySelectorAll('.p-toast-message, .toast, .alert-success')).map(t => (t.innerText || '').trim()).filter(Boolean);
            if (toasts.some(t => !prevToasts.includes(t) && (t.includes('வெற்றிகரமாக') || /uploaded\s*successfully/i.test(t)))) return true;
            if (document.querySelector('div[style*="69f777"]')) return true;

            const inputs = Array.from(document.querySelectorAll(sel));
            const targetInp = inputs[inputs.length - 1];
            let container = targetInp ? (targetInp.closest('.form-group, .input-group, .col-md-4, .col-md-6, .col-sm-6') || targetInp.parentElement) : null;
            for (let i = 0; i < 2 && container; i++) {
                const hasClearBtn = Array.from(container.querySelectorAll('button, a')).some(b => {
                    const txt = (b.innerText || '').trim().toLowerCase();
                    return b.offsetParent !== null && (txt === 'x' || txt === '×');
                });
                const greenEl = Array.from(container.querySelectorAll('.badge-success, .badge.bg-success, .bg-success, .text-success, i.fa-check, i.fa-check-circle, .alert-success'))
                    .filter(el => el.offsetParent !== null);
                if (hasClearBtn || greenEl.length > 0) return true;
                container = container.parentElement;
            }
            return false;
        }, { sel: inputSelector, prevToasts: prevSet }).catch(() => false);
        if (confirmed) return true;
        await page.waitForTimeout(500);
    }
    return false;
}

async function enforceStrictStepGate(stepLabel, isCompletedFn, {
    page = null,
    serviceName = 'AUTOMATION',
    customerMobile = '',
    onProgress = () => {},
    showBrowserHud = async () => {},
    failMessage = '',
    operatorHint = '',
    allowCopilotPause = true,
    isMockSandboxMode = false,
    timeoutMs = 600000,
    pollIntervalMs = 1000
} = {}) {
    let ok = false;
    try {
        ok = Boolean(await isCompletedFn());
    } catch (_) {
        ok = false;
    }
    if (ok) return { success: true };

    const msg = failMessage || `${stepLabel} முழுமையாக முடிந்து உறுதி செய்யப்படவில்லை!`;

    // Golden Rule 25: If live page is available, NEVER hard-kill — pause in Watch Mode & auto-resume when operator finishes!
    if (page && allowCopilotPause && !isMockSandboxMode) {
        const rec = await waitForCopilotStepRecovery({
            page,
            stepLabel,
            errorMessage: msg,
            operatorHint,
            serviceName,
            customerMobile,
            checkCompletedFn: isCompletedFn,
            onProgress,
            showBrowserHud,
            timeoutMs,
            pollIntervalMs,
            isMockSandboxMode
        });
        if (rec.recovered) {
            return { success: true, recoveredByOperator: true, result: rec.result };
        }
    }

    await showBrowserHud(`🔴 ${stepLabel} நிறுத்தம்`, msg, 'error', page).catch(() => {});
    onProgress(`⚠️ **கடும் பூட்டு நிறுத்தம் (Strict Gate Halt):** ${msg}`);
    return { success: false, step: stepLabel, message: msg };
}

async function fillAndVerifyInput(page, locator, value, stepLabel, { required = true, domSelector = null } = {}) {
    const targetVal = String(value ?? '').trim();
    if (required && !targetVal) {
        throw new Error(`${stepLabel} பிழை: கட்டாய மதிப்பு காலியாக உள்ளது.`);
    }
    if (await locator.count() === 0) {
        if (required) throw new Error(`${stepLabel} பிழை: உள்ளீட்டுக் களம் திரையில் இல்லை.`);
        return '';
    }
    await locator.evaluate(el => {
        el.disabled = false;
        el.removeAttribute('disabled');
        el.removeAttribute('readonly');
        el.readOnly = false;
    }).catch(() => {});
    await locator.fill(targetVal).catch(() => {});
    await locator.dispatchEvent('input').catch(() => {});
    await locator.dispatchEvent('change').catch(() => {});
    await locator.dispatchEvent('blur').catch(() => {});

    let actual = (await locator.inputValue().catch(() => '')).trim();
    if (!actual && targetVal && domSelector) {
        await page.evaluate(({ sel, val }) => {
            const el = document.querySelector(sel);
            if (el) {
                el.disabled = false;
                el.removeAttribute('disabled');
                el.removeAttribute('readonly');
                el.value = val;
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.dispatchEvent(new Event('change', { bubbles: true }));
                el.dispatchEvent(new Event('blur', { bubbles: true }));
            }
        }, { sel: domSelector, val: targetVal }).catch(() => {});
        actual = (await locator.inputValue().catch(() => '')).trim();
    }
    if (required && !actual) {
        throw new Error(`${stepLabel} பிழை: மதிப்பு (${targetVal}) உள்ளிடப்படவில்லை — அடுத்த படிக்குச் செல்ல முடியாது.`);
    }
    return actual;
}

async function selectAndVerifyOption(locator, stepLabel, { value = null, index = null, required = true } = {}) {
    if (await locator.count() === 0) {
        if (required) throw new Error(`${stepLabel} பிழை: தேர்வுப் பட்டியல் திரையில் இல்லை.`);
        return '';
    }
    await locator.evaluate(el => {
        el.disabled = false;
        el.removeAttribute('disabled');
    }).catch(() => {});
    if (value !== null && value !== undefined) {
        await locator.selectOption(value).catch(() => {});
    } else if (index !== null && index !== undefined) {
        await locator.selectOption({ index }).catch(() => {});
    }
    await locator.dispatchEvent('input').catch(() => {});
    await locator.dispatchEvent('change').catch(() => {});

    const selected = await locator.evaluate(sel => {
        if (!sel || sel.selectedIndex < 0) return { ok: false, val: '', text: '' };
        const opt = sel.options[sel.selectedIndex];
        const text = (opt?.text || '').trim();
        const val = String(sel.value || '').trim();
        const isPlaceholder = !val || val === '0' || text.includes('தேர்ந்தெடுக்கவும்') || /^select\b/i.test(text);
        return { ok: !isPlaceholder, val, text };
    }).catch(() => ({ ok: false, val: '', text: '' }));

    if (required && !selected.ok) {
        throw new Error(`${stepLabel} பிழை: சரியான விருப்பம் தேர்ந்தெடுக்கப்படவில்லை — அடுத்த படிக்குச் செல்ல முடியாது.`);
    }
    return selected.text || selected.val;
}

module.exports = {
    reportNonFatalCopilotError,
    inferHighlightSelectorFromStep,
    showUniversalCopilotBanner,
    clearUniversalCopilotBanner,
    waitForCopilotStepRecovery,
    runStepWithUniversalCopilot,
    waitForOtpModalOpened,
    verifyServerUploadConfirmed,
    enforceStrictStepGate,
    fillAndVerifyInput,
    selectAndVerifyOption
};
