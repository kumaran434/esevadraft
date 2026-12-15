// =========================================================================
// public/js/modules/express_checklist_lab.js
//
// FOUNDER-ONLY ISOLATED SANDBOX: "⚡ Express Smart Checklist + Bulk Upload Lab"
// -----------------------------------------------------------------------------
// - 100% isolated from existing Chat & Service Cartridges (zero interference!).
// - Strictly hidden unless backend verifies Founder PC (loopback) + Founder UID.
// - Never visible to Suman or any other franchise operator / public web user.
// - Can be removed cleanly in 1 minute without affecting any existing app feature.
// =========================================================================

(function initFounderExpressChecklistLab() {
    let labEnabled = false;
    let labState = createEmptyLabState();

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

    function createEmptyLabState() {
        return {
            checklist: {
                headPhoto: { done: false, fileName: '', webUrl: '' },
                aadhaarMembers: { done: false, count: 0 },
                residenceProof: { done: false, type: '', typeTam: '', fileName: '', webUrl: '' }
            },
            headIndex: 0,
            members: [],
            address: {
                doorNo: '', streetTam: '', streetEng: '', areaTam: '', areaEng: '',
                village: '', villageTam: '', taluk: '', talukTam: '', district: '', districtTam: '', pincode: ''
            },
            gasDetails: { hasGas: false },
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
        modal.style.cssText = 'display:none; position:fixed; inset:0; z-index:9997; background:rgba(15,23,42,0.72); backdrop-filter:blur(4px); align-items:center; justify-content:center; padding:16px;';
        modal.onclick = (e) => { if (e.target === modal) window.closeExpressLabModal(); };
        modal.innerHTML = `
            <div style="width:100%; max-width:920px; max-height:90vh; background:#ffffff; border-radius:18px; overflow:hidden; display:flex; flex-direction:column; box-shadow:0 24px 64px rgba(0,0,0,0.4);">
                <div style="background:linear-gradient(135deg,#0f172a 0%,#1e1b4b 100%); color:#ffffff; padding:14px 18px; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                    <div style="display:flex; align-items:center; gap:10px;">
                        <span style="width:34px; height:34px; border-radius:10px; background:rgba(168,85,247,0.28); border:1px solid rgba(192,132,252,0.55); display:inline-flex; align-items:center; justify-content:center; font-size:16px;">⚡</span>
                        <div>
                            <div style="font-size:15px; font-weight:800;">Express Smart Checklist Lab — புதிய ரேஷன் கார்டு (Founder சோதனை மட்டும்)</div>
                            <div style="font-size:11px; color:#c4b5fd; font-weight:600;">100% தனிமைப்படுத்தப்பட்ட சோதனைப் பக்கம் • உங்கள் Admin கணக்கிற்கு மட்டுமே தெரியும்</div>
                        </div>
                    </div>
                    <div style="display:flex; align-items:center; gap:8px;">
                        <button type="button" onclick="window.resetExpressLabState()" style="height:31px; padding:0 11px; border-radius:8px; border:1px solid rgba(192,132,252,0.45); background:rgba(255,255,255,0.08); color:#f3e8ff; font-size:11.5px; font-weight:700; cursor:pointer;">🔄 புதியதாகத் தொடங்கு</button>
                        <button type="button" onclick="window.closeExpressLabModal()" style="width:31px; height:31px; border-radius:8px; border:none; background:rgba(239,68,68,0.25); color:#fecaca; font-size:15px; font-weight:800; cursor:pointer;">✕</button>
                    </div>
                </div>

                <div id="expressLabScrollBody" style="padding:16px 18px; overflow-y:auto; flex:1; background:#f8fafc;"></div>

                <div style="padding:12px 18px; background:#ffffff; border-top:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                    <div id="expressLabFooterStatus" style="font-size:12px; font-weight:700; color:#475569;"></div>
                    <div style="display:flex; gap:8px;">
                        <button type="button" onclick="window.closeExpressLabModal()" style="height:38px; padding:0 14px; border-radius:9px; border:1.5px solid #cbd5e1; background:#ffffff; color:#334155; font-size:12.5px; font-weight:700; cursor:pointer;">மூடு</button>
                        <button type="button" id="btnExpressLabCreateDraft" onclick="window.saveExpressLabToDraftAndOpenEdit()" style="height:38px; padding:0 18px; border-radius:9px; border:none; background:linear-gradient(135deg,#10b981,#059669); color:#ffffff; font-size:13px; font-weight:800; cursor:pointer; box-shadow:0 4px 12px rgba(16,185,129,0.35);">✅ வரைவாகச் சேமித்து Edit / Submit திற</button>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        return modal;
    }

    function renderLabBody() {
        const body = document.getElementById('expressLabScrollBody');
        if (!body) return;

        const cl = labState.checklist;
        const tick = (done) => done
            ? '<span style="display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:999px;background:#16a34a;color:#fff;font-size:11px;font-weight:900;">✓</span>'
            : '<span style="display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:999px;background:#fef2f2;border:1.5px solid #f87171;color:#dc2626;font-size:11px;font-weight:900;">!</span>';

        const memberRowsHtml = labState.members.length === 0
            ? '<div style="text-align:center;padding:20px;color:#64748b;font-size:12.5px;">மேலே உள்ள பெட்டியில் வாடிக்கையாளரின் ஆவணங்களை ஒன்றாகப் போட்டவுடன் குடும்ப உறுப்பினர்கள் இங்கே தானாக அடுக்கப்படுவார்கள்.</div>'
            : labState.members.map((m, idx) => {
                const isHead = idx === labState.headIndex;
                const relSelect = isHead
                    ? '<span style="display:inline-block;padding:4px 9px;border-radius:999px;background:#fef3c7;color:#92400e;font-size:11px;font-weight:800;">👑 குடும்பத் தலைவர்</span>'
                    : `<select onchange="window.__expressLabUpdateMember(${idx}, 'relationshipTam', this.value)" style="height:30px;padding:0 6px;border:1.5px solid #cbd5e1;border-radius:7px;font-size:11.5px;font-weight:700;background:#fff;">
                        ${REL_OPTIONS.map(o => `<option value="${esc(o.tam)}" ${m.relationshipTam === o.tam ? 'selected' : ''}>${esc(o.tam)} (${esc(o.eng)})</option>`).join('')}
                       </select>`;

                return `
                    <div style="background:${isHead ? '#fffbeb' : '#ffffff'}; border:1.5px solid ${isHead ? '#f59e0b' : '#e2e8f0'}; border-radius:11px; padding:10px 12px; margin-bottom:8px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:7px;">
                            <label style="display:inline-flex; align-items:center; gap:6px; font-size:12px; font-weight:800; color:${isHead ? '#92400e' : '#334155'}; cursor:pointer;">
                                <input type="radio" name="expressLabHeadRadio" ${isHead ? 'checked' : ''} onchange="window.__expressLabSetHead(${idx})">
                                ${isHead ? '👑 குடும்பத் தலைவர் (Head)' : 'இவரைக் குடும்பத் தலைவராக்கு'}
                            </label>
                            <div style="display:flex; align-items:center; gap:8px;">
                                ${relSelect}
                                <button type="button" onclick="window.__expressLabRemoveMember(${idx})" title="உறுப்பினரை நீக்கு" style="height:26px;padding:0 8px;border-radius:6px;border:1px solid #fecaca;background:#fff;color:#dc2626;font-size:11px;font-weight:700;cursor:pointer;">🗑️</button>
                            </div>
                        </div>
                        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(150px, 1fr)); gap:7px;">
                            <input type="text" value="${esc(m.nameTam)}" placeholder="பெயர் (தமிழ்)" oninput="window.__expressLabUpdateMember(${idx}, 'nameTam', this.value)" style="height:32px;padding:0 8px;border:1px solid #cbd5e1;border-radius:7px;font-size:12px;font-weight:600;">
                            <input type="text" value="${esc(m.nameEng)}" placeholder="Name (English)" oninput="window.__expressLabUpdateMember(${idx}, 'nameEng', this.value)" style="height:32px;padding:0 8px;border:1px solid #cbd5e1;border-radius:7px;font-size:12px;font-weight:600;">
                            <input type="text" value="${esc(m.dob)}" placeholder="பிறந்த தேதி (DD/MM/YYYY)" oninput="window.__expressLabUpdateMember(${idx}, 'dob', this.value)" style="height:32px;padding:0 8px;border:1px solid #cbd5e1;border-radius:7px;font-size:12px;">
                            <select onchange="window.__expressLabUpdateMember(${idx}, 'gender', this.value)" style="height:32px;padding:0 8px;border:1px solid #cbd5e1;border-radius:7px;font-size:12px;background:#fff;">
                                <option value="Female" ${m.gender === 'Female' ? 'selected' : ''}>பெண் (Female)</option>
                                <option value="Male" ${m.gender !== 'Female' ? 'selected' : ''}>ஆண் (Male)</option>
                            </select>
                            <input type="text" value="${esc(m.aadhaarNumber)}" placeholder="12-இலக்க ஆதார்" oninput="window.__expressLabUpdateMember(${idx}, 'aadhaarNumber', this.value)" style="height:32px;padding:0 8px;border:1px solid #cbd5e1;border-radius:7px;font-size:12px;font-family:monospace;">
                        </div>
                    </div>
                `;
            }).join('');

        const addr = labState.address;
        const unrecognizedHtml = labState.unrecognizedFiles.length > 0
            ? `<div style="background:#fef2f2;border:1.5px solid #fca5a5;border-radius:10px;padding:9px 12px;margin-bottom:12px;font-size:12px;color:#991b1b;">
                <strong>⚠️ அடையாளம் காண முடியாத ஆவணங்கள்:</strong>
                ${labState.unrecognizedFiles.map(u => `<div>• ${esc(u.fileName)} — ${esc(u.feedbackTamil)}</div>`).join('')}
               </div>`
            : '';

        body.innerHTML = `
            <!-- Zone 1: Live Smart Checklist -->
            <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:10px; margin-bottom:12px;">
                <div style="background:#ffffff; border:1.5px solid ${cl.headPhoto.done ? '#86efac' : '#fecaca'}; border-radius:11px; padding:10px 12px; display:flex; align-items:center; gap:9px;">
                    ${tick(cl.headPhoto.done)}
                    <div style="min-width:0;">
                        <div style="font-size:12px; font-weight:800; color:#0f172a;">1. பாஸ்போர்ட் போட்டோ</div>
                        <div style="font-size:11px; color:${cl.headPhoto.done ? '#15803d' : '#b91c1c'}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                            ${cl.headPhoto.done ? `✅ ${esc(cl.headPhoto.fileName)}` : 'இன்னும் பதிவேற்றவில்லை'}
                        </div>
                    </div>
                </div>
                <div style="background:#ffffff; border:1.5px solid ${cl.aadhaarMembers.done ? '#86efac' : '#fecaca'}; border-radius:11px; padding:10px 12px; display:flex; align-items:center; gap:9px;">
                    ${tick(cl.aadhaarMembers.done)}
                    <div style="min-width:0;">
                        <div style="font-size:12px; font-weight:800; color:#0f172a;">2. குடும்ப ஆதார் அட்டைகள்</div>
                        <div style="font-size:11px; color:${cl.aadhaarMembers.done ? '#15803d' : '#b91c1c'};">
                            ${cl.aadhaarMembers.done ? `✅ ${cl.aadhaarMembers.count} உறுப்பினர்கள் கண்டறியப்பட்டனர்` : 'இன்னும் பதிவேற்றவில்லை'}
                        </div>
                    </div>
                </div>
                <div style="background:#ffffff; border:1.5px solid ${cl.residenceProof.done ? '#86efac' : '#fecaca'}; border-radius:11px; padding:10px 12px; display:flex; align-items:center; gap:9px;">
                    ${tick(cl.residenceProof.done)}
                    <div style="min-width:0;">
                        <div style="font-size:12px; font-weight:800; color:#0f172a;">3. குடியிருப்புச் சான்று</div>
                        <div style="font-size:11px; color:${cl.residenceProof.done ? '#15803d' : '#b91c1c'}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                            ${cl.residenceProof.done ? `✅ ${esc(cl.residenceProof.typeTam)}` : 'வாடகை / EB / கேஸ் / வரி'}
                        </div>
                    </div>
                </div>
            </div>

            <!-- Zone 2: 1-Click Bulk Drop Zone -->
            <div id="expressLabDropZone" onclick="document.getElementById('expressLabFileInput').click()" style="background:linear-gradient(135deg,#f5f3ff 0%,#eff6ff 100%); border:2px dashed #8b5cf6; border-radius:14px; padding:18px; text-align:center; cursor:pointer; margin-bottom:14px; transition:all 0.2s;">
                <input type="file" id="expressLabFileInput" multiple accept="image/*,.pdf" style="display:none;" onchange="window.__expressLabHandleFiles(this.files)">
                <div style="font-size:24px; margin-bottom:4px;">📂⚡</div>
                <div style="font-size:13.5px; font-weight:800; color:#4c1d95;">அனைத்து ஆவணங்களையும் ஒரே நேரத்தில் தேர்ந்தெடுக்க கிளிக் செய்யவும் (அல்லது இங்கே இழுத்துப் போடவும்)</div>
                <div style="font-size:11.5px; color:#5b21b6; margin-top:3px;">பாஸ்போர்ட் போட்டோ + குடும்ப உறுப்பினர்களின் ஆதார் + வாடகை ஒப்பந்தம் / EB / கேஸ் புக் — அனைத்தையும் ஒன்றாகப் போடலாம்!</div>
                <div id="expressLabUploadProgress" style="margin-top:8px; font-size:12px; font-weight:800; color:#0369a1;"></div>
            </div>

            ${unrecognizedHtml}

            <!-- Zone 3: 5-Second Human Confirmation (Head + Relations + Mobile + Address) -->
            <div style="background:#ffffff; border:1.5px solid #e2e8f0; border-radius:12px; padding:12px 14px; margin-bottom:12px;">
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; flex-wrap:wrap; gap:8px;">
                    <div style="font-size:13px; font-weight:800; color:#0f172a;">👨‍👩‍👧‍👦 குடும்ப உறுப்பினர்கள் & தலைவர் உறுதிப்படுத்தல் (1-கிளிக்கில் தலைவரை மாற்றலாம்)</div>
                    <div style="display:flex; align-items:center; gap:6px;">
                        <label style="font-size:12px; font-weight:800; color:${labState.mobileNumber.length === 10 ? '#065f46' : '#dc2626'};">📱 மொபைல் எண் *:</label>
                        <input type="text" maxlength="10" value="${esc(labState.mobileNumber)}" placeholder="10-இலக்க எண்" oninput="window.__expressLabSetMobile(this.value)" style="width:130px; height:32px; padding:0 9px; border:2px solid ${labState.mobileNumber.length === 10 ? '#10b981' : '#f59e0b'}; border-radius:8px; font-size:12.5px; font-weight:800; font-family:monospace;">
                    </div>
                </div>
                ${memberRowsHtml}
            </div>

            <div style="background:#ffffff; border:1.5px solid #e2e8f0; border-radius:12px; padding:12px 14px;">
                <div style="font-size:13px; font-weight:800; color:#0f172a; margin-bottom:8px;">🏠 முகவரி விவரங்கள் (AI பிரித்தெடுத்தது — தேவைப்பட்டால் திருத்தலாம்)</div>
                <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(160px, 1fr)); gap:8px;">
                    <input type="text" value="${esc(addr.doorNo)}" placeholder="கதவு எண் (Door No)" oninput="window.__expressLabUpdateAddr('doorNo', this.value)" style="height:32px;padding:0 8px;border:1px solid #cbd5e1;border-radius:7px;font-size:12px;">
                    <input type="text" value="${esc(addr.streetTam)}" placeholder="தெருப் பெயர் (தமிழ்)" oninput="window.__expressLabUpdateAddr('streetTam', this.value)" style="height:32px;padding:0 8px;border:1px solid #cbd5e1;border-radius:7px;font-size:12px;">
                    <input type="text" value="${esc(addr.streetEng)}" placeholder="Street (English)" oninput="window.__expressLabUpdateAddr('streetEng', this.value)" style="height:32px;padding:0 8px;border:1px solid #cbd5e1;border-radius:7px;font-size:12px;">
                    <input type="text" value="${esc(addr.areaTam)}" placeholder="பகுதி / ஊர் (தமிழ்)" oninput="window.__expressLabUpdateAddr('areaTam', this.value)" style="height:32px;padding:0 8px;border:1px solid #cbd5e1;border-radius:7px;font-size:12px;">
                    <input type="text" value="${esc(addr.village)}" placeholder="கிராமம் (Village)" oninput="window.__expressLabUpdateAddr('village', this.value)" style="height:32px;padding:0 8px;border:1px solid #cbd5e1;border-radius:7px;font-size:12px;">
                    <input type="text" value="${esc(addr.taluk)}" placeholder="வட்டம் (Taluk)" oninput="window.__expressLabUpdateAddr('taluk', this.value)" style="height:32px;padding:0 8px;border:1px solid #cbd5e1;border-radius:7px;font-size:12px;">
                    <input type="text" value="${esc(addr.district)}" placeholder="மாவட்டம் (District)" oninput="window.__expressLabUpdateAddr('district', this.value)" style="height:32px;padding:0 8px;border:1px solid #cbd5e1;border-radius:7px;font-size:12px;">
                    <input type="text" value="${esc(addr.pincode)}" placeholder="பின்கோடு (Pincode)" oninput="window.__expressLabUpdateAddr('pincode', this.value)" style="height:32px;padding:0 8px;border:1px solid #cbd5e1;border-radius:7px;font-size:12px;font-family:monospace;">
                </div>
            </div>
        `;

        // Bind drag & drop cleanly
        const dz = document.getElementById('expressLabDropZone');
        if (dz) {
            dz.ondragover = (e) => { e.preventDefault(); dz.style.background = '#ede9fe'; };
            dz.ondragleave = () => { dz.style.background = 'linear-gradient(135deg,#f5f3ff 0%,#eff6ff 100%)'; };
            dz.ondrop = (e) => {
                e.preventDefault();
                dz.style.background = 'linear-gradient(135deg,#f5f3ff 0%,#eff6ff 100%)';
                if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    window.__expressLabHandleFiles(e.dataTransfer.files);
                }
            };
        }
    }

    window.__expressLabHandleFiles = async function (fileList) {
        const files = Array.from(fileList || []);
        if (files.length === 0) return;
        const uid = getFounderUid();
        const prog = document.getElementById('expressLabUploadProgress');
        if (prog) prog.textContent = `🔍 ${files.length} ஆவணங்கள் AI-ஆல் ஒரே நேரத்தில் பகுப்பாய்வு செய்யப்படுகின்றன...`;

        try {
            const fd = new FormData();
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

            // Merge newly analyzed items smoothly into existing labState (allows incremental drops!)
            if (data.checklist?.headPhoto?.done) labState.checklist.headPhoto = data.checklist.headPhoto;
            if (data.checklist?.residenceProof?.done) {
                labState.checklist.residenceProof = data.checklist.residenceProof;
                labState.gasDetails = data.gasDetails || { hasGas: false };
            }
            if (Array.isArray(data.members) && data.members.length > 0) {
                for (const m of data.members) {
                    const dup = m.aadhaarNumber && labState.members.some(x => x.aadhaarNumber === m.aadhaarNumber);
                    if (!dup) labState.members.push(m);
                }
                if (labState.members.length === data.members.length && typeof data.suggestedHeadIdx === 'number') {
                    labState.headIndex = data.suggestedHeadIdx;
                }
                labState.checklist.aadhaarMembers = { done: labState.members.length > 0, count: labState.members.length };
            }
            if (data.address) {
                for (const [k, v] of Object.entries(data.address)) {
                    if (v && !labState.address[k]) labState.address[k] = v;
                }
            }
            labState.unrecognizedFiles = data.unrecognizedFiles || [];
            renderLabBody();
            const footer = document.getElementById('expressLabFooterStatus');
            if (footer) footer.textContent = `✅ ${files.length} ஆவணங்கள் படிக்கப்பட்டன — சரிபார்த்து கீழே கிளிக் செய்யவும்!`;
        } catch (err) {
            if (prog) prog.textContent = `⚠️ பிழை: ${err.message}`;
        }
    };

    window.__expressLabSetHead = function (idx) {
        labState.headIndex = idx;
        renderLabBody();
    };
    window.__expressLabRemoveMember = function (idx) {
        labState.members.splice(idx, 1);
        if (labState.headIndex >= labState.members.length) labState.headIndex = 0;
        labState.checklist.aadhaarMembers = { done: labState.members.length > 0, count: labState.members.length };
        renderLabBody();
    };
    window.__expressLabUpdateMember = function (idx, key, val) {
        if (!labState.members[idx]) return;
        labState.members[idx][key] = val;
        if (key === 'relationshipTam') {
            const match = REL_OPTIONS.find(o => o.tam === val);
            labState.members[idx].relationshipEng = match ? match.eng : val;
        }
        if (key === 'gender') {
            labState.members[idx].genderTam = val === 'Female' ? 'பெண்' : 'ஆண்';
        }
    };
    window.__expressLabUpdateAddr = function (key, val) {
        labState.address[key] = val;
    };
    window.__expressLabSetMobile = function (val) {
        labState.mobileNumber = String(val || '').replace(/\D/g, '').slice(0, 10);
    };

    window.resetExpressLabState = function () {
        labState = createEmptyLabState();
        renderLabBody();
        const footer = document.getElementById('expressLabFooterStatus');
        if (footer) footer.textContent = '';
    };

    window.saveExpressLabToDraftAndOpenEdit = async function () {
        const footer = document.getElementById('expressLabFooterStatus');
        const btn = document.getElementById('btnExpressLabCreateDraft');
        if (labState.mobileNumber.length !== 10) {
            if (footer) footer.innerHTML = '<span style="color:#dc2626;">⚠️ முதலில் வாடிக்கையாளரின் 10-இலக்க மொபைல் எண்ணை உள்ளிடவும்!</span>';
            return;
        }
        if (labState.members.length === 0) {
            if (footer) footer.innerHTML = '<span style="color:#dc2626;">⚠️ குறைந்தது ஒரு குடும்ப உறுப்பினர் ஆதாரையாவது பதிவேற்றவும்!</span>';
            return;
        }

        if (btn) btn.disabled = true;
        if (footer) footer.textContent = '⏳ வரைவு சேமிக்கப்படுகிறது...';
        try {
            const uid = getFounderUid();
            const res = await fetch('/api/express-lab/create-draft', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'x-operator-uid': uid },
                body: JSON.stringify({
                    mobileNumber: labState.mobileNumber,
                    headIndex: labState.headIndex,
                    headPhotoUrl: labState.checklist.headPhoto.webUrl || '',
                    members: labState.members,
                    address: labState.address,
                    residenceProof: labState.checklist.residenceProof.done ? labState.checklist.residenceProof : null,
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
        renderLabBody();
    };

    window.closeExpressLabModal = function () {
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
