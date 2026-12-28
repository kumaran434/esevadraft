        import { initializeApp } from "/vendor/firebase/firebase-app.js";
        import { 
            getAuth, 
            initializeAuth,
            browserLocalPersistence,
            indexedDBLocalPersistence,
            createUserWithEmailAndPassword, 
            signInWithEmailAndPassword, 
            signInWithPopup, 
            signInWithCredential,
            GoogleAuthProvider, 
            sendPasswordResetEmail, 
            onAuthStateChanged, 
            signOut 
        } from "/vendor/firebase/firebase-auth.js";

        const firebaseConfig = {
            projectId: "gen-lang-client-0792225149",
            appId: "1:1005276687942:web:e06ce50821b270078c2447",
            apiKey: "AIzaSyDliMuHXhnuE_k8TGaQVOnSAU56WNW-beA",
            authDomain: "gen-lang-client-0792225149.firebaseapp.com",
            storageBucket: "gen-lang-client-0792225149.firebasestorage.app",
            messagingSenderId: "1005276687942"
        };

        const fbApp = initializeApp(firebaseConfig);
        let fbAuth;
        try {
            fbAuth = initializeAuth(fbApp, {
                persistence: [browserLocalPersistence, indexedDBLocalPersistence]
            });
        } catch (_) {
            fbAuth = getAuth(fbApp);
        }
        window.fbAuth = fbAuth;
        window.firebaseApiKey = firebaseConfig.apiKey;
        window.GoogleAuthProvider = GoogleAuthProvider;
        window.signInWithPopup = signInWithPopup;
        window.signInWithCredential = signInWithCredential;
        window.googleOAuthClientId = "1005276687942-nffbs2jgvjj5014u9p637r88fs9m44ib.apps.googleusercontent.com";
        window.signInWithEmailAndPassword = signInWithEmailAndPassword;
        window.createUserWithEmailAndPassword = createUserWithEmailAndPassword;
        window.sendPasswordResetEmail = sendPasswordResetEmail;
        window.fbSignOut = signOut;

        onAuthStateChanged(fbAuth, async (user) => {
            if (user) {
                console.log('Firebase user state active:', user.email || user.uid);
                if (user.photoURL) {
                    try { localStorage.setItem('eseva_operator_photo', user.photoURL); } catch (_) {}
                    const avImg = document.getElementById('authProfileAvatarImg');
                    const avIcon = document.getElementById('authProfileIcon');
                    if (avImg) {
                        avImg.src = user.photoURL;
                        avImg.style.display = 'inline-block';
                        if (avIcon) avIcon.style.display = 'none';
                    }
                }

                // Authenticated Firebase users in eSevaDraft are operators unless specifically saved otherwise
                const role = localStorage.getItem('eseva_user_role') || 'operator';
                let mob = (role === 'operator' ? localStorage.getItem('eseva_operator_mobile') : localStorage.getItem('eseva_user_mobile'));
                if (!mob && user.email && user.email.includes('@esevadraft.')) {
                    mob = user.email.split('@')[0];
                }
                if (!mob) mob = '9876543210';
                let cachedOpName = role === 'operator' ? localStorage.getItem('eseva_operator_name') : localStorage.getItem('eseva_user_name');
                if (role === 'operator' && user.uid !== 'z9TSOApH0Hh69Du0xPK2GDxK2kr2' && cachedOpName === 'குமரன் இ-சேவை மையம்') {
                    cachedOpName = (user.uid === 'PlzEG1ptSyQMBe2QFjf8AUS7TJr2') ? 'SUMAN' : '';
                    if (cachedOpName) localStorage.setItem('eseva_operator_name', cachedOpName);
                    else localStorage.removeItem('eseva_operator_name');
                }
                const dispName = cachedOpName
                    || user.displayName 
                    || (role === 'operator' ? (user.uid === 'PlzEG1ptSyQMBe2QFjf8AUS7TJr2' ? 'SUMAN' : 'இ-சேவை மையம்') : 'விண்ணப்பதாரர்');

                if (user.email) {
                    localStorage.setItem('eseva_last_auth_email', user.email);
                    localStorage.setItem('eseva_auth_email', user.email);
                }
                if (role === 'operator') {
                    localStorage.setItem('eseva_operator_uid', user.uid);
                    localStorage.setItem('eseva_operator_name', dispName);
                    if (mob && mob !== '9876543210') {
                        localStorage.setItem('eseva_operator_mobile', mob);
                        localStorage.setItem('eseva_last_mobile', mob);
                    }
                }
                localStorage.setItem('eseva_user_role', role);

                const badge = document.getElementById('authProfileBadge');
                const nameEl = document.getElementById('authProfileName');
                if (badge) {
                    if (nameEl) nameEl.innerText = dispName;
                    badge.setAttribute('data-tooltip', `${dispName} (சுயவிவரம்)`);
                    badge.setAttribute('title', `${dispName} (சுயவிவரம்)`);
                    badge.style.display = 'inline-flex';
                }

                // ⚡ INSTANT UI RENDER: Don't block screen on remote Google US API round-trip
                await completeAuthSession(mob, dispName, user.email, user.uid, role);

                // Background reload check (non-blocking)
                user.reload().catch(async (reloadErr) => {
                    console.warn('Firebase user reload check:', reloadErr.code || reloadErr.message);
                    if (reloadErr.code === 'auth/user-disabled') {
                        await logoutUser();
                    }
                });
            } else {
                // CRITICAL: Never auto-logout an operator who already has a valid local/disk session!
                // Operators only log out when explicitly clicking the Logout button.
                const hasStoredOperator = !!(localStorage.getItem('eseva_operator_uid') || localStorage.getItem('eseva_user_role') === 'operator');
                if (!hasStoredOperator) {
                    const badge = document.getElementById('authProfileBadge');
                    if (badge) badge.style.display = 'none';
                }
            }
        });

        // Periodic heartbeat: Verify Firebase user existence every 60s
        setInterval(async () => {
            if (window.fbAuth && window.fbAuth.currentUser) {
                try {
                    await window.fbAuth.currentUser.reload();
                } catch (e) {
                    if (e.code === 'auth/user-disabled') {
                        console.warn('Periodic auth verification detected disabled user:', e.code);
                        await logoutUser();
                    }
                }
            }
        }, 60000);