/**
 * eSevaDraft TNPDS Document Resolver (CASE-42)
 * Priority: base64Docs → local file → multi-candidate fallback → null.
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
let produceDualSidedDocument = null;
for (const candidate of [
    '../../../../photo_studio',
    path.join(__dirname, '..', '..', '..', '..', 'photo_studio.js'),
    process.resourcesPath ? path.join(process.resourcesPath, 'photo_studio.js') : ''
].filter(Boolean)) {
    try {
        const ps = require(candidate);
        if (ps && ps.produceDualSidedDocument) {
            produceDualSidedDocument = ps.produceDualSidedDocument;
            break;
        }
    } catch (_) {}
}

function cleanFileName(rawName, fallbackBase = 'Doc', defaultExt = '.jpg') {
    const extRaw = path.extname(String(rawName || '')).toLowerCase().replace(/[^a-z0-9.]/g, '');
    const ext = /^\.[a-z0-9]{2,5}$/.test(extRaw) ? extRaw : defaultExt;
    const stem = path.basename(String(rawName || ''), path.extname(String(rawName || ''))).replace(/[^a-zA-Z0-9]/g, '').slice(0, 24) || fallbackBase.replace(/[^a-zA-Z0-9]/g, '') || 'Doc';
    return `${stem}${ext}`;
}

async function resolveDocFromOptions(candidateFilePath, options, citizenProfile, docCategory, memberIndex = -1) {
    options = options || {};
    citizenProfile = citizenProfile || {};
    docCategory = docCategory || 'memberAadhaar';
    const subData = options.subServiceData || citizenProfile.subServiceData || options.draftData?.subServiceData || {};

    // Priority 0a: Dual-Sided Aadhaar Front + Back Auto-Merge
    if (docCategory === 'memberAadhaar' || docCategory === 'headAadhaar' || docCategory === 'aadhaar') {
        const isMem = (docCategory === 'memberAadhaar');
        const memSlotFront = isMem && memberIndex >= 0 ? (citizenProfile.documents?.[`memberAadhaarFront_${memberIndex + 1}`] || options.draftData?.documents?.[`memberAadhaarFront_${memberIndex + 1}`]) : null;
        const memSlotBack = isMem && memberIndex >= 0 ? (citizenProfile.documents?.[`memberAadhaarBack_${memberIndex + 1}`] || options.draftData?.documents?.[`memberAadhaarBack_${memberIndex + 1}`]) : null;
        const fPath = isMem
            ? (memSlotFront || (memberIndex >= 0 ? candidateFilePath : (citizenProfile.documents?.memberAadhaarFront || options.draftData?.documents?.memberAadhaarFront || subData.docPath || candidateFilePath)))
            : (citizenProfile.documents?.headAadhaarFront || options.draftData?.documents?.headAadhaarFront || subData.docPath || candidateFilePath);
        const bPath = isMem
            ? (memSlotBack || (memberIndex >= 0 ? null : (citizenProfile.documents?.memberAadhaarBack || options.draftData?.documents?.memberAadhaarBack || subData.backPath)))
            : (citizenProfile.documents?.headAadhaarBack || options.draftData?.documents?.headAadhaarBack || subData.backPath);

        if (fPath && bPath && typeof fPath === 'string' && typeof bPath === 'string' && fPath !== bPath && fs.existsSync(fPath) && fs.existsSync(bPath) && typeof produceDualSidedDocument === 'function') {
            try {
                const merged = await produceDualSidedDocument(fPath, bPath, undefined, { service: options?.subService || citizenProfile?.subService || 'TNPDS_NEW_CARD', portal: 'TNPDS' });
                if (merged && fs.existsSync(merged)) {
                    return merged;
                }
            } catch (mErr) {
                console.warn('[resolveDocFromOptions] Dual-side file merge error:', mErr.message);
            }
        }
    }

    // Priority 0b: Check candidate file path properties (Strict isolation when memberIndex >= 0 — NEVER fall back to members[0]/headAadhaar!)
    const isIndexedAdditionalMember = (docCategory === 'memberAadhaar' && memberIndex >= 0);
    const candidatePaths = isIndexedAdditionalMember
        ? [
            candidateFilePath,
            citizenProfile.members?.[memberIndex + 1]?.docPath,
            citizenProfile.members?.[memberIndex + 1]?.birthCertificatePath,
            citizenProfile.documents?.[`memberDoc_${memberIndex + 1}`],
            citizenProfile.documents?.[`memberAadhaar${memberIndex}`],
            options.draftData?.citizenProfile?.members?.[memberIndex + 1]?.docPath,
            options.draftData?.documents?.[`memberDoc_${memberIndex + 1}`],
            options.draftData?.documents?.[`memberAadhaar${memberIndex}`]
        ].filter(Boolean)
        : [
            candidateFilePath,
            subData.docPath,
            subData.memberAadhaarPath,
            subData.aadhaarPath,
            subData.filePath,
            subData.surrenderDocPath,
            citizenProfile.tempMember?.docPath,
            citizenProfile.tempMember?.filePath,
            citizenProfile.docPath,
            citizenProfile.members?.[0]?.docPath,
            citizenProfile.documents?.memberAadhaar,
            citizenProfile.documents?.birthCertificate,
            options.draftData?.documents?.memberAadhaar,
            options.draftData?.documents?.birthCertificate,
            options.draftData?.documents?.headAadhaar,
            options.draftData?.citizenProfile?.members?.[0]?.docPath,
            options.draftData?.subServiceData?.docPath
        ].filter(Boolean);

    for (const cp of candidatePaths) {
        if (typeof cp === 'string' && fs.existsSync(cp)) {
            return cp;
        }
    }

    const cacheDir = path.join(os.tmpdir(), 'esevadraft_cache');
    try { if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true }); } catch (_) {}

    const b64Sources = [
        options.draftData && options.draftData.base64Docs,
        citizenProfile.base64Docs,
        options.base64Docs,
        options.draftData?.citizenProfile?.base64Docs
    ].filter(Boolean);

    // Priority 1a: Dual-Sided Aadhaar Front + Back from base64
    if (docCategory === 'memberAadhaar' || docCategory === 'headAadhaar' || docCategory === 'aadhaar') {
        for (const b64Map of b64Sources) {
            const isMem = (docCategory === 'memberAadhaar');
            const frontB64 = isMem ? (b64Map.memberAadhaarFrontBase64 || b64Map.memberAadhaarBase64) : (b64Map.headAadhaarFrontBase64 || b64Map.headAadhaarBase64);
            const backB64 = isMem ? b64Map.memberAadhaarBackBase64 : b64Map.headAadhaarBackBase64;

            if (frontB64 && backB64 && typeof frontB64 === 'string' && typeof backB64 === 'string' && typeof produceDualSidedDocument === 'function') {
                try {
                    const fCache = path.join(cacheDir, cleanFileName(`${docCategory}Front.jpg`, 'DocFront', '.jpg'));
                    const bCache = path.join(cacheDir, cleanFileName(`${docCategory}Back.jpg`, 'DocBack', '.jpg'));
                    const fRaw = frontB64.includes('base64,') ? frontB64.split('base64,')[1] : frontB64;
                    const bRaw = backB64.includes('base64,') ? backB64.split('base64,')[1] : backB64;
                    fs.writeFileSync(fCache, Buffer.from(fRaw, 'base64'));
                    fs.writeFileSync(bCache, Buffer.from(bRaw, 'base64'));
                    const merged = await produceDualSidedDocument(fCache, bCache, undefined, { service: options?.subService || citizenProfile?.subService || 'TNPDS_NEW_CARD', portal: 'TNPDS' });
                    if (merged && fs.existsSync(merged)) {
                        return merged;
                    }
                } catch (mbErr) {
                    console.warn('[resolveDocFromOptions] Dual-side base64 merge error:', mbErr.message);
                }
            }
        }
    }

    // Priority 1b: Resolve from single base64Docs
    for (const b64Map of b64Sources) {
        const catKey = docCategory === 'memberAadhaar' ? 'memberAadhaar' :
                       docCategory === 'residenceProof' ? 'residenceProof' :
                       docCategory === 'aadhaar'        ? 'headAadhaar' : docCategory;
        const b64Data = b64Map[catKey + 'Base64'] || b64Map[catKey] || b64Map[docCategory + 'Base64'] || b64Map[catKey + 'FrontBase64'];
        if (b64Data && typeof b64Data === 'string' && b64Data.length > 50) {
            try {
                const rawData = b64Data.includes('base64,') ? b64Data.split('base64,')[1] : b64Data;
                const isPdfB64 = rawData.trim().startsWith('JVBERi');
                const defaultExt = isPdfB64 ? '.pdf' : '.jpg';
                const docFileName = cleanFileName(b64Map[catKey + 'Name'] || b64Map[docCategory + 'Name'] || (catKey + defaultExt), catKey, defaultExt);
                const targetFile = path.join(cacheDir, docFileName);
                fs.writeFileSync(targetFile, Buffer.from(rawData, 'base64'));
                return targetFile;
            } catch (_) {}
        }
        if (docCategory === 'memberAadhaar' && Array.isArray(b64Map.memberAadhaarsBase64) && b64Map.memberAadhaarsBase64.length > 0) {
            const pickIdx = (memberIndex >= 0) ? memberIndex : 0;
            const targetSlotNum = pickIdx + 1;
            const matched = b64Map.memberAadhaarsBase64.find(m => m && typeof m === 'object' && Number(m.memberIdx) === targetSlotNum)
                || (pickIdx < b64Map.memberAadhaarsBase64.length ? b64Map.memberAadhaarsBase64[pickIdx] : null);
            if (matched) {
                const rawMemB64 = typeof matched === 'object' ? (matched.base64 || matched.data || '') : matched;
                if (rawMemB64 && rawMemB64.length > 50) {
                    try {
                        const cleanB64 = rawMemB64.includes('base64,') ? rawMemB64.split('base64,')[1] : rawMemB64;
                        const isPdfB64 = cleanB64.trim().startsWith('JVBERi');
                        const baseMName = (typeof matched === 'object' && matched.name) ? matched.name : (isPdfB64 ? 'MemberAadhaar.pdf' : 'MemberAadhaar.jpg');
                        const mName = cleanFileName(`Mem${targetSlotNum}${path.basename(baseMName)}`, `Mem${targetSlotNum}Aadhaar`, isPdfB64 ? '.pdf' : '.jpg');
                        const targetFile = path.join(cacheDir, mName);
                        fs.writeFileSync(targetFile, Buffer.from(cleanB64, 'base64'));
                        return targetFile;
                    } catch (_) {}
                }
            }
        }
    }

    // Priority 2: Multi-candidate search across local directories
    for (const cp of candidatePaths) {
        if (typeof cp !== 'string') continue;
        const base = path.basename(cp);
        const stripped = cp.replace(/\\/g, '/').replace(/^\/app\//, '');
        const candidates = [
            path.join(process.cwd(), stripped),
            path.join(__dirname, stripped),
            path.join(process.resourcesPath || '', 'uploads', base),
            path.join(process.cwd(), 'uploads', base),
            path.join(process.cwd(), 'compressed', base),
            path.join('d:/downloads/ai assitant 2/uploads', base),
            path.join('d:/downloads/ai assitant 2/compressed', base)
        ];
        for (const c of candidates) {
            if (c && fs.existsSync(c)) {
                return c;
            }
        }
    }

    // Priority 3: Remote Server Download via HTTP
    const serverUrl = options.serverUrl || process.env.ESEVA_DEV_URL || 'https://esevadraft.in';
    const cleanMob = (citizenProfile.mobileNumber || options.mobileNumber || options.draftData?.mobileNumber || '').trim();
    if (serverUrl && cleanMob) {
        try {
            const https = serverUrl.startsWith('https') ? require('https') : require('http');
            const fetchUrls = [
                `${serverUrl}/api/drafts/${cleanMob}/doc/${docCategory}`,
                `${serverUrl}/api/drafts/${cleanMob}/doc/memberAadhaar`
            ];
            for (const fUrl of fetchUrls) {
                const targetFile = path.join(cacheDir, cleanFileName(`${cleanMob}${docCategory}.jpg`, 'CitizenDoc', '.jpg'));
                const downloaded = await new Promise((resolve) => {
                    const req = https.get(fUrl, { timeout: 3500 }, (res) => {
                        if (res.statusCode === 200) {
                            const chunks = [];
                            res.on('data', chunk => chunks.push(chunk));
                            res.on('end', () => {
                                const buf = Buffer.concat(chunks);
                                if (buf.length > 200) {
                                    fs.writeFileSync(targetFile, buf);
                                    resolve(targetFile);
                                } else resolve(null);
                            });
                        } else resolve(null);
                    });
                    req.on('error', () => resolve(null));
                    req.on('timeout', () => { req.destroy(); resolve(null); });
                });
                if (downloaded && fs.existsSync(downloaded)) {
                    return downloaded;
                }
            }
        } catch (_) {}
    }

    // Priority 4 & 5: Sample Aadhaar fallbacks STRICTLY ONLY for Mock Sandbox / Dry-Run (NEVER on live govt portals!)
    const isDryRunActive = Boolean(options.isDryRun || options.draftData?.isDryRun || options.isMockSandbox);
    if (isDryRunActive) {
        const sampleFiles = [
            'test_sample_doc.jpg'
        ];
        for (const sf of sampleFiles) {
            const cands = [
                path.join(process.resourcesPath || '', 'uploads', sf),
                path.join(process.cwd(), 'uploads', sf),
                path.join('d:/downloads/ai assitant 2/uploads', sf)
            ];
            for (const c of cands) {
                if (fs.existsSync(c)) {
                    return c;
                }
            }
        }
        const dummyPath = path.join(cacheDir, 'DemoSampleAadhaar.jpg');
        try {
            const minimalJpgBase64 = '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
            fs.writeFileSync(dummyPath, Buffer.from(minimalJpgBase64, 'base64'));
            return dummyPath;
        } catch (_) {}
    }

    return null;
}

module.exports = { resolveDocFromOptions };
