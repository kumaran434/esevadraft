const { handleFlow } = require('./flow');
const { runTnpdsSubserviceTurn } = require('../_tnpds_subservice_utils');
const { extractDocumentPersonNames } = require('../../../ai_document_extractor');
const { produceCompliantPassportPhoto, produceCompliantDocument } = require('../../../photo_studio');

async function handleIntake(ctx, req, res) {
    const isPhotoStep = ctx?.sess?.intakeState === 'RATION_CHANGE_HEAD_PHOTO';

    // Universal Photo Studio Normalization:
    // Automatically face-crop, convert background to Pure White (#FFFFFF), and resize (< 250 KB HD 400x460)
    // BEFORE flow/sidebar/draft stores the path!
    if (ctx?.uploadedFile && ctx.uploadedFile.path) {
        try {
            if (isPhotoStep) {
                const studioPhoto = await produceCompliantPassportPhoto(ctx.uploadedFile.path, {
                    sess: ctx.sess,
                    service: 'TNPDS_CHANGE_HEAD'
                });
                if (studioPhoto) ctx.uploadedFile.path = studioPhoto;
            } else {
                const compliantDoc = await produceCompliantDocument(ctx.uploadedFile.path, {
                    sess: ctx.sess,
                    service: 'TNPDS_CHANGE_HEAD',
                    maxKb: 850
                });
                if (compliantDoc) ctx.uploadedFile.path = compliantDoc;
            }
        } catch (normErr) {
            console.warn('⚠️ [Change Head Normalize] Warning:', normErr.message);
        }
    }

    return runTnpdsSubserviceTurn({
        ctx,
        req,
        res,
        handleFlowFn: handleFlow,
        customExtractFn: async (sess, uploadedFile) => {
            if (isPhotoStep || sess?.intakeState === 'RATION_CHANGE_HEAD_PHOTO') {
                return null;
            }
            return extractDocumentPersonNames(uploadedFile.path, {
                reasonHint: sess?.subServiceData?.reason || 'Family Head Change'
            });
        },
        onUploadedFn: async (sess, uploadedFile) => {
            sess.tempUploads = sess.tempUploads || {};
            if (isPhotoStep) {
                sess.tempUploads.newHeadPhoto = uploadedFile.path;
                sess.tempUploads.profilePhoto = uploadedFile.path;
            } else {
                sess.tempUploads.changeHeadProof = uploadedFile.path;
                sess.tempUploads.headChangeProof = uploadedFile.path;
            }
        }
    });
}

module.exports = { handleIntake };
