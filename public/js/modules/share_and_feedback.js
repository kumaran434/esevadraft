// eSevaDraft Domain Module: Clean Single-Link Share & Minimalist Feedback
(function () {
    const ESEVA_SHARE_URL = 'https://esevadraft.in';
    const ESEVA_SHARE_MESSAGE =
        '🚀 eSevaDraft Desktop — தமிழ்நாடு ஈ-சேவை மையங்களுக்கான AI ஆட்டோமேஷன் & 4 இலவச டூல்ஸ் ஒரே இடத்தில்! ' +
        ESEVA_SHARE_URL;

    function getActiveOperatorMeta() {
        const uid = localStorage.getItem('eseva_operator_uid') || localStorage.getItem('eseva_auth_uid') || 'anonymous';
        const nameEl = document.getElementById('sidebarOperatorNameDisplay');
        const name = (nameEl && nameEl.textContent ? nameEl.textContent.trim() : '') ||
            localStorage.getItem('eseva_operator_name') ||
            'e-Seva Operator';
        const mobile = localStorage.getItem('eseva_operator_mobile') || localStorage.getItem('eseva_auth_mobile') || '';
        const verEl = document.querySelector('.app-version-num');
        const appVersion = verEl && verEl.textContent ? verEl.textContent.replace(/^v/i, '').trim() : '1.1.65';
        return { uid, name, mobile, appVersion };
    }

    function showShareStatus(msg, isError) {
        const el = document.getElementById('shareLinkStatusMsg');
        if (!el) return;
        el.textContent = msg;
        el.style.color = isError ? '#dc2626' : '#047857';
        el.style.display = 'block';
        clearTimeout(el._hideTimer);
        el._hideTimer = setTimeout(() => {
            el.style.display = 'none';
        }, 3200);
    }

    window.copyEsevaShareLink = async function () {
        try {
            if (navigator.share && typeof navigator.share === 'function') {
                try {
                    await navigator.share({
                        title: 'eSevaDraft Desktop',
                        text: ESEVA_SHARE_MESSAGE,
                        url: ESEVA_SHARE_URL
                    });
                    showShareStatus('✅ பகிரப்பட்டது!', false);
                    return;
                } catch (shareErr) {
                    if (shareErr && shareErr.name === 'AbortError') return;
                }
            }
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                await navigator.clipboard.writeText(ESEVA_SHARE_MESSAGE);
            } else {
                const ta = document.createElement('textarea');
                ta.value = ESEVA_SHARE_MESSAGE;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
            }
            showShareStatus('✅ லிங்க் காப்பி ஆனது! WhatsApp / எங்கும் பகிரலாம்.', false);
        } catch (e) {
            showShareStatus('⚠️ லிங்க் காப்பி செய்ய முடியவில்லை: ' + ESEVA_SHARE_URL, true);
        }
    };

    window.submitOperatorFeedback = async function () {
        const inputEl = document.getElementById('operatorFeedbackInput');
        const statusEl = document.getElementById('operatorFeedbackStatus');
        const btnEl = document.getElementById('btnSaveOperatorFeedback');
        if (!inputEl || !statusEl) return;

        const comment = (inputEl.value || '').trim();
        if (!comment) {
            statusEl.textContent = '⚠️ முதலில் உங்கள் கருத்தை எழுதவும்.';
            statusEl.style.color = '#dc2626';
            statusEl.style.display = 'block';
            inputEl.focus();
            return;
        }

        const meta = getActiveOperatorMeta();
        if (btnEl) {
            btnEl.disabled = true;
            btnEl.style.opacity = '0.7';
        }
        statusEl.textContent = '⏳ அனுப்பப்படுகிறது...';
        statusEl.style.color = '#475569';
        statusEl.style.display = 'block';

        try {
            const resp = await fetch('/api/feedback', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-operator-uid': meta.uid,
                    'x-operator-name': meta.name
                },
                body: JSON.stringify({
                    operatorUid: meta.uid,
                    operatorName: meta.name,
                    operatorMobile: meta.mobile,
                    category: 'பொதுக் கருத்து',
                    rating: 5,
                    comment,
                    appVersion: meta.appVersion,
                    source: window.esevaDesktop ? 'desktop_sidebar' : 'web_sidebar'
                })
            });
            const data = await resp.json();
            if (resp.ok && data.success) {
                inputEl.value = '';
                statusEl.textContent = '✅ உங்கள் கருத்து பெறப்பட்டது. நன்றி!';
                statusEl.style.color = '#047857';
                clearTimeout(statusEl._hideTimer);
                statusEl._hideTimer = setTimeout(() => {
                    statusEl.style.display = 'none';
                }, 3500);
            } else {
                statusEl.textContent = '⚠️ ' + (data.error || 'அனுப்ப முடியவில்லை.');
                statusEl.style.color = '#dc2626';
            }
        } catch (err) {
            statusEl.textContent = '⚠️ இணைய இணைப்புப் பிழை.';
            statusEl.style.color = '#dc2626';
        } finally {
            if (btnEl) {
                btnEl.disabled = false;
                btnEl.style.opacity = '1';
            }
        }
    };
})();
