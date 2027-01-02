/**
 * public/js/modules/eseva_print_and_usage.js
 *
 * Universal Desktop Direct Print, Clipboard WhatsApp Copy, Passport Photo Print Sheet,
 * Exact ATM/ID Card A4 Print (85.6mm x 54mm), Global Ctrl+V Paste across Tools 2/3/4,
 * and Zero-PII Tool/Service Usage Counter.
 */
(function (window) {
    'use strict';

    // =========================================================================
    // 1. ZERO-PII USAGE COUNTER (No customer data, 0ms UI overhead)
    // =========================================================================
    function getOrCreateGuestPcId() {
        try {
            let gid = localStorage.getItem('eseva_guest_pc_id') || '';
            if (!gid) {
                gid = 'guest_pc_' + Math.random().toString(36).slice(2, 8);
                localStorage.setItem('eseva_guest_pc_id', gid);
            }
            return gid;
        } catch (_) {
            return 'guest_pc_local';
        }
    }

    function getOperatorMetaSafe() {
        const realUid = localStorage.getItem('eseva_operator_uid') || '';
        const uid = realUid || getOrCreateGuestPcId();
        const name = realUid
            ? (localStorage.getItem('eseva_operator_name') || localStorage.getItem('eseva_user_name') || '')
            : (`Guest PC (${uid.replace('guest_pc_', '#')})`);
        const verEl = document.querySelector('.app-version-num');
        const appVersion = verEl && verEl.textContent ? verEl.textContent.replace(/^v/i, '').trim() : '1.1.78';
        return { uid, name, appVersion, isGuest: !realUid };
    }

    function trackEsevaUsage(action, category = 'TOOL', meta = {}) {
        try {
            const cleanAction = String(action || '').trim().toUpperCase().slice(0, 60);
            if (!cleanAction) return;
            const op = getOperatorMetaSafe();
            fetch('/api/telemetry/usage', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-operator-uid': op.uid,
                    'x-operator-name': op.name
                },
                body: JSON.stringify({
                    category: String(category || 'TOOL').toUpperCase(),
                    action: cleanAction,
                    operatorUid: op.uid,
                    operatorName: op.name,
                    appVersion: op.appVersion,
                    meta: meta && typeof meta === 'object' ? meta : {}
                })
            }).catch(() => {});

            // Smart 5-Use Free Trial -> Gentle 1-Click Google Sign-In Nudge (Canva/Adobe model):
            // First 5 real tool uses have ZERO login friction so operators fall in love with the app;
            // on the 5th+ use (at most once per day), warmly invite 1-Click Google Login!
            const isRealCompletedJob = String(category || 'TOOL').toUpperCase() === 'TOOL'
                && !cleanAction.startsWith('TOOL_CLIPBOARD')
                && !cleanAction.startsWith('TOOL_DIRECT_PRINT')
                && !cleanAction.startsWith('HAPPY_MOMENT_')
                && !cleanAction.startsWith('QR_DROP_LINK_')
                && !cleanAction.startsWith('QR_DROP_WHATSAPP_');

            if (op.isGuest && isRealCompletedJob) {
                try {
                    const count = (parseInt(localStorage.getItem('eseva_guest_tool_uses') || '0', 10) || 0) + 1;
                    localStorage.setItem('eseva_guest_tool_uses', String(count));
                    const todayKey = new Date().toISOString().slice(0, 10);
                    const lastNudgeDay = localStorage.getItem('eseva_guest_nudge_day') || '';
                    if (count >= 5 && lastNudgeDay !== todayKey && typeof window.openAuthScreenWithContext === 'function') {
                        localStorage.setItem('eseva_guest_nudge_day', todayKey);
                        setTimeout(() => {
                            if (!localStorage.getItem('eseva_operator_uid')) {
                                window.openAuthScreenWithContext('🎉 eSevaDraft உங்களுக்குப் பிடிச்சிருக்கா? 7 டூல்ஸும், QR கோப்புப் பெட்டியும் 100% இலவசமாகத் தொடர்ந்து பயன்படுத்த Google-இல் 1-கிளிக் உள்நுழைக!');
                            }
                        }, 1600);
                    }
                } catch (_) {}
            }

            // Happy-Moment 5-Star Review + 1-Click WhatsApp Share Card:
            // Triggers non-intrusively after 5 real completed jobs (logged-in) or 7 jobs (guest)
            // so we collect real operator reviews & spark organic ₹0 word-of-mouth sharing!
            if (isRealCompletedJob) {
                try {
                    localStorage.setItem('eseva_last_tool_active_day_v1', new Date().toISOString().slice(0, 10));
                    const totalJobs = (parseInt(localStorage.getItem('eseva_total_tool_jobs_v1') || '0', 10) || 0) + 1;
                    localStorage.setItem('eseva_total_tool_jobs_v1', String(totalJobs));
                    const targetJobs = op.isGuest ? 7 : 5;
                    if (totalJobs >= targetJobs && shouldShowHappyMomentCard()) {
                        setTimeout(() => {
                            try { showHappyMomentCard(totalJobs); } catch (_) {}
                        }, 1800);
                    }
                } catch (_) {}
            }
        } catch (_) {}
    }
    window.trackEsevaUsage = trackEsevaUsage;

    function toastMsg(msg, type) {
        if (typeof window.showInAppToast === 'function') {
            window.showInAppToast(msg, type);
        }
    }

    window.scrollToToolResult = function (elOrId) {
        try {
            const target = typeof elOrId === 'string' ? document.getElementById(elOrId) : elOrId;
            if (!target) return;
            setTimeout(() => {
                try {
                    target.scrollIntoView({ behavior: 'smooth', block: 'end' });
                } catch (_) {}
            }, 90);
        } catch (_) {}
    };

    async function urlToBase64(urlOrData) {
        if (!urlOrData) return null;
        if (String(urlOrData).startsWith('data:')) return String(urlOrData);
        const resp = await fetch(urlOrData);
        if (!resp.ok) throw new Error('கோப்பைப் படிக்க முடியவில்லை');
        const blob = await resp.blob();
        return await new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onloadend = () => resolve(r.result);
            r.onerror = reject;
            r.readAsDataURL(blob);
        });
    }

    async function urlToArrayBuffer(urlOrData) {
        const resp = await fetch(urlOrData);
        if (!resp.ok) throw new Error('PDF கோப்பைப் படிக்க முடியவில்லை');
        return await resp.arrayBuffer();
    }

    async function ensurePdfJsLoaded() {
        if (window.pdfjsLib) {
            if (window.pdfjsLib.GlobalWorkerOptions) {
                window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.js';
            }
            return window.pdfjsLib;
        }
        await new Promise((resolve, reject) => {
            const sc = document.createElement('script');
            sc.src = '/vendor/pdf.min.js';
            sc.onload = resolve;
            sc.onerror = () => reject(new Error('PDF.js ஏற்ற முடியவில்லை'));
            document.head.appendChild(sc);
        });
        if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.js';
        }
        return window.pdfjsLib;
    }

    function openBrowserPrintHtml(html) {
        const iframe = document.createElement('iframe');
        iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
        document.body.appendChild(iframe);
        const doc = iframe.contentWindow.document;
        doc.open();
        doc.write(html);
        doc.close();
        setTimeout(() => {
            try {
                iframe.contentWindow.focus();
                iframe.contentWindow.print();
            } catch (_) {}
            setTimeout(() => { try { iframe.remove(); } catch (_) {} }, 2500);
        }, 400);
    }

    async function sendHtmlToPrinter(html, title = 'eSevaDraft Print', landscape = false) {
        if (window.esevaDesktopBridge && typeof window.esevaDesktopBridge.printDocumentDirect === 'function') {
            const res = await window.esevaDesktopBridge.printDocumentDirect({ html, title, landscape });
            if (res && !res.success && !res.cancelled) {
                throw new Error(res.error || 'பிரிண்ட் செய்ய முடியவில்லை');
            }
            return res;
        }
        openBrowserPrintHtml(html);
        return { success: true, mode: 'browser-print' };
    }
    window.sendHtmlToPrinter = sendHtmlToPrinter;

    // =========================================================================
    // 2. UNIVERSAL 1-CLICK DIRECT PRINT (Images & PDFs — Native Windows Dialog)
    // =========================================================================
    window.printToolOutput = async function (urlOrDataUrl, filename = 'document', options = {}) {
        if (!urlOrDataUrl) {
            toastMsg('⚠️ பிரிண்ட் செய்ய கோப்பு இல்லை.', 'error');
            return;
        }
        try {
            toastMsg('🖨️ பிரிண்டர் முன்னோட்டம் தயாராகிறது...');
            const lowerName = String(filename || '').toLowerCase();
            const strUrl = String(urlOrDataUrl);
            const isPdf = lowerName.endsWith('.pdf') || strUrl.startsWith('data:application/pdf') || /\.pdf(\?|$)/i.test(strUrl);

            if (isPdf) {
                const ab = await urlToArrayBuffer(strUrl);
                const pdfjs = await ensurePdfJsLoaded();
                const pdfDoc = await pdfjs.getDocument({ data: new Uint8Array(ab.slice(0)) }).promise;
                const totalPages = pdfDoc.numPages || 1;

                if (totalPages > 20 && window.esevaDesktopBridge && typeof window.esevaDesktopBridge.printDocumentDirect === 'function') {
                    const b64 = await urlToBase64(strUrl);
                    await window.esevaDesktopBridge.printDocumentDirect({ pdfBase64: b64, title: filename });
                    trackEsevaUsage('TOOL_DIRECT_PRINT', 'TOOL', { type: 'pdf_large', pages: totalPages });
                    return;
                }

                const pageImgs = [];
                for (let p = 1; p <= totalPages; p++) {
                    const page = await pdfDoc.getPage(p);
                    const vp = page.getViewport({ scale: 2.0 });
                    const canvas = document.createElement('canvas');
                    canvas.width = vp.width;
                    canvas.height = vp.height;
                    await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
                    pageImgs.push(canvas.toDataURL('image/jpeg', 0.94));
                }

                const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${filename}</title><style>
                    @page { margin: 6mm; }
                    html, body { margin: 0; padding: 0; background: #fff; }
                    .pg { width: 100%; height: 100vh; display: flex; align-items: center; justify-content: center; page-break-after: always; break-after: page; }
                    .pg:last-child { page-break-after: auto; break-after: auto; }
                    .pg img { max-width: 100%; max-height: 100%; object-fit: contain; display: block; }
                </style></head><body>${pageImgs.map(src => `<div class="pg"><img src="${src}"></div>`).join('')}</body></html>`;

                await sendHtmlToPrinter(html, filename, Boolean(options.landscape));
                trackEsevaUsage('TOOL_DIRECT_PRINT', 'TOOL', { type: 'pdf', pages: totalPages });
                return;
            }

            // Image print (JPG / PNG / WebP)
            const imgDataUrl = await urlToBase64(strUrl);
            const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${filename}</title><style>
                @page { margin: 6mm; }
                html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #fff; display: flex; align-items: center; justify-content: center; }
                img { max-width: 100%; max-height: 100vh; object-fit: contain; display: block; }
            </style></head><body><img src="${imgDataUrl}"></body></html>`;
            await sendHtmlToPrinter(html, filename, Boolean(options.landscape));
            trackEsevaUsage('TOOL_DIRECT_PRINT', 'TOOL', { type: 'image' });
        } catch (err) {
            console.error('Direct print error:', err);
            if (typeof window.reportSilentAppError === 'function') {
                window.reportSilentAppError('TOOL_DIRECT_PRINT', 'TOOL_ERROR', err?.message || String(err), 'PRINT');
            }
            toastMsg('⚠️ பிரிண்ட் பிழை: ' + (err?.message || 'பிரிண்டர் இணைப்பைச் சரிபார்க்கவும்'), 'error');
        }
    };

    // =========================================================================
    // 3. UNIVERSAL 1-CLICK WHATSAPP CLIPBOARD COPY (Ctrl+V in WhatsApp!)
    // =========================================================================
    window.copyToolOutputToClipboard = async function (urlOrDataUrl, filename = 'document.jpg') {
        if (!urlOrDataUrl) {
            toastMsg('⚠️ நகலெடுக்க கோப்பு இல்லை.', 'error');
            return;
        }
        try {
            const base64Data = await urlToBase64(urlOrDataUrl);
            if (window.esevaDesktopBridge && typeof window.esevaDesktopBridge.copyFileToClipboard === 'function') {
                const res = await window.esevaDesktopBridge.copyFileToClipboard({ base64Data, filename });
                if (res && res.success) {
                    toastMsg('✅ நகலெடுக்கப்பட்டது! WhatsApp-ல் Ctrl+V அழுத்தி அனுப்பலாம்.');
                    trackEsevaUsage('TOOL_CLIPBOARD_COPY', 'TOOL', { ext: filename.split('.').pop() || '' });
                    return;
                }
            }
            // Browser fallback for images
            if (navigator.clipboard && window.ClipboardItem && base64Data.startsWith('data:image/')) {
                const resp = await fetch(base64Data);
                const blob = await resp.blob();
                const pngBlob = blob.type === 'image/png' ? blob : await new Promise((resolve) => {
                    const img = new Image();
                    img.onload = () => {
                        const c = document.createElement('canvas');
                        c.width = img.width;
                        c.height = img.height;
                        c.getContext('2d').drawImage(img, 0, 0);
                        c.toBlob(b => resolve(b), 'image/png');
                    };
                    img.src = base64Data;
                });
                await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
                toastMsg('✅ படம் நகலெடுக்கப்பட்டது! WhatsApp-ல் Ctrl+V அழுத்தவும்.');
                trackEsevaUsage('TOOL_CLIPBOARD_COPY', 'TOOL', { ext: 'img' });
                return;
            }
            toastMsg('ℹ️ டெஸ்க்டாப் ஆப்பில் 1-Click Copy முழுமையாக இயங்கும்.');
        } catch (err) {
            toastMsg('⚠️ Copy பிழை: ' + (err?.message || err), 'error');
        }
    };

    // =========================================================================
    // 4. PASSPORT PHOTO PRINT SHEET MODAL (4x6: 6/8 photos • A4: 12/24 photos)
    // =========================================================================
    const PASSPORT_PRESETS = {
        '4x6_8': { label: '4×6 ஷீட் (8 போட்டோ)', pageWmm: 152.4, pageHmm: 101.6, cols: 4, rows: 2, landscape: true },
        '4x6_6': { label: '4×6 ஷீட் (6 போட்டோ)', pageWmm: 152.4, pageHmm: 101.6, cols: 3, rows: 2, landscape: true },
        'a4_12': { label: 'A4 ஷீட் (12 போட்டோ)', pageWmm: 210, pageHmm: 297, cols: 4, rows: 3, landscape: false },
        'a4_24': { label: 'A4 ஷீட் (24 போட்டோ)', pageWmm: 210, pageHmm: 297, cols: 4, rows: 6, landscape: false }
    };

    let _passportSheetState = { imgUrl: '', presetKey: '4x6_8', sheetDataUrl: '' };

    async function renderPassportSheetCanvas() {
        const preset = PASSPORT_PRESETS[_passportSheetState.presetKey] || PASSPORT_PRESETS['4x6_8'];
        const pxPerMm = 11.811; // Crisp 300 DPI!
        const cw = Math.round(preset.pageWmm * pxPerMm);
        const ch = Math.round(preset.pageHmm * pxPerMm);
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, cw, ch);

        const img = await new Promise((resolve, reject) => {
            const im = new Image();
            im.crossOrigin = 'anonymous';
            im.onload = () => resolve(im);
            im.onerror = () => reject(new Error('பாஸ்போர்ட் போட்டோவை ஏற்ற முடியவில்லை'));
            im.src = _passportSheetState.imgUrl;
        });

        const photoW = Math.round(35 * pxPerMm); // Standard Indian Passport 35mm x 45mm
        const photoH = Math.round(45 * pxPerMm);
        const gap = Math.round(2.5 * pxPerMm);
        const totalGridW = preset.cols * photoW + (preset.cols - 1) * gap;
        const totalGridH = preset.rows * photoH + (preset.rows - 1) * gap;
        const startX = Math.max(Math.round(3 * pxPerMm), Math.round((cw - totalGridW) / 2));
        const startY = Math.max(Math.round(4 * pxPerMm), Math.round((ch - totalGridH) / 2));

        // Center-cover fit photo into exact 35x45 box
        const srcRatio = img.width / img.height;
        const dstRatio = photoW / photoH;
        let sx = 0, sy = 0, sw = img.width, sh = img.height;
        if (srcRatio > dstRatio) {
            sw = img.height * dstRatio;
            sx = (img.width - sw) / 2;
        } else {
            sh = img.width / dstRatio;
            sy = (img.height - sh) / 2;
        }

        for (let r = 0; r < preset.rows; r++) {
            for (let c = 0; c < preset.cols; c++) {
                const x = startX + c * (photoW + gap);
                const y = startY + r * (photoH + gap);
                if (x + photoW > cw || y + photoH > ch) continue;
                ctx.drawImage(img, sx, sy, sw, sh, x, y, photoW, photoH);
                // Crisp cutting guide border
                ctx.strokeStyle = '#cbd5e1';
                ctx.lineWidth = 2;
                ctx.strokeRect(x, y, photoW, photoH);
            }
        }

        _passportSheetState.sheetDataUrl = canvas.toDataURL('image/jpeg', 0.96);
        const prevImg = document.getElementById('passportSheetPreviewImg');
        if (prevImg) prevImg.src = _passportSheetState.sheetDataUrl;
    }

    window.selectPassportSheetPreset = async function (presetKey) {
        _passportSheetState.presetKey = presetKey;
        document.querySelectorAll('.passport-sheet-preset-btn').forEach(b => {
            const active = b.dataset.preset === presetKey;
            b.style.background = active ? '#18181b' : '#ffffff';
            b.style.color = active ? '#ffffff' : '#3f3f46';
            b.style.borderColor = active ? '#18181b' : '#e4e4e7';
        });
        await renderPassportSheetCanvas();
    };

    window.printCurrentPassportSheet = async function () {
        if (!_passportSheetState.sheetDataUrl) await renderPassportSheetCanvas();
        const preset = PASSPORT_PRESETS[_passportSheetState.presetKey] || PASSPORT_PRESETS['4x6_8'];
        const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Passport Photo Sheet</title><style>
            @page { size: ${preset.pageWmm}mm ${preset.pageHmm}mm; margin: 0; }
            html, body { margin: 0; padding: 0; width: 100%; height: 100%; background: #fff; display: flex; align-items: center; justify-content: center; }
            img { width: 100%; height: 100%; object-fit: contain; display: block; }
        </style></head><body><img src="${_passportSheetState.sheetDataUrl}"></body></html>`;
        await sendHtmlToPrinter(html, `Passport_Sheet_${_passportSheetState.presetKey}`, preset.landscape);
        trackEsevaUsage('TOOL3_PASSPORT_SHEET_PRINT', 'TOOL', { preset: _passportSheetState.presetKey });
    };

    window.downloadCurrentPassportSheet = function () {
        if (!_passportSheetState.sheetDataUrl) return;
        const fname = `Passport_Sheet_${_passportSheetState.presetKey}_${Date.now()}.jpg`;
        if (typeof window.triggerDownloadUrl === 'function') {
            window.triggerDownloadUrl(_passportSheetState.sheetDataUrl, fname);
        }
        trackEsevaUsage('TOOL3_PASSPORT_SHEET_DOWNLOAD', 'TOOL', { preset: _passportSheetState.presetKey });
    };

    window.copyCurrentPassportSheet = function () {
        if (!_passportSheetState.sheetDataUrl) return;
        window.copyToolOutputToClipboard(_passportSheetState.sheetDataUrl, `Passport_Sheet_${_passportSheetState.presetKey}.jpg`);
    };

    window.openPassportSheetModal = async function (photoUrl) {
        if (!photoUrl) {
            toastMsg('⚠️ முதலில் போட்டோவை கிராப் செய்யவும்.', 'error');
            return;
        }
        _passportSheetState.imgUrl = photoUrl;
        _passportSheetState.presetKey = '4x6_8';

        let modal = document.getElementById('passportSheetModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'passportSheetModal';
            modal.style.cssText = 'position:fixed; inset:0; background:rgba(15,23,42,0.58); backdrop-filter:blur(4px); z-index:10065; display:none; align-items:center; justify-content:center; padding:16px;';
            modal.addEventListener('click', (e) => { if (e.target === modal) modal.style.display = 'none'; });
            document.body.appendChild(modal);
        }

        modal.innerHTML = `
            <div style="width:100%; max-width:620px; background:#ffffff; border-radius:16px; border:1px solid #e4e4e7; box-shadow:0 24px 60px rgba(15,23,42,0.32); overflow:hidden;">
                <div style="padding:14px 18px; border-bottom:1px solid #f4f4f5; display:flex; align-items:center; justify-content:space-between;">
                    <div style="font-size:14.5px; font-weight:800; color:#111827;">📸 பாஸ்போர்ட் போட்டோ பிரிண்ட் ஷீட் (35×45mm • 300 DPI)</div>
                    <button type="button" onclick="document.getElementById('passportSheetModal').style.display='none'" style="width:30px;height:30px;border-radius:8px;border:1px solid #e4e4e7;background:#fff;color:#52525b;cursor:pointer;font-weight:800;">✕</button>
                </div>
                <div style="padding:16px 18px; display:flex; flex-direction:column; gap:12px;">
                    <div style="display:flex; gap:6px; flex-wrap:wrap;">
                        ${Object.entries(PASSPORT_PRESETS).map(([k, v]) => `
                            <button type="button" class="passport-sheet-preset-btn" data-preset="${k}" onclick="selectPassportSheetPreset('${k}')" style="flex:1; min-width:120px; height:34px; padding:0 10px; border-radius:8px; border:1px solid ${k === '4x6_8' ? '#18181b' : '#e4e4e7'}; background:${k === '4x6_8' ? '#18181b' : '#ffffff'}; color:${k === '4x6_8' ? '#ffffff' : '#3f3f46'}; font-size:11.5px; font-weight:800; cursor:pointer;">${v.label}</button>
                        `).join('')}
                    </div>
                    <div style="background:#f4f4f5; border:1px solid #e4e4e7; border-radius:10px; padding:12px; display:flex; align-items:center; justify-content:center; min-height:220px;">
                        <img id="passportSheetPreviewImg" alt="Passport Sheet Preview" style="max-width:100%; max-height:300px; border-radius:4px; box-shadow:0 4px 14px rgba(15,23,42,0.16); background:#ffffff;">
                    </div>
                    <div style="display:flex; gap:8px; flex-wrap:wrap;">
                        <button type="button" onclick="printCurrentPassportSheet()" style="flex:1.2; min-width:160px; height:40px; border-radius:9px; border:none; background:#059669; color:#ffffff; font-size:13px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:7px; box-shadow:0 2px 8px rgba(5,150,105,0.25);">
                            <i class="fa-solid fa-print"></i> 🖨️ நேரடி பிரிண்ட் (Print)
                        </button>
                        <button type="button" onclick="downloadCurrentPassportSheet()" style="flex:1; min-width:140px; height:40px; border-radius:9px; border:none; background:#18181b; color:#ffffff; font-size:12.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:7px;">
                            <i class="fa-solid fa-download"></i> 📥 ஷீட் பதிவிறக்கு
                        </button>
                        <button type="button" onclick="copyCurrentPassportSheet()" style="height:40px; padding:0 14px; border-radius:9px; border:1px solid #d4d4d8; background:#ffffff; color:#18181b; font-size:12.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:6px;">
                            <i class="fa-regular fa-copy"></i> Copy
                        </button>
                    </div>
                </div>
            </div>
        `;
        modal.style.display = 'flex';
        await renderPassportSheetCanvas();
    };

    // =========================================================================
    // 5. TOOL 5 EXACT PVC / ATM ID CARD A4 PRINT STUDIO (1 TO 5 CARDS ON 1 A4!)
    // =========================================================================
    let pvcCardQueue = []; // [{ front, back }] — max 5 Front+Back pairs fit cleanly on 1 A4 sheet!

    function buildPvcA4PrintHtml(cards) {
        const rowsHtml = cards.map(c => `
            <div class="row">
                ${c.front ? `<div class="card"><img src="${c.front}"></div>` : ''}
                ${c.back ? `<div class="card"><img src="${c.back}"></div>` : ''}
            </div>
        `).join('');
        return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>PVC / ID Card A4 Print (85.6x54mm)</title><style>
            @page { size: A4 portrait; margin: 7mm 10mm; }
            html, body { margin: 0; padding: 0; background: #fff; font-family: 'Segoe UI', sans-serif; }
            .sheet { display: flex; flex-direction: column; gap: 3.2mm; align-items: center; }
            .row { display: flex; gap: 6mm; justify-content: center; align-items: center; }
            .card { width: 85.6mm; height: 54mm; border: 0.3mm dashed #64748b; border-radius: 2.2mm; overflow: hidden; display: flex; align-items: center; justify-content: center; background: #fff; box-sizing: border-box; }
            .card img { width: 100%; height: 100%; object-fit: fill; display: block; }
        </style></head><body>
            <div class="sheet">${rowsHtml}</div>
        </body></html>`;
    }

    function renderPvcSheetModalBody(currentPair) {
        const body = document.getElementById('pvcSheetModalBody');
        if (!body) return;
        const previewCards = [...pvcCardQueue, currentPair].slice(0, 5);
        const total = previewCards.length;
        const canQueueMore = total < 5;

        body.innerHTML = `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                <span style="font-size:12px; font-weight:800; color:#065f46; background:#ecfdf5; border:1px solid #a7f3d0; padding:4px 10px; border-radius:999px;">
                    📄 A4 தாளில் கார்டுகள்: ${total} / 5 (85.6mm × 54mm Exact ATM சைஸ்)
                </span>
                ${pvcCardQueue.length > 0 ? `<button type="button" onclick="clearPvcCardQueue()" style="height:28px; padding:0 10px; border-radius:7px; border:1px solid #fecaca; background:#fef2f2; color:#b91c1c; font-size:11.5px; font-weight:800; cursor:pointer;">🗑️ பழைய ${pvcCardQueue.length} கார்டு அழி</button>` : ''}
            </div>
            <div style="background:#f4f4f5; border:1px solid #e4e4e7; border-radius:10px; padding:12px; max-height:310px; overflow-y:auto; display:flex; flex-direction:column; gap:8px; align-items:center;">
                ${previewCards.map((c, idx) => `
                    <div style="background:#ffffff; border:1px solid #cbd5e1; border-radius:8px; padding:7px 10px; width:100%; max-width:440px;">
                        <div style="font-size:10.5px; font-weight:800; color:#64748b; margin-bottom:5px;">கார்டு #${idx + 1} ${idx === total - 1 ? '(தற்போதைய கார்டு)' : '(Sheet-இல் சேமிக்கப்பட்டது)'}</div>
                        <div style="display:flex; gap:8px; justify-content:center;">
                            ${c.front ? `<img src="${c.front}" style="width:48%; aspect-ratio:85.6/54; object-fit:fill; border:1px dashed #94a3b8; border-radius:4px;">` : ''}
                            ${c.back ? `<img src="${c.back}" style="width:48%; aspect-ratio:85.6/54; object-fit:fill; border:1px dashed #94a3b8; border-radius:4px;">` : ''}
                        </div>
                    </div>
                `).join('')}
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button type="button" onclick="executePvcSheetPrintNow()" style="flex:1.3; min-width:175px; height:40px; border-radius:9px; border:none; background:#059669; color:#ffffff; font-size:13px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:7px; box-shadow:0 2px 8px rgba(5,150,105,0.25);">
                    <i class="fa-solid fa-print"></i> 🖨️ இப்போதே A4 பிரிண்ட் (${total} கார்டு)
                </button>
                ${canQueueMore ? `
                <button type="button" onclick="queueCurrentPvcCardForMore()" style="flex:1; min-width:165px; height:40px; border-radius:9px; border:1.5px solid #18181b; background:#ffffff; color:#18181b; font-size:12px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:6px;">
                    ➕ Sheet-இல் சேர்த்து இன்னொரு கார்டு (${total}/5)
                </button>` : ''}
            </div>
        `;
    }

    let pendingPvcPair = null;

    window.executePvcSheetPrintNow = async function () {
        const cards = [...pvcCardQueue, ...(pendingPvcPair ? [pendingPvcPair] : [])].slice(0, 5);
        if (!cards.length) return;
        const modal = document.getElementById('pvcSheetModal');
        if (modal) modal.style.display = 'none';
        await sendHtmlToPrinter(buildPvcA4PrintHtml(cards), `eSevaDraft_PVC_A4_${cards.length}Cards`, false);
        trackEsevaUsage('TOOL5_ID_CARD_A4_PRINT', 'TOOL', { cardCount: cards.length });
        pvcCardQueue = [];
        pendingPvcPair = null;
    };

    window.queueCurrentPvcCardForMore = function () {
        if (pendingPvcPair && pvcCardQueue.length < 4) {
            pvcCardQueue.push(pendingPvcPair);
            pendingPvcPair = null;
        }
        const modal = document.getElementById('pvcSheetModal');
        if (modal) modal.style.display = 'none';
        if (typeof window.clearTool5Merge === 'function') window.clearTool5Merge();
        toastMsg(`✅ Sheet-இல் ${pvcCardQueue.length} கார்டு சேமிக்கப்பட்டது! அடுத்த கஸ்டமர் PDF / படத்தைப் போடுங்கள் (மொத்தம் 5 வரை).`);
    };

    window.clearPvcCardQueue = function () {
        pvcCardQueue = [];
        if (pendingPvcPair) renderPvcSheetModalBody(pendingPvcPair);
        toastMsg('🗑️ பழைய Sheet கார்டுகள் அழிக்கப்பட்டன.');
    };

    window.printIdCardExactA4 = async function (frontDataUrl, backDataUrl) {
        if (!frontDataUrl && !backDataUrl) {
            toastMsg('⚠️ முதலில் முன் / பின் படத்தை அப்லோட் செய்யவும்.', 'error');
            return;
        }
        pendingPvcPair = { front: frontDataUrl, back: backDataUrl };
        let modal = document.getElementById('pvcSheetModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'pvcSheetModal';
            modal.setAttribute('onclick', 'if(event.target===this) this.style.display="none";');
            modal.style.cssText = 'display:none; position:fixed; inset:0; z-index:9995; background:rgba(15,23,42,0.58); backdrop-filter:blur(3px); align-items:center; justify-content:center; padding:18px;';
            modal.innerHTML = `
                <div style="width:100%; max-width:560px; background:#ffffff; border-radius:16px; border:1px solid #e4e4e7; box-shadow:0 24px 60px rgba(15,23,42,0.32); overflow:hidden;">
                    <div style="padding:14px 18px; border-bottom:1px solid #f4f4f5; display:flex; align-items:center; justify-content:space-between;">
                        <div style="font-size:14.5px; font-weight:800; color:#111827;">🪪 PVC / ATM கார்டு A4 பிரிண்ட் (✂️ கட்டிங் கோடுடன்)</div>
                        <button type="button" onclick="document.getElementById('pvcSheetModal').style.display='none'" style="width:30px;height:30px;border-radius:8px;border:1px solid #e4e4e7;background:#fff;color:#52525b;cursor:pointer;font-weight:800;">✕</button>
                    </div>
                    <div id="pvcSheetModalBody" style="padding:16px 18px; display:flex; flex-direction:column; gap:12px;"></div>
                </div>
            `;
            document.body.appendChild(modal);
        }
        renderPvcSheetModalBody(pendingPvcPair);
        modal.style.display = 'flex';
    };

    // =========================================================================
    // 6. GLOBAL CTRL+V IMAGE PASTE ACROSS TOOLS 2, 3, AND 4 (WhatsApp -> Tool!)
    // =========================================================================
    document.addEventListener('paste', (e) => {
        try {
            const toolsPanel = document.getElementById('panel-tools');
            if (!toolsPanel || !toolsPanel.classList.contains('active-panel')) return;
            const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
            if (tag === 'input' || tag === 'textarea') return;

            const items = e.clipboardData && e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
            const imgItem = items.find(it => it.type && it.type.startsWith('image/'));
            if (!imgItem) return;
            const file = imgItem.getAsFile();
            if (!file) return;

            const isPaneVisible = (id) => {
                const el = document.getElementById(id);
                return el && el.style.display !== 'none';
            };

            if (isPaneVisible('toolPane-jpg-pdf') && typeof window.handleTool2JpgFilesSelected === 'function') {
                e.preventDefault();
                window.handleTool2JpgFilesSelected({ files: [file] });
                toastMsg('📋 WhatsApp படம் JPG ➔ PDF-ல் ஒட்டப்பட்டது!');
            } else if (isPaneVisible('toolPane-photo-crop') && typeof window.handleTool3PhotoSelected === 'function') {
                e.preventDefault();
                window.handleTool3PhotoSelected({ files: [file] });
                toastMsg('📋 படம் போட்டோ கிராப்பில் ஒட்டப்பட்டது!');
            } else if (isPaneVisible('toolPane-digital-sign') && typeof window.handleTool4DocSignSelected === 'function') {
                e.preventDefault();
                window.handleTool4DocSignSelected({ files: [file] });
                toastMsg('📋 ஆவணம் டிஜிட்டல் கையொப்பத்தில் ஒட்டப்பட்டது!');
            }
        } catch (_) {}
    });

    // =========================================================================
    // 7. HAPPY-MOMENT 5-STAR REVIEW + 1-CLICK WHATSAPP SHARE CARD
    // =========================================================================
    const HAPPY_DONE_KEY = 'eseva_happy_review_done_v1';
    const HAPPY_SNOOZE_KEY = 'eseva_happy_review_snooze_until_v1';
    const HAPPY_DISMISS_COUNT_KEY = 'eseva_happy_review_dismiss_count_v1';
    const HAPPY_WHATSAPP_SHARE_TEXT =
        'வணக்கம் நண்பா! இ-சேவை கடைக்கு ரொம்ப யூஸ்ஃபுல்லான 100% இலவச கம்ப்யூட்டர் ஆப் — PDF சுருக்கி (<200KB), கிரீன் டிக் சைன் வேலிடேட்டர் ✅, ஆதார் முன்+பின் மெர்ஜ், கஸ்டமர் போன் QR கோப்புப் பெட்டி எல்லாமே ஒரே ஆப்ல இருக்கு.\n\nநானும் தினமும் யூஸ் பண்றேன், நீங்களும் ஃப்ரீயா டவுன்லோட் பண்ணிப் பாருங்க:\n👉 https://esevadraft.in';

    let happyCardSelectedRating = 0;

    function shouldShowHappyMomentCard() {
        try {
            if (document.getElementById('happyMomentReviewCard')) return false;
            const authModal = document.getElementById('authModalOverlay');
            if (authModal && authModal.style.display && authModal.style.display !== 'none') return false;
            if (localStorage.getItem(HAPPY_DONE_KEY) === '1') return false;
            const dismissCount = parseInt(localStorage.getItem(HAPPY_DISMISS_COUNT_KEY) || '0', 10) || 0;
            if (dismissCount >= 2) return false;
            const snoozeUntil = parseInt(localStorage.getItem(HAPPY_SNOOZE_KEY) || '0', 10) || 0;
            if (snoozeUntil > Date.now()) return false;
            return true;
        } catch (_) {
            return false;
        }
    }

    function openHappyMomentWhatsAppShare() {
        const waUrl = `https://wa.me/?text=${encodeURIComponent(HAPPY_WHATSAPP_SHARE_TEXT)}`;
        try {
            if (window.esevaDesktopBridge && typeof window.esevaDesktopBridge.openExternal === 'function') {
                window.esevaDesktopBridge.openExternal(waUrl).catch(() => {});
            } else {
                window.open(waUrl, '_blank', 'noopener');
            }
        } catch (_) {
            window.open(waUrl, '_blank', 'noopener');
        }
        trackEsevaUsage('HAPPY_MOMENT_WHATSAPP_SHARE', 'TOOL');
        toastMsg('💚 WhatsApp பகிர்வு திறக்கப்பட்டது — உங்கள் ஆதரவுக்கு நன்றி!');
    }
    window.openHappyMomentWhatsAppShare = openHappyMomentWhatsAppShare;

    function dismissHappyMomentCard(markDone = false) {
        const el = document.getElementById('happyMomentReviewCard');
        if (el) el.remove();
        try {
            if (markDone) {
                localStorage.setItem(HAPPY_DONE_KEY, '1');
            } else {
                const count = (parseInt(localStorage.getItem(HAPPY_DISMISS_COUNT_KEY) || '0', 10) || 0) + 1;
                localStorage.setItem(HAPPY_DISMISS_COUNT_KEY, String(count));
                // Wait 14 days before ever showing again
                localStorage.setItem(HAPPY_SNOOZE_KEY, String(Date.now() + 14 * 24 * 60 * 60 * 1000));
            }
        } catch (_) {}
    }
    window.dismissHappyMomentCard = dismissHappyMomentCard;

    function setHappyMomentStars(stars) {
        happyCardSelectedRating = Math.max(1, Math.min(5, Number(stars) || 0));
        const btns = document.querySelectorAll('#happyMomentStarRow button[data-star]');
        btns.forEach(btn => {
            const val = Number(btn.getAttribute('data-star') || 0);
            btn.style.color = val <= happyCardSelectedRating ? '#f59e0b' : '#cbd5e1';
            btn.style.transform = val <= happyCardSelectedRating ? 'scale(1.12)' : 'scale(1)';
        });
        const label = document.getElementById('happyMomentStarHint');
        const labels = ['', 'மேம்படுத்த வேண்டும்', 'சராசரி', 'நல்லது 👍', 'ரொம்ப நல்லது! 😊', 'அருமை! சூப்பர் ஆப் ⭐'];
        if (label) label.textContent = labels[happyCardSelectedRating] || '';
        const submitBtn = document.getElementById('happyMomentSubmitBtn');
        if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.style.opacity = '1';
        }
    }
    window.setHappyMomentStars = setHappyMomentStars;

    async function submitHappyMomentReview() {
        if (!happyCardSelectedRating) {
            toastMsg('⭐ முதலில் 1 முதல் 5 ஸ்டார் தேர்ந்தெடுக்கவும்.', 'error');
            return;
        }
        const inputEl = document.getElementById('happyMomentCommentInput');
        const submitBtn = document.getElementById('happyMomentSubmitBtn');
        const rawNote = inputEl ? String(inputEl.value || '').trim() : '';
        const starsStr = '⭐'.repeat(happyCardSelectedRating);
        const finalComment = rawNote
            ? `${starsStr} (${happyCardSelectedRating}/5) — ${rawNote}`
            : `${starsStr} (${happyCardSelectedRating}/5) — ஆப் ரொம்ப பயனுள்ளதாக உள்ளது!`;

        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'சேமிக்கிறது...';
        }

        const op = getOperatorMetaSafe();
        const mobile = (localStorage.getItem('eseva_operator_mobile') || localStorage.getItem('eseva_user_mobile') || '').replace(/\D/g, '').slice(-10);
        const payload = {
            rating: happyCardSelectedRating,
            category: '5-Star Review',
            comment: finalComment,
            operatorUid: op.uid,
            operatorName: op.name,
            operatorMobile: mobile,
            appVersion: op.appVersion,
            source: 'happy_moment_card'
        };

        let saved = false;
        const endpoints = ['/api/feedback', 'https://esevadraft.in/api/feedback'];
        for (const ep of endpoints) {
            try {
                const res = await fetch(ep, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'x-operator-uid': op.uid,
                        'x-operator-name': op.name
                    },
                    body: JSON.stringify(payload)
                });
                if (res.ok) {
                    saved = true;
                    break;
                }
            } catch (_) {}
        }

        try { localStorage.setItem(HAPPY_DONE_KEY, '1'); } catch (_) {}
        trackEsevaUsage('HAPPY_MOMENT_REVIEW_SUBMITTED', 'TOOL', { rating: happyCardSelectedRating, hasNote: !!rawNote, saved });

        const bodyEl = document.getElementById('happyMomentCardBody');
        if (bodyEl) {
            bodyEl.innerHTML = `
                <div style="text-align:center; padding:6px 2px 2px;">
                    <div style="font-size:28px; line-height:1; margin-bottom:6px;">💚</div>
                    <div style="font-size:14px; font-weight:800; color:#0f172a;">உங்கள் ${happyCardSelectedRating}-ஸ்டார் கருத்துக்கு மிக்க நன்றி!</div>
                    <div style="font-size:12px; color:#475569; margin:5px 0 12px; line-height:1.45;">
                        இந்த இலவச ஆப் உங்கள் இன்னொரு இ-சேவை நண்பருக்கும் உதவும் — ஒரே கிளிக்கில் WhatsApp-ல் பகிரலாம்!
                    </div>
                    <button type="button" onclick="openHappyMomentWhatsAppShare(); dismissHappyMomentCard(true);" style="width:100%; height:38px; border:none; border-radius:10px; background:#059669; color:#ffffff; font-size:12.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; gap:7px; box-shadow:0 4px 12px rgba(5,150,105,0.25);">
                        <i class="fa-brands fa-whatsapp" style="font-size:15px;"></i> இ-சேவை நண்பருக்கு WhatsApp-ல் பகிர்
                    </button>
                    <button type="button" onclick="dismissHappyMomentCard(true)" style="margin-top:8px; background:none; border:none; color:#64748b; font-size:11.5px; font-weight:700; cursor:pointer;">போதும், மூடு</button>
                </div>
            `;
        }
    }
    window.submitHappyMomentReview = submitHappyMomentReview;

    function showHappyMomentCard(jobCount = 5) {
        if (document.getElementById('happyMomentReviewCard')) return;
        happyCardSelectedRating = 0;

        const card = document.createElement('div');
        card.id = 'happyMomentReviewCard';
        card.style.cssText = [
            'position:fixed',
            'right:20px',
            'bottom:20px',
            'width:356px',
            'max-width:calc(100vw - 32px)',
            'z-index:9992',
            'background:#ffffff',
            'border:1.5px solid #18181b',
            'border-radius:16px',
            'box-shadow:0 18px 46px rgba(15,23,42,0.22)',
            'padding:14px 15px',
            'font-family:"Nirmala UI","Segoe UI",sans-serif',
            'color:#0f172a'
        ].join(';');

        card.innerHTML = `
            <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:8px; margin-bottom:8px;">
                <div>
                    <span style="display:inline-block; background:#ecfdf5; color:#047857; border:1px solid #a7f3d0; font-size:10.5px; font-weight:800; padding:2px 8px; border-radius:999px; margin-bottom:5px;">
                        🎉 ${jobCount} வேலைகள் வேகமாக முடிந்தன!
                    </span>
                    <div style="font-size:13.5px; font-weight:800; color:#0f172a; line-height:1.35;">eSevaDraft ஆப் உங்களுக்கு எப்படி இருக்கு?</div>
                </div>
                <button type="button" onclick="dismissHappyMomentCard(false)" title="பிறகு பார்க்கலாம்" style="width:26px; height:26px; border-radius:8px; border:1px solid #e2e8f0; background:#f8fafc; color:#64748b; font-size:12px; font-weight:800; cursor:pointer; flex-shrink:0;">✕</button>
            </div>
            <div id="happyMomentCardBody">
                <div id="happyMomentStarRow" style="display:flex; align-items:center; justify-content:center; gap:8px; padding:4px 0 2px;">
                    ${[1, 2, 3, 4, 5].map(s => `<button type="button" data-star="${s}" onclick="setHappyMomentStars(${s})" title="${s} ஸ்டார்" style="background:none; border:none; font-size:28px; line-height:1; color:#cbd5e1; cursor:pointer; padding:2px 3px; transition:transform 0.12s, color 0.12s;">★</button>`).join('')}
                </div>
                <div id="happyMomentStarHint" style="text-align:center; font-size:11.5px; font-weight:700; color:#059669; min-height:17px; margin-bottom:8px;">ஸ்டார் கிளிக் செய்து 1 நொடியில் கருத்து சொல்லுங்க</div>
                <input id="happyMomentCommentInput" type="text" maxlength="240" placeholder="ஏதாவது புது டூல் / ஆலோசனை இருந்தா எழுதுங்க (விருப்பம்)..." style="width:100%; box-sizing:border-box; height:34px; border:1px solid #cbd5e1; border-radius:9px; padding:0 10px; font-size:12px; color:#0f172a; outline:none; margin-bottom:9px; background:#f8fafc;">
                <div style="display:flex; align-items:center; gap:8px;">
                    <button id="happyMomentSubmitBtn" type="button" disabled onclick="submitHappyMomentReview()" style="flex:1; height:36px; border:none; border-radius:9px; background:#18181b; color:#ffffff; font-size:12px; font-weight:800; cursor:pointer; opacity:0.55; transition:opacity 0.15s;">
                        ⭐ கருத்து அனுப்பு
                    </button>
                    <button type="button" onclick="openHappyMomentWhatsAppShare()" title="இ-சேவை நண்பருக்கு WhatsApp-ல் பகிர்" style="height:36px; padding:0 11px; border:1px solid #a7f3d0; border-radius:9px; background:#ecfdf5; color:#047857; font-size:12px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:5px; white-space:nowrap;">
                        <i class="fa-brands fa-whatsapp" style="font-size:14px;"></i> பகிர்
                    </button>
                </div>
            </div>
        `;
        document.body.appendChild(card);
    }
    window.openHappyMomentReviewCard = function (force = false) {
        if (force || shouldShowHappyMomentCard()) {
            const count = parseInt(localStorage.getItem('eseva_total_tool_jobs_v1') || '5', 10) || 5;
            showHappyMomentCard(Math.max(5, count));
        }
    };

})(window);
