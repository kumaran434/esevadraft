// =========================================================================
// TNPDS Remove Member — 3-Stage Smart Co-Pilot Member Match Resolver
// Prevents accidental deletion of the wrong member on 3+ member ration cards
// =========================================================================

function normalizeName(str) {
    return String(str || '')
        .toLowerCase()
        .replace(/[.,_/-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

// Indian-name Phonetic Skeleton (collapses Tamil/English spelling variants like:
// Sindhu <-> Sinthu <-> Sindu <-> Sendhu, Kavya <-> Kaviya, Sharanya <-> Saranya, Karthik <-> Kartik, Prabhu <-> Prabu)
function englishPhoneticKey(str) {
    return normalizeName(str)
        .replace(/[^a-z ]/g, '')
        .replace(/dh|th|t|d/g, 't')
        .replace(/bh|ph|p|b/g, 'p')
        .replace(/kh|gh|k|g|c/g, 'k')
        .replace(/sh|ch|s|z/g, 's')
        .replace(/v|w/g, 'v')
        .replace(/ee|ea|y|i/g, 'i')
        .replace(/oo|ou|u/g, 'u')
        .replace(/([a-z])\1+/g, '$1')
        .replace(/[aeiou]/g, '')
        .trim();
}

function levenshteinDistance(a, b) {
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

function getSignificantTokens(norm) {
    return norm.split(' ').filter(t => t.length >= 3);
}

function scoreMemberMatch(row, targets) {
    const rowTam = normalizeName(row.nameTam);
    const rowEng = normalizeName(row.nameEng);
    const rowCombined = `${rowTam} ${rowEng}`.trim();
    const { normTam, normEng, tamTokens, engTokens, engPhoneticTokens, targetAadhaar } = targets;

    let score = 0;

    if (targetAadhaar && targetAadhaar.length >= 4 && rowCombined.includes(targetAadhaar.slice(-4))) {
        score = Math.max(score, 120);
    }
    if (normTam && rowTam && rowTam === normTam) score = Math.max(score, 100);
    if (normEng && rowEng && rowEng === normEng) score = Math.max(score, 100);

    if (normTam && rowTam && (rowTam.includes(normTam) || normTam.includes(rowTam))) {
        score = Math.max(score, 85);
    }
    if (normEng && rowEng && (rowEng.includes(normEng) || normEng.includes(rowEng))) {
        score = Math.max(score, 85);
    }

    const rowTamTokens = getSignificantTokens(rowTam);
    const rowEngTokens = getSignificantTokens(rowEng);

    for (const tk of tamTokens) {
        if (rowTamTokens.some(rt => rt === tk || rt.includes(tk) || tk.includes(rt))) {
            score = Math.max(score, 70);
        }
    }
    for (const tk of engTokens) {
        if (rowEngTokens.some(rt => rt === tk || rt.includes(tk) || tk.includes(rt))) {
            score = Math.max(score, 70);
        }
    }

    // Phonetic skeleton match (Sindhu <-> Sinthu <-> Sindu <-> Sendhu, Kavya <-> Kaviya, etc.)
    if (score === 0 && engPhoneticTokens.length > 0 && rowEngTokens.length > 0) {
        const rowPhonetics = rowEngTokens.map(englishPhoneticKey).filter(p => p.length >= 3);
        for (const pt of engPhoneticTokens) {
            if (rowPhonetics.some(rp => rp === pt || (rp.length >= 3 && pt.length >= 3 && (rp.startsWith(pt) || pt.startsWith(rp))))) {
                score = Math.max(score, 60);
            }
        }
    }

    // Fuzzy typo tolerance (Levenshtein distance <= 1 for 4-6 char tokens, <= 2 for 7+ char tokens)
    if (score === 0 && engTokens.length > 0 && rowEngTokens.length > 0) {
        for (const tk of engTokens) {
            if (tk.length < 4) continue;
            const maxDist = tk.length >= 7 ? 2 : 1;
            for (const rt of rowEngTokens) {
                if (rt.length < 4) continue;
                if (levenshteinDistance(tk, rt) <= maxDist) {
                    score = Math.max(score, 50);
                }
            }
        }
    }

    return score;
}

/**
 * 3-Stage Member Resolution:
 *   Stage 1: Only 1 removable non-head member (2-member card) -> safe auto-select
 *   Stage 2: 3+ member card with 1 unique highest-scoring name/Aadhaar match -> safe auto-select
 *   Stage 3: 3+ member card with 0 matches or ambiguous tie -> NEVER guess! Trigger Co-Pilot human checkbox selection
 */
function resolveTargetMemberRow(rows = [], { memberNameTam = '', memberNameEng = '', targetAadhaar = '' } = {}) {
    const eligibleRows = (Array.isArray(rows) ? rows : []).filter(r => r && !r.isHead && !r.isCheckboxDisabled);

    if (eligibleRows.length === 0) {
        return { status: 'NO_ELIGIBLE_MEMBER', row: null, eligibleRows: [], topMatches: [] };
    }

    // Stage 1: Strictly 1 removable member (2-member ration card) -> 100% unambiguous
    if (eligibleRows.length === 1) {
        return {
            status: 'AUTO_SINGLE_ELIGIBLE',
            row: eligibleRows[0],
            eligibleRows,
            topMatches: [eligibleRows[0]]
        };
    }

    // Stage 2: 3+ member card -> score every eligible member
    const normTam = normalizeName(memberNameTam);
    const normEng = normalizeName(memberNameEng);
    const engTokens = getSignificantTokens(normEng);
    const targets = {
        normTam,
        normEng,
        tamTokens: getSignificantTokens(normTam),
        engTokens,
        engPhoneticTokens: engTokens.map(englishPhoneticKey).filter(p => p.length >= 3),
        targetAadhaar: String(targetAadhaar || '').replace(/\D/g, '')
    };

    const scored = eligibleRows.map(row => ({
        row,
        score: scoreMemberMatch(row, targets)
    }));

    const maxScore = Math.max(...scored.map(s => s.score));
    const topMatches = maxScore > 0 ? scored.filter(s => s.score === maxScore).map(s => s.row) : [];

    if (topMatches.length === 1) {
        return {
            status: 'AUTO_EXACT_MATCH',
            row: topMatches[0],
            eligibleRows,
            topMatches,
            score: maxScore
        };
    }

    // Stage 3: Zero matches OR ambiguous tie across 2+ members -> NEVER blindly click row 0!
    return {
        status: 'NEEDS_COPILOT_SELECTION',
        row: null,
        eligibleRows,
        topMatches
    };
}

async function waitForCoPilotMemberSelection({
    page,
    eligibleRows = [],
    requestedName = '',
    onProgress = () => {},
    showBrowserHud = async () => {},
    timeoutMs = 180000
}) {
    const memberSummaryList = eligibleRows
        .map((r, idx) => `${idx + 1}. ${r.nameTam || r.nameEng}${r.relation ? ` (${r.relation})` : ''}`)
        .join(' | ');

    onProgress(`🛡️ **[Co-Pilot பாதுகாப்பு — பல உறுப்பினர் அட்டை]**`);
    onProgress(`📌 தேடிய பெயர் ("${requestedName || 'குறிப்பிடப்படவில்லை'}") அட்டவணையில் பல உறுப்பினர்களுடன் துல்லியமாகப் பொருந்தாததால், தவறான நபர் நீக்கப்படுவதைத் தவிர்க்க ஆட்டோமேஷன் பாதுகாப்பாக நிறுத்தப்பட்டுள்ளது.`);
    onProgress(`👥 **அட்டவணையில் உள்ள நீக்கத் தகுதியான உறுப்பினர்கள்:** ${memberSummaryList}`);
    onProgress(`👉 **Chrome திரையில் நீக்க வேண்டிய சரியான உறுப்பினரின் Checkbox-ஐ மட்டும் கிளிக் செய்யவும் — அடுத்த நொடியே AI தானாக காரணம் & சான்றிதழை நிரப்பித் தொடரும்!**`);

    await showBrowserHud(
        '👆 [Co-Pilot] சரியான உறுப்பினரை டிக் செய்யவும்',
        'தவறான நபர் நீக்கப்படுவதைத் தவிர்க்க, அட்டவணையில் நீக்க வேண்டியவரின் Checkbox-ஐ கிளிக் செய்யவும் — உடனே AI தொடரும்!',
        'warning'
    );

    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
        if (page.isClosed()) {
            return { selected: false, reason: 'PAGE_CLOSED' };
        }
        const detected = await page.evaluate(() => {
            const modal = document.querySelector('.custom-modal-dialog, div.modal-dialog');
            const modalVisible = Boolean(modal && (modal.offsetWidth > 0 || modal.offsetHeight > 0));
            const rows = Array.from(document.querySelectorAll('table tbody tr'));
            for (let i = 0; i < rows.length; i++) {
                const chk = rows[i].querySelector('input[type="checkbox"]');
                if (chk && !chk.disabled && chk.checked) {
                    const cells = Array.from(rows[i].querySelectorAll('td')).map(c => c.innerText.trim());
                    return {
                        selected: true,
                        modalVisible,
                        rowIndex: i,
                        nameEng: cells[1] || '',
                        nameTam: cells[2] || '',
                        relation: cells[5] || ''
                    };
                }
            }
            if (modalVisible) {
                return { selected: true, modalVisible: true, rowIndex: -1, nameEng: '', nameTam: '', relation: '' };
            }
            return { selected: false };
        }).catch(() => ({ selected: false }));

        if (detected && detected.selected) {
            const chosenLabel = detected.nameTam || detected.nameEng || 'ஆப்ரேட்டர் தேர்வு செய்த உறுப்பினர்';
            onProgress(`✅ [Co-Pilot கண்டறிந்தது] "${chosenLabel}" தேர்வு செய்யப்பட்டது! இப்போது காரணம் மற்றும் சான்றிதழ் தானாகப் பூர்த்தி செய்யப்படுகிறது...`);
            await showBrowserHud('[படி 5/10] Co-Pilot தேர்வு வெற்றி', chosenLabel, 'success');
            await page.waitForTimeout(800);
            return detected;
        }
        await page.waitForTimeout(250);
    }

    return { selected: false, reason: 'TIMEOUT' };
}

module.exports = {
    resolveTargetMemberRow,
    waitForCoPilotMemberSelection
};
