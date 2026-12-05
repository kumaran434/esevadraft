const { renderSubserviceReadySummary } = require('../../core/fsm/fsm_summary_formatter');
const { resetTransientServiceInputs } = require('../_fresh_service_guard');
const { ensureBilingualPair, containsTamil } = require('../../utils/bilingual_helper');

const REMOVE_REASON_MAP = {
    REMOVE_REASON_DEATH: {
        reason: 'இறப்பு (Death of Member)',
        reasonEng: 'Death of Member',
        reasonTam: 'இறப்பு',
        docType: 'இறப்புச் சான்றிதழ் (Death Certificate)'
    },
    REMOVE_REASON_MARRIAGE: {
        reason: 'திருமணம் (Marriage)',
        reasonEng: 'Marriage',
        reasonTam: 'திருமணம்',
        docType: 'திருமணச் சான்றிதழ் / திருமண அழைப்பிதழ் (Marriage Certificate / Invitation)'
    },
    REMOVE_REASON_ADOPTION: {
        reason: 'தத்தெடுப்பு (Adoption)',
        reasonEng: 'Adoption',
        reasonTam: 'தத்தெடுப்பு',
        docType: 'தத்தெடுப்புச் சான்றிதழ் (Adoption Certificate)'
    },
    REMOVE_REASON_DIVORCE: {
        reason: 'விவாகரத்து (Divorce)',
        reasonEng: 'Divorce',
        reasonTam: 'விவாகரத்து',
        docType: 'விவாகரத்து ஆணை / சான்றிதழ் (Divorce Decree)'
    },
    REMOVE_REASON_SPLIT: {
        reason: 'தனி அட்டை பிரிப்பு (Separate Card)',
        reasonEng: 'Separate Ration Card / Shifting',
        reasonTam: 'தனி குடும்ப அட்டை பிரிப்பு',
        docType: 'தனி அட்டை சான்று / முகவரிச் சான்று (Split Proof / Supporting Document)'
    }
};

function resolveReasonMetadata(text = '') {
    const raw = String(text || '').trim();
    if (REMOVE_REASON_MAP[raw]) return REMOVE_REASON_MAP[raw];
    if (raw.includes('இறப்பு') || /death/i.test(raw)) return REMOVE_REASON_MAP.REMOVE_REASON_DEATH;
    if (raw.includes('திருமணம்') || /marriage/i.test(raw)) return REMOVE_REASON_MAP.REMOVE_REASON_MARRIAGE;
    if (raw.includes('தத்தெடுப்பு') || /adoption/i.test(raw)) return REMOVE_REASON_MAP.REMOVE_REASON_ADOPTION;
    if (raw.includes('விவாகரத்து') || /divorce/i.test(raw)) return REMOVE_REASON_MAP.REMOVE_REASON_DIVORCE;
    if (raw.includes('பிரிப்பு') || /split|separate/i.test(raw)) return REMOVE_REASON_MAP.REMOVE_REASON_SPLIT;
    return {
        reason: raw || 'இதர காரணங்கள் (Other Reasons)',
        reasonEng: raw || 'Other Reason',
        reasonTam: raw || 'பிற காரணங்கள்',
        docType: 'இதர ஆதார ஆவணம் (Supporting Document)'
    };
}

function enterService(sess) {
    resetTransientServiceInputs(sess);
    sess.intakeState = 'RATION_REMOVE_MEMBER_REASON';
    sess.step = 'RATION_REMOVE_MEMBER_REASON';
    sess.subService = 'REMOVE_MEMBER';
    sess.pluginId = 'TNPDS_REMOVE_MEMBER';
    // 2-Lane Always-Fresh Rule: clear stale previous removal attempt cleanly while keeping Master Profile intact
    sess.subServiceData = {};
    if (sess.citizenProfile) {
        sess.citizenProfile.subService = 'REMOVE_MEMBER';
        sess.citizenProfile.pluginId = 'TNPDS_REMOVE_MEMBER';
        sess.citizenProfile.subServiceData = {};
    }
    sess.chatHistory.push({
        sender: 'bot',
        text: `➖ **குடும்ப உறுப்பினர் நீக்கம் (Remove Family Member — TNPDS)**\n\n` +
              `⚠️ *குறிப்பு: குடும்ப அட்டையில் குறைந்தபட்சம் 2 உறுப்பினர்கள் இருக்க வேண்டும். குடும்பத் தலைவரை (Family Head) நேரடியாக நீக்க முடியாது.*\n\n` +
              `1️⃣ **குடும்ப அட்டையிலிருந்து உறுப்பினரை நீக்குவதற்கான காரணம் என்ன?**\n\n` +
              `கீழே உள்ள TNPDS அதிகாரப்பூர்வ காரணங்களில் ஒன்றைத் தேர்ந்தெடுக்கவும்:`,
        options: [
            { label: "🕊️ இறப்பு காரணமாக (Death of Member)", value: "REMOVE_REASON_DEATH" },
            { label: "💍 திருமணம் காரணமாக (Marriage)", value: "REMOVE_REASON_MARRIAGE" },
            { label: "👶 தத்தெடுப்பு காரணமாக (Adoption)", value: "REMOVE_REASON_ADOPTION" },
            { label: "⚖️ விவாகரத்து காரணமாக (Divorce)", value: "REMOVE_REASON_DIVORCE" },
            { label: "📄 தனி அட்டை பிரிப்பு / இதர காரணம் (Separate Card / Others)", value: "REMOVE_REASON_SPLIT" },
            { label: "🔙 ரேஷன் கார்டு சேவைகள்", value: "ரேஷன் கார்டு" }
        ]
    });
    return true;
}

function collectKnownFamilyMembers(sess) {
    const out = [];
    const seen = new Set();
    const pushM = (m) => {
        if (!m) return;
        const relStr = String(m.relationshipTam || m.relationship || '').toLowerCase();
        if (relStr.includes('தலைவர்') || relStr === 'head' || relStr === 'self') return;
        const name = String(m.nameTam || m.memberNameTam || m.nameEng || m.memberNameEng || m.name || m.memberName || '').trim();
        if (!name || name === 'வாடிக்கையாளர்' || name === 'புதிய குடும்ப உறுப்பினர்') return;
        const key = name.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        out.push({
            nameTam: m.nameTam || m.memberNameTam || name,
            nameEng: m.nameEng || m.memberNameEng || name,
            relationshipTam: m.relationshipTam || m.relationship || 'உறுப்பினர்',
            aadhaarNumber: m.aadhaarNumber || m.aadhaarNo || ''
        });
    };
    if (Array.isArray(sess?.citizenProfile?.members)) sess.citizenProfile.members.forEach(pushM);
    if (Array.isArray(sess?.citizenProfile?.savedFamilyMembers)) sess.citizenProfile.savedFamilyMembers.forEach(pushM);
    return out;
}

function attachUploadedProof(sess, uploadedDoc, extractedDoc) {
    if (!uploadedDoc || !uploadedDoc.path) return false;
    sess.subServiceData = sess.subServiceData || {};
    sess.subServiceData.proofDocPath = uploadedDoc.path;
    sess.subServiceData.docPath = uploadedDoc.path;
    sess.subServiceData.removeProofDocPath = uploadedDoc.path;
    sess.tempUploads = sess.tempUploads || {};
    sess.tempUploads.removeProof = uploadedDoc.path;
    if (sess.citizenProfile) {
        sess.citizenProfile.documents = sess.citizenProfile.documents || {};
        sess.citizenProfile.documents.removeProof = uploadedDoc.path;
    }

    // Store ALL AI-extracted person candidates from the uploaded certificate for 1-click selection!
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
    if (extractedDoc?.docTypeDetected) {
        sess.subServiceData.docTypeDetected = extractedDoc.docTypeDetected;
    }
    return true;
}

function promptForProofDocument(sess) {
    const sData = sess.subServiceData || {};
    const docType = sData.docType || 'நீக்கல் சான்றிதழ் (Supporting Document)';
    sess.intakeState = 'RATION_REMOVE_MEMBER_DOC';
    sess.step = 'RATION_REMOVE_MEMBER_DOC';
    sess.chatHistory.push({
        sender: 'bot',
        text: `➖ **${sData.reason || 'உறுப்பினர் நீக்கம்'} காரணமாக உறுப்பினர் நீக்கம்**\n\n` +
              `2️⃣ **முதலில் கட்டாய ஆதார ஆவணத்தைப் பதிவேற்றவும் (Upload Mandatory Proof First):**\n` +
              `1. **${docType}**\n` +
              `*(ஆவணத்தைப் பதிவேற்றியவுடன் அதிலுள்ள பெயர்களை AI தானாகப் படித்து 1-கிளிக் பட்டியலாகக் காட்டும் — பெயரைத் தட்டச்சு செய்யத் தேவையில்லை!)*`,
        actionRequired: 'upload',
        uploadPrompt: `${docType} பதிவேற்றவும்`,
        options: [
            { label: "⏭️ ஆவணம் பின்னர் இணைக்கிறேன் (பெயரைத் தட்டச்சு செய்க)", value: "REMOVE_DOC_SKIP" }
        ]
    });
}

function promptForMemberSelection(sess, { uploadedNow = false } = {}) {
    const sData = sess.subServiceData || {};
    const extracted = Array.isArray(sData.extractedCandidates) ? sData.extractedCandidates : [];
    const knownMembers = collectKnownFamilyMembers(sess);

    const options = [];
    const seenKeys = new Set();

    extracted.slice(0, 10).forEach((c, idx) => {
        const key = String(c.nameEng || c.nameTam || '').toLowerCase().replace(/[^a-z0-9\u0B80-\u0BFF]/g, '');
        if (key) seenKeys.add(key);
        const display = (c.nameTam && c.nameEng && c.nameTam !== c.nameEng)
            ? `${c.nameTam} (${c.nameEng})`
            : (c.nameTam || c.nameEng);
        options.push({
            label: `👤 ${display}${c.roleTam ? ` — ${c.roleTam}` : ''}`,
            value: `REMOVE_PICK_EXTRACTED_${idx}`
        });
    });

    knownMembers.forEach((m, idx) => {
        if (options.length >= 10) return;
        const key = String(m.nameEng || m.nameTam || '').toLowerCase().replace(/[^a-z0-9\u0B80-\u0BFF]/g, '');
        if (key && seenKeys.has(key)) return;
        if (key) seenKeys.add(key);
        const pair = ensureBilingualPair(m.nameEng || '', m.nameTam || '');
        options.push({
            label: `👤 ${pair.tam} (${pair.eng})${m.relationshipTam ? ` — ${m.relationshipTam}` : ''}`,
            value: `REMOVE_SELECT_MEMBER_${idx}`
        });
    });

    sess.intakeState = 'RATION_REMOVE_MEMBER_NAME';
    sess.step = 'RATION_REMOVE_MEMBER_NAME';

    const headerLine = uploadedNow
        ? (extracted.length > 0
            ? `✅ **ஆவணம் பதிவேற்றப்பட்டு ${extracted.length} பெயர்(கள்) கண்டறியப்பட்டன!**\n\n`
            : `✅ **ஆவணம் பதிவேற்றப்பட்டது!**\n\n`)
        : `📋 **காரணம்:** ${sData.reason || 'உறுப்பினர் நீக்கம்'}\n\n`;

    const promptBody = options.length > 0
        ? `3️⃣ **இந்த ஆவணத்திலிருந்து நீக்கப்பட வேண்டிய உறுப்பினரைத் தேர்ந்தெடுக்கவும்:**\n` +
          `*(கீழே உள்ள பட்டியலில் 1-கிளிக் செய்யவும் — அல்லது வேறு பெயர் எனில் கீழே தட்டச்சு செய்யவும்)*`
        : `3️⃣ **குடும்ப அட்டையிலிருந்து நீக்கப்பட வேண்டிய உறுப்பினரின் பெயரைத் தட்டச்சு செய்யவும்:**\n` +
          `*(எ.கா: சிந்து / Sindhu — குடும்பத் தலைவரைத் தவிர பிற உறுப்பினர்)*`;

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

    if (cleanText === 'RATION_REMOVE_MEMBER_RESET' || cleanText.includes('உறுப்பினர் நீக்கத்தை மாற்று')) {
        sess.subServiceData = {};
        return enterService(sess);
    }

    // STEP 1: Reason Selection -> Document Upload FIRST (Zero-Typo Architecture!)
    if (currentState === 'RATION_REMOVE_MEMBER' || currentState === 'RATION_REMOVE_MEMBER_REASON') {
        sess.subService = 'REMOVE_MEMBER';
        const meta = resolveReasonMetadata(cleanText);
        sess.subServiceData = {
            ...(sess.subServiceData || {}),
            reason: meta.reason,
            reasonEng: meta.reasonEng,
            reasonTam: meta.reasonTam,
            docType: meta.docType
        };
        if (sess.citizenProfile) sess.citizenProfile.subServiceData = sess.subServiceData;

        promptForProofDocument(sess);
        return true;
    }

    // STEP 2: Document Upload (Document-First) -> Extract ALL names & present 1-click choices!
    if (currentState === 'RATION_REMOVE_MEMBER_DOC') {
        sess.subServiceData = sess.subServiceData || {};
        const uploadedNow = attachUploadedProof(sess, uploadedDoc, extractedDoc);

        if (uploadedNow) {
            if (sess.citizenProfile) sess.citizenProfile.subServiceData = sess.subServiceData;
            if (sess.subServiceData.memberNameTam || sess.subServiceData.memberNameEng) {
                sess.intakeState = 'READY_TO_APPLY';
                sess.step = 'READY';
                sess.chatHistory.push(renderSubserviceReadySummary(sess));
                return true;
            }
            promptForMemberSelection(sess, { uploadedNow: true });
            return true;
        }

        if (cleanText === 'REMOVE_DOC_SKIP' || cleanText === 'REMOVE_DOC_CONFIRMED') {
            if (sess.citizenProfile) sess.citizenProfile.subServiceData = sess.subServiceData;
            if (sess.subServiceData.memberNameTam || sess.subServiceData.memberNameEng) {
                sess.intakeState = 'READY_TO_APPLY';
                sess.step = 'READY';
                sess.chatHistory.push(renderSubserviceReadySummary(sess));
                return true;
            }
            promptForMemberSelection(sess, { uploadedNow: false });
            return true;
        }

        // If user clicked a member button or typed a name directly while on DOC step
        if (cleanText.startsWith('REMOVE_PICK_EXTRACTED_')) {
            const cIdx = parseInt(cleanText.replace('REMOVE_PICK_EXTRACTED_', ''), 10);
            const picked = (sess.subServiceData.extractedCandidates || [])[cIdx];
            if (picked) {
                const pair = ensureBilingualPair(picked.nameEng || '', picked.nameTam || '');
                sess.subServiceData.memberName = pair.eng || pair.tam;
                sess.subServiceData.memberNameTam = pair.tam;
                sess.subServiceData.memberNameEng = pair.eng;
                if (picked.aadhaarNumber) sess.subServiceData.aadhaarNo = picked.aadhaarNumber;
            }
        } else if (cleanText.startsWith('REMOVE_SELECT_MEMBER_')) {
            const mIdx = parseInt(cleanText.replace('REMOVE_SELECT_MEMBER_', ''), 10);
            const selectedMember = collectKnownFamilyMembers(sess)[mIdx];
            if (selectedMember) {
                const pair = ensureBilingualPair(selectedMember.nameEng || '', selectedMember.nameTam || '');
                sess.subServiceData.memberName = pair.eng || pair.tam;
                sess.subServiceData.memberNameTam = pair.tam;
                sess.subServiceData.memberNameEng = pair.eng;
                sess.subServiceData.relationshipTam = selectedMember.relationshipTam || '';
                sess.subServiceData.aadhaarNo = selectedMember.aadhaarNumber || '';
            }
        } else if (cleanText && cleanText !== 'TRIGGER_FILE_UPLOAD') {
            const pair = ensureBilingualPair(cleanText, cleanText);
            sess.subServiceData.memberName = pair.eng || pair.tam;
            sess.subServiceData.memberNameTam = pair.tam;
            sess.subServiceData.memberNameEng = pair.eng;
        }

        if (sess.citizenProfile) sess.citizenProfile.subServiceData = sess.subServiceData;
        sess.intakeState = 'READY_TO_APPLY';
        sess.step = 'READY';
        sess.chatHistory.push(renderSubserviceReadySummary(sess));
        return true;
    }

    // STEP 3: 1-Click Candidate Selection (or Manual Typing) -> Ready Summary
    if (currentState === 'RATION_REMOVE_MEMBER_NAME') {
        sess.subServiceData = sess.subServiceData || {};
        const uploadedNow = attachUploadedProof(sess, uploadedDoc, extractedDoc);

        if (cleanText === 'REMOVE_DOC_CONFIRMED') {
            if (sess.citizenProfile) sess.citizenProfile.subServiceData = sess.subServiceData;
            sess.intakeState = 'READY_TO_APPLY';
            sess.step = 'READY';
            sess.chatHistory.push(renderSubserviceReadySummary(sess));
            return true;
        }

        if (cleanText.startsWith('REMOVE_PICK_EXTRACTED_')) {
            const cIdx = parseInt(cleanText.replace('REMOVE_PICK_EXTRACTED_', ''), 10);
            const picked = (sess.subServiceData.extractedCandidates || [])[cIdx];
            if (picked) {
                const pair = ensureBilingualPair(picked.nameEng || '', picked.nameTam || '');
                sess.subServiceData.memberName = pair.eng || pair.tam;
                sess.subServiceData.memberNameTam = pair.tam;
                sess.subServiceData.memberNameEng = pair.eng;
                if (picked.aadhaarNumber) sess.subServiceData.aadhaarNo = picked.aadhaarNumber;
            }
        } else if (cleanText.startsWith('REMOVE_SELECT_MEMBER_')) {
            const mIdx = parseInt(cleanText.replace('REMOVE_SELECT_MEMBER_', ''), 10);
            const selectedMember = collectKnownFamilyMembers(sess)[mIdx];
            if (selectedMember) {
                const pair = ensureBilingualPair(selectedMember.nameEng || '', selectedMember.nameTam || '');
                sess.subServiceData.memberName = pair.eng || pair.tam;
                sess.subServiceData.memberNameTam = pair.tam;
                sess.subServiceData.memberNameEng = pair.eng;
                sess.subServiceData.relationshipTam = selectedMember.relationshipTam || '';
                sess.subServiceData.aadhaarNo = selectedMember.aadhaarNumber || '';
            }
        } else if (cleanText && cleanText !== 'TRIGGER_FILE_UPLOAD' && cleanText !== 'REMOVE_DOC_SKIP') {
            const pair = ensureBilingualPair(cleanText, cleanText);
            sess.subServiceData.memberName = pair.eng || pair.tam;
            sess.subServiceData.memberNameTam = pair.tam;
            sess.subServiceData.memberNameEng = pair.eng;
        }

        if (sess.citizenProfile) sess.citizenProfile.subServiceData = sess.subServiceData;

        if (uploadedNow && !sess.subServiceData.memberNameTam && !sess.subServiceData.memberNameEng) {
            promptForMemberSelection(sess, { uploadedNow: true });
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
    sess.subService = 'REMOVE_MEMBER';
    if (sess.subServiceData && (docType === 'removeProof' || docType === 'deathCertificate' || docType === 'marriageCertificate')) {
        delete sess.subServiceData.proofDocPath;
        delete sess.subServiceData.docPath;
        delete sess.subServiceData.removeProofDocPath;
        delete sess.subServiceData.deathCertDocPath;
        sess.intakeState = 'RATION_REMOVE_MEMBER_DOC';
    }
    return true;
}

module.exports = {
    enterService,
    handleFlow,
    handleMinorRationSubservices: handleFlow,
    onDocumentDeleted
};
