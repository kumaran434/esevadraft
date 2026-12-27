/**
 * public/js/modules/eseva_pdf_merge_unlock.js
 *
 * Tool 6: 100% Offline Multi-PDF Merger & e-Aadhaar / PDF Password Remover (Unlock)
 * Zero external servers, zero password transmission, instant Download + Direct Print + WhatsApp Copy.
 */
(function (window) {
    'use strict';

    const state = {
        mode: 'merge', // 'merge' | 'unlock'
        mergeFiles: [], // [{ file, name, sizeKb, pageCount }]
        unlockFile: null,
        lastMergeUrl: null,
        lastMergeName: '',
        lastUnlockUrl: null,
        lastUnlockName: ''
    };

    async function ensurePdfLib() {
        if (window.PDFLib) return window.PDFLib;
        await new Promise((resolve, reject) => {
            const sc = document.createElement('script');
            sc.src = '/vendor/pdf-lib.min.js';
            sc.onload = resolve;
            sc.onerror = () => reject(new Error('PDF-Lib ஏற்ற முடியவில்லை'));
            document.head.appendChild(sc);
        });
        return window.PDFLib;
    }

    async function ensurePdfJs() {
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

    function escapeHtml(s) {
        return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    window.switchTool6Mode = function (mode) {
        state.mode = mode === 'unlock' ? 'unlock' : 'merge';
        const mBtn = document.getElementById('btnTool6ModeMerge');
        const uBtn = document.getElementById('btnTool6ModeUnlock');
        const mPane = document.getElementById('tool6PaneMerge');
        const uPane = document.getElementById('tool6PaneUnlock');
        if (mPane) mPane.style.display = state.mode === 'merge' ? 'block' : 'none';
        if (uPane) uPane.style.display = state.mode === 'unlock' ? 'block' : 'none';
        if (mBtn) {
            mBtn.style.background = state.mode === 'merge' ? '#18181b' : '#ffffff';
            mBtn.style.color = state.mode === 'merge' ? '#ffffff' : '#3f3f46';
            mBtn.style.borderColor = state.mode === 'merge' ? '#18181b' : '#e4e4e7';
        }
        if (uBtn) {
            uBtn.style.background = state.mode === 'unlock' ? '#18181b' : '#ffffff';
            uBtn.style.color = state.mode === 'unlock' ? '#ffffff' : '#3f3f46';
            uBtn.style.borderColor = state.mode === 'unlock' ? '#18181b' : '#e4e4e7';
        }
    };

    function renderMergeList() {
        const listEl = document.getElementById('tool6MergeFileList');
        const emptyEl = document.getElementById('tool6MergeEmpty');
        if (!listEl) return;
        if (!state.mergeFiles.length) {
            listEl.innerHTML = '';
            if (emptyEl) emptyEl.style.display = 'block';
            return;
        }
        if (emptyEl) emptyEl.style.display = 'none';
        listEl.innerHTML = state.mergeFiles.map((item, idx) => `
            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; padding:9px 12px; background:#ffffff; border:1px solid #e4e4e7; border-radius:9px;">
                <div style="display:flex; align-items:center; gap:9px; min-width:0;">
                    <span style="width:24px; height:24px; border-radius:6px; background:#18181b; color:#ffffff; font-size:11px; font-weight:800; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0;">${idx + 1}</span>
                    <div style="min-width:0;">
                        <div style="font-size:12.5px; font-weight:800; color:#111827; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(item.name)}</div>
                        <div style="font-size:11px; color:#71717a;">${item.sizeKb} KB</div>
                    </div>
                </div>
                <div style="display:flex; gap:5px; flex-shrink:0;">
                    <button type="button" onclick="moveTool6MergeFile(${idx}, -1)" ${idx === 0 ? 'disabled' : ''} title="மேலே நகர்த்து" style="width:28px; height:28px; border-radius:6px; border:1px solid #d4d4d8; background:#fff; color:#18181b; cursor:pointer; opacity:${idx === 0 ? '0.4' : '1'};"><i class="fa-solid fa-arrow-up"></i></button>
                    <button type="button" onclick="moveTool6MergeFile(${idx}, 1)" ${idx === state.mergeFiles.length - 1 ? 'disabled' : ''} title="கீழே நகர்த்து" style="width:28px; height:28px; border-radius:6px; border:1px solid #d4d4d8; background:#fff; color:#18181b; cursor:pointer; opacity:${idx === state.mergeFiles.length - 1 ? '0.4' : '1'};"><i class="fa-solid fa-arrow-down"></i></button>
                    <button type="button" onclick="removeTool6MergeFile(${idx})" title="நீக்கு" style="width:28px; height:28px; border-radius:6px; border:1px solid #fecaca; background:#fff; color:#dc2626; cursor:pointer;"><i class="fa-solid fa-trash"></i></button>
                </div>
            </div>
        `).join('');
    }

    window.handleTool6MergeFiles = function (inputOrFiles) {
        const files = inputOrFiles && inputOrFiles.files ? Array.from(inputOrFiles.files) : (Array.isArray(inputOrFiles) ? inputOrFiles : []);
        for (const f of files) {
            if (!f) continue;
            if (!f.name.toLowerCase().endsWith('.pdf') && f.type !== 'application/pdf') continue;
            state.mergeFiles.push({
                file: f,
                name: f.name,
                sizeKb: (f.size / 1024).toFixed(1)
            });
        }
        if (inputOrFiles && 'value' in inputOrFiles) {
            try { inputOrFiles.value = ''; } catch (_) {}
        }
        renderMergeList();
    };

    window.moveTool6MergeFile = function (idx, dir) {
        const next = idx + dir;
        if (next < 0 || next >= state.mergeFiles.length) return;
        const tmp = state.mergeFiles[idx];
        state.mergeFiles[idx] = state.mergeFiles[next];
        state.mergeFiles[next] = tmp;
        renderMergeList();
    };

    window.removeTool6MergeFile = function (idx) {
        state.mergeFiles.splice(idx, 1);
        renderMergeList();
    };

    window.clearTool6MergeFiles = function () {
        state.mergeFiles = [];
        renderMergeList();
        const resBox = document.getElementById('tool6MergeResultBox');
        if (resBox) resBox.innerHTML = '';
    };

    window.runTool6PdfMerge = async function () {
        const resBox = document.getElementById('tool6MergeResultBox');
        if (state.mergeFiles.length < 2) {
            if (resBox) resBox.innerHTML = '<div style="color:#dc2626; font-size:12px; font-weight:700;">⚠️ இணைக்க குறைந்தது 2 PDF கோப்புகளைத் தேர்ந்தெடுக்கவும்!</div>';
            return;
        }
        const btn = document.getElementById('btnTool6MergeNow');
        const origHtml = btn ? btn.innerHTML : '';
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> PDF இணைக்கப்படுகிறது...'; }
        try {
            const PDFLib = await ensurePdfLib();
            const mergedPdf = await PDFLib.PDFDocument.create();
            let totalPages = 0;
            for (const item of state.mergeFiles) {
                const bytes = new Uint8Array(await item.file.arrayBuffer());
                const srcDoc = await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
                const copied = await mergedPdf.copyPages(srcDoc, srcDoc.getPageIndices());
                copied.forEach(p => { mergedPdf.addPage(p); totalPages++; });
            }
            const outBytes = await mergedPdf.save();
            const blob = new Blob([outBytes], { type: 'application/pdf' });
            if (state.lastMergeUrl) try { URL.revokeObjectURL(state.lastMergeUrl); } catch (_) {}
            state.lastMergeUrl = URL.createObjectURL(blob);
            state.lastMergeName = `eSevaDraft_Merged_${totalPages}Pages.pdf`;

            if (typeof window.triggerDownloadUrl === 'function') {
                await window.triggerDownloadUrl(state.lastMergeUrl, state.lastMergeName);
            }
            if (typeof window.trackEsevaUsage === 'function') {
                window.trackEsevaUsage('TOOL6_PDF_MERGE', 'TOOL', { files: state.mergeFiles.length, pages: totalPages });
            }

            if (resBox) {
                resBox.innerHTML = `
                    <div style="background:#f0fdf4; border:1.5px solid #86efac; border-radius:10px; padding:12px 14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                        <div>
                            <div style="font-size:13px; font-weight:800; color:#065f46;">✅ ${state.lastMergeName} (${(blob.size / 1024).toFixed(1)} KB • ${totalPages} பக்கங்கள்)</div>
                            <div style="font-size:11px; color:#15803d; margin-top:2px;">📥 இணைந்த PDF உங்கள் கணினியில் பதிவிறக்கப்பட்டது!</div>
                        </div>
                        <div style="display:flex; gap:6px; flex-wrap:wrap;">
                            <button type="button" onclick="printToolOutput(window.__tool6LastMergeUrl, window.__tool6LastMergeName)" style="height:32px; padding:0 12px; background:#18181b; color:#fff; border:none; border-radius:6px; font-size:11.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:5px;"><i class="fa-solid fa-print"></i> பிரிண்ட்</button>
                            <button type="button" onclick="copyToolOutputToClipboard(window.__tool6LastMergeUrl, window.__tool6LastMergeName)" style="height:32px; padding:0 10px; background:#fff; border:1px solid #d4d4d8; color:#18181b; border-radius:6px; font-size:11.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:5px;"><i class="fa-regular fa-copy"></i> Copy</button>
                            <button type="button" onclick="triggerDownloadUrl(window.__tool6LastMergeUrl, window.__tool6LastMergeName)" style="height:32px; padding:0 13px; background:#059669; color:#fff; border:none; border-radius:6px; font-size:11.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:5px;"><i class="fa-solid fa-download"></i> பதிவிறக்கு</button>
                        </div>
                    </div>
                `;
            }
            window.__tool6LastMergeUrl = state.lastMergeUrl;
            window.__tool6LastMergeName = state.lastMergeName;
            if (typeof window.scrollToToolResult === 'function') window.scrollToToolResult(resBox);
        } catch (err) {
            if (typeof window.reportSilentAppError === 'function') {
                window.reportSilentAppError('TOOL6_PDF_MERGE', 'TOOL_ERROR', err?.message || String(err), 'MERGE');
            }
            if (resBox) resBox.innerHTML = `<div style="color:#dc2626; font-size:12px; font-weight:700;">⚠️ பிழை: ${escapeHtml(err?.message || err)} (பாஸ்வேர்ட் உள்ள PDF என்றால் முதலில் Unlock செய்யவும்)</div>`;
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = origHtml; }
        }
    };

    // =========================================================================
    // MODE B: 100% OFFLINE e-AADHAAR / PDF PASSWORD UNLOCKER
    // =========================================================================
    window.handleTool6UnlockFile = function (inputOrFile) {
        const f = inputOrFile && inputOrFile.files ? inputOrFile.files[0] : inputOrFile;
        if (!f) return;
        state.unlockFile = f;
        const lbl = document.getElementById('tool6UnlockFileName');
        if (lbl) lbl.innerHTML = `<i class="fa-solid fa-file-shield" style="color:#059669;"></i> <b>${escapeHtml(f.name)}</b> (${(f.size / 1024).toFixed(1)} KB)`;
        const resBox = document.getElementById('tool6UnlockResultBox');
        if (resBox) resBox.innerHTML = '';
        const pwInp = document.getElementById('tool6UnlockPasswordInput');
        if (pwInp) pwInp.focus();
    };

    window.runTool6PdfUnlock = async function () {
        const resBox = document.getElementById('tool6UnlockResultBox');
        if (!state.unlockFile) {
            if (resBox) resBox.innerHTML = '<div style="color:#dc2626; font-size:12px; font-weight:700;">⚠️ முதலில் பாஸ்வேர்ட் உள்ள PDF கோப்பைத் தேர்ந்தெடுக்கவும்!</div>';
            return;
        }
        const password = String(document.getElementById('tool6UnlockPasswordInput')?.value || '').trim();
        const btn = document.getElementById('btnTool6UnlockNow');
        const origHtml = btn ? btn.innerHTML : '';
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> பாஸ்வேர்ட் நீக்கப்படுகிறது...'; }

        try {
            const pdfjs = await ensurePdfJs();
            const PDFLib = await ensurePdfLib();
            const rawBytes = new Uint8Array(await state.unlockFile.arrayBuffer());
            const loadingTask = pdfjs.getDocument({ data: rawBytes.slice(0), password });
            const pdfDoc = await loadingTask.promise;
            const numPages = pdfDoc.numPages || 1;

            const outPdf = await PDFLib.PDFDocument.create();
            for (let p = 1; p <= numPages; p++) {
                const page = await pdfDoc.getPage(p);
                const vp = page.getViewport({ scale: 2.2 });
                const canvas = document.createElement('canvas');
                canvas.width = vp.width;
                canvas.height = vp.height;
                await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
                const jpgDataUrl = canvas.toDataURL('image/jpeg', 0.94);
                const jpgBytes = Uint8Array.from(atob(jpgDataUrl.split(',')[1]), c => c.charCodeAt(0));
                const embedded = await outPdf.embedJpg(jpgBytes);
                const origVp = page.getViewport({ scale: 1.0 });
                const newPage = outPdf.addPage([origVp.width, origVp.height]);
                newPage.drawImage(embedded, { x: 0, y: 0, width: origVp.width, height: origVp.height });
            }

            const outBytes = await outPdf.save();
            const blob = new Blob([outBytes], { type: 'application/pdf' });
            if (state.lastUnlockUrl) try { URL.revokeObjectURL(state.lastUnlockUrl); } catch (_) {}
            state.lastUnlockUrl = URL.createObjectURL(blob);
            const baseName = state.unlockFile.name.replace(/\.pdf$/i, '');
            state.lastUnlockName = `${baseName}_Unlocked.pdf`;
            window.__tool6LastUnlockUrl = state.lastUnlockUrl;
            window.__tool6LastUnlockName = state.lastUnlockName;

            if (typeof window.triggerDownloadUrl === 'function') {
                await window.triggerDownloadUrl(state.lastUnlockUrl, state.lastUnlockName);
            }
            if (typeof window.trackEsevaUsage === 'function') {
                window.trackEsevaUsage('TOOL6_PDF_UNLOCK', 'TOOL', { pages: numPages });
            }

            if (resBox) {
                resBox.innerHTML = `
                    <div style="background:#f0fdf4; border:1.5px solid #86efac; border-radius:10px; padding:12px 14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                        <div>
                            <div style="font-size:13px; font-weight:800; color:#065f46;">🔓 பாஸ்வேர்ட் நீக்கப்பட்டது: ${escapeHtml(state.lastUnlockName)} (${(blob.size / 1024).toFixed(1)} KB • ${numPages} பக்கம்)</div>
                            <div style="font-size:11px; color:#15803d; margin-top:2px;">📥 இனி பாஸ்வேர்ட் இல்லாமல் எப்போது வேண்டுமானாலும் திறக்கலாம் &amp; பிரிண்ட் எடுக்கலாம்!</div>
                        </div>
                        <div style="display:flex; gap:6px; flex-wrap:wrap;">
                            <button type="button" onclick="printToolOutput(window.__tool6LastUnlockUrl, window.__tool6LastUnlockName)" style="height:32px; padding:0 12px; background:#18181b; color:#fff; border:none; border-radius:6px; font-size:11.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:5px;"><i class="fa-solid fa-print"></i> பிரிண்ட்</button>
                            <button type="button" onclick="copyToolOutputToClipboard(window.__tool6LastUnlockUrl, window.__tool6LastUnlockName)" style="height:32px; padding:0 10px; background:#fff; border:1px solid #d4d4d8; color:#18181b; border-radius:6px; font-size:11.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:5px;"><i class="fa-regular fa-copy"></i> Copy</button>
                            <button type="button" onclick="triggerDownloadUrl(window.__tool6LastUnlockUrl, window.__tool6LastUnlockName)" style="height:32px; padding:0 13px; background:#059669; color:#fff; border:none; border-radius:6px; font-size:11.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:5px;"><i class="fa-solid fa-download"></i> பதிவிறக்கு</button>
                        </div>
                    </div>
                `;
                if (typeof window.scrollToToolResult === 'function') window.scrollToToolResult(resBox);
            }
        } catch (err) {
            const msg = String(err?.message || err || '');
            const isWrongPw = err?.name === 'PasswordException' || /password/i.test(msg);
            if (!isWrongPw && typeof window.reportSilentAppError === 'function') {
                window.reportSilentAppError('TOOL6_PDF_UNLOCK', 'TOOL_ERROR', msg, 'UNLOCK');
            }
            if (resBox) {
                resBox.innerHTML = `<div style="color:#dc2626; font-size:12px; font-weight:700;">⚠️ ${isWrongPw ? 'தவறான PDF பாஸ்வேர்ட்! சரியான பாஸ்வேர்டை உள்ளிடவும் (ஆதார்: முதல் 4 பெரிய எழுத்து + பிறந்த வருடம், எ.கா: KUMR1993).' : escapeHtml(msg)}</div>`;
            }
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = origHtml; }
        }
    };
})(window);
