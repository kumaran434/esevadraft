/**
 * scripts/publish_hotpatch.js
 *
 * 1-Command Signed Cloud Hot-Patch & Live Portal Notice Publisher
 * Usage examples:
 *   node scripts/publish_hotpatch.js --files src/portal/tnpds/helpers/tnpds_post_submit_receipt.js --notes "TNPDS receipt icon fix"
 *   node scripts/publish_hotpatch.js --notice "இன்று TNPDS சர்வர் பராமரிப்பில் உள்ளது" --level warning --portal TNPDS
 *   node scripts/publish_hotpatch.js --clear-notice
 *   node scripts/publish_hotpatch.js --deploy   (also deploys public/cloud_hotpatch via Firebase Hosting in ~15s!)
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const {
    HOTPATCH_PUBLIC_KEY_PEM,
    normalizeRelPath,
    isAllowedUiHotpatchRelPath,
    isAllowedHotpatchRelPath,
    signManifestPayload,
    verifyManifestSignature,
    sha256Buffer
} = require('../src/services/cloud_hotpatch_service');

const rootDir = path.resolve(__dirname, '..');
const pkg = require(path.join(rootDir, 'package.json'));
const privKeyPath = path.join(rootDir, 'data', 'secrets', 'hotpatch_private_key.pem');
const outDir = path.join(rootDir, 'public', 'cloud_hotpatch');
const manifestOutPath = path.join(outDir, 'manifest.json');
const cdnBase = 'https://gen-lang-client-0792225149.web.app/cloud_hotpatch';

function parseArgs(argv) {
    const opts = { files: [], notes: '', notice: null, clearNotice: false, level: 'warning', portal: 'ALL', deploy: false, patchVersion: '', minAppVersion: '' };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--files' && argv[i + 1]) {
            opts.files.push(...argv[++i].split(',').map(s => s.trim()).filter(Boolean));
        } else if (a === '--notes' && argv[i + 1]) {
            opts.notes = argv[++i];
        } else if (a === '--notice' && argv[i + 1]) {
            opts.notice = argv[++i];
        } else if (a === '--clear-notice') {
            opts.clearNotice = true;
        } else if (a === '--level' && argv[i + 1]) {
            opts.level = argv[++i];
        } else if (a === '--portal' && argv[i + 1]) {
            opts.portal = argv[++i];
        } else if (a === '--version' && argv[i + 1]) {
            opts.patchVersion = argv[++i];
        } else if (a === '--min-app-version' && argv[i + 1]) {
            opts.minAppVersion = argv[++i];
        } else if (a === '--deploy') {
            opts.deploy = true;
        }
    }
    return opts;
}

function main() {
    if (!fs.existsSync(privKeyPath)) {
        console.error(`❌ Private signing key missing at ${privKeyPath}`);
        process.exit(1);
    }
    const privateKeyPem = fs.readFileSync(privKeyPath, 'utf8');
    const opts = parseArgs(process.argv.slice(2));
    fs.mkdirSync(outDir, { recursive: true });

    let existingManifest = {};
    if (fs.existsSync(manifestOutPath)) {
        try { existingManifest = JSON.parse(fs.readFileSync(manifestOutPath, 'utf8')); } catch (_) {}
    }

    const patchVersion = opts.patchVersion || `${pkg.version}-p${Date.now().toString().slice(-5)}`;
    const minAppVersion = opts.minAppVersion || pkg.version;
    const filesObj = {};
    const uiFilesObj = {};

    for (const rawRel of opts.files) {
        const rel = normalizeRelPath(rawRel);
        if (!isAllowedHotpatchRelPath(rel)) {
            console.error(`❌ Disallowed hot-patch path (security allowlist): ${rel}`);
            process.exit(1);
        }
        const srcAbs = path.join(rootDir, rel);
        if (!fs.existsSync(srcAbs)) {
            console.error(`❌ Source file not found: ${srcAbs}`);
            process.exit(1);
        }
        const buf = fs.readFileSync(srcAbs);
        const sha = sha256Buffer(buf);
        const outRel = path.posix.join('files', patchVersion, rel);
        const outAbs = path.join(outDir, 'files', patchVersion, rel);
        fs.mkdirSync(path.dirname(outAbs), { recursive: true });
        fs.writeFileSync(outAbs, buf);
        const entry = {
            sha256: sha,
            sizeBytes: buf.length,
            url: `${cdnBase}/${outRel}`
        };
        if (isAllowedUiHotpatchRelPath(rel)) {
            uiFilesObj[rel] = entry;
        } else {
            filesObj[rel] = entry;
        }
    }

    let liveNotice = existingManifest.liveNotice || { active: false, level: 'info', portal: 'ALL', messageTamil: '' };
    if (opts.clearNotice) {
        liveNotice = { active: false, level: 'info', portal: 'ALL', messageTamil: '' };
    } else if (opts.notice !== null) {
        liveNotice = {
            active: Boolean(opts.notice.trim()),
            level: opts.level || 'warning',
            portal: String(opts.portal || 'ALL').toUpperCase(),
            messageTamil: opts.notice.trim()
        };
    }

    const manifestPayload = {
        schemaVersion: 1,
        patchVersion,
        minAppVersion,
        publishedAt: new Date().toISOString(),
        releaseNotesTamil: opts.notes || 'பாதுகாப்பான Cloud Hot-Patch & விதிகள் புதுப்பிப்பு',
        liveNotice,
        portalRules: existingManifest.portalRules || {},
        files: filesObj,
        uiFiles: uiFilesObj
    };

    manifestPayload.signature = signManifestPayload(manifestPayload, privateKeyPem);
    const verifyRes = verifyManifestSignature(manifestPayload, HOTPATCH_PUBLIC_KEY_PEM);
    if (!verifyRes.valid) {
        console.error(`❌ Self-verification failed: ${verifyRes.reason}`);
        process.exit(1);
    }

    fs.writeFileSync(manifestOutPath, JSON.stringify(manifestPayload, null, 2), 'utf8');
    console.log(`✅ Signed Cloud Hot-Patch manifest written: ${manifestOutPath}`);
    console.log(`   Patch Version : ${patchVersion} (minAppVersion=${minAppVersion})`);
    console.log(`   Portal Files  : ${Object.keys(filesObj).length}`);
    console.log(`   UI Files      : ${Object.keys(uiFilesObj).length}`);
    console.log(`   Live Notice   : ${liveNotice.active ? liveNotice.messageTamil : '(inactive)'}`);
    console.log(`   Ed25519 Check : PASSED 🔒`);

    if (opts.deploy) {
        console.log('🚀 Deploying Signed Cloud Hot-Patch to Firebase Hosting CDN...');
        execFileSync(process.platform === 'win32' ? 'firebase.cmd' : 'firebase', ['deploy', '--only', 'hosting', '--non-interactive'], {
            cwd: rootDir,
            stdio: 'inherit'
        });
        console.log('🎉 Cloud Hot-Patch is LIVE across all operator PCs!');
    }
}

main();
