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
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:4px;">
                        <button type="button" onclick="window.printCustomerBillingReceipt && window.printCustomerBillingReceipt('${String(draftKey).replace(/'/g, "\\'")}')" style="height:35px;padding:0 12px;border-radius:8px;border:1px solid #d4d4d8;background:#fafafa;color:#18181b;font-size:12px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:5px;">
                            <i class="fa-solid fa-print" style="font-size:11px;"></i> ரசீது பிரிண்ட்
                        </button>
                        <div style="display:flex; gap:8px;">
                            <button type="button" onclick="document.getElementById('esevaDraftBillingModal').style.display='none'" style="height:35px;padding:0 14px;border-radius:8px;border:1px solid #d4d4d8;background:#fff;color:#3f3f46;font-size:12px;font-weight:700;cursor:pointer;">மூடு</button>
                            <button type="button" id="btnSaveDraftBilling" style="height:35px;padding:0 18px;border-radius:8px;border:none;background:#059669;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">சேமி</button>
                        </div>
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

    const QUICK_WALKIN_SERVICES = [
        { label: 'PVC Card Print', charged: 50, govt: 10 },
        { label: 'Passport Photo', charged: 60, govt: 10 },
        { label: 'Aadhaar / PAN Print', charged: 40, govt: 5 },
        { label: 'Xerox / Print', charged: 20, govt: 5 },
        { label: 'Income / Community Cert', charged: 120, govt: 60 },
        { label: 'Ration Card Service', charged: 100, govt: 0 }
    ];

    function printCustomerBillingReceipt(draftKey) {
        const list = window.allOperatorDrafts || [];
        const draft = list.find(d => (d.draftId || d.mobileNumber) === draftKey);
        if (!draft) return;
        const bill = getEffectiveDraftBilling(draft);
        const shopName = (document.getElementById('authProfileName')?.textContent || 'eSeva Center').trim();
        const rawSub = String(draft.subService || '');
        const svc = rawSub.startsWith('MANUAL:') ? rawSub.slice(7).trim() : (draft.serviceName || 'e-Seva Service');
        const mob = /^\d{10}$/.test(String(draft.mobileNumber || '').replace(/\D/g, '')) ? String(draft.mobileNumber).replace(/\D/g, '') : '';
        const dtStr = new Date(draft.submittedAt || draft.lastUpdated || Date.now()).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        const win = window.open('', '_blank', 'width=420,height=560');
        if (!win) return;
        const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Receipt</title><style>body{font-family:system-ui,Segoe UI,sans-serif;padding:18px;color:#111827;max-width:320px;margin:0 auto}h3{margin:0;text-align:center;font-size:16px}.sub{text-align:center;font-size:11px;color:#64748b;margin-top:2px}hr{border:none;border-top:1px dashed #cbd5e1;margin:12px 0}.row{display:flex;justify-content:space-between;font-size:12.5px;margin:6px 0}.tot{font-size:16px;font-weight:800;border-top:1.5px solid #111827;padding-top:8px;margin-top:10px}@media print{button{display:none}}</style></head><body><h3>${esc(shopName)}</h3><div class="sub">Customer Receipt • ${esc(dtStr)}</div><hr><div class="row"><span>Customer</span><b>${esc(draft.name || 'Walk-in Customer')}</b></div>${mob ? `<div class="row"><span>Mobile</span><b>+91 ${esc(mob)}</b></div>` : ''}<div class="row"><span>Service</span><b>${esc(svc)}</b></div>${draft.applicationNumber ? `<div class="row"><span>Ref No</span><b>${esc(draft.applicationNumber)}</b></div>` : ''}<div class="row tot"><span>Total Paid</span><span>₹${bill.chargedAmount}</span></div><hr><div class="sub">Thank you! • Powered by eSevaDraft</div><div style="text-align:center;margin-top:14px"><button onclick="window.print()" style="padding:8px 18px;background:#111827;color:#fff;border:none;border-radius:7px;font-weight:700;cursor:pointer">Print Receipt</button></div></body></html>`);
        win.document.close();
        setTimeout(() => { try { win.print(); } catch (_) {} }, 250);
    }

    function openManualCustomerBillingModal() {
        let modal = document.getElementById('esevaManualCustomerModal');
        if (!modal) {
            modal = document.createElement('div');
            modal.id = 'esevaManualCustomerModal';
            modal.style.cssText = 'display:none; position:fixed; inset:0; z-index:10017; background:rgba(15,23,42,0.52); backdrop-filter:blur(2px); align-items:center; justify-content:center; padding:16px;';
            modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
            document.body.appendChild(modal);
        }

        const chipsHtml = QUICK_WALKIN_SERVICES.map((s, idx) =>
            `<button type="button" class="manual-svc-chip" data-idx="${idx}" style="height:28px;padding:0 10px;border-radius:7px;border:1px solid #e4e4e7;background:#fafafa;color:#18181b;font-size:11.5px;font-weight:700;cursor:pointer;">${s.label}</button>`
        ).join('');

        modal.innerHTML = `
            <div style="width:100%; max-width:440px; background:#ffffff; border-radius:14px; border:1px solid #e4e4e7; overflow:hidden; box-shadow:0 18px 44px rgba(15,23,42,0.24);">
                <div style="padding:13px 16px; border-bottom:1px solid #f4f4f5; display:flex; justify-content:space-between; align-items:center;">
                    <div style="font-size:14px; font-weight:800; color:#111827; display:flex; align-items:center; gap:7px;">
                        <i class="fa-solid fa-user-plus" style="color:#059669;"></i> <span>புதிய வாடிக்கையாளர் &amp; பில்</span>
                    </div>
                    <button type="button" onclick="document.getElementById('esevaManualCustomerModal').style.display='none'" style="width:28px;height:28px;border-radius:7px;border:1px solid #e4e4e7;background:#fff;color:#52525b;cursor:pointer;"><i class="fa-solid fa-xmark"></i></button>
                </div>
                <div style="padding:15px 16px; display:flex; flex-direction:column; gap:11px;">
                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                        <div>
                            <label style="display:block;font-size:11.5px;font-weight:700;color:#3f3f46;margin-bottom:4px;">வாடிக்கையாளர் பெயர்</label>
                            <input type="text" id="mcNameInp" placeholder="e.g. Rajesh K" style="width:100%;height:36px;padding:0 11px;border:1px solid #d4d4d8;border-radius:8px;font-size:13px;font-weight:700;color:#111827;box-sizing:border-box;">
                        </div>
                        <div>
                            <label style="display:block;font-size:11.5px;font-weight:700;color:#3f3f46;margin-bottom:4px;">மொபைல் எண் (விருப்பம்)</label>
                            <input type="tel" id="mcMobileInp" maxlength="10" placeholder="9876543210" style="width:100%;height:36px;padding:0 11px;border:1px solid #d4d4d8;border-radius:8px;font-size:13px;font-weight:700;color:#111827;box-sizing:border-box;">
                        </div>
                    </div>

                    <div>
                        <label style="display:block;font-size:11.5px;font-weight:700;color:#3f3f46;margin-bottom:5px;">சேவை</label>
                        <div style="display:flex; flex-wrap:wrap; gap:5px; margin-bottom:7px;">${chipsHtml}</div>
                        <input type="text" id="mcServiceInp" value="PVC Card Print" placeholder="PVC Card / Passport Photo / Income Cert..." style="width:100%;height:36px;padding:0 11px;border:1px solid #d4d4d8;border-radius:8px;font-size:12.5px;font-weight:700;color:#111827;box-sizing:border-box;">
                    </div>

                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
                        <div>
                            <label style="display:block;font-size:11.5px;font-weight:700;color:#3f3f46;margin-bottom:4px;">வாங்கிய கட்டணம் (₹)</label>
                            <input type="number" id="mcChargedInp" min="0" step="10" value="50" style="width:100%;height:36px;padding:0 11px;border:1px solid #d4d4d8;border-radius:8px;font-size:14px;font-weight:800;color:#111827;box-sizing:border-box;">
                        </div>
                        <div>
                            <label style="display:block;font-size:11.5px;font-weight:700;color:#3f3f46;margin-bottom:4px;">செலவு (₹)</label>
                            <input type="number" id="mcCostInp" min="0" step="5" value="10" style="width:100%;height:36px;padding:0 11px;border:1px solid #d4d4d8;border-radius:8px;font-size:14px;font-weight:800;color:#52525b;box-sizing:border-box;">
                        </div>
                    </div>

                    <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; align-items:end;">
                        <div>
                            <label style="display:block;font-size:11.5px;font-weight:700;color:#3f3f46;margin-bottom:4px;">நிலை</label>
                            <div style="display:inline-flex; background:#f4f4f5; padding:3px; border-radius:8px; border:1px solid #e4e4e7; width:100%; box-sizing:border-box;">
                                <button type="button" id="mcStatusCompletedBtn" style="flex:1;height:28px;border:none;border-radius:6px;background:#18181b;color:#fff;font-size:11.5px;font-weight:700;cursor:pointer;">முடிந்தது</button>
                                <button type="button" id="mcStatusPendingBtn" style="flex:1;height:28px;border:none;border-radius:6px;background:transparent;color:#52525b;font-size:11.5px;font-weight:700;cursor:pointer;">நிலுவையில்</button>
                            </div>
                        </div>
                        <div>
                            <label style="display:block;font-size:11.5px;font-weight:700;color:#3f3f46;margin-bottom:4px;">குறிப்பு / பதிவு எண் (விருப்பம்)</label>
                            <input type="text" id="mcRefInp" placeholder="Ref No" style="width:100%;height:34px;padding:0 10px;border:1px solid #d4d4d8;border-radius:8px;font-size:12px;font-weight:600;color:#111827;box-sizing:border-box;">
                        </div>
                    </div>

                    <div style="display:flex; justify-content:space-between; align-items:center; padding:9px 12px; background:#ecfdf5; border:1px solid #d1fae5; border-radius:9px;">
                        <span style="font-size:12px; font-weight:700; color:#047857;">நிகர வருமானம்</span>
                        <span id="mcProfitPreview" style="font-size:16px; font-weight:800; color:#059669;">₹40</span>
                    </div>

                    <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:2px;">
                        <button type="button" onclick="document.getElementById('esevaManualCustomerModal').style.display='none'" style="height:36px;padding:0 14px;border-radius:8px;border:1px solid #d4d4d8;background:#fff;color:#3f3f46;font-size:12px;font-weight:700;cursor:pointer;">மூடு</button>
                        <button type="button" id="btnSaveManualCustomer" style="height:36px;padding:0 20px;border-radius:8px;border:none;background:#059669;color:#fff;font-size:12.5px;font-weight:800;cursor:pointer;display:inline-flex;align-items:center;gap:6px;">
                            <i class="fa-solid fa-check"></i> <span>சேமி</span>
                        </button>
                    </div>
                </div>
            </div>
        `;

        let chosenStatus = 'COMPLETED';
        const chargedEl = modal.querySelector('#mcChargedInp');
        const costEl = modal.querySelector('#mcCostInp');
        const profitEl = modal.querySelector('#mcProfitPreview');
        const svcEl = modal.querySelector('#mcServiceInp');
        const compBtn = modal.querySelector('#mcStatusCompletedBtn');
        const pendBtn = modal.querySelector('#mcStatusPendingBtn');

        const updateProfit = () => {
            const c = Math.max(0, Number(chargedEl.value) || 0);
            const g = Math.max(0, Number(costEl.value) || 0);
            profitEl.textContent = formatInr(Math.max(0, c - g));
        };
        chargedEl.oninput = updateProfit;
        costEl.oninput = updateProfit;

        modal.querySelectorAll('.manual-svc-chip').forEach(btn => {
            btn.onclick = () => {
                const item = QUICK_WALKIN_SERVICES[Number(btn.getAttribute('data-idx'))];
                if (!item) return;
                svcEl.value = item.label;
                chargedEl.value = item.charged;
                costEl.value = item.govt;
                updateProfit();
                modal.querySelectorAll('.manual-svc-chip').forEach(b => {
                    b.style.background = '#fafafa';
                    b.style.color = '#18181b';
                    b.style.borderColor = '#e4e4e7';
                });
                btn.style.background = '#18181b';
                btn.style.color = '#ffffff';
                btn.style.borderColor = '#18181b';
            };
        });

        compBtn.onclick = () => {
            chosenStatus = 'COMPLETED';
            compBtn.style.background = '#18181b'; compBtn.style.color = '#fff';
            pendBtn.style.background = 'transparent'; pendBtn.style.color = '#52525b';
        };
        pendBtn.onclick = () => {
            chosenStatus = 'SUBMITTED';
            pendBtn.style.background = '#18181b'; pendBtn.style.color = '#fff';
            compBtn.style.background = 'transparent'; compBtn.style.color = '#52525b';
        };

        const saveBtn = modal.querySelector('#btnSaveManualCustomer');
        saveBtn.onclick = async () => {
            const nameVal = (modal.querySelector('#mcNameInp')?.value || '').trim();
            if (!nameVal) {
                modal.querySelector('#mcNameInp')?.focus();
                if (typeof showInAppToast === 'function') showInAppToast('Customer name is required / வாடிக்கையாளர் பெயரை உள்ளிடவும்', true);
                return;
            }
            const rawMob = (modal.querySelector('#mcMobileInp')?.value || '').replace(/\D/g, '').slice(-10);
            const svcLabel = (svcEl.value || '').trim() || 'Walk-in Service';
            const charged = Math.max(0, Number(chargedEl.value) || 0);
            const govt = Math.max(0, Number(costEl.value) || 0);
            const refNo = (modal.querySelector('#mcRefInp')?.value || '').trim();
            const ts = Date.now();
            const draftId = `manual_${ts}`;
            const mobileKey = rawMob.length === 10 ? rawMob : `walkin_${ts}`;
            const opUid = localStorage.getItem('eseva_operator_uid') || '';
            const headers = {
                'Content-Type': 'application/json',
                ...(opUid ? { 'x-operator-uid': opUid } : {})
            };

            saveBtn.disabled = true;
            try {
                const saveRes = await fetch('/api/drafts/save', {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({
                        draftId,
                        mobileNumber: mobileKey,
                        operatorUid: opUid || undefined,
                        subService: `MANUAL:${svcLabel}`,
                        applicationNumber: refNo || undefined,
                        intakeState: chosenStatus,
                        step: chosenStatus.toLowerCase(),
                        citizenProfile: {
                            fullNameEng: nameVal,
                            fullNameTam: nameVal,
                            mobileNumber: rawMob.length === 10 ? rawMob : '',
                            subService: `MANUAL:${svcLabel}`
                        }
                    })
                });
                const saveData = await saveRes.json();
                if (!saveRes.ok || !saveData.success) throw new Error(saveData.error || 'Save failed');

                await fetch(`/api/drafts/${encodeURIComponent(saveData.draftId || draftId)}/desk-update`, {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({
                        status: chosenStatus,
                        billing: { chargedAmount: charged, govtCost: govt },
                        operatorUid: opUid || undefined
                    })
                });

                modal.style.display = 'none';
                if (typeof fetchOperatorDrafts === 'function') await fetchOperatorDrafts();
                if (typeof showInAppToast === 'function') {
                    showInAppToast(`✅ ${nameVal} (${formatInr(charged)}) சேமிக்கப்பட்டது!`);
                }
            } catch (err) {
                if (typeof showInAppToast === 'function') showInAppToast(`❌ ${err.message}`, true);
            } finally {
                saveBtn.disabled = false;
            }
        };

        modal.style.display = 'flex';
        setTimeout(() => modal.querySelector('#mcNameInp')?.focus(), 50);
    }

    window.setOperatorAccountsPeriod = setAccountsPeriod;
    window.renderOperatorAccountsBar = renderOperatorAccountsBar;
    window.getEffectiveDraftBilling = getEffectiveDraftBilling;
    window.markCustomerDraftCompleted = markCustomerDraftCompleted;
    window.openDraftBillingModal = openDraftBillingModal;
    window.openServiceFeeDefaultsModal = openServiceFeeDefaultsModal;
    window.openManualCustomerBillingModal = openManualCustomerBillingModal;
    window.printCustomerBillingReceipt = printCustomerBillingReceipt;
})();
