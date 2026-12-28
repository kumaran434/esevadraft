/**
 * public/js/modules/smart_auto_crop.js
 * Offline Instant Smart Auto-Crop (Document Edges + Portrait/Face Framing)
 * & Fullscreen 90%-Viewport Zoom Crop Modal for Tool 2, Tool 3, and Tool 5.
 * Zero API cost (<30ms pure-JS Canvas analysis), 100% non-destructive.
 */
(function (window) {
    'use strict';

    function makeRotatedCanvas(img, rotDeg, maxDim) {
        const rot = ((Number(rotDeg) || 0) % 360 + 360) % 360;
        const swap = (rot === 90 || rot === 270);
        const srcW = swap ? img.height : img.width;
        const srcH = swap ? img.width : img.height;
        const scale = maxDim ? Math.min(1, maxDim / Math.max(srcW, srcH)) : 1;
        const w = Math.max(16, Math.round(srcW * scale));
        const h = Math.max(16, Math.round(srcH * scale));

        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.rotate((rot * Math.PI) / 180);
        if (swap) {
            ctx.drawImage(img, -h / 2, -w / 2, h, w);
        } else {
            ctx.drawImage(img, -w / 2, -h / 2, w, h);
        }
        ctx.restore();
        return { canvas: c, w, h, srcW, srcH };
    }

    function median(arr) {
        if (!arr.length) return 0;
        const sorted = arr.slice().sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    }

    function clampNormBox(box) {
        const x = Math.max(0, Math.min(0.92, Number(box.x) || 0));
        const y = Math.max(0, Math.min(0.92, Number(box.y) || 0));
        const w = Math.max(0.08, Math.min(1 - x, Number(box.w) || 1));
        const h = Math.max(0.08, Math.min(1 - y, Number(box.h) || 1));
        return { x, y, w, h };
    }

    function sampleEdgeBackground(data, w, h) {
        const rs = [], gs = [], bs = [];
        const stepX = Math.max(1, Math.floor(w / 16));
        const stepY = Math.max(1, Math.floor(h / 16));
        const pushPx = (px, py) => {
            const idx = (py * w + px) * 4;
            rs.push(data[idx]);
            gs.push(data[idx + 1]);
            bs.push(data[idx + 2]);
        };
        const m = Math.max(1, Math.min(4, Math.floor(Math.min(w, h) * 0.02)));
        for (let x = m; x < w - m; x += stepX) {
            pushPx(x, m);
            pushPx(x, h - 1 - m);
        }
        for (let y = m; y < h - m; y += stepY) {
            pushPx(m, y);
            pushPx(w - 1 - m, y);
        }
        const bgR = median(rs);
        const bgG = median(gs);
        const bgB = median(bs);
        let spreadSum = 0;
        for (let i = 0; i < rs.length; i++) {
            spreadSum += Math.abs(rs[i] - bgR) + Math.abs(gs[i] - bgG) + Math.abs(bs[i] - bgB);
        }
        const avgSpread = rs.length ? spreadSum / rs.length : 12;
        return { bgR, bgG, bgB, avgSpread };
    }

    /**
     * Detect tight document / ID card bounding box (normalized 0..1 on rotated image).
     * Works on white A4 scans, colored/wooden table photos, and bordered smart cards.
     */
    function detectDocumentBounds(img, rotDeg) {
        try {
            if (!img || !img.width || !img.height) {
                return { x: 0.02, y: 0.02, w: 0.96, h: 0.96, detected: false, method: 'fallback' };
            }
            const { canvas, w, h } = makeRotatedCanvas(img, rotDeg, 260);
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            const imgData = ctx.getImageData(0, 0, w, h);
            const d = imgData.data;

            const { bgR, bgG, bgB, avgSpread } = sampleEdgeBackground(d, w, h);
            // Only auto-trim when the outer border is genuinely uniform (e.g. clean white A4 scan, e-Aadhaar PDF, or solid studio backdrop).
            // Never guess on textured wooden tables / cluttered backgrounds!
            const isCleanUniformBg = (avgSpread < 16);
            if (!isCleanUniformBg) {
                return { x: 0.02, y: 0.02, w: 0.96, h: 0.96, detected: false, method: 'textured_bg_skip' };
            }
            const isCleanPaperBg = (bgR > 215 && bgG > 215 && bgB > 215);
            const colorThresh = isCleanPaperBg ? 32 : 40;

            const rowHits = new Float32Array(h);
            const colHits = new Float32Array(w);
            const lum = new Uint8Array(w * h);
            for (let i = 0, p = 0; p < w * h; i += 4, p++) {
                lum[p] = (d[i] * 77 + d[i + 1] * 150 + d[i + 2] * 29) >> 8;
            }

            for (let y = 1; y < h - 1; y++) {
                let rCount = 0;
                const rowOff = y * w;
                for (let x = 1; x < w - 1; x++) {
                    const p = rowOff + x;
                    const idx = p * 4;
                    const dist = Math.abs(d[idx] - bgR) + Math.abs(d[idx + 1] - bgG) + Math.abs(d[idx + 2] - bgB);
                    const gx = Math.abs(lum[p + 1] - lum[p - 1]);
                    const gy = Math.abs(lum[p + w] - lum[p - w]);
                    const isFg = (dist > colorThresh) || (gx + gy > (isCleanPaperBg ? 36 : 52));
                    if (isFg) {
                        rCount++;
                        colHits[x]++;
                    }
                }
                rowHits[y] = rCount / w;
            }
            for (let x = 0; x < w; x++) colHits[x] /= h;

            // Smooth 1D profiles (3-tap window) to ignore single-pixel noise
            const smooth = (arr) => {
                const out = new Float32Array(arr.length);
                for (let i = 0; i < arr.length; i++) {
                    const a = arr[Math.max(0, i - 1)];
                    const b = arr[i];
                    const c = arr[Math.min(arr.length - 1, i + 1)];
                    out[i] = (a + b * 2 + c) / 4;
                }
                return out;
            };
            const sRow = smooth(rowHits);
            const sCol = smooth(colHits);

            const densityMin = isCleanPaperBg ? 0.032 : 0.055;
            let top = 0, bottom = h - 1, left = 0, right = w - 1;
            while (top < h - 1 && sRow[top] < densityMin) top++;
            while (bottom > top && sRow[bottom] < densityMin) bottom--;
            while (left < w - 1 && sCol[left] < densityMin) left++;
            while (right > left && sCol[right] < densityMin) right--;

            const boxW = (right - left + 1) / w;
            const boxH = (bottom - top + 1) / h;
            const areaRatio = boxW * boxH;

            // Sanity checks: reject collapsed detections or already-full images
            if (boxW < 0.16 || boxH < 0.14 || areaRatio < 0.07) {
                return { x: 0.02, y: 0.02, w: 0.96, h: 0.96, detected: false, method: 'fallback' };
            }
            if (areaRatio > 0.94) {
                return { x: 0.015, y: 0.015, w: 0.97, h: 0.97, detected: false, method: 'already_tight' };
            }

            // Add clean 1.5% breathing margin so no text or rounded card corner is clipped
            const padX = 0.015;
            const padY = 0.015;
            const nx = Math.max(0, (left / w) - padX);
            const ny = Math.max(0, (top / h) - padY);
            const nw = Math.min(1 - nx, boxW + padX * 2);
            const nh = Math.min(1 - ny, boxH + padY * 2);

            return { ...clampNormBox({ x: nx, y: ny, w: nw, h: nh }), detected: true, method: 'edge_trim' };
        } catch (_) {
            return { x: 0.02, y: 0.02, w: 0.96, h: 0.96, detected: false, method: 'error_fallback' };
        }
    }

    /**
     * Fit a box centered around (cx, cy) with desired width/height and optional aspectRatio
     * (aspectRatio is in real pixel units: realW / realH, converted to normalized coords via imgAspect).
     */
    function buildAspectAwareNormBox(cx, cy, normW, normH, imgW, imgH, targetAspect) {
        const imgAspect = imgW / Math.max(1, imgH);
        let w = Math.max(0.14, Math.min(0.98, normW));
        let h = Math.max(0.14, Math.min(0.98, normH));

        if (targetAspect && targetAspect > 0) {
            // Since (w * imgW) / (h * imgH) = targetAspect => w / h = targetAspect / imgAspect
            const normRatio = targetAspect / imgAspect;
            w = h * normRatio;
            if (w > 0.96) {
                w = 0.96;
                h = w / normRatio;
            }
            if (h > 0.96) {
                h = 0.96;
                w = h * normRatio;
            }
        }

        let x = cx - w / 2;
        let y = cy - h / 2;
        if (x < 0) x = 0;
        if (y < 0) y = 0;
        if (x + w > 1) x = Math.max(0, 1 - w);
        if (y + h > 1) y = Math.max(0, 1 - h);
        return clampNormBox({ x, y, w, h });
    }

    /**
     * Detect Portrait / Face & Shoulders framing (normalized 0..1 on rotated image).
     * Pass 1: Chromium native FaceDetector (if available)
     * Pass 2: YCbCr Indian-skin-tone upper-body face cluster + studio background trim
     */
    async function detectPortraitBounds(img, rotDeg, targetAspect) {
        try {
            if (!img || !img.width || !img.height) {
                return { x: 0.1, y: 0.06, w: 0.8, h: 0.88, detected: false, method: 'fallback' };
            }
            const { canvas, w, h, srcW, srcH } = makeRotatedCanvas(img, rotDeg, 240);
            const effectiveAspect = targetAspect || (200 / 230); // Passport / TNPDS framing

            // Pass 1: Hardware FaceDetector API (Chromium / Electron)
            if (typeof window.FaceDetector === 'function') {
                try {
                    const fd = new window.FaceDetector({ fastMode: true, maxDetectedFaces: 3 });
                    const faces = await fd.detect(canvas);
                    if (faces && faces.length > 0) {
                        faces.sort((a, b) => (b.boundingBox.width * b.boundingBox.height) - (a.boundingBox.width * a.boundingBox.height));
                        const f = faces[0].boundingBox;
                        const fx = f.x / w;
                        const fy = f.y / h;
                        const fw = f.width / w;
                        const fh = f.height / h;
                        const cx = fx + fw / 2;
                        const cropH = Math.min(0.95, Math.max(0.32, fh * 2.3));
                        const topY = Math.max(0, fy - fh * 0.44);
                        const cy = topY + cropH / 2;
                        const normBox = buildAspectAwareNormBox(cx, cy, cropH, cropH, srcW, srcH, targetAspect || effectiveAspect);
                        return { ...normBox, detected: true, method: 'native_face' };
                    }
                } catch (_) { /* Fallback silently to Pass 2 */ }
            }

            // Pass 2: Pure-JS YCbCr Skin Cluster (works offline on 100% of Windows PCs)
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            const d = ctx.getImageData(0, 0, w, h).data;
            const { bgR, bgG, bgB } = sampleEdgeBackground(d, w, h);

            const skinXs = [];
            const skinYs = [];
            // Focus on central 84% width and upper 74% height to lock onto the face rather than desk/hands
            const xMin = Math.floor(w * 0.08);
            const xMax = Math.ceil(w * 0.92);
            const yMin = Math.floor(h * 0.04);
            const yMax = Math.ceil(h * 0.76);

            for (let y = yMin; y < yMax; y += 2) {
                for (let x = xMin; x < xMax; x += 2) {
                    const idx = (y * w + x) * 4;
                    const r = d[idx], g = d[idx + 1], b = d[idx + 2];
                    // Exclude pixels too close to outer background color
                    const bgDist = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
                    if (bgDist < 28) continue;

                    const Y = 0.299 * r + 0.587 * g + 0.114 * b;
                    const Cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
                    const Cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

                    if (Y > 42 && Y < 238 && Cb >= 76 && Cb <= 128 && Cr >= 133 && Cr <= 178 && r > b) {
                        skinXs.push(x / w);
                        skinYs.push(y / h);
                    }
                }
            }

            if (skinXs.length >= 25) {
                skinXs.sort((a, b) => a - b);
                skinYs.sort((a, b) => a - b);
                const p = (arr, frac) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(arr.length * frac)))];
                const sx1 = p(skinXs, 0.15);
                const sx2 = p(skinXs, 0.85);
                const sy1 = p(skinYs, 0.12);
                const sy2 = p(skinYs, 0.82);
                const faceW = sx2 - sx1;
                const faceH = sy2 - sy1;

                if (faceW >= 0.06 && faceW <= 0.72 && faceH >= 0.07 && faceH <= 0.72) {
                    const cx = (sx1 + sx2) / 2;
                    // Passport framing: headroom ~48% above forehead, total height ~2.35x face height
                    const cropH = Math.min(0.95, Math.max(0.36, faceH * 2.35));
                    const topY = Math.max(0, sy1 - faceH * 0.46);
                    const cy = topY + cropH / 2;
                    const normBox = buildAspectAwareNormBox(cx, cy, cropH, cropH, srcW, srcH, targetAspect || effectiveAspect);
                    return { ...normBox, detected: true, method: 'skin_portrait' };
                }
            }

            // Pass 3: Subject silhouette trim anchored to upper-center (B&W photos / studio cutouts)
            const docBox = detectDocumentBounds(img, rotDeg);
            if (docBox.detected) {
                const cx = docBox.x + docBox.w / 2;
                const cropH = Math.min(docBox.h, Math.max(0.45, docBox.h * 0.85));
                const cy = docBox.y + cropH / 2;
                const normBox = buildAspectAwareNormBox(cx, cy, docBox.w, cropH, srcW, srcH, targetAspect || effectiveAspect);
                return { ...normBox, detected: true, method: 'subject_trim' };
            }

            // Safe centered default
            const fallback = buildAspectAwareNormBox(0.5, 0.46, 0.72, 0.82, srcW, srcH, targetAspect || null);
            return { ...fallback, detected: false, method: 'center_default' };
        } catch (_) {
            return { x: 0.12, y: 0.08, w: 0.76, h: 0.84, detected: false, method: 'error_fallback' };
        }
    }

    // =========================================================================
    // FULLSCREEN 90%-VIEWPORT ZOOM CROP MODAL (Shared by Tool 2, Tool 3, Tool 5)
    // =========================================================================
    const zoomState = {
        open: false,
        img: null,
        rotDeg: 0,
        mode: 'document', // 'document' | 'portrait'
        aspectRatio: null,
        crop: { x: 0.04, y: 0.04, w: 0.92, h: 0.92 },
        drawInfo: null,
        drag: null,
        onApply: null
    };

    function ensureZoomModalDom() {
        let modal = document.getElementById('esevaSmartZoomModal');
        if (modal) return modal;

        modal = document.createElement('div');
        modal.id = 'esevaSmartZoomModal';
        modal.style.cssText = 'display:none; position:fixed; inset:0; z-index:99998; background:rgba(15,23,42,0.82); backdrop-filter:blur(4px); align-items:center; justify-content:center; padding:16px;';
        modal.innerHTML = `
            <div style="background:#ffffff; border-radius:16px; width:min(1140px, 96vw); max-height:94vh; display:flex; flex-direction:column; overflow:hidden; box-shadow:0 24px 60px rgba(0,0,0,0.45); border:1px solid #334155;">
                <div style="padding:12px 18px; background:#0f172a; color:#ffffff; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                    <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                        <span id="esevaZoomModalTitle" style="font-size:14.5px; font-weight:800;">🔍 பெரிதாக்கி கிராப் செய்க</span>
                        <span id="esevaZoomDimBadge" style="background:rgba(16,185,129,0.2); color:#6ee7b7; border:1px solid rgba(16,185,129,0.45); padding:2px 9px; border-radius:999px; font-size:11.5px; font-weight:800;">-</span>
                    </div>
                    <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                        <button type="button" id="btnZoomSmartAuto" style="height:32px; padding:0 12px; border-radius:7px; border:1px solid #10b981; background:#065f46; color:#ffffff; font-size:12px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:5px;">
                            <i class="fa-solid fa-wand-magic-sparkles"></i> ✨ ஆட்டோ கிராப்
                        </button>
                        <button type="button" id="btnZoomFullArea" style="height:32px; padding:0 12px; border-radius:7px; border:1px solid #475569; background:#1e293b; color:#e2e8f0; font-size:12px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:5px;">
                            <i class="fa-solid fa-expand"></i> முழு அளவு
                        </button>
                        <button type="button" id="btnZoomCloseTop" style="width:32px; height:32px; border-radius:7px; border:1px solid #475569; background:#1e293b; color:#ffffff; font-size:14px; font-weight:800; cursor:pointer;">✕</button>
                    </div>
                </div>
                <div style="flex:1; background:#0b1120; display:flex; align-items:center; justify-content:center; padding:12px; overflow:hidden; min-height:420px;">
                    <canvas id="esevaSmartZoomCanvas" width="1060" height="600" style="width:100%; max-width:1060px; max-height:72vh; height:auto; border-radius:10px; border:2px solid #334155; background:#0f172a; touch-action:none; cursor:crosshair;"></canvas>
                </div>
                <div style="padding:12px 18px; background:#f8fafc; border-top:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                    <div style="font-size:12px; color:#475569; font-weight:600;">
                        🖱️ பச்சைக் கட்டத்தின் மூலைகள் அல்லது ஓரங்களை மவுஸால் இழுத்து துல்லியமாக கிராப் செய்யலாம்.
                    </div>
                    <div style="display:flex; gap:8px;">
                        <button type="button" id="btnZoomCancel" style="height:38px; padding:0 16px; border-radius:8px; border:1px solid #cbd5e1; background:#ffffff; color:#334155; font-size:13px; font-weight:700; cursor:pointer;">ரத்து செய்</button>
                        <button type="button" id="btnZoomApply" style="height:38px; padding:0 22px; border-radius:8px; border:none; background:#059669; color:#ffffff; font-size:13.5px; font-weight:800; cursor:pointer; display:inline-flex; align-items:center; gap:6px; box-shadow:0 4px 12px rgba(5,150,105,0.3);">
                            <i class="fa-solid fa-check"></i> ✅ கிராப் உறுதி செய்
                        </button>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);

        document.getElementById('btnZoomCloseTop').onclick = closeZoomModal;
        document.getElementById('btnZoomCancel').onclick = closeZoomModal;
        document.getElementById('btnZoomApply').onclick = () => {
            const cb = zoomState.onApply;
            const outCrop = { ...zoomState.crop };
            closeZoomModal();
            if (typeof cb === 'function') cb(outCrop);
        };
        document.getElementById('btnZoomFullArea').onclick = () => {
            zoomState.crop = { x: 0, y: 0, w: 1, h: 1 };
            drawZoomCanvas();
        };
        document.getElementById('btnZoomSmartAuto').onclick = async () => {
            if (!zoomState.img) return;
            const res = zoomState.mode === 'portrait'
                ? await detectPortraitBounds(zoomState.img, zoomState.rotDeg, zoomState.aspectRatio)
                : detectDocumentBounds(zoomState.img, zoomState.rotDeg);
            zoomState.crop = { x: res.x, y: res.y, w: res.w, h: res.h };
            drawZoomCanvas();
        };
        modal.addEventListener('click', (e) => {
            if (e.target === modal) closeZoomModal();
        });
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && zoomState.open) closeZoomModal();
        });

        bindZoomCanvasEvents();
        return modal;
    }

    function drawZoomCanvas() {
        const canvas = document.getElementById('esevaSmartZoomCanvas');
        if (!canvas || !zoomState.img) return;
        const ctx = canvas.getContext('2d');
        const cw = canvas.width;
        const ch = canvas.height;
        ctx.clearRect(0, 0, cw, ch);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, cw, ch);

        const { canvas: rotC, srcW, srcH } = makeRotatedCanvas(zoomState.img, zoomState.rotDeg, 0);
        const pad = 20;
        const scale = Math.min((cw - pad * 2) / rotC.width, (ch - pad * 2) / rotC.height);
        const dw = rotC.width * scale;
        const dh = rotC.height * scale;
        const dx = (cw - dw) / 2;
        const dy = (ch - dh) / 2;
        zoomState.drawInfo = { dx, dy, dw, dh, srcW, srcH };

        ctx.drawImage(rotC, dx, dy, dw, dh);

        const rx = dx + zoomState.crop.x * dw;
        const ry = dy + zoomState.crop.y * dh;
        const rw = zoomState.crop.w * dw;
        const rh = zoomState.crop.h * dh;

        // Dim outside
        ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
        ctx.fillRect(dx, dy, dw, ry - dy);
        ctx.fillRect(dx, ry + rh, dw, (dy + dh) - (ry + rh));
        ctx.fillRect(dx, ry, rx - dx, rh);
        ctx.fillRect(rx + rw, ry, (dx + dw) - (rx + rw), rh);

        // Rule of thirds
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(rx + rw / 3, ry); ctx.lineTo(rx + rw / 3, ry + rh);
        ctx.moveTo(rx + (2 * rw) / 3, ry); ctx.lineTo(rx + (2 * rw) / 3, ry + rh);
        ctx.moveTo(rx, ry + rh / 3); ctx.lineTo(rx + rw, ry + rh / 3);
        ctx.moveTo(rx, ry + (2 * rh) / 3); ctx.lineTo(rx + rw, ry + (2 * rh) / 3);
        ctx.stroke();

        // Crisp green crop border
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(rx, ry, rw, rh);

        // Big 8 handles
        const handles = [
            [rx, ry], [rx + rw / 2, ry], [rx + rw, ry],
            [rx + rw, ry + rh / 2], [rx + rw, ry + rh],
            [rx + rw / 2, ry + rh], [rx, ry + rh], [rx, ry + rh / 2]
        ];
        handles.forEach(([hx, hy]) => {
            ctx.fillStyle = '#10b981';
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.fillRect(hx - 6, hy - 6, 12, 12);
            ctx.strokeRect(hx - 6, hy - 6, 12, 12);
        });

        const dimBadge = document.getElementById('esevaZoomDimBadge');
        if (dimBadge) {
            const realW = Math.max(20, Math.round(zoomState.crop.w * srcW));
            const realH = Math.max(20, Math.round(zoomState.crop.h * srcH));
            dimBadge.textContent = `📐 ${realW} × ${realH} px`;
        }
    }

    function detectZoomHandle(px, py) {
        if (!zoomState.drawInfo) return null;
        const { dx, dy, dw, dh } = zoomState.drawInfo;
        const rx = dx + zoomState.crop.x * dw;
        const ry = dy + zoomState.crop.y * dh;
        const rw = zoomState.crop.w * dw;
        const rh = zoomState.crop.h * dh;
        const pts = {
            nw: [rx, ry], n: [rx + rw / 2, ry], ne: [rx + rw, ry],
            e: [rx + rw, ry + rh / 2], se: [rx + rw, ry + rh],
            s: [rx + rw / 2, ry + rh], sw: [rx, ry + rh], w: [rx, ry + rh / 2]
        };
        for (const [k, [hx, hy]] of Object.entries(pts)) {
            if (Math.abs(px - hx) <= 14 && Math.abs(py - hy) <= 14) return k;
        }
        if (px >= rx && px <= rx + rw && py >= ry && py <= ry + rh) return 'move';
        return null;
    }

    function bindZoomCanvasEvents() {
        const canvas = document.getElementById('esevaSmartZoomCanvas');
        if (!canvas || canvas.dataset.zoomBound === '1') return;
        canvas.dataset.zoomBound = '1';

        const toCoords = (e) => {
            const rect = canvas.getBoundingClientRect();
            return {
                px: ((e.clientX - rect.left) / rect.width) * canvas.width,
                py: ((e.clientY - rect.top) / rect.height) * canvas.height
            };
        };

        canvas.addEventListener('pointerdown', (e) => {
            if (!zoomState.img || !zoomState.drawInfo) return;
            const { px, py } = toCoords(e);
            const handle = detectZoomHandle(px, py);
            if (!handle) return;
            e.preventDefault();
            canvas.setPointerCapture(e.pointerId);
            zoomState.drag = { handle, startPx: px, startPy: py, origCrop: { ...zoomState.crop } };
        });

        canvas.addEventListener('pointermove', (e) => {
            if (!zoomState.img || !zoomState.drawInfo) return;
            const { px, py } = toCoords(e);
            if (!zoomState.drag) {
                const h = detectZoomHandle(px, py);
                canvas.style.cursor = h === 'move' ? 'grab' : (h ? `${h}-resize` : 'default');
                return;
            }
            const { handle, startPx, startPy, origCrop } = zoomState.drag;
            const { dw, dh, srcW, srcH } = zoomState.drawInfo;
            const dxN = (px - startPx) / dw;
            const dyN = (py - startPy) / dh;
            let { x, y, w, h } = origCrop;
            const minS = 0.06;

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
                if (zoomState.aspectRatio && zoomState.aspectRatio > 0) {
                    const imgAspect = srcW / Math.max(1, srcH);
                    const normRatio = zoomState.aspectRatio / imgAspect;
                    if (handle === 'n' || handle === 's') {
                        w = h * normRatio;
                    } else {
                        h = w / normRatio;
                    }
                    if (x + w > 1) { w = 1 - x; h = w / normRatio; }
                    if (y + h > 1) { h = 1 - y; w = h * normRatio; }
                }
            }
            zoomState.crop = clampNormBox({ x, y, w, h });
            drawZoomCanvas();
        });

        const endDrag = () => { zoomState.drag = null; };
        canvas.addEventListener('pointerup', endDrag);
        canvas.addEventListener('pointercancel', endDrag);
    }

    function openZoomModal(opts) {
        if (!opts || !opts.img) return;
        const modal = ensureZoomModalDom();
        zoomState.open = true;
        zoomState.img = opts.img;
        zoomState.rotDeg = Number(opts.rotDeg) || 0;
        zoomState.mode = opts.mode === 'portrait' ? 'portrait' : 'document';
        zoomState.aspectRatio = opts.aspectRatio || null;
        zoomState.crop = clampNormBox(opts.cropNorm || { x: 0.04, y: 0.04, w: 0.92, h: 0.92 });
        zoomState.onApply = opts.onApply || null;
        const titleEl = document.getElementById('esevaZoomModalTitle');
        if (titleEl) titleEl.textContent = opts.title || '🔍 பெரிதாக்கி கிராப் செய்க';
        modal.style.display = 'flex';
        drawZoomCanvas();
    }

    function closeZoomModal() {
        zoomState.open = false;
        zoomState.drag = null;
        const modal = document.getElementById('esevaSmartZoomModal');
        if (modal) modal.style.display = 'none';
    }

    window.SmartAutoCrop = {
        detectDocumentBounds,
        detectPortraitBounds,
        openZoomModal,
        closeZoomModal
    };
})(window);
