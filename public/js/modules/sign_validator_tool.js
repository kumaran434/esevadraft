/**
 * public/js/modules/sign_validator_tool.js
 * Tool #7: Cryptographic PDF Digital Signature Validator & Green Tick Print Studio
 * - Verifies REAL embedded PKCS#7 / CMS signatures on Indian Govt PDFs (Birth/Death,
 *   e-Aadhaar, TNeGA Certificates, PAN, Patta/Chitta, EC).
 * - Strictly refuses unsigned or tampered PDFs (100% legally safe).
 * - Displays live PDF preview with crisp verified "Signature valid ✅" Green Tick,
 *   plus 1-click Download, Direct Print, Clipboard Copy & optional Click-to-Reposition.
 */
(function (window) {
    'use strict';

    const tool7State = {
        file: null,
        lastResult: null,
        repositionMode: false,
        renderedPageIndex: 0
    };

    function esc7(s) {
        return String(s || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    async function ensurePdfJsLoadedForTool7() {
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
            sc.onerror = () => reject(new Error('PDF preview library failed to load'));
            document.head.appendChild(sc);
        });
        if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions) {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.js';
        }
        return window.pdfjsLib;
    }

    async function renderTool7ValidatedPreview(downloadUrl, pageNum1Based) {
        const wrap = document.getElementById('tool7PreviewWrap');
        const canvas = document.getElementById('tool7PreviewCanvas');
        if (!wrap || !canvas || !downloadUrl) return;

        try {
            const pdfjsLib = await ensurePdfJsLoadedForTool7();
            const resp = await fetch(downloadUrl);
            if (!resp.ok) return;
            const buf = await resp.arrayBuffer();
            const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
            const targetPage = Math.max(1, Math.min(pdf.numPages, Number(pageNum1Based) || pdf.numPages));
            tool7State.renderedPageIndex = targetPage - 1;
            const page = await pdf.getPage(targetPage);
            const vpBase = page.getViewport({ scale: 1 });
            const scale = Math.min(1.8, 660 / Math.max(1, vpBase.width));
            const vp = page.getViewport({ scale });

            canvas.width = Math.round(vp.width);
            canvas.height = Math.round(vp.height);
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvasContext: ctx, viewport: vp }).promise;
            wrap.style.display = 'flex';
        } catch (err) {
            console.warn('[Tool7 Preview]:', err.message);
        }
    }

    async function runTool7Validate(customPlacement = null) {
        const file = tool7State.file;
        const statusBox = document.getElementById('tool7StatusBox');
        const resultBox = document.getElementById('tool7ResultBox');
        const previewWrap = document.getElementById('tool7PreviewWrap');
        if (!file) return;

        if (statusBox) {
            statusBox.style.display = 'flex';
            statusBox.innerHTML = '<i class="fa-solid fa-spinner fa-spin" style="color:#059669;"></i> <span>டிஜிட்டல் கையொப்பம் &amp; ஆவணப் பாதுகாப்பு (SHA-256 / PKCS#7) சரிபார்க்கப்படுகிறது...</span>';
        }

        try {
            const fd = new FormData();
            fd.append('pdfFile', file, file.name || 'certificate.pdf');
            if (customPlacement) {
                fd.append('customPlacement', JSON.stringify(customPlacement));
            }

            const resp = await fetch('/api/tools/validate-signature', {
                method: 'POST',
                body: fd
            });
            const data = await resp.json();
            tool7State.lastResult = data;

            if (statusBox) statusBox.style.display = 'none';

            if (!data.success || !data.verified) {
                if (previewWrap) previewWrap.style.display = 'none';
                const v = data.verification || {};
                const isTampered = v.reasonCode === 'DOCUMENT_TAMPERED';
                const isEncrypted = v.reasonCode === 'ENCRYPTED_OR_NO_SIG';
                if (resultBox) {
                    resultBox.innerHTML = `
                        <div style="background:#fef2f2; border:1.5px solid #fca5a5; border-radius:12px; padding:16px 18px;">
                            <div style="display:flex; align-items:flex-start; gap:12px;">
                                <div style="width:40px; height:40px; border-radius:10px; background:#dc2626; color:#ffffff; display:inline-flex; align-items:center; justify-content:center; font-size:19px; flex-shrink:0;">
                                    <i class="fa-solid ${isTampered ? 'fa-shield-virus' : 'fa-circle-xmark'}"></i>
                                </div>
                                <div style="flex:1; min-width:0;">
                                    <div style="font-size:14px; font-weight:800; color:#991b1b; margin-bottom:4px;">
                                        ${isTampered ? '❌ ஆவணம் மாற்றப்பட்டுள்ளது (Tampered PDF)' : (isEncrypted ? '🔒 கடவுச்சொல் பூட்டப்பட்ட PDF' : '❌ அதிகாரப்பூர்வ டிஜிட்டல் கையொப்பம் இல்லை')}
                                    </div>
                                    <div style="font-size:12.5px; color:#7f1d1d; line-height:1.5; font-weight:600;">
                                        ${esc7(data.error || v.messageTam || 'இந்த PDF-ல் செல்லுபடியாகும் டிஜிட்டல் கையொப்பம் இல்லை — பச்சை டிக் போட முடியாது.')}
                                    </div>
                                    ${isEncrypted ? `
                                        <div style="margin-top:10px;">
                                            <button type="button" onclick="switchEsevaToolSubTab('pdf-merge-unlock'); if(typeof switchTool6Mode==='function') switchTool6Mode('unlock');" style="height:32px; padding:0 12px; border-radius:7px; border:1px solid #d4d4d8; background:#ffffff; color:#18181b; font-size:11.5px; font-weight:700; cursor:pointer;">
                                                🔓 Tool 6: முதலில் பாஸ்வேர்ட் நீக்க (Unlock) இங்கே செல்லவும்
                                            </button>
                                        </div>
                                    ` : ''}
                                </div>
                            </div>
                        </div>
                    `;
                }
                return;
            }

            const v = data.verification || {};
            const out = data.output || {};
            const safeUrl = String(out.downloadUrl || '').replace(/'/g, "\\'");
            const safeName = String(out.filename || 'Verified_SignatureValid.pdf').replace(/'/g, "\\'");

            if (typeof window.trackEsevaUsage === 'function') window.trackEsevaUsage('TOOL7_SIGN_VALIDATOR', 'TOOL');

            if (resultBox) {
                resultBox.innerHTML = `
                    <div style="background:#ffffff; border:1.5px solid #86efac; border-radius:12px; padding:16px 18px; box-shadow:0 2px 10px rgba(5,150,105,0.08);">
                        <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px; margin-bottom:12px;">
                            <div style="display:flex; align-items:center; gap:11px;">
                                <div style="width:42px; height:42px; border-radius:11px; background:#059669; color:#ffffff; display:inline-flex; align-items:center; justify-content:center; font-size:20px; flex-shrink:0;">
                                    <i class="fa-solid fa-check"></i>
                                </div>
                                <div>
                                    <div style="font-size:14.5px; font-weight:800; color:#065f46;">
                                        Signature valid ✅ — உண்மையான அரசு டிஜிட்டல் கையொப்பம் உறுதி!
                                    </div>
                                    <div style="font-size:11.5px; color:#15803d; font-weight:600; margin-top:2px;">
                                        100% அசல் ஆவணம் (எந்த மாற்றமும் இல்லை • ${esc7(v.digestAlgorithm || 'SHA-256')} Cryptographic Check Passed)
                                    </div>
                                </div>
                            </div>
                            <div style="display:flex; gap:7px; flex-wrap:wrap;">
                                <button type="button" onclick="if(typeof printToolOutput==='function') printToolOutput('${safeUrl}', '${safeName}'); else window.open('${safeUrl}', '_blank');" style="height:36px; padding:0 14px; background:#111827; color:#ffffff; border:none; border-radius:8px; font-size:12px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:6px;">
                                    <i class="fa-solid fa-print"></i> பிரிண்ட்
                                </button>
                                <button type="button" onclick="if(typeof copyToolOutputToClipboard==='function') copyToolOutputToClipboard('${safeUrl}', '${safeName}');" style="height:36px; padding:0 12px; background:#ffffff; color:#18181b; border:1px solid #d4d4d8; border-radius:8px; font-size:12px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:6px;">
                                    <i class="fa-regular fa-copy"></i> Copy
                                </button>
                                <a href="${esc7(out.downloadUrl)}" download="${esc7(out.filename)}" style="height:36px; padding:0 16px; background:#059669; color:#ffffff; border-radius:8px; font-size:12px; font-weight:800; text-decoration:none; display:inline-flex; align-items:center; gap:6px; box-shadow:0 2px 8px rgba(5,150,105,0.28);">
                                    <i class="fa-solid fa-download"></i> Green Tick PDF பதிவிறக்கு (${esc7(out.sizeKb || '')} KB)
                                </a>
                            </div>
                        </div>

                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:8px; background:#fafafa; border:1px solid #e4e4e7; border-radius:10px; padding:10px 12px; font-size:12px;">
                            <div>
                                <div style="font-size:10.5px; color:#71717a; font-weight:700;">கையொப்பமிட்ட அதிகாரி (Signer)</div>
                                <div style="font-weight:800; color:#111827; margin-top:2px;">${esc7(v.signerName || '—')}</div>
                            </div>
                            <div>
                                <div style="font-size:10.5px; color:#71717a; font-weight:700;">அங்கீகார நிறுவனம் (Issuer CA)</div>
                                <div style="font-weight:700; color:#18181b; margin-top:2px;">${esc7(v.issuerName || '—')}</div>
                            </div>
                            <div>
                                <div style="font-size:10.5px; color:#71717a; font-weight:700;">கையொப்பமிட்ட தேதி &amp; நேரம்</div>
                                <div style="font-weight:700; color:#18181b; margin-top:2px;">${esc7(v.signingTime || 'சரிபார்க்கப்பட்டது')}</div>
                            </div>
                            <div>
                                <div style="font-size:10.5px; color:#71717a; font-weight:700;">பச்சை டிக் இடம் (Page)</div>
                                <div style="font-weight:700; color:#047857; margin-top:2px;">பக்கம் ${v.placedPage || 1} / ${v.totalPages || 1} ${v.locationInfo?.found ? '(தானியங்கிப் பொருத்தம்)' : '(கீழ்-வலது)'}</div>
                            </div>
                        </div>
                    </div>
                `;
            }

            await renderTool7ValidatedPreview(out.downloadUrl, v.placedPage || 1);
        } catch (err) {
            if (statusBox) statusBox.style.display = 'none';
            if (resultBox) {
                resultBox.innerHTML = `<div style="background:#fef2f2; border:1px solid #fecaca; border-radius:10px; padding:12px; color:#b91c1c; font-size:12.5px; font-weight:700;">⚠️ பிழை: ${esc7(err.message)}</div>`;
            }
        }
    }

    window.handleTool7SignValidatorFile = function (inputOrFile) {
        const file = inputOrFile instanceof File ? inputOrFile : (inputOrFile && inputOrFile.files ? inputOrFile.files[0] : null);
        if (!file) return;
        tool7State.file = file;
        tool7State.repositionMode = false;
        const nameEl = document.getElementById('tool7UploadedFileName');
        if (nameEl) nameEl.textContent = `📄 ${file.name} (${(file.size / 1024).toFixed(1)} KB)`;
        runTool7Validate(null);
    };

    window.toggleTool7RepositionMode = function () {
        tool7State.repositionMode = !tool7State.repositionMode;
        const btn = document.getElementById('btnTool7Reposition');
        const hint = document.getElementById('tool7RepositionHint');
        const canvas = document.getElementById('tool7PreviewCanvas');
        if (btn) {
            btn.style.background = tool7State.repositionMode ? '#111827' : '#ffffff';
            btn.style.color = tool7State.repositionMode ? '#ffffff' : '#18181b';
        }
        if (hint) {
            hint.style.display = tool7State.repositionMode ? 'block' : 'none';
        }
        if (canvas) {
            canvas.style.cursor = tool7State.repositionMode ? 'crosshair' : 'default';
        }
    };

    window.onTool7PreviewCanvasClick = function (ev) {
        if (!tool7State.repositionMode || !tool7State.file) return;
        const canvas = document.getElementById('tool7PreviewCanvas');
        if (!canvas) return;
        const rect = canvas.getBoundingClientRect();
        const clickX = (ev.clientX - rect.left) / Math.max(1, rect.width);
        const clickY = (ev.clientY - rect.top) / Math.max(1, rect.height);
        const wRatio = 0.30;
        const hRatio = 0.085;
        const xRatio = Math.max(0.01, Math.min(1 - wRatio - 0.01, clickX - wRatio / 2));
        const yRatio = Math.max(0.01, Math.min(1 - hRatio - 0.01, clickY - hRatio / 2));

        tool7State.repositionMode = false;
        const btn = document.getElementById('btnTool7Reposition');
        const hint = document.getElementById('tool7RepositionHint');
        if (btn) { btn.style.background = '#ffffff'; btn.style.color = '#18181b'; }
        if (hint) hint.style.display = 'none';
        canvas.style.cursor = 'default';

        runTool7Validate({
            pageIndex: tool7State.renderedPageIndex || 0,
            xRatio,
            yRatio,
            wRatio,
            hRatio
        });
    };

    window.clearTool7SignValidator = function () {
        tool7State.file = null;
        tool7State.lastResult = null;
        tool7State.repositionMode = false;
        const inp = document.getElementById('tool7SignValidatorInput');
        if (inp) inp.value = '';
        const nameEl = document.getElementById('tool7UploadedFileName');
        if (nameEl) nameEl.textContent = 'பிறப்பு/இறப்புச் சான்றிதழ், e-Aadhaar, வருமானம்/சாதி சான்றிதழ், பட்டா PDF-ஐ இங்கே போடவும்';
        const res = document.getElementById('tool7ResultBox');
        if (res) res.innerHTML = '';
        const wrap = document.getElementById('tool7PreviewWrap');
        if (wrap) wrap.style.display = 'none';
        const st = document.getElementById('tool7StatusBox');
        if (st) st.style.display = 'none';
    };
})(window);
