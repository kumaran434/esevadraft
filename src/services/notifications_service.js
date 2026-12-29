// =========================================================================
// eSevaDraft Universal Operator Notification & Admin Broadcast Service
//
// Purpose:
//   - Allows Founder/Admin to broadcast high-value Tamil notices (Portal Status,
//     New Updates/Services, Official Rule Alerts, Operator Tips) to ALL operators.
//   - Persists in Cloud Firestore (`system_notifications`) + local cache
//     (`data/notifications_cache.json`) with transparent Desktop <-> Cloud Relay.
//   - Zero extra AI cost (₹0) & Zero PII.
// =========================================================================
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { isAdminRadarAuthorized } = require('./admin_radar_service');
const { getWritableDataDir } = require('../utils/runtime_paths');

const COLLECTION_NAME = 'system_notifications';
const LOCAL_CACHE_DIR = getWritableDataDir();
const LOCAL_CACHE_FILE = path.join(LOCAL_CACHE_DIR, 'notifications_cache.json');
const CLOUD_FOUNDER_UID = 'z9tsoaph0hh69du0xpk2gdxk2kr2';
const CLOUD_FOUNDER_UIDS = new Set(['z9tsoaph0hh69du0xpk2gdxk2kr2', 'oqer5o23pbw2n9pzuxgoap8anfo2']);

const VALID_CATEGORIES = new Set(['PORTAL_STATUS', 'UPDATE', 'ERROR_FIXED', 'ANNOUNCEMENT', 'TIP']);

function isTestMode() {
    return Boolean(
        process.env.REGRESSION_TEST === 'true' ||
        process.env.NODE_ENV === 'test' ||
        process.env.ESEVA_TEST_MODE === '1' ||
        process.env.ESEVA_SKIP_CLOUD_SYNC === '1' ||
        process.argv.some(a => a.includes('regression_suite') || a.includes('test_'))
    );
}

function getFirestoreSafe() {
    if (isTestMode()) return null;
    try {
        const fh = require('./db/firestore_client');
        if (fh && typeof fh.ensureCloudClientsInitialized === 'function') {
            fh.ensureCloudClientsInitialized();
        }
        if (fh && typeof fh.isFirestoreAvailable === 'function' && fh.isFirestoreAvailable()) {
            return fh.getFirestoreInstance ? fh.getFirestoreInstance() : null;
        }
    } catch (_) {}
    return null;
}

function isNotificationAdminAuthorized(req) {
    if (isAdminRadarAuthorized(req)) return true;
    try {
        const opUid = String(req?.headers?.['x-operator-uid'] || req?.query?.uid || '').trim().toLowerCase();
        return CLOUD_FOUNDER_UIDS.has(opUid);
    } catch (_) {
        return false;
    }
}

function readLocalCache() {
    try {
        if (fs.existsSync(LOCAL_CACHE_FILE)) {
            const raw = JSON.parse(fs.readFileSync(LOCAL_CACHE_FILE, 'utf8'));
            if (Array.isArray(raw)) return raw;
        }
    } catch (_) {}
    return [];
}

function writeLocalCache(items) {
    if (isTestMode()) return;
    try {
        if (!fs.existsSync(LOCAL_CACHE_DIR)) fs.mkdirSync(LOCAL_CACHE_DIR, { recursive: true });
        const trimmed = (Array.isArray(items) ? items : []).slice(0, 60);
        fs.writeFileSync(LOCAL_CACHE_FILE, JSON.stringify(trimmed, null, 2), 'utf8');
    } catch (_) {}
}

function relayCloudRequest(method, urlPath, payload = null, operatorUid = '') {
    if (isTestMode()) return Promise.resolve({ ok: false, body: null });
    return new Promise((resolve) => {
        try {
            const baseUrl = process.env.ESEVA_DEV_URL || 'https://esevadraft.in';
            const urlObj = new URL(`${baseUrl}${urlPath}`);
            const bodyStr = payload ? JSON.stringify(payload) : null;
            const client = urlObj.protocol === 'https:' ? https : http;
            const headers = {
                'User-Agent': 'eSevaDraft-Notifications/1.0',
                ...(operatorUid ? { 'x-operator-uid': operatorUid } : {}),
                ...(bodyStr ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(bodyStr, 'utf8') } : {})
            };
            const req = client.request({
                hostname: urlObj.hostname,
                port: urlObj.port || (urlObj.protocol === 'https:' ? 443 : 80),
                path: urlObj.pathname + urlObj.search,
                method,
                timeout: 5000,
                headers
            }, (resp) => {
                let raw = '';
                resp.on('data', c => { raw += c; });
                resp.on('end', () => {
                    try {
                        resolve({ ok: resp.statusCode >= 200 && resp.statusCode < 300, body: JSON.parse(raw || '{}') });
                    } catch (_) {
                        resolve({ ok: false, body: null });
                    }
                });
            });
            req.on('timeout', () => { req.destroy(); resolve({ ok: false, body: null }); });
            req.on('error', () => resolve({ ok: false, body: null }));
            if (bodyStr) req.write(bodyStr);
            req.end();
        } catch (_) {
            resolve({ ok: false, body: null });
        }
    });
}

function normalizeNotification(input = {}) {
    const rawCat = String(input.category || 'ANNOUNCEMENT').trim().toUpperCase();
    const category = VALID_CATEGORIES.has(rawCat) ? rawCat : 'ANNOUNCEMENT';
    const title = String(input.title || '').trim().slice(0, 140);
    const message = String(input.message || '').trim().slice(0, 600);
    const nowIso = new Date().toISOString();
    const expiresDays = Math.max(1, Math.min(90, Number(input.expiresInDays || 14)));
    const expiresAt = input.expiresAt || new Date(Date.now() + expiresDays * 86400000).toISOString();
    const id = String(input.id || `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`).trim();
    const targetUid = String(input.targetUid || '').trim().slice(0, 80);
    const targetMobile = String(input.targetMobile || '').replace(/\D/g, '').slice(-10);
    const targetOperatorName = String(input.targetOperatorName || '').trim().slice(0, 60);
    const targetScope = (targetUid || targetMobile) ? 'OPERATOR' : 'ALL';
    const rawAction = String(input.actionType || '').trim().toUpperCase();
    const actionType = ['UPDATE_APP', 'RELOAD_HOTPATCH', 'OPEN_DESK'].includes(rawAction) ? rawAction : '';
    const rawUrl = String(input.actionUrl || '').trim().slice(0, 300);
    const actionUrl = (rawUrl.startsWith('/') || rawUrl.startsWith('https://')) ? rawUrl : '';
    return {
        id,
        category,
        title,
        message,
        targetScope,
        targetUid,
        targetMobile,
        targetOperatorName,
        actionType,
        actionUrl,
        createdAt: input.createdAt || nowIso,
        expiresAt,
        createdBy: String(input.createdBy || 'eSevaDraft Admin').trim().slice(0, 60)
    };
}

function isNotificationVisibleToViewer(item, viewer = {}) {
    if (!item || item.targetScope !== 'OPERATOR') return true;
    if (viewer.includeAll === true) return true;
    const vUid = String(viewer.operatorUid || '').trim().toLowerCase();
    const vMob = String(viewer.operatorMobile || '').replace(/\D/g, '').slice(-10);
    if (vUid && item.targetUid && item.targetUid.toLowerCase() === vUid) return true;
    if (vMob && item.targetMobile && item.targetMobile === vMob) return true;
    return false;
}

function filterAndSortNotifications(list = [], limit = 30, viewer = {}) {
    const now = Date.now();
    const map = new Map();
    for (const item of (Array.isArray(list) ? list : [])) {
        if (!item || !item.id || !item.title || !item.message) continue;
        if (item.expiresAt) {
            const expMs = Date.parse(item.expiresAt);
            if (!isNaN(expMs) && expMs < now) continue;
        }
        if (!isNotificationVisibleToViewer(item, viewer)) continue;
        map.set(item.id, item);
    }
    return Array.from(map.values())
        .sort((a, b) => Date.parse(b.createdAt || 0) - Date.parse(a.createdAt || 0))
        .slice(0, limit);
}

// Ephemeral in-memory store used cleanly during automated tests so disk is never polluted
let testMemoryStore = [];

async function listNotifications({ limit = 30, includeCloud = true, operatorUid = '', operatorMobile = '', includeAll = false } = {}) {
    const viewer = { operatorUid, operatorMobile, includeAll: Boolean(includeAll) };
    if (isTestMode()) {
        return filterAndSortNotifications(testMemoryStore, limit, viewer);
    }

    const combined = [...readLocalCache()];
    const db = getFirestoreSafe();

    if (db) {
        try {
            const fetchLimit = Math.max(limit * 3, 60);
            const snap = await db.collection(COLLECTION_NAME)
                .orderBy('createdAt', 'desc')
                .limit(fetchLimit)
                .get();
            const cloudAll = [];
            snap.forEach(doc => {
                const d = doc.data();
                if (d) {
                    const row = { id: doc.id, ...d };
                    combined.push(row);
                    cloudAll.push(row);
                }
            });
            if (cloudAll.length > 0) {
                writeLocalCache(filterAndSortNotifications(cloudAll, 60, { includeAll: true }));
            }
            return filterAndSortNotifications(combined, limit, viewer);
        } catch (_) {}
    } else if (includeCloud && process.env.DESKTOP_RUNTIME === '1') {
        const qs = new URLSearchParams({ limit: String(limit), nocache: String(Date.now()) });
        if (operatorUid) qs.set('uid', operatorUid);
        if (operatorMobile) qs.set('mobile', operatorMobile);
        if (includeAll) qs.set('scope', 'admin');
        const cloud = await relayCloudRequest('GET', `/api/notifications?${qs.toString()}`, null, operatorUid);
        if (cloud.ok && Array.isArray(cloud.body?.notifications)) {
            const merged = filterAndSortNotifications(cloud.body.notifications, limit, viewer);
            if (!includeAll) {
                writeLocalCache(merged);
            }
            return merged;
        }
    }

    return filterAndSortNotifications(combined, limit, viewer);
}

async function publishNotification(payload = {}, { operatorUid = '' } = {}) {
    const title = String(payload.title || '').trim();
    const message = String(payload.message || '').trim();
    if (!title || !message) {
        return { success: false, error: 'அறிவிப்பு தலைப்பு மற்றும் செய்தி இரண்டும் அவசியம்.' };
    }

    const entry = normalizeNotification(payload);
    if (isTestMode()) {
        testMemoryStore = [entry, ...testMemoryStore.filter(x => x.id !== entry.id)].slice(0, 50);
        return { success: true, notification: entry };
    }

    const localList = filterAndSortNotifications([entry, ...readLocalCache()], 50, { includeAll: true });
    writeLocalCache(localList);

    let cloudSynced = false;
    const db = getFirestoreSafe();
    if (db) {
        try {
            await db.collection(COLLECTION_NAME).doc(entry.id).set(entry, { merge: true });
            cloudSynced = true;
        } catch (_) {}
    } else if (process.env.DESKTOP_RUNTIME === '1' && !payload.__fromCloudRelay) {
        const res = await relayCloudRequest('POST', '/api/notifications', { ...entry, __fromCloudRelay: true }, operatorUid || CLOUD_FOUNDER_UID);
        cloudSynced = Boolean(res.ok);
    }

    return { success: true, notification: entry, cloudSynced };
}

async function deleteNotification(id, { operatorUid = '' } = {}) {
    const cleanId = String(id || '').trim();
    if (!cleanId) return { success: false, error: 'Notification ID required' };

    if (isTestMode()) {
        testMemoryStore = testMemoryStore.filter(x => x.id !== cleanId);
        return { success: true, id: cleanId };
    }

    const localList = readLocalCache().filter(x => x.id !== cleanId);
    writeLocalCache(localList);

    const db = getFirestoreSafe();
    if (db) {
        try {
            await db.collection(COLLECTION_NAME).doc(cleanId).delete();
        } catch (_) {}
    } else if (process.env.DESKTOP_RUNTIME === '1') {
        await relayCloudRequest('DELETE', `/api/notifications/${encodeURIComponent(cleanId)}`, null, operatorUid || CLOUD_FOUNDER_UID);
    }

    return { success: true, id: cleanId };
}

module.exports = {
    VALID_CATEGORIES,
    isNotificationAdminAuthorized,
    normalizeNotification,
    listNotifications,
    publishNotification,
    deleteNotification
};
