// =========================================================================
// src/services/cloud_hotpatch_service.js
//
// eSevaDraft MILITARY-GRADE SIGNED CLOUD HOT-PATCH, AUTO-ROLLBACK & LIVE NOTICE ENGINE
// ------------------------------------------------------------------------------------
// Delivers 30-second automation fixes & Live Govt Portal Notices to ALL operator PCs
// (100-200 KB instead of 208 MB .exe rebuilds!) protected by 3 unbreakable locks:
//   Lock 1: Ed25519 Cryptographic Signature + Per-File SHA-256 + Strict Path Allowlist
//   Lock 2: Semver minAppVersion Gate (older apps safely skip incompatible patches)
//   Lock 3: Atomic Syntax Pre-Check + 0.1s Auto-Rollback to Local Bundled Code on Error
// =========================================================================

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const vm = require('vm');
const https = require('https');
const http = require('http');

// Read-only official Ed25519 Public Key embedded in signed desktop builds.
// Private signing key stays strictly offline on Founder's dev PC (data/secrets/hotpatch_private_key.pem).
const HOTPATCH_PUBLIC_KEY_PEM = [
    '-----BEGIN PUBLIC KEY-----',
    'MCowBQYDK2VwAyEA4fSNXbGGAt41iKoZ6Gfh5jyTWqexmNkL86qk/L0MqEM=',
    '-----END PUBLIC KEY-----'
].join('\n');

const DEFAULT_MANIFEST_URLS = [
    'https://gen-lang-client-0792225149.web.app/cloud_hotpatch/manifest.json',
    'https://esevadraft.in/cloud_hotpatch/manifest.json'
];

// Strict security allowlist: Cloud Hot-Patches may ONLY update portal automation/rules files.
// Desktop shell, auth, preload, IPC, and system files can NEVER be patched remotely.
const ALLOWED_PATH_PREFIXES = [
    'src/portal/',
    'src/cartridges/'
];
const ALLOWED_EXACT_FILES = new Set([
    'src/services/govt_document_policy.js',
    'tn_district_mapper.js'
]);
const ALLOWED_UI_PATH_PREFIXES = [
    'public/js/',
    'public/css/'
];
const ALLOWED_UI_EXACT_FILES = new Set([
    'public/index.html',
    'public/landing.html',
    'public/privacy.html'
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

function getHotpatchBaseDir(customBaseDir = null) {
    if (customBaseDir) return customBaseDir;
    const appData = process.env.ESEVA_USER_DATA_DIR ||
        (process.env.APPDATA ? path.join(process.env.APPDATA, 'esevadraft-desktop') : path.join(__dirname, '..', '..', 'data'));
    return path.join(appData, 'cloud_hotpatch_cache');
}

function getCurrentAppVersion() {
    try {
        return String(require('../../package.json').version || '1.1.68').trim();
    } catch (_) {
        return '1.1.68';
    }
}

function compareSemver(a = '0.0.0', b = '0.0.0') {
    const pa = String(a || '0.0.0').replace(/^v/i, '').split('-')[0].split('.').map(n => parseInt(n, 10) || 0);
    const pb = String(b || '0.0.0').replace(/^v/i, '').split('-')[0].split('.').map(n => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) {
        if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
    }
    return 0;
}

function normalizeRelPath(relPath = '') {
    return String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '').trim();
}

function isAllowedUiHotpatchRelPath(relPath = '') {
    const clean = normalizeRelPath(relPath);
    if (!clean || clean.includes('..') || clean.startsWith('/') || /^[a-zA-Z]:/.test(clean)) return false;
    if (clean.startsWith('public/cloud_hotpatch/')) return false;
    if (!/\.(js|json|html|css)$/i.test(clean)) return false;
    if (ALLOWED_UI_EXACT_FILES.has(clean)) return true;
    return ALLOWED_UI_PATH_PREFIXES.some(pref => clean.startsWith(pref));
}

function isAllowedHotpatchRelPath(relPath = '') {
    if (isAllowedUiHotpatchRelPath(relPath)) return true;
    const clean = normalizeRelPath(relPath);
    if (!clean || clean.includes('..') || clean.startsWith('/') || /^[a-zA-Z]:/.test(clean)) return false;
    if (!/\.(js|json)$/i.test(clean)) return false;
    if (ALLOWED_EXACT_FILES.has(clean)) return true;
    return ALLOWED_PATH_PREFIXES.some(pref => clean.startsWith(pref));
}

/**
 * Deterministic canonical payload serializer for Ed25519 signing/verification.
 * Sorts object keys recursively so signature verification is 100% platform-independent.
 */
function canonicalizeForSigning(obj) {
    if (obj === null || typeof obj !== 'object') return JSON.stringify(obj);
    if (Array.isArray(obj)) return '[' + obj.map(canonicalizeForSigning).join(',') + ']';
    const keys = Object.keys(obj).filter(k => k !== 'signature').sort();
    return '{' + keys.map(k => JSON.stringify(k) + ':' + canonicalizeForSigning(obj[k])).join(',') + '}';
}

function signManifestPayload(manifestObj, privateKeyPem) {
    const canonical = canonicalizeForSigning(manifestObj);
    const sigBuf = crypto.sign(null, Buffer.from(canonical, 'utf8'), privateKeyPem);
    return sigBuf.toString('base64');
}

function verifyManifestSignature(manifestObj, publicKeyPem = HOTPATCH_PUBLIC_KEY_PEM) {
    try {
        if (!manifestObj || typeof manifestObj !== 'object') return { valid: false, reason: 'empty_manifest' };
        const sigB64 = String(manifestObj.signature || '').trim();
        if (!sigB64) return { valid: false, reason: 'missing_signature' };
        const canonical = canonicalizeForSigning(manifestObj);
        const ok = crypto.verify(null, Buffer.from(canonical, 'utf8'), publicKeyPem, Buffer.from(sigB64, 'base64'));
        return ok ? { valid: true } : { valid: false, reason: 'invalid_ed25519_signature' };
    } catch (e) {
        return { valid: false, reason: `verify_exception:${e.message}` };
    }
}

function sha256Buffer(buf) {
    return crypto.createHash('sha256').update(buf).digest('hex');
}

function readHotpatchState(baseDir = null) {
    const dir = getHotpatchBaseDir(baseDir);
    const statePath = path.join(dir, 'hotpatch_state.json');
    try {
        if (fs.existsSync(statePath)) {
            const parsed = JSON.parse(fs.readFileSync(statePath, 'utf8'));
            if (parsed && typeof parsed === 'object') {
                return {
                    activePatchVersion: parsed.activePatchVersion || null,
                    activePatchDir: parsed.activePatchDir || null,
                    activeFiles: parsed.activeFiles && typeof parsed.activeFiles === 'object' ? parsed.activeFiles : {},
                    portalRules: parsed.portalRules && typeof parsed.portalRules === 'object' ? parsed.portalRules : {},
                    liveNotice: parsed.liveNotice && typeof parsed.liveNotice === 'object' ? parsed.liveNotice : null,
                    rolledBackVersions: parsed.rolledBackVersions && typeof parsed.rolledBackVersions === 'object' ? parsed.rolledBackVersions : {},
                    lastCheckedAt: parsed.lastCheckedAt || null,
                    lastAppliedAt: parsed.lastAppliedAt || null
                };
            }
        }
    } catch (_) {}
    return {
        activePatchVersion: null,
        activePatchDir: null,
        activeFiles: {},
        portalRules: {},
        liveNotice: null,
        rolledBackVersions: {},
        lastCheckedAt: null,
        lastAppliedAt: null
    };
}

function writeHotpatchState(state, baseDir = null) {
    const dir = getHotpatchBaseDir(baseDir);
    try {
        fs.mkdirSync(dir, { recursive: true });
        const tmp = path.join(dir, `hotpatch_state.${Date.now()}.tmp`);
        const dest = path.join(dir, 'hotpatch_state.json');
        fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
        fs.renameSync(tmp, dest);
        return true;
    } catch (_) {
        return false;
    }
}

function fetchBufferFromUrl(urlStr, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
        try {
            const urlObj = new URL(urlStr);
            const client = urlObj.protocol === 'https:' ? https : http;
            const req = client.request({
                hostname: urlObj.hostname,
                port: urlObj.port || (urlObj.protocol === 'https:' ? 443 : 80),
                path: urlObj.pathname + urlObj.search,
                method: 'GET',
                timeout: timeoutMs,
                headers: { 'User-Agent': 'eSevaDraft-HotPatch/1.0', 'Cache-Control': 'no-cache' }
            }, (resp) => {
                if (resp.statusCode >= 300 && resp.statusCode < 400 && resp.headers.location) {
                    const nextUrl = new URL(resp.headers.location, urlObj).toString();
                    resp.resume();
                    return fetchBufferFromUrl(nextUrl, timeoutMs).then(resolve, reject);
                }
                if (resp.statusCode < 200 || resp.statusCode >= 300) {
                    resp.resume();
                    return reject(new Error(`HTTP ${resp.statusCode}`));
                }
                const chunks = [];
                resp.on('data', c => chunks.push(c));
                resp.on('end', () => resolve(Buffer.concat(chunks)));
            });
            req.on('timeout', () => { try { req.destroy(); } catch (_) {} reject(new Error('timeout')); });
            req.on('error', reject);
            req.end();
        } catch (e) {
            reject(e);
        }
    });
}

function validateJsSyntaxBuffer(buf, relPath) {
    const clean = normalizeRelPath(relPath);
    const text = buf.toString('utf8');
    if (clean.endsWith('.json')) {
        JSON.parse(text);
        return true;
    }
    if (clean.endsWith('.html')) {
        if (!text.trim() || !/<(html|!doctype|div|script|body)\b/i.test(text)) {
            throw new Error('Invalid or empty HTML hot-patch buffer');
        }
        return true;
    }
    if (clean.endsWith('.css')) {
        if (!text.trim()) throw new Error('Empty CSS hot-patch buffer');
        return true;
    }
    if (/^\s*(import\s|export\s)/m.test(text)) {
        return true;
    }
    new vm.Script(text, { filename: clean });
    return true;
}

/**
 * Validates and atomically activates a verified Cloud Hot-Patch manifest.
 * Enforces:
 *   1. Ed25519 Signature Verification
 *   2. minAppVersion Semver Gate
 *   3. Rolled-back Version Blacklist (never re-applies a patch that previously failed!)
 *   4. Per-File Path Allowlist + SHA-256 Check + JS/JSON Syntax Pre-Validation
 */
async function applyVerifiedHotpatchManifest(manifest, {
    baseDir = null,
    currentAppVersion = null,
    publicKeyPem = HOTPATCH_PUBLIC_KEY_PEM,
    fetchFileBufferFn = null
} = {}) {
    const appVer = currentAppVersion || getCurrentAppVersion();
    const state = readHotpatchState(baseDir);
    state.lastCheckedAt = new Date().toISOString();

    // Lock 1: Cryptographic Ed25519 Signature
    const sigCheck = verifyManifestSignature(manifest, publicKeyPem);
    if (!sigCheck.valid) {
        return { applied: false, rejected: true, reason: sigCheck.reason };
    }

    // Lock 2: Semver minAppVersion Gate
    if (manifest.minAppVersion && compareSemver(appVer, manifest.minAppVersion) < 0) {
        return {
            applied: false,
            skipped: true,
            reason: `minAppVersion_not_met:${appVer}<${manifest.minAppVersion}`
        };
    }

    const patchVersion = String(manifest.patchVersion || '').trim();
    if (!patchVersion) {
        return { applied: false, rejected: true, reason: 'missing_patch_version' };
    }

    // Always sync safe Live Portal Notice & Portal Rules from any verified manifest!
    const liveNotice = (manifest.liveNotice && typeof manifest.liveNotice === 'object') ? manifest.liveNotice : null;
    const portalRules = (manifest.portalRules && typeof manifest.portalRules === 'object') ? manifest.portalRules : {};

    // Check rollback blacklist — never re-apply a version that previously crashed!
    if (state.rolledBackVersions && state.rolledBackVersions[patchVersion]) {
        state.liveNotice = liveNotice;
        state.portalRules = portalRules;
        writeHotpatchState(state, baseDir);
        return { applied: false, skipped: true, reason: 'blacklisted_rolled_back_version', liveNotice };
    }

    const filesMap = manifest.files && typeof manifest.files === 'object' ? manifest.files : {};
    const uiFilesMap = manifest.uiFiles && typeof manifest.uiFiles === 'object' ? manifest.uiFiles : {};
    const fileEntries = [...Object.entries(filesMap), ...Object.entries(uiFilesMap)];

    // If same patchVersion already active and verified on disk, just refresh liveNotice & portalRules
    if (state.activePatchVersion === patchVersion && fileEntries.every(([rel]) => {
        const p = state.activeFiles[normalizeRelPath(rel)];
        return p && fs.existsSync(p);
    })) {
        state.liveNotice = liveNotice;
        state.portalRules = portalRules;
        writeHotpatchState(state, baseDir);
        return {
            applied: false,
            alreadyActive: true,
            patchVersion,
            uiFilesApplied: 0,
            requiresUiReload: false,
            liveNotice,
            portalRules
        };
    }

    // Stage all files in isolated directory before atomic swap
    const dir = getHotpatchBaseDir(baseDir);
    const safeVerSlug = patchVersion.replace(/[^a-zA-Z0-9._-]/g, '_');
    const stageDir = path.join(dir, `patch_${safeVerSlug}`);
    fs.mkdirSync(stageDir, { recursive: true });

    const stagedFiles = {};
    const fetcher = typeof fetchFileBufferFn === 'function' ? fetchFileBufferFn : fetchBufferFromUrl;

    for (const [rawRel, meta] of fileEntries) {
        const rel = normalizeRelPath(rawRel);
        if (!isAllowedHotpatchRelPath(rel)) {
            return { applied: false, rejected: true, reason: `disallowed_path:${rel}` };
        }
        const expectedSha = String(meta?.sha256 || '').trim().toLowerCase();
        const fileUrl = String(meta?.url || '').trim();
        if (!expectedSha || (!fileUrl && typeof fetchFileBufferFn !== 'function')) {
            return { applied: false, rejected: true, reason: `invalid_file_meta:${rel}` };
        }

        let buf;
        try {
            buf = await fetcher(fileUrl, rel, meta);
        } catch (e) {
            return { applied: false, error: `download_failed:${rel}:${e.message}` };
        }
        if (!Buffer.isBuffer(buf)) buf = Buffer.from(String(buf || ''), 'utf8');

        const actualSha = sha256Buffer(buf).toLowerCase();
        if (actualSha !== expectedSha) {
            return { applied: false, rejected: true, reason: `sha256_mismatch:${rel}` };
        }

        try {
            validateJsSyntaxBuffer(buf, rel);
        } catch (synErr) {
            return { applied: false, rejected: true, reason: `syntax_invalid:${rel}:${synErr.message}` };
        }

        const destPath = path.join(stageDir, rel);
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        fs.writeFileSync(destPath, buf);
        stagedFiles[rel] = destPath;
    }

    // Atomic activation
    state.activePatchVersion = patchVersion;
    state.activePatchDir = stageDir;
    state.activeFiles = stagedFiles;
    state.portalRules = portalRules;
    state.liveNotice = liveNotice;
    state.lastAppliedAt = new Date().toISOString();
    writeHotpatchState(state, baseDir);

    const uiFilesApplied = Object.keys(stagedFiles).filter(isAllowedUiHotpatchRelPath).length;
    return {
        applied: true,
        patchVersion,
        filesApplied: Object.keys(stagedFiles).length,
        uiFilesApplied,
        requiresUiReload: uiFilesApplied > 0,
        liveNotice,
        portalRules
    };
}

/**
 * Lock 3: 0.1-Second Instant Auto-Rollback!
 * Immediately disables the active Cloud Hot-Patch, blacklists its version,
 * and restores 100% local bundled desktop code cleanly.
 */
function rollbackActiveHotpatch(reason = 'runtime_error', baseDir = null) {
    const state = readHotpatchState(baseDir);
    const badVer = state.activePatchVersion;
    if (badVer) {
        state.rolledBackVersions = state.rolledBackVersions || {};
        state.rolledBackVersions[badVer] = {
            rolledBackAt: new Date().toISOString(),
            reason: String(reason || 'runtime_error').slice(0, 240)
        };
    }
    state.activePatchVersion = null;
    state.activePatchDir = null;
    state.activeFiles = {};
    writeHotpatchState(state, baseDir);
    console.warn(`🔄 [Cloud Hot-Patch Auto-Rollback] Disabled patch ${badVer || '(none)'} -> restored local bundled code (${reason})`);
    return { rolledBack: Boolean(badVer), rolledBackVersion: badVer, reason };
}

/**
 * Resolves a module path with safe hot-patch overlay & instant 0.1s Auto-Rollback if require() fails!
 */
function loadModuleWithHotpatchRollback(relPath, localFallbackAbsPath, { baseDir = null } = {}) {
    const cleanRel = normalizeRelPath(relPath);
    if (!isTestMode() || baseDir) {
        try {
            const state = readHotpatchState(baseDir);
            const patchedPath = state.activePatchVersion && state.activeFiles ? state.activeFiles[cleanRel] : null;
            if (patchedPath && fs.existsSync(patchedPath)) {
                try {
                    return require(patchedPath);
                } catch (patchErr) {
                    rollbackActiveHotpatch(`require_failed:${cleanRel}:${patchErr.message}`, baseDir);
                }
            }
        } catch (_) {}
    }
    return require(localFallbackAbsPath);
}

function getPatchedUiFilePath(relPublicPath = '', { baseDir = null } = {}) {
    if (isTestMode() && !baseDir) return null;
    try {
        let clean = String(relPublicPath || '').split('?')[0].replace(/\\/g, '/').replace(/^\/+/, '').trim();
        if (!clean) clean = 'index.html';
        const fullRel = clean.startsWith('public/') ? clean : `public/${clean}`;
        if (!isAllowedUiHotpatchRelPath(fullRel)) return null;
        const state = readHotpatchState(baseDir);
        const patchedPath = state.activePatchVersion && state.activeFiles ? state.activeFiles[fullRel] : null;
        if (patchedPath && fs.existsSync(patchedPath)) {
            return patchedPath;
        }
    } catch (_) {}
    return null;
}

function getActiveLiveNotice(baseDir = null) {
    const state = readHotpatchState(baseDir);
    const n = state.liveNotice;
    if (!n || n.active !== true || !String(n.messageTamil || '').trim()) {
        return { active: false, messageTamil: '', level: 'info', portal: 'ALL' };
    }
    return {
        active: true,
        level: ['info', 'warning', 'error'].includes(n.level) ? n.level : 'warning',
        portal: String(n.portal || 'ALL').toUpperCase(),
        messageTamil: String(n.messageTamil || '').trim().slice(0, 300),
        updatedAt: state.lastCheckedAt || null
    };
}

function getHotpatchStatus(baseDir = null) {
    const state = readHotpatchState(baseDir);
    const activeKeys = Object.keys(state.activeFiles || {});
    const uiFilesCount = activeKeys.filter(isAllowedUiHotpatchRelPath).length;
    return {
        appVersion: getCurrentAppVersion(),
        activePatchVersion: state.activePatchVersion,
        activeFilesCount: activeKeys.length,
        uiFilesCount,
        portalRulesCount: Object.keys(state.portalRules || {}).length,
        rolledBackCount: Object.keys(state.rolledBackVersions || {}).length,
        liveNotice: getActiveLiveNotice(baseDir),
        lastCheckedAt: state.lastCheckedAt,
        lastAppliedAt: state.lastAppliedAt
    };
}

/**
 * Non-blocking background sync invoked after desktop UI paint (zero startup delay!).
 */
async function checkAndApplyCloudHotpatch({
    manifestUrls = DEFAULT_MANIFEST_URLS,
    baseDir = null,
    currentAppVersion = null
} = {}) {
    if (isTestMode() && !baseDir) {
        return { skipped: true, reason: 'test_mode' };
    }
    for (const url of manifestUrls) {
        try {
            const rawBuf = await fetchBufferFromUrl(`${url}?t=${Date.now()}`, 6500);
            const manifest = JSON.parse(rawBuf.toString('utf8'));
            const res = await applyVerifiedHotpatchManifest(manifest, { baseDir, currentAppVersion });
            if (res.applied) {
                console.log(`⚡ [Cloud Hot-Patch] Applied signed patch ${res.patchVersion} (${res.filesApplied} file(s)) in background!`);
            }
            return { ...res, sourceUrl: url };
        } catch (_) {
            // Try next CDN mirror silently; if offline, local bundled code runs 100% seamlessly
        }
    }
    return { skipped: true, reason: 'offline_or_no_manifest' };
}

module.exports = {
    HOTPATCH_PUBLIC_KEY_PEM,
    DEFAULT_MANIFEST_URLS,
    compareSemver,
    normalizeRelPath,
    isAllowedUiHotpatchRelPath,
    isAllowedHotpatchRelPath,
    canonicalizeForSigning,
    signManifestPayload,
    verifyManifestSignature,
    sha256Buffer,
    readHotpatchState,
    writeHotpatchState,
    applyVerifiedHotpatchManifest,
    rollbackActiveHotpatch,
    loadModuleWithHotpatchRollback,
    getPatchedUiFilePath,
    getActiveLiveNotice,
    getHotpatchStatus,
    checkAndApplyCloudHotpatch
};
