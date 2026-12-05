const {
    extractAndNormalizePhoto,
    extractAndNormalizeSmartCard,
    extractAndNormalizeGenericDoc,
    hydrateBase64DocCache
} = require('../../services/doc_upload_primitives');

function extractChangeHeadProofFields(subServiceData, extracted) {
    if (!subServiceData || !extracted) return;
    if (extracted.fullNameEng && !subServiceData.newHeadName) subServiceData.newHeadName = extracted.fullNameEng;
}

async function processEditModalUpload({ sess, docType, uploadedFile }) {
    let optimizedPath = uploadedFile.path;
    let extractedData = null;

    if (docType === 'newHeadPhoto' || docType === 'profilePhoto' || docType === 'headPhoto') {
        ({ optimizedPath, extractedData } = await extractAndNormalizePhoto(sess, uploadedFile));
        sess.subServiceData = sess.subServiceData || {};
        sess.citizenProfile.subServiceData = sess.citizenProfile.subServiceData || {};
        sess.subServiceData.headPhoto = optimizedPath;
        sess.subServiceData.newHeadPhotoPath = optimizedPath;
        sess.citizenProfile.subServiceData.headPhoto = optimizedPath;
        sess.citizenProfile.subServiceData.newHeadPhotoPath = optimizedPath;
        sess.tempUploads = sess.tempUploads || {};
        sess.tempUploads.newHeadPhoto = optimizedPath;
        sess.citizenProfile.documents = sess.citizenProfile.documents || {};
        sess.citizenProfile.documents.newHeadPhoto = optimizedPath;
    } else if (docType === 'smartCard' || docType === 'smartCardFront' || docType === 'smartCardBack' || docType === 'rationCard' || docType === 'rationCardFront' || docType === 'rationCardBack') {
        ({ optimizedPath, extractedData } = await extractAndNormalizeSmartCard(sess, docType, uploadedFile));
    } else {
        ({ optimizedPath, extractedData } = await extractAndNormalizeGenericDoc(sess, docType, uploadedFile));
        sess.subServiceData = sess.subServiceData || {};
        sess.citizenProfile.subServiceData = sess.citizenProfile.subServiceData || {};
        sess.subServiceData.proofDocPath = optimizedPath;
        sess.subServiceData.supportingDoc = optimizedPath;
        sess.subServiceData.docPath = optimizedPath;
        sess.citizenProfile.subServiceData.proofDocPath = optimizedPath;
        sess.citizenProfile.subServiceData.supportingDoc = optimizedPath;
        sess.citizenProfile.subServiceData.docPath = optimizedPath;
        sess.tempUploads = sess.tempUploads || {};
        sess.tempUploads.changeHeadProof = optimizedPath;
        sess.citizenProfile.documents = sess.citizenProfile.documents || {};
        sess.citizenProfile.documents.changeHeadProof = optimizedPath;
        if (extractedData) {
            extractChangeHeadProofFields(sess.subServiceData, extractedData);
            extractChangeHeadProofFields(sess.citizenProfile.subServiceData, extractedData);
        }
    }

    hydrateBase64DocCache(sess, docType, optimizedPath);
    return { optimizedPath, extractedData };
}

module.exports = { extractChangeHeadProofFields, processEditModalUpload };
