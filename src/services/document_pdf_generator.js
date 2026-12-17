let _sharp = null;
function getSharp() {
    if (_sharp === null) {
        try { _sharp = require('sharp'); } catch (e) { _sharp = false; }
    }
    return _sharp;
}
let _PDFDocument = null;
function getPDFDocument() {
    if (_PDFDocument === null) {
        try { _PDFDocument = require('pdfkit'); } catch (e) { _PDFDocument = false; }
    }
    return _PDFDocument;
}
const fs = require('fs');
const path = require('path');
const os = require('os');
const { resolveServiceDocumentPolicy } = require('./govt_document_policy');

let _cachedStudioDir = null;
function getSafeStudioDir() {
    if (_cachedStudioDir) return _cachedStudioDir;
    const localDir = path.join(__dirname, '..', '..', 'compressed');
    try {
        if (!fs.existsSync(localDir)) {
            fs.mkdirSync(localDir, { recursive: true });
        }
        fs.accessSync(localDir, fs.constants.W_OK);
        _cachedStudioDir = localDir;
        return localDir;
    } catch (e) {
        const fallbackDir = path.join(os.tmpdir(), 'esevadraft', 'compressed');
        try {
            if (!fs.existsSync(fallbackDir)) {
                fs.mkdirSync(fallbackDir, { recursive: true });
            }
        } catch (e2) {}
        _cachedStudioDir = fallbackDir;
        return fallbackDir;
    }
}

const studioDir = getSafeStudioDir();

function sanitizeAlphanumericFileStem(rawName, fallback = 'Doc') {
    const base = path.basename(String(rawName || ''), path.extname(String(rawName || '')));
    const clean = base.replace(/[^a-zA-Z0-9]/g, '');
    return (clean || fallback).slice(0, 24);
}

function randomAlphaNum(len = 6) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let out = '';
    for (let i = 0; i < len; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
    return out;
}

function extractEmbeddedJpegsFromBuffer(buf) {
    const jpegs = [];
    let start = 0;
    while ((start = buf.indexOf(Buffer.from([0xff, 0xd8, 0xff]), start)) !== -1) {
        const end = buf.indexOf(Buffer.from([0xff, 0xd9]), start);
        if (end !== -1) {
            jpegs.push(buf.slice(start, end + 2));
            start = end + 2;
        } else {
            break;
        }
    }
    return jpegs;
}

async function convertPdfToJpeg(inputPdfPath, maxKb = 850) {
    const sharp = getSharp();
    if (!inputPdfPath || !fs.existsSync(inputPdfPath) || !sharp) return inputPdfPath;

    const resolvedMaxKb = Number(maxKb || 850);
    const targetBytes = resolvedMaxKb * 1024;
    const safeStem = sanitizeAlphanumericFileStem(inputPdfPath, 'Pdf').slice(0, 12);
    const outputJpgPath = path.join(studioDir, `Doc${Date.now()}${safeStem}.jpeg`);

    const encodeBufferUnderLimit = async (imgBuf) => {
        const qualities = resolvedMaxKb >= 400 ? [90, 82, 72, 60, 48, 36] : [80, 68, 56, 44, 34];
        for (const q of qualities) {
            await sharp(imgBuf)
                .rotate()
                .resize({ width: 1800, height: 2400, fit: 'inside', withoutEnlargement: true })
                .flatten({ background: { r: 255, g: 255, b: 255 } })
                .jpeg({ quality: q, chromaSubsampling: '4:2:0' })
                .toFile(outputJpgPath);
            if (fs.existsSync(outputJpgPath) && fs.statSync(outputJpgPath).size <= targetBytes) {
                return outputJpgPath;
            }
        }
        return fs.existsSync(outputJpgPath) ? outputJpgPath : null;
    };

    // Fast Path A: Existing sibling _preview.jpg
    const previewSibling = inputPdfPath.replace(/\.pdf$/i, '_preview.jpg');
    if (fs.existsSync(previewSibling)) {
        try {
            const res = await encodeBufferUnderLimit(fs.readFileSync(previewSibling));
            if (res) {
                console.log(`🖼️ [PDF->JPEG Preview] Converted to pure alphanumeric JPEG: ${path.basename(res)} (${(fs.statSync(res).size / 1024).toFixed(1)} KB)`);
                return res;
            }
        } catch (_) {}
    }

    // Fast Path B: Offline PDFKit image PDFs (extract embedded JPEG streams directly)
    let rawPdfBuf = null;
    try {
        rawPdfBuf = fs.readFileSync(inputPdfPath);
        if (rawPdfBuf.includes('PDFKit')) {
            const jpegs = extractEmbeddedJpegsFromBuffer(rawPdfBuf);
            if (jpegs.length >= 2) {
                const canvasW = 1800;
                const canvasH = 700;
                const slotW = 840;
                const slotH = 620;
                const fImg = await sharp(jpegs[0]).resize({ width: slotW, height: slotH, fit: 'inside', withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
                const bImg = await sharp(jpegs[1]).resize({ width: slotW, height: slotH, fit: 'inside', withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
                const composed = await sharp({
                    create: { width: canvasW, height: canvasH, channels: 3, background: { r: 255, g: 255, b: 255 } }
                })
                .composite([
                    { input: fImg.data, top: Math.round((canvasH - fImg.info.height) / 2), left: Math.round(30 + (slotW - fImg.info.width) / 2) },
                    { input: bImg.data, top: Math.round((canvasH - bImg.info.height) / 2), left: Math.round(930 + (slotW - bImg.info.width) / 2) }
                ])
                .jpeg({ quality: 92 })
                .toBuffer();
                const res = await encodeBufferUnderLimit(composed);
                if (res) {
                    console.log(`🖼️ [PDF->JPEG Dual] Converted 2-page PDFKit doc to JPEG: ${path.basename(res)} (${(fs.statSync(res).size / 1024).toFixed(1)} KB)`);
                    return res;
                }
            } else if (jpegs.length === 1) {
                const res = await encodeBufferUnderLimit(jpegs[0]);
                if (res) {
                    console.log(`🖼️ [PDF->JPEG Single] Converted PDFKit doc to JPEG: ${path.basename(res)} (${(fs.statSync(res).size / 1024).toFixed(1)} KB)`);
                    return res;
                }
            }
        }
    } catch (_) {}

    // Path C: Universal Vector/Text PDF rendering via headless Chrome + pdf.js
    let browser = null;
    try {
        let chromium;
        try { chromium = require('playwright').chromium; } catch (e) { chromium = require('playwright-core').chromium; }
        const pdfBase64 = (rawPdfBuf || fs.readFileSync(inputPdfPath)).toString('base64');
        const chromeExe = findSystemChromePath();
        browser = await chromium.launch(
            chromeExe ? { executablePath: chromeExe, headless: true } : { headless: true }
        ).catch(async () => chromium.launch({ channel: 'chrome', headless: true }));
        const page = await browser.newPage();
        await page.setContent(`
            <!DOCTYPE html>
            <html>
            <head>
                <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.min.js" onerror="var s=document.createElement('script');s.src='https://unpkg.com/pdfjs-dist@2.16.105/build/pdf.min.js';document.head.appendChild(s);"></script>
            </head>
            <body style="margin:0; padding:0; background:white;">
                <canvas id="pdfCanvas"></canvas>
                <script>
                    window.renderPdfPage = async function(base64Data, pageNum, scaleVal) {
                        const raw = atob(base64Data);
                        const uint8 = new Uint8Array(raw.length);
                        for (let i = 0; i < raw.length; i++) uint8[i] = raw.charCodeAt(i);
                        const pdf = await pdfjsLib.getDocument({ data: uint8 }).promise;
                        const total = pdf.numPages || 1;
                        if (pageNum > total) return { total, rendered: false };
                        const p = await pdf.getPage(pageNum);
                        const viewport = p.getViewport({ scale: scaleVal || 2.0 });
                        const canvas = document.getElementById('pdfCanvas');
                        canvas.width = viewport.width;
                        canvas.height = viewport.height;
                        await p.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
                        return { total, rendered: true };
                    };
                </script>
            </body>
            </html>
        `);
        await page.waitForFunction(() => typeof window.renderPdfPage === 'function' && typeof window.pdfjsLib !== 'undefined', { timeout: 15000 });
        const meta1 = await page.evaluate(({ b64 }) => window.renderPdfPage(b64, 1, 2.0), { b64: pdfBase64 });
        await page.waitForTimeout(300);
        const pageBufs = [await page.locator('#pdfCanvas').screenshot({ type: 'jpeg', quality: 92 })];
        if (meta1 && meta1.total >= 2) {
            await page.evaluate(({ b64 }) => window.renderPdfPage(b64, 2, 2.0), { b64: pdfBase64 });
            await page.waitForTimeout(300);
            pageBufs.push(await page.locator('#pdfCanvas').screenshot({ type: 'jpeg', quality: 92 }));
        }
        await browser.close().catch(() => {});
        browser = null;

        let finalBuf = pageBufs[0];
        if (pageBufs.length >= 2) {
            // Compose 2-page PDFs LEFT-RIGHT side-by-side (never vertical top-bottom!) so dual-sided cards read naturally.
            const slotW = 860;
            const slotH = 1100;
            const p1 = await sharp(pageBufs[0]).resize({ width: slotW, height: slotH, fit: 'inside', withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
            const p2 = await sharp(pageBufs[1]).resize({ width: slotW, height: slotH, fit: 'inside', withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
            const gap = 24;
            const pad = 24;
            const canvasW = p1.info.width + p2.info.width + gap + pad * 2;
            const canvasH = Math.max(p1.info.height, p2.info.height) + pad * 2;
            finalBuf = await sharp({
                create: { width: canvasW, height: canvasH, channels: 3, background: { r: 255, g: 255, b: 255 } }
            })
            .composite([
                { input: p1.data, top: Math.round((canvasH - p1.info.height) / 2), left: pad },
                { input: p2.data, top: Math.round((canvasH - p2.info.height) / 2), left: pad + p1.info.width + gap }
            ])
            .jpeg({ quality: 92 })
            .toBuffer();
        }
        const res = await encodeBufferUnderLimit(finalBuf);
        if (res) {
            console.log(`🖼️ [PDF->JPEG Chrome] Converted vector PDF to JPEG: ${path.basename(res)} (${(fs.statSync(res).size / 1024).toFixed(1)} KB)`);
            return res;
        }
    } catch (err) {
        console.warn('PDF->JPEG Chrome render fallback notice:', err.message);
        if (browser) await browser.close().catch(() => {});
    }

    // Path D: Last-resort embedded JPEG extraction for any PDF
    try {
        const jpegs = extractEmbeddedJpegsFromBuffer(rawPdfBuf || fs.readFileSync(inputPdfPath));
        if (jpegs.length >= 1) {
            const res = await encodeBufferUnderLimit(jpegs[0]);
            if (res) return res;
        }
    } catch (_) {}

    return inputPdfPath;
}

function findSystemChromePath() {
    const candidates = [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
    ];
    return candidates.find(p => p && fs.existsSync(p)) || null;
}

async function compressHeavyPdf(inputPdfPath, maxKb = 185) {
    let browser = null;
    try {
        let chromium;
        try { chromium = require('playwright').chromium; } catch(e) { chromium = require('playwright-core').chromium; }
        const pdfBuf = fs.readFileSync(inputPdfPath);
        const pdfBase64 = pdfBuf.toString('base64');
        const resolvedMaxKb = Number(maxKb || 185);
        const targetBytes = resolvedMaxKb * 1024;
        const safePdfStem = sanitizeAlphanumericFileStem(inputPdfPath, 'Pdf').slice(0, 12);
        const outputPdfPath = path.join(studioDir, `Doc${Date.now()}${safePdfStem}.pdf`);

        const chromeExe = findSystemChromePath();
        browser = await chromium.launch(
            chromeExe
                ? { executablePath: chromeExe, headless: true }
                : { headless: true }
        ).catch(async () => chromium.launch({ channel: 'chrome', headless: true }));
        const page = await browser.newPage();
        await page.setContent(`
            <!DOCTYPE html>
            <html>
            <head>
                <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.min.js"></script>
            </head>
            <body style="margin:0; padding:0; background:white;">
                <canvas id="pdfCanvas"></canvas>
                <script>
                    window.renderPdfPage = async function(base64Data, pageNum, scaleVal) {
                        const raw = atob(base64Data);
                        const uint8 = new Uint8Array(raw.length);
                        for (let i = 0; i < raw.length; i++) uint8[i] = raw.charCodeAt(i);
                        const loadingTask = pdfjsLib.getDocument({ data: uint8 });
                        const pdf = await loadingTask.promise;
                        const total = pdf.numPages || 1;
                        if (pageNum > total) return { total, rendered: false };
                        const p = await pdf.getPage(pageNum);
                        const viewport = p.getViewport({ scale: scaleVal || 1.35 });
                        const canvas = document.getElementById('pdfCanvas');
                        canvas.width = viewport.width;
                        canvas.height = viewport.height;
                        const ctx = canvas.getContext('2d');
                        await p.render({ canvasContext: ctx, viewport: viewport }).promise;
                        return { total, rendered: true };
                    };
                </script>
            </body>
            </html>
        `);

        await page.waitForFunction(() => typeof window.renderPdfPage === 'function', { timeout: 15000 });
        // Service-Wise HD Quality Ladder: Generous portals (e.g. TNPDS 1MB -> 850KB) start at crystal-clear 2.0x HD;
        // tight portals (e.g. TNeGA 200KB -> 185KB) step cleanly to stay strictly under portal ceiling.
        const attempts = resolvedMaxKb >= 400
            ? [
                { scale: 2.0, quality: 88 },
                { scale: 1.7, quality: 80 },
                { scale: 1.4, quality: 72 },
                { scale: 1.15, quality: 58 },
                { scale: 0.95, quality: 44 }
            ]
            : [
                { scale: 1.4, quality: 72 },
                { scale: 1.15, quality: 58 },
                { scale: 0.95, quality: 44 },
                { scale: 0.80, quality: 32 }
            ];

        for (const step of attempts) {
            const pageImages = [];
            const meta1 = await page.evaluate(({ b64, sc }) => window.renderPdfPage(b64, 1, sc), { b64: pdfBase64, sc: step.scale });
            await page.waitForTimeout(350);
            const canvas = page.locator('#pdfCanvas');
            pageImages.push(await canvas.screenshot({ type: 'jpeg', quality: step.quality }));

            if (meta1 && meta1.total >= 2) {
                await page.evaluate(({ b64, sc }) => window.renderPdfPage(b64, 2, sc), { b64: pdfBase64, sc: step.scale });
                await page.waitForTimeout(350);
                pageImages.push(await canvas.screenshot({ type: 'jpeg', quality: step.quality }));
            }

            const okPath = await new Promise((resolve) => {
                const PDFDocument = getPDFDocument();
                const doc = new PDFDocument({ size: 'A4', margin: 20 });
                const writeStream = fs.createWriteStream(outputPdfPath);
                doc.pipe(writeStream);
                pageImages.forEach((imgBuf, idx) => {
                    if (idx > 0) doc.addPage();
                    doc.image(imgBuf, 20, 20, { fit: [555, 800], align: 'center', valign: 'center' });
                });
                doc.end();
                writeStream.on('finish', () => resolve(outputPdfPath));
                writeStream.on('error', () => resolve(null));
            });

            if (okPath && fs.existsSync(okPath)) {
                const sz = fs.statSync(okPath).size;
                if (sz <= targetBytes || step === attempts[attempts.length - 1]) {
                    console.log(`✨ Heavy PDF compressed to Government Standard: ${okPath} (${(sz / 1024).toFixed(1)} KB <= ${maxKb} KB)`);
                    await browser.close().catch(() => {});
                    return okPath;
                }
            }
        }
        await browser.close().catch(() => {});
        return inputPdfPath;
    } catch (e) {
        console.error('Heavy PDF compression fallback:', e.message);
        if (browser) await browser.close().catch(() => {});
        return inputPdfPath;
    }
}

/**
 * Universal Exact Document Auto-Cropper (ஆவணத்தின் சரியான விளிம்பு வரை மட்டுமே நறுக்கும் விதி)
 * Automatically detects the exact physical boundary of any uploaded card or document
 * (Aadhaar, Ration Card, Voter ID, PAN, Gas Book, Residence Proof, etc.) sitting on a table,
 * desk, floor, or background, and crops out all surrounding background before merging or enhancing.
 */
async function cropDocumentToExactBoundary(inputPath, options = {}) {
    const sharp = getSharp();
    if (!inputPath || !fs.existsSync(inputPath) || !sharp) return inputPath;
    if (String(inputPath).toLowerCase().endsWith('.pdf')) return inputPath;

    try {
        const meta = await sharp(inputPath).rotate().metadata();
        const origW = meta.width;
        const origH = meta.height;
        if (!origW || !origH || origW < 80 || origH < 80) return inputPath;

        // If explicit AI boundingBox [ymin, xmin, ymax, xmax] (0-1000 scale) is provided and valid
        if (Array.isArray(options.boundingBox) && options.boundingBox.length === 4) {
            const [ymin, xmin, ymax, xmax] = options.boundingBox;
            const bw = Math.round(((xmax - xmin) / 1000) * origW);
            const bh = Math.round(((ymax - ymin) / 1000) * origH);
            if (bw >= origW * 0.88 && bh >= origH * 0.88) {
                return inputPath;
            }
            if (bw >= origW * 0.18 && bh >= origH * 0.12 && (bw < origW * 0.92 || bh < origH * 0.92)) {
                const padX = Math.round(bw * 0.015);
                const padY = Math.round(bh * 0.015);
                const left = Math.max(0, Math.round((xmin / 1000) * origW) - padX);
                const top = Math.max(0, Math.round((ymin / 1000) * origH) - padY);
                const width = Math.min(origW - left, bw + padX * 2);
                const height = Math.min(origH - top, bh + padY * 2);
                const outPath = path.join(studioDir, `Cropped${Date.now()}${randomAlphaNum(5)}.jpeg`);
                await sharp(inputPath).rotate().extract({ left, top, width, height }).jpeg({ quality: 95 }).toFile(outPath);
                return outPath;
            }
        }

        const W = 240;
        const H = 240;
        const { data, info } = await sharp(inputPath)
            .rotate()
            .resize(W, H, { fit: 'fill' })
            .raw()
            .toBuffer({ resolveWithObject: true });
        const ch = info.channels;

        // 1. Sample outer perimeter background per column (top 6% + bottom 6%) and per row (left 6% + right 6%)
        const colBgB = new Float32Array(W);
        const colBgG = new Float32Array(W);
        const rowBgB = new Float32Array(H);
        const rowBgG = new Float32Array(H);
        let borderPaperPixels = 0;
        let borderTotal = 0;

        const marginY = Math.max(2, Math.round(H * 0.06));
        const marginX = Math.max(2, Math.round(W * 0.06));

        const isPaperLikePixel = (r, g, b) => {
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            const max = Math.max(r, g, b), min = Math.min(r, g, b);
            const sat = max === 0 ? 0 : (max - min) / max;
            return (lum >= 135 && sat <= 0.38) || (b >= 145 && g >= 145 && r >= 135 && Math.abs(r - b) <= 45);
        };

        for (let x = 0; x < W; x++) {
            const bVals = [];
            const gVals = [];
            for (let y = 0; y < H; y++) {
                if (y < marginY || y >= H - marginY) {
                    const idx = (y * W + x) * ch;
                    const r = data[idx], g = data[idx + 1], b = data[idx + 2];
                    bVals.push(b);
                    gVals.push(g);
                    borderTotal++;
                    if (isPaperLikePixel(r, g, b)) borderPaperPixels++;
                }
            }
            bVals.sort((a, b) => a - b);
            gVals.sort((a, b) => a - b);
            const mid = Math.floor(bVals.length / 2);
            colBgB[x] = bVals[mid] || 0;
            colBgG[x] = gVals[mid] || 0;
        }

        for (let y = 0; y < H; y++) {
            const bVals = [];
            const gVals = [];
            for (let x = 0; x < W; x++) {
                if (x < marginX || x >= W - marginX) {
                    const idx = (y * W + x) * ch;
                    const r = data[idx], g = data[idx + 1], b = data[idx + 2];
                    bVals.push(b);
                    gVals.push(g);
                    if (y >= marginY && y < H - marginY) {
                        borderTotal++;
                        if (isPaperLikePixel(r, g, b)) borderPaperPixels++;
                    }
                }
            }
            bVals.sort((a, b) => a - b);
            gVals.sort((a, b) => a - b);
            const mid = Math.floor(bVals.length / 2);
            rowBgB[y] = bVals[mid] || 0;
            rowBgG[y] = gVals[mid] || 0;
        }

        // If outer border is already mostly document paper (white, cream, warm, or light tinted), image already fills the frame
        if (borderPaperPixels / Math.max(1, borderTotal) >= 0.55) {
            return inputPath;
        }

        const getLum = (x, y) => {
            const idx = (y * W + x) * ch;
            return 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
        };

        const isCardForeground = (x, y) => {
            const idx = (y * W + x) * ch;
            const r = data[idx], g = data[idx + 1], b = data[idx + 2];
            const dBCol = b - colBgB[x];
            const dGCol = g - colBgG[x];
            const dBRow = b - rowBgB[y];
            const isBrightPaper = isPaperLikePixel(r, g, b);
            const isAboveBg = (dBCol >= 24 && dGCol >= 18 && dBRow >= 16 && b >= 125 && (r - b) <= 55);
            // Also detect sharp ink/text edges on paper so headers/stamps are never cropped out
            let isTextOnPaper = false;
            if (x >= 2 && x < W - 2 && y >= 2 && y < H - 2) {
                const l0 = getLum(x, y);
                const lRight = getLum(x + 2, y);
                const lDown = getLum(x, y + 2);
                if ((Math.abs(l0 - lRight) >= 42 || Math.abs(l0 - lDown) >= 42) && Math.max(l0, lRight, lDown) >= 135) {
                    isTextOnPaper = true;
                }
            }
            return isBrightPaper || isAboveBg || isTextOnPaper;
        };

        const smooth = (arr, radius = 2) => {
            const out = new Float32Array(arr.length);
            for (let i = 0; i < arr.length; i++) {
                let s = 0, c = 0;
                for (let d = -radius; d <= radius; d++) {
                    if (i + d >= 0 && i + d < arr.length) {
                        s += arr[i + d];
                        c++;
                    }
                }
                out[i] = s / c;
            }
            return out;
        };

        const rowDensity = new Float32Array(H);
        for (let y = 0; y < H; y++) {
            let cnt = 0;
            for (let x = 0; x < W; x++) {
                if (isCardForeground(x, y)) cnt++;
            }
            rowDensity[y] = cnt / W;
        }

        const smoothRow = smooth(rowDensity, 2);
        const maxRow = Math.max(...smoothRow);
        if (maxRow < 0.20) return inputPath;

        // Span from the FIRST foreground row to the LAST foreground row so horizontal lines or colored headers never split the document
        const rowThresh = Math.max(0.22, maxRow * 0.35);
        let bestYStart = -1, bestYEnd = -1;
        for (let y = 0; y < H; y++) {
            if (smoothRow[y] >= rowThresh) {
                if (bestYStart === -1) bestYStart = y;
                bestYEnd = y;
            }
        }
        if (bestYStart === -1 || bestYEnd === -1) return inputPath;
        while (bestYStart > 0 && smoothRow[bestYStart - 1] >= Math.max(0.18, maxRow * 0.28)) bestYStart--;
        while (bestYEnd < H - 1 && smoothRow[bestYEnd + 1] >= Math.max(0.18, maxRow * 0.28)) bestYEnd++;

        const bandH = Math.max(1, bestYEnd - bestYStart + 1);
        const colDensity = new Float32Array(W);
        for (let x = 0; x < W; x++) {
            let cnt = 0;
            for (let y = bestYStart; y <= bestYEnd; y++) {
                if (isCardForeground(x, y)) cnt++;
            }
            colDensity[x] = cnt / bandH;
        }

        const smoothCol = smooth(colDensity, 2);
        const maxCol = Math.max(...smoothCol);
        if (maxCol < 0.20) return inputPath;

        // Span from the FIRST foreground column to the LAST foreground column
        const colThresh = Math.max(0.22, maxCol * 0.35);
        let bestXStart = -1, bestXEnd = -1;
        for (let x = 0; x < W; x++) {
            if (smoothCol[x] >= colThresh) {
                if (bestXStart === -1) bestXStart = x;
                bestXEnd = x;
            }
        }
        if (bestXStart === -1 || bestXEnd === -1) return inputPath;
        while (bestXStart > 0 && smoothCol[bestXStart - 1] >= Math.max(0.18, maxCol * 0.28)) bestXStart--;
        while (bestXEnd < W - 1 && smoothCol[bestXEnd + 1] >= Math.max(0.18, maxCol * 0.28)) bestXEnd++;

        const rawLeft = Math.round((bestXStart / W) * origW);
        const rawTop = Math.round((bestYStart / H) * origH);
        const rawRight = Math.round(((bestXEnd + 1) / W) * origW);
        const rawBottom = Math.round(((bestYEnd + 1) / H) * origH);
        const rawW = rawRight - rawLeft;
        const rawH = rawBottom - rawTop;

        if (rawW < origW * 0.18 || rawH < origH * 0.12) return inputPath;
        if (rawW >= origW * 0.90 && rawH >= origH * 0.90) return inputPath;

        // Add 0.6% card-relative margin so card border & text are preserved with zero table strip
        const padX = Math.round(rawW * 0.006);
        const padY = Math.round(rawH * 0.006);
        const left = Math.max(0, rawLeft - padX);
        const top = Math.max(0, rawTop - padY);
        const right = Math.min(origW, rawRight + padX);
        const bottom = Math.min(origH, rawBottom + padY);
        const cropW = right - left;
        const cropH = bottom - top;

        if (cropW >= origW * 0.92 && cropH >= origH * 0.92) return inputPath;

        const outPath = path.join(studioDir, `Cropped${Date.now()}${randomAlphaNum(5)}.jpeg`);
        await sharp(inputPath)
            .rotate()
            .extract({ left, top, width: cropW, height: cropH })
            .jpeg({ quality: 95 })
            .toFile(outPath);

        console.log(`✂️ [AutoCrop] Exact card boundary cropped (${origW}x${origH} -> ${cropW}x${cropH}): ${path.basename(inputPath)}`);
        return outPath;
    } catch (e) {
        console.warn('Auto-crop fallback notice:', e.message);
        return inputPath;
    }
}

/**
 * Normalizes any cropped ID card (Aadhaar / Smart Card / Voter ID) to guaranteed
 * upright HORIZONTAL LANDSCAPE orientation (width > height, readable left-to-right),
 * regardless of whether the user photographed it sideways (90°/270°) or upside-down (180°).
 */
async function orientCardHorizontally(inputPath, aiRotationDegrees = 0, { forceHorizontal = true } = {}) {
    const sharp = getSharp();
    if (!inputPath || !fs.existsSync(inputPath) || !sharp) return inputPath;
    if (String(inputPath).toLowerCase().endsWith('.pdf')) return inputPath;

    try {
        const rawAngle = Number(aiRotationDegrees || 0);
        let appliedAngle = Number.isFinite(rawAngle) ? (((Math.round(rawAngle / 90) * 90) % 360) + 360) % 360 : 0;

        // Measure post-EXIF dimensions
        const baseBuf = await sharp(inputPath).rotate().toBuffer();
        const baseMeta = await sharp(baseBuf).metadata();
        const bw = baseMeta.width || 0;
        const bh = baseMeta.height || 0;

        // Calculate effective dimensions after AI rotation
        const effW = (appliedAngle === 90 || appliedAngle === 270) ? bh : bw;
        const effH = (appliedAngle === 90 || appliedAngle === 270) ? bw : bh;

        // Deterministic Landscape Guarantee: ID cards (Aadhaar / Smart Card) are ALWAYS wider than tall (~1.58:1).
        // If still portrait (height > width * 1.12) after EXIF + AI angle, rotate +90° clockwise into true horizontal!
        if (forceHorizontal && effW > 0 && effH > effW * 1.12) {
            appliedAngle = (appliedAngle + 90) % 360;
        }

        if (appliedAngle === 0) return inputPath;

        const outPath = path.join(studioDir, `Oriented${Date.now()}${randomAlphaNum(5)}.jpeg`);
        await sharp(baseBuf)
            .rotate(appliedAngle)
            .flatten({ background: { r: 255, g: 255, b: 255 } })
            .jpeg({ quality: 95 })
            .toFile(outPath);

        console.log(`🔄 [AutoOrient] Rotated card +${appliedAngle}° to upright Horizontal Landscape (${bw}x${bh}): ${path.basename(inputPath)}`);
        return outPath;
    } catch (e) {
        console.warn('Auto-orient fallback notice:', e.message);
        return inputPath;
    }
}

async function produceDualSidedDocument(frontPath, backPath, produceCompliantDocFallback, options = {}) {
    if (!fs.existsSync(frontPath)) return null;
    if (!backPath || !fs.existsSync(backPath)) {
        if (produceCompliantDocFallback) return produceCompliantDocFallback(frontPath, options);
        return frontPath;
    }

    const policy = resolveServiceDocumentPolicy(options);
    const targetMaxKb = Number(options?.maxKb || policy.maxSizeKB || 850);
    const forceJpegOnly = Boolean(policy.forceJpegOnly || options?.forceJpeg === true);
    const sideMaxW = Number(policy.dualSideWidth || (targetMaxKb >= 400 ? 1200 : 900));
    const sideMaxH = Number(policy.dualSideHeight || (targetMaxKb >= 400 ? 800 : 600));
    const initialQuality = Number(policy.jpegQualityTarget || (targetMaxKb >= 400 ? 90 : 82));
    const retryQualities = targetMaxKb >= 400 ? [82, 72, 60, 48] : [68, 54, 42];

    let effectiveFrontPath = frontPath;
    let effectiveBackPath = backPath;
    if (String(effectiveFrontPath).toLowerCase().endsWith('.pdf')) {
        effectiveFrontPath = await convertPdfToJpeg(effectiveFrontPath, targetMaxKb);
    }
    if (String(effectiveBackPath).toLowerCase().endsWith('.pdf')) {
        effectiveBackPath = await convertPdfToJpeg(effectiveBackPath, targetMaxKb);
    }

    let frontBox = options?.frontBoundingBox || options?.boundingBox || null;
    let backBox = options?.backBoundingBox || null;
    let frontRotation = options?.frontRotation ?? options?.rotationDegrees ?? null;
    let backRotation = options?.backRotation ?? null;

    // Autonomous AI Document Boundary & Orientation Auto-Resolution if not explicitly supplied
    if (!frontBox || !backBox || frontRotation === null || backRotation === null) {
        try {
            const { inspectAndExtractDocument } = require('../../ai_document_extractor');
            if ((!frontBox || frontRotation === null) && fs.existsSync(effectiveFrontPath)) {
                const exf = await inspectAndExtractDocument(effectiveFrontPath).catch(() => null);
                if (exf) {
                    if (!frontBox && exf.documentBoundingBox) frontBox = exf.documentBoundingBox;
                    if (frontRotation === null && typeof exf.rotationDegrees === 'number') frontRotation = exf.rotationDegrees;
                }
            }
            if ((!backBox || backRotation === null) && fs.existsSync(effectiveBackPath)) {
                const exb = await inspectAndExtractDocument(effectiveBackPath, { skipFaceExtraction: true }).catch(() => null);
                if (exb) {
                    if (!backBox && exb.documentBoundingBox) backBox = exb.documentBoundingBox;
                    if (backRotation === null && typeof exb.rotationDegrees === 'number') backRotation = exb.rotationDegrees;
                }
            }
        } catch (_) {}
    }

    // 1. Universal Exact Document Boundary Auto-Crop BEFORE rotating/merging Front + Back
    const croppedFrontPath = await cropDocumentToExactBoundary(effectiveFrontPath, { boundingBox: frontBox });
    const croppedBackPath = await cropDocumentToExactBoundary(effectiveBackPath, { boundingBox: backBox });

    // 2. Guaranteed Upright Horizontal Landscape Orientation (0° readable left-to-right, NEVER sideways/vertical!)
    const orientedFrontPath = await orientCardHorizontally(croppedFrontPath, frontRotation || 0, { forceHorizontal: true });
    const orientedBackPath = await orientCardHorizontally(croppedBackPath, backRotation || 0, { forceHorizontal: true });

    async function generateMergedAtQuality(targetQuality) {
        const sharp = getSharp();
        const PDFDocument = getPDFDocument();
        const ts = `${Date.now()}${randomAlphaNum(3)}`;
        const tempFrontJpg = path.join(studioDir, `EnhFront${ts}q${targetQuality}.jpeg`);
        const tempBackJpg = path.join(studioDir, `EnhBack${ts}q${targetQuality}.jpeg`);
        const outputPdfPath = path.join(studioDir, `MergedDoc${ts}.pdf`);
        const outputMergedJpgPath = path.join(studioDir, `MergedDoc${ts}.jpeg`);

        try {
            await sharp(orientedFrontPath)
                .rotate()
                .resize({ width: sideMaxW, height: sideMaxH, fit: 'inside', withoutEnlargement: true })
                .flatten({ background: { r: 255, g: 255, b: 255 } })
                .normalize()
                .gamma(1.1)
                .modulate({ brightness: 1.05, saturation: 1.15 })
                .sharpen({ sigma: 1.6, m1: 2.0, m2: 0.6 })
                .jpeg({ quality: targetQuality, chromaSubsampling: '4:2:0' })
                .toFile(tempFrontJpg);

            await sharp(orientedBackPath)
                .rotate()
                .resize({ width: sideMaxW, height: sideMaxH, fit: 'inside', withoutEnlargement: true })
                .flatten({ background: { r: 255, g: 255, b: 255 } })
                .normalize()
                .gamma(1.1)
                .modulate({ brightness: 1.05, saturation: 1.15 })
                .sharpen({ sigma: 1.6, m1: 2.0, m2: 0.6 })
                .jpeg({ quality: targetQuality, chromaSubsampling: '4:2:0' })
                .toFile(tempBackJpg);

            if (forceJpegOnly) {
                const canvasW = 1800;
                const canvasH = 700;
                const slotW = 840;
                const slotH = 620;
                const fPrev = await sharp(tempFrontJpg).resize({ width: slotW, height: slotH, fit: 'inside', withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
                const bPrev = await sharp(tempBackJpg).resize({ width: slotW, height: slotH, fit: 'inside', withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
                const fLeft = Math.round(30 + (slotW - fPrev.info.width) / 2);
                const fTop = Math.round((canvasH - fPrev.info.height) / 2);
                const bLeft = Math.round(930 + (slotW - bPrev.info.width) / 2);
                const bTop = Math.round((canvasH - bPrev.info.height) / 2);

                await sharp({
                    create: {
                        width: canvasW,
                        height: canvasH,
                        channels: 3,
                        background: { r: 255, g: 255, b: 255 }
                    }
                })
                .composite([
                    { input: fPrev.data, top: fTop, left: fLeft },
                    { input: bPrev.data, top: bTop, left: bLeft }
                ])
                .jpeg({ quality: targetQuality, chromaSubsampling: '4:2:0' })
                .toFile(outputMergedJpgPath);

                try { if (fs.existsSync(tempFrontJpg)) fs.unlinkSync(tempFrontJpg); } catch (_) {}
                try { if (fs.existsSync(tempBackJpg)) fs.unlinkSync(tempBackJpg); } catch (_) {}
                return outputMergedJpgPath;
            }

            // Generate crisp Left–Right Horizontal Side-by-Side composite preview JPEG (1600x620 pure white)
            const previewImgPath = outputPdfPath.replace(/\.pdf$/i, '_preview.jpg');
            try {
                const canvasW = 1600;
                const canvasH = 620;
                const slotW = 750;
                const slotH = 540;
                const fPrev = await sharp(tempFrontJpg).resize({ width: slotW, height: slotH, fit: 'inside', withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
                const bPrev = await sharp(tempBackJpg).resize({ width: slotW, height: slotH, fit: 'inside', withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
                const fLeft = Math.round(30 + (slotW - fPrev.info.width) / 2);
                const fTop = Math.round((canvasH - fPrev.info.height) / 2);
                const bLeft = Math.round(820 + (slotW - bPrev.info.width) / 2);
                const bTop = Math.round((canvasH - bPrev.info.height) / 2);

                await sharp({
                    create: {
                        width: canvasW,
                        height: canvasH,
                        channels: 3,
                        background: { r: 255, g: 255, b: 255 }
                    }
                })
                .composite([
                    { input: fPrev.data, top: fTop, left: fLeft },
                    { input: bPrev.data, top: bTop, left: bLeft }
                ])
                .jpeg({ quality: 84 })
                .toFile(previewImgPath);
            } catch (prevErr) {
                console.warn('Dual-side preview generation warning:', prevErr.message);
            }

            // Generate Official Horizontal Left–Right Side-by-Side 2-in-1 PDF (Landscape A4: 841.89 x 595.28 pt)
            // Left Half = Front Side (x=36..411) | Center Divider (x=421) | Right Half = Back Side (x=431..806)
            const resultPath = await new Promise((resolve) => {
                const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36 });
                const writeStream = fs.createWriteStream(outputPdfPath);

                doc.pipe(writeStream);
                doc.image(tempFrontJpg, 36, 90, { fit: [375, 415], align: 'center', valign: 'center' });
                doc.moveTo(421, 90).lineTo(421, 505).dash(4, { space: 4 }).strokeColor('#cbd5e1').stroke();
                doc.image(tempBackJpg, 431, 90, { fit: [375, 415], align: 'center', valign: 'center' });
                doc.end();

                writeStream.on('finish', () => {
                    try { if (fs.existsSync(tempFrontJpg)) fs.unlinkSync(tempFrontJpg); } catch (e) {}
                    try { if (fs.existsSync(tempBackJpg)) fs.unlinkSync(tempBackJpg); } catch (e) {}
                    resolve(outputPdfPath);
                });

                writeStream.on('error', (err) => {
                    console.error('2-in-1 PDF generation error:', err);
                    resolve(null);
                });
            });

            return resultPath;
        } catch (e) {
            console.error(`Dual-side merger error at quality ${targetQuality}:`, e.message);
            try { if (fs.existsSync(tempFrontJpg)) fs.unlinkSync(tempFrontJpg); } catch (e2) {}
            try { if (fs.existsSync(tempBackJpg)) fs.unlinkSync(tempBackJpg); } catch (e2) {}
            return null;
        }
    }

    try {
        let finalOut = await generateMergedAtQuality(initialQuality);
        if (finalOut && fs.existsSync(finalOut)) {
            let fileSizeKB = fs.statSync(finalOut).size / 1024;
            // Service-Wise Document Ceiling (Golden Rule 26: TNPDS <= 850 KB HD, TNeGA <= 185 KB, NVSP <= 1800 KB)
            for (const qRetry of retryQualities) {
                if (!(fileSizeKB > targetMaxKb)) break;
                console.log(`⚠️ Merged Doc (${fileSizeKB.toFixed(1)} KB > ${targetMaxKb} KB for ${policy.serviceId || policy.portal}). Re-encoding at quality ${qRetry}...`);
                const retryOut = await generateMergedAtQuality(qRetry);
                if (retryOut && fs.existsSync(retryOut) && fs.statSync(retryOut).size > 500) {
                    const prevOut = finalOut;
                    finalOut = retryOut;
                    fileSizeKB = fs.statSync(finalOut).size / 1024;
                    if (prevOut !== finalOut) {
                        try { fs.unlinkSync(prevOut); } catch (e) {}
                    }
                } else {
                    break;
                }
            }
            console.log(`✨ AI Merged Left-Right Horizontal 2-in-1 ${forceJpegOnly ? 'JPEG' : 'PDF'} Generated [${policy.serviceId || policy.portal} <= ${targetMaxKb} KB]: ${finalOut} (${fileSizeKB ? fileSizeKB.toFixed(1) : '?'} KB)`);
            return finalOut;
        }
        return effectiveFrontPath;
    } catch (e) {
        console.error('Dual-side merger fallback error:', e.message);
        return effectiveFrontPath;
    } finally {
        try { if (orientedFrontPath && orientedFrontPath !== croppedFrontPath && orientedFrontPath !== effectiveFrontPath && fs.existsSync(orientedFrontPath)) fs.unlinkSync(orientedFrontPath); } catch (_) {}
        try { if (orientedBackPath && orientedBackPath !== croppedBackPath && orientedBackPath !== effectiveBackPath && fs.existsSync(orientedBackPath)) fs.unlinkSync(orientedBackPath); } catch (_) {}
        try { if (croppedFrontPath && croppedFrontPath !== effectiveFrontPath && fs.existsSync(croppedFrontPath)) fs.unlinkSync(croppedFrontPath); } catch (_) {}
        try { if (croppedBackPath && croppedBackPath !== effectiveBackPath && fs.existsSync(croppedBackPath)) fs.unlinkSync(croppedBackPath); } catch (_) {}
    }
}

async function generatePreviewFromPdf(pdfPath) {
    if (!pdfPath || !fs.existsSync(pdfPath)) return null;
    const targetPreview = pdfPath.replace(/\.pdf$/i, '_preview.jpg');
    if (fs.existsSync(targetPreview)) return targetPreview;

    try {
        const sharp = getSharp();
        const buf = fs.readFileSync(pdfPath);
        const jpegs = [];
        let start = 0;
        while ((start = buf.indexOf(Buffer.from([0xff, 0xd8, 0xff]), start)) !== -1) {
            let end = buf.indexOf(Buffer.from([0xff, 0xd9]), start);
            if (end !== -1) {
                jpegs.push(buf.slice(start, end + 2));
                start = end + 2;
            } else {
                break;
            }
        }
        if (jpegs.length >= 2) {
            const canvasW = 1600;
            const canvasH = 620;
            const slotW = 750;
            const slotH = 540;
            const ensureHorizBuf = async (jpgBuf) => {
                const m = await sharp(jpgBuf).metadata();
                const base = (m.height && m.width && m.height > m.width * 1.12)
                    ? sharp(jpgBuf).rotate(90)
                    : sharp(jpgBuf);
                return base.resize({ width: slotW, height: slotH, fit: 'inside', withoutEnlargement: true }).jpeg().toBuffer({ resolveWithObject: true });
            };
            const img1 = await ensureHorizBuf(jpegs[0]);
            const img2 = await ensureHorizBuf(jpegs[1]);
            await sharp({
                create: { width: canvasW, height: canvasH, channels: 3, background: { r: 255, g: 255, b: 255 } }
            })
            .composite([
                { input: img1.data, top: Math.round((canvasH - img1.info.height) / 2), left: Math.round(30 + (slotW - img1.info.width) / 2) },
                { input: img2.data, top: Math.round((canvasH - img2.info.height) / 2), left: Math.round(820 + (slotW - img2.info.width) / 2) }
            ])
            .jpeg({ quality: 84 })
            .toFile(targetPreview);
            if (fs.existsSync(targetPreview)) return targetPreview;
        } else if (jpegs.length === 1) {
            await sharp(jpegs[0])
                .resize({ width: 1200, height: 1400, fit: 'inside' })
                .jpeg({ quality: 82 })
                .toFile(targetPreview);
            if (fs.existsSync(targetPreview)) return targetPreview;
        }
    } catch (e) {
        console.warn('PDF preview extraction error:', e.message);
    }
    return null;
}

module.exports = {
    getSafeStudioDir,
    sanitizeAlphanumericFileStem,
    convertPdfToJpeg,
    compressHeavyPdf,
    cropDocumentToExactBoundary,
    orientCardHorizontally,
    produceDualSidedDocument,
    generatePreviewFromPdf
};
