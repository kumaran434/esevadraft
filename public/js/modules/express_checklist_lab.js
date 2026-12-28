// =========================================================================
// public/js/modules/express_checklist_lab.js
//
// eSevaDraft Studio Premium — Full-Width Express Smart Home Workspace (14 Services)
// -----------------------------------------------------------------------------
// - Powers the primary Operator Home Page (#expressHomeWorkspace) at 100% width.
// - Strictly isolated per-service schemas: zero cross-service document bleed!
// - Calm Soft-Slate pending cards -> Emerald ✅ on upload -> Red only on error.
// - Signature White Studio Upload Card with per-service accepted document chips.
// - Seamless Operator Desk "Continue" hydration + 1-click Classic Chat toggle.
// =========================================================================

(function initExpressSmartHomeWorkspace() {
    let schemasLoaded = false;
    let supportedServices = [];
    let selectedSchema = null; // null = Service Picker view; schema object = Active Express Checklist view
    let labState = createEmptyLabState();
    let pickerActiveTab = 'POPULAR';
    let pickerSearchQuery = '';
    let activeHomeMode = 'express'; // 'express' | 'chat'

    const POPULAR_SERVICE_IDS = [
        'TNPDS_NEW_CARD',
        'TNPDS_ADD_MEMBER',
        'TNPDS_CHANGE_ADDRESS',
        'TNEGA_INCOME',
        'TNEGA_COMMUNITY',
        'TNEGA_RESIDENCE'
    ];

    const PORTAL_META = {
        TNPDS: { label: 'ரேஷன் கார்டு', icon: 'fa-id-card', accent: '#059669' },
        TNEGA: { label: 'வருவாய்த் துறை', icon: 'fa-landmark', accent: '#0284c7' },
        VOTER: { label: 'வாக்காளர் (Voter)', icon: 'fa-check-to-slot', accent: '#7c3aed' },
        PAN: { label: 'PAN / ஆதார்', icon: 'fa-address-card', accent: '#0f766e' },
        RTO: { label: 'RTO / லைசன்ஸ்', icon: 'fa-car', accent: '#b45309' },
        TNEB: { label: 'மின்சாரம் (EB)', icon: 'fa-bolt', accent: '#d97706' }
    };

    const SERVICE_SEARCH_ALIASES = {
        TNPDS_NEW_CARD: 'new ration card smart card புதிய ரேஷன் குடும்ப அட்டை',
        TNPDS_ADD_MEMBER: 'add member child ration உறுப்பினர் சேர்க்கை சேர்',
        TNPDS_REMOVE_MEMBER: 'remove delete member ration உறுப்பினர் நீக்கல் நீக்கு',
        TNPDS_CHANGE_ADDRESS: 'address change ration முகவரி மாற்றம்',
        TNPDS_CHANGE_HEAD: 'head change family ration குடும்பத் தலைவர் மாற்றம்',
        TNPDS_UPDATE_MOBILE: 'mobile number change ration மொபைல் எண் மாற்றம்',
        TNEGA_INCOME: 'income certificate வருமானச் சான்றிதழ் வருமானம்',
        TNEGA_COMMUNITY: 'community caste certificate சாதிச் சான்றிதழ் சாதி',
        TNEGA_NATIVITY: 'nativity certificate பிறப்பிட இருப்பிட சான்றிதழ்',
        TNEGA_RESIDENCE: 'residence certificate குடியிருப்பு சான்றிதழ்',
        TNEGA_FIRST_GRADUATE: 'first graduate college certificate முதல் பட்டதாரி',
        TNEGA_OBC: 'obc central certificate இதர பிற்படுத்தப்பட்ட',
        TNEGA_LEGAL_HEIR: 'legal heir death certificate வாரிசு சான்றிதழ்',
        TNEGA_INTERCASTE: 'intercaste marriage certificate கலப்புத் திருமண'
    };

    const REL_OPTIONS = [
        { tam: 'மனைவி', eng: 'Wife' },
        { tam: 'கணவர்', eng: 'Husband' },
        { tam: 'மகன்', eng: 'Son' },
        { tam: 'மகள்', eng: 'Daughter' },
        { tam: 'தாய்', eng: 'Mother' },
        { tam: 'தந்தை', eng: 'Father' },
        { tam: 'மாமியார்', eng: 'Mother-in-law' },
        { tam: 'மாமனார்', eng: 'Father-in-law' },
        { tam: 'மருமகள்', eng: 'Daughter-in-law' },
        { tam: 'மருமகன்', eng: 'Son-in-law' },
        { tam: 'சகோதரர்', eng: 'Brother' },
        { tam: 'சகோதரி', eng: 'Sister' },
        { tam: 'பேரன்', eng: 'Grand Son' },
        { tam: 'பேத்தி', eng: 'Grand Daughter' },
        { tam: 'மற்றவை', eng: 'Others' }
    ];

    const VERHOEFF_D = [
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
    const VERHOEFF_P = [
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
            c = VERHOEFF_D[c][VERHOEFF_P[i % 8][rev[i]]];
        }
        return c === 0;
    }
    function getExpressAadhaarState(rawVal, isBirthCert) {
        if (isBirthCert) return { status: 'skip', clean: '', warnText: '' };
        const clean = String(rawVal || '').replace(/\D/g, '');
        if (!clean) return { status: 'empty', clean: '', warnText: '' };
        if (clean.length !== 12) {
            return {
                status: 'invalid',
                clean,
                warnText: `⚠️ ஆதார் எண் 12 இலக்கங்களாக இருக்க வேண்டும் (இப்போது ${clean.length} இலக்கங்கள் உள்ளன — அட்டையைப் பார்த்துச் சரிபார்க்கவும்)`
            };
        }
        if (!isValidAadhaarVerhoeff(clean)) {
            return {
                status: 'invalid',
                clean,
                warnText: '⚠️ ஆதார் எண் தவறானது (1 இலக்கம் மாறியுள்ளது — ஆதார் அட்டையைப் பார்த்துச் சரிபார்க்கவும்!)'
            };
        }
        return { status: 'valid', clean, warnText: '' };
    }

    function createEmptyLabState(schema = null) {
        const checklist = {};
        if (schema && Array.isArray(schema.checklist)) {
            for (const slot of schema.checklist) {
                checklist[slot.key] = { done: false, count: 0, fileName: '', webUrl: '', type: '', typeTam: '', files: [] };
            }
        }
        return {
            existingDraftId: '',
            _isSaved: false,
            checklist,
            headIndex: 0,
            headPhotoGender: '',
            _headManuallyChosen: false,
            _validationAttempted: false,
            _validationErrors: [],
            members: [],
            address: {
                doorNo: '', streetTam: '', streetEng: '', areaTam: '', areaEng: '',
                village: '', villageTam: '', taluk: '', talukTam: '', district: '', districtTam: '', pincode: ''
            },
            gasDetails: { hasGas: false },
            extraValues: {},
            mobileNumber: '',
            unrecognizedFiles: []
        };
    }

    function getOperatorUid() {
        try { return localStorage.getItem('eseva_operator_uid') || ''; } catch (_) { return ''; }
    }

    function isOperatorRole() {
        try { return localStorage.getItem('eseva_user_role') === 'operator'; } catch (_) { return false; }
    }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    // Normalize ANY Windows/Unix disk path (e.g. C:\Users\...\uploads\file.jpg) to safe web URL /uploads/file.jpg
    function toWebUploadUrl(rawPath) {
        const s = String(rawPath || '').trim();
        if (!s) return '';
        if (/^(https?:\/\/|data:)/i.test(s)) return s;
        const normalized = s.replace(/\\/g, '/');
        const idx = normalized.lastIndexOf('/uploads/');
        if (idx >= 0) return normalized.slice(idx);
        if (normalized.startsWith('uploads/')) return '/' + normalized;
        if (normalized.startsWith('/')) return normalized;
        const parts = normalized.split('/').filter(Boolean);
        return parts.length > 0 ? '/uploads/' + parts[parts.length - 1] : '';
    }

    function showExpressFloatingPopup(msg, type = 'info') {
        let pop = document.getElementById('expressHomeFloatingPopup');
        if (!pop) {
            pop = document.createElement('div');
            pop.id = 'expressHomeFloatingPopup';
            pop.style.cssText = 'position:fixed; bottom:84px; right:26px; z-index:10040; pointer-events:none; padding:10px 15px; border-radius:10px; font-size:12px; font-weight:600; display:none; align-items:center; gap:8px; box-shadow:0 10px 28px rgba(15,23,42,0.22); max-width:420px; line-height:1.35; transition:opacity 0.18s;';
            document.body.appendChild(pop);
        }
        const isWarn = type === 'warn';
        const isOk = type === 'ok';
        pop.style.background = isWarn ? '#0f172a' : (isOk ? '#111827' : '#0f172a');
        pop.style.color = '#ffffff';
        pop.style.border = isWarn ? '1px solid #3f3f46' : (isOk ? '1px solid #059669' : '1px solid #3f3f46');
        pop.innerHTML = msg;
        pop.style.display = 'inline-flex';
        pop.style.opacity = '1';
        clearTimeout(pop._hideTimer);
        pop._hideTimer = setTimeout(() => {
            pop.style.opacity = '0';
            setTimeout(() => { pop.style.display = 'none'; }, 200);
        }, 3200);
    }

    function syncSaveSubmitButtonsUi() {
        const btnSave = document.getElementById('btnExpressHomeSavePartial');
        const btnSub = document.getElementById('btnExpressHomeCreateDraft');
        if (!btnSave || !btnSub) return;
        if (labState._isSaved) {
            btnSave.style.borderColor = '#d4d4d8';
            btnSave.style.background = '#ffffff';
            btnSave.style.color = '#3f3f46';
            btnSave.style.boxShadow = 'none';
            btnSub.style.opacity = '1';
            btnSub.style.background = '#059669';
            btnSub.style.boxShadow = '0 3px 12px rgba(5,150,105,0.28)';
        } else {
            btnSave.style.borderColor = '#d4d4d8';
            btnSave.style.background = '#ffffff';
            btnSave.style.color = '#18181b';
            btnSave.style.boxShadow = 'none';
            btnSub.style.opacity = '1';
            btnSub.style.background = '#059669';
            btnSub.style.boxShadow = '0 3px 12px rgba(5,150,105,0.28)';
        }
    }

    function markExpressUnsaved() {
        labState._isSaved = false;
        syncSaveSubmitButtonsUi();
    }

    async function ensureExpressSchemasLoaded() {
        if (schemasLoaded && supportedServices.length > 0) return true;
        const uid = getOperatorUid();
        if (!uid) return false;
        try {
            const res = await fetch(`/api/express/schemas?uid=${encodeURIComponent(uid)}`, {
                headers: { 'x-operator-uid': uid }
            });
            if (!res.ok) return false;
            const data = await res.json();
            if (Array.isArray(data.supportedServices) && data.supportedServices.length > 0) {
                supportedServices = data.supportedServices;
                schemasLoaded = true;
                return true;
            }
            return false;
        } catch (_) {
            return false;
        }
    }

    // Keep redundant old Founder Lab thunderbolt button hidden now that Express IS the Home Page
    function hideLegacyLabNavBtn() {
        const btn = document.getElementById('btnExpressLabNav');
        if (btn) btn.style.display = 'none';
    }

    // Activate Pure Full-Width Express Home (adds body.express-home-active to cleanly override legacy CSS !important)
    window.toggleExpressVsClassicChat = async function (mode) {
        activeHomeMode = mode === 'chat' ? 'chat' : 'express';
        const expressEl = document.getElementById('expressHomeWorkspace');

        if (!isOperatorRole()) {
            document.body.classList.remove('express-home-active');
            if (expressEl) expressEl.style.display = 'none';
            return;
        }

        if (activeHomeMode === 'express') {
            document.body.classList.add('express-home-active');
            await ensureExpressSchemasLoaded();
            if (selectedSchema) renderActiveServiceView();
            else renderServicePickerView();
        } else {
            document.body.classList.remove('express-home-active');
        }
    };

    window.getExpressHomeMode = function () { return activeHomeMode; };

    // Clicking top Home icon ALWAYS returns cleanly to the Home Service Picker list!
    window.goExpressHomeToPicker = async function () {
        selectedSchema = null;
        pickerSearchQuery = '';
        labState = createEmptyLabState();
        await window.toggleExpressVsClassicChat('express');
    };

    function getVisiblePickerServices() {
        const showPhase2Revenue = window.ESEVA_ENABLE_PHASE2_REVENUE === true;
        return showPhase2Revenue
            ? supportedServices
            : supportedServices.filter(s => s.portal !== 'TNEGA');
    }

    function getFilteredPickerServices() {
        const visibleList = getVisiblePickerServices();
        const portals = Array.from(new Set(visibleList.map(s => s.portal).filter(Boolean)));
        const q = String(pickerSearchQuery || '').trim().toLowerCase();
        if (q) {
            return visibleList.filter(s => {
                const hay = [
                    s.id, s.subService, s.portal, s.titleTam, s.shortDescTam, s.serviceTam,
                    SERVICE_SEARCH_ALIASES[s.id] || ''
                ].join(' ').toLowerCase();
                return hay.includes(q);
            });
        }
        // Single active department (Phase 1 Ration Card focus): show all Ration Card services cleanly!
        if (portals.length <= 1) return visibleList;
        if (pickerActiveTab === 'POPULAR') {
            const pop = POPULAR_SERVICE_IDS
                .map(id => visibleList.find(s => s.id === id))
                .filter(Boolean);
            return pop.length > 0 ? pop : visibleList.slice(0, 6);
        }
        if (pickerActiveTab === 'ALL') return visibleList;
        return visibleList.filter(s => s.portal === pickerActiveTab);
    }

    function renderServicePickerGridOnly() {
        const gridWrap = document.getElementById('expressLabServiceGridWrap');
        const tabBar = document.getElementById('expressLabDeptTabBar');
        const clearBtn = document.getElementById('btnExpressLabClearSearch');
        if (clearBtn) clearBtn.style.display = pickerSearchQuery ? 'inline-flex' : 'none';

        const visibleList = getVisiblePickerServices();
        const portals = Array.from(new Set(visibleList.map(s => s.portal).filter(Boolean)));
        const popCount = POPULAR_SERVICE_IDS.filter(id => visibleList.some(s => s.id === id)).length;

        // When only 1 department (Ration Card) is live, show ONLY that crisp department pill (hide Popular/Revenue/All)!
        const tabItems = portals.length <= 1
            ? portals.map(p => ({
                id: p,
                label: (PORTAL_META[p] && PORTAL_META[p].label) || p,
                icon: (PORTAL_META[p] && PORTAL_META[p].icon) || 'fa-id-card',
                count: visibleList.length,
                accent: (PORTAL_META[p] && PORTAL_META[p].accent) || '#059669'
            }))
            : [
                { id: 'POPULAR', label: 'அதிகம் பயன்படுபவை', icon: 'fa-star', count: popCount, accent: '#059669' },
                ...portals.map(p => ({
                    id: p,
                    label: (PORTAL_META[p] && PORTAL_META[p].label) || p,
                    icon: (PORTAL_META[p] && PORTAL_META[p].icon) || 'fa-building-columns',
                    count: visibleList.filter(s => s.portal === p).length,
                    accent: (PORTAL_META[p] && PORTAL_META[p].accent) || '#0284c7'
                })),
                { id: 'ALL', label: 'அனைத்தும்', icon: 'fa-border-all', count: visibleList.length, accent: '#0f172a' }
            ];

        if (tabBar) {
            const isSearching = Boolean(String(pickerSearchQuery || '').trim());
            tabBar.innerHTML = tabItems.map(t => {
                const active = portals.length <= 1 ? !isSearching : (!isSearching && pickerActiveTab === t.id);
                const bg = active ? '#111827' : '#ffffff';
                const fg = active ? '#ffffff' : '#3f3f46';
                const border = active ? '#111827' : '#e4e4e7';
                const badgeBg = active ? 'rgba(255,255,255,0.16)' : '#f4f4f5';
                const badgeFg = active ? '#e4e4e7' : '#52525b';
                return `
                    <button type="button" onclick="window.__expressLabSwitchTab('${esc(t.id)}')" style="height:35px; padding:0 14px; border-radius:9px; border:1px solid ${border}; background:${bg}; color:${fg}; font-size:12.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:7px; transition:all 0.15s; white-space:nowrap;">
                        <i class="fa-solid ${esc(t.icon)}" style="color:${active ? '#e4e4e7' : '#52525b'}; font-size:12px;"></i>
                        <span>${esc(t.label)}</span>
                        <span style="padding:1px 7px; border-radius:999px; background:${badgeBg}; color:${badgeFg}; font-size:11px; font-weight:700;">${t.count}</span>
                    </button>
                `;
            }).join('');
        }

        if (!gridWrap) return;
        const list = getFilteredPickerServices();
        const isSearching = Boolean(String(pickerSearchQuery || '').trim());

        // Antigravity-inspired Ultra-Clean Monochrome Studio Cards (Zero visual color noise!)
        const renderCard = (s) => {
            return `
                <button type="button" onclick="window.selectExpressService('${esc(s.id)}')" style="text-align:left; background:#ffffff; border:1px solid #e4e4e7; border-radius:14px; padding:17px 18px; cursor:pointer; transition:all 0.16s cubic-bezier(0.4,0,0.2,1); display:flex; align-items:flex-start; gap:14px; box-shadow:0 1px 2px rgba(0,0,0,0.03);" onmouseover="this.style.borderColor='#18181b';this.style.boxShadow='0 8px 20px rgba(0,0,0,0.06)';this.style.transform='translateY(-1px)';" onmouseout="this.style.borderColor='#e4e4e7';this.style.boxShadow='0 1px 2px rgba(0,0,0,0.03)';this.style.transform='translateY(0)';">
                    <span style="width:40px; height:40px; border-radius:10px; background:#f4f4f5; color:#18181b; border:1px solid #e4e4e7; display:inline-flex; align-items:center; justify-content:center; font-size:16px; flex-shrink:0;">
                        <i class="fa-solid ${esc(s.icon || 'fa-file-lines')}"></i>
                    </span>
                    <div style="min-width:0; flex:1;">
                        <div style="font-size:14px; font-weight:800; color:#111827; line-height:1.35; letter-spacing:-0.15px;">${esc(s.titleTam)}</div>
                        <div style="font-size:12px; color:#71717a; margin-top:4px; line-height:1.45;">${esc(s.shortDescTam || '')}</div>
                        <div style="font-size:11px; color:#52525b; font-weight:600; margin-top:10px; display:flex; align-items:center; gap:5px;">
                            <i class="fa-solid fa-list-check" style="color:#a1a1aa;"></i>
                            <span>${(s.checklist || []).length} ஆவணப் பட்டியல்</span>
                            <span style="margin-left:auto; color:#a1a1aa; font-size:11px;"><i class="fa-solid fa-chevron-right"></i></span>
                        </div>
                    </div>
                </button>
            `;
        };

        if (list.length === 0) {
            gridWrap.innerHTML = `
                <div style="text-align:center; padding:40px 16px; background:#ffffff; border:1px dashed #cbd5e1; border-radius:14px; color:#64748b;">
                    <div style="font-size:26px; color:#94a3b8; margin-bottom:8px;"><i class="fa-solid fa-magnifying-glass"></i></div>
                    <div style="font-size:13.5px; font-weight:700; color:#334155;">"${esc(pickerSearchQuery)}" என்ற சேவை கிடைக்கவில்லை</div>
                    <div style="font-size:12px; margin-top:4px;">வேறு வார்த்தையில் தேடவும் (எ.கா: வருமானம், முகவரி, சாதி, ரேஷன், income)</div>
                </div>
            `;
            return;
        }

        const sectionHeader = isSearching
            ? `🔍 தேடல் முடிவுகள் (${list.length} சேவைகள்)`
            : (portals.length <= 1
                ? `ரேஷன் கார்டு சேவைகள் (${list.length}) — சேவையைத் தேர்ந்தெடுக்கவும்`
                : (pickerActiveTab === 'POPULAR'
                    ? `⭐ அதிகம் பயன்படும் முக்கிய சேவைகள் (${list.length}) — மற்ற துறைகளை மேலே தேர்வு செய்யலாம்`
                    : (pickerActiveTab === 'ALL'
                        ? `📋 அனைத்து அரசு சேவைகள் (${list.length})`
                        : `${(PORTAL_META[pickerActiveTab] && PORTAL_META[pickerActiveTab].label) || pickerActiveTab} சேவைகள் (${list.length})`)));

        gridWrap.innerHTML = `
            <div style="font-size:12px; font-weight:800; color:#475569; margin-bottom:12px;">${esc(sectionHeader)}</div>
            <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(300px, 1fr)); gap:12px;">
                ${list.map(renderCard).join('')}
            </div>
        `;
    }

    window.__expressLabSearch = function (val) {
        pickerSearchQuery = String(val || '');
        renderServicePickerGridOnly();
    };

    window.__expressLabClearSearch = function () {
        pickerSearchQuery = '';
        const inp = document.getElementById('expressLabSearchInput');
        if (inp) { inp.value = ''; inp.focus(); }
        renderServicePickerGridOnly();
    };

    window.__expressLabSwitchTab = function (tabId) {
        pickerActiveTab = tabId || 'POPULAR';
        pickerSearchQuery = '';
        const inp = document.getElementById('expressLabSearchInput');
        if (inp) inp.value = '';
        renderServicePickerGridOnly();
    };

    function renderServicePickerView() {
        const body = document.getElementById('expressHomeScrollBody');
        const subHeaderBar = document.getElementById('expressHomeSubHeaderBar');
        const footerBar = document.getElementById('expressHomeFooterBar');

        // Single clean Top Header on Home — hide sub-header completely on Service Picker!
        if (subHeaderBar) subHeaderBar.style.display = 'none';
        if (footerBar) footerBar.style.display = 'none';
        if (!body) return;

        body.innerHTML = `
            <div style="max-width: 1180px; margin: 0 auto;">
                <!-- Instant Bilingual Search Bar (scales cleanly to 100+ services!) -->
                <div style="position:relative; margin-bottom:14px;">
                    <i class="fa-solid fa-magnifying-glass" style="position:absolute; left:15px; top:50%; transform:translateY(-50%); color:#64748b; font-size:14px;"></i>
                    <input type="text" id="expressLabSearchInput" value="${esc(pickerSearchQuery)}" placeholder="${window.ESEVA_ENABLE_PHASE2_REVENUE === true ? 'சேவையைத் தேடுங்கள் (எ.கா: வருமானம், முகவரி, சாதி, வாரிசு, income, ration...)' : 'சேவையைத் தேடுங்கள் (எ.கா: புதிய ரேஷன் கார்டு, உறுப்பினர் சேர்க்கை, முகவரி மாற்றம், மொபைல்...)'}" oninput="window.__expressLabSearch(this.value)" style="width:100%; height:44px; padding:0 40px 0 42px; border:1.5px solid #cbd5e1; border-radius:12px; font-size:13.5px; font-weight:600; color:#0f172a; background:#ffffff; box-sizing:border-box; outline:none; box-shadow:0 2px 6px rgba(15,23,42,0.04);" onfocus="this.style.borderColor='#059669';this.style.boxShadow='0 0 0 3px rgba(5,150,105,0.12)';" onblur="this.style.borderColor='#cbd5e1';this.style.boxShadow='0 2px 6px rgba(15,23,42,0.04)';">
                    <button type="button" id="btnExpressLabClearSearch" onclick="window.__expressLabClearSearch()" style="display:${pickerSearchQuery ? 'inline-flex' : 'none'}; position:absolute; right:10px; top:50%; transform:translateY(-50%); width:28px; height:28px; border-radius:7px; border:none; background:#f1f5f9; color:#475569; cursor:pointer; align-items:center; justify-content:center; font-size:12px;" title="அழி">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                </div>

                <!-- Department Tabs (Popular + Per-Department + All) -->
                <div id="expressLabDeptTabBar" style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:18px;"></div>

                <!-- Clean Filtered Service Grid -->
                <div id="expressLabServiceGridWrap"></div>
            </div>
        `;

        renderServicePickerGridOnly();
    }

    function renderActiveServiceView() {
        const schema = selectedSchema;
        if (!schema) return renderServicePickerView();

        const body = document.getElementById('expressHomeScrollBody');
        const subHeaderBar = document.getElementById('expressHomeSubHeaderBar');
        const heading = document.getElementById('expressHomeHeading');
        const sub = document.getElementById('expressHomeSub');
        const footerBar = document.getElementById('expressHomeFooterBar');

        const resumeBadge = labState.existingDraftId ? ' • 🔄 சேமித்த வரைவிலிருந்து தொடர்கிறது' : '';
        if (subHeaderBar) subHeaderBar.style.display = 'flex';
        if (heading) heading.textContent = `${schema.titleTam}`;
        if (sub) sub.textContent = `${schema.portal} • ${schema.shortDescTam}${resumeBadge}`;
        if (footerBar) footerBar.style.display = 'flex';
        if (!body) return;

        // 1. Antigravity Monochrome Clarity Checklist Cards (Pure White Surface + Crisp Check Dot ONLY — zero mint-green flood!)
        const checklistCardsHtml = (schema.checklist || []).map((slot, i) => {
            const st = labState.checklist[slot.key] || { done: false, count: 0, fileName: '', typeTam: '' };
            const isOk = Boolean(st.done);
            const isMissingHighlight = Boolean(labState._validationAttempted && slot.required && !isOk);
            const borderCol = isMissingHighlight ? '#ef4444' : (isOk ? '#d4d4d8' : '#e4e4e7');
            const bgCol = isMissingHighlight ? '#fef2f2' : '#ffffff';
            const badge = isOk
                ? '<span style="width:24px;height:24px;border-radius:7px;background:#111827;color:#34d399;display:inline-flex;align-items:center;justify-content:center;font-size:11px;flex-shrink:0;"><i class="fa-solid fa-check"></i></span>'
                : `<span style="width:24px;height:24px;border-radius:7px;background:${isMissingHighlight ? '#fee2e2' : '#f4f4f5'};border:1px solid ${isMissingHighlight ? '#ef4444' : '#e4e4e7'};color:${isMissingHighlight ? '#dc2626' : '#3f3f46'};display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;flex-shrink:0;">${isMissingHighlight ? '!' : (i + 1)}</span>`;
            const statusText = isOk
                ? (slot.multiple ? `${st.count} கோப்பு(கள்) பதிவேற்றப்பட்டன` : `${st.typeTam || st.fileName}`)
                : `${isMissingHighlight ? 'கட்டாயம் பதிவேற்றவும் • ' : ''}${slot.hintTam}`;
            const tagPill = isOk
                ? ''
                : (slot.required
                    ? `<span style="font-size:10px;font-weight:600;padding:2px 7px;border-radius:6px;background:${isMissingHighlight ? '#fee2e2' : '#f4f4f5'};color:${isMissingHighlight ? '#b91c1c' : '#52525b'};flex-shrink:0;">கட்டாயம்</span>`
                    : '<span style="font-size:10px;font-weight:600;padding:2px 7px;border-radius:6px;background:#fafafa;color:#a1a1aa;border:1px solid #e4e4e7;flex-shrink:0;">விருப்பம்</span>');

            const viewUrl = toWebUploadUrl(st.webUrl || (Array.isArray(st.files) && st.files[0]?.webUrl) || '');
            const viewBtnHtml = (isOk && viewUrl)
                ? `<button type="button" onclick="window.__expressLabPreviewDoc('${esc(viewUrl)}', '${esc(slot.labelTam)}')" style="height:28px;padding:0 10px;border-radius:7px;border:1px solid #e4e4e7;background:#fafafa;color:#18181b;font-size:11px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;flex-shrink:0;" title="ஆவணத்தைப் பார்க்க"><i class="fa-solid fa-eye" style="color:#52525b;"></i> பார்</button>`
                : tagPill;

            return `
                <div style="background:${bgCol}; border:1px solid ${borderCol}; border-radius:11px; padding:11px 13px; display:flex; align-items:center; gap:11px; transition:all 0.15s;">
                    ${badge}
                    <div style="min-width:0; flex:1;">
                        <div style="font-size:12.5px; font-weight:800; color:#111827; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(slot.labelTam)}</div>
                        <div style="font-size:11px; color:${isMissingHighlight ? '#dc2626' : (isOk ? '#18181b' : '#71717a')}; font-weight:${isOk || isMissingHighlight ? '600' : '500'}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-top:2px;">${esc(statusText)}</div>
                    </div>
                    ${viewBtnHtml}
                </div>
            `;
        }).join('');

        // Minimal Monochrome Document Chips for the Upload Card
        const acceptedChipsHtml = (schema.checklist || []).map(slot => {
            const isOk = Boolean(labState.checklist[slot.key]?.done);
            return `<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:999px;font-size:10.5px;font-weight:600;background:${isOk ? '#111827' : '#f4f4f5'};color:${isOk ? '#ffffff' : '#52525b'};">${isOk ? '<i class="fa-solid fa-check" style="font-size:9px;color:#34d399;"></i>' : ''} ${esc(slot.labelTam)}</span>`;
        }).join('');

        // Validation Alert Banner
        const validationAlertHtml = (Array.isArray(labState._validationErrors) && labState._validationErrors.length > 0)
            ? `<div style="background:#fef2f2; border:1.5px solid #ef4444; border-radius:11px; padding:11px 14px; margin-bottom:12px; font-size:12px; color:#991b1b;">
                <div style="font-weight:800; margin-bottom:4px;"><i class="fa-solid fa-circle-exclamation"></i> தொடர முடியவில்லை — கீழ்க்கண்ட கட்டாய விவரங்கள் / ஆவணங்கள் விடுபட்டுள்ளன:</div>
                ${labState._validationErrors.map(msg => `<div style="margin-top:2px;">• ${esc(msg)}</div>`).join('')}
               </div>`
            : '';

        // Unrecognized docs warning
        const unrecognizedHtml = labState.unrecognizedFiles.length > 0
            ? `<div style="background:#fffbeb; border:1px solid #f59e0b; border-radius:11px; padding:10px 13px; margin-top:12px; font-size:12px; color:#92400e;">
                <strong><i class="fa-solid fa-triangle-exclamation"></i> கவனிக்க வேண்டிய கோப்புகள்:</strong>
                ${labState.unrecognizedFiles.map(u => `<div style="margin-top:5px;display:flex;align-items:center;justify-content:space-between;gap:8px;"><span>• ${esc(u.fileName)} — ${esc(u.feedbackTamil)}</span>${u.webUrl ? `<button type="button" onclick="window.__expressLabPreviewDoc('${esc(u.webUrl)}', '${esc(u.fileName)}')" style="height:24px;padding:0 8px;border-radius:6px;border:1px solid #f59e0b;background:#fff;color:#92400e;font-size:11px;font-weight:700;cursor:pointer;flex-shrink:0;"><i class="fa-solid fa-eye"></i> பார்</button>` : ''}</div>`).join('')}
               </div>`
            : '';

        // Extra Mandatory Fields strictly for THIS service
        const extraFieldsHtml = (schema.extraFields || []).map(f => {
            const curVal = labState.extraValues[f.key] || '';
            const reqStar = f.required ? '<span style="color:#dc2626;"> *</span>' : '';
            if (f.type === 'select') {
                return `
                    <div>
                        <label style="display:block;font-size:11.5px;font-weight:700;color:#334155;margin-bottom:4px;">${esc(f.labelTam)}${reqStar}</label>
                        <select onchange="window.__expressLabUpdateExtra('${esc(f.key)}', this.value)" style="width:100%;height:36px;padding:0 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:12.5px;font-weight:600;background:#ffffff;color:#0f172a;">
                            <option value="">-- தேர்ந்தெடுக்கவும் --</option>
                            ${(f.options || []).map(opt => `<option value="${esc(opt)}" ${curVal === opt ? 'selected' : ''}>${esc(opt)}</option>`).join('')}
                        </select>
                    </div>
                `;
            }
            return `
                <div>
                    <label style="display:block;font-size:11.5px;font-weight:700;color:#334155;margin-bottom:4px;">${esc(f.labelTam)}${reqStar}</label>
                    <input type="text" value="${esc(curVal)}" placeholder="${esc(f.placeholder || '')}" oninput="window.__expressLabUpdateExtra('${esc(f.key)}', this.value)" style="width:100%;height:36px;padding:0 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:12.5px;font-weight:600;background:#ffffff;color:#0f172a;box-sizing:border-box;">
                </div>
            `;
        }).join('');

        // Family Table / Applicant Card
        let personSectionHtml = '';
        if (schema.showFamilyTable) {
            const rows = labState.members.length === 0
                ? '<div style="text-align:center;padding:24px 16px;color:#64748b;font-size:12.5px;background:#f8fafc;border-radius:10px;border:1px dashed #e2e8f0;"><i class="fa-solid fa-users" style="font-size:20px;color:#94a3b8;display:block;margin-bottom:6px;"></i>இடது பக்கப் பெட்டியில் ஆவணங்களைப் பதிவேற்றியவுடன் குடும்ப உறுப்பினர்கள் & தலைவர் இங்கே தானாக நிரம்புவார்கள்.</div>'
                : labState.members.map((m, idx) => {
                    const isHead = idx === labState.headIndex;
                    const relCtrl = isHead
                        ? '<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:6px;background:#111827;color:#ffffff;font-size:10.5px;font-weight:700;"><i class="fa-solid fa-crown" style="color:#fbbf24;"></i> குடும்பத் தலைவர்</span>'
                        : `<select onchange="window.__expressLabUpdateMember(${idx}, 'relationshipTam', this.value)" style="height:30px;padding:0 7px;border:1px solid #d4d4d8;border-radius:8px;font-size:11.5px;font-weight:600;background:#fff;color:#18181b;">
                            ${REL_OPTIONS.map(o => `<option value="${esc(o.tam)}" ${m.relationshipTam === o.tam ? 'selected' : ''}>${esc(o.tam)} (${esc(o.eng)})</option>`).join('')}
                           </select>`;
                    const headExtrasHtml = isHead ? `
                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(155px, 1fr)); gap:7px; margin-top:9px; padding-top:9px; border-top:1px dashed #e4e4e7;">
                            <select onchange="window.__expressLabUpdateMember(${idx}, 'headRelationship', this.value)" style="height:33px;padding:0 8px;border:1px solid #d4d4d8;border-radius:8px;font-size:12px;font-weight:700;background:#fff;color:#18181b;">
                                <option value="Father" ${m.headRelationship !== 'Husband' ? 'selected' : ''}>தந்தை (Father)</option>
                                <option value="Husband" ${m.headRelationship === 'Husband' ? 'selected' : ''}>கணவர் (Husband)</option>
                            </select>
                            <input type="text" value="${esc(m.fatherOrHusbandNameTam)}" placeholder="தந்தை / கணவர் பெயர் (தமிழ்) *" oninput="window.__expressLabUpdateMember(${idx}, 'fatherOrHusbandNameTam', this.value)" style="height:33px;padding:0 8px;border:1px solid ${m.fatherOrHusbandNameTam ? '#d4d4d8' : '#71717a'};border-radius:8px;font-size:12px;font-weight:600;">
                            <input type="text" value="${esc(m.fatherOrHusbandNameEng)}" placeholder="Father / Husband Name (English) *" oninput="window.__expressLabUpdateMember(${idx}, 'fatherOrHusbandNameEng', this.value)" style="height:33px;padding:0 8px;border:1px solid ${m.fatherOrHusbandNameEng ? '#d4d4d8' : '#71717a'};border-radius:8px;font-size:12px;font-weight:600;">
                        </div>
                    ` : '';
                    const isBirthCert = m.docType === 'BIRTH_CERTIFICATE' || m.hasAadhaar === false;
                    const docBadgeHtml = isBirthCert
                        ? '<span style="display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:6px;background:#f4f4f5;border:1px solid #d4d4d8;color:#18181b;font-size:10.5px;font-weight:700;"><i class="fa-solid fa-baby"></i> பிறப்புச் சான்றிதழ்</span>'
                        : '<span style="display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:6px;background:#fafafa;border:1px solid #e4e4e7;color:#52525b;font-size:10.5px;font-weight:600;"><i class="fa-solid fa-id-card"></i> ஆதார்</span>';
                    return `
                        <div style="background:#ffffff; border:${isHead ? '1.5px solid #18181b' : '1px solid #e4e4e7'}; border-radius:11px; padding:12px 13px; margin-bottom:9px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
                                <label style="display:inline-flex; align-items:center; gap:6px; font-size:12px; font-weight:700; color:#111827; cursor:pointer;">
                                    <input type="radio" name="expressLabHeadRadio" ${isHead ? 'checked' : ''} onchange="window.__expressLabSetHead(${idx})" style="accent-color:#111827;">
                                    ${isHead ? 'குடும்பத் தலைவர் (தேர்ந்தெடுக்கப்பட்டது)' : 'இவரைக் குடும்பத் தலைவராக்கு'}
                                </label>
                                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                                    ${docBadgeHtml}
                                    ${relCtrl}
                                    ${toWebUploadUrl(m.docPath) ? `<button type="button" onclick="window.__expressLabPreviewDoc('${esc(toWebUploadUrl(m.docPath))}', '${esc(m.nameTam || m.nameEng || (isBirthCert ? 'பிறப்புச் சான்றிதழ்' : 'ஆதார்'))}${m.isMergedDualSided ? ' (முன் + பின்)' : ''}')" style="height:28px;padding:0 9px;border-radius:7px;border:1px solid #e4e4e7;background:#fafafa;color:#18181b;font-size:11px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;" title="ஆவணத்தைப் பார்க்க"><i class="fa-solid fa-eye" style="color:#52525b;"></i> ${m.isMergedDualSided ? 'பார் (முன்+பின்)' : 'பார்'}</button>` : ''}
                                    <button type="button" onclick="window.__expressLabRemoveMember(${idx})" style="height:28px;width:28px;border-radius:7px;border:1px solid #e4e4e7;background:#fff;color:#71717a;cursor:pointer;" title="நீக்கு" onmouseover="this.style.color='#dc2626';this.style.borderColor='#fecaca';" onmouseout="this.style.color='#71717a';this.style.borderColor='#e4e4e7';"><i class="fa-solid fa-trash-can"></i></button>
                                </div>
                            </div>
                            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(140px, 1fr)); gap:7px;">
                                <input type="text" value="${esc(m.nameTam)}" placeholder="பெயர் (தமிழ்)" oninput="window.__expressLabUpdateMember(${idx}, 'nameTam', this.value)" style="height:33px;padding:0 8px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;font-weight:600;">
                                <input type="text" value="${esc(m.nameEng)}" placeholder="Name (English)" oninput="window.__expressLabUpdateMember(${idx}, 'nameEng', this.value)" style="height:33px;padding:0 8px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;font-weight:600;">
                                <input type="text" value="${esc(m.dob)}" placeholder="பிறந்த தேதி" oninput="window.__expressLabUpdateMember(${idx}, 'dob', this.value)" style="height:33px;padding:0 8px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
                                <select onchange="window.__expressLabUpdateMember(${idx}, 'gender', this.value)" style="height:33px;padding:0 8px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;background:#fff;">
                                    <option value="Female" ${m.gender === 'Female' ? 'selected' : ''}>பெண் (Female)</option>
                                    <option value="Male" ${m.gender !== 'Female' ? 'selected' : ''}>ஆண் (Male)</option>
                                </select>
                                ${(() => {
                                    const aChk = getExpressAadhaarState(m.aadhaarNumber, isBirthCert);
                                    const bdr = aChk.status === 'invalid' ? '#dc2626' : (aChk.status === 'valid' ? '#10b981' : (isBirthCert ? '#bfdbfe' : '#cbd5e1'));
                                    const bg = aChk.status === 'invalid' ? '#fef2f2' : (isBirthCert ? '#f8fafc' : '#ffffff');
                                    const clr = aChk.status === 'invalid' ? '#991b1b' : '#0f172a';
                                    return `<input id="expressAadhaarInput_${idx}" type="text" value="${esc(m.aadhaarNumber)}" placeholder="${isBirthCert ? 'ஆதார் தேவையில்லை (பிறப்புச் சான்று)' : '12-இலக்க ஆதார்'}" oninput="window.__expressLabUpdateMember(${idx}, 'aadhaarNumber', this.value)" style="height:33px;padding:0 8px;border:1.5px solid ${bdr};background:${bg};color:${clr};font-weight:${aChk.status === 'invalid' ? '800' : '600'};border-radius:8px;font-size:12px;font-family:monospace;">`;
                                })()}
                            </div>
                            ${(() => {
                                const aChk = getExpressAadhaarState(m.aadhaarNumber, isBirthCert);
                                return `<div id="expressAadhaarWarn_${idx}" style="display:${aChk.status === 'invalid' ? 'flex' : 'none'}; align-items:center; gap:6px; margin-top:6px; padding:6px 10px; border-radius:8px; background:#fef2f2; border:1px solid #fecaca; color:#b91c1c; font-size:11.5px; font-weight:700;">${esc(aChk.warnText)}</div>`;
                            })()}
                            ${headExtrasHtml}
                        </div>
                    `;
                }).join('');
            personSectionHtml = `
                <div style="background:#ffffff; border:1px solid #e4e4e7; border-radius:12px; padding:14px; margin-bottom:12px;">
                    <div style="font-size:12.5px; font-weight:800; color:#111827; margin-bottom:10px; display:flex; align-items:center; gap:7px;">
                        <i class="fa-solid fa-users" style="color:#52525b;"></i> குடும்ப உறுப்பினர்கள் & தலைவர் உறுதிப்படுத்தல்
                    </div>
                    ${rows}
                </div>
            `;
        } else if (schema.showApplicantCard && labState.members.length > 0) {
            const a = labState.members[0];
            const isAppBirthCert = a.docType === 'BIRTH_CERTIFICATE' || a.hasAadhaar === false;
            const appAadhaarChk = getExpressAadhaarState(a.aadhaarNumber, isAppBirthCert);
            const appBdr = appAadhaarChk.status === 'invalid' ? '#dc2626' : (appAadhaarChk.status === 'valid' ? '#10b981' : '#cbd5e1');
            const appBg = appAadhaarChk.status === 'invalid' ? '#fef2f2' : '#ffffff';
            const appClr = appAadhaarChk.status === 'invalid' ? '#991b1b' : '#0f172a';
            personSectionHtml = `
                <div style="background:#ffffff; border:1px solid #e4e4e7; border-radius:12px; padding:14px; margin-bottom:12px;">
                    <div style="font-size:12.5px; font-weight:800; color:#111827; margin-bottom:10px; display:flex; align-items:center; justify-content:space-between; gap:7px; flex-wrap:wrap;">
                        <span style="display:inline-flex; align-items:center; gap:7px;"><i class="fa-solid fa-user-check" style="color:#52525b;"></i> விண்ணப்பதாரர் விவரங்கள் (AI பிரித்தெடுத்தது)</span>
                        <span style="display:inline-flex; align-items:center; gap:6px;">
                            ${a.docPath ? `<button type="button" onclick="window.__expressLabPreviewDoc('${esc(a.docPath)}', '${esc(a.nameTam || a.nameEng || 'ஆவணம்')}${a.aadhaarBackPath ? ' (முன்பக்கம்)' : ''}')" style="height:26px;padding:0 9px;border-radius:7px;border:1px solid #bae6fd;background:#f0f9ff;color:#0369a1;font-size:11px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;"><i class="fa-solid fa-eye"></i> ${a.aadhaarBackPath ? 'முன் பார்' : 'ஆவணம் பார்'}</button>` : ''}
                            ${a.aadhaarBackPath ? `<button type="button" onclick="window.__expressLabPreviewDoc('${esc(a.aadhaarBackPath)}', '${esc(a.nameTam || a.nameEng || 'ஆவணம்')} (பின்பக்கம்)')" style="height:26px;padding:0 9px;border-radius:7px;border:1px solid #a7f3d0;background:#ecfdf5;color:#047857;font-size:11px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;"><i class="fa-solid fa-eye"></i> பின் பார்</button>` : ''}
                        </span>
                    </div>
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(155px, 1fr)); gap:8px;">
                        <input type="text" value="${esc(a.nameTam)}" placeholder="பெயர் (தமிழ்)" oninput="window.__expressLabUpdateMember(0, 'nameTam', this.value)" style="height:35px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;font-weight:600;">
                        <input type="text" value="${esc(a.nameEng)}" placeholder="Name (English)" oninput="window.__expressLabUpdateMember(0, 'nameEng', this.value)" style="height:35px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;font-weight:600;">
                        <input type="text" value="${esc(a.fatherOrHusbandNameTam)}" placeholder="தந்தை/கணவர் (தமிழ்)" oninput="window.__expressLabUpdateMember(0, 'fatherOrHusbandNameTam', this.value)" style="height:35px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
                        <input type="text" value="${esc(a.dob)}" placeholder="பிறந்த தேதி" oninput="window.__expressLabUpdateMember(0, 'dob', this.value)" style="height:35px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
                        <input id="expressAadhaarInput_0" type="text" value="${esc(a.aadhaarNumber)}" placeholder="ஆதார் எண்" oninput="window.__expressLabUpdateMember(0, 'aadhaarNumber', this.value)" style="height:35px;padding:0 9px;border:1.5px solid ${appBdr};background:${appBg};color:${appClr};font-weight:${appAadhaarChk.status === 'invalid' ? '800' : '600'};border-radius:8px;font-size:12px;font-family:monospace;">
                    </div>
                    <div id="expressAadhaarWarn_0" style="display:${appAadhaarChk.status === 'invalid' ? 'flex' : 'none'}; align-items:center; gap:6px; margin-top:7px; padding:6px 10px; border-radius:8px; background:#fef2f2; border:1px solid #fecaca; color:#b91c1c; font-size:11.5px; font-weight:700;">${esc(appAadhaarChk.warnText)}</div>
                </div>
            `;
        }

        // Editable Gas Connection Details Card — SHOWN ONLY when a Gas Book was actually uploaded!
        const gd = labState.gasDetails || { hasGas: false };
        const gasPreviewUrl = toWebUploadUrl(gd.gasBookPath || labState.checklist.residenceProof?.webUrl || '');
        const gasSectionHtml = (schema.subService === 'NEW_CARD' && gd.hasGas === true) ? `
            <div style="background:#ffffff; border:1px solid #e4e4e7; border-radius:12px; padding:14px; margin-bottom:12px;">
                <div style="font-size:12.5px; font-weight:800; color:#111827; margin-bottom:10px; display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
                    <span style="display:inline-flex; align-items:center; gap:7px;">
                        <i class="fa-solid fa-fire-flame-simple" style="color:#52525b;"></i> எரிவாயு இணைப்பு விவரங்கள் (Gas Book)
                    </span>
                    <span style="display:inline-flex; align-items:center; gap:6px;">
                        ${gasPreviewUrl ? `<button type="button" onclick="window.__expressLabPreviewDoc('${esc(gasPreviewUrl)}', 'எரிவாயு நுகர்வோர் அட்டை (Gas Book)')" style="height:26px;padding:0 9px;border-radius:7px;border:1px solid #e4e4e7;background:#fafafa;color:#18181b;font-size:11px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;"><i class="fa-solid fa-eye" style="color:#52525b;"></i> கேஸ் புக் பார்</button>` : ''}
                    </span>
                </div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(155px, 1fr)); gap:8px;">
                    <div>
                        <label style="display:block;font-size:11px;font-weight:700;color:#475569;margin-bottom:3px;">எரிவாயு நிறுவனம்</label>
                        <select onchange="window.__expressLabUpdateGas('oilCompany', this.value)" style="width:100%;height:34px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;font-weight:600;background:#ffffff;color:#0f172a;">
                            <option value="IOC" ${gd.oilCompany === 'IOC' || !gd.oilCompany ? 'selected' : ''}>Indane Gas (IOCL)</option>
                            <option value="HPC" ${gd.oilCompany === 'HPC' ? 'selected' : ''}>HP Gas (HPC)</option>
                            <option value="BPC" ${gd.oilCompany === 'BPC' ? 'selected' : ''}>Bharat Gas (BPCL)</option>
                        </select>
                    </div>
                    <div>
                        <label style="display:block;font-size:11px;font-weight:700;color:#475569;margin-bottom:3px;">நுகர்வோர் பெயர்</label>
                        <input type="text" value="${esc(gd.consumerName || '')}" placeholder="Registered Consumer Name" oninput="window.__expressLabUpdateGas('consumerName', this.value)" style="width:100%;height:34px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;font-weight:600;background:#ffffff;box-sizing:border-box;">
                    </div>
                    <div>
                        <label style="display:block;font-size:11px;font-weight:700;color:#475569;margin-bottom:3px;">நுகர்வோர் எண்</label>
                        <input type="text" value="${esc(gd.consumerNumber || '')}" placeholder="எ.கா: 622601" oninput="window.__expressLabUpdateGas('consumerNumber', this.value)" style="width:100%;height:34px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;font-weight:700;font-family:monospace;background:#ffffff;box-sizing:border-box;">
                    </div>
                    <div>
                        <label style="display:block;font-size:11px;font-weight:700;color:#475569;margin-bottom:3px;">ஏஜென்சி பெயர்</label>
                        <input type="text" value="${esc(gd.agencyName || '')}" placeholder="GAS AGENCY NAME" oninput="window.__expressLabUpdateGas('agencyName', this.value)" style="width:100%;height:34px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;font-weight:600;background:#ffffff;box-sizing:border-box;">
                    </div>
                    <div>
                        <label style="display:block;font-size:11px;font-weight:700;color:#475569;margin-bottom:3px;">சிலிண்டர் எண்ணிக்கை</label>
                        <select onchange="window.__expressLabUpdateGas('cylinders', this.value)" style="width:100%;height:34px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;font-weight:600;background:#ffffff;color:#0f172a;">
                            <option value="1" ${String(gd.cylinders || '1') !== '2' ? 'selected' : ''}>1 சிலிண்டர் (Single)</option>
                            <option value="2" ${String(gd.cylinders || '1') === '2' ? 'selected' : ''}>2 சிலிண்டர் (Double - DBC)</option>
                        </select>
                    </div>
                </div>
            </div>
        ` : '';

        // Address Grid
        const addr = labState.address;
        const addressHtml = schema.showAddressGrid ? `
            <div style="background:#ffffff; border:1px solid #e4e4e7; border-radius:12px; padding:14px;">
                <div style="font-size:12.5px; font-weight:800; color:#111827; margin-bottom:10px; display:flex; align-items:center; gap:7px;">
                    <i class="fa-solid fa-location-dot" style="color:#52525b;"></i> முகவரி விவரங்கள்
                </div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:8px;">
                    <input type="text" value="${esc(addr.doorNo)}" placeholder="கதவு எண் (Door No)" oninput="window.__expressLabUpdateAddr('doorNo', this.value)" style="height:35px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
                    <input type="text" value="${esc(addr.streetTam)}" placeholder="தெருப் பெயர் (தமிழ்)" oninput="window.__expressLabUpdateAddr('streetTam', this.value)" style="height:35px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
                    <input type="text" value="${esc(addr.streetEng)}" placeholder="Street (English)" oninput="window.__expressLabUpdateAddr('streetEng', this.value)" style="height:35px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
                    <input type="text" value="${esc(addr.areaTam)}" placeholder="பகுதி / ஊர் (தமிழ்)" oninput="window.__expressLabUpdateAddr('areaTam', this.value)" style="height:35px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
                    <input type="text" value="${esc(addr.village)}" placeholder="கிராமம் (Village)" oninput="window.__expressLabUpdateAddr('village', this.value)" style="height:35px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
                    <input type="text" value="${esc(addr.taluk)}" placeholder="வட்டம் (Taluk)" oninput="window.__expressLabUpdateAddr('taluk', this.value)" style="height:35px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
                    <input type="text" value="${esc(addr.district)}" placeholder="மாவட்டம் (District)" oninput="window.__expressLabUpdateAddr('district', this.value)" style="height:35px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
                    <input type="text" value="${esc(addr.pincode)}" placeholder="பின்கோடு" oninput="window.__expressLabUpdateAddr('pincode', this.value)" style="height:35px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;font-family:monospace;">
                </div>
            </div>
        ` : '';

        // Build Mini Uploaded Files Gallery Strip inside the Upload Box (Thumbnail + Click to View + ✕ to Cancel/Remove!)
        const galleryItems = [];
        for (const slot of (schema.checklist || [])) {
            const st = labState.checklist[slot.key];
            if (!st || !st.done) continue;
            if (slot.key === 'aadhaarMembers' && labState.members.length > 0) {
                labState.members.forEach((m, idx) => {
                    const u = toWebUploadUrl(m.docPath);
                    if (!u) return;
                    const lbl = (m.nameTam || m.nameEng || `நபர் ${idx + 1}`).split(' ')[0];
                    galleryItems.push({
                        url: u,
                        label: m.isMergedDualSided ? `${lbl} (முன்+பின்)` : lbl,
                        title: `${m.nameTam || m.nameEng || 'ஆதார்'}${m.isMergedDualSided ? ' (முன் + பின்)' : ''}`,
                        removeOnclick: `event.stopPropagation(); window.__expressLabRemoveMember(${idx});`
                    });
                });
            } else {
                const u = toWebUploadUrl(st.webUrl || (Array.isArray(st.files) && st.files[0]?.webUrl) || '');
                if (!u) continue;
                galleryItems.push({
                    url: u,
                    label: slot.key === 'headPhoto' ? 'போட்டோ' : (st.typeTam || slot.labelTam),
                    title: slot.labelTam,
                    removeOnclick: `event.stopPropagation(); window.__expressLabDeleteSlot('${esc(slot.key)}');`
                });
            }
        }
        const uploadedGalleryHtml = galleryItems.length > 0 ? `
            <div onclick="event.stopPropagation()" style="margin-top:14px; padding-top:12px; border-top:1px solid #e2e8f0; text-align:left;">
                <div style="font-size:11px; font-weight:800; color:#475569; margin-bottom:8px; display:flex; align-items:center; justify-content:space-between;">
                    <span><i class="fa-solid fa-images" style="color:#059669;"></i> பதிவேற்றிய ஆவணங்கள் (${galleryItems.length}) — பார்க்க கிளிக் / நீக்க ✕</span>
                </div>
                <div style="display:flex; flex-wrap:wrap; gap:8px;">
                    ${galleryItems.map(item => {
                        const isPdf = /\.pdf(\?|$)/i.test(item.url);
                        const thumb = isPdf
                            ? `<div style="width:100%;height:54px;background:#fef2f2;color:#dc2626;display:flex;align-items:center;justify-content:center;font-size:20px;"><i class="fa-solid fa-file-pdf"></i></div>`
                            : `<img src="${esc(item.url)}" alt="${esc(item.label)}" style="width:100%;height:54px;object-fit:cover;display:block;background:#f1f5f9;">`;
                        return `
                            <div style="position:relative; width:76px; border-radius:9px; border:1px solid #cbd5e1; background:#ffffff; overflow:hidden; box-shadow:0 1px 3px rgba(15,23,42,0.06); cursor:pointer;" onclick="event.stopPropagation(); window.__expressLabPreviewDoc('${esc(item.url)}', '${esc(item.title)}');" title="${esc(item.title)} — கிளிக் செய்து பார்க்க">
                                <button type="button" onclick="${item.removeOnclick}" title="நீக்கு (Cancel)" style="position:absolute; top:3px; right:3px; width:19px; height:19px; border-radius:999px; border:1px solid #ffffff; background:rgba(220,38,38,0.92); color:#ffffff; font-size:10px; font-weight:900; cursor:pointer; display:flex; align-items:center; justify-content:center; line-height:1; box-shadow:0 1px 4px rgba(0,0,0,0.3);">✕</button>
                                ${thumb}
                                <div style="padding:3px 4px; font-size:9.5px; font-weight:700; color:#334155; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; text-align:center; background:#f8fafc; border-top:1px solid #e2e8f0;">${esc(item.label)}</div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        ` : '';

        // Antigravity-Inspired Inline Page Title (ZERO 2nd header bar!) + Clean 2-Column Canvas
        body.innerHTML = `
            <div style="max-width: 1200px; margin: 0 auto;">
                <!-- Inline Page Title Bar (transparent, sits naturally inside canvas — NO 2nd header!) -->
                <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:16px; flex-wrap:wrap;">
                    <div style="display:flex; align-items:center; gap:11px; min-width:0;">
                        <button type="button" id="btnExpressHomeBackPicker" onclick="window.backToExpressServicePicker()" title="பின்செல் (சேவைப் பட்டியலுக்குத் திரும்பு)" style="width:34px; height:34px; padding:0; border-radius:9px; border:1px solid #e4e4e7; background:#ffffff; color:#18181b; font-size:13px; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; flex-shrink:0; transition:all 0.15s;" onmouseover="this.style.background='#111827';this.style.color='#ffffff';this.style.borderColor='#111827';" onmouseout="this.style.background='#ffffff';this.style.color='#18181b';this.style.borderColor='#e4e4e7';">
                            <i class="fa-solid fa-arrow-left"></i>
                        </button>
                        <div style="min-width:0;">
                            <div style="font-size:16px; font-weight:800; color:#111827; letter-spacing:-0.3px; line-height:1.25;">${esc(schema.titleTam)}</div>
                            <div style="font-size:11.5px; color:#71717a; font-weight:500; margin-top:2px;">${esc(schema.shortDescTam)}${resumeBadge}</div>
                        </div>
                    </div>
                    <button type="button" id="btnExpressHomeReset" onclick="window.resetExpressLabState()" style="height:32px; padding:0 12px; border-radius:8px; border:1px solid #e4e4e7; background:#ffffff; color:#3f3f46; font-size:12px; font-weight:600; cursor:pointer; display:inline-flex; align-items:center; gap:6px;" onmouseover="this.style.borderColor='#18181b';this.style.color='#111827';" onmouseout="this.style.borderColor='#e4e4e7';this.style.color='#3f3f46';">
                        <i class="fa-solid fa-rotate-left"></i> புதியது
                    </button>
                </div>

                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 16px; align-items: start;">
                <!-- LEFT COLUMN: Smart Checklist + Minimalist Studio Upload Card -->
                <div style="display: flex; flex-direction: column; gap: 12px;">
                    <div style="display: flex; flex-direction: column; gap: 8px;">
                        ${checklistCardsHtml}
                    </div>

                    <!-- 90-10 Minimalist Studio Upload Card -->
                    <div id="expressLabDropZone" onclick="document.getElementById('expressLabFileInput').click()" style="background:#ffffff; border:1.5px dashed #d4d4d8; border-radius:14px; padding:22px 18px; text-align:center; cursor:pointer; transition:all 0.18s;" onmouseover="this.style.borderColor='#059669';this.style.boxShadow='0 6px 20px rgba(0,0,0,0.05)';" onmouseout="this.style.borderColor='#d4d4d8';this.style.boxShadow='none';">
                        <input type="file" id="expressLabFileInput" multiple accept="image/*,.pdf" style="display:none;" onchange="window.__expressLabHandleFiles(this.files)">
                        <div style="width:44px; height:44px; border-radius:12px; background:#ecfdf5; border:1px solid #d1fae5; color:#059669; display:inline-flex; align-items:center; justify-content:center; font-size:18px; margin-bottom:10px;">
                            <i class="fa-solid fa-cloud-arrow-up"></i>
                        </div>
                        <div style="font-size:14px; font-weight:800; color:#111827; letter-spacing:-0.2px; line-height:1.35;">அனைத்து ஆவணங்களையும் ஒரே நேரத்தில் பதிவேற்றம் செய்யவும்</div>
                        <div style="font-size:11.5px; color:#71717a; font-weight:500; margin-top:4px; line-height:1.45;">அனைத்துக் கோப்புகளையும் ஒன்றாக இழுத்துப் போடவும் — AI தானாகவே பிரித்து மேலே டிக் செய்யும்</div>
                        <div style="margin-top:8px; display:inline-block; background:#ecfdf5; border:1px solid #a7f3d0; color:#065f46; border-radius:999px; padding:4px 12px; font-size:11px; font-weight:700;">
                            ✨ கிராப் (Crop), முன்-பின் மெர்ஜ் (Merge), KB சுருக்கம் தேவையில்லை — WhatsApp படங்களை அப்படியே போடலாம்!
                        </div>
                        <div style="margin-top:14px; display:flex; align-items:center; justify-content:center; gap:8px; flex-wrap:wrap;">
                            <span style="display:inline-flex; align-items:center; gap:7px; height:36px; padding:0 16px; border-radius:9px; background:#059669; color:#ffffff; font-size:12px; font-weight:700; box-shadow:0 2px 8px rgba(5,150,105,0.25);">
                                <i class="fa-solid fa-folder-open"></i> ஆவணங்களைத் தேர்ந்தெடு
                            </span>
                            <button type="button" onclick="event.stopPropagation(); window.__expressLabPasteFromClipboard();" style="display:inline-flex; align-items:center; gap:6px; height:36px; padding:0 14px; border-radius:9px; border:1px solid #d4d4d8; background:#ffffff; color:#18181b; font-size:12px; font-weight:700; cursor:pointer;" onmouseover="this.style.borderColor='#111827';this.style.background='#fafafa';" onmouseout="this.style.borderColor='#d4d4d8';this.style.background='#ffffff';" title="WhatsApp-லிருந்து Copy செய்த படத்தை இங்கே ஒட்ட கிளிக் செய்யவும் (அல்லது Ctrl+V)">
                                <i class="fa-regular fa-paste" style="color:#52525b;"></i> ஒட்டு (Paste)
                            </button>
                        </div>
                        <div style="margin-top:12px; display:flex; flex-wrap:wrap; gap:5px; justify-content:center;">
                            ${acceptedChipsHtml}
                        </div>
                        <div style="margin-top:10px; font-size:11px; font-weight:500; color:#71717a;">
                            WhatsApp-ல் படத்தை <b>Copy</b> செய்து மேலே உள்ள <b>"ஒட்டு (Paste)"</b> கிளிக் செய்யவும் (அல்லது <b>Ctrl+V</b>)
                        </div>
                        <div id="expressLabUploadProgress" style="margin-top:8px; font-size:12px; font-weight:700; color:#18181b;"></div>
                        ${uploadedGalleryHtml}
                    </div>

                    ${unrecognizedHtml}
                </div>

                <!-- RIGHT COLUMN: Validation + Mobile/Extras + Family Members + Gas + Address -->
                <div style="min-width: 0;">
                    ${validationAlertHtml}

                    <div style="background:#ffffff; border:1px solid #e4e4e7; border-radius:12px; padding:14px; margin-bottom:12px;">
                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(185px, 1fr)); gap:10px; align-items:end;">
                            <div>
                                <label style="display:block;font-size:11.5px;font-weight:700;color:#18181b;margin-bottom:4px;">
                                    <i class="fa-solid fa-mobile-screen" style="color:#71717a;"></i> வாடிக்கையாளர் மொபைல் எண் <span style="color:#dc2626;">*</span>
                                </label>
                                <input type="text" maxlength="10" value="${esc(labState.mobileNumber)}" placeholder="10-இலக்க மொபைல் எண்" oninput="window.__expressLabSetMobile(this.value)" style="width:100%;height:36px;padding:0 10px;border:1px solid ${labState.mobileNumber.length === 10 ? '#18181b' : '#d4d4d8'};border-radius:8px;font-size:13px;font-weight:700;font-family:monospace;box-sizing:border-box;color:#111827;">
                            </div>
                            ${extraFieldsHtml}
                        </div>
                    </div>

                    ${personSectionHtml}
                    ${gasSectionHtml}
                    ${addressHtml}
                </div>
                </div>
            </div>
        `;

        const dz = document.getElementById('expressLabDropZone');
        if (dz) {
            dz.ondragover = (e) => {
                e.preventDefault();
                dz.style.background = '#f4f4f5';
                dz.style.borderColor = '#111827';
            };
            dz.ondragleave = () => {
                dz.style.background = '#ffffff';
                dz.style.borderColor = '#d4d4d8';
            };
            dz.ondrop = (e) => {
                e.preventDefault();
                dz.style.background = '#ffffff';
                dz.style.borderColor = '#d4d4d8';
                if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    window.__expressLabHandleFiles(e.dataTransfer.files);
                }
            };
        }
        syncSaveSubmitButtonsUi();
    }

    function showExpressBulkUploadGuideOnce() {
        try {
            if (localStorage.getItem('eseva_bulk_upload_guide_seen_v1') === '1') return;
        } catch (_) {
            return;
        }
        let overlay = document.getElementById('esevaBulkUploadGuideOverlay');
        if (overlay) overlay.remove();

        overlay = document.createElement('div');
        overlay.id = 'esevaBulkUploadGuideOverlay';
        overlay.style.cssText = 'position:fixed;inset:0;z-index:100096;background:rgba(15,23,42,0.58);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:16px;';
        overlay.innerHTML = `
            <div style="background:#ffffff;border-radius:16px;max-width:460px;width:100%;padding:22px 24px;box-shadow:0 24px 50px rgba(0,0,0,0.28);border:2px solid #10b981;font-family:inherit;">
                <div style="font-size:16px;font-weight:800;color:#065f46;margin-bottom:10px;display:flex;align-items:center;gap:8px;">
                    <span>⚡ நேரத்தை மிச்சப்படுத்துங்கள் — Crop / Merge செய்ய வேண்டாம்!</span>
                </div>
                <div style="font-size:12.5px;color:#334155;line-height:1.6;margin-bottom:16px;">
                    <div style="margin-bottom:6px;">❌ படங்களை Photoshop / Paint-ல் <b>Crop</b> செய்ய வேண்டாம்</div>
                    <div style="margin-bottom:6px;">❌ ஆதார் / ஸ்மார்ட் கார்டு முன் + பின் <b>Merge</b> செய்ய வேண்டாம்</div>
                    <div style="margin-bottom:10px;">❌ <b>KB Size</b> சுருக்கவோ PDF மாற்றவோ வேண்டாம்</div>
                    <div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;padding:10px 12px;color:#065f46;font-weight:700;">
                        ✅ WhatsApp-ல் வந்த படங்களை அப்படியே மொத்தமாகப் போடுங்கள் — AI அனைத்தையும் தானே சரியான அளவில் தயார் செய்துவிடும்!
                    </div>
                </div>
                <div style="display:flex;justify-content:flex-end;">
                    <button type="button" id="esevaBulkGuideAckBtn" style="height:38px;padding:0 20px;border-radius:9px;border:none;background:#059669;color:#ffffff;font-size:13px;font-weight:800;cursor:pointer;box-shadow:0 2px 8px rgba(5,150,105,0.3);">✅ புரிந்தது, தொடரவும்</button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        const dismiss = () => {
            try { localStorage.setItem('eseva_bulk_upload_guide_seen_v1', '1'); } catch (_) {}
            document.removeEventListener('keydown', onKey);
            overlay.remove();
            fetch('/api/desktop/window-action?action=focus').catch(() => {});
        };
        const onKey = (ev) => {
            if (ev.key === 'Escape') dismiss();
        };
        document.addEventListener('keydown', onKey);
        overlay.addEventListener('click', (ev) => {
            if (ev.target === overlay) dismiss();
        });
        const ackBtn = document.getElementById('esevaBulkGuideAckBtn');
        if (ackBtn) ackBtn.onclick = dismiss;
    }

    function showLowQualityImageWarningModal(lowQualityFiles) {
        const list = Array.isArray(lowQualityFiles) ? lowQualityFiles.filter(Boolean) : [];
        if (list.length === 0) return;

        let overlay = document.getElementById('esevaLowQualityWarningOverlay');
        if (overlay) overlay.remove();

        overlay = document.createElement('div');
        overlay.id = 'esevaLowQualityWarningOverlay';
        overlay.style.cssText = 'position:fixed;inset:0;z-index:100097;background:rgba(15,23,42,0.58);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:16px;';

        const itemsHtml = list.map((f) => {
            const url = esc(toWebUploadUrl(f.webUrl || ''));
            const isPdf = /\.pdf(\?|$)/i.test(String(f.webUrl || f.fileName || ''));
            const thumb = isPdf || !url
                ? `<div style="width:46px;height:46px;border-radius:8px;background:#fef3c7;color:#b45309;display:flex;align-items:center;justify-content:center;font-size:18px;flex-shrink:0;"><i class="fa-solid fa-file-pdf"></i></div>`
                : `<img src="${url}" alt="" style="width:46px;height:46px;border-radius:8px;object-fit:cover;border:1px solid #fde68a;flex-shrink:0;">`;
            return `
                <div style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:10px;background:#fffbeb;border:1px solid #fde68a;">
                    ${thumb}
                    <div style="min-width:0;flex:1;">
                        <div style="font-size:12px;font-weight:800;color:#78350f;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(f.fileName || 'ஆவணம்')}</div>
                        <div style="font-size:11.5px;color:#92400e;line-height:1.4;margin-top:2px;">${esc(f.reasonTamil || 'படம் தெளிவில்லாமல் உள்ளது.')}</div>
                    </div>
                </div>
            `;
        }).join('');

        overlay.innerHTML = `
            <div style="background:#ffffff;border-radius:16px;max-width:470px;width:100%;padding:22px;box-shadow:0 24px 50px rgba(0,0,0,0.28);border:2px solid #f59e0b;font-family:inherit;">
                <div style="font-size:15.5px;font-weight:800;color:#92400e;margin-bottom:8px;display:flex;align-items:center;gap:8px;">
                    <span>⚠️ இந்தப் படம் மிகவும் மங்கலாக உள்ளது</span>
                </div>
                <div style="font-size:12.5px;color:#475569;line-height:1.55;margin-bottom:12px;">
                    கீழே உள்ள படத்தில் விவரங்கள் தெளிவாகப் படிக்க முடியவில்லை. அரசு போர்ட்டலில் நிராகரிக்கப்பட வாய்ப்புள்ளது — முடிந்தால் தெளிவான படத்தைப் பதிவேற்றவும்.
                </div>
                <div style="display:flex;flex-direction:column;gap:8px;max-height:220px;overflow-y:auto;margin-bottom:16px;">
                    ${itemsHtml}
                </div>
                <div style="display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;">
                    <button type="button" id="esevaLowQualContinueBtn" style="height:36px;padding:0 14px;border-radius:8px;border:1px solid #cbd5e1;background:#f8fafc;color:#475569;font-size:12px;font-weight:700;cursor:pointer;">பரவாயில்லை, இப்படியே தொடரவும்</button>
                    <button type="button" id="esevaLowQualReuploadBtn" style="height:36px;padding:0 16px;border-radius:8px;border:none;background:#d97706;color:#ffffff;font-size:12px;font-weight:800;cursor:pointer;box-shadow:0 2px 6px rgba(217,119,6,0.3);">📸 தெளிவான படம் பதிவேற்று</button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        const close = () => {
            document.removeEventListener('keydown', onKey);
            overlay.remove();
            fetch('/api/desktop/window-action?action=focus').catch(() => {});
        };
        const onKey = (ev) => {
            if (ev.key === 'Escape') close();
        };
        document.addEventListener('keydown', onKey);
        overlay.addEventListener('click', (ev) => {
            if (ev.target === overlay) close();
        });
        const contBtn = document.getElementById('esevaLowQualContinueBtn');
        if (contBtn) contBtn.onclick = close;
        const reupBtn = document.getElementById('esevaLowQualReuploadBtn');
        if (reupBtn) {
            reupBtn.onclick = () => {
                close();
                const inp = document.getElementById('expressLabFileInput');
                if (inp) inp.click();
            };
        }
    }

    window.selectExpressService = function (serviceId) {
        selectedSchema = supportedServices.find(s => s.id === serviceId) || supportedServices[0] || null;
        labState = createEmptyLabState(selectedSchema);
        renderActiveServiceView();
        if (Array.isArray(window.__pendingQrServiceFiles) && window.__pendingQrServiceFiles.length > 0) {
            const queued = window.__pendingQrServiceFiles.slice();
            window.__pendingQrServiceFiles = [];
            if (typeof window.hideQrServiceReadyBanner === 'function') window.hideQrServiceReadyBanner();
            setTimeout(() => { window.__expressLabHandleFiles(queued); }, 250);
            return;
        }
        setTimeout(() => showExpressBulkUploadGuideOnce(), 250);
    };

    window.backToExpressServicePicker = function () {
        selectedSchema = null;
        labState = createEmptyLabState();
        renderServicePickerView();
    };

    window.__expressLabHandleFiles = async function (fileList) {
        const files = Array.from(fileList || []);
        if (files.length === 0 || !selectedSchema) return;
        const uid = getOperatorUid();
        const prog = document.getElementById('expressLabUploadProgress');
        if (prog) prog.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> ${files.length} ஆவணங்கள் AI-ஆல் ஒரே நேரத்தில் படிக்கப்படுகின்றன...`;

        try {
            const fd = new FormData();
            fd.append('serviceId', selectedSchema.id);
            if (Array.isArray(labState.members) && labState.members.length > 0) {
                fd.append('existingMembers', JSON.stringify(labState.members.map(m => ({
                    aadhaarNumber: m.aadhaarNumber || '',
                    docPath: m.docPath || '',
                    nameEng: m.nameEng || '',
                    nameTam: m.nameTam || '',
                    dob: m.dob || '',
                    gender: m.gender || ''
                }))));
            }
            files.forEach(f => fd.append('files', f));
            const res = await fetch('/api/express/analyze-bulk', {
                method: 'POST',
                headers: { 'x-operator-uid': uid },
                body: fd
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                if (prog) prog.textContent = `⚠️ பிழை: ${data.error || 'ஆவணப் பகுப்பாய்வு தோல்வி'}`;
                return;
            }

            if (data.checklist) {
                for (const [k, v] of Object.entries(data.checklist)) {
                    if (v && v.done) labState.checklist[k] = v;
                }
            }
            if (data.gasDetails && data.gasDetails.hasGas) {
                labState.gasDetails = data.gasDetails;
            } else if (data.checklist?.residenceProof?.done && data.checklist.residenceProof.type && data.checklist.residenceProof.type !== 'GAS_BOOK' && !labState.gasDetails?.hasGas) {
                labState.gasDetails = { hasGas: false };
            }
            if (data.extraValues) {
                for (const [k, v] of Object.entries(data.extraValues)) {
                    if (v && !labState.extraValues[k]) labState.extraValues[k] = v;
                }
            }
            if (data.headPhotoGender) labState.headPhotoGender = data.headPhotoGender;
            if (Array.isArray(data.members) && data.members.length > 0) {
                const prevCount = labState.members.length;
                for (const m of data.members) {
                    const existIdx = m.aadhaarNumber ? labState.members.findIndex(x => x.aadhaarNumber === m.aadhaarNumber) : -1;
                    if (existIdx >= 0) {
                        // Update existing member with newly merged upright Front+Back docPath & Back-side Father/Husband details!
                        labState.members[existIdx] = {
                            ...labState.members[existIdx],
                            ...Object.fromEntries(Object.entries(m).filter(([, v]) => Boolean(v))),
                            isMergedDualSided: Boolean(m.isMergedDualSided || labState.members[existIdx].isMergedDualSided),
                            aadhaarBackPath: ''
                        };
                    } else {
                        labState.members.push(m);
                    }
                }
                if (prevCount === 0 && typeof data.suggestedHeadIdx === 'number') {
                    labState.headIndex = data.suggestedHeadIdx;
                }
                if (labState.checklist.aadhaarMembers) {
                    labState.checklist.aadhaarMembers.done = labState.members.length > 0;
                    labState.checklist.aadhaarMembers.count = labState.members.length;
                    const headM = labState.members[labState.headIndex] || labState.members[0];
                    if (headM?.docPath) labState.checklist.aadhaarMembers.webUrl = headM.docPath;
                }
            }
            if (labState.headPhotoGender && labState.members.length > 1 && !labState._headManuallyChosen) {
                const yrOf = (dob) => { const mm = String(dob || '').match(/\b(19\d{2}|20\d{2})\b/); return mm ? parseInt(mm[1], 10) : 2000; };
                const curYr = new Date().getFullYear();
                const matches = labState.members
                    .map((m, i) => ({ m, i, yr: yrOf(m.dob) }))
                    .filter(x => x.m.gender === labState.headPhotoGender);
                const adultMatches = matches.filter(x => (curYr - x.yr) >= 18);
                const pool = adultMatches.length > 0 ? adultMatches : matches;
                if (pool.length > 0) {
                    pool.sort((a, b) => a.yr - b.yr);
                    labState.headIndex = pool[0].i;
                    realignFamilyAroundHead();
                }
            }
            if (data.address) {
                for (const [k, v] of Object.entries(data.address)) {
                    if (v && !labState.address[k]) labState.address[k] = v;
                }
            }
            labState.unrecognizedFiles = data.unrecognizedFiles || [];
            labState._validationErrors = [];
            labState._validationAttempted = false;
            labState._isSaved = false;
            captureExpressAiSnapshot();
            renderActiveServiceView();
            if (Array.isArray(data.lowQualityFiles) && data.lowQualityFiles.length > 0) {
                setTimeout(() => showLowQualityImageWarningModal(data.lowQualityFiles), 150);
            }
            const footer = document.getElementById('expressHomeFooterStatus');
            if (footer) footer.textContent = `✅ ${files.length} ஆவணங்கள் படிக்கப்பட்டன — சரிபார்த்து நேரடியாக சமர்ப்பிக்கலாம்!`;
        } catch (err) {
            if (prog) prog.textContent = `⚠️ பிழை: ${err.message}`;
        }
    };

    function realignFamilyAroundHead() {
        const head = labState.members[labState.headIndex];
        if (!head) return;
        const yrOf = (dob) => { const mm = String(dob || '').match(/\b(19\d{2}|20\d{2})\b/); return mm ? parseInt(mm[1], 10) : 1995; };
        const headYr = yrOf(head.dob);
        let maleSpouse = null;

        labState.members.forEach((m, i) => {
            if (i === labState.headIndex) {
                m.isHead = true;
                m.relationshipTam = 'குடும்பத் தலைவர்';
                m.relationshipEng = 'Head';
                return;
            }
            m.isHead = false;
            const myr = yrOf(m.dob);
            if (myr - headYr >= 15) {
                m.relationshipTam = m.gender === 'Female' ? 'மகள்' : 'மகன்';
                m.relationshipEng = m.gender === 'Female' ? 'Daughter' : 'Son';
            } else if (headYr - myr >= 15) {
                m.relationshipTam = m.gender === 'Female' ? 'தாய்' : 'தந்தை';
                m.relationshipEng = m.gender === 'Female' ? 'Mother' : 'Father';
            } else if (m.gender !== head.gender && Math.abs(myr - headYr) <= 14) {
                m.relationshipTam = m.gender === 'Female' ? 'மனைவி' : 'கணவர்';
                m.relationshipEng = m.gender === 'Female' ? 'Wife' : 'Husband';
                if (m.gender === 'Male') maleSpouse = m;
            }
        });

        if (head.gender === 'Female' && maleSpouse) {
            if (!head._aadhaarFatherNameEng && head.fatherOrHusbandNameEng) head._aadhaarFatherNameEng = head.fatherOrHusbandNameEng;
            if (!head._aadhaarFatherNameTam && head.fatherOrHusbandNameTam) head._aadhaarFatherNameTam = head.fatherOrHusbandNameTam;
            head.headRelationship = 'Husband';
            if (maleSpouse.nameEng) head.fatherOrHusbandNameEng = maleSpouse.nameEng;
            if (maleSpouse.nameTam) head.fatherOrHusbandNameTam = maleSpouse.nameTam;
        }
    }

    function captureExpressAiSnapshot() {
        try {
            const headM = labState.members[labState.headIndex] || labState.members[0] || {};
            labState._aiSnapshot = {
                headIndex: labState.headIndex,
                headRelationship: headM.headRelationship || 'Father',
                fatherOrHusbandNameTam: headM.fatherOrHusbandNameTam || '',
                fatherOrHusbandNameEng: headM.fatherOrHusbandNameEng || '',
                gasConsumerNumber: labState.gasDetails?.consumerNumber || '',
                gasConsumerName: labState.gasDetails?.consumerName || '',
                gasAgencyName: labState.gasDetails?.agencyName || '',
                members: (labState.members || []).map(m => ({
                    nameTam: m.nameTam || '',
                    nameEng: m.nameEng || '',
                    dob: m.dob || '',
                    gender: m.gender || '',
                    aadhaarNumber: m.aadhaarNumber || '',
                    relationshipTam: m.relationshipTam || ''
                })),
                address: { ...(labState.address || {}) }
            };
        } catch (_) {}
    }

    function computeExpressOperatorEdits() {
        const snap = labState._aiSnapshot;
        if (!snap) return [];
        const diffs = [];
        const pushDiff = (field, label, beforeVal, afterVal) => {
            const b = String(beforeVal || '').trim();
            const a = String(afterVal || '').trim();
            if (b !== a) diffs.push({ field, label, before: b, after: a });
        };
        const headM = labState.members[labState.headIndex] || labState.members[0] || {};
        pushDiff('headRelationship', 'தலைவர் உறவு (தந்தை/கணவர்)', snap.headRelationship, headM.headRelationship || 'Father');
        pushDiff('fatherOrHusbandNameTam', 'தந்தை/கணவர் பெயர் (தமிழ்)', snap.fatherOrHusbandNameTam, headM.fatherOrHusbandNameTam || '');
        pushDiff('fatherOrHusbandNameEng', 'Father/Husband Name (Eng)', snap.fatherOrHusbandNameEng, headM.fatherOrHusbandNameEng || '');
        if (labState.gasDetails?.hasGas) {
            pushDiff('gasDetails.consumerNumber', 'கேஸ் நுகர்வோர் எண்', snap.gasConsumerNumber, labState.gasDetails.consumerNumber || '');
            pushDiff('gasDetails.consumerName', 'கேஸ் நுகர்வோர் பெயர்', snap.gasConsumerName, labState.gasDetails.consumerName || '');
            pushDiff('gasDetails.agencyName', 'கேஸ் ஏஜென்சி பெயர்', snap.gasAgencyName, labState.gasDetails.agencyName || '');
        }
        (labState.members || []).forEach((m, i) => {
            const prev = snap.members?.[i];
            if (!prev) return;
            pushDiff(`members[${i}].nameTam`, `உறுப்பினர் ${i + 1} பெயர் (தமிழ்)`, prev.nameTam, m.nameTam || '');
            pushDiff(`members[${i}].nameEng`, `உறுப்பினர் ${i + 1} Name (Eng)`, prev.nameEng, m.nameEng || '');
            pushDiff(`members[${i}].aadhaarNumber`, `உறுப்பினர் ${i + 1} ஆதார் எண்`, prev.aadhaarNumber, m.aadhaarNumber || '');
            pushDiff(`members[${i}].relationshipTam`, `உறுப்பினர் ${i + 1} உறவு`, prev.relationshipTam, m.relationshipTam || '');
        });
        const addrLabels = { doorNo: 'கதவு எண்', streetTam: 'தெரு (தமிழ்)', streetEng: 'Street (Eng)', village: 'கிராமம்', taluk: 'வட்டம்', district: 'மாவட்டம்', pincode: 'பின்கோடு' };
        for (const [k, lbl] of Object.entries(addrLabels)) {
            pushDiff(`address.${k}`, lbl, snap.address?.[k] || '', labState.address?.[k] || '');
        }
        return diffs;
    }

    let _pendingSingleSlotKey = '';
    window.__expressLabUploadForSlot = function (slotKey, allowMulti) {
        _pendingSingleSlotKey = String(slotKey || '');
        let inp = document.getElementById('expressLabSlotFileInput');
        if (!inp) {
            inp = document.createElement('input');
            inp.type = 'file';
            inp.id = 'expressLabSlotFileInput';
            inp.accept = 'image/*,.pdf';
            inp.style.display = 'none';
            inp.onchange = async () => {
                if (inp.files && inp.files.length > 0) {
                    const targetKey = _pendingSingleSlotKey;
                    // If replacing a non-multiple single slot (e.g. residenceProof), clear stale Gas when switching proof!
                    if (targetKey === 'residenceProof') {
                        labState.gasDetails = { hasGas: false };
                    }
                    await window.__expressLabHandleFiles(inp.files);
                }
                inp.value = '';
            };
            document.body.appendChild(inp);
        }
        inp.multiple = Boolean(allowMulti);
        inp.value = '';
        inp.click();
    };

    window.__expressLabDeleteSlot = function (slotKey) {
        if (!selectedSchema || !slotKey) return;
        labState.checklist[slotKey] = { done: false, count: 0, fileName: '', webUrl: '', type: '', typeTam: '', files: [] };
        if (slotKey === 'headPhoto') {
            labState.headPhotoGender = '';
        } else if (slotKey === 'residenceProof') {
            labState.gasDetails = { hasGas: false };
        } else if (slotKey === 'aadhaarMembers') {
            labState.members = [];
            labState.headIndex = 0;
        } else if (slotKey === 'applicantAadhaar') {
            labState.members = [];
            labState.headIndex = 0;
        }
        labState._isSaved = false;
        renderActiveServiceView();
        showExpressFloatingPopup('🗑️ <span>ஆவணம் நீக்கப்பட்டது — புதிய ஆவணத்தை இங்கேயே பதிவேற்றலாம்.</span>', 'info');
    };

    window.__expressLabSetHead = function (idx) {
        labState._headManuallyChosen = true;
        labState.headIndex = idx;
        labState._isSaved = false;
        realignFamilyAroundHead();
        if (labState.checklist.aadhaarMembers && labState.members[idx]?.docPath) {
            labState.checklist.aadhaarMembers.webUrl = labState.members[idx].docPath;
        }
        renderActiveServiceView();
    };
    window.__expressLabRemoveMember = function (idx) {
        labState.members.splice(idx, 1);
        labState._isSaved = false;
        if (labState.headIndex >= labState.members.length) labState.headIndex = 0;
        if (labState.checklist.aadhaarMembers) {
            labState.checklist.aadhaarMembers.done = labState.members.length > 0;
            labState.checklist.aadhaarMembers.count = labState.members.length;
        }
        renderActiveServiceView();
    };
    window.__expressLabUpdateMember = function (idx, key, val) {
        const target = labState.members[idx];
        if (!target) return;
        target[key] = val;
        if (key === 'relationshipTam') {
            const match = REL_OPTIONS.find(o => o.tam === val);
            target.relationshipEng = match ? match.eng : val;
        }
        if (key === 'gender') target.genderTam = val === 'Female' ? 'பெண்' : 'ஆண்';
        if (key === 'headRelationship' && idx === labState.headIndex) {
            if (val === 'Husband') {
                // Backup original Aadhaar Father name before auto-filling Husband's name!
                if (!target._aadhaarFatherNameEng && target.fatherOrHusbandNameEng) target._aadhaarFatherNameEng = target.fatherOrHusbandNameEng;
                if (!target._aadhaarFatherNameTam && target.fatherOrHusbandNameTam) target._aadhaarFatherNameTam = target.fatherOrHusbandNameTam;
                const maleSpouse = labState.members.find((m, i) =>
                    i !== idx && m && m.gender === 'Male' &&
                    (m.relationshipEng === 'Husband' || m.relationshipTam === 'கணவர்')
                ) || labState.members.find((m, i) => i !== idx && m && m.gender === 'Male');
                if (maleSpouse) {
                    if (maleSpouse.nameEng) target.fatherOrHusbandNameEng = maleSpouse.nameEng;
                    if (maleSpouse.nameTam) target.fatherOrHusbandNameTam = maleSpouse.nameTam;
                    delete target._fatherEngNeedsAutoSync;
                    delete target._fatherTamNeedsAutoSync;
                }
                markExpressUnsaved();
                renderActiveServiceView();
                return;
            } else if (val === 'Father') {
                if (target._aadhaarFatherNameEng || target._aadhaarFatherNameTam) {
                    target.fatherOrHusbandNameEng = target._aadhaarFatherNameEng || '';
                    target.fatherOrHusbandNameTam = target._aadhaarFatherNameTam || '';
                    delete target._fatherEngNeedsAutoSync;
                    delete target._fatherTamNeedsAutoSync;
                }
                markExpressUnsaved();
                renderActiveServiceView();
                return;
            }
        }
        // Track single-language edit of Father/Husband Name so stale opposite-language Father Name never leaks!
        if (key === 'fatherOrHusbandNameTam' && idx === labState.headIndex) {
            target._fatherTamEdited = true;
            if (!target._fatherEngEdited) target._fatherEngNeedsAutoSync = true;
        } else if (key === 'fatherOrHusbandNameEng' && idx === labState.headIndex) {
            target._fatherEngEdited = true;
            target._fatherEngNeedsAutoSync = false;
            if (!target._fatherTamEdited) target._fatherTamNeedsAutoSync = true;
        }
        if (key === 'aadhaarNumber') {
            const isBirthCert = target.docType === 'BIRTH_CERTIFICATE' || target.hasAadhaar === false;
            const chk = getExpressAadhaarState(val, isBirthCert);
            const inpEl = document.getElementById(`expressAadhaarInput_${idx}`);
            const warnEl = document.getElementById(`expressAadhaarWarn_${idx}`);
            if (inpEl) {
                inpEl.style.borderColor = chk.status === 'invalid' ? '#dc2626' : (chk.status === 'valid' ? '#10b981' : (isBirthCert ? '#bfdbfe' : '#cbd5e1'));
                inpEl.style.backgroundColor = chk.status === 'invalid' ? '#fef2f2' : (isBirthCert ? '#f8fafc' : '#ffffff');
                inpEl.style.color = chk.status === 'invalid' ? '#991b1b' : '#0f172a';
                inpEl.style.fontWeight = chk.status === 'invalid' ? '800' : '600';
            }
            if (warnEl) {
                warnEl.style.display = chk.status === 'invalid' ? 'flex' : 'none';
                warnEl.textContent = chk.warnText || '';
            }
        }
        markExpressUnsaved();
    };
    window.__expressLabUpdateAddr = function (key, val) { labState.address[key] = val; markExpressUnsaved(); };
    window.__expressLabUpdateExtra = function (key, val) { labState.extraValues[key] = val; markExpressUnsaved(); };
    window.__expressLabUpdateGas = function (key, val) {
        if (!labState.gasDetails) labState.gasDetails = { hasGas: true };
        labState.gasDetails[key] = val;
        if (key === 'oilCompany') {
            labState.gasDetails.oilCompanyDisplay = val === 'HPC' ? 'HP Gas (HPC)' : (val === 'BPC' ? 'Bharat Gas (BPCL)' : 'Indane Gas (IOCL)');
        }
        markExpressUnsaved();
    };
    window.__expressLabClearGas = function () {
        labState.gasDetails = { hasGas: false };
        labState._isSaved = false;
        renderActiveServiceView();
    };
    window.__expressLabSetMobile = function (val) {
        labState.mobileNumber = String(val || '').replace(/\D/g, '').slice(0, 10);
        markExpressUnsaved();
    };

    window.resetExpressLabState = function () {
        labState = createEmptyLabState(selectedSchema);
        renderActiveServiceView();
        const footer = document.getElementById('expressHomeFooterStatus');
        if (footer) footer.textContent = '';
    };

    // Hydrate ANY saved draft from Operator Desk "▶ Continue" directly into Express Home!
    window.loadDraftIntoExpressHome = async function (citizenProfile, draftId) {
        const cp = citizenProfile || {};
        await ensureExpressSchemasLoaded();

        const targetSub = String(cp.pluginId || cp.subService || cp.targetService || 'NEW_CARD').trim().toUpperCase();
        const matched = supportedServices.find(s =>
            s.id.toUpperCase() === targetSub ||
            s.subService.toUpperCase() === targetSub
        ) || supportedServices.find(s => s.id === 'TNPDS_NEW_CARD') || supportedServices[0];

        selectedSchema = matched;
        labState = createEmptyLabState(selectedSchema);
        labState.existingDraftId = String(draftId || cp.draftId || '').trim();
        labState.mobileNumber = String(cp.mobileNumber || '').replace(/\D/g, '').slice(-10);

        const docs = cp.documents || {};
        const snap = cp.expressChecklistSnapshot || {};
        for (const slot of (selectedSchema.checklist || [])) {
            if (snap[slot.key] && snap[slot.key].done) {
                labState.checklist[slot.key] = { ...snap[slot.key] };
            }
        }
        // Also hydrate checklist slots from legacy chat drafts' standard document fields!
        const photoUrl = toWebUploadUrl(cp.headPhotoPath || cp.profilePhoto || docs.headPhoto || docs.profilePhoto || '');
        if (labState.checklist.headPhoto && photoUrl) {
            labState.checklist.headPhoto = { done: true, count: 1, fileName: 'புகைப்படம்', webUrl: photoUrl, typeTam: 'பாஸ்போர்ட் போட்டோ', files: [{ webUrl: photoUrl }] };
        }
        if (labState.checklist.applicantAadhaar && (docs.headAadhaar || cp.headAadhaarDocPath)) {
            const u = toWebUploadUrl(docs.headAadhaar || cp.headAadhaarDocPath);
            labState.checklist.applicantAadhaar = { done: true, count: 1, fileName: 'ஆதார் அட்டை', webUrl: u, typeTam: 'ஆதார் அட்டை', files: [{ webUrl: u }] };
        }
        if (labState.checklist.smartCard && docs.smartCard) {
            const u = toWebUploadUrl(docs.smartCard);
            labState.checklist.smartCard = { done: true, count: 1, fileName: 'ஸ்மார்ட் கார்டு', webUrl: u, typeTam: 'ஸ்மார்ட் ரேஷன் கார்டு', files: [{ webUrl: u }] };
        }
        if (labState.checklist.residenceProof && (cp.residenceProof?.docPath || docs.residenceProof || cp.gasDetails?.gasBookPath)) {
            const u = toWebUploadUrl(cp.residenceProof?.docPath || docs.residenceProof || cp.gasDetails?.gasBookPath);
            labState.checklist.residenceProof = {
                done: true, count: 1, fileName: 'குடியிருப்புச் சான்று', webUrl: u,
                type: cp.residenceProof?.type || (cp.gasDetails?.hasGas ? 'GAS_BOOK' : 'RENTAL_AGREEMENT'),
                typeTam: cp.residenceProof?.typeTam || (cp.gasDetails?.hasGas ? 'எரிவாயு நுகர்வோர் அட்டை (Gas Book)' : 'குடியிருப்புச் சான்று'),
                files: [{ webUrl: u }]
            };
        }
        if (labState.checklist.communityProof && docs.communityProof) {
            labState.checklist.communityProof = { done: true, count: 1, fileName: 'சாதி ஆவணம்', webUrl: docs.communityProof, typeTam: 'சாதி ஆவணம்', files: [{ webUrl: docs.communityProof }] };
        }
        if (labState.checklist.incomeProof && docs.incomeProof) {
            labState.checklist.incomeProof = { done: true, count: 1, fileName: 'வருமான ஆவணம்', webUrl: docs.incomeProof, typeTam: 'வருமான ஆவணம்', files: [{ webUrl: docs.incomeProof }] };
        }
        if (labState.checklist.deathCertificate && docs.deathCertificate) {
            labState.checklist.deathCertificate = { done: true, count: 1, fileName: 'இறப்புச் சான்றிதழ்', webUrl: docs.deathCertificate, typeTam: 'இறப்புச் சான்றிதழ்', files: [{ webUrl: docs.deathCertificate }] };
        }
        if (labState.checklist.memberProof && (docs.memberProof || cp.subServiceData?.memberProofPath)) {
            const u = docs.memberProof || cp.subServiceData?.memberProofPath;
            labState.checklist.memberProof = { done: true, count: 1, fileName: 'உறுப்பினர் ஆவணம்', webUrl: u, typeTam: 'ஆதார் / பிறப்புச் சான்று', files: [{ webUrl: u }] };
        }

        // Hydrate Members / Applicant
        if (Array.isArray(cp.members) && cp.members.length > 0) {
            labState.members = cp.members.map((m, idx) => ({
                docType: m.docType || (m.hasAadhaar === false ? 'BIRTH_CERTIFICATE' : 'AADHAAR_CARD'),
                hasAadhaar: m.hasAadhaar !== false && m.docType !== 'BIRTH_CERTIFICATE',
                nameEng: m.nameEng || m.name || (idx === 0 ? cp.fullNameEng || '' : ''),
                nameTam: m.nameTam || (idx === 0 ? cp.fullNameTam || '' : ''),
                headRelationship: m.headRelationship || (idx === 0 ? (cp.headRelationship || 'Father') : 'Father'),
                fatherOrHusbandNameEng: m.fatherOrHusbandNameEng || (idx === 0 ? (cp.fatherNameEng || cp.fatherOrHusbandNameEng || '') : ''),
                fatherOrHusbandNameTam: m.fatherOrHusbandNameTam || (idx === 0 ? (cp.fatherNameTam || cp.fatherOrHusbandNameTam || '') : ''),
                dob: m.dob || (idx === 0 ? (cp.headDob || cp.dob || '') : ''),
                gender: m.gender || (idx === 0 ? (cp.headGender || 'Male') : 'Male'),
                genderTam: (m.gender || 'Male') === 'Female' ? 'பெண்' : 'ஆண்',
                aadhaarNumber: String(m.aadhaarNumber || (idx === 0 ? cp.headAadhaar || '' : '')).replace(/\D/g, '').slice(0, 12),
                docPath: m.docPath || (idx === 0 ? (docs.headAadhaar || '') : ''),
                aadhaarBackPath: m.aadhaarBackPath || '',
                isHead: idx === 0,
                relationshipTam: idx === 0 ? 'குடும்பத் தலைவர்' : (m.relationshipTam || m.relationship || 'மற்றவை'),
                relationshipEng: idx === 0 ? 'Head' : (m.relationshipEng || m.relationship || 'Others')
            }));
            labState.headIndex = 0;
            if (labState.checklist.aadhaarMembers) {
                labState.checklist.aadhaarMembers.done = true;
                labState.checklist.aadhaarMembers.count = labState.members.length;
                labState.checklist.aadhaarMembers.webUrl = labState.members[0]?.docPath || '';
            }
        } else if (cp.fullNameTam || cp.fullNameEng || cp.headAadhaar) {
            labState.members = [{
                docType: 'AADHAAR_CARD',
                hasAadhaar: true,
                nameEng: cp.fullNameEng || '',
                nameTam: cp.fullNameTam || '',
                headRelationship: cp.headRelationship || 'Father',
                fatherOrHusbandNameEng: cp.fatherNameEng || cp.fatherOrHusbandNameEng || '',
                fatherOrHusbandNameTam: cp.fatherNameTam || cp.fatherOrHusbandNameTam || '',
                dob: cp.headDob || cp.dob || '',
                gender: cp.headGender || 'Male',
                genderTam: cp.headGender === 'Female' ? 'பெண்' : 'ஆண்',
                aadhaarNumber: String(cp.headAadhaar || '').replace(/\D/g, '').slice(0, 12),
                docPath: docs.headAadhaar || '',
                aadhaarBackPath: '',
                isHead: true,
                relationshipTam: 'குடும்பத் தலைவர்',
                relationshipEng: 'Head'
            }];
            labState.headIndex = 0;
            if (labState.checklist.aadhaarMembers) {
                labState.checklist.aadhaarMembers.done = true;
                labState.checklist.aadhaarMembers.count = 1;
                labState.checklist.aadhaarMembers.webUrl = docs.headAadhaar || '';
            }
        }

        // Hydrate Address
        labState.address = {
            doorNo: cp.doorNo || cp.subServiceData?.doorNo || '',
            streetTam: cp.streetTam || cp.subServiceData?.streetTam || '',
            streetEng: cp.streetEng || cp.subServiceData?.streetEng || '',
            areaTam: cp.areaTam || cp.subServiceData?.areaTam || '',
            areaEng: cp.areaEng || cp.subServiceData?.areaEng || '',
            village: cp.village || cp.subServiceData?.village || '',
            villageTam: cp.villageTam || '',
            taluk: cp.taluk || cp.subServiceData?.taluk || '',
            talukTam: cp.talukTam || '',
            district: cp.district || cp.subServiceData?.district || '',
            districtTam: cp.districtTam || '',
            pincode: cp.pincode || cp.subServiceData?.pincode || ''
        };

        // Hydrate Gas Details (normalize Windows disk paths to safe web URLs!)
        const rawResUrl = toWebUploadUrl(cp.residenceProof?.docPath || docs.residenceProof || '');
        labState.gasDetails = (cp.gasDetails && cp.gasDetails.hasGas === true)
            ? { ...cp.gasDetails, gasBookPath: toWebUploadUrl(cp.gasDetails.gasBookPath || rawResUrl) }
            : { hasGas: false };
        labState._isSaved = true;

        // Hydrate Extra Fields
        labState.extraValues = {
            smartCardNumber: cp.smartCardNumber || cp.rationCardNo || '',
            canNumber: cp.canNumber || '',
            annualIncome: cp.annualIncome || '',
            profession: cp.profession || '',
            community: cp.community || '',
            caste: cp.caste || '',
            religion: cp.religion || '',
            motherNameTam: cp.motherNameTam || '',
            residenceYears: cp.residenceYears || '',
            currentCourse: cp.currentCourse || '',
            marriageDate: cp.marriageDate || '',
            memberRelationTam: cp.subServiceData?.memberRelation || '',
            memberNameTam: cp.subServiceData?.memberNameTam || '',
            removeReason: cp.subServiceData?.removeReason || '',
            newHeadNameTam: cp.subServiceData?.newHeadNameTam || '',
            changeHeadReason: cp.subServiceData?.changeHeadReason || '',
            newMobileNumber: cp.subServiceData?.newMobileNumber || ''
        };

        await window.toggleExpressVsClassicChat('express');
        const footer = document.getElementById('expressHomeFooterStatus');
        if (footer) footer.textContent = '🔄 சேமித்த வரைவு ஏற்றப்பட்டது — விடுபட்ட ஆவணங்களைச் சேர்த்து தொடரலாம்!';
    };

    window.saveExpressLabToDraftAndOpenEdit = async function (allowPartial = false) {
        if (!selectedSchema) return;
        const footer = document.getElementById('expressHomeFooterStatus');
        const btn = document.getElementById('btnExpressHomeCreateDraft');
        const btnPartial = document.getElementById('btnExpressHomeSavePartial');

        if (!allowPartial) {
            const missing = [];
            for (const slot of (selectedSchema.checklist || [])) {
                if (slot.required && !labState.checklist[slot.key]?.done) {
                    missing.push(`"${slot.labelTam}" (${slot.hintTam}) இன்னும் பதிவேற்றப்படவில்லை!`);
                }
            }
            if (labState.mobileNumber.length !== 10 || !['6', '7', '8', '9'].includes(labState.mobileNumber[0])) {
                missing.push('வாடிக்கையாளரின் சரியான 10-இலக்க மொபைல் எண்ணை உள்ளிடவும்.');
            }
            for (const f of (selectedSchema.extraFields || [])) {
                if (f.required && !String(labState.extraValues[f.key] || '').trim()) {
                    missing.push(`"${f.labelTam}" விவரத்தை உள்ளிடவும்.`);
                }
            }
            if (selectedSchema.showFamilyTable && labState.members.length > 0) {
                const headM = labState.members[labState.headIndex] || labState.members[0];
                if (!String(headM?.fatherOrHusbandNameTam || '').trim() && !String(headM?.fatherOrHusbandNameEng || '').trim()) {
                    missing.push('குடும்பத் தலைவரின் தந்தை / கணவர் பெயரை உள்ளிடவும்.');
                }
            }
            if (Array.isArray(labState.members) && labState.members.length > 0) {
                labState.members.forEach((m, i) => {
                    const isBirthCert = m?.docType === 'BIRTH_CERTIFICATE' || m?.hasAadhaar === false;
                    if (isBirthCert) return;
                    const chk = getExpressAadhaarState(m?.aadhaarNumber, false);
                    if (chk.status === 'invalid') {
                        const mLabel = m?.nameTam || m?.nameEng || `உறுப்பினர் ${i + 1}`;
                        missing.push(`"${mLabel}" ஆதார் எண் (${m.aadhaarNumber}) தவறானது — ஆதார் அட்டையைப் பார்த்து 12 இலக்கங்களையும் சரியாகத் திருத்தவும்!`);
                    }
                });
            }
            if (missing.length > 0) {
                labState._validationAttempted = true;
                labState._validationErrors = missing;
                renderActiveServiceView();
                const scrollEl = document.getElementById('expressHomeScrollBody');
                if (scrollEl) scrollEl.scrollTop = 0;
                if (footer) footer.innerHTML = `<span style="color:#dc2626;">⚠️ ${missing.length} கட்டாய விவரம்/ஆவணம் விடுபட்டுள்ளது — மேலே சரிபார்க்கவும்!</span>`;
                return;
            }
        } else {
            const hasAnyContent = Boolean(
                labState.mobileNumber ||
                labState.members.length > 0 ||
                Object.values(labState.checklist || {}).some(c => c && c.done)
            );
            if (!hasAnyContent) {
                if (footer) footer.innerHTML = '<span style="color:#dc2626;">⚠️ சேமிக்கக் குறைந்தது மொபைல் எண் அல்லது ஒரு ஆவணத்தையாவது உள்ளிடவும்!</span>';
                return;
            }
        }

        labState._validationAttempted = false;
        labState._validationErrors = [];

        if (btn) btn.disabled = true;
        if (btnPartial) btnPartial.disabled = true;
        if (footer) footer.textContent = '⏳ வரைவு சேமிக்கப்படுகிறது...';
        try {
            const uid = getOperatorUid();
            const res = await fetch('/api/express/create-draft', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-operator-uid': uid },
                body: JSON.stringify({
                    existingDraftId: labState.existingDraftId || '',
                    allowPartial: Boolean(allowPartial),
                    serviceId: selectedSchema.id,
                    subService: selectedSchema.subService,
                    mobileNumber: labState.mobileNumber,
                    headIndex: labState.headIndex,
                    headPhotoUrl: labState.checklist.headPhoto?.webUrl || '',
                    checklist: labState.checklist,
                    members: labState.members,
                    address: labState.address,
                    extraValues: labState.extraValues,
                    residenceProof: labState.checklist.residenceProof?.done ? labState.checklist.residenceProof : null,
                    gasDetails: labState.gasDetails,
                    operatorEdits: computeExpressOperatorEdits(),
                    operatorName: (localStorage.getItem('eseva_operator_name') || localStorage.getItem('eseva_operator_email') || '').trim(),
                    operatorMobile: (localStorage.getItem('eseva_operator_mobile') || '').trim()
                })
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                if (footer) footer.innerHTML = `<span style="color:#dc2626;">⚠️ ${esc(data.error || 'சேமிப்பதில் பிழை')}</span>`;
                return;
            }

            labState.existingDraftId = data.draftId || labState.existingDraftId;
            labState._isSaved = true;
            syncSaveSubmitButtonsUi();
            localStorage.setItem('eseva_active_customer_mobile', data.mobileNumber);
            if (data.draftId) localStorage.setItem('eseva_active_draft_id', data.draftId);
            window.currentCitizenData = data.citizenProfile;
            window.lastSubService = data.subService || selectedSchema.subService;
            window.lastSubServiceData = data.citizenProfile?.subServiceData || null;
            try { if (typeof currentCitizenData !== 'undefined') currentCitizenData = data.citizenProfile; } catch (_) {}

            if (allowPartial) {
                if (footer) footer.innerHTML = '<span style="color:#059669;">✅ வரைவு சேமிக்கப்பட்டது</span>';
                showExpressFloatingPopup('✅ <span>வரைவு சேமிக்கப்பட்டது — இப்போது சமர்ப்பிக்கலாம்!</span>', 'ok');
                return;
            }

            // Launch Chrome Government Portal Automation DIRECTLY from Express Home (zero redundant Edit Modal!)
            if (footer) footer.innerHTML = '<span style="color:#059669;"><i class="fa-solid fa-spinner fa-spin"></i> Chrome திறந்து அரசு போர்ட்டல் ஆட்டோமேஷன் தொடங்கப்படுகிறது...</span>';
            if (typeof proceedConfirmedSubmit === 'function') {
                await proceedConfirmedSubmit(true, { fromEditModal: true, citizenProfile: data.citizenProfile });
            } else {
                showExpressFloatingPopup('⚠️ ஆட்டோமேஷன் இயந்திரம் தயாராகவில்லை — ஆப்பை ஒருமுறை மீட்டமைக்கவும்.', 'warn');
            }
        } catch (err) {
            if (footer) footer.innerHTML = `<span style="color:#dc2626;">⚠️ பிழை: ${esc(err.message)}</span>`;
        } finally {
            if (btn) btn.disabled = false;
            if (btnPartial) btnPartial.disabled = false;
        }
    };

    // Backwards-compatible hook if anything calls openExpressLabModal()
    window.openExpressLabModal = async function () {
        if (typeof window.switchTab === 'function') window.switchTab('citizen');
        selectedSchema = null;
        pickerActiveTab = 'POPULAR';
        pickerSearchQuery = '';
        labState = createEmptyLabState();
        await window.toggleExpressVsClassicChat('express');
    };

    // Clean Header Feedback Quick Modal (replaces old sidebar feedback box!)
    window.openHeaderFeedbackModal = function () {
        let fm = document.getElementById('headerFeedbackQuickModal');
        if (!fm) {
            fm = document.createElement('div');
            fm.id = 'headerFeedbackQuickModal';
            fm.style.cssText = 'display:none; position:fixed; inset:0; z-index:10012; background:rgba(15,23,42,0.58); backdrop-filter:blur(3px); align-items:center; justify-content:center; padding:18px;';
            fm.onclick = (e) => { if (e.target === fm) fm.style.display = 'none'; };
            fm.innerHTML = `
                <div style="width:100%; max-width:440px; background:#ffffff; border-radius:14px; overflow:hidden; box-shadow:0 20px 50px rgba(15,23,42,0.32);">
                    <div style="background:#0f172a; color:#ffffff; padding:12px 16px; display:flex; justify-content:space-between; align-items:center;">
                        <div style="font-size:13.5px; font-weight:800; display:flex; align-items:center; gap:8px;">
                            <i class="fa-regular fa-comment-dots" style="color:#34d399;"></i> உங்கள் கருத்து / பிழைத் தகவல் (Feedback)
                        </div>
                        <button type="button" onclick="document.getElementById('headerFeedbackQuickModal').style.display='none'" style="width:28px;height:28px;border-radius:7px;border:none;background:rgba(255,255,255,0.12);color:#fff;cursor:pointer;"><i class="fa-solid fa-xmark"></i></button>
                    </div>
                    <div style="padding:16px;">
                        <textarea id="headerFeedbackText" rows="3" maxlength="1000" placeholder="ஏதேனும் பிழை அல்லது புதிய வசதி வேண்டுமென்றால் இங்கே எழுதி அனுப்புங்கள்..." style="width:100%;padding:10px;border:1.5px solid #cbd5e1;border-radius:10px;font-size:12.5px;font-family:inherit;color:#0f172a;box-sizing:border-box;resize:vertical;outline:none;"></textarea>
                        <div id="headerFeedbackMsg" style="margin-top:6px;font-size:11.5px;font-weight:700;"></div>
                        <div style="margin-top:12px;display:flex;justify-content:flex-end;gap:8px;">
                            <button type="button" onclick="document.getElementById('headerFeedbackQuickModal').style.display='none'" style="height:34px;padding:0 14px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;color:#334155;font-size:12px;font-weight:700;cursor:pointer;">மூடு</button>
                            <button type="button" onclick="window.__submitHeaderFeedback()" style="height:34px;padding:0 16px;border-radius:8px;border:none;background:#059669;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">அனுப்பு</button>
                        </div>
                    </div>
                </div>
            `;
            document.body.appendChild(fm);
        }
        const msg = document.getElementById('headerFeedbackMsg');
        if (msg) msg.textContent = '';
        fm.style.display = 'flex';
        const ta = document.getElementById('headerFeedbackText');
        if (ta) setTimeout(() => ta.focus(), 50);
    };

    window.__submitHeaderFeedback = async function () {
        const ta = document.getElementById('headerFeedbackText');
        const msg = document.getElementById('headerFeedbackMsg');
        const text = String(ta?.value || '').trim();
        if (!text) {
            if (msg) { msg.style.color = '#dc2626'; msg.textContent = '⚠️ உங்கள் கருத்தை எழுதி அனுப்பவும்.'; }
            return;
        }
        try {
            const opInp = document.getElementById('operatorFeedbackInput');
            if (opInp && typeof window.submitOperatorFeedback === 'function') {
                opInp.value = text;
                await window.submitOperatorFeedback();
            } else {
                await fetch('/api/feedback', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'x-operator-uid': getOperatorUid() },
                    body: JSON.stringify({
                        message: text,
                        operatorUid: getOperatorUid(),
                        operatorName: localStorage.getItem('eseva_operator_name') || ''
                    })
                });
            }
            if (ta) ta.value = '';
            if (msg) { msg.style.color = '#059669'; msg.textContent = '✅ உங்கள் கருத்து வெற்றிகரமாக அனுப்பப்பட்டது!'; }
            setTimeout(() => {
                const fm = document.getElementById('headerFeedbackQuickModal');
                if (fm) fm.style.display = 'none';
            }, 900);
        } catch (e) {
            if (msg) { msg.style.color = '#dc2626'; msg.textContent = '⚠️ அனுப்புவதில் பிழை: ' + e.message; }
        }
    };

    window.__expressLabPreviewDoc = function (url, title) {
        if (!url) return;
        let pv = document.getElementById('expressLabDocPreviewOverlay');
        if (!pv) {
            pv = document.createElement('div');
            pv.id = 'expressLabDocPreviewOverlay';
            pv.style.cssText = 'display:none; position:fixed; inset:0; z-index:10015; background:rgba(15,23,42,0.82); backdrop-filter:blur(4px); align-items:center; justify-content:center; padding:20px;';
            pv.onclick = (e) => { if (e.target === pv) pv.style.display = 'none'; };
            document.body.appendChild(pv);
        }
        const isPdf = /\.pdf(\?|$)/i.test(url);
        const bodyContent = isPdf
            ? `<iframe src="${esc(url)}" style="width:100%; height:72vh; border:none; border-radius:8px; background:#ffffff;"></iframe>`
            : `<img src="${esc(url)}" alt="${esc(title || 'ஆவணம்')}" style="max-width:100%; max-height:72vh; border-radius:8px; object-fit:contain; box-shadow:0 8px 24px rgba(0,0,0,0.35);">`;

        pv.innerHTML = `
            <div style="width:100%; max-width:860px; background:#ffffff; border-radius:12px; overflow:hidden; box-shadow:0 24px 64px rgba(0,0,0,0.5); display:flex; flex-direction:column;">
                <div style="background:#0f172a; color:#ffffff; padding:11px 16px; display:flex; justify-content:space-between; align-items:center; gap:10px;">
                    <div style="font-size:13.5px; font-weight:700; display:flex; align-items:center; gap:8px;">
                        <i class="fa-solid fa-eye" style="color:#34d399;"></i> ${esc(title || 'ஆவண முன்னோட்டம்')}
                    </div>
                    <div style="display:flex; align-items:center; gap:8px;">
                        <a href="${esc(url)}" target="_blank" rel="noopener" style="height:30px; padding:0 10px; border-radius:7px; border:1px solid rgba(255,255,255,0.25); background:rgba(255,255,255,0.1); color:#ffffff; font-size:11.5px; font-weight:600; text-decoration:none; display:inline-flex; align-items:center; gap:5px;">
                            <i class="fa-solid fa-up-right-from-square"></i> முழுத் திரையில் திற
                        </a>
                        <button type="button" onclick="document.getElementById('expressLabDocPreviewOverlay').style.display='none'" style="width:30px; height:30px; border-radius:7px; border:1px solid rgba(248,113,113,0.45); background:rgba(239,68,68,0.2); color:#fecaca; cursor:pointer; font-size:14px;">
                            <i class="fa-solid fa-xmark"></i>
                        </button>
                    </div>
                </div>
                <div style="padding:16px; background:#f8fafc; display:flex; align-items:center; justify-content:center; min-height:260px;">
                    ${bodyContent}
                </div>
            </div>
        `;
        pv.style.display = 'flex';
    };

    window.closeExpressLabModal = function () {
        const pv = document.getElementById('expressLabDocPreviewOverlay');
        if (pv) pv.style.display = 'none';
    };

    // Auto-initialize Express Smart Home on Operator startup & login transitions!
    let _lastInitUid = null;
    async function syncExpressHomeOnBoot() {
        hideLegacyLabNavBtn();
        const uid = getOperatorUid();
        if (!uid || !isOperatorRole()) return;
        if (uid !== _lastInitUid) {
            _lastInitUid = uid;
            await ensureExpressSchemasLoaded();
            if (activeHomeMode === 'express') {
                await window.toggleExpressVsClassicChat('express');
            }
        }
    }

    // 1-Click "📋 ஒட்டு (Paste)" Button + Universal Clipboard Image Reader (WhatsApp Web, WhatsApp Desktop, Screenshots)
    window.__expressLabPasteFromClipboard = async function () {
        if (!selectedSchema) return;
        try {
            if (navigator.clipboard && typeof navigator.clipboard.read === 'function') {
                const items = await navigator.clipboard.read();
                const pastedFiles = [];
                let idx = 0;
                for (const clipItem of items) {
                    const imgType = (clipItem.types || []).find(t => /^image\//i.test(t));
                    if (imgType) {
                        const blob = await clipItem.getType(imgType);
                        if (blob && blob.size > 0) {
                            const ext = (imgType.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, '');
                            pastedFiles.push(new File([blob], `WhatsAppPaste_${Date.now()}_${++idx}.${ext}`, { type: imgType }));
                        }
                    }
                }
                if (pastedFiles.length > 0) {
                    showExpressFloatingPopup(`📋 <span>கிளிப்போர்டிலிருந்து <b>${pastedFiles.length} படம்</b> ஒட்டப்பட்டது — AI படிக்கிறது...</span>`, 'ok');
                    await window.__expressLabHandleFiles(pastedFiles);
                    return;
                }
            }
            showExpressFloatingPopup('💡 <span>கிளிப்போர்டில் படம் இல்லை! முதலில் WhatsApp-ல் படத்தைத் திறந்து <b>Right Click ➔ Copy Image</b> செய்துவிட்டு, பிறகு இங்கே <b>"📋 ஒட்டு (Paste)"</b> கிளிக் செய்யவும்.</span>', 'warn');
        } catch (err) {
            showExpressFloatingPopup('💡 <span>கீபோர்டில் <b>Ctrl + V</b> அழுத்தவும் — அல்லது படத்தை இழுத்துப் போடவும்!</span>', 'warn');
        }
    };

    // Global Ctrl+V WhatsApp / Clipboard Image Paste directly into Express Home!
    document.addEventListener('paste', (e) => {
        if (activeHomeMode !== 'express' || !selectedSchema) return;
        const expressEl = document.getElementById('expressHomeWorkspace');
        if (!expressEl || expressEl.offsetParent === null) return;
        const cb = e.clipboardData;
        if (!cb) return;

        const pastedFiles = [];
        if (cb.files && cb.files.length > 0) {
            for (const f of cb.files) {
                if (f && (/^image\//i.test(f.type) || f.type === 'application/pdf')) pastedFiles.push(f);
            }
        }
        if (pastedFiles.length === 0 && cb.items && cb.items.length > 0) {
            let idx = 0;
            for (const item of cb.items) {
                if (item.kind === 'file' && (/^image\//i.test(item.type) || item.type === 'application/pdf')) {
                    const blob = item.getAsFile();
                    if (blob) {
                        const ext = item.type === 'application/pdf' ? 'pdf' : ((item.type.split('/')[1] || 'png').replace(/[^a-z0-9]/gi, ''));
                        const named = new File([blob], `WhatsAppPaste_${Date.now()}_${++idx}.${ext}`, { type: item.type || 'image/png' });
                        pastedFiles.push(named);
                    }
                }
            }
        }

        if (pastedFiles.length > 0) {
            e.preventDefault();
            showExpressFloatingPopup(`📋 <span>கிளிப்போர்டிலிருந்து <b>${pastedFiles.length} ஆவணம்</b> பெறப்பட்டது — AI படிக்கிறது...</span>`, 'ok');
            window.__expressLabHandleFiles(pastedFiles);
        } else {
            // If user pressed Ctrl+V outside a text input (e.g. WhatsApp Desktop copied image), try Clipboard API fallback!
            const tag = String(document.activeElement?.tagName || '').toUpperCase();
            if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
                window.__expressLabPasteFromClipboard();
            }
        }
    });

    // Immediately activate Pure Full-Width Express Home on boot (zero flash of legacy chat!)
    if (isOperatorRole()) {
        document.body.classList.add('express-home-active');
    }

    setTimeout(() => {
        syncExpressHomeOnBoot();
        setInterval(syncExpressHomeOnBoot, 2500);
    }, 100);
})();
