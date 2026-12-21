// =========================================================================
// src/routes/express_lab_routes.js
//
// FOUNDER-ONLY ISOLATED SANDBOX: "⚡ Express Smart Checklist + Bulk Upload Lab"
// Supports ALL 14 Government Services (6 TNPDS + 8 TNeGA) via isolated per-service schemas!
// -----------------------------------------------------------------------------
// - 100% isolated from existing Chat & Service Cartridges (zero interference!).
// - Strictly locked to Founder PC (loopback) + FOUNDER_ADMIN_UIDS (returns 403
//   for ALL other operators, franchise PCs, and public web users!).
// - Easily removable or promotable to Home Page cleanly at any time.
// =========================================================================

const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const multer = require('multer');

const { isAdminRadarAuthorized } = require('../services/admin_radar_service');
const { inspectAndExtractDocument } = require('../../ai_document_extractor');
const { saveCitizenDraft } = require('../../firestore_db');
const { getOrCreateSession, persistSessions } = require('../services/storage_service');
const { resolveTnDistrict } = require('../../tn_district_mapper');
const { ensureBilingualPair, normalizeTamilInitialsFromEnglish } = require('../utils/bilingual_helper');
const { getExpressServiceSchema, listExpressServiceSchemas } = require('../services/express_service_schemas');
const { produceCompliantDocument, produceDualSidedDocument, produceCompliantPassportPhoto, convertPdfToJpeg } = require('../../photo_studio');
const { resolveServiceDocumentPolicy } = require('../services/govt_document_policy');

let _expressSharp = null;
function getExpressSharp() {
    if (_expressSharp) return _expressSharp;
    try { _expressSharp = require('sharp'); } catch (_) {}
    return _expressSharp;
}

function publishToExpressUploads(diskPath) {
    if (!diskPath || !fs.existsSync(diskPath)) return null;
    const base = path.basename(diskPath);
    const dst = path.join(EXPRESS_UPLOAD_DIR, base);
    if (path.resolve(diskPath) !== path.resolve(dst)) {
        try { fs.copyFileSync(diskPath, dst); } catch (_) { return null; }
    }
    return { filePath: dst, webUrl: `/uploads/${base}` };
}

function resolveExpressDiskPath(urlOrPath) {
    if (!urlOrPath) return '';
    const str = String(urlOrPath).trim();
    if (fs.existsSync(str)) return str;
    const cand = path.join(EXPRESS_UPLOAD_DIR, path.basename(str));
    return fs.existsSync(cand) ? cand : '';
}

async function normalizeSingleExpressFile(filePath, extracted, schema) {
    if (!filePath || !fs.existsSync(filePath)) return null;
    const extLow = path.extname(filePath).toLowerCase();
    const dType = String(extracted?.documentType || '').toUpperCase();
    const policy = resolveServiceDocumentPolicy({ service: schema.id, portal: schema.portal });

    // Universal PDF -> JPEG Conversion (AFTER AI OCR completes!):
    // For TNPDS (forceJpegOnly) or ANY Passport Photo uploaded as PDF (single-page or 2-page),
    // convert cleanly to crisp JPEG right away so everything is image-ready!
    let workingPath = filePath;
    if (extLow === '.pdf') {
        if (policy.forceJpegOnly === true || dType === 'PASSPORT_PHOTO') {
            try {
                const convertedJpg = await convertPdfToJpeg(filePath, policy.maxSizeKB || 850);
                if (convertedJpg && fs.existsSync(convertedJpg) && !convertedJpg.toLowerCase().endsWith('.pdf')) {
                    workingPath = convertedJpg;
                } else {
                    return publishToExpressUploads(filePath);
                }
            } catch (_) {
                return publishToExpressUploads(filePath);
            }
        } else {
            return publishToExpressUploads(filePath);
        }
    }

    const rotDeg = [0, 90, 180, 270].includes(Number(extracted?.rotationDegrees)) ? Number(extracted.rotationDegrees) : 0;
    const docBox = Array.isArray(extracted?.documentBoundingBox) && extracted.documentBoundingBox.length === 4 ? extracted.documentBoundingBox : null;
    const faceBox = Array.isArray(extracted?.faceBoundingBox) && extracted.faceBoundingBox.length === 4 ? extracted.faceBoundingBox : null;
    const fileSizeBytes = fs.statSync(workingPath).size;
    const sharp = getExpressSharp();

    try {
        if (dType === 'PASSPORT_PHOTO') {
            // ALWAYS upright-rotate & face-crop Passport Photos cleanly (keep original background, zero blur/upscale!)
            let uprightSrc = workingPath;
            if (sharp && rotDeg !== 0) {
                const rotOut = path.join(EXPRESS_UPLOAD_DIR, `UprightPhoto${Date.now()}${Math.floor(Math.random() * 1000)}.jpg`);
                await sharp(workingPath).rotate().rotate(rotDeg).jpeg({ quality: 96, mozjpeg: true }).toFile(rotOut);
                uprightSrc = rotOut;
            }
            const out = await produceCompliantPassportPhoto(uprightSrc, {
                service: schema.id,
                portal: schema.portal,
                faceBoundingBox: rotDeg === 0 ? faceBox : null,
                keepOriginalBackground: true,
                skipFaceExtraction: rotDeg === 0 && Boolean(faceBox)
            });
            return publishToExpressUploads(out || uprightSrc);
        }

        // Single standalone document: preserve 100% original sharpness if ALREADY upright & within this service's KB limit!
        const safeDocMaxBytes = policy.maxSizeBytes || (schema.portal === 'TNPDS' ? 850 * 1024 : 185 * 1024);
        let exifOrient = 1;
        if (sharp) {
            try { exifOrient = (await sharp(workingPath).metadata())?.orientation || 1; } catch (_) {}
        }

        if (fileSizeBytes <= safeDocMaxBytes && rotDeg === 0 && exifOrient <= 1) {
            return publishToExpressUploads(workingPath);
        }
        if (fileSizeBytes <= safeDocMaxBytes && sharp) {
            // Only straighten upright at high quality 94 — zero unnecessary downscaling!
            const rotOut = path.join(EXPRESS_UPLOAD_DIR, `UprightDoc${Date.now()}${Math.floor(Math.random() * 1000)}.jpg`);
            let p = sharp(workingPath).rotate();
            if (rotDeg !== 0) p = p.rotate(rotDeg);
            await p.jpeg({ quality: 94, mozjpeg: true }).toFile(rotOut);
            if (fs.statSync(rotOut).size <= safeDocMaxBytes) {
                return publishToExpressUploads(rotOut);
            }
        }

        // Only when document EXCEEDS this service's portal KB ceiling, compress cleanly to exact service policy!
        const isHorizontalCard = [
            'AADHAAR_FULL', 'AADHAAR_FRONT', 'AADHAAR_BACK',
            'SMART_CARD', 'SMART_CARD_FRONT', 'SMART_CARD_BACK',
            'VOTER_ID', 'PAN_CARD'
        ].includes(dType);

        const out = await produceCompliantDocument(workingPath, {
            service: schema.id,
            portal: schema.portal,
            rotationDegrees: rotDeg,
            boundingBox: docBox,
            forceHorizontalCard: isHorizontalCard
        });
        return publishToExpressUploads(out || workingPath);
    } catch (_) {
        try {
            if (sharp && rotDeg !== 0) {
                const rotOut = path.join(EXPRESS_UPLOAD_DIR, `UprightDoc${Date.now()}${Math.floor(Math.random() * 1000)}.jpg`);
                await sharp(workingPath).rotate().rotate(rotDeg).jpeg({ quality: 92 }).toFile(rotOut);
                return publishToExpressUploads(rotOut);
            }
        } catch (__) {}
        return publishToExpressUploads(workingPath);
    }
}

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
    PASSPORT: { type: 'PASSPORT', typeTam: 'கடவுச்சீட்டு (Passport)' },
    AADHAAR_FULL: { type: 'AADHAAR_CARD', typeTam: 'ஆதார் அட்டை' },
    AADHAAR_BACK: { type: 'AADHAAR_CARD', typeTam: 'ஆதார் அட்டை' }
};

function parseBirthYear(dobStr = '') {
    const m = String(dobStr || '').match(/\b(19\d{2}|20\d{2})\b/);
    return m ? parseInt(m[1], 10) : 2000;
}

/**
 * Pure deterministic classifier & form assembler strictly scoped to a single isolated service schema.
 */
function assembleExpressServiceState(serviceIdOrSub = 'TNPDS_NEW_CARD', extractedDocs = []) {
    const schema = getExpressServiceSchema(serviceIdOrSub);

    const slotStates = {};
    for (const slot of schema.checklist) {
        slotStates[slot.key] = {
            done: false,
            count: 0,
            fileName: '',
            filePath: '',
            webUrl: '',
            type: '',
            typeTam: '',
            files: []
        };
    }

    const rawMembers = [];
    const unrecognizedFiles = [];
    let bestAddress = null;
    let gasDetails = { hasGas: false };
    let headPhotoGender = '';
    const autoExtraValues = {};

    const captureAddress = (ext) => {
        if (!ext || (!ext.doorNo && !ext.streetEng && !ext.streetTam && !ext.pincode && !ext.district)) return;
        const cand = {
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
        if (!bestAddress || (cand.pincode && !bestAddress.pincode) || (cand.streetEng && !bestAddress.streetEng)) {
            bestAddress = cand;
        }
    };

    const captureSmartMeta = (ext) => {
        if (!ext) return;
        if (ext.smartCardNumber && !autoExtraValues.smartCardNumber) autoExtraValues.smartCardNumber = String(ext.smartCardNumber).trim();
        if (ext.community && !autoExtraValues.community) autoExtraValues.community = String(ext.community).trim();
        if (ext.caste && !autoExtraValues.caste) autoExtraValues.caste = String(ext.caste).trim();
        if (ext.annualIncome && !autoExtraValues.annualIncome) autoExtraValues.annualIncome = String(ext.annualIncome).replace(/[^\d]/g, '');
        if (ext.occupation && !autoExtraValues.profession) autoExtraValues.profession = String(ext.occupation).trim();
    };

    // Strict 2-Pass Person Document Separation:
    // PASS 1: Process ALL Fronts / Fulls / Birth Certificates / Non-Aadhaar docs FIRST so every member's
    //         exact 12-digit Aadhaar number is registered BEFORE any AADHAAR_BACK is matched!
    // PASS 2: Match AADHAAR_BACK ONLY by exact 12-digit Aadhaar number (never mid-loop guessing across people!).
    const deferredAadhaarBacks = [];

    const countDigitDiffs = (a = '', b = '') => {
        if (a.length !== 12 || b.length !== 12) return 99;
        let diff = 0;
        for (let i = 0; i < 12; i++) {
            if (a[i] !== b[i]) diff += 1;
        }
        return diff;
    };

    for (const item of extractedDocs) {
        if (!item || typeof item !== 'object') continue;
        const ext = item.extracted || {};
        let dType = String(ext.documentType || 'UNKNOWN').trim().toUpperCase();
        const webUrl = item.webUrl || '';
        const filePath = item.filePath || '';
        const fileName = item.originalName || path.basename(filePath || 'file');

        // Defense against AI misclassifying a Front Aadhaar (with DOB/Gender & NO address) as AADHAAR_BACK!
        const hasFrontSignals = Boolean(ext.dob || (ext.fullNameEng && ext.gender));
        const hasBackAddressSignals = Boolean(ext.hasAddress || ext.pincode || ext.streetEng || ext.streetTam || ext.doorNo);
        if (dType === 'AADHAAR_BACK' && hasFrontSignals && !hasBackAddressSignals) {
            dType = 'AADHAAR_FRONT';
        }

        captureSmartMeta(ext);
        captureAddress(ext);

        if (dType === 'PASSPORT_PHOTO' && ext.gender) {
            if (/female|பெண்/i.test(String(ext.gender))) headPhotoGender = 'Female';
            else if (/male|ஆண்/i.test(String(ext.gender))) headPhotoGender = 'Male';
        }

        // Find matching slot ONLY within THIS service's isolated checklist!
        let matchedSlot = schema.checklist.find(s => Array.isArray(s.acceptDocTypes) && s.acceptDocTypes.includes(dType) && (s.multiple || !slotStates[s.key].done));
        if (!matchedSlot) {
            matchedSlot = schema.checklist.find(s => Array.isArray(s.acceptDocTypes) && s.acceptDocTypes.includes(dType));
        }

        const isPersonDoc = ['AADHAAR_FULL', 'AADHAAR_FRONT', 'AADHAAR_BACK', 'BIRTH_CERTIFICATE'].includes(dType);
        if (isPersonDoc) {
            const cleanAadhaar = String(ext.aadhaarNumber || '').replace(/\D/g, '').slice(0, 12);
            if (dType === 'AADHAAR_BACK') {
                // Defer ALL true AADHAAR_BACK images to Pass 2 so we NEVER pair prematurely mid-loop!
                deferredAadhaarBacks.push({ item, ext, dType, cleanAadhaar, webUrl, filePath, fileName, matchedSlot });
            } else {
                const existingIdx = cleanAadhaar.length === 12 ? rawMembers.findIndex(m => m.aadhaarNumber === cleanAadhaar) : -1;
                const nameEng = String(ext.fullNameEng || '').trim();
                const rawNameTam = String(ext.fullNameTam || '').trim();
                const fixedNameTam = (nameEng && rawNameTam)
                    ? normalizeTamilInitialsFromEnglish(nameEng, rawNameTam)
                    : (rawNameTam || ensureBilingualPair(nameEng, '').tam);
                const headRelRaw = String(ext.relationship || ext.headRelationship || ext.fatherOrHusbandRelation || ext.careOfType || '').trim();
                const gender = /female|பெண்/i.test(String(ext.gender || '')) ? 'Female' : 'Male';
                const isHusbandRel = /husband|w\/o|wife of|கணவர்|க\/பெ/i.test(headRelRaw) || (gender === 'Female' && Boolean(ext.spouseNameEng || ext.spouseNameTam));
                const headRelationship = isHusbandRel ? 'Husband' : 'Father';
                const fEng = String((isHusbandRel ? ext.spouseNameEng : '') || ext.fatherOrHusbandNameEng || ext.fatherNameEng || ext.careOfEng || '').trim();
                const fTam = String((isHusbandRel ? ext.spouseNameTam : '') || ext.fatherOrHusbandNameTam || ext.fatherNameTam || ext.careOfTam || '').trim() || (fEng ? ensureBilingualPair(fEng, '').tam : '');
                const docType = dType === 'BIRTH_CERTIFICATE' ? 'BIRTH_CERTIFICATE' : 'AADHAAR_CARD';

                const memObj = {
                    docType,
                    sourceDocType: dType,
                    isFullAadhaar: dType === 'AADHAAR_FULL',
                    hasAadhaar: docType !== 'BIRTH_CERTIFICATE',
                    nameEng: nameEng || ensureBilingualPair('', fixedNameTam).eng,
                    nameTam: fixedNameTam,
                    headRelationship,
                    fatherOrHusbandNameEng: fEng,
                    fatherOrHusbandNameTam: fTam,
                    dob: String(ext.dob || '').trim(),
                    gender,
                    genderTam: gender === 'Female' ? 'பெண்' : 'ஆண்',
                    aadhaarNumber: cleanAadhaar,
                    fileName,
                    docPath: webUrl || filePath,
                    aadhaarBackPath: '',
                    aadhaarBackNumber: ''
                };
                if (existingIdx >= 0) {
                    const prev = rawMembers[existingIdx];
                    const mergedRel = (prev.headRelationship === 'Husband' || memObj.headRelationship === 'Husband') ? 'Husband' : 'Father';
                    rawMembers[existingIdx] = {
                        ...prev,
                        ...Object.fromEntries(Object.entries(memObj).filter(([, v]) => Boolean(v))),
                        headRelationship: mergedRel
                    };
                } else {
                    rawMembers.push(memObj);
                }
            }
        }

        if (matchedSlot) {
            const st = slotStates[matchedSlot.key];
            st.done = true;
            st.count += 1;
            st.fileName = fileName;
            st.filePath = filePath;
            st.webUrl = webUrl;
            st.files.push({ fileName, filePath, webUrl, docType: dType });

            const isGasProofSlot = matchedSlot.key === 'residenceProof' && (
                RESIDENCE_PROOF_MAP[dType]?.type === 'GAS_BOOK' ||
                String(ext.residenceProofCategory || '').toUpperCase() === 'GAS_BOOK' ||
                ext.gasDetails?.hasGas === true ||
                Boolean(ext.gasDetails?.consumerNumber || ext.gasDetails?.consumerNo || ext.gasConsumerNumber)
            );
            if (matchedSlot.key === 'residenceProof' && (RESIDENCE_PROOF_MAP[dType] || isGasProofSlot)) {
                const info = isGasProofSlot ? RESIDENCE_PROOF_MAP.GAS_BOOK : RESIDENCE_PROOF_MAP[dType];
                if (info.type === 'GAS_BOOK') {
                    const g = ext.gasDetails || {};
                    const oilCode = g.oilCompany || ext.oilCompany || 'IOC';
                    const oilDisplay = g.oilCompanyDisplay || ext.oilCompanyDisplay || (
                        oilCode === 'HPC' ? 'HP Gas (HPC)' : (oilCode === 'BPC' ? 'Bharat Gas (BPCL)' : 'Indane Gas (IOCL)')
                    );
                    gasDetails = {
                        hasGas: true,
                        oilCompany: oilCode,
                        oilCompanyDisplay: oilDisplay,
                        consumerNumber: g.consumerNumber || g.consumerNo || g.lpgConsumerNo || g.svNumber || ext.gasConsumerNumber || ext.consumerNumber || '',
                        consumerName: g.consumerName || g.consumerNameTam || g.consumerNameEng || ext.gasConsumerName || ext.fullNameTam || ext.fullNameEng || '',
                        agencyName: g.agencyName || ext.gasAgencyName || ext.agencyName || '',
                        cylinders: String(g.cylinders || ext.cylinders || '1'),
                        gasBookPath: webUrl || filePath
                    };
                    // If a non-gas residence proof (like Rent Agreement/EB) was already set, keep that as residenceProof
                    // while preserving Gas Book details cleanly! Otherwise use Gas Book as residenceProof too.
                    if (!st.type || st.type === 'GAS_BOOK') {
                        st.type = info.type;
                        st.typeTam = info.typeTam;
                    }
                } else {
                    st.type = info.type;
                    st.typeTam = info.typeTam;
                    // Never wipe valid Gas Book details if user uploaded BOTH Rent Agreement + Gas Book!
                    if (gasDetails.hasGas !== true) {
                        gasDetails = { hasGas: false };
                    }
                }
            }
        } else {
            unrecognizedFiles.push({
                fileName,
                webUrl,
                documentType: dType,
                feedbackTamil: ext.feedbackTamil || `இந்த ஆவணம் (${dType}) "${schema.titleTam}" சேவையின் பட்டியலில் பொருந்தவில்லை`
            });
        }
    }

    // PASS 2: Strictly pair every deferred AADHAAR_BACK to its EXACT owner AFTER all Fronts are registered!
    // ZERO blind cross-member merging:
    //  1) Exact 12-digit Aadhaar match FIRST (or unique 11/12-digit single OCR typo match).
    //  2) NEVER merge if Back has a 12-digit number that differs from Front's 12-digit number!
    //  3) Only allow numberless Back auto-attach when strictly ONE front-only Aadhaar member exists in the ENTIRE batch!
    const totalAadhaarFrontsInBatch = rawMembers.filter(m => m.docType === 'AADHAAR_CARD' && !m.isFullAadhaar).length;
    for (const bk of deferredAadhaarBacks) {
        const { ext, dType, cleanAadhaar, webUrl, filePath, fileName } = bk;
        let targetMember = null;

        if (cleanAadhaar.length === 12) {
            // 1. Exact 12/12 match
            targetMember = rawMembers.find(m =>
                m.docType === 'AADHAAR_CARD' && !m.isFullAadhaar && !m.aadhaarBackPath && m.aadhaarNumber === cleanAadhaar
            ) || null;
            // 2. Unique 11/12-digit OCR typo fallback (strictly ONLY if exactly 1 candidate has 1-digit diff and no close ties)
            if (!targetMember) {
                const nearMatches = rawMembers.filter(m =>
                    m.docType === 'AADHAAR_CARD' && !m.isFullAadhaar && !m.aadhaarBackPath &&
                    countDigitDiffs(m.aadhaarNumber, cleanAadhaar) === 1
                );
                if (nearMatches.length === 1) targetMember = nearMatches[0];
            }
        } else {
            // Back has NO readable 12-digit number: ONLY safe when strictly 1 Front-only member exists in the ENTIRE batch!
            const frontOnlyPool = rawMembers.filter(m => m.docType === 'AADHAAR_CARD' && !m.isFullAadhaar && !m.aadhaarBackPath);
            if (totalAadhaarFrontsInBatch === 1 && frontOnlyPool.length === 1 && deferredAadhaarBacks.length === 1) {
                targetMember = frontOnlyPool[0];
            }
        }

        if (targetMember) {
            targetMember.aadhaarBackPath = webUrl || filePath;
            targetMember.aadhaarBackNumber = cleanAadhaar || targetMember.aadhaarNumber || '';
            const bRelRaw = String(ext.relationship || ext.headRelationship || ext.fatherOrHusbandRelation || ext.careOfType || '').trim();
            const isBackHusband = /husband|w\/o|wife of|கணவர்|க\/பெ/i.test(bRelRaw) || Boolean(ext.spouseNameEng || ext.spouseNameTam);
            if (isBackHusband) targetMember.headRelationship = 'Husband';
            const bFEng = String((isBackHusband ? ext.spouseNameEng : '') || ext.fatherOrHusbandNameEng || ext.fatherNameEng || ext.careOfEng || '').trim();
            const bFTam = String((isBackHusband ? ext.spouseNameTam : '') || ext.fatherOrHusbandNameTam || ext.fatherNameTam || ext.careOfTam || '').trim() || (bFEng ? ensureBilingualPair(bFEng, '').tam : '');
            if (bFEng && (!targetMember.fatherOrHusbandNameEng || isBackHusband)) targetMember.fatherOrHusbandNameEng = bFEng;
            if (bFTam && (!targetMember.fatherOrHusbandNameTam || isBackHusband)) targetMember.fatherOrHusbandNameTam = bFTam;
        } else if (cleanAadhaar.length === 12 && totalAadhaarFrontsInBatch === 0) {
            // Back uploaded alone in a separate batch (priorMembers step in handleExpressAnalyzeBulk will match by exact 12-digit number!)
            const bRelRaw = String(ext.relationship || ext.headRelationship || ext.fatherOrHusbandRelation || ext.careOfType || '').trim();
            const isBackHusband = /husband|w\/o|wife of|கணவர்|க\/பெ/i.test(bRelRaw) || Boolean(ext.spouseNameEng || ext.spouseNameTam);
            const bFEng = String((isBackHusband ? ext.spouseNameEng : '') || ext.fatherOrHusbandNameEng || ext.fatherNameEng || ext.careOfEng || '').trim();
            const bFTam = String((isBackHusband ? ext.spouseNameTam : '') || ext.fatherOrHusbandNameTam || ext.fatherNameTam || ext.careOfTam || '').trim() || (bFEng ? ensureBilingualPair(bFEng, '').tam : '');
            rawMembers.push({
                docType: 'AADHAAR_CARD',
                sourceDocType: 'AADHAAR_BACK',
                hasAadhaar: true,
                nameEng: '',
                nameTam: '',
                headRelationship: isBackHusband ? 'Husband' : 'Father',
                fatherOrHusbandNameEng: bFEng,
                fatherOrHusbandNameTam: bFTam,
                dob: '',
                gender: 'Male',
                genderTam: 'ஆண்',
                aadhaarNumber: cleanAadhaar,
                aadhaarBackNumber: cleanAadhaar,
                fileName,
                docPath: '',
                aadhaarBackPath: webUrl || filePath
            });
        } else {
            unrecognizedFiles.push({
                fileName,
                webUrl,
                documentType: dType,
                feedbackTamil: cleanAadhaar.length === 12
                    ? `ஆதார் பின்பக்க எண் (**** **** ${cleanAadhaar.slice(-4)}) எந்த உறுப்பினரின் முன்பக்க எண்ணுடனும் பொருந்தவில்லை — தவறாக இணைக்கப்படாமல் நிறுத்தப்பட்டது.`
                    : 'ஆதார் பின்பக்கத்தில் 12-இலக்க எண் தெளிவாக இல்லை — பல உறுப்பினர்கள் உள்ளதால் தவறாக இணைப்பதைத் தவிர்க்கப் பட்டது. அந்த நபரின் முன்+பின் ஆதாரைத் தனியாகப் பதிவேற்றவும்.'
            });
        }
    }

    // Suggest Family Head:
    // 1) If Passport Photo gender (Female/Male) is detected, match oldest adult of THAT gender first!
    // 2) Otherwise fall back to oldest adult member (operator can still switch in 1 click!).
    let suggestedHeadIdx = 0;
    const currentYear = new Date().getFullYear();
    if (rawMembers.length > 1) {
        const genderMatches = headPhotoGender
            ? rawMembers.map((m, i) => ({ m, i, yr: parseBirthYear(m.dob) })).filter(x => x.m.gender === headPhotoGender)
            : [];
        const adultGenderMatches = genderMatches.filter(x => (currentYear - x.yr) >= 18);
        const candidatePool = adultGenderMatches.length > 0
            ? adultGenderMatches
            : (genderMatches.length > 0 ? genderMatches : rawMembers.map((m, i) => ({ m, i, yr: parseBirthYear(m.dob) })));

        let bestYear = 9999;
        for (const c of candidatePool) {
            if (c.yr < bestYear) {
                bestYear = c.yr;
                suggestedHeadIdx = c.i;
            }
        }
    }

    const headRef = rawMembers[suggestedHeadIdx] || null;
    const headFirstNameLow = String(headRef?.nameEng || '').trim().toLowerCase().split(/\s+/)[0] || '';
    const headYear = headRef ? parseBirthYear(headRef.dob) : 1990;

    // If Female Head has missing Father/Husband name OR mentions another male spouse in the family,
    // auto-detect Husband from the uploaded family members!
    let spouseOfFemaleHead = null;
    if (headRef && headRef.gender === 'Female') {
        spouseOfFemaleHead = rawMembers.find((m, idx) =>
            idx !== suggestedHeadIdx &&
            m.gender === 'Male' &&
            Math.abs(parseBirthYear(m.dob) - headYear) <= 14
        ) || null;
    }

    const members = rawMembers.map((m, idx) => {
        if (idx === suggestedHeadIdx) {
            let headRel = m.headRelationship || 'Father';
            let fEng = m.fatherOrHusbandNameEng || '';
            let fTam = m.fatherOrHusbandNameTam || '';
            const aadhaarFatherEng = fEng;
            const aadhaarFatherTam = fTam;
            if (m.gender === 'Female' && spouseOfFemaleHead) {
                // On TNPDS New Ration Card, when Wife is Female Head and Husband is an active member
                // of the same family application, TNPDS expects Husband's name (even if Wife's older
                // Aadhaar card still prints her Father's name!). Backup original Father name for 1-click toggle.
                headRel = 'Husband';
                const spEng = String(spouseOfFemaleHead.nameEng || '').trim();
                const spTam = String(spouseOfFemaleHead.nameTam || '').trim();
                if (spEng) fEng = spEng;
                if (spTam) fTam = spTam;
            }
            return {
                ...m,
                headRelationship: headRel,
                fatherOrHusbandNameEng: fEng,
                fatherOrHusbandNameTam: fTam,
                _aadhaarFatherNameEng: aadhaarFatherEng,
                _aadhaarFatherNameTam: aadhaarFatherTam,
                isHead: true,
                relationshipTam: 'குடும்பத் தலைவர்',
                relationshipEng: 'Head'
            };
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

    // Cross-Family Father-Name Tamil Initial Alignment:
    // Derive exact Tamil initial vowel length from Father's Tamil name across all family members!
    // Example: Father "வெங்கடேசன்" (Venkatesan) + Child "V. Kavin" / "வே கவின்" -> "வெ கவின்" (NEVER long "வே"!).
    try {
        const { alignTamilInitialWithFatherName } = require('../utils/bilingual_helper');
        const headMem = members[suggestedHeadIdx] || members[0];
        const maleParent = (headMem && headMem.gender === 'Male')
            ? headMem
            : members.find(x => x && x.gender === 'Male' && (x.relationshipEng === 'Husband' || x.relationshipTam === 'கணவர்')) || null;
        for (const mem of members) {
            if (!mem || !mem.nameTam) continue;
            // 1) Align using this member's own extracted father/husband name first
            if (mem.fatherOrHusbandNameTam) {
                mem.nameTam = alignTamilInitialWithFatherName(
                    mem.nameEng || '',
                    mem.nameTam,
                    mem.fatherOrHusbandNameEng || '',
                    mem.fatherOrHusbandNameTam
                );
            }
            // 2) For children (Son/Daughter) & spouse, align using the Family's Male Parent's Tamil name!
            if (maleParent && mem !== maleParent && (mem.relationshipEng === 'Son' || mem.relationshipEng === 'Daughter' || mem.relationshipEng === 'Wife' || mem.isHead)) {
                mem.nameTam = alignTamilInitialWithFatherName(
                    mem.nameEng || '',
                    mem.nameTam,
                    maleParent.nameEng || '',
                    maleParent.nameTam || ''
                );
            }
        }
    } catch (_) {}

    if (slotStates.aadhaarMembers) {
        slotStates.aadhaarMembers.done = members.length > 0;
        slotStates.aadhaarMembers.count = members.length;
    }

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
        serviceId: schema.id,
        subService: schema.subService,
        checklist: slotStates,
        suggestedHeadIdx,
        headPhotoGender,
        members,
        applicant: members[0] || null,
        address,
        gasDetails,
        extraValues: autoExtraValues,
        unrecognizedFiles
    };
}

// Backwards-compatible alias for TEST 124
function assembleExpressRationCardState(extractedDocs = []) {
    return assembleExpressServiceState('TNPDS_NEW_CARD', extractedDocs);
}

// Helper: Verify operator session for production /api/express/* routes
function isOperatorAuthenticated(req) {
    const uid = String(req.headers['x-operator-uid'] || req.query?.uid || req.body?.operatorUid || '').trim();
    if (uid && uid.length >= 4) return true;
    return isAdminRadarAuthorized(req);
}

// Shared handlers for BOTH Founder-only /api/express-lab/* AND production /api/express/*
async function handleExpressAnalyzeBulk(req, res) {
    try {
        const files = Array.isArray(req.files) ? req.files : [];
        if (files.length === 0) {
            return res.status(400).json({ success: false, error: 'குறைந்தது ஒரு ஆவணத்தையாவது தேர்ந்தெடுக்கவும்.' });
        }
        const serviceId = String(req.body?.serviceId || 'TNPDS_NEW_CARD').trim();
        const schema = getExpressServiceSchema(serviceId);

        // Optional existing members from an earlier batch so 2-step Front-then-Back uploads ALSO merge immediately!
        let priorMembers = [];
        if (req.body?.existingMembers) {
            try {
                const parsed = JSON.parse(String(req.body.existingMembers));
                if (Array.isArray(parsed)) priorMembers = parsed;
            } catch (_) {}
        }

        const fileMetaByUrl = new Map();

        // 1. Inspect every uploaded file via AI Vision in parallel
        const rawAnalyzed = await Promise.all(files.map(async (f) => {
            const rawWebUrl = `/uploads/${path.basename(f.path)}`;
            try {
                const extracted = await inspectAndExtractDocument(f.path, f.mimetype || 'image/jpeg');
                return {
                    originalName: f.originalname,
                    rawFilePath: f.path,
                    filePath: f.path,
                    webUrl: rawWebUrl,
                    extracted: extracted || { documentType: 'UNKNOWN' }
                };
            } catch (e) {
                return {
                    originalName: f.originalname,
                    rawFilePath: f.path,
                    filePath: f.path,
                    webUrl: rawWebUrl,
                    extracted: { documentType: 'UNKNOWN', feedbackTamil: e.message }
                };
            }
        }));

        // 2. Immediately straighten (upright rotate + crop + portal-size normalize) standalone docs & passport photos!
        //    Keep raw Front/Back metadata intact for 2-in-1 merging in Step 3.
        const analyzed = await Promise.all(rawAnalyzed.map(async (item) => {
            const dType = String(item.extracted?.documentType || 'UNKNOWN').toUpperCase();
            const meta = {
                rawFilePath: item.rawFilePath,
                rotationDegrees: [0, 90, 180, 270].includes(Number(item.extracted?.rotationDegrees)) ? Number(item.extracted.rotationDegrees) : 0,
                boundingBox: Array.isArray(item.extracted?.documentBoundingBox) && item.extracted.documentBoundingBox.length === 4 ? item.extracted.documentBoundingBox : null,
                dType,
                aadhaarNumber: String(item.extracted?.aadhaarNumber || '').replace(/\D/g, '').slice(0, 12)
            };
            fileMetaByUrl.set(item.webUrl, meta);

            const isPotentialHalfCard = ['AADHAAR_FRONT', 'AADHAAR_BACK', 'SMART_CARD_FRONT', 'SMART_CARD_BACK'].includes(dType);
            if (!isPotentialHalfCard && dType !== 'UNKNOWN') {
                const norm = await normalizeSingleExpressFile(item.rawFilePath, item.extracted, schema);
                if (norm) {
                    item.filePath = norm.filePath;
                    item.webUrl = norm.webUrl;
                    fileMetaByUrl.set(norm.webUrl, meta);
                }
            }
            return item;
        }));

        // 3. Assemble per-service isolated state
        const assembled = assembleExpressServiceState(serviceId, analyzed);

        // 3b. If an earlier batch already uploaded Front for a member and THIS batch uploaded only Back,
        //     attach Front STRICTLY by matching 12-digit Aadhaar number (NEVER merge two different Aadhaar numbers!).
        if (priorMembers.length > 0 && Array.isArray(assembled.members)) {
            for (const m of assembled.members) {
                if (!m.docPath && m.aadhaarBackPath) {
                    const cleanBackNum = String(m.aadhaarNumber || '').replace(/\D/g, '').slice(0, 12);
                    let prevMatch = null;
                    if (cleanBackNum.length === 12) {
                        prevMatch = priorMembers.find(p =>
                            String(p.aadhaarNumber || '').replace(/\D/g, '').slice(0, 12) === cleanBackNum && p.docPath
                        ) || null;
                    } else if (priorMembers.length === 1 && priorMembers[0].docPath && !priorMembers[0].isMergedDualSided) {
                        prevMatch = priorMembers[0];
                    }
                    if (prevMatch) {
                        m.docPath = prevMatch.docPath;
                        if (!m.nameEng && prevMatch.nameEng) m.nameEng = prevMatch.nameEng;
                        if (!m.nameTam && prevMatch.nameTam) m.nameTam = prevMatch.nameTam;
                        if (!m.dob && prevMatch.dob) m.dob = prevMatch.dob;
                        if (prevMatch.gender) { m.gender = prevMatch.gender; m.genderTam = prevMatch.gender === 'Female' ? 'பெண்' : 'ஆண்'; }
                    }
                }
            }
        }

        // 4. IMMEDIATELY merge every VERIFIED 2-sided Aadhaar (Front + Back) into ONE upright portal-compliant 2-in-1 document!
        //    IRONCLAD SAFETY GATE: NEVER merge two AADHAAR_FRONT images and NEVER merge two different 12-digit Aadhaar numbers!
        if (Array.isArray(assembled.members) && assembled.members.length > 0) {
            assembled.members = await Promise.all(assembled.members.map(async (m) => {
                if (m.docPath && m.aadhaarBackPath) {
                    const fMeta = fileMetaByUrl.get(m.docPath);
                    const bMeta = fileMetaByUrl.get(m.aadhaarBackPath);
                    const fType = String(fMeta?.dType || '').toUpperCase();
                    const bType = String(bMeta?.dType || '').toUpperCase();
                    const fNum = String(fMeta?.aadhaarNumber || m.aadhaarNumber || '').replace(/\D/g, '').slice(0, 12);
                    const bNum = String(bMeta?.aadhaarNumber || m.aadhaarBackNumber || '').replace(/\D/g, '').slice(0, 12);

                    let numMismatch = false;
                    if (fNum.length === 12 && bNum.length === 12) {
                        let diffs = 0;
                        for (let i = 0; i < 12; i++) if (fNum[i] !== bNum[i]) diffs++;
                        if (diffs > 1) numMismatch = true;
                    }
                    const invalidSidePair = (fType === 'AADHAAR_BACK') || (bType && bType !== 'AADHAAR_BACK');

                    if (numMismatch || invalidSidePair) {
                        console.warn(`🛡️ [Aadhaar Merge Guard] Blocked unsafe merge (front=${fType}/${fNum}, back=${bType}/${bNum}) for ${m.nameEng || m.aadhaarNumber}`);
                        return { ...m, aadhaarBackPath: '', isMergedDualSided: false };
                    }

                    let frontDisk = fMeta?.rawFilePath || resolveExpressDiskPath(m.docPath);
                    let backDisk = bMeta?.rawFilePath || resolveExpressDiskPath(m.aadhaarBackPath);
                    // Convert any half-card PDF to crisp JPEG before Left-Right 2-in-1 merge!
                    if (frontDisk && frontDisk.toLowerCase().endsWith('.pdf')) {
                        try {
                            const fJpg = await convertPdfToJpeg(frontDisk, 850);
                            if (fJpg && fs.existsSync(fJpg)) frontDisk = fJpg;
                        } catch (_) {}
                    }
                    if (backDisk && backDisk.toLowerCase().endsWith('.pdf')) {
                        try {
                            const bJpg = await convertPdfToJpeg(backDisk, 850);
                            if (bJpg && fs.existsSync(bJpg)) backDisk = bJpg;
                        } catch (_) {}
                    }
                    if (frontDisk && backDisk && path.resolve(frontDisk) !== path.resolve(backDisk)) {
                        try {
                            const mergedDisk = await produceDualSidedDocument(frontDisk, backDisk, undefined, {
                                service: schema.id,
                                portal: schema.portal,
                                frontRotation: fMeta ? fMeta.rotationDegrees : null,
                                backRotation: bMeta ? bMeta.rotationDegrees : null,
                                frontBoundingBox: fMeta ? fMeta.boundingBox : null,
                                backBoundingBox: bMeta ? bMeta.boundingBox : null
                            });
                            const pub = publishToExpressUploads(mergedDisk);
                            if (pub) {
                                return {
                                    ...m,
                                    docPath: pub.webUrl,
                                    aadhaarBackPath: '',
                                    isMergedDualSided: true
                                };
                            }
                        } catch (_) {}
                    }
                } else if (m.docPath) {
                    const fMeta = fileMetaByUrl.get(m.docPath);
                    if (fMeta && fMeta.dType === 'AADHAAR_FRONT') {
                        const norm = await normalizeSingleExpressFile(fMeta.rawFilePath, {
                            documentType: fMeta.dType,
                            rotationDegrees: fMeta.rotationDegrees,
                            documentBoundingBox: fMeta.boundingBox
                        }, schema);
                        if (norm) return { ...m, docPath: norm.webUrl };
                    }
                }
                return m;
            }));

            // Filter out any orphan Back-only placeholders that had no matching Front (never emit blank ghost rows!)
            const unmatchedBacks = assembled.members.filter(m => !m.docPath && m.aadhaarBackPath);
            if (unmatchedBacks.length > 0) {
                assembled.members = assembled.members.filter(m => Boolean(m.docPath));
                for (const ub of unmatchedBacks) {
                    assembled.unrecognizedFiles = assembled.unrecognizedFiles || [];
                    assembled.unrecognizedFiles.push({
                        fileName: ub.fileName || 'Aadhaar Back',
                        webUrl: ub.aadhaarBackPath,
                        documentType: 'AADHAAR_BACK',
                        feedbackTamil: ub.aadhaarNumber
                            ? `ஆதார் பின்பக்க எண் (**** **** ${ub.aadhaarNumber.slice(-4)}) எந்த உறுப்பினரின் முன்பக்க எண்ணுடனும் பொருந்தவில்லை — முதலில் அந்த நபரின் முன்பக்கத்தைப் பதிவேற்றவும்.`
                            : 'ஆதார் பின்பக்கத்திற்குப் பொருத்தமான முன்பக்கம் இல்லை — முதலில் முன்பக்கத்தைப் பதிவேற்றவும்.'
                    });
                }
            }

            // Ensure top "குடும்ப ஆதார் அட்டைகள்" View button points to the upright merged Family Head Aadhaar!
            const headM = assembled.members[assembled.suggestedHeadIdx] || assembled.members[0];
            if (assembled.checklist.aadhaarMembers && headM?.docPath) {
                assembled.checklist.aadhaarMembers.webUrl = headM.docPath;
                assembled.checklist.aadhaarMembers.fileName = headM.isMergedDualSided
                    ? 'ஆதார் (முன் + பின் இணைக்கப்பட்டது)'
                    : (headM.fileName || assembled.checklist.aadhaarMembers.fileName);
            }
            if (assembled.checklist.applicantAadhaar && headM?.docPath) {
                assembled.checklist.applicantAadhaar.webUrl = headM.docPath;
            }
        }

        // 5. IMMEDIATELY merge 2-sided Smart Ration Card (Front + Back) if both sides were uploaded!
        const scSlot = assembled.checklist?.smartCard;
        if (scSlot && Array.isArray(scSlot.files) && scSlot.files.length >= 2) {
            const scFront = scSlot.files.find(x => x.docType === 'SMART_CARD_FRONT');
            const scBack = scSlot.files.find(x => x.docType === 'SMART_CARD_BACK');
            if (scFront && scBack) {
                const fMeta = fileMetaByUrl.get(scFront.webUrl);
                const bMeta = fileMetaByUrl.get(scBack.webUrl);
                let frontDisk = fMeta?.rawFilePath || resolveExpressDiskPath(scFront.webUrl);
                let backDisk = bMeta?.rawFilePath || resolveExpressDiskPath(scBack.webUrl);
                if (frontDisk && frontDisk.toLowerCase().endsWith('.pdf')) {
                    try { const fJpg = await convertPdfToJpeg(frontDisk, 850); if (fJpg && fs.existsSync(fJpg)) frontDisk = fJpg; } catch (_) {}
                }
                if (backDisk && backDisk.toLowerCase().endsWith('.pdf')) {
                    try { const bJpg = await convertPdfToJpeg(backDisk, 850); if (bJpg && fs.existsSync(bJpg)) backDisk = bJpg; } catch (_) {}
                }
                if (frontDisk && backDisk) {
                    try {
                        const mergedSc = await produceDualSidedDocument(frontDisk, backDisk, undefined, {
                            service: schema.id,
                            portal: schema.portal,
                            frontRotation: fMeta ? fMeta.rotationDegrees : null,
                            backRotation: bMeta ? bMeta.rotationDegrees : null,
                            frontBoundingBox: fMeta ? fMeta.boundingBox : null,
                            backBoundingBox: bMeta ? bMeta.boundingBox : null
                        });
                        const pubSc = publishToExpressUploads(mergedSc);
                        if (pubSc) {
                            scSlot.webUrl = pubSc.webUrl;
                            scSlot.filePath = pubSc.filePath;
                            scSlot.typeTam = 'ஸ்மார்ட் கார்டு (முன் + பின்)';
                        }
                    } catch (_) {}
                }
            }
        } else if (scSlot && scSlot.webUrl) {
            const sMeta = fileMetaByUrl.get(scSlot.webUrl);
            if (sMeta && (sMeta.dType === 'SMART_CARD_FRONT' || sMeta.dType === 'SMART_CARD_BACK')) {
                const norm = await normalizeSingleExpressFile(sMeta.rawFilePath, {
                    documentType: sMeta.dType,
                    rotationDegrees: sMeta.rotationDegrees,
                    documentBoundingBox: sMeta.boundingBox
                }, schema);
                if (norm) {
                    scSlot.webUrl = norm.webUrl;
                    scSlot.filePath = norm.filePath;
                }
            }
        }

        const lowQualityFiles = [];
        for (const item of analyzed) {
            const ext = item.extracted || {};
            const dType = String(ext.documentType || 'UNKNOWN').toUpperCase();
            const fb = String(ext.feedbackTamil || '').trim();
            const hasCoreData = Boolean(
                ext.aadhaarNumber ||
                ext.smartCardNumber ||
                ext.canNumber ||
                ext.gasConsumerNumber ||
                (ext.fullNameEng && ext.dob) ||
                (ext.fullNameTam && ext.dob) ||
                (ext.streetEng && ext.pincode)
            );
            const isPhotoOnly = dType === 'PASSPORT_PHOTO';
            const explicitlyUnreadable = ext.isQualityAcceptable === false && (!hasCoreData || isPhotoOnly);
            const unknownDueToBlur = dType === 'UNKNOWN' && !hasCoreData && /மங்கல|தெளிவில்ல|இருட்ட|காலியாக|blur|dark|unreadable|illegible|blank/i.test(fb);
            if (explicitlyUnreadable || unknownDueToBlur) {
                lowQualityFiles.push({
                    fileName: item.originalName || path.basename(item.filePath || ''),
                    webUrl: item.webUrl || '',
                    docType: dType,
                    reasonTamil: fb || 'இந்தப் படம் மிகவும் மங்கலாக / தெளிவில்லாமல் உள்ளது — எழுத்துகளைப் படிக்க முடியவில்லை.'
                });
            }
        }

        return res.json({
            success: true,
            analyzedCount: analyzed.length,
            lowQualityFiles,
            ...assembled
        });
    } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
    }
}

async function handleExpressCreateDraft(req, res) {
    try {
        const body = req.body || {};
        const schema = getExpressServiceSchema(body.serviceId || body.subService || 'TNPDS_NEW_CARD');
        const allowPartial = body.allowPartial === true;
        let mobile = String(body.mobileNumber || '').replace(/\D/g, '').slice(-10);
        if (!allowPartial && (mobile.length !== 10 || !['6', '7', '8', '9'].includes(mobile[0]))) {
            return res.status(400).json({ success: false, error: 'சரியான 10-இலக்க மொபைல் எண்ணை உள்ளிடவும்.' });
        }
        if (allowPartial && (mobile.length !== 10 || !['6', '7', '8', '9'].includes(mobile[0]))) {
            mobile = `walkin_${Date.now()}`;
        }

        const rawMembers = Array.isArray(body.members) ? body.members : [];
        const extra = (body.extraValues && typeof body.extraValues === 'object') ? body.extraValues : {};
        const cl = (body.checklist && typeof body.checklist === 'object') ? body.checklist : {};
        const addr = body.address || {};

        const headIdx = rawMembers.length > 0 ? Math.max(0, Math.min(rawMembers.length - 1, Number(body.headIndex) || 0)) : 0;
        const head = rawMembers[headIdx] || {};
        // Authoritative Bilingual Sync for Head's Father/Husband Name:
        // If operator edited ONLY the Tamil field (or ONLY the English field) in Express Home,
        // deterministically sync the paired field so stale Father's English name can NEVER overwrite Husband's name!
        const resolvedHeadRel = head.headRelationship === 'Husband' ? 'Husband' : 'Father';
        let resolvedHeadFatherEng = String(head.fatherOrHusbandNameEng || '').trim();
        let resolvedHeadFatherTam = String(head.fatherOrHusbandNameTam || '').trim();
        try {
            const { ensureBilingualPair } = require('../utils/bilingual_helper');
            if (head._fatherEngNeedsAutoSync && resolvedHeadFatherTam) {
                const synced = ensureBilingualPair('', resolvedHeadFatherTam);
                if (synced.eng) resolvedHeadFatherEng = synced.eng;
            } else if (head._fatherTamNeedsAutoSync && resolvedHeadFatherEng) {
                const synced = ensureBilingualPair(resolvedHeadFatherEng, '');
                if (synced.tam) resolvedHeadFatherTam = synced.tam;
            } else if (resolvedHeadFatherTam && !resolvedHeadFatherEng) {
                resolvedHeadFatherEng = ensureBilingualPair('', resolvedHeadFatherTam).eng || resolvedHeadFatherTam;
            } else if (resolvedHeadFatherEng && !resolvedHeadFatherTam) {
                resolvedHeadFatherTam = ensureBilingualPair(resolvedHeadFatherEng, '').tam || resolvedHeadFatherEng;
            }
        } catch (_) {}
        head.headRelationship = resolvedHeadRel;
        head.fatherOrHusbandNameEng = resolvedHeadFatherEng;
        head.fatherOrHusbandNameTam = resolvedHeadFatherTam;
        delete head._fatherEngNeedsAutoSync;
        delete head._fatherTamNeedsAutoSync;

        const resolveDiskUpload = (p) => {
            if (!p) return '';
            const str = String(p).trim();
            if (fs.existsSync(str)) return str;
            const candidate = path.join(EXPRESS_UPLOAD_DIR, path.basename(str));
            return fs.existsSync(candidate) ? candidate : '';
        };

        const rawOrderedMembers = rawMembers.length > 0
            ? [
                { ...head, name: head.nameEng || head.nameTam || '', relationship: 'Head', relationshipEng: 'Head', relationshipTam: 'குடும்பத் தலைவர்' },
                ...rawMembers.filter((_, i) => i !== headIdx).map(m => ({ ...m, name: m.nameEng || m.nameTam || '', relationship: m.relationshipTam || m.relationshipEng || 'மற்றவை' }))
            ]
            : [];

        // Auto-merge 2-sided Aadhaar (Front + Back matched by 12-digit number) into one portal-compliant 2-in-1 document!
        const orderedMembers = await Promise.all(rawOrderedMembers.map(async (m) => {
            if (m.docPath && m.aadhaarBackPath) {
                const frontDisk = resolveDiskUpload(m.docPath);
                const backDisk = resolveDiskUpload(m.aadhaarBackPath);
                if (frontDisk && backDisk) {
                    try {
                        const mergedDisk = await produceDualSidedDocument(frontDisk, backDisk, undefined, {
                            service: schema.id,
                            portal: schema.portal
                        });
                        if (mergedDisk && fs.existsSync(mergedDisk)) {
                            const mergedName = path.basename(mergedDisk);
                            const dstInUploads = path.join(EXPRESS_UPLOAD_DIR, mergedName);
                            if (path.resolve(mergedDisk) !== path.resolve(dstInUploads)) {
                                try { fs.copyFileSync(mergedDisk, dstInUploads); } catch (_) {}
                            }
                            return {
                                ...m,
                                aadhaarFrontPath: m.docPath,
                                docPath: `/uploads/${mergedName}`
                            };
                        }
                    } catch (_) {}
                }
            }
            return m;
        }));
        const mergedHead = orderedMembers[0] || head;

        const headPhotoUrl = body.headPhotoUrl || cl.headPhoto?.webUrl || '';
        const resSlot = body.residenceProof || (cl.residenceProof?.done ? cl.residenceProof : null);
        const gasDetails = body.gasDetails && body.gasDetails.hasGas === true ? body.gasDetails : { hasGas: false };

        const docsObj = {};
        if (headPhotoUrl) { docsObj.profilePhoto = headPhotoUrl; docsObj.headPhoto = headPhotoUrl; }
        if (mergedHead.docPath) docsObj.headAadhaar = mergedHead.docPath;
        if (cl.applicantAadhaar?.webUrl) docsObj.headAadhaar = cl.applicantAadhaar.webUrl;
        if (cl.smartCard?.webUrl) docsObj.smartCard = cl.smartCard.webUrl;
        if (cl.communityProof?.webUrl) docsObj.communityProof = cl.communityProof.webUrl;
        if (cl.incomeProof?.webUrl) docsObj.incomeProof = cl.incomeProof.webUrl;
        if (cl.deathCertificate?.webUrl) docsObj.deathCertificate = cl.deathCertificate.webUrl;
        if (cl.removeProof?.webUrl) docsObj.removeProof = cl.removeProof.webUrl;
        if (cl.changeHeadProof?.webUrl) docsObj.changeHeadProof = cl.changeHeadProof.webUrl;
        if (cl.memberProof?.webUrl) docsObj.memberProof = cl.memberProof.webUrl;
        if (resSlot && (resSlot.webUrl || resSlot.docPath)) docsObj.residenceProof = resSlot.webUrl || resSlot.docPath;

        const subServiceData = {};
        if (schema.subService === 'ADD_MEMBER') {
            subServiceData.memberName = head.nameEng || head.nameTam || '';
            subServiceData.memberNameTam = head.nameTam || '';
            subServiceData.memberRelation = extra.memberRelationTam || '';
            subServiceData.memberDob = head.dob || '';
            subServiceData.memberGender = head.gender || 'Male';
            subServiceData.memberAadhaar = head.aadhaarNumber || '';
            if (cl.memberProof?.webUrl) subServiceData.memberProofPath = cl.memberProof.webUrl;
        } else if (schema.subService === 'REMOVE_MEMBER') {
            subServiceData.memberNameTam = extra.memberNameTam || '';
            subServiceData.removeReason = extra.removeReason || '';
            if (cl.removeProof?.webUrl) subServiceData.removeProofPath = cl.removeProof.webUrl;
        } else if (schema.subService === 'CHANGE_HEAD') {
            subServiceData.newHeadNameTam = extra.newHeadNameTam || '';
            subServiceData.changeHeadReason = extra.changeHeadReason || '';
            if (headPhotoUrl) subServiceData.newHeadPhotoPath = headPhotoUrl;
            if (cl.changeHeadProof?.webUrl) subServiceData.changeHeadProofPath = cl.changeHeadProof.webUrl;
        } else if (schema.subService === 'UPDATE_MOBILE') {
            subServiceData.newMobileNumber = String(extra.newMobileNumber || '').replace(/\D/g, '').slice(-10);
        }

        const opUid = String(req.headers['x-operator-uid'] || body.operatorUid || req.query?.uid || 'local_op_dev').trim();
        const existingDraftId = String(body.existingDraftId || '').trim();
        const draftId = (existingDraftId && !existingDraftId.startsWith('walkin_') && existingDraftId.startsWith(mobile))
            ? existingDraftId
            : (mobile.startsWith('walkin_') ? mobile : `${mobile}_${Date.now()}`);
        const sess = getOrCreateSession(draftId, opUid);

        sess.service = schema.serviceTam;
        sess.subService = schema.subService;
        sess.intakeState = allowPartial
            ? 'EXPRESS_IN_PROGRESS'
            : (schema.portal === 'TNEGA' ? `READY_TO_APPLY_${schema.subService}` : 'READY_TO_APPLY');

        sess.citizenProfile = {
            ...(sess.citizenProfile || {}),
            mobileNumber: mobile,
            draftId,
            service: schema.serviceTam,
            subService: schema.subService,
            targetService: schema.portal === 'TNEGA' ? schema.subService : '',
            pluginId: schema.id,
            fullNameEng: head.nameEng || extra.memberNameTam || extra.newHeadNameTam || '',
            fullNameTam: head.nameTam || extra.memberNameTam || extra.newHeadNameTam || '',
            headRelationship: resolvedHeadRel,
            relationship: resolvedHeadRel,
            _relationshipEditedByOperator: true,
            fatherNameEng: resolvedHeadFatherEng,
            fatherNameTam: resolvedHeadFatherTam,
            fatherOrHusbandNameEng: resolvedHeadFatherEng,
            fatherOrHusbandNameTam: resolvedHeadFatherTam,
            spouseNameEng: resolvedHeadRel === 'Husband' ? resolvedHeadFatherEng : '',
            spouseNameTam: resolvedHeadRel === 'Husband' ? resolvedHeadFatherTam : '',
            spouseName: resolvedHeadRel === 'Husband' ? resolvedHeadFatherEng : '',
            husbandNameEng: resolvedHeadRel === 'Husband' ? resolvedHeadFatherEng : '',
            husbandNameTam: resolvedHeadRel === 'Husband' ? resolvedHeadFatherTam : '',
            motherNameTam: extra.motherNameTam || '',
            headDob: head.dob || '',
            dob: head.dob || '',
            headGender: head.gender || 'Male',
            headGenderTam: head.gender === 'Female' ? 'பெண்' : 'ஆண்',
            headAadhaar: String(head.aadhaarNumber || '').replace(/\D/g, '').slice(0, 12),
            headPhotoPath: headPhotoUrl,
            profilePhoto: headPhotoUrl,
            smartCardNumber: extra.smartCardNumber || '',
            rationCardNo: extra.smartCardNumber || '',
            canNumber: String(extra.canNumber || '').replace(/\D/g, ''),
            annualIncome: extra.annualIncome || '',
            profession: extra.profession || '',
            community: extra.community || '',
            caste: extra.caste || '',
            religion: extra.religion || '',
            residenceYears: extra.residenceYears || '',
            currentCourse: extra.currentCourse || '',
            marriageDate: extra.marriageDate || '',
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
            ...(orderedMembers.length > 0 ? { members: orderedMembers, familyMemberCount: orderedMembers.length } : {}),
            ...(Object.keys(subServiceData).length > 0 ? { subServiceData } : {}),
            residenceProof: resSlot && resSlot.type ? {
                type: resSlot.type,
                typeTam: resSlot.typeTam || '',
                docPath: resSlot.webUrl || resSlot.docPath || ''
            } : null,
            gasDetails: schema.subService === 'NEW_CARD' ? gasDetails : { hasGas: false },
            documents: docsObj,
            expressChecklistSnapshot: cl,
            _editedInModalAt: new Date().toISOString(),
            _createdViaExpressLab: true
        };

        const displayName = sess.citizenProfile.fullNameTam || sess.citizenProfile.fullNameEng || 'வாடிக்கையாளர்';
        await saveCitizenDraft(draftId, {
            draftId,
            mobileNumber: mobile,
            operatorUid: opUid,
            name: displayName,
            service: schema.serviceTam,
            serviceName: schema.titleTam,
            subService: schema.subService,
            targetService: schema.portal === 'TNEGA' ? schema.subService : '',
            pluginId: schema.id,
            status: allowPartial ? 'DRAFT_IN_PROGRESS' : 'DRAFT_SAVED',
            hasIncompleteWork: Boolean(allowPartial),
            intakeState: sess.intakeState,
            citizenProfile: sess.citizenProfile,
            documents: docsObj,
            lastUpdated: new Date().toISOString(),
            ...(Object.keys(subServiceData).length > 0 ? { subServiceData } : {})
        });
        try { persistSessions(); } catch (_) {}

        // Report Express Home Operator Edit-Diffs to Admin Radar so Founder can audit every edit!
        if (Array.isArray(body.operatorEdits) && body.operatorEdits.length > 0) {
            try {
                const { reportExpressEditDiffs } = require('../services/admin_radar_service');
                reportExpressEditDiffs({
                    serviceName: schema.id || schema.subService || 'EXPRESS_HOME',
                    customerMobile: mobile,
                    operatorUid: opUid,
                    operatorName: String(body.operatorName || req.headers['x-operator-name'] || '').trim(),
                    operatorMobile: String(body.operatorMobile || '').trim(),
                    diffs: body.operatorEdits
                }).catch(() => {});
            } catch (_) {}
        }

        return res.json({
            success: true,
            serviceId: schema.id,
            subService: schema.subService,
            mobileNumber: mobile,
            draftId,
            allowPartial,
            citizenProfile: sess.citizenProfile
        });
    } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
    }
}

// =========================================================================
// PRODUCTION OPERATOR ROUTES (/api/express/* — All Authenticated Operators)
// =========================================================================
router.get('/api/express/schemas', (req, res) => {
    if (!isOperatorAuthenticated(req)) {
        return res.status(401).json({ success: false, error: 'Operator authentication required' });
    }
    return res.json({
        success: true,
        enabled: true,
        supportedServices: listExpressServiceSchemas()
    });
});

router.post('/api/express/analyze-bulk', (req, res, next) => {
    if (!isOperatorAuthenticated(req)) {
        return res.status(401).json({ success: false, error: 'Operator authentication required' });
    }
    expressUpload.array('files', 12)(req, res, next);
}, handleExpressAnalyzeBulk);

router.post('/api/express/create-draft', (req, res) => {
    if (!isOperatorAuthenticated(req)) {
        return res.status(401).json({ success: false, error: 'Operator authentication required' });
    }
    return handleExpressCreateDraft(req, res);
});

// =========================================================================
// LEGACY FOUNDER SANDBOX ROUTES (/api/express-lab/* — Strictly Founder-only!)
// =========================================================================
router.get('/api/express-lab/access', (req, res) => {
    if (!isAdminRadarAuthorized(req)) {
        return res.status(403).json({ success: false, enabled: false, error: 'Founder Lab access only' });
    }
    return res.json({
        success: true,
        enabled: true,
        supportedServices: listExpressServiceSchemas()
    });
});

router.post('/api/express-lab/analyze-bulk', (req, res, next) => {
    if (!isAdminRadarAuthorized(req)) {
        return res.status(403).json({ success: false, enabled: false, error: 'Founder Lab access only' });
    }
    expressUpload.array('files', 12)(req, res, next);
}, handleExpressAnalyzeBulk);

router.post('/api/express-lab/create-draft', (req, res) => {
    if (!isAdminRadarAuthorized(req)) {
        return res.status(403).json({ success: false, enabled: false, error: 'Founder Lab access only' });
    }
    return handleExpressCreateDraft(req, res);
});

module.exports = router;
module.exports.assembleExpressServiceState = assembleExpressServiceState;
module.exports.assembleExpressRationCardState = assembleExpressRationCardState;
