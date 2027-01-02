/**
 * public/js/modules/passport_bg_remover.js
 *
 * 1-Click Local AI Passport Photo Background Remover (Zero Cloud Upload, ₹0 Cost)
 * Uses Google MediaPipe SelfieSegmenter (float16, ~249 KB) with smooth hair/shoulder
 * alpha edge refinement + instant swatch caching (Original / White / Passport Blue / Sky Blue).
 */
(function (window) {
    'use strict';

    const MEDIAPIPE_MJS = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs';
    const MEDIAPIPE_WASM_DIR = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
    const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

    const BG_PALETTE = {
        white: '#ffffff',
        blue: '#2563eb',
        sky: '#bae6fd'
    };

    let segmenterPromise = null;
    let cachedMask = null; // { src, width, height, maskCanvas }

    async function ensureSegmenter() {
        if (!segmenterPromise) {
            segmenterPromise = (async () => {
                const vision = await import(MEDIAPIPE_MJS);
                const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_DIR);
                return await vision.ImageSegmenter.createFromOptions(fileset, {
                    baseOptions: {
                        modelAssetPath: MODEL_URL,
                        delegate: 'GPU'
                    },
                    runningMode: 'IMAGE',
                    outputCategoryMask: false,
                    outputConfidenceMasks: true
                }).catch(async () => {
                    // Graceful CPU fallback if GPU WebGL delegate is unavailable on older Windows PCs
                    return await vision.ImageSegmenter.createFromOptions(fileset, {
                        baseOptions: {
                            modelAssetPath: MODEL_URL,
                            delegate: 'CPU'
                        },
                        runningMode: 'IMAGE',
                        outputCategoryMask: false,
                        outputConfidenceMasks: true
                    });
                });
            })().catch(err => {
                segmenterPromise = null;
                throw err;
            });
        }
        return await segmenterPromise;
    }

    function smoothstep(edge0, edge1, x) {
        const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
        return t * t * (3 - 2 * t);
    }

    async function computePortraitAlphaCanvas(imgElement) {
        const srcKey = imgElement.src || '';
        if (cachedMask && cachedMask.src === srcKey && cachedMask.width === imgElement.naturalWidth && cachedMask.height === imgElement.naturalHeight) {
            return cachedMask.maskCanvas;
        }

        const segmenter = await ensureSegmenter();
        const w = imgElement.naturalWidth || imgElement.width;
        const h = imgElement.naturalHeight || imgElement.height;

        // Downscale huge phone camera photos to max 1024px for crisp, super-fast segmentation
        const maxDim = 1024;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        const sw = Math.max(64, Math.round(w * scale));
        const sh = Math.max(64, Math.round(h * scale));

        const srcCanvas = document.createElement('canvas');
        srcCanvas.width = sw;
        srcCanvas.height = sh;
        const sctx = srcCanvas.getContext('2d');
        sctx.drawImage(imgElement, 0, 0, sw, sh);

        const result = segmenter.segment(srcCanvas);
        const masks = result && result.confidenceMasks ? result.confidenceMasks : [];
        if (!masks.length) {
            throw new Error('முகப் பகுதியை அடையாளம் காண முடியவில்லை — தெளிவான போட்டோவைப் போடவும்.');
        }

        // selfie_segmenter outputs either 1 mask (person probability) or 2 masks ([background, person]).
        // Verify orientation cleanly using center vs top-corners so foreground is NEVER inverted!
        const chosenMask = masks.length >= 2 ? masks[1] : masks[0];
        const rawFloats = chosenMask.getAsFloat32Array();
        const mw = chosenMask.width;
        const mh = chosenMask.height;

        const sampleAvg = (x0, y0, x1, y1) => {
            let sum = 0; let cnt = 0;
            for (let y = Math.floor(mh * y0); y < Math.ceil(mh * y1); y++) {
                for (let x = Math.floor(mw * x0); x < Math.ceil(mw * x1); x++) {
                    const idx = y * mw + x;
                    if (idx >= 0 && idx < rawFloats.length) { sum += rawFloats[idx]; cnt++; }
                }
            }
            return cnt ? (sum / cnt) : 0;
        };
        const centerMean = sampleAvg(0.35, 0.30, 0.65, 0.75);
        const cornerMean = (sampleAvg(0.0, 0.0, 0.14, 0.14) + sampleAvg(0.86, 0.0, 1.0, 0.14)) / 2;
        const invert = cornerMean > centerMean + 0.12;

        // Build crisp anti-aliased alpha mask with soft S-curve around hair strands
        const smallMask = document.createElement('canvas');
        smallMask.width = mw;
        smallMask.height = mh;
        const smCtx = smallMask.getContext('2d');
        const imgData = smCtx.createImageData(mw, mh);
        const d = imgData.data;

        for (let i = 0; i < rawFloats.length; i++) {
            const p = invert ? (1 - rawFloats[i]) : rawFloats[i];
            // Tighten soft boundary cleanly so hair looks crisp without halo
            const alpha = Math.round(smoothstep(0.22, 0.78, p) * 255);
            const o = i * 4;
            d[o] = 255;
            d[o + 1] = 255;
            d[o + 2] = 255;
            d[o + 3] = alpha;
        }
        smCtx.putImageData(imgData, 0, 0);

        // Upsample cleanly to full photo size with subtle 1.1px feathering for studio-smooth hair/collar lines
        const fullMask = document.createElement('canvas');
        fullMask.width = w;
        fullMask.height = h;
        const fmCtx = fullMask.getContext('2d');
        fmCtx.imageSmoothingEnabled = true;
        fmCtx.imageSmoothingQuality = 'high';
        try { fmCtx.filter = 'blur(1.1px)'; } catch (_) {}
        fmCtx.drawImage(smallMask, 0, 0, w, h);

        try { masks.forEach(m => m && typeof m.close === 'function' && m.close()); } catch (_) {}
        try { if (result && typeof result.close === 'function') result.close(); } catch (_) {}

        cachedMask = { src: srcKey, width: w, height: h, maskCanvas: fullMask };
        return fullMask;
    }

    async function replacePassportBackground(imgElement, bgKey = 'white') {
        const fillHex = BG_PALETTE[bgKey] || '#ffffff';
        const w = imgElement.naturalWidth || imgElement.width;
        const h = imgElement.naturalHeight || imgElement.height;
        const maskCanvas = await computePortraitAlphaCanvas(imgElement);

        // Cut out crisp foreground using destination-in alpha mask
        const fgCanvas = document.createElement('canvas');
        fgCanvas.width = w;
        fgCanvas.height = h;
        const fgCtx = fgCanvas.getContext('2d');
        fgCtx.drawImage(imgElement, 0, 0, w, h);
        fgCtx.globalCompositeOperation = 'destination-in';
        fgCtx.drawImage(maskCanvas, 0, 0, w, h);

        // Composite onto chosen studio background color
        const outCanvas = document.createElement('canvas');
        outCanvas.width = w;
        outCanvas.height = h;
        const outCtx = outCanvas.getContext('2d');
        outCtx.fillStyle = fillHex;
        outCtx.fillRect(0, 0, w, h);
        outCtx.drawImage(fgCanvas, 0, 0, w, h);

        const dataUrl = outCanvas.toDataURL('image/png');
        const outImg = new Image();
        await new Promise((res, rej) => { outImg.onload = res; outImg.onerror = rej; outImg.src = dataUrl; });
        return outImg;
    }

    window.PassportBgRemover = {
        replacePassportBackground,
        clearCache: () => { cachedMask = null; }
    };
})(window);
