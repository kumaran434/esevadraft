const fs = require('fs');
const path = require('path');
const storageService = require('../../services/storage_service');
const { saveCitizenProfile } = require('../../../database');
const { saveCitizenDraft } = require('../../../firestore_db');
const { inspectAndExtractDocument } = require('../../../ai_document_extractor');
const { produceCompliantDocument } = require('../../../photo_studio');
const { applyExtractedGasDetails } = require('../../services/profile_helpers');

const { persistSessions } = storageService;

async function handleResidenceProof(ctx, req, res) {
    const { text, uploadedFile, sess } = ctx;
    const activeMobile = ctx.targetMobile || sess.mobileNumber || sess.citizenProfile?.mobileNumber || storageService.getActiveMobile();
    const isDevReq = req.headers['x-dev-mode'] === 'true' || 
                     req.query?.dev === 'true' || 
                     (req.headers.host && (req.headers.host.includes('localhost') || req.headers.host.includes('127.0.0.1')));

    // STATE 10: RESIDENCE_PROOF_TYPE
    if (sess.intakeState === 'RESIDENCE_PROOF_TYPE') {
        sess.tempUploads = sess.tempUploads || {};
        sess.tempUploads.residenceProofType = text || 'எரிவாயு நுகர்வோர் அட்டை';
        sess.intakeState = 'RESIDENCE_PROOF_DOC';
        persistSessions();
        if (!uploadedFile) {
            sess.chatHistory.push({
                sender: 'bot',
                text: `📄 நீங்கள் தேர்ந்தெடுத்த சான்று: **${text}**\n\n` +
                      `தயவுசெய்து உங்கள் **${text}** ஆவணத்தின் புகைப்படம் அல்லது PDF-ஐப் பதிவேற்றவும்:\n\n` +
                      `💡 **ஏஐ ஆவண ஸ்கேனர்:** உங்கள் ஆவணத்தை அரசு ஏற்கும் மிகத் தெளிவான A4 PDF-ஆக (< 250 KB) எங்கள் AI மாற்றிவிடும்!`,
                actionRequired: 'upload',
                uploadPrompt: `${text} பதிவேற்றவும்`
            });
            res.json({ chatHistory: sess.chatHistory, citizenProfile: sess.citizenProfile, step: sess.intakeState });
            return true;
        }
    }

    // STATE 11: RESIDENCE_PROOF_DOC
    if (sess.intakeState === 'RESIDENCE_PROOF_DOC') {
        if (!uploadedFile) {
            if (text && text !== 'TRIGGER_FILE_UPLOAD') {
                sess.tempUploads = sess.tempUploads || {};
                sess.tempUploads.residenceProofType = text;
            }
            const curProofLabel = sess.tempUploads?.residenceProofType || 'குடியிருப்புச் சான்று';
            sess.chatHistory.push({
                sender: 'bot',
                text: `📄 தயவுசெய்து **${curProofLabel}** ஆவணத்தைப் பதிவேற்றவும்.`,
                actionRequired: 'upload',
                uploadPrompt: `${curProofLabel} ஆவணம் பதிவேற்றவும்`
            });
            res.json({ chatHistory: sess.chatHistory, citizenProfile: sess.citizenProfile, step: sess.intakeState });
            return true;
        }

        let extracted = null;
        try {
            extracted = await inspectAndExtractDocument(uploadedFile.path);
        } catch (err) {
            console.warn('[RESIDENCE_PROOF_DOC] AI extraction fallback:', err.message);
        }

        const { validateUploadedDocument } = require('../../services/document_validator');
        const validation = validateUploadedDocument('residenceProof', extracted);
        if (!validation.valid) {
            try { if (fs.existsSync(uploadedFile.path)) fs.unlinkSync(uploadedFile.path); } catch(_) {}
            const curProofLabel = sess.tempUploads?.residenceProofType || 'குடியிருப்புச் சான்று';
            sess.chatHistory.push({
                sender: 'bot',
                text: validation.errorTamil,
                actionRequired: 'upload',
                uploadPrompt: 'ஆவணத்தைப் பதிவேற்றவும் (Upload Document)',
                options: []
            });
            res.json({ chatHistory: sess.chatHistory, citizenProfile: sess.citizenProfile, step: sess.intakeState });
            return true;
        }

        const optDoc = await produceCompliantDocument(uploadedFile.path, { sess });
        const extTypeUp = String(extracted?.documentType || extracted?.residenceProofCategory || '').toUpperCase();
        const isGasDoc = extTypeUp.includes('GAS') ||
                         !!(extracted?.gasDetails?.consumerNumber) ||
                         String(sess.tempUploads?.residenceProofType || '').includes('எரிவாயு');
        let resolvedType = 'EB_BILL';
        let proofType = sess.tempUploads?.residenceProofType || '';
        if (isGasDoc) {
            resolvedType = 'GAS_BOOK';
            proofType = 'எரிவாயு நுகர்வோர் அட்டை (Gas Book)';
        } else if (extTypeUp.includes('TAX') || extTypeUp.includes('PROPERTY') || proofType.includes('சொத்து')) {
            resolvedType = 'PROPERTY_TAX';
            proofType = 'சொத்து வரி ரசீது (Property Tax)';
        } else if (extTypeUp.includes('RENT') || proofType.includes('வாடகை')) {
            resolvedType = 'RENTAL_AGREEMENT';
            proofType = 'வாடகை ஒப்பந்தம் (Rental Agreement)';
        } else if (extTypeUp.includes('WATER') || proofType.includes('குடிநீர்')) {
            resolvedType = 'WATER_TAX';
            proofType = 'குடிநீர் வரி ரசீது (Water Tax)';
        } else if (extTypeUp.includes('AADHAAR') || proofType.includes('ஆதார்')) {
            resolvedType = 'AADHAAR_CARD';
            proofType = 'ஆதார் அட்டை (Aadhaar Card)';
        } else {
            resolvedType = 'EB_BILL';
            proofType = proofType || 'மின் கட்டண ரசீது (EB Bill)';
        }

        sess.citizenProfile.residenceProof = {
            type: resolvedType,
            typeTam: proofType,
            docPath: optDoc
        };

        if (!sess.citizenProfile.documents) sess.citizenProfile.documents = {};
        if (!sess.tempUploads) sess.tempUploads = {};
        sess.citizenProfile.documents.residenceProof = optDoc;
        sess.tempUploads.residenceProof = optDoc;
        if (isGasDoc) {
            sess.citizenProfile.documents.gasBook = optDoc;
            sess.tempUploads.gasBook = optDoc;
        }

        let gasNotice = '';
        if (isGasDoc) {
            const normalizedGas = applyExtractedGasDetails(sess.citizenProfile, extracted, optDoc, true) || {};
            const coDisplay = normalizedGas.oilCompanyDisplay || 'Indane Gas (IOCL)';
            const consumerNo = normalizedGas.consumerNumber || '';
            const agency = normalizedGas.agencyName || '';
            const cylinders = normalizedGas.cylinders || '1';
            const consumerName = normalizedGas.consumerName || sess.citizenProfile.fullNameTam || '';

            if (consumerNo || agency) {
                gasNotice = `\n🔥 **எரிவாயு இணைப்பு விவரங்கள் (AI மூலம் துல்லியமாகப் பெறப்பட்டது):**\n` +
                    `• நிறுவனம்: **${coDisplay}**\n` +
                    `• ஏஜென்சி: **${agency || '—'}**\n` +
                    `• நுகர்வோர் எண் (LPG No): **${consumerNo || 'படிவத்தில் உள்ளிடவும்'}**\n` +
                    `• சிலிண்டர் எண்ணிக்கை: **${cylinders} சிலிண்டர்**\n` +
                    `• பதிவு பெற்றவர் பெயர்: **${consumerName}** ✅\n`;
            }
        } else {
            // Non-Gas Residence Proof (Rent Agreement, EB Bill, Property Tax, Water Tax, Aadhaar):
            // Explicitly mark hasGas: false and clear any stale gasBook doc so automation NEVER ticks Gas or injects fake defaults!
            sess.citizenProfile.gasDetails = { hasGas: false };
            if (sess.citizenProfile.documents && sess.citizenProfile.documents.gasBook) {
                delete sess.citizenProfile.documents.gasBook;
            }
            if (sess.tempUploads && sess.tempUploads.gasBook) {
                delete sess.tempUploads.gasBook;
            }
            if (sess.base64Docs) {
                delete sess.base64Docs.gasBookBase64;
                delete sess.base64Docs.gasBookName;
            }
            if (sess.citizenProfile.base64Docs) {
                delete sess.citizenProfile.base64Docs.gasBookBase64;
                delete sess.citizenProfile.base64Docs.gasBookName;
            }
            applyExtractedGasDetails(sess.citizenProfile, extracted, null, false);
        }

        try {
            if (fs.existsSync(optDoc)) {
                const b64 = fs.readFileSync(optDoc).toString('base64');
                const bName = path.basename(optDoc);
                sess.base64Docs = sess.base64Docs || {};
                sess.citizenProfile.base64Docs = sess.citizenProfile.base64Docs || {};
                sess.base64Docs.residenceProofBase64 = b64;
                sess.base64Docs.residenceProofName = bName;
                sess.citizenProfile.base64Docs.residenceProofBase64 = b64;
                sess.citizenProfile.base64Docs.residenceProofName = bName;
                if (isGasDoc) {
                    sess.base64Docs.gasBookBase64 = b64;
                    sess.base64Docs.gasBookName = bName;
                    sess.citizenProfile.base64Docs.gasBookBase64 = b64;
                    sess.citizenProfile.base64Docs.gasBookName = bName;
                }
            }
        } catch (_) {}

        sess.service = sess.service || 'ரேஷன் கார்டு';
        sess.subService = sess.subService || 'NEW_CARD';
        sess.targetService = null;
        if (sess.citizenProfile) {
            sess.citizenProfile.service = 'ரேஷன் கார்டு';
            sess.citizenProfile.subService = sess.subService;
            sess.citizenProfile.targetService = null;
        }
        sess.intakeState = 'AADHAAR_MOBILE_CONFIRM';
        saveCitizenProfile(activeMobile, sess.citizenProfile);
        if (activeMobile) {
            try {
                await saveCitizenDraft(activeMobile, {
                    operatorUid: sess.operatorUid || null,
                    operatorName: sess.operatorName || null,
                    operatorMobile: sess.operatorMobile || null,
                    service: sess.service,
                    subService: sess.subService,
                    targetService: null,
                    citizenProfile: sess.citizenProfile,
                    documents: sess.tempUploads || {},
                    base64Docs: sess.base64Docs || {},
                    chatHistory: sess.chatHistory || [],
                    intakeState: 'AADHAAR_MOBILE_CONFIRM',
                    step: sess.step || 'draft'
                });
            } catch (_) {}
        }
        persistSessions();
        sess.chatHistory.push({
            sender: 'bot',
            text: `✅ **குடியிருப்புச் சான்று அரசு A4 PDF-ஆக உகந்ததாக்கப்பட்டு சேமிக்கப்பட்டது!** 📄\n` +
                  gasNotice +
                  `\n⚠️ **படி 6/6: மிக முக்கியமான இறுதிச் சரிபார்ப்பு (Aadhaar Mobile Link Gate):**\n\n` +
                  `ரேஷன் கார்டு விண்ணப்பத்தில் சேர்க்கப்பட்டுள்ள **அனைத்து ${sess.citizenProfile.members.length} உறுப்பினர்களின் ஆதார் எண்களிலும்** மொபைல் எண் இணைக்கப்பட்டு நடைமுறையில் (Active) உள்ளதா?\n\n` +
                  `💡 **ஏன் இது மிக முக்கியம்?**\n` +
                  `தமிழ்நாடு அரசு இணையதளத்தில் ஒவ்வொரு உறுப்பினரைச் சேர்க்கும்போதும் அவர்களின் ஆதார் பதிவு எண்ணிற்கு **உடனடி SMS OTP** வரும். OTP தாமதமாகி நேரம் வீணாகாமல் இருக்க, அனைத்து உறுப்பினர்களின் கைபேசிகளும் உங்கள் அருகில் தயார் நிலையில் இருப்பது அவசியம்!\n\n` +
                  `உறுதிப்படுத்த கீழே உள்ள பொத்தானைத் தொடவும்:`,
            options: [
                { label: "✅ ஆம், அனைவருக்கும் ஆதார் மொபைல் எண் தயார்! (Confirm & Ready)", value: "CONFIRMED_AADHAAR_MOBILE" },
                { label: "🔄 விவரங்களை மறுபரிசீலனை செய்", value: "reset" }
            ]
        });
        res.json({ chatHistory: sess.chatHistory, citizenProfile: sess.citizenProfile, step: sess.intakeState });
        return true;
    }

    // STATE 12: AADHAAR_MOBILE_CONFIRM
    if (sess.intakeState === 'AADHAAR_MOBILE_CONFIRM') {
        sess.intakeState = 'READY_TO_APPLY';
        sess.step = 'READY';
        sess.service = sess.service || 'ரேஷன் கார்டு';
        sess.subService = sess.subService || 'NEW_CARD';
        sess.targetService = null;
        if (sess.citizenProfile) {
            sess.citizenProfile.service = 'ரேஷன் கார்டு';
            sess.citizenProfile.subService = sess.subService;
            sess.citizenProfile.targetService = null;
        }
        persistSessions();
        if (activeMobile) {
            saveCitizenDraft(activeMobile, {
                operatorUid: sess.operatorUid || null,
                operatorName: sess.operatorName || null,
                operatorMobile: sess.operatorMobile || null,
                service: sess.service,
                subService: sess.subService,
                targetService: null,
                citizenProfile: sess.citizenProfile,
                documents: sess.tempUploads || {},
                base64Docs: sess.base64Docs || {},
                chatHistory: sess.chatHistory || [],
                intakeState: 'READY_TO_APPLY',
                step: 'READY'
            }).catch(() => {});
        }

        let membersSummary = '';
        sess.citizenProfile.members.forEach((m, idx) => {
            membersSummary += `  ${idx + 1}. **${m.nameTam || m.nameEng}** (${m.relationshipTam || 'தலைவர்'}) | ஆதார்: ${(m.aadhaarNumber || '').replace(/(\d{4})/g, '$1 ').trim()} ✅\n`;
        });

        const hasGas = !!(sess.citizenProfile.gasDetails?.hasGas && sess.citizenProfile.gasDetails?.consumerNumber);
        const gasStatusLine = hasGas 
            ? `• 🔥 **எரிவாயு இணைப்பு (Gas):** உள்ளது (${sess.citizenProfile.gasDetails.oilCompanyDisplay || sess.citizenProfile.gasDetails.oilCompany || ''} - ${sess.citizenProfile.gasDetails.agencyName || ''} | நுகர்வோர் எண்: ${sess.citizenProfile.gasDetails.consumerNumber} | சிலிண்டர்: ${sess.citizenProfile.gasDetails.cylinders || '1'}) ✅\n`
            : `• 🔥 **எரிவாயு இணைப்பு (Gas):** ❌ குடும்பத்திற்கு எரிவாயு இணைப்பு இல்லை (அரசு TNPDS போர்ட்டலில் செக் பாக்ஸ் டிக் செய்யப்படாது)\n`;

        sess.chatHistory.push({
            sender: 'bot',
            text: `🎉 **அனைத்து விவரங்களும் 100% வெற்றிகரமாகச் சேகரிக்கப்பட்டு சரிபார்க்கப்பட்டன!** 🛡️\n\n` +
                  `📋 **விண்ணப்பத்தின் முழு சுருக்கம்:**\n` +
                  `• 👤 **குடும்பத் தலைவர்:** ${sess.citizenProfile.fullNameTam} (${sess.citizenProfile.fullNameEng})\n` +
                  `• 📸 **பாஸ்போர்ட் புகைப்படம்:** வெள்ளை பின்னணியுடன் தயார் ✅\n` +
                  `• 👥 **மொத்த உறுப்பினர்கள் (${sess.citizenProfile.members.length}):**\n${membersSummary}` +
                  `• 🏠 **முகவரி:** ${sess.citizenProfile.doorNo}, ${sess.citizenProfile.streetTam}, ${sess.citizenProfile.areaTam || ''} - ${sess.citizenProfile.pincode}\n` +
                  `• 📑 **குடியிருப்புச் சான்று:** ${sess.citizenProfile.residenceProof?.typeTam || 'ஆதார் / குடியிருப்புச் சான்று'} (அரசு A4 PDF தயார் ✅)\n` +
                  gasStatusLine +
                  `• 📱 **ரேஷன் கார்டு பதிவு எண்:** +91 ${sess.citizenProfile.mobileNumber}\n` +
                  `• 🔐 **ஆதார் OTP தயார்நிலை:** 100% உறுதி செய்யப்பட்டது ✅\n\n` +
                  `இப்போது தமிழ்நாடு அரசு TNPDS இணையதளத்தில் உங்கள் புதிய ரேஷன் கார்டை விண்ணப்பிக்கத் தொடங்குங்கள்!`,
            options: [
                { label: "🚀 TNPDS போர்ட்டலில் விண்ணப்பி (Submit to Portal)", value: "CONFIRM_SUBMIT" }
            ]
        });
        res.json({ chatHistory: sess.chatHistory, citizenProfile: sess.citizenProfile, step: sess.intakeState });
        return true;
    }

    return false;
}

module.exports = {
    handleResidenceProof
};
