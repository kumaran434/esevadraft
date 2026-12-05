const fs = require('fs');
const path = require('path');
const {
    extractAndNormalizePhoto,
    extractAndNormalizeHeadAadhaar,
    extractAndNormalizeSmartCard,
    extractAndNormalizeGenericDoc,
    hydrateBase64DocCache
} = require('./doc_upload_primitives');
const { getActiveUploadsDir } = require('./db/firestore_client');

/**
 * Pure Edit-Modal Document Upload Switchboard.
 * Zero service-specific branching: resolves the active service Cartridge and
 * delegates document validation, extraction, normalization and saving strictly
 * to that Cartridge's own `extractor.processEditModalUpload`.
 */
async function processUploadedDocument(sess, docType, uploadedFile, memberIndex = 0, targetMobile = '', intendedProofType = '') {
    if (!sess.citizenProfile) sess.citizenProfile = {};
    if (!sess.citizenProfile.documents) sess.citizenProfile.documents = {};
    if (!sess.tempUploads) sess.tempUploads = {};

    // Final Application Receipt / Official Government Certificate PDF:
    // Store losslessly verbatim in customer's permanent uploads folder (NEVER run OCR or crush resolution!)
    if (docType === 'finalApplicationPdf') {
        const safeKey = String(sess.draftId || targetMobile || 'citizen').replace(/[^a-zA-Z0-9_-]/g, '');
        const destDir = path.join(getActiveUploadsDir(), safeKey);
        if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
        const ext = path.extname(uploadedFile.originalname || uploadedFile.path || '.pdf') || '.pdf';
        const destPath = path.join(destDir, `finalApplicationPdf_${Date.now()}${ext}`);
        try {
            fs.copyFileSync(uploadedFile.path, destPath);
            if (uploadedFile.path !== destPath && fs.existsSync(uploadedFile.path)) {
                try { fs.unlinkSync(uploadedFile.path); } catch (_) {}
            }
        } catch (_) {
            // Fallback to uploadedFile.path if copy fails
        }
        const finalPath = fs.existsSync(destPath) ? destPath : uploadedFile.path;
        sess.tempUploads.finalApplicationPdf = finalPath;
        sess.citizenProfile.documents.finalApplicationPdf = finalPath;
        sess.citizenProfile.finalApplicationPdfPath = finalPath;
        hydrateBase64DocCache(sess, 'finalApplicationPdf', finalPath);
        let fileSizeKB = null;
        try {
            if (fs.existsSync(finalPath)) fileSizeKB = Number((fs.statSync(finalPath).size / 1024).toFixed(1));
        } catch (_) {}
        return { optimizedPath: finalPath, extractedData: null, fileSizeKB };
    }

    const { resolveCartridge, getCartridgeById } = require('../cartridges');
    let activeCart = resolveCartridge(sess);
    if ((!activeCart || activeCart.id !== 'TNPDS_NEW_CARD') && memberIndex >= 1 && docType.startsWith('memberAadhaar')) {
        activeCart = getCartridgeById('TNPDS_NEW_CARD') || activeCart;
    }

    let optimizedPath = uploadedFile.path;
    let extractedData = null;

    if (activeCart && activeCart.extractor && typeof activeCart.extractor.processEditModalUpload === 'function') {
        ({ optimizedPath, extractedData } = await activeCart.extractor.processEditModalUpload({
            sess,
            docType,
            uploadedFile,
            memberIndex,
            targetMobile,
            intendedProofType
        }));
    } else {
        // Pure pre-service Master Profile fallback (strictly no subServiceData / ration member rules)
        if (docType === 'headPhoto' || docType === 'profilePhoto') {
            ({ optimizedPath, extractedData } = await extractAndNormalizePhoto(sess, uploadedFile));
        } else if (docType === 'headAadhaar' || docType === 'headAadhaarFront' || docType === 'headAadhaarBack') {
            ({ optimizedPath, extractedData } = await extractAndNormalizeHeadAadhaar(sess, docType, uploadedFile, { updateMembersZero: false }));
        } else if (docType === 'smartCard' || docType === 'smartCardFront' || docType === 'smartCardBack' || docType === 'rationCard' || docType === 'rationCardFront' || docType === 'rationCardBack') {
            ({ optimizedPath, extractedData } = await extractAndNormalizeSmartCard(sess, docType, uploadedFile));
        } else {
            ({ optimizedPath, extractedData } = await extractAndNormalizeGenericDoc(sess, docType, uploadedFile));
        }
        hydrateBase64DocCache(sess, docType, optimizedPath);
    }

    let fileSizeKB = null;
    try {
        if (fs.existsSync(optimizedPath)) {
            fileSizeKB = Number((fs.statSync(optimizedPath).size / 1024).toFixed(1));
        }
    } catch (_) {}

    return { optimizedPath, extractedData, fileSizeKB };
}

module.exports = {
    processUploadedDocument
};
