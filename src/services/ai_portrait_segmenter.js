// ============================================================================
// eSevaDraft On-Device Portrait Segmentation AI (MODNet ONNX + Pure-White Studio)
// - Runs 100% offline inside Node.js / Electron via onnxruntime-web (WASM)
// - Preserves facial clarity pixel-for-pixel (non-generative segmentation mask)
// - Fast-path skip for already-white studio passport photos
// - Graceful fallback to deterministic passport_bg_cleaner.js if ONNX unavailable
// ============================================================================

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { replacePortraitBackgroundWithWhite } = require('./passport_bg_cleaner');

const MODEL_IN_W = 448;
const MODEL_IN_H = 512;

let _sessionPromise = null;
let _ort = null;
let _sharp = null;

function getSharp() {
    if (_sharp === null) {
        try { _sharp = require('sharp'); } catch (_) { _sharp = false; }
    }
    return _sharp;
}

/**
 * Resolves the local offline MODNet ONNX portrait matting model path across workspace and Desktop App builds.
 * @returns {string|null}
 */
function resolveModnetModelPath() {
    const candidates = [
        path.join(__dirname, '..', '..', 'data', 'models', 'modnet_portrait.onnx'),
        process.resourcesPath ? path.join(process.resourcesPath, 'data', 'models', 'modnet_portrait.onnx') : null,
        process.env.APPDATA ? path.join(process.env.APPDATA, 'esevadraft-desktop', 'data', 'models', 'modnet_portrait.onnx') : null
    ].filter(Boolean);

    for (const candidate of candidates) {
        try {
            if (fs.existsSync(candidate) && fs.statSync(candidate).size > 1024 * 1024) {
                return candidate;
            }
        } catch (_) {}
    }
    return null;
}

/**
 * Checks whether the portrait perimeter is already a clean neutral white studio backdrop.
 * Avoids unnecessary processing on already-clean studio/scanned passport photos.
 */
function isPureWhiteStudioBackdrop(rgbBuffer, width, height) {
    if (!Buffer.isBuffer(rgbBuffer) || width < 20 || height < 20) return false;
    const seeds = [];
    const maxSideY = Math.floor(height * 0.65);

    for (let y = 0; y < Math.min(3, height); y++) {
        for (let x = 0; x < width; x++) {
            seeds.push(y * width + x);
        }
    }
    for (let y = 3; y < maxSideY; y++) {
        for (let bx = 0; bx < Math.min(3, width); bx++) {
            seeds.push(y * width + bx);
            seeds.push(y * width + (width - 1 - bx));
        }
    }
    if (seeds.length === 0) return false;

    let whiteCount = 0;
    for (let i = 0; i < seeds.length; i++) {
        const p = seeds[i] * 3;
        const r = rgbBuffer[p], g = rgbBuffer[p + 1], b = rgbBuffer[p + 2];
        const minC = Math.min(r, g, b);
        const maxC = Math.max(r, g, b);
        if (minC >= 225 && (maxC - minC) <= 18) {
            whiteCount++;
        }
    }
    return (whiteCount / seeds.length) >= 0.75;
}

async function getModnetSession() {
    if (_sessionPromise) return _sessionPromise;
    const modelPath = resolveModnetModelPath();
    if (!modelPath) return null;

    _sessionPromise = (async () => {
        if (!_ort) {
            _ort = require('onnxruntime-web');
            _ort.env.wasm.numThreads = 1;
            const ortDir = path.dirname(require.resolve('onnxruntime-web')) + path.sep;
            _ort.env.wasm.wasmPaths = pathToFileURL(ortDir).href;
        }
        const modelBytes = fs.readFileSync(modelPath);
        return await _ort.InferenceSession.create(modelBytes, {
            executionProviders: ['wasm'],
            graphOptimizationLevel: 'all'
        });
    })().catch((err) => {
        _sessionPromise = null;
        throw err;
    });

    return _sessionPromise;
}

async function runModnetSegmentation(rgbBuffer, width, height) {
    const sharp = getSharp();
    if (!sharp) return null;

    const session = await getModnetSession();
    if (!session || !_ort) return null;

    const resizedRgb = await sharp(rgbBuffer, { raw: { width, height, channels: 3 } })
        .resize(MODEL_IN_W, MODEL_IN_H, { fit: 'fill', kernel: sharp.kernel.lanczos3 })
        .raw()
        .toBuffer();

    const planeSize = MODEL_IN_W * MODEL_IN_H;
    const tensorData = new Float32Array(3 * planeSize);
    for (let i = 0; i < planeSize; i++) {
        const p = i * 3;
        tensorData[i] = resizedRgb[p] / 127.5 - 1.0;
        tensorData[planeSize + i] = resizedRgb[p + 1] / 127.5 - 1.0;
        tensorData[2 * planeSize + i] = resizedRgb[p + 2] / 127.5 - 1.0;
    }

    const inputTensor = new _ort.Tensor('float32', tensorData, [1, 3, MODEL_IN_H, MODEL_IN_W]);
    const outputs = await session.run({ [session.inputNames[0]]: inputTensor });
    const matteData = outputs[session.outputNames[0]].data;

    if (!matteData || matteData.length !== planeSize) return null;

    const matteU8 = Buffer.allocUnsafe(planeSize);
    for (let i = 0; i < planeSize; i++) {
        const v = matteData[i];
        matteU8[i] = v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255);
    }

    const fullMatte = await sharp(matteU8, { raw: { width: MODEL_IN_W, height: MODEL_IN_H, channels: 1 } })
        .resize(width, height, { fit: 'fill', kernel: sharp.kernel.lanczos3 })
        .extractChannel(0)
        .raw()
        .toBuffer();

    const total = width * height;
    let fgCount = 0;
    for (let i = 0; i < total; i++) {
        if (fullMatte[i] >= 128) fgCount++;
    }
    const fgRatio = fgCount / total;
    if (fgRatio < 0.15 || fgRatio > 0.97) {
        return null;
    }

    const out = Buffer.from(rgbBuffer);
    let bgPixels = 0;
    for (let i = 0, p = 0; i < total; i++, p += 3) {
        const a = fullMatte[i] / 255.0;
        if (a <= 0.06) {
            out[p] = 255;
            out[p + 1] = 255;
            out[p + 2] = 255;
            bgPixels++;
        } else if (a < 0.94) {
            const t = (a - 0.06) / 0.88;
            const inv = 1.0 - t;
            out[p] = Math.min(255, Math.round(rgbBuffer[p] * t + 255 * inv));
            out[p + 1] = Math.min(255, Math.round(rgbBuffer[p + 1] * t + 255 * inv));
            out[p + 2] = Math.min(255, Math.round(rgbBuffer[p + 2] * t + 255 * inv));
            if (a < 0.5) bgPixels++;
        }
    }

    return {
        buffer: out,
        bgApplied: true,
        bgRatio: Number((bgPixels / total).toFixed(3)),
        engine: 'onnx_modnet'
    };
}

/**
 * Smart Hybrid Portrait Background Cleaner:
 * 1. Skips already-white studio passport photos without touching ears/collars.
 * 2. Runs offline MODNet Portrait Segmentation AI on colored/room/wall backdrops.
 * 3. Falls back cleanly to deterministic flood-fill if ONNX is unavailable.
 */
async function cleanPortraitBackgroundToWhite(rgbBuffer, width, height, options = {}) {
    if (!Buffer.isBuffer(rgbBuffer) || width < 40 || height < 40 || rgbBuffer.length < width * height * 3) {
        return { buffer: rgbBuffer, bgApplied: false, bgRatio: 0, engine: 'none' };
    }

    if (options.forceAi !== true && isPureWhiteStudioBackdrop(rgbBuffer, width, height)) {
        return {
            buffer: rgbBuffer,
            bgApplied: false,
            bgRatio: 0,
            engine: 'skip_already_white',
            alreadyWhiteBg: true
        };
    }

    if (resolveModnetModelPath()) {
        try {
            const aiRes = await runModnetSegmentation(rgbBuffer, width, height);
            if (aiRes && aiRes.bgApplied && Buffer.isBuffer(aiRes.buffer)) {
                return aiRes;
            }
        } catch (err) {
            if (!/Cannot find module 'onnxruntime-web'/i.test(String(err && err.message || ''))) {
                console.warn('⚠️ [Portrait Segmenter] MODNet fallback to deterministic cleaner:', err.message);
            }
        }
    }

    const fbRes = replacePortraitBackgroundWithWhite(rgbBuffer, width, height, options);
    return {
        ...fbRes,
        engine: fbRes.alreadyWhiteBg ? 'skip_already_white' : 'fallback_floodfill'
    };
}

module.exports = {
    resolveModnetModelPath,
    isPureWhiteStudioBackdrop,
    cleanPortraitBackgroundToWhite
};
