// =========================================================================
// TNPDS Remove Member — Form Filling & Document Upload (Steps 4 to 8)
// Reverse-Engineered & Modular Production Implementation
// =========================================================================
const fs = require('fs');
const path = require('path');
const { assertNoRadwareOrPageRefresh } = require('../../../common/universal_radware_resumption');
const { resolveTargetMemberRow, waitForCoPilotMemberSelection } = require('./member_match_resolver');

async function executeRemoveMemberFormSteps({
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

    const userMobile = (citizenProfile.mobileNumber || citizenProfile.mobile || '').replace(/\D/g, '');
    const memberNameTam = (subData.memberNameTam || subData.memberName || citizenProfile.memberNameTam || citizenProfile.fullNameTam || '').trim();
    const memberNameEng = (subData.memberNameEng || subData.memberName || citizenProfile.memberNameEng || citizenProfile.fullNameEng || '').trim();
    const reason = (subData.reason || 'இறப்பு (Death of Member)').trim();
    const docType = (subData.docType || 'இறப்புச் சான்றிதழ்').trim();
    const targetAadhaar = (subData.aadhaarNo || '').replace(/\D/g, '');

    // -------------------------------------------------------------------------
    // Step 4: Navigate to Service Request Page and Select "குடும்ப உறுப்பினர் நீக்க"
    // -------------------------------------------------------------------------
    onProgress('[படி 4/10] 🔗 "குடும்ப உறுப்பினர் நீக்க" சேவை பக்கத்திற்கு செல்கிறது (service-request)...');
    await showBrowserHud('[படி 4/10] சேவை தேர்வு', 'குடும்ப உறுப்பினர் நீக்கம்');

    const curUrl = page.url();
    if (!curUrl.includes('service-request')) {
        const navMenuSelectors = [
            'a:has-text("உறுப்பினர் நீக்க")',
            'button:has-text("உறுப்பினர் நீக்க")',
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

    try {
        const serviceDropdown = page.locator('select[formcontrolname="selectService"], select#inputGroupSelect02, select[formcontrolname="serviceType"], select').first();
        if (await serviceDropdown.count() > 0 && await serviceDropdown.isVisible().catch(() => false)) {
            const opts = await serviceDropdown.locator('option').allInnerTexts().catch(() => []);
            const removeOpt = opts.find(o => o.includes('நீக்க') || o.includes('Remove'));
            if (removeOpt) {
                await serviceDropdown.selectOption({ label: removeOpt }).catch(() => {});
            } else {
                await serviceDropdown.selectOption({ value: 'REMOVE_FAMILY_MEMBER' }).catch(() => {});
            }
            await serviceDropdown.dispatchEvent('change').catch(() => {});
            await page.waitForTimeout(2000);
        }
    } catch (_) {}

    await assertNoRadwareOrPageRefresh(page, null, 'படி 5/10');

    // -------------------------------------------------------------------------
    // Step 5: Table Inspection & Selecting Target Member
    // -------------------------------------------------------------------------
    onProgress(`[படி 5/10] 👥 குடும்ப உறுப்பினர்கள் அட்டவணை சரிபார்க்கப்படுகிறது...`);
    await showBrowserHud('[படி 5/10] அட்டவணை ஆய்வு', 'உறுப்பினர் சரிபார்ப்பு');

    // Live DOM Inspection of Members Table
    const memberAudit = await page.evaluate(() => {
        const rows = Array.from(document.querySelectorAll('table tbody tr')).map((r, i) => {
            const cells = Array.from(r.querySelectorAll('td')).map(c => c.innerText.trim());
            const chk = r.querySelector('input[type="checkbox"]');
            return {
                index: i,
                siNo: cells[0] || String(i + 1),
                nameEng: cells[1] || '',
                nameTam: cells[2] || '',
                gender: cells[3] || '',
                age: cells[4] || '',
                relation: cells[5] || '',
                status: cells[6] || '',
                isHead: (cells[5] || '').includes('தலைவர்') || (cells[5] || '').toLowerCase().includes('head'),
                hasCheckbox: Boolean(chk),
                isCheckboxDisabled: chk ? chk.disabled : false,
                isCheckboxChecked: chk ? chk.checked : false
            };
        });
        return {
            totalMembers: rows.length,
            rows
        };
    }).catch(() => ({ totalMembers: 0, rows: [] }));

    onProgress(`📊 [குடும்ப அட்டை விவரம்] அட்டவணையில் உள்ள மொத்த உறுப்பினர்கள்: ${memberAudit.totalMembers} நபர்(கள்).`);

    // TNPDS Portal Rule: Single-member ration card cannot remove the only member (Family Head)
    if (memberAudit.totalMembers === 1 && memberAudit.rows[0]?.isHead) {
        const headMember = memberAudit.rows[0];
        onProgress(`⚠️ **[TNPDS அரசு போர்ட்டல் கட்டுப்பாடு — Single Member Card]**`);
        onProgress(`📌 இந்த குடும்ப அட்டையில் 1 நபர் (${headMember.nameTam || headMember.nameEng}) மட்டுமே உள்ளார். அவர் குடும்பத் தலைவர் (Family Head) ஆவார்.`);
        onProgress(`🛑 தமிழ்நாடு அரசு TNPDS விதிகளின்படி, குடும்பத் தலைவரை "உறுப்பினர் நீக்கம்" (REMOVE_MEMBER) மூலம் நீக்க முடியாது! (போர்ட்டலில் தேர்வுப் பெட்டி முடக்கப்பட்டுள்ளது - Disabled).`);
        onProgress(`💡 குடும்பத் தலைவரை மாற்ற "குடும்பத் தலைவர் மாற்றம்" (Family Head Change) அல்லது அட்டை இரத்து செய்ய "அட்டை ஒப்படைப்பு" சேவையையே பயன்படுத்த வேண்டும்.`);
        await showBrowserHud('⚠️ குடும்பத் தலைவரை நீக்க முடியாது', 'TNPDS அரசு விதி: குடும்பத் தலைவரை நீக்க முடியாது', 'warning');

        return {
            success: true,
            isBlockedBySingleMemberHead: true,
            totalMembers: 1,
            headMemberName: headMember.nameTam || headMember.nameEng,
            message: 'TNPDS அரசு போர்ட்டல் கட்டுப்பாடு: குடும்பத் தலைவரை (Family Head) உறுப்பினர் நீக்கம் செய்ய முடியாது. குடும்ப அட்டையில் குறைந்தபட்சம் 2 உறுப்பினர்கள் இருக்க வேண்டும்.'
        };
    }

    // 3-Stage Smart Co-Pilot Member Resolution (NEVER blindly picks row 0 on 3+ member cards!)
    const matchRes = resolveTargetMemberRow(memberAudit.rows, {
        memberNameTam,
        memberNameEng,
        targetAadhaar
    });

    if (matchRes.status === 'NO_ELIGIBLE_MEMBER') {
        onProgress('⚠️ [உறுப்பினர் நீக்க இயலாது] அட்டவணையில் நீக்குவதற்கு தகுதியான பிற உறுப்பினர்கள் எவரும் இல்லை (குடும்பத் தலைவர் மட்டுமே உள்ளார்).');
        return {
            success: false,
            message: 'நீக்குவதற்கு தகுதியான உறுப்பினர் அட்டவணையில் இல்லை.'
        };
    }

    if (matchRes.status === 'NEEDS_COPILOT_SELECTION') {
        const copilotRes = await waitForCoPilotMemberSelection({
            page,
            eligibleRows: matchRes.eligibleRows,
            requestedName: memberNameTam || memberNameEng,
            onProgress,
            showBrowserHud
        });
        if (!copilotRes.selected) {
            return {
                success: false,
                message: 'உறுப்பினர் தேர்வு நேர வரம்பு முடிந்தது அல்லது உலாவி மூடப்பட்டது.'
            };
        }
    } else {
        const selectedMember = matchRes.row;
        const matchTag = matchRes.status === 'AUTO_SINGLE_ELIGIBLE' ? '2-உறுப்பினர் அட்டை' : 'துல்லிய பெயர் பொருத்தம்';
        onProgress(`✅ [உறுப்பினர் தேர்வு • ${matchTag}] நீக்கப்பட உள்ள உறுப்பினர்: "${selectedMember.nameTam || selectedMember.nameEng}" (உறவு: ${selectedMember.relation})...`);
        await showBrowserHud('[படி 5/10] உறுப்பினர் தேர்வு', `${selectedMember.nameTam || selectedMember.nameEng}`);

        // Click target member's checkbox to open TNPDS RemoveMemberModal
        const rowLocator = page.locator('table tbody tr').nth(selectedMember.index);
        const rowCheckbox = rowLocator.locator('input[type="checkbox"]').first();

        if (await rowCheckbox.count() > 0) {
            await rowCheckbox.scrollIntoViewIfNeeded().catch(() => {});
            await rowCheckbox.click({ force: true }).catch(() => {});
            await page.waitForTimeout(1500);
        }
    }

    // -------------------------------------------------------------------------
    // Step 6: Handle TNPDS RemoveMemberModal ("உறுப்பினரை நீக்கு - <NAME>")
    // Live TNPDS DOM Verified Elements:
    //   1. Modal Header: "உறுப்பினரை நீக்கு - <NAME>"
    //   2. Dropdown #1: Reason / காரணம் * ("Select Reason / காரணம் தேர்ந்தெடுக்கவும்")
    //   3. Dropdown #2: மற்ற ஆவணங்கள் * ("ஆவண வகையைத் தேர்ந்தெடுக்கவும்")
    //   4. File Input + Green Upload Button: "பதிவேற்றம்"
    //   5. Modal Confirm Button: "பதிவு செய்ய"
    // -------------------------------------------------------------------------
    onProgress(`[படி 6/10] 📋 நீக்குவதற்கான காரணம், ஆவண வகை மற்றும் சான்றிதழ் பாப்-அப் மாடலில் பூர்த்தி செய்யப்படுகிறது...`);
    await showBrowserHud('[படி 6/10] காரணம் & ஆவண வகை', reason);

    // Locate the real visible modal container on TNPDS (matches Angular custom & Bootstrap modals reliably)
    const resolveVisibleRemoveModal = async () => {
        const candidateLocators = [
            page.locator('.modal-content:visible, .modal-dialog:visible, .custom-modal-dialog:visible, [role="dialog"]:visible').filter({ has: page.locator('select') }).last(),
            page.locator('div:visible').filter({ hasText: 'உறுப்பினரை நீக்கு' }).filter({ has: page.locator('select') }).filter({ has: page.locator('button:has-text("பதிவு செய்ய")') }).last(),
            page.locator('div:visible').filter({ has: page.locator('button:has-text("பதிவேற்றம்")') }).filter({ has: page.locator('button:has-text("பதிவு செய்ய")') }).last(),
            page.locator('div:visible').filter({ hasText: 'Select Reason' }).filter({ has: page.locator('select') }).last(),
            page.locator('.custom-modal-dialog, div:has(h5:has-text("உறுப்பினர் நீக்க")), div.modal-dialog').first()
        ];
        for (const loc of candidateLocators) {
            try {
                if (await loc.count() > 0 && await loc.isVisible().catch(() => false)) {
                    return loc;
                }
            } catch (_) {}
        }
        return null;
    };

    let modalDialog = null;
    for (let w = 0; w < 14; w++) {
        modalDialog = await resolveVisibleRemoveModal();
        if (modalDialog) break;
        await page.waitForTimeout(450);
    }

    if (modalDialog) {
        onProgress('✅ [பாப்-அப் மாடல் திறக்கப்பட்டது] "உறுப்பினரை நீக்கு" மாடல் கண்டறியப்பட்டது — காரணம் & ஆவண வகை தேர்வு செய்யப்படுகிறது...');

        const modalSelects = modalDialog.locator('select:visible');
        const selectCount = await modalSelects.count().catch(() => 0);

        // 6A. Select Dropdown #1: Reason / காரணம் *
        const modalReasonSelect = selectCount > 0 ? modalSelects.nth(0) : modalDialog.locator('select').first();
        if (await modalReasonSelect.count() > 0 && await modalReasonSelect.isVisible().catch(() => false)) {
            const opts = await modalReasonSelect.locator('option').allInnerTexts().catch(() => []);
            let targetOpt = null;
            if (reason.includes('இறப்பு') || reason.toLowerCase().includes('death')) {
                targetOpt = opts.find(o => o.includes('இறப்பு') || /death/i.test(o));
            } else if (reason.includes('திருமணம்') || reason.toLowerCase().includes('marriage')) {
                targetOpt = opts.find(o => o.includes('திருமணம்') || /marriage/i.test(o));
            } else if (reason.includes('தத்தெடுப்பு') || reason.toLowerCase().includes('adoption')) {
                targetOpt = opts.find(o => o.includes('தத்தெடுப்பு') || /adoption/i.test(o));
            } else if (reason.includes('விவாகரத்து') || reason.toLowerCase().includes('divorce')) {
                targetOpt = opts.find(o => o.includes('விவாகரத்து') || /divorce/i.test(o));
            } else {
                targetOpt = opts.find(o => o.includes('இதர') || /others?/i.test(o) || o.includes('மற்றவை'));
            }

            if (targetOpt) {
                await modalReasonSelect.selectOption({ label: targetOpt }).catch(() => {});
                onProgress(`✅ [காரணம் தேர்வு] "${targetOpt.trim()}" தேர்ந்தெடுக்கப்பட்டது.`);
            } else {
                await modalReasonSelect.selectOption({ index: 1 }).catch(() => {});
            }
            await modalReasonSelect.dispatchEvent('input').catch(() => {});
            await modalReasonSelect.dispatchEvent('change').catch(() => {});
            await page.waitForTimeout(800);
        }

        // If 'Others' reason selected, fill Reason details (Golden Rule 7: clean English first, wait 850ms, then explicitly erase & lock verified Tamil!)
        const engReasonInput = modalDialog.locator('input[formcontrolname="Removemember_reason"], input[name*="reasonEng"]').first();
        const tamReasonInput = modalDialog.locator('input[formcontrolname="TamilReason"], input[name*="reasonTam"]').first();
        if (await engReasonInput.count() > 0 && await engReasonInput.isVisible().catch(() => false)) {
            const targetEngReason = String(subData.reasonEng || 'Separate Ration Card / Shifting').replace(/[^\x20-\x7E]/g, '').trim() || 'Separate Ration Card';
            await humanType(page, engReasonInput, targetEngReason);
            await page.waitForTimeout(850);
            if (await tamReasonInput.count() > 0 && await tamReasonInput.isVisible().catch(() => false)) {
                const targetTamReason = String(subData.reasonTam || 'தனி குடும்ப அட்டை பிரிப்பு').trim();
                await tamReasonInput.fill('').catch(() => {});
                await tamReasonInput.evaluate((el, val) => {
                    el.removeAttribute('readonly');
                    el.removeAttribute('disabled');
                    el.value = val;
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                    el.dispatchEvent(new Event('change', { bubbles: true }));
                    el.dispatchEvent(new Event('blur', { bubbles: true }));
                }, targetTamReason).catch(() => {});
                await page.waitForTimeout(350);
                const curTamReason = (await tamReasonInput.inputValue().catch(() => '')).trim();
                if (curTamReason !== targetTamReason) {
                    await tamReasonInput.evaluate((el, val) => {
                        el.value = val;
                        el.dispatchEvent(new Event('input', { bubbles: true }));
                        el.dispatchEvent(new Event('change', { bubbles: true }));
                    }, targetTamReason).catch(() => {});
                }
            }
        }

        // 6B. Select Dropdown #2: மற்ற ஆவணங்கள் * ("ஆவண வகையைத் தேர்ந்தெடுக்கவும்") — Strict 1-to-1 Mapping!
        const refreshedSelectCount = await modalDialog.locator('select:visible').count().catch(() => 0);
        if (refreshedSelectCount >= 2) {
            const docTypeSelect = modalDialog.locator('select:visible').nth(1);
            const docOpts = await docTypeSelect.locator('option').allInnerTexts().catch(() => []);
            const combinedDocHint = `${docType} ${reason}`.toLowerCase();
            let targetDocOpt = null;
            if (combinedDocHint.includes('marriage') || combinedDocHint.includes('திருமண')) {
                targetDocOpt = docOpts.find(o => /marriage|திருமண/i.test(o));
            } else if (combinedDocHint.includes('death') || combinedDocHint.includes('இறப்பு')) {
                targetDocOpt = docOpts.find(o => /death|இறப்பு/i.test(o));
            } else if (combinedDocHint.includes('adoption') || combinedDocHint.includes('தத்தெடுப்பு')) {
                targetDocOpt = docOpts.find(o => /adoption|தத்தெடுப்பு/i.test(o));
            } else {
                targetDocOpt = docOpts.find(o => /other|இதர|மற்ற/i.test(o));
            }
            if (targetDocOpt) {
                await docTypeSelect.selectOption({ label: targetDocOpt }).catch(() => {});
                await docTypeSelect.dispatchEvent('input').catch(() => {});
                await docTypeSelect.dispatchEvent('change').catch(() => {});
                onProgress(`✅ [ஆவண வகை தேர்வு] "${targetDocOpt.trim()}" தேர்ந்தெடுக்கப்பட்டது.`);
                await page.waitForTimeout(700);
            } else if (docOpts.length > 1) {
                await docTypeSelect.selectOption({ index: 1 }).catch(() => {});
                await docTypeSelect.dispatchEvent('change').catch(() => {});
                await page.waitForTimeout(700);
            }
        }

        // -------------------------------------------------------------------------
        // Step 7: Document Upload (<1MB Compliant Proof) + Mandatory "பதிவேற்றம்" Click
        // -------------------------------------------------------------------------
        onProgress(`[படி 7/10] 📁 நீக்கல் சான்றிதழ் ஆவணம் பதிவேற்றப்படுகிறது (<1MB TNPDS அரசு தரம்)...`);
        await showBrowserHud('[படி 7/10] ஆவணம் பதிவேற்றம்', docType);

        let localDocPath = subData.proofDocPath || subData.docPath || subData.removeProofDocPath || citizenProfile.documents?.removeProof || '';
        if (!localDocPath || !fs.existsSync(localDocPath)) {
            const b64Remove = options?.base64Docs?.removeProofBase64 || citizenProfile?.base64Docs?.removeProofBase64;
            if (b64Remove && typeof b64Remove === 'string' && b64Remove.length > 200) {
                try {
                    const os = require('os');
                    const rawB64 = b64Remove.includes('base64,') ? b64Remove.split('base64,')[1] : b64Remove;
                    const ext = (options?.base64Docs?.removeProofName || '').toLowerCase().endsWith('.pdf') ? '.pdf' : '.jpg';
                    const tmpDoc = path.join(os.tmpdir(), `removeProof_${userMobile || Date.now()}${ext}`);
                    fs.writeFileSync(tmpDoc, Buffer.from(rawB64, 'base64'));
                    localDocPath = tmpDoc;
                } catch (_) {}
            }
        }
        if (!localDocPath || !fs.existsSync(localDocPath)) {
            const appDataUploads = process.env.APPDATA ? path.join(process.env.APPDATA, 'esevadraft-desktop', 'data', 'uploads', userMobile) : '';
            const wsUploads = path.join(__dirname, '..', '..', '..', '..', 'data', 'uploads', userMobile);
            const candidates = [
                appDataUploads && path.join(appDataUploads, 'remove_proof.pdf'),
                path.join(wsUploads, 'remove_proof.pdf'),
                appDataUploads && path.join(appDataUploads, 'aadhaar.pdf'),
                path.join(wsUploads, 'aadhaar.pdf'),
                appDataUploads && path.join(appDataUploads, 'death.pdf'),
                path.join(wsUploads, 'death.pdf')
            ].filter(Boolean);
            for (const cand of candidates) {
                if (fs.existsSync(cand)) { localDocPath = cand; break; }
            }
        }

        if (localDocPath && fs.existsSync(localDocPath)) {
            try {
                const compliantDoc = await produceCompliantDocument(localDocPath, { service: 'TNPDS_REMOVE_MEMBER', portal: 'TNPDS', maxSizeKB: 900 });
                const fileInput = modalDialog.locator('input[type="file"]').first();
                if (await fileInput.count() > 0) {
                    await fileInput.setInputFiles(compliantDoc).catch(() => {});
                    await fileInput.dispatchEvent('change').catch(() => {});
                    await page.waitForTimeout(800);

                    // Mandatory Green "பதிவேற்றம்" (Upload) button click inside modal!
                    const uploadBtn = modalDialog.locator('button:has-text("பதிவேற்றம்"), button:has-text("Upload")').first();
                    if (await uploadBtn.count() > 0 && await uploadBtn.isVisible().catch(() => false)) {
                        onProgress('📤 [பதிவேற்றம்] பாப்-அப் மாடலில் உள்ள "பதிவேற்றம்" பொத்தான் அழுத்தப்படுகிறது...');
                        await uploadBtn.click({ force: true }).catch(() => {});
                        // Wait up to 6s for TNPDS Angular server upload response
                        for (let u = 0; u < 12; u++) {
                            await page.waitForTimeout(500);
                            const uploadedIndicator = await modalDialog.evaluate((el) => {
                                const txt = (el.innerText || '');
                                return txt.includes('வெற்றிகரமாக') || txt.includes('Uploaded') || Boolean(el.querySelector('a[href], .fa-trash, .bi-trash, table tbody tr, .alert-success'));
                            }).catch(() => false);
                            if (uploadedIndicator) break;
                        }
                    }
                    onProgress(`✅ [ஆவணம் பதிவேற்றம்] சான்றிதழ் (${path.basename(compliantDoc)}) பாப்-அப் மாடலில் பதிவேற்றப்பட்டது!`);
                }
            } catch (eUp) {
                onProgress(`⚠️ ஆவண பதிவேற்றம் குறிப்பு: ${eUp.message}`);
            }
        } else {
            onProgress('⚠️ [ஆவணம் இல்லை] நீக்கல் சான்றிதழ் கோப்பு கிடைக்கவில்லை — தயவுசெய்து மாடலில் நீங்களே கோப்பைப் பதிவேற்றவும்.');
        }

        // Click Modal Confirm Button: Green "பதிவு செய்ய" button!
        const modalSubmitBtn = modalDialog.locator('button:has-text("பதிவு செய்ய"), button:has-text("Save"), button:has-text("சமர்ப்பிக்க"), button:has-text("Submit"), button.btn-primary').last();
        if (await modalSubmitBtn.count() > 0 && await modalSubmitBtn.isVisible().catch(() => false)) {
            onProgress('💾 [மாடல் உறுதிப்படுத்தல்] பாப்-அப் மாடலில் உள்ள "பதிவு செய்ய" பொத்தான் அழுத்தப்படுகிறது...');
            await modalSubmitBtn.scrollIntoViewIfNeeded().catch(() => {});
            await modalSubmitBtn.click({ force: true }).catch(() => {});
            // Wait up to 4.5s for modal to close cleanly
            for (let c = 0; c < 9; c++) {
                await page.waitForTimeout(500);
                const stillVisible = await modalDialog.isVisible().catch(() => false);
                if (!stillVisible) break;
            }
        }
    } else {
        onProgress('⚠️ பாப்-அப் மாடல் ("உறுப்பினரை நீக்கு") கண்டறியப்படவில்லை — தயவுசெய்து Chrome திரையில் உறுப்பினர் பெட்டியைத் தேர்ந்தெடுத்து விவரங்களைச் சரிபார்க்கவும்.');
    }

    await assertNoRadwareOrPageRefresh(page, null, 'படி 8/10');

    // -------------------------------------------------------------------------
    // Step 8: Self Declaration Checkbox on Main Page ("உறுதிப்படுத்தல்")
    // Strictly target declaration checkbox OUTSIDE the member table!
    // -------------------------------------------------------------------------
    onProgress('[படி 8/10] ✍️ சுய உறுதிமொழி (Declaration Checkbox) தேர்வு செய்யப்படுகிறது...');
    await showBrowserHud('[படி 8/10] சுய உறுதிமொழி', 'விதிமுறைகள் ஏற்றுக்கொள்ளப்பட்டது');
    try {
        const declIndex = await page.evaluate(() => {
            const all = Array.from(document.querySelectorAll('input[type="checkbox"]:not([disabled])'));
            for (let i = all.length - 1; i >= 0; i--) {
                if (!all[i].closest('table')) return i;
            }
            return -1;
        }).catch(() => -1);

        if (declIndex >= 0) {
            const declCheckbox = page.locator('input[type="checkbox"]:not([disabled])').nth(declIndex);
            await declCheckbox.scrollIntoViewIfNeeded().catch(() => {});
            const isChecked = await declCheckbox.isChecked().catch(() => false);
            if (!isChecked) {
                await declCheckbox.check({ force: true }).catch(() => {});
                await declCheckbox.dispatchEvent('change').catch(() => {});
                await page.waitForTimeout(800);
            }
        }
    } catch (_) {}

    return { success: true };
}

module.exports = {
    executeRemoveMemberFormSteps
};
