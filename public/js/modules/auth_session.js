// eSevaDraft Domain Module: auth_session.js

        function toggleLegacyPasswordAuth(forceOpen = null) {
            const wrap = document.getElementById('legacyPasswordAuthWrap');
            const chev = document.getElementById('legacyAuthChevron');
            if (!wrap) return;
            const show = (forceOpen === true) ? true : (forceOpen === false ? false : (wrap.style.display === 'none'));
            wrap.style.display = show ? 'block' : 'none';
            if (chev) chev.className = show ? 'fa-solid fa-chevron-up' : 'fa-solid fa-chevron-down';
        }
        window.toggleLegacyPasswordAuth = toggleLegacyPasswordAuth;

        function openAuthScreenWithContext(reasonMsg = '', afterLoginAction = null) {
            window.__pendingPostLoginAction = (typeof afterLoginAction === 'function') ? afterLoginAction : null;
            const banner = document.getElementById('authContextBanner');
            if (banner) {
                if (reasonMsg) {
                    banner.textContent = reasonMsg;
                    banner.style.display = 'block';
                } else {
                    banner.style.display = 'none';
                }
            }
            const screen = document.getElementById('authScreen');
            if (screen) screen.style.display = 'flex';
            hideAuthError();
        }
        window.openAuthScreenWithContext = openAuthScreenWithContext;

        function dismissAuthToGuestTools() {
            window.__pendingPostLoginAction = null;
            const screen = document.getElementById('authScreen');
            if (screen) screen.style.display = 'none';
            const guestBtn = document.getElementById('btnHeaderGuestSignIn');
            const badge = document.getElementById('authProfileBadge');
            const isLoggedIn = Boolean(localStorage.getItem('eseva_operator_uid') || localStorage.getItem('eseva_user_mobile'));
            if (!isLoggedIn) {
                if (guestBtn) guestBtn.style.display = 'inline-flex';
                if (badge) badge.style.display = 'none';
            }
            const qrBtn = document.getElementById('btnQrDropInbox');
            if (qrBtn) qrBtn.style.display = 'inline-flex';
            const notifBtn = document.getElementById('btnOperatorNotifications');
            if (notifBtn) notifBtn.style.display = 'inline-flex';
            const navTools = document.getElementById('btnHeaderTools');
            const navHome = document.getElementById('btnHeaderHome');
            const navDesk = document.getElementById('btnBackToOperator');
            if (navTools) navTools.style.display = 'inline-flex';
            if (navHome) navHome.style.display = 'inline-flex';
            if (navDesk) navDesk.style.display = 'inline-flex';
            openDefaultOperatorLanding();
        }
        window.dismissAuthToGuestTools = dismissAuthToGuestTools;

        function openDefaultOperatorLanding() {
            if (typeof window.openEsevaToolsPage === 'function') {
                window.openEsevaToolsPage();
            } else {
                switchTab('tools');
            }
        }

        async function checkSession() {
            try {
                let opUid = localStorage.getItem('eseva_operator_uid') || '';
                let userRole = localStorage.getItem('eseva_user_role') || '';
                const activeCustMobile = localStorage.getItem('eseva_active_customer_mobile') || '';
                const citizenMobile = localStorage.getItem('eseva_user_mobile') || '';

                // 0. Desktop Disk Session Recovery: If localStorage lost operator UID (e.g. after close/restart or port switch),
                // check local server's persistent disk session (operator_auth_session.json) first!
                if (!opUid && !citizenMobile) {
                    try {
                        const diskRes = await fetch('/api/auth/session?role=operator');
                        const diskData = await diskRes.json();
                        if (diskData && diskData.isLoggedIn && diskData.operatorUid && (diskData.role === 'operator' || diskData.role === 'admin')) {
                            opUid = diskData.operatorUid;
                            userRole = 'operator';
                            localStorage.setItem('eseva_operator_uid', opUid);
                            localStorage.setItem('eseva_user_role', 'operator');
                            if (diskData.displayName) {
                                localStorage.setItem('eseva_operator_name', diskData.displayName);
                                localStorage.setItem('eseva_user_name', diskData.displayName);
                            }
                            if (diskData.mobileNumber && diskData.mobileNumber !== '9876543210') {
                                localStorage.setItem('eseva_operator_mobile', diskData.mobileNumber);
                                localStorage.setItem('eseva_user_mobile', diskData.mobileNumber);
                                localStorage.setItem('eseva_last_mobile', diskData.mobileNumber);
                            }
                            if (diskData.email) {
                                localStorage.setItem('eseva_auth_email', diskData.email);
                                localStorage.setItem('eseva_last_auth_email', diskData.email);
                            }
                        }
                    } catch (_) {}
                }
                
                // 1. Operators: Instant UI boot when cached operator UID exists; Firebase onAuthStateChanged verifies in background.
                if (userRole === 'operator' || opUid) {
                    if (opUid) {
                        let storedOpName = localStorage.getItem('eseva_operator_name') || localStorage.getItem('eseva_user_name') || '';
                        if (opUid !== 'z9TSOApH0Hh69Du0xPK2GDxK2kr2' && storedOpName === 'குமரன் இ-சேவை மையம்') {
                            storedOpName = (opUid === 'PlzEG1ptSyQMBe2QFjf8AUS7TJr2') ? 'SUMAN' : 'இ-சேவை மையம்';
                            localStorage.setItem('eseva_operator_name', storedOpName);
                        }
                        const dispName = storedOpName || (opUid === 'z9TSOApH0Hh69Du0xPK2GDxK2kr2' ? 'குமரன் இ-சேவை மையம்' : 'இ-சேவை மையம்');
                        const screen = document.getElementById('authScreen');
                        if (screen) screen.style.display = 'none';
                        const badge = document.getElementById('authProfileBadge');
                        const nameEl = document.getElementById('authProfileName');
                        const notifBtnBoot = document.getElementById('btnOperatorNotifications');
                        if (notifBtnBoot) notifBtnBoot.style.display = 'inline-flex';
                        if (badge) {
                            if (nameEl) nameEl.innerText = dispName;
                            const storedPhoto = localStorage.getItem('eseva_operator_photo') || '';
                            const avImg = document.getElementById('authProfileAvatarImg');
                            const avIcon = document.getElementById('authProfileIcon');
                            if (storedPhoto && avImg) {
                                avImg.src = storedPhoto;
                                avImg.style.display = 'inline-block';
                                if (avIcon) avIcon.style.display = 'none';
                            } else if (avIcon) {
                                avIcon.style.display = 'inline-block';
                                if (avImg) avImg.style.display = 'none';
                            }
                            badge.setAttribute('data-tooltip', `${dispName} (சுயவிவரம்)`);
                            badge.setAttribute('title', `${dispName} (சுயவிவரம்)`);
                            badge.style.display = 'inline-flex';
                        }
                        localStorage.removeItem('eseva_active_customer_mobile');
                        localStorage.removeItem('eseva_active_draft_id');
                        localStorage.removeItem('eseva_active_customer_name');
                        applyRoleUi('operator', dispName);
                        resetSidebarToOperatorView(dispName);
                        renderDefaultWelcomeMessage();
                        openDefaultOperatorLanding();
                        // Paint first frame & let Tools UI stay 100% responsive before warming Express / fetching drafts!
                        if (typeof requestAnimationFrame === 'function') {
                            requestAnimationFrame(() => setTimeout(() => fetchOperatorDrafts(), 3200));
                        } else {
                            setTimeout(() => fetchOperatorDrafts(), 3200);
                        }
                        window._instantOperatorBootDone = true;
                    }
                    console.log('Operator session detected. Awaiting Firebase Auth state verification...');
                    return;
                }

                // 2. Zero-Friction Tools-First Launch (Option A):
                // Open all 7 FREE offline e-Seva Tools immediately with ZERO login wall!
                // 1-Click Google Sign-In is prompted only when opening QR Drop, Govt Services, or Operator Desk.
                if (!citizenMobile && !activeCustMobile) {
                    console.log('Guest operator launch: opening 7 Free e-Seva Tools directly (Zero Login Wall).');
                    dismissAuthToGuestTools();
                    return;
                }

                const targetMobile = activeCustMobile || citizenMobile;
                const res = await fetch(`/api/auth/session?mobile=${encodeURIComponent(targetMobile)}`, {
                    headers: {
                        'x-operator-uid': opUid,
                        'x-session-mobile': targetMobile
                    }
                });
                const data = await res.json();
                if (data.isLoggedIn && data.role === 'citizen') {
                    const screen = document.getElementById('authScreen');
                    if (screen) screen.style.display = 'none';
                    const name = data.displayName || localStorage.getItem('eseva_user_name') || 'பொதுமக்கள்';
                    applyRoleUi('citizen', name);
                    if (data.resumedSession) {
                        const rBanner = document.getElementById('resumeBanner');
                        if (rBanner) rBanner.classList.add('show');
                    }
                    if (data.chatHistory && data.chatHistory.length > 0) {
                        renderMessages(data.chatHistory, true);
                    } else if (!chatMessages || chatMessages.children.length === 0) {
                        renderDefaultWelcomeMessage();
                    }
                    fetchHistory();
                } else {
                    const screen = document.getElementById('authScreen');
                    if (screen) screen.style.display = 'flex';
                }
            } catch (e) {
                console.error('Check session failed:', e);
                const screen = document.getElementById('authScreen');
                if (screen) screen.style.display = 'flex';
            }
        }

        function dismissResumeBanner() {
            const rBanner = document.getElementById('resumeBanner');
            if (rBanner) rBanner.classList.remove('show');
        }

        function switchAuthTab(tab) {
            const loginForm = document.getElementById('authFormLogin');
            const signupForm = document.getElementById('authFormSignup');
            const btnLogin = document.getElementById('tabBtnLogin');
            const btnSignup = document.getElementById('tabBtnSignup');
            hideAuthError();

            [btnLogin, btnSignup].forEach(b => {
                if (b) {
                    b.style.background = 'transparent';
                    b.style.color = '#64748b';
                    b.style.boxShadow = 'none';
                    b.style.fontWeight = '600';
                }
            });

            if (tab === 'login') {
                loginForm.style.display = 'block';
                signupForm.style.display = 'none';
                btnLogin.style.background = 'white';
                btnLogin.style.color = 'var(--primary)';
                btnLogin.style.boxShadow = '0 1px 3px rgba(0,0,0,0.08)';
                btnLogin.style.fontWeight = '700';
            } else if (tab === 'signup') {
                loginForm.style.display = 'none';
                signupForm.style.display = 'block';
                btnSignup.style.background = 'white';
                btnSignup.style.color = 'var(--primary)';
                btnSignup.style.boxShadow = '0 1px 3px rgba(0,0,0,0.08)';
                btnSignup.style.fontWeight = '700';
            }
        }

        function toggleRoleSelection(role) {
            const lblCitizen = document.getElementById('lblRoleCitizen');
            const lblOperator = document.getElementById('lblRoleOperator');
            const nameLabel = document.getElementById('signupNameLabel');
            const nameInput = document.getElementById('signupName');

            if (role === 'operator') {
                if (lblOperator) { lblOperator.style.borderColor = 'var(--primary)'; lblOperator.style.background = '#f0fdf4'; }
                if (lblCitizen) { lblCitizen.style.borderColor = '#cbd5e1'; lblCitizen.style.background = '#f8fafc'; }
                if (nameLabel) nameLabel.innerText = 'மையம் / உரிமையாளர் பெயர்:';
                if (nameInput) nameInput.placeholder = 'எ.கா: குமார் இ-சேவை மையம்';
            } else {
                if (lblCitizen) { lblCitizen.style.borderColor = 'var(--primary)'; lblCitizen.style.background = '#f0fdf4'; }
                if (lblOperator) { lblOperator.style.borderColor = '#cbd5e1'; lblOperator.style.background = '#f8fafc'; }
                if (nameLabel) nameLabel.innerText = 'உங்கள் முழுப் பெயர்:';
                if (nameInput) nameInput.placeholder = 'எ.கா: குமார்';
            }
        }


        function togglePasswordVisibility(inputId, btn) {
            const input = document.getElementById(inputId);
            if (!input) return;
            const icon = btn.querySelector('i');
            if (input.type === 'password') {
                input.type = 'text';
                if (icon) {
                    icon.classList.remove('fa-eye');
                    icon.classList.add('fa-eye-slash');
                }
                btn.setAttribute('title', 'கடவுச்சொல்லை மறைக்க');
            } else {
                input.type = 'password';
                if (icon) {
                    icon.classList.remove('fa-eye-slash');
                    icon.classList.add('fa-eye');
                }
                btn.setAttribute('title', 'கடவுச்சொல்லைக் காட்ட');
            }
        }

        function showAuthError(msg) {
            const err = document.getElementById('authErrorMsg');
            if (err) {
                err.style.color = '#dc2626';
                err.style.background = '#fee2e2';
                err.style.borderColor = '#fca5a5';
                err.innerText = '⚠️ ' + msg;
                err.style.display = 'block';
            }
        }

        function showAuthSuccess(msg) {
            const err = document.getElementById('authErrorMsg');
            if (err) {
                err.style.color = '#065f46';
                err.style.background = '#ecfdf5';
                err.style.borderColor = '#6ee7b7';
                err.innerText = msg;
                err.style.display = 'block';
            }
        }

        function hideAuthError() {
            const err = document.getElementById('authErrorMsg');
            if (err) err.style.display = 'none';
        }

        async function handleFirebaseLogin() {
            hideAuthError();
            const rawInput = (document.getElementById('loginIdentifier')?.value || '').trim().replace(/[\u200B-\u200D\uFEFF]/g, '');
            const rawPassword = (document.getElementById('loginPassword')?.value || '').replace(/[\u200B-\u200D\uFEFF]/g, '');
            if (!rawInput || !rawPassword) {
                showAuthError('மின்னஞ்சல் (Gmail) மற்றும் கடவுச்சொல்லை உள்ளிடவும்.');
                return;
            }

            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
            const primaryEmail = rawInput.trim().toLowerCase().replace(/\s+/g, '');
            if (!emailRegex.test(primaryEmail)) {
                showAuthError('சரியான மின்னஞ்சல் (எ.கா: yourname@gmail.com) முகவரியை உள்ளிடவும்.');
                return;
            }

            const cleanMobile = '';
            const detectedName = null;

            // Resilient Whitespace, Space & First-Letter Case Tolerance Engine:
            const trimmedPass = rawPassword.trim();
            const passwordCandidates = [];
            if (trimmedPass) passwordCandidates.push(trimmedPass);
            if (rawPassword && !passwordCandidates.includes(rawPassword)) passwordCandidates.push(rawPassword);
            if (trimmedPass && !passwordCandidates.includes(trimmedPass + ' ')) passwordCandidates.push(trimmedPass + ' ');
            if (trimmedPass && !passwordCandidates.includes(' ' + trimmedPass)) passwordCandidates.push(' ' + trimmedPass);
            const noSpacePass = rawPassword.replace(/\s+/g, '');
            if (noSpacePass && !passwordCandidates.includes(noSpacePass)) passwordCandidates.push(noSpacePass);
            if (trimmedPass && trimmedPass.length > 0) {
                const firstChar = trimmedPass.charAt(0);
                const toggledFirst = (firstChar === firstChar.toUpperCase() ? firstChar.toLowerCase() : firstChar.toUpperCase()) + trimmedPass.slice(1);
                if (!passwordCandidates.includes(toggledFirst)) passwordCandidates.push(toggledFirst);
            }

            const emailCandidates = [primaryEmail];

            const btn = document.getElementById('btnLoginSubmit');
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> சரிபார்க்கிறது...';
            }

            let userCred = null;
            let lastAuthErr = null;
            const fbApiKey = window.firebaseApiKey || 'AIzaSyDliMuHXhnuE_k8TGaQVOnSAU56WNW-beA';

            async function restSignInFallback(email, password) {
                const resp = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${fbApiKey}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email, password, returnSecureToken: true })
                });
                const json = await resp.json();
                if (resp.ok && json && json.localId) {
                    return {
                        user: {
                            uid: json.localId,
                            email: json.email || email,
                            displayName: json.displayName || null
                        }
                    };
                }
                const errMsg = json?.error?.message || 'INVALID_LOGIN_CREDENTIALS';
                const errObj = new Error(errMsg);
                if (errMsg.includes('TOO_MANY_ATTEMPTS')) errObj.code = 'auth/too-many-requests';
                else if (errMsg.includes('INVALID_EMAIL')) errObj.code = 'auth/invalid-email';
                else errObj.code = 'auth/invalid-credential';
                throw errObj;
            }

            try {
                for (const emailToTry of emailCandidates) {
                    for (const passToTry of passwordCandidates) {
                        try {
                            if (window.signInWithEmailAndPassword && window.fbAuth) {
                                userCred = await window.signInWithEmailAndPassword(window.fbAuth, emailToTry, passToTry);
                            } else {
                                userCred = await restSignInFallback(emailToTry, passToTry);
                            }
                            if (userCred && userCred.user) break;
                        } catch (err) {
                            // If modular SDK failed due to local IndexedDB/persistence lock, retry via direct HTTPS REST API
                            if (err.code !== 'auth/invalid-credential' && err.code !== 'auth/wrong-password' && err.code !== 'auth/user-not-found' && err.code !== 'auth/invalid-email' && err.code !== 'auth/too-many-requests') {
                                try {
                                    userCred = await restSignInFallback(emailToTry, passToTry);
                                    if (userCred && userCred.user) break;
                                } catch (restErr) {
                                    lastAuthErr = restErr;
                                }
                            } else {
                                lastAuthErr = err;
                            }
                            if (lastAuthErr && (lastAuthErr.code === 'auth/too-many-requests' || lastAuthErr.code === 'auth/network-request-failed')) {
                                throw lastAuthErr;
                            }
                        }
                    }
                    if (userCred && userCred.user) break;
                }

                if (!userCred || !userCred.user) {
                    if (lastAuthErr) throw lastAuthErr;
                    throw new Error('உள்நுழைவு தோல்வியடைந்தது. சரியான விவரங்களை உள்ளிடவும்.');
                }

                console.log('Firebase login success:', userCred.user.email);
                const user = userCred.user;
                const uid = user.uid;
                const email = user.email;
                const dispName = detectedName || user.displayName || localStorage.getItem('eseva_user_name') || 'மையம்';
                let chosenRole = 'operator';

                if (email) {
                    localStorage.setItem('eseva_last_auth_email', email);
                    localStorage.setItem('eseva_auth_email', email);
                }
                if (cleanMobile && cleanMobile !== '9876543210') {
                    localStorage.setItem('eseva_user_mobile', cleanMobile);
                    localStorage.setItem('eseva_operator_mobile', cleanMobile);
                    localStorage.setItem('eseva_last_mobile', cleanMobile);
                }
                localStorage.setItem('eseva_user_role', chosenRole);

                // DIRECTLY COMPLETE AUTH SESSION AND TRANSITION UI!
                await completeAuthSession(cleanMobile, dispName, email, uid, chosenRole);

            } catch (e) {
                console.error('Login error:', e);
                let msg = e.message;
                if (e.code === 'auth/invalid-credential' || e.code === 'auth/wrong-password' || e.code === 'auth/user-not-found') {
                    msg = 'தவறான மின்னஞ்சல் (Gmail) அல்லது கடவுச்சொல்! சரியான விவரங்களை உள்ளிடவும்.';
                } else if (e.code === 'auth/too-many-requests') {
                    msg = 'தொடர்ச்சியாக தவறான கடவுச்சொல் உள்ளிடப்பட்டதால் கணக்கு தற்காலிகமாகப் பாதுகாக்கப்பட்டுள்ளது. 2 நிமிடங்கள் கழித்து மீண்டும் முயலவும் அல்லது "கடவுச்சொல் மறந்துவிட்டதா?" என்பதைப் பயன்படுத்தவும்.';
                } else if (e.code === 'auth/invalid-email') {
                    msg = 'மின்னஞ்சல் அல்லது கைபேசி எண் சரியான வடிவில் இல்லை.';
                } else if (e.code === 'auth/network-request-failed') {
                    msg = 'இணைய இணைப்பு துண்டிக்கப்பட்டுள்ளது. இணைய இணைப்பைச் சரிபார்க்கவும்.';
                }
                showAuthError(msg);
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = '<i class="fa-solid fa-arrow-right-to-bracket"></i> உள்நுழைக (Sign In)';
                }
            }
        }


        async function handleFirebaseSignup() {
            hideAuthError();
            // Operator Portal: Every signup is an Operator signup
            const role = 'operator';
            const name = (document.getElementById('signupName')?.value || '').trim();
            const rawEmail = (document.getElementById('signupEmail')?.value || '').trim().toLowerCase().replace(/\s+/g, '');
            const cleanMobile = '';
            const password = (document.getElementById('signupPassword')?.value || '').trim();
            const confirmPassword = (document.getElementById('signupConfirmPassword')?.value || '').trim();

            if (!name) return showAuthError('மையம் அல்லது உரிமையாளரின் பெயரை உள்ளிடவும்.');
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
            if (!rawEmail || !emailRegex.test(rawEmail) || rawEmail.endsWith('@esevadraft.in') || rawEmail.endsWith('@esevadraft.com')) {
                return showAuthError('சரியான தனிப்பட்ட மின்னஞ்சல் (எ.கா: yourname@gmail.com) முகவரியை உள்ளிடவும்.');
            }
            if (!password || password.length < 6) return showAuthError('ரகசியக் கடவுச்சொல் குறைந்தது 6 எழுத்துகள் இருக்க வேண்டும்.');
            if (password !== confirmPassword) return showAuthError('கடவுச்சொல் மற்றும் உறுதிப்படுத்தல் கடவுச்சொல் பொருந்தவில்லை.');

            const authEmail = rawEmail;

            const btn = document.getElementById('btnSignupSubmit');
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> மையம் பதிவு செய்கிறது...';
            }

            try {
                localStorage.setItem('eseva_user_name', name);
                localStorage.setItem('eseva_operator_name', name);
                localStorage.setItem('eseva_last_auth_email', authEmail);
                localStorage.setItem('eseva_auth_email', authEmail);
                localStorage.setItem('eseva_user_role', 'operator');

                let userCred = null;
                const fbApiKey = window.firebaseApiKey || 'AIzaSyDliMuHXhnuE_k8TGaQVOnSAU56WNW-beA';
                try {
                    if (window.createUserWithEmailAndPassword && window.fbAuth) {
                        userCred = await window.createUserWithEmailAndPassword(window.fbAuth, authEmail, password);
                    } else {
                        const sResp = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${fbApiKey}`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ email: authEmail, password, returnSecureToken: true })
                        });
                        const sJson = await sResp.json();
                        if (sResp.ok && sJson && sJson.localId) {
                            userCred = { user: { uid: sJson.localId, email: sJson.email || authEmail } };
                        } else {
                            const errObj = new Error(sJson?.error?.message || 'SIGNUP_FAILED');
                            if (String(sJson?.error?.message || '').includes('EMAIL_EXISTS')) errObj.code = 'auth/email-already-in-use';
                            else if (String(sJson?.error?.message || '').includes('INVALID_EMAIL')) errObj.code = 'auth/invalid-email';
                            throw errObj;
                        }
                    }
                } catch (signupErr) {
                    if (signupErr.code === 'auth/email-already-in-use') {
                        // If operator already registered this email and entered the right password in signup, sign them in seamlessly!
                        try {
                            if (window.signInWithEmailAndPassword && window.fbAuth) {
                                userCred = await window.signInWithEmailAndPassword(window.fbAuth, authEmail, password);
                            }
                        } catch (_) {}
                        if (!userCred) throw signupErr;
                    } else {
                        throw signupErr;
                    }
                }
                console.log('Firebase operator signup success:', userCred.user.email);
                await completeAuthSession(cleanMobile, name, userCred.user.email || authEmail, userCred.user.uid, 'operator');
            } catch (e) {
                console.error('Signup error:', e);
                let msg = e.message;
                if (e.code === 'auth/email-already-in-use') {
                    msg = 'இந்த மின்னஞ்சல் (Gmail) முகவரியில் ஏற்கனவே ஒரு கணக்கு உள்ளது. தயவுசெய்து உள்நுழையவும் (Sign In) அல்லது "கடவுச்சொல் மறந்துவிட்டதா?" என்பதைப் பயன்படுத்தவும்.';
                } else if (e.code === 'auth/invalid-email') {
                    msg = 'மின்னஞ்சல் முகவரி சரியான வடிவில் இல்லை.';
                } else if (e.code === 'auth/weak-password') {
                    msg = 'கடவுச்சொல் மிகவும் எளிதாக உள்ளது. வலுவான கடவுச்சொல்லை உள்ளிடவும்.';
                }
                showAuthError(msg);
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = '<i class="fa-solid fa-store"></i> புதிய மையம் பதிவு செய் (Register Operator)';
                }
            }
        }

        let _desktopGooglePollTimer = null;
        let _desktopGoogleActiveState = null;

        function cancelDesktopGoogleLogin() {
            if (_desktopGooglePollTimer) {
                clearInterval(_desktopGooglePollTimer);
                _desktopGooglePollTimer = null;
            }
            _desktopGoogleActiveState = null;
            const statusBox = document.getElementById('googleDesktopAuthStatus');
            if (statusBox) statusBox.style.display = 'none';
            const btn = document.getElementById('btnGoogleSignInTop');
            if (btn) btn.disabled = false;
        }

        async function handleFirebaseGoogleLogin() {
            hideAuthError();
            const btn = document.getElementById('btnGoogleSignInTop');
            if (isRunningInDesktopApp()) {
                cancelDesktopGoogleLogin();
                if (btn) btn.disabled = true;
                try {
                    const startRes = await fetch('/api/desktop/google-auth/start', { method: 'POST' });
                    const startData = await startRes.json().catch(() => ({}));
                    if (!startRes.ok || !startData.success || !startData.state) {
                        throw new Error(startData.error || 'Chrome Google உள்நுழைவைத் தொடங்க முடியவில்லை.');
                    }
                    _desktopGoogleActiveState = startData.state;
                    const statusBox = document.getElementById('googleDesktopAuthStatus');
                    if (statusBox) statusBox.style.display = 'flex';

                    const startedAt = Date.now();
                    _desktopGooglePollTimer = setInterval(async () => {
                        if (!_desktopGoogleActiveState) {
                            cancelDesktopGoogleLogin();
                            return;
                        }
                        if (Date.now() - startedAt > 180000) {
                            cancelDesktopGoogleLogin();
                            showAuthError('Google உள்நுழைவு நேரம் முடிந்துவிட்டது. மீண்டும் முயலவும்.');
                            return;
                        }
                        try {
                            const stRes = await fetch(`/api/desktop/google-auth/status?state=${encodeURIComponent(_desktopGoogleActiveState)}`);
                            const stData = await stRes.json().catch(() => ({}));
                            if (stData.status === 'completed' && stData.uid && stData.email) {
                                cancelDesktopGoogleLogin();
                                localStorage.setItem('eseva_last_auth_email', stData.email);
                                localStorage.setItem('eseva_auth_email', stData.email);
                                localStorage.setItem('eseva_operator_uid', stData.uid);
                                localStorage.setItem('eseva_operator_name', stData.displayName || 'இ-சேவை மையம்');
                                localStorage.setItem('eseva_user_role', 'operator');
                                await completeAuthSession('', stData.displayName || 'இ-சேவை மையம்', stData.email, stData.uid, 'operator');
                            } else if (stData.status === 'expired') {
                                cancelDesktopGoogleLogin();
                                showAuthError('Google உள்நுழைவு அமர்வு காலாவதியானது. மீண்டும் முயலவும்.');
                            }
                        } catch (_) {}
                    }, 1000);
                } catch (e) {
                    cancelDesktopGoogleLogin();
                    showAuthError(e?.message || 'Google உள்நுழைவில் பிழை ஏற்பட்டது.');
                }
                return;
            }

            try {
                if (!window.signInWithPopup || !window.fbAuth || !window.GoogleAuthProvider) {
                    throw new Error('Firebase Auth தயாராகவில்லை.');
                }
                if (btn) btn.disabled = true;
                const provider = new window.GoogleAuthProvider();
                provider.setCustomParameters({ prompt: 'select_account' });
                const result = await window.signInWithPopup(window.fbAuth, provider);
                const user = result.user;
                if (user?.email) {
                    localStorage.setItem('eseva_last_auth_email', user.email);
                    localStorage.setItem('eseva_auth_email', user.email);
                }
                if (user?.uid) localStorage.setItem('eseva_operator_uid', user.uid);
                localStorage.setItem('eseva_operator_name', user?.displayName || 'இ-சேவை மையம்');
                localStorage.setItem('eseva_user_role', 'operator');
                await completeAuthSession('', user.displayName || 'இ-சேவை மையம்', user.email, user.uid, 'operator');
            } catch (e) {
                if (e?.code === 'auth/popup-closed-by-user' || e?.code === 'auth/cancelled-popup-request') return;
                console.error('Google login error:', e);
                showAuthError(e?.message || 'Google உள்நுழைவில் பிழை ஏற்பட்டது.');
            } finally {
                if (btn) btn.disabled = false;
            }
        }

        async function handleGoogleOneTapCredential(response) {
            if (!response || !response.credential) return;
            try {
                if (!window.signInWithCredential || !window.fbAuth || !window.GoogleAuthProvider) return;
                const cred = window.GoogleAuthProvider.credential(response.credential);
                const result = await window.signInWithCredential(window.fbAuth, cred);
                const user = result.user;
                if (user?.email) {
                    localStorage.setItem('eseva_last_auth_email', user.email);
                    localStorage.setItem('eseva_auth_email', user.email);
                }
                if (user?.uid) localStorage.setItem('eseva_operator_uid', user.uid);
                localStorage.setItem('eseva_operator_name', user?.displayName || 'இ-சேவை மையம்');
                localStorage.setItem('eseva_user_role', 'operator');
                await completeAuthSession('', user.displayName || 'இ-சேவை மையம்', user.email, user.uid, 'operator');
            } catch (e) {
                console.warn('Google One Tap sign-in skipped:', e?.message || e);
            }
        }

        function initGoogleOneTapIfWeb() {
            if (isRunningInDesktopApp()) return;
            const host = String(window.location.hostname || '').toLowerCase();
            if (host !== 'gen-lang-client-0792225149.firebaseapp.com' && host !== 'gen-lang-client-0792225149.web.app') return;
            const screen = document.getElementById('authScreen');
            if (!screen || screen.style.display === 'none') return;
            if (localStorage.getItem('eseva_operator_uid')) return;
            const clientId = window.googleOAuthClientId || '1005276687942-nffbs2jgvjj5014u9p637r88fs9m44ib.apps.googleusercontent.com';
            const startPrompt = () => {
                try {
                    if (window.google && window.google.accounts && window.google.accounts.id) {
                        window.google.accounts.id.initialize({
                            client_id: clientId,
                            callback: handleGoogleOneTapCredential,
                            auto_select: false,
                            cancel_on_tap_outside: true
                        });
                        window.google.accounts.id.prompt();
                    }
                } catch (_) {}
            };
            if (window.google && window.google.accounts && window.google.accounts.id) {
                startPrompt();
                return;
            }
            if (!document.getElementById('googleOneTapScript')) {
                const s = document.createElement('script');
                s.id = 'googleOneTapScript';
                s.src = 'https://accounts.google.com/gsi/client';
                s.async = true;
                s.defer = true;
                s.onload = startPrompt;
                document.head.appendChild(s);
            }
        }

        async function handleForgotPassword() {
            hideAuthError();
            try {
                const rawPrefill = (document.getElementById('loginIdentifier')?.value || '').trim();
                const prefill = (rawPrefill.includes('@') && !rawPrefill.toLowerCase().endsWith('@esevadraft.in') && !rawPrefill.toLowerCase().endsWith('@esevadraft.com'))
                    ? rawPrefill
                    : '';
                const promptFn = window.showInAppPromptModal;
                const rawInput = typeof promptFn === 'function'
                    ? await promptFn({
                        title: '🔑 கடவுச்சொல் மீட்டமைப்பு (Forgot Password)',
                        message: 'நீங்கள் மின்னஞ்சல் & கடவுச்சொல் மூலம் பதிவு செய்திருந்தால் உங்கள் Gmail முகவரியை உள்ளிடவும்:\n\n💡 குறிப்பு: நீங்கள் "Google மூலம் உள்நுழைக" (1-Click) வழியாக இணைந்திருந்தால் கடவுச்சொல் தேவையில்லை — மேலே உள்ள Google பட்டனை கிளிக் செய்தாலே போதும்!',
                        placeholder: 'எ.கா: kumaranesevai@gmail.com',
                        defaultValue: prefill,
                        inputType: 'email',
                        confirmText: '📧 Reset Link அனுப்பு'
                    })
                    : null;
                if (!rawInput || !rawInput.trim()) return;

                const email = rawInput.trim().toLowerCase().replace(/\s+/g, '');
                const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
                if (!emailRegex.test(email) || email.endsWith('@esevadraft.in') || email.endsWith('@esevadraft.com')) {
                    const invalidMsg = 'சரியான மின்னஞ்சல் (எ.கா: yourname@gmail.com) முகவரியை உள்ளிடவும்.';
                    showAuthError(invalidMsg);
                    if (typeof window.showInAppToast === 'function') window.showInAppToast('⚠️ ' + invalidMsg);
                    return;
                }

                // Check whether this Gmail is already registered in our operator profile store
                // (Firebase Email Enumeration Protection silently returns 200 without sending an email for unregistered addresses)
                let isKnownRegistered = false;
                try {
                    const lRes = await fetch(`/api/auth/lookup-mobile?mobile=${encodeURIComponent(email)}`);
                    const lData = await lRes.json();
                    if (lData && lData.found) isKnownRegistered = true;
                } catch (_) {}

                const fbApiKey = window.firebaseApiKey || 'AIzaSyDliMuHXhnuE_k8TGaQVOnSAU56WNW-beA';
                const sendResetViaRest = async () => {
                    const resp = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=${fbApiKey}`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ requestType: 'PASSWORD_RESET', email })
                    });
                    const json = await resp.json().catch(() => ({}));
                    if (!resp.ok) {
                        const rawMsg = String(json?.error?.message || 'RESET_FAILED');
                        const errObj = new Error(rawMsg);
                        if (rawMsg.includes('EMAIL_NOT_FOUND')) errObj.code = 'auth/user-not-found';
                        else if (rawMsg.includes('INVALID_EMAIL')) errObj.code = 'auth/invalid-email';
                        else if (rawMsg.includes('TOO_MANY_ATTEMPTS_TRY_LATER')) errObj.code = 'auth/too-many-requests';
                        throw errObj;
                    }
                };

                if (window.sendPasswordResetEmail && window.fbAuth) {
                    try {
                        await window.sendPasswordResetEmail(window.fbAuth, email);
                    } catch (sdkErr) {
                        if (sdkErr?.code === 'auth/user-not-found' || sdkErr?.code === 'auth/invalid-email' || sdkErr?.code === 'auth/too-many-requests') {
                            throw sdkErr;
                        }
                        await sendResetViaRest();
                    }
                } else {
                    await sendResetViaRest();
                }

                if (isKnownRegistered) {
                    const okMsg = `✅ ${email} முகவரிக்கு Password Reset இணைப்பு அனுப்பப்பட்டது! (Gmail இன்பாக்ஸ் / Spam பார்க்கவும்). 💡 நீங்கள் Google 1-Click மூலம் இணைந்திருந்தால் கடவுச்சொல் தேவையில்லை — மேலே உள்ள "Google மூலம் உள்நுழைக" பட்டனையே கிளிக் செய்யவும்!`;
                    showAuthSuccess(okMsg);
                    if (typeof window.showInAppToast === 'function') {
                        window.showInAppToast(okMsg);
                    }
                } else {
                    const warnMsg = `இந்த Gmail (${email}) இன்னும் ஆப்பில் பதிவு செய்யப்படவில்லை போல் தெரிகிறது. ஏற்கனவே பதிவு செய்திருந்தால் மட்டும் Gmail இன்பாக்ஸ்/Spam-க்கு Link வரும்; இல்லையெனில் முதலில் "புதிய பதிவு (Sign Up)" பக்கத்தில் இந்த Gmail-ல் கணக்கு உருவாக்கவும்.`;
                    showAuthError(warnMsg);
                    if (typeof window.showInAppToast === 'function') {
                        window.showInAppToast('ℹ️ ' + warnMsg);
                    }
                }
            } catch (e) {
                let errMsg = e?.message || 'கடவுச்சொல் மீட்டமைப்பில் பிழை ஏற்பட்டது.';
                if (e?.code === 'auth/user-not-found') {
                    errMsg = 'இந்த மின்னஞ்சல் முகவரியில் கணக்கு எதுவும் காணப்படவில்லை.';
                } else if (e?.code === 'auth/invalid-email') {
                    errMsg = 'மின்னஞ்சல் முகவரி சரியான வடிவில் இல்லை.';
                } else if (e?.code === 'auth/too-many-requests') {
                    errMsg = 'அதிக முறை முயற்சித்ததால் தற்காலிகமாக நிறுத்தப்பட்டுள்ளது. சற்று நேரம் கழித்து முயலவும்.';
                }
                showAuthError(errMsg);
                if (typeof window.showInAppToast === 'function') {
                    window.showInAppToast('⚠️ ' + errMsg);
                } else {
                    alert('பிழை: ' + errMsg);
                }
            }
        }

        async function completeAuthSession(mobileNumber, displayName, email, uid, overrideRole) {
            try {
                let roleToSubmit = overrideRole || localStorage.getItem('eseva_user_role');
                if (!roleToSubmit) {
                    roleToSubmit = (localStorage.getItem('eseva_operator_uid') || uid || isRunningInDesktopApp()) ? 'operator' : 'citizen';
                }
                localStorage.setItem('eseva_user_role', roleToSubmit);

                if (roleToSubmit === 'citizen') {
                    if (!uid && !localStorage.getItem('eseva_operator_uid')) {
                        localStorage.removeItem('eseva_operator_uid');
                        localStorage.removeItem('eseva_operator_name');
                        localStorage.removeItem('eseva_operator_mobile');
                    }
                    localStorage.removeItem('eseva_active_customer_mobile');
                    localStorage.removeItem('eseva_active_draft_id');
                    localStorage.removeItem('eseva_active_customer_name');
                    if (mobileNumber) localStorage.setItem('eseva_user_mobile', mobileNumber);
                    if (displayName && displayName !== 'மையம்' && displayName !== 'குமரன் இ-சேவை மையம்') {
                        localStorage.setItem('eseva_user_name', displayName);
                    } else {
                        localStorage.setItem('eseva_user_name', 'விண்ணப்பதாரர்');
                    }
                } else {
                    if (uid) localStorage.setItem('eseva_operator_uid', uid);
                    if (displayName) localStorage.setItem('eseva_operator_name', displayName);
                    if (mobileNumber) localStorage.setItem('eseva_operator_mobile', mobileNumber);
                }

                const res = await fetch('/api/auth/login', {
                    method: 'POST',
                    headers: { 
                        'Content-Type': 'application/json',
                        'x-operator-uid': uid || '',
                        'x-session-mobile': mobileNumber || ''
                    },
                    body: JSON.stringify({ 
                        mobileNumber: mobileNumber || '9876543210',
                        displayName: displayName || 'பயனர்',
                        email: email || null,
                        firebaseUid: uid || null,
                        operatorUid: uid || null,
                        role: roleToSubmit
                    })
                });
                const data = await res.json();
                if (data.success) {
                    const screen = document.getElementById('authScreen');
                    if (screen) screen.style.display = 'none';
                    const guestBtn = document.getElementById('btnHeaderGuestSignIn');
                    if (guestBtn) guestBtn.style.display = 'none';
                    const notifBtnLogin = document.getElementById('btnOperatorNotifications');
                    if (notifBtnLogin) notifBtnLogin.style.display = 'inline-flex';
                    const actualRole = data.role || roleToSubmit || 'citizen';
                    localStorage.setItem('eseva_user_role', actualRole);
                    const finalName = data.displayName || displayName || 'பயனர்';
                    if (actualRole === 'operator' && finalName) {
                        localStorage.setItem('eseva_operator_name', finalName);
                        const nameEl = document.getElementById('authProfileName');
                        const badge = document.getElementById('authProfileBadge');
                        if (nameEl) nameEl.innerText = finalName;
                        if (badge) {
                            badge.setAttribute('data-tooltip', `${finalName} (சுயவிவரம்)`);
                            badge.setAttribute('title', `${finalName} (சுயவிவரம்)`);
                        }
                    }
                    applyRoleUi(actualRole, finalName);

                    if (actualRole === 'operator') {
                        if (!window._instantOperatorBootDone || (!window._operatorNavigatedManually && !localStorage.getItem('eseva_active_customer_mobile'))) {
                            localStorage.removeItem('eseva_active_customer_mobile');
                            localStorage.removeItem('eseva_active_draft_id');
                            localStorage.removeItem('eseva_active_customer_name');
                            resetSidebarToOperatorView(finalName);
                            if (data.chatHistory && data.chatHistory.length > 0) {
                                renderMessages(data.chatHistory, true);
                            } else {
                                renderDefaultWelcomeMessage();
                            }
                            openDefaultOperatorLanding();
                        }
                        fetchOperatorDrafts();
                        if (typeof window.__pendingPostLoginAction === 'function') {
                            const fn = window.__pendingPostLoginAction;
                            window.__pendingPostLoginAction = null;
                            setTimeout(() => { try { fn(); } catch (_) {} }, 220);
                        }
                    } else {
                        if (data.resumedSession) {
                            const rBanner = document.getElementById('resumeBanner');
                            if (rBanner) rBanner.classList.add('show');
                        } else {
                            const rBanner = document.getElementById('resumeBanner');
                            if (rBanner) rBanner.classList.remove('show');
                        }
                        if (data.chatHistory && data.chatHistory.length > 0) {
                            renderMessages(data.chatHistory, true);
                        } else {
                            renderDefaultWelcomeMessage();
                        }
                        if (data.citizenProfile) updateSidebar(data);
                        updateCitizenServicesDraftCard();
                    }
                } else {
                    showAuthError(data.error || 'உள்நுழைவில் பிழை');
                }
            } catch (e) {
                showAuthError('சர்வர் இணைப்புப் பிழை: ' + e.message);
            }
        }


        async function logoutUser() {
            let lastOpMobile = localStorage.getItem('eseva_last_mobile') || localStorage.getItem('eseva_operator_mobile') || localStorage.getItem('eseva_user_mobile') || '';
            if (lastOpMobile === '9876543210') lastOpMobile = '';
            const lastAuthEmail = localStorage.getItem('eseva_last_auth_email') || localStorage.getItem('eseva_auth_email') || '';
            try {
                if (window.fbAuth && window.fbSignOut) {
                    await window.fbSignOut(window.fbAuth);
                }
                await fetch('/api/auth/logout', { method: 'POST' });
            } catch (e) {}
            localStorage.clear();
            sessionStorage.clear();
            if (lastOpMobile) localStorage.setItem('eseva_last_mobile', lastOpMobile);
            if (lastAuthEmail) localStorage.setItem('eseva_last_auth_email', lastAuthEmail);
            hideAuthError();

            const passInput = document.getElementById('loginPassword');
            if (passInput) passInput.value = '';
            const idInput = document.getElementById('loginIdentifier');
            const realLastEmail = (lastAuthEmail && !lastAuthEmail.toLowerCase().endsWith('@esevadraft.in') && !lastAuthEmail.toLowerCase().endsWith('@esevadraft.com')) ? lastAuthEmail : '';
            if (idInput && !idInput.value && realLastEmail) {
                idInput.value = realLastEmail;
            }

            const desktopNavbar = document.querySelector('.navbar');
            if (desktopNavbar) desktopNavbar.style.display = 'flex';
            const citizenPanel = document.getElementById('panel-citizen');
            if (citizenPanel) citizenPanel.classList.remove('citizen-mode');
            const mHeader = document.getElementById('citizenMobileHeader');
            if (mHeader) mHeader.style.display = 'none';
            const bNav = document.getElementById('citizenBottomNav');
            if (bNav) bNav.style.display = 'none';

            // Deactivate all panels to prevent ghost view
            document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active-panel'));

            const badge = document.getElementById('authProfileBadge');
            if (badge) badge.style.display = 'none';
            const guestBtn = document.getElementById('btnHeaderGuestSignIn');
            if (guestBtn) guestBtn.style.display = 'none';
            const ctxBanner = document.getElementById('authContextBanner');
            if (ctxBanner) ctxBanner.style.display = 'none';
            toggleLegacyPasswordAuth(false);
            const navTabs = document.getElementById('mainNavTabs');
            if (navTabs) navTabs.style.display = 'none';
            const btnNewCustomer = document.getElementById('btnNewCustomerNav');
            if (btnNewCustomer) btnNewCustomer.style.display = 'none';
            const btnLogout = document.getElementById('btnLogoutNav');
            if (btnLogout) btnLogout.style.display = 'none';
            const btnHome = document.getElementById('btnHeaderHome');
            if (btnHome) btnHome.style.display = 'none';
            const btnTools = document.getElementById('btnHeaderTools');
            if (btnTools) btnTools.style.display = 'none';
            const btnFieldLab = document.getElementById('btnHeaderFieldLab');
            if (btnFieldLab) btnFieldLab.style.display = 'none';
            const btnAdminRadar = document.getElementById('btnAdminRadarNav');
            if (btnAdminRadar) btnAdminRadar.style.display = 'none';
            const btnFounderGal = document.getElementById('btnFounderGalleryNav');
            if (btnFounderGal) btnFounderGal.style.display = 'none';
            const btnNotif = document.getElementById('btnOperatorNotifications');
            if (btnNotif) btnNotif.style.display = 'none';
            const btnQrDrop = document.getElementById('btnQrDropInbox');
            if (btnQrDrop) btnQrDrop.style.display = 'none';
            const btnMore = document.getElementById('btnHeaderMoreMenu');
            if (btnMore) btnMore.style.display = 'none';
            if (typeof window.closeHeaderMoreMenu === 'function') window.closeHeaderMoreMenu();
            const btnReset = document.getElementById('btnHeaderReset');
            if (btnReset) btnReset.style.display = 'none';
            const btnSave = document.getElementById('btnSaveDraftTop');
            if (btnSave) btnSave.style.display = 'none';
            const btnBack = document.getElementById('btnBackToOperator');
            if (btnBack) btnBack.style.display = 'none';

            const screen = document.getElementById('authScreen');
            if (screen) screen.style.display = 'flex';

            if (typeof updateHeaderNavigationState === 'function') {
                updateHeaderNavigationState('auth');
            }

            if (isRunningInDesktopApp()) {
                const radioOp = document.querySelector('input[name="loginRole"][value="operator"]');
                if (radioOp) radioOp.checked = true;
                toggleLoginRoleSelection('operator');
            } else {
                setTimeout(() => initGoogleOneTapIfWeb(), 600);
            }
        }

        function goToHomePage() {
            window._operatorNavigatedManually = true;
            const modals = ['operatorDraftsModal', 'newCustomerModal', 'tnegaCanSearchModal', 'directApplyServiceModal'];
            modals.forEach(id => {
                const el = document.getElementById(id);
                if (el) el.style.display = 'none';
            });
            const isOp = localStorage.getItem('eseva_user_role') === 'operator';
            if (isOp) {
                switchTab('citizen');
                const sView = document.getElementById('citizenServicesView');
                if (sView) sView.style.display = 'none';

                if (typeof window.goExpressHomeToPicker === 'function') {
                    window.goExpressHomeToPicker();
                    return;
                }
                if (typeof window.toggleExpressVsClassicChat === 'function') {
                    window.toggleExpressVsClassicChat('express');
                    return;
                }

                const chatArea = document.getElementById('chatInterfaceArea');
                if (chatArea) chatArea.style.display = 'flex';

                const activeCust = (localStorage.getItem('eseva_active_customer_mobile') || '').split('_')[0].replace(/\D/g, '').slice(-10);
                if (activeCust) {
                    // Non-destructive return to active customer: NEVER clear or call /api/chat/reset!
                    if (typeof fetchHistory === 'function') {
                        fetchHistory();
                    }
                } else {
                    // No active customer selected: render clean operator home screen locally without wiping any draft
                    currentCitizenData = null;
                    lastRenderedChatHistoryJson = '';
                    lastRenderedChatHistoryLength = 0;
                    if (typeof resetSidebarToOperatorView === 'function') resetSidebarToOperatorView();
                    const titleEl = document.getElementById('activeCustomerTitle');
                    if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-robot"></i> eSevaDraft ஏஐ உரையாடல் மையம்`;
                    if (typeof renderDefaultWelcomeMessage === 'function') renderDefaultWelcomeMessage();
                }
            } else {
                switchTab('citizen');
                if (typeof citizenSwitchSubTab === 'function') {
                    citizenSwitchSubTab('services');
                }
            }
        }

        function switchTab(tabId) {
            const isLoggedInNow = Boolean(localStorage.getItem('eseva_operator_uid') || localStorage.getItem('eseva_user_mobile'));
            const authVisibleNow = document.getElementById('authScreen')?.style?.display === 'flex';
            if (!isLoggedInNow && !authVisibleNow && (tabId === 'operator' || tabId === 'citizen')) {
                openAuthScreenWithContext(
                    tabId === 'operator'
                        ? '📋 உங்கள் மையம் பணிப்பகுதியைத் திறக்க Google-இல் 1-கிளிக் உள்நுழைக!'
                        : '✨ கூடுதல் இ-சேவை வசதிகளைத் திறக்க Google-இல் 1-கிளிக் உள்நுழைக!',
                    () => switchTab(tabId)
                );
                return;
            }
            document.querySelectorAll('.nav-tab').forEach(b => b.classList.remove('active'));
            document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active-panel'));
            
            const btn = Array.from(document.querySelectorAll('.nav-tab')).find(b => b.getAttribute('onclick') && b.getAttribute('onclick').includes(tabId));
            if (btn) btn.classList.add('active');
            
            const panel = document.getElementById(`panel-${tabId}`);
            if (panel) panel.classList.add('active-panel');

            if (window.recordFlightEvent) {
                window.recordFlightEvent('NAV', 'Switched tab to: ' + tabId, { tabId });
            }

            if (tabId === 'operator') {
                window._operatorNavigatedManually = true;
                const isOpAllowed = isRunningInDesktopApp() || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || localStorage.getItem('eseva_allow_web_desk') === 'true';
                const isOp = localStorage.getItem('eseva_user_role') === 'operator';
                const backBtn = document.getElementById('btnBackToOperator');
                if (backBtn) backBtn.style.display = (isOp && isOpAllowed) ? 'inline-flex' : 'none';
                const saveBtn = document.getElementById('btnSaveDraftTop');
                if (saveBtn) saveBtn.style.display = 'none';

                const navTabs = document.getElementById('mainNavTabs');
                const webDlView = document.getElementById('operatorWebDownloadView');
                const workArea = document.getElementById('operatorDesktopWorkArea');

                if (isOp && !isOpAllowed) {
                    if (navTabs) navTabs.style.display = 'none';
                    if (webDlView) webDlView.style.display = 'block';
                    if (workArea) workArea.style.display = 'none';
                } else {
                    if (webDlView) webDlView.style.display = 'none';
                    if (workArea) workArea.style.display = 'block';
                    fetchOperatorDrafts();
                }
            } else if (tabId === 'citizen') {
                const isOp = localStorage.getItem('eseva_user_role') === 'operator';
                const activeCustMob = localStorage.getItem('eseva_active_customer_mobile');
                const backBtn = document.getElementById('btnBackToOperator');
                const saveBtn = document.getElementById('btnSaveDraftTop');
                const clearHeader = document.getElementById('btnClearScreenHeader') || document.getElementById('btnDeleteDraftHeader');
                const clearSidebar = document.getElementById('btnClearScreenSidebar') || document.getElementById('btnDeleteDraftSidebar');
                if (isOp) {
                    if (backBtn) backBtn.style.display = 'inline-flex';
                    if (saveBtn && activeCustMob) saveBtn.style.display = 'inline-flex';
                    if (clearHeader && activeCustMob) clearHeader.style.display = 'inline-flex';
                    if (clearSidebar && activeCustMob) clearSidebar.style.display = 'inline-flex';
                } else {
                    if (backBtn) backBtn.style.display = 'none';
                    if (saveBtn) saveBtn.style.display = 'none';
                    if (clearHeader) clearHeader.style.display = 'none';
                    if (clearSidebar) clearSidebar.style.display = 'none';
                }
                const noCustBanner = document.getElementById('noCustomerAlertBanner');
                if (isOp && !activeCustMob) {
                    resetSidebarToOperatorView();
                    if (noCustBanner) noCustBanner.style.display = 'flex';
                } else if (noCustBanner) {
                    noCustBanner.style.display = 'none';
                }
            }
            if (tabId === 'locker') fetchDocuments();
            if (tabId === 'admin') fetchAdminStats();

            const navHomeBtn = document.getElementById('btnHeaderHome');
            const navDeskBtn = document.getElementById('btnBackToOperator');
            const navToolsBtn = document.getElementById('btnHeaderTools');
            const navFieldLabBtn = document.getElementById('btnHeaderFieldLab');
            if (navHomeBtn) navHomeBtn.classList.toggle('nav-btn-current', tabId === 'citizen');
            if (navDeskBtn) navDeskBtn.classList.toggle('nav-btn-current', tabId === 'operator');
            if (navToolsBtn) navToolsBtn.classList.toggle('nav-btn-current', tabId === 'tools');
            if (navFieldLabBtn) navFieldLabBtn.classList.toggle('nav-btn-current', tabId === 'field-lab');
        }
