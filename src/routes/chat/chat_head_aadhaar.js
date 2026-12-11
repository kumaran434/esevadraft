const fs = require('fs');
const path = require('path');
const storageService = require('../../services/storage_service');
const { updateHeadMember, isProfileDataComplete, applyExtractedAadhaarRelationsAndDob } = require('../../services/profile_helpers');
const { saveCitizenProfile } = require('../../../database');
const { getCitizenDraft, saveCitizenDraft } = require('../../../firestore_db');
const { inspectAndExtractDocument } = require('../../../ai_document_extractor');
const { produceCompliantDocument, produceDualSidedDocument } = require('../../../photo_studio');
const { resolveTnDistrict } = require('../../../tn_district_mapper');
const { hydrateBase64DocCache } = require('../../services/doc_upload_primitives');
const { resolveOrRestoreFile } = require('../../services/draft_file_restorer');

const { persistSessions } = storageService;

async function handleHeadAadhaar(ctx, req, res) {
    const { text, uploadedFile, sess } = ctx;
    const activeMobile = ctx.targetMobile || sess.mobileNumber || sess.citizenProfile?.mobileNumber || storageService.getActiveMobile();

    // STATE 4: HEAD_AADHAAR_FRONT
    if (sess.intakeState === 'HEAD_AADHAAR_FRONT') {
        if (!uploadedFile) {
            sess.chatHistory.push({
                sender: 'bot',
                text: `🪪 தயவுசெய்து குடும்பத் தலைவரின் **ஆதார் அட்டைப் புகைப்படத்தை (முன்பக்கம் அல்லது முழு ஆதார் அட்டை)** பதிவேற்றவும்.`,
                actionRequired: 'upload',
                uploadPrompt: 'ஆதார் அட்டை பதிவேற்றவும்'
            });
            res.json({ chatHistory: sess.chatHistory, citizenProfile: sess.citizenProfile, step: sess.intakeState });
            return true;
        }

        const extracted = await inspectAndExtractDocument(uploadedFile.path);

        if (extracted && extracted.isQualityAcceptable === false) {
            sess.chatHistory.push({
                sender: 'bot',
                text: `⚠️ **ஆதார் அட்டை தெளிவாக இல்லை (Document Not Clear):**\n\n` +
                      `${extracted.feedbackTamil || 'ஆவணத்தில் உள்ள எழுத்துக்கள் அல்லது விவரங்கள் மங்கலாக உள்ளன.'}\n\n` +
                      `🛑 அரசு TNPDS இணையதளத்தில் நிராகரிக்கப்படாமல் இருக்க, எழுத்துக்களும் எண்களும் தெளிவாகத் தெரியும்படி **தெளிவான ஆதார் ஆவணத்தை** மீண்டும் பதிவேற்றவும்:`,
                actionRequired: 'upload',
                uploadPrompt: 'தெளிவான ஆதார் பதிவேற்றவும்'
            });
            res.json({ chatHistory: sess.chatHistory, citizenProfile: sess.citizenProfile, step: sess.intakeState });
            return true;
        }

        const hasAddress = !!(extracted.hasAddress || extracted.doorNo || extracted.streetTam || extracted.streetEng || extracted.pincode);
        const isFullAadhaar = !!(extracted.isFullAadhaar || extracted.documentType === 'AADHAAR_FULL' || (hasAddress && (extracted.fullNameEng || extracted.fullNameTam || extracted.aadhaarNumber)));

        if (isFullAadhaar) {
            let fullPdf = await produceCompliantDocument(uploadedFile.path);
            if (!fullPdf || !fs.existsSync(fullPdf)) fullPdf = uploadedFile.path;
            sess.tempUploads = sess.tempUploads || {};
            sess.tempUploads.headAadhaar = fullPdf;
            sess.tempUploads.headAadhaarFront = uploadedFile.path;
            sess.tempUploads.headAadhaarFrontBoundingBox = extracted.documentBoundingBox || null;
            delete sess.tempUploads.headAadhaarBack;
            sess.citizenProfile.headAadhaarDocPath = fullPdf;
            sess.citizenProfile.documents = sess.citizenProfile.documents || {};
            sess.citizenProfile.documents.headAadhaar = fullPdf;
            sess.citizenProfile.documents.headAadhaarFront = uploadedFile.path;
            delete sess.citizenProfile.documents.headAadhaarBack;
            hydrateBase64DocCache(sess, 'headAadhaar', fullPdf);

            sess.citizenProfile.fullNameEng = extracted.fullNameEng || sess.citizenProfile.fullNameEng || '';
            sess.citizenProfile.fullNameTam = extracted.fullNameTam || sess.citizenProfile.fullNameTam || '';
            applyExtractedAadhaarRelationsAndDob(sess.citizenProfile, extracted);
            sess.citizenProfile.headGender = extracted.gender || 'Male';
            sess.citizenProfile.headGenderTam = extracted.gender === 'Female' ? 'பெண்' : 'ஆண்';
            sess.citizenProfile.headAadhaar = (extracted.aadhaarNumber && extracted.aadhaarNumber.length === 12) ? extracted.aadhaarNumber : (sess.citizenProfile.headAadhaar || '');
            sess.citizenProfile.doorNo = extracted.doorNo || sess.citizenProfile.doorNo || '';
            sess.citizenProfile.streetEng = extracted.streetEng || sess.citizenProfile.streetEng || '';
            sess.citizenProfile.streetTam = extracted.streetTam || sess.citizenProfile.streetTam || '';
            sess.citizenProfile.areaEng = extracted.areaEng || sess.citizenProfile.areaEng || '';
            sess.citizenProfile.areaTam = extracted.areaTam || sess.citizenProfile.areaTam || '';
            sess.citizenProfile.pincode = extracted.pincode || sess.citizenProfile.pincode || '';

            const fullAddrText = [
                sess.citizenProfile.doorNo,
                sess.citizenProfile.streetTam || sess.citizenProfile.streetEng,
                sess.citizenProfile.areaTam || sess.citizenProfile.areaEng,
                extracted.village || sess.citizenProfile.village,
                extracted.taluk || sess.citizenProfile.taluk,
                extracted.district || sess.citizenProfile.district
            ].filter(Boolean).join(' ');

            const resolvedLoc = resolveTnDistrict(
                extracted.district || sess.citizenProfile.district || '',
                extracted.taluk || sess.citizenProfile.taluk || '',
                extracted.village || sess.citizenProfile.village || '',
                extracted.pincode || sess.citizenProfile.pincode || '',
                fullAddrText
            );

            sess.citizenProfile.district = resolvedLoc.district || extracted.district || sess.citizenProfile.district || '';
            sess.citizenProfile.districtTam = resolvedLoc.districtTam || sess.citizenProfile.districtTam || sess.citizenProfile.district;
            sess.citizenProfile.taluk = resolvedLoc.taluk || extracted.taluk || sess.citizenProfile.taluk || '';
            sess.citizenProfile.talukTam = resolvedLoc.talukTam || sess.citizenProfile.talukTam || sess.citizenProfile.taluk;
            sess.citizenProfile.village = resolvedLoc.village || extracted.village || sess.citizenProfile.village || '';
            sess.citizenProfile.villageTam = resolvedLoc.villageTam || sess.citizenProfile.villageTam || sess.citizenProfile.village;
            if (resolvedLoc.areaEng && !sess.citizenProfile.areaEng) sess.citizenProfile.areaEng = resolvedLoc.areaEng;
            if (resolvedLoc.areaTam && !sess.citizenProfile.areaTam) sess.citizenProfile.areaTam = resolvedLoc.areaTam;

            updateHeadMember(sess.citizenProfile, fullPdf);
            if (activeMobile) saveCitizenProfile(activeMobile, sess.citizenProfile);

            const formattedAadhaar = (sess.citizenProfile.headAadhaar || '').replace(/(\d{4})/g, '$1 ').trim();
            sess.intakeState = 'HEAD_DETAILS_VERIFY';
            sess.chatHistory.push({
                sender: 'bot',
                text: `📄 **முழு ஆதார் அட்டை (முன்பக்கம் மற்றும் முகவரி இரண்டும் உள்ள ஆவணம்) வெற்றிகரமாகக் கண்டறியப்பட்டது!**\n\n` +
                      `💡 *ஒரே ஆவணத்தில் அனைத்து விவரங்களும் உள்ளதால், பின்பக்கத்தை மீண்டும் பதிவேற்றத் தேவையில்லை.* ✅\n\n` +
                      `💡 **ஆதார் பெயர் சரிபார்ப்பு:** வாடிக்கையாளர் பெயர் ஆதார் அட்டையின்படி **${sess.citizenProfile.fullNameTam || ''} (${sess.citizenProfile.fullNameEng || ''})** எனத் தானாகவே துல்லியமாகப் புதுப்பிக்கப்பட்டது! ✅\n\n` +
                      `🔍 **படி 2/6: ஆவணத்திலிருந்து பெறப்பட்ட விவரங்கள் (Verification & Spelling Check):**\n\n` +
                      `• 👤 **பெயர் (தமிழ்):** ${sess.citizenProfile.fullNameTam || '—'}\n` +
                      `• 🔤 **Name (English):** ${sess.citizenProfile.fullNameEng || '—'}\n` +
                      `• 👨‍👧 **தந்தை/கணவர் பெயர்:** ${sess.citizenProfile.fatherNameTam || '—'} (${sess.citizenProfile.fatherNameEng || '—'})\n` +
                      `• 🎂 **பிறந்த தேதி (DOB):** ${sess.citizenProfile.headDob || '—'}\n` +
                      `• ⚧️ **பாலினம் (Gender):** ${sess.citizenProfile.headGenderTam || '—'} (${sess.citizenProfile.headGender || '—'})\n` +
                      `• 🪪 **ஆதார் எண்:** ${formattedAadhaar || '—'}\n` +
                      `• 🏠 **முகவரி:** ${sess.citizenProfile.doorNo ? sess.citizenProfile.doorNo + ', ' : ''}${sess.citizenProfile.streetTam || sess.citizenProfile.streetEng || '—'}, ${sess.citizenProfile.pincode || '—'}\n` +
                      `• 🏛️ **மாவட்டம் / வட்டம் / கிராமம்:** ${[sess.citizenProfile.district, sess.citizenProfile.taluk, sess.citizenProfile.village].filter(Boolean).join(', ') || '—'}\n\n` +
                      `விவரங்கள் சரியாக இருந்தால் **'விவரங்கள் அனைத்தும் சரி'** என்பதைத் தொடரவும்:`,
                options: [
                    { label: "✅ விவரங்கள் அனைத்தும் சரி (All Correct - Continue)", value: "HEAD_DETAILS_CONFIRMED" },
                    { label: "✏️ விவரங்களைச் சரிபார் / திருத்து (Review / Edit Details)", value: "TRIGGER_EDIT_MODAL" }
                ]
            });
            persistSessions(activeMobile);
            if (activeMobile) {
                await saveCitizenDraft(activeMobile, {
                    operatorUid: sess.operatorUid || null,
                    operatorName: sess.operatorName || null,
                    operatorMobile: sess.operatorMobile || null,
                    service: sess.service || 'ரேஷன் கார்டு',
                    subService: sess.subService || 'NEW_CARD',
                    citizenProfile: sess.citizenProfile,
                    documents: sess.tempUploads || {},
                    base64Docs: sess.base64Docs || {},
                    tempUploads: sess.tempUploads || {},
                    chatHistory: sess.chatHistory || [],
                    intakeState: sess.intakeState,
                    targetMemberCount: sess.targetMemberCount,
                    step: sess.step || 'draft'
                }).catch(() => {});
            }
            res.json({ chatHistory: sess.chatHistory, citizenProfile: sess.citizenProfile, step: sess.intakeState, documents: sess.tempUploads || {} });
            return true;
        }

        sess.tempUploads = sess.tempUploads || {};
        sess.tempUploads.headAadhaarFront = uploadedFile.path;
        sess.tempUploads.headAadhaarFrontBoundingBox = extracted.documentBoundingBox || null;
        sess.citizenProfile.documents = sess.citizenProfile.documents || {};
        sess.citizenProfile.documents.headAadhaarFront = uploadedFile.path;
        hydrateBase64DocCache(sess, 'headAadhaarFront', uploadedFile.path);
        if (extracted.fullNameEng) sess.citizenProfile.fullNameEng = extracted.fullNameEng;
        if (extracted.fullNameTam) sess.citizenProfile.fullNameTam = extracted.fullNameTam;
        if (extracted.aadhaarNumber) sess.citizenProfile.headAadhaar = extracted.aadhaarNumber;
        if (extracted.dob) sess.citizenProfile.headDob = extracted.dob;
        if (extracted.gender) {
            sess.citizenProfile.headGender = extracted.gender;
            sess.citizenProfile.headGenderTam = extracted.gender === 'Female' ? 'பெண்' : 'ஆண்';
        }
        if (sess.citizenProfile.members && sess.citizenProfile.members.length > 0) {
            sess.citizenProfile.members[0].nameEng = sess.citizenProfile.fullNameEng;
            sess.citizenProfile.members[0].nameTam = sess.citizenProfile.fullNameTam;
            sess.citizenProfile.members[0].aadhaarNumber = sess.citizenProfile.headAadhaar;
            sess.citizenProfile.members[0].dob = sess.citizenProfile.headDob;
            sess.citizenProfile.members[0].gender = sess.citizenProfile.headGender;
            sess.citizenProfile.members[0].genderTam = sess.citizenProfile.headGenderTam;
        }
        if (activeMobile) saveCitizenProfile(activeMobile, sess.citizenProfile);

        sess.intakeState = 'HEAD_AADHAAR_BACK';
        const detectedFrontName = sess.citizenProfile.fullNameTam ? `${sess.citizenProfile.fullNameTam} (${sess.citizenProfile.fullNameEng})` : (sess.citizenProfile.fullNameEng || '');
        sess.chatHistory.push({
            sender: 'bot',
            text: `✅ **குடும்பத் தலைவர் ஆதார் முன்பக்கம் பெறப்பட்டது!**\n\n` +
                  (detectedFrontName ? `💡 **ஆதார் பெயர் சரிபார்ப்பு:** வாடிக்கையாளர் பெயர் ஆதார் அட்டையின்படி **${detectedFrontName}** எனத் தானாகவே புதுப்பிக்கப்பட்டது! ✅\n\n` : '') +
                  `🔄 **இது முன்பக்கம் மட்டுமே என்பதால், முகவரி மற்றும் தந்தை/கணவர் பெயர் உள்ள பின்பக்கத்தைப் (Back Side) பதிவேற்றவும்:**`,
            actionRequired: 'upload',
            uploadPrompt: 'ஆதார் பின்பக்கம் பதிவேற்றவும்'
        });
        persistSessions(activeMobile);
        if (activeMobile) {
            await saveCitizenDraft(activeMobile, {
                operatorUid: sess.operatorUid || null,
                operatorName: sess.operatorName || null,
                operatorMobile: sess.operatorMobile || null,
                service: sess.service || 'ரேஷன் கார்டு',
                subService: sess.subService || 'NEW_CARD',
                citizenProfile: sess.citizenProfile,
                documents: sess.tempUploads || {},
                base64Docs: sess.base64Docs || {},
                tempUploads: sess.tempUploads || {},
                chatHistory: sess.chatHistory || [],
                intakeState: sess.intakeState,
                targetMemberCount: sess.targetMemberCount,
                step: sess.step || 'draft'
            }).catch(() => {});
        }
        res.json({ chatHistory: sess.chatHistory, citizenProfile: sess.citizenProfile, step: sess.intakeState, documents: sess.tempUploads || {} });
        return true;
    }

    // STATE 5: HEAD_AADHAAR_BACK
    if (sess.intakeState === 'HEAD_AADHAAR_BACK') {
        if (!uploadedFile) {
            sess.chatHistory.push({
                sender: 'bot',
                text: `🔄 தயவுசெய்து குடும்பத் தலைவரின் ஆதார் அட்டையின் **பின்பக்கப் புகைப்படத்தைப்** பதிவேற்றவும்.`,
                actionRequired: 'upload',
                uploadPrompt: 'ஆதார் பின்பக்கம் பதிவேற்றவும்'
            });
            res.json({ chatHistory: sess.chatHistory, citizenProfile: sess.citizenProfile, step: sess.intakeState });
            return true;
        }

        sess.tempUploads = sess.tempUploads || {};
        sess.citizenProfile.documents = sess.citizenProfile.documents || {};
        sess.tempUploads.headAadhaarBack = uploadedFile.path;
        sess.citizenProfile.documents.headAadhaarBack = uploadedFile.path;
        let extractedBack = null;
        try {
            extractedBack = await inspectAndExtractDocument(uploadedFile.path, { skipFaceExtraction: true });
        } catch (_) {}

        sess.tempUploads.headAadhaarBackBoundingBox = extractedBack?.documentBoundingBox || null;

        let frontPath = sess.tempUploads.headAadhaarFront ||
            sess.citizenProfile.documents?.headAadhaarFront ||
            sess.draftData?.documents?.headAadhaarFront ||
            sess.draftData?.citizenProfile?.documents?.headAadhaarFront ||
            null;
        if ((!frontPath || !fs.existsSync(frontPath)) && activeMobile && !sess._isPureFreshSession) {
            try {
                const diskDraft = await getCitizenDraft(activeMobile);
                const cand = diskDraft?.documents?.headAadhaarFront || diskDraft?.citizenProfile?.documents?.headAadhaarFront || diskDraft?.tempUploads?.headAadhaarFront || null;
                const b64Front = diskDraft?.base64Docs?.headAadhaarFrontBase64 || sess.base64Docs?.headAadhaarFrontBase64 || null;
                const urlFront = diskDraft?.storageUrls?.headAadhaarFront || null;
                frontPath = await resolveOrRestoreFile(cand, b64Front, `${activeMobile}_headAadhaarFront`, urlFront);
            } catch (_) {}
        }

        let mergedPdf = null;
        if (frontPath && fs.existsSync(frontPath)) {
            try {
                mergedPdf = await produceDualSidedDocument(
                    frontPath,
                    sess.tempUploads.headAadhaarBack,
                    null,
                    {
                        sess,
                        frontBoundingBox: sess.tempUploads.headAadhaarFrontBoundingBox,
                        backBoundingBox: sess.tempUploads.headAadhaarBackBoundingBox,
                        backRotation: extractedBack?.rotationDegrees ?? null
                    }
                );
            } catch (mergeErr) {
                console.warn('[HEAD_AADHAAR_BACK] produceDualSidedDocument error:', mergeErr.message);
            }
            if (!mergedPdf || !fs.existsSync(mergedPdf) || fs.statSync(mergedPdf).size < 100) {
                try {
                    mergedPdf = await produceCompliantDocument(frontPath, {
                        sess,
                        boundingBox: sess.tempUploads.headAadhaarFrontBoundingBox
                    });
                } catch (_) {
                    mergedPdf = frontPath;
                }
            }
        }

        const extracted = extractedBack || (mergedPdf ? await inspectAndExtractDocument(mergedPdf).catch(() => ({})) : {}) || {};
        sess.citizenProfile.fullNameEng = extracted.fullNameEng || sess.citizenProfile.fullNameEng || '';
        sess.citizenProfile.fullNameTam = extracted.fullNameTam || sess.citizenProfile.fullNameTam || '';
        applyExtractedAadhaarRelationsAndDob(sess.citizenProfile, extracted);
        sess.citizenProfile.headGender = extracted.gender || sess.citizenProfile.headGender || 'Male';
        sess.citizenProfile.headGenderTam = (sess.citizenProfile.headGender === 'Female') ? 'பெண்' : 'ஆண்';
        sess.citizenProfile.headAadhaar = (extracted.aadhaarNumber && extracted.aadhaarNumber.length === 12) ? extracted.aadhaarNumber : (sess.citizenProfile.headAadhaar || '');
        sess.citizenProfile.doorNo = extracted.doorNo || sess.citizenProfile.doorNo || '';
        sess.citizenProfile.streetEng = extracted.streetEng || sess.citizenProfile.streetEng || '';
        sess.citizenProfile.streetTam = extracted.streetTam || sess.citizenProfile.streetTam || '';
        sess.citizenProfile.areaEng = extracted.areaEng || sess.citizenProfile.areaEng || '';
        sess.citizenProfile.areaTam = extracted.areaTam || sess.citizenProfile.areaTam || '';
        sess.citizenProfile.pincode = extracted.pincode || sess.citizenProfile.pincode || '';

        const fullBackAddrText = [
            sess.citizenProfile.doorNo,
            sess.citizenProfile.streetTam || sess.citizenProfile.streetEng,
            sess.citizenProfile.areaTam || sess.citizenProfile.areaEng,
            extracted.village || sess.citizenProfile.village,
            extracted.taluk || sess.citizenProfile.taluk,
            extracted.district || sess.citizenProfile.district
        ].filter(Boolean).join(' ');

        const resolvedBackLoc = resolveTnDistrict(
            extracted.district || sess.citizenProfile.district || '',
            extracted.taluk || sess.citizenProfile.taluk || '',
            extracted.village || sess.citizenProfile.village || '',
            extracted.pincode || sess.citizenProfile.pincode || '',
            fullBackAddrText
        );

        sess.citizenProfile.district = resolvedBackLoc.district || extracted.district || sess.citizenProfile.district || '';
        sess.citizenProfile.districtTam = resolvedBackLoc.districtTam || sess.citizenProfile.districtTam || sess.citizenProfile.district;
        sess.citizenProfile.taluk = resolvedBackLoc.taluk || extracted.taluk || sess.citizenProfile.taluk || '';
        sess.citizenProfile.talukTam = resolvedBackLoc.talukTam || sess.citizenProfile.talukTam || sess.citizenProfile.taluk;
        sess.citizenProfile.village = resolvedBackLoc.village || extracted.village || sess.citizenProfile.village || '';
        sess.citizenProfile.villageTam = resolvedBackLoc.villageTam || sess.citizenProfile.villageTam || sess.citizenProfile.village;
        if (resolvedBackLoc.areaEng && !sess.citizenProfile.areaEng) sess.citizenProfile.areaEng = resolvedBackLoc.areaEng;
        if (resolvedBackLoc.areaTam && !sess.citizenProfile.areaTam) sess.citizenProfile.areaTam = resolvedBackLoc.areaTam;

        if (!mergedPdf || !fs.existsSync(mergedPdf) || fs.statSync(mergedPdf).size < 100) {
            hydrateBase64DocCache(sess, 'headAadhaarBack', uploadedFile.path);
            if (activeMobile) saveCitizenProfile(activeMobile, sess.citizenProfile);
            sess.intakeState = 'HEAD_AADHAAR_FRONT';
            sess.chatHistory.push({
                sender: 'bot',
                text: `⚠️ **ஆதார் பின்பக்கம் பெறப்பட்டு விவரங்கள் எடுக்கப்பட்டன, ஆனால் முன்பக்க ஆதார் கோப்பு கிடைக்கவில்லை.**\n\n` +
                      `🛑 2-in-1 PDF உருவாக்க, தயவுசெய்து **குடும்பத் தலைவர் ஆதார் அட்டையின் முன்பக்கத்தை (Front Side)** மீண்டும் ஒருமுறை பதிவேற்றவும்:`,
                actionRequired: 'upload',
                uploadPrompt: 'ஆதார் முன்பக்கம் பதிவேற்றவும்'
            });
            persistSessions(activeMobile);
            if (activeMobile) {
                await saveCitizenDraft(activeMobile, {
                    operatorUid: sess.operatorUid || null,
                    operatorName: sess.operatorName || null,
                    operatorMobile: sess.operatorMobile || null,
                    service: sess.service || 'ரேஷன் கார்டு',
                    subService: sess.subService || 'NEW_CARD',
                    citizenProfile: sess.citizenProfile,
                    documents: sess.tempUploads || {},
                    base64Docs: sess.base64Docs || {},
                    tempUploads: sess.tempUploads || {},
                    chatHistory: sess.chatHistory || [],
                    intakeState: sess.intakeState,
                    targetMemberCount: sess.targetMemberCount,
                    step: sess.step || 'draft'
                }).catch(() => {});
            }
            res.json({ chatHistory: sess.chatHistory, citizenProfile: sess.citizenProfile, step: sess.intakeState, documents: sess.tempUploads || {} });
            return true;
        }

        sess.tempUploads.headAadhaar = mergedPdf;
        sess.tempUploads.headAadhaarFront = frontPath;
        sess.tempUploads.headAadhaarBack = uploadedFile.path;
        sess.citizenProfile.headAadhaarDocPath = mergedPdf;
        sess.citizenProfile.documents.headAadhaar = mergedPdf;
        sess.citizenProfile.documents.headAadhaarFront = frontPath;
        sess.citizenProfile.documents.headAadhaarBack = uploadedFile.path;
        hydrateBase64DocCache(sess, 'headAadhaar', mergedPdf);

        updateHeadMember(sess.citizenProfile, mergedPdf);
        if (activeMobile) saveCitizenProfile(activeMobile, sess.citizenProfile);

        const formattedAadhaar = (sess.citizenProfile.headAadhaar || '').replace(/(\d{4})/g, '$1 ').trim();
        sess.intakeState = 'HEAD_DETAILS_VERIFY';
        sess.chatHistory.push({
            sender: 'bot',
            text: `📄 **குடும்பத் தலைவர் ஆதார் அட்டை வெற்றிகரமாக 2-in-1 அரசு A4 PDF-ஆக இணைக்கப்பட்டது!**\n\n` +
                  `💡 **ஆதார் பெயர் சரிபார்ப்பு:** வாடிக்கையாளர் பெயர் ஆதார் அட்டையின்படி **${sess.citizenProfile.fullNameTam || ''} (${sess.citizenProfile.fullNameEng || ''})** எனத் தானாகவே துல்லியமாகப் புதுப்பிக்கப்பட்டது! ✅\n\n` +
                  `🔍 **படி 2/6: ஆவணத்திலிருந்து பெறப்பட்ட விவரங்கள் (Verification & Spelling Check):**\n\n` +
                  `• 👤 **பெயர் (தமிழ்):** ${sess.citizenProfile.fullNameTam || '—'}\n` +
                  `• 🔤 **Name (English):** ${sess.citizenProfile.fullNameEng || '—'}\n` +
                  `• 👨‍👧 **தந்தை/கணவர் பெயர்:** ${sess.citizenProfile.fatherNameTam || '—'} (${sess.citizenProfile.fatherNameEng || '—'})\n` +
                  `• 🎂 **பிறந்த தேதி (DOB):** ${sess.citizenProfile.headDob || '—'}\n` +
                  `• ⚧️ **பாலினம் (Gender):** ${sess.citizenProfile.headGenderTam || '—'} (${sess.citizenProfile.headGender || '—'})\n` +
                  `• 🪪 **ஆதார் எண்:** ${formattedAadhaar || '—'}\n` +
                  `• 🏠 **முகவரி:** ${sess.citizenProfile.doorNo ? sess.citizenProfile.doorNo + ', ' : ''}${sess.citizenProfile.streetTam || sess.citizenProfile.streetEng || '—'}, ${sess.citizenProfile.pincode || '—'}\n\n` +
                  `விவரங்கள் சரியாக இருந்தால் **'விவரங்கள் அனைத்தும் சரி'** என்பதைத் தொடரவும்:`,
            options: [
                { label: "✅ விவரங்கள் அனைத்தும் சரி (All Correct - Continue)", value: "HEAD_DETAILS_CONFIRMED" },
                { label: "✏️ விவரங்களைச் சரிபார் / திருத்து (Review / Edit Details)", value: "TRIGGER_EDIT_MODAL" }
            ]
        });
        persistSessions(activeMobile);
        if (activeMobile) {
            await saveCitizenDraft(activeMobile, {
                operatorUid: sess.operatorUid || null,
                operatorName: sess.operatorName || null,
                operatorMobile: sess.operatorMobile || null,
                service: sess.service || 'ரேஷன் கார்டு',
                subService: sess.subService || 'NEW_CARD',
                citizenProfile: sess.citizenProfile,
                documents: sess.tempUploads || {},
                base64Docs: sess.base64Docs || {},
                tempUploads: sess.tempUploads || {},
                chatHistory: sess.chatHistory || [],
                intakeState: sess.intakeState,
                targetMemberCount: sess.targetMemberCount,
                step: sess.step || 'draft'
            }).catch(() => {});
        }
        res.json({ chatHistory: sess.chatHistory, citizenProfile: sess.citizenProfile, step: sess.intakeState, documents: sess.tempUploads || {} });
        return true;
    }

    // STATE 5.5: HEAD_DETAILS_VERIFY
    if (sess.intakeState === 'HEAD_DETAILS_VERIFY') {
        if (text === 'TRIGGER_EDIT_MODAL' || text.includes('திருத்து') || text.toLowerCase().includes('edit')) {
            sess.chatHistory.push({
                sender: 'bot',
                text: `✏️ **விவரங்களைத் திருத்தும் சாளரம் (Edit Window) திறக்கப்பட்டுள்ளது!**\n\nதிரையில் தோன்றும் படிவத்தில் சரியான எழுத்துக் கூட்டலை உள்ளிட்டு **'சேமி & உறுதிப்படுத்து'** பட்டனை அழுத்தவும்.`,
                actionRequired: 'open_edit_modal',
                options: [
                    { label: "✅ திருத்தம் முடிந்தது / விவரங்கள் சரி (Proceed)", value: "HEAD_DETAILS_CONFIRMED" },
                    { label: "✏️ மீண்டும் படிவத்தைத் திற (Open Edit Window)", value: "TRIGGER_EDIT_MODAL" }
                ]
            });
            res.json({ chatHistory: sess.chatHistory, citizenProfile: sess.citizenProfile, step: sess.intakeState });
            return true;
        }

        if (text === 'HEAD_DETAILS_CONFIRMED' || text.includes('சரி') || text.includes('Correct') || text.toLowerCase().includes('ok') || text.toLowerCase().includes('continue')) {
            const existingMembers = Array.isArray(sess.citizenProfile?.members) ? sess.citizenProfile.members : [];
            const existingCount = existingMembers.length;
            const isProfileComplete = isProfileDataComplete(sess.citizenProfile, sess.tempUploads);

            if (isProfileComplete && (!sess.targetMemberCount || existingCount >= sess.targetMemberCount)) {
                sess.intakeState = 'READY_TO_APPLY';
                sess.step = 'READY';
                sess.targetMemberCount = existingCount;
                sess.chatHistory.push({
                    sender: 'bot',
                    text: `✅ **குடும்பத் தலைவர் மற்றும் ${existingCount} உறுப்பினர்களின் விவரங்கள் ஏற்கெனவே தயார் நிலையில் உள்ளன!** 🛡️\n\n` +
                          `• 👤 **குடும்பத் தலைவர்:** ${sess.citizenProfile.fullNameTam || sess.citizenProfile.fullNameEng}\n` +
                          `• 👥 **மொத்த உறுப்பினர்கள் (${existingCount}):** ${existingMembers.map(m => m.nameTam || m.nameEng).filter(Boolean).join(', ')}\n\n` +
                          `அரசு TNPDS இணையதளத்தில் உங்கள் புதிய ரேஷன் கார்டை விண்ணப்பிக்கத் தொடங்குங்கள்:`,
                    options: [
                        { label: "🚀 TNPDS போர்ட்டலில் விண்ணப்பி (Submit to Portal)", value: "CONFIRM_SUBMIT" },
                        { label: "✏️ விவரங்களைச் சரிபார் / திருத்து (Review Details)", value: "TRIGGER_EDIT_MODAL" }
                    ]
                });
                persistSessions();
                res.json({ chatHistory: sess.chatHistory, citizenProfile: sess.citizenProfile, step: sess.intakeState });
                return true;
            }

            if (sess.targetMemberCount > 1 && existingCount < sess.targetMemberCount) {
                const nextMemberIdx = existingCount >= 1 ? existingCount : 1;
                sess.currentMemberIdx = nextMemberIdx;
                sess.tempUploads.currentMemberFront = null;
                sess.tempUploads.currentMemberBack = null;
                sess.tempUploads.expectingMemberDocType = null;
                sess.intakeState = 'MEMBER_AADHAAR_FRONT';
                sess.chatHistory.push({
                    sender: 'bot',
                    text: `✅ **குடும்பத் தலைவர் விவரங்கள் 100% உறுதி செய்யப்பட்டன!**\n\n` +
                          `👥 **படி 3/6: குடும்ப உறுப்பினர் ${nextMemberIdx + 1}-ன் ஆவணம்**\n\n` +
                          `உறுப்பினர் ${nextMemberIdx + 1}-ன் **ஆதார் அட்டையைப் (முன்பக்கம் / முழு அட்டை)** பதிவேற்றவும்.\n` +
                          `*(👶 ஆதார் அட்டை இல்லாத சிறிய குழந்தை எனில் **பிறப்புச் சான்றிதழ் (Birth Certificate)** பதிவேற்றவும்!)*`,
                    actionRequired: 'upload',
                    uploadPrompt: `உறுப்பினர் ${nextMemberIdx + 1} ஆதார் / பிறப்புச் சான்றிதழ்`,
                    options: [
                        { label: "🪪 ஆதார் அட்டை பதிவேற்றவும்", value: "TRIGGER_FILE_UPLOAD" },
                        { label: "📜 பிறப்புச் சான்றிதழ் (ஆதார் இல்லாத குழந்தை)", value: "MEMBER_BIRTH_CERT_UPLOAD" }
                    ]
                });
                persistSessions(activeMobile);
                if (activeMobile) {
                    saveCitizenDraft(activeMobile, {
                        citizenProfile: sess.citizenProfile,
                        chatHistory: sess.chatHistory,
                        intakeState: sess.intakeState,
                        targetMemberCount: sess.targetMemberCount,
                        currentMemberIdx: sess.currentMemberIdx,
                        tempMember: sess.tempMember,
                        tempUploads: sess.tempUploads,
                        step: sess.step || 'draft'
                    }).catch(() => {});
                }
            } else {
                sess.intakeState = 'MOBILE_NUMBER';
                const hasValidCurrentMob = activeMobile && /^[6-9]\d{9}$/.test(activeMobile);
                sess.chatHistory.push({
                    sender: 'bot',
                    text: `✅ **குடும்பத் தலைவர் விவரங்கள் 100% உறுதி செய்யப்பட்டன!**\n\n` +
                          `📱 **படி 4/6: ரேஷன் கார்டு பதிவு கைபேசி எண்**\n\n` +
                          `ரேஷன் கடை பொருட்கள் தகவல், மாதாந்திர OTP மற்றும் அரசு அறிவிப்புகள் வர வேண்டிய **குடும்பத் தலைவரின் 10-இலக்க மொபைல் எண்ணை** உள்ளிடவும்:\n\n` +
                          (hasValidCurrentMob ? `*(உள்நுழைந்த எண்: +91 ${activeMobile})*` : `*(10 இலக்க மொபைல் எண்ணைத் தட்டச்சு செய்யவும்)*`),
                    options: hasValidCurrentMob ? [{ label: `+91 ${activeMobile} (இந்த எண்ணையே பயன்படுத்து)`, value: activeMobile }] : []
                });
                persistSessions(activeMobile);
                if (activeMobile) {
                    saveCitizenDraft(activeMobile, {
                        citizenProfile: sess.citizenProfile,
                        documents: sess.tempUploads || {},
                        base64Docs: sess.base64Docs || {},
                        chatHistory: sess.chatHistory,
                        intakeState: sess.intakeState,
                        targetMemberCount: sess.targetMemberCount,
                        currentMemberIdx: sess.currentMemberIdx,
                        tempUploads: sess.tempUploads,
                        step: sess.step || 'draft'
                    }).catch(() => {});
                }
            }
            res.json({ chatHistory: sess.chatHistory, citizenProfile: sess.citizenProfile, step: sess.intakeState });
            return true;
        }

        sess.chatHistory.push({
            sender: 'bot',
            text: `விவரங்களைச் சரிபார்த்து **'விவரங்கள் அனைத்தும் சரி'** அல்லது **'விவரங்களைச் சரிபார் / திருத்து'** என்பதைத் தேர்ந்தெடுக்கவும்:`,
            options: [
                { label: "✅ விவரங்கள் அனைத்தும் சரி (All Correct - Continue)", value: "HEAD_DETAILS_CONFIRMED" },
                { label: "✏️ விவரங்களைச் சரிபார் / திருத்து (Review / Edit Details)", value: "TRIGGER_EDIT_MODAL" }
            ]
        });
        res.json({ chatHistory: sess.chatHistory, citizenProfile: sess.citizenProfile, step: sess.intakeState });
        return true;
    }

    return false;
}

module.exports = {
    handleHeadAadhaar
};
