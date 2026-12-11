// =========================================================================
// Operator Feedback & Feature Request Store (Local Disk + Firebase Firestore)
// =========================================================================
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const { getFirestoreInstance, isFirestoreAvailable } = require('./firestore_client');

const FEEDBACK_COLLECTION = 'operator_feedback';
const LOCAL_FEEDBACK_DIR = path.join(__dirname, '..', '..', '..', 'data', 'feedback');
const LOCAL_FEEDBACK_FILE = path.join(LOCAL_FEEDBACK_DIR, 'operator_feedback.json');

function ensureFeedbackDir() {
    if (!fs.existsSync(LOCAL_FEEDBACK_DIR)) {
        try { fs.mkdirSync(LOCAL_FEEDBACK_DIR, { recursive: true }); } catch (_) {}
    }
}

function isTestMode() {
    return Boolean(
        process.env.REGRESSION_TEST === 'true' ||
        process.env.NODE_ENV === 'test' ||
        process.env.ESEVA_TEST_MODE === '1' ||
        process.env.ESEVA_SKIP_CLOUD_SYNC === '1' ||
        process.argv.some(a => a.includes('regression_suite') || a.includes('test_'))
    );
}

function readLocalFeedbackList() {
    ensureFeedbackDir();
    if (!fs.existsSync(LOCAL_FEEDBACK_FILE)) return [];
    try {
        const parsed = JSON.parse(fs.readFileSync(LOCAL_FEEDBACK_FILE, 'utf8'));
        return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
        return [];
    }
}

function writeLocalFeedbackList(items) {
    ensureFeedbackDir();
    try {
        fs.writeFileSync(LOCAL_FEEDBACK_FILE, JSON.stringify((items || []).slice(0, 200), null, 2), 'utf8');
    } catch (e) {
        console.warn('⚠️ [FeedbackStore] Local write failed:', e.message);
    }
}

function relayFeedbackToCloud(entry) {
    return new Promise((resolve) => {
        try {
            const baseUrl = process.env.ESEVA_DEV_URL || 'https://esevadraft.in';
            const urlObj = new URL(`${baseUrl}/api/feedback`);
            const postData = JSON.stringify({ ...entry, _relayed: true });
            const client = urlObj.protocol === 'https:' ? https : http;
            const req = client.request({
                hostname: urlObj.hostname,
                port: urlObj.port || (urlObj.protocol === 'https:' ? 443 : 80),
                path: urlObj.pathname,
                method: 'POST',
                timeout: 6000,
                headers: {
                    'Content-Type': 'application/json',
                    'Content-Length': Buffer.byteLength(postData, 'utf8'),
                    'User-Agent': 'eSevaDraft-Feedback/1.0'
                }
            }, (resp) => {
                let raw = '';
                resp.on('data', c => { raw += c; });
                resp.on('end', () => {
                    try {
                        const parsed = JSON.parse(raw || '{}');
                        resolve(Boolean(resp.statusCode >= 200 && resp.statusCode < 300 && parsed.success));
                    } catch (_) {
                        resolve(resp.statusCode >= 200 && resp.statusCode < 300);
                    }
                });
            });
            req.on('error', () => resolve(false));
            req.on('timeout', () => { try { req.destroy(); } catch (_) {} resolve(false); });
            req.write(postData);
            req.end();
        } catch (_) {
            resolve(false);
        }
    });
}

async function saveOperatorFeedback(payload = {}) {
    const cleanComment = String(payload.comment || '').trim().slice(0, 1000);
    if (!cleanComment) {
        return { success: false, error: 'கருத்து அல்லது ஆலோசனையை உள்ளிடவும்.' };
    }

    const entry = {
        id: String(payload.id || `fb_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`).slice(0, 64),
        operatorUid: String(payload.operatorUid || 'anonymous').trim().slice(0, 80) || 'anonymous',
        operatorName: String(payload.operatorName || 'e-Seva Operator').trim().slice(0, 120) || 'e-Seva Operator',
        operatorMobile: String(payload.operatorMobile || '').replace(/\D/g, '').slice(-10),
        rating: Math.max(0, Math.min(5, Number(payload.rating) || 0)),
        category: String(payload.category || 'பொதுக் கருத்து').trim().slice(0, 60) || 'பொதுக் கருத்து',
        comment: cleanComment,
        appVersion: String(payload.appVersion || '1.1.65').trim().slice(0, 24),
        source: String(payload.source || 'desktop_sidebar').trim().slice(0, 40),
        createdAt: String(payload.createdAt || new Date().toISOString())
    };

    const existing = readLocalFeedbackList().filter(item => item && item.id !== entry.id);
    existing.unshift(entry);
    writeLocalFeedbackList(existing);

    let savedToFirebase = false;
    if (!isTestMode()) {
        if (isFirestoreAvailable()) {
            try {
                await getFirestoreInstance().collection(FEEDBACK_COLLECTION).doc(entry.id).set(entry);
                savedToFirebase = true;
            } catch (e) {
                console.warn('⚠️ [FeedbackStore] Firestore save failed:', e.message);
            }
        } else if (!payload._relayed) {
            savedToFirebase = await relayFeedbackToCloud(entry);
        }
    }

    return {
        success: true,
        id: entry.id,
        savedToFirebase,
        entry
    };
}

async function listOperatorFeedback({ operatorUid = '', limit = 10 } = {}) {
    const maxItems = Math.max(1, Math.min(50, Number(limit) || 10));
    const filterUid = String(operatorUid || '').trim();
    const map = new Map();

    for (const item of readLocalFeedbackList()) {
        if (item && item.id) map.set(item.id, item);
    }

    if (!isTestMode() && isFirestoreAvailable()) {
        try {
            const db = getFirestoreInstance();
            let q = db.collection(FEEDBACK_COLLECTION).orderBy('createdAt', 'desc').limit(maxItems * 2);
            const snap = await q.get();
            snap.forEach(doc => {
                const d = doc.data();
                if (d && d.id) map.set(d.id, d);
            });
        } catch (e) {
            console.warn('⚠️ [FeedbackStore] Firestore list notice:', e.message);
        }
    }

    let items = Array.from(map.values());
    if (filterUid && filterUid !== 'all') {
        items = items.filter(i => i.operatorUid === filterUid);
    }
    items.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    return items.slice(0, maxItems);
}

async function deleteOperatorFeedback(id) {
    const cleanId = String(id || '').trim();
    if (!cleanId) return { success: false, error: 'Missing feedback id' };

    const remaining = readLocalFeedbackList().filter(item => item && item.id !== cleanId);
    writeLocalFeedbackList(remaining);

    if (!isTestMode() && isFirestoreAvailable()) {
        try {
            await getFirestoreInstance().collection(FEEDBACK_COLLECTION).doc(cleanId).delete();
        } catch (_) {}
    }

    return { success: true };
}

module.exports = {
    saveOperatorFeedback,
    listOperatorFeedback,
    deleteOperatorFeedback
};
