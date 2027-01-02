// =========================================================================
// eSevaDraft Admin Radar & 3 Silent Error Auto-Detectors (Zero Extra AI Cost)
//
// Strictly Founder/Admin-only visibility (loopback + FOUNDER_UIDS).
// Collects, groups, and prioritizes:
//   1. Critical Automation Errors (deduplicated across 10-100 operators with xN counts)
//   2. 3 Silent Error Auto-Detectors:
//      - Guard 1: SILENT_PORTAL_MISMATCH (AI doc type vs portal dropdown/gas mismatch)
//      - Guard 2: SILENT_UNKNOWN_DOCUMENT (AI Vision could not classify citizen upload)
//      - Guard 3: SILENT_OPERATOR_OVERRIDE / SILENT_RUN_ABANDONED (Doc type changed in Edit Modal,
//                 >= 3 extracted fields corrected, or run cancelled midway)
//   3. Operator Feedback (from Cloud Firestore + local fallback)
//   4. Self-Learning AI Memory (view & 1-click prune unwanted learned rules)
// =========================================================================
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

let lastGoodCloudErrors = null;
let lastGoodCloudFeedbacks = null;

function fetchCloudJsonSafe(urlPath, timeoutMs = 10000) {
    if (isTestMode()) return Promise.resolve(null);
    return new Promise((resolve) => {
        try {
            const baseUrl = process.env.ESEVA_DEV_URL || 'https://esevadraft.in';
            const urlObj = new URL(`${baseUrl}${urlPath}`);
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

const { getWritableTelemetryDir } = require('../utils/runtime_paths');

const FOUNDER_ADMIN_UIDS = new Set(['z9tsoaph0hh69du0xpk2gdxk2kr2', 'oqer5o23pbw2n9pzuxgoap8anfo2', 'local_op_dev']);
const RADAR_STATE_DIR = getWritableTelemetryDir();
const RADAR_STATE_FILE = path.join(RADAR_STATE_DIR, 'admin_radar_state.json');
const LEGACY_RADAR_STATE_FILE = path.join(__dirname, '..', '..', 'data', 'telemetry', 'admin_radar_state.json');

const SILENT_ERROR_TYPES = new Set([
    'SILENT_PORTAL_MISMATCH',
    'SILENT_UNKNOWN_DOCUMENT',
    'SILENT_OPERATOR_OVERRIDE',
    'SILENT_RUN_ABANDONED',
    'MID_RUN_STOP',
    'OPERATOR_STOPPED'
]);

function isTestMode() {
    return Boolean(
        process.env.REGRESSION_TEST === 'true' ||
        process.env.NODE_ENV === 'test' ||
        process.env.ESEVA_TEST_MODE === '1' ||
        process.env.ESEVA_SKIP_CLOUD_SYNC === '1' ||
        process.argv.some(a => a.includes('regression_suite') || a.includes('test_'))
    );
}

function isAdminRadarAuthorized(req) {
    try {
        const ip = String(req?.ip || req?.socket?.remoteAddress || req?.connection?.remoteAddress || '').toLowerCase();
        const host = String(req?.headers?.host || '').toLowerCase();
        const isLoopback = ip.includes('127.0.0.1') || ip === '::1' || ip === '' || host.startsWith('127.0.0.1:') || host.startsWith('localhost:');
        if (!isLoopback) return false;

        const opUid = String(req?.headers?.['x-operator-uid'] || req?.query?.uid || '').trim().toLowerCase();
        return FOUNDER_ADMIN_UIDS.has(opUid);
    } catch (_) {
        return false;
    }
}

function readRadarState() {
    const candidates = [RADAR_STATE_FILE, LEGACY_RADAR_STATE_FILE];
    for (const file of candidates) {
        try {
            if (fs.existsSync(file)) {
                const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
                if (parsed && typeof parsed === 'object') {
                    return {
                        resolvedFingerprints: parsed.resolvedFingerprints && typeof parsed.resolvedFingerprints === 'object'
                            ? parsed.resolvedFingerprints
                            : {},
                        dismissedFingerprints: parsed.dismissedFingerprints && typeof parsed.dismissedFingerprints === 'object'
                            ? parsed.dismissedFingerprints
                            : {},
                        dismissedFeedbackIds: parsed.dismissedFeedbackIds && typeof parsed.dismissedFeedbackIds === 'object'
                            ? parsed.dismissedFeedbackIds
                            : {},
                        lastViewedAt: parsed.lastViewedAt || null
                    };
                }
            }
        } catch (_) {}
    }
    return { resolvedFingerprints: {}, dismissedFingerprints: {}, dismissedFeedbackIds: {}, lastViewedAt: null };
}

function writeRadarState(state) {
    try {
        if (!fs.existsSync(RADAR_STATE_DIR)) fs.mkdirSync(RADAR_STATE_DIR, { recursive: true });
        fs.writeFileSync(RADAR_STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
        return true;
    } catch (_) {
        return false;
    }
}

function getAppVersionSafe() {
    try {
        return require('../../package.json').version || '1.1.66';
    } catch (_) {
        return '1.1.66';
    }
}

function normalizeFingerprint(entry = {}) {
    const cleanSlice = (s, maxLen) => String(s || '').slice(0, maxLen).replace(/[\uD800-\uDBFF]$/, '').trim();
    const svc = cleanSlice(String(entry.serviceName || 'GENERAL').trim().toUpperCase(), 40);
    const errType = cleanSlice(String(entry.errorType || 'AUTOMATION_ERROR').trim().toUpperCase(), 40);
    const step = cleanSlice(String(entry.step || 'UNKNOWN_STEP').trim().toUpperCase().replace(/\d+/g, '#'), 48);
    const msgKey = cleanSlice(
        String(entry.errorMessage || '')
            .toLowerCase()
            .replace(/\b\d{4,}\b/g, '#')
            .replace(/[^a-z\u0B80-\u0BFF\s]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim(),
        72
    );
    return `${svc}|${errType}|${step}|${msgKey}`.trim();
}

function isSilentErrorEntry(entry = {}) {
    const t = String(entry.errorType || '').toUpperCase();
    if (SILENT_ERROR_TYPES.has(t)) return true;
    if (t.startsWith('SILENT_')) return true;
    return false;
}

function getGuardLabelTamil(errorType) {
    const t = String(errorType || '').toUpperCase();
    if (t === 'SILENT_PORTAL_MISMATCH') return '⚠️ போர்ட்டல் பொருந்தாமை (Mismatch)';
    if (t === 'SILENT_UNKNOWN_DOCUMENT') return '⚠️ அடையாளம் தெரியாத ஆவணம்';
    if (t === 'SILENT_OPERATOR_OVERRIDE') return '⚠️ ஆபரேட்டர் திருத்தம் (AI பிழை அறிகுறி)';
    if (t === 'SILENT_RUN_ABANDONED' || t === 'MID_RUN_STOP' || t === 'OPERATOR_STOPPED') return '⚠️ பாதியில் நிறுத்தப்பட்டது';
    return '🔴 ஆட்டோமேஷன் எரர்';
}

function buildAiFixCopyText(group) {
    const ops = (group.operators || []).join(', ') || 'Operator';
    return [
        `[Admin Radar Alert — ${group.guardLabel}]`,
        `சேவை (Service): ${group.serviceName || 'GENERAL'}`,
        `வகை (Type): ${group.errorType}`,
        `படி (Step): ${group.step}`,
        `எண்ணிக்கை: ${group.count} முறை (ஆபரேட்டர்கள்: ${ops})`,
        `காரணம்: ${group.sampleMessage}`,
        group.latestExtraSummary ? `கூடுதல் விவரம்: ${group.latestExtraSummary}` : '',
        `கடைசி நேரம்: ${group.lastSeenAt}`
    ].filter(Boolean).join('\n');
}

function summarizeExtraInfo(extraInfo) {
    if (!extraInfo || typeof extraInfo !== 'object') return '';
    const parts = [];
    if (extraInfo.expectedDocType) parts.push(`எதிர்பார்த்த ஆவணம்: ${extraInfo.expectedDocType}`);
    if (extraInfo.selectedPortalOption) parts.push(`போர்ட்டல் தேர்வு: ${extraInfo.selectedPortalOption}`);
    if (extraInfo.docTypeChangedFrom && extraInfo.docTypeChangedTo) {
        parts.push(`ஆவண வகை மாற்றம்: ${extraInfo.docTypeChangedFrom} ➔ ${extraInfo.docTypeChangedTo}`);
    }
    if (Array.isArray(extraInfo.changedFields) && extraInfo.changedFields.length > 0) {
        parts.push(`திருத்திய புலங்கள் (${extraInfo.changedFields.length}): ${extraInfo.changedFields.slice(0, 6).join(', ')}`);
    }
    if (extraInfo.fileName) parts.push(`கோப்பு: ${extraInfo.fileName}`);
    return parts.join(' | ');
}

function groupRadarEntries(entries = [], resolvedMap = {}, dismissedMap = {}) {
    const map = new Map();
    for (const item of entries) {
        if (!item || typeof item !== 'object') continue;
        const fp = normalizeFingerprint(item);
        const ts = item.timestamp || new Date().toISOString();
        const dismissedAt = dismissedMap[fp] || dismissedMap[fp.trim()] || null;
        // Skip historical entries already deleted by Admin (new occurrences strictly AFTER deletion still appear!)
        if (dismissedAt && String(ts) <= String(dismissedAt)) continue;
        const opName = String(item.operatorName || item.operatorKey || 'Operator').trim();

        let group = map.get(fp);
        if (!group) {
            group = {
                fingerprint: fp,
                serviceName: item.serviceName || 'GENERAL',
                errorType: item.errorType || 'AUTOMATION_ERROR',
                guardLabel: getGuardLabelTamil(item.errorType),
                isSilent: isSilentErrorEntry(item),
                step: item.step || 'UNKNOWN_STEP',
                sampleMessage: String(item.errorMessage || 'Unknown error').slice(0, 320),
                latestExtraSummary: summarizeExtraInfo(item.extraInfo),
                count: 0,
                operators: [],
                operatorTargets: [],
                appVersions: [],
                firstSeenAt: ts,
                lastSeenAt: ts,
                latestId: item.id || ''
            };
            map.set(fp, group);
        }

        group.count += 1;
        if (opName && !group.operators.includes(opName)) group.operators.push(opName);
        const rawUid = String(item.operatorUid || '').trim();
        const rawMob = String(item.operatorMobile || item.customerMobile || '').replace(/\D/g, '').slice(-10);
        const targetId = rawUid || (rawMob.length === 10 ? `mob_${rawMob}` : '');
        if (targetId && !group.operatorTargets.some(t => (t.uid && t.uid === rawUid) || (rawMob && t.mobile === rawMob) || t.key === targetId)) {
            group.operatorTargets.push({
                key: targetId,
                uid: rawUid,
                mobile: rawMob.length === 10 ? rawMob : '',
                name: opName
            });
        }
        if (item.appVersion && !group.appVersions.includes(item.appVersion)) group.appVersions.push(item.appVersion);
        if (String(ts) > String(group.lastSeenAt)) {
            group.lastSeenAt = ts;
            group.sampleMessage = String(item.errorMessage || group.sampleMessage).slice(0, 320);
            const extraSum = summarizeExtraInfo(item.extraInfo);
            if (extraSum) group.latestExtraSummary = extraSum;
            group.latestId = item.id || group.latestId;
        }
        if (String(ts) < String(group.firstSeenAt)) {
            group.firstSeenAt = ts;
        }
    }

    const groups = Array.from(map.values()).map(g => {
        const resolvedAt = resolvedMap[g.fingerprint] || resolvedMap[String(g.fingerprint || '').trim()] || null;
        // Re-open automatically if a NEW occurrence arrived strictly AFTER the Founder resolved it!
        const isResolved = Boolean(resolvedAt && String(g.lastSeenAt) <= String(resolvedAt));
        return {
            ...g,
            isResolved,
            resolvedAt,
            copyText: buildAiFixCopyText(g)
        };
    });

    groups.sort((a, b) => {
        if (a.isResolved !== b.isResolved) return a.isResolved ? 1 : -1;
        return String(b.lastSeenAt).localeCompare(String(a.lastSeenAt));
    });

    return groups;
}

// =========================================================================
// 3 SILENT ERROR AUTO-DETECTORS (₹0 Extra AI Cost — Pure Deterministic Checks)
// =========================================================================

async function emitSilentGuardEvent(eventPayload = {}, { allowInTest = false } = {}) {
    if (isTestMode() && !allowInTest) return { skipped: true, reason: 'test_mode' };
    try {
        const { logOperatorError } = require('./db/telemetry_store');
        return await logOperatorError({
            ...eventPayload,
            appVersion: eventPayload.appVersion || getAppVersionSafe()
        });
    } catch (e) {
        console.warn('⚠️ [AdminRadar] Silent guard telemetry failed:', e.message);
        return null;
    }
}

/**
 * Guard 1: Portal Mismatch Detector (SILENT_PORTAL_MISMATCH)
 * Fires when expected citizen/AI doc type disagrees with portal dropdown selection or gas flag.
 */
function checkPortalDocTypeMismatch(expectedDocType = '', selectedPortalOption = '', gasChecked = false) {
    const exp = String(expectedDocType || '').trim().toUpperCase();
    const sel = String(selectedPortalOption || '').trim();
    const selLow = sel.toLowerCase();
    if (!exp) return { hasMismatch: false };

    const isNonGasProof = ['RENTAL_AGREEMENT', 'RENT_AGREEMENT', 'EB_BILL', 'PROPERTY_TAX', 'WATER_TAX', 'AADHAAR_CARD', 'VOTER_ID', 'BANK_PASSBOOK', 'PASSPORT'].includes(exp);
    if (isNonGasProof && gasChecked === true) {
        return {
            hasMismatch: true,
            reason: `கேஸ் புக் இல்லாத ஆவணம் (${exp}) கொடுத்தும் போர்ட்டலில் கேஸ் இணைப்பு கட்டம் டிக் செய்யப்பட்டது!`
        };
    }

    if (!sel) return { hasMismatch: false };
    const checks = [
        { types: ['RENTAL_AGREEMENT', 'RENT_AGREEMENT'], kw: ['வாடகை', 'rent'] },
        { types: ['GAS_BOOK'], kw: ['எரிவாயு', 'gas', 'lpg'] },
        { types: ['EB_BILL'], kw: ['மின்சார', 'electric', 'eb'] },
        { types: ['WATER_TAX'], kw: ['குடிநீர்', 'water'] },
        { types: ['PROPERTY_TAX'], kw: ['சொத்து', 'வீட்டு', 'வரி', 'tax', 'property'] },
        { types: ['AADHAAR_CARD'], kw: ['ஆதார்', 'aadhaar'] },
        { types: ['VOTER_ID'], kw: ['வாக்காளர்', 'voter'] },
        { types: ['BANK_PASSBOOK'], kw: ['வங்கி', 'bank', 'passbook'] },
        { types: ['PASSPORT'], kw: ['கடவுச்சீட்டு', 'passport'] }
    ];
    for (const rule of checks) {
        if (rule.types.includes(exp)) {
            const matched = rule.kw.some(k => selLow.includes(k));
            if (!matched) {
                return {
                    hasMismatch: true,
                    reason: `AI/ஆபரேட்டர் ஆவணம் "${exp}" — ஆனால் போர்ட்டலில் "${sel}" எனத் தவறாகத் தேர்வு செய்யப்பட்டது!`
                };
            }
            break;
        }
    }
    return { hasMismatch: false };
}

async function reportPortalMismatchGuard(opts = {}) {
    const check = checkPortalDocTypeMismatch(opts.expectedDocType, opts.selectedPortalOption, opts.gasChecked);
    if (!check.hasMismatch) return { triggered: false };
    const logged = await emitSilentGuardEvent({
        serviceName: opts.serviceName || 'TNPDS_NEW_CARD',
        step: opts.step || 'PORTAL_MISMATCH_AUDIT',
        errorType: 'SILENT_PORTAL_MISMATCH',
        errorMessage: check.reason,
        customerMobile: opts.customerMobile || '',
        operatorUid: opts.operatorUid || '',
        operatorName: opts.operatorName || '',
        operatorMobile: opts.operatorMobile || '',
        extraInfo: {
            expectedDocType: opts.expectedDocType,
            selectedPortalOption: opts.selectedPortalOption || '',
            gasChecked: Boolean(opts.gasChecked)
        }
    }, { allowInTest: Boolean(opts.allowInTest) });
    return { triggered: true, reason: check.reason, logged };
}

/**
 * Guard 2: Unknown Document Detector (SILENT_UNKNOWN_DOCUMENT)
 * Fires when AI Vision returns documentType === 'UNKNOWN' on a live citizen upload.
 */
async function reportUnknownDocumentGuard(opts = {}) {
    const docType = String(opts.documentType || '').trim().toUpperCase();
    if (docType && docType !== 'UNKNOWN') return { triggered: false };
    const fileBase = opts.fileName ? path.basename(String(opts.fileName)) : 'uploaded_file';
    const feedback = String(opts.feedbackTamil || '').trim();
    const logged = await emitSilentGuardEvent({
        serviceName: opts.serviceName || 'DOCUMENT_AI',
        step: opts.intakeState || 'AI_DOC_CLASSIFY',
        errorType: 'SILENT_UNKNOWN_DOCUMENT',
        errorMessage: feedback
            ? `ஆவண வகையை AI அடையாளம் காண முடியவில்லை (${fileBase}): ${feedback.slice(0, 180)}`
            : `ஆவண வகையை AI அடையாளம் காண முடியவில்லை (${fileBase})`,
        customerMobile: opts.customerMobile || '',
        operatorUid: opts.operatorUid || '',
        operatorName: opts.operatorName || '',
        operatorMobile: opts.operatorMobile || '',
        extraInfo: {
            fileName: fileBase,
            isQualityAcceptable: Boolean(opts.isQualityAcceptable),
            feedbackTamil: feedback.slice(0, 200)
        }
    }, { allowInTest: Boolean(opts.allowInTest) });
    return { triggered: true, logged };
}

/**
 * Guard 3: Operator Override Detector (SILENT_OPERATOR_OVERRIDE)
 * Fires when an operator changes AI-detected doc type OR corrects >= 3 extracted fields in Edit Modal.
 */
async function reportOperatorOverrideGuard(opts = {}) {
    const changedFields = Array.isArray(opts.changedFields) ? opts.changedFields.filter(Boolean) : [];
    const docFrom = String(opts.docTypeChangedFrom || '').trim();
    const docTo = String(opts.docTypeChangedTo || '').trim();
    const docTypeSwitched = Boolean(docFrom && docTo && docFrom.toUpperCase() !== docTo.toUpperCase());

    if (!docTypeSwitched && changedFields.length < 3) {
        return { triggered: false };
    }

    const msg = docTypeSwitched
        ? `ஆபரேட்டர் ஆவண வகையை மாற்றினார் (${docFrom} ➔ ${docTo})${changedFields.length > 0 ? ` + ${changedFields.length} புலங்கள் திருத்தம்` : ''}`
        : `எடிட் பக்கத்தில் AI எடுத்த ${changedFields.length} புலங்களை ஆபரேட்டர் திருத்தினார் (${changedFields.slice(0, 5).join(', ')})`;

    const logged = await emitSilentGuardEvent({
        serviceName: opts.serviceName || 'EDIT_MODAL',
        step: docTypeSwitched ? 'DOC_TYPE_OVERRIDE' : 'MULTI_FIELD_OVERRIDE',
        errorType: 'SILENT_OPERATOR_OVERRIDE',
        errorMessage: msg,
        customerMobile: opts.customerMobile || '',
        operatorUid: opts.operatorUid || '',
        operatorName: opts.operatorName || '',
        operatorMobile: opts.operatorMobile || '',
        extraInfo: {
            docTypeChangedFrom: docFrom || null,
            docTypeChangedTo: docTo || null,
            changedFields: changedFields.slice(0, 15)
        }
    }, { allowInTest: Boolean(opts.allowInTest) });
    return { triggered: true, message: msg, logged };
}

/**
 * Express Home Edit-Diff Telemetry (Admin Radar Visibility for Operator Edits):
 * Logs exact field-level AI -> Operator corrections made on the Express Home screen
 * (even 1 critical correction like Father->Husband or Gas Consumer Number!)
 * so Founder sees EVERY Express Edit correction in Admin Radar!
 */
async function reportExpressEditDiffs(opts = {}) {
    const rawDiffs = Array.isArray(opts.diffs) ? opts.diffs : [];
    const cleanDiffs = rawDiffs
        .filter(d => d && (d.field || d.label) && String(d.before ?? '').trim() !== String(d.after ?? '').trim())
        .slice(0, 12)
        .map(d => ({
            field: String(d.field || '').slice(0, 60),
            label: String(d.label || d.field || '').slice(0, 60),
            before: String(d.before ?? '').trim().slice(0, 80),
            after: String(d.after ?? '').trim().slice(0, 80)
        }));

    if (cleanDiffs.length === 0) {
        return { triggered: false };
    }

    const previewParts = cleanDiffs.slice(0, 4).map(d => `${d.label}: "${d.before || '(காலி)'}" ➔ "${d.after || '(காலி)'}"`);
    const msg = `எக்ஸ்பிரஸ் எடிட் திருத்தம் (${cleanDiffs.length}): ${previewParts.join(' | ')}`;

    const logged = await emitSilentGuardEvent({
        serviceName: opts.serviceName || 'EXPRESS_HOME',
        step: 'EXPRESS_HOME_EDIT',
        errorType: 'SILENT_OPERATOR_OVERRIDE',
        errorMessage: msg.slice(0, 320),
        customerMobile: opts.customerMobile || '',
        operatorUid: opts.operatorUid || '',
        operatorName: opts.operatorName || '',
        operatorMobile: opts.operatorMobile || '',
        extraInfo: {
            source: 'EXPRESS_HOME_EDIT',
            editCount: cleanDiffs.length,
            changedFields: cleanDiffs.map(d => d.field || d.label),
            diffs: cleanDiffs
        }
    }, { allowInTest: Boolean(opts.allowInTest) });
    return { triggered: true, message: msg, editCount: cleanDiffs.length, logged };
}

// =========================================================================
// ADMIN RADAR AGGREGATOR & MANAGEMENT ACTIONS
// =========================================================================

async function buildAdminRadarSnapshot(options = {}) {
    const limit = Math.min(120, Math.max(10, Number(options.limit) || 80));
    const { listOperatorErrors } = require('./db/telemetry_store');
    const { listOperatorFeedback } = require('./db/feedback_store');
    const { isFirestoreAvailable } = require('./db/firestore_client');
    const { loadMemory, MIN_PROMOTE_COUNT } = require('./ai_correction_memory');

    const needCloudHttpFallback = !isTestMode() && !isFirestoreAvailable();
    const [localErrors, localFeedbacks, cloudErrResp, cloudFbResp] = await Promise.all([
        listOperatorErrors(limit).catch(() => []),
        listOperatorFeedback({ limit: 30 }).catch(() => []),
        needCloudHttpFallback ? fetchCloudJsonSafe(`/api/telemetry/errors?limit=${limit}`) : Promise.resolve(null),
        needCloudHttpFallback ? fetchCloudJsonSafe('/api/feedback?limit=30') : Promise.resolve(null)
    ]);

    if (cloudErrResp && Array.isArray(cloudErrResp.errors)) {
        lastGoodCloudErrors = cloudErrResp.errors;
    }
    if (cloudFbResp && Array.isArray(cloudFbResp.items)) {
        lastGoodCloudFeedbacks = cloudFbResp.items;
    }
    const effectiveCloudErrors = (cloudErrResp && Array.isArray(cloudErrResp.errors))
        ? cloudErrResp.errors
        : (needCloudHttpFallback && Array.isArray(lastGoodCloudErrors) ? lastGoodCloudErrors : []);
    const effectiveCloudFeedbacks = (cloudFbResp && Array.isArray(cloudFbResp.items))
        ? cloudFbResp.items
        : (needCloudHttpFallback && Array.isArray(lastGoodCloudFeedbacks) ? lastGoodCloudFeedbacks : []);

    // Merge local + Cloud Run errors cleanly without duplicates
    const seenErrIds = new Set();
    const rawErrors = [];
    for (const item of [...effectiveCloudErrors, ...(localErrors || [])]) {
        if (!item || typeof item !== 'object') continue;
        const key = item.id || `${item.timestamp}_${item.operatorKey}_${item.step}`;
        if (seenErrIds.has(key)) continue;
        seenErrIds.add(key);
        rawErrors.push(item);
    }
    rawErrors.sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));

    const seenFbIds = new Set();
    const feedbacks = [];
    for (const fb of [...effectiveCloudFeedbacks, ...(localFeedbacks || [])]) {
        if (!fb || typeof fb !== 'object') continue;
        const key = fb.id || `${fb.createdAt}_${fb.operatorUid}`;
        if (seenFbIds.has(key)) continue;
        seenFbIds.add(key);
        feedbacks.push(fb);
    }
    feedbacks.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

    const state = readRadarState();
    const allGroups = groupRadarEntries(rawErrors || [], state.resolvedFingerprints || {}, state.dismissedFingerprints || {});
    const dismissedFb = state.dismissedFeedbackIds || {};
    const visibleFeedbacks = feedbacks.filter(fb => !(fb && fb.id && dismissedFb[fb.id]));
    const criticalGroups = allGroups.filter(g => !g.isSilent);
    const silentGroups = allGroups.filter(g => g.isSilent);

    const unreadCritical = criticalGroups.filter(g => !g.isResolved).length;
    const unreadSilent = silentGroups.filter(g => !g.isResolved).length;
    const unreadCount = unreadCritical + unreadSilent;

    const mem = loadMemory() || { villageToTaluk: {}, initialMap: {}, fieldCorrections: {} };
    const learnedVillages = Object.entries(mem.villageToTaluk || {}).map(([key, v]) => ({
        category: 'villageToTaluk',
        key,
        village: v.village || key,
        villageTam: v.villageTam || '',
        taluk: v.taluk || '',
        district: v.district || '',
        count: Number(v.count) || 1,
        promoted: true,
        updatedAt: v.updatedAt || ''
    })).sort((a, b) => b.count - a.count);

    const learnedInitials = [];
    for (const [letter, mapObj] of Object.entries(mem.initialMap || {})) {
        for (const [tamInit, cnt] of Object.entries(mapObj || {})) {
            learnedInitials.push({
                category: 'initialMap',
                key: letter,
                subKey: tamInit,
                count: Number(cnt) || 1,
                promoted: Number(cnt) >= MIN_PROMOTE_COUNT
            });
        }
    }
    learnedInitials.sort((a, b) => b.count - a.count);

    const learnedFieldRules = [];
    for (const [fieldKey, arr] of Object.entries(mem.fieldCorrections || {})) {
        if (!Array.isArray(arr)) continue;
        for (const item of arr) {
            if (!item || !item.from || !item.to) continue;
            learnedFieldRules.push({
                category: 'fieldCorrections',
                key: fieldKey,
                fromVal: item.from,
                toVal: item.to,
                count: Number(item.count) || 1,
                promoted: Number(item.count) >= MIN_PROMOTE_COUNT,
                updatedAt: item.updatedAt || ''
            });
        }
    }
    learnedFieldRules.sort((a, b) => b.count - a.count);

    const learnedCount = learnedVillages.length + learnedInitials.length + learnedFieldRules.length;

    let downloadFunnel = {
        counts: { clicked: 0, incompatible: 0, linkFailed: 0, helpReported: 0, firstLaunch: 0 },
        conversionPct: 0,
        totalEvents: 0,
        osBreakdown: {},
        reasonBreakdown: {},
        recentReports: []
    };
    try {
        const { getDownloadFunnelSummary } = require('./download_funnel_service');
        downloadFunnel = await getDownloadFunnelSummary({ includeCloud: true });
    } catch (_) {}

    let usageSummary = {
        totalEvents: 0,
        todayTotal: 0,
        totalTools: 0,
        totalServices: 0,
        toolBreakdown: {},
        serviceBreakdown: {},
        operatorBreakdown: {}
    };
    try {
        const { getUsageSummary } = require('./usage_counter_service');
        usageSummary = await getUsageSummary({ includeCloud: true });
    } catch (_) {}

    return {
        enabled: true,
        generatedAt: new Date().toISOString(),
        unreadCount,
        unreadCritical,
        unreadSilent,
        totalCriticalGroups: criticalGroups.length,
        totalSilentGroups: silentGroups.length,
        downloadFunnel,
        usageSummary,
        feedbackCount: visibleFeedbacks.length,
        learnedCount,
        minPromoteCount: MIN_PROMOTE_COUNT,
        criticalGroups,
        silentGroups,
        feedbacks: visibleFeedbacks,
        learnedMemory: {
            villages: learnedVillages,
            initials: learnedInitials,
            fieldRules: learnedFieldRules
        }
    };
}

function markRadarAlertResolved(fingerprint, resolved = true) {
    const fp = String(fingerprint || '').trim();
    if (!fp) return { success: false, error: 'Invalid fingerprint' };
    const state = readRadarState();
    state.resolvedFingerprints = state.resolvedFingerprints || {};
    if (resolved) {
        state.resolvedFingerprints[fp] = new Date().toISOString();
    } else {
        delete state.resolvedFingerprints[fp];
    }
    writeRadarState(state);
    return { success: true, fingerprint: fp, resolved: Boolean(resolved), resolvedAt: state.resolvedFingerprints[fp] || null };
}

function deleteRadarAlert(fingerprint) {
    const fp = String(fingerprint || '').trim();
    if (!fp) return { success: false, error: 'Invalid fingerprint' };
    const state = readRadarState();
    state.dismissedFingerprints = state.dismissedFingerprints || {};
    state.dismissedFingerprints[fp] = new Date().toISOString();
    if (state.resolvedFingerprints) delete state.resolvedFingerprints[fp];
    writeRadarState(state);

    // Also purge matching local telemetry files cleanly
    let localDeleted = 0;
    try {
        if (fs.existsSync(RADAR_STATE_DIR)) {
            for (const f of fs.readdirSync(RADAR_STATE_DIR)) {
                if (!f.startsWith('err_') || !f.endsWith('.json')) continue;
                const full = path.join(RADAR_STATE_DIR, f);
                try {
                    const parsed = JSON.parse(fs.readFileSync(full, 'utf8'));
                    if (normalizeFingerprint(parsed) === fp) {
                        fs.unlinkSync(full);
                        localDeleted++;
                    }
                } catch (_) {}
            }
        }
    } catch (_) {}

    return { success: true, fingerprint: fp, localDeleted, deletedAt: state.dismissedFingerprints[fp] };
}

function deleteAllResolvedRadarAlerts() {
    const state = readRadarState();
    const resolvedFps = Object.keys(state.resolvedFingerprints || {});
    const nowIso = new Date().toISOString();
    state.dismissedFingerprints = state.dismissedFingerprints || {};
    for (const fp of resolvedFps) {
        state.dismissedFingerprints[fp] = nowIso;
    }
    state.resolvedFingerprints = {};
    writeRadarState(state);
    return { success: true, clearedCount: resolvedFps.length };
}

async function deleteRadarFeedback(feedbackId) {
    const id = String(feedbackId || '').trim();
    if (!id) return { success: false, error: 'Invalid feedbackId' };
    const state = readRadarState();
    state.dismissedFeedbackIds = state.dismissedFeedbackIds || {};
    state.dismissedFeedbackIds[id] = new Date().toISOString();
    writeRadarState(state);
    try {
        const { deleteOperatorFeedback } = require('./db/feedback_store');
        await deleteOperatorFeedback(id);
    } catch (_) {}
    return { success: true, feedbackId: id };
}

module.exports = {
    FOUNDER_ADMIN_UIDS,
    RADAR_STATE_FILE,
    isAdminRadarAuthorized,
    normalizeFingerprint,
    isSilentErrorEntry,
    groupRadarEntries,
    checkPortalDocTypeMismatch,
    reportPortalMismatchGuard,
    reportUnknownDocumentGuard,
    reportOperatorOverrideGuard,
    reportExpressEditDiffs,
    buildAdminRadarSnapshot,
    markRadarAlertResolved,
    deleteRadarAlert,
    deleteAllResolvedRadarAlerts,
    deleteRadarFeedback,
    readRadarState,
    writeRadarState
};
