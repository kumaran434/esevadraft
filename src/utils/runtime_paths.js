// =========================================================================
// src/utils/runtime_paths.js
//
// Universal Writable Runtime Path Resolver for eSevaDraft
// Ensures Microsoft Store (MSIX C:\Program Files\WindowsApps\... read-only)
// and Desktop App builds always resolve uploads, compressed files, data, and
// telemetry to writable AppData\Roaming\esevadraft-desktop without EPERM!
// =========================================================================
const fs = require('fs');
const path = require('path');
const os = require('os');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

function isReadOnlyInstallDir(dir = REPO_ROOT) {
    if (process.windowsStore) return true;
    const norm = String(dir || '').replace(/\\/g, '/').toLowerCase();
    return norm.includes('/program files/windowsapps/') ||
        norm.includes('/program files/') ||
        norm.includes('/program files (x86)/');
}

function getWritableUserDataRoot() {
    if (process.env.ESEVA_USER_DATA_DIR) {
        return path.resolve(process.env.ESEVA_USER_DATA_DIR);
    }
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    return path.join(appData, 'esevadraft-desktop');
}

function ensureWritableDir(...segments) {
    const cleanSegments = segments.filter(Boolean).map(s => String(s));
    const preferUserData = isReadOnlyInstallDir(REPO_ROOT) || process.env.DESKTOP_RUNTIME === '1';

    const candidates = preferUserData
        ? [
            path.join(getWritableUserDataRoot(), ...cleanSegments),
            path.join(os.tmpdir(), 'esevadraft', ...cleanSegments)
        ]
        : [
            path.join(REPO_ROOT, ...cleanSegments),
            path.join(getWritableUserDataRoot(), ...cleanSegments),
            path.join(os.tmpdir(), 'esevadraft', ...cleanSegments)
        ];

    for (const dir of candidates) {
        if (isReadOnlyInstallDir(dir)) continue;
        try {
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            return dir;
        } catch (_) {}
    }

    const fallback = path.join(os.tmpdir(), 'esevadraft', ...cleanSegments);
    try { if (!fs.existsSync(fallback)) fs.mkdirSync(fallback, { recursive: true }); } catch (_) {}
    return fallback;
}

function getWritableUploadDir() {
    const preferUserData = isReadOnlyInstallDir(REPO_ROOT) || process.env.DESKTOP_RUNTIME === '1';
    return preferUserData ? ensureWritableDir('data', 'uploads') : ensureWritableDir('uploads');
}

function getWritableCompressedDir() {
    return ensureWritableDir('compressed');
}

function getWritableDataDir(...subSegments) {
    return ensureWritableDir('data', ...subSegments);
}

function getWritableTelemetryDir() {
    return ensureWritableDir('data', 'telemetry');
}

module.exports = {
    REPO_ROOT,
    isReadOnlyInstallDir,
    getWritableUserDataRoot,
    ensureWritableDir,
    getWritableUploadDir,
    getWritableCompressedDir,
    getWritableDataDir,
    getWritableTelemetryDir
};
