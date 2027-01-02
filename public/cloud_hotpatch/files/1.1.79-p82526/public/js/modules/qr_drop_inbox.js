/**
 * public/js/modules/qr_drop_inbox.js
 *
 * Operator QR Drop Inbox Side Drawer & Printable A5 Shop Counter QR Stand
 * Bridges customer mobile uploads (esevadraft.in/q/<shopCode>) seamlessly into:
 *   1. 1-Click Direct Print (Quick Print)
 *   2. Any of the 6 e-Seva Tools (Zero Download/Upload round-trip!)
 *   3. Government Services Page with Search Bar (Auto-attaches selected files to picked service!)
 */
(function (window) {
    'use strict';

    const state = {
        shop: null, // { shopCode, shopName, uploadUrl, shortDisplayUrl, qrSvg }
        items: [],
        selectedIds: new Set(),
        knownIds: new Set(),
        initialPollDone: false,
        drawerOpen: false,
        pollTimer: null
    };

    function escapeHtml(s) {
        return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function getOperatorAuth() {
        const uid = (
            localStorage.getItem('eseva_operator_uid') ||
            localStorage.getItem('eseva_auth_email') ||
            localStorage.getItem('eseva_operator_mobile') ||
            localStorage.getItem('eseva_user_mobile') ||
            localStorage.getItem('eseva_operator_name') ||
            'eseva_local_shop'
        ).trim();
        const name = (
            localStorage.getItem('eseva_operator_name') ||
            localStorage.getItem('eseva_user_name') ||
            'இ-சேவை மையம்'
        ).trim();
        return { uid, name };
    }

    function formatMinsLeft(expiresAtMs) {
        const mins = Math.max(1, Math.round((Number(expiresAtMs || 0) - Date.now()) / 60000));
        return `${mins} நிமிடம்`;
    }

    function updateBadge() {
        const badge = document.getElementById('qrDropUnreadBadge');
        if (!badge) return;
        const n = state.items.length;
        if (n > 0) {
            badge.textContent = n > 99 ? '99+' : String(n);
            badge.style.display = 'inline-flex';
        } else {
            badge.style.display = 'none';
        }
    }

    async function ensureShopRegistered(forceRefresh = false) {
        const { uid, name } = getOperatorAuth();
        if (!forceRefresh && state.shop && state.shop.operatorUid === uid && state.shop.shopName === name && state.shop.qrSvg) {
            return state.shop;
        }
        const qs = `uid=${encodeURIComponent(uid)}&shopName=${encodeURIComponent(name)}`;
        const endpoints = [
            `/api/qr-drop/shop?${qs}`,
            `https://esevadraft.in/api/qr-drop/shop?${qs}`
        ];
        for (const ep of endpoints) {
            try {
                const res = await fetch(ep, { headers: { 'x-operator-uid': uid } });
                const data = await res.json();
                if (res.ok && data && data.success && data.shopCode && data.qrSvg) {
                    state.shop = data;
                    return state.shop;
                }
                if (res.ok && data && data.success && data.shopCode && !state.shop) {
                    state.shop = data;
                }
            } catch (_) {}
        }
        return state.shop;
    }

    async function pollQrInbox(silent = true) {
        const { uid } = getOperatorAuth();
        if (!uid) return;
        const shop = await ensureShopRegistered();
        if (!shop || !shop.shopCode) return;

        try {
            const res = await fetch(`/api/qr-drop/inbox?shopCode=${encodeURIComponent(shop.shopCode)}`);
            const data = await res.json();
            if (!res.ok || !data || !Array.isArray(data.items)) return;

            const wasInitialized = state.initialPollDone;
            let brandNewCount = 0;
            let latestNewName = '';
            data.items.forEach(it => {
                if (!state.knownIds.has(it.id)) {
                    state.knownIds.add(it.id);
                    brandNewCount++;
                    if (!latestNewName && it.fileName) latestNewName = it.fileName;
                }
            });
            state.initialPollDone = true;

            // Clean removed selections
            const activeIdSet = new Set(data.items.map(i => i.id));
            for (const selId of Array.from(state.selectedIds)) {
                if (!activeIdSet.has(selId)) state.selectedIds.delete(selId);
            }

            state.items = data.items;
            updateBadge();
            if (state.drawerOpen) renderDrawerBody();

            if (silent && wasInitialized && brandNewCount > 0) {
                const msg = brandNewCount === 1 && latestNewName
                    ? `📥 QR கோப்புப் பெட்டியில் புதிய கோப்பு வந்துள்ளது: ${latestNewName}`
                    : `📥 QR கோப்புப் பெட்டியில் ${brandNewCount} புதிய வாடிக்கையாளர் கோப்புகள் வந்துள்ளன!`;
                if (typeof window.showInAppToast === 'function') {
                    window.showInAppToast(msg);
                }
                if (window.esevaDesktopBridge && typeof window.esevaDesktopBridge.showNativeNotification === 'function') {
                    window.esevaDesktopBridge.showNativeNotification({
                        title: '📥 புதிய வாடிக்கையாளர் கோப்பு (QR Drop)',
                        body: brandNewCount === 1 && latestNewName
                            ? `${latestNewName} — பிரிண்ட் அல்லது டூலில் திறக்க கிளிக் செய்யவும்`
                            : `${brandNewCount} புதிய கோப்புகள் வந்துள்ளன — உடனே திறக்க கிளிக் செய்யவும்`,
                        tag: `qr_drop_${Date.now()}`
                    }).catch(() => {});
                }
            }
        } catch (_) {}
    }

    async function fetchItemAsFile(item) {
        const res = await fetch(`/api/qr-drop/file/${encodeURIComponent(item.id)}`);
        if (!res.ok) throw new Error('கோப்பு காலாவதியாகிவிட்டது அல்லது கிடைக்கவில்லை.');
        const blob = await res.blob();
        const mime = item.mimeType || blob.type || 'application/octet-stream';
        return new File([blob], item.fileName || 'document.jpg', { type: mime });
    }

    // =========================================================================
    // 1. PRINTABLE A5 SHOP COUNTER QR STAND (Camera + Google Lens + Short URL!)
    // =========================================================================
    window.printShopCounterQrPoster = async function () {
        const shop = await ensureShopRegistered();
        if (!shop || !shop.qrSvg) {
            if (typeof window.showInAppToast === 'function') window.showInAppToast('⚠️ முதலில் மையக் கணக்கில் உள்நுழையவும்.', 'error');
            return;
        }
        const html = `<!DOCTYPE html><html lang="ta"><head><meta charset="utf-8"><title>${escapeHtml(shop.shopName)} — QR Drop Stand</title><style>
            @page { size: A5 portrait; margin: 10mm; }
            html, body { margin: 0; padding: 0; font-family: 'Nirmala UI', 'Segoe UI', sans-serif; background: #fff; color: #0f172a; }
            .poster { border: 3px solid #18181b; border-radius: 18px; padding: 18px 16px; text-align: center; max-width: 128mm; margin: 0 auto; }
            .badge { display: inline-block; background: #059669; color: #fff; font-size: 11px; font-weight: 800; padding: 4px 12px; border-radius: 999px; letter-spacing: 0.4px; margin-bottom: 8px; }
            .shop { font-size: 20px; font-weight: 900; margin: 4px 0 4px; color: #0f172a; }
            .headline { font-size: 15px; font-weight: 800; color: #059669; margin: 0 0 12px; }
            .qr-box { display: inline-block; padding: 10px; border: 2px solid #e4e4e7; border-radius: 14px; background: #fff; margin-bottom: 10px; }
            .qr-box svg { width: 64mm; height: 64mm; display: block; }
            .tip-cam { background: #ecfdf5; border: 1.5px solid #a7f3d0; border-radius: 10px; padding: 8px 10px; font-size: 12px; font-weight: 800; color: #065f46; margin-bottom: 8px; line-height: 1.45; }
            .short-url { background: #18181b; color: #fff; border-radius: 10px; padding: 8px 12px; font-size: 15px; font-weight: 900; letter-spacing: 0.5px; margin-bottom: 8px; }
            .steps { font-size: 11px; font-weight: 700; color: #3f3f46; line-height: 1.55; margin-bottom: 6px; }
            .foot { font-size: 10px; color: #71717a; border-top: 1px solid #e4e4e7; padding-top: 6px; font-weight: 700; }
        </style></head><body>
            <div class="poster">
                <div class="badge">WhatsApp நம்பர் சேவ் செய்ய வேண்டாம்!</div>
                <div class="shop">🏪 ${escapeHtml(shop.shopName)}</div>
                <div class="headline">📱 கோப்பு / போட்டோ அனுப்ப இங்கே Scan செய்யவும்</div>
                <div class="qr-box">${shop.qrSvg}</div>
                <div class="tip-cam">📷 போன் கேமரா (Camera) அல்லது Google Lens-ல் Scan செய்யவும்<br><span style="font-size:10.5px; font-weight:700; color:#047857;">(GPay / PhonePe Scanner அல்ல — நேரடி Camera / Lens பயன்படுத்தவும்)</span></div>
                <div class="short-url">🌐 ${escapeHtml(shop.shortDisplayUrl)}</div>
                <div class="steps">1️⃣ Scan செய்யவும் (அல்லது மேலே உள்ள லிங்கை Chrome-ல் டைப் செய்யவும்)<br>2️⃣ ஆதார் / PDF / போட்டோ தேர்ந்தெடுத்து "அனுப்பு" அழுத்தவும்</div>
                <div class="foot">🔒 100% பாதுகாப்பு: 30 நிமிடத்தில் தானாக அழியும் • Powered by eSevaDraft</div>
            </div>
        </body></html>`;

        if (typeof window.sendHtmlToPrinter === 'function') {
            await window.sendHtmlToPrinter(html, `eSevaDraft_QR_Stand_${shop.shopCode}`, false);
        }
        try { localStorage.setItem('eseva_qr_poster_printed_v1', '1'); } catch (_) {}
        if (typeof window.trackEsevaUsage === 'function') window.trackEsevaUsage('QR_DROP_POSTER_PRINT', 'TOOL');
    };

    window.copyShopQrLink = async function () {
        if (!state.shop) await ensureShopLoaded();
        const url = state.shop?.uploadUrl || '';
        if (!url) return;
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(url);
            } else {
                const ta = document.createElement('textarea');
                ta.value = url;
                document.body.appendChild(ta);
                ta.select();
                document.execCommand('copy');
                ta.remove();
            }
            if (typeof window.showInAppToast === 'function') {
                window.showInAppToast('✅ கடை QR லிங்க் காப்பி ஆனது! எங்கு வேண்டுமானாலும் Paste செய்யலாம்.');
            }
            if (typeof window.trackEsevaUsage === 'function') window.trackEsevaUsage('QR_DROP_LINK_COPY', 'TOOL');
        } catch (_) {
            if (typeof window.showInAppToast === 'function') window.showInAppToast('⚠️ லிங்கை காப்பி செய்ய முடியவில்லை.', 'error');
        }
    };

    window.shareShopQrOnWhatsApp = async function () {
        if (!state.shop) await ensureShopLoaded();
        const shop = state.shop;
        if (!shop || !shop.uploadUrl) return;
        const msg = `🏪 ${shop.shopName}\n\nஉங்கள் ஆவணங்களை (போட்டோ / ஆதார் / PDF) நேரடியாக எங்கள் கடைக்கு அனுப்ப இந்த லிங்கை கிளிக் செய்யவும்:\n👉 ${shop.uploadUrl}\n\n🔒 30 நிமிடத்தில் தானாக அழியும் — 100% பாதுகாப்பு`;
        const waUrl = `https://wa.me/?text=${encodeURIComponent(msg)}`;
        try {
            if (window.esevaDesktopBridge && typeof window.esevaDesktopBridge.openExternal === 'function') {
                await window.esevaDesktopBridge.openExternal(waUrl);
            } else {
                window.open(waUrl, '_blank', 'noopener');
            }
            if (typeof window.trackEsevaUsage === 'function') window.trackEsevaUsage('QR_DROP_WHATSAPP_SHARE', 'TOOL');
        } catch (_) {
            window.open(waUrl, '_blank', 'noopener');
        }
    };

    // =========================================================================
    // 2. BRIDGE ACTIONS: 1) DIRECT PRINT, 2) SEND TO ANY OF 6 TOOLS, 3) SERVICES
    // =========================================================================
    window.qrDropQuickPrint = async function (itemId) {
        const item = state.items.find(i => i.id === itemId);
        if (!item) return;
        const url = `/api/qr-drop/file/${encodeURIComponent(item.id)}`;
        if (typeof window.printToolOutput === 'function') {
            await window.printToolOutput(url, item.fileName || 'document');
        }
        if (typeof window.trackEsevaUsage === 'function') window.trackEsevaUsage('QR_DROP_QUICK_PRINT', 'TOOL');
    };

    window.qrDropDeleteItem = async function (itemId) {
        try {
            await fetch(`/api/qr-drop/item/${encodeURIComponent(itemId)}`, { method: 'DELETE' });
            state.items = state.items.filter(i => i.id !== itemId);
            state.selectedIds.delete(itemId);
            updateBadge();
            renderDrawerBody();
        } catch (_) {}
    };

    window.qrDropToggleSelect = function (itemId, checked) {
        if (checked) state.selectedIds.add(itemId);
        else state.selectedIds.delete(itemId);
        renderDrawerBody();
    };

    window.qrDropSelectAllToggle = function () {
        if (state.selectedIds.size === state.items.length && state.items.length > 0) {
            state.selectedIds.clear();
        } else {
            state.items.forEach(i => state.selectedIds.add(i.id));
        }
        renderDrawerBody();
    };

    function getTargetItems(singleItemId) {
        if (singleItemId) {
            const found = state.items.find(i => i.id === singleItemId);
            return found ? [found] : [];
        }
        if (state.selectedIds.size > 0) {
            return state.items.filter(i => state.selectedIds.has(i.id));
        }
        return [];
    }

    window.qrDropSendToTool = async function (toolKey, singleItemId = null) {
        const targets = getTargetItems(singleItemId);
        if (!targets.length) return;

        try {
            if (typeof window.showInAppToast === 'function') window.showInAppToast('⏳ கோப்பு டூலில் ஏற்றப்படுகிறது...');
            const files = [];
            for (const t of targets) files.push(await fetchItemAsFile(t));

            closeQrDropDrawer();
            if (typeof window.openEsevaToolsPage === 'function') {
                window.openEsevaToolsPage(toolKey);
            }

            setTimeout(() => {
                if (toolKey === 'pdf-comp-split' && typeof window.handleTool1PdfSelected === 'function') {
                    window.handleTool1PdfSelected({ files: [files[0]] });
                } else if (toolKey === 'jpg-pdf' && typeof window.handleTool2JpgFilesSelected === 'function') {
                    window.handleTool2JpgFilesSelected({ files });
                } else if (toolKey === 'photo-crop' && typeof window.handleTool3PhotoSelected === 'function') {
                    window.handleTool3PhotoSelected({ files: [files[0]] });
                } else if (toolKey === 'digital-sign' && typeof window.handleTool4DocSignSelected === 'function') {
                    window.handleTool4DocSignSelected({ files: [files[0]] });
                } else if (toolKey === 'front-back-merge' && typeof window.handleTool5SideFile === 'function') {
                    if (files[0]) window.handleTool5SideFile('front', files[0]);
                    if (files[1]) window.handleTool5SideFile('back', files[1]);
                } else if (toolKey === 'pdf-merge-unlock') {
                    if (files.length >= 2 && typeof window.handleTool6MergeFiles === 'function') {
                        if (typeof window.switchTool6Mode === 'function') window.switchTool6Mode('merge');
                        window.handleTool6MergeFiles(files);
                    } else if (typeof window.handleTool6UnlockFile === 'function') {
                        if (typeof window.switchTool6Mode === 'function') window.switchTool6Mode('unlock');
                        window.handleTool6UnlockFile(files[0]);
                    }
                } else if (toolKey === 'sign-validator' && typeof window.handleTool7SignValidatorFile === 'function') {
                    window.handleTool7SignValidatorFile(files[0]);
                }
                if (typeof window.showInAppToast === 'function') window.showInAppToast(`✅ ${files.length} QR கோப்பு டூலில் ஏற்றப்பட்டது!`);
            }, 180);

            if (typeof window.trackEsevaUsage === 'function') window.trackEsevaUsage(`QR_DROP_TO_${toolKey.toUpperCase().replace(/-/g, '_')}`, 'TOOL');
        } catch (err) {
            if (typeof window.showInAppToast === 'function') window.showInAppToast('⚠️ ' + (err?.message || 'கோப்பு ஏற்ற முடியவில்லை'), 'error');
        }
    };

    window.hideQrServiceReadyBanner = function () {
        const b = document.getElementById('qrServiceQueueBanner');
        if (b) b.remove();
    };

    window.cancelQrServiceQueue = function () {
        window.__pendingQrServiceFiles = [];
        window.hideQrServiceReadyBanner();
    };

    window.qrDropSendToGovtService = async function (singleItemId = null) {
        const targets = getTargetItems(singleItemId);
        if (!targets.length) return;
        try {
            if (typeof window.showInAppToast === 'function') window.showInAppToast('⏳ கோப்புகள் அரசு சேவைக்குத் தயாராகின்றன...');
            const files = [];
            for (const t of targets) files.push(await fetchItemAsFile(t));
            window.__pendingQrServiceFiles = files;

            closeQrDropDrawer();
            if (typeof window.goToHomePage === 'function') window.goToHomePage();

            setTimeout(() => {
                window.hideQrServiceReadyBanner();
                const host = document.getElementById('expressHomeWorkspace') || document.getElementById('panel-citizen');
                if (!host) return;
                const names = files.map(f => f.name).slice(0, 3).join(', ') + (files.length > 3 ? ` +${files.length - 3}` : '');
                const banner = document.createElement('div');
                banner.id = 'qrServiceQueueBanner';
                banner.style.cssText = 'position:sticky; top:0; z-index:40; background:#ecfdf5; border-bottom:1.5px solid #6ee7b7; color:#065f46; padding:10px 16px; display:flex; align-items:center; justify-content:space-between; gap:10px; font-size:12.5px; font-weight:800;';
                banner.innerHTML = `
                    <span>📎 ${files.length} QR கோப்பு(கள்) தயார் (${escapeHtml(names)}) — கீழே எந்த அரசு சேவைக்கு இணைக்க வேண்டுமோ அதைத் தேர்ந்தெடுக்கவும்!</span>
                    <button type="button" onclick="cancelQrServiceQueue()" style="height:28px; padding:0 10px; border-radius:6px; border:1px solid #6ee7b7; background:#ffffff; color:#065f46; font-size:11px; font-weight:800; cursor:pointer;">✕ ரத்து</button>
                `;
                host.prepend(banner);
            }, 150);

            if (typeof window.trackEsevaUsage === 'function') window.trackEsevaUsage('QR_DROP_TO_SERVICE', 'SERVICE');
        } catch (err) {
            if (typeof window.showInAppToast === 'function') window.showInAppToast('⚠️ ' + (err?.message || 'கோப்பு ஏற்ற முடியவில்லை'), 'error');
        }
    };

    // =========================================================================
    // 3. SIDE DRAWER UI
    // =========================================================================
    function ensureDrawer() {
        let overlay = document.getElementById('qrDropDrawerOverlay');
        if (overlay) return overlay;
        overlay = document.createElement('div');
        overlay.id = 'qrDropDrawerOverlay';
        // Start cleanly BELOW the 58px desktop header so Electron's top-right — ▢ ✕ window buttons NEVER overlap the drawer Close button!
        overlay.style.cssText = 'position:fixed; top:58px; left:0; right:0; bottom:0; background:rgba(15,23,42,0.42); backdrop-filter:blur(2px); z-index:100040; display:none; justify-content:flex-end;';
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeQrDropDrawer(); });
        overlay.innerHTML = `
            <div style="width:100%; max-width:450px; height:100%; background:#ffffff; box-shadow:-12px 0 36px rgba(15,23,42,0.22); display:flex; flex-direction:column; border-top:1px solid #e4e4e7;">
                <div style="padding:12px 16px; border-bottom:1px solid #e4e4e7; display:flex; align-items:center; justify-content:space-between; gap:8px; background:#fafafa;">
                    <div>
                        <div style="font-size:15px; font-weight:900; color:#111827;">📥 QR கோப்புப் பெட்டி (QR Drop)</div>
                        <div style="font-size:11px; color:#71717a; font-weight:600;">வாடிக்கையாளர் போனிலிருந்து நேரடி கோப்பு &amp; Quick Print</div>
                    </div>
                    <div style="display:flex; gap:6px; align-items:center;">
                        <button type="button" onclick="refreshQrDropInboxNow()" title="புதுப்பி" style="width:32px;height:32px;border-radius:8px;border:1px solid #d4d4d8;background:#fff;color:#18181b;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;"><i class="fa-solid fa-rotate"></i></button>
                        <button type="button" id="btnCloseQrDropDrawer" onclick="closeQrDropDrawer()" title="மூடு (Close)" aria-label="மூடு" style="width:32px;height:32px;padding:0;border-radius:8px;border:1px solid #d4d4d8;background:#ffffff;color:#18181b;cursor:pointer;font-size:15px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;line-height:1;" onmouseover="this.style.background='#f4f4f5';this.style.borderColor='#a1a1aa';" onmouseout="this.style.background='#ffffff';this.style.borderColor='#d4d4d8';"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                </div>
                <div id="qrDropDrawerBody" style="flex:1; overflow-y:auto; padding:14px 16px; display:flex; flex-direction:column; gap:12px;"></div>
            </div>
        `;
        document.body.appendChild(overlay);
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && state.drawerOpen) closeQrDropDrawer();
        });
        return overlay;
    }

    function renderDrawerBody() {
        const body = document.getElementById('qrDropDrawerBody');
        if (!body) return;
        const shop = state.shop;
        const cleanSvg = (shop && shop.qrSvg)
            ? shop.qrSvg.replace('<svg ', '<svg style="width:128px;height:128px;display:block;" ')
            : '';
        const qrSection = shop ? `
            <div style="background:#fafafa; border:1px solid #e4e4e7; border-radius:12px; padding:12px; display:flex; gap:12px; align-items:center;">
                <div style="width:138px; height:138px; background:#fff; border:1.5px solid #d4d4d8; border-radius:10px; padding:5px; flex-shrink:0; display:flex; align-items:center; justify-content:center;" id="qrMiniSvgSlot">
                    ${cleanSvg || '<span style="font-size:11px;color:#71717a;">QR ஏற்றப்படுகிறது...</span>'}
                </div>
                <div style="min-width:0; flex:1;">
                    <div style="font-size:12.5px; font-weight:800; color:#111827;">🏪 ${escapeHtml(shop.shopName)}</div>
                    <div style="font-size:13px; font-weight:900; color:#059669; margin:3px 0 5px; word-break:break-all;">${escapeHtml(shop.shortDisplayUrl)}</div>
                    <div style="font-size:10.5px; color:#52525b; line-height:1.45; margin-bottom:9px;">போன் <b>Camera / Google Lens</b>-ல் Scan செய்து கஸ்டமர் கோப்பு அனுப்பலாம் (30 நிமிடத்தில் தானாக அழியும்).</div>
                    <div style="display:flex; gap:6px; align-items:center;">
                        <button type="button" id="btnPrintShopCounterQr" onclick="printShopCounterQrPoster()" title="A5 கடை QR போஸ்டர் பிரிண்ட்" style="flex:1; min-width:0; height:34px; padding:0 10px; border-radius:8px; border:none; background:#18181b; color:#fff; font-size:11.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:6px; white-space:nowrap;">
                            <i class="fa-solid fa-print"></i> A5 QR போஸ்டர்
                        </button>
                        <button type="button" id="btnCopyShopQrLink" onclick="copyShopQrLink()" title="கடை QR லிங்கை காப்பி செய்" aria-label="லிங்க் காப்பி" style="width:34px; height:34px; padding:0; border-radius:8px; border:1px solid #d4d4d8; background:#ffffff; color:#18181b; font-size:13px; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;" onmouseover="this.style.background='#f4f4f5';" onmouseout="this.style.background='#ffffff';">
                            <i class="fa-regular fa-copy"></i>
                        </button>
                        <button type="button" id="btnShareShopQrWhatsApp" onclick="shareShopQrOnWhatsApp()" title="WhatsApp-இல் கடை QR லிங்க் பகிர்" aria-label="WhatsApp பகிர்" style="width:34px; height:34px; padding:0; border-radius:8px; border:none; background:#16a34a; color:#ffffff; font-size:16px; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0; box-shadow:0 1px 4px rgba(22,163,74,0.28);" onmouseover="this.style.background='#15803d';" onmouseout="this.style.background='#16a34a';">
                            <i class="fa-brands fa-whatsapp"></i>
                        </button>
                    </div>
                </div>
            </div>
        ` : `<div style="background:#fafafa; border:1px solid #e4e4e7; border-radius:12px; padding:14px; text-align:center; font-size:12px; color:#52525b; font-weight:700;">⏳ உங்கள் கடை QR கோடு தயாராகிறது...</div>`;

        const selCount = state.selectedIds.size;
        const bulkBar = state.items.length > 0 ? `
            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; background:#f4f4f5; border-radius:10px; padding:8px 10px;">
                <button type="button" onclick="qrDropSelectAllToggle()" style="height:28px; padding:0 10px; border-radius:6px; border:1px solid #d4d4d8; background:#fff; color:#18181b; font-size:11px; font-weight:800; cursor:pointer;">
                    ${selCount === state.items.length ? '☑️ தேர்வு நீக்கு' : `☐ அனைத்தும் (${state.items.length})`}
                </button>
                ${selCount > 0 ? `
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        <button type="button" onclick="qrDropSendToTool('front-back-merge')" style="height:28px; padding:0 9px; border-radius:6px; border:none; background:#18181b; color:#fff; font-size:11px; font-weight:800; cursor:pointer;">🛠️ முன்+பின் (${selCount})</button>
                        <button type="button" onclick="qrDropSendToGovtService()" style="height:28px; padding:0 10px; border-radius:6px; border:none; background:#059669; color:#fff; font-size:11px; font-weight:800; cursor:pointer;">🏛️ அரசு சேவை (${selCount})</button>
                    </div>
                ` : '<span style="font-size:11px; color:#52525b; font-weight:600;">பல கோப்புகளைத் தேர்ந்தெடுத்து அனுப்பலாம்</span>'}
            </div>
        ` : '';

        const toolOptionsHtml = (id) => `
            <select title="டூலுக்கு அனுப்பு" onchange="if(this.value){ qrDropSendToTool(this.value, '${id}'); this.value=''; }" style="flex:1; min-width:0; height:32px; padding:0 8px; border-radius:8px; border:1px solid #d4d4d8; background:#ffffff; color:#18181b; font-size:11.5px; font-weight:700; cursor:pointer;">
                <option value="">🛠️ டூல்ஸ் ▾</option>
                <option value="pdf-comp-split">1. PDF சுருக்கி &amp; பிரிப்பான்</option>
                <option value="jpg-pdf">2. JPG ⇄ PDF</option>
                <option value="photo-crop">3. போட்டோ கிராப்</option>
                <option value="digital-sign">4. டிஜிட்டல் கையொப்பம்</option>
                <option value="front-back-merge">5. முன்+பின் மெர்ஜ்</option>
                <option value="pdf-merge-unlock">6. PDF இணை / Unlock</option>
                <option value="sign-validator">7. ✅ சைன் வேலிடேட்டர்</option>
            </select>
        `;

        const itemsHtml = state.items.length === 0 ? `
            <div style="text-align:center; padding:32px 14px; color:#71717a; background:#fafafa; border:1px dashed #d4d4d8; border-radius:12px;">
                <div style="font-size:28px; margin-bottom:6px;">📭</div>
                <div style="font-size:13px; font-weight:800; color:#18181b;">இன்னும் QR கோப்புகள் வரவில்லை</div>
                <div style="font-size:11.5px; margin-top:4px; line-height:1.5;">மேலே உள்ள QR குறியீட்டை உங்கள் போன் கேமராவில் Scan செய்து ஒரு போட்டோ அனுப்பிப் பாருங்கள் — 5 நொடியில் இங்கே வந்துவிடும்!</div>
            </div>
        ` : state.items.map(it => {
            const isPdf = String(it.mimeType || '').includes('pdf') || /\.pdf$/i.test(it.fileName || '');
            const checked = state.selectedIds.has(it.id) ? 'checked' : '';
            return `
                <div style="background:#ffffff; border:1px solid ${checked ? '#059669' : '#e4e4e7'}; border-radius:11px; padding:10px 12px; display:flex; flex-direction:column; gap:8px;">
                    <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:8px;">
                        <label style="display:flex; align-items:flex-start; gap:8px; min-width:0; cursor:pointer; flex:1;">
                            <input type="checkbox" ${checked} onchange="qrDropToggleSelect('${it.id}', this.checked)" style="margin-top:3px; accent-color:#059669;">
                            <div style="min-width:0;">
                                <div style="font-size:12.5px; font-weight:800; color:#111827; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${isPdf ? '📄' : '🖼️'} ${escapeHtml(it.fileName)}</div>
                                <div style="font-size:11px; color:#52525b; font-weight:600; margin-top:2px;">👤 ${escapeHtml(it.customerName || 'வாடிக்கையாளர்')} • ${it.sizeKb} KB • ⏱️ ${formatMinsLeft(it.expiresAtMs)}</div>
                            </div>
                        </label>
                        <button type="button" onclick="qrDropDeleteItem('${it.id}')" title="நீக்கு" style="width:26px;height:26px;border-radius:6px;border:1px solid #fecaca;background:#fff;color:#dc2626;cursor:pointer;flex-shrink:0;"><i class="fa-solid fa-trash-can" style="font-size:11px;"></i></button>
                    </div>
                    <div style="display:flex; gap:6px; flex-wrap:nowrap; align-items:center;">
                        <button type="button" onclick="qrDropQuickPrint('${it.id}')" title="நேரடியாக பிரிண்ட் எடு (Quick Print)" aria-label="பிரிண்ட்" style="width:32px; height:32px; padding:0; border-radius:8px; border:none; background:#18181b; color:#ffffff; font-size:13px; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;" onmouseover="this.style.background='#3f3f46';" onmouseout="this.style.background='#18181b';">
                            <i class="fa-solid fa-print"></i>
                        </button>
                        ${toolOptionsHtml(it.id)}
                        <button type="button" onclick="qrDropSendToGovtService('${it.id}')" title="அரசு சேவைக்கு அனுப்பு (Govt Service)" aria-label="அரசு சேவை" style="width:32px; height:32px; padding:0; border-radius:8px; border:none; background:#059669; color:#ffffff; font-size:13px; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0; box-shadow:0 1px 4px rgba(5,150,105,0.25);" onmouseover="this.style.background='#047857';" onmouseout="this.style.background='#059669';">
                            <i class="fa-solid fa-landmark"></i>
                        </button>
                    </div>
                </div>
            `;
        }).join('');

        body.innerHTML = qrSection + bulkBar + itemsHtml;
    }

    window.openQrDropDrawer = async function () {
        if (!localStorage.getItem('eseva_operator_uid') && typeof window.openAuthScreenWithContext === 'function') {
            window.openAuthScreenWithContext(
                '📲 உங்கள் கடைக்கான நிரந்தர QR கோடு பெற Google-இல் 1-கிளிக் உள்நுழைக!',
                () => window.openQrDropDrawer()
            );
            return;
        }
        const overlay = ensureDrawer();
        state.drawerOpen = true;
        overlay.style.display = 'flex';
        renderDrawerBody();
        await ensureShopRegistered(true);
        renderDrawerBody();
        await pollQrInbox(false);
    };

    window.closeQrDropDrawer = function () {
        state.drawerOpen = false;
        const overlay = document.getElementById('qrDropDrawerOverlay');
        if (overlay) overlay.style.display = 'none';
    };

    window.refreshQrDropInboxNow = async function () {
        await pollQrInbox(false);
    };

    function bootstrapQrDrop() {
        setTimeout(() => {
            if (localStorage.getItem('eseva_operator_uid')) pollQrInbox(true);
        }, 5500);
        if (state.pollTimer) clearInterval(state.pollTimer);
        state.pollTimer = setInterval(() => {
            if (document.hidden || !localStorage.getItem('eseva_operator_uid')) return;
            pollQrInbox(true);
        }, 12000);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootstrapQrDrop);
    } else {
        bootstrapQrDrop();
    }
})(window);
