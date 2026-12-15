// =========================================================================
// src/routes/express_lab_routes.js
//
// FOUNDER-ONLY ISOLATED SANDBOX: "⚡ Express Smart Checklist + Bulk Upload Lab"
// -----------------------------------------------------------------------------
// - 100% isolated from existing Chat & Service Cartridges (zero interference!).
// - Strictly locked to Founder PC (loopback) + FOUNDER_ADMIN_UIDS (returns 403
//   for ALL other operators, franchise PCs, and public web users!).
// - Easily removable at any time without touching a single line of core chat/portal code.
// =========================================================================

const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');

const { isAdminRadarAuthorized } = require('../services/admin_radar_service');
const { inspectAndExtractDocument } = require('../../ai_document_extractor');
const { saveCitizenDraft } = require('../../firestore_db');
const { getOrCreateSession, resolveOperatorUid, buildDraftId } = require('../services/storage_service');
const { resolveTnDistrict } = require('../../tn_district_mapper');
const { ensureBilingualPair, normalizeTamilInitialsFromEnglish } = require('../utils/bilingual_helper');

const EXPRESS_UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');
if (!fs.existsSync(EXPRESS_UPLOAD_DIR)) {
    try { fs.mkdirSync(EXPRESS_UPLOAD_DIR, { recursive: true }); } catch (_) {}
}

const expressStorage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, EXPRESS_UPLOAD_DIR),
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
        const safeStem = path.basename(file.originalname || 'doc', ext).replace(/[^a-zA-Z0-9]/g, '').slice(0, 20) || 'Doc';
        cb(null, `ExpressLab${Date.now()}${Math.floor(Math.random() * 1000)}${safeStem}${ext}`);
    }
});

const expressUpload = multer({
    storage: expressStorage,
    limits: { fileSize: 12 * 1024 * 1024, files: 12 }
});

const RESIDENCE_PROOF_MAP = {
    RENT_AGREEMENT: { type: 'RENTAL_AGREEMENT', typeTam: 'வாடகை ஒப்பந்தம்' },
    RENTAL_AGREEMENT: { type: 'RENTAL_AGREEMENT', typeTam: 'வாடகை ஒப்பந்தம்' },
    EB_BILL: { type: 'EB_BILL', typeTam: 'மின்சார கட்டண ரசீது' },
    GAS_BOOK: { type: 'GAS_BOOK', typeTam: 'எரிவாயு நுகர்வோர் அட்டை (Gas Book)' },
    PROPERTY_TAX: { type: 'PROPERTY_TAX', typeTam: 'சொத்து வரி ரசீது' },
    WATER_TAX: { type: 'WATER_TAX', typeTam: 'குடிநீர் வரி ரசீது' },
    BANK_PASSBOOK: { type: 'BANK_PASSBOOK', typeTam: 'வங்கி கணக்கு புத்தகம்' },
    VOTER_ID: { type: 'VOTER_ID', typeTam: 'வாக்காளர் அடையாள அட்டை' },
    PASSPORT: { type: 'PASSPORT', typeTam: 'கடவுச்சீட்டு (Passport)' }
};

function parseBirthYear(dobStr = '') {
    const m = String(dobStr || '').match(/\b(19\d{2}|20\d{2})\b/);
    return m ? parseInt(m[1], 10) : 2000;
}

/**
 * Pure deterministic classifier & family-member assembler over AI-extracted docs.
 * Exported so regression suite can unit-test it directly without calling live Gemini!
 */
function assembleExpressRationCardState(extractedDocs = []) {
    const checklist = {
        headPhoto: { done: false, fileName: '', filePath: '', webUrl: '' },
        aadhaarMembers: { done: false, count: 0 },
        residenceProof: { done: false, type: '', typeTam: '', fileName: '', filePath: '', webUrl: '' }
    };

    const rawMembers = [];
    const unrecognizedFiles = [];
    let bestAddress = null;
    let gasDetails = { hasGas: false };

    for (const item of extractedDocs) {
        if (!item || typeof item !== 'object') continue;
        const ext = item.extracted || {};
        const dType = String(ext.documentType || 'UNKNOWN').trim().toUpperCase();
        const webUrl = item.webUrl || '';
        const filePath = item.filePath || '';
        const fileName = item.originalName || path.basename(filePath || 'file');

        if (dType === 'PASSPORT_PHOTO') {
            if (!checklist.headPhoto.done) {
                checklist.headPhoto = { done: true, fileName, filePath, webUrl };
            }
            continue;
        }

        if (dType === 'AADHAAR_FULL' || dType === 'AADHAAR_FRONT' || dType === 'AADHAAR_BACK' || dType === 'BIRTH_CERTIFICATE') {
            const cleanAadhaar = String(ext.aadhaarNumber || '').replace(/\D/g, '').slice(0, 12);
            const isBackOnly = dType === 'AADHAAR_BACK' && !ext.fullNameEng && !ext.fullNameTam;

            if (ext.doorNo || ext.streetEng || ext.streetTam || ext.pincode || ext.district) {
                const candidateAddr = {
                    doorNo: ext.doorNo || '',
                    streetEng: ext.streetEng || '',
                    streetTam: ext.streetTam || '',
                    areaEng: ext.areaEng || '',
                    areaTam: ext.areaTam || '',
                    village: ext.village || '',
                    villageTam: ext.villageTam || '',
                    taluk: ext.taluk || '',
                    talukTam: ext.talukTam || '',
                    district: ext.district || '',
                    districtTam: ext.districtTam || '',
                    pincode: String(ext.pincode || '').replace(/\D/g, '').slice(0, 6)
                };
                if (!bestAddress || (candidateAddr.pincode && !bestAddress.pincode) || (candidateAddr.streetEng && !bestAddress.streetEng)) {
                    bestAddress = candidateAddr;
                }
            }

            if (isBackOnly) {
                // Attach back-side address image to the most recent front-only member if present
                const frontOnly = rawMembers.find(m => !m.aadhaarBackPath && m.docType === 'AADHAAR_CARD');
                if (frontOnly) {
                    frontOnly.aadhaarBackPath = webUrl || filePath;
                }
                continue;
            }

            const existingIdx = cleanAadhaar.length === 12
                ? rawMembers.findIndex(m => m.aadhaarNumber === cleanAadhaar)
                : -1;

            const nameEng = String(ext.fullNameEng || '').trim();
            const rawNameTam = String(ext.fullNameTam || '').trim();
            const fixedNameTam = (nameEng && rawNameTam)
                ? normalizeTamilInitialsFromEnglish(nameEng, rawNameTam)
                : (rawNameTam || ensureBilingualPair(nameEng, '').tam);
            const fEng = String(ext.fatherOrHusbandNameEng || ext.fatherNameEng || '').trim();
            const fTam = String(ext.fatherOrHusbandNameTam || ext.fatherNameTam || '').trim() || (fEng ? ensureBilingualPair(fEng, '').tam : '');
            const gender = /female|பெண்/i.test(String(ext.gender || '')) ? 'Female' : 'Male';
            const docType = dType === 'BIRTH_CERTIFICATE' ? 'BIRTH_CERTIFICATE' : 'AADHAAR_CARD';

            const memObj = {
                docType,
                hasAadhaar: docType !== 'BIRTH_CERTIFICATE',
                nameEng: nameEng || ensureBilingualPair('', fixedNameTam).eng,
                nameTam: fixedNameTam,
                fatherOrHusbandNameEng: fEng,
                fatherOrHusbandNameTam: fTam,
                relationPrefix: String(ext.relationPrefix || ext.careOfType || '').toUpperCase(),
                dob: String(ext.dob || '').trim(),
                gender,
                genderTam: gender === 'Female' ? 'பெண்' : 'ஆண்',
                aadhaarNumber: cleanAadhaar,
                fileName,
                docPath: webUrl || filePath,
                aadhaarBackPath: ''
            };

            if (existingIdx >= 0) {
                rawMembers[existingIdx] = {
                    ...rawMembers[existingIdx],
                    ...Object.fromEntries(Object.entries(memObj).filter(([, v]) => Boolean(v)))
                };
            } else {
                rawMembers.push(memObj);
            }
            continue;
        }

        if (RESIDENCE_PROOF_MAP[dType]) {
            const info = RESIDENCE_PROOF_MAP[dType];
            checklist.residenceProof = {
                done: true,
                type: info.type,
                typeTam: info.typeTam,
                fileName,
                filePath,
                webUrl
            };
            if (info.type === 'GAS_BOOK') {
                const g = ext.gasDetails || {};
                gasDetails = {
                    hasGas: true,
                    oilCompany: g.oilCompany || ext.oilCompany || 'IOC',
                    oilCompanyDisplay: g.oilCompanyDisplay || ext.oilCompanyDisplay || 'Indane Gas (IOCL)',
                    consumerNumber: g.consumerNumber || ext.gasConsumerNumber || ext.consumerNumber || '',
                    consumerName: g.consumerName || g.consumerNameEng || ext.gasConsumerName || ext.fullNameEng || '',
                    agencyName: g.agencyName || ext.gasAgencyName || ext.agencyName || '',
                    cylinders: g.cylinders || ext.cylinders || '1',
                    gasBookPath: webUrl || filePath
                };
            } else {
                gasDetails = { hasGas: false };
            }
            if (!bestAddress && (ext.doorNo || ext.streetEng || ext.pincode || ext.district)) {
                bestAddress = {
                    doorNo: ext.doorNo || '',
                    streetEng: ext.streetEng || '',
                    streetTam: ext.streetTam || '',
                    areaEng: ext.areaEng || '',
                    areaTam: ext.areaTam || '',
                    village: ext.village || '',
                    villageTam: ext.villageTam || '',
                    taluk: ext.taluk || '',
                    talukTam: ext.talukTam || '',
                    district: ext.district || '',
                    districtTam: ext.districtTam || '',
                    pincode: String(ext.pincode || '').replace(/\D/g, '').slice(0, 6)
                };
            }
            continue;
        }

        unrecognizedFiles.push({
            fileName,
            documentType: dType,
            feedbackTamil: ext.feedbackTamil || 'இந்த ஆவண வகையைத் தெளிவாக அடையாளம் காண முடியவில்லை'
        });
    }

    // Suggest Family Head (prefer oldest adult; operator can switch Head in 1 click!)
    let suggestedHeadIdx = 0;
    if (rawMembers.length > 1) {
        let bestYear = 9999;
        rawMembers.forEach((m, i) => {
            const yr = parseBirthYear(m.dob);
            if (yr < bestYear) {
                bestYear = yr;
                suggestedHeadIdx = i;
            }
        });
    }

    const headRef = rawMembers[suggestedHeadIdx] || null;
    const headFirstNameLow = String(headRef?.nameEng || '').trim().toLowerCase().split(/\s+/)[0] || '';
    const headYear = headRef ? parseBirthYear(headRef.dob) : 1990;

    const members = rawMembers.map((m, idx) => {
        if (idx === suggestedHeadIdx) {
            return { ...m, isHead: true, relationshipTam: 'குடும்பத் தலைவர்', relationshipEng: 'Head' };
        }
        const mYear = parseBirthYear(m.dob);
        const fLow = String(m.fatherOrHusbandNameEng || '').toLowerCase();
        const mentionsHead = Boolean(headFirstNameLow && headFirstNameLow.length >= 3 && fLow.includes(headFirstNameLow));
        let relTam = 'மற்றவை';
        let relEng = 'Others';

        if (mYear - headYear >= 15) {
            relTam = m.gender === 'Female' ? 'மகள்' : 'மகன்';
            relEng = m.gender === 'Female' ? 'Daughter' : 'Son';
        } else if (headYear - mYear >= 15) {
            relTam = m.gender === 'Female' ? 'தாய்' : 'தந்தை';
            relEng = m.gender === 'Female' ? 'Mother' : 'Father';
        } else if (mentionsHead || Math.abs(mYear - headYear) <= 14) {
            if (m.gender !== headRef?.gender) {
                relTam = m.gender === 'Female' ? 'மனைவி' : 'கணவர்';
                relEng = m.gender === 'Female' ? 'Wife' : 'Husband';
            }
        }
        return { ...m, isHead: false, relationshipTam: relTam, relationshipEng: relEng };
    });

    checklist.aadhaarMembers = { done: members.length > 0, count: members.length };

    let address = bestAddress || {
        doorNo: '', streetEng: '', streetTam: '', areaEng: '', areaTam: '',
        village: '', villageTam: '', taluk: '', talukTam: '', district: '', districtTam: '', pincode: ''
    };
    if (address.district || address.village || address.pincode) {
        try {
            const resolved = resolveTnDistrict(address.district, address.taluk, address.village, address.pincode, `${address.streetEng} ${address.areaEng}`);
            address = {
                ...address,
                district: resolved.district || address.district,
                districtTam: resolved.districtTam || address.districtTam,
                taluk: resolved.taluk || address.taluk,
                talukTam: resolved.talukTam || address.talukTam,
                village: resolved.village || address.village,
                villageTam: resolved.villageTam || address.villageTam
            };
        } catch (_) {}
    }

    return {
        checklist,
        suggestedHeadIdx,
        members,
        address,
        gasDetails,
        unrecognizedFiles
    };
}

// 1. GET /api/express-lab/access — Strictly Founder-only! Returns 403 for all non-Founders.
router.get('/api/express-lab/access', (req, res) => {
    if (!isAdminRadarAuthorized(req)) {
        return res.status(403).json({ success: false, enabled: false, error: 'Founder Lab access only' });
    }
    return res.json({
        success: true,
        enabled: true,
        supportedServices: [
            { id: 'TNPDS_NEW_CARD', subService: 'NEW_CARD', titleTam: 'புதிய ரேஷன் கார்டு (Express Checklist Lab)' }
        ]
    });
});

// 2. POST /api/express-lab/analyze-bulk — Analyze multiple uploaded docs in parallel & auto-fill checklist
router.post('/api/express-lab/analyze-bulk', (req, res, next) => {
    if (!isAdminRadarAuthorized(req)) {
        return res.status(403).json({ success: false, enabled: false, error: 'Founder Lab access only' });
    }
    expressUpload.array('files', 12)(req, res, next);
}, async (req, res) => {
    try {
        const files = Array.isArray(req.files) ? req.files : [];
        if (files.length === 0) {
            return res.status(400).json({ success: false, error: 'குறைந்தது ஒரு ஆவணத்தையாவது தேர்ந்தெடுக்கவும்.' });
        }

        const analyzed = await Promise.all(files.map(async (f) => {
            const webUrl = `/uploads/${path.basename(f.path)}`;
            try {
                const extracted = await inspectAndExtractDocument(f.path, f.mimetype || 'image/jpeg');
                return {
                    originalName: f.originalname,
                    filePath: f.path,
                    webUrl,
                    extracted: extracted || { documentType: 'UNKNOWN' }
                };
            } catch (e) {
                return {
                    originalName: f.originalname,
                    filePath: f.path,
                    webUrl,
                    extracted: { documentType: 'UNKNOWN', feedbackTamil: e.message }
                };
            }
        }));

        const assembled = assembleExpressRationCardState(analyzed);
        return res.json({
            success: true,
            analyzedCount: analyzed.length,
            ...assembled
        });
    } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
    }
});

// 3. POST /api/express-lab/create-draft — Convert confirmed Express Checklist into a standard TNPDS New Card draft
router.post('/api/express-lab/create-draft', async (req, res) => {
    if (!isAdminRadarAuthorized(req)) {
        return res.status(403).json({ success: false, enabled: false, error: 'Founder Lab access only' });
    }
    try {
        const body = req.body || {};
        const mobile = String(body.mobileNumber || '').replace(/\D/g, '').slice(-10);
        if (mobile.length !== 10 || !['6', '7', '8', '9'].includes(mobile[0])) {
            return res.status(400).json({ success: false, error: 'சரியான 10-இலக்க மொபைல் எண்ணை உள்ளிடவும்.' });
        }
        const rawMembers = Array.isArray(body.members) ? body.members : [];
        if (rawMembers.length === 0) {
            return res.status(400).json({ success: false, error: 'குறைந்தது ஒரு குடும்ப உறுப்பினர் விவரமாவது இருக்க வேண்டும்.' });
        }

        const headIdx = Math.max(0, Math.min(rawMembers.length - 1, Number(body.headIndex) || 0));
        const head = rawMembers[headIdx];
        const orderedMembers = [
            {
                ...head,
                name: head.nameEng || head.nameTam || '',
                relationship: 'Head',
                relationshipEng: 'Head',
                relationshipTam: 'குடும்பத் தலைவர்'
            },
            ...rawMembers.filter((_, i) => i !== headIdx).map(m => ({
                ...m,
                name: m.nameEng || m.nameTam || '',
                relationship: m.relationshipTam || m.relationshipEng || 'மற்றவை'
            }))
        ];

        const addr = body.address || {};
        const resProof = body.residenceProof || null;
        const gasDetails = body.gasDetails && body.gasDetails.hasGas === true
            ? body.gasDetails
            : { hasGas: false };

        const opUid = resolveOperatorUid(req);
        const draftId = buildDraftId(mobile, 'NEW_CARD');
        const sess = getOrCreateSession(mobile, opUid, draftId);

        sess.service = 'ரேஷன் கார்டு';
        sess.subService = 'NEW_CARD';
        sess.intakeState = 'READY_TO_APPLY';
        sess.citizenProfile = {
            ...(sess.citizenProfile || {}),
            mobileNumber: mobile,
            draftId,
            subService: 'NEW_CARD',
            pluginId: 'TNPDS_NEW_CARD',
            fullNameEng: head.nameEng || '',
            fullNameTam: head.nameTam || '',
            fatherNameEng: head.fatherOrHusbandNameEng || '',
            fatherNameTam: head.fatherOrHusbandNameTam || '',
            relationship: head.headRelationship || 'Father',
            headRelationship: head.headRelationship || 'Father',
            headDob: head.dob || '',
            dob: head.dob || '',
            headGender: head.gender || 'Male',
            headGenderTam: head.gender === 'Female' ? 'பெண்' : 'ஆண்',
            headAadhaar: String(head.aadhaarNumber || '').replace(/\D/g, '').slice(0, 12),
            headPhotoPath: body.headPhotoUrl || '',
            profilePhoto: body.headPhotoUrl || '',
            doorNo: addr.doorNo || '',
            streetEng: addr.streetEng || '',
            streetTam: addr.streetTam || '',
            areaEng: addr.areaEng || '',
            areaTam: addr.areaTam || '',
            village: addr.village || '',
            villageTam: addr.villageTam || '',
            taluk: addr.taluk || '',
            talukTam: addr.talukTam || '',
            district: addr.district || '',
            districtTam: addr.districtTam || '',
            pincode: String(addr.pincode || '').replace(/\D/g, '').slice(0, 6),
            members: orderedMembers,
            familyMemberCount: orderedMembers.length,
            residenceProof: resProof && resProof.type ? {
                type: resProof.type,
                typeTam: resProof.typeTam || '',
                docPath: resProof.webUrl || resProof.docPath || ''
            } : null,
            gasDetails,
            documents: {
                ...(body.headPhotoUrl ? { profilePhoto: body.headPhotoUrl, headPhoto: body.headPhotoUrl } : {}),
                ...(head.docPath ? { headAadhaar: head.docPath } : {}),
                ...(resProof && (resProof.webUrl || resProof.docPath) ? { residenceProof: resProof.webUrl || resProof.docPath } : {})
            },
            _editedInModalAt: new Date().toISOString(),
            _createdViaExpressLab: true
        };

        await saveCitizenDraft(mobile, {
            mobileNumber: mobile,
            draftId,
            operatorUid: opUid,
            service: 'ரேஷன் கார்டு',
            subService: 'NEW_CARD',
            pluginId: 'TNPDS_NEW_CARD',
            intakeState: 'READY_TO_APPLY',
            citizenProfile: sess.citizenProfile,
            documents: sess.citizenProfile.documents
        });

        return res.json({
            success: true,
            mobileNumber: mobile,
            draftId,
            citizenProfile: sess.citizenProfile
        });
    } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
    }
});

module.exports = router;
module.exports.assembleExpressRationCardState = assembleExpressRationCardState;
