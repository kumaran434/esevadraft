// =========================================================================
// TNPDS Change Family Head — Form Steps (Steps 4 to 9)
// Reverse-Engineered & Hardened for Live TNPDS (FAMILY_HEAD_MEMBER_CHANGE)
// =========================================================================
const path = require('path');
const fs = require('fs');
const { assertNoRadwareOrPageRefresh } = require('../../../common/universal_radware_resumption');
const { resolveTargetMemberRow } = require('../remove_member/member_match_resolver');

async function executeChangeHeadFormSteps({
    page,
    subData = {},
    citizenProfile = {},
    options = {},
    onProgress = () => {},
    sharedContext = {}
}) {
    const {
        showBrowserHud = async () => {},
        humanType = async () => {},
        humanClick = async () => false,
        produceCompliantDocument = async (p) => p
    } = sharedContext;

    const newHeadNameTam = String(subData.newHeadNameTam || subData.newHeadName || subData.targetMemberName || '').trim();
    const newHeadNameEng = String(subData.newHeadNameEng || subData.newHeadName || subData.targetMemberName || '').trim();
    const targetAadhaar = String(subData.newHeadAadhaar || '').replace(/\D/g, '');
    const oldHeadNewRelation = String(subData.oldHeadRelation || 'மனைவி').trim();
    const reasonValue = String(subData.reason || subData.reasonEng || 'Others').trim();
    const supportingDocType = String(subData.supportingDocType || 'தடையின்மை / சம்மதக் கடிதம் / ஆதார் அட்டை').trim();

    // -------------------------------------------------------------------------
    // Step 4: Navigate to Service Request Page
    // -------------------------------------------------------------------------
    onProgress('[படி 4/10] 🔗 "குடும்பத் தலைவர் மாற்றம்" சேவை பக்கத்திற்கு செல்கிறது (service-request)...');
    await showBrowserHud('[படி 4/10] சேவை தேர்வு', 'குடும்பத் தலைவர் மாற்றம்');

    const curUrl = page.url();
    if (!curUrl.includes('service-request')) {
        const navMenuSelectors = [
            'a:has-text("குடும்பத் தலைவர் மாற்றம்")',
            'a:has-text("குடும்ப தலைவர் மாற்றம்")',
            'button:has-text("குடும்பத் தலைவர் மாற்றம்")',
            'a[href*="service-request"]'
        ];
        for (const mSel of navMenuSelectors) {
            try {
                const mEl = page.locator(mSel).first();
                if (await mEl.count() > 0 && await mEl.isVisible().catch(() => false)) {
                    await mEl.click({ timeout: 5000 }).catch(() => {});
                    await page.waitForTimeout(2500);
                    if (page.url().includes('service-request')) break;
                }
            } catch (_) {}
        }
        if (!page.url().includes('service-request')) {
            try {
                await page.goto('https://www.tnpds.gov.in/pages/service-request', { waitUntil: 'domcontentloaded', timeout: 25000 });
                await page.waitForTimeout(2500);
            } catch (_) {}
        }
    }

    // -------------------------------------------------------------------------
    // Step 5: Select "குடும்பத் தலைவர் மாற்றம்" from Service Dropdown
    // -------------------------------------------------------------------------
    onProgress('[படி 5/10] 📋 சேவைப் பட்டியலில் "குடும்பத் தலைவர் மாற்றம்" தேர்ந்தெடுக்கப்படுகிறது...');
    try {
        const serviceDropdown = page.locator('select[formcontrolname="selectService"], select#inputGroupSelect02, select[formcontrolname="serviceType"], select').first();
        if (await serviceDropdown.count() > 0 && await serviceDropdown.isVisible().catch(() => false)) {
            const opts = await serviceDropdown.locator('option').allInnerTexts().catch(() => []);
            const headOpt = opts.find(o => o.includes('தலைவர்') || /family\s*head/i.test(o));
            if (headOpt) {
                await serviceDropdown.selectOption({ label: headOpt }).catch(() => {});
                onProgress(`✅ [சேவை தேர்வு] "${headOpt.trim()}" தேர்ந்தெடுக்கப்பட்டது.`);
            } else {
                await serviceDropdown.selectOption({ value: 'FAMILY_HEAD_MEMBER_CHANGE' }).catch(() => {});
            }
            await serviceDropdown.dispatchEvent('change').catch(() => {});
            await page.waitForTimeout(2500);
        }
    } catch (_) {}

    await assertNoRadwareOrPageRefresh(page, null, 'படி 5/10');

    // -------------------------------------------------------------------------
    // Step 6: Inspect Live Family Members Table & DOM Diagnostic Snapshot
    // -------------------------------------------------------------------------
    onProgress('[படி 6/10] 👥 குடும்ப அட்டை உறுப்பினர்கள் அட்டவணை ஆய்வு செய்யப்படுகிறது...');
    await showBrowserHud('[படி 6/10] உறுப்பினர் சரிபார்ப்பு', 'உறுப்பினர்கள் பட்டியல் ஆய்வு...');
    await page.waitForTimeout(1800);

    const domAudit = await page.evaluate(() => {
        const headers = Array.from(document.querySelectorAll('table thead th, table tr th'))
            .map(h => (h.innerText || '').trim().toLowerCase());
        const headerHasSiNo = headers.length > 0 && /^(si\.?\s*no|s\.?\s*no|sl\.?\s*no|வ\.?\s*எண்|#)$/.test(headers[0]);

        const tableRows = Array.from(document.querySelectorAll('table tbody tr')).map((row, idx) => {
            const cells = Array.from(row.querySelectorAll('td')).map(c => (c.innerText || '').trim());
            const firstIsSerial = headerHasSiNo || (/^\d{1,2}$/.test(cells[0] || '') && cells.length >= 7);
            const chk = row.querySelector('input[type="checkbox"], input[type="radio"]');
            const sel = row.querySelector('select');
            const btns = Array.from(row.querySelectorAll('button, a, i[class*="fa-"], svg'))
                .map(b => (b.innerText || b.getAttribute('title') || (typeof b.className === 'string' ? b.className : '') || '').trim())
                .filter(Boolean);

            // Live TNPDS Change Head table (7 cols, NO SI.NO):
            //   [0]=NAME (Eng), [1]=பெயர் (Tam), [2]=உறவு, [3]=பாலினம், [4]=வயது, [5]=நிலைமை, [6]=நடவடிக்கை
            // Remove Member / legacy table (8 cols, WITH SI.NO):
            //   [0]=SI.NO, [1]=NAME (Eng), [2]=பெயர் (Tam), [3]=பாலினம், [4]=வயது, [5]=உறவுமுறை, [6]=நிலைமை, [7]=நடவடிக்கை
            const nameEng = firstIsSerial ? (cells[1] || '') : (cells[0] || '');
            const nameTam = firstIsSerial ? (cells[2] || '') : (cells[1] || '');
            const relCell = firstIsSerial ? (cells[5] || cells[4] || '') : (cells[2] || '');
            const gender = firstIsSerial ? (cells[3] || '') : (cells[3] || '');
            const age = firstIsSerial ? (cells[4] || '') : (cells[4] || '');
            const status = firstIsSerial ? (cells[6] || '') : (cells[5] || '');

            return {
                index: idx,
                siNo: firstIsSerial ? (cells[0] || String(idx + 1)) : String(idx + 1),
                nameEng,
                nameTam,
                gender,
                age,
                relation: relCell,
                status,
                isHead: relCell.includes('தலைவர்') || /head/i.test(relCell),
                hasCheckbox: Boolean(chk),
                isCheckboxDisabled: chk ? Boolean(chk.disabled) : false,
                hasInlineSelect: Boolean(sel),
                actionHints: btns.slice(0, 6),
                fullText: (row.innerText || '').trim()
            };
        });

        const selects = Array.from(document.querySelectorAll('select')).map((s, i) => ({
            idx: i,
            id: s.id || '',
            name: s.getAttribute('name') || '',
            fcn: s.getAttribute('formcontrolname') || '',
            visible: s.offsetWidth > 0 || s.offsetHeight > 0,
            options: Array.from(s.options).map(o => o.text.trim()).slice(0, 12)
        }));

        const fileInputs = Array.from(document.querySelectorAll('input[type="file"]')).map((fi, i) => ({
            idx: i,
            id: fi.id || '',
            name: fi.getAttribute('name') || '',
            fcn: fi.getAttribute('formcontrolname') || '',
            accept: fi.getAttribute('accept') || '',
            visible: fi.offsetWidth > 0 || fi.offsetHeight > 0
        }));

        const uploadButtons = Array.from(document.querySelectorAll('button, input[type="button"], input[type="submit"]'))
            .filter(b => b.offsetWidth > 0 || b.offsetHeight > 0)
            .map(b => (b.innerText || b.value || '').trim())
            .filter(Boolean)
            .slice(0, 15);

        return { count: tableRows.length, headers, rows: tableRows, selects, fileInputs, uploadButtons };
    }).catch(() => ({ count: 0, headers: [], rows: [], selects: [], fileInputs: [], uploadButtons: [] }));

    const auditCount = Number(domAudit?.count || 0);
    const auditRows = Array.isArray(domAudit?.rows) ? domAudit.rows : (Array.isArray(domAudit?.members) ? domAudit.members : []);
    const auditSelects = Array.isArray(domAudit?.selects) ? domAudit.selects : [];
    const auditFileInputs = Array.isArray(domAudit?.fileInputs) ? domAudit.fileInputs : [];
    const auditButtons = Array.isArray(domAudit?.uploadButtons) ? domAudit.uploadButtons : [];

    onProgress(`📊 [குடும்ப அட்டை விவரம்] அட்டவணையில் உள்ள மொத்த உறுப்பினர்கள்: ${auditCount} நபர்(கள்).`);
    if (auditRows.length > 0) {
        const rosterSummary = auditRows
            .map(r => `#${r.index + 1} ${r.nameEng || r.nameTam}${r.nameTam && r.nameEng ? ` / ${r.nameTam}` : ''} (${r.relation || '—'})`)
            .join(' | ');
        onProgress(`👥 [உறுப்பினர் பட்டியல்] ${rosterSummary}`);
    }
    onProgress(`🔍 [DOM ஆய்வு] Selects=${auditSelects.length}, FileInputs=${auditFileInputs.length}, Buttons=[${auditButtons.join(' | ')}]`);

    // Invariant check: Single-member ration card cannot change family head
    if (auditCount <= 1) {
        onProgress('⚠️ **[TNPDS அரசு போர்ட்டல் கட்டுப்பாடு — Single Member Card]**');
        onProgress('📌 இந்த குடும்ப அட்டையில் 1 உறுப்பினர் மட்டுமே உள்ளார். TNPDS விதிகளின்படி 1 நபர் அட்டையில் தலைவரை மாற்ற முடியாது.');
        onProgress('💡 மற்றொரு உறுப்பினரைச் சேர்த்த பிறகே புதிய குடும்பத் தலைவரை நியமிக்க முடியும்.');
        await showBrowserHud('⚠️ 1 உறுப்பினர் மட்டுமே உள்ளார்', 'TNPDS அரசு விதி: தலைவரை மாற்ற 2+ உறுப்பினர்கள் தேவை', 'warning');
        return {
            success: false,
            singleMemberInvariant: true,
            portalBlocked: true,
            message: 'TNPDS அரசு போர்ட்டல் கட்டுப்பாடு: 1 நபர் மட்டுமே உள்ள குடும்ப அட்டையில் தலைவரை மாற்ற முடியாது! குறைந்தபட்சம் 2 உறுப்பினர்கள் இருக்க வேண்டும்.'
        };
    }

    // Resolve Target New Head using our battle-tested Phonetic/Levenshtein Indian-Name Matcher
    // NEVER blindly fall back to Row 0 (e.g. wrong member like SINDHU B) on 3+ member cards!
    const matchRes = resolveTargetMemberRow(auditRows, {
        memberNameTam: newHeadNameTam,
        memberNameEng: newHeadNameEng,
        targetAadhaar
    });

    let selectedRow = matchRes.row || null;
    let copilotAlreadyAssignedHead = false;

    if (!selectedRow) {
        const eligibleSummary = (matchRes.eligibleRows || auditRows.filter(r => !r.isHead))
            .map((r, i) => `${i + 1}. ${r.nameTam || r.nameEng} (${r.nameEng || ''})`)
            .join(' | ');
        onProgress(`🛡️ **[Co-Pilot பாதுகாப்பு — சரியான புதிய தலைவர் தேர்வு]**`);
        onProgress(`📌 தேடிய பெயர் ("${newHeadNameTam || newHeadNameEng || 'குறிப்பிடப்படவில்லை'}") அட்டவணையுடன் துல்லியமாகப் பொருந்தவில்லை. தவறான உறுப்பினரைத் தலைவராக மாற்றுவதைத் தவிர்க்க தானியங்கி தேர்வு நிறுத்தப்பட்டது.`);
        onProgress(`👥 **உறுப்பினர்கள்:** ${eligibleSummary}`);
        onProgress(`👉 **Chrome திரையில் புதிய தலைவராக நியமிக்க வேண்டிய நபரின் Edit (✏️) ஐகானை கிளிக் செய்து "குடும்ப தலைவர்" எனத் தேர்ந்தெடுத்து பச்சை ✓ அழுத்தவும் — உடனே AI தொடரும்!**`);
        await showBrowserHud(
            '👆 [Co-Pilot] புதிய தலைவரைத் தேர்வு செய்யவும்',
            `சரியான நபரின் ✏️ ஐகானை அழுத்தி "குடும்ப தலைவர்" தேர்வு செய்து ✓ கிளிக் செய்யவும்`,
            'warning'
        );

        const waitLimitMs = options.fastTest ? 500 : 180000;
        const startedAt = Date.now();
        while (Date.now() - startedAt < waitLimitMs) {
            if (page.isClosed()) break;
            const pickedNow = await page.evaluate(() => {
                const rows = Array.from(document.querySelectorAll('table tbody tr'));
                const res = [];
                for (let i = 0; i < rows.length; i++) {
                    const cells = Array.from(rows[i].querySelectorAll('td')).map(c => (c.innerText || '').trim());
                    const sel = rows[i].querySelector('select');
                    const selText = sel && sel.selectedIndex >= 0 ? (sel.options[sel.selectedIndex]?.text || '') : '';
                    const relText = selText || cells[2] || cells[5] || '';
                    if (relText.includes('தலைவர்') || /family\s*head/i.test(relText)) {
                        res.push({ index: i, nameEng: cells[0] || '', nameTam: cells[1] || '', hasOpenSelect: Boolean(sel) });
                    }
                }
                return res;
            }).catch(() => []);
            const originalHeadIdx = auditRows.find(r => r.isHead)?.index;
            const newHumanPick = pickedNow.find(p => p.index !== originalHeadIdx && !p.hasOpenSelect);
            if (newHumanPick) {
                selectedRow = auditRows[newHumanPick.index] || newHumanPick;
                copilotAlreadyAssignedHead = true;
                onProgress(`✅ [Co-Pilot கண்டறிந்தது] "${selectedRow.nameTam || selectedRow.nameEng}" புதிய தலைவராகத் தேர்வு செய்யப்பட்டது! அடுத்த கட்டம் தொடர்கிறது...`);
                break;
            }
            await page.waitForTimeout(300);
        }
    }

    const resolvedNewHeadLabel = selectedRow ? (selectedRow.nameTam || selectedRow.nameEng) : (newHeadNameTam || newHeadNameEng || 'புதிய குடும்பத் தலைவர்');
    if (selectedRow) {
        onProgress(`👑 [புதிய தலைவர் பொருத்தம்] "${resolvedNewHeadLabel}" (${selectedRow.nameEng || ''}, வரிசை #${selectedRow.index + 1}, Score=${matchRes.score || 'CoPilot'}) புதிய குடும்பத் தலைவராகத் தேர்ந்தெடுக்கப்படுகிறார்...`);
        await showBrowserHud('[படி 6/10] புதிய தலைவர் தேர்வு', `${resolvedNewHeadLabel} -> குடும்பத் தலைவர்`);
    }

    // Helper: assign a relationship option inside a specific table row:
    //   1) Click Edit (✏️) icon in last cell
    //   2) Select target relationship in inline <select>
    //   3) Click Green Checkmark (✓) save icon in last cell & verify edit mode closes!
    const setRowRelationship = async (rowIdx, wantHead = true, fallbackRelTam = 'மனைவி') => {
        try {
            const row = page.locator('table tbody tr').nth(rowIdx);
            if (await row.count() === 0) return false;
            const actionCell = row.locator('td').last();

            // A. Click Edit icon/button inside this row's action cell if inline <select> is not yet open
            if (await row.locator('select').count() === 0) {
                const editBtn = actionCell.locator(
                    'i[class*="edit"], i[class*="pen"], a[title*="Edit" i], button[title*="Edit" i], button:has-text("Edit"), button:has-text("திருத்து"), a, button, i, svg'
                ).first();
                if (await editBtn.count() > 0 && await editBtn.isVisible().catch(() => false)) {
                    await editBtn.click({ force: true }).catch(() => {});
                    await page.waitForTimeout(1000);
                } else {
                    const fallbackEdit = row.locator('button:has(i.fa-edit), button:has(i.fa-pen), i.fa-edit, i.fa-pencil, .btn-primary').first();
                    if (await fallbackEdit.count() > 0 && await fallbackEdit.isVisible().catch(() => false)) {
                        await fallbackEdit.click({ force: true }).catch(() => {});
                        await page.waitForTimeout(1000);
                    }
                }
            }

            // B. Select relationship dropdown inside row if present
            const relSelect = row.locator('select').first();
            if (await relSelect.count() > 0 && await relSelect.isVisible().catch(() => false)) {
                const opts = await relSelect.locator('option').allInnerTexts().catch(() => []);
                let targetOpt = null;
                if (wantHead) {
                    targetOpt = opts.find(o => o.includes('குடும்ப தலைவர்') || o.includes('குடும்பத் தலைவர்') || /family\s*head/i.test(o) || o.trim() === 'தலைவர்');
                } else {
                    targetOpt = opts.find(o => fallbackRelTam && o.includes(fallbackRelTam))
                        || opts.find(o => o.includes('மனைவி') || /wife/i.test(o))
                        || opts.find(o => o.includes('மற்ற உறவு') || /other/i.test(o));
                }
                if (targetOpt) {
                    await relSelect.selectOption({ label: targetOpt }).catch(() => {});
                    await relSelect.dispatchEvent('input').catch(() => {});
                    await relSelect.dispatchEvent('change').catch(() => {});
                    await relSelect.dispatchEvent('blur').catch(() => {});
                    await page.waitForTimeout(600);
                }
            } else if (wantHead) {
                // C. Otherwise check if row has a radio/checkbox to pick new head
                const picker = row.locator('input[type="radio"], input[type="checkbox"]').first();
                if (await picker.count() > 0 && !(await picker.isDisabled().catch(() => true))) {
                    await picker.click({ force: true }).catch(() => {});
                    await page.waitForTimeout(600);
                }
            }

            // D. Click Green Checkmark (✓) Save icon inside this row's action cell!
            // Live TNPDS renders two icons in actionCell during edit mode: Green ✓ (left) and Red ✕ (right)
            const saveBtn = actionCell.locator(
                'i[class*="check"], i[class*="save"], .fa-check, .fa-save, .text-success, button:has(i[class*="check"]), a:has(i[class*="check"]), span:has(i[class*="check"]), button:has-text("Save"), button:has-text("சேமி"), .btn-success'
            ).first();
            if (await saveBtn.count() > 0 && await saveBtn.isVisible().catch(() => false)) {
                await saveBtn.click({ force: true }).catch(() => {});
                await page.waitForTimeout(1000);
            } else if (await row.locator('select').count() > 0) {
                // Fallback: click the 1st non-cancel clickable element inside the action cell (Green ✓ is always 1st before Red ✕)
                await row.evaluate((tr) => {
                    const tds = tr.querySelectorAll('td');
                    const actTd = tds[tds.length - 1];
                    if (!actTd) return;
                    const candidates = Array.from(actTd.querySelectorAll('a, button, i, span, svg, img'))
                        .filter(el => {
                            const rect = el.getBoundingClientRect();
                            if (rect.width === 0 && rect.height === 0) return false;
                            const sig = `${el.className || ''} ${el.getAttribute('title') || ''} ${el.innerText || ''}`.toLowerCase();
                            return !/times|close|cancel|danger|remove|delete|cross|✕|✖/.test(sig);
                        });
                    if (candidates[0]) candidates[0].click();
                }).catch(() => {});
                await page.waitForTimeout(1000);
            }

            const stillEditing = await row.locator('select').count().catch(() => 0);
            return stillEditing === 0;
        } catch (_) {
            return false;
        }
    };

    if (selectedRow && !copilotAlreadyAssignedHead) {
        const savedOk = await setRowRelationship(selectedRow.index, true, '');
        onProgress(savedOk
            ? `✅ [புதிய தலைவர் சேமிக்கப்பட்டது ✓] "${resolvedNewHeadLabel}" வரிசை "குடும்பத் தலைவர்" ஆகப் புதுப்பித்து ✓ சேமிக்கப்பட்டது.`
            : `⚠️ [புதிய தலைவர்] "${resolvedNewHeadLabel}" தேர்ந்தெடுக்கப்பட்டது (வரிசை ✓ சேமிப்பு நிலையை சரிபார்க்கவும்).`);

        // If previous head row still displays "குடும்ப தலைவர்" with an editable control, update its relation & save with ✓
        const oldHeadRow = auditRows.find(r => r.isHead && r.index !== selectedRow.index);
        if (oldHeadRow) {
            const oldStillHead = await page.locator('table tbody tr').nth(oldHeadRow.index).innerText().catch(() => '');
            if (oldStillHead.includes('தலைவர்') || /head/i.test(oldStillHead)) {
                const oldSaved = await setRowRelationship(oldHeadRow.index, false, oldHeadNewRelation);
                onProgress(oldSaved
                    ? `✅ [முந்தைய தலைவர் உறவு ✓] "${oldHeadRow.nameTam || oldHeadRow.nameEng}" உறவுமுறை "${oldHeadNewRelation}" எனப் புதுப்பித்து ✓ சேமிக்கப்பட்டது.`
                    : `ℹ️ [முந்தைய தலைவர் உறவு] "${oldHeadRow.nameTam || oldHeadRow.nameEng}" உறவுமுறை "${oldHeadNewRelation}" என அமைக்கப்பட்டது.`);
            }
        }
    }

    // -------------------------------------------------------------------------
    // Step 7: Select Reason for Change of Family Head
    // -------------------------------------------------------------------------
    onProgress(`[படி 7/10] 📋 தலைவர் மாற்றத்திற்கான காரணம் (${reasonValue}) தேர்வு செய்யப்படுகிறது...`);
    await showBrowserHud('[படி 7/10] காரணம் தேர்வு', reasonValue);

    try {
        const allVisibleSelects = page.locator('select:visible');
        const selCount = await allVisibleSelects.count().catch(() => 0);
        let reasonDropdown = page.locator('select[formcontrolname="reasonforfamilyHeadForm"], select[name*="reason"]').first();
        if (await reasonDropdown.count() === 0 || !(await reasonDropdown.isVisible().catch(() => false))) {
            // Find the select after service dropdown whose options mention Death/Divorce/Others/இறப்பு/இதர
            for (let si = 1; si < selCount; si++) {
                const cand = allVisibleSelects.nth(si);
                const opts = await cand.locator('option').allInnerTexts().catch(() => []);
                const joined = opts.join(' ');
                if (/இறப்பு|விவாகரத்து|இதர|death|divorce|other|reason|காரணம்/i.test(joined)) {
                    reasonDropdown = cand;
                    break;
                }
            }
        }

        if (await reasonDropdown.count() > 0 && await reasonDropdown.isVisible().catch(() => false)) {
            const opts = await reasonDropdown.locator('option').allInnerTexts().catch(() => []);
            let matchedOpt = null;
            if (reasonValue.includes('இறப்பு') || /death/i.test(reasonValue)) {
                matchedOpt = opts.find(o => o.includes('இறப்பு') || /death/i.test(o));
            } else if (reasonValue.includes('விவாகரத்து') || /divorce/i.test(reasonValue)) {
                matchedOpt = opts.find(o => o.includes('விவாகரத்து') || /divorce/i.test(o));
            } else {
                matchedOpt = opts.find(o => o.includes('இதர') || o.includes('மற்ற') || /others?/i.test(o) || o.includes('விருப்ப'));
            }
            if (!matchedOpt && opts.length > 1) matchedOpt = opts[opts.length - 1];
            if (matchedOpt) {
                await reasonDropdown.selectOption({ label: matchedOpt }).catch(() => {});
                onProgress(`✅ [காரணம் தேர்வு] "${matchedOpt.trim()}" தேர்ந்தெடுக்கப்பட்டது.`);
            }
            await reasonDropdown.dispatchEvent('input').catch(() => {});
            await reasonDropdown.dispatchEvent('change').catch(() => {});
            await page.waitForTimeout(900);
        }

        // Fill Other Reason text box if visible (Golden Rule 7 verified concise Tamil <= 28 chars so portal maxlength never truncates mid-word!)
        const otherReasonInput = page.locator('input[formcontrolname="otherReasonForm"], input[formcontrolname="otherReason"], textarea[formcontrolname="otherReason"], textarea:visible').first();
        if (await otherReasonInput.count() > 0 && await otherReasonInput.isVisible().catch(() => false)) {
            const maxLen = await otherReasonInput.getAttribute('maxlength').then(v => parseInt(v, 10) || 0).catch(() => 0);
            let reasonTamil = String(subData.otherReasonText || 'குடும்ப விருப்ப மாற்றம்').trim();
            if (maxLen > 5 && reasonTamil.length > maxLen) {
                reasonTamil = reasonTamil.slice(0, maxLen).trim();
            }
            await otherReasonInput.fill('').catch(() => {});
            await humanType(page, otherReasonInput, reasonTamil);
            await otherReasonInput.dispatchEvent('input').catch(() => {});
            await otherReasonInput.dispatchEvent('change').catch(() => {});
            await otherReasonInput.dispatchEvent('blur').catch(() => {});
        }
    } catch (_) {}

    // -------------------------------------------------------------------------
    // Step 8: Upload New Head Photo (< 250 KB) & Supporting Document (< 900 KB)
    // -------------------------------------------------------------------------
    onProgress('[படி 8/10] 📄 புதிய தலைவர் புகைப்படம் & ஆதரவு ஆவணம் (< 1 MB) பதிவேற்றப்படுகிறது...');
    await showBrowserHud('[படி 8/10] ஆவணங்கள் பதிவேற்றம்', 'புகைப்படம் & ஆதார ஆவணம் (< 1 MB)');

    // Resolve actual files from subData / citizenProfile.documents
    const rawPhotoPath = subData.newHeadPhotoPath || subData.headPhoto || citizenProfile.documents?.newHeadPhoto || citizenProfile.documents?.profilePhoto || citizenProfile.headPhotoPath || '';
    const rawProofPath = subData.proofDocPath || subData.supportingDoc || subData.docPath || citizenProfile.documents?.changeHeadProof || citizenProfile.documents?.deathCertificate || '';
    const proofFileHint = path.basename(rawProofPath || '').toLowerCase();

    // 8A: Supporting Document Type Dropdown — Strict 1-to-1 Match against TNPDS 4 Official Options:
    //   1. Aadhaar Card (ஆதார் அட்டை)
    //   2. Death Certificate (இறப்பு சான்றிதழ்)
    //   3. Divorce Certificate (விவாகரத்து சான்றிதழ்)
    //   4. No Objection Certificate from RI (வருவாய் ஆய்வாளர் தடையின்மைச் சான்றிதழ்)
    try {
        let docTypeDropdown = page.locator('select[formcontrolname="supportingDocumetsforfamilyHeadForm"], select[name*="supportingDoc"], select[formcontrolname*="document"]').first();
        if (await docTypeDropdown.count() === 0 || !(await docTypeDropdown.isVisible().catch(() => false))) {
            const allVis = page.locator('select:visible');
            const sc = await allVis.count().catch(() => 0);
            for (let si = 1; si < sc; si++) {
                const cand = allVis.nth(si);
                const opts = await cand.locator('option').allInnerTexts().catch(() => []);
                const joined = opts.join(' ');
                if (/ஆவண|ஆதார்|இறப்பு|தடையின்மை|aadhaar|certificate|document|noc/i.test(joined)) {
                    docTypeDropdown = cand;
                    break;
                }
            }
        }
        if (await docTypeDropdown.count() > 0 && await docTypeDropdown.isVisible().catch(() => false)) {
            const opts = await docTypeDropdown.locator('option').allInnerTexts().catch(() => []);
            const docKey = `${supportingDocType} ${proofFileHint}`.toLowerCase();
            let matchedDocOpt = null;
            if (supportingDocType.includes('இறப்பு') || /death/i.test(docKey)) {
                matchedDocOpt = opts.find(o => o.includes('இறப்பு') || /death/i.test(o));
            } else if (supportingDocType.includes('விவாகரத்து') || /divorce/i.test(docKey)) {
                matchedDocOpt = opts.find(o => o.includes('விவாகரத்து') || /divorce/i.test(o));
            } else if (
                (/aadhaar|aadhar/i.test(proofFileHint) && !/noc|consent/i.test(proofFileHint)) ||
                (supportingDocType.includes('ஆதார்') && !supportingDocType.includes('தடையின்மை') && !/noc/i.test(supportingDocType))
            ) {
                matchedDocOpt = opts.find(o => o.includes('ஆதார்') || /aadhaar/i.test(o));
            } else if (
                supportingDocType.includes('தடையின்மை') ||
                supportingDocType.includes('வருவாய் ஆய்வாளர்') ||
                /noc|consent|objection|tadaiyinmai/i.test(docKey)
            ) {
                // Prioritize RI NOC when user uploaded an NOC/Consent certificate or selected RI NOC
                matchedDocOpt = opts.find(o => o.includes('தடையின்மை') || o.includes('வருவாய்') || /no\s*objection|noc/i.test(o));
            } else if (supportingDocType.includes('ஆதார்') || /aadhaar|aadhar/i.test(docKey)) {
                matchedDocOpt = opts.find(o => o.includes('ஆதார்') || /aadhaar/i.test(o));
            }
            if (!matchedDocOpt) {
                matchedDocOpt = opts.find(o => o.includes('தடையின்மை') || /no\s*objection|noc/i.test(o))
                    || opts.find(o => o.includes('ஆதார்') || /aadhaar/i.test(o))
                    || opts[1];
            }
            if (matchedDocOpt) {
                await docTypeDropdown.selectOption({ label: matchedDocOpt }).catch(() => {});
                await docTypeDropdown.dispatchEvent('input').catch(() => {});
                await docTypeDropdown.dispatchEvent('change').catch(() => {});
                onProgress(`✅ [ஆவண வகை] "${matchedDocOpt.trim()}" தேர்ந்தெடுக்கப்பட்டது.`);
                await page.waitForTimeout(800);
            }
        }
    } catch (_) {}

    const allFileInputs = page.locator('input[type="file"]');
    const fileInputCount = await allFileInputs.count().catch(() => 0);

    // 8B: Upload New Head Photo (Studio Pure-White Passport Photo <= 250 KB HD)
    // Strictly targets input[type="file"].first() — NEVER click "+ பதிவேற்றம்" button (pops Windows File Explorer)!
    if (rawPhotoPath && fs.existsSync(rawPhotoPath) && fileInputCount > 0) {
        let compliantPhoto = rawPhotoPath;
        try {
            const { produceCompliantPassportPhoto } = require('../../../../../photo_studio');
            compliantPhoto = await produceCompliantPassportPhoto(rawPhotoPath, { service: 'TNPDS_CHANGE_HEAD', skipFaceExtraction: true });
        } catch (_) {
            compliantPhoto = await produceCompliantDocument(rawPhotoPath, { maxKb: 250 }).catch(() => rawPhotoPath);
        }
        onProgress(`📸 [புகைப்படம்] புதிய தலைவர் புகைப்படம் அப்லோட் செய்யப்படுகிறது: ${path.basename(compliantPhoto)}`);
        try {
            const photoInput = allFileInputs.first();
            await photoInput.setInputFiles(compliantPhoto);
            await photoInput.dispatchEvent('change').catch(() => {});
            await page.waitForTimeout(1200);
            onProgress('✅ [புகைப்படம்] புதிய தலைவர் புகைப்படம் இணைக்கப்பட்டது.');
        } catch (e) {
            onProgress(`⚠️ [புகைப்படம்] இணைப்பு எச்சரிக்கை: ${e.message}`);
        }
    }

    // 8C: Upload Supporting Document (< 900 KB compliant)
    // CRITICAL LIVE-DOM FIX: Strictly use input[type="file"].last() — NEVER match the hidden text form control
    // because TNPDS renders headchangefile as <input hidden type="text">, NOT type="file"!
    let proofAttached = false;
    if (rawProofPath && fs.existsSync(rawProofPath) && fileInputCount > 0) {
        const compliantProof = await produceCompliantDocument(rawProofPath, { maxKb: 900 }).catch(() => rawProofPath);
        onProgress(`📎 [ஆதார ஆவணம்] சான்றிதழ் கோப்பு அப்லோட் செய்யப்படுகிறது: ${path.basename(compliantProof)}`);
        try {
            const docInput = fileInputCount >= 2 ? allFileInputs.last() : allFileInputs.first();
            await docInput.setInputFiles(compliantProof);
            await docInput.dispatchEvent('input').catch(() => {});
            await docInput.dispatchEvent('change').catch(() => {});
            await page.waitForTimeout(900);
            const attachedCount = await docInput.evaluate(el => (el.files ? el.files.length : 0)).catch(() => 0);
            proofAttached = attachedCount > 0;
            onProgress(proofAttached
                ? `✅ [ஆதார ஆவணம்] சான்றிதழ் கோப்பு (${path.basename(compliantProof)}) வெற்றிகரமாக இணைக்கப்பட்டது.`
                : `⚠️ [ஆதார ஆவணம்] கோப்பு இணைப்பு உறுதிப்படுத்தப்படவில்லை — மீண்டும் முயற்சிக்கப்படுகிறது.`);
        } catch (e) {
            onProgress(`⚠️ [ஆதார ஆவணம்] இணைப்பு எச்சரிக்கை: ${e.message}`);
        }
    }

    // 8D: Click ONLY the dark-green Supporting Document Upload button ("பதிவேற்று" / "Upload")!
    // NEVER click the blue photo button ("+ பதிவேற்றம்") — clicking "+ பதிவேற்றம்" pops Windows File Explorer!
    if (proofAttached) {
        try {
            const exactUploadBtn = page.locator('button:visible, input[type="button"]:visible')
                .filter({ hasText: /^\s*(பதிவேற்று|Upload)\s*$/i })
                .first();
            if (await exactUploadBtn.count() > 0 && await exactUploadBtn.isVisible().catch(() => false) && !(await exactUploadBtn.isDisabled().catch(() => false))) {
                await exactUploadBtn.click({ force: true }).catch(() => {});
                onProgress('✅ [ஆவணம் பதிவேற்றம்] "பதிவேற்று" பொத்தான் அழுத்தப்பட்டு ஆதார ஆவணம் போர்ட்டலில் பதிவேற்றப்பட்டது!');
                await page.waitForTimeout(1800);
            }
        } catch (_) {}
    }

    // -------------------------------------------------------------------------
    // Step 9: Tick Outside-Table Self Declaration Checkbox ("உறுதிப்படுத்தல்")
    // -------------------------------------------------------------------------
    onProgress('[படி 9/10] ☑️ சுய அறிவிப்பு (Self Declaration — உறுதிப்படுத்தல்) உறுதிமொழி ஏற்கப்படுகிறது...');
    await showBrowserHud('[படி 9/10] சுய அறிவிப்பு', 'உறுதிமொழி திக் செய்யப்படுகிறது...');

    try {
        const declResult = await page.evaluate(() => {
            const allChks = Array.from(document.querySelectorAll('input[type="checkbox"]')).filter(c => !c.closest('table'));
            for (const c of allChks) {
                if (c.offsetWidth > 0 || c.offsetHeight > 0) {
                    if (!c.checked) {
                        c.click();
                        c.dispatchEvent(new Event('change', { bubbles: true }));
                    }
                    return { found: true, checked: c.checked };
                }
            }
            return { found: false, checked: false };
        }).catch(() => ({ found: false, checked: false }));
        if (declResult.found) {
            onProgress('✅ [சுய அறிவிப்பு] உறுதிமொழி வெற்றிகரமாக ஏற்றுக்கொள்ளப்பட்டது.');
        }
    } catch (_) {}

    return {
        success: true,
        memberCount: domAudit.count,
        targetNewHead: resolvedNewHeadLabel,
        message: 'படிவ விவரங்கள் வெற்றிகரமாகப் பூர்த்தி செய்யப்பட்டன.'
    };
}

module.exports = {
    executeChangeHeadFormSteps
};
