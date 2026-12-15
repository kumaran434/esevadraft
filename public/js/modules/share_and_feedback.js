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
        const appVersion = verEl && verEl.textContent ? verEl.textContent.replace(/^v/i, '').trim() : '1.1.67';
        return { uid, name, mobile, appVersion };
    }

    function showShareToast(msg, isError) {
        let toast = document.getElementById('esevaGlobalShareToast');
        if (!toast) {
            toast = document.createElement('div');
            toast.id = 'esevaGlobalShareToast';
            toast.style.cssText = 'position:fixed; top:66px; left:50%; transform:translateX(-50%); z-index:10050; padding:10px 18px; border-radius:10px; font-size:12.5px; font-weight:700; display:none; align-items:center; gap:8px; box-shadow:0 12px 32px rgba(15,23,42,0.28); max-width:90vw; pointer-events:none; transition:opacity 0.2s;';
            document.body.appendChild(toast);
        }
        toast.style.background = isError ? '#fef2f2' : '#0f172a';
        toast.style.color = isError ? '#b91c1c' : '#ffffff';
        toast.style.border = isError ? '1.5px solid #ef4444' : '1.5px solid #10b981';
        toast.textContent = msg;
        toast.style.display = 'inline-flex';
        toast.style.opacity = '1';
        clearTimeout(toast._hideTimer);
        toast._hideTimer = setTimeout(() => {
            toast.style.opacity = '0';
            setTimeout(() => { toast.style.display = 'none'; }, 220);
        }, 3200);
    }

    function showShareStatus(msg, isError) {
        showShareToast(msg, isError);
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
            let copied = false;
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                try {
                    await navigator.clipboard.writeText(ESEVA_SHARE_MESSAGE);
                    copied = true;
                } catch (_) {}
            }
            if (!copied) {
                const ta = document.createElement('textarea');
                ta.value = ESEVA_SHARE_MESSAGE;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.focus();
                ta.select();
                document.execCommand('copy');
                document.body.removeChild(ta);
            }
            showShareStatus('✅ ஆப் இணைப்பு நகலெடுக்கப்பட்டது! WhatsApp / எங்கும் பகிரலாம்.', false);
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
