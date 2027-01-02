// =========================================================================
// public/js/modules/operator_notifications.js
//
// Universal Operator Notification Center (Visible to ALL Operators)
// -------------------------------------------------------------------------
// - Header Bell icon (#btnOperatorNotifications) with live unread badge
// - Real Windows Native Toast Popups + Windows Taskbar Red Badge (setOverlayIcon)
// - Smart Local Pending-Drafts Reminder Banner (1-click jump to Customer Desk)
// - Optional Background System Tray toggle (Desktop App only)
// - Zero extra AI cost (₹0) & zero notification spam (tracks read + toasted IDs)
// =========================================================================

(function initOperatorNotifications() {
    const READ_KEY = 'eseva_notif_read_ids_v1';
    const TOASTED_KEY = 'eseva_notif_toasted_ids_v1';
    const POLL_INTERVAL_MS = 180000; // 3 minutes lightweight poll

    let cachedNotifications = [];
    let pollTimer = null;
    let trayEnabled = true;

    const CATEGORY_META = {
        PORTAL_STATUS: { label: 'அரசு போர்ட்டல் நிலை', icon: '🏛️', bg: '#eff6ff', border: '#bfdbfe', color: '#1d4ed8' },
        UPDATE: { label: 'புதிய அப்டேட்', icon: '🎉', bg: '#ecfdf5', border: '#a7f3d0', color: '#047857' },
        ERROR_FIXED: { label: 'உங்கள் எரர் சரி ஆனது', icon: '✅', bg: '#dcfce7', border: '#86efac', color: '#15803d' },
        ANNOUNCEMENT: { label: 'முக்கிய அறிவிப்பு', icon: '📢', bg: '#fffbeb', border: '#fde68a', color: '#b45309' },
        TIP: { label: 'உதவிக்குறிப்பு', icon: '💡', bg: '#f5f3ff', border: '#ddd6fe', color: '#6d28d9' }
    };

    function getCurrentOperatorIdentity() {
        let uid = '';
        let mobile = '';
        try {
            uid = String(
                window.currentOperatorUid ||
                window.currentOperatorProfile?.uid ||
                localStorage.getItem('eseva_operator_uid') ||
                ''
            ).trim();
            mobile = String(
                window.currentOperatorProfile?.mobileNumber ||
                localStorage.getItem('eseva_operator_mobile') ||
                ''
            ).replace(/\D/g, '').slice(-10);
        } catch (_) {}
        return { uid, mobile };
    }

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function readIdSet(key) {
        try {
            const raw = JSON.parse(localStorage.getItem(key) || '[]');
            return new Set(Array.isArray(raw) ? raw : []);
        } catch (_) {
            return new Set();
        }
    }

    function writeIdSet(key, setObj) {
        try {
            const arr = Array.from(setObj).slice(-120);
            localStorage.setItem(key, JSON.stringify(arr));
        } catch (_) {}
    }

    function formatRelativeTamil(iso) {
        if (!iso) return '';
        try {
            const ts = Date.parse(iso);
            if (isNaN(ts)) return '';
            const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
            if (diffSec < 60) return 'இப்போது';
            const mins = Math.floor(diffSec / 60);
            if (mins < 60) return `${mins} நிமிடம் முன்`;
            const hrs = Math.floor(mins / 60);
            if (hrs < 24) return `${hrs} மணி முன்`;
            const days = Math.floor(hrs / 24);
            if (days < 7) return `${days} நாள் முன்`;
            return new Date(ts).toLocaleDateString('ta-IN', { day: '2-digit', month: 'short' });
        } catch (_) {
            return '';
        }
    }

    function generateTaskbarBadgeDataUrl(count) {
        try {
            const n = Math.max(0, Number(count || 0));
            if (n <= 0) return '';
            const canvas = document.createElement('canvas');
            canvas.width = 32;
            canvas.height = 32;
            const ctx = canvas.getContext('2d');
            if (!ctx) return '';

            ctx.clearRect(0, 0, 32, 32);
            // Crisp red notification badge with white outline
            ctx.beginPath();
            ctx.arc(16, 16, 15, 0, Math.PI * 2);
            ctx.fillStyle = '#ffffff';
            ctx.fill();

            ctx.beginPath();
            ctx.arc(16, 16, 13, 0, Math.PI * 2);
            ctx.fillStyle = '#ef4444';
            ctx.fill();

            ctx.fillStyle = '#ffffff';
            ctx.font = '900 17px "Segoe UI", Arial, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            const label = n > 9 ? '9+' : String(n);
            ctx.fillText(label, 16, 17);
            return canvas.toDataURL('image/png');
        } catch (_) {
            return '';
        }
    }

    function getUnreadNotifications() {
        const readSet = readIdSet(READ_KEY);
        return cachedNotifications.filter(n => n && n.id && !readSet.has(n.id));
    }

    function syncBadgesAndTaskbar() {
        const unreadCount = getUnreadNotifications().length;
        const badgeEl = document.getElementById('operatorNotifBadge');
        const bellBtn = document.getElementById('btnOperatorNotifications');
        if (badgeEl) {
            if (unreadCount > 0) {
                badgeEl.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
                badgeEl.style.display = 'inline-flex';
            } else {
                badgeEl.textContent = '0';
                badgeEl.style.display = 'none';
            }
        }
        if (bellBtn) {
            const icon = bellBtn.querySelector('i');
            if (icon) {
                icon.style.color = unreadCount > 0 ? '#059669' : '#475569';
            }
        }
        try {
            if (window.esevaDesktopBridge && typeof window.esevaDesktopBridge.setTaskbarBadge === 'function') {
                const badgeDataUrl = unreadCount > 0 ? generateTaskbarBadgeDataUrl(unreadCount) : '';
                window.esevaDesktopBridge.setTaskbarBadge({ count: unreadCount, badgeDataUrl }).catch(() => {});
            }
        } catch (_) {}
    }

    function fireNativePopupsForNewUnread(notifications) {
        const readSet = readIdSet(READ_KEY);
        const toastedSet = readIdSet(TOASTED_KEY);
        const brandNew = (Array.isArray(notifications) ? notifications : []).filter(n =>
            n && n.id && !readSet.has(n.id) && !toastedSet.has(n.id)
        );
        if (brandNew.length === 0) return;

        // Show at most the 1 latest native OS toast per batch so operator is NEVER spammed!
        const latest = brandNew[0];
        brandNew.forEach(n => toastedSet.add(n.id));
        writeIdSet(TOASTED_KEY, toastedSet);

        const meta = CATEGORY_META[latest.category] || CATEGORY_META.ANNOUNCEMENT;
        const toastTitle = `${meta.icon} ${latest.title}`;
        const toastBody = brandNew.length > 1
            ? `${latest.message} (+${brandNew.length - 1} புதிய அறிவிப்புகள்)`
            : latest.message;

        if (brandNew.some(n => n && (n.category === 'ERROR_FIXED' || n.actionType === 'RELOAD_HOTPATCH'))) {
            fetch('/api/system/sync-hotpatch', { method: 'POST' }).catch(() => {});
        }

        if (window.esevaDesktopBridge && typeof window.esevaDesktopBridge.showNativeNotification === 'function') {
            window.esevaDesktopBridge.showNativeNotification({
                title: toastTitle,
                body: toastBody,
                tag: latest.id
            }).catch(() => {});
        } else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            try {
                const n = new Notification(toastTitle, { body: toastBody });
                n.onclick = () => {
                    window.focus();
                    window.openOperatorNotificationsModal();
                };
            } catch (_) {}
        }
    }

    function countPendingSavedDrafts() {
        try {
            const list = Array.isArray(window.allOperatorDrafts) ? window.allOperatorDrafts : [];
            return list.filter(d => {
                if (!d || d.isDeleted) return false;
                const st = String(d.status || '').toUpperCase();
                return st !== 'SUBMITTED' && st !== 'COMPLETED' && !d.applicationNumber;
            }).length;
        } catch (_) {
            return 0;
        }
    }

    function ensureModalElement() {
        let modal = document.getElementById('operatorNotificationsModal');
        if (modal) return modal;
        modal = document.createElement('div');
        modal.id = 'operatorNotificationsModal';
        modal.setAttribute('onclick', 'if(event.target===this) closeOperatorNotificationsModal();');
        modal.style.cssText = 'display:none; position:fixed; inset:0; z-index:9996; background:rgba(15,23,42,0.52); backdrop-filter:blur(3px); align-items:flex-start; justify-content:flex-end; padding:66px 20px 20px;';
        modal.innerHTML = `
            <div style="width:100%; max-width:440px; max-height:82vh; background:#ffffff; border-radius:16px; border:1px solid #e2e8f0; box-shadow:0 22px 54px rgba(15,23,42,0.22); overflow:hidden; display:flex; flex-direction:column;">
                <div style="padding:14px 16px; border-bottom:1px solid #e2e8f0; background:#ffffff; display:flex; align-items:center; justify-content:space-between; gap:8px;">
                    <div style="display:flex; align-items:center; gap:9px;">
                        <span style="width:32px; height:32px; border-radius:10px; background:#ecfdf5; border:1px solid #a7f3d0; color:#059669; display:inline-flex; align-items:center; justify-content:center; font-size:14px;">
                            <i class="fa-solid fa-bell"></i>
                        </span>
                        <div>
                            <div style="font-size:14px; font-weight:800; color:#0f172a;">அறிவிப்புகள் (Notifications)</div>
                            <div style="font-size:11px; color:#64748b; font-weight:600;">போர்ட்டல் நிலை, அப்டேட்கள் & முக்கிய செய்திகள்</div>
                        </div>
                    </div>
                    <div style="display:flex; align-items:center; gap:6px;">
                        <button type="button" onclick="markAllOperatorNotificationsRead()" title="அனைத்தையும் படித்ததாகக் குறி" style="height:28px; padding:0 9px; border-radius:8px; border:1px solid #e2e8f0; background:#f8fafc; color:#334155; font-size:11px; font-weight:700; cursor:pointer;">✓ படித்தேன்</button>
                        <button type="button" onclick="closeOperatorNotificationsModal()" style="width:28px; height:28px; border-radius:8px; border:1px solid #e2e8f0; background:#ffffff; color:#64748b; font-size:13px; font-weight:800; cursor:pointer;">✕</button>
                    </div>
                </div>
                <div id="operatorNotificationsBody" style="padding:12px 14px; overflow-y:auto; flex:1; background:#f8fafc;"></div>
                <div id="operatorNotificationsFooter" style="display:none; padding:11px 14px; border-top:1px solid #e2e8f0; background:#ffffff;"></div>
            </div>
        `;
        document.body.appendChild(modal);
        return modal;
    }

    function renderNotificationsDrawer(overrideUnreadSet = null) {
        const body = document.getElementById('operatorNotificationsBody');
        const footer = document.getElementById('operatorNotificationsFooter');
        if (!body) return;

        const readSet = readIdSet(READ_KEY);
        const pendingDrafts = countPendingSavedDrafts();
        let html = '';

        // 1. Smart Local Pending-Drafts Reminder Card (Actionable, Zero Spam)
        if (pendingDrafts > 0) {
            html += `
                <div onclick="window.__notifJumpToSavedDrafts()" style="cursor:pointer; background:#ecfdf5; border:1.5px solid #a7f3d0; border-radius:12px; padding:11px 13px; margin-bottom:11px; display:flex; align-items:center; justify-content:space-between; gap:10px; transition:all 0.15s;">
                    <div>
                        <div style="font-size:12px; font-weight:800; color:#065f46;">📋 ${pendingDrafts} வாடிக்கையாளர் விண்ணப்பம் பாதியில் உள்ளது</div>
                        <div style="font-size:11px; color:#047857; margin-top:2px;">சேமித்த விண்ணப்பங்களை உடனே தொடர இங்கே கிளிக் செய்யவும் →</div>
                    </div>
                    <span style="flex-shrink:0; height:26px; padding:0 10px; border-radius:8px; background:#059669; color:#ffffff; font-size:11px; font-weight:800; display:inline-flex; align-items:center;">தொடர்</span>
                </div>
            `;
        }

        // 2. Broadcast Announcements Feed
        if (!cachedNotifications || cachedNotifications.length === 0) {
            html += `
                <div style="text-align:center; padding:32px 16px; color:#64748b; background:#ffffff; border:1px dashed #cbd5e1; border-radius:12px;">
                    <div style="font-size:26px; margin-bottom:6px;">🔔</div>
                    <div style="font-size:13px; font-weight:800; color:#0f172a;">இப்போது புதிய அறிவிப்புகள் இல்லை</div>
                    <div style="font-size:11.5px; margin-top:4px; line-height:1.5;">அரசு போர்ட்டல் நிலை, புதிய சேவை அப்டேட்கள் வந்தவுடன் உடனே இங்கே தோன்றும்.</div>
                </div>
            `;
        } else {
            html += cachedNotifications.map(n => {
                const meta = CATEGORY_META[n.category] || CATEGORY_META.ANNOUNCEMENT;
                const isUnread = overrideUnreadSet ? overrideUnreadSet.has(n.id) : !readSet.has(n.id);
                const isPersonal = n.targetScope === 'OPERATOR';
                let actionBtnHtml = '';
                if (n.category === 'ERROR_FIXED' || n.actionType === 'RELOAD_HOTPATCH') {
                    actionBtnHtml = `
                        <div style="margin-top:8px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <button type="button" onclick="window.__notifSyncHotpatchNow(this)" style="height:28px; padding:0 11px; border-radius:8px; border:none; background:#15803d; color:#ffffff; font-size:11px; font-weight:800; cursor:pointer;">⚡ திருத்தத்தைப் புதுப்பி</button>
                        </div>
                    `;
                } else if (n.category === 'UPDATE' || n.actionType === 'UPDATE_APP') {
                    const safeUrl = escapeHtml(n.actionUrl || 'https://esevadraft.in');
                    actionBtnHtml = `
                        <div style="margin-top:8px; display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                            <button type="button" onclick="window.__notifTriggerUpdate('${safeUrl}', this)" style="height:28px; padding:0 11px; border-radius:8px; border:none; background:#059669; color:#ffffff; font-size:11px; font-weight:800; cursor:pointer;">⚡ இப்போதே அப்டேட் செய்</button>
                        </div>
                    `;
                }
                return `
                    <div style="background:#ffffff; border:1px solid ${isUnread ? '#a7f3d0' : '#e2e8f0'}; border-left:3.5px solid ${isUnread ? '#059669' : meta.border}; border-radius:11px; padding:11px 13px; margin-bottom:9px; box-shadow:0 1px 3px rgba(15,23,42,0.04);">
                        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:5px; flex-wrap:wrap;">
                            <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap;">
                                <span style="display:inline-flex; align-items:center; gap:5px; font-size:10.5px; font-weight:800; padding:2px 8px; border-radius:999px; background:${meta.bg}; color:${meta.color}; border:1px solid ${meta.border};">
                                    ${meta.icon} ${escapeHtml(meta.label)}
                                </span>
                                ${isPersonal ? '<span style="font-size:10px; font-weight:800; padding:2px 7px; border-radius:999px; background:#fef3c7; color:#92400e; border:1px solid #fde68a;">🎯 உங்களுக்கு மட்டும்</span>' : ''}
                            </div>
                            <span style="display:inline-flex; align-items:center; gap:5px; font-size:10.5px; color:#64748b; font-weight:600;">
                                ${isUnread ? '<span style="width:7px; height:7px; border-radius:50%; background:#059669; display:inline-block;"></span>' : ''}
                                ${escapeHtml(formatRelativeTamil(n.createdAt))}
                            </span>
                        </div>
                        <div style="font-size:13px; font-weight:800; color:#0f172a; margin-bottom:3px; line-height:1.35;">${escapeHtml(n.title)}</div>
                        <div style="font-size:12px; color:#334155; line-height:1.5; white-space:pre-line;">${escapeHtml(n.message)}</div>
                        ${actionBtnHtml}
                    </div>
                `;
            }).join('');
        }

        body.innerHTML = html;

        // 3. Optional Background Tray Toggle (Desktop App ONLY)
        if (footer && window.esevaDesktopBridge && typeof window.esevaDesktopBridge.setBackgroundTrayPref === 'function') {
            footer.style.display = 'block';
            footer.innerHTML = `
                <label style="display:flex; align-items:center; justify-content:space-between; gap:10px; cursor:pointer; user-select:none;">
                    <div>
                        <div style="font-size:11.5px; font-weight:800; color:#0f172a;">🔔 ஆப் மூடிய பிறகும் Windows அறிவிப்பு வரட்டும்</div>
                        <div style="font-size:10.5px; color:#64748b; margin-top:1px;">கம்ப்யூட்டர் ஆன் ஆனதும் அமைதியாக Tray-ல் இயங்கி முக்கிய செய்திகளைக் காட்டும்</div>
                    </div>
                    <input type="checkbox" id="notifBackgroundTrayToggle" ${trayEnabled ? 'checked' : ''} onchange="window.__toggleNotifBackgroundTray(this.checked)" style="width:18px; height:18px; accent-color:#059669; cursor:pointer; flex-shrink:0;">
                </label>
                <div id="notifBackgroundTrayStatus" style="display:none; font-size:10.5px; font-weight:700; color:#059669; margin-top:5px;"></div>
            `;
        }
    }

    window.__notifJumpToSavedDrafts = function () {
        window.closeOperatorNotificationsModal();
        if (typeof window.switchWorkspaceView === 'function') {
            window.switchWorkspaceView('desk');
        }
        setTimeout(() => {
            if (typeof window.setDeskStatusFilter === 'function') {
                window.setDeskStatusFilter('SAVED');
            }
        }, 120);
    };

    window.__toggleNotifBackgroundTray = async function (checked) {
        trayEnabled = Boolean(checked);
        const stEl = document.getElementById('notifBackgroundTrayStatus');
        try {
            if (window.esevaDesktopBridge && typeof window.esevaDesktopBridge.setBackgroundTrayPref === 'function') {
                const res = await window.esevaDesktopBridge.setBackgroundTrayPref(trayEnabled);
                trayEnabled = Boolean(res?.enabled);
            }
            if (stEl) {
                stEl.style.display = 'block';
                stEl.textContent = trayEnabled
                    ? '✅ இயக்கம் ON — ஆப் மூடினாலும் & கம்ப்யூட்டர் ஆன் ஆனதும் அமைதியாக Tray-ல் இருந்து அறிவிப்பு வரும்!'
                    : 'ℹ️ இயக்கம் OFF — ஆப் மூடும்போது முழுமையாக வெளியேறும் (Auto-Start நிறுத்தப்பட்டது).';
            }
        } catch (_) {}
    };

    window.__notifSyncHotpatchNow = async function (btnEl) {
        if (btnEl) {
            btnEl.disabled = true;
            btnEl.textContent = '⏳ புதுப்பிக்கப்படுகிறது...';
        }
        try {
            const resp = await fetch('/api/system/sync-hotpatch', { method: 'POST' });
            const data = await resp.json().catch(() => ({}));
            if (data && data.applied && (data.uiReloadRequired || data.requiresUiReload)) {
                if (btnEl) {
                    btnEl.style.background = '#059669';
                    btnEl.textContent = '✅ புது அப்டேட் தயார் — திறக்கிறது...';
                }
                setTimeout(() => window.location.reload(), 700);
                return;
            }
            if (btnEl) {
                btnEl.style.background = '#059669';
                btnEl.textContent = (data && data.applied)
                    ? '✅ புதுப்பிக்கப்பட்டது — Start பண்ணலாம்!'
                    : '✅ ஏற்கனவே புதுப்பிக்கப்பட்டுள்ளது — Start பண்ணலாம்!';
            }
        } catch (_) {
            if (btnEl) {
                btnEl.disabled = false;
                btnEl.textContent = '⚡ மீண்டும் முயற்சி';
            }
        }
    };

    window.__notifTriggerUpdate = async function (fallbackUrl, btnEl) {
        if (btnEl) {
            btnEl.disabled = true;
            btnEl.textContent = '⏳ அப்டேட் சரிபார்க்கப்படுகிறது...';
        }
        try {
            const resp = await fetch('/api/system/sync-hotpatch', { method: 'POST' });
            const data = await resp.json().catch(() => ({}));
            if (data && data.applied && (data.uiReloadRequired || data.requiresUiReload)) {
                if (btnEl) {
                    btnEl.style.background = '#059669';
                    btnEl.textContent = '✅ புதிய அப்டேட் தயார் — திறக்கிறது...';
                }
                setTimeout(() => window.location.reload(), 700);
                return;
            }
        } catch (_) {}

        const bridge = window.esevaDesktopBridge;
        if (bridge) {
            try {
                const st = typeof bridge.getAppUpdateState === 'function' ? await bridge.getAppUpdateState() : null;
                if (st && st.status === 'ready' && typeof bridge.installAppUpdate === 'function') {
                    if (btnEl) btnEl.textContent = '🔄 ஆப் புதுப்பித்து மீண்டும் திறக்கிறது...';
                    await bridge.installAppUpdate();
                    return;
                }
                if (st && st.status === 'downloading') {
                    if (btnEl) {
                        btnEl.disabled = false;
                        btnEl.textContent = `⏳ பதிவிறக்கம் ஆகிறது (${Math.round(st.percent || 0)}%)...`;
                    }
                    return;
                }
                if (typeof bridge.checkForAppUpdates === 'function') {
                    const chk = await bridge.checkForAppUpdates();
                    const nextSt = chk && chk.state ? chk.state : null;
                    if (nextSt && nextSt.status === 'ready' && typeof bridge.installAppUpdate === 'function') {
                        if (btnEl) btnEl.textContent = '🔄 ஆப் புதுப்பித்து மீண்டும் திறக்கிறது...';
                        await bridge.installAppUpdate();
                        return;
                    }
                    if (nextSt && nextSt.status === 'downloading') {
                        if (btnEl) {
                            btnEl.disabled = false;
                            btnEl.textContent = `⏳ பதிவிறக்கம் ஆகிறது (${Math.round(nextSt.percent || 0)}%)...`;
                        }
                        return;
                    }
                    if (chk && chk.mode === 'store-managed') {
                        if (btnEl) {
                            btnEl.disabled = false;
                            btnEl.textContent = '✅ Microsoft Store / Cloud அப்டேட் சரிபார்க்கப்பட்டது!';
                        }
                        return;
                    }
                }
            } catch (_) {}

            const cleanFallback = String(fallbackUrl || '').trim().replace(/\/+$/, '');
            if (cleanFallback && cleanFallback !== 'https://esevadraft.in' && typeof bridge.openExternalUrl === 'function') {
                bridge.openExternalUrl(fallbackUrl);
                if (btnEl) {
                    btnEl.disabled = false;
                    btnEl.textContent = '⬇️ அப்டேட் பக்கம் திறக்கப்பட்டது';
                }
                return;
            }
            if (btnEl) {
                btnEl.disabled = false;
                btnEl.textContent = '✅ உங்கள் ஆப் லேட்டஸ்ட் பதிப்பில் உள்ளது!';
            }
            return;
        }

        const cleanFallback = String(fallbackUrl || '').trim().replace(/\/+$/, '');
        if (cleanFallback && !cleanFallback.startsWith(window.location.origin)) {
            window.open(fallbackUrl, '_blank', 'noopener');
        } else {
            window.location.reload();
        }
    };

    async function refreshOperatorNotifications(silent = true) {
        try {
            const ident = getCurrentOperatorIdentity();
            const qs = new URLSearchParams({ limit: '30' });
            if (ident.uid) qs.set('uid', ident.uid);
            if (ident.mobile) qs.set('mobile', ident.mobile);
            const headers = {};
            if (ident.uid) headers['x-operator-uid'] = ident.uid;
            if (ident.mobile) headers['x-operator-mobile'] = ident.mobile;
            const resp = await fetch(`/api/notifications?${qs.toString()}`, { headers });
            if (!resp.ok) return cachedNotifications;
            const data = await resp.json();
            if (data && data.success && Array.isArray(data.notifications)) {
                cachedNotifications = data.notifications;
                syncBadgesAndTaskbar();
                fireNativePopupsForNewUnread(cachedNotifications);
                const modal = document.getElementById('operatorNotificationsModal');
                if (!silent || (modal && modal.style.display === 'flex')) {
                    renderNotificationsDrawer();
                }
            }
        } catch (_) {}
        return cachedNotifications;
    }

    window.refreshOperatorNotifications = refreshOperatorNotifications;

    function markCachedNotificationsSeen() {
        if (!Array.isArray(cachedNotifications) || cachedNotifications.length === 0) {
            syncBadgesAndTaskbar();
            return;
        }
        const readSet = readIdSet(READ_KEY);
        const toastedSet = readIdSet(TOASTED_KEY);
        let changed = false;
        cachedNotifications.forEach(n => {
            if (n && n.id) {
                if (!readSet.has(n.id)) { readSet.add(n.id); changed = true; }
                if (!toastedSet.has(n.id)) { toastedSet.add(n.id); changed = true; }
            }
        });
        if (changed) {
            writeIdSet(READ_KEY, readSet);
            writeIdSet(TOASTED_KEY, toastedSet);
        }
        syncBadgesAndTaskbar();
    }

    window.openOperatorNotificationsModal = async function () {
        const modal = ensureModalElement();
        modal.style.display = 'flex';
        try {
            if (window.esevaDesktopBridge && typeof window.esevaDesktopBridge.getBackgroundTrayPref === 'function') {
                const pref = await window.esevaDesktopBridge.getBackgroundTrayPref();
                trayEnabled = Boolean(pref && pref.enabled);
            }
        } catch (_) {}
        const sessionUnreadIds = new Set(getUnreadNotifications().map(n => n.id));
        renderNotificationsDrawer(sessionUnreadIds);
        markCachedNotificationsSeen();
        await refreshOperatorNotifications(false);
        getUnreadNotifications().forEach(n => { if (n && n.id) sessionUnreadIds.add(n.id); });
        markCachedNotificationsSeen();
        renderNotificationsDrawer(sessionUnreadIds);
    };

    window.closeOperatorNotificationsModal = function () {
        markCachedNotificationsSeen();
        const modal = document.getElementById('operatorNotificationsModal');
        if (modal) modal.style.display = 'none';
    };

    window.markAllOperatorNotificationsRead = function () {
        const readSet = readIdSet(READ_KEY);
        const toastedSet = readIdSet(TOASTED_KEY);
        cachedNotifications.forEach(n => {
            if (n && n.id) {
                readSet.add(n.id);
                toastedSet.add(n.id);
            }
        });
        writeIdSet(READ_KEY, readSet);
        writeIdSet(TOASTED_KEY, toastedSet);
        syncBadgesAndTaskbar();
        renderNotificationsDrawer();
    };

    // Listen for clicks on Windows Native Toast Notifications -> open drawer directly!
    try {
        if (window.esevaDesktopBridge && typeof window.esevaDesktopBridge.onOpenNotificationsDrawer === 'function') {
            window.esevaDesktopBridge.onOpenNotificationsDrawer(() => {
                window.openOperatorNotificationsModal();
            });
        }
    } catch (_) {}

    // Smart Zero-Spam First-Week Habit Reminder (Day 2 & Day 4 ONLY):
    // Helps brand-new installers remember eSevaDraft during their first week when
    // Windows Auto-Start launches the app quietly in the background System Tray.
    // Never repeats after Day 4 and skips if operator already printed QR poster!
    function runFirstWeekHabitReminder() {
        try {
            const FIRST_SEEN_KEY = 'eseva_first_seen_ts_v1';
            const D2_KEY = 'eseva_habit_d2_done_v1';
            const D4_KEY = 'eseva_habit_d4_done_v1';
            const now = Date.now();
            let firstSeen = parseInt(localStorage.getItem(FIRST_SEEN_KEY) || '0', 10) || 0;
            if (!firstSeen) {
                localStorage.setItem(FIRST_SEEN_KEY, String(now));
                return;
            }
            if (!(window.esevaDesktopBridge && typeof window.esevaDesktopBridge.showNativeNotification === 'function')) {
                return;
            }
            const ageHours = (now - firstSeen) / (1000 * 60 * 60);
            const todayKey = new Date().toISOString().slice(0, 10);
            if (localStorage.getItem('eseva_last_tool_active_day_v1') === todayKey) {
                return; // Operator already used a tool today — zero interruption!
            }

            // Day 2 gentle reminder (between 20h and 72h after first run)
            if (ageHours >= 20 && ageHours < 72 && localStorage.getItem(D2_KEY) !== '1') {
                localStorage.setItem(D2_KEY, '1');
                window.esevaDesktopBridge.showNativeNotification({
                    title: '⚡ eSevaDraft ரெடி! — 7 இலவச இ-சேவை டூல்ஸ்',
                    body: 'PDF சுருக்கி (<200KB), கிரீன் டிக் சைன் ✅ & ஆதார் மெர்ஜ் — 1 கிளிக்கில் திறக்க இங்கே கிளிக் செய்யவும்!',
                    tag: 'eseva_habit_day2'
                }).catch(() => {});
                return;
            }

            // Day 4 QR Poster reminder (between 72h and 144h, ONLY if QR poster not printed yet)
            if (ageHours >= 72 && ageHours < 144 && localStorage.getItem(D4_KEY) !== '1' && localStorage.getItem('eseva_qr_poster_printed_v1') !== '1') {
                localStorage.setItem(D4_KEY, '1');
                window.esevaDesktopBridge.showNativeNotification({
                    title: '📲 கடை மேஜை A5 QR போஸ்டர் ரெடி!',
                    body: 'கஸ்டமர் நம்பர் சேவ் செய்யாமல் போன் போட்டோ நேராக PC-க்கு வர — 1 கிளிக்கில் QR போஸ்டர் பிரிண்ட் எடுங்கள்!',
                    tag: 'eseva_habit_day4'
                }).catch(() => {});
            }
        } catch (_) {}
    }

    // Initial lightweight fetch after UI first-paint + gentle 3-minute poll
    function bootstrapNotifications() {
        setTimeout(() => { refreshOperatorNotifications(true); }, 4200);
        setTimeout(() => { runFirstWeekHabitReminder(); }, 18000);
        if (pollTimer) clearInterval(pollTimer);
        pollTimer = setInterval(() => { refreshOperatorNotifications(true); }, POLL_INTERVAL_MS);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootstrapNotifications);
    } else {
        bootstrapNotifications();
    }
})();
