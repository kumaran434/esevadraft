/**
 * header_nav_manager.js
 * Centralized, reliable header navigation and state manager for eSevaDraft.
 * Strictly compliant with: < 300 lines modular architecture.
 */

(function (window) {
    'use strict';

    /**
     * Updates the header buttons based on active tab, role, and active customer status.
     * @param {string} tab - Current active tab ('operator', 'citizen', 'locker', 'admin', 'auth')
     * @param {string} role - Current role ('operator', 'citizen')
     */
    function updateHeaderNavigationState(tab, role) {
        const isAuthScreenVisible = (function () {
            const auth = document.getElementById('authScreen');
            return auth && auth.style.display !== 'none';
        })();

        const currentRole = role || localStorage.getItem('eseva_user_role') || 'citizen';
        const isOp = currentRole === 'operator';
        const activeCustMob = localStorage.getItem('eseva_active_customer_mobile');
        const hasActiveCustomer = Boolean(activeCustMob && activeCustMob.trim().length >= 10);
        const activeDomTab = (function () {
            const activePanel = document.querySelector('.tab-panel.active');
            return activePanel && activePanel.id ? activePanel.id.replace(/^panel-/, '') : '';
        })();
        const currentTab = tab || activeDomTab || (isOp ? 'operator' : 'citizen');

        const btnBackDesk = document.getElementById('btnBackToOperator');
        const btnHome = document.getElementById('btnHeaderHome');
        const btnTools = document.getElementById('btnHeaderTools');
        const btnShare = document.getElementById('btnHeaderShareApp');
        const btnFeedback = document.getElementById('btnHeaderFeedback');
        const btnHelp = document.getElementById('btnHeaderHelp');
        const btnMoreMenu = document.getElementById('btnHeaderMoreMenu');
        const btnFieldLab = document.getElementById('btnHeaderFieldLab');
        const btnReset = document.getElementById('btnHeaderReset');
        const btnCounterQr = document.getElementById('btnInstantCounterQr');
        const profileBadge = document.getElementById('authProfileBadge');
        const btnLogout = document.getElementById('btnLogoutNav');
        const devMockBadge = document.getElementById('devMockModeBadge');

        // 1. If Auth Screen is visible, hide all interactive header action buttons but KEEP window controls
        if (isAuthScreenVisible) {
            if (btnBackDesk) btnBackDesk.style.display = 'none';
            if (btnHome) btnHome.style.display = 'none';
            if (btnTools) btnTools.style.display = 'none';
            if (btnShare) btnShare.style.display = 'none';
            if (btnFeedback) btnFeedback.style.display = 'none';
            if (btnHelp) btnHelp.style.display = 'none';
            if (btnMoreMenu) btnMoreMenu.style.display = 'none';
            if (btnFieldLab) btnFieldLab.style.display = 'none';
            const btnAdminRadar = document.getElementById('btnAdminRadarNav');
            if (btnAdminRadar) btnAdminRadar.style.display = 'none';
            const btnFounderGal = document.getElementById('btnFounderGalleryNav');
            if (btnFounderGal) btnFounderGal.style.display = 'none';
            const btnNotif = document.getElementById('btnOperatorNotifications');
            if (btnNotif) btnNotif.style.display = 'none';
            const btnQrDrop = document.getElementById('btnQrDropInbox');
            if (btnQrDrop) btnQrDrop.style.display = 'none';
            if (btnReset) btnReset.style.display = 'none';
            if (btnCounterQr) btnCounterQr.style.display = 'none';
            if (profileBadge) profileBadge.style.display = 'none';
            if (btnLogout) btnLogout.style.display = 'none';
            if (devMockBadge) devMockBadge.style.display = 'none';
            initDesktopWindowControls();
            return;
        }

        // 2. Profile Badge & Unified Profile Menu (Always visible when logged in)
        if (profileBadge) profileBadge.style.display = 'inline-flex';
        if (btnLogout) btnLogout.style.display = 'flex';
        if (btnHome) btnHome.style.display = 'inline-flex';
        if (btnTools) btnTools.style.display = 'inline-flex';
        if (btnShare) btnShare.style.display = isOp ? 'flex' : 'none';
        if (btnFeedback) btnFeedback.style.display = isOp ? 'flex' : 'none';
        if (btnHelp) btnHelp.style.display = isOp ? 'flex' : 'none';
        if (btnMoreMenu) btnMoreMenu.style.display = 'none';
        const btnQrDrop2 = document.getElementById('btnQrDropInbox');
        if (btnQrDrop2) btnQrDrop2.style.display = isOp ? 'inline-flex' : 'none';
        if (devMockBadge) devMockBadge.style.display = 'none';

        // 3. Tab-specific display logic
        if (currentTab === 'operator') {
            // Operator Dashboard / Table view:
            // Desk button: Keep persistently visible so header icons never jump or vanish
            if (btnBackDesk) btnBackDesk.style.display = isOp ? 'inline-flex' : 'none';
            // Counter QR button: Visible for instant customer scanning
            if (btnCounterQr) btnCounterQr.style.display = isOp ? 'inline-flex' : 'none';
            // Reset button: Hidden on desk overview (operator uses desk table controls)
            if (btnReset) btnReset.style.display = 'none';
        } else if (currentTab === 'citizen') {
            // Chat / Intake View:
            if (isOp) {
                // Operator in chat:
                if (btnBackDesk) btnBackDesk.style.display = 'inline-flex';
                if (btnCounterQr) btnCounterQr.style.display = 'inline-flex';
                if (btnReset) btnReset.style.display = 'inline-flex';
            } else {
                // Public Citizen in chat:
                if (btnBackDesk) btnBackDesk.style.display = 'none';
                if (btnCounterQr) btnCounterQr.style.display = 'none';
                if (btnReset) btnReset.style.display = 'inline-flex';
            }
        } else {
            // Other tabs (locker, admin):
            if (btnBackDesk) btnBackDesk.style.display = isOp ? 'inline-flex' : 'none';
            if (btnCounterQr) btnCounterQr.style.display = isOp ? 'inline-flex' : 'none';
            if (btnReset) btnReset.style.display = 'none';
        }

        if (btnHome) btnHome.classList.toggle('nav-btn-current', currentTab === 'citizen');
        if (btnBackDesk) btnBackDesk.classList.toggle('nav-btn-current', currentTab === 'operator');
        if (btnTools) btnTools.classList.toggle('nav-btn-current', currentTab === 'tools');

        // 4. Update dynamic button labels / tooltips
        if (btnBackDesk) {
            btnBackDesk.setAttribute('title', 'மையம் பணிப்பகுதிக்குத் திரும்பு (Operator Desk)');
            btnBackDesk.setAttribute('data-tooltip', 'மையம் பணிப்பகுதி (Desk)');
        }
        if (btnReset) {
            btnReset.setAttribute('title', 'நடப்பு உரையாடலை மீட்டமை (Reset Session)');
            btnReset.setAttribute('data-tooltip', 'மீட்டமை (Reset)');
        }
        if (btnCounterQr) {
            btnCounterQr.setAttribute('title', 'வாடிக்கையாளர் QR குறியீடு (Counter QR)');
            btnCounterQr.setAttribute('data-tooltip', 'கவுண்டர் QR');
        }

        // 5. Ensure desktop window controls are initialized
        initDesktopWindowControls();
    }

    /**
     * Determines whether the app is executing inside the native Electron Desktop App container.
     */
    function isDesktopAppRuntime() {
        if (window.esevaDesktopBridge && window.esevaDesktopBridge.isDesktopApp) return true;
        const ua = (navigator.userAgent || '').toLowerCase();
        if (ua.includes('electron') || ua.includes('esevadraft')) return true;
        if (typeof window.process === 'object' && window.process && window.process.versions && window.process.versions.electron) return true;
        return false;
    }

    /**
     * Initializes integrated desktop app window controls (Minimize, Maximize, Close).
     * Shown exclusively when running inside the Electron Desktop App.
     */
    function initDesktopWindowControls() {
        const isDesktop = isDesktopAppRuntime();
        const winControls = document.getElementById('desktopWindowControls');
        if (!winControls) return;

        if (isDesktop) {
            winControls.style.display = 'inline-flex';

            const btnMin = document.getElementById('winBtnMinimize');
            const btnMax = document.getElementById('winBtnMaximize');
            const btnClose = document.getElementById('winBtnClose');
            const maxIcon = document.getElementById('winMaximizeIcon');

            if (btnMin && !btnMin.dataset.bound) {
                btnMin.dataset.bound = 'true';
                btnMin.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (window.esevaDesktopBridge && window.esevaDesktopBridge.minimizeWindow) {
                        window.esevaDesktopBridge.minimizeWindow();
                    }
                });
            }

            if (btnMax && !btnMax.dataset.bound) {
                btnMax.dataset.bound = 'true';
                btnMax.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (window.esevaDesktopBridge && window.esevaDesktopBridge.maximizeWindow) {
                        window.esevaDesktopBridge.maximizeWindow();
                    }
                });
            }

            if (btnClose && !btnClose.dataset.bound) {
                btnClose.dataset.bound = 'true';
                btnClose.addEventListener('click', (e) => {
                    e.preventDefault();
                    if (window.esevaDesktopBridge && window.esevaDesktopBridge.closeWindow) {
                        window.esevaDesktopBridge.closeWindow();
                    }
                });
            }

            // Sync maximize / restore icon dynamically
            if (window.esevaDesktopBridge && window.esevaDesktopBridge.isWindowMaximized && maxIcon) {
                window.esevaDesktopBridge.isWindowMaximized().then((isMax) => {
                    if (isMax) {
                        maxIcon.className = 'fa-solid fa-clone';
                    } else {
                        maxIcon.className = 'fa-regular fa-square';
                    }
                }).catch(() => {});
            }

            if (window.esevaDesktopBridge && window.esevaDesktopBridge.onMaximizeChanged && maxIcon && !maxIcon.dataset.listening) {
                maxIcon.dataset.listening = 'true';
                window.esevaDesktopBridge.onMaximizeChanged((isMax) => {
                    if (isMax) {
                        maxIcon.className = 'fa-solid fa-clone';
                    } else {
                        maxIcon.className = 'fa-regular fa-square';
                    }
                });
            }
        } else {
            winControls.style.display = 'none';
        }
    }

    /**
     * Initializes universal web browser download cues (Top announcement banner on web).
     * Shown exclusively when browsing via standard web browsers (Chrome, Edge, Firefox),
     * and completely purged/removed when running inside the native Electron Desktop App.
     */
    function initWebDownloadTriggers() {
        const isDesktop = isDesktopAppRuntime();
        const navDlBtn = document.getElementById('btnDesktopDownloadNav');
        const webDlBanner = document.getElementById('universalWebDownloadBanner');

        if (isDesktop) {
            // Strictly inside Desktop App: NEVER show download button, banner, or download cards
            if (navDlBtn) navDlBtn.remove();
            if (webDlBanner) webDlBanner.remove();
            document.querySelectorAll('.web-only-download-card').forEach((el) => el.remove());
        } else {
            // On Web Browser: Show prominent banner
            if (webDlBanner) webDlBanner.style.display = 'flex';
        }
    }

    function syncHeaderAppVersionBadge() {
        const applyVer = (rawVer) => {
            if (!rawVer) return;
            const vText = String(rawVer).startsWith('v') ? String(rawVer) : `v${rawVer}`;
            const headerBadge = document.getElementById('headerAppVersionBadge');
            if (headerBadge) headerBadge.textContent = vText;
            document.querySelectorAll('.app-version-num').forEach((el) => { el.textContent = vText; });
            document.querySelectorAll('.app-version-tag').forEach((el) => { el.textContent = `புதிய பதிப்பு ${vText}`; });
        };
        if (window.esevaDesktopBridge && window.esevaDesktopBridge.version) {
            applyVer(window.esevaDesktopBridge.version);
        }
        if (typeof fetch === 'function') {
            fetch('/api/download/version')
                .then((r) => r.ok ? r.json() : null)
                .then((d) => { if (d && d.latestVersion) applyVer(d.latestVersion); })
                .catch(() => {});
        }
    }

    function initAppUpdateHeaderPill() {
        const btn = document.getElementById('btnHeaderRestartUpdate');
        const txt = document.getElementById('btnHeaderRestartUpdateText');
        const bridge = window.esevaDesktopBridge;
        if (!btn || !txt || !isDesktopAppRuntime() || !bridge) return;

        const applyUpdateUi = (state) => {
            if (!state || !state.status || state.status === 'idle') {
                btn.style.display = 'none';
                return;
            }
            const verLabel = state.version ? ` v${String(state.version).replace(/^v/i, '')}` : '';
            const icon = btn.querySelector('i');
            if (state.status === 'downloading') {
                const pct = typeof state.percent === 'number' ? Math.max(0, Math.min(100, Math.round(state.percent))) : 0;
                btn.style.display = 'inline-flex';
                btn.disabled = true;
                btn.style.cursor = 'default';
                btn.style.background = 'rgba(30, 41, 59, 0.85)';
                btn.style.borderColor = 'rgba(148, 163, 184, 0.4)';
                btn.style.boxShadow = 'none';
                if (icon) icon.className = 'fa-solid fa-spinner fa-spin';
                txt.textContent = `அப்டேட்${verLabel}: ${pct}%`;
                btn.title = 'புதிய பதிப்பு பின்னணியில் தானாகவே பதிவிறக்கம் ஆகிறது...';
            } else if (state.status === 'ready') {
                btn.style.display = 'inline-flex';
                btn.disabled = false;
                btn.style.cursor = 'pointer';
                btn.style.background = 'linear-gradient(135deg, #10b981 0%, #059669 100%)';
                btn.style.borderColor = 'rgba(52, 211, 153, 0.78)';
                btn.style.boxShadow = '0 2px 10px rgba(16, 185, 129, 0.42)';
                if (icon) icon.className = 'fa-solid fa-arrows-rotate';
                txt.textContent = `Restart to Update${verLabel}`;
                btn.title = `புதிய பதிப்பு${verLabel} தயார்! கிளிக் செய்தால் தானாகவே புதுப்பித்து ஆப் மீண்டும் திறக்கும்.`;
            } else if (state.status === 'fallback-available') {
                btn.style.display = 'inline-flex';
                btn.disabled = false;
                btn.style.cursor = 'pointer';
                btn.style.background = 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)';
                btn.style.borderColor = 'rgba(96, 165, 250, 0.75)';
                btn.style.boxShadow = '0 2px 10px rgba(37, 99, 235, 0.35)';
                if (icon) icon.className = 'fa-solid fa-download';
                txt.textContent = `Update${verLabel}`;
                btn.title = `புதிய பதிப்பு${verLabel} கிடைக்கிறது — பதிவிறக்க கிளிக் செய்யவும்.`;
            }
        };

        if (!btn.dataset.updateBound) {
            btn.dataset.updateBound = 'true';
            btn.addEventListener('click', () => {
                if (btn.disabled || typeof bridge.installAppUpdate !== 'function') return;
                btn.disabled = true;
                const icon = btn.querySelector('i');
                if (icon) icon.className = 'fa-solid fa-spinner fa-spin';
                txt.textContent = 'புதுப்பிக்கிறது...';
                bridge.installAppUpdate().catch(() => {
                    btn.disabled = false;
                });
            });
        }

        if (typeof bridge.onAppUpdateStatus === 'function' && !btn.dataset.updateListening) {
            btn.dataset.updateListening = 'true';
            bridge.onAppUpdateStatus(applyUpdateUi);
        }
        if (typeof bridge.getAppUpdateState === 'function') {
            bridge.getAppUpdateState().then(applyUpdateUi).catch(() => {});
        }
    }

    function initLivePortalNoticeBar() {
        const bar = document.getElementById('livePortalNoticeBar');
        const txt = document.getElementById('livePortalNoticeText');
        const icon = document.getElementById('livePortalNoticeIcon');
        if (!bar || !txt) return;

        const refreshNotice = () => {
            fetch('/api/system/live-notice')
                .then(r => r.ok ? r.json() : null)
                .then(data => {
                    const n = data && data.liveNotice;
                    if (!n || n.active !== true || !n.messageTamil) {
                        bar.style.display = 'none';
                        return;
                    }
                    txt.textContent = n.messageTamil;
                    if (n.level === 'error') {
                        bar.style.background = 'linear-gradient(90deg, #7f1d1d 0%, #991b1b 100%)';
                        bar.style.borderBottomColor = '#ef4444';
                        if (icon) icon.textContent = '🚨';
                    } else if (n.level === 'info') {
                        bar.style.background = 'linear-gradient(90deg, #1e3a8a 0%, #1d4ed8 100%)';
                        bar.style.borderBottomColor = '#60a5fa';
                        if (icon) icon.textContent = '📢';
                    } else {
                        bar.style.background = 'linear-gradient(90deg, #78350f 0%, #92400e 100%)';
                        bar.style.borderBottomColor = '#f59e0b';
                        if (icon) icon.textContent = '⚠️';
                    }
                    bar.style.display = 'flex';
                })
                .catch(() => {});
        };

        setTimeout(refreshNotice, 3200);
        setInterval(refreshNotice, 15 * 60 * 1000);
    }

    // Auto-init on page load
    function initHeaderNav() {
        initDesktopWindowControls();
        initWebDownloadTriggers();
        syncHeaderAppVersionBadge();
        initAppUpdateHeaderPill();
        initLivePortalNoticeBar();
        updateHeaderNavigationState();

        const authEl = document.getElementById('authScreen');
        if (authEl && window.MutationObserver) {
            const observer = new MutationObserver(() => {
                updateHeaderNavigationState();
            });
            observer.observe(authEl, { attributes: true, attributeFilter: ['style', 'class'] });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initHeaderNav);
    } else {
        initHeaderNav();
    }

    window.updateHeaderNavigationState = updateHeaderNavigationState;
    window.initDesktopWindowControls = initDesktopWindowControls;
})(window);
