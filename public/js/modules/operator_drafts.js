// eSevaDraft Domain Module: operator_drafts.js

        let allOperatorDrafts = [];
        let currentDraftFilter = 'ALL';
        let __draftFetchSeq = 0;
        const __locallyDeletedDraftKeys = new Map();

        function markUiDraftDeleted(key) {
            if (!key) return;
            __locallyDeletedDraftKeys.set(String(key).trim(), Date.now());
            __draftFetchSeq++;
        }

        function isUiDraftRecentlyDeleted(draft) {
            if (!draft) return false;
            const now = Date.now();
            for (const [k, ts] of __locallyDeletedDraftKeys.entries()) {
                if (now - ts > 60000) __locallyDeletedDraftKeys.delete(k);
            }
            const k1 = String(draft.draftId || '').trim();
            const k2 = String(draft.mobileNumber || '').trim();
            return Boolean((k1 && __locallyDeletedDraftKeys.has(k1)) || (k2 && !k1 && __locallyDeletedDraftKeys.has(k2)));
        }

        let currentDeskViewMode = (function () {
            try { return localStorage.getItem('eseva_desk_view_mode') || 'list'; } catch (_) { return 'list'; }
        })();

        function setOperatorDeskViewMode(mode) {
            currentDeskViewMode = (mode === 'grid') ? 'grid' : 'list';
            try { localStorage.setItem('eseva_desk_view_mode', currentDeskViewMode); } catch (_) {}
            document.querySelectorAll('.desk-view-btn').forEach(btn => {
                btn.classList.toggle('active', btn.getAttribute('data-desk-view') === currentDeskViewMode);
            });
            renderOperatorDrafts();
        }
        window.setOperatorDeskViewMode = setOperatorDeskViewMode;

        async function fetchOperatorDrafts() {
            const authScreen = document.getElementById('authScreen');
            if (authScreen && authScreen.style.display !== 'none') return;
            const role = localStorage.getItem('eseva_user_role') || '';
            if (role !== 'operator' && !isRunningInDesktopApp()) return;

            const mySeq = ++__draftFetchSeq;
            try {
                const opUid = localStorage.getItem('eseva_operator_uid') || '';
                const url = opUid ? `/api/drafts?operatorUid=${encodeURIComponent(opUid)}` : '/api/drafts';
                const headers = opUid ? { 'x-operator-uid': opUid } : {};
                const res = await fetch(url, { headers, cache: 'no-store' });
                const data = await res.json();
                // Discard stale in-flight response if a newer fetch or a delete occurred after this request began
                if (mySeq !== __draftFetchSeq) return;
                allOperatorDrafts = (data.drafts || []).filter(d => !isUiDraftRecentlyDeleted(d));
                window.allOperatorDrafts = allOperatorDrafts;
                renderOperatorDrafts();
            } catch (e) {
                console.error('Failed to load drafts:', e);
            }
        }

        function setDraftFilter(filter, btn) {
            currentDraftFilter = filter;
            document.querySelectorAll('#operatorFilterButtons .filter-pill, #operatorFilterButtonsModal .filter-pill').forEach(b => {
                b.classList.remove('active');
                if (b.getAttribute('onclick') && b.getAttribute('onclick').includes(`'${filter}'`)) {
                    b.classList.add('active');
                }
            });
            renderOperatorDrafts();
        }

        function filterOperatorDrafts(overrideVal) {
            if (typeof overrideVal === 'string') {
                const mainInp = document.getElementById('operatorSearchInput');
                const modalInp = document.getElementById('operatorModalSearchInput');
                if (mainInp && mainInp.value !== overrideVal) mainInp.value = overrideVal;
                if (modalInp && modalInp.value !== overrideVal) modalInp.value = overrideVal;
            }
            renderOperatorDrafts();
        }

        function openOperatorDraftsModal() {
            const modal = document.getElementById('operatorDraftsModal');
            if (modal) {
                modal.style.display = 'flex';
                fetchOperatorDrafts();
                renderOperatorDrafts();
            }
        }

        function closeOperatorDraftsModal() {
            const modal = document.getElementById('operatorDraftsModal');
            if (modal) modal.style.display = 'none';

            const activeCust = (localStorage.getItem('eseva_active_customer_mobile') || '').replace(/\D/g, '').slice(-10);
            const draftList = window.allOperatorDrafts || (typeof allOperatorDrafts !== 'undefined' ? allOperatorDrafts : []);
            if (!activeCust || (Array.isArray(draftList) && !draftList.some(d => (d.mobileNumber || '').replace(/\D/g, '').slice(-10) === activeCust))) {
                if (typeof clearAutomationScreenSession === 'function') {
                    clearAutomationScreenSession();
                } else if (typeof resetIntakeChat === 'function') {
                    resetIntakeChat();
                }
            }
        }

        function renderOperatorDrafts() {
            const grids = [
                document.getElementById('operatorDraftsGrid'),
                document.getElementById('operatorDraftsModalGrid')
            ].filter(Boolean);
            if (grids.length === 0) return;

            const query = (document.getElementById('operatorSearchInput')?.value || '').toLowerCase().trim();

            const isTrashView = currentDraftFilter === 'TRASH';

            let filtered = allOperatorDrafts.filter(d => {
                const isItemTrashed = !!(d.isDeleted || d.status === 'TRASHED');

                // If on Trash tab, ONLY show trashed items
                if (isTrashView) {
                    if (!isItemTrashed) return false;
                } else {
                    // On regular tabs, NEVER show trashed items!
                    if (isItemTrashed) return false;
                }

                const matchQuery = !query || 
                    (d.name && d.name.toLowerCase().includes(query)) || 
                    (d.mobileNumber && d.mobileNumber.includes(query)) ||
                    (d.applicationNumber && d.applicationNumber.includes(query));
                
                let matchFilter = true;
                const isSubmitted = (d.status === 'SUBMITTED' || !!d.applicationNumber);
                const isCompleted = d.status === 'COMPLETED' || d.certificateReady === true || (isSubmitted && !!d.certificateUrl);

                if (currentDraftFilter === 'DRAFTS') {
                    matchFilter = !isSubmitted && !isCompleted;
                } else if (currentDraftFilter === 'SUBMITTED') {
                    matchFilter = isSubmitted && !isCompleted;
                } else if (currentDraftFilter === 'COMPLETED') {
                    matchFilter = isCompleted;
                }

                return matchQuery && matchFilter;
            });

            // Update counts for Desktop and Modal
            const nonTrashedDrafts = allOperatorDrafts.filter(d => !(d.isDeleted || d.status === 'TRASHED'));
            const trashedDrafts = allOperatorDrafts.filter(d => !!(d.isDeleted || d.status === 'TRASHED'));

            const countAll = nonTrashedDrafts.length;
            const countDrafts = nonTrashedDrafts.filter(d => {
                const isSub = (d.status === 'SUBMITTED' || !!d.applicationNumber);
                const isComp = d.status === 'COMPLETED' || d.certificateReady === true || (isSub && !!d.certificateUrl);
                return !isSub && !isComp;
            }).length;
            const countSubmitted = nonTrashedDrafts.filter(d => {
                const isSub = (d.status === 'SUBMITTED' || !!d.applicationNumber);
                const isComp = d.status === 'COMPLETED' || d.certificateReady === true || (isSub && !!d.certificateUrl);
                return isSub && !isComp;
            }).length;
            const countCompleted = nonTrashedDrafts.filter(d => d.status === 'COMPLETED' || d.certificateReady === true || ((d.status === 'SUBMITTED' || !!d.applicationNumber) && !!d.certificateUrl)).length;
            const countTrash = trashedDrafts.length;

            const countDraftsEl = document.getElementById('countDrafts');
            const countAllEl = document.getElementById('countAll');
            const countSubEl = document.getElementById('countSubmitted');
            const countCompEl = document.getElementById('countCompleted');
            const countTrashEl = document.getElementById('countTrash');
            const opDraftCountBadge = document.getElementById('opDraftCountBadge');

            if (countDraftsEl) countDraftsEl.innerText = countDrafts;
            if (countAllEl) countAllEl.innerText = countAll;
            if (countSubEl) countSubEl.innerText = countSubmitted;
            if (countCompEl) countCompEl.innerText = countCompleted;
            if (countTrashEl) countTrashEl.innerText = countTrash;
            if (opDraftCountBadge) opDraftCountBadge.innerText = countAll;

            document.querySelectorAll('.countDraftsSpan').forEach(el => el.innerText = countDrafts);
            document.querySelectorAll('.countAllSpan').forEach(el => el.innerText = countAll);
            document.querySelectorAll('.countSubmittedSpan').forEach(el => el.innerText = countSubmitted);
            document.querySelectorAll('.countCompletedSpan').forEach(el => el.innerText = countCompleted);
            document.querySelectorAll('.countTrashSpan').forEach(el => el.innerText = countTrash);

            if (typeof window.renderOperatorAccountsBar === 'function') {
                window.renderOperatorAccountsBar(allOperatorDrafts);
            }

            if (filtered.length === 0) {
                const emptyMsg = isTrashView 
                    ? 'குப்பைத்தொட்டி காலியாக உள்ளது (Trash is empty)' 
                    : 'வாடிக்கையாளர் வரைவுகள் எதுவும் இல்லை';
                const emptySubMsg = isTrashView
                    ? 'நீக்கப்பட்ட வாடிக்கையாளர் வரைவுகள் எதுவும் இல்லை.'
                    : 'முகப்பு பக்கத்திற்குச் சென்று புதிய வாடிக்கையாளர் விண்ணப்பத்தை உடனே தொடங்கலாம்.';
                const emptyIcon = isTrashView ? '🗑️' : '📂';
                const emptyHtml = `
                    <div style="grid-column: 1 / -1; background: white; padding: 32px 20px; border-radius: 12px; text-align: center; border: 1.5px dashed #e2e8f0; color: #64748b;">
                        <div style="font-size: 32px; margin-bottom: 6px;">${emptyIcon}</div>
                        <h4 style="margin: 0; color: #1e293b; font-size: 14px; font-weight: 700;">${emptyMsg}</h4>
                        <p style="font-size: 12px; margin: 6px 0 0 0; color: #64748b;">${emptySubMsg}</p>
                    </div>
                `;
                grids.forEach(g => {
                    g.classList.remove('desk-list-mode');
                    g.innerHTML = emptyHtml;
                });
                return;
            }

            const cardsHtml = filtered.map(d => {
                const cardKey = d.draftId || d.mobileNumber;
                const safeCardKey = String(cardKey || '').replace(/'/g, "\\'");
                const safeDisplayMob = String(d.mobileNumber || '').replace(/'/g, "\\'");
                const isItemTrashed = !!(d.isDeleted || d.status === 'TRASHED');
                let statusBadge = '';
                let actionBtn = '';

                if (isItemTrashed) {
                    statusBadge = `<span style="background: #fee2e2; color: #b91c1c; border: 1px solid #fca5a5; padding: 3px 8px; border-radius: 8px; font-size: 11px; font-weight: 700;">🗑️ குப்பைத்தொட்டி</span>`;
                    actionBtn = `
                        <button onclick="restoreCustomerDraft('${safeCardKey}', '${(d.name || 'வாடிக்கையாளர்').replace(/'/g, "\\'")}')" 
                                title="♻️ வரைவை மீட்டெடு (Restore to Active Drafts)" 
                                aria-label="வரைவை மீட்டெடு"
                                style="height: 34px; width: 34px; padding: 0; background: #ecfdf5; color: #059669; border: 1.5px solid #a7f3d0; border-radius: 8px; font-size: 14px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1); box-shadow: 0 1px 2px rgba(16,185,129,0.12);" 
                                onmouseover="this.style.background='#d1fae5'; this.style.borderColor='#10b981'; this.style.transform='scale(1.05)';" 
                                onmouseout="this.style.background='#ecfdf5'; this.style.borderColor='#a7f3d0'; this.style.transform='none';">
                            <i class="fa-solid fa-rotate-left"></i>
                        </button>
                        <button onclick="permanentDeleteCustomerDraft('${safeCardKey}', '${(d.name || 'வாடிக்கையாளர்').replace(/'/g, "\\'")}', '${safeDisplayMob}')" 
                                title="❌ நிரந்தரமாக நீக்கு (Permanent Delete from Firebase)" 
                                aria-label="நிரந்தர நீக்கம்"
                                style="height: 34px; width: 34px; padding: 0; background: #fef2f2; color: #dc2626; border: 1.5px solid #fecaca; border-radius: 8px; font-size: 14px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1); box-shadow: 0 1px 2px rgba(220,38,38,0.12);" 
                                onmouseover="this.style.background='#fee2e2'; this.style.borderColor='#ef4444'; this.style.transform='scale(1.05)';" 
                                onmouseout="this.style.background='#fef2f2'; this.style.borderColor='#fecaca'; this.style.transform='none';">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>
                    `;
                } else {
                    const isCompleted = d.status === 'COMPLETED' || d.certificateReady === true || ((d.status === 'SUBMITTED' || !!d.applicationNumber) && !!d.certificateUrl);
                    const unifiedOpenBtn = `
                        <button onclick="resumeCustomerSession('${safeCardKey}', false)"
                                title="விண்ணப்பத்தைத் திறந்து சரிபார்க்க / திருத்த / சமர்ப்பிக்க (Continue)"
                                aria-label="தொடர்"
                                style="height: 34px; padding: 0 12px; background: #059669; color: white; border: none; border-radius: 8px; font-size: 11.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 5px; box-shadow: 0 1px 3px rgba(5,150,105,0.25); transition: all 0.2s;"
                                onmouseover="this.style.background='#047857'; this.style.transform='scale(1.03)';"
                                onmouseout="this.style.background='#059669'; this.style.transform='none';">
                            <i class="fa-solid fa-play" style="font-size: 10px;"></i> தொடர் (Continue)
                        </button>
                    `;

                    const effectiveBill = typeof window.getEffectiveDraftBilling === 'function'
                        ? window.getEffectiveDraftBilling(d)
                        : { chargedAmount: 100, govtCost: 0 };
                    const feePillBtn = `
                        <button onclick="window.openDraftBillingModal && window.openDraftBillingModal('${safeCardKey}')"
                                title="₹ கட்டணத்தை மாற்று (Edit Collected / Govt Fee)"
                                style="height: 34px; padding: 0 9px; background: #fafafa; color: #18181b; border: 1px solid #d4d4d8; border-radius: 8px; font-size: 11.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 3px;"
                                onmouseover="this.style.borderColor='#059669';this.style.color='#047857';"
                                onmouseout="this.style.borderColor='#d4d4d8';this.style.color='#18181b';">
                            ₹${effectiveBill.chargedAmount}
                        </button>
                    `;

                    const isManualWalkin = String(d.subService || '').toUpperCase().startsWith('MANUAL:') || String(d.draftId || '').startsWith('manual_');
                    if (isCompleted) {
                        statusBadge = `<span style="background: #ecfdf5; color: #047857; border: 1px solid #d1fae5; padding: 3px 8px; border-radius: 7px; font-size: 11px; font-weight: 700;">முடிந்தது</span>`;
                        actionBtn = isManualWalkin ? `
                            ${feePillBtn}
                            <button onclick="window.printCustomerBillingReceipt && window.printCustomerBillingReceipt('${safeCardKey}')" title="ரசீது பிரிண்ட் (Print Receipt)" style="height: 34px; padding: 0 11px; background: #111827; color: #ffffff; border: none; border-radius: 8px; font-size: 11.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 5px;"><i class="fa-solid fa-print"></i> ரசீது பிரிண்ட்</button>
                        ` : `
                            ${unifiedOpenBtn}
                            ${feePillBtn}
                            <button onclick="downloadCustomerApplicationForm('${safeCardKey}', '${d.applicationNumber || ''}')" title="📥 சேமித்த சான்றிதழ் / இறுதி விண்ணப்ப PDF பதிவிறக்கு" style="height: 34px; padding: 0 12px; background: #111827; color: #ffffff; border: none; border-radius: 8px; font-size: 11.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 5px;"><i class="fa-solid fa-download"></i> சான்றிதழ்</button>
                        `;
                    } else if (d.status === 'SUBMITTED' || d.applicationNumber) {
                        statusBadge = `<span style="background: #ecfdf5; color: #047857; border: 1px solid #d1fae5; padding: 3px 8px; border-radius: 7px; font-size: 11px; font-weight: 700;">${isManualWalkin ? 'நிலுவையில்' : 'சமர்ப்பிக்கப்பட்டது'}</span>`;
                        actionBtn = isManualWalkin ? `
                            ${feePillBtn}
                            <button onclick="window.markCustomerDraftCompleted && window.markCustomerDraftCompleted('${safeCardKey}', '${(d.name || 'வாடிக்கையாளர்').replace(/'/g, "\\'")}')" title="முடிந்தது எனக் குறிக்கவும்" style="height: 34px; padding: 0 10px; background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; border-radius: 8px; font-size: 11.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;"><i class="fa-solid fa-check"></i> முடிந்தது</button>
                            <button onclick="window.printCustomerBillingReceipt && window.printCustomerBillingReceipt('${safeCardKey}')" title="ரசீது பிரிண்ட் (Print Receipt)" style="height: 34px; padding: 0 11px; background: #111827; color: #ffffff; border: none; border-radius: 8px; font-size: 11.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 5px;"><i class="fa-solid fa-print"></i> ரசீது பிரிண்ட்</button>
                        ` : `
                            ${unifiedOpenBtn}
                            ${feePillBtn}
                            <button onclick="window.markCustomerDraftCompleted && window.markCustomerDraftCompleted('${safeCardKey}', '${(d.name || 'வாடிக்கையாளர்').replace(/'/g, "\\'")}')" title="✅ கார்டு / சான்றிதழ் வந்ததும் 'முடிந்தது' எனக் குறிக்கவும்" style="height: 34px; padding: 0 10px; background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; border-radius: 8px; font-size: 11.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 4px;" onmouseover="this.style.background='#d1fae5';" onmouseout="this.style.background='#ecfdf5';"><i class="fa-solid fa-check"></i> முடிந்தது</button>
                            <button onclick="downloadCustomerApplicationForm('${safeCardKey}', '${d.applicationNumber || ''}')" title="📥 சமர்ப்பித்த விண்ணப்ப ரசீது PDF பதிவிறக்கு (Download Application PDF)" style="height: 34px; padding: 0 12px; background: #111827; color: #ffffff; border: none; border-radius: 8px; font-size: 11.5px; font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 5px;"><i class="fa-solid fa-file-pdf"></i> ரசீது PDF</button>
                        `;
                    } else if (d.status === 'WAITING_FOR_OTP_CALL') {
                        statusBadge = `<span style="background: #fffbeb; color: #b45309; border: 1px solid #fde68a; padding: 3px 8px; border-radius: 7px; font-size: 11px; font-weight: 700;">OTP அழைப்பு</span>`;
                        actionBtn = `
                            ${unifiedOpenBtn}
                        `;
                    } else if (d.hasIncompleteWork) {
                        statusBadge = `<span style="background: #fffbeb; color: #b45309; border: 1px solid #fde68a; padding: 3px 8px; border-radius: 7px; font-size: 11px; font-weight: 700;">பாதியில் உள்ளது</span>`;
                        actionBtn = `
                            ${unifiedOpenBtn}
                        `;
                    } else {
                        statusBadge = `<span style="background: #f4f4f5; color: #3f3f46; border: 1px solid #e4e4e7; padding: 3px 8px; border-radius: 7px; font-size: 11px; font-weight: 700;">சேமித்த வரைவு</span>`;
                        actionBtn = `
                            ${unifiedOpenBtn}
                        `;
                    }
                }

                const timeStr = d.lastUpdated ? new Date(d.lastUpdated).toLocaleDateString('ta-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
                
                let serviceTitle = d.serviceName || '';
                const rawSubStr = String(d.subService || '');
                const subCode = rawSubStr.toUpperCase();
                if (subCode.startsWith('MANUAL:')) {
                    serviceTitle = '🧾 ' + (rawSubStr.slice(7).trim() || 'நேரடி சேவை');
                } else if (subCode === 'ADD_MEMBER' || d.serviceName === 'குடும்ப உறுப்பினர் சேர்க்கை') {
                    serviceTitle = '👤+ குடும்ப உறுப்பினர் சேர்க்கை';
                } else if (subCode === 'CHANGE_ADDRESS' || subCode === 'ADDRESS_CHANGE' || d.serviceName === 'முகவரி மாற்றம்') {
                    serviceTitle = '🏠 குடும்ப அட்டை முகவரி மாற்றம்';
                } else if (subCode === 'REMOVE_MEMBER' || d.serviceName === 'குடும்ப உறுப்பினர் நீக்கம்') {
                    serviceTitle = '➖ குடும்ப உறுப்பினர் நீக்கம்';
                } else if (subCode === 'CHANGE_HEAD' || d.serviceName === 'குடும்பத் தலைவர் மாற்றம்') {
                    serviceTitle = '👑 குடும்பத் தலைவர் மாற்றம்';
                } else if (subCode === 'UPDATE_MOBILE' || subCode === 'CHANGE_MOBILE' || d.serviceName === 'கைபேசி எண் மாற்றம்') {
                    serviceTitle = '📱 கைபேசி எண் மாற்றம்';
                } else if (subCode === 'INCOME' || d.serviceName === 'வருமானச் சான்றிதழ்') {
                    serviceTitle = '📜 வருமானச் சான்றிதழ்';
                } else if (subCode === 'COMMUNITY' || d.serviceName === 'சாதிச் சான்றிதழ்') {
                    serviceTitle = '📜 சாதிச் சான்றிதழ்';
                } else if (subCode === 'RESIDENCE' || d.serviceName === 'இருப்பிடச் சான்றிதழ்') {
                    serviceTitle = '🏠 இருப்பிடச் சான்றிதழ்';
                } else if (subCode === 'FIRST_GRADUATE' || d.serviceName === 'முதல் தலைமுறை பட்டதாரி') {
                    serviceTitle = '🎓 முதல் தலைமுறை பட்டதாரி';
                } else if (subCode === 'OBC' || d.serviceName === 'OBC சான்றிதழ்') {
                    serviceTitle = '📜 OBC சான்றிதழ்';
                } else if (subCode === 'LEGAL_HEIR' || d.serviceName === 'வாரிசுச் சான்றிதழ்') {
                    serviceTitle = '⚖️ வாரிசுச் சான்றிதழ்';
                } else if (subCode === 'WIDOW' || d.serviceName === 'விதவைச் சான்றிதழ்') {
                    serviceTitle = '📜 விதவைச் சான்றிதழ்';
                } else if (d.canNumber || subCode === 'CAN_REGISTER') {
                    serviceTitle = '📜 TNeGA வருவாய் சேவை';
                } else if (!serviceTitle || serviceTitle === 'புதிய குடும்ப அட்டை' || serviceTitle === 'மாஸ்டர் சுயவிவரம்') {
                    serviceTitle = '🏛️ புதிய குடும்ப அட்டை';
                }

                const badgeStyle = 'background: #f4f4f5; color: #18181b; border: 1px solid #e4e4e7;';
                const hasDedicatedPdfBtn = Boolean(!isItemTrashed && (d.status === 'COMPLETED' || d.certificateReady === true || d.status === 'SUBMITTED' || d.applicationNumber));
                const dlBtnBg = d.hasFinalPdf ? '#111827' : '#ffffff';
                const dlBtnColor = d.hasFinalPdf ? '#ffffff' : '#3f3f46';
                const dlBtnBorder = d.hasFinalPdf ? '#111827' : '#e4e4e7';
                const dlBtnTitle = d.hasFinalPdf
                    ? '📥 சேமித்த இறுதி விண்ணப்ப PDF / சான்றிதழைப் பதிவிறக்கு'
                    : '📥 வாடிக்கையாளர் விவர சுருக்க PDF பதிவிறக்கு (Application Summary PDF)';
                const trailingBtns = !isItemTrashed ? `
                    ${hasDedicatedPdfBtn ? `<button onclick="sendCustomerWhatsappUpdate('${safeCardKey}')"
                            title="📲 PDF-ஐ தானாக Copy செய்து வாடிக்கையாளர் WhatsApp-ல் அனுப்பு (Ctrl+V)"
                            aria-label="WhatsApp"
                            style="height: 34px; width: 34px; padding: 0; background: #ffffff; color: #16a34a; border: 1px solid #d4d4d8; border-radius: 8px; font-size: 15px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; transition: all 0.16s ease;"
                            onmouseover="this.style.background='#f0fdf4'; this.style.borderColor='#22c55e';"
                            onmouseout="this.style.background='#ffffff'; this.style.borderColor='#d4d4d8';">
                        <i class="fa-brands fa-whatsapp"></i>
                    </button>` : ''}
                    <button onclick="trashCustomerDraft('${safeCardKey}', '${(d.name || 'வாடிக்கையாளர்').replace(/'/g, "\\'")}', '${safeDisplayMob}')" 
                            title="🗑️ நிரந்தரமாக நீக்கு (Delete Draft)" 
                            style="height: 34px; width: 34px; padding: 0; background: #ffffff; color: #dc2626; border: 1px solid #e4e4e7; border-radius: 8px; font-size: 13px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; transition: all 0.16s ease;" 
                            onmouseover="this.style.background='#fef2f2'; this.style.borderColor='#fecaca';" 
                            onmouseout="this.style.background='#ffffff'; this.style.borderColor='#e4e4e7';">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                ` : '';

                const cleanMobDigits = String(d.mobileNumber || '').replace(/\D/g, '');
                const hasRealPhone = cleanMobDigits.length === 10 && /^[6-9]/.test(cleanMobDigits);
                const phoneDisplayHtml = hasRealPhone ? `<span class="desk-customer-phone">📱 +91 ${cleanMobDigits}</span>` : '';
                const isManualEntry = subCode.startsWith('MANUAL:') || String(d.draftId || '').startsWith('manual_');

                if (currentDeskViewMode === 'list') {
                    const locLabel = [d.taluk, d.district].filter(v => v && v !== '—').join(', ');
                    const metaBits = [
                        d.headAadhaar ? `<span>🪪 ${d.headAadhaar.replace(/(\d{4})/g, '$1 ').trim()}</span>` : '',
                        !isManualEntry ? `<span>👥 ${d.membersCount || 1} நபர்</span>` : '',
                        locLabel ? `<span>🏛️ ${locLabel}</span>` : '',
                        d.canNumber ? `<span style="background:#ecfeff;color:#0e7490;padding:1px 6px;border-radius:5px;font-weight:700;border:1px solid #a5f3fc;">CAN: ${d.canNumber}</span>` : '',
                        d.applicationNumber ? `<span style="color:#166534;font-weight:700;">#${d.applicationNumber}</span>` : ''
                    ].filter(Boolean).join('<span style="color:#cbd5e1;">•</span>');

                    return `
                        <div class="desk-list-row${isItemTrashed ? ' is-trashed' : ''}">
                            <div class="desk-col-customer">
                                <div class="desk-customer-top">
                                    <h4 title="${d.name}">${d.name}</h4>
                                    ${phoneDisplayHtml}
                                </div>
                                ${metaBits ? `<div class="desk-customer-meta">${metaBits}</div>` : ''}
                            </div>
                            <div class="desk-col-service">
                                <span style="display: inline-flex; align-items: center; gap: 4px; ${badgeStyle} padding: 3px 8px; border-radius: 6px; font-weight: 700; font-size: 11px;">${serviceTitle}</span>
                            </div>
                            <div class="desk-col-status">
                                ${statusBadge}
                                <span class="desk-col-time">${timeStr}</span>
                            </div>
                            <div class="desk-col-actions">
                                ${actionBtn}
                                ${trailingBtns}
                            </div>
                        </div>
                    `;
                }

                return `
                    <div style="background: white; border-radius: 10px; padding: 14px; border: 1px solid ${isItemTrashed ? '#fca5a5' : '#e2e8f0'}; box-shadow: 0 1px 4px rgba(0,0,0,0.05); display: flex; flex-direction: column; justify-content: space-between;">
                        <div>
                            <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 6px;">
                                <h4 style="margin: 0; font-size: 13.5px; color: #0f172a; font-weight: 700;">${d.name}</h4>
                                ${statusBadge}
                            </div>
                            <div style="margin-bottom: 6px;">
                                <span style="display: inline-flex; align-items: center; gap: 4px; ${badgeStyle} padding: 2px 7px; border-radius: 6px; font-weight: 700; font-size: 10.5px;">${serviceTitle}</span>
                            </div>
                            <div style="font-size: 11.5px; color: #64748b; line-height: 1.6;">
                                ${hasRealPhone ? `<div>📱 <b>+91 ${cleanMobDigits}</b></div>` : ''}
                                ${d.headAadhaar ? `<div>🪪 ஆதார்: <b>${d.headAadhaar.replace(/(\d{4})/g, '$1 ').trim()}</b></div>` : ''}
                                ${!isManualEntry ? `<div>👥 உறுப்பினர்கள்: <b>${d.membersCount} நபர்(கள்)</b></div>` : ''}
                                ${(!isManualEntry && (d.taluk || (d.district && d.district !== '—'))) ? `<div>🏛️ ${d.taluk && d.taluk !== '—' ? d.taluk + ', ' : ''}${d.district || '—'}</div>` : ''}
                                ${d.canNumber ? `<div style="margin-top: 5px; display: inline-flex; align-items: center; gap: 4px; background: #ecfeff; color: #0e7490; padding: 2px 7px; border-radius: 6px; font-weight: 800; font-size: 11px; border: 1px solid #a5f3fc;"><i class="fa-solid fa-address-card" style="font-size: 10px;"></i> 🌟 CAN: ${d.canNumber}</div>` : ''}
                                ${d.applicationNumber ? `<div style="margin-top: 4px; color: #166534; font-weight: 700;">பதிவு எண்: ${d.applicationNumber}</div>` : ''}
                            </div>
                        </div>
                        <div style="margin-top: 12px; padding-top: 10px; border-top: 1px solid #f1f5f9; display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                            <span style="font-size: 10px; color: #94a3b8;">${timeStr}</span>
                            <div style="display: flex; gap: 6px; flex: 1; justify-content: flex-end; align-items: center;">
                                ${actionBtn}
                                ${trailingBtns}
                            </div>
                        </div>
                    </div>
                `;
            }).join('');

            const isListMode = currentDeskViewMode === 'list';
            const listHeaderHtml = isListMode ? `
                <div class="desk-list-header">
                    <span>வாடிக்கையாளர் &amp; மொபைல்</span>
                    <span>அரசு சேவை</span>
                    <span>நிலை &amp; நேரம்</span>
                    <span style="text-align: right;">நடவடிக்கைகள்</span>
                </div>
            ` : '';

            document.querySelectorAll('.desk-view-btn').forEach(btn => {
                btn.classList.toggle('active', btn.getAttribute('data-desk-view') === currentDeskViewMode);
            });

            grids.forEach(g => {
                g.classList.toggle('desk-list-mode', isListMode);
                g.innerHTML = listHeaderHtml + cardsHtml;
            });
        }


        function showInAppToast(message, isError = false) {
            let toast = document.getElementById('esevaInAppToast');
            if (!toast) {
                toast = document.createElement('div');
                toast.id = 'esevaInAppToast';
                toast.style.cssText = 'position:fixed;bottom:84px;right:24px;z-index:100099;pointer-events:none;padding:12px 18px;border-radius:10px;font-size:13px;font-weight:700;color:#fff;box-shadow:0 10px 25px rgba(0,0,0,0.25);transition:opacity 0.2s,transform 0.2s;display:flex;align-items:center;gap:8px;max-width:420px;';
                document.body.appendChild(toast);
            }
            toast.style.background = isError ? '#dc2626' : '#059669';
            toast.style.opacity = '1';
            toast.style.transform = 'translateY(0)';
            toast.innerHTML = `<span>${message}</span>`;
            clearTimeout(window.__esevaToastTimer);
            window.__esevaToastTimer = setTimeout(() => {
                if (toast) {
                    toast.style.opacity = '0';
                    toast.style.transform = 'translateY(10px)';
                }
            }, 3200);
        }
        window.showInAppToast = showInAppToast;

        function showInAppConfirmModal(title, message, confirmText = '🗑️ நீக்கு') {
            return new Promise((resolve) => {
                let overlay = document.getElementById('esevaInAppConfirmOverlay');
                if (overlay) overlay.remove();
                overlay = document.createElement('div');
                overlay.id = 'esevaInAppConfirmOverlay';
                overlay.style.cssText = 'position:fixed;inset:0;z-index:100098;background:rgba(15,23,42,0.55);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:16px;';
                overlay.innerHTML = `
                    <div style="background:#ffffff;border-radius:14px;max-width:420px;width:100%;padding:22px;box-shadow:0 20px 40px rgba(0,0,0,0.3);border:1.5px solid #fecdd3;font-family:inherit;">
                        <div style="font-size:15px;font-weight:800;color:#0f172a;margin-bottom:8px;display:flex;align-items:center;gap:8px;">
                            <span>${title}</span>
                        </div>
                        <div style="font-size:12.5px;color:#475569;line-height:1.55;margin-bottom:18px;white-space:pre-line;">${message}</div>
                        <div style="display:flex;justify-content:flex-end;gap:10px;">
                            <button type="button" id="esevaConfirmCancelBtn" style="height:36px;padding:0 16px;border-radius:8px;border:1px solid #cbd5e1;background:#f8fafc;color:#475569;font-size:12.5px;font-weight:700;cursor:pointer;">ரத்து</button>
                            <button type="button" id="esevaConfirmOkBtn" style="height:36px;padding:0 18px;border-radius:8px;border:none;background:#e11d48;color:#ffffff;font-size:12.5px;font-weight:700;cursor:pointer;box-shadow:0 2px 6px rgba(225,29,72,0.3);">${confirmText}</button>
                        </div>
                    </div>
                `;
                document.body.appendChild(overlay);
                const cleanup = (result) => {
                    overlay.remove();
                    fetch('/api/desktop/window-action?action=focus').catch(() => {});
                    resolve(result);
                };
                document.getElementById('esevaConfirmCancelBtn').onclick = () => cleanup(false);
                document.getElementById('esevaConfirmOkBtn').onclick = () => cleanup(true);
            });
        }
        window.showInAppConfirmModal = showInAppConfirmModal;

        function showInAppPromptModal(options = {}) {
            const {
                title = 'உள்ளீடு தேவை',
                message = '',
                placeholder = '',
                defaultValue = '',
                inputType = 'text',
                confirmText = 'சரி',
                cancelText = 'ரத்து'
            } = options || {};

            return new Promise((resolve) => {
                let overlay = document.getElementById('esevaInAppPromptOverlay');
                if (overlay) overlay.remove();

                overlay = document.createElement('div');
                overlay.id = 'esevaInAppPromptOverlay';
                overlay.style.cssText = 'position:fixed;inset:0;z-index:100098;background:rgba(15,23,42,0.55);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:16px;';

                const card = document.createElement('div');
                card.style.cssText = 'background:#ffffff;border-radius:14px;max-width:440px;width:100%;padding:22px;box-shadow:0 20px 40px rgba(0,0,0,0.3);border:1.5px solid #cbd5e1;font-family:inherit;';

                const titleEl = document.createElement('div');
                titleEl.style.cssText = 'font-size:15px;font-weight:800;color:#0f172a;margin-bottom:8px;display:flex;align-items:center;gap:8px;';
                titleEl.textContent = String(title || 'உள்ளீடு தேவை');
                card.appendChild(titleEl);

                if (message) {
                    const msgEl = document.createElement('div');
                    msgEl.style.cssText = 'font-size:12.5px;color:#475569;line-height:1.55;margin-bottom:14px;white-space:pre-line;';
                    msgEl.textContent = String(message);
                    card.appendChild(msgEl);
                }

                const inputWrap = document.createElement('div');
                inputWrap.style.cssText = 'position:relative;display:flex;align-items:center;margin-bottom:18px;';

                const input = document.createElement('input');
                input.type = (inputType === 'password' || inputType === 'email' || inputType === 'tel') ? inputType : 'text';
                input.placeholder = String(placeholder || '');
                input.value = String(defaultValue || '');
                input.autocomplete = 'off';
                input.style.cssText = 'width:100%;height:40px;border-radius:9px;border:1.5px solid #cbd5e1;padding:0 40px 0 12px;font-size:13.5px;color:#0f172a;outline:none;box-sizing:border-box;font-family:inherit;';
                inputWrap.appendChild(input);

                if (inputType === 'password') {
                    const eyeBtn = document.createElement('button');
                    eyeBtn.type = 'button';
                    eyeBtn.title = 'கடவுச்சொல்லைக் காட்டு/மறை';
                    eyeBtn.style.cssText = 'position:absolute;right:8px;background:none;border:none;color:#64748b;cursor:pointer;padding:4px 6px;font-size:13px;';
                    eyeBtn.innerHTML = '<i class="fa-solid fa-eye"></i>';
                    eyeBtn.onclick = () => {
                        const isPwd = input.type === 'password';
                        input.type = isPwd ? 'text' : 'password';
                        const icon = eyeBtn.querySelector('i');
                        if (icon) {
                            icon.classList.toggle('fa-eye', !isPwd);
                            icon.classList.toggle('fa-eye-slash', isPwd);
                        }
                    };
                    inputWrap.appendChild(eyeBtn);
                }
                card.appendChild(inputWrap);

                const btnRow = document.createElement('div');
                btnRow.style.cssText = 'display:flex;justify-content:flex-end;gap:10px;';

                const cancelBtn = document.createElement('button');
                cancelBtn.type = 'button';
                cancelBtn.textContent = String(cancelText || 'ரத்து');
                cancelBtn.style.cssText = 'height:36px;padding:0 16px;border-radius:8px;border:1px solid #cbd5e1;background:#f8fafc;color:#475569;font-size:12.5px;font-weight:700;cursor:pointer;';

                const okBtn = document.createElement('button');
                okBtn.type = 'button';
                okBtn.textContent = String(confirmText || 'சரி');
                okBtn.style.cssText = 'height:36px;padding:0 18px;border-radius:8px;border:none;background:#0f766e;color:#ffffff;font-size:12.5px;font-weight:700;cursor:pointer;box-shadow:0 2px 6px rgba(15,118,110,0.28);';

                btnRow.appendChild(cancelBtn);
                btnRow.appendChild(okBtn);
                card.appendChild(btnRow);

                overlay.appendChild(card);
                document.body.appendChild(overlay);

                let settled = false;
                const onKeyDown = (ev) => {
                    if (ev.key === 'Escape') {
                        ev.preventDefault();
                        cleanup(null);
                    }
                };
                const cleanup = (result) => {
                    if (settled) return;
                    settled = true;
                    document.removeEventListener('keydown', onKeyDown);
                    overlay.remove();
                    fetch('/api/desktop/window-action?action=focus').catch(() => {});
                    resolve(result);
                };

                document.addEventListener('keydown', onKeyDown);
                overlay.addEventListener('click', (ev) => {
                    if (ev.target === overlay) cleanup(null);
                });
                input.addEventListener('keydown', (ev) => {
                    if (ev.key === 'Enter') {
                        ev.preventDefault();
                        cleanup(input.value);
                    }
                });
                cancelBtn.onclick = () => cleanup(null);
                okBtn.onclick = () => cleanup(input.value);

                setTimeout(() => {
                    try {
                        input.focus();
                        if (defaultValue) input.select();
                    } catch (_) {}
                }, 20);
            });
        }
        window.showInAppPromptModal = showInAppPromptModal;

        async function permanentDeleteCustomerDraft(draftKey, name, displayMob) {
            const targetKey = String(draftKey || '').trim();
            const shownMob = displayMob || (targetKey.includes('_') ? targetKey.split('_')[0] : targetKey);
            const displayName = name && name !== '—' ? name : `+91 ${shownMob}`;
            const confirmed = await showInAppConfirmModal(
                `🗑️ விண்ணப்ப வரைவை நீக்கவா?`,
                `"${displayName}" (+91 ${shownMob}) விண்ணப்பத்தை முழுமையாக நீக்க விரும்புகிறீர்களா?\n\nFirebase மற்றும் கம்ப்யூட்டரிலிருந்து இந்த விண்ணப்பம் நிரந்தரமாக அழிக்கப்படும்.`,
                `🗑️ நிரந்தரமாக நீக்கு`
            );
            if (!confirmed) return;

            const prevDraftsSnapshot = Array.isArray(allOperatorDrafts) ? [...allOperatorDrafts] : [];
            const activeDraftId = localStorage.getItem('eseva_active_draft_id') || '';
            const activeMob = (localStorage.getItem('eseva_active_customer_mobile') || '').replace(/\D/g, '').slice(-10);
            const isDeletingActive = (activeDraftId && activeDraftId === targetKey) || (!activeDraftId && activeMob && activeMob === shownMob);

            // Instant Optimistic UI Removal (0ms perceived delay — card vanishes immediately upon confirm!)
            // Also invalidate any in-flight GET /api/drafts request so it can NEVER paint stale pre-delete data back!
            markUiDraftDeleted(targetKey);
            allOperatorDrafts = prevDraftsSnapshot.filter(d => (d.draftId || d.mobileNumber) !== targetKey);
            window.allOperatorDrafts = allOperatorDrafts;
            renderOperatorDrafts();

            if (typeof clearCustomerDocCache === 'function') {
                clearCustomerDocCache(targetKey);
                if (isDeletingActive) clearCustomerDocCache(shownMob);
            }
            if (isDeletingActive && typeof resetSidebarDocsCache === 'function') resetSidebarDocsCache();

            if (isDeletingActive) {
                localStorage.removeItem('eseva_active_draft_id');
                if (typeof clearAutomationScreenSession === 'function') {
                    clearAutomationScreenSession();
                } else if (typeof resetIntakeChat === 'function') {
                    resetIntakeChat();
                } else {
                    localStorage.removeItem('eseva_active_customer_mobile');
                    localStorage.removeItem('eseva_active_customer_name');
                    currentCitizenData = null;
                    window.currentCitizenData = null;
                    lastRenderedChatHistoryJson = '';
                    lastRenderedChatHistoryLength = 0;
                    if (typeof resetSidebarToOperatorView === 'function') resetSidebarToOperatorView();
                    const titleEl = document.getElementById('activeCustomerTitle');
                    if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-robot"></i> eSevaDraft ஏஐ உரையாடல் மையம்`;
                    if (typeof renderDefaultWelcomeMessage === 'function') renderDefaultWelcomeMessage();
                }
            }

            try {
                const opUid = localStorage.getItem('eseva_operator_uid') || '';
                const res = await fetch(`/api/drafts/${encodeURIComponent(targetKey)}?permanent=true`, {
                    method: 'DELETE',
                    headers: opUid ? { 'x-operator-uid': opUid } : {}
                });
                const data = await res.json();
                if (data.success) {
                    showInAppToast('🗑️ விண்ணப்ப வரைவு முழுமையாக அழிக்கப்பட்டது.');
                } else {
                    __locallyDeletedDraftKeys.delete(targetKey);
                    allOperatorDrafts = prevDraftsSnapshot;
                    window.allOperatorDrafts = allOperatorDrafts;
                    renderOperatorDrafts();
                    showInAppToast('பிழை: ' + (data.error || 'நிரந்தரமாக நீக்க முடியவில்லை'), true);
                }
            } catch (e) {
                __locallyDeletedDraftKeys.delete(targetKey);
                allOperatorDrafts = prevDraftsSnapshot;
                window.allOperatorDrafts = allOperatorDrafts;
                renderOperatorDrafts();
                showInAppToast('பிழை: ' + e.message, true);
            }
        }

        async function trashCustomerDraft(draftKey, name, displayMob) {
            return permanentDeleteCustomerDraft(draftKey, name, displayMob);
        }

        // Backward-compatible alias
        const deleteCustomerDraft = permanentDeleteCustomerDraft;

        async function deleteAllOperatorDrafts() {
            if (!allOperatorDrafts || allOperatorDrafts.length === 0) {
                showInAppToast('நீக்குவதற்கு வாடிக்கையாளர் வரைவுகள் எதுவும் இல்லை.', true);
                return;
            }
            const confirmed = await showInAppConfirmModal(
                `⚠️ அனைத்து வரைவுகளையும் அழிக்கவா?`,
                `மொத்தம் ${allOperatorDrafts.length} வாடிக்கையாளர் வரைவுகள் உள்ளன. இவை அனைத்தும் Firebase மற்றும் கம்ப்யூட்டரிலிருந்து நிரந்தரமாக அழிக்கப்படும்.\n\nதொடரவா?`,
                `🗑️ அனைத்தையும் நீக்கு`
            );
            if (!confirmed) return;

            showCustomerLoading('வரைவுகள் அழிக்கப்படுகின்றன...', 'Firebase மற்றும் கம்ப்யூட்டரிலிருந்து நீக்கப்படுகிறது');
            try {
                const opUid = localStorage.getItem('eseva_operator_uid') || '';
                for (const d of [...allOperatorDrafts]) {
                    const delKey = d.draftId || d.mobileNumber;
                    markUiDraftDeleted(delKey);
                    await fetch(`/api/drafts/${encodeURIComponent(delKey)}?permanent=true`, {
                        method: 'DELETE',
                        headers: opUid ? { 'x-operator-uid': opUid } : {}
                    }).catch(() => {});
                }
                if (typeof clearAutomationScreenSession === 'function') {
                    clearAutomationScreenSession();
                } else if (typeof resetIntakeChat === 'function') {
                    resetIntakeChat();
                }
                localStorage.removeItem('eseva_active_draft_id');
                localStorage.removeItem('eseva_active_customer_mobile');
                localStorage.removeItem('eseva_active_customer_name');
                currentCitizenData = null;
                lastRenderedChatHistoryJson = '';
                lastRenderedChatHistoryLength = 0;
                if (typeof resetSidebarToOperatorView === 'function') resetSidebarToOperatorView();
                const titleEl = document.getElementById('activeCustomerTitle');
                if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-robot"></i> eSevaDraft ஏஐ உரையாடல் மையம்`;
                if (typeof renderDefaultWelcomeMessage === 'function') renderDefaultWelcomeMessage();
                allOperatorDrafts = [];
                window.allOperatorDrafts = [];
                renderOperatorDrafts();
                showInAppToast('✅ அனைத்து வாடிக்கையாளர் வரைவுகளும் வெற்றிகரமாக அழிக்கப்பட்டன.');
            } catch (e) {
                showInAppToast('பிழை: ' + e.message, true);
            } finally {
                hideCustomerLoading();
                fetchOperatorDrafts();
            }
        }
        window.deleteAllOperatorDrafts = deleteAllOperatorDrafts;

        async function restoreCustomerDraft(mobile, name) {
            const displayName = name && name !== '—' ? name : `+91 ${mobile}`;
            try {
                const opUid = localStorage.getItem('eseva_operator_uid') || '';
                const res = await fetch(`/api/drafts/${mobile}/restore`, {
                    method: 'POST',
                    headers: opUid ? { 'x-operator-uid': opUid } : {}
                });
                const data = await res.json();
                if (data.success) {
                    showInAppToast(`✅ "${displayName}" வாடிக்கையாளர் வரைவு வெற்றிகரமாக மீட்டெடுக்கப்பட்டது!`);
                    currentDraftFilter = 'ALL';
                    document.querySelectorAll('#operatorFilterButtons .filter-pill, #operatorFilterButtonsModal .filter-pill').forEach(b => {
                        b.classList.remove('active');
                        if (b.getAttribute('onclick') && b.getAttribute('onclick').includes("'ALL'")) {
                            b.classList.add('active');
                        }
                    });
                    fetchOperatorDrafts();
                } else {
                    showInAppToast('பிழை: ' + (data.error || 'மீட்டெடுக்க முடியவில்லை'), true);
                }
            } catch (e) {
                showInAppToast('பிழை: ' + e.message, true);
            }
        }

        function showCustomerLoading(title, subtext) {
            const overlay = document.getElementById('customerLoadingOverlay');
            const titleEl = document.getElementById('customerLoadingTitle');
            const subEl = document.getElementById('customerLoadingSubtext');
            if (titleEl) titleEl.innerText = title || 'வாடிக்கையாளர் விவரங்கள் ஏற்றப்படுகின்றன...';
            if (subEl) subEl.innerText = subtext || 'ஆவணங்கள் மற்றும் தரவுகள் மீட்டெடுக்கப்படுகின்றன';
            if (overlay) {
                overlay.style.display = 'flex';
            }
        }

        function hideCustomerLoading() {
            const overlay = document.getElementById('customerLoadingOverlay');
            if (overlay) {
                overlay.style.display = 'none';
            }
        }

        async function resumeCustomerSession(draftKeyOrMob, autoSubmit) {
            const rawKey = String(draftKeyOrMob || '').trim();
            if (!rawKey) return;

            const isSpecificKey = /^[0-9]{10}_[a-z0-9_-]+$/i.test(rawKey);
            const knownDraft = allOperatorDrafts.find(d => (d.draftId || d.mobileNumber) === rawKey)
                || (!isSpecificKey ? allOperatorDrafts.find(d => d.mobileNumber === rawKey) : null);
            const mobileClean = (knownDraft?.mobileNumber || (rawKey.includes('_') ? rawKey.split('_')[0] : rawKey)).replace(/\D/g, '').slice(-10);
            const targetDraftId = isSpecificKey ? rawKey : (knownDraft?.draftId || rawKey);
            if (!mobileClean) return;

            window.lastSubService = null;
            window.lastSubServiceData = null;
            localStorage.setItem('eseva_active_customer_mobile', mobileClean);
            localStorage.setItem('eseva_active_draft_id', targetDraftId);
            closeOperatorDraftsModal();
            closeNewCustomerModal();

            const knownName = knownDraft ? knownDraft.name : '';
            showCustomerLoading(
                knownName ? `${knownName} விவரங்கள் மீட்டெடுக்கப்படுகின்றன...` : 'வாடிக்கையாளர் விவரங்கள் மீட்டெடுக்கப்படுகின்றன...',
                `+91 ${mobileClean} தரவுகள் திறக்கப்படுகின்றன`
            );

            localStorage.setItem('eseva_active_customer_mobile', mobileClean);
            localStorage.setItem('eseva_active_draft_id', targetDraftId);
            if (typeof clearCustomerDocCache === 'function') clearCustomerDocCache(mobileClean);
            if (typeof resetSidebarDocsCache === 'function') resetSidebarDocsCache();
            const opUid = localStorage.getItem('eseva_operator_uid') || '';
            const opName = localStorage.getItem('eseva_operator_name') || '';
            const opMob = localStorage.getItem('eseva_operator_mobile') || '';

            try {
                const res = await fetch('/api/auth/login', {
                    method: 'POST',
                    headers: { 
                        'Content-Type': 'application/json',
                        'x-operator-uid': opUid,
                        'x-session-mobile': mobileClean,
                        'x-draft-id': targetDraftId
                    },
                    body: JSON.stringify({ 
                        draftId: targetDraftId,
                        mobileNumber: mobileClean,
                        customerMobile: mobileClean,
                        isCustomerSession: true,
                        operatorUid: opUid,
                        operatorName: opName,
                        operatorMobile: opMob
                    })
                });
                const data = await res.json();
                if (data.success) {
                    hideCustomerLoading();
                    switchTab('citizen');
                    const custName = (typeof resolveCustomerDisplayName === 'function')
                        ? resolveCustomerDisplayName(data.citizenProfile, knownName || '')
                        : ((data.citizenProfile && (data.citizenProfile.fullNameTam || data.citizenProfile.fullNameEng)) || knownName || 'வாடிக்கையாளர்');
                    localStorage.setItem('eseva_active_customer_name', custName);

                    if (typeof renderActiveCustomerHeader === 'function') {
                        renderActiveCustomerHeader(custName, mobileClean);
                    } else {
                        const titleEl = document.getElementById('activeCustomerTitle');
                        if (titleEl) {
                            const nameDisplay = (custName && custName !== 'வாடிக்கையாளர்') ? `<b>${custName}</b> ` : '';
                            titleEl.innerHTML = `<i class="fa-solid fa-user-check" style="color: #16a34a; flex-shrink: 0;"></i> <span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">வாடிக்கையாளர்: ${nameDisplay}(+91 ${mobileClean})</span>`;
                        }
                    }
                    if (data.chatHistory && data.chatHistory.length > 0) {
                        lastRenderedChatHistoryJson = '';
                        lastRenderedChatHistoryLength = 0;
                        renderMessages(data.chatHistory, true);
                        if (typeof updateSidebar === 'function') {
                            updateSidebar({ citizenProfile: data.citizenProfile, ...data });
                        }
                    } else {
                        await fetchHistory(true);
                    }
                    // Hydrate the resumed draft directly into Express Smart Home so Continue works seamlessly!
                    if (typeof window.loadDraftIntoExpressHome === 'function' && !autoSubmit) {
                        await window.loadDraftIntoExpressHome(data.citizenProfile || {}, targetDraftId);
                    }
                    if (autoSubmit) {
                        setTimeout(() => openPreSubmitModal(), 400);
                    }
                } else {
                    // Clear fix: show error — no more silent no-reaction!
                    alert('⚠️ வாடிக்கையாளர் அமர்வைத் திறக்க முடியவில்லை: ' + (data.error || data.message || 'சேவையகப் பிழை'));
                }
            } catch (e) {
                alert('பிழை: ' + e.message);
            } finally {
                hideCustomerLoading();
            }
        }


        async function editCustomerFromDraftDesk(draftKeyOrMob) {
            // Unified Express workflow: ALWAYS open directly in the single Express screen (zero duplicate Edit Modal!)
            if (typeof resumeCustomerSession === 'function') {
                return resumeCustomerSession(draftKeyOrMob, false);
            }
            const rawKey = String(draftKeyOrMob || '').trim();
            if (!rawKey) return;

            const isSpecificKey = /^[0-9]{10}_[a-z0-9_-]+$/i.test(rawKey);
            const knownDraft = (allOperatorDrafts || []).find(d => (d.draftId || d.mobileNumber) === rawKey)
                || (!isSpecificKey ? (allOperatorDrafts || []).find(d => d.mobileNumber === rawKey) : null);
            const mobileClean = (knownDraft?.mobileNumber || (rawKey.includes('_') ? rawKey.split('_')[0] : rawKey)).replace(/\D/g, '').slice(-10);
            const targetDraftId = isSpecificKey ? rawKey : (knownDraft?.draftId || rawKey);
            if (!mobileClean) return;

            // Snapshot Home screen's current active customer so inspecting/editing from Customer Desk
            // NEVER hijacks Home's chat session! Only clicking "Continue" should load a customer into Home.
            if (!window.__deskEditRestoreSnapshot) {
                window.__deskEditRestoreSnapshot = {
                    mobile: localStorage.getItem('eseva_active_customer_mobile') || '',
                    draftId: localStorage.getItem('eseva_active_draft_id') || '',
                    name: localStorage.getItem('eseva_active_customer_name') || '',
                    citizenData: typeof currentCitizenData !== 'undefined' ? currentCitizenData : (window.currentCitizenData || null),
                    lastSubService: window.lastSubService || null,
                    lastSubServiceData: window.lastSubServiceData || null
                };
            }

            window.lastSubService = null;
            window.lastSubServiceData = null;
            localStorage.setItem('eseva_active_customer_mobile', mobileClean);
            localStorage.setItem('eseva_active_draft_id', targetDraftId);
            closeOperatorDraftsModal();
            closeNewCustomerModal();

            const knownName = knownDraft ? knownDraft.name : '';
            showCustomerLoading(
                knownName ? `${knownName} விவரங்கள் திறக்கப்படுகின்றன...` : 'வாடிக்கையாளர் விவரங்கள் திறக்கப்படுகின்றன...',
                `+91 ${mobileClean} விவரங்களைத் திருத்தும் படிவம் ஏற்றப்படுகிறது`
            );

            try {
                const opUid = localStorage.getItem('eseva_operator_uid') || '';
                const res = await fetch(`/api/drafts/${encodeURIComponent(targetDraftId)}`, {
                    headers: opUid ? { 'x-operator-uid': opUid } : {}
                });
                const data = await res.json();
                if (data && data.draft) {
                    const profile = data.draft.citizenProfile || {};
                    currentCitizenData = Object.assign({}, profile, {
                        draftId: targetDraftId,
                        mobileNumber: mobileClean,
                        headPhotoPath: profile.headPhotoPath || data.draft.documents?.profilePhoto,
                        members: profile.members,
                        documents: data.draft.documents
                    });
                }
                if (typeof openEditModal === 'function') {
                    await openEditModal(targetDraftId, false);
                }
            } catch (e) {
                console.warn('Error opening edit modal for draft customer:', e);
                if (typeof openEditModal === 'function') {
                    await openEditModal(targetDraftId, false);
                }
            } finally {
                hideCustomerLoading();
            }
        }
        window.editCustomerFromDraftDesk = editCustomerFromDraftDesk;

        function handleProfileBadgeClick() {
            const role = localStorage.getItem('eseva_user_role') || 'citizen';
            if (role === 'operator') {
                openOperatorProfileModal();
            }
        }

        function openOperatorProfileModal() {
            const modal = document.getElementById('operatorProfileModal');
            if (!modal) return;
            const currentName = localStorage.getItem('eseva_operator_name') || 'குமரன் இ-சேவை மையம்';
            const currentMob = localStorage.getItem('eseva_operator_mobile') || '';
            const nameInput = document.getElementById('opProfCenterName');
            const mobInput = document.getElementById('opProfMobile');
            const tnegaUserInput = document.getElementById('opProfTnegaUser');
            const tnegaPassInput = document.getElementById('opProfTnegaPass');
            if (nameInput) nameInput.value = currentName;
            if (mobInput) mobInput.value = currentMob;
            if (tnegaUserInput) tnegaUserInput.value = localStorage.getItem('eseva_tnega_user') || 'TNTACCHN001-01';
            if (tnegaPassInput) tnegaPassInput.value = localStorage.getItem('eseva_tnega_pass') || '';
            modal.style.display = 'flex';
        }

        function closeOperatorProfileModal() {
            const modal = document.getElementById('operatorProfileModal');
            if (modal) modal.style.display = 'none';
        }

        async function saveOperatorProfile() {
            const nameInput = document.getElementById('opProfCenterName');
            const mobInput = document.getElementById('opProfMobile');
            const newName = nameInput ? nameInput.value.trim() : '';
            const newMob = mobInput ? mobInput.value.replace(/\D/g, '') : '';

            if (!newName) {
                alert('மையம் அல்லது உரிமையாளர் பெயரை உள்ளிடவும்.');
                return;
            }

            const opUid = localStorage.getItem('eseva_operator_uid') || '';
            const btn = document.getElementById('btnSaveOpProf');
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> சேமிக்கிறது...';
            }

            try {
                const res = await fetch('/api/operator/profile', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        operatorUid: opUid,
                        displayName: newName,
                        mobileNumber: newMob
                    })
                });
                const data = await res.json();
                if (data.success) {
                    localStorage.setItem('eseva_operator_name', newName);
                    if (newMob) localStorage.setItem('eseva_operator_mobile', newMob);
                    const tnegaU = document.getElementById('opProfTnegaUser')?.value.trim() || '';
                    const tnegaP = document.getElementById('opProfTnegaPass')?.value.trim() || '';
                    if (tnegaU) localStorage.setItem('eseva_tnega_user', tnegaU);
                    if (tnegaP) localStorage.setItem('eseva_tnega_pass', tnegaP);
                    const nameEl = document.getElementById('authProfileName');
                    if (nameEl) nameEl.innerHTML = `<i class="fa-solid fa-store" style="color: #fde047;"></i> ${newName} <i class="fa-solid fa-pen" style="font-size: 9px; opacity: 0.75; margin-left: 4px;"></i>`;
                    closeOperatorProfileModal();
                } else {
                    alert('பிழை: ' + (data.error || 'சேமிக்க முடியவில்லை'));
                }
            } catch (e) {
                alert('பிழை: ' + e.message);
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = '<i class="fa-solid fa-check"></i> 💾 சேமி';
                }
            }
        }

        function formatAndHandleCustomerMobileInput(input) {
            if (!input) return;
            let raw = input.value || '';
            let digits = raw.replace(/\D/g, '');
            if (digits.length > 10 && (digits.startsWith('91') || digits.startsWith('0'))) {
                digits = digits.slice(-10);
            } else if (digits.length > 10) {
                digits = digits.slice(0, 10);
            }
            input.value = digits;

            const clearBtn = document.getElementById('clearCustomerMobileBtn');
            if (clearBtn) {
                clearBtn.style.display = digits.length > 0 ? 'flex' : 'none';
            }

            handleNewCustomerMobileInput(digits);
        }

        function clearCustomerMobileInput() {
            const mobInput = document.getElementById('newCustomerMobileInput');
            if (mobInput) {
                mobInput.value = '';
                mobInput.focus();
            }
            const clearBtn = document.getElementById('clearCustomerMobileBtn');
            if (clearBtn) clearBtn.style.display = 'none';
            const box = document.getElementById('customerSuggestionsBox');
            if (box) { box.style.display = 'none'; box.innerHTML = ''; }
        }

        async function downloadCustomerApplicationForm(draftKeyOrMob, appNo) {
            if (!draftKeyOrMob && !appNo) return;
            const rawKey = String(draftKeyOrMob || '').trim();
            const isDraftKey = /^[0-9]{10}_[a-z0-9_-]+$/i.test(rawKey);
            const cleanMob = isDraftKey ? rawKey : rawKey.replace(/\D/g, '').slice(-10);
            const knownDraft = (allOperatorDrafts || []).find(d => (d.draftId || d.mobileNumber) === rawKey);

            // 1. If a Final Application Receipt / Certificate PDF is already saved inside the app, serve it instantly!
            const opUid = localStorage.getItem('eseva_operator_uid') || '';
            const opQuery = opUid ? `?operatorUid=${encodeURIComponent(opUid)}` : '';
            if (knownDraft?.hasFinalPdf) {
                const url = `/api/drafts/${encodeURIComponent(cleanMob)}/application-pdf${opQuery}`;
                const safeName = `Final_Application_${appNo || cleanMob}.pdf`;
                if (typeof window.triggerDownloadUrl === 'function') {
                    return window.triggerDownloadUrl(url, safeName);
                }
                const a = document.createElement('a');
                a.href = url;
                a.download = safeName;
                document.body.appendChild(a);
                a.click();
                setTimeout(() => a.remove(), 500);
                return;
            }

            // 2. If live TNPDS Reference Number exists without a local saved PDF yet, fetch official receipt from TNPDS
            if (appNo && /^\d{10,18}$/.test(String(appNo).trim())) {
                if (typeof window.downloadTnpdsPdfFromInput === 'function') {
                    return window.downloadTnpdsPdfFromInput(appNo);
                }
            }

            // 3. Fallback: Crisp Tamil-Unicode Customer Application Summary PDF
            const url = `/api/drafts/${encodeURIComponent(cleanMob)}/application-pdf${opQuery}`;
            const safeName = `Application_Draft_${cleanMob}${appNo ? '_' + appNo : ''}.pdf`;
            if (typeof window.triggerDownloadUrl === 'function') {
                return window.triggerDownloadUrl(url, safeName);
            }
            const a = document.createElement('a');
            a.href = url;
            a.download = safeName;
            document.body.appendChild(a);
            a.click();
            setTimeout(() => a.remove(), 500);
        }
        window.downloadCustomerApplicationForm = downloadCustomerApplicationForm;

        async function sendCustomerWhatsappUpdate(draftKeyOrMob) {
            const rawKey = String(draftKeyOrMob || '').trim();
            const d = (allOperatorDrafts || []).find(item => (item.draftId || item.mobileNumber) === rawKey)
                || (allOperatorDrafts || []).find(item => item.mobileNumber === rawKey);
            const cleanMob = String(d?.mobileNumber || (rawKey.includes('_') ? rawKey.split('_')[0] : rawKey)).replace(/\D/g, '').slice(-10);
            if (cleanMob.length !== 10 || !['6', '7', '8', '9'].includes(cleanMob[0])) {
                alert('⚠️ இந்த வாடிக்கையாளரின் சரியான 10-இலக்க மொபைல் எண் இல்லை.');
                return;
            }
            const custName = (d?.name && d.name !== 'வாடிக்கையாளர்') ? d.name : 'வாடிக்கையாளர்';
            const serviceLabel = d?.serviceName || d?.service || 'அரசு சேவை';
            const appNo = String(d?.applicationNumber || '').trim();
            const shopName = (localStorage.getItem('eseva_operator_name') || 'eSevaDraft இ-சேவை மையம்').trim();
            const isCompleted = Boolean(d?.status === 'COMPLETED' || d?.certificateReady === true);

            // Auto-copy the customer's Official Application / Certificate PDF directly to Windows Clipboard
            // so the operator can simply press Ctrl+V inside WhatsApp to send the PDF file (zero manual download/search)!
            let copiedPdf = false;
            try {
                if (window.esevaDesktopBridge && typeof window.esevaDesktopBridge.copyFileToClipboard === 'function') {
                    const opUid = localStorage.getItem('eseva_operator_uid') || '';
                    const opQuery = opUid ? `?operatorUid=${encodeURIComponent(opUid)}` : '';
                    const pdfUrl = `/api/drafts/${encodeURIComponent(rawKey || cleanMob)}/application-pdf${opQuery}`;
                    const pdfRes = await fetch(pdfUrl, { headers: opUid ? { 'x-operator-uid': opUid } : {} });
                    if (pdfRes.ok) {
                        const blob = await pdfRes.blob();
                        if (blob && blob.size > 100) {
                            const b64 = await new Promise((resolve, reject) => {
                                const reader = new FileReader();
                                reader.onloadend = () => resolve(String(reader.result || ''));
                                reader.onerror = reject;
                                reader.readAsDataURL(blob);
                            });
                            const safePrefix = isCompleted ? 'Certificate' : 'Application';
                            const clipRes = await window.esevaDesktopBridge.copyFileToClipboard({
                                base64Data: b64,
                                filename: `${safePrefix}_${appNo || cleanMob}.pdf`
                            });
                            copiedPdf = Boolean(clipRes && clipRes.success);
                        }
                    }
                }
            } catch (e) {
                console.warn('WhatsApp PDF clipboard copy notice:', e);
            }

            if (copiedPdf && typeof showInAppToast === 'function') {
                showInAppToast('📎 PDF கோப்பு Copy ஆகிவிட்டது — WhatsApp-ல் Ctrl + V அழுத்தி அனுப்புங்கள்!');
            }

            const message = isCompleted
                ? `வணக்கம் ${custName} அவர்களே,\n\nஉங்கள் *${serviceLabel}* சான்றிதழ் / அட்டை தயாராகிவிட்டது ✅${appNo ? `\n📌 பதிவு எண்: *${appNo}*` : ''}\n\n— *${shopName}*`
                : `வணக்கம் ${custName} அவர்களே,\n\nஉங்கள் *${serviceLabel}* விண்ணப்பம் வெற்றிகரமாகச் சமர்ப்பிக்கப்பட்டுவிட்டது ✅${appNo ? `\n📌 பதிவு எண்: *${appNo}*` : ''}\n\n— *${shopName}*`;

            const waUrl = `https://wa.me/91${cleanMob}?text=${encodeURIComponent(message)}`;
            window.open(waUrl, '_blank', 'noopener');
        }
        window.sendCustomerWhatsappUpdate = sendCustomerWhatsappUpdate;
