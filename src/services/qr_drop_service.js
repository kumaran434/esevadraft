// =========================================================================
// src/services/qr_drop_service.js
//
// eSevaDraft QR Drop & Quick Print Backend Service (30-Min Strict Auto-Expiry)
// - Permanent human-friendly 5-char Shop Code per Operator (e.g. esevadraft.in/q/KUM4A)
// - Customers scan via Phone Camera / Google Lens -> Upload JPG/PNG/PDF (zero app install!)
// - Auto-deletes all uploaded files after 30 minutes (Zero lingering PII, ~₹0 storage)
// - Seamless Cloud Run (Firestore + Firebase Storage) + Local Disk fallback
// =========================================================================
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const {
    getFirestoreInstance,
    isFirestoreAvailable,
    uploadDocToStorage,
    downloadDocFromStorage,
    getStorageInstance,
    isStorageAvailable
} = require('./db/firestore_client');
const { getWritableTelemetryDir } = require('../utils/runtime_paths');

const SHOPS_COLLECTION = 'eseva_qr_shops';
const DROPS_COLLECTION = 'eseva_qr_drops';
const TTL_MS = 30 * 60 * 1000; // Strict 30-minute auto-expiry for citizen privacy
const MAX_INLINE_BYTES = 520 * 1024; // Files <= 520KB can also live inline in Firestore if Storage is unavailable

const QR_BASE_DIR = path.join(getWritableTelemetryDir(), 'qr_drop');
const QR_FILES_DIR = path.join(QR_BASE_DIR, 'files');
const QR_SHOPS_FILE = path.join(QR_BASE_DIR, 'shops.json');
const QR_ITEMS_FILE = path.join(QR_BASE_DIR, 'items.json');

const SAFE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Excludes ambiguous 0/O/1/I

function isTestMode() {
    return Boolean(
        process.env.REGRESSION_TEST === 'true' ||
        process.env.NODE_ENV === 'test' ||
        process.env.ESEVA_TEST_MODE === '1' ||
        process.env.ESEVA_SKIP_CLOUD_SYNC === '1' ||
        process.argv.some(a => a.includes('regression_suite') || a.includes('test_'))
    );
}

function ensureLocalDirs() {
    try {
        if (!fs.existsSync(QR_BASE_DIR)) fs.mkdirSync(QR_BASE_DIR, { recursive: true });
        if (!fs.existsSync(QR_FILES_DIR)) fs.mkdirSync(QR_FILES_DIR, { recursive: true });
    } catch (_) {}
}

function readJsonSafe(filePath, fallback) {
    try {
        if (fs.existsSync(filePath)) return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (_) {}
    return fallback;
}

function writeJsonSafe(filePath, data) {
    try {
        ensureLocalDirs();
        fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    } catch (_) {}
}

function normalizeShopCode(code) {
    return String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
}

function deriveDeterministicShopCode(operatorUid, shopName = '') {
    const cleanUid = String(operatorUid || 'local_op').trim();
    const prefixRaw = String(shopName || '').toUpperCase().replace(/[^A-Z]/g, '');
    const prefix = prefixRaw.slice(0, 2).replace(/[OI]/g, 'X');
    const hash = crypto.createHash('sha256').update(`esevadraft_qr_v1:${cleanUid}`).digest();
    let suffix = '';
    for (let i = 0; i < (5 - prefix.length); i++) {
        suffix += SAFE_ALPHABET[hash[i] % SAFE_ALPHABET.length];
    }
    return (prefix + suffix).slice(0, 5);
}

async function generateQrSvg(targetUrl) {
    const QRCode = require('qrcode');
    return await QRCode.toString(String(targetUrl || 'https://esevadraft.in'), {
        type: 'svg',
        errorCorrectionLevel: 'H',
        margin: 2,
        width: 280,
        color: { dark: '#0f172a', light: '#ffffff' }
    });
}

async function registerOrGetShop({ operatorUid, shopName }) {
    const uid = String(operatorUid || 'local_op').trim().slice(0, 80);
    const cleanName = String(shopName || 'இ-சேவை மையம்').trim().slice(0, 80) || 'இ-சேவை மையம்';
    const shopCode = deriveDeterministicShopCode(uid, cleanName);
    const record = {
        shopCode,
        operatorUid: uid,
        shopName: cleanName,
        updatedAt: new Date().toISOString()
    };

    const shopsMap = readJsonSafe(QR_SHOPS_FILE, {});
    shopsMap[shopCode] = { ...(shopsMap[shopCode] || {}), ...record };
    writeJsonSafe(QR_SHOPS_FILE, shopsMap);

    if (!isTestMode() && isFirestoreAvailable()) {
        try {
            const db = getFirestoreInstance();
            if (db) await db.collection(SHOPS_COLLECTION).doc(shopCode).set(record, { merge: true });
        } catch (_) {}
    }

    const basePublicUrl = (process.env.ESEVA_PUBLIC_URL || 'https://esevadraft.in').replace(/\/+$/, '');
    const uploadUrl = `${basePublicUrl}/q/${shopCode}`;
    const shortDisplayUrl = `esevadraft.in/q/${shopCode}`;
    const qrSvg = await generateQrSvg(uploadUrl);

    return {
        ...record,
        uploadUrl,
        shortDisplayUrl,
        qrSvg
    };
}

async function getShopByCode(rawCode) {
    const shopCode = normalizeShopCode(rawCode);
    if (!shopCode || shopCode.length < 4) return null;

    if (!isTestMode() && isFirestoreAvailable()) {
        try {
            const db = getFirestoreInstance();
            if (db) {
                const doc = await db.collection(SHOPS_COLLECTION).doc(shopCode).get();
                if (doc.exists) return doc.data();
            }
        } catch (_) {}
    }

    const shopsMap = readJsonSafe(QR_SHOPS_FILE, {});
    return shopsMap[shopCode] || null;
}

async function deleteStorageFileSafe(storageUrl) {
    if (!storageUrl || !String(storageUrl).startsWith('gs://') || !isStorageAvailable()) return;
    try {
        const storage = getStorageInstance();
        if (!storage) return;
        const parts = String(storageUrl).replace('gs://', '').split('/');
        const bucket = storage.bucket(parts[0]);
        await bucket.file(parts.slice(1).join('/')).delete({ ignoreNotFound: true });
    } catch (_) {}
}

async function purgeExpiredDrops(shopCodeFilter = null) {
    const now = Date.now();
    // 1. Local purge
    const items = readJsonSafe(QR_ITEMS_FILE, []);
    const kept = [];
    let purgedCount = 0;
    for (const it of items) {
        if (it && Number(it.expiresAtMs || 0) <= now) {
            purgedCount++;
            if (it.localPath) {
                try { if (fs.existsSync(it.localPath)) fs.unlinkSync(it.localPath); } catch (_) {}
            }
        } else if (it) {
            kept.push(it);
        }
    }
    if (purgedCount > 0) writeJsonSafe(QR_ITEMS_FILE, kept);

    // 2. Cloud Firestore + Storage purge
    if (!isTestMode() && isFirestoreAvailable()) {
        try {
            const db = getFirestoreInstance();
            if (db) {
                let q = db.collection(DROPS_COLLECTION);
                if (shopCodeFilter) q = q.where('shopCode', '==', normalizeShopCode(shopCodeFilter));
                const snap = await q.limit(100).get();
                for (const doc of snap.docs) {
                    const d = doc.data();
                    if (Number(d.expiresAtMs || 0) <= now) {
                        await doc.ref.delete().catch(() => {});
                        if (d.storageUrl) await deleteStorageFileSafe(d.storageUrl);
                    }
                }
            }
        } catch (_) {}
    }
    return purgedCount;
}

async function saveQrDropFiles({ shopCode, customerName = '', files = [] }) {
    const cleanCode = normalizeShopCode(shopCode);
    if (!cleanCode || cleanCode.length < 4) throw new Error('தவறான கடை QR குறியீடு.');
    if (!Array.isArray(files) || files.length === 0) throw new Error('குறைந்தது ஒரு கோப்பாவது தேர்ந்தெடுக்கவும்.');

    ensureLocalDirs();
    purgeExpiredDrops(cleanCode).catch(() => {});

    const cleanCust = String(customerName || '').trim().slice(0, 60) || 'வாடிக்கையாளர்';
    const now = Date.now();
    const expiresAtMs = now + TTL_MS;
    const createdItems = [];
    const localItems = readJsonSafe(QR_ITEMS_FILE, []);

    for (const f of files.slice(0, 10)) {
        if (!f || !f.buffer || f.buffer.length === 0) continue;
        const itemId = `qrd_${now}_${crypto.randomBytes(4).toString('hex')}`;
        const origName = String(f.originalname || 'document.jpg').replace(/[<>:"/\\|?*\r\n]+/g, '_').slice(0, 90);
        const mimeType = String(f.mimetype || 'application/octet-stream').slice(0, 80);
        const localPath = path.join(QR_FILES_DIR, `${itemId}_${origName}`);
        fs.writeFileSync(localPath, f.buffer);

        let storageUrl = null;
        let inlineBase64 = null;
        if (!isTestMode() && isStorageAvailable()) {
            storageUrl = await uploadDocToStorage(localPath, `qr_drop/${cleanCode}/${itemId}_${origName}`);
        }
        if (!storageUrl && f.buffer.length <= MAX_INLINE_BYTES) {
            inlineBase64 = f.buffer.toString('base64');
        }

        const item = {
            id: itemId,
            shopCode: cleanCode,
            customerName: cleanCust,
            fileName: origName,
            mimeType,
            sizeBytes: f.buffer.length,
            sizeKb: Number((f.buffer.length / 1024).toFixed(1)),
            storageUrl,
            localPath,
            createdAt: new Date(now).toISOString(),
            expiresAtMs,
            expiresAt: new Date(expiresAtMs).toISOString()
        };

        localItems.push(item);
        createdItems.push({
            id: item.id,
            shopCode: item.shopCode,
            customerName: item.customerName,
            fileName: item.fileName,
            mimeType: item.mimeType,
            sizeBytes: item.sizeBytes,
            sizeKb: item.sizeKb,
            createdAt: item.createdAt,
            expiresAt: item.expiresAt
        });

        if (!isTestMode() && isFirestoreAvailable()) {
            try {
                const db = getFirestoreInstance();
                if (db) {
                    const cloudDoc = { ...item };
                    delete cloudDoc.localPath;
                    if (inlineBase64) cloudDoc.inlineBase64 = inlineBase64;
                    await db.collection(DROPS_COLLECTION).doc(itemId).set(cloudDoc);
                }
            } catch (_) {}
        }
    }

    writeJsonSafe(QR_ITEMS_FILE, localItems.slice(-200));
    return createdItems;
}

async function listQrDropInbox(rawCode) {
    const cleanCode = normalizeShopCode(rawCode);
    if (!cleanCode) return [];
    const now = Date.now();
    await purgeExpiredDrops(cleanCode).catch(() => {});

    const byId = new Map();
    const localItems = readJsonSafe(QR_ITEMS_FILE, []);
    for (const it of localItems) {
        if (it && it.shopCode === cleanCode && Number(it.expiresAtMs || 0) > now) {
            byId.set(it.id, {
                id: it.id,
                shopCode: it.shopCode,
                customerName: it.customerName,
                fileName: it.fileName,
                mimeType: it.mimeType,
                sizeBytes: it.sizeBytes,
                sizeKb: it.sizeKb,
                createdAt: it.createdAt,
                expiresAt: it.expiresAt,
                expiresAtMs: it.expiresAtMs
            });
        }
    }

    if (!isTestMode() && isFirestoreAvailable()) {
        try {
            const db = getFirestoreInstance();
            if (db) {
                const snap = await db.collection(DROPS_COLLECTION).where('shopCode', '==', cleanCode).limit(50).get();
                for (const doc of snap.docs) {
                    const d = doc.data();
                    if (d && Number(d.expiresAtMs || 0) > now) {
                        byId.set(d.id, {
                            id: d.id,
                            shopCode: d.shopCode,
                            customerName: d.customerName,
                            fileName: d.fileName,
                            mimeType: d.mimeType,
                            sizeBytes: d.sizeBytes,
                            sizeKb: d.sizeKb,
                            createdAt: d.createdAt,
                            expiresAt: d.expiresAt,
                            expiresAtMs: d.expiresAtMs
                        });
                    }
                }
            }
        } catch (_) {}
    }

    return Array.from(byId.values()).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
}

async function getQrDropFileBuffer(itemId) {
    const cleanId = String(itemId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanId) return null;
    const now = Date.now();

    const localItems = readJsonSafe(QR_ITEMS_FILE, []);
    const localMatch = localItems.find(it => it && it.id === cleanId);
    if (localMatch && Number(localMatch.expiresAtMs || 0) > now && localMatch.localPath && fs.existsSync(localMatch.localPath)) {
        return {
            buffer: fs.readFileSync(localMatch.localPath),
            fileName: localMatch.fileName,
            mimeType: localMatch.mimeType
        };
    }

    if (!isTestMode() && isFirestoreAvailable()) {
        try {
            const db = getFirestoreInstance();
            if (db) {
                const doc = await db.collection(DROPS_COLLECTION).doc(cleanId).get();
                if (doc.exists) {
                    const d = doc.data();
                    if (Number(d.expiresAtMs || 0) <= now) {
                        await doc.ref.delete().catch(() => {});
                        if (d.storageUrl) await deleteStorageFileSafe(d.storageUrl);
                        return null;
                    }
                    if (d.inlineBase64) {
                        return {
                            buffer: Buffer.from(d.inlineBase64, 'base64'),
                            fileName: d.fileName,
                            mimeType: d.mimeType
                        };
                    }
                    if (d.storageUrl) {
                        const tmpPath = path.join(os.tmpdir(), `qrd_dl_${cleanId}`);
                        const ok = await downloadDocFromStorage(d.storageUrl, tmpPath);
                        if (ok && fs.existsSync(tmpPath)) {
                            const buf = fs.readFileSync(tmpPath);
                            try { fs.unlinkSync(tmpPath); } catch (_) {}
                            return { buffer: buf, fileName: d.fileName, mimeType: d.mimeType };
                        }
                    }
                }
            }
        } catch (_) {}
    }
    return null;
}

async function deleteQrDropItem(itemId) {
    const cleanId = String(itemId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
    if (!cleanId) return { success: false, error: 'Invalid itemId' };

    const localItems = readJsonSafe(QR_ITEMS_FILE, []);
    const remaining = [];
    for (const it of localItems) {
        if (it && it.id === cleanId) {
            if (it.localPath) {
                try { if (fs.existsSync(it.localPath)) fs.unlinkSync(it.localPath); } catch (_) {}
            }
        } else if (it) {
            remaining.push(it);
        }
    }
    writeJsonSafe(QR_ITEMS_FILE, remaining);

    if (!isTestMode() && isFirestoreAvailable()) {
        try {
            const db = getFirestoreInstance();
            if (db) {
                const docRef = db.collection(DROPS_COLLECTION).doc(cleanId);
                const doc = await docRef.get();
                if (doc.exists) {
                    const d = doc.data();
                    await docRef.delete().catch(() => {});
                    if (d && d.storageUrl) await deleteStorageFileSafe(d.storageUrl);
                }
            }
        } catch (_) {}
    }
    return { success: true, id: cleanId };
}

module.exports = {
    TTL_MS,
    normalizeShopCode,
    deriveDeterministicShopCode,
    generateQrSvg,
    registerOrGetShop,
    getShopByCode,
    saveQrDropFiles,
    listQrDropInbox,
    getQrDropFileBuffer,
    deleteQrDropItem,
    purgeExpiredDrops
};
