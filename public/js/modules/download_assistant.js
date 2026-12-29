// =========================================================================
// public/js/modules/download_assistant.js
//
// Smart Download Pre-Check + 3-Step Visual Install Guide + 1-Click Help Reporter
// Works seamlessly on esevadraft.in (landing.html & index.html)
// =========================================================================
(function () {
    if (window.__esevaDownloadAssistantLoaded) return;
    window.__esevaDownloadAssistantLoaded = true;

    let cachedVersionInfo = null;
    let cachedDeviceInfo = null;

    async function detectVisitorDevice() {
        if (cachedDeviceInfo) return cachedDeviceInfo;
        const ua = navigator.userAgent || '';
        const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
        const isWindows = /Windows/i.test(ua);
        const isMac = /Macintosh|Mac OS X/i.test(ua) && !isMobile;
        const isLinux = /Linux/i.test(ua) && !isMobile;

        let os = isMobile ? (/Android/i.test(ua) ? 'Android' : 'iOS') : (isWindows ? 'Windows' : (isMac ? 'macOS' : (isLinux ? 'Linux' : 'Unknown')));
        let isOldWindows = /Windows NT (5\.|6\.0|6\.1|6\.2|6\.3)/i.test(ua);
        let arch = 'unknown';

        if (/WOW64|Win64|x64|x86_64|amd64/i.test(ua)) arch = '64-bit';
        else if (isMobile) arch = 'mobile';
        else if (isWindows) arch = '32-bit';

        try {
            if (navigator.userAgentData && typeof navigator.userAgentData.getHighEntropyValues === 'function') {
                const hev = await navigator.userAgentData.getHighEntropyValues(['bitness', 'platform', 'platformVersion']);
                if (hev.bitness === '64') arch = '64-bit';
                else if (hev.bitness === '32') arch = '32-bit';
                if (hev.platform === 'Windows' && hev.platformVersion) {
                    const major = parseInt(String(hev.platformVersion).split('.')[0], 10);
                    if (major >= 13) { os = 'Windows 11'; isOldWindows = false; }
                    else if (major >= 1) { os = 'Windows 10'; isOldWindows = false; }
                    else { os = 'Windows 7/8'; isOldWindows = true; }
                }
            } else if (/Windows NT 10\.0/i.test(ua)) {
                os = 'Windows 10/11';
            } else if (/Windows NT 6\.1/i.test(ua)) {
                os = 'Windows 7';
            }
        } catch (_) {}

        let browser = 'Browser';
        if (/Edg\//i.test(ua)) browser = 'Edge';
        else if (/Chrome\//i.test(ua)) browser = 'Chrome';
        else if (/Firefox\//i.test(ua)) browser = 'Firefox';
        else if (/Safari\//i.test(ua)) browser = 'Safari';

        cachedDeviceInfo = {
            os,
            arch,
            browser,
            isMobile,
            isWindows,
            isOldWindows,
            is32BitWindows: isWindows && arch === '32-bit',
            isIncompatible: isMobile || !isWindows || isOldWindows || (isWindows && arch === '32-bit')
        };
        return cachedDeviceInfo;
    }

    function sendFunnelTelemetry(eventType, extra = {}) {
        const dev = cachedDeviceInfo || { os: 'Unknown', arch: 'unknown', browser: '' };
        const payload = {
            eventType,
            os: dev.os,
            arch: dev.arch,
            browser: dev.browser,
            appVersion: cachedVersionInfo?.latestVersion || '',
            source: window.location.pathname || '/',
            ...extra
        };
        try {
            fetch('/api/download/telemetry', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                keepalive: true
            }).catch(() => {});
        } catch (_) {}
    }

    async function fetchVersionHealth() {
        try {
            const res = await fetch('/api/download/version', { cache: 'no-store' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            cachedVersionInfo = data;
            return { ok: true, data };
        } catch (err) {
            return { ok: false, error: err.message || 'Network error' };
        }
    }

    function triggerActualDownload(url) {
        const target = url || '/api/download/desktop-app';
        const a = document.createElement('a');
        a.href = target;
        a.download = '';
        a.style.display = 'none';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => a.remove(), 800);
    }

    function ensureAssistantModal() {
        let overlay = document.getElementById('esevaDownloadGuideModal');
        if (overlay) return overlay;
        overlay = document.createElement('div');
        overlay.id = 'esevaDownloadGuideModal';
        overlay.style.cssText = 'display:none; position:fixed; inset:0; z-index:100500; background:rgba(15,23,42,0.62); backdrop-filter:blur(4px); align-items:center; justify-content:center; padding:16px; font-family:"Noto Sans Tamil",system-ui,-apple-system,sans-serif;';
        overlay.onclick = (e) => { if (e.target === overlay) overlay.style.display = 'none'; };
        document.body.appendChild(overlay);
        return overlay;
    }

    function renderIncompatibleModal(dev, downloadHref) {
        const overlay = ensureAssistantModal();
        const isMob = dev.isMobile;
        const title = isMob
            ? '📱 இது Windows கம்ப்யூட்டர் ஆப்!'
            : (dev.is32BitWindows ? '💻 32-bit Windows கண்டறியப்பட்டது' : `💻 ${dev.os} கண்டறியப்பட்டது`);
        const desc = isMob
            ? 'eSevaDraft Desktop ஆப் Windows 10 / 11 (64-bit) கம்ப்யூட்டரில் மட்டுமே இயங்கும். உங்கள் கம்ப்யூட்டரில் <b>esevadraft.in</b> திறந்து பதிவிறக்கம் செய்யுங்கள்.'
            : (dev.is32BitWindows
                ? 'உங்கள் கணினி 32-bit Windows ஆகத் தெரிகிறது. eSevaDraft Desktop மென்பொருள் <b>Windows 10 / 11 (64-bit)</b> கணினிகளில் மட்டுமே இயங்கும்.'
                : 'eSevaDraft Desktop மென்பொருள் <b>Windows 10 / 11 (64-bit)</b> கணினிகளுக்கு உருவாக்கப்பட்டுள்ளது.');

        const shareText = encodeURIComponent('eSevaDraft Desktop (Windows 10/11 64-bit) பதிவிறக்க இணைப்பு: https://esevadraft.in');
        overlay.innerHTML = `
            <div style="width:100%; max-width:440px; background:#ffffff; border-radius:16px; border:1px solid #e4e4e7; overflow:hidden; box-shadow:0 24px 60px rgba(15,23,42,0.32);">
                <div style="padding:15px 18px; border-bottom:1px solid #f4f4f5; display:flex; justify-content:space-between; align-items:center;">
                    <div style="font-size:15px; font-weight:800; color:#111827;">${title}</div>
                    <button type="button" onclick="document.getElementById('esevaDownloadGuideModal').style.display='none'" style="width:30px;height:30px;border-radius:8px;border:1px solid #e4e4e7;background:#fff;color:#52525b;cursor:pointer;font-weight:800;">✕</button>
                </div>
                <div style="padding:18px; font-size:13px; color:#3f3f46; line-height:1.6;">
                    <p style="margin:0 0 14px;">${desc}</p>
                    <div style="display:flex; flex-direction:column; gap:8px;">
                        ${isMob ? `<a href="https://wa.me/?text=${shareText}" target="_blank" rel="noopener" style="height:40px; border-radius:10px; background:#059669; color:#ffffff; font-size:13px; font-weight:700; text-decoration:none; display:flex; align-items:center; justify-content:center; gap:7px;">📲 இந்த லிங்கை என் WhatsApp-க்கு அனுப்பு</a>` : ''}
                        <button type="button" id="btnDlIncompHelp" style="height:38px; border-radius:10px; border:1px solid #d4d4d8; background:#fafafa; color:#18181b; font-size:12.5px; font-weight:700; cursor:pointer;">⚠️ உதவி கேளுங்கள் / தகவல் தெரிவி</button>
                        ${!isMob ? `<button type="button" id="btnDlForceProceed" style="height:34px; border:none; background:transparent; color:#71717a; font-size:11.5px; font-weight:600; cursor:pointer; text-decoration:underline;">இருந்தாலும் தொடர்ந்து பதிவிறக்கம் செய் (.exe)</button>` : ''}
                    </div>
                </div>
            </div>
        `;
        overlay.style.display = 'flex';
        const helpBtn = document.getElementById('btnDlIncompHelp');
        if (helpBtn) helpBtn.onclick = () => renderInstallHelpForm('CANT_RUN_PC_32BIT');
        const forceBtn = document.getElementById('btnDlForceProceed');
        if (forceBtn) {
            forceBtn.onclick = () => {
                sendFunnelTelemetry('DOWNLOAD_CLICKED', { note: 'forced_despite_warning' });
                triggerActualDownload(downloadHref);
                renderInstallGuideModal(downloadHref, null);
            };
        }
    }

    function renderInstallGuideModal(downloadHref, linkErrorMsg) {
        const overlay = ensureAssistantModal();
        const mirrorUrl = cachedVersionInfo?.githubMirrorUrl || downloadHref || '/api/download/desktop-app';
        const isEdge = cachedDeviceInfo?.browser === 'Edge';
        const step1Html = isEdge
            ? '<div><b>Microsoft Edge</b>-ல் எச்சரிக்கை காட்டினால் கோப்பின் மேல் <b>⋯ (மூன்று புள்ளி) ➔ Keep ➔ Show more ➔ Keep anyway</b> கிளிக் செய்யவும்.</div>'
            : '<div>Chrome-ல் <b>"Keep" (வைத்திரு)</b> அல்லது Edge-ல் <b>⋯ ➔ Keep ➔ Show more ➔ Keep anyway</b> என்பதை கிளிக் செய்யவும்.</div>';
        const headerBg = linkErrorMsg ? '#fef2f2' : '#ecfdf5';
        const headerColor = linkErrorMsg ? '#991b1b' : '#065f46';
        const headerTitle = linkErrorMsg ? '⚠️ பதிவிறக்க இணைப்பில் தாமதம்' : '✅ பதிவிறக்கம் தொடங்கியது!';

        overlay.innerHTML = `
            <div style="width:100%; max-width:480px; background:#ffffff; border-radius:16px; border:1px solid #e4e4e7; overflow:hidden; box-shadow:0 24px 60px rgba(15,23,42,0.32);">
                <div style="padding:14px 18px; background:${headerBg}; border-bottom:1px solid #e4e4e7; display:flex; justify-content:space-between; align-items:center;">
                    <div style="font-size:15px; font-weight:800; color:${headerColor};">${headerTitle}</div>
                    <button type="button" onclick="document.getElementById('esevaDownloadGuideModal').style.display='none'" style="width:30px;height:30px;border-radius:8px;border:1px solid rgba(0,0,0,0.12);background:#fff;color:#3f3f46;cursor:pointer;font-weight:800;">✕</button>
                </div>
                <div style="padding:18px; font-size:12.5px; color:#27272a; line-height:1.55;">
                    ${linkErrorMsg ? `
                        <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:10px; padding:10px 12px; margin-bottom:12px; color:#92400e;">
                            முதன்மை சர்வரில் தாமதம் ஏற்பட்டுள்ளது — கீழே உள்ள மாற்று இணைப்பை அழுத்திப் பதிவிறக்கலாம்:<br>
                            <a href="${mirrorUrl}" style="display:inline-block; margin-top:6px; padding:6px 12px; border-radius:7px; background:#059669; color:#fff; font-weight:700; text-decoration:none;">📥 மாற்று இணைப்பில் பதிவிறக்கு</a>
                        </div>
                    ` : ''}
                    <div style="background:#ecfdf5; border:1.5px solid #6ee7b7; border-radius:10px; padding:10px 12px; margin-bottom:12px; display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
                        <div style="font-size:11.5px; color:#065f46; line-height:1.45;">
                            <b>⭐ மிக எளிய வழி (0 எச்சரிக்கை!):</b> Microsoft Store வழியாக 1-கிளிக்கில் <b>Keep / More info</b> இல்லாமல் நிறுவுங்கள்!
                        </div>
                        <a href="https://apps.microsoft.com/detail/9N0DPKVZ55MB" target="_blank" rel="noopener" style="height:32px; padding:0 12px; border-radius:8px; background:#059669; color:#ffffff; font-size:11.5px; font-weight:800; text-decoration:none; display:inline-flex; align-items:center; gap:5px; white-space:nowrap;">💻 Microsoft Store</a>
                    </div>
                    <div style="font-weight:800; color:#111827; margin-bottom:10px;">நேரடி .exe நிறுவ 3 சின்னப் படிகள் (Google அதிவேக சர்வர் • ~109 MB):</div>
                    <div style="display:flex; flex-direction:column; gap:8px; margin-bottom:12px;">
                        <div style="display:flex; gap:10px; align-items:flex-start; background:#fafafa; border:1px solid #f4f4f5; border-radius:10px; padding:9px 11px;">
                            <span style="min-width:22px;height:22px;border-radius:50%;background:#059669;color:#fff;font-size:11.5px;font-weight:800;display:inline-flex;align-items:center;justify-content:center;">1</span>
                            ${step1Html}
                        </div>
                        <div style="display:flex; gap:10px; align-items:flex-start; background:#fafafa; border:1px solid #f4f4f5; border-radius:10px; padding:9px 11px;">
                            <span style="min-width:22px;height:22px;border-radius:50%;background:#059669;color:#fff;font-size:11.5px;font-weight:800;display:inline-flex;align-items:center;justify-content:center;">2</span>
                            <div><b>"Windows protected your PC"</b> நீலத் திரை வந்தால் <b>More info ➔ Run anyway</b> அழுத்தவும்.</div>
                        </div>
                        <div style="display:flex; gap:10px; align-items:flex-start; background:#fafafa; border:1px solid #f4f4f5; border-radius:10px; padding:9px 11px;">
                            <span style="min-width:22px;height:22px;border-radius:50%;background:#059669;color:#fff;font-size:11.5px;font-weight:800;display:inline-flex;align-items:center;justify-content:center;">3</span>
                            <div>நிறுவல் முடிந்ததும் டெஸ்க்டாப்பில் <b>eSevaDraft</b> ஆப்பைத் திறந்து லாகின் செய்யவும்.</div>
                        </div>
                    </div>
                    <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:10px; padding:9px 11px; margin-bottom:12px; font-size:11.5px; color:#92400e;">
                        💡 கோப்பு முழுமையாக (<b>~109 MB</b>) பதிவிறக்கம் ஆன பின்னரே திறக்கவும். Chrome-ல் <b>Keep anyway</b> அழுத்தினால் உடனே சேமிக்கப்படும்.
                    </div>
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; border-top:1px solid #f4f4f5; padding-top:12px;">
                        <button type="button" id="btnOpenInstallHelpForm" style="height:36px; padding:0 13px; border-radius:9px; border:1px solid #fecaca; background:#fef2f2; color:#b91c1c; font-size:12px; font-weight:700; cursor:pointer;">⚠️ டவுன்லோட் / இன்ஸ்டால் ஆகலையா?</button>
                        <a href="${mirrorUrl}" style="font-size:11.5px; color:#52525b; font-weight:600; text-decoration:underline;">மீண்டும் பதிவிறக்கு</a>
                    </div>
                </div>
            </div>
        `;
        overlay.style.display = 'flex';
        const helpBtn = document.getElementById('btnOpenInstallHelpForm');
        if (helpBtn) helpBtn.onclick = () => renderInstallHelpForm('');
    }

    function renderInstallHelpForm(preselectCode) {
        const overlay = ensureAssistantModal();
        const reasons = [
            { code: 'DOWNLOAD_NOT_STARTING', label: 'டவுன்லோட் தொடங்கவில்லை / பாதியில் நின்றது' },
            { code: 'SMARTSCREEN_ANTIVIRUS', label: 'Windows நீல திரை / Antivirus தடுக்கிறது' },
            { code: 'CANT_RUN_PC_32BIT', label: '"This app can\'t run on your PC" வருகிறது' },
            { code: 'APP_NOT_OPENING', label: 'இன்ஸ்டால் ஆன பிறகும் ஆப் திறக்கவில்லை' }
        ];
        const chosen = preselectCode || reasons[0].code;

        overlay.innerHTML = `
            <div style="width:100%; max-width:460px; background:#ffffff; border-radius:16px; border:1px solid #e4e4e7; overflow:hidden; box-shadow:0 24px 60px rgba(15,23,42,0.32);">
                <div style="padding:14px 18px; border-bottom:1px solid #f4f4f5; display:flex; justify-content:space-between; align-items:center;">
                    <div style="font-size:14.5px; font-weight:800; color:#111827;">🛠️ டவுன்லோட் / இன்ஸ்டால் உதவி</div>
                    <button type="button" onclick="document.getElementById('esevaDownloadGuideModal').style.display='none'" style="width:30px;height:30px;border-radius:8px;border:1px solid #e4e4e7;background:#fff;color:#52525b;cursor:pointer;font-weight:800;">✕</button>
                </div>
                <div style="padding:16px 18px; font-size:12.5px; color:#27272a;">
                    <div style="background:#ecfdf5; border:1px solid #a7f3d0; border-radius:10px; padding:10px 12px; margin-bottom:12px;">
                        <div style="font-size:12px; font-weight:800; color:#065f46; margin-bottom:6px;">⚡ உடனடித் தீர்வு — 1-கிளிக்:</div>
                        <div style="display:flex; gap:8px; flex-wrap:wrap;">
                            <a href="https://apps.microsoft.com/detail/9N0DPKVZ55MB" target="_blank" rel="noopener" style="flex:1; min-width:150px; height:34px; padding:0 10px; border-radius:8px; background:#18181b; color:#ffffff; font-size:11.5px; font-weight:800; text-decoration:none; display:inline-flex; align-items:center; justify-content:center; gap:5px;">💻 Microsoft Store-இல் நிறுவு</a>
                            <a href="https://wa.me/919842367866?text=${encodeURIComponent('வணக்கம்! eSevaDraft Desktop டவுன்லோட் / இன்ஸ்டால் செய்வதில் உதவி தேவை.')}" target="_blank" rel="noopener" style="flex:1; min-width:150px; height:34px; padding:0 10px; border-radius:8px; background:#059669; color:#ffffff; font-size:11.5px; font-weight:800; text-decoration:none; display:inline-flex; align-items:center; justify-content:center; gap:5px;">📲 WhatsApp உதவி</a>
                        </div>
                    </div>
                    <div style="font-weight:700; margin-bottom:8px;">அல்லது உங்கள் மொபைல் எண்ணைக் கொடுங்கள் — நாங்களே அழைத்து உதவுவோம்:</div>
                    <div style="display:flex; flex-direction:column; gap:6px; margin-bottom:12px;">
                        ${reasons.map(r => `
                            <label style="display:flex; align-items:center; gap:8px; padding:8px 10px; border:1px solid #e4e4e7; border-radius:8px; cursor:pointer; background:#fafafa;">
                                <input type="radio" name="esevaInstallHelpReason" value="${r.code}" ${r.code === chosen ? 'checked' : ''} style="accent-color:#059669;">
                                <span style="font-weight:600;">${r.label}</span>
                            </label>
                        `).join('')}
                    </div>
                    <input type="tel" id="esevaHelpMobileInp" maxlength="10" required placeholder="உங்கள் 10-இலக்க மொபைல் எண் * (கட்டாயம் — நாங்கள் தொடர்பு கொள்ள)" style="width:100%; height:38px; padding:0 11px; border:1.5px solid #059669; border-radius:8px; font-size:12.5px; font-weight:700; box-sizing:border-box; margin-bottom:8px;">
                    <input type="text" id="esevaHelpNoteInp" maxlength="200" placeholder="கூடுதல் விவரம் (விருப்பம்)" style="width:100%; height:36px; padding:0 11px; border:1px solid #d4d4d8; border-radius:8px; font-size:12px; box-sizing:border-box; margin-bottom:12px;">
                    <div id="esevaHelpSubmitMsg" style="font-size:12px; font-weight:700; margin-bottom:8px;"></div>
                    <div style="display:flex; justify-content:flex-end; gap:8px;">
                        <button type="button" onclick="document.getElementById('esevaDownloadGuideModal').style.display='none'" style="height:36px; padding:0 14px; border-radius:8px; border:1px solid #d4d4d8; background:#fff; color:#3f3f46; font-size:12px; font-weight:700; cursor:pointer;">மூடு</button>
                        <button type="button" id="btnSubmitInstallHelp" style="height:36px; padding:0 18px; border-radius:8px; border:none; background:#059669; color:#fff; font-size:12.5px; font-weight:700; cursor:pointer;">தகவல் அனுப்பு</button>
                    </div>
                </div>
            </div>
        `;
        overlay.style.display = 'flex';

        const subBtn = document.getElementById('btnSubmitInstallHelp');
        if (subBtn) {
            subBtn.onclick = async () => {
                const selectedRadio = overlay.querySelector('input[name="esevaInstallHelpReason"]:checked');
                const reasonCode = selectedRadio ? selectedRadio.value : 'OTHER';
                const mobInp = document.getElementById('esevaHelpMobileInp');
                const contactMobile = String(mobInp?.value || '').replace(/\D/g, '').slice(-10);
                const msgEl = document.getElementById('esevaHelpSubmitMsg');
                if (contactMobile.length !== 10 || !['6', '7', '8', '9'].includes(contactMobile[0])) {
                    if (msgEl) {
                        msgEl.style.color = '#dc2626';
                        msgEl.textContent = '⚠️ நாங்கள் உங்களைத் தொடர்பு கொண்டு உதவ சரியான 10-இலக்க மொபைல் எண்ணை உள்ளிடவும்!';
                    }
                    if (mobInp) { mobInp.style.borderColor = '#dc2626'; mobInp.focus(); }
                    return;
                }
                const note = String(document.getElementById('esevaHelpNoteInp')?.value || '').trim();
                subBtn.disabled = true;
                await detectVisitorDevice();
                sendFunnelTelemetry('INSTALL_HELP_REPORTED', { reasonCode, contactMobile, note });
                if (msgEl) {
                    msgEl.style.color = '#059669';
                    msgEl.textContent = '✅ உங்கள் மொபைல் எண் எங்களுக்குக் கிடைத்துவிட்டது — விரைவில் WhatsApp / அழைப்பில் உதவுவோம்!';
                }
                setTimeout(() => { overlay.style.display = 'none'; }, 2400);
            };
        }
    }

    async function handleDownloadTriggerClick(e, linkEl) {
        if (window.esevaDesktopBridge && window.esevaDesktopBridge.isDesktopApp) return;
        e.preventDefault();
        const href = linkEl.getAttribute('href') || '/api/download/desktop-app';
        const dev = await detectVisitorDevice();
        const health = await fetchVersionHealth();

        if (dev.isIncompatible) {
            sendFunnelTelemetry('DOWNLOAD_BLOCKED_INCOMPATIBLE', {
                reasonCode: dev.isMobile ? 'MOBILE_DEVICE' : 'CANT_RUN_PC_32BIT'
            });
            renderIncompatibleModal(dev, href);
            return;
        }

        sendFunnelTelemetry('DOWNLOAD_CLICKED');
        if (!health.ok) {
            sendFunnelTelemetry('DOWNLOAD_LINK_FAILED', { errorDetail: health.error });
            renderInstallGuideModal(href, health.error);
            return;
        }

        triggerActualDownload(href);
        renderInstallGuideModal(href, null);
    }

    window.openEsevaInstallHelpModal = async function () {
        await detectVisitorDevice();
        renderInstallHelpForm('');
    };

    function bindDownloadTriggers() {
        document.querySelectorAll('.js-download-trigger, a[href*="/api/download/desktop-app"], a[href*="/download/desktop-app"]').forEach(el => {
            if (el.dataset.esevaDlBound === '1') return;
            el.dataset.esevaDlBound = '1';
            el.addEventListener('click', (e) => handleDownloadTriggerClick(e, el));
        });
        document.querySelectorAll('a[href*="apps.microsoft.com/detail/9N0DPKVZ55MB"]').forEach(el => {
            if (el.dataset.esevaStoreBound === '1') return;
            el.dataset.esevaStoreBound = '1';
            el.addEventListener('click', () => {
                sendFunnelTelemetry('DOWNLOAD_CLICKED', { source: 'microsoft_store' });
            });
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindDownloadTriggers);
    } else {
        bindDownloadTriggers();
    }
})();
