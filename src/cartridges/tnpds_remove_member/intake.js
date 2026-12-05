const { handleFlow } = require('./flow');
const { runTnpdsSubserviceTurn } = require('../_tnpds_subservice_utils');
const { extractDocumentPersonNames } = require('../../../ai_document_extractor');

async function handleIntake(ctx, req, res) {
    return runTnpdsSubserviceTurn({
        ctx,
        req,
        res,
        handleFlowFn: handleFlow,
        customExtractFn: async (sess, uploadedFile) => {
            return extractDocumentPersonNames(uploadedFile.path, {
                reasonHint: sess?.subServiceData?.reason || ''
            });
        },
        onUploadedFn: async (sess, uploadedFile) => {
            sess.tempUploads = sess.tempUploads || {};
            sess.tempUploads.removeProof = uploadedFile.path;
        }
    });
}

module.exports = { handleIntake };
