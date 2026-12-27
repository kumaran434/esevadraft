// =========================================================================
// eSevaDraft Admin Radar API Routes (Founder-Only Dashboard + Silent Telemetry)
// =========================================================================
const express = require('express');
const router = express.Router();

const {
    isAdminRadarAuthorized,
    buildAdminRadarSnapshot,
    markRadarAlertResolved,
    deleteRadarAlert,
    deleteAllResolvedRadarAlerts,
    deleteRadarFeedback,
    reportPortalMismatchGuard,
    reportUnknownDocumentGuard,
    reportOperatorOverrideGuard
} = require('../services/admin_radar_service');
const { removeLearnedRule } = require('../services/ai_correction_memory');
const { logOperatorError } = require('../services/db/telemetry_store');

// 1. GET /api/admin-radar/summary — Strictly Founder-only! Returns 403 for all other users/hosts.
router.get('/api/admin-radar/summary', async (req, res) => {
    if (!isAdminRadarAuthorized(req)) {
        return res.status(403).json({ success: false, enabled: false, error: 'Admin access required' });
    }
    try {
        const limit = parseInt(req.query.limit, 10) || 80;
        const snapshot = await buildAdminRadarSnapshot({ limit });
        return res.json({ success: true, ...snapshot });
    } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
    }
});

// 2. POST /api/admin-radar/resolve — Mark an alert group as Resolved / Re-opened
router.post('/api/admin-radar/resolve', (req, res) => {
    if (!isAdminRadarAuthorized(req)) {
        return res.status(403).json({ success: false, error: 'Admin access required' });
    }
    const { fingerprint, resolved = true } = req.body || {};
    const out = markRadarAlertResolved(fingerprint, resolved !== false);
    return res.status(out.success ? 200 : 400).json(out);
});

// 2B. POST /api/admin-radar/delete — Delete single error alert, clear all resolved alerts, or delete a feedback item
router.post('/api/admin-radar/delete', async (req, res) => {
    if (!isAdminRadarAuthorized(req)) {
        return res.status(403).json({ success: false, error: 'Admin access required' });
    }
    const { fingerprint, clearResolved, feedbackId } = req.body || {};
    if (clearResolved === true) {
        return res.json(deleteAllResolvedRadarAlerts());
    }
    if (feedbackId) {
        const fbRes = await deleteRadarFeedback(feedbackId);
        return res.status(fbRes.success ? 200 : 400).json(fbRes);
    }
    const out = deleteRadarAlert(fingerprint);
    return res.status(out.success ? 200 : 400).json(out);
});

// 3. POST /api/admin-radar/remove-learned — 1-click prune a bad self-learned rule
router.post('/api/admin-radar/remove-learned', (req, res) => {
    if (!isAdminRadarAuthorized(req)) {
        return res.status(403).json({ success: false, error: 'Admin access required' });
    }
    try {
        const result = removeLearnedRule(req.body || {});
        return res.status(result.removed ? 200 : 404).json({ success: result.removed, ...result });
    } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
    }
});

// 4. POST /api/telemetry/silent-alert — Any operator PC can emit sanitized silent guard events
router.post('/api/telemetry/silent-alert', async (req, res) => {
    try {
        const body = req.body || {};
        const kind = String(body.kind || body.errorType || '').toUpperCase();
        const opUid = body.operatorUid || req.headers['x-operator-uid'] || '';
        const opName = body.operatorName || req.headers['x-operator-name'] || '';
        const opMob = body.operatorMobile || req.headers['x-session-mobile'] || '';

        if (kind === 'SILENT_PORTAL_MISMATCH') {
            const out = await reportPortalMismatchGuard({ ...body, operatorUid: opUid, operatorName: opName, operatorMobile: opMob });
            return res.json({ success: true, ...out });
        }
        if (kind === 'SILENT_UNKNOWN_DOCUMENT') {
            const out = await reportUnknownDocumentGuard({ ...body, operatorUid: opUid, operatorName: opName, operatorMobile: opMob });
            return res.json({ success: true, ...out });
        }
        if (kind === 'SILENT_OPERATOR_OVERRIDE') {
            const out = await reportOperatorOverrideGuard({ ...body, operatorUid: opUid, operatorName: opName, operatorMobile: opMob });
            return res.json({ success: true, ...out });
        }

        // Generic silent / tool / app crash alert (e.g. SILENT_RUN_ABANDONED, TOOL_ERROR, APP_UI_CRASH)
        const allowedCustomKind = kind && (kind.startsWith('SILENT_') || kind.startsWith('TOOL_') || kind.startsWith('APP_'));
        const logged = await logOperatorError({
            serviceName: body.serviceName || 'GENERAL',
            step: body.step || 'SILENT_EVENT',
            errorType: allowedCustomKind ? kind : 'SILENT_RUN_ABANDONED',
            errorMessage: body.errorMessage || body.message || 'Silent operator issue reported',
            customerMobile: body.customerMobile || '',
            operatorUid: opUid,
            operatorName: opName,
            operatorMobile: opMob,
            appVersion: body.appVersion || '',
            extraInfo: body.extraInfo && typeof body.extraInfo === 'object' ? body.extraInfo : {}
        });
        return res.json({ success: true, triggered: true, id: logged?.id || null });
    } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
    }
});

// 5. POST /api/telemetry/usage — Zero-PII Tool & Service Usage Counter
router.post('/api/telemetry/usage', async (req, res) => {
    try {
        const { recordUsageEvent } = require('../services/usage_counter_service');
        const body = req.body || {};
        const out = await recordUsageEvent({
            category: body.category || 'TOOL',
            action: body.action || '',
            operatorUid: body.operatorUid || req.headers['x-operator-uid'] || '',
            operatorName: body.operatorName || req.headers['x-operator-name'] || '',
            appVersion: body.appVersion || ''
        });
        return res.json(out);
    } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
    }
});

// 6. GET /api/telemetry/usage-summary — Aggregated Zero-PII Usage Counts for Admin Radar
router.get('/api/telemetry/usage-summary', async (_req, res) => {
    try {
        const { getUsageSummary } = require('../services/usage_counter_service');
        const summary = await getUsageSummary({ includeCloud: true });
        return res.json(summary);
    } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
    }
});

module.exports = router;
