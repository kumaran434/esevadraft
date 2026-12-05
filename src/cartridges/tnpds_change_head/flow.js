const { renderSubserviceReadySummary } = require('../../core/fsm/fsm_summary_formatter');
const { resetTransientServiceInputs } = require('../_fresh_service_guard');
const { ensureBilingualPair } = require('../../utils/bilingual_helper');

const HEAD_CHANGE_REASON_MAP = {
    HEAD_REASON_DEATH: {
        reason: 'முந்தைய தலைவர் இறப்பு (Death of Family Head)',
        reasonEng: 'Death of Head',
        reasonTam: 'குடும்பத் தலைவர் இறப்பு',
        supportingDocType: 'இறப்புச் சான்றிதழ் (Death Certificate)',
        isDeath: true
    },
    HEAD_REASON_DIVORCE: {
        reason: 'விவாகரத்து / சட்டப் பிரிவு (Divorce / Separation)',
        reasonEng: 'Divorce',
        reasonTam: 'விவாகரத்து',
        supportingDocType: 'விவாகரத்து சான்றிதழ் (Divorce Certificate)',
        isDeath: false
    },
    HEAD_REASON_CONSENT: {
        reason: 'குடும்ப விருப்பம் / முதியவர் / இதர காரணம் (Mutual Consent / Others)',
        reasonEng: 'Others',
        reasonTam: 'குடும்ப விருப்பம் / இதர காரணம்',
        supportingDocType: 'தடையின்மை / சம்மதக் கடிதம் / ஆதார் அட்டை (NOC / Consent / Aadhaar)',
        isDeath: false
    }
};

function resolveHeadReason(text = '') {
    const raw = String(text || '').trim();
    if (HEAD_CHANGE_REASON_MAP[raw]) return HEAD_CHANGE_REASON_MAP[raw];
    if (raw.includes('இறப்பு') || /death/i.test(raw)) return HEAD_CHANGE_REASON_MAP.HEAD_REASON_DEATH;
    if (raw.includes('விவாகரத்து') || /divorce/i.test(raw)) return HEAD_CHANGE_REASON_MAP.HEAD_REASON_DIVORCE;
    return HEAD_CHANGE_REASON_MAP.HEAD_REASON_CONSENT;
}

function enterService(sess) {
    resetTransientServiceInputs(sess);
    sess.intakeState = 'RATION_CHANGE_HEAD_REASON';
    sess.step = 'RATION_CHANGE_HEAD_REASON';
    sess.subService = 'CHANGE_HEAD';
    sess.pluginId = 'TNPDS_CHANGE_HEAD';
    // 2-Lane Always-Fresh Rule: clear stale previous change-head state cleanly
    sess.subServiceData = {};
    if (sess.citizenProfile) {
        sess.citizenProfile.subService = 'CHANGE_HEAD';
        sess.citizenProfile.pluginId = 'TNPDS_CHANGE_HEAD';
        sess.citizenProfile.subServiceData = {};
    }
    sess.chatHistory.push({
        sender: 'bot',
        text: `👑 **குடும்பத் தலைவர் மாற்றம் (Change Family Head — TNPDS)**\n\n` +
              `⚠️ *குறிப்பு: புதிய குடும்பத் தலைவர் ஏற்கனவே இதே ரேஷன் கார்டில் உறுப்பினராக இருக்க வேண்டும் (குறைந்தது 2 உறுப்பினர்கள்).*\n\n` +
              `1️⃣ **குடும்பத் தலைவரை மாற்றுவதற்கான காரணம் என்ன?**\n\n` +
              `கீழே உள்ள TNPDS அதிகாரப்பூர்வ காரணங்களில் ஒன்றைத் தேர்ந்தெடுக்கவும்:`,
        options: [
            { label: "🕊️ முந்தைய தலைவர் இறந்துவிட்டார் (Death of Head)", value: "HEAD_REASON_DEATH" },
            { label: "⚖️ விவாகரத்து / பிரிவு (Divorce / Separation)", value: "HEAD_REASON_DIVORCE" },
            { label: "👴 முதியவர் / குடும்ப விருப்ப மாற்றம் (Mutual Consent / Others)", value: "HEAD_REASON_CONSENT" },
            { label: "🔙 ரேஷன் கார்டு சேவைகள்", value: "ரேஷன் கார்டு" }
        ]
    });
    return true;
}

function collectEligibleNewHeads(sess) {
    const out = [];
    const seen = new Set();
    const headAadh = String(sess?.citizenProfile?.headAadhaar || '').replace(/\D/g, '');
    const headName = String(sess?.citizenProfile?.fullNameTam || sess?.citizenProfile?.fullNameEng || '').trim().toLowerCase();
    const pushM = (m) => {
        if (!m) return;
        const relStr = String(m.relationshipTam || m.relationship || '').toLowerCase();
        if (relStr.includes('தலைவர்') || relStr === 'family head' || relStr === 'head' || relStr === 'self') return;
        const name = String(m.nameTam || m.memberNameTam || m.nameEng || m.memberNameEng || m.name || m.memberName || '').trim();
        if (!name || name === 'வாடிக்கையாளர்' || name === 'புதிய குடும்ப உறுப்பினர்') return;
        const mAadh = String(m.aadhaarNumber || m.aadhaarNo || '').replace(/\D/g, '');
        if ((headAadh && mAadh && mAadh === headAadh) || (headName && name.toLowerCase() === headName)) return;
        const key = name.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        out.push({
            nameTam: m.nameTam || m.memberNameTam || name,
            nameEng: m.nameEng || m.memberNameEng || name,
            relationshipTam: m.relationshipTam || m.relationship || 'உறுப்பினர்',
            aadhaarNo: mAadh
        });
    };
    if (Array.isArray(sess?.citizenProfile?.members)) sess.citizenProfile.members.forEach(pushM);
    if (Array.isArray(sess?.citizenProfile?.savedFamilyMembers)) sess.citizenProfile.savedFamilyMembers.forEach(pushM);
    return out;
}

function attachHeadPhoto(sess, uploadedDoc) {
    if (!uploadedDoc || !uploadedDoc.path) return false;
    sess.subServiceData = sess.subServiceData || {};
    sess.subServiceData.headPhoto = uploadedDoc.path;
    sess.subServiceData.newHeadPhotoPath = uploadedDoc.path;
    sess.tempUploads = sess.tempUploads || {};
    sess.tempUploads.newHeadPhoto = uploadedDoc.path;
    sess.tempUploads.profilePhoto = uploadedDoc.path;
    if (sess.citizenProfile) {
        sess.citizenProfile.documents = sess.citizenProfile.documents || {};
        sess.citizenProfile.documents.newHeadPhoto = uploadedDoc.path;
        sess.citizenProfile.documents.profilePhoto = uploadedDoc.path;
        sess.citizenProfile.headPhotoPath = uploadedDoc.path;
    }
    return true;
}

function attachSupportingProof(sess, uploadedDoc, extractedDoc) {
    if (!uploadedDoc || !uploadedDoc.path) return false;
    sess.subServiceData = sess.subServiceData || {};
    sess.subServiceData.proofDocPath = uploadedDoc.path;
    sess.subServiceData.supportingDoc = uploadedDoc.path;
    sess.subServiceData.docPath = uploadedDoc.path;
    sess.tempUploads = sess.tempUploads || {};
    sess.tempUploads.changeHeadProof = uploadedDoc.path;
    if (sess.citizenProfile) {
        sess.citizenProfile.documents = sess.citizenProfile.documents || {};
        sess.citizenProfile.documents.changeHeadProof = uploadedDoc.path;
    }

    const rawCands = Array.isArray(extractedDoc?.candidates) ? extractedDoc.candidates : [];
    const normalizedCands = [];
    const seen = new Set();
    for (const c of rawCands) {
        if (!c) continue;
        const pair = ensureBilingualPair(c.nameEng || c.nameTam || '', c.nameTam || c.nameEng || '');
        if (!pair.eng && !pair.tam) continue;
        const key = (pair.eng || pair.tam).toLowerCase().replace(/[^a-z0-9\u0B80-\u0BFF]/g, '');
        if (seen.has(key)) continue;
        seen.add(key);
        normalizedCands.push({
            nameEng: pair.eng || pair.tam,
            nameTam: pair.tam || pair.eng,
            roleTam: String(c.roleTam || '').trim(),
            aadhaarNumber: String(c.aadhaarNumber || '').replace(/\D/g, '').slice(0, 12)
        });
        if (normalizedCands.length >= 10) break;
    }
    if (normalizedCands.length === 0 && extractedDoc && (extractedDoc.fullNameTam || extractedDoc.fullNameEng)) {
        const pair = ensureBilingualPair(extractedDoc.fullNameEng || '', extractedDoc.fullNameTam || '');
        if (pair.eng || pair.tam) {
            normalizedCands.push({
                nameEng: pair.eng || pair.tam,
                nameTam: pair.tam || pair.eng,
                roleTam: '',
                aadhaarNumber: String(extractedDoc.aadhaarNumber || '').replace(/\D/g, '').slice(0, 12)
            });
        }
    }
    if (normalizedCands.length > 0) {
        sess.subServiceData.extractedCandidates = normalizedCands;
    }
    return true;
}

function promptForSupportingProof(sess) {
    const sData = sess.subServiceData || {};
    const isDeath = Boolean(sData.isDeath);
    const isDivorce = /விவாகரத்து|divorce/i.test(String(sData.reason || ''));
    const docHint = isDeath
        ? '• **முந்தைய தலைவரின் இறப்புச் சான்றிதழ் (Death Certificate)**'
        : (isDivorce
            ? '• **விவாகரத்து சான்றிதழ் / ஆணை (Divorce Certificate)**'
            : '• **புதிய தலைவரின் ஆதார் அட்டை (Aadhaar)** *அல்லது* **சம்மத / தடையின்மைக் கடிதம் (NOC / Consent Letter)** *(இதில் ஏதேனும் ஒன்றைப் பதிவேற்றினால் போதும்)*');
    const docLabel = sData.supportingDocType || 'சான்றிதழ் / ஆவணம் (Supporting Document)';
    sess.intakeState = 'RATION_CHANGE_HEAD_DOC';
    sess.step = 'RATION_CHANGE_HEAD_DOC';
    sess.chatHistory.push({
        sender: 'bot',
        text: `👑 **சான்றிதழ் / ஆவணப் பதிவேற்றம் (Supporting Document — < 1 MB, JPG/PNG/PDF)**\n\n` +
              `3️⃣ **தேவையான ஆவணத்தைப் பதிவேற்றவும்:**\n` +
              `${docHint}\n` +
              `*(ஆவணத்தைப் பதிவேற்றியவுடன் அதிலுள்ள பெயர்களை AI தானாகப் படித்து 1-கிளிக் பட்டியலாகக் காட்டும்!)*`,
        actionRequired: 'upload',
        uploadPrompt: `${docLabel} பதிவேற்றவும்`,
        options: [
            { label: "⏭️ ஆவணம் பின்னர் இணைக்கிறேன் (பெயரைத் தட்டச்சு செய்க)", value: "HEAD_DOC_SKIP" }
        ]
    });
}

function promptForNewHeadSelection(sess, { uploadedNow = false } = {}) {
    const sData = sess.subServiceData || {};
    const extracted = Array.isArray(sData.extractedCandidates) ? sData.extractedCandidates : [];
    const known = collectEligibleNewHeads(sess);

    sess.intakeState = 'RATION_CHANGE_HEAD_NAME';
    sess.step = 'RATION_CHANGE_HEAD_NAME';

    const options = [];
    const seenLabels = new Set();

    extracted.forEach((c, idx) => {
        const labelCore = (c.nameTam && c.nameEng && c.nameTam !== c.nameEng)
            ? `${c.nameTam} (${c.nameEng})`
            : (c.nameTam || c.nameEng);
        const rolePart = c.roleTam ? ` — ${c.roleTam}` : '';
        const key = (c.nameEng || c.nameTam).toLowerCase().replace(/\s+/g, '');
        if (!seenLabels.has(key)) {
            seenLabels.add(key);
            options.push({
                label: `👑 ${labelCore}${rolePart}`,
                value: `HEAD_PICK_EXTRACTED_${idx}`
            });
        }
    });

    known.forEach((m, idx) => {
        const key = (m.nameEng || m.nameTam).toLowerCase().replace(/\s+/g, '');
        if (!seenLabels.has(key)) {
            seenLabels.add(key);
            options.push({
                label: `👤 ${m.nameTam} (${m.relationshipTam})`,
                value: `HEAD_SELECT_MEMBER_${idx}`
            });
        }
    });

    const headerLine = uploadedNow
        ? `✅ **ஆதார ஆவணம் சேமிக்கப்பட்டது!**${extracted.length > 0 ? ` ஆவணத்திலிருந்து **${extracted.length} பெயர்(கள்)** AI மூலம் கண்டறியப்பட்டன.` : ''}\n\n`
        : '';

    const promptBody = options.length > 0
        ? `4️⃣ **யாரைப் புதிய குடும்பத் தலைவராக நியமிக்க வேண்டும்?**\n\nகீழே உள்ள பட்டியலில் ஒரு கிளிக்கில் தேர்ந்தெடுக்கவும் — அல்லது புதிய தலைவரின் பெயரைத் தட்டச்சு செய்யவும்:`
        : `4️⃣ **புதிய குடும்பத் தலைவராக நியமிக்க வேண்டிய உறுப்பினரின் பெயரைத் தட்டச்சு செய்யவும்:**\n*(எ.கா: சுமன் பூபாலன் / Suman Boopalan)*`;

    sess.chatHistory.push({
        sender: 'bot',
        text: headerLine + promptBody,
        options
    });
}

function handleFlow(text, sess, uploadedDoc = null, extractedDoc = null) {
    if (!sess) return false;
    const currentState = sess.intakeState;
    const cleanText = String(text || '').trim();

    if (cleanText === 'RATION_CHANGE_HEAD_RESET' || cleanText.includes('தலைவர் மாற்றத்தை மாற்று')) {
        sess.subServiceData = {};
        return enterService(sess);
    }

    // STEP 1: Reason Selection -> Ask New Head Passport Photo (< 1 MB)
    if (currentState === 'RATION_CHANGE_HEAD' || currentState === 'RATION_CHANGE_HEAD_REASON') {
        sess.subService = 'CHANGE_HEAD';
        const meta = resolveHeadReason(cleanText);
        sess.subServiceData = {
            ...(sess.subServiceData || {}),
            reason: meta.reason,
            reasonEng: meta.reasonEng,
            reasonTam: meta.reasonTam,
            supportingDocType: meta.supportingDocType,
            isDeath: meta.isDeath,
            oldHeadRelation: 'மனைவி'
        };
        if (sess.citizenProfile) sess.citizenProfile.subServiceData = sess.subServiceData;

        sess.intakeState = 'RATION_CHANGE_HEAD_PHOTO';
        sess.step = 'RATION_CHANGE_HEAD_PHOTO';
        sess.chatHistory.push({
            sender: 'bot',
            text: `👑 **${meta.reason}**\n\n` +
                  `2️⃣ **புதிய குடும்பத் தலைவரின் பாஸ்போர்ட் புகைப்படத்தைப் பதிவேற்றவும் (New Head Photo — < 1 MB, JPG/PNG):**\n` +
                  `*(TNPDS புதிய ஸ்மார்ட் கார்டில் அச்சிடப்படும் புகைப்படம்)*`,
            actionRequired: 'upload',
            uploadPrompt: 'புதிய தலைவர் புகைப்படம் பதிவேற்றவும்',
            options: [
                { label: "⏭️ புகைப்படம் பின்னர் இணைக்கிறேன் (அடுத்த கட்டம்)", value: "HEAD_PHOTO_SKIP" }
            ]
        });
        return true;
    }

    // STEP 2: New Head Photo Upload (or Skip) -> Ask Supporting Proof (< 1 MB)
    if (currentState === 'RATION_CHANGE_HEAD_PHOTO') {
        sess.subServiceData = sess.subServiceData || {};
        const photoAttached = attachHeadPhoto(sess, uploadedDoc);
        if (sess.citizenProfile) sess.citizenProfile.subServiceData = sess.subServiceData;
        if (photoAttached || cleanText === 'HEAD_PHOTO_SKIP' || cleanText === 'HEAD_DOC_SKIP') {
            promptForSupportingProof(sess);
            return true;
        }
        // If user typed a name directly while on photo step, capture it & move to proof
        if (cleanText && cleanText !== 'TRIGGER_FILE_UPLOAD') {
            const pair = ensureBilingualPair(cleanText, cleanText);
            sess.subServiceData.newHeadName = pair.eng || pair.tam;
            sess.subServiceData.newHeadNameTam = pair.tam;
            sess.subServiceData.newHeadNameEng = pair.eng;
            if (sess.citizenProfile) sess.citizenProfile.subServiceData = sess.subServiceData;
            promptForSupportingProof(sess);
            return true;
        }
        promptForSupportingProof(sess);
        return true;
    }

    // STEP 3: Supporting Proof Upload -> Extract ALL Names -> 1-Click Picker!
    if (currentState === 'RATION_CHANGE_HEAD_DOC') {
        sess.subServiceData = sess.subServiceData || {};
        const uploadedNow = attachSupportingProof(sess, uploadedDoc, extractedDoc);

        if (uploadedNow) {
            if (sess.citizenProfile) sess.citizenProfile.subServiceData = sess.subServiceData;
            if (sess.subServiceData.newHeadNameTam || sess.subServiceData.newHeadNameEng) {
                sess.intakeState = 'READY_TO_APPLY';
                sess.step = 'READY';
                sess.chatHistory.push(renderSubserviceReadySummary(sess));
                return true;
            }
            promptForNewHeadSelection(sess, { uploadedNow: true });
            return true;
        }

        if (cleanText === 'HEAD_DOC_SKIP' || cleanText === 'HEAD_DOC_CONFIRMED') {
            if (sess.citizenProfile) sess.citizenProfile.subServiceData = sess.subServiceData;
            if (sess.subServiceData.newHeadNameTam || sess.subServiceData.newHeadNameEng) {
                sess.intakeState = 'READY_TO_APPLY';
                sess.step = 'READY';
                sess.chatHistory.push(renderSubserviceReadySummary(sess));
                return true;
            }
            promptForNewHeadSelection(sess, { uploadedNow: false });
            return true;
        }

        // Backwards compatibility if name/member selected directly at DOC step
        if (cleanText.startsWith('HEAD_PICK_EXTRACTED_')) {
            const cIdx = parseInt(cleanText.replace('HEAD_PICK_EXTRACTED_', ''), 10);
            const picked = (sess.subServiceData.extractedCandidates || [])[cIdx];
            if (picked) {
                const pair = ensureBilingualPair(picked.nameEng || '', picked.nameTam || '');
                sess.subServiceData.newHeadName = pair.eng || pair.tam;
                sess.subServiceData.newHeadNameTam = pair.tam;
                sess.subServiceData.newHeadNameEng = pair.eng;
                if (picked.aadhaarNumber) sess.subServiceData.newHeadAadhaar = picked.aadhaarNumber;
            }
        } else if (cleanText.startsWith('HEAD_SELECT_MEMBER_')) {
            const idx = parseInt(cleanText.replace('HEAD_SELECT_MEMBER_', ''), 10);
            const sel = collectEligibleNewHeads(sess)[idx];
            if (sel) {
                const pair = ensureBilingualPair(sel.nameEng || '', sel.nameTam || '');
                sess.subServiceData.newHeadName = pair.eng || pair.tam;
                sess.subServiceData.newHeadNameTam = pair.tam;
                sess.subServiceData.newHeadNameEng = pair.eng;
                sess.subServiceData.newHeadAadhaar = sel.aadhaarNo || '';
            }
        } else if (cleanText && cleanText !== 'TRIGGER_FILE_UPLOAD') {
            const pair = ensureBilingualPair(cleanText, cleanText);
            sess.subServiceData.newHeadName = pair.eng || pair.tam;
            sess.subServiceData.newHeadNameTam = pair.tam;
            sess.subServiceData.newHeadNameEng = pair.eng;
        }

        if (sess.citizenProfile) sess.citizenProfile.subServiceData = sess.subServiceData;
        sess.intakeState = 'READY_TO_APPLY';
        sess.step = 'READY';
        sess.chatHistory.push(renderSubserviceReadySummary(sess));
        return true;
    }

    // STEP 4: 1-Click Extracted Candidate Selection (or Manual Typing) -> READY_TO_APPLY
    if (currentState === 'RATION_CHANGE_HEAD_NAME') {
        sess.subServiceData = sess.subServiceData || {};
        const uploadedNow = attachSupportingProof(sess, uploadedDoc, extractedDoc);

        if (cleanText.startsWith('HEAD_PICK_EXTRACTED_')) {
            const cIdx = parseInt(cleanText.replace('HEAD_PICK_EXTRACTED_', ''), 10);
            const picked = (sess.subServiceData.extractedCandidates || [])[cIdx];
            if (picked) {
                const pair = ensureBilingualPair(picked.nameEng || '', picked.nameTam || '');
                sess.subServiceData.newHeadName = pair.eng || pair.tam;
                sess.subServiceData.newHeadNameTam = pair.tam;
                sess.subServiceData.newHeadNameEng = pair.eng;
                if (picked.aadhaarNumber) sess.subServiceData.newHeadAadhaar = picked.aadhaarNumber;
            }
        } else if (cleanText.startsWith('HEAD_SELECT_MEMBER_')) {
            const idx = parseInt(cleanText.replace('HEAD_SELECT_MEMBER_', ''), 10);
            const sel = collectEligibleNewHeads(sess)[idx];
            if (sel) {
                const pair = ensureBilingualPair(sel.nameEng || '', sel.nameTam || '');
                sess.subServiceData.newHeadName = pair.eng || pair.tam;
                sess.subServiceData.newHeadNameTam = pair.tam;
                sess.subServiceData.newHeadNameEng = pair.eng;
                sess.subServiceData.newHeadAadhaar = sel.aadhaarNo || '';
            }
        } else if (cleanText && cleanText !== 'TRIGGER_FILE_UPLOAD' && cleanText !== 'HEAD_DOC_SKIP' && cleanText !== 'HEAD_DOC_CONFIRMED') {
            const pair = ensureBilingualPair(cleanText, cleanText);
            sess.subServiceData.newHeadName = pair.eng || pair.tam;
            sess.subServiceData.newHeadNameTam = pair.tam;
            sess.subServiceData.newHeadNameEng = pair.eng;
        }

        if (sess.citizenProfile) sess.citizenProfile.subServiceData = sess.subServiceData;
        if (uploadedNow && !sess.subServiceData.newHeadNameTam && !sess.subServiceData.newHeadNameEng) {
            promptForNewHeadSelection(sess, { uploadedNow: true });
            return true;
        }

        sess.intakeState = 'READY_TO_APPLY';
        sess.step = 'READY';
        sess.chatHistory.push(renderSubserviceReadySummary(sess));
        return true;
    }

    return false;
}

function onDocumentDeleted(sess, docType) {
    if (!sess) return false;
    sess.subService = 'CHANGE_HEAD';
    if (sess.subServiceData) {
        if (docType === 'newHeadPhoto' || docType === 'profilePhoto' || docType === 'headPhoto') {
            delete sess.subServiceData.headPhoto;
            delete sess.subServiceData.newHeadPhotoPath;
        } else if (docType === 'changeHeadProof' || docType === 'deathCertificate' || docType === 'consentLetter') {
            delete sess.subServiceData.proofDocPath;
            delete sess.subServiceData.supportingDoc;
            delete sess.subServiceData.docPath;
            sess.intakeState = 'RATION_CHANGE_HEAD_DOC';
        }
    }
    return true;
}

module.exports = {
    enterService,
    handleFlow,
    handleMinorRationSubservices: handleFlow,
    onDocumentDeleted
};
