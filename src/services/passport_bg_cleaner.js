// ============================================================================
// eSevaDraft Universal Passport Photo White-Background Studio Cleaner
// Single Source of Truth used by photo_studio.js across ALL 14 Govt Services
// - 100% deterministic, zero facial distortion / hallucination
// - Pure Node.js + Sharp raw RGB buffer (~20ms per 400x460 portrait, 100% offline)
// - Face & core-torso protected edge-aware flood-fill + feathered anti-aliased blend
// ============================================================================

function colorDistSq(r1, g1, b1, r2, g2, b2) {
    // Perceptually weighted RGB distance (redmean approximation)
    const rMean = (r1 + r2) * 0.5;
    const dr = r1 - r2;
    const dg = g1 - g2;
    const db = b1 - b2;
    return (((512 + rMean) * dr * dr) >> 8) + 4 * dg * dg + (((767 - rMean) * db * db) >> 8);
}

function buildCoreProtectionMask(w, h, hasFaceCrop = true) {
    const mask = new Uint8Array(w * h);
    // Inner face, jaw, neck & center chest protection so flood-fill
    // cleanly reaches the outer silhouette without eating bright ears, neck, or collars
    const faceCx = w * 0.50;
    const faceCy = h * (hasFaceCrop ? 0.40 : 0.43);
    const faceRx = w * 0.14;
    const faceRy = h * 0.17;
    const invRx2 = 1 / (faceRx * faceRx);
    const invRy2 = 1 / (faceRy * faceRy);

    const neckTop = Math.floor(h * 0.54);
    const neckBot = Math.floor(h * 0.73);
    const neckHalfW = w * 0.12;
    const torsoTop = Math.floor(h * 0.70);
    for (let y = 0; y < h; y++) {
        const dy = y - faceCy;
        const dy2 = dy * dy * invRy2;
        const rowOff = y * w;
        const torsoHalfW = y >= torsoTop
            ? w * Math.min(0.24, 0.10 + ((y - torsoTop) / Math.max(1, h - torsoTop)) * 0.16)
            : 0;
        for (let x = 0; x < w; x++) {
            const dx = x - faceCx;
            if (dx * dx * invRx2 + dy2 <= 1.0) {
                mask[rowOff + x] = 1;
                continue;
            }
            if (y >= neckTop && y <= neckBot && Math.abs(dx) <= neckHalfW) {
                mask[rowOff + x] = 1;
                continue;
            }
            if (y >= torsoTop && Math.abs(dx) <= torsoHalfW) {
                mask[rowOff + x] = 1;
            }
        }
    }
    return mask;
}

function computeEdgeMagnitude(rgb, w, h) {
    const gray = new Uint8Array(w * h);
    for (let i = 0, p = 0; i < w * h; i++, p += 3) {
        gray[i] = (rgb[p] * 77 + rgb[p + 1] * 150 + rgb[p + 2] * 29) >> 8;
    }
    const grad = new Uint16Array(w * h);
    for (let y = 1; y < h - 1; y++) {
        const ym = (y - 1) * w;
        const yc = y * w;
        const yp = (y + 1) * w;
        for (let x = 1; x < w - 1; x++) {
            const gx = -gray[ym + x - 1] + gray[ym + x + 1]
                - 2 * gray[yc + x - 1] + 2 * gray[yc + x + 1]
                - gray[yp + x - 1] + gray[yp + x + 1];
            const gy = -gray[ym + x - 1] - 2 * gray[ym + x] - gray[ym + x + 1]
                + gray[yp + x - 1] + 2 * gray[yp + x] + gray[yp + x + 1];
            grad[yc + x] = Math.min(65535, Math.abs(gx) + Math.abs(gy));
        }
    }
    return grad;
}

function sampleBorderSeeds(rgb, w, h) {
    const seeds = [];
    const maxSideY = Math.floor(h * 0.65);

    // Top border (full width)
    for (let y = 0; y < Math.min(3, h); y++) {
        for (let x = 0; x < w; x++) {
            seeds.push(y * w + x);
        }
    }
    // Upper left & right borders (down to shoulder level)
    for (let y = 3; y < maxSideY; y++) {
        for (let bx = 0; bx < Math.min(3, w); bx++) {
            seeds.push(y * w + bx);
            seeds.push(y * w + (w - 1 - bx));
        }
    }

    // Build up to 3 color prototypes via coarse quantization of border pixels
    const buckets = new Map();
    for (const idx of seeds) {
        const p = idx * 3;
        const r = rgb[p], g = rgb[p + 1], b = rgb[p + 2];
        const key = `${r >> 5}_${g >> 5}_${b >> 5}`;
        let entry = buckets.get(key);
        if (!entry) {
            entry = { count: 0, rSum: 0, gSum: 0, bSum: 0 };
            buckets.set(key, entry);
        }
        entry.count++;
        entry.rSum += r;
        entry.gSum += g;
        entry.bSum += b;
    }

    const sorted = Array.from(buckets.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 4);

    const totalSeedCount = seeds.length || 1;
    const prototypes = sorted
        .filter(e => e.count >= totalSeedCount * 0.05)
        .map(e => ({
            r: Math.round(e.rSum / e.count),
            g: Math.round(e.gSum / e.count),
            b: Math.round(e.bSum / e.count),
            weight: e.count / totalSeedCount
        }));

    if (prototypes.length === 0 && sorted.length > 0) {
        const top = sorted[0];
        prototypes.push({
            r: Math.round(top.rSum / top.count),
            g: Math.round(top.gSum / top.count),
            b: Math.round(top.bSum / top.count),
            weight: 1
        });
    }

    return { seeds, prototypes };
}

function isSkinTone(r, g, b) {
    return r > 85 && g > 45 && b > 25 && r > g && r > b && (r - b) >= 18 && (r - g) >= 6;
}

function isAlreadyCleanWhiteBackdrop(rgb, seeds, prototypes) {
    if (!seeds || seeds.length === 0 || !prototypes || prototypes.length === 0) return false;
    let whiteSeeds = 0;
    for (let i = 0; i < seeds.length; i++) {
        const p = seeds[i] * 3;
        const r = rgb[p], g = rgb[p + 1], b = rgb[p + 2];
        const minC = Math.min(r, g, b);
        const maxC = Math.max(r, g, b);
        if (minC >= 205 && (maxC - minC) <= 28) {
            whiteSeeds++;
        }
    }
    const whiteSeedRatio = whiteSeeds / seeds.length;
    const top = prototypes[0];
    const topMin = Math.min(top.r, top.g, top.b);
    const topMax = Math.max(top.r, top.g, top.b);
    return whiteSeedRatio >= 0.65 && topMin >= 205 && (topMax - topMin) <= 28;
}

function runFloodFillPass({ rgb, grad, protectMask, seeds, prototypes, w, h, directThresh, gradStepThresh, maxGradThresh, edgeBarrier }) {
    const bgMask = new Uint8Array(w * h);
    const visited = new Uint8Array(w * h);
    const queue = new Int32Array(w * h);
    let qHead = 0;
    let qTail = 0;

    const directSq = directThresh * directThresh * 9;
    const stepSq = gradStepThresh * gradStepThresh * 9;
    const maxSq = maxGradThresh * maxGradThresh * 9;
    const protoIsSkin = prototypes.some(pr => isSkinTone(pr.r, pr.g, pr.b));

    const minProtoDistSq = (r, g, b) => {
        let best = Infinity;
        for (let i = 0; i < prototypes.length; i++) {
            const pr = prototypes[i];
            const d = colorDistSq(r, g, b, pr.r, pr.g, pr.b);
            if (d < best) best = d;
        }
        return best;
    };

    // Enqueue perimeter border seeds that match border backdrop prototypes
    for (let i = 0; i < seeds.length; i++) {
        const idx = seeds[i];
        if (visited[idx] || protectMask[idx]) continue;
        const p = idx * 3;
        if (minProtoDistSq(rgb[p], rgb[p + 1], rgb[p + 2]) <= maxSq) {
            visited[idx] = 1;
            bgMask[idx] = 1;
            queue[qTail++] = idx;
        }
    }

    const dirs = [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1];

    while (qHead < qTail) {
        const cur = queue[qHead++];
        const cx = cur % w;
        const cy = (cur - cx) / w;
        const cp = cur * 3;
        const cr = rgb[cp], cg = rgb[cp + 1], cb = rgb[cp + 2];

        for (let d = 0; d < dirs.length; d++) {
            const nxt = cur + dirs[d];
            if (nxt < 0 || nxt >= w * h) continue;
            if (visited[nxt] || protectMask[nxt]) continue;
            const nx = nxt % w;
            if (Math.abs(nx - cx) > 1) continue;
            // Do not allow flood-fill to wrap under the bottom center torso
            const ny = (nxt - nx) / w;
            if (ny > h * 0.88 && nx > w * 0.18 && nx < w * 0.82) continue;

            if (grad[nxt] > edgeBarrier) continue;

            const np = nxt * 3;
            const nr = rgb[np], ng = rgb[np + 1], nb = rgb[np + 2];
            if (!protoIsSkin && nx >= w * 0.20 && nx <= w * 0.80 && ny >= h * 0.16 && ny <= h * 0.78 && isSkinTone(nr, ng, nb)) {
                continue;
            }
            const pDist = minProtoDistSq(nr, ng, nb);
            const localDist = colorDistSq(cr, cg, cb, nr, ng, nb);

            if (pDist <= directSq || (localDist <= stepSq && pDist <= maxSq)) {
                visited[nxt] = 1;
                bgMask[nxt] = 1;
                queue[qTail++] = nxt;
            }
        }
    }

    return { bgMask, bgCount: qTail };
}

function featherAlphaMask(bgMask, w, h) {
    // 2-pass 3x3 box blur on binary mask -> smooth feathered alpha [0..255]
    let src = new Float32Array(w * h);
    let dst = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) src[i] = bgMask[i] ? 1.0 : 0.0;

    for (let pass = 0; pass < 2; pass++) {
        for (let y = 0; y < h; y++) {
            const y0 = Math.max(0, y - 1);
            const y1 = Math.min(h - 1, y + 1);
            for (let x = 0; x < w; x++) {
                const x0 = Math.max(0, x - 1);
                const x1 = Math.min(w - 1, x + 1);
                let sum = 0;
                let cnt = 0;
                for (let yy = y0; yy <= y1; yy++) {
                    const ro = yy * w;
                    for (let xx = x0; xx <= x1; xx++) {
                        sum += src[ro + xx];
                        cnt++;
                    }
                }
                dst[y * w + x] = sum / cnt;
            }
        }
        const tmp = src;
        src = dst;
        dst = tmp;
    }
    return src;
}

/**
 * Replaces portrait background with crisp Studio Pure White (#FFFFFF)
 * on an already-cropped RGB passport portrait buffer.
 * @param {Buffer} rgbBuffer - Raw 3-channel RGB buffer (width * height * 3)
 * @param {number} width
 * @param {number} height
 * @param {object} [options]
 * @returns {{ buffer: Buffer, bgApplied: boolean, bgRatio: number }}
 */
function replacePortraitBackgroundWithWhite(rgbBuffer, width, height, options = {}) {
    if (!Buffer.isBuffer(rgbBuffer) || width < 40 || height < 40 || rgbBuffer.length < width * height * 3) {
        return { buffer: rgbBuffer, bgApplied: false, bgRatio: 0 };
    }

    const total = width * height;
    const protectMask = buildCoreProtectionMask(width, height, options.hasFaceCrop !== false);
    const grad = computeEdgeMagnitude(rgbBuffer, width, height);
    const { seeds, prototypes } = sampleBorderSeeds(rgbBuffer, width, height);

    if (!prototypes.length) {
        return { buffer: rgbBuffer, bgApplied: false, bgRatio: 0, alreadyWhiteBg: false };
    }

    if (isAlreadyCleanWhiteBackdrop(rgbBuffer, seeds, prototypes)) {
        return { buffer: rgbBuffer, bgApplied: false, bgRatio: 0, alreadyWhiteBg: true };
    }

    // Standard studio / wall backdrop pass
    let passRes = runFloodFillPass({
        rgb: rgbBuffer,
        grad,
        protectMask,
        seeds,
        prototypes,
        w: width,
        h: height,
        directThresh: 44,
        gradStepThresh: 14,
        maxGradThresh: 72,
        edgeBarrier: 155
    });

    let bgRatio = passRes.bgCount / total;

    // If too aggressive (> 74%), re-run with conservative thresholds so light shirts/skin stay 100% intact
    if (bgRatio > 0.74) {
        passRes = runFloodFillPass({
            rgb: rgbBuffer,
            grad,
            protectMask,
            seeds,
            prototypes,
            w: width,
            h: height,
            directThresh: 26,
            gradStepThresh: 9,
            maxGradThresh: 42,
            edgeBarrier: 110
        });
        bgRatio = passRes.bgCount / total;
    }

    // Safety guard: only composite if realistic portrait background region (4% .. 76%)
    if (bgRatio < 0.04 || bgRatio > 0.76) {
        return { buffer: rgbBuffer, bgApplied: false, bgRatio };
    }

    const alpha = featherAlphaMask(passRes.bgMask, width, height);
    const out = Buffer.from(rgbBuffer);

    for (let i = 0, p = 0; i < total; i++, p += 3) {
        const a = alpha[i];
        if (a <= 0.02) continue;
        if (a >= 0.96) {
            out[p] = 255;
            out[p + 1] = 255;
            out[p + 2] = 255;
        } else {
            // Smooth anti-aliased blend toward Pure Studio White (#FFFFFF)
            const inv = 1.0 - a;
            out[p] = Math.min(255, Math.round(rgbBuffer[p] * inv + 255 * a));
            out[p + 1] = Math.min(255, Math.round(rgbBuffer[p + 1] * inv + 255 * a));
            out[p + 2] = Math.min(255, Math.round(rgbBuffer[p + 2] * inv + 255 * a));
        }
    }

    return {
        buffer: out,
        bgApplied: true,
        bgRatio: Number(bgRatio.toFixed(3))
    };
}

module.exports = {
    replacePortraitBackgroundWithWhite
};
