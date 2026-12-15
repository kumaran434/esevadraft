// =========================================================================
// public/js/modules/express_checklist_lab.js
//
// eSevaDraft Studio Premium — Isolated Express Smart Checklist (All 14 Services)
// -----------------------------------------------------------------------------
// - Matches eSevaDraft Studio Design System 100% (#0f172a Slate + #059669/#10b981
//   Emerald + #0284c7 Blue + #f8fafc Surface + #ffffff Cards + 8px buttons).
// - Strictly Founder-only until promoted to Home Page (returns 403 for all others).
// - 100% isolated per-service schemas: zero cross-service field/document bleed!
// =========================================================================

(function initFounderExpressChecklistLab() {
    let labEnabled = false;
    let supportedServices = [];
    let selectedSchema = null; // null = Service Picker view; schema object = Active Express Checklist view
    let labState = createEmptyLabState();
    let pickerActiveTab = 'POPULAR';
    let pickerSearchQuery = '';

    const POPULAR_SERVICE_IDS = [
        'TNPDS_NEW_CARD',
        'TNPDS_ADD_MEMBER',
        'TNPDS_CHANGE_ADDRESS',
        'TNEGA_INCOME',
        'TNEGA_COMMUNITY',
        'TNEGA_NATIVITY'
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

    function createEmptyLabState(schema = null) {
        const checklist = {};
        if (schema && Array.isArray(schema.checklist)) {
            for (const slot of schema.checklist) {
                checklist[slot.key] = { done: false, count: 0, fileName: '', webUrl: '', type: '', typeTam: '', files: [] };
            }
        }
        return {
            checklist,
            headIndex: 0,
            headPhotoGender: '',
            _headManuallyChosen: false,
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

    function getFounderUid() {
        try { return localStorage.getItem('eseva_operator_uid') || ''; } catch (_) { return ''; }
    }

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function setLabButtonVisible(visible) {
        const btn = document.getElementById('btnExpressLabNav');
        if (btn) btn.style.display = visible ? 'inline-flex' : 'none';
    }

    async function checkExpressLabAccess() {
        const uid = getFounderUid();
        if (!uid) {
            labEnabled = false;
            setLabButtonVisible(false);
            return false;
        }
        try {
            const res = await fetch(`/api/express-lab/access?uid=${encodeURIComponent(uid)}`, {
                headers: { 'x-operator-uid': uid }
            });
            if (!res.ok) {
                labEnabled = false;
                setLabButtonVisible(false);
                return false;
            }
            const data = await res.json();
            labEnabled = Boolean(data && data.enabled);
            if (Array.isArray(data.supportedServices)) {
                supportedServices = data.supportedServices;
            }
            setLabButtonVisible(labEnabled);
            return labEnabled;
        } catch (_) {
            labEnabled = false;
            setLabButtonVisible(false);
            return false;
        }
    }

    function ensureLabModalDom() {
        let modal = document.getElementById('expressLabModal');
        if (modal) return modal;
        modal = document.createElement('div');
        modal.id = 'expressLabModal';
        modal.style.cssText = 'display:none; position:fixed; inset:0; z-index:9997; background:rgba(15,23,42,0.68); backdrop-filter:blur(5px); align-items:center; justify-content:center; padding:18px;';
        modal.onclick = (e) => { if (e.target === modal) window.closeExpressLabModal(); };
        modal.innerHTML = `
            <div style="width:100%; max-width:960px; max-height:90vh; background:#ffffff; border-radius:14px; border:1px solid #e2e8f0; overflow:hidden; display:flex; flex-direction:column; box-shadow:0 24px 64px rgba(15,23,42,0.38); font-family:inherit;">
                <!-- Studio Dark Slate Header matching eSevaDraft Brand System -->
                <div style="background:#0f172a; color:#ffffff; padding:13px 18px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; border-bottom:1px solid rgba(255,255,255,0.1);">
                    <div style="display:flex; align-items:center; gap:11px; min-width:0;">
                        <span style="width:34px; height:34px; border-radius:8px; background:rgba(16,185,129,0.18); border:1px solid rgba(52,211,153,0.45); display:inline-flex; align-items:center; justify-content:center; color:#34d399; font-size:15px; flex-shrink:0;">
                            <i class="fa-solid fa-bolt"></i>
                        </span>
                        <div style="min-width:0;">
                            <div id="expressLabModalHeading" style="font-size:14.5px; font-weight:800; color:#ffffff; letter-spacing:-0.2px;">அதிவேக விண்ணப்பப் பலகை (Express Smart Checklist)</div>
                            <div id="expressLabModalSub" style="font-size:11px; color:#94a3b8; font-weight:600;">சேவையைத் தேர்ந்தெடுத்து ஆவணங்களை ஒரே கிளிக்கில் பதிவேற்றவும் • தனிமைப்படுத்தப்பட்ட 14 சேவைகள்</div>
                        </div>
                    </div>
                    <div style="display:flex; align-items:center; gap:7px;">
                        <button type="button" id="btnExpressLabBackPicker" onclick="window.backToExpressServicePicker()" style="display:none; height:34px; padding:0 12px; border-radius:8px; border:1px solid rgba(255,255,255,0.22); background:rgba(255,255,255,0.1); color:#ffffff; font-size:12px; font-weight:600; cursor:pointer; align-items:center; gap:6px;">
                            <i class="fa-solid fa-arrow-left"></i> சேவை மாற்று
                        </button>
                        <button type="button" id="btnExpressLabReset" onclick="window.resetExpressLabState()" style="display:none; height:34px; padding:0 12px; border-radius:8px; border:1px solid rgba(255,255,255,0.22); background:rgba(255,255,255,0.1); color:#ffffff; font-size:12px; font-weight:600; cursor:pointer; align-items:center; gap:6px;">
                            <i class="fa-solid fa-rotate-left"></i> மீட்டமை
                        </button>
                        <button type="button" onclick="window.closeExpressLabModal()" style="width:34px; height:34px; border-radius:8px; border:1px solid rgba(248,113,113,0.4); background:rgba(239,68,68,0.18); color:#fecaca; font-size:14px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; justify-content:center;">
                            <i class="fa-solid fa-xmark"></i>
                        </button>
                    </div>
                </div>

                <div id="expressLabScrollBody" style="padding:18px; overflow-y:auto; flex:1; background:#f8fafc;"></div>

                <div id="expressLabFooterBar" style="display:none; padding:12px 18px; background:#ffffff; border-top:1px solid #e2e8f0; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                    <div id="expressLabFooterStatus" style="font-size:12px; font-weight:700; color:#475569;"></div>
                    <div style="display:flex; gap:8px;">
                        <button type="button" onclick="window.closeExpressLabModal()" style="height:36px; padding:0 14px; border-radius:8px; border:1px solid #cbd5e1; background:#ffffff; color:#334155; font-size:12.5px; font-weight:600; cursor:pointer;">மூடு</button>
                        <button type="button" id="btnExpressLabCreateDraft" onclick="window.saveExpressLabToDraftAndOpenEdit()" style="height:36px; padding:0 18px; border-radius:8px; border:none; background:linear-gradient(135deg,#064e3b 0%,#047857 55%,#059669 100%); color:#ffffff; font-size:12.5px; font-weight:700; cursor:pointer; box-shadow:0 3px 10px rgba(4,120,87,0.3); display:inline-flex; align-items:center; gap:7px;">
                            <i class="fa-solid fa-check-circle"></i> வரைவாகச் சேமித்து Edit / Submit திற
                        </button>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        return modal;
    }

    function getFilteredPickerServices() {
        const q = String(pickerSearchQuery || '').trim().toLowerCase();
        if (q) {
            return supportedServices.filter(s => {
                const hay = [
                    s.id, s.subService, s.portal, s.titleTam, s.shortDescTam, s.serviceTam,
                    SERVICE_SEARCH_ALIASES[s.id] || ''
                ].join(' ').toLowerCase();
                return hay.includes(q);
            });
        }
        if (pickerActiveTab === 'POPULAR') {
            const pop = POPULAR_SERVICE_IDS
                .map(id => supportedServices.find(s => s.id === id))
                .filter(Boolean);
            return pop.length > 0 ? pop : supportedServices.slice(0, 6);
        }
        if (pickerActiveTab === 'ALL') return supportedServices;
        return supportedServices.filter(s => s.portal === pickerActiveTab);
    }

    function renderServicePickerGridOnly() {
        const gridWrap = document.getElementById('expressLabServiceGridWrap');
        const tabBar = document.getElementById('expressLabDeptTabBar');
        const clearBtn = document.getElementById('btnExpressLabClearSearch');
        if (clearBtn) clearBtn.style.display = pickerSearchQuery ? 'inline-flex' : 'none';

        const portals = Array.from(new Set(supportedServices.map(s => s.portal).filter(Boolean)));
        const popCount = POPULAR_SERVICE_IDS.filter(id => supportedServices.some(s => s.id === id)).length;

        const tabItems = [
            { id: 'POPULAR', label: 'அதிகம் பயன்படுபவை', icon: 'fa-star', count: popCount, accent: '#059669' },
            ...portals.map(p => ({
                id: p,
                label: (PORTAL_META[p] && PORTAL_META[p].label) || p,
                icon: (PORTAL_META[p] && PORTAL_META[p].icon) || 'fa-building-columns',
                count: supportedServices.filter(s => s.portal === p).length,
                accent: (PORTAL_META[p] && PORTAL_META[p].accent) || '#0284c7'
            })),
            { id: 'ALL', label: 'அனைத்தும்', icon: 'fa-border-all', count: supportedServices.length, accent: '#0f172a' }
        ];

        if (tabBar) {
            const isSearching = Boolean(String(pickerSearchQuery || '').trim());
            tabBar.innerHTML = tabItems.map(t => {
                const active = !isSearching && pickerActiveTab === t.id;
                const bg = active ? '#0f172a' : '#ffffff';
                const fg = active ? '#ffffff' : '#334155';
                const border = active ? '#0f172a' : '#e2e8f0';
                const badgeBg = active ? 'rgba(255,255,255,0.18)' : '#f1f5f9';
                const badgeFg = active ? '#34d399' : '#475569';
                return `
                    <button type="button" onclick="window.__expressLabSwitchTab('${esc(t.id)}')" style="height:34px; padding:0 12px; border-radius:8px; border:1px solid ${border}; background:${bg}; color:${fg}; font-size:12px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:7px; transition:all 0.15s; white-space:nowrap;">
                        <i class="fa-solid ${esc(t.icon)}" style="color:${active ? '#34d399' : t.accent}; font-size:12px;"></i>
                        <span>${esc(t.label)}</span>
                        <span style="padding:1px 6px; border-radius:999px; background:${badgeBg}; color:${badgeFg}; font-size:10.5px; font-weight:800;">${t.count}</span>
                    </button>
                `;
            }).join('');
        }

        if (!gridWrap) return;
        const list = getFilteredPickerServices();
        const isSearching = Boolean(String(pickerSearchQuery || '').trim());

        const renderCard = (s) => {
            const accent = (PORTAL_META[s.portal] && PORTAL_META[s.portal].accent) || '#0284c7';
            const portalLabel = (PORTAL_META[s.portal] && PORTAL_META[s.portal].label) || s.portal;
            const iconBg = s.portal === 'TNPDS' ? '#ecfdf5' : '#f0f9ff';
            const iconBorder = s.portal === 'TNPDS' ? '#a7f3d0' : '#bae6fd';
            return `
                <button type="button" onclick="window.selectExpressService('${esc(s.id)}')" style="text-align:left; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:13px 14px; cursor:pointer; transition:all 0.18s cubic-bezier(0.4,0,0.2,1); display:flex; align-items:flex-start; gap:11px; box-shadow:0 1px 3px rgba(15,23,42,0.04);" onmouseover="this.style.borderColor='${accent}';this.style.boxShadow='0 6px 18px rgba(15,23,42,0.08)';this.style.transform='translateY(-1px)';" onmouseout="this.style.borderColor='#e2e8f0';this.style.boxShadow='0 1px 3px rgba(15,23,42,0.04)';this.style.transform='translateY(0)';">
                    <span style="width:36px; height:36px; border-radius:9px; background:${iconBg}; color:${accent}; border:1px solid ${iconBorder}; display:inline-flex; align-items:center; justify-content:center; font-size:15px; flex-shrink:0;">
                        <i class="fa-solid ${esc(s.icon || 'fa-file-lines')}"></i>
                    </span>
                    <div style="min-width:0; flex:1;">
                        <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
                            <div style="font-size:13px; font-weight:800; color:#0f172a; line-height:1.3;">${esc(s.titleTam)}</div>
                            <span style="font-size:9.5px; font-weight:700; color:${accent}; background:${iconBg}; border:1px solid ${iconBorder}; padding:1px 6px; border-radius:999px; white-space:nowrap;">${esc(portalLabel)}</span>
                        </div>
                        <div style="font-size:11px; color:#64748b; margin-top:3px; line-height:1.35;">${esc(s.shortDescTam || '')}</div>
                        <div style="font-size:10.5px; color:${accent}; font-weight:700; margin-top:5px;">
                            <i class="fa-solid fa-list-check" style="margin-right:3px;"></i>${(s.checklist || []).length} ஆவணப் பட்டியல்
                        </div>
                    </div>
                </button>
            `;
        };

        if (list.length === 0) {
            gridWrap.innerHTML = `
                <div style="text-align:center; padding:34px 16px; background:#ffffff; border:1px dashed #cbd5e1; border-radius:12px; color:#64748b;">
                    <div style="font-size:24px; color:#94a3b8; margin-bottom:6px;"><i class="fa-solid fa-magnifying-glass"></i></div>
                    <div style="font-size:13px; font-weight:700; color:#334155;">"${esc(pickerSearchQuery)}" என்ற சேவை கிடைக்கவில்லை</div>
                    <div style="font-size:11.5px; margin-top:3px;">வேறு வார்த்தையில் தேடவும் (எ.கா: வருமானம், முகவரி, சாதி, ரேஷன், income)</div>
                </div>
            `;
            return;
        }

        const sectionHeader = isSearching
            ? `🔍 தேடல் முடிவுகள் (${list.length} சேவைகள்)`
            : (pickerActiveTab === 'POPULAR'
                ? `⭐ அதிகம் பயன்படும் முக்கிய சேவைகள் (${list.length}) — மற்ற துறைகளை மேலே தேர்வு செய்யலாம்`
                : (pickerActiveTab === 'ALL'
                    ? `📋 அனைத்து அரசு சேவைகள் (${list.length})`
                    : `${(PORTAL_META[pickerActiveTab] && PORTAL_META[pickerActiveTab].label) || pickerActiveTab} சேவைகள் (${list.length})`));

        gridWrap.innerHTML = `
            <div style="font-size:12px; font-weight:800; color:#475569; margin-bottom:10px;">${esc(sectionHeader)}</div>
            <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(270px, 1fr)); gap:10px;">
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
        const body = document.getElementById('expressLabScrollBody');
        const heading = document.getElementById('expressLabModalHeading');
        const sub = document.getElementById('expressLabModalSub');
        const backBtn = document.getElementById('btnExpressLabBackPicker');
        const resetBtn = document.getElementById('btnExpressLabReset');
        const footerBar = document.getElementById('expressLabFooterBar');
        if (heading) heading.textContent = 'அதிவேக விண்ணப்பப் பலகை (Express Smart Checklist)';
        if (sub) sub.textContent = 'தேடல் அல்லது துறை வாரியாகச் சேவையைத் தேர்ந்தெடுக்கவும் — 100+ சேவைகளுக்கும் குழப்பமில்லாத அமைப்பு';
        if (backBtn) backBtn.style.display = 'none';
        if (resetBtn) resetBtn.style.display = 'none';
        if (footerBar) footerBar.style.display = 'none';
        if (!body) return;

        body.innerHTML = `
            <!-- Instant Bilingual Search Bar (scales cleanly to 100+ services!) -->
            <div style="position:relative; margin-bottom:12px;">
                <i class="fa-solid fa-magnifying-glass" style="position:absolute; left:13px; top:50%; transform:translateY(-50%); color:#64748b; font-size:13px;"></i>
                <input type="text" id="expressLabSearchInput" value="${esc(pickerSearchQuery)}" placeholder="🔍 சேவையைத் தேடுங்கள் (எ.கா: வருமானம், முகவரி, சாதி, வாரிசு, income, ration...)" oninput="window.__expressLabSearch(this.value)" style="width:100%; height:40px; padding:0 38px 0 36px; border:1.5px solid #cbd5e1; border-radius:10px; font-size:13px; font-weight:600; color:#0f172a; background:#ffffff; box-sizing:border-box; outline:none; box-shadow:0 1px 2px rgba(15,23,42,0.04);" onfocus="this.style.borderColor='#059669';" onblur="this.style.borderColor='#cbd5e1';">
                <button type="button" id="btnExpressLabClearSearch" onclick="window.__expressLabClearSearch()" style="display:${pickerSearchQuery ? 'inline-flex' : 'none'}; position:absolute; right:8px; top:50%; transform:translateY(-50%); width:26px; height:26px; border-radius:6px; border:none; background:#f1f5f9; color:#475569; cursor:pointer; align-items:center; justify-content:center; font-size:12px;" title="அழி">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </div>

            <!-- Department Tabs (Popular + Per-Department + All) -->
            <div id="expressLabDeptTabBar" style="display:flex; align-items:center; gap:7px; flex-wrap:wrap; margin-bottom:14px;"></div>

            <!-- Clean Filtered Service Grid (6-8 cards at a time — zero overwhelm!) -->
            <div id="expressLabServiceGridWrap"></div>
        `;

        renderServicePickerGridOnly();
    }

    function renderActiveServiceView() {
        const schema = selectedSchema;
        if (!schema) return renderServicePickerView();

        const body = document.getElementById('expressLabScrollBody');
        const heading = document.getElementById('expressLabModalHeading');
        const sub = document.getElementById('expressLabModalSub');
        const backBtn = document.getElementById('btnExpressLabBackPicker');
        const resetBtn = document.getElementById('btnExpressLabReset');
        const footerBar = document.getElementById('expressLabFooterBar');

        if (heading) heading.textContent = `${schema.titleTam} — Express Smart Checklist`;
        if (sub) sub.textContent = `${schema.portal} • ${schema.shortDescTam} (இந்தச் சேவைக்கான தனிப் பட்டியல் மட்டுமே)`;
        if (backBtn) backBtn.style.display = 'inline-flex';
        if (resetBtn) resetBtn.style.display = 'inline-flex';
        if (footerBar) footerBar.style.display = 'flex';
        if (!body) return;

        // 1. Isolated Checklist Cards strictly from THIS service's schema
        const checklistCardsHtml = (schema.checklist || []).map((slot, i) => {
            const st = labState.checklist[slot.key] || { done: false, count: 0, fileName: '', typeTam: '' };
            const isOk = Boolean(st.done);
            const isMissingHighlight = Boolean(labState._validationAttempted && slot.required && !isOk);
            const borderCol = isOk ? '#10b981' : (isMissingHighlight ? '#ef4444' : '#e2e8f0');
            const bgCol = isOk ? '#f0fdf4' : (isMissingHighlight ? '#fef2f2' : '#ffffff');
            const badge = isOk
                ? '<span style="width:22px;height:22px;border-radius:999px;background:#059669;color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:11px;flex-shrink:0;"><i class="fa-solid fa-check"></i></span>'
                : `<span style="width:22px;height:22px;border-radius:999px;background:${isMissingHighlight ? '#fee2e2' : (slot.required ? '#fffbeb' : '#f1f5f9')};border:1.5px solid ${isMissingHighlight ? '#ef4444' : (slot.required ? '#f59e0b' : '#cbd5e1')};color:${isMissingHighlight ? '#dc2626' : (slot.required ? '#d97706' : '#64748b')};display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;flex-shrink:0;">${isMissingHighlight ? '!' : (i + 1)}</span>`;
            const statusText = isOk
                ? (slot.multiple ? `✅ ${st.count} கோப்பு(கள்) கண்டறியப்பட்டன` : `✅ ${st.typeTam || st.fileName}`)
                : `${isMissingHighlight ? '⚠️ கட்டாயம் பதிவேற்றவும் • ' : (slot.required ? 'கட்டாயம் • ' : 'விருப்பம் • ')}${slot.hintTam}`;

            const viewUrl = st.webUrl || (Array.isArray(st.files) && st.files[0]?.webUrl) || '';
            const viewBtnHtml = (isOk && viewUrl)
                ? `<button type="button" onclick="window.__expressLabPreviewDoc('${esc(viewUrl)}', '${esc(slot.labelTam)}')" style="height:26px;padding:0 8px;border-radius:7px;border:1px solid #a7f3d0;background:#ffffff;color:#047857;font-size:11px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;flex-shrink:0;" title="ஆவணத்தைப் பார்க்க"><i class="fa-solid fa-eye"></i> பார்</button>`
                : '';

            return `
                <div style="background:${bgCol}; border:1.5px solid ${borderCol}; border-radius:10px; padding:10px 12px; display:flex; align-items:center; gap:10px;">
                    ${badge}
                    <div style="min-width:0; flex:1;">
                        <div style="font-size:12px; font-weight:800; color:#0f172a; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(slot.labelTam)}</div>
                        <div style="font-size:11px; color:${isOk ? '#047857' : (isMissingHighlight ? '#dc2626' : '#64748b')}; font-weight:${isMissingHighlight ? '700' : '500'}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-top:1px;">${esc(statusText)}</div>
                    </div>
                    ${viewBtnHtml}
                </div>
            `;
        }).join('');

        // Validation Alert Banner (lists every missing required document / field clearly in Tamil!)
        const validationAlertHtml = (Array.isArray(labState._validationErrors) && labState._validationErrors.length > 0)
            ? `<div style="background:#fef2f2; border:1.5px solid #ef4444; border-radius:10px; padding:10px 13px; margin-bottom:12px; font-size:12px; color:#991b1b;">
                <div style="font-weight:800; margin-bottom:4px;"><i class="fa-solid fa-circle-exclamation"></i> தொடர முடியவில்லை — கீழ்க்கண்ட கட்டாய விவரங்கள் / ஆவணங்கள் விடுபட்டுள்ளன:</div>
                ${labState._validationErrors.map(msg => `<div style="margin-top:2px;">• ${esc(msg)}</div>`).join('')}
               </div>`
            : '';

        // 2. Unrecognized docs warning if any
        const unrecognizedHtml = labState.unrecognizedFiles.length > 0
            ? `<div style="background:#fffbeb; border:1px solid #f59e0b; border-radius:10px; padding:9px 12px; margin-bottom:12px; font-size:12px; color:#92400e;">
                <strong><i class="fa-solid fa-triangle-exclamation"></i> கவனிக்க வேண்டிய கோப்புகள்:</strong>
                ${labState.unrecognizedFiles.map(u => `<div style="margin-top:4px;display:flex;align-items:center;justify-content:space-between;gap:8px;"><span>• ${esc(u.fileName)} — ${esc(u.feedbackTamil)}</span>${u.webUrl ? `<button type="button" onclick="window.__expressLabPreviewDoc('${esc(u.webUrl)}', '${esc(u.fileName)}')" style="height:24px;padding:0 8px;border-radius:6px;border:1px solid #f59e0b;background:#fff;color:#92400e;font-size:11px;font-weight:700;cursor:pointer;flex-shrink:0;"><i class="fa-solid fa-eye"></i> பார்</button>` : ''}</div>`).join('')}
               </div>`
            : '';

        // 3. Isolated Extra Fields strictly for THIS service + Mobile Number
        const extraFieldsHtml = (schema.extraFields || []).map(f => {
            const curVal = labState.extraValues[f.key] || '';
            const reqStar = f.required ? '<span style="color:#dc2626;"> *</span>' : '';
            if (f.type === 'select') {
                return `
                    <div>
                        <label style="display:block;font-size:11.5px;font-weight:700;color:#334155;margin-bottom:4px;">${esc(f.labelTam)}${reqStar}</label>
                        <select onchange="window.__expressLabUpdateExtra('${esc(f.key)}', this.value)" style="width:100%;height:34px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;font-weight:600;background:#ffffff;color:#0f172a;">
                            <option value="">-- தேர்ந்தெடுக்கவும் --</option>
                            ${(f.options || []).map(opt => `<option value="${esc(opt)}" ${curVal === opt ? 'selected' : ''}>${esc(opt)}</option>`).join('')}
                        </select>
                    </div>
                `;
            }
            return `
                <div>
                    <label style="display:block;font-size:11.5px;font-weight:700;color:#334155;margin-bottom:4px;">${esc(f.labelTam)}${reqStar}</label>
                    <input type="text" value="${esc(curVal)}" placeholder="${esc(f.placeholder || '')}" oninput="window.__expressLabUpdateExtra('${esc(f.key)}', this.value)" style="width:100%;height:34px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;font-weight:600;background:#ffffff;color:#0f172a;box-sizing:border-box;">
                </div>
            `;
        }).join('');

        // 4. Family Table (ONLY when schema.showFamilyTable is true — e.g. NEW_CARD / LEGAL_HEIR)
        let personSectionHtml = '';
        if (schema.showFamilyTable) {
            const rows = labState.members.length === 0
                ? '<div style="text-align:center;padding:18px;color:#64748b;font-size:12px;">ஆதார் அட்டைகளை மேலே பதிவேற்றியவுடன் உறுப்பினர்கள் இங்கே தானாக வரிசைப்படுத்தப்படுவார்கள்.</div>'
                : labState.members.map((m, idx) => {
                    const isHead = idx === labState.headIndex;
                    const relCtrl = isHead
                        ? '<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 9px;border-radius:6px;background:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;font-size:11px;font-weight:800;"><i class="fa-solid fa-crown" style="color:#d97706;"></i> குடும்பத் தலைவர்</span>'
                        : `<select onchange="window.__expressLabUpdateMember(${idx}, 'relationshipTam', this.value)" style="height:30px;padding:0 7px;border:1px solid #cbd5e1;border-radius:8px;font-size:11.5px;font-weight:600;background:#fff;">
                            ${REL_OPTIONS.map(o => `<option value="${esc(o.tam)}" ${m.relationshipTam === o.tam ? 'selected' : ''}>${esc(o.tam)} (${esc(o.eng)})</option>`).join('')}
                           </select>`;
                    const headExtrasHtml = isHead ? `
                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(165px, 1fr)); gap:7px; margin-top:7px; padding-top:7px; border-top:1px dashed #a7f3d0;">
                            <select onchange="window.__expressLabUpdateMember(${idx}, 'headRelationship', this.value)" style="height:32px;padding:0 8px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;font-weight:700;background:#fff;">
                                <option value="Father" ${m.headRelationship !== 'Husband' ? 'selected' : ''}>தந்தை (Father)</option>
                                <option value="Husband" ${m.headRelationship === 'Husband' ? 'selected' : ''}>கணவர் (Husband)</option>
                            </select>
                            <input type="text" value="${esc(m.fatherOrHusbandNameTam)}" placeholder="தந்தை / கணவர் பெயர் (தமிழ்) *" oninput="window.__expressLabUpdateMember(${idx}, 'fatherOrHusbandNameTam', this.value)" style="height:32px;padding:0 8px;border:1px solid ${m.fatherOrHusbandNameTam ? '#cbd5e1' : '#f59e0b'};border-radius:8px;font-size:12px;font-weight:600;">
                            <input type="text" value="${esc(m.fatherOrHusbandNameEng)}" placeholder="Father / Husband Name (English) *" oninput="window.__expressLabUpdateMember(${idx}, 'fatherOrHusbandNameEng', this.value)" style="height:32px;padding:0 8px;border:1px solid ${m.fatherOrHusbandNameEng ? '#cbd5e1' : '#f59e0b'};border-radius:8px;font-size:12px;font-weight:600;">
                        </div>
                    ` : '';
                    const isBirthCert = m.docType === 'BIRTH_CERTIFICATE' || m.hasAadhaar === false;
                    const docBadgeHtml = isBirthCert
                        ? '<span style="display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:6px;background:#eff6ff;border:1px solid #93c5fd;color:#1d4ed8;font-size:10.5px;font-weight:800;"><i class="fa-solid fa-baby"></i> பிறப்புச் சான்றிதழ்</span>'
                        : '<span style="display:inline-flex;align-items:center;gap:4px;padding:2px 8px;border-radius:6px;background:#f8fafc;border:1px solid #cbd5e1;color:#475569;font-size:10.5px;font-weight:700;"><i class="fa-solid fa-id-card"></i> ஆதார்</span>';
                    return `
                        <div style="background:${isHead ? '#f0fdf4' : '#ffffff'}; border:1.5px solid ${isHead ? '#10b981' : '#e2e8f0'}; border-radius:10px; padding:10px 12px; margin-bottom:8px;">
                            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px;">
                                <label style="display:inline-flex; align-items:center; gap:6px; font-size:12px; font-weight:700; color:#0f172a; cursor:pointer;">
                                    <input type="radio" name="expressLabHeadRadio" ${isHead ? 'checked' : ''} onchange="window.__expressLabSetHead(${idx})" style="accent-color:#059669;">
                                    ${isHead ? 'குடும்பத் தலைவர் (தேர்ந்தெடுக்கப்பட்டது)' : 'இவரைக் குடும்பத் தலைவராக்கு'}
                                </label>
                                <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap;">
                                    ${docBadgeHtml}
                                    ${relCtrl}
                                    ${m.docPath ? `<button type="button" onclick="window.__expressLabPreviewDoc('${esc(m.docPath)}', '${esc(m.nameTam || m.nameEng || (isBirthCert ? 'பிறப்புச் சான்றிதழ்' : 'ஆதார்'))}${m.aadhaarBackPath ? ' (முன்பக்கம்)' : ''}')" style="height:28px;padding:0 8px;border-radius:7px;border:1px solid #bae6fd;background:#f0f9ff;color:#0369a1;font-size:11px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;" title="ஆவணத்தைப் பார்க்க"><i class="fa-solid fa-eye"></i> ${m.aadhaarBackPath ? 'முன்' : 'பார்'}</button>` : ''}
                                    ${m.aadhaarBackPath ? `<button type="button" onclick="window.__expressLabPreviewDoc('${esc(m.aadhaarBackPath)}', '${esc(m.nameTam || m.nameEng || 'ஆதார்')} (பின்பக்கம்)')" style="height:28px;padding:0 8px;border-radius:7px;border:1px solid #a7f3d0;background:#ecfdf5;color:#047857;font-size:11px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;" title="பின்பக்கம் பார்க்க"><i class="fa-solid fa-eye"></i> பின்</button>` : ''}
                                    <button type="button" onclick="window.__expressLabRemoveMember(${idx})" style="height:28px;width:28px;border-radius:7px;border:1px solid #fecaca;background:#fff;color:#dc2626;cursor:pointer;" title="நீக்கு"><i class="fa-solid fa-trash-can"></i></button>
                                </div>
                            </div>
                            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(148px, 1fr)); gap:7px;">
                                <input type="text" value="${esc(m.nameTam)}" placeholder="பெயர் (தமிழ்)" oninput="window.__expressLabUpdateMember(${idx}, 'nameTam', this.value)" style="height:32px;padding:0 8px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;font-weight:600;">
                                <input type="text" value="${esc(m.nameEng)}" placeholder="Name (English)" oninput="window.__expressLabUpdateMember(${idx}, 'nameEng', this.value)" style="height:32px;padding:0 8px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;font-weight:600;">
                                <input type="text" value="${esc(m.dob)}" placeholder="பிறந்த தேதி" oninput="window.__expressLabUpdateMember(${idx}, 'dob', this.value)" style="height:32px;padding:0 8px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
                                <select onchange="window.__expressLabUpdateMember(${idx}, 'gender', this.value)" style="height:32px;padding:0 8px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;background:#fff;">
                                    <option value="Female" ${m.gender === 'Female' ? 'selected' : ''}>பெண் (Female)</option>
                                    <option value="Male" ${m.gender !== 'Female' ? 'selected' : ''}>ஆண் (Male)</option>
                                </select>
                                <input type="text" value="${esc(m.aadhaarNumber)}" placeholder="${isBirthCert ? 'ஆதார் தேவையில்லை (பிறப்புச் சான்று)' : '12-இலக்க ஆதார்'}" oninput="window.__expressLabUpdateMember(${idx}, 'aadhaarNumber', this.value)" style="height:32px;padding:0 8px;border:1px solid ${isBirthCert ? '#bfdbfe' : '#cbd5e1'};background:${isBirthCert ? '#f8fafc' : '#ffffff'};border-radius:8px;font-size:12px;font-family:monospace;">
                            </div>
                            ${headExtrasHtml}
                        </div>
                    `;
                }).join('');
            personSectionHtml = `
                <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:13px 14px; margin-bottom:12px;">
                    <div style="font-size:12.5px; font-weight:800; color:#0f172a; margin-bottom:9px; display:flex; align-items:center; gap:7px;">
                        <i class="fa-solid fa-users" style="color:#059669;"></i> குடும்ப உறுப்பினர்கள் & தலைவர் உறுதிப்படுத்தல்
                    </div>
                    ${rows}
                </div>
            `;
        } else if (schema.showApplicantCard && labState.members.length > 0) {
            const a = labState.members[0];
            personSectionHtml = `
                <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:13px 14px; margin-bottom:12px;">
                    <div style="font-size:12.5px; font-weight:800; color:#0f172a; margin-bottom:9px; display:flex; align-items:center; justify-content:space-between; gap:7px; flex-wrap:wrap;">
                        <span style="display:inline-flex; align-items:center; gap:7px;"><i class="fa-solid fa-user-check" style="color:#059669;"></i> விண்ணப்பதாரர் விவரங்கள் (AI பிரித்தெடுத்தது)</span>
                        <span style="display:inline-flex; align-items:center; gap:6px;">
                            ${a.docPath ? `<button type="button" onclick="window.__expressLabPreviewDoc('${esc(a.docPath)}', '${esc(a.nameTam || a.nameEng || 'ஆவணம்')}${a.aadhaarBackPath ? ' (முன்பக்கம்)' : ''}')" style="height:26px;padding:0 9px;border-radius:7px;border:1px solid #bae6fd;background:#f0f9ff;color:#0369a1;font-size:11px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;"><i class="fa-solid fa-eye"></i> ${a.aadhaarBackPath ? 'முன் பார்' : 'ஆவணம் பார்'}</button>` : ''}
                            ${a.aadhaarBackPath ? `<button type="button" onclick="window.__expressLabPreviewDoc('${esc(a.aadhaarBackPath)}', '${esc(a.nameTam || a.nameEng || 'ஆவணம்')} (பின்பக்கம்)')" style="height:26px;padding:0 9px;border-radius:7px;border:1px solid #a7f3d0;background:#ecfdf5;color:#047857;font-size:11px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;"><i class="fa-solid fa-eye"></i> பின் பார்</button>` : ''}
                        </span>
                    </div>
                    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(160px, 1fr)); gap:8px;">
                        <input type="text" value="${esc(a.nameTam)}" placeholder="பெயர் (தமிழ்)" oninput="window.__expressLabUpdateMember(0, 'nameTam', this.value)" style="height:34px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;font-weight:600;">
                        <input type="text" value="${esc(a.nameEng)}" placeholder="Name (English)" oninput="window.__expressLabUpdateMember(0, 'nameEng', this.value)" style="height:34px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;font-weight:600;">
                        <input type="text" value="${esc(a.fatherOrHusbandNameTam)}" placeholder="தந்தை/கணவர் (தமிழ்)" oninput="window.__expressLabUpdateMember(0, 'fatherOrHusbandNameTam', this.value)" style="height:34px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
                        <input type="text" value="${esc(a.dob)}" placeholder="பிறந்த தேதி" oninput="window.__expressLabUpdateMember(0, 'dob', this.value)" style="height:34px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
                        <input type="text" value="${esc(a.aadhaarNumber)}" placeholder="ஆதார் எண்" oninput="window.__expressLabUpdateMember(0, 'aadhaarNumber', this.value)" style="height:34px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;font-family:monospace;">
                    </div>
                </div>
            `;
        }

        // 4b. Editable Gas Connection Details Card — SHOWN ONLY when a Gas Book was actually uploaded!
        const gd = labState.gasDetails || { hasGas: false };
        const gasSectionHtml = (schema.subService === 'NEW_CARD' && gd.hasGas === true) ? `
            <div style="background:#fffbeb; border:1.5px solid #f59e0b; border-radius:12px; padding:13px 14px; margin-bottom:12px;">
                <div style="font-size:12.5px; font-weight:800; color:#92400e; margin-bottom:9px; display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
                    <span style="display:inline-flex; align-items:center; gap:7px;">
                        <i class="fa-solid fa-fire-flame-simple" style="color:#d97706;"></i> எரிவாயு இணைப்பு விவரங்கள் (Gas Book — தவறு இருந்தால் இங்கேயே திருத்தலாம்)
                    </span>
                    <span style="display:inline-flex; align-items:center; gap:6px;">
                        ${gd.gasBookPath ? `<button type="button" onclick="window.__expressLabPreviewDoc('${esc(gd.gasBookPath)}', 'எரிவாயு நுகர்வோர் அட்டை (Gas Book)')" style="height:26px;padding:0 9px;border-radius:7px;border:1px solid #fcd34d;background:#ffffff;color:#92400e;font-size:11px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;"><i class="fa-solid fa-eye"></i> கேஸ் புக் பார்</button>` : ''}
                        <button type="button" onclick="window.__expressLabClearGas()" style="height:26px;padding:0 9px;border-radius:7px;border:1px solid #fecaca;background:#ffffff;color:#dc2626;font-size:11px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:4px;" title="கேஸ் விவரத்தை நீக்கு"><i class="fa-solid fa-xmark"></i> கேஸ் வேண்டாம்</button>
                    </span>
                </div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(165px, 1fr)); gap:8px;">
                    <div>
                        <label style="display:block;font-size:11px;font-weight:700;color:#78350f;margin-bottom:3px;">எரிவாயு நிறுவனம்</label>
                        <select onchange="window.__expressLabUpdateGas('oilCompany', this.value)" style="width:100%;height:34px;padding:0 9px;border:1px solid #fcd34d;border-radius:8px;font-size:12px;font-weight:600;background:#ffffff;color:#0f172a;">
                            <option value="IOC" ${gd.oilCompany === 'IOC' || !gd.oilCompany ? 'selected' : ''}>Indane Gas (IOCL)</option>
                            <option value="HPC" ${gd.oilCompany === 'HPC' ? 'selected' : ''}>HP Gas (HPC)</option>
                            <option value="BPC" ${gd.oilCompany === 'BPC' ? 'selected' : ''}>Bharat Gas (BPCL)</option>
                        </select>
                    </div>
                    <div>
                        <label style="display:block;font-size:11px;font-weight:700;color:#78350f;margin-bottom:3px;">நுகர்வோர் பெயர் (Consumer Name)</label>
                        <input type="text" value="${esc(gd.consumerName || '')}" placeholder="Registered Consumer Name" oninput="window.__expressLabUpdateGas('consumerName', this.value)" style="width:100%;height:34px;padding:0 9px;border:1px solid #fcd34d;border-radius:8px;font-size:12px;font-weight:600;background:#ffffff;box-sizing:border-box;">
                    </div>
                    <div>
                        <label style="display:block;font-size:11px;font-weight:700;color:#78350f;margin-bottom:3px;">நுகர்வோர் எண் (Consumer No)</label>
                        <input type="text" value="${esc(gd.consumerNumber || '')}" placeholder="எ.கா: 622601" oninput="window.__expressLabUpdateGas('consumerNumber', this.value)" style="width:100%;height:34px;padding:0 9px;border:1px solid #fcd34d;border-radius:8px;font-size:12px;font-weight:700;font-family:monospace;background:#ffffff;box-sizing:border-box;">
                    </div>
                    <div>
                        <label style="display:block;font-size:11px;font-weight:700;color:#78350f;margin-bottom:3px;">ஏஜென்சி பெயர் (Agency Name)</label>
                        <input type="text" value="${esc(gd.agencyName || '')}" placeholder="GAS AGENCY NAME" oninput="window.__expressLabUpdateGas('agencyName', this.value)" style="width:100%;height:34px;padding:0 9px;border:1px solid #fcd34d;border-radius:8px;font-size:12px;font-weight:600;background:#ffffff;box-sizing:border-box;">
                    </div>
                    <div>
                        <label style="display:block;font-size:11px;font-weight:700;color:#78350f;margin-bottom:3px;">சிலிண்டர் எண்ணிக்கை</label>
                        <select onchange="window.__expressLabUpdateGas('cylinders', this.value)" style="width:100%;height:34px;padding:0 9px;border:1px solid #fcd34d;border-radius:8px;font-size:12px;font-weight:600;background:#ffffff;color:#0f172a;">
                            <option value="1" ${String(gd.cylinders || '1') !== '2' ? 'selected' : ''}>1 சிலிண்டர் (Single)</option>
                            <option value="2" ${String(gd.cylinders || '1') === '2' ? 'selected' : ''}>2 சிலிண்டர் (Double - DBC)</option>
                        </select>
                    </div>
                </div>
            </div>
        ` : '';

        // 5. Address Grid (ONLY when schema.showAddressGrid is true!)
        const addr = labState.address;
        const addressHtml = schema.showAddressGrid ? `
            <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:13px 14px;">
                <div style="font-size:12.5px; font-weight:800; color:#0f172a; margin-bottom:9px; display:flex; align-items:center; gap:7px;">
                    <i class="fa-solid fa-location-dot" style="color:#0284c7;"></i> முகவரி விவரங்கள்
                </div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(155px, 1fr)); gap:8px;">
                    <input type="text" value="${esc(addr.doorNo)}" placeholder="கதவு எண் (Door No)" oninput="window.__expressLabUpdateAddr('doorNo', this.value)" style="height:34px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
                    <input type="text" value="${esc(addr.streetTam)}" placeholder="தெருப் பெயர் (தமிழ்)" oninput="window.__expressLabUpdateAddr('streetTam', this.value)" style="height:34px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
                    <input type="text" value="${esc(addr.streetEng)}" placeholder="Street (English)" oninput="window.__expressLabUpdateAddr('streetEng', this.value)" style="height:34px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
                    <input type="text" value="${esc(addr.areaTam)}" placeholder="பகுதி / ஊர் (தமிழ்)" oninput="window.__expressLabUpdateAddr('areaTam', this.value)" style="height:34px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
                    <input type="text" value="${esc(addr.village)}" placeholder="கிராமம் (Village)" oninput="window.__expressLabUpdateAddr('village', this.value)" style="height:34px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
                    <input type="text" value="${esc(addr.taluk)}" placeholder="வட்டம் (Taluk)" oninput="window.__expressLabUpdateAddr('taluk', this.value)" style="height:34px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
                    <input type="text" value="${esc(addr.district)}" placeholder="மாவட்டம் (District)" oninput="window.__expressLabUpdateAddr('district', this.value)" style="height:34px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;">
                    <input type="text" value="${esc(addr.pincode)}" placeholder="பின்கோடு" oninput="window.__expressLabUpdateAddr('pincode', this.value)" style="height:34px;padding:0 9px;border:1px solid #cbd5e1;border-radius:8px;font-size:12px;font-family:monospace;">
                </div>
            </div>
        ` : '';

        body.innerHTML = `
            <!-- Zone 1: Per-Service Isolated Smart Checklist -->
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:9px; margin-bottom:12px;">
                ${checklistCardsHtml}
            </div>

            <!-- Zone 2: Studio Emerald Bulk Drop Box -->
            <div id="expressLabDropZone" onclick="document.getElementById('expressLabFileInput').click()" style="background:#f0fdf4; border:2px dashed #10b981; border-radius:12px; padding:16px; text-align:center; cursor:pointer; margin-bottom:12px; transition:all 0.2s;">
                <input type="file" id="expressLabFileInput" multiple accept="image/*,.pdf" style="display:none;" onchange="window.__expressLabHandleFiles(this.files)">
                <div style="color:#047857; font-size:20px; margin-bottom:4px;"><i class="fa-solid fa-cloud-arrow-up"></i></div>
                <div style="font-size:13px; font-weight:800; color:#064e3b;">தேவையான ஆவணங்கள் அனைத்தையும் ஒரே நேரத்தில் தேர்ந்தெடுக்க கிளிக் செய்யவும் (அல்லது இழுத்துப் போடவும்)</div>
                <div style="font-size:11.5px; color:#047857; margin-top:2px;">AI அனைத்துக் கோப்புகளையும் ஒரே நேரத்தில் படித்து மேலே உள்ள பட்டியலில் தானாக ✅ டிக் செய்யும்</div>
                <div id="expressLabUploadProgress" style="margin-top:6px; font-size:12px; font-weight:700; color:#0284c7;"></div>
            </div>

            ${validationAlertHtml}
            ${unrecognizedHtml}

            <!-- Zone 3: Mobile Number + Per-Service Extra Mandatory Fields ONLY -->
            <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:13px 14px; margin-bottom:12px;">
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(195px, 1fr)); gap:10px; align-items:end;">
                    <div>
                        <label style="display:block;font-size:11.5px;font-weight:800;color:${labState.mobileNumber.length === 10 ? '#065f46' : '#b45309'};margin-bottom:4px;">
                            <i class="fa-solid fa-mobile-screen"></i> வாடிக்கையாளர் மொபைல் எண் <span style="color:#dc2626;">*</span>
                        </label>
                        <input type="text" maxlength="10" value="${esc(labState.mobileNumber)}" placeholder="10-இலக்க மொபைல் எண்" oninput="window.__expressLabSetMobile(this.value)" style="width:100%;height:34px;padding:0 9px;border:1.5px solid ${labState.mobileNumber.length === 10 ? '#10b981' : '#f59e0b'};border-radius:8px;font-size:12.5px;font-weight:800;font-family:monospace;box-sizing:border-box;">
                    </div>
                    ${extraFieldsHtml}
                </div>
            </div>

            ${personSectionHtml}
            ${gasSectionHtml}
            ${addressHtml}
        `;

        const dz = document.getElementById('expressLabDropZone');
        if (dz) {
            dz.ondragover = (e) => { e.preventDefault(); dz.style.background = '#dcfce7'; };
            dz.ondragleave = () => { dz.style.background = '#f0fdf4'; };
            dz.ondrop = (e) => {
                e.preventDefault();
                dz.style.background = '#f0fdf4';
                if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    window.__expressLabHandleFiles(e.dataTransfer.files);
                }
            };
        }
    }

    window.selectExpressService = function (serviceId) {
        selectedSchema = supportedServices.find(s => s.id === serviceId) || supportedServices[0] || null;
        labState = createEmptyLabState(selectedSchema);
        renderActiveServiceView();
    };

    window.backToExpressServicePicker = function () {
        selectedSchema = null;
        labState = createEmptyLabState();
        renderServicePickerView();
    };

    window.__expressLabHandleFiles = async function (fileList) {
        const files = Array.from(fileList || []);
        if (files.length === 0 || !selectedSchema) return;
        const uid = getFounderUid();
        const prog = document.getElementById('expressLabUploadProgress');
        if (prog) prog.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> ${files.length} ஆவணங்கள் AI-ஆல் ஒரே நேரத்தில் படிக்கப்படுகின்றன...`;

        try {
            const fd = new FormData();
            fd.append('serviceId', selectedSchema.id);
            files.forEach(f => fd.append('files', f));
            const res = await fetch('/api/express-lab/analyze-bulk', {
                method: 'POST',
                headers: { 'x-operator-uid': uid },
                body: fd
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                if (prog) prog.textContent = `⚠️ பிழை: ${data.error || 'ஆவணப் பகுப்பாய்வு தோல்வி'}`;
                return;
            }

            // Merge checklist slots smoothly
            if (data.checklist) {
                for (const [k, v] of Object.entries(data.checklist)) {
                    if (v && v.done) labState.checklist[k] = v;
                }
            }
            if (data.gasDetails && data.gasDetails.hasGas) labState.gasDetails = data.gasDetails;
            if (data.extraValues) {
                for (const [k, v] of Object.entries(data.extraValues)) {
                    if (v && !labState.extraValues[k]) labState.extraValues[k] = v;
                }
            }
            if (data.headPhotoGender) labState.headPhotoGender = data.headPhotoGender;
            if (Array.isArray(data.members) && data.members.length > 0) {
                for (const m of data.members) {
                    const dup = m.aadhaarNumber && labState.members.some(x => x.aadhaarNumber === m.aadhaarNumber);
                    if (!dup) labState.members.push(m);
                }
                if (labState.members.length === data.members.length && typeof data.suggestedHeadIdx === 'number') {
                    labState.headIndex = data.suggestedHeadIdx;
                }
                if (labState.checklist.aadhaarMembers) {
                    labState.checklist.aadhaarMembers.done = labState.members.length > 0;
                    labState.checklist.aadhaarMembers.count = labState.members.length;
                }
            }
            // If Passport Photo arrived in a second upload after Aadhaar, auto-select Head matching photo gender!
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
            renderActiveServiceView();
            const footer = document.getElementById('expressLabFooterStatus');
            if (footer) footer.textContent = `✅ ${files.length} ஆவணங்கள் படிக்கப்பட்டன — சரிபார்த்து கீழே கிளிக் செய்யவும்!`;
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

        // If newly chosen Head is Female and a Husband member is present, auto-link Husband relation & name!
        if (head.gender === 'Female' && maleSpouse) {
            const spFirst = String(maleSpouse.nameEng || '').trim().toLowerCase().split(/\s+/)[0] || '';
            const curFEng = String(head.fatherOrHusbandNameEng || '').toLowerCase();
            if ((spFirst && spFirst.length >= 3 && curFEng.includes(spFirst)) || (!head.fatherOrHusbandNameEng && !head.fatherOrHusbandNameTam)) {
                head.headRelationship = 'Husband';
                if (!head.fatherOrHusbandNameEng) head.fatherOrHusbandNameEng = maleSpouse.nameEng || '';
                if (!head.fatherOrHusbandNameTam) head.fatherOrHusbandNameTam = maleSpouse.nameTam || '';
            }
        }
    }

    window.__expressLabSetHead = function (idx) {
        labState._headManuallyChosen = true;
        labState.headIndex = idx;
        realignFamilyAroundHead();
        renderActiveServiceView();
    };
    window.__expressLabRemoveMember = function (idx) {
        labState.members.splice(idx, 1);
        if (labState.headIndex >= labState.members.length) labState.headIndex = 0;
        if (labState.checklist.aadhaarMembers) {
            labState.checklist.aadhaarMembers.done = labState.members.length > 0;
            labState.checklist.aadhaarMembers.count = labState.members.length;
        }
        renderActiveServiceView();
    };
    window.__expressLabUpdateMember = function (idx, key, val) {
        if (!labState.members[idx]) return;
        labState.members[idx][key] = val;
        if (key === 'relationshipTam') {
            const match = REL_OPTIONS.find(o => o.tam === val);
            labState.members[idx].relationshipEng = match ? match.eng : val;
        }
        if (key === 'gender') labState.members[idx].genderTam = val === 'Female' ? 'பெண்' : 'ஆண்';
    };
    window.__expressLabUpdateAddr = function (key, val) { labState.address[key] = val; };
    window.__expressLabUpdateExtra = function (key, val) { labState.extraValues[key] = val; };
    window.__expressLabUpdateGas = function (key, val) {
        if (!labState.gasDetails) labState.gasDetails = { hasGas: true };
        labState.gasDetails[key] = val;
        if (key === 'oilCompany') {
            labState.gasDetails.oilCompanyDisplay = val === 'HPC' ? 'HP Gas (HPC)' : (val === 'BPC' ? 'Bharat Gas (BPCL)' : 'Indane Gas (IOCL)');
        }
    };
    window.__expressLabClearGas = function () {
        labState.gasDetails = { hasGas: false };
        renderActiveServiceView();
    };
    window.__expressLabSetMobile = function (val) { labState.mobileNumber = String(val || '').replace(/\D/g, '').slice(0, 10); };

    window.resetExpressLabState = function () {
        labState = createEmptyLabState(selectedSchema);
        renderActiveServiceView();
        const footer = document.getElementById('expressLabFooterStatus');
        if (footer) footer.textContent = '';
    };

    window.saveExpressLabToDraftAndOpenEdit = async function () {
        if (!selectedSchema) return;
        const footer = document.getElementById('expressLabFooterStatus');
        const btn = document.getElementById('btnExpressLabCreateDraft');

        // Strict Pre-Submit Validation: NEVER allow silent missing documents or missing mandatory fields!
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
        if (missing.length > 0) {
            labState._validationAttempted = true;
            labState._validationErrors = missing;
            renderActiveServiceView();
            const scrollEl = document.getElementById('expressLabScrollBody');
            if (scrollEl) scrollEl.scrollTop = 0;
            if (footer) footer.innerHTML = `<span style="color:#dc2626;">⚠️ ${missing.length} கட்டாய விவரம்/ஆவணம் விடுபட்டுள்ளது — மேலே சரிபார்க்கவும்!</span>`;
            return;
        }
        labState._validationAttempted = false;
        labState._validationErrors = [];

        if (btn) btn.disabled = true;
        if (footer) footer.textContent = '⏳ வரைவு சேமிக்கப்படுகிறது...';
        try {
            const uid = getFounderUid();
            const res = await fetch('/api/express-lab/create-draft', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-operator-uid': uid },
                body: JSON.stringify({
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
                    gasDetails: labState.gasDetails
                })
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                if (footer) footer.innerHTML = `<span style="color:#dc2626;">⚠️ ${esc(data.error || 'சேமிப்பதில் பிழை')}</span>`;
                return;
            }

            localStorage.setItem('eseva_active_customer_mobile', data.mobileNumber);
            if (data.draftId) localStorage.setItem('eseva_active_draft_id', data.draftId);
            window.currentCitizenData = data.citizenProfile;
            window.closeExpressLabModal();

            if (typeof window.openEditModal === 'function') {
                await window.openEditModal(data.mobileNumber, false);
            }
        } catch (err) {
            if (footer) footer.innerHTML = `<span style="color:#dc2626;">⚠️ பிழை: ${esc(err.message)}</span>`;
        } finally {
            if (btn) btn.disabled = false;
        }
    };

    window.openExpressLabModal = async function () {
        const ok = await checkExpressLabAccess();
        if (!ok) return;
        const modal = ensureLabModalDom();
        modal.style.display = 'flex';
        selectedSchema = null;
        pickerActiveTab = 'POPULAR';
        pickerSearchQuery = '';
        labState = createEmptyLabState();
        renderServicePickerView();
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
        const modal = document.getElementById('expressLabModal');
        if (modal) modal.style.display = 'none';
    };

    let _lastCheckedLabUid = null;
    function syncLabOnUidChange() {
        const uid = getFounderUid();
        if (uid !== _lastCheckedLabUid) {
            _lastCheckedLabUid = uid;
            checkExpressLabAccess();
        }
    }

    setTimeout(() => {
        syncLabOnUidChange();
        setInterval(syncLabOnUidChange, 4000);
    }, 2000);
})();
