// =========================================================================
// src/services/download_funnel_service.js
//
// Download-to-First-Launch Telemetry & Install Help Funnel (₹0 Extra AI Cost)
// Tracks:
//   1. DOWNLOAD_CLICKED (OS, Arch, Browser, Version)
//   2. DOWNLOAD_BLOCKED_INCOMPATIBLE (Mobile / 32-bit / Windows 7)
//   3. DOWNLOAD_LINK_FAILED (Server / GitHub download failure -> Critical Radar Alert!)
//   4. INSTALL_HELP_REPORTED (Operator clicked "Install ஆகலையா?" with exact reason + mobile)
//   5. APP_FIRST_LAUNCH (Desktop App opened successfully for the first time on this version)
// =========================================================================
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

const { getWritableTelemetryDir } = require('../utils/runtime_paths');
const TELEMETRY_DIR = getWritableTelemetryDir();
const FUNNEL_FILE = path.join(TELEMETRY_DIR, 'download_funnel.json');
const MAX_LOCAL_EVENTS = 500;

const ALLOWED_EVENTS = new Set([
    'DOWNLOAD_CLICKED',
    'DOWNLOAD_BLOCKED_INCOMPATIBLE',
    'DOWNLOAD_LINK_FAILED',
    'INSTALL_HELP_REPORTED',
    'APP_FIRST_LAUNCH'
]);

const REASON_LABELS_TAM = {
    DOWNLOAD_NOT_STARTING: 'டவுன்லோட் தொடங்கவில்லை / பாதியில் நின்றது',
    SMARTSCREEN_ANTIVIRUS: 'Windows நீல திரை / Antivirus தடுக்கிறது',
    CANT_RUN_PC_32BIT: '"This app can\'t run on your PC" (32-bit / Win 7)',
    APP_NOT_OPENING: 'இன்ஸ்டால் ஆன பிறகும் ஆப் திறக்கவில்லை',
    OTHER: 'மற்ற சிக்கல்'
};

function isTestMode() {
    return Boolean(
        process.env.REGRESSION_TEST === 'true' ||
        process.env.NODE_ENV === 'test' ||
        process.env.ESEVA_TEST_MODE === '1' ||
        process.env.ESEVA_SKIP_CLOUD_SYNC === '1' ||
        process.argv.some(a => a.includes('regression_suite') || a.includes('test_'))
    );
}

function readLocalFunnelEvents() {
    try {
        if (fs.existsSync(FUNNEL_FILE)) {
            const parsed = JSON.parse(fs.readFileSync(FUNNEL_FILE, 'utf8'));
            if (Array.isArray(parsed)) return parsed;
        }
    } catch (_) {}
    return [];
}

function writeLocalFunnelEvents(events) {
    try {
        if (!fs.existsSync(TELEMETRY_DIR)) fs.mkdirSync(TELEMETRY_DIR, { recursive: true });
        fs.writeFileSync(FUNNEL_FILE, JSON.stringify(events.slice(-MAX_LOCAL_EVENTS), null, 2), 'utf8');
        return true;
    } catch (_) {
        return false;
    }
}

function sanitizeField(val, maxLen = 80) {
    return String(val || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}

async function recordDownloadFunnelEvent(rawPayload = {}, { allowInTest = false } = {}) {
    const eventType = String(rawPayload.eventType || '').trim().toUpperCase();
    if (!ALLOWED_EVENTS.has(eventType)) {
        return { success: false, error: 'Unsupported eventType' };
    }

    const reasonCode = sanitizeField(rawPayload.reasonCode || rawPayload.reason || '', 40).toUpperCase();
    const entry = {
        id: `dl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        eventType,
        os: sanitizeField(rawPayload.os || 'Unknown', 40),
        arch: sanitizeField(rawPayload.arch || 'unknown', 24),
        browser: sanitizeField(rawPayload.browser || '', 40),
        appVersion: sanitizeField(rawPayload.appVersion || '', 24),
        source: sanitizeField(rawPayload.source || 'web', 32),
        reasonCode: reasonCode || null,
        reasonLabel: REASON_LABELS_TAM[reasonCode] || sanitizeField(rawPayload.reasonLabel || '', 120) || null,
        contactMobile: String(rawPayload.contactMobile || '').replace(/\D/g, '').slice(-10) || null,
        note: sanitizeField(rawPayload.note || '', 240) || null,
        errorDetail: sanitizeField(rawPayload.errorDetail || '', 240) || null,
        timestamp: new Date().toISOString()
    };

    if (isTestMode() && !allowInTest) {
        return { success: true, skipped: true, entry };
    }

    // 1. Persist locally
    const list = readLocalFunnelEvents();
    list.push(entry);
    writeLocalFunnelEvents(list);

    // 2. Persist to Firestore when cloud DB is available (non-blocking)
    try {
        const { getFirestoreInstance, isFirestoreAvailable } = require('./db/firestore_client');
        const db = typeof getFirestoreInstance === 'function' ? getFirestoreInstance() : null;
        if (typeof isFirestoreAvailable === 'function' && isFirestoreAvailable() && db && typeof db.collection === 'function') {
            db.collection('download_funnel_events').doc(entry.id).set(entry).catch(() => {});
        }
    } catch (_) {}

    // 3. Mirror critical download link failures & operator install-help tickets into Admin Radar telemetry
    if (eventType === 'DOWNLOAD_LINK_FAILED' || eventType === 'INSTALL_HELP_REPORTED') {
        try {
            const { logOperatorError } = require('./db/telemetry_store');
            const isLinkErr = eventType === 'DOWNLOAD_LINK_FAILED';
            const msg = isLinkErr
                ? `வெப்சைட் டவுன்லோட் லிங்க் பிழை (${entry.os}/${entry.arch}): ${entry.errorDetail || 'Download failed'}`
                : `இன்ஸ்டால் உதவி புகார் (${entry.reasonLabel || entry.reasonCode || 'Issue'}) — ${entry.os}/${entry.arch}${entry.contactMobile ? ` • 📱 ${entry.contactMobile}` : ''}`;
            logOperatorError({
                serviceName: 'APP_DOWNLOAD',
                step: eventType,
                errorType: isLinkErr ? 'DOWNLOAD_LINK_FAILED' : 'INSTALL_HELP_REPORTED',
                errorMessage: msg,
                customerMobile: entry.contactMobile || '',
                operatorName: entry.contactMobile ? `New Operator (${entry.contactMobile})` : 'Website Visitor',
                appVersion: entry.appVersion || '',
                extraInfo: entry
            }).catch(() => {});
        } catch (_) {}
    }

    return { success: true, entry };
}

function fetchCloudFunnelSummarySafe(timeoutMs = 4000) {
    if (isTestMode()) return Promise.resolve(null);
    return new Promise((resolve) => {
        try {
            const baseUrl = process.env.ESEVA_DEV_URL || 'https://esevadraft.in';
            const urlObj = new URL(`${baseUrl}/api/download/funnel-summary`);
            const client = urlObj.protocol === 'https:' ? https : http;
            const req = client.request({
                hostname: urlObj.hostname,
                port: urlObj.port || (urlObj.protocol === 'https:' ? 443 : 80),
                path: urlObj.pathname + urlObj.search,
                method: 'GET',
                timeout: timeoutMs,
                headers: { 'User-Agent': 'eSevaDraft-AdminRadar/1.0' }
            }, (resp) => {
                let raw = '';
                resp.on('data', c => { raw += c; });
                resp.on('end', () => {
                    try {
                        if (resp.statusCode >= 200 && resp.statusCode < 300) {
                            resolve(JSON.parse(raw || '{}'));
                        } else {
                            resolve(null);
                        }
                    } catch (_) { resolve(null); }
                });
            });
            req.on('timeout', () => { try { req.destroy(); } catch (_) {} resolve(null); });
            req.on('error', () => resolve(null));
            req.end();
        } catch (_) {
            resolve(null);
        }
    });
}

function aggregateFunnelEvents(events = []) {
    const byId = new Map();
    for (const ev of (Array.isArray(events) ? events : [])) {
        if (!ev || !ev.eventType) continue;
        const key = ev.id || `${ev.eventType}_${ev.timestamp || ''}_${ev.contactMobile || ''}`;
        if (!byId.has(key)) byId.set(key, ev);
    }
    const deduped = Array.from(byId.values()).sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));

    const counts = {
        clicked: 0,
        incompatible: 0,
        linkFailed: 0,
        helpReported: 0,
        firstLaunch: 0
    };
    const osBreakdown = {};
    const reasonBreakdown = {};
    const recentReports = [];

    for (const ev of deduped) {
        if (ev.eventType === 'DOWNLOAD_CLICKED') counts.clicked += 1;
        else if (ev.eventType === 'DOWNLOAD_BLOCKED_INCOMPATIBLE') counts.incompatible += 1;
        else if (ev.eventType === 'DOWNLOAD_LINK_FAILED') counts.linkFailed += 1;
        else if (ev.eventType === 'INSTALL_HELP_REPORTED') counts.helpReported += 1;
        else if (ev.eventType === 'APP_FIRST_LAUNCH') counts.firstLaunch += 1;

        const osKey = `${ev.os || 'Unknown'} (${ev.arch || 'unknown'})`;
        osBreakdown[osKey] = (osBreakdown[osKey] || 0) + 1;

        if (ev.eventType === 'INSTALL_HELP_REPORTED' || ev.eventType === 'DOWNLOAD_LINK_FAILED' || ev.eventType === 'DOWNLOAD_BLOCKED_INCOMPATIBLE') {
            const rLbl = ev.reasonLabel || (ev.eventType === 'DOWNLOAD_LINK_FAILED' ? 'டவுன்லோட் லிங்க் பிழை' : (ev.eventType === 'DOWNLOAD_BLOCKED_INCOMPATIBLE' ? `பொருந்தாத சாதனம் (${ev.os}/${ev.arch})` : 'இன்ஸ்டால் உதவி'));
            reasonBreakdown[rLbl] = (reasonBreakdown[rLbl] || 0) + 1;
            if (recentReports.length < 30) recentReports.push(ev);
        }
    }

    const conversionPct = counts.clicked > 0
        ? Math.min(100, Math.round((counts.firstLaunch / counts.clicked) * 100))
        : 0;

    return {
        counts,
        conversionPct,
        totalEvents: deduped.length,
        osBreakdown,
        reasonBreakdown,
        recentReports,
        events: deduped.slice(0, 100)
    };
}

async function getDownloadFunnelSummary({ includeCloud = false } = {}) {
    const localEvents = readLocalFunnelEvents();
    let cloudEvents = [];

    // Try Firestore directly if running on Cloud Run
    try {
        const { getFirestoreInstance, isFirestoreAvailable } = require('./db/firestore_client');
        const db = typeof getFirestoreInstance === 'function' ? getFirestoreInstance() : null;
        if (typeof isFirestoreAvailable === 'function' && isFirestoreAvailable() && db && typeof db.collection === 'function' && !isTestMode()) {
            const snap = await db.collection('download_funnel_events').orderBy('timestamp', 'desc').limit(150).get();
            snap.forEach(doc => {
                const d = doc.data();
                if (d) cloudEvents.push({ id: doc.id, ...d });
            });
        }
    } catch (_) {}

    // When running locally on Founder's Desktop PC, pull live cloud events from esevadraft.in too!
    if (includeCloud && cloudEvents.length === 0) {
        const remote = await fetchCloudFunnelSummarySafe();
        if (remote && Array.isArray(remote.events)) {
            cloudEvents = remote.events;
        }
    }

    return aggregateFunnelEvents([...cloudEvents, ...localEvents]);
}

module.exports = {
    ALLOWED_EVENTS,
    REASON_LABELS_TAM,
    recordDownloadFunnelEvent,
    aggregateFunnelEvents,
    getDownloadFunnelSummary
};
