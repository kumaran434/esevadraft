// =============================================================================
// UI Cartridge: TNPDS_CHANGE_HEAD (குடும்பத் தலைவர் மாற்றம்)
// =============================================================================
(function (root, factory) {
    const mod = factory();
    if (typeof module === 'object' && module.exports) module.exports = mod;
    else {
        root.ESEVA_UI_CARTRIDGES = root.ESEVA_UI_CARTRIDGES || {};
        root.ESEVA_UI_CARTRIDGES[mod.id] = mod;
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';

    return {
        id: 'TNPDS_CHANGE_HEAD',
        ownedDocTypes: ['smartCard', 'rationCard', 'profilePhoto', 'newHeadPhoto', 'changeHeadProof', 'deathCertificate', 'consentLetter', 'applicationPdf'],
        editModal: {
            layoutMode: 'CHANGE_HEAD',
            title: '👑 குடும்பத் தலைவர் மாற்ற விண்ணப்பம் (Family Head Change)',
            subtitle: 'புதிய குடும்பத் தலைவர் பெயர், புகைப்படம் & ஆதார ஆவணத்தைச் சரிபார்க்கவும்',
            submitButtonHtml: '<i class="fa-solid fa-crown"></i> 🚀 குடும்பத் தலைவர் மாற்றம் (Start in TNPDS)',
            isRationHead: true,
            showMasterButton: false,
            showGasToggle: false,
            customWrapMode: 'changeHead'
        },
        renderCustomView: async function (ctx) {
            const { data, sData, renderDocPreview } = ctx;
            const photoPath = sData.newHeadPhotoPath || sData.headPhoto || data.documents?.newHeadPhoto || data.documents?.profilePhoto || data.headPhotoPath || '';
            const proofPath = sData.proofDocPath || sData.supportingDoc || sData.docPath || data.documents?.changeHeadProof || '';

            renderDocPreview(photoPath, 'editChangeHeadPhotoPreview', 'editChangeHeadPhotoPlaceholder', 'editChangeHeadPhotoPdfBadge', 'editChangeHeadPhotoStatus', 'editChangeHeadPhotoViewBtn', 'புதிய தலைவர் புகைப்படம் (< 1 MB)', 'editChangeHeadPhotoDeleteBtn');
            renderDocPreview(proofPath, 'editChangeHeadProofPreview', 'editChangeHeadProofPlaceholder', 'editChangeHeadProofPdfBadge', 'editChangeHeadProofStatus', 'editChangeHeadProofViewBtn', 'ஆதார ஆவணம் (< 1 MB)', 'editChangeHeadProofDeleteBtn');

            const proofTitle = document.getElementById('editChangeHeadProofTitle');
            if (proofTitle) proofTitle.innerText = `📄 ${sData.supportingDocType || 'தலைவர் மாற்ற ஆதார ஆவணம் (< 1 MB)'}`;

            const cardEl = document.getElementById('editChangeHeadCardNo');
            if (cardEl) cardEl.value = data.smartCardNumber || data.rationCardNo || sData.smartCardNumber || '';

            const reasonEl = document.getElementById('editChangeHeadReason');
            if (reasonEl && sData.reason) {
                reasonEl.value = sData.reason;
                if (!reasonEl.value) {
                    for (const opt of reasonEl.options) {
                        if (opt.text.includes(sData.reason) || opt.value.includes(sData.reason)) {
                            reasonEl.value = opt.value;
                            break;
                        }
                    }
                }
            }

            const nameTamEl = document.getElementById('editChangeHeadNameTam');
            if (nameTamEl) nameTamEl.value = sData.newHeadNameTam || sData.newHeadName || '';
            const nameEngEl = document.getElementById('editChangeHeadNameEng');
            if (nameEngEl) nameEngEl.value = sData.newHeadNameEng || sData.newHeadName || '';

            const docTypeEl = document.getElementById('editChangeHeadDocType');
            if (docTypeEl && sData.supportingDocType) {
                docTypeEl.value = sData.supportingDocType;
                if (!docTypeEl.value) {
                    for (const opt of docTypeEl.options) {
                        if (opt.text.includes(sData.supportingDocType) || opt.value.includes(sData.supportingDocType)) {
                            docTypeEl.value = opt.value;
                            break;
                        }
                    }
                }
            }

            const oldRelEl = document.getElementById('editChangeHeadOldRelation');
            if (oldRelEl && sData.oldHeadRelation) {
                oldRelEl.value = sData.oldHeadRelation;
            }
            return true;
        },
        collectEditFields: function (ctx) {
            const { sData, forceMasterProfile } = ctx;
            if (forceMasterProfile) return null;

            const cardNo = document.getElementById('editChangeHeadCardNo')?.value.trim() || '';
            const reason = document.getElementById('editChangeHeadReason')?.value || 'குடும்ப விருப்பம் / முதியவர் / இதர காரணம் (Mutual Consent / Others)';
            const nameTam = document.getElementById('editChangeHeadNameTam')?.value.trim() || '';
            const nameEng = document.getElementById('editChangeHeadNameEng')?.value.trim() || '';
            const supportingDocType = document.getElementById('editChangeHeadDocType')?.value || 'தடையின்மை / சம்மதக் கடிதம் / ஆதார் அட்டை (NOC / Consent / Aadhaar)';
            const oldHeadRelation = document.getElementById('editChangeHeadOldRelation')?.value || 'மனைவி';

            return {
                overrideUpdated: {
                    subService: 'CHANGE_HEAD',
                    smartCardNumber: cardNo,
                    rationCardNo: cardNo,
                    subServiceData: {
                        ...sData,
                        subService: 'CHANGE_HEAD',
                        smartCardNumber: cardNo,
                        rationCardNo: cardNo,
                        reason,
                        newHeadNameTam: nameTam,
                        newHeadNameEng: nameEng,
                        newHeadName: nameEng || nameTam,
                        supportingDocType,
                        oldHeadRelation
                    }
                }
            };
        },
        sidebar: {
            headTitle: '👑 குடும்பத் தலைவர் மாற்ற விவரங்கள்',
            boxId: null
        },
        validatePreSubmit: function () {
            return { valid: true };
        }
    };
}));
