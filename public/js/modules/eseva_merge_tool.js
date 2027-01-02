/**
 * public/js/modules/eseva_merge_tool.js
 * Tool 5: Front + Back Interactive Crop, Merge & Exact KB Compressor
 * Supports Images (JPG/PNG/WebP), PDFs (Page 1), Clipboard Paste, 8-Handle Crop,
 * Side-by-Side / Top-Bottom Merge, Swap, and Strict Target-KB JPG/PDF Download.
 */
(function (window) {
    'use strict';

    const state = {
        front: { img: null, rot: 0, zoom: 1, crop: { x: 0.04, y: 0.04, w: 0.92, h: 0.92 }, name: '', drawInfo: null },
        back: { img: null, rot: 0, zoom: 1, crop: { x: 0.04, y: 0.04, w: 0.92, h: 0.92 }, name: '', drawInfo: null },
        layout: 'horizontal',
        targetKb: 200,
        pvcPreset: 'eaadhaar',
        mode: 'manual',
        pvcFileName: '',
        bound: false,
        drag: null,
        previewTimer: null
    };

    // Official Indian Govt A4 PDF PVC Card Coordinates (Fine-tunable with crop handles!)
    const PVC_PRESET_BOXES = {
        eaadhaar: {
            label: 'e-Aadhaar',
            front: { x: 0.056, y: 0.676, w: 0.432, h: 0.256 },
            back: { x: 0.512, y: 0.676, w: 0.432, h: 0.256 }
        },
        epan: {
            label: 'e-PAN',
            front: { x: 0.066, y: 0.692, w: 0.418, h: 0.246 },
            back: { x: 0.516, y: 0.692, w: 0.418, h: 0.246 }
        },
        voter2p: {
            label: 'Voter / 2-பக்க PDF',
            front: { x: 0.04, y: 0.04, w: 0.92, h: 0.44 },
            back: { x: 0.04, y: 0.52, w: 0.92, h: 0.44 }
        }
    };

    window.switchTool5Mode = function (mode) {
        state.mode = mode === 'manual' ? 'manual' : 'pvc';
        const pvcWrap = document.getElementById('tool5PvcQuickBar');
        const manualWrap = document.getElementById('tool5ManualGridWrap');
        const btnPvc = document.getElementById('btnTool5ModePvc');
        const btnManual = document.getElementById('btnTool5ModeManual');

        if (pvcWrap) pvcWrap.style.display = state.mode === 'pvc' ? 'block' : 'none';
        if (manualWrap) manualWrap.style.display = state.mode === 'manual' ? 'block' : 'none';

        if (btnPvc) {
            btnPvc.style.background = state.mode === 'pvc' ? '#18181b' : 'transparent';
            btnPvc.style.color = state.mode === 'pvc' ? '#ffffff' : '#3f3f46';
            btnPvc.style.fontWeight = state.mode === 'pvc' ? '800' : '700';
        }
        if (btnManual) {
            btnManual.style.background = state.mode === 'manual' ? '#18181b' : 'transparent';
            btnManual.style.color = state.mode === 'manual' ? '#ffffff' : '#3f3f46';
            btnManual.style.fontWeight = state.mode === 'manual' ? '800' : '700';
        }

        if (state.mode === 'manual') {
            if (state.front.img) drawSideCanvas('front');
            if (state.back.img) drawSideCanvas('back');
        } else if (state.front.img && state.back.img) {
            refreshTool5PvcPreview();
        }
    };

    function refreshTool5PvcPreview() {
        const emptyEl = document.getElementById('tool5PvcEmptyState');
        const readyEl = document.getElementById('tool5PvcReadyPreview');
        const frontImgEl = document.getElementById('tool5PvcPreviewFrontImg');
        const backImgEl = document.getElementById('tool5PvcPreviewBackImg');
        const nameLbl = document.getElementById('tool5PvcFileNameLabel');
        if (!emptyEl || !readyEl) return;

        if (!state.front.img && !state.back.img) {
            emptyEl.style.display = 'block';
            readyEl.style.display = 'none';
            return;
        }
        const fCan = buildCroppedCanvas('front');
        const bCan = buildCroppedCanvas('back');
        if (frontImgEl && fCan) frontImgEl.src = fCan.toDataURL('image/jpeg', 0.92);
        if (backImgEl && bCan) backImgEl.src = bCan.toDataURL('image/jpeg', 0.92);
        if (nameLbl) nameLbl.textContent = state.pvcFileName || 'PVC_Card.pdf';
        emptyEl.style.display = 'none';
        readyEl.style.display = 'flex';
    }

    window.selectTool5PvcPreset = function (presetKey) {
        state.pvcPreset = PVC_PRESET_BOXES[presetKey] ? presetKey : 'eaadhaar';
        const sel = document.getElementById('tool5PvcPresetSelect');
        if (sel && sel.value !== state.pvcPreset) sel.value = state.pvcPreset;
        document.querySelectorAll('.tool5-pvc-pill').forEach(btn => {
            const active = btn.getAttribute('data-preset') === state.pvcPreset;
            btn.style.borderColor = active ? '#18181b' : '#e4e4e7';
            btn.style.background = active ? '#18181b' : '#ffffff';
            btn.style.color = active ? '#ffffff' : '#3f3f46';
            btn.style.fontWeight = active ? '800' : '700';
        });
        if (state.front.img && state.back.img && state.front.isPvcPdf && state.back.isPvcPdf) {
            const cfg = PVC_PRESET_BOXES[state.pvcPreset];
            state.front.crop = { ...cfg.front };
            state.back.crop = { ...cfg.back };
            drawSideCanvas('front');
            drawSideCanvas('back');
            refreshTool5PvcPreview();
            scheduleLivePreview();
        }
    };

    async function openPdfDocWithPasswordPrompt(arrayBuf) {
        const pdfjs = await ensurePdfJs();
        let password = '';
        for (let attempt = 0; attempt < 4; attempt++) {
            try {
                const params = { data: new Uint8Array(arrayBuf.slice(0)) };
                if (password) params.password = password;
                return await pdfjs.getDocument(params).promise;
            } catch (err) {
                const isPwdErr = err && (err.name === 'PasswordException' || /password/i.test(String(err.message || '')));
                if (!isPwdErr) throw err;
                const promptText = attempt === 0
                    ? '🔒 இந்த PDF பாஸ்வேர்ட் பூட்டப்பட்டுள்ளது!\n\nபாஸ்வேர்டை உள்ளிடவும் (உதா: e-Aadhaar என்றால் பெயர் முதல் 4 எழுத்து CAPITAL + பிறந்த ஆண்டு: KUMR1995):'
                    : '❌ பாஸ்வேர்ட் தவறானது — மீண்டும் சரியான PDF பாஸ்வேர்டை உள்ளிடவும்:';
                const entered = window.prompt(promptText, '');
                if (!entered) throw new Error('பாஸ்வேர்ட் உள்ளிடப்படவில்லை — செயல்பாடு ரத்து செய்யப்பட்டது.');
                password = String(entered).trim();
            }
        }
        throw new Error('PDF பாஸ்வேர்ட் தவறானது.');
    }

    async function renderPdfPageToImage(pdfDoc, pageNum, scale = 2.6) {
        const page = await pdfDoc.getPage(pageNum);
        const vp = page.getViewport({ scale });
        const c = document.createElement('canvas');
        c.width = Math.round(vp.width);
        c.height = Math.round(vp.height);
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, c.width, c.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        const img = new Image();
        await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = c.toDataURL('image/png'); });
        return img;
    }

    function updateTool5ZoomLabel(side) {
        const lbl = document.getElementById(side === 'front' ? 'tool5FrontZoomLabel' : 'tool5BackZoomLabel');
        if (lbl) lbl.textContent = `${Math.round((state[side]?.zoom || 1) * 100)}%`;
    }

    window.zoomTool5Side = function (side, delta) {
        if (!state[side] || !state[side].img) return;
        const next = Math.max(1, Math.min(4, Math.round(((state[side].zoom || 1) + delta) * 100) / 100));
        if (next === state[side].zoom) return;
        state[side].zoom = next;
        updateTool5ZoomLabel(side);
        drawSideCanvas(side);
    };

    let _pdfJsPromise = null;
    async function ensurePdfJs() {
        if (window.pdfjsLib) {
            if (window.pdfjsLib.GlobalWorkerOptions) {
                window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.js';
            }
            return window.pdfjsLib;
        }
        if (!_pdfJsPromise) {
            _pdfJsPromise = new Promise((resolve, reject) => {
                const sc = document.createElement('script');
                sc.src = '/vendor/pdf.min.js';
                sc.onload = resolve;
                sc.onerror = () => { _pdfJsPromise = null; reject(new Error('PDF.js ஏற்ற முடியவில்லை')); };
                document.head.appendChild(sc);
            });
        }
        await _pdfJsPromise;
        if (window.pdfjsLib?.GlobalWorkerOptions) {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.min.js';
        }
        return window.pdfjsLib;
    }

    let _pdfLibPromise = null;
    async function ensurePdfLib() {
        if (window.PDFLib) return window.PDFLib;
        if (!_pdfLibPromise) {
            _pdfLibPromise = new Promise((resolve, reject) => {
                const sc = document.createElement('script');
                sc.src = '/vendor/pdf-lib.min.js';
                sc.onload = resolve;
                sc.onerror = () => { _pdfLibPromise = null; reject(new Error('PDF-Lib ஏற்ற முடியவில்லை')); };
                document.head.appendChild(sc);
            });
        }
        await _pdfLibPromise;
        return window.PDFLib;
    }

    function getRotatedCanvas(img, rotDeg) {
        const rad = ((rotDeg % 360) + 360) % 360;
        const swap = rad === 90 || rad === 270;
        const w = swap ? img.height : img.width;
        const h = swap ? img.width : img.height;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        ctx.translate(w / 2, h / 2);
        ctx.rotate((rad * Math.PI) / 180);
        ctx.drawImage(img, -img.width / 2, -img.height / 2);
        return c;
    }

    function drawSideCanvas(side) {
        const s = state[side];
        const canvasId = side === 'front' ? 'tool5FrontCanvas' : 'tool5BackCanvas';
        const canvas = document.getElementById(canvasId);
        if (!canvas || !s.img) return;
        const ctx = canvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        const cw = canvas.width;
        const ch = canvas.height;
        ctx.clearRect(0, 0, cw, ch);
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(0, 0, cw, ch);

        const rotCanvas = getRotatedCanvas(s.img, s.rot);
        const pad = 20;
        const z = Math.max(1, Number(s.zoom) || 1);
        const scale = Math.min((cw - pad * 2) / rotCanvas.width, (ch - pad * 2) / rotCanvas.height) * z;
        const dw = rotCanvas.width * scale;
        const dh = rotCanvas.height * scale;
        const focusX = z > 1 ? Math.max(0.05, Math.min(0.95, s.crop.x + s.crop.w / 2)) : 0.5;
        const focusY = z > 1 ? Math.max(0.05, Math.min(0.95, s.crop.y + s.crop.h / 2)) : 0.5;
        const dx = (cw / 2) - focusX * dw;
        const dy = (ch / 2) - focusY * dh;
        s.drawInfo = { dx, dy, dw, dh };

        ctx.drawImage(rotCanvas, dx, dy, dw, dh);

        const rx = dx + s.crop.x * dw;
        const ry = dy + s.crop.y * dh;
        const rw = s.crop.w * dw;
        const rh = s.crop.h * dh;

        ctx.fillStyle = 'rgba(15, 23, 42, 0.56)';
        ctx.fillRect(dx, dy, dw, Math.max(0, ry - dy));
        ctx.fillRect(dx, ry + rh, dw, Math.max(0, (dy + dh) - (ry + rh)));
        ctx.fillRect(dx, ry, Math.max(0, rx - dx), rh);
        ctx.fillRect(rx + rw, ry, Math.max(0, (dx + dw) - (rx + rw)), rh);

        ctx.strokeStyle = 'rgba(255,255,255,0.36)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(rx + rw / 3, ry); ctx.lineTo(rx + rw / 3, ry + rh);
        ctx.moveTo(rx + (2 * rw) / 3, ry); ctx.lineTo(rx + (2 * rw) / 3, ry + rh);
        ctx.moveTo(rx, ry + rh / 3); ctx.lineTo(rx + rw, ry + rh / 3);
        ctx.moveTo(rx, ry + (2 * rh) / 3); ctx.lineTo(rx + rw, ry + (2 * rh) / 3);
        ctx.stroke();

        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 3.5;
        ctx.strokeRect(rx, ry, rw, rh);

        const handles = [
            [rx, ry], [rx + rw / 2, ry], [rx + rw, ry],
            [rx + rw, ry + rh / 2], [rx + rw, ry + rh],
            [rx + rw / 2, ry + rh], [rx, ry + rh], [rx, ry + rh / 2]
        ];
        handles.forEach(([hx, hy]) => {
            ctx.fillStyle = '#10b981';
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.rect(hx - 9, hy - 9, 18, 18);
            ctx.fill();
            ctx.stroke();
        });
    }

    function detectHitHandle(side, px, py) {
        const s = state[side];
        if (!s.drawInfo) return null;
        const { dx, dy, dw, dh } = s.drawInfo;
        const rx = dx + s.crop.x * dw;
        const ry = dy + s.crop.y * dh;
        const rw = s.crop.w * dw;
        const rh = s.crop.h * dh;
        const pts = {
            nw: [rx, ry], n: [rx + rw / 2, ry], ne: [rx + rw, ry],
            e: [rx + rw, ry + rh / 2], se: [rx + rw, ry + rh],
            s: [rx + rw / 2, ry + rh], sw: [rx, ry + rh], w: [rx, ry + rh / 2]
        };
        for (const [k, [hx, hy]] of Object.entries(pts)) {
            if (Math.abs(px - hx) <= 26 && Math.abs(py - hy) <= 26) return k;
        }
        if (px >= rx && px <= rx + rw && py >= ry && py <= ry + rh) return 'move';
        return null;
    }

    function bindCanvasEvents(side) {
        const canvas = document.getElementById(side === 'front' ? 'tool5FrontCanvas' : 'tool5BackCanvas');
        if (!canvas || canvas.dataset.t5Bound === '1') return;
        canvas.dataset.t5Bound = '1';

        const toCoords = (e) => {
            const rect = canvas.getBoundingClientRect();
            return {
                px: ((e.clientX - rect.left) / rect.width) * canvas.width,
                py: ((e.clientY - rect.top) / rect.height) * canvas.height
            };
        };

        canvas.addEventListener('pointerdown', (e) => {
            if (!state[side].img || !state[side].drawInfo) return;
            const { px, py } = toCoords(e);
            const handle = detectHitHandle(side, px, py);
            if (!handle) return;
            e.preventDefault();
            canvas.setPointerCapture(e.pointerId);
            state.drag = { side, handle, startPx: px, startPy: py, origCrop: { ...state[side].crop } };
        });

        canvas.addEventListener('pointermove', (e) => {
            if (!state[side].img || !state[side].drawInfo) return;
            const { px, py } = toCoords(e);
            if (!state.drag || state.drag.side !== side) {
                const h = detectHitHandle(side, px, py);
                canvas.style.cursor = h === 'move' ? 'grab' : (h ? `${h}-resize` : 'default');
                return;
            }
            const { handle, startPx, startPy, origCrop } = state.drag;
            const { dw, dh } = state[side].drawInfo;
            const dxN = (px - startPx) / dw;
            const dyN = (py - startPy) / dh;
            let { x, y, w, h } = origCrop;
            const minS = 0.08;

            if (handle === 'move') {
                x = Math.max(0, Math.min(1 - w, x + dxN));
                y = Math.max(0, Math.min(1 - h, y + dyN));
            } else {
                if (handle.includes('e')) w = Math.max(minS, Math.min(1 - x, w + dxN));
                if (handle.includes('s')) h = Math.max(minS, Math.min(1 - y, h + dyN));
                if (handle.includes('w')) {
                    const nx = Math.max(0, Math.min(x + w - minS, x + dxN));
                    w = w + (x - nx);
                    x = nx;
                }
                if (handle.includes('n')) {
                    const ny = Math.max(0, Math.min(y + h - minS, y + dyN));
                    h = h + (y - ny);
                    y = ny;
                }
            }
            state[side].crop = { x, y, w, h };
            drawSideCanvas(side);
            scheduleLivePreview();
        });

        const endDrag = () => { state.drag = null; };
        canvas.addEventListener('pointerup', endDrag);
        canvas.addEventListener('pointercancel', endDrag);
        canvas.addEventListener('wheel', (e) => {
            if (!state[side].img) return;
            e.preventDefault();
            window.zoomTool5Side(side, e.deltaY < 0 ? 0.25 : -0.25);
        }, { passive: false });
    }

    function cropSideToCanvas(side) {
        const s = state[side];
        if (!s.img) return null;
        const rotC = getRotatedCanvas(s.img, s.rot);
        const sx = Math.max(0, Math.round(s.crop.x * rotC.width));
        const sy = Math.max(0, Math.round(s.crop.y * rotC.height));
        const sw = Math.max(20, Math.round(s.crop.w * rotC.width));
        const sh = Math.max(20, Math.round(s.crop.h * rotC.height));
        const out = document.createElement('canvas');
        out.width = Math.min(sw, rotC.width - sx);
        out.height = Math.min(sh, rotC.height - sy);
        out.getContext('2d').drawImage(rotC, sx, sy, out.width, out.height, 0, 0, out.width, out.height);
        return out;
    }

    function buildMergedCanvas() {
        const c1 = cropSideToCanvas('front');
        const c2 = cropSideToCanvas('back');
        if (!c1 && !c2) return null;
        const parts = [c1, c2].filter(Boolean);
        const pad = 28;
        const gap = parts.length === 2 ? 24 : 0;

        const out = document.createElement('canvas');
        const ctx = out.getContext('2d');

        if (parts.length === 1) {
            const p = parts[0];
            out.width = p.width + pad * 2;
            out.height = p.height + pad * 2;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, out.width, out.height);
            ctx.drawImage(p, pad, pad);
            return out;
        }

        if (state.layout === 'vertical') {
            const targetW = Math.min(1400, Math.max(c1.width, c2.width));
            const h1 = Math.round(c1.height * (targetW / c1.width));
            const h2 = Math.round(c2.height * (targetW / c2.width));
            out.width = targetW + pad * 2;
            out.height = h1 + h2 + gap + pad * 2;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, out.width, out.height);
            ctx.drawImage(c1, pad, pad, targetW, h1);
            ctx.drawImage(c2, pad, pad + h1 + gap, targetW, h2);
        } else {
            const targetH = Math.min(900, Math.max(c1.height, c2.height));
            const w1 = Math.round(c1.width * (targetH / c1.height));
            const w2 = Math.round(c2.width * (targetH / c2.height));
            out.width = w1 + w2 + gap + pad * 2;
            out.height = targetH + pad * 2;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, out.width, out.height);
            ctx.drawImage(c1, pad, pad, w1, targetH);
            ctx.drawImage(c2, pad + w1 + gap, pad, w2, targetH);
        }
        return out;
    }

    function canvasToJpegBlob(canvas, quality) {
        return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    }

    async function encodeMergedToTargetKb(mergedCanvas, maxKb) {
        const targetBytes = Math.max(20, Number(maxKb || 200)) * 1024;
        let working = mergedCanvas;
        let bestBlob = null;

        for (let scaleStep = 0; scaleStep < 8; scaleStep++) {
            let low = 0.35;
            let high = 0.94;
            let stepBest = null;

            for (let i = 0; i < 6; i++) {
                const q = (low + high) / 2;
                const b = await canvasToJpegBlob(working, q);
                if (b && b.size <= targetBytes) {
                    stepBest = b;
                    low = q;
                } else {
                    high = q;
                }
            }
            if (!stepBest) {
                const floorBlob = await canvasToJpegBlob(working, 0.35);
                if (floorBlob && floorBlob.size <= targetBytes) stepBest = floorBlob;
                else bestBlob = floorBlob;
            }
            if (stepBest) {
                return { blob: stepBest, width: working.width, height: working.height };
            }
            const nextC = document.createElement('canvas');
            nextC.width = Math.max(260, Math.round(working.width * 0.86));
            nextC.height = Math.max(180, Math.round(working.height * 0.86));
            nextC.getContext('2d').drawImage(working, 0, 0, nextC.width, nextC.height);
            working = nextC;
        }
        return { blob: bestBlob, width: working.width, height: working.height };
    }

    async function updateLivePreviewNow() {
        const merged = buildMergedCanvas();
        const actionsRow = document.getElementById('tool5ActionButtonsRow');
        const badge = document.getElementById('tool5LiveSizeBadge');
        if (!merged) {
            if (actionsRow) actionsRow.style.display = 'none';
            if (badge) { badge.style.display = 'none'; badge.textContent = ''; }
            return;
        }
        if (actionsRow) actionsRow.style.display = 'flex';
        const kb = getTargetKb();
        const { blob, width, height } = await encodeMergedToTargetKb(merged, kb);
        if (badge && blob) {
            const kbActual = (blob.size / 1024).toFixed(1);
            badge.style.display = 'inline-block';
            badge.textContent = `~${kbActual} KB`;
        }
    }

    function scheduleLivePreview() {
        clearTimeout(state.previewTimer);
        state.previewTimer = setTimeout(() => { updateLivePreviewNow().catch(() => {}); }, 160);
    }

    function getTargetKb() {
        const inp = document.getElementById('tool5TargetKbInput');
        const raw = Number(inp ? inp.value : state.targetKb);
        const clamped = Math.max(20, Math.min(5000, isNaN(raw) ? 200 : raw));
        state.targetKb = clamped;
        return clamped;
    }

    async function loadFileIntoImage(file) {
        if (!file) return null;
        if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '')) {
            const buf = await file.arrayBuffer();
            const pdf = await openPdfDocWithPasswordPrompt(buf);
            return await renderPdfPageToImage(pdf, 1, 2.2);
        }
        const url = URL.createObjectURL(file);
        const img = new Image();
        try {
            await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
            return img;
        } finally {
            URL.revokeObjectURL(url);
        }
    }

    window.handleTool5PvcPdfUpload = async function (inputOrFile) {
        const file = inputOrFile instanceof File ? inputOrFile : (inputOrFile?.files?.[0] || null);
        if (!file) return;
        const btn = document.getElementById('btnTool5PvcPdfUpload');
        const resBox = document.getElementById('tool5ResultBox');
        const origHtml = btn ? btn.innerHTML : '';
        if (resBox) resBox.innerHTML = '';
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> கட் ஆகிறது...'; }

        try {
            const buf = await file.arrayBuffer();
            const pdf = await openPdfDocWithPasswordPrompt(buf);
            const numPages = pdf.numPages || 1;
            const presetKey = state.pvcPreset || 'eaadhaar';
            const cfg = PVC_PRESET_BOXES[presetKey] || PVC_PRESET_BOXES.eaadhaar;

            const page1Img = await renderPdfPageToImage(pdf, 1, 2.8);
            let page2Img = page1Img;
            let useTwoPageAutoCrop = false;
            if (presetKey === 'voter2p' && numPages >= 2) {
                page2Img = await renderPdfPageToImage(pdf, 2, 2.8);
                useTwoPageAutoCrop = true;
            }

            state.front.img = page1Img;
            state.front.rot = 0;
            state.front.zoom = useTwoPageAutoCrop ? 1 : 1.75;
            state.front.name = `${file.name}_front`;
            state.front.isPvcPdf = !useTwoPageAutoCrop;

            state.back.img = page2Img;
            state.back.rot = 0;
            state.back.zoom = useTwoPageAutoCrop ? 1 : 1.75;
            state.back.name = `${file.name}_back`;
            state.back.isPvcPdf = !useTwoPageAutoCrop;

            if (useTwoPageAutoCrop) {
                applySmartAutoCropSide('front');
                applySmartAutoCropSide('back');
            } else {
                state.front.crop = { ...cfg.front };
                state.back.crop = { ...cfg.back };
            }

            state.pvcFileName = file.name || `${cfg.label}.pdf`;
            ['front', 'back'].forEach(side => {
                updateTool5ZoomLabel(side);
                const emptyEl = document.getElementById(side === 'front' ? 'tool5FrontEmpty' : 'tool5BackEmpty');
                const stageEl = document.getElementById(side === 'front' ? 'tool5FrontStage' : 'tool5BackStage');
                if (emptyEl) emptyEl.style.display = 'none';
                if (stageEl) stageEl.style.display = 'flex';
                bindCanvasEvents(side);
                drawSideCanvas(side);
            });
            refreshTool5PvcPreview();
            scheduleLivePreview();

            if (typeof window.trackEsevaUsage === 'function') window.trackEsevaUsage('TOOL5_PVC_AUTO_CUT', 'TOOL', { preset: presetKey });
            if (typeof window.showInAppToast === 'function') {
                window.showInAppToast(`✅ ${cfg.label} தானாக முன்+பின் கட் ஆனது! தேவைப்பட்டால் ஓரத்தை நகர்த்தி "🪪 PVC / A4 பிரிண்ட்" அழுத்தவும்.`);
            }
        } catch (err) {
            if (resBox) resBox.innerHTML = `<div style="color:#dc2626;font-size:12px;font-weight:700;">⚠️ ${err.message || 'PDF கட் செய்ய முடியவில்லை'}</div>`;
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = origHtml; }
            if (inputOrFile && inputOrFile.value !== undefined) inputOrFile.value = '';
        }
    };

    function applySmartAutoCropSide(side) {
        const s = state[side];
        const badge = document.getElementById(side === 'front' ? 'tool5FrontAutoBadge' : 'tool5BackAutoBadge');
        if (!s || !s.img) return false;
        if (window.SmartAutoCrop) {
            const det = window.SmartAutoCrop.detectDocumentBounds(s.img, s.rot);
            s.crop = { x: det.x, y: det.y, w: det.w, h: det.h };
            if (badge) badge.style.display = det.detected ? 'inline-block' : 'none';
            return Boolean(det.detected);
        }
        s.crop = { x: 0.03, y: 0.03, w: 0.94, h: 0.94 };
        if (badge) badge.style.display = 'none';
        return false;
    }

    async function setSideFile(side, file) {
        if (state.mode !== 'manual') window.switchTool5Mode('manual');
        const resBox = document.getElementById('tool5ResultBox');
        if (resBox) resBox.innerHTML = '';
        const img = await loadFileIntoImage(file);
        if (!img) return;
        state[side].img = img;
        state[side].rot = 0;
        state[side].zoom = 1;
        state[side].name = file.name || `${side}.jpg`;
        updateTool5ZoomLabel(side);
        applySmartAutoCropSide(side);
        const emptyEl = document.getElementById(side === 'front' ? 'tool5FrontEmpty' : 'tool5BackEmpty');
        const stageEl = document.getElementById(side === 'front' ? 'tool5FrontStage' : 'tool5BackStage');
        if (emptyEl) emptyEl.style.display = 'none';
        if (stageEl) stageEl.style.display = 'flex';
        bindCanvasEvents(side);
        drawSideCanvas(side);
        scheduleLivePreview();
    }

    window.autoCropTool5Side = function (side) {
        if (!state[side] || !state[side].img) return;
        const hit = applySmartAutoCropSide(side);
        drawSideCanvas(side);
        scheduleLivePreview();
        if (typeof showInAppToast === 'function') {
            showInAppToast(hit ? '✨ கார்டு ஓரங்கள் தானாகக் கண்டறியப்பட்டன!' : '📐 முழு கார்டும் ஏற்கனவே சரியாக உள்ளது.');
        }
    };

    window.openTool5ZoomCrop = function (side) {
        if (!state[side] || !state[side].img || !window.SmartAutoCrop) return;
        window.SmartAutoCrop.openZoomModal({
            title: side === 'front' ? '🔍 1. முன் பக்கம் (Front) — முழுத் திரை கிராப்' : '🔍 2. பின் பக்கம் (Back) — முழுத் திரை கிராப்',
            img: state[side].img,
            rotDeg: state[side].rot,
            mode: 'document',
            aspectRatio: null,
            cropNorm: { ...state[side].crop },
            onApply: (newNorm) => {
                state[side].crop = { ...newNorm };
                drawSideCanvas(side);
                scheduleLivePreview();
            }
        });
    };

    window.handleTool5SideFile = async function (side, inputOrFile) {
        const file = inputOrFile instanceof File ? inputOrFile : (inputOrFile?.files?.[0] || null);
        if (!file) return;
        try {
            await setSideFile(side, file);
        } catch (e) {
            if (typeof window.reportSilentAppError === 'function') window.reportSilentAppError('TOOL5_FRONT_BACK_MERGE', 'TOOL_ERROR', e?.message || String(e), 'FILE_LOAD');
            const box = document.getElementById('tool5ResultBox');
            if (box) box.innerHTML = `<div style="color:#dc2626;font-size:12px;font-weight:700;">⚠️ கோப்பைப் படிக்க முடியவில்லை: ${e.message}</div>`;
        }
        if (inputOrFile && inputOrFile.value !== undefined) inputOrFile.value = '';
    };

    window.pasteTool5Side = async function (side) {
        try {
            if (navigator.clipboard && typeof navigator.clipboard.read === 'function') {
                const items = await navigator.clipboard.read();
                for (const item of items) {
                    const imgType = (item.types || []).find(t => /^image\//i.test(t));
                    if (imgType) {
                        const blob = await item.getType(imgType);
                        const f = new File([blob], `Paste_${side}.png`, { type: imgType });
                        await setSideFile(side, f);
                        return;
                    }
                }
            }
            const box = document.getElementById('tool5ResultBox');
            if (box) box.innerHTML = '<div style="color:#b45309;font-size:12px;font-weight:700;">💡 கிளிப்போர்டில் படம் இல்லை — முதலில் படத்தை Copy செய்துவிட்டு ஒட்டுங்கள்!</div>';
        } catch (_) {}
    };

    window.rotateTool5Side = function (side, delta) {
        if (!state[side].img) return;
        state[side].rot = ((state[side].rot + delta) % 360 + 360) % 360;
        applySmartAutoCropSide(side);
        drawSideCanvas(side);
        scheduleLivePreview();
    };

    window.resetTool5Crop = function (side) {
        if (!state[side].img) return;
        state[side].zoom = 1;
        updateTool5ZoomLabel(side);
        state[side].crop = { x: 0, y: 0, w: 1, h: 1 };
        drawSideCanvas(side);
        scheduleLivePreview();
    };

    window.setTool5Layout = function (layout) {
        state.layout = layout === 'vertical' ? 'vertical' : 'horizontal';
        const btnH = document.getElementById('btnTool5LayoutH');
        const btnV = document.getElementById('btnTool5LayoutV');
        if (btnH) {
            btnH.style.borderColor = state.layout === 'horizontal' ? '#18181b' : '#e4e4e7';
            btnH.style.background = state.layout === 'horizontal' ? '#18181b' : '#ffffff';
            btnH.style.color = state.layout === 'horizontal' ? '#ffffff' : '#3f3f46';
            btnH.style.fontWeight = state.layout === 'horizontal' ? '800' : '700';
        }
        if (btnV) {
            btnV.style.borderColor = state.layout === 'vertical' ? '#18181b' : '#e4e4e7';
            btnV.style.background = state.layout === 'vertical' ? '#18181b' : '#ffffff';
            btnV.style.color = state.layout === 'vertical' ? '#ffffff' : '#3f3f46';
            btnV.style.fontWeight = state.layout === 'vertical' ? '800' : '700';
        }
        scheduleLivePreview();
    };

    window.swapTool5Sides = function () {
        const tmp = state.front;
        state.front = state.back;
        state.back = tmp;
        ['front', 'back'].forEach(side => {
            const emptyEl = document.getElementById(side === 'front' ? 'tool5FrontEmpty' : 'tool5BackEmpty');
            const stageEl = document.getElementById(side === 'front' ? 'tool5FrontStage' : 'tool5BackStage');
            if (state[side].img) {
                if (emptyEl) emptyEl.style.display = 'none';
                if (stageEl) stageEl.style.display = 'flex';
                drawSideCanvas(side);
            } else {
                if (emptyEl) emptyEl.style.display = 'block';
                if (stageEl) stageEl.style.display = 'none';
            }
        });
        scheduleLivePreview();
    };

    window.clearTool5Side = function (side) {
        if (side !== 'front' && side !== 'back') return;
        state[side] = { img: null, rot: 0, zoom: 1, crop: { x: 0.04, y: 0.04, w: 0.92, h: 0.92 }, name: '', drawInfo: null };
        updateTool5ZoomLabel(side);
        const cap = side === 'front' ? 'Front' : 'Back';
        const e = document.getElementById(`tool5${cap}Empty`);
        const s = document.getElementById(`tool5${cap}Stage`);
        const inp = document.getElementById(`tool5${cap}Input`);
        if (e) e.style.display = 'block';
        if (s) s.style.display = 'none';
        if (inp) inp.value = '';
        const resBox = document.getElementById('tool5ResultBox');
        if (resBox) resBox.innerHTML = '';
        scheduleLivePreview();
        if (typeof showInAppToast === 'function') {
            showInAppToast(side === 'front' ? '🗑️ முன் பக்கப் படம் நீக்கப்பட்டது.' : '🗑️ பின் பக்கப் படம் நீக்கப்பட்டது.');
        }
    };

    window.clearTool5Merge = function () {
        state.front = { img: null, rot: 0, zoom: 1, crop: { x: 0.04, y: 0.04, w: 0.92, h: 0.92 }, name: '', drawInfo: null };
        state.back = { img: null, rot: 0, zoom: 1, crop: { x: 0.04, y: 0.04, w: 0.92, h: 0.92 }, name: '', drawInfo: null };
        state.pvcFileName = '';
        ['Front', 'Back'].forEach(p => {
            const e = document.getElementById(`tool5${p}Empty`);
            const s = document.getElementById(`tool5${p}Stage`);
            if (e) e.style.display = 'block';
            if (s) s.style.display = 'none';
        });
        refreshTool5PvcPreview();
        const resBox = document.getElementById('tool5ResultBox');
        if (resBox) resBox.innerHTML = '';
        scheduleLivePreview();
    };

    window.setTool5TargetKb = function (kb, btnEl) {
        state.targetKb = kb;
        const inp = document.getElementById('tool5TargetKbInput');
        if (inp) inp.value = String(kb);
        document.querySelectorAll('.tool5-kb-pill').forEach(b => {
            b.style.borderColor = '#e4e4e7';
            b.style.background = '#ffffff';
            b.style.color = '#3f3f46';
            b.style.fontWeight = '700';
        });
        if (btnEl) {
            btnEl.style.borderColor = '#18181b';
            btnEl.style.background = '#18181b';
            btnEl.style.color = '#ffffff';
            btnEl.style.fontWeight = '800';
        }
        scheduleLivePreview();
    };

    window.onTool5TargetKbTyped = function () {
        document.querySelectorAll('.tool5-kb-pill').forEach(b => {
            b.style.borderColor = '#cbd5e1';
            b.style.background = '#ffffff';
            b.style.color = '#334155';
        });
        scheduleLivePreview();
    };

    async function saveBlobDownload(blob, filename) {
        if (window.esevaDesktopBridge && typeof window.esevaDesktopBridge.saveFileDirect === 'function') {
            try {
                const base64Data = await new Promise((resolve, reject) => {
                    const r = new FileReader();
                    r.onloadend = () => resolve(r.result);
                    r.onerror = reject;
                    r.readAsDataURL(blob);
                });
                const res = await window.esevaDesktopBridge.saveFileDirect({ base64Data, filename });
                if (res && res.success) return true;
            } catch (_) {}
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 800);
        return true;
    }

    window.downloadTool5Merged = async function (fmt) {
        const resBox = document.getElementById('tool5ResultBox');
        const merged = buildMergedCanvas();
        if (!merged) {
            if (resBox) resBox.innerHTML = '<div style="color:#dc2626;font-size:12px;font-weight:700;">⚠️ முதலில் முன் &amp; பின் படங்களை அப்லோட் செய்யவும்!</div>';
            return;
        }
        const targetKb = getTargetKb();
        const btn = document.getElementById(fmt === 'pdf' ? 'btnTool5DownloadPdf' : 'btnTool5DownloadJpg');
        const origHtml = btn ? btn.innerHTML : '';
        if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> தயாராகிறது...'; }

        try {
            if (fmt === 'pdf') {
                const PDFLib = await ensurePdfLib();
                const jpgBudgetKb = Math.max(14, targetKb - 8);
                const { blob: jpgBlob, width, height } = await encodeMergedToTargetKb(merged, jpgBudgetKb);
                const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
                const pdfDoc = await PDFLib.PDFDocument.create();
                const embedded = await pdfDoc.embedJpg(jpgBytes);
                const isWide = width >= height;
                const pageW = isWide ? 841.89 : 595.28;
                const pageH = isWide ? 595.28 : 841.89;
                const margin = 24;
                const sc = Math.min((pageW - margin * 2) / width, (pageH - margin * 2) / height);
                const drawW = width * sc;
                const drawH = height * sc;
                const page = pdfDoc.addPage([pageW, pageH]);
                page.drawImage(embedded, {
                    x: (pageW - drawW) / 2,
                    y: (pageH - drawH) / 2,
                    width: drawW,
                    height: drawH
                });
                const pdfBytes = await pdfDoc.save();
                const pdfBlob = new Blob([pdfBytes], { type: 'application/pdf' });
                const fileName = `eSevaDraft_Merged_FrontBack_${targetKb}KB.pdf`;
                await saveBlobDownload(pdfBlob, fileName);
                if (typeof window.trackEsevaUsage === 'function') window.trackEsevaUsage('TOOL5_FRONT_BACK_MERGE_PDF', 'TOOL');
                if (resBox) {
                    resBox.innerHTML = `
                        <div style="background:#f0fdf4; border:1.5px solid #86efac; border-radius:10px; padding:12px 14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                            <div>
                                <div style="font-size:13px; font-weight:800; color:#065f46;">✅ PDF பதிவிறக்கப்பட்டது: ${fileName} (${(pdfBlob.size / 1024).toFixed(1)} KB • ${width}×${height}px)</div>
                                <div style="font-size:11px; color:#15803d; margin-top:2px;">📥 Downloads-ல் சேமிக்கப்பட்டது • தேவைப்பட்டால் கீழே பிரிண்ட் / Copy செய்யலாம்.</div>
                            </div>
                            <div style="display:flex; gap:6px; flex-wrap:wrap;">
                                <button type="button" id="btnTool5PrintIdCardA4" onclick="printTool5IdCardA4()" style="height:32px; padding:0 11px; background:#18181b; color:#fff; border:none; border-radius:6px; font-size:11.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:5px;"><i class="fa-solid fa-id-card"></i> ID கார்டு A4 பிரிண்ட்</button>
                                <button type="button" onclick="printTool5Merged()" style="height:32px; padding:0 11px; background:#fff; border:1px solid #d4d4d8; color:#18181b; border-radius:6px; font-size:11.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:5px;"><i class="fa-solid fa-print"></i> பிரிண்ட்</button>
                                <button type="button" onclick="copyTool5Merged()" style="height:32px; padding:0 10px; background:#fff; border:1px solid #d4d4d8; color:#18181b; border-radius:6px; font-size:11.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:5px;"><i class="fa-regular fa-copy"></i> Copy</button>
                            </div>
                        </div>
                    `;
                    if (typeof window.scrollToToolResult === 'function') window.scrollToToolResult(resBox);
                }
            } else {
                const { blob, width, height } = await encodeMergedToTargetKb(merged, targetKb);
                const fileName = `eSevaDraft_Merged_FrontBack_${targetKb}KB.jpg`;
                await saveBlobDownload(blob, fileName);
                if (typeof window.trackEsevaUsage === 'function') window.trackEsevaUsage('TOOL5_FRONT_BACK_MERGE_JPG', 'TOOL');
                if (resBox) {
                    resBox.innerHTML = `
                        <div style="background:#f0fdf4; border:1.5px solid #86efac; border-radius:10px; padding:12px 14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                            <div>
                                <div style="font-size:13px; font-weight:800; color:#065f46;">✅ JPG பதிவிறக்கப்பட்டது: ${fileName} (${(blob.size / 1024).toFixed(1)} KB • ${width}×${height}px)</div>
                                <div style="font-size:11px; color:#15803d; margin-top:2px;">📥 Downloads-ல் சேமிக்கப்பட்டது • தேவைப்பட்டால் கீழே பிரிண்ட் / Copy செய்யலாம்.</div>
                            </div>
                            <div style="display:flex; gap:6px; flex-wrap:wrap;">
                                <button type="button" id="btnTool5PrintIdCardA4" onclick="printTool5IdCardA4()" style="height:32px; padding:0 11px; background:#18181b; color:#fff; border:none; border-radius:6px; font-size:11.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:5px;"><i class="fa-solid fa-id-card"></i> ID கார்டு A4 பிரிண்ட்</button>
                                <button type="button" onclick="printTool5Merged()" style="height:32px; padding:0 11px; background:#fff; border:1px solid #d4d4d8; color:#18181b; border-radius:6px; font-size:11.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:5px;"><i class="fa-solid fa-print"></i> பிரிண்ட்</button>
                                <button type="button" onclick="copyTool5Merged()" style="height:32px; padding:0 10px; background:#fff; border:1px solid #d4d4d8; color:#18181b; border-radius:6px; font-size:11.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:5px;"><i class="fa-regular fa-copy"></i> Copy</button>
                            </div>
                        </div>
                    `;
                    if (typeof window.scrollToToolResult === 'function') window.scrollToToolResult(resBox);
                }
            }
        } catch (err) {
            if (typeof window.reportSilentAppError === 'function') window.reportSilentAppError('TOOL5_FRONT_BACK_MERGE', 'TOOL_ERROR', err?.message || String(err), 'MERGE_EXPORT');
            if (resBox) resBox.innerHTML = `<div style="color:#dc2626;font-size:12px;font-weight:700;">⚠️ பிழை: ${err.message}</div>`;
        } finally {
            if (btn) { btn.disabled = false; btn.innerHTML = origHtml; }
        }
    };

    window.printTool5Merged = async function () {
        const merged = buildMergedCanvas();
        if (!merged) {
            const resBox = document.getElementById('tool5ResultBox');
            if (resBox) resBox.innerHTML = '<div style="color:#dc2626;font-size:12px;font-weight:700;">⚠️ முதலில் முன் &amp; பின் படங்களை அப்லோட் செய்யவும்!</div>';
            return;
        }
        const dataUrl = merged.toDataURL('image/jpeg', 0.95);
        if (typeof window.printToolOutput === 'function') {
            await window.printToolOutput(dataUrl, 'eSevaDraft_FrontBack_Merged.jpg');
        }
    };

    window.printTool5IdCardA4 = async function () {
        const c1 = cropSideToCanvas('front');
        const c2 = cropSideToCanvas('back');
        if (!c1 && !c2) {
            const resBox = document.getElementById('tool5ResultBox');
            if (resBox) resBox.innerHTML = '<div style="color:#dc2626;font-size:12px;font-weight:700;">⚠️ முதலில் முன் &amp; பின் கார்டு படங்களை அப்லோட் செய்யவும்!</div>';
            return;
        }
        const fUrl = c1 ? c1.toDataURL('image/jpeg', 0.96) : null;
        const bUrl = c2 ? c2.toDataURL('image/jpeg', 0.96) : null;
        if (typeof window.printIdCardExactA4 === 'function') {
            await window.printIdCardExactA4(fUrl, bUrl);
        }
    };

    window.copyTool5Merged = async function () {
        const merged = buildMergedCanvas();
        if (!merged) {
            const resBox = document.getElementById('tool5ResultBox');
            if (resBox) resBox.innerHTML = '<div style="color:#dc2626;font-size:12px;font-weight:700;">⚠️ முதலில் முன் &amp; பின் படங்களை அப்லோட் செய்யவும்!</div>';
            return;
        }
        const dataUrl = merged.toDataURL('image/jpeg', 0.93);
        if (typeof window.copyToolOutputToClipboard === 'function') {
            await window.copyToolOutputToClipboard(dataUrl, 'eSevaDraft_FrontBack_Merged.jpg');
        }
    };

    window.initTool5MergeTool = function () {
        bindCanvasEvents('front');
        bindCanvasEvents('back');
        if (state.front.img) drawSideCanvas('front');
        if (state.back.img) drawSideCanvas('back');
    };
})(window);
