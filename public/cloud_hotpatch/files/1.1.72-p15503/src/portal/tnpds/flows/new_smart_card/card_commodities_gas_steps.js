/**
 * TNPDS New Smart Card - Steps 37 to 46: Card Option, Residence Proof, & Gas Details
 */
const fs = require('fs');
const path = require('path');
const { verifyServerUploadConfirmed, fillAndVerifyInput, selectAndVerifyOption, waitForCopilotStepRecovery } = require('../../../common/strict_step_gate');

let produceCompliantDocument;
for (const candidate of [
    '../../../../../photo_studio',
    path.join(__dirname, '..', '..', '..', '..', '..', 'photo_studio.js'),
    process.resourcesPath ? path.join(process.resourcesPath, 'photo_studio.js') : ''
].filter(Boolean)) {
    try {
        const ps = require(candidate);
        if (ps && ps.produceCompliantDocument) {
            produceCompliantDocument = ps.produceCompliantDocument;
            break;
        }
    } catch (_) {}
}
if (!produceCompliantDocument) produceCompliantDocument = async (p) => p;

async function executeCommoditiesAndGasSteps(page, citizenProfile, docPrep, options, onProgress, sharedContext, logDiag, takeStepSnapshot, scanAndBroadcastToasts) {
    const {
        requestReplacementFileFromUser = async () => null,
        showBrowserHud = async () => {}
    } = sharedContext;
    const isMockSandboxMode = options?.mockSandbox !== false && options?.isMockSandboxMode !== false;
    const { optimizedGasBook, rawGasBook } = docPrep || {};

    // படி 37: அட்டை வகை தேர்வு (அரிசி அட்டை — Strict Step Gate)
    onProgress('📍 [படி 37/51] அட்டை வகை (அரிசி அட்டை - Rice Card) தேர்ந்தெடுக்கப்படுகிறது...');
    const cardSelect = page.locator('select[formcontrolname="cardOption"]').first();
    if (await cardSelect.count() > 0) {
        const cOpts = await cardSelect.evaluate(s => Array.from(s.options).map(o => ({ value: o.value, text: o.text }))).catch(() => []);
        const riceOpt = cOpts.find(o => {
            const t = (o.text || '').toLowerCase(), v = (o.value || '').toLowerCase();
            return t.includes('rice') || t.includes('அரிசி') || v.includes('rice');
        });
        const cardSelectedLabel = await selectAndVerifyOption(cardSelect, 'படி 37 (அட்டை வகை - அரிசி அட்டை)', {
            value: riceOpt ? riceOpt.value : null,
            index: riceOpt ? null : (cOpts.length > 2 ? 2 : 1),
            required: !isMockSandboxMode
        });
        onProgress(`✅ [படி 37/51] அட்டை வகை (${cardSelectedLabel || 'அரிசி அட்டை'}) உறுதி செய்யப்பட்டது!`);
    }
    await page.waitForTimeout(800);

    // குடியிருப்புச் சான்று தேர்வு (Gas Book / பிற குடியிருப்புச் சான்று)
    const proofDocType = citizenProfile.residenceProof?.type || 'GAS_BOOK';
    let proofFileToUpload = (optimizedGasBook && fs.existsSync(optimizedGasBook)) ? optimizedGasBook : null;
    if (!proofFileToUpload && typeof docPrep?.resolveLocalDoc === 'function') {
        const resCandidates = [
            citizenProfile.residenceProof?.docPath,
            citizenProfile.documents?.residenceProof,
            citizenProfile.expressChecklistSnapshot?.residenceProof?.webUrl,
            citizenProfile.expressChecklistSnapshot?.residenceProof?.filePath,
            citizenProfile.gasDetails?.gasBookPath,
            citizenProfile.documents?.gasBook
        ].filter(Boolean);
        for (const cand of resCandidates) {
            const found = await docPrep.resolveLocalDoc(cand, null, 'residenceProof');
            if (found && fs.existsSync(found)) {
                try {
                    proofFileToUpload = await produceCompliantDocument(found, { service: 'TNPDS_NEW_CARD', portal: 'TNPDS' });
                } catch (_) {
                    proofFileToUpload = found;
                }
                break;
            }
        }
    }
    if ((!proofFileToUpload || !fs.existsSync(proofFileToUpload)) && isMockSandboxMode) {
        proofFileToUpload = path.join(__dirname, 'uploads', 'kumaran_gas_book.pdf');
    }

    onProgress(`📍 [படி 38/51] குடியிருப்புச் சான்று வகை (${citizenProfile.residenceProof?.typeTam || proofDocType}) தேர்ந்தெடுக்கப்படுகிறது...`);
    const proofSel = page.locator('select[formcontrolname="proofOfResidence"]').first();
    if (await proofSel.count() > 0) {
        const pOpts = await proofSel.evaluate(s => Array.from(s.options).map(o => ({ value: o.value, text: o.text }))).catch(() => []);
        const ptUp = String(proofDocType || '').toUpperCase();
        const matchOpt = (re) => pOpts.find(o => re.test(`${o.text || ''} ${o.value || ''}`));
        let matched = null;
        if (ptUp.includes('RENT')) matched = matchOpt(/வாடகை|rent|lease|tenant/i);
        else if (ptUp.includes('PROPERTY') || ptUp.includes('HOUSE_TAX') || ptUp === 'TAX_RECEIPT') matched = matchOpt(/சொத்து|வரி|property|tax/i);
        else if (ptUp.includes('GAS')) matched = matchOpt(/எரிவாயு|gas|lpg/i);
        else if (ptUp.includes('EB') || ptUp.includes('ELECTRIC')) matched = matchOpt(/மின்|electricity|eb/i);
        else if (ptUp.includes('WATER')) matched = matchOpt(/குடிநீர்|water/i);
        else if (ptUp.includes('AADHAAR')) matched = matchOpt(/ஆதார்|aadhaar|aadhar/i);
        else if (ptUp.includes('VOTER')) matched = matchOpt(/வாக்காளர்|voter|epic/i);
        else if (ptUp.includes('BANK') || ptUp.includes('PASSBOOK')) matched = matchOpt(/வங்கி|bank|passbook/i);
        else if (ptUp.includes('PASSPORT')) matched = matchOpt(/கடவுச்சீட்டு|passport/i);
        const proofLabel = await selectAndVerifyOption(proofSel, 'படி 38 (குடியிருப்புச் சான்று வகை)', {
            value: matched ? matched.value : null,
            index: matched ? null : (pOpts.length > 2 ? 2 : 1),
            required: !isMockSandboxMode
        });
        onProgress(`✅ [படி 38/51] குடியிருப்புச் சான்று வகை (${proofLabel}) உறுதி செய்யப்பட்டது!`);
    }
    await page.waitForTimeout(1000);

    let residenceDocUploaded = false;
    if (!proofFileToUpload || !fs.existsSync(proofFileToUpload)) {
        if (!isMockSandboxMode) {
            const missingResMsg = `குடியிருப்புச் சான்று (${citizenProfile.residenceProof?.typeTam || proofDocType}) கோப்பு தானாகக் கிடைக்கவில்லை.`;
            const recMissingRes = await waitForCopilotStepRecovery({
                page,
                stepLabel: 'படி 39 (குடியிருப்புச் சான்று கோப்பு தேர்வு)',
                errorMessage: missingResMsg,
                operatorHint: `குடியிருப்புச் சான்று (${citizenProfile.residenceProof?.typeTam || proofDocType}) கோப்பை Chrome திரையில் நேரடியாகத் தேர்ந்தெடுத்து "பதிவேற்றம்" அழுத்தவும் — பதிவேற்றியவுடன் ஆட்டோமேஷன் தானாகவே அடுத்த கட்டத்திற்குத் தொடரும்!`,
                serviceName: 'TNPDS_NEW_CARD',
                customerMobile: citizenProfile.mobileNumber || '',
                isMockSandboxMode,
                onProgress,
                showBrowserHud,
                checkCompletedFn: async () => verifyServerUploadConfirmed(page, 'input[formcontrolname="residenceProofFile"], input[type="file"]', 600)
            });
            if (!recMissingRes.recovered) {
                const gateErr = `கடுமையான புலக் கட்டுப்பாடு (Field Gate): குடியிருப்புச் சான்று ஆவணம் இணைக்கப்படவில்லை!`;
                await showBrowserHud('🔴 படி 39 ஆவணப் பிழை', gateErr, 'error');
                onProgress(`🛑 **பிழை:** ${gateErr}`);
                logDiag(39, 'FAIL', gateErr);
                return { success: false, message: gateErr };
            }
            residenceDocUploaded = true;
        }
    }

    if (!residenceDocUploaded) {
        onProgress(`📍 [படி 39/51] குடியிருப்புச் சான்றுக்கு உகந்ததாக்கப்பட்ட PDF (${path.basename(proofFileToUpload)}) இணைக்கப்படுகிறது...`);
        await showBrowserHud('📄 குடியிருப்புச் சான்று இணைக்கப்படுகிறது...', 'தயவுசெய்து காத்திருக்கவும் • நீங்கள் எதுவும் செய்ய வேண்டாம்!', 'warning');
        const proofFileInput = page.locator('input[formcontrolname="residenceProofFile"], input[type="file"]').last();
        if (await proofFileInput.count() > 0) {
            await proofFileInput.evaluate(el => {
                el.disabled = false; el.removeAttribute('disabled');
                el.removeAttribute('readonly'); el.readOnly = false;
                el.style.display = 'block'; el.style.opacity = '1'; el.style.visibility = 'visible';
            }).catch(() => {});
            try { await proofFileInput.setInputFiles(proofFileToUpload, { timeout: 2000 }); } catch (e) {}
            await page.waitForTimeout(500);
        } else {
            return { success: false, message: 'குடியிருப்புச் சான்று கோப்பு உள்ளீட்டுக் களம் கிடைக்கவில்லை.' };
        }

        onProgress('📍 [படி 40/51] குடியிருப்புச் சான்று பதிவேற்றம் அழுத்தப்பட்டு பச்சைக் குறியீடு உறுதி செய்யப்படுகிறது...');
        await showBrowserHud('📤 குடியிருப்புச் சான்று TNPDS சர்வரில் பதிவேற்றப்படுகிறது...', 'அரசு தளத்தில் பதிவேற்றம் ஆகிறது • நீங்கள் எதுவும் செய்ய வேண்டாம்!', 'warning');
        const uploadBtn = page.locator('div:has(> input[formcontrolname="residenceProofFile"]) button:has-text("பதிவேற்றம்"), div:has(> input[formcontrolname="residenceProofFile"]) button:has-text("Upload")')
            .or(page.getByRole('button', { name: /பதிவேற்றம்|Upload/i })).last();
        if (await uploadBtn.count() > 0) {
            // Overlap-Proof Upload Click: Center-scroll the Upload button away from bottom-right floating widgets
            // (TNPDS AI Assistant chatbot bubble & HUD) and click via direct DOM el.click() whenever occluded
            // so Playwright NEVER misclicks the TNPDS AI Assistant widget instead of "பதிவேற்றம்"!
            const clickInfo = await uploadBtn.evaluate((btn) => {
                try { btn.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); } catch (_) {}
                const rect = btn.getBoundingClientRect();
                const cx = rect.left + rect.width / 2;
                const cy = rect.top + rect.height / 2;
                const topEl = document.elementFromPoint(cx, cy);
                const isOccluded = Boolean(topEl && topEl !== btn && !btn.contains(topEl));
                // Always fire direct Angular-safe DOM click on the exact Upload button when occluded by any floating widget
                if (isOccluded) {
                    btn.removeAttribute('disabled');
                    btn.click();
                    return { mode: 'dom_direct_unoccluded', occludedTag: topEl ? (topEl.id || topEl.className || topEl.tagName) : '' };
                }
                return { mode: 'visible_clear', occludedTag: '' };
            }).catch(() => ({ mode: 'fallback', occludedTag: '' }));

            if (clickInfo.mode === 'visible_clear') {
                await page.waitForTimeout(250);
                // Re-verify hit target after smooth layout settle before mouse click; if covered, fall back to direct DOM click
                const clickedClean = await uploadBtn.evaluate((btn) => {
                    const r = btn.getBoundingClientRect();
                    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                    const blocked = Boolean(top && top !== btn && !btn.contains(top));
                    btn.removeAttribute('disabled');
                    btn.click();
                    return blocked ? 'dom_blocked_safe' : 'dom_clean_direct';
                }).catch(() => 'error');
                if (clickedClean === 'error') {
                    await uploadBtn.click({ timeout: 4000 }).catch(() => {});
                }
            }
            await page.waitForTimeout(1400);
            const isResidenceGreenInDOM = await verifyServerUploadConfirmed(page, 'input[formcontrolname="residenceProofFile"], input[type="file"]', 8000);
            await scanAndBroadcastToasts();
            residenceDocUploaded = isResidenceGreenInDOM || isMockSandboxMode;
        }

        if (!residenceDocUploaded) {
            const resErr = 'படி 40: குடியிருப்புச் சான்று PDF பதிவேற்றத்தில் பச்சைக் குறியீடு தானாக உறுதி ஆகவில்லை.';
            const recResUp = await waitForCopilotStepRecovery({
                page,
                stepLabel: 'படி 40 (குடியிருப்புச் சான்று பதிவேற்றம்)',
                errorMessage: resErr,
                operatorHint: 'நீங்களே குடியிருப்புச் சான்று ஆவணத்தைப் பதிவேற்றியவுடன் ஆட்டோமேஷன் தானாகவே கேஸ் & இறுதிச் சரிபார்ப்புக்குத் தொடரும்!',
                serviceName: 'TNPDS_NEW_CARD',
                customerMobile: citizenProfile.mobileNumber || '',
                isMockSandboxMode,
                onProgress,
                showBrowserHud,
                checkCompletedFn: async () => verifyServerUploadConfirmed(page, 'input[formcontrolname="residenceProofFile"], input[type="file"]', 600)
            });
            if (!recResUp.recovered) {
                await showBrowserHud('🔴 படி 40 ஆவணப் பதிவேற்றப் பிழை', resErr, 'error');
                onProgress(`⚠️ **கடும் பூட்டு நிறுத்தம் (Strict Gate Halt):** ${resErr}`);
                return { success: false, message: resErr };
            }
        }
    }
    onProgress('✅ [படி 40/51] குடியிருப்புச் சான்று வெற்றிகரமாகப் பதிவேற்றப்பட்டு பச்சைக் குறியீடு உறுதி செய்யப்பட்டது!');

    // பகுதி 6: எரிவாயு இணைப்பு விவரங்கள் (படிகள் 41 முதல் 46)
    // STRICT ZERO-FAKE-GAS INVARIANT:
    // NEVER tick Gas Connection and NEVER fill dummy agency/consumer numbers when customer uploaded
    // a non-gas residence proof (e.g. Rent Agreement, EB Bill, Property Tax, Aadhaar) without Gas details!
    const gasDetails = citizenProfile.gasDetails || {};
    const resProofTypeUp = String(citizenProfile.residenceProof?.type || '').toUpperCase();
    const isExplicitGasProof = resProofTypeUp === 'GAS_BOOK';
    const isExplicitGasOff = gasDetails.hasGas === false;
    const realGasNo = String(gasDetails.consumerNumber || '').trim();
    const realGasAgency = String(gasDetails.agencyName || '').trim();
    const hasDedicatedGasBookDoc = Boolean(
        citizenProfile.documents?.gasBook &&
        (!resProofTypeUp || isExplicitGasProof)
    );
    const hasGasConnection = !isExplicitGasOff && Boolean(
        realGasNo ||
        (gasDetails.hasGas === true && realGasAgency) ||
        (isExplicitGasProof && (realGasNo || realGasAgency || hasDedicatedGasBookDoc))
    );

    if (hasGasConnection) {
        onProgress('⏳ **[படி 41-46/51] காத்திருக்கவும்:** எரிவாயு இணைப்பு விவரங்கள் போர்ட்டலில் புதுப்பிக்கப்படுகின்றன...');
        await showBrowserHud('⏳ தயவுசெய்து காத்திருக்கவும்... (Please Wait)', 'எரிவாயு இணைப்பு விவரங்கள் போர்ட்டலில் புதுப்பிக்கப்படுகின்றன...', 'info');
        const gasCheck = page.locator('#gasConnectionCheckbox, input[formcontrolname="gasdeclaration"]').first();
        if (await gasCheck.count() > 0) {
            await gasCheck.check({ force: true });
            await page.waitForTimeout(2500);
        }

        // Step 42: STRICT GAS BOOK CONSUMER NAME PRIORITY (NEVER blindly pick Family Head when Gas Book is in another member's name!)
        const gasConsumerDisplay = citizenProfile.gasDetails?.consumerName || citizenProfile.gasDetails?.consumerNameTam || citizenProfile.gasDetails?.consumerNameEng || citizenProfile.fullNameTam || citizenProfile.fullNameEng || 'தலைவர்';
        onProgress(`📍 [படி 42/51] கேஸ் புக்கில் உள்ள நுகர்வோர் பெயர் (${gasConsumerDisplay}) தேர்ந்தெடுக்கப்படுகிறார்...`);
        const pSel = page.locator('select[formcontrolname="nameGasConnectionIsRegistered1"], select[name="applicantName1"], select[formcontrolname="applicantName1"], tr:has-text("இணைப்பு பதிவு") select').first();
        if (await pSel.count() > 0) {
            await page.waitForFunction(() => {
                const sel = document.querySelector('select[formcontrolname="nameGasConnectionIsRegistered1"], select[name="applicantName1"], select[formcontrolname="applicantName1"]');
                return sel && sel.options.length > 1;
            }, { timeout: 15000 }).catch(() => {});

            const optionTexts = await pSel.evaluate(sel => Array.from(sel.options).map(o => (o.text || '').trim())).catch(() => []);
            const resolvedGas = resolveGasRegisteredOptionIndex(optionTexts, citizenProfile);
            if (resolvedGas.index >= 1 && resolvedGas.index < optionTexts.length) {
                await pSel.evaluate((sel, idx) => {
                    sel.selectedIndex = idx;
                    sel.dispatchEvent(new Event('input', { bubbles: true }));
                    sel.dispatchEvent(new Event('change', { bubbles: true }));
                }, resolvedGas.index).catch(() => {});
                onProgress(`✅ [படி 42/51] கேஸ் இணைப்பு நுகர்வோர் தேர்வு (${resolvedGas.source}): "${resolvedGas.selectedText}"`);
            }

            await pSel.dispatchEvent('change').catch(() => {});
            await page.waitForTimeout(500);
        }

        const targetOilCo = citizenProfile.gasDetails?.oilCompany || 'HPCL';
        const targetOilDisplay = citizenProfile.gasDetails?.oilCompanyDisplay || (targetOilCo.includes('HP') ? 'HP Gas / Hindustan Petroleum' : 'Indane Gas (IOCL)');
        onProgress(`📍 [படி 43/51] எண்ணெய் நிறுவனம் (${targetOilDisplay}) தேர்ந்தெடுக்கப்படுகிறது...`);
        const oSel = page.locator('select[formcontrolname="oilCompany1"], select[name="oilCompany1"]').first();
        if (await oSel.count() > 0) {
            const oOptions = await oSel.evaluate(s => Array.from(s.options).map(o => ({ value: o.value, text: o.text }))).catch(() => []);
            const targetOpt = oOptions.find(o => {
                const t = (o.text || '').toLowerCase(), v = (o.value || '').toLowerCase();
                if (targetOilCo.includes('HP') || targetOilDisplay.includes('HP')) return t.includes('எச்பி') || v.includes('hpc') || t.includes('hp');
                if (targetOilCo.includes('BP') || targetOilDisplay.includes('Bharat')) return t.includes('பிபி') || v.includes('bpc') || t.includes('bp');
                return t.includes('ஐஓ') || v.includes('ioc') || t.includes('ioc');
            });
            await selectAndVerifyOption(oSel, 'படி 43 (எண்ணெய் நிறுவனம்)', { value: targetOpt ? targetOpt.value : null, index: targetOpt ? null : 2, required: !isMockSandboxMode });
            onProgress(`✅ [படி 43/51] எண்ணெய் நிறுவனம் (${targetOilDisplay}) உறுதி செய்யப்பட்டது!`);
            await page.waitForTimeout(400);
        }

        const gasNo = realGasNo;
        if (gasNo) {
            onProgress(`📍 [படி 44/51] எல்.பி.ஜி நுகர்வோர் எண் (${gasNo}) உள்ளிடப்படுகிறது...`);
            const cInp = page.locator('input[formcontrolname="lPGConsumerNumber1"], input[name="lpgConsumerNo1"]').first()
                .or(page.getByRole('textbox', { name: '-20 இலக்காக இருக்க வேண்டும்' })).first();
            await fillAndVerifyInput(page, cInp, gasNo, 'படி 44 (எல்.பி.ஜி நுகர்வோர் எண்)', { required: !isMockSandboxMode });
            onProgress(`✅ [படி 44/51] நுகர்வோர் எண் (${gasNo}) உறுதி செய்யப்பட்டது!`);
            await page.waitForTimeout(400);
        }

        const gasAgency = realGasAgency;
        if (gasAgency) {
            onProgress(`📍 [படி 45/51] கேஸ் ஏஜென்சி பெயர் (${gasAgency}) உள்ளிடப்படுகிறது...`);
            const aInp = page.locator('input[formcontrolname="nameOfTheGasAgency1"], input[name="nameOfTheGasAgency1"]').first()
                .or(page.getByRole('textbox', { name: 'எழுத்துக்களாக இருக்க வேண்டும்' })).first();
            await fillAndVerifyInput(page, aInp, gasAgency, 'படி 45 (கேஸ் ஏஜென்சி பெயர்)', { required: !isMockSandboxMode });
            onProgress(`✅ [படி 45/51] கேஸ் ஏஜென்சி (${gasAgency}) உறுதி செய்யப்பட்டது!`);
            await page.waitForTimeout(400);
        }

        const gasCyl = citizenProfile.gasDetails?.cylinders || '1';
        onProgress(`📍 [படி 46/51] சிலிண்டர் எண்ணிக்கை (${gasCyl}) தேர்ந்தெடுக்கப்படுகிறது...`);
        const cylSel = page.locator('select[formcontrolname="noOfCylinders1"], select[name="noOfCylinders1"]').first();
        if (await cylSel.count() > 0) {
            await selectAndVerifyOption(cylSel, 'படி 46 (சிலிண்டர் எண்ணிக்கை)', { value: gasCyl, required: !isMockSandboxMode }).catch(async () => {
                await selectAndVerifyOption(cylSel, 'படி 46 (சிலிண்டர் எண்ணிக்கை)', { index: 1, required: !isMockSandboxMode });
            });
            onProgress(`✅ [படி 46/51] சிலிண்டர் எண்ணிக்கை (${gasCyl}) உறுதி செய்யப்பட்டது!`);
            await page.waitForTimeout(800);
        }
    } else {
        onProgress('📍 [படிகள் 41-46/51] குடும்பத்திற்கு எரிவாயு இணைப்பு இல்லை (No Gas Connection)...');
        const gasCheck = page.locator('#gasConnectionCheckbox, input[formcontrolname="gasdeclaration"]').first();
        if (await gasCheck.count() > 0 && await gasCheck.isChecked()) {
            await gasCheck.uncheck({ force: true });
        }
        await page.waitForTimeout(1000);
    }
    await takeStepSnapshot('step46_card_and_gas');
    return { success: true };
}

function normalizeGasPersonName(str) {
    return String(str || '')
        .toLowerCase()
        .replace(/^\s*(mr\.?|mrs\.?|ms\.?|smt\.?|shri\.?|m\/s\.?|tncs\s*a\/c|a\/c)\s+/i, '')
        .replace(/[.,_/-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function gasPhoneticKey(str) {
    return normalizeGasPersonName(str)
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

function scoreNamePair(optionText, candidateName) {
    const optNorm = normalizeGasPersonName(optionText);
    const candNorm = normalizeGasPersonName(candidateName);
    if (!optNorm || !candNorm) return 0;

    const optCompact = optNorm.replace(/\s+/g, '');
    const candCompact = candNorm.replace(/\s+/g, '');
    if (optCompact === candCompact) return 100;
    if (optCompact.length >= 3 && candCompact.length >= 3 && (optCompact.includes(candCompact) || candCompact.includes(optCompact))) {
        return 85;
    }

    const optTokens = optNorm.split(' ').filter(t => t.length >= 3);
    const candTokens = candNorm.split(' ').filter(t => t.length >= 3);
    let tokenScore = 0;
    for (const ct of candTokens) {
        if (optTokens.some(ot => ot === ct || ot.includes(ct) || ct.includes(ot))) {
            tokenScore = Math.max(tokenScore, 70);
        }
    }
    if (tokenScore > 0) return tokenScore;

    // Phonetic skeleton match (e.g. Boopalan <-> Bupalan, Sindhu <-> Sinthu)
    const optPhons = optTokens.map(gasPhoneticKey).filter(p => p.length >= 3);
    const candPhons = candTokens.map(gasPhoneticKey).filter(p => p.length >= 3);
    for (const cp of candPhons) {
        if (optPhons.some(op => op === cp || op.startsWith(cp) || cp.startsWith(op))) {
            return 55;
        }
    }
    return 0;
}

/**
 * Resolves the exact dropdown option index for TNPDS New Card Gas Connection Registered Person:
 *   1. ALWAYS prioritizes the exact Consumer Name printed on the Gas Book (matching both English & Tamil
 *      directly AND cross-resolving against citizenProfile.members so an English Gas Book name like "SUMAN"
 *      matches a Tamil TNPDS dropdown entry like "சுமன்"!).
 *   2. ONLY falls back to Family Head if Gas Book Consumer Name is empty or does not match any dropdown option.
 */
function resolveGasRegisteredOptionIndex(optionTexts = [], citizenProfile = {}) {
    const opts = Array.isArray(optionTexts) ? optionTexts : [];
    if (opts.length <= 1) return { index: -1, selectedText: '', source: 'NONE' };

    const gas = citizenProfile?.gasDetails || {};
    const rawGasTargets = [gas.consumerNameTam, gas.consumerName, gas.consumerNameEng]
        .map(v => String(v || '').trim())
        .filter(Boolean);

    // Build bilingual equivalents via ensureBilingualPair & cross-match against family members list!
    const gasTargets = new Set(rawGasTargets);
    try {
        const { ensureBilingualPair } = require('../../../../utils/bilingual_helper');
        for (const t of rawGasTargets) {
            const pair = ensureBilingualPair(t, t);
            if (pair.eng) gasTargets.add(pair.eng);
            if (pair.tam) gasTargets.add(pair.tam);
        }
    } catch (_) {}

    // Cross-match Gas Book name against citizenProfile.members (and Head) so English Gas Book name maps to member's Tamil name!
    const allFamilyRoster = [];
    if (citizenProfile?.fullNameTam || citizenProfile?.fullNameEng) {
        allFamilyRoster.push({ nameTam: citizenProfile.fullNameTam || '', nameEng: citizenProfile.fullNameEng || '' });
    }
    if (Array.isArray(citizenProfile?.members)) {
        for (const m of citizenProfile.members) {
            if (!m) continue;
            allFamilyRoster.push({
                nameTam: m.nameTam || m.fullNameTam || m.memberNameTam || '',
                nameEng: m.nameEng || m.fullNameEng || m.memberNameEng || m.name || ''
            });
        }
    }
    if (rawGasTargets.length > 0) {
        let bestMember = null;
        let bestMemScore = 0;
        for (const m of allFamilyRoster) {
            for (const gt of gasTargets) {
                const s = Math.max(scoreNamePair(m.nameTam, gt), scoreNamePair(m.nameEng, gt));
                if (s > bestMemScore) {
                    bestMemScore = s;
                    bestMember = m;
                }
            }
        }
        if (bestMember && bestMemScore >= 55) {
            if (bestMember.nameTam) gasTargets.add(bestMember.nameTam);
            if (bestMember.nameEng) gasTargets.add(bestMember.nameEng);
        }
    }

    // PASS 1: Strictly match Gas Book Consumer Name across ALL dropdown options first!
    if (gasTargets.size > 0) {
        let bestIdx = -1;
        let bestScore = 0;
        for (let i = 1; i < opts.length; i++) {
            for (const gt of gasTargets) {
                const s = scoreNamePair(opts[i], gt);
                if (s > bestScore) {
                    bestScore = s;
                    bestIdx = i;
                }
            }
        }
        if (bestIdx >= 1 && bestScore >= 55) {
            return { index: bestIdx, selectedText: opts[bestIdx], source: 'GAS_BOOK_CONSUMER', score: bestScore };
        }
    }

    // PASS 2: Fallback to Family Head ONLY if Gas Book consumer name wasn't present or matched nobody
    const headFallbacks = [citizenProfile?.fullNameTam, citizenProfile?.fullNameEng, 'தலைவர்'].filter(Boolean);
    for (const hf of headFallbacks) {
        let bestIdx = -1;
        let bestScore = 0;
        for (let i = 1; i < opts.length; i++) {
            const s = scoreNamePair(opts[i], hf);
            if (s > bestScore) {
                bestScore = s;
                bestIdx = i;
            }
        }
        if (bestIdx >= 1 && bestScore >= 55) {
            return { index: bestIdx, selectedText: opts[bestIdx], source: 'FAMILY_HEAD_FALLBACK', score: bestScore };
        }
    }

    return { index: 1, selectedText: opts[1], source: 'DEFAULT_FIRST_OPTION', score: 0 };
}

module.exports = {
    executeCommoditiesAndGasSteps,
    resolveGasRegisteredOptionIndex
};
