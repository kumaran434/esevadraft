const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const os = require('os');
const multer = require('multer');
const { processUploadedDocument } = require('../services/document_upload_processor');
const { generateDraftApplicationPdf } = require('../services/tnega_receipt_generator');

const uploadDir = path.join(__dirname, '..', '..', 'uploads');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const uploadStorage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
        const rawExt = path.extname(file.originalname || '').toLowerCase().replace(/[^a-z0-9.]/g, '');
        const safeExt = /^\.[a-z0-9]{2,5}$/.test(rawExt) ? rawExt : '.jpeg';
        const safeStem = path.basename(file.originalname || 'Upload', path.extname(file.originalname || '')).replace(/[^a-zA-Z0-9]/g, '').slice(0, 24) || 'Upload';
        cb(null, `${safeStem}${Date.now()}${safeExt}`);
    }
});
const upload = multer({
    storage: uploadStorage,
    limits: { fileSize: 15 * 1024 * 1024 }
});

const { 
    listAllDrafts, 
    getCitizenDraft, 
    saveCitizenDraft, 
    trashCitizenDraft, 
    restoreCitizenDraft, 
    deleteCitizenDraft 
} = require('../../firestore_db');

const { saveCitizenProfile } = require('../../database');
const storageService = require('../services/storage_service');
const { 
    sessions, 
    getOrCreateSession, 
    getActiveMobile, 
    setActiveMobile, 
    setSessionState, 
    persistSessions 
} = storageService;

const { 
    resolveDraftDocument, 
    extractDraftDocumentsList,
    removeDraftDocument
} = require('../services/draft_document_resolver');

function normalizeOperatorUid(uid) {
    if (!uid) return null;
    return String(uid).trim();
}

// 1. GET /api/drafts
router.get('/api/drafts', async (req, res) => {
    const opUid = req.query.operatorUid || req.headers['x-operator-uid'] || null;
    try {
        const drafts = await listAllDrafts(opUid);
        res.json({ success: true, drafts });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// 1.5. GET /api/drafts/verified-documents
router.get('/api/drafts/verified-documents', async (req, res) => {
    const rawKey = req.query.mobile || req.query.mobileNumber || req.headers['x-session-mobile'] || (typeof getActiveMobile === 'function' ? getActiveMobile() : '') || '';
    const cleanMob = String(rawKey).trim();
    if (!cleanMob) return res.status(400).json({ error: 'Missing mobile' });
    const opUid = req.query.operatorUid || req.headers['x-operator-uid'] || null;

    try {
        const { isSpecificDraftId, extractMobileFromDraftKey } = require('../services/db/firestore_client');
        const digitsOnly = extractMobileFromDraftKey(cleanMob);
        let draft = (cleanMob !== 'active_session') ? await getCitizenDraft(cleanMob, opUid) : null;
        if (!draft && !isSpecificDraftId(cleanMob) && digitsOnly && digitsOnly !== cleanMob) {
            draft = await getCitizenDraft(digitsOnly, opUid);
        }
        const activeMob = typeof getActiveMobile === 'function' ? getActiveMobile() : null;
        if (!draft && !isSpecificDraftId(cleanMob) && activeMob && activeMob !== cleanMob) {
            draft = await getCitizenDraft(activeMob, opUid);
        }
        const sess = (cleanMob && cleanMob !== 'active_session' && sessions && sessions.has(cleanMob))
            ? sessions.get(cleanMob)
            : ((!isSpecificDraftId(cleanMob) && digitsOnly && sessions && sessions.has(digitsOnly)) ? sessions.get(digitsOnly) : ((!isSpecificDraftId(cleanMob) && ((sessions && sessions.get(activeMob)) || (storageService.getSessionState && storageService.getSessionState()))) || null));

        if ((!draft || draft.isDeleted || draft.status === 'TRASHED') && !sess) {
            return res.json({ success: true, mobileNumber: cleanMob, count: 0, documents: [] });
        }
        const filterSubService = req.query.subService || req.query.service || null;
        const isLiveSidebarOnly = req.query.liveOnly === '1' || req.query.liveOnly === 'true';
        const effectiveDraft = (isLiveSidebarOnly && (!sess || sess._isPureFreshSession !== false)) ? null : draft;
        const docs = extractDraftDocumentsList(sess, effectiveDraft, cleanMob, filterSubService);
        res.json({ success: true, mobileNumber: cleanMob, count: docs.length, documents: docs });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// 2. GET /api/drafts/:mobileNumber
router.get('/api/drafts/:mobileNumber', async (req, res) => {
    const rawKey = req.params.mobileNumber || '';
    const cleanMob = String(rawKey).trim();
    if (!cleanMob) return res.status(400).json({ error: 'மொபைல் எண் தேவை.' });
    const opUid = req.query.operatorUid || req.headers['x-operator-uid'] || null;
    try {
        const draft = await getCitizenDraft(cleanMob, opUid);
        if (draft) {
            // Overlay live active in-memory session state if active so subService, intakeState & Edit Modal edits are 100% in sync
            try {
                const storageService = require('../services/storage_service');
                const sess = (typeof storageService.resolveSessionForRequest === 'function'
                    ? storageService.resolveSessionForRequest({ draftId: cleanMob, mobile: draft.mobileNumber || cleanMob, operatorUid: opUid })
                    : null) || storageService.sessions?.get(cleanMob) || (storageService.getOrCreateSession ? storageService.getOrCreateSession(cleanMob) : null);
                if (sess && (!sess.draftId || sess.draftId === cleanMob)) {
                    const sessEditTs = String(sess.citizenProfile?._editedInModalAt || '');
                    const draftEditTs = String(draft.citizenProfile?._editedInModalAt || '');
                    const isSessAuthoritative = Boolean(!draftEditTs || (sessEditTs && sessEditTs >= draftEditTs));
                    if (sess.subService && isSessAuthoritative) draft.subService = sess.subService;
                    draft.intakeState = sess.intakeState || draft.intakeState;
                    if (isSessAuthoritative && sess.subServiceData) {
                        draft.subServiceData = sess.subServiceData;
                    }
                    if (sess.citizenProfile) {
                        if (sessEditTs && sessEditTs >= draftEditTs) {
                            draft.citizenProfile = Object.assign({}, draft.citizenProfile || {}, sess.citizenProfile);
                        } else if (draft.citizenProfile) {
                            if (isSessAuthoritative && sess.subService) draft.citizenProfile.subService = sess.subService;
                            if (isSessAuthoritative && sess.subServiceData) draft.citizenProfile.subServiceData = sess.subServiceData;
                            if (!draft.citizenProfile.caste && sess.citizenProfile.caste) draft.citizenProfile.caste = sess.citizenProfile.caste;
                            if (!draft.citizenProfile.community && sess.citizenProfile.community) draft.citizenProfile.community = sess.citizenProfile.community;
                            if (!draft.citizenProfile.religion && sess.citizenProfile.religion) draft.citizenProfile.religion = sess.citizenProfile.religion;
                            if (!draft.citizenProfile.fatherCaste && sess.citizenProfile.fatherCaste) draft.citizenProfile.fatherCaste = sess.citizenProfile.fatherCaste;
                            if (!draft.citizenProfile.motherCaste && sess.citizenProfile.motherCaste) draft.citizenProfile.motherCaste = sess.citizenProfile.motherCaste;
                        }
                    }
                }
            } catch (_) {}

            draft.base64Docs = draft.base64Docs || {};
            const extraMembers = Array.isArray(draft.citizenProfile?.members) ? draft.citizenProfile.members.slice(1) : [];
            if (extraMembers.length > 0) {
                const existingB64List = Array.isArray(draft.base64Docs.memberAadhaarsBase64) ? draft.base64Docs.memberAadhaarsBase64 : [];
                const rebuiltMemDocs = [];
                for (let ei = 0; ei < extraMembers.length; ei++) {
                    const em = extraMembers[ei];
                    const emPath = em?.docPath || (em?.docType === 'BIRTH_CERTIFICATE' ? em?.birthCertificatePath : '') || draft.documents?.[`memberDoc_${ei + 1}`] || draft.documents?.[`memberAadhaar${ei}`] || '';
                    let pushed = false;
                    if (emPath) {
                        const resolvedEm = fs.existsSync(emPath) ? emPath : path.join(__dirname, '..', '..', 'uploads', path.basename(emPath));
                        if (fs.existsSync(resolvedEm)) {
                            try {
                                const b64 = fs.readFileSync(resolvedEm).toString('base64');
                                rebuiltMemDocs.push({ name: path.basename(resolvedEm), docType: em?.docType || 'AADHAAR_CARD', memberIdx: ei + 1, base64: b64 });
                                pushed = true;
                            } catch (_) {}
                        }
                    }
                    if (!pushed && existingB64List[ei]) {
                        rebuiltMemDocs.push(existingB64List[ei]);
                    }
                }
                if (rebuiltMemDocs.length > 0) {
                    draft.base64Docs.memberAadhaarsBase64 = rebuiltMemDocs;
                    draft.base64Docs.memberAadhaarBase64 = rebuiltMemDocs[0].base64;
                    draft.base64Docs.memberAadhaarName = rebuiltMemDocs[0].name;
                }
            } else {
                // Single-member subservices (ADD_MEMBER) ONLY — NEVER fall back to members[0] (Head)!
                const memDocPath = draft.documents?.memberAadhaar || draft.citizenProfile?.subServiceData?.docPath || draft.citizenProfile?.tempMember?.docPath;
                if (memDocPath && (!draft.base64Docs.memberAadhaarBase64 || !draft.base64Docs.memberAadhaarsBase64 || draft.base64Docs.memberAadhaarsBase64.length === 0)) {
                    let resolvedP = fs.existsSync(memDocPath) ? memDocPath : path.join(__dirname, '..', '..', 'uploads', path.basename(memDocPath));
                    if (fs.existsSync(resolvedP)) {
                        try {
                            const b64 = fs.readFileSync(resolvedP).toString('base64');
                            draft.base64Docs.memberAadhaarBase64 = b64;
                            draft.base64Docs.memberAadhaarName = path.basename(resolvedP);
                            draft.base64Docs.memberAadhaarsBase64 = [{ name: path.basename(resolvedP), base64: b64 }];
                        } catch (e) {}
                    }
                }
            }
            const draftOp = normalizeOperatorUid(draft.operatorUid);
            const reqOp = normalizeOperatorUid(opUid);
            if (reqOp && (!draftOp || draftOp !== reqOp)) {
                return res.status(403).json({ success: false, error: 'இந்த வாடிக்கையாளர் வரைவை அணுக உங்களுக்கு அனுமதி இல்லை.' });
            }
            const isTrashed = !!(draft.isDeleted || draft.status === 'TRASHED');
            if (isTrashed && req.query.includeTrashed !== 'true') {
                return res.status(404).json({ success: false, error: 'வரைவு குப்பைத்தொட்டியில் உள்ளது.' });
            }
            try {
                const { normalizeSubServiceBilingualNames } = require('../utils/bilingual_helper');
                if (draft.subServiceData) normalizeSubServiceBilingualNames(draft.subServiceData);
                if (draft.citizenProfile?.subServiceData) normalizeSubServiceBilingualNames(draft.citizenProfile.subServiceData);
            } catch (_) {}
            return res.json({ success: true, draft, isTrashed });
        }
        return res.status(404).json({ success: false, error: 'வரைவு கிடைக்கவில்லை.' });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

// 3. GET /api/drafts/:mobileNumber/doc/:docType
router.get('/api/drafts/:mobileNumber/doc/:docType', async (req, res) => {
    const rawKey = req.params.mobileNumber || '';
    const cleanMob = String(rawKey).trim();
    const docType = req.params.docType || '';
    if (!cleanMob || !docType) return res.status(400).send('Missing parameters.');

    try {
        await resolveDraftDocument(cleanMob, docType, req, res);
    } catch (e) {
        return res.status(500).send(e.message);
    }
});

// 3.5. GET /api/drafts/:mobileNumber/application-pdf — Smart Download: Saved Final Receipt/Certificate First, Else Tamil Summary PDF
router.get('/api/drafts/:mobileNumber/application-pdf', async (req, res) => {
    const rawKey = String(req.params.mobileNumber || '').trim();
    const { isSpecificDraftId, extractMobileFromDraftKey } = require('../services/db/firestore_client');
    const { extractServiceLabel } = require('../services/app_store');
    const lookupKey = isSpecificDraftId(rawKey) ? rawKey : extractMobileFromDraftKey(rawKey);
    const cleanMob = extractMobileFromDraftKey(rawKey);
    if (!lookupKey) return res.status(400).send('Mobile number required');

    const opUid = req.query.operatorUid || req.headers['x-operator-uid'] || null;
    const forceSummary = req.query.summary === '1' || req.query.summary === 'true';
    try {
        let draft = await getCitizenDraft(lookupKey, opUid).catch(() => null);
        const { getCitizenProfile } = require('../../database');
        let prof = (draft && draft.citizenProfile) || (getCitizenProfile ? getCitizenProfile(lookupKey) : {}) || {};

        // 1. Priority: Serve permanently saved Final Application Receipt / Official Certificate if present!
        if (!forceSummary && draft) {
            const candidatePaths = [
                draft.documents?.finalApplicationPdf,
                prof.documents?.finalApplicationPdf,
                prof.finalApplicationPdfPath,
                draft.certificateUrl,
                prof.certificateUrl,
                draft.applicationPdfUrl,
                prof.applicationPdfUrl
            ].filter(p => typeof p === 'string' && p.trim());

            for (const cand of candidatePaths) {
                let resolved = null;
                if (fs.existsSync(cand)) {
                    resolved = cand;
                } else if (cand.startsWith('/receipts/') || cand.startsWith('receipts/')) {
                    const rel = cand.replace(/^\/+/, '');
                    const p1 = path.join(__dirname, '..', '..', 'public', rel);
                    const p2 = path.join(os.tmpdir(), 'esevadraft', rel);
                    if (fs.existsSync(p1)) resolved = p1;
                    else if (fs.existsSync(p2)) resolved = p2;
                }
                if (resolved && fs.existsSync(resolved) && fs.statSync(resolved).size > 100) {
                    const ext = path.extname(resolved).toLowerCase() || '.pdf';
                    const mimeMap = { '.pdf': 'application/pdf', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };
                    const dlName = `Final_Application_${draft.applicationNumber || cleanMob || lookupKey}${ext}`;
                    res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
                    res.setHeader('Content-Disposition', `attachment; filename="${dlName}"`);
                    return fs.createReadStream(resolved).pipe(res);
                }
            }
        }

        // 2. Fallback: Generate clean Tamil-Unicode Customer Application Summary PDF
        const resolvedServiceLabel = (typeof extractServiceLabel === 'function' && draft)
            ? extractServiceLabel(draft)
            : (draft?.serviceName || draft?.service || prof?.service || 'புதிய குடும்ப அட்டை');
        const tmpPath = path.join(os.tmpdir(), `Application_Draft_${cleanMob || lookupKey}_${Date.now()}.pdf`);
        await generateDraftApplicationPdf(tmpPath, {
            ...prof,
            mobileNumber: cleanMob || lookupKey,
            applicationNumber: draft?.applicationNumber || prof?.applicationNumber || null,
            status: draft?.status || (draft?.applicationNumber ? 'SUBMITTED' : 'DRAFT_SAVED'),
            service: resolvedServiceLabel,
            serviceName: resolvedServiceLabel,
            members: prof?.members || []
        });

        if (fs.existsSync(tmpPath)) {
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `attachment; filename="Application_Draft_${cleanMob || lookupKey}.pdf"`);
            const stream = fs.createReadStream(tmpPath);
            stream.pipe(res);
            stream.on('finish', () => {
                setTimeout(() => { try { fs.unlinkSync(tmpPath); } catch (_) {} }, 5000);
            });
            return;
        }
        res.status(404).send('PDF உருவாக்க முடியவில்லை');
    } catch (e) {
        res.status(500).send('பிழை: ' + e.message);
    }
});

// 4. GET /api/drafts/:mobileNumber/documents-list
router.get('/api/drafts/:mobileNumber/documents-list', async (req, res) => {
    const rawKey = req.params.mobileNumber || '';
    const cleanMob = String(rawKey).trim();
    if (!cleanMob) return res.status(400).json({ error: 'Missing mobile' });
    const opUid = req.query.operatorUid || req.headers['x-operator-uid'] || null;

    try {
        const { isSpecificDraftId, extractMobileFromDraftKey } = require('../services/db/firestore_client');
        const digitsOnly = extractMobileFromDraftKey(cleanMob);
        let draft = (cleanMob !== 'active_session') ? await getCitizenDraft(cleanMob, opUid) : null;
        if (!draft && !isSpecificDraftId(cleanMob) && digitsOnly && digitsOnly !== cleanMob) {
            draft = await getCitizenDraft(digitsOnly, opUid);
        }
        const activeMob = typeof getActiveMobile === 'function' ? getActiveMobile() : null;
        if (!draft && !isSpecificDraftId(cleanMob) && activeMob && activeMob !== cleanMob) {
            draft = await getCitizenDraft(activeMob, opUid);
        }
        const sess = (cleanMob && cleanMob !== 'active_session' && sessions && sessions.has(cleanMob))
            ? sessions.get(cleanMob)
            : ((!isSpecificDraftId(cleanMob) && digitsOnly && sessions && sessions.has(digitsOnly)) ? sessions.get(digitsOnly) : ((!isSpecificDraftId(cleanMob) && ((sessions && sessions.get(activeMob)) || (storageService.getSessionState && storageService.getSessionState()))) || null));

        if ((!draft || draft.isDeleted || draft.status === 'TRASHED') && !sess) {
            return res.json({ success: true, mobileNumber: cleanMob, count: 0, documents: [] });
        }
        const filterSubService = req.query.subService || req.query.service || null;
        const isLiveSidebarOnly = req.query.liveOnly === '1' || req.query.liveOnly === 'true';
        const effectiveDraft = (isLiveSidebarOnly && (!sess || sess._isPureFreshSession !== false)) ? null : draft;
        const docs = extractDraftDocumentsList(sess, effectiveDraft, cleanMob, filterSubService);
        res.json({ success: true, mobileNumber: cleanMob, count: docs.length, documents: docs });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// 5. POST /api/drafts/save
router.post('/api/drafts/save', async (req, res) => {
    const targetMobile = req.body.mobileNumber || req.body.customerMobile || req.body.targetMobile || req.headers['x-session-mobile'] || getActiveMobile();
    const opUid = req.body.operatorUid || req.headers['x-operator-uid'] || null;
    const opName = req.body.operatorName || req.headers['x-operator-name'] || null;
    const opMobile = req.body.operatorMobile || req.headers['x-operator-mobile'] || null;

    if (!targetMobile) {
        return res.status(400).json({ error: 'செயலில் உள்ள வாடிக்கையாளர் எண் இல்லை.' });
    }

    const { resolveSessionForRequest } = storageService;
    const { isSpecificDraftId, extractMobileFromDraftKey, getActiveDraftIdForMobile } = require('../services/db/firestore_client');
    const requestedDraftId = String(req.body.draftId || req.headers['x-draft-id'] || '').trim();
    const routedId = (!isSpecificDraftId(requestedDraftId) && typeof getActiveDraftIdForMobile === 'function')
        ? getActiveDraftIdForMobile(targetMobile, opUid)
        : null;
    const effectiveSaveDraftId = isSpecificDraftId(requestedDraftId) ? requestedDraftId : (routedId || '');
    const sess = (typeof resolveSessionForRequest === 'function'
        ? resolveSessionForRequest({ draftId: effectiveSaveDraftId, mobile: targetMobile, operatorUid: opUid })
        : null) || getOrCreateSession(effectiveSaveDraftId || targetMobile);

    if (req.body.citizenProfile && typeof req.body.citizenProfile === 'object') {
        sess.citizenProfile = { ...sess.citizenProfile, ...req.body.citizenProfile };
        if (req.body.citizenProfile.documents && typeof req.body.citizenProfile.documents === 'object') {
            sess.tempUploads = { ...(sess.tempUploads || {}), ...req.body.citizenProfile.documents };
        }
    }
    if (req.body.applicationNumber) {
        sess.applicationNumber = req.body.applicationNumber;
        if (sess.citizenProfile) sess.citizenProfile.applicationNumber = req.body.applicationNumber;
    }
    if (req.body.applicationPdfUrl) {
        sess.applicationPdfUrl = req.body.applicationPdfUrl;
        if (sess.citizenProfile) sess.citizenProfile.applicationPdfUrl = req.body.applicationPdfUrl;
    }
    if (req.body.intakeState) sess.intakeState = req.body.intakeState;
    if (req.body.step) sess.step = req.body.step;
    if (Array.isArray(req.body.chatHistory) && req.body.chatHistory.length > 0) {
        sess.chatHistory = req.body.chatHistory;
    }
    if (req.body.documents && typeof req.body.documents === 'object') {
        sess.tempUploads = { ...sess.tempUploads, ...req.body.documents };
    }
    if (req.body.base64Docs && typeof req.body.base64Docs === 'object') {
        sess.base64Docs = { ...(sess.base64Docs || {}), ...req.body.base64Docs };
    }
    if (req.body.subService !== undefined) {
        sess.subService = req.body.subService;
        if (sess.citizenProfile) sess.citizenProfile.subService = req.body.subService;
    } else if (req.body.citizenProfile?.subService !== undefined) {
        sess.subService = req.body.citizenProfile.subService;
    }
    const incomingSubData = req.body.subServiceData !== undefined
        ? req.body.subServiceData
        : req.body.citizenProfile?.subServiceData;
    if (incomingSubData !== undefined) {
        sess.subServiceData = incomingSubData;
        if (sess.citizenProfile) sess.citizenProfile.subServiceData = incomingSubData;
    }

    if (targetMobile.startsWith('walkin_')) {
        const prof = sess.citizenProfile || {};
        const hasRealName = !!((prof.fullNameTam && prof.fullNameTam.trim()) || (prof.fullNameEng && prof.fullNameEng.trim()));
        const hasAadhaar = !!(prof.headAadhaar && prof.headAadhaar.trim());
        const hasRealMobile = !!(prof.mobileNumber && /^[6-9]\d{9}$/.test(prof.mobileNumber));
        const hasMembers = Array.isArray(prof.members) && prof.members.length > 0;
        const hasDocs = sess.tempUploads && Object.keys(sess.tempUploads).some(k => !!sess.tempUploads[k]);
        if (!hasRealName && !hasAadhaar && !hasRealMobile && !hasMembers && !hasDocs) {
            console.log(`[DRAFT GATE] /api/drafts/save skipping empty walkin ${targetMobile}`);
            return res.json({ success: true, message: 'Skipped saving empty walkin', citizenProfile: sess.citizenProfile });
        }
    }

    try {
        const saveKey = effectiveSaveDraftId || sess.draftId || requestedDraftId || targetMobile;
        const cleanDisplayMob = extractMobileFromDraftKey(targetMobile);
        sess.draftId = saveKey;
        if (opUid && !sess.operatorUid) sess.operatorUid = opUid;
        if (saveKey && sessions && !sessions.has(saveKey)) sessions.set(saveKey, sess);

        await saveCitizenDraft(saveKey, {
            draftId: saveKey,
            mobileNumber: cleanDisplayMob,
            operatorUid: opUid || sess.operatorUid || null,
            operatorName: opName || sess.operatorName || null,
            operatorMobile: opMobile || sess.operatorMobile || null,
            citizenProfile: sess.citizenProfile,
            documents: sess.tempUploads || {},
            base64Docs: sess.base64Docs || req.body.base64Docs || {},
            subService: req.body.subService !== undefined ? req.body.subService : (sess.subService || sess.citizenProfile?.subService || null),
            subServiceData: sess.subServiceData !== undefined ? sess.subServiceData : (sess.citizenProfile?.subServiceData ?? null),
            chatHistory: sess.chatHistory,
            intakeState: sess.intakeState,
            applicationNumber: sess.applicationNumber || (sess.citizenProfile && sess.citizenProfile.applicationNumber) || null,
            applicationPdfUrl: sess.applicationPdfUrl || (sess.citizenProfile && sess.citizenProfile.applicationPdfUrl) || null,
            step: sess.step || sess.intakeState || 'draft',
            status: sess.applicationNumber ? 'SUBMITTED' : 'DRAFT_SAVED'
        });

        saveCitizenProfile(saveKey, sess.citizenProfile);
        persistSessions();

        res.json({ success: true, draftId: saveKey, mobileNumber: cleanDisplayMob, message: 'Draft saved successfully', citizenProfile: sess.citizenProfile });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// 6. DELETE /api/drafts/:mobileNumber
router.delete('/api/drafts/:mobileNumber', async (req, res) => {
    const rawKey = req.params.mobileNumber || '';
    const draftKey = String(rawKey).trim();
    if (!draftKey) return res.status(400).json({ error: 'வரைவு அடையாளம் அல்லது மொபைல் எண் தேவை.' });
    const isTrash = req.query.trash === 'true' || req.body?.trash === true;
    const wipeAllSiblings = req.query.all === 'true' || req.body?.all === true;
    const { isSpecificDraftId } = require('../services/db/firestore_client');
    const isSingleDraft = isSpecificDraftId(draftKey);
    const cleanDigits = isSingleDraft ? '' : draftKey.replace(/\D/g, '');
    try {
        if (isTrash) {
            await trashCitizenDraft(draftKey);
            if (wipeAllSiblings && cleanDigits && cleanDigits !== draftKey) await trashCitizenDraft(cleanDigits).catch(() => {});
        } else {
            await deleteCitizenDraft(draftKey, { permanent: true, wipeAllSiblings });
            if (wipeAllSiblings && cleanDigits && cleanDigits !== draftKey) await deleteCitizenDraft(cleanDigits, { permanent: true, wipeAllSiblings: true }).catch(() => {});
        }
        if (sessions.has(draftKey)) sessions.delete(draftKey);
        if (cleanDigits && sessions.has(cleanDigits)) sessions.delete(cleanDigits);
        const activeMob = getActiveMobile();
        if (activeMob === draftKey || (cleanDigits && activeMob === cleanDigits)) {
            setActiveMobile(null);
            setSessionState(null);
        }
        persistSessions();
        res.json({ 
            success: true, 
            permanent: !isTrash,
            trashed: isTrash,
            message: isTrash ? 'வாடிக்கையாளர் வரைவு குப்பைத்தொட்டிக்கு (Trash) நகர்த்தப்பட்டது.' : 'வாடிக்கையாளர் வரைவு மற்றும் ஆவணங்கள் Firebase-லிருந்து நிரந்தரமாக அழிக்கப்பட்டன.' 
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// 7. POST /api/drafts/delete
router.post('/api/drafts/delete', async (req, res) => {
    const rawKey = req.body?.draftId || req.body?.mobileNumber || '';
    const draftKey = String(rawKey).trim();
    if (!draftKey) return res.status(400).json({ error: 'வரைவு அடையாளம் அல்லது மொபைல் எண் தேவை.' });
    const isTrash = req.query.trash === 'true' || req.body?.trash === true;
    const { isSpecificDraftId } = require('../services/db/firestore_client');
    const cleanDigits = isSpecificDraftId(draftKey) ? '' : draftKey.replace(/\D/g, '');
    try {
        if (isTrash) {
            await trashCitizenDraft(draftKey);
            if (cleanDigits && cleanDigits !== draftKey) await trashCitizenDraft(cleanDigits).catch(() => {});
        } else {
            await deleteCitizenDraft(draftKey, { permanent: true });
            if (cleanDigits && cleanDigits !== draftKey) await deleteCitizenDraft(cleanDigits, { permanent: true }).catch(() => {});
        }
        if (sessions.has(draftKey)) sessions.delete(draftKey);
        if (cleanDigits && sessions.has(cleanDigits)) sessions.delete(cleanDigits);
        const activeMob = getActiveMobile();
        if (activeMob === draftKey || (cleanDigits && activeMob === cleanDigits)) {
            setActiveMobile(null);
            setSessionState(null);
        }
        persistSessions();
        res.json({ 
            success: true, 
            permanent: !isTrash,
            trashed: isTrash,
            message: isTrash ? 'வாடிக்கையாளர் வரைவு குப்பைத்தொட்டிக்கு (Trash) நகர்த்தப்பட்டது.' : 'வாடிக்கையாளர் வரைவு மற்றும் ஆவணங்கள் Firebase-லிருந்து நிரந்தரமாக அழிக்கப்பட்டன.' 
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// 8. POST /api/drafts/:mobileNumber/trash
router.post('/api/drafts/:mobileNumber/trash', async (req, res) => {
    const rawKey = req.params.mobileNumber || '';
    const draftKey = String(rawKey).trim();
    if (!draftKey) return res.status(400).json({ error: 'மொபைல் எண் தேவை.' });
    const opUid = req.query.operatorUid || req.headers['x-operator-uid'] || req.body?.operatorUid || null;
    const { isSpecificDraftId } = require('../services/db/firestore_client');
    const cleanDigits = isSpecificDraftId(draftKey) ? '' : draftKey.replace(/\D/g, '');
    try {
        const existing = await getCitizenDraft(draftKey);
        const exOpTrash = normalizeOperatorUid(existing?.operatorUid);
        const reqOpTrash = normalizeOperatorUid(opUid);
        if (exOpTrash && reqOpTrash && exOpTrash !== reqOpTrash) {
            return res.status(403).json({ error: 'மற்றொரு மையத்தின் வாடிக்கையாளர் வரைவை நீங்கள் நீக்க முடியாது.' });
        }
        await trashCitizenDraft(draftKey);
        if (cleanDigits && cleanDigits !== draftKey) await trashCitizenDraft(cleanDigits).catch(() => {});
        if (sessions.has(draftKey)) sessions.delete(draftKey);
        if (cleanDigits && sessions.has(cleanDigits)) sessions.delete(cleanDigits);
        const activeMob = getActiveMobile();
        if (activeMob === draftKey || (cleanDigits && activeMob === cleanDigits)) {
            setActiveMobile(null);
            setSessionState(null);
        }
        persistSessions();
        res.json({ success: true, message: 'வாடிக்கையாளர் வரைவு குப்பைத்தொட்டிக்கு (Trash) நகர்த்தப்பட்டது.' });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// 9. POST /api/drafts/:mobileNumber/restore
router.post('/api/drafts/:mobileNumber/restore', async (req, res) => {
    const rawKey = req.params.mobileNumber || '';
    const draftKey = String(rawKey).trim();
    if (!draftKey) return res.status(400).json({ error: 'மொபைல் எண் தேவை.' });
    const opUid = req.query.operatorUid || req.headers['x-operator-uid'] || req.body?.operatorUid || null;
    const { isSpecificDraftId } = require('../services/db/firestore_client');
    const cleanDigits = isSpecificDraftId(draftKey) ? '' : draftKey.replace(/\D/g, '');
    try {
        const existing = await getCitizenDraft(draftKey);
        const exOpRestore = normalizeOperatorUid(existing?.operatorUid);
        const reqOpRestore = normalizeOperatorUid(opUid);
        if (exOpRestore && reqOpRestore && exOpRestore !== reqOpRestore) {
            return res.status(403).json({ error: 'மற்றொரு மையத்தின் வாடிக்கையாளர் வரைவை நீங்கள் மீட்டெடுக்க முடியாது.' });
        }
        await restoreCitizenDraft(draftKey);
        if (cleanDigits && cleanDigits !== draftKey) await restoreCitizenDraft(cleanDigits).catch(() => {});
        res.json({ success: true, message: 'வாடிக்கையாளர் வரைவு வெற்றிகரமாக மீட்டெடுக்கப்பட்டது.' });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// 10. POST /api/drafts/:mobileNumber/permanent-delete
router.post('/api/drafts/:mobileNumber/permanent-delete', async (req, res) => {
    const rawKey = req.params.mobileNumber || '';
    const draftKey = String(rawKey).trim();
    if (!draftKey) return res.status(400).json({ error: 'மொபைல் எண் தேவை.' });
    const opUid = req.query.operatorUid || req.headers['x-operator-uid'] || req.body?.operatorUid || null;
    const { isSpecificDraftId } = require('../services/db/firestore_client');
    const cleanDigits = isSpecificDraftId(draftKey) ? '' : draftKey.replace(/\D/g, '');
    try {
        const existing = await getCitizenDraft(draftKey);
        const exOpDel = normalizeOperatorUid(existing?.operatorUid);
        const reqOpDel = normalizeOperatorUid(opUid);
        if (exOpDel && reqOpDel && exOpDel !== reqOpDel) {
            return res.status(403).json({ error: 'மற்றொரு மையத்தின் வாடிக்கையாளர் வரைவை நீங்கள் அழிக்க முடியாது.' });
        }
        await deleteCitizenDraft(draftKey, { permanent: true });
        if (cleanDigits && cleanDigits !== draftKey) await deleteCitizenDraft(cleanDigits, { permanent: true }).catch(() => {});
        if (sessions.has(draftKey)) sessions.delete(draftKey);
        if (cleanDigits && sessions.has(cleanDigits)) sessions.delete(cleanDigits);
        const activeMob = getActiveMobile();
        if (activeMob === draftKey || (cleanDigits && activeMob === cleanDigits)) {
            setActiveMobile(null);
            setSessionState(null);
        }
        persistSessions();
        res.json({ success: true, permanent: true, message: 'வாடிக்கையாளர் வரைவு மற்றும் ஆவணங்கள் Firebase-லிருந்து நிரந்தரமாக அழிக்கப்பட்டன.' });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// 11. POST /api/drafts/upload-document
router.post('/api/drafts/upload-document', upload.single('file'), async (req, res) => {
    try {
        const uploadedFile = req.file;
        if (!uploadedFile) {
            return res.status(400).json({ success: false, error: 'No file uploaded.' });
        }

        const docType = req.body.docType || 'headPhoto';
        const activeMob = getActiveMobile();
        const requestedDraftId = String(req.body.draftId || req.headers['x-draft-id'] || '').trim();
        const rawMobile = req.body.mobileNumber || req.headers['x-session-mobile'] || activeMob || '';
        const memberIndex = parseInt(req.body.memberIndex || '0', 10);
        const opUid = req.headers['x-operator-uid'] || req.body.operatorUid || null;

        const { isSpecificDraftId, extractMobileFromDraftKey } = require('../services/db/firestore_client');
        const cleanMobile = extractMobileFromDraftKey(rawMobile);
        const targetMobile = isSpecificDraftId(requestedDraftId)
            ? requestedDraftId
            : (isSpecificDraftId(rawMobile) ? String(rawMobile).trim() : (cleanMobile.length === 10 ? cleanMobile : (rawMobile || activeMob || 'walkin_session')));

        const rawOldMobile = req.body.oldMobileNumber || req.headers['x-old-session-mobile'] || '';
        const cleanOldMobile = extractMobileFromDraftKey(rawOldMobile);
        const fallbackOldMobile = cleanOldMobile.length === 10 ? cleanOldMobile : '';

        const { resolveSessionForRequest } = storageService;
        const { getActiveDraftIdForMobile } = require('../services/db/firestore_client');
        const routedIdUp = (!isSpecificDraftId(requestedDraftId) && typeof getActiveDraftIdForMobile === 'function')
            ? getActiveDraftIdForMobile(targetMobile, opUid)
            : null;
        const effectiveUpDraftId = isSpecificDraftId(requestedDraftId) ? requestedDraftId : (routedIdUp || '');
        const sess = (typeof resolveSessionForRequest === 'function'
            ? resolveSessionForRequest({ draftId: effectiveUpDraftId, mobile: targetMobile, operatorUid: opUid })
            : null) || getOrCreateSession(effectiveUpDraftId || targetMobile);
        if (effectiveUpDraftId || requestedDraftId) sess.draftId = effectiveUpDraftId || requestedDraftId;
        if (opUid && !sess.operatorUid) sess.operatorUid = opUid;
        if (sess._isPureFreshSession === false && (!sess.citizenProfile || !sess.citizenProfile.fullNameEng || !sess.citizenProfile.members || sess.citizenProfile.members.length === 0)) {
            try {
                let existingDraft = await getCitizenDraft(sess.draftId || targetMobile, opUid);
                if ((!existingDraft || !existingDraft.citizenProfile) && fallbackOldMobile) {
                    existingDraft = await getCitizenDraft(fallbackOldMobile, opUid);
                }
                if (existingDraft && existingDraft.citizenProfile && (existingDraft.citizenProfile.fullNameEng || existingDraft.citizenProfile.fullNameTam)) {
                    const existingMembers = existingDraft.citizenProfile.members || [];
                    const sessMembers = sess.citizenProfile?.members || [];
                    const mergedMembers = sessMembers.length > 0 ? sessMembers : existingMembers;
                    sess.citizenProfile = {
                        ...existingDraft.citizenProfile,
                        ...(sess.citizenProfile || {}),
                        members: mergedMembers,
                        gasDetails: { ...(existingDraft.citizenProfile.gasDetails || {}), ...(sess.citizenProfile?.gasDetails || {}) }
                    };
                    if (existingDraft.documents) sess.tempUploads = { ...existingDraft.documents, ...(sess.tempUploads || {}) };
                }
            } catch (e) {}
        }
        if (!sess.citizenProfile) {
            const { createFreshProfile } = require('../services/storage_service');
            sess.citizenProfile = createFreshProfile(targetMobile);
        }
        if (!sess.tempUploads) sess.tempUploads = {};
        if (!sess.citizenProfile.documents) sess.citizenProfile.documents = {};

        try {
            delete require.cache[require.resolve('../services/document_upload_processor')];
        } catch (_) {}
        const { processUploadedDocument: liveProcessDoc } = require('../services/document_upload_processor');
        const intendedProofType = String(req.body.intendedProofType || '').trim();
        const { optimizedPath, extractedData, fileSizeKB } = await liveProcessDoc(sess, docType, uploadedFile, memberIndex, targetMobile, intendedProofType);
        let relativeUrl = null;
        let previewUrl = null;

        const normPath = String(optimizedPath).replace(/\\/g, '/');
        if (normPath.includes('/compressed/')) {
            relativeUrl = normPath.substring(normPath.indexOf('/compressed/'));
        } else if (normPath.includes('/uploads/')) {
            relativeUrl = normPath.substring(normPath.indexOf('/uploads/'));
        } else {
            relativeUrl = '/' + path.basename(normPath);
        }

        const previewCandidate = String(optimizedPath).replace(/\.pdf$/i, '_preview.jpg');
        if (fs.existsSync(previewCandidate)) {
            const normPrev = String(previewCandidate).replace(/\\/g, '/');
            if (normPrev.includes('/compressed/')) {
                previewUrl = normPrev.substring(normPrev.indexOf('/compressed/'));
            } else if (normPrev.includes('/uploads/')) {
                previewUrl = normPrev.substring(normPrev.indexOf('/uploads/'));
            } else {
                previewUrl = '/' + path.basename(normPrev);
            }
        }

        const saveKey = requestedDraftId || sess.draftId || targetMobile;
        const displayMobile = extractMobileFromDraftKey(saveKey);
        sess.draftId = saveKey;
        saveCitizenProfile(saveKey, sess.citizenProfile);
        const existingBeforeUp = await getCitizenDraft(saveKey, opUid).catch(() => null);
        const preservedUpStatus = existingBeforeUp?.status === 'COMPLETED'
            ? 'COMPLETED'
            : ((sess.applicationNumber || existingBeforeUp?.status === 'SUBMITTED') ? 'SUBMITTED' : 'DRAFT_SAVED');
        await saveCitizenDraft(saveKey, {
            draftId: saveKey,
            mobileNumber: displayMobile,
            operatorUid: sess.operatorUid || null,
            operatorName: sess.operatorName || null,
            operatorMobile: sess.operatorMobile || null,
            citizenProfile: sess.citizenProfile,
            documents: sess.tempUploads || {},
            base64Docs: sess.base64Docs || {},
            chatHistory: sess.chatHistory || [],
            intakeState: sess.intakeState || 'COMPLETED',
            step: sess.step || 'draft',
            status: preservedUpStatus
        });
        persistSessions();

        return res.json({
            success: true,
            docType,
            filePath: optimizedPath,
            relativeUrl,
            previewUrl,
            fileSizeKB,
            citizenProfile: sess.citizenProfile,
            extracted: extractedData
        });
    } catch (err) {
        return res.status(500).json({ success: false, error: err.message });
    }
});

// 12. POST /api/drafts/delete-document
router.post('/api/drafts/delete-document', async (req, res) => {
    const rawMobile = req.body.draftId || req.headers['x-draft-id'] || req.body.mobileNumber || req.body.mobile || req.headers['x-session-mobile'] || getActiveMobile() || '';
    const cleanMob = String(rawMobile).trim();
    const docType = req.body.docType || '';
    const memberIndex = parseInt(req.body.memberIndex || '0', 10);

    if (!cleanMob || !docType) {
        return res.status(400).json({ success: false, error: 'Missing mobileNumber or docType' });
    }

    try {
        await removeDraftDocument(cleanMob, docType, memberIndex);

        const storageService = require('../services/storage_service');
        const sess = storageService.getOrCreateSession ? storageService.getOrCreateSession(cleanMob) : (storageService.sessions?.get(cleanMob) || null);
        if (sess) {
            // 🛡️ SANITIZE CHAT HISTORY: Purge any stale "100% Ready" or "Start Application" messages
            if (Array.isArray(sess.chatHistory)) {
                sess.chatHistory = sess.chatHistory.filter(m => {
                    if (!m || !m.text) return true;
                    if (m.text.includes('100% தயாராக உள்ளன') || m.text.includes('அனைத்து 17 விவரங்களும் தயாராக உள்ளன') || m.text.includes('விண்ணப்பம் சமர்ப்பிக்கப்படலாம்') || m.text.includes('இ-சேவை போர்ட்டலில் விண்ணப்பிக்கத் தொடங்கலாம்')) return false;
                    if (Array.isArray(m.options) && m.options.some(opt => typeof opt.value === 'string' && (opt.value.startsWith('START_') || opt.value === 'APPLY_COMMUNITY_NOW' || opt.value === 'APPLY_RESIDENCE_NOW'))) return false;
                    return true;
                });
            }

            const { resolveCartridge, getCartridgeById } = require('../cartridges');
            let activeCart = resolveCartridge(sess);
            if (!activeCart) {
                if (docType === 'incomeTaxReturn') activeCart = getCartridgeById('TNEGA_OBC');
                else if (docType === 'communityProof' || docType === 'communityCertificate' || docType === 'familyCommunityProof') activeCart = getCartridgeById('TNEGA_COMMUNITY');
                else if (docType === 'incomeProof' || docType === 'salaryCertificate') activeCart = getCartridgeById('TNEGA_INCOME');
                else if (docType === 'applicantEducationProof' || docType === 'studentTc' || docType === 'fatherEducationProof' || docType === 'motherEducationProof') activeCart = getCartridgeById('TNEGA_FIRST_GRADUATE');
                else activeCart = getCartridgeById('TNPDS_NEW_CARD');
            }
            if (activeCart && activeCart.flow && typeof activeCart.flow.onDocumentDeleted === 'function') {
                activeCart.flow.onDocumentDeleted(sess, docType, memberIndex);
                storageService.persistSessions();
            }

            await saveCitizenDraft(cleanMob, {
                operatorUid: sess.operatorUid || null,
                operatorName: sess.operatorName || null,
                operatorMobile: sess.operatorMobile || null,
                service: sess.service || null,
                subService: sess.subService || null,
                targetService: sess.targetService || null,
                citizenProfile: sess.citizenProfile || {},
                documents: sess.tempUploads || sess.citizenProfile?.documents || {},
                deletedDocTypes: [docType],
                base64Docs: sess.base64Docs || {},
                chatHistory: sess.chatHistory || [],
                intakeState: sess.intakeState || 'DRAFT',
                step: sess.step || 'draft',
                status: sess.applicationNumber ? 'SUBMITTED' : 'DRAFT_SAVED'
            }).catch((err) => { console.warn('saveCitizenDraft on delete-document error:', err.message); });
        }

        res.json({
            success: true,
            message: 'Document deleted successfully',
            docType,
            memberIndex,
            intakeState: sess?.intakeState,
            chatHistory: sess?.chatHistory || [],
            citizenProfile: sess?.citizenProfile || {}
        });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// 11. POST /api/drafts/:mobileNumber/desk-update — Update Completed Status & Billing Fee cleanly from Customer Desk
router.post('/api/drafts/:mobileNumber/desk-update', async (req, res) => {
    try {
        const key = String(req.params.mobileNumber || '').trim();
        const opUid = normalizeOperatorUid(req.headers['x-operator-uid'] || req.body?.operatorUid || req.query?.operatorUid);
        if (!key) return res.status(400).json({ success: false, error: 'Missing draft key' });

        const existing = await getCitizenDraft(key, opUid);
        if (!existing) return res.status(404).json({ success: false, error: 'Draft not found' });

        const updates = {
            operatorUid: existing.operatorUid || opUid || null,
            mobileNumber: existing.mobileNumber || key
        };

        if (req.body?.status && ['SUBMITTED', 'COMPLETED', 'DRAFT_SAVED'].includes(String(req.body.status).toUpperCase())) {
            const nextStatus = String(req.body.status).toUpperCase();
            updates.status = nextStatus;
            updates.certificateReady = nextStatus === 'COMPLETED';
        }

        if (req.body?.billing && typeof req.body.billing === 'object') {
            updates.billing = {
                chargedAmount: Math.max(0, Number(req.body.billing.chargedAmount) || 0),
                govtCost: Math.max(0, Number(req.body.billing.govtCost) || 0),
                updatedAt: new Date().toISOString()
            };
        }

        const saved = await saveCitizenDraft(existing.draftId || key, updates, { syncCloud: true });
        return res.json({
            success: true,
            draftId: saved?.draftId || existing.draftId || key,
            status: saved?.status || updates.status || existing.status,
            certificateReady: Boolean(saved?.certificateReady || updates.certificateReady),
            billing: saved?.billing || updates.billing || existing.billing || null
        });
    } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
    }
});

module.exports = router;
