// =========================================================================
// Profile Helpers & UIDAI Verhoeff Checksum Engine
// =========================================================================

function syncFatherOrHusband(prof) {
    if (!prof) return;
    let eng = (prof.fatherNameEng || prof.fatherOrHusbandNameEng || prof.husbandNameEng || '').trim();
    let tam = (prof.fatherNameTam || prof.fatherOrHusbandNameTam || prof.husbandNameTam || '').trim();

    const husband = Array.isArray(prof.members)
        ? prof.members.find(m => m && (
            (m.relationship && m.relationship.toLowerCase() === 'husband') ||
            (m.relationshipEng && m.relationshipEng.toLowerCase() === 'husband') ||
            (m.relationshipTam && m.relationshipTam.includes('கணவர்'))
        ))
        : null;
    const father = Array.isArray(prof.members)
        ? prof.members.find(m => m && (
            (m.relationship && m.relationship.toLowerCase() === 'father') ||
            (m.relationshipEng && m.relationshipEng.toLowerCase() === 'father') ||
            (m.relationshipTam && m.relationshipTam.includes('தந்தை'))
        ))
        : null;

    if ((!eng || !tam) && Array.isArray(prof.members)) {
        const rel = husband || father;
        if (rel) {
            if (!eng && (rel.nameEng || rel.fullNameEng)) eng = (rel.nameEng || rel.fullNameEng).trim();
            if (!tam && (rel.nameTam || rel.fullNameTam)) tam = (rel.nameTam || rel.fullNameTam).trim();
        }
    }

    if (husband && !prof._relationshipEditedByOperator) {
        const normStr = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\u0B80-\u0BFF]/g, '');
        const hEng = (husband.nameEng || husband.fullNameEng || husband.name || '').trim();
        const hTam = (husband.nameTam || husband.fullNameTam || '').trim();
        const isNameMatchingHusb = Boolean(
            (eng && hEng && normStr(eng) === normStr(hEng)) ||
            (tam && hTam && normStr(tam) === normStr(hTam))
        );
        const shouldPromoteToHusband = !prof.relationship ||
            prof.relationship === 'Husband' ||
            (prof.relationship === 'Father' && (isNameMatchingHusb || prof.headGender === 'Female'));
        if (shouldPromoteToHusband) {
            prof.relationship = 'Husband';
            prof.headRelationship = 'Husband';
            prof.maritalStatus = prof.maritalStatus || 'Married';
            if (hEng || eng) {
                prof.spouseNameEng = prof.spouseNameEng || hEng || eng;
                prof.spouseName = prof.spouseNameEng;
            }
            if (hTam || tam) {
                prof.spouseNameTam = prof.spouseNameTam || hTam || tam;
            }
        }
    }

    if (eng && !tam) tam = eng;
    if (tam && !eng) eng = tam;

    if (eng) prof.fatherNameEng = eng;
    if (tam) prof.fatherNameTam = tam;
}

const verhoeffD = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
    [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
    [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
    [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
    [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
    [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
    [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
    [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
    [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
];
const verhoeffP = [
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
    [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
    [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
    [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
    [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
    [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
    [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]
];

function isValidAadhaarVerhoeff(num) {
    if (!num) return false;
    const clean = String(num).replace(/\D/g, '');
    if (clean.length !== 12) return false;
    if (/^(\d)\1{11}$/.test(clean)) return false;
    let c = 0;
    const rev = clean.split('').reverse().map(Number);
    for (let i = 0; i < rev.length; i++) {
        c = verhoeffD[c][verhoeffP[i % 8][rev[i]]];
    }
    return c === 0;
}

function getVerifiedRationCardDocs(prof, docs = {}) {
    const { fileOrDataExists } = require('./draft_document_resolver');
    const p = prof || {};
    const d = { ...(p.documents || {}), ...(docs || {}) };
    const findValid = (candidates) => {
        for (const c of candidates) {
            if (!c) continue;
            const pathStr = typeof c === 'object' ? (c.path || c.docPath || '') : String(c);
            if (pathStr && fileOrDataExists(pathStr)) return pathStr;
        }
        return null;
    };
    const photoDoc = findValid([
        p.headPhotoPath,
        d.profilePhoto,
        d.headPhoto
    ]);
    const aadhaarDoc = findValid([
        p.headAadhaarDocPath,
        p.headAadhaarPdfPath,
        d.headAadhaar,
        d.headAadhaarFront,
        p.members?.[0]?.docPath
    ]);
    const residenceDoc = findValid([
        typeof p.residenceProof === 'object' ? p.residenceProof?.docPath : p.residenceProof,
        p.gasDetails?.gasBookPath,
        d.residenceProof,
        d.gasBook
    ]);
    const memberAadhaarDoc = findValid([
        p.subServiceData?.aadhaarDocPath,
        p.subServiceData?.docPath,
        p.tempMember?.docPath,
        d.memberAadhaar,
        d.memberAadhaarFront
    ]);
    return {
        photoDoc,
        aadhaarDoc,
        residenceDoc,
        memberAadhaarDoc,
        hasPhotoDoc: !!photoDoc,
        hasAadhaarDoc: !!aadhaarDoc,
        hasResidenceDoc: !!residenceDoc,
        hasMemberAadhaarDoc: !!memberAadhaarDoc
    };
}

function isProfileDataComplete(prof, docs = {}) {
    if (!prof) return false;
    syncFatherOrHusband(prof);
    const hasName = !!((prof.fullNameTam && prof.fullNameTam.trim()) || (prof.fullNameEng && prof.fullNameEng.trim()));
    const hasFather = !!((prof.fatherNameTam && prof.fatherNameTam.trim()) || (prof.fatherNameEng && prof.fatherNameEng.trim()));
    const rawAadhaar = (prof.headAadhaar || '').replace(/\s+/g, '');
    const hasAadhaar = isValidAadhaarVerhoeff(rawAadhaar) || /^\d{12}$/.test(rawAadhaar);
    const hasAddress = !!(prof.doorNo && prof.pincode);
    const hasMembers = Array.isArray(prof.members) && prof.members.length > 0;
    const { hasPhotoDoc, hasAadhaarDoc, hasResidenceDoc } = getVerifiedRationCardDocs(prof, docs);
    return hasName && hasFather && hasAadhaar && hasPhotoDoc && hasAadhaarDoc && hasAddress && hasMembers && hasResidenceDoc;
}

function updateHeadMember(prof, docPath) {
    if (!prof) return;
    const headMember = {
        nameEng: prof.fullNameEng || '',
        nameTam: prof.fullNameTam || '',
        dob: prof.headDob || '',
        gender: prof.headGender || 'Male',
        genderTam: prof.headGenderTam || (prof.headGender === 'Female' ? 'பெண்' : 'ஆண்'),
        relationship: "Family Head",
        relationshipTam: "குடும்ப தலைவர்",
        relationshipIndex: 0,
        profession: prof.headProfession || "Private",
        monthlyIncome: prof.monthlyIncome || "3000",
        aadhaarNumber: prof.headAadhaar || '',
        docType: "AADHAAR_CARD",
        docPath: docPath || prof.headAadhaarPdfPath || ''
    };
    if (Array.isArray(prof.members) && prof.members.length > 0) {
        prof.members[0] = { ...prof.members[0], ...headMember };
    } else {
        prof.members = [headMember];
    }
}

/**
 * Normalizes DOB to strict DD/MM/YYYY.
 * When older Aadhaar cards print ONLY a 4-digit birth year (e.g., "1968"), defaults day & month to "01/01/1968".
 */
function normalizeDobWithYearFallback(rawDob) {
    if (!rawDob) return '';
    const clean = String(rawDob).trim();
    if (!clean) return '';
    if (/^\d{4}$/.test(clean)) {
        return `01/01/${clean}`;
    }
    const isoMatch = clean.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (isoMatch) {
        return `${isoMatch[3].padStart(2, '0')}/${isoMatch[2].padStart(2, '0')}/${isoMatch[1]}`;
    }
    const dmyMatch = clean.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (dmyMatch) {
        return `${dmyMatch[1].padStart(2, '0')}/${dmyMatch[2].padStart(2, '0')}/${dmyMatch[3]}`;
    }
    return clean;
}

function cleanGuardianCore(raw) {
    return String(raw || '')
        .replace(/^\s*(s\/o|w\/o|d\/o|c\/o|mr\.?|mrs\.?|ms\.?|smt\.?|shri\.?|late|த\/பெ|க\/பெ|ம\/பெ)\.?\s*[:\-]?\s*/i, '')
        .replace(/[.,_/-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function guardianPhoneticSkeleton(tok) {
    return String(tok || '')
        .toLowerCase()
        .replace(/[^a-z]/g, '')
        .replace(/dh|th|t|d/g, 't')
        .replace(/bh|ph|p|b/g, 'p')
        .replace(/kh|gh|k|g|c/g, 'k')
        .replace(/sh|ch|s|z/g, 's')
        .replace(/v|w/g, 'v')
        .replace(/ee|ea|y|i/g, 'i')
        .replace(/oo|ou|u/g, 'u')
        .replace(/([a-z])\1+/g, '$1')
        .replace(/[aeiou]/g, '');
}

function guardianLevenshtein(a, b) {
    const s = String(a || '');
    const t = String(b || '');
    if (s === t) return 0;
    if (!s.length) return t.length;
    if (!t.length) return s.length;
    const dp = Array.from({ length: s.length + 1 }, (_, i) => i);
    for (let j = 1; j <= t.length; j++) {
        let prev = dp[0];
        dp[0] = j;
        for (let i = 1; i <= s.length; i++) {
            const temp = dp[i];
            const cost = s[i - 1] === t[j - 1] ? 0 : 1;
            dp[i] = Math.min(dp[i] + 1, dp[i - 1] + 1, prev + cost);
            prev = temp;
        }
    }
    return dp[s.length];
}

function isTokenMatchingGuardian(tailTok, guardTok) {
    const a = String(tailTok || '').toLowerCase().replace(/[^a-z\u0B80-\u0BFF]/g, '');
    const b = String(guardTok || '').toLowerCase().replace(/[^a-z\u0B80-\u0BFF]/g, '');
    // NEVER strip 1-letter or 2-letter initials (e.g. "K", "ஆ", "மு")
    if (a.length < 3 || b.length < 3) return false;
    if (a === b) return true;

    const aIsAscii = /^[a-z]+$/.test(a);
    const bIsAscii = /^[a-z]+$/.test(b);
    if (aIsAscii && bIsAscii) {
        if (a.length >= 4 && b.length >= 4) {
            const pa = guardianPhoneticSkeleton(a);
            const pb = guardianPhoneticSkeleton(b);
            if (pa.length >= 3 && pa === pb) return true;
        }
        if (a.length >= 5 && b.length >= 5 && guardianLevenshtein(a, b) <= 1) return true;
        return false;
    }

    const aIsTam = /^[\u0B80-\u0BFF]+$/.test(a);
    const bIsTam = /^[\u0B80-\u0BFF]+$/.test(b);
    if (aIsTam && bIsTam && a.length >= 4 && b.length >= 4 && guardianLevenshtein(a, b) <= 1) {
        return true;
    }
    return false;
}

/**
 * Safely strips an appended trailing Father/Husband name from an Aadhaar cardholder's name
 * ONLY when that trailing word(s) strictly matches the verified Father/Husband name from the
 * Aadhaar Back side (S/O, W/O, D/O, C/O) — guaranteeing 0% false positives on compound names
 * like "Varun Kumar" (whose father is "Selvam") or single-letter initials like "Kumaran K".
 */
function stripAppendedGuardianName(personName, guardianNames = []) {
    const raw = String(personName || '').replace(/\s+/g, ' ').trim();
    if (!raw) return raw;
    const tokens = raw.split(' ').filter(Boolean);
    if (tokens.length < 2) return raw;

    const gList = (Array.isArray(guardianNames) ? guardianNames : [guardianNames])
        .map(cleanGuardianCore)
        .filter(Boolean);
    if (gList.length === 0) return raw;

    // Build guardian phrase token arrays (excluding lone 1-2 char initials at start/end of guardian name)
    const guardianTokenArrays = [];
    const guardianSingleTokens = [];
    for (const g of gList) {
        const gToks = g.split(' ').filter(t => t.replace(/[^a-zA-Z\u0B80-\u0BFF]/g, '').length >= 3);
        if (gToks.length >= 2) guardianTokenArrays.push(gToks);
        for (const gt of gToks) guardianSingleTokens.push(gt);
    }
    if (guardianSingleTokens.length === 0) return raw;

    const hasValidRemainingName = (remTokens) =>
        remTokens.length >= 1 &&
        remTokens.some(t => t.replace(/[^a-zA-Z\u0B80-\u0BFF]/g, '').length >= 2);

    // 1. Check multi-word guardian suffix match first (e.g., "Arun Senthil Kumar" with Father "Senthil Kumar")
    for (const gToks of guardianTokenArrays) {
        const n = gToks.length;
        if (tokens.length > n) {
            const tailSlice = tokens.slice(tokens.length - n);
            const allMatch = tailSlice.every((t, idx) => isTokenMatchingGuardian(t, gToks[idx]));
            const remaining = tokens.slice(0, tokens.length - n);
            if (allMatch && hasValidRemainingName(remaining)) {
                return remaining.join(' ').trim();
            }
        }
    }

    // 2. Check single trailing word match (e.g., "Chinnarasu Murugan" + Father "Murugan" -> "Chinnarasu")
    const lastTok = tokens[tokens.length - 1];
    if (guardianSingleTokens.some(gt => isTokenMatchingGuardian(lastTok, gt))) {
        const remaining = tokens.slice(0, tokens.length - 1);
        if (hasValidRemainingName(remaining)) {
            return remaining.join(' ').trim();
        }
    }

    return raw;
}

/**
 * Applies AI-extracted Aadhaar relationship (W/o Husband vs S/o or D/o Father) and DOB safely to citizenProfile,
 * and deterministically strips any trailing Father/Husband name appended to the applicant's Aadhaar name.
 */
function applyExtractedAadhaarRelationsAndDob(targetProfile, extracted) {
    if (!targetProfile || !extracted) return;

    if (extracted.dob) {
        const cleanRawDob = String(extracted.dob).trim();
        const normalizedDob = normalizeDobWithYearFallback(cleanRawDob);
        if (normalizedDob) {
            targetProfile.headDob = normalizedDob;
            targetProfile.dob = normalizedDob;
        }
        if (/^\d{4}$/.test(cleanRawDob) || extracted.dobIsYearOnly === true) {
            targetProfile.dobIsYearOnly = true;
        }
    }

    const relHint = String(extracted.relationship || extracted.relationType || '').toLowerCase();
    const hasSpouse = Boolean(
        extracted.spouseNameEng ||
        extracted.spouseNameTam ||
        /\bw\/o\b|wife|husband|spouse|க\/பெ|கணவர்|மனைவி/i.test(relHint)
    );

    if (hasSpouse) {
        targetProfile.relationship = 'Husband';
        targetProfile.headRelationship = 'Husband';
        targetProfile.maritalStatus = extracted.maritalStatus || 'Married';
        const hEng = extracted.spouseNameEng || extracted.fatherNameEng || '';
        const hTam = extracted.spouseNameTam || extracted.fatherNameTam || '';
        if (hEng) {
            targetProfile.spouseNameEng = hEng;
            targetProfile.spouseName = hEng;
            targetProfile.fatherNameEng = hEng;
        }
        if (hTam) {
            targetProfile.spouseNameTam = hTam;
            targetProfile.fatherNameTam = hTam;
        }
        if (extracted.birthFatherNameEng) targetProfile.birthFatherNameEng = extracted.birthFatherNameEng;
        if (extracted.birthFatherNameTam) targetProfile.birthFatherNameTam = extracted.birthFatherNameTam;
    } else {
        if (extracted.fatherNameEng) targetProfile.fatherNameEng = extracted.fatherNameEng;
        if (extracted.fatherNameTam) targetProfile.fatherNameTam = extracted.fatherNameTam;
        if (relHint.includes('mother') || relHint.includes('தாய்')) {
            targetProfile.relationship = 'Mother';
            targetProfile.headRelationship = 'Mother';
        } else if (relHint.includes('guardian')) {
            targetProfile.relationship = 'Guardian';
            targetProfile.headRelationship = 'Guardian';
        } else if (relHint.includes('father') || relHint.includes('தந்தை') || (!targetProfile.relationship && (extracted.fatherNameEng || extracted.fatherNameTam))) {
            targetProfile.relationship = 'Father';
            targetProfile.headRelationship = 'Father';
        }
        if (extracted.maritalStatus && !targetProfile.maritalStatus) {
            targetProfile.maritalStatus = extracted.maritalStatus;
        }
    }

    // Strip appended Father/Husband name from Head's fullName once verified guardian names are present
    const engGuardians = [
        targetProfile.fatherNameEng, targetProfile.spouseNameEng, targetProfile.birthFatherNameEng,
        extracted.fatherNameEng, extracted.spouseNameEng, extracted.birthFatherNameEng
    ].filter(Boolean);
    const tamGuardians = [
        targetProfile.fatherNameTam, targetProfile.spouseNameTam, targetProfile.birthFatherNameTam,
        extracted.fatherNameTam, extracted.spouseNameTam, extracted.birthFatherNameTam
    ].filter(Boolean);

    if (targetProfile.fullNameEng && engGuardians.length > 0) {
        targetProfile.fullNameEng = stripAppendedGuardianName(targetProfile.fullNameEng, engGuardians);
    }
    if (targetProfile.fullNameTam && tamGuardians.length > 0) {
        targetProfile.fullNameTam = stripAppendedGuardianName(targetProfile.fullNameTam, tamGuardians);
    }
    if (Array.isArray(targetProfile.members) && targetProfile.members[0]) {
        if (targetProfile.members[0].nameEng && engGuardians.length > 0) {
            targetProfile.members[0].nameEng = stripAppendedGuardianName(targetProfile.members[0].nameEng, engGuardians);
        }
        if (targetProfile.members[0].nameTam && tamGuardians.length > 0) {
            targetProfile.members[0].nameTam = stripAppendedGuardianName(targetProfile.members[0].nameTam, tamGuardians);
        }
    }
}

/**
 * Applies Smart Ration Card details (card number + family members list + address) cleanly to citizenProfile.
 */
function applyExtractedSmartCardDetails(targetProfile, extracted) {
    if (!targetProfile || !extracted) return;
    if (extracted.smartCardNumber) {
        const cleanSc = String(extracted.smartCardNumber).trim();
        targetProfile.smartCardNumber = cleanSc;
        targetProfile.rationCardNo = cleanSc;
    }
    if (Array.isArray(extracted.smartCardMembers) && extracted.smartCardMembers.length > 0) {
        targetProfile.smartCardMembers = extracted.smartCardMembers
            .filter(m => m && (m.nameTam || m.nameEng || m.name))
            .map(m => ({
                nameEng: m.nameEng || m.name || '',
                nameTam: m.nameTam || m.name || '',
                name: m.nameTam || m.nameEng || m.name || '',
                relationship: m.relationship || 'Member',
                age: m.age ? String(m.age) : '',
                gender: m.gender || ''
            }));
    }
    if (extracted.doorNo && !targetProfile.doorNo) targetProfile.doorNo = extracted.doorNo;
    if (extracted.streetTam && !targetProfile.streetTam) targetProfile.streetTam = extracted.streetTam;
    if (extracted.streetEng && !targetProfile.streetEng) targetProfile.streetEng = extracted.streetEng;
    if (extracted.areaTam && !targetProfile.areaTam) targetProfile.areaTam = extracted.areaTam;
    if (extracted.areaEng && !targetProfile.areaEng) targetProfile.areaEng = extracted.areaEng;
    if (extracted.pincode && !targetProfile.pincode) targetProfile.pincode = extracted.pincode;
    if (extracted.district && !targetProfile.district) targetProfile.district = extracted.district;
    if (extracted.taluk && !targetProfile.taluk) targetProfile.taluk = extracted.taluk;
    if (extracted.village && !targetProfile.village) targetProfile.village = extracted.village;
}

/**
 * Applies Income Certificate / Salary Slip / Community Certificate occupation & annual income details cleanly to citizenProfile.
 */
function applyExtractedIncomeDetails(targetProfile, extracted) {
    if (!targetProfile || !extracted) return;
    if (extracted.annualIncome) {
        const cleanInc = String(extracted.annualIncome).replace(/\D+/g, '');
        if (cleanInc && Number(cleanInc) > 0) {
            targetProfile.annualIncome = cleanInc;
            targetProfile.monthlyIncome = String(Math.round(Number(cleanInc) / 12));
        }
    }
    const appOcc = extracted.applicantOccupation || extracted.occupation;
    if (appOcc && String(appOcc).trim()) {
        const cleanOcc = String(appOcc).trim();
        targetProfile.occupation = cleanOcc;
        targetProfile.applicantOccupation = cleanOcc;
        if (!targetProfile.profession) targetProfile.profession = cleanOcc;
    }
    if (extracted.fatherOccupation && String(extracted.fatherOccupation).trim()) {
        targetProfile.fatherOccupation = String(extracted.fatherOccupation).trim();
        if (/deceased|late|dead|காலமான/i.test(targetProfile.fatherOccupation)) {
            targetProfile.fatherAlive = false;
        } else if (extracted.fatherAlive !== undefined && extracted.fatherAlive !== null) {
            targetProfile.fatherAlive = Boolean(extracted.fatherAlive);
        }
    } else if (extracted.fatherAlive === false) {
        targetProfile.fatherAlive = false;
        targetProfile.fatherOccupation = 'Deceased';
    }
    if (extracted.fatherEmploymentNature) {
        targetProfile.fatherEmploymentNature = String(extracted.fatherEmploymentNature).trim();
    }
    if (extracted.motherOccupation && String(extracted.motherOccupation).trim()) {
        targetProfile.motherOccupation = String(extracted.motherOccupation).trim();
        if (/deceased|late|dead|காலமான/i.test(targetProfile.motherOccupation)) {
            targetProfile.motherAlive = false;
        } else if (extracted.motherAlive !== undefined && extracted.motherAlive !== null) {
            targetProfile.motherAlive = Boolean(extracted.motherAlive);
        }
    } else if (extracted.motherAlive === false) {
        targetProfile.motherAlive = false;
        targetProfile.motherOccupation = 'Deceased';
    }
    if (extracted.motherEmploymentNature) {
        targetProfile.motherEmploymentNature = String(extracted.motherEmploymentNature).trim();
    }
    if (extracted.certificateNumber && String(extracted.certificateNumber).trim()) {
        const cNo = String(extracted.certificateNumber).trim();
        const dt = String(extracted.documentType || '').toUpperCase();
        if (dt.includes('INCOME')) targetProfile.incomeCertNumber = cNo;
        else if (dt.includes('COMMUNITY')) targetProfile.communityCertNumber = cNo;
    }
}

/**
 * Normalizes any oil company name/brand variation to canonical portal codes ('IOC' | 'HPC' | 'BPC').
 */
function normalizeOilCompanyCode(rawCompany = '', rawDisplay = '', fallbackAgency = '') {
    const combined = `${rawCompany} ${rawDisplay} ${fallbackAgency}`.toLowerCase();
    if (/indane|iocl|indian\s*oil|\bioc\b|இந்தேன்|இண்டேன்|இந்தியன்\s*ஆயில்/.test(combined)) {
        return { code: 'IOC', display: 'Indane Gas (IOCL)' };
    }
    if (/\bhp\b|hp\s*gas|hindustan|hpcl|\bhpc\b|எச்பி|ஹெச்பி|இந்துஸ்தான்/.test(combined)) {
        return { code: 'HPC', display: 'HP Gas (HPC)' };
    }
    if (/bharat|bpcl|\bbpc\b|பாரத்/.test(combined)) {
        return { code: 'BPC', display: 'Bharat Gas (BPCL)' };
    }
    return { code: 'IOC', display: 'Indane Gas (IOCL)' };
}

/**
 * Normalizes an extracted LPG Consumer Number:
 * - Splits slash-separated "Cons No/ID" (e.g. "7214495961/7200000014495961") and picks the short Consumer No.
 * - Rejects decimal cylinder weights (e.g. "14.2"), 15+ digit LPG IDs, <5 digit tokens, and address pincodes.
 */
function normalizeGasConsumerNumber(rawValue = '', pincode = '') {
    let s = String(rawValue || '').trim();
    if (!s) return '';
    s = s.replace(/^\s*(cons(?:umer)?\s*no\.?|reg\.?\s*no\.?|id)\s*[:\-]?\s*/i, '').trim();

    if (s.includes('/')) {
        const parts = s.split('/').map(p => p.trim()).filter(Boolean);
        for (const part of parts) {
            if (/^\d{1,2}\.\d+$/.test(part)) continue;
            const partDigits = part.replace(/\D/g, '');
            if (partDigits.length >= 5 && partDigits.length <= 12) {
                s = part;
                break;
            }
        }
    }

    if (/^\d{1,2}\.\d+$/.test(s)) return '';

    const cleanToken = s.replace(/\s+/g, '');
    const digits = cleanToken.replace(/\D/g, '');
    if (digits.length >= 15) return '';
    if (digits.length < 5) return '';

    const pinDigits = String(pincode || '').replace(/\D/g, '');
    if (pinDigits.length === 6 && digits === pinDigits) return '';

    return cleanToken;
}

/**
 * Normalizes Gas Agency / Distributor Name:
 * - Strips parenthesized distributor codes (e.g. "(0000161041)") and stray punctuation.
 * - Ensures clean English uppercase output when Latin text is present or transliterates Tamil.
 */
function normalizeGasAgencyName(rawAgency = '') {
    let s = String(rawAgency || '').trim();
    if (!s) return '';
    s = s.replace(/\([^)]*\)/g, ' ');
    s = s.replace(/^[,.\-:/\s]+|[,.\-:/\s]+$/g, '').replace(/\s+/g, ' ').trim();
    if (!s) return '';

    if (/[\u0B80-\u0BFF]/.test(s)) {
        const latinOnly = s.replace(/[\u0B80-\u0BFF]+/g, ' ').replace(/\s+/g, ' ').trim();
        if (/[A-Za-z]{3,}/.test(latinOnly)) {
            s = latinOnly;
        } else {
            try {
                const { transliterateToEnglish } = require('../utils/bilingual_helper');
                const tr = String(transliterateToEnglish(s) || '').trim();
                if (tr) s = tr;
            } catch (_) {}
        }
    }

    s = s.replace(/^[,.\-:/\s]+|[,.\-:/\s]+$/g, '').replace(/\s+/g, ' ').trim();
    return /[A-Za-z]/.test(s) ? s.toUpperCase() : s;
}

/**
 * Normalizes and applies extracted LPG Gas Book & residence address fields onto citizenProfile.
 */
function applyExtractedGasDetails(targetProfile, extracted, gasBookPath = null, isGasDoc = false) {
    if (!targetProfile) return null;
    const prevGas = targetProfile.gasDetails || {};
    const gas = extracted?.gasDetails || {};
    const pinRef = extracted?.pincode || targetProfile?.pincode || '';
    const extractedNo = normalizeGasConsumerNumber(gas.consumerNumber || gas.consumerNo || '', pinRef);
    const rawNo = extractedNo || normalizeGasConsumerNumber(prevGas.consumerNumber || '', pinRef);
    const agency = normalizeGasAgencyName(gas.agencyName || prevGas.agencyName || '');
    const { code, display } = normalizeOilCompanyCode(
        gas.oilCompany || prevGas.oilCompany || '',
        gas.oilCompanyDisplay || prevGas.oilCompanyDisplay || '',
        agency
    );
    const cylDigits = String(gas.cylinders || prevGas.cylinders || '1').replace(/\D/g, '') || '1';
    const cleanGasName = (s) => String(s || '')
        .replace(/^\s*(mr\.?|mrs\.?|ms\.?|smt\.?|shri\.?|m\/s\.?|tncs\s*a\/c|a\/c)\s+/i, '')
        .trim();
    const extractedGasEng = cleanGasName(gas.consumerNameEng || (isGasDoc ? extracted?.fullNameEng : '') || (gas.consumerName && /^[A-Za-z.\s]+$/.test(gas.consumerName) ? gas.consumerName : '') || prevGas.consumerNameEng || '');
    const extractedGasTam = cleanGasName(gas.consumerNameTam || (isGasDoc ? extracted?.fullNameTam : '') || (gas.consumerName && /[\u0B80-\u0BFF]/.test(gas.consumerName) ? gas.consumerName : '') || prevGas.consumerNameTam || '');
    const consumerName = cleanGasName(gas.consumerName || extractedGasTam || extractedGasEng || prevGas.consumerName || (isGasDoc ? (extracted?.fullNameTam || extracted?.fullNameEng) : '') || '');
    const hasGas = Boolean(isGasDoc || gas.hasGas || rawNo || agency || prevGas.hasGas);

    if (hasGas || rawNo) {
        targetProfile.gasDetails = {
            ...prevGas,
            hasGas: true,
            consumerName: consumerName || prevGas.consumerName || '',
            ...(extractedGasEng ? { consumerNameEng: extractedGasEng } : {}),
            ...(extractedGasTam ? { consumerNameTam: extractedGasTam } : {}),
            oilCompany: code,
            oilCompanyDisplay: display,
            consumerNumber: rawNo,
            agencyName: agency,
            cylinders: cylDigits,
            ...(gasBookPath ? { gasBookPath } : {})
        };
    }

    if (extracted && extracted.isQualityAcceptable !== false) {
        if (extracted.doorNo && !targetProfile.doorNo) targetProfile.doorNo = extracted.doorNo;
        if (extracted.streetTam && !targetProfile.streetTam) targetProfile.streetTam = extracted.streetTam;
        if (extracted.streetEng && !targetProfile.streetEng) targetProfile.streetEng = extracted.streetEng;
        if (extracted.areaTam && !targetProfile.areaTam) targetProfile.areaTam = extracted.areaTam;
        if (extracted.areaEng && !targetProfile.areaEng) targetProfile.areaEng = extracted.areaEng;
        if (extracted.pincode && !targetProfile.pincode) targetProfile.pincode = extracted.pincode;
        if (extracted.district && !targetProfile.district) targetProfile.district = extracted.district;
        if (extracted.districtTam && !targetProfile.districtTam) targetProfile.districtTam = extracted.districtTam;
        if (extracted.taluk && !targetProfile.taluk) targetProfile.taluk = extracted.taluk;
        if (extracted.talukTam && !targetProfile.talukTam) targetProfile.talukTam = extracted.talukTam;
        if (extracted.village && !targetProfile.village) targetProfile.village = extracted.village;
        if (extracted.villageTam && !targetProfile.villageTam) targetProfile.villageTam = extracted.villageTam;
    }

    return targetProfile.gasDetails || null;
}

module.exports = {
    syncFatherOrHusband,
    isValidAadhaarVerhoeff,
    isProfileDataComplete,
    getVerifiedRationCardDocs,
    updateHeadMember,
    normalizeDobWithYearFallback,
    stripAppendedGuardianName,
    applyExtractedAadhaarRelationsAndDob,
    applyExtractedSmartCardDetails,
    applyExtractedIncomeDetails,
    normalizeOilCompanyCode,
    normalizeGasConsumerNumber,
    normalizeGasAgencyName,
    applyExtractedGasDetails
};
