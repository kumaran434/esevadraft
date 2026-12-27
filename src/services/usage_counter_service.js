// =========================================================================
// src/services/usage_counter_service.js
//
// Zero-PII Operator Tool & Service Usage Counter (₹0 Extra AI Cost)
// Records ONLY anonymized action counts (e.g. TOOL1_PDF_COMPRESS, TOOL6_PDF_UNLOCK,
// SERVICE_TNPDS_NEW_CARD) with operator name/uid — NEVER stores any citizen/customer data.
// =========================================================================
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const { getWritableTelemetryDir } = require('../utils/runtime_paths');

const TELEMETRY_DIR = getWritableTelemetryDir();
const USAGE_FILE = path.join(TELEMETRY_DIR, 'usage_events.json');
const USAGE_COLLECTION = 'eseva_usage_events';
const MAX_LOCAL_USAGE = 500;

function isTestMode() {
    return Boolean(
        process.env.REGRESSION_TEST === 'true' ||
        process.env.NODE_ENV === 'test' ||
        process.env.ESEVA_TEST_MODE === '1' ||
        process.env.ESEVA_SKIP_CLOUD_SYNC === '1' ||
        process.argv.some(a => a.includes('regression_suite') || a.includes('test_'))
    );
}

function readLocalUsageEvents() {
    try {
        if (fs.existsSync(USAGE_FILE)) {
            const parsed = JSON.parse(fs.readFileSync(USAGE_FILE, 'utf8'));
            if (Array.isArray(parsed)) return parsed;
        }
    } catch (_) {}
    return [];
}

function writeLocalUsageEvents(list) {
    try {
        if (!fs.existsSync(TELEMETRY_DIR)) fs.mkdirSync(TELEMETRY_DIR, { recursive: true });
        fs.writeFileSync(USAGE_FILE, JSON.stringify(list.slice(-MAX_LOCAL_USAGE), null, 2), 'utf8');
    } catch (_) {}
}

function relayUsageToCloud(entry) {
    if (isTestMode()) return;
    try {
        const isCloud = Boolean(process.env.K_SERVICE || process.env.GOOGLE_CLOUD_PROJECT);
        if (isCloud) return;
        const baseUrl = process.env.ESEVA_DEV_URL || 'https://esevadraft.in';
        const urlObj = new URL(`${baseUrl}/api/telemetry/usage`);
        const postData = JSON.stringify(entry);
        const client = urlObj.protocol === 'https:' ? https : http;
        const req = client.request({
            hostname: urlObj.hostname,
            port: urlObj.port || (urlObj.protocol === 'https:' ? 443 : 80),
            path: urlObj.pathname,
            method: 'POST',
            timeout: 4500,
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(postData, 'utf8'),
                'User-Agent': 'eSevaDraft-Usage/1.0'
            }
        }, (resp) => { resp.resume(); });
        req.on('error', () => {});
        req.on('timeout', () => { try { req.destroy(); } catch (_) {} });
        req.write(postData);
        req.end();
    } catch (_) {}
}

async function recordUsageEvent(raw = {}, { allowInTest = false } = {}) {
    const action = String(raw.action || '').trim().toUpperCase().replace(/[^A-Z0-9_:-]/g, '').slice(0, 60);
    if (!action) return { success: false, error: 'action required' };
    const category = String(raw.category || 'TOOL').trim().toUpperCase() === 'SERVICE' ? 'SERVICE' : 'TOOL';
    const entry = {
        id: `use_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        category,
        action,
        operatorUid: String(raw.operatorUid || '').trim().slice(0, 80) || null,
        operatorName: String(raw.operatorName || '').trim().slice(0, 80) || 'Operator',
        appVersion: String(raw.appVersion || '').trim().slice(0, 24) || '',
        timestamp: new Date().toISOString()
    };

    if (isTestMode() && !allowInTest) return { success: true, skipped: true, entry };

    const list = readLocalUsageEvents();
    list.push(entry);
    writeLocalUsageEvents(list);

    let cloudSaved = false;
    try {
        const { getFirestoreInstance, isFirestoreAvailable } = require('./db/firestore_client');
        const db = typeof getFirestoreInstance === 'function' ? getFirestoreInstance() : null;
        if (typeof isFirestoreAvailable === 'function' && isFirestoreAvailable() && db && typeof db.collection === 'function') {
            await db.collection(USAGE_COLLECTION).doc(entry.id).set(entry).then(() => { cloudSaved = true; }).catch(() => {});
        }
    } catch (_) {}

    if (!cloudSaved) {
        relayUsageToCloud(entry);
    }
    return { success: true, entry };
}

function summarizeUsageList(events = []) {
    const toolBreakdown = {};
    const serviceBreakdown = {};
    const operatorBreakdown = {};
    let totalTools = 0;
    let totalServices = 0;
    let todayTotal = 0;
    const todayPrefix = new Date().toISOString().slice(0, 10);

    for (const e of events) {
        if (!e || !e.action) continue;
        if (String(e.timestamp || '').startsWith(todayPrefix)) todayTotal++;
        if (e.category === 'SERVICE') {
            totalServices++;
            serviceBreakdown[e.action] = (serviceBreakdown[e.action] || 0) + 1;
        } else {
            totalTools++;
            toolBreakdown[e.action] = (toolBreakdown[e.action] || 0) + 1;
        }
        const opKey = String(e.operatorName || e.operatorUid || 'Operator').trim();
        operatorBreakdown[opKey] = (operatorBreakdown[opKey] || 0) + 1;
    }

    return {
        totalEvents: events.length,
        todayTotal,
        totalTools,
        totalServices,
        toolBreakdown,
        serviceBreakdown,
        operatorBreakdown
    };
}

function fetchCloudUsageSummarySafe(timeoutMs = 3500) {
    if (isTestMode()) return Promise.resolve(null);
    return new Promise((resolve) => {
        try {
            const baseUrl = process.env.ESEVA_DEV_URL || 'https://esevadraft.in';
            const urlObj = new URL(`${baseUrl}/api/telemetry/usage-summary`);
            const client = urlObj.protocol === 'https:' ? https : http;
            const req = client.request({
                hostname: urlObj.hostname,
                port: urlObj.port || (urlObj.protocol === 'https:' ? 443 : 80),
                path: urlObj.pathname,
                method: 'GET',
                timeout: timeoutMs,
                headers: { 'User-Agent': 'eSevaDraft-AdminRadar/1.0' }
            }, (resp) => {
                let raw = '';
                resp.on('data', c => { raw += c; });
                resp.on('end', () => {
                    try {
                        if (resp.statusCode >= 200 && resp.statusCode < 300) resolve(JSON.parse(raw || '{}'));
                        else resolve(null);
                    } catch (_) { resolve(null); }
                });
            });
            req.on('error', () => resolve(null));
            req.on('timeout', () => { try { req.destroy(); } catch (_) {} resolve(null); });
            req.end();
        } catch (_) { resolve(null); }
    });
}

async function getUsageSummary({ includeCloud = true } = {}) {
    let events = readLocalUsageEvents();
    const seen = new Set(events.map(e => e.id));

    if (includeCloud && !isTestMode()) {
        let fetchedFirestore = false;
        try {
            const { getFirestoreInstance, isFirestoreAvailable } = require('./db/firestore_client');
            const db = typeof getFirestoreInstance === 'function' ? getFirestoreInstance() : null;
            if (typeof isFirestoreAvailable === 'function' && isFirestoreAvailable() && db && typeof db.collection === 'function') {
                const snap = await db.collection(USAGE_COLLECTION).orderBy('timestamp', 'desc').limit(400).get();
                snap.docs.forEach(d => {
                    const data = d.data();
                    if (data && data.id && !seen.has(data.id)) {
                        seen.add(data.id);
                        events.push(data);
                    }
                });
                fetchedFirestore = true;
            }
        } catch (_) {}

        if (!fetchedFirestore) {
            const cloudSum = await fetchCloudUsageSummarySafe();
            if (cloudSum && cloudSum.success && typeof cloudSum.totalEvents === 'number') {
                return cloudSum;
            }
        }
    }

    return { success: true, ...summarizeUsageList(events) };
}

module.exports = {
    recordUsageEvent,
    getUsageSummary,
    summarizeUsageList
};
