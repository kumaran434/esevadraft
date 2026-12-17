// =========================================================================
// eSevaDraft Domain Module: operator_accounts.js
// Clean, Minimalist Customer Desk Daily Accounts Tracker & 1-Click Complete
// (90-10 Monochrome + Emerald Studio UI — Zero Impact on Portal Automations)
// =========================================================================

(function () {
    const RATES_STORAGE_KEY = 'eseva_service_fee_defaults_v1';
    let currentAccountsPeriod = 'TODAY'; // 'TODAY' | 'MONTH' | 'ALL'

    const DEFAULT_SERVICE_RATES = {
        NEW_CARD:        { label: 'புதிய ரேஷன் கார்டு',        charged: 100, govt: 0 },
        ADD_MEMBER:      { label: 'உறுப்பினர் சேர்க்கை',         charged: 60,  govt: 0 },
        REMOVE_MEMBER:   { label: 'உறுப்பினர் நீக்கம்',           charged: 60,  govt: 0 },
        CHANGE_ADDRESS:  { label: 'முகவரி மாற்றம்',              charged: 60,  govt: 0 },
        CHANGE_HEAD:     { label: 'குடும்பத் தலைவர் மாற்றம்',    charged: 60,  govt: 0 },
        UPDATE_MOBILE:   { label: 'கைபேசி எண் மாற்றம்',          charged: 50,  govt: 0 },
        INCOME:          { label: 'வருமானச் சான்றிதழ்',          charged: 120, govt: 60 },
        COMMUNITY:       { label: 'சாதிச் சான்றிதழ்',            charged: 120, govt: 60 },
        RESIDENCE:       { label: 'இருப்பிடச் சான்றிதழ்',        charged: 120, govt: 60 },
        FIRST_GRADUATE:  { label: 'முதல் பட்டதாரி சான்றிதழ்',    charged: 120, govt: 60 },
        OBC:             { label: 'OBC சான்றிதழ்',               charged: 120, govt: 60 },
        WIDOW:           { label: 'விதவைச் சான்றிதழ்',           charged: 120, govt: 60 },
        LEGAL_HEIR:      { label: 'வாரிசுச் சான்றிதழ்',          charged: 150, govt: 60 },
        CAN_REGISTER:    { label: 'CAN பதிவு',                   charged: 50,  govt: 0 }
    };

    function getServiceFeeRates() {
        try {
            const raw = localStorage.getItem(RATES_STORAGE_KEY);
            if (!raw) return { ...DEFAULT_SERVICE_RATES };
            const parsed = JSON.parse(raw);
            const merged = {};
            for (const [k, def] of Object.entries(DEFAULT_SERVICE_RATES)) {
                merged[k] = {
                    label: def.label,
                    charged: parsed[k] && Number.isFinite(Number(parsed[k].charged)) ? Math.max(0, Number(parsed[k].charged)) : def.charged,
                    govt: parsed[k] && Number.isFinite(Number(parsed[k].govt)) ? Math.max(0, Number(parsed[k].govt)) : def.govt
                };
            }
            return merged;
        } catch (_) {
            return { ...DEFAULT_SERVICE_RATES };
        }
    }

    function saveServiceFeeRates(ratesObj) {
        try {
            localStorage.setItem(RATES_STORAGE_KEY, JSON.stringify(ratesObj));
        } catch (_) {}
    }

    function normalizeServiceRateKey(draft) {
        const sub = String(draft?.subService || '').trim().toUpperCase();
        if (DEFAULT_SERVICE_RATES[sub]) return sub;
        if (sub === 'ADDRESS_CHANGE') return 'CHANGE_ADDRESS';
        if (sub === 'CHANGE_MOBILE') return 'UPDATE_MOBILE';
        const label = String(draft?.serviceName || '').trim();
        if (label.includes('உறுப்பினர் சேர்க்கை')) return 'ADD_MEMBER';
        if (label.includes('உறுப்பினர் நீக்கம்')) return 'REMOVE_MEMBER';
        if (label.includes('முகவரி மாற்றம்')) return 'CHANGE_ADDRESS';
        if (label.includes('தலைவர் மாற்றம்')) return 'CHANGE_HEAD';
        if (label.includes('கைபேசி எண்')) return 'UPDATE_MOBILE';
        if (label.includes('வருமானம்') || label.includes('வருமானச்')) return 'INCOME';
        if (label.includes('சாதி')) return 'COMMUNITY';
        if (label.includes('இருப்பிடம்') || label.includes('இருப்பிடச்')) return 'RESIDENCE';
        if (label.includes('முதல்')) return 'FIRST_GRADUATE';
        if (label.includes('OBC')) return 'OBC';
        if (label.includes('விதவை')) return 'WIDOW';
        if (label.includes('வாரிசு')) return 'LEGAL_HEIR';
        if (label.includes('CAN')) return 'CAN_REGISTER';
        return 'NEW_CARD';
    }

    function isApplicationSubmittedOrCompleted(d) {
        if (!d || d.isDeleted || d.status === 'TRASHED') return false;
        return Boolean(
            d.status === 'SUBMITTED' ||
            d.status === 'COMPLETED' ||
            d.certificateReady === true ||
            d.applicationNumber
        );
    }

    function getEffectiveDraftBilling(draft) {
        if (draft?.billing && (draft.billing.chargedAmount !== undefined || draft.billing.govtCost !== undefined)) {
            return {
                chargedAmount: Math.max(0, Number(draft.billing.chargedAmount) || 0),
                govtCost: Math.max(0, Number(draft.billing.govtCost) || 0),
                isCustom: true
            };
        }
        const rates = getServiceFeeRates();
        const key = normalizeServiceRateKey(draft);
        const def = rates[key] || { charged: 100, govt: 0 };
        return {
            chargedAmount: def.charged,
            govtCost: def.govt,
            isCustom: false
        };
    }

    function isDateInPeriod(isoDateStr, period) {
        if (period === 'ALL') return true;
        if (!isoDateStr) return false;
        const dt = new Date(isoDateStr);
        if (isNaN(dt.getTime())) return false;
        const now = new Date();
        if (period === 'TODAY') {
            return dt.getFullYear() === now.getFullYear() &&
                   dt.getMonth() === now.getMonth() &&
                   dt.getDate() === now.getDate();
        }
        if (period === 'MONTH') {
            return dt.getFullYear() === now.getFullYear() &&
                   dt.getMonth() === now.getMonth();
        }
        return true;
    }

    function formatInr(num) {
        const n = Math.round(Number(num) || 0);
        try {
            return '₹' + n.toLocaleString('en-IN');
        } catch (_) {
            return '₹' + n;
        }
    }

    function setAccountsPeriod(period) {
        currentAccountsPeriod = period || 'TODAY';
        renderOperatorAccountsBar(window.allOperatorDrafts || []);
    }

    function renderOperatorAccountsBar(draftsList) {
        const host = document.getElementById('operatorAccountsSummaryBar');
        if (!host) return;

        const activeDrafts = (Array.isArray(draftsList) ? draftsList : []).filter(d => d && !(d.isDeleted || d.status === 'TRASHED'));
        const submittedApps = activeDrafts.filter(isApplicationSubmittedOrCompleted);
        const periodApps = submittedApps.filter(d => isDateInPeriod(d.submittedAt || d.billing?.updatedAt || d.lastUpdated, currentAccountsPeriod));

        let totalCharged = 0;
        let totalGovt = 0;
        for (const app of periodApps) {
            const b = getEffectiveDraftBilling(app);
            totalCharged += b.chargedAmount;
            totalGovt += b.govtCost;
        }
        const netProfit = Math.max(0, totalCharged - totalGovt);

        const pillBtn = (key, label) => {
            const active = currentAccountsPeriod === key;
            return `<button type="button" onclick="window.setOperatorAccountsPeriod('${key}')" style="height:28px;padding:0 11px;border-radius:7px;border:1px solid ${active ? '#111827' : '#e4e4e7'};background:${active ? '#111827' : '#ffffff'};color:${active ? '#ffffff' : '#52525b'};font-size:11.5px;font-weight:700;cursor:pointer;transition:all 0.14s;">${label}</button>`;
        };

        const periodLabel = currentAccountsPeriod === 'TODAY' ? 'இன்று' : (currentAccountsPeriod === 'MONTH' ? 'இந்த மாதம்' : 'மொத்தம்');

        host.innerHTML = `
            <div style="background:#ffffff; border:1px solid #e4e4e7; border-radius:12px; padding:12px 14px;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                        <span style="font-size:12px; font-weight:800; color:#111827; margin-right:4px; display:inline-flex; align-items:center; gap:6px;">
                            <i class="fa-solid fa-chart-simple" style="color:#059669;"></i> மையக் கணக்கு
                        </span>
                        ${pillBtn('TODAY', 'இன்று')}
                        ${pillBtn('MONTH', 'இந்த மாதம்')}
                        ${pillBtn('ALL', 'மொத்தம்')}
                    </div>
                    <button type="button" onclick="window.openServiceFeeDefaultsModal()" style="height:28px; padding:0 11px; border-radius:7px; border:1px solid #e4e4e7; background:#fafafa; color:#3f3f46; font-size:11.5px; font-weight:700; cursor:pointer; display:inline-flex; align-items:center; gap:5px;" onmouseover="this.style.borderColor='#111827';this.style.color='#111827';" onmouseout="this.style.borderColor='#e4e4e7';this.style.color='#3f3f46';">
                        <i class="fa-solid fa-sliders" style="font-size:10.5px;"></i> சேவை கட்டணங்கள்
                    </button>
                </div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:10px;">
                    <div style="background:#fafafa; border:1px solid #f4f4f5; border-radius:9px; padding:10px 12px;">
                        <div style="font-size:11px; font-weight:600; color:#71717a;">விண்ணப்பங்கள் (${periodLabel})</div>
                        <div style="font-size:20px; font-weight:800; color:#111827; margin-top:2px; line-height:1.15;">${periodApps.length}</div>
                    </div>
                    <div style="background:#fafafa; border:1px solid #f4f4f5; border-radius:9px; padding:10px 12px;">
                        <div style="font-size:11px; font-weight:600; color:#71717a;">வாங்கிய கட்டணம்</div>
                        <div style="font-size:20px; font-weight:800; color:#111827; margin-top:2px; line-height:1.15;">${formatInr(totalCharged)}</div>
                    </div>
                    <div style="background:#fafafa; border:1px solid #f4f4f5; border-radius:9px; padding:10px 12px;">
                        <div style="font-size:11px; font-weight:600; color:#71717a;">அரசு / செலவு</div>
                        <div style="font-size:20px; font-weight:800; color:#52525b; margin-top:2px; line-height:1.15;">${formatInr(totalGovt)}</div>
                    </div>
                    <div style="background:#ecfdf5; border:1px solid #d1fae5; border-radius:9px; padding:10px 12px;">
                        <div style="font-size:11px; font-weight:700; color:#047857;">நிகர வருமானம்</div>
                        <div style="font-size:20px; font-weight:800; color:#059669; margin-top:2px; line-height:1.15;">${formatInr(netProfit)}</div>
                    </div>
                </div>
            </div>
        `;
    }

    async function markCustomerDraftCompleted(draftKey, customerName) {
        if (!draftKey) return;
        const opUid = localStorage.getItem('eseva_operator_uid') || '';
        try {
            const res = await fetch(`/api/drafts/${encodeURIComponent(draftKey)}/desk-update`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(opUid ? { 'x-operator-uid': opUid } : {})
                },
                body: JSON.stringify({ status: 'COMPLETED', operatorUid: opUid })
            });
            const data = await res.json();
            if (res.ok && data.success) {
                if (Array.isArray(window.allOperatorDrafts)) {
                    const item = window.allOperatorDrafts.find(d => (d.draftId || d.mobileNumber) === draftKey);
                    if (item) {
                        item.status = 'COMPLETED';
                        item.certificateReady = true;
                    }
                }
                if (typeof renderOperatorDrafts === 'function') renderOperatorDrafts();
                if (typeof showInAppToast === 'function') {
                    showInAppToast(`✅ ${customerName || 'விண்ணப்பம்'} "முடிந்தது" பட்டியலுக்கு மாற்றப்பட்டது!`);
                }
            }
        } catch (e) {
            console.warn('markCustomerDraftCompleted error:', e);
        }
    }

    function openDraftBillingModal(draftKey) {
        const list = window.allOperatorDrafts || [];
        const draft = list.find(d => (d.draftId || d.mobileNumber) === draftKey);
        if (!draft) return;
        const cur = getEffectiveDraftBilling(draft);

        let modal = document.getElementById('esevaDraftBillingModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'esevaDraftBillingModal';
            modal.style.cssText = 'display:none; position:fixed; inset:0; z-index:10015; background:rgba(15,23,42,0.52); backdrop-filter:blur(2px); align-items:center; justify-content:center; padding:16px;';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            document.body.appendChild(modal);
        }

        const safeName = String(draft.name || 'வாடிக்கையாளர்').replace(/</g, '&lt;');
        const safeSvc = String(draft.serviceName || 'அரசு சேவை').replace(/</g, '&lt;');
        modal.innerHTML = `
            <div style="width:100%; max-width:380px; background:#ffffff; border-radius:14px; border:1px solid #e4e4e7; overflow:hidden; box-shadow:0 18px 42px rgba(15,23,42,0.24);">
                <div style="padding:13px 16px; border-bottom:1px solid #f4f4f5; display:flex; justify-content:space-between; align-items:center;">
                    <div>
                        <div style="font-size:13.5px; font-weight:800; color:#111827;">கட்டணப் பதிவு (₹)</div>
                        <div style="font-size:11.5px; color:#71717a; margin-top:2px;">${safeName} • ${safeSvc}</div>
                    </div>
                    <button type="button" onclick="document.getElementById('esevaDraftBillingModal').style.display='none'" style="width:28px;height:28px;border-radius:7px;border:1px solid #e4e4e7;background:#fff;color:#52525b;cursor:pointer;"><i class="fa-solid fa-xmark"></i></button>
                </div>
                <div style="padding:16px; display:flex; flex-direction:column; gap:12px;">
                    <div>
                        <label style="display:block;font-size:12px;font-weight:700;color:#18181b;margin-bottom:4px;">வாடிக்கையாளரிடம் வாங்கிய தொகை (₹)</label>
                        <input type="number" id="billingModalChargedInp" min="0" step="10" value="${cur.chargedAmount}" style="width:100%;height:38px;padding:0 12px;border:1px solid #d4d4d8;border-radius:8px;font-size:14px;font-weight:800;color:#111827;box-sizing:border-box;">
                    </div>
                    <div>
                        <label style="display:block;font-size:12px;font-weight:700;color:#18181b;margin-bottom:4px;">அரசு / போர்ட்டல் செலவு (₹)</label>
                        <input type="number" id="billingModalGovtInp" min="0" step="10" value="${cur.govtCost}" style="width:100%;height:38px;padding:0 12px;border:1px solid #d4d4d8;border-radius:8px;font-size:14px;font-weight:800;color:#111827;box-sizing:border-box;">
                    </div>
                    <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:4px;">
                        <button type="button" onclick="document.getElementById('esevaDraftBillingModal').style.display='none'" style="height:35px;padding:0 14px;border-radius:8px;border:1px solid #d4d4d8;background:#fff;color:#3f3f46;font-size:12px;font-weight:700;cursor:pointer;">மூடு</button>
                        <button type="button" id="btnSaveDraftBilling" style="height:35px;padding:0 18px;border-radius:8px;border:none;background:#059669;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">சேமி</button>
                    </div>
                </div>
            </div>
        `;
        modal.style.display = 'flex';
        const saveBtn = document.getElementById('btnSaveDraftBilling');
        if (saveBtn) {
            saveBtn.onclick = async () => {
                const charged = Math.max(0, Number(document.getElementById('billingModalChargedInp')?.value) || 0);
                const govt = Math.max(0, Number(document.getElementById('billingModalGovtInp')?.value) || 0);
                const opUid = localStorage.getItem('eseva_operator_uid') || '';
                saveBtn.disabled = true;
                try {
                    const res = await fetch(`/api/drafts/${encodeURIComponent(draftKey)}/desk-update`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            ...(opUid ? { 'x-operator-uid': opUid } : {})
                        },
                        body: JSON.stringify({
                            billing: { chargedAmount: charged, govtCost: govt },
                            operatorUid: opUid
                        })
                    });
                    const data = await res.json();
                    if (res.ok && data.success) {
                        draft.billing = data.billing || { chargedAmount: charged, govtCost: govt, updatedAt: new Date().toISOString() };
                        modal.style.display = 'none';
                        if (typeof renderOperatorDrafts === 'function') renderOperatorDrafts();
                        if (typeof showInAppToast === 'function') showInAppToast(`✅ கட்டணம் சேமிக்கப்பட்டது (${formatInr(charged)})`);
                    }
                } catch (_) {
                } finally {
                    saveBtn.disabled = false;
                }
            };
        }
    }

    function openServiceFeeDefaultsModal() {
        const rates = getServiceFeeRates();
        let modal = document.getElementById('esevaServiceRatesModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'esevaServiceRatesModal';
            modal.style.cssText = 'display:none; position:fixed; inset:0; z-index:10016; background:rgba(15,23,42,0.52); backdrop-filter:blur(2px); align-items:center; justify-content:center; padding:16px;';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            document.body.appendChild(modal);
        }

        const rowsHtml = Object.entries(rates).map(([k, r]) => `
            <div style="display:grid; grid-template-columns:1fr 90px 90px; gap:8px; align-items:center; padding:6px 0; border-bottom:1px solid #f4f4f5;">
                <span style="font-size:12px; font-weight:600; color:#18181b;">${r.label}</span>
                <input type="number" min="0" step="10" data-rate-key="${k}" data-rate-col="charged" value="${r.charged}" style="height:32px;padding:0 8px;border:1px solid #d4d4d8;border-radius:7px;font-size:12px;font-weight:700;text-align:right;box-sizing:border-box;">
                <input type="number" min="0" step="10" data-rate-key="${k}" data-rate-col="govt" value="${r.govt}" style="height:32px;padding:0 8px;border:1px solid #d4d4d8;border-radius:7px;font-size:12px;font-weight:700;text-align:right;box-sizing:border-box;">
            </div>
        `).join('');

        modal.innerHTML = `
            <div style="width:100%; max-width:480px; max-height:85vh; display:flex; flex-direction:column; background:#ffffff; border-radius:14px; border:1px solid #e4e4e7; overflow:hidden; box-shadow:0 18px 42px rgba(15,23,42,0.24);">
                <div style="padding:13px 16px; border-bottom:1px solid #f4f4f5; display:flex; justify-content:space-between; align-items:center;">
                    <div>
                        <div style="font-size:13.5px; font-weight:800; color:#111827;">சேவை கட்டண அமைப்பு (₹)</div>
                        <div style="font-size:11px; color:#71717a; margin-top:2px;">ஒருமுறை செட் செய்தால் ஒவ்வொரு விண்ணப்பத்திற்கும் தானாகக் கணக்கிடும்</div>
                    </div>
                    <button type="button" onclick="document.getElementById('esevaServiceRatesModal').style.display='none'" style="width:28px;height:28px;border-radius:7px;border:1px solid #e4e4e7;background:#fff;color:#52525b;cursor:pointer;"><i class="fa-solid fa-xmark"></i></button>
                </div>
                <div style="padding:10px 16px 0; display:grid; grid-template-columns:1fr 90px 90px; gap:8px; font-size:11px; font-weight:700; color:#71717a;">
                    <span>அரசு சேவை</span>
                    <span style="text-align:right;">கட்டணம் (₹)</span>
                    <span style="text-align:right;">அரசு செலவு (₹)</span>
                </div>
                <div style="padding:6px 16px 12px; overflow-y:auto; flex:1;">
                    ${rowsHtml}
                </div>
                <div style="padding:11px 16px; border-top:1px solid #f4f4f5; display:flex; justify-content:flex-end; gap:8px;">
                    <button type="button" onclick="document.getElementById('esevaServiceRatesModal').style.display='none'" style="height:34px;padding:0 14px;border-radius:8px;border:1px solid #d4d4d8;background:#fff;color:#3f3f46;font-size:12px;font-weight:700;cursor:pointer;">மூடு</button>
                    <button type="button" id="btnSaveServiceRates" style="height:34px;padding:0 18px;border-radius:8px;border:none;background:#059669;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">சேமி</button>
                </div>
            </div>
        `;
        modal.style.display = 'flex';
        const saveBtn = document.getElementById('btnSaveServiceRates');
        if (saveBtn) {
            saveBtn.onclick = () => {
                const updated = getServiceFeeRates();
                modal.querySelectorAll('input[data-rate-key]').forEach(inp => {
                    const k = inp.getAttribute('data-rate-key');
                    const col = inp.getAttribute('data-rate-col');
                    if (updated[k] && (col === 'charged' || col === 'govt')) {
                        updated[k][col] = Math.max(0, Number(inp.value) || 0);
                    }
                });
                saveServiceFeeRates(updated);
                modal.style.display = 'none';
                if (typeof renderOperatorDrafts === 'function') renderOperatorDrafts();
                if (typeof showInAppToast === 'function') showInAppToast('✅ சேவை கட்டணங்கள் சேமிக்கப்பட்டன!');
            };
        }
    }

    window.setOperatorAccountsPeriod = setAccountsPeriod;
    window.renderOperatorAccountsBar = renderOperatorAccountsBar;
    window.getEffectiveDraftBilling = getEffectiveDraftBilling;
    window.markCustomerDraftCompleted = markCustomerDraftCompleted;
    window.openDraftBillingModal = openDraftBillingModal;
    window.openServiceFeeDefaultsModal = openServiceFeeDefaultsModal;
})();
