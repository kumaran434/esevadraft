// =========================================================================
// src/routes/qr_drop_routes.js
//
// Universal QR Drop & Quick Print Routes:
// - GET  /q/:shopCode                (Mobile Customer Upload Page — zero login!)
// - GET  /api/qr-drop/shop           (Operator permanent Shop Code + SVG QR)
// - GET  /api/qr-drop/shop-info/:code (Public shop name for mobile page)
// - POST /api/qr-drop/upload/:code   (Mobile customer multi-file upload, 30-min TTL)
// - GET  /api/qr-drop/inbox          (Operator live inbox — relays to Cloud on Desktop)
// - GET  /api/qr-drop/file/:itemId   (Stream file bytes — relays from Cloud on Desktop)
// - DELETE /api/qr-drop/item/:itemId (Delete item immediately)
// =========================================================================
const express = require('express');
const path = require('path');
const https = require('https');
const http = require('http');
const multer = require('multer');
const router = express.Router();

const {
    normalizeShopCode,
    registerOrGetShop,
    getShopByCode,
    saveQrDropFiles,
    listQrDropInbox,
    getQrDropFileBuffer,
    deleteQrDropItem
} = require('../services/qr_drop_service');

const uploadMem = multer({
    storage: multer.memoryStorage(),
    limits: { files: 10, fileSize: 12 * 1024 * 1024 } // Max 10 files, 12MB each
});

function shouldRelayToCloud() {
    if (process.env.REGRESSION_TEST === 'true' || process.env.NODE_ENV === 'test' || process.env.ESEVA_TEST_MODE === '1') {
        return false;
    }
    const isCloud = Boolean(process.env.K_SERVICE || process.env.GAE_SERVICE);
    return !isCloud;
}

function relayCloudRequest(urlPath, method = 'GET', bodyObj = null, timeoutMs = 8000) {
    return new Promise((resolve) => {
        try {
            const baseUrl = (process.env.ESEVA_DEV_URL || 'https://esevadraft.in').replace(/\/+$/, '');
            const urlObj = new URL(urlPath, baseUrl);
            const client = urlObj.protocol === 'https:' ? https : http;
            const postData = bodyObj ? JSON.stringify(bodyObj) : null;
            const req = client.request({
                hostname: urlObj.hostname,
                port: urlObj.port || (urlObj.protocol === 'https:' ? 443 : 80),
                path: urlObj.pathname + urlObj.search,
                method,
                timeout: timeoutMs,
                headers: postData ? {
                    'Content-Type': 'application/json',
                    'Content-Length': Buffer.byteLength(postData, 'utf8'),
                    'User-Agent': 'eSevaDraft-QrDrop/1.0'
                } : { 'User-Agent': 'eSevaDraft-QrDrop/1.0' }
            }, (resp) => {
                const chunks = [];
                resp.on('data', c => chunks.push(c));
                resp.on('end', () => {
                    resolve({
                        ok: resp.statusCode >= 200 && resp.statusCode < 300,
                        status: resp.statusCode,
                        headers: resp.headers,
                        buffer: Buffer.concat(chunks)
                    });
                });
            });
            req.on('error', () => resolve({ ok: false, status: 0, buffer: Buffer.alloc(0) }));
            req.on('timeout', () => { try { req.destroy(); } catch (_) {} resolve({ ok: false, status: 0, buffer: Buffer.alloc(0) }); });
            if (postData) req.write(postData);
            req.end();
        } catch (_) {
            resolve({ ok: false, status: 0, buffer: Buffer.alloc(0) });
        }
    });
}

// 1. Mobile Customer Landing Route: https://esevadraft.in/q/KUM4A
router.get('/q/:shopCode', (_req, res) => {
    const htmlPath = path.join(__dirname, '..', '..', 'public', 'qr-drop.html');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    return res.sendFile(htmlPath);
});

// 2. Operator Shop Code + Permanent Crisp SVG QR
router.get('/api/qr-drop/shop', async (req, res) => {
    try {
        const operatorUid = String(req.query.uid || req.headers['x-operator-uid'] || 'local_op').trim();
        const rawName = req.query.shopName || req.headers['x-operator-name'] || 'இ-சேவை மையம்';
        let shopName = String(rawName);
        try { shopName = decodeURIComponent(shopName); } catch (_) {}

        // On Desktop, relay FIRST to Cloud Run so the shop is synchronously registered in Firestore
        // AND the crisp ISO-18004 SVG QR is returned even if local resources/node_modules lacks qrcode!
        if (shouldRelayToCloud()) {
            const cloudRes = await relayCloudRequest(
                `/api/qr-drop/shop?uid=${encodeURIComponent(operatorUid)}&shopName=${encodeURIComponent(shopName)}`,
                'GET',
                null,
                7000
            );
            if (cloudRes.ok && cloudRes.buffer.length > 0) {
                try {
                    const parsed = JSON.parse(cloudRes.buffer.toString('utf8'));
                    if (parsed && parsed.success && parsed.shopCode) {
                        return res.json(parsed);
                    }
                } catch (_) {}
            }
        }

        const info = await registerOrGetShop({ operatorUid, shopName });
        return res.json({ success: true, ...info });
    } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
    }
});

// 3. Public Shop Info Lookup for Customer's Phone
router.get('/api/qr-drop/shop-info/:shopCode', async (req, res) => {
    try {
        const code = normalizeShopCode(req.params.shopCode);
        const shop = await getShopByCode(code);
        return res.json({
            success: true,
            shopCode: code,
            shopName: (shop && shop.shopName) ? shop.shopName : 'eSevaDraft இ-சேவை மையம்',
            registered: Boolean(shop)
        });
    } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
    }
});

// 4. Customer Mobile Multi-File Upload (100% Public via Shop Code, 30-Min Auto-Expiry)
router.post('/api/qr-drop/upload/:shopCode', uploadMem.array('files', 10), async (req, res) => {
    try {
        const code = normalizeShopCode(req.params.shopCode);
        const customerName = String(req.body?.customerName || '').trim();
        const files = req.files || [];
        if (!files.length) {
            return res.status(400).json({ success: false, error: 'குறைந்தது ஒரு கோப்பாவது தேர்ந்தெடுக்கவும்.' });
        }
        const saved = await saveQrDropFiles({ shopCode: code, customerName, files });
        return res.json({
            success: true,
            count: saved.length,
            items: saved,
            ttlMinutes: 30
        });
    } catch (e) {
        return res.status(400).json({ success: false, error: e.message || 'அப்லோட் தோல்வி' });
    }
});

// 5. Operator Live QR Inbox Poll (Merges local + Cloud Relay transparently!)
router.get('/api/qr-drop/inbox', async (req, res) => {
    try {
        const code = normalizeShopCode(req.query.shopCode || '');
        if (!code) return res.json({ success: true, items: [] });

        const localItems = await listQrDropInbox(code);
        const merged = new Map();
        localItems.forEach(it => merged.set(it.id, it));

        if (shouldRelayToCloud()) {
            const cloudResp = await relayCloudRequest(`/api/qr-drop/inbox?shopCode=${encodeURIComponent(code)}`, 'GET', null, 5500);
            if (cloudResp.ok) {
                try {
                    const parsed = JSON.parse(cloudResp.buffer.toString('utf8'));
                    if (parsed && Array.isArray(parsed.items)) {
                        parsed.items.forEach(it => { if (it && it.id) merged.set(it.id, it); });
                    }
                } catch (_) {}
            }
        }

        const items = Array.from(merged.values()).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
        return res.json({ success: true, shopCode: code, items });
    } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
    }
});

// 6. Download / Stream Single QR File Bytes (Local first, then Cloud Relay)
router.get('/api/qr-drop/file/:itemId', async (req, res) => {
    try {
        const itemId = String(req.params.itemId || '').trim();
        const localFile = await getQrDropFileBuffer(itemId);
        if (localFile && localFile.buffer) {
            res.setHeader('Content-Type', localFile.mimeType || 'application/octet-stream');
            res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(localFile.fileName || 'file')}"`);
            return res.send(localFile.buffer);
        }

        if (shouldRelayToCloud()) {
            const cloudResp = await relayCloudRequest(`/api/qr-drop/file/${encodeURIComponent(itemId)}`, 'GET', null, 15000);
            if (cloudResp.ok && cloudResp.buffer.length > 0) {
                res.setHeader('Content-Type', cloudResp.headers['content-type'] || 'application/octet-stream');
                if (cloudResp.headers['content-disposition']) {
                    res.setHeader('Content-Disposition', cloudResp.headers['content-disposition']);
                }
                return res.send(cloudResp.buffer);
            }
        }

        return res.status(404).json({ success: false, error: 'கோப்பு காலாவதியாகிவிட்டது அல்லது நீக்கப்பட்டது.' });
    } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
    }
});

// 7. Delete Single QR File Immediately
router.delete('/api/qr-drop/item/:itemId', async (req, res) => {
    try {
        const itemId = String(req.params.itemId || '').trim();
        await deleteQrDropItem(itemId);
        if (shouldRelayToCloud()) {
            await relayCloudRequest(`/api/qr-drop/item/${encodeURIComponent(itemId)}`, 'DELETE', null, 5000);
        }
        return res.json({ success: true, id: itemId });
    } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
    }
});

module.exports = router;
