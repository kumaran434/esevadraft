const fs = require('fs');
const path = require('path');
const { normalizeOilCompanyCode, applyExtractedGasDetails, stripAppendedGuardianName } = require('../../services/profile_helpers');
const { inspectAndExtractDocument } = require('../../../ai_document_extractor');
const { produceCompliantDocument, produceDualSidedDocument } = require('../../../photo_studio');
const { validateUploadedDocument } = require('../../services/document_validator');
const {
    extractAndNormalizePhoto,
    extractAndNormalizeHeadAadhaar,
    extractAndNormalizeGenericDoc,
    hydrateBase64DocCache
} = require('../../services/doc_upload_primitives');

async function processEditModalUpload({ sess, docType, uploadedFile, memberIndex = 0, targetMobile, intendedProofType = '' }) {
    let optimizedPath = uploadedFile.path;
    let extractedData = null;

    if (docType === 'headPhoto' || docType === 'profilePhoto') {
        ({ optimizedPath, extractedData } = await extractAndNormalizePhoto(sess, uploadedFile));
    } else if (docType === 'headAadhaar' || docType === 'headAadhaarFront' || docType === 'headAadhaarBack') {
        ({ optimizedPath, extractedData } = await extractAndNormalizeHeadAadhaar(sess, docType, uploadedFile, { updateMembersZero: true }));
    } else if (docType === 'memberAadhaar' || docType === 'memberAadhaarFront' || docType === 'memberAadhaarBack') {
        const isBackSide = (docType === 'memberAadhaarBack');
        let extractedMember = null;
        try {
            extractedMember = await inspectAndExtractDocument(uploadedFile.path, { skipFaceExtraction: true, isAddMember: true });
        } catch (_) {}

        try {
            optimizedPath = await produceCompliantDocument(uploadedFile.path, {
                service: 'TNPDS_NEW_CARD',
                portal: 'TNPDS',
                boundingBox: extractedMember?.documentBoundingBox
            });
        } catch (_) {
            optimizedPath = uploadedFile.path;
        }

        const fKey = `memberAadhaarFront_${memberIndex}`;
        const bKey = `memberAadhaarBack_${memberIndex}`;
        const cleanExtractedAadh = String(extractedMember?.aadhaarNumber || '').replace(/\D/g, '');
        const explicitAadhaar = intendedProofType === 'AADHAAR_CARD' || isBackSide || cleanExtractedAadh.length === 12;
        const isBirthCertDoc = intendedProofType === 'BIRTH_CERTIFICATE'
            ? true
            : (!explicitAadhaar && extractedMember?.documentType === 'BIRTH_CERTIFICATE');
        sess.tempUploads = sess.tempUploads || {};
        sess.citizenProfile.documents = sess.citizenProfile.documents || {};

        if (isBackSide) {
            sess.tempUploads[bKey] = optimizedPath;
            sess.citizenProfile.documents[bKey] = optimizedPath;
            if (memberIndex === 0) sess.tempUploads.memberAadhaarBack = optimizedPath;
        } else {
            sess.tempUploads[fKey] = optimizedPath;
            sess.citizenProfile.documents[fKey] = optimizedPath;
            if (isBirthCertDoc || (uploadedFile.path || '').toLowerCase().endsWith('.pdf')) {
                delete sess.tempUploads[bKey];
                delete sess.citizenProfile.documents[bKey];
            }
            if (memberIndex === 0) sess.tempUploads.memberAadhaarFront = optimizedPath;
        }

        const mFront = memberIndex > 0
            ? (sess.tempUploads[fKey] || sess.citizenProfile.documents[fKey] || (!isBackSide ? optimizedPath : (sess.citizenProfile.members?.[memberIndex]?.docPath || null)))
            : (sess.tempUploads[fKey] || sess.tempUploads.memberAadhaarFront || (!isBackSide ? optimizedPath : (sess.citizenProfile.members?.[memberIndex]?.docPath || null)));
        const mBack = memberIndex > 0
            ? (sess.tempUploads[bKey] || sess.citizenProfile.documents[bKey] || (isBackSide ? optimizedPath : null))
            : (sess.tempUploads[bKey] || sess.tempUploads.memberAadhaarBack || (isBackSide ? optimizedPath : null));

        if (!isBirthCertDoc && mFront && mBack && mFront !== mBack && fs.existsSync(mFront) && fs.existsSync(mBack)) {
            try {
                const mergedPdf = await produceDualSidedDocument(mFront, mBack, undefined, { service: 'TNPDS_NEW_CARD', portal: 'TNPDS' });
                if (mergedPdf && fs.existsSync(mergedPdf)) optimizedPath = mergedPdf;
            } catch (_) {}
        }

        sess.citizenProfile.members = Array.isArray(sess.citizenProfile.members) ? sess.citizenProfile.members : [];
        if (memberIndex >= 0 && !sess.citizenProfile.members[memberIndex]) {
            sess.citizenProfile.members[memberIndex] = {};
        }
        const targetMem = sess.citizenProfile.members[memberIndex];
        if (targetMem) {
            targetMem.docPath = optimizedPath;
            targetMem.docType = isBirthCertDoc ? 'BIRTH_CERTIFICATE' : 'AADHAAR_CARD';
            targetMem.proofType = isBirthCertDoc ? 'BIRTH_CERTIFICATE' : 'AADHAAR_CARD';
            targetMem.hasAadhaar = !isBirthCertDoc;
            if (isBirthCertDoc) {
                targetMem.birthCertificatePath = optimizedPath;
                targetMem.aadhaarNumber = '';
            } else {
                delete targetMem.birthCertificatePath;
            }
        }
        sess.citizenProfile.documents[`memberDoc_${memberIndex}`] = optimizedPath;
        if (memberIndex > 0) sess.citizenProfile.documents[`memberAadhaar${memberIndex - 1}`] = optimizedPath;
        sess.tempUploads[`memberAadhaar_${memberIndex}`] = optimizedPath;

        if (memberIndex > 0 && optimizedPath && fs.existsSync(optimizedPath)) {
            try {
                const memB64 = fs.readFileSync(optimizedPath).toString('base64');
                sess.base64Docs = sess.base64Docs || {};
                sess.citizenProfile.base64Docs = sess.citizenProfile.base64Docs || {};
                const slotIdx = memberIndex - 1;
                const entry = {
                    name: path.basename(optimizedPath),
                    docType: isBirthCertDoc ? 'BIRTH_CERTIFICATE' : 'AADHAAR_CARD',
                    memberIdx: memberIndex,
                    base64: memB64
                };
                if (!Array.isArray(sess.base64Docs.memberAadhaarsBase64)) sess.base64Docs.memberAadhaarsBase64 = [];
                if (!Array.isArray(sess.citizenProfile.base64Docs.memberAadhaarsBase64)) sess.citizenProfile.base64Docs.memberAadhaarsBase64 = [];
                sess.base64Docs.memberAadhaarsBase64[slotIdx] = entry;
                sess.citizenProfile.base64Docs.memberAadhaarsBase64[slotIdx] = entry;
            } catch (_) {}
        }

        if (extractedMember && extractedMember.isQualityAcceptable !== false) {
            extractedData = extractedMember;
            if (targetMem) {
                if (extractedMember.fullNameTam) targetMem.nameTam = extractedMember.fullNameTam;
                if (extractedMember.fullNameEng) targetMem.nameEng = extractedMember.fullNameEng;
                const mEngGuards = [extractedMember.fatherNameEng, extractedMember.spouseNameEng, extractedMember.birthFatherNameEng].filter(Boolean);
                const mTamGuards = [extractedMember.fatherNameTam, extractedMember.spouseNameTam, extractedMember.birthFatherNameTam].filter(Boolean);
                if (targetMem.nameEng && mEngGuards.length > 0) {
                    targetMem.nameEng = stripAppendedGuardianName(targetMem.nameEng, mEngGuards);
                }
                if (targetMem.nameTam && mTamGuards.length > 0) {
                    targetMem.nameTam = stripAppendedGuardianName(targetMem.nameTam, mTamGuards);
                }
                if (extractedMember.dob) targetMem.dob = extractedMember.dob;
                if (extractedMember.gender) {
                    targetMem.gender = extractedMember.gender;
                    targetMem.genderTam = extractedMember.genderTam || (extractedMember.gender === 'Female' ? 'பெண்' : 'ஆண்');
                }
                if (isBirthCertDoc) {
                    targetMem.aadhaarNumber = '';
                } else if (cleanExtractedAadh.length === 12) {
                    targetMem.aadhaarNumber = cleanExtractedAadh;
                }
            }
        }
    } else if (docType === 'residenceProof' || docType === 'gasBook') {
        let extracted = null;
        try {
            extracted = await inspectAndExtractDocument(uploadedFile.path, { skipFaceExtraction: true });
        } catch (_) {}

        const validation = validateUploadedDocument('residenceProof', extracted);
        if (!validation.valid) {
            try { if (fs.existsSync(uploadedFile.path)) fs.unlinkSync(uploadedFile.path); } catch (_) {}
            const err = new Error(validation.errorTamil);
            err.status = 400;
            throw err;
        }

        try {
            optimizedPath = await produceCompliantDocument(uploadedFile.path, {
                service: 'TNPDS_NEW_CARD',
                portal: 'TNPDS',
                boundingBox: extracted?.documentBoundingBox
            });
        } catch (_) {
            optimizedPath = uploadedFile.path;
        }
        sess.tempUploads = sess.tempUploads || {};
        sess.citizenProfile.documents = sess.citizenProfile.documents || {};
        const frontKey = `${docType}Front`;
        const backKey = `${docType}Back`;
        if (!sess.tempUploads[frontKey]) sess.tempUploads[frontKey] = optimizedPath;
        if (sess.tempUploads[frontKey] && sess.tempUploads[backKey]) {
            try {
                const mergedPdf = await produceDualSidedDocument(sess.tempUploads[frontKey], sess.tempUploads[backKey], undefined, { service: 'TNPDS_NEW_CARD', portal: 'TNPDS' });
                if (mergedPdf && fs.existsSync(mergedPdf)) optimizedPath = mergedPdf;
            } catch (_) {}
        }
        sess.tempUploads.residenceProof = optimizedPath;
        sess.tempUploads.gasBook = optimizedPath;
        sess.citizenProfile.documents.gasBook = optimizedPath;
        sess.citizenProfile.documents.residenceProof = optimizedPath;
        sess.citizenProfile.gasDetails = { ...(sess.citizenProfile.gasDetails || {}), gasBookPath: optimizedPath, hasGas: true };
        sess.citizenProfile.residenceProof = { ...(sess.citizenProfile.residenceProof || {}), docPath: optimizedPath };

        try {
            const appDataUp = path.join(process.env.APPDATA || 'C:\\Users\\ADMIN\\AppData\\Roaming', 'esevadraft-desktop', 'data', 'uploads', targetMobile);
            const localDataUp = path.join(__dirname, '..', '..', '..', 'data', 'uploads', targetMobile);
            for (const d of [appDataUp, localDataUp]) {
                if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
                const ext = path.extname(optimizedPath) || '.jpg';
                const targetGasFile = path.join(d, `gas${ext}`);
                if (optimizedPath !== targetGasFile) fs.copyFileSync(optimizedPath, targetGasFile);
            }
        } catch (_) {}

        if (extracted) {
            const isGasDoc = docType === 'gasBook' ||
                extracted?.documentType === 'GAS_BOOK' ||
                extracted?.residenceProofCategory === 'GAS_BOOK' ||
                !!(extracted?.gasDetails?.consumerNumber);

            if (isGasDoc) {
                sess.citizenProfile.residenceProof.type = 'GAS_BOOK';
                sess.citizenProfile.residenceProof.typeTam = 'எரிவாயு நுகர்வோர் அட்டை';
            } else if (extracted.residenceProofCategory && extracted.residenceProofCategory !== 'NONE') {
                sess.citizenProfile.residenceProof.type = extracted.residenceProofCategory;
                if (extracted.residenceProofNameTamil) {
                    sess.citizenProfile.residenceProof.typeTam = extracted.residenceProofNameTamil;
                }
            }
            applyExtractedGasDetails(sess.citizenProfile, extracted, isGasDoc ? optimizedPath : null, isGasDoc);
            if (extracted.isQualityAcceptable !== false) extractedData = extracted;
        }
    } else {
        ({ optimizedPath, extractedData } = await extractAndNormalizeGenericDoc(sess, docType, uploadedFile));
    }

    const { b64, bName } = hydrateBase64DocCache(sess, docType, optimizedPath);
    if (b64 && (docType === 'residenceProof' || docType === 'gasBook')) {
        sess.base64Docs.gasBookBase64 = b64;
        sess.base64Docs.gasBookName = bName;
        sess.base64Docs.residenceProofBase64 = b64;
        sess.base64Docs.residenceProofName = bName;
        sess.citizenProfile.base64Docs.gasBookBase64 = b64;
        sess.citizenProfile.base64Docs.gasBookName = bName;
        sess.citizenProfile.base64Docs.residenceProofBase64 = b64;
        sess.citizenProfile.base64Docs.residenceProofName = bName;
    }

    return { optimizedPath, extractedData };
}

module.exports = {
    normalizeOilCompanyCode,
    applyExtractedGasDetails,
    processEditModalUpload
};
