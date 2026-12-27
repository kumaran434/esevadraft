// =========================================================================
// eSevaDraft Admin Radar — Founder-Only Error, Silent-Guard, Feedback & AI Learning Panel
// Strictly hidden unless backend verifies Founder PC (loopback) + Founder UID.
// Zero extra AI cost (₹0) — pure telemetry aggregation & deterministic guard alerts.
// =========================================================================

(function initAdminRadar() {
    let radarEnabled = false;
    let radarSnapshot = null;
    let activeTab = 'critical';
    let pollTimer = null;
    let broadcastItems = [];
    const RADAR_SEEN_MAP_KEY = 'eseva_admin_radar_seen_v1';

    function readRadarSeenMap() {
        try {
            const parsed = JSON.parse(localStorage.getItem(RADAR_SEEN_MAP_KEY) || '{}');
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch (_) {
            return {};
        }
    }

    function writeRadarSeenMap(mapObj) {
        try {
            const entries = Object.entries(mapObj || {});
            const trimmed = entries.length > 300 ? Object.fromEntries(entries.slice(-300)) : (mapObj || {});
            localStorage.setItem(RADAR_SEEN_MAP_KEY, JSON.stringify(trimmed));
        } catch (_) {}
    }

    function countUnseenRadarAlerts(snap) {
        if (!snap) return 0;
        const seenMap = readRadarSeenMap();
        const groups = [...(snap.criticalGroups || []), ...(snap.silentGroups || [])];
        return groups.filter(g => {
            if (!g || g.isResolved || !g.fingerprint) return false;
            const seenTs = seenMap[g.fingerprint];
            if (!seenTs) return true;
            return String(g.lastSeenAt || '') > String(seenTs);
        }).length;
    }

    function markRadarSnapshotSeen(snap) {
        const seenMap = readRadarSeenMap();
        const groups = [...((snap && snap.criticalGroups) || []), ...((snap && snap.silentGroups) || [])];
        let changed = false;
        groups.forEach(g => {
            if (!g || !g.fingerprint) return;
            const ts = String(g.lastSeenAt || new Date().toISOString());
            if (!seenMap[g.fingerprint] || ts > String(seenMap[g.fingerprint])) {
                seenMap[g.fingerprint] = ts;
                changed = true;
            }
        });
        if (changed) writeRadarSeenMap(seenMap);
        if (radarEnabled) updateBellVisibility(true, 0);
    }

    function getOperatorUid() {
        try {
            return localStorage.getItem('eseva_operator_uid') || '';
        } catch (_) {
            return '';
        }
    }

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatTimeTamil(iso) {
        if (!iso) return '—';
        try {
            const d = new Date(iso);
            if (isNaN(d.getTime())) return String(iso);
            return d.toLocaleString('ta-IN', {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit'
            });
        } catch (_) {
            return String(iso);
        }
    }

    function updateBellVisibility(visible, unreadCount) {
        const btn = document.getElementById('btnAdminRadarNav');
        const badge = document.getElementById('adminRadarUnreadBadge');
        const fieldLabBtn = document.getElementById('btnHeaderFieldLab');
        if (btn) {
            btn.style.display = visible ? 'inline-flex' : 'none';
        }
        if (fieldLabBtn) {
            fieldLabBtn.style.display = visible ? 'inline-flex' : 'none';
        }
        if (badge) {
            const n = Number(unreadCount) || 0;
            if (visible && n > 0) {
                badge.textContent = n > 99 ? '99+' : String(n);
                badge.style.display = 'inline-flex';
            } else {
                badge.textContent = '0';
                badge.style.display = 'none';
            }
        }
    }

    async function fetchAdminRadarSummary(silent = true) {
        const uid = getOperatorUid();
        if (!uid) {
            radarEnabled = false;
            updateBellVisibility(false, 0);
            return null;
        }
        try {
            const res = await fetch(`/api/admin-radar/summary?uid=${encodeURIComponent(uid)}`, {
                headers: { 'x-operator-uid': uid }
            });
            if (!res.ok) {
                radarEnabled = false;
                updateBellVisibility(false, 0);
                return null;
            }
            const data = await res.json();
            if (!data || !data.enabled) {
                radarEnabled = false;
                updateBellVisibility(false, 0);
                return null;
            }
            radarEnabled = true;
            radarSnapshot = data;
            updateBellVisibility(true, countUnseenRadarAlerts(data));
            return data;
        } catch (e) {
            if (!silent) console.warn('[AdminRadar] Fetch failed:', e.message);
            return null;
        }
    }

    function showToastMsg(msg) {
        const statusEl = document.getElementById('adminRadarActionToast');
        if (!statusEl) return;
        statusEl.textContent = msg;
        statusEl.style.display = 'inline-flex';
        clearTimeout(statusEl._t);
        statusEl._t = setTimeout(() => { statusEl.style.display = 'none'; }, 2800);
    }

    function copyTextToClipboard(text, successMsg) {
        if (!text) return;
        const done = () => showToastMsg(successMsg || '✅ AI-க்கு அனுப்ப நகலெடுக்கப்பட்டது!');
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done));
        } else {
            fallbackCopy(text, done);
        }
    }

    function fallbackCopy(text, cb) {
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
            if (cb) cb();
        } catch (_) {}
    }

    function renderGroupCards(groups, emptyMsg) {
        if (!Array.isArray(groups) || groups.length === 0) {
            return `
                <div style="text-align:center; padding:42px 20px; color:#64748b; background:#f8fafc; border-radius:12px; border:1.5px dashed #cbd5e1;">
                    <div style="font-size:30px; margin-bottom:8px;">✅</div>
                    <div style="font-size:14px; font-weight:700; color:#334155;">${escapeHtml(emptyMsg)}</div>
                    <div style="font-size:12px; margin-top:4px;">புதிய பிழைகள் வந்தால் உடனுக்குடன் இங்கே தோன்றும்.</div>
                </div>
            `;
        }

        return groups.map((g, idx) => {
            const resolvedStyle = g.isResolved
                ? 'opacity:0.62; background:#f8fafc; border-color:#cbd5e1;'
                : (g.isSilent ? 'background:#fffbeb; border-color:#fcd34d;' : 'background:#fef2f2; border-color:#fca5a5;');
            const badgeColor = g.isResolved
                ? 'background:#dcfce7; color:#166534;'
                : (g.isSilent ? 'background:#fef3c7; color:#92400e;' : 'background:#fee2e2; color:#991b1b;');
            const opsList = (g.operators || []).join(', ') || 'Operator';
            const fpEncoded = encodeURIComponent(g.fingerprint || '');
            const copyKey = `${activeTab}_${idx}`;

            return `
                <div style="border:1.5px solid; border-radius:12px; padding:12px 14px; margin-bottom:10px; ${resolvedStyle}">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap;">
                        <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap;">
                            <span style="font-size:11px; font-weight:800; padding:3px 8px; border-radius:999px; ${badgeColor}">
                                ${escapeHtml(g.guardLabel || g.errorType)}
                            </span>
                            <span style="font-size:11px; font-weight:800; padding:2px 8px; border-radius:999px; background:#0f172a; color:#f8fafc;">
                                ×${Number(g.count) || 1} முறை
                            </span>
                            <span style="font-size:11.5px; font-weight:700; color:#1e293b;">
                                ${escapeHtml(g.serviceName || 'GENERAL')} • ${escapeHtml(g.step || '')}
                            </span>
                            ${g.isResolved ? '<span style="font-size:10.5px; font-weight:800; color:#15803d;">✅ சரி ஆனது</span>' : ''}
                        </div>
                        <span style="font-size:11px; color:#64748b; font-weight:600;">${escapeHtml(formatTimeTamil(g.lastSeenAt))}</span>
                    </div>
                    <div style="margin-top:8px; font-size:12.5px; color:#0f172a; font-weight:600; line-height:1.45; word-break:break-word;">
                        ${escapeHtml(g.sampleMessage)}
                    </div>
                    ${g.latestExtraSummary ? `
                        <div style="margin-top:6px; font-size:11.5px; color:#475569; background:rgba(255,255,255,0.75); padding:5px 8px; border-radius:6px; border:1px solid rgba(148,163,184,0.35);">
                            🔎 ${escapeHtml(g.latestExtraSummary)}
                        </div>
                    ` : ''}
                    <div style="margin-top:9px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                        <span style="font-size:11px; color:#475569;">
                            👤 ஆபரேட்டர்கள்: <strong>${escapeHtml(opsList)}</strong>
                            ${g.appVersions && g.appVersions.length ? ` • பதிப்பு: v${escapeHtml(g.appVersions.join(', v'))}` : ''}
                        </span>
                        <div style="display:flex; gap:6px; flex-wrap:wrap;">
                            <button type="button" onclick="window.__adminRadarCopyGroup('${copyKey}')" style="height:28px; padding:0 10px; border-radius:7px; border:1px solid #cbd5e1; background:#ffffff; color:#1e293b; font-size:11px; font-weight:700; cursor:pointer;">
                                📋 AI-க்கு நகலெடு
                            </button>
                            ${Array.isArray(g.operatorTargets) && g.operatorTargets.length > 0 ? `
                                <button type="button" onclick="window.__adminRadarResolveAndNotify('${copyKey}')" style="height:28px; padding:0 10px; border-radius:7px; border:none; background:#0284c7; color:#ffffff; font-size:11px; font-weight:700; cursor:pointer;">
                                    🔔 சரி ஆனது + அறிவி
                                </button>
                            ` : ''}
                            <button type="button" onclick="window.__adminRadarToggleResolve('${fpEncoded}', ${g.isResolved ? 'false' : 'true'})" style="height:28px; padding:0 10px; border-radius:7px; border:none; background:${g.isResolved ? '#64748b' : '#16a34a'}; color:#ffffff; font-size:11px; font-weight:700; cursor:pointer;">
                                ${g.isResolved ? '↩️ மீண்டும் திற' : '✅ சரி ஆனது'}
                            </button>
                            <button type="button" onclick="window.__adminRadarDeleteGroup('${fpEncoded}')" title="இந்த எரரைப் பட்டியலிலிருந்து நீக்கு" style="height:28px; padding:0 10px; border-radius:7px; border:1px solid #fecaca; background:#ffffff; color:#dc2626; font-size:11px; font-weight:700; cursor:pointer;">
                                🗑️ நீக்கு
                            </button>
                        </div>
                    </div>
                </div>
            `;
        }).join('');
    }

    function renderFeedbackTab(feedbacks) {
        if (!Array.isArray(feedbacks) || feedbacks.length === 0) {
            return `
                <div style="text-align:center; padding:42px 20px; color:#64748b; background:#f8fafc; border-radius:12px; border:1.5px dashed #cbd5e1;">
                    <div style="font-size:28px; margin-bottom:8px;">💬</div>
                    <div style="font-size:14px; font-weight:700; color:#334155;">புதிய ஆபரேட்டர் கருத்துகள் எதுவும் இல்லை.</div>
                </div>
            `;
        }
        return feedbacks.map(fb => {
            const stars = fb.rating ? '⭐'.repeat(Math.min(5, Math.max(1, Number(fb.rating)))) : '';
            return `
                <div style="background:#ffffff; border:1.5px solid #e2e8f0; border-radius:12px; padding:12px 14px; margin-bottom:10px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                        <div style="font-size:12px; font-weight:800; color:#0f172a;">
                            👤 ${escapeHtml(fb.operatorName || 'Operator')}
                            <span style="font-size:10.5px; font-weight:700; padding:2px 7px; border-radius:999px; background:#eff6ff; color:#1d4ed8; margin-left:6px;">
                                ${escapeHtml(fb.category || 'கருத்து')}
                            </span>
                            ${stars ? `<span style="margin-left:6px;">${stars}</span>` : ''}
                        </div>
                        <div style="display:flex; align-items:center; gap:8px;">
                            <span style="font-size:11px; color:#64748b;">v${escapeHtml(fb.appVersion || '')} • ${escapeHtml(formatTimeTamil(fb.createdAt))}</span>
                            ${fb.id ? `<button type="button" onclick="window.__adminRadarDeleteFeedback('${encodeURIComponent(fb.id)}')" style="height:24px; padding:0 8px; border-radius:6px; border:1px solid #fecaca; background:#fff; color:#dc2626; font-size:10.5px; font-weight:700; cursor:pointer;">🗑️ நீக்கு</button>` : ''}
                        </div>
                    </div>
                    <div style="margin-top:7px; font-size:12.5px; color:#1e293b; line-height:1.5;">
                        ${escapeHtml(fb.comment || '')}
                    </div>
                </div>
            `;
        }).join('');
    }

    function renderLearnedTab(mem, minPromote) {
        const villages = mem?.villages || [];
        const initials = mem?.initials || [];
        const fields = mem?.fieldRules || [];

        if (villages.length === 0 && initials.length === 0 && fields.length === 0) {
            return `
                <div style="text-align:center; padding:42px 20px; color:#64748b; background:#f8fafc; border-radius:12px; border:1.5px dashed #cbd5e1;">
                    <div style="font-size:28px; margin-bottom:8px;">🧠</div>
                    <div style="font-size:14px; font-weight:700; color:#334155;">இன்னும் சுய-கற்றல் விதிகள் பதிவாகவில்லை.</div>
                    <div style="font-size:12px; margin-top:4px;">ஆபரேட்டர்கள் எடிட் பக்கத்தில் ஊர்/தாலுகா/இனிஷியல் திருத்தும்போது AI தானாகக் கற்று இங்கே காட்டும்.</div>
                </div>
            `;
        }

        let html = `
            <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:10px; padding:9px 12px; margin-bottom:12px; font-size:11.5px; color:#1e3a8a; line-height:1.45;">
                🧠 <strong>Self-Learning விதி:</strong> ஊர் ➔ தாலுகா உடனே பகிரப்படும். இனிஷியல் மற்றும் தெருப் பெயர் திருத்தங்கள் <strong>${Number(minPromote) || 2} முறை</strong> உறுதிப்படுத்தப்பட்ட பிறகே தானாக AI-இல் செயலுக்கு வரும். தவறான விதி தெரிந்தால் கீழே <strong>நீக்கு</strong> அழுத்தலாம்.
            </div>
        `;

        if (villages.length > 0) {
            html += `<div style="font-size:12px; font-weight:800; color:#0f172a; margin:8px 0 6px;">🏘️ ஊர் ➔ தாலுகா & மாவட்டம் (${villages.length})</div>`;
            html += villages.map(v => `
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:9px; padding:8px 11px; margin-bottom:6px; font-size:12px;">
                    <div>
                        <strong>${escapeHtml(v.village)}</strong>${v.villageTam ? ` (${escapeHtml(v.villageTam)})` : ''} ➔
                        <span style="color:#0369a1; font-weight:700;">${escapeHtml(v.taluk)}, ${escapeHtml(v.district)}</span>
                        <span style="font-size:10.5px; color:#15803d; font-weight:700; margin-left:6px;">✅ செயலில் (×${v.count})</span>
                    </div>
                    <button type="button" onclick="window.__adminRadarRemoveLearned('villageToTaluk','${encodeURIComponent(v.key)}','','','')" style="height:25px; padding:0 8px; border-radius:6px; border:1px solid #fecaca; background:#fff; color:#dc2626; font-size:11px; font-weight:700; cursor:pointer;">🗑️ நீக்கு</button>
                </div>
            `).join('');
        }

        if (initials.length > 0) {
            html += `<div style="font-size:12px; font-weight:800; color:#0f172a; margin:12px 0 6px;">🔤 தமிழ் இனிஷியல் விருப்பங்கள் (${initials.length})</div>`;
            html += initials.map(it => `
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:9px; padding:8px 11px; margin-bottom:6px; font-size:12px;">
                    <div>
                        <strong>${escapeHtml(it.key)}</strong> ➔ <strong style="color:#7c3aed;">${escapeHtml(it.subKey)}</strong>
                        <span style="font-size:10.5px; font-weight:700; margin-left:8px; color:${it.promoted ? '#15803d' : '#b45309'};">
                            ${it.promoted ? `✅ AI-இல் செயலில் (×${it.count})` : `⏳ ${it.count}/${minPromote} முறை`}
                        </span>
                    </div>
                    <button type="button" onclick="window.__adminRadarRemoveLearned('initialMap','${encodeURIComponent(it.key)}','${encodeURIComponent(it.subKey)}','','')" style="height:25px; padding:0 8px; border-radius:6px; border:1px solid #fecaca; background:#fff; color:#dc2626; font-size:11px; font-weight:700; cursor:pointer;">🗑️ நீக்கு</button>
                </div>
            `).join('');
        }

        if (fields.length > 0) {
            html += `<div style="font-size:12px; font-weight:800; color:#0f172a; margin:12px 0 6px;">🛣️ தெரு / பகுதி திருத்தங்கள் (${fields.length})</div>`;
            html += fields.map(fr => `
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; background:#f8fafc; border:1px solid #e2e8f0; border-radius:9px; padding:8px 11px; margin-bottom:6px; font-size:12px;">
                    <div>
                        <span style="font-size:10.5px; color:#64748b;">[${escapeHtml(fr.key)}]</span>
                        <span style="text-decoration:line-through; color:#991b1b;">${escapeHtml(fr.fromVal)}</span> ➔
                        <strong style="color:#065f46;">${escapeHtml(fr.toVal)}</strong>
                        <span style="font-size:10.5px; font-weight:700; margin-left:8px; color:${fr.promoted ? '#15803d' : '#b45309'};">
                            ${fr.promoted ? `✅ AI-இல் செயலில் (×${fr.count})` : `⏳ ${fr.count}/${minPromote} முறை`}
                        </span>
                    </div>
                    <button type="button" onclick="window.__adminRadarRemoveLearned('fieldCorrections','${encodeURIComponent(fr.key)}','','${encodeURIComponent(fr.fromVal)}','${encodeURIComponent(fr.toVal)}')" style="height:25px; padding:0 8px; border-radius:6px; border:1px solid #fecaca; background:#fff; color:#dc2626; font-size:11px; font-weight:700; cursor:pointer;">🗑️ நீக்கு</button>
                </div>
            `).join('');
        }

        return html;
    }

    function renderDownloadFunnelTab(funnel) {
        const f = funnel || { counts: {}, conversionPct: 0, reasonBreakdown: {}, osBreakdown: {}, recentReports: [] };
        const c = f.counts || {};
        const u = (latestRadarData && latestRadarData.usageSummary) || { totalTools: 0, totalServices: 0, todayTotal: 0, toolBreakdown: {}, serviceBreakdown: {}, operatorBreakdown: {} };
        const issuesTotal = (c.linkFailed || 0) + (c.helpReported || 0) + (c.incompatible || 0);

        const toolPills = Object.entries(u.toolBreakdown || {}).sort((a, b) => b[1] - a[1]).slice(0, 8)
            .map(([k, v]) => `<span style="background:#ffffff; border:1px solid #d1fae5; border-radius:7px; padding:4px 9px; font-size:11px; font-weight:700; color:#065f46;">${escapeHtml(k)} <b>×${v}</b></span>`).join('');
        const svcPills = Object.entries(u.serviceBreakdown || {}).sort((a, b) => b[1] - a[1]).slice(0, 6)
            .map(([k, v]) => `<span style="background:#ffffff; border:1px solid #bfdbfe; border-radius:7px; padding:4px 9px; font-size:11px; font-weight:700; color:#1e40af;">${escapeHtml(k)} <b>×${v}</b></span>`).join('');
        const opPills = Object.entries(u.operatorBreakdown || {}).sort((a, b) => b[1] - a[1]).slice(0, 8)
            .map(([k, v]) => `<span style="background:#ffffff; border:1px solid #e2e8f0; border-radius:7px; padding:4px 9px; font-size:11px; font-weight:700; color:#1e293b;">👤 ${escapeHtml(k)} <b>×${v}</b></span>`).join('');

        let html = `
            <div style="background:#f0fdf4; border:1.5px solid #a7f3d0; border-radius:12px; padding:12px 14px; margin-bottom:14px;">
                <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
                    <div style="font-size:12.5px; font-weight:800; color:#065f46;">📊 நேரலை ஆப் பயன்பாடு (Zero-PII Usage Counter)</div>
                    <div style="display:flex; gap:8px; font-size:11.5px; font-weight:800;">
                        <span style="background:#ffffff; border:1px solid #86efac; color:#047857; padding:3px 9px; border-radius:999px;">🛠️ டூல்ஸ்: ${u.totalTools || 0}</span>
                        <span style="background:#ffffff; border:1px solid #93c5fd; color:#1d4ed8; padding:3px 9px; border-radius:999px;">🏛️ அரசு சேவை: ${u.totalServices || 0}</span>
                        <span style="background:#18181b; color:#ffffff; padding:3px 9px; border-radius:999px;">இன்று: ${u.todayTotal || 0}</span>
                    </div>
                </div>
                ${toolPills || svcPills ? `<div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:${opPills ? '7px' : '0'};">${toolPills}${svcPills}</div>` : '<div style="font-size:11.5px; color:#047857;">v1.1.76 ஆபரேட்டர்கள் டூல்ஸ் / ரேஷன் கார்டு பயன்படுத்தியதும் இங்கே எண்ணிக்கை உடனே தோன்றும்.</div>'}
                ${opPills ? `<div style="display:flex; flex-wrap:wrap; gap:6px;">${opPills}</div>` : ''}
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(145px, 1fr)); gap:10px; margin-bottom:14px;">
                <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:10px; padding:10px 12px;">
                    <div style="font-size:11px; font-weight:700; color:#475569;">📥 டவுன்லோட் கிளிக்</div>
                    <div style="font-size:20px; font-weight:900; color:#0f172a; margin-top:2px;">${c.clicked || 0}</div>
                </div>
                <div style="background:#ecfdf5; border:1px solid #a7f3d0; border-radius:10px; padding:10px 12px;">
                    <div style="font-size:11px; font-weight:700; color:#065f46;">🚀 முதல் முறை திறப்பு</div>
                    <div style="font-size:20px; font-weight:900; color:#059669; margin-top:2px;">${c.firstLaunch || 0} <span style="font-size:11px; font-weight:700; color:#047857;">(${f.conversionPct || 0}%)</span></div>
                </div>
                <div style="background:#fffbeb; border:1px solid #fde68a; border-radius:10px; padding:10px 12px;">
                    <div style="font-size:11px; font-weight:700; color:#92400e;">💻 32-bit / Mobile</div>
                    <div style="font-size:20px; font-weight:900; color:#d97706; margin-top:2px;">${c.incompatible || 0}</div>
                </div>
                <div style="background:#fef2f2; border:1px solid #fecaca; border-radius:10px; padding:10px 12px;">
                    <div style="font-size:11px; font-weight:700; color:#991b1b;">⚠️ உதவி / லிங்க் பிழை</div>
                    <div style="font-size:20px; font-weight:900; color:#dc2626; margin-top:2px;">${(c.helpReported || 0) + (c.linkFailed || 0)}</div>
                </div>
            </div>
        `;

        const reasonEntries = Object.entries(f.reasonBreakdown || {}).sort((a, b) => b[1] - a[1]);
        if (reasonEntries.length > 0) {
            html += `<div style="font-size:12px; font-weight:800; color:#0f172a; margin-bottom:6px;">📊 எந்தக் காரணத்தால் ஆபரேட்டர்கள் நின்றார்கள்?</div>`;
            html += `<div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:14px;">`;
            html += reasonEntries.map(([lbl, cnt]) =>
                `<span style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:5px 10px; font-size:11.5px; font-weight:700; color:#1e293b;">${escapeHtml(lbl)} <strong style="color:#dc2626;">×${cnt}</strong></span>`
            ).join('');
            html += `</div>`;
        }

        const reports = Array.isArray(f.recentReports) ? f.recentReports : [];
        if (reports.length === 0) {
            html += `
                <div style="text-align:center; padding:26px 16px; color:#64748b; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:12px;">
                    <div style="font-size:24px; margin-bottom:4px;">✅</div>
                    <div style="font-size:13px; font-weight:700; color:#1e293b;">இன்ஸ்டால் / டவுன்லோட் சிக்கல் எதுவும் பதிவாகவில்லை!</div>
                    <div style="font-size:11.5px; margin-top:3px;">வெப்சைட்டில் யாரேனும் டவுன்லோட் செய்ய முடியாமல் உதவி கேட்டால் உடனே இங்கே தோன்றும்.</div>
                </div>
            `;
            return html;
        }

        html += `<div style="font-size:12px; font-weight:800; color:#0f172a; margin-bottom:8px;">🚨 சமீபத்திய டவுன்லோட் / இன்ஸ்டால் புகார்கள் (${issuesTotal})</div>`;
        html += reports.map(r => {
            const isLink = r.eventType === 'DOWNLOAD_LINK_FAILED';
            const isIncomp = r.eventType === 'DOWNLOAD_BLOCKED_INCOMPATIBLE';
            const badgeBg = isLink ? '#fef2f2' : (isIncomp ? '#fffbeb' : '#eff6ff');
            const badgeCol = isLink ? '#dc2626' : (isIncomp ? '#b45309' : '#1d4ed8');
            const badgeTxt = isLink ? 'லிங்க் பிழை' : (isIncomp ? 'பொருந்தாத கணினி' : 'இன்ஸ்டால் உதவி');
            const waReply = r.contactMobile
                ? `<a href="https://wa.me/91${escapeHtml(r.contactMobile)}?text=${encodeURIComponent('வணக்கம்! eSevaDraft Desktop நிறுவல் தொடர்பாக நீங்கள் அனுப்பிய உதவித் தகவல் கிடைத்தது. இப்போது உதவத் தயாராக உள்ளோம்.')}" target="_blank" rel="noopener" style="height:26px; padding:0 10px; border-radius:7px; background:#ecfdf5; border:1px solid #86efac; color:#047857; font-size:11px; font-weight:800; text-decoration:none; display:inline-flex; align-items:center; gap:5px;">📲 WhatsApp-ல் உதவு</a>`
                : '';
            return `
                <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:10px 12px; margin-bottom:8px;">
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                            <span style="background:${badgeBg}; color:${badgeCol}; padding:2px 8px; border-radius:6px; font-size:10.5px; font-weight:800;">${badgeTxt}</span>
                            <strong style="font-size:12.5px; color:#0f172a;">${escapeHtml(r.reasonLabel || r.errorDetail || r.eventType)}</strong>
                        </div>
                        <div style="display:flex; align-items:center; gap:8px;">
                            ${waReply}
                            <span style="font-size:10.5px; color:#64748b;">${escapeHtml(formatAgo(r.timestamp))}</span>
                        </div>
                    </div>
                    <div style="font-size:11.5px; color:#475569; margin-top:5px;">
                        💻 <b>${escapeHtml(r.os || 'Unknown')}</b> (${escapeHtml(r.arch || 'unknown')})${r.browser ? ` • 🌐 ${escapeHtml(r.browser)}` : ''}${r.contactMobile ? ` • 📱 <b>+91 ${escapeHtml(r.contactMobile)}</b>` : ''}
                    </div>
                    ${r.note ? `<div style="font-size:11.5px; color:#334155; background:#f8fafc; border-radius:6px; padding:6px 8px; margin-top:5px;">"${escapeHtml(r.note)}"</div>` : ''}
                </div>
            `;
        }).join('');
        return html;
    }

    function collectRadarOperatorTargets() {
        const byKey = new Map();
        const groups = [
            ...(Array.isArray(radarSnapshot?.criticalGroups) ? radarSnapshot.criticalGroups : []),
            ...(Array.isArray(radarSnapshot?.silentGroups) ? radarSnapshot.silentGroups : [])
        ];
        for (const g of groups) {
            for (const t of (Array.isArray(g.operatorTargets) ? g.operatorTargets : [])) {
                if (!t || (!t.uid && !t.mobile)) continue;
                const k = t.uid || `mob_${t.mobile}`;
                if (!byKey.has(k)) byKey.set(k, t);
            }
        }
        return Array.from(byKey.values());
    }

    function renderBroadcastTab() {
        const list = Array.isArray(broadcastItems) ? broadcastItems : [];
        const opTargets = collectRadarOperatorTargets();
        const catNames = {
            PORTAL_STATUS: '🏛️ அரசு போர்ட்டல் நிலை',
            UPDATE: '🎉 புதிய அப்டேட் / சேவை',
            ERROR_FIXED: '✅ உங்கள் எரர் சரி ஆனது',
            ANNOUNCEMENT: '📢 சிறப்பு அறிவிப்பு',
            TIP: '💡 ஆபரேட்டர் உதவிக்குறிப்பு'
        };
        const targetOptionsHtml = opTargets.map(t => {
            const payloadVal = encodeURIComponent(JSON.stringify({ uid: t.uid || '', mobile: t.mobile || '', name: t.name || 'Operator' }));
            const detail = t.mobile ? t.mobile : (t.uid ? t.uid.slice(0, 10) : '');
            return `<option value="${payloadVal}">👤 ${escapeHtml(t.name || 'Operator')}${detail ? ` (${escapeHtml(detail)})` : ''} மட்டும்</option>`;
        }).join('');
        let html = `
            <div style="background:#f8fafc; border:1.5px solid #e2e8f0; border-radius:12px; padding:14px; margin-bottom:14px;">
                <div style="font-size:13px; font-weight:800; color:#0f172a; margin-bottom:10px;">📢 ஆபரேட்டர்களுக்கு அறிவிப்பு அனுப்புக (பொது / தனிநபர்)</div>
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:8px;">
                    <select id="adminBroadcastTarget" style="height:36px; padding:0 10px; border-radius:8px; border:1px solid #cbd5e1; background:#ffffff; font-size:12px; font-weight:700; color:#0f172a;">
                        <option value="ALL" selected>🌐 அனைத்து ஆபரேட்டர்களுக்கும் (All Operators)</option>
                        ${targetOptionsHtml}
                    </select>
                    <select id="adminBroadcastCategory" style="height:36px; padding:0 10px; border-radius:8px; border:1px solid #cbd5e1; background:#ffffff; font-size:12px; font-weight:700; color:#0f172a;">
                        <option value="PORTAL_STATUS">🏛️ அரசு போர்ட்டல் நிலை</option>
                        <option value="UPDATE">🎉 புதிய அப்டேட் / சேவை</option>
                        <option value="ERROR_FIXED">✅ உங்கள் எரர் சரி ஆனது</option>
                        <option value="ANNOUNCEMENT" selected>📢 சிறப்பு அறிவிப்பு</option>
                        <option value="TIP">💡 ஆபரேட்டர் உதவிக்குறிப்பு</option>
                    </select>
                </div>
                <div style="display:grid; grid-template-columns:1.5fr 1fr; gap:8px; margin-bottom:8px;">
                    <input id="adminBroadcastTitle" type="text" maxlength="120" placeholder="தலைப்பு (எ.கா: புதிய அப்டேட் / எரர் சரி ஆனது!)" style="height:36px; padding:0 11px; border-radius:8px; border:1px solid #cbd5e1; font-size:12.5px; font-weight:700;">
                    <input id="adminBroadcastActionUrl" type="text" maxlength="250" placeholder="அப்டேட் லிங்க் (விருப்பம்: https://esevadraft.in)" style="height:36px; padding:0 11px; border-radius:8px; border:1px solid #cbd5e1; font-size:12px;">
                </div>
                <textarea id="adminBroadcastMessage" rows="3" maxlength="500" placeholder="ஆபரேட்டர்களுக்குக் காட்ட வேண்டிய சுருக்கமான தெளிவான செய்தியை எழுதுங்கள்..." style="width:100%; box-sizing:border-box; padding:9px 11px; border-radius:8px; border:1px solid #cbd5e1; font-size:12.5px; resize:vertical; font-family:inherit; margin-bottom:9px;"></textarea>
                <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
                    <span style="font-size:11px; color:#64748b; font-weight:600;">⚡ 'புதிய அப்டேட்' அறிவிப்பை ஆபரேட்டர் கிளிக் செய்தால் 3-வினாடி UI Hot-Patch / ஆப் Auto-Update உடனே இயங்கும்!</span>
                    <button type="button" id="btnSendAdminBroadcast" onclick="sendAdminBroadcastNotification()" style="height:34px; padding:0 16px; border-radius:9px; border:none; background:#059669; color:#ffffff; font-size:12px; font-weight:800; cursor:pointer;">🚀 அறிவிப்பு அனுப்பு</button>
                </div>
            </div>
        `;

        html += `<div style="font-size:12px; font-weight:800; color:#0f172a; margin-bottom:8px;">📋 தற்போது நேரலையில் உள்ள அறிவிப்புகள் (${list.length})</div>`;
        if (list.length === 0) {
            html += `<div style="text-align:center; padding:22px; color:#64748b; background:#f8fafc; border:1px dashed #cbd5e1; border-radius:10px; font-size:12px;">இன்னும் எந்த அறிவிப்பும் அனுப்பப்படவில்லை.</div>`;
        } else {
            html += list.map(n => {
                const scopeBadge = n.targetScope === 'OPERATOR'
                    ? `<span style="background:#fef3c7; color:#92400e; border:1px solid #fde68a; padding:1px 7px; border-radius:999px; font-size:10px; font-weight:800;">🎯 ${escapeHtml(n.targetOperatorName || n.targetMobile || 'Operator')} மட்டும்</span>`
                    : `<span style="background:#ecfdf5; color:#047857; border:1px solid #a7f3d0; padding:1px 7px; border-radius:999px; font-size:10px; font-weight:800;">🌐 அனைவருக்கும்</span>`;
                return `
                <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:10px 12px; margin-bottom:8px; display:flex; align-items:flex-start; justify-content:space-between; gap:10px;">
                    <div style="flex:1; min-width:0;">
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap; margin-bottom:3px;">
                            <span style="font-size:10.5px; font-weight:800; color:#059669;">${escapeHtml(catNames[n.category] || '📢 அறிவிப்பு')}</span>
                            ${scopeBadge}
                            <span style="color:#64748b; font-size:10.5px; font-weight:600;">• ${escapeHtml(formatTimeTamil(n.createdAt))}</span>
                        </div>
                        <div style="font-size:13px; font-weight:800; color:#0f172a;">${escapeHtml(n.title)}</div>
                        <div style="font-size:12px; color:#475569; margin-top:2px; white-space:pre-line;">${escapeHtml(n.message)}</div>
                    </div>
                    <button type="button" onclick="deleteAdminBroadcastNotification('${escapeHtml(n.id)}')" style="height:28px; padding:0 10px; border-radius:7px; border:1px solid #fecaca; background:#fef2f2; color:#dc2626; font-size:11px; font-weight:800; cursor:pointer; flex-shrink:0;">🗑️ நீக்கு</button>
                </div>
            `;
            }).join('');
        }
        return html;
    }

    async function loadAdminBroadcastList() {
        try {
            const resp = await fetch('/api/notifications?limit=30&scope=admin', {
                headers: { 'x-operator-uid': getOperatorUid() }
            });
            if (!resp.ok) return;
            const data = await resp.json();
            if (data && data.success && Array.isArray(data.notifications)) {
                broadcastItems = data.notifications;
            }
        } catch (_) {}
    }

    window.sendAdminBroadcastNotification = async function () {
        const titleEl = document.getElementById('adminBroadcastTitle');
        const msgEl = document.getElementById('adminBroadcastMessage');
        const catEl = document.getElementById('adminBroadcastCategory');
        const targetEl = document.getElementById('adminBroadcastTarget');
        const urlEl = document.getElementById('adminBroadcastActionUrl');
        const btn = document.getElementById('btnSendAdminBroadcast');
        const title = String(titleEl?.value || '').trim();
        const message = String(msgEl?.value || '').trim();
        const category = String(catEl?.value || 'ANNOUNCEMENT');
        const rawTarget = String(targetEl?.value || 'ALL');
        const actionUrl = String(urlEl?.value || '').trim();
        if (!title || !message) {
            showToastMsg('⚠️ தலைப்பு மற்றும் செய்தி இரண்டையும் எழுதுங்கள்!');
            return;
        }
        let targetInfo = null;
        if (rawTarget && rawTarget !== 'ALL') {
            try { targetInfo = JSON.parse(decodeURIComponent(rawTarget)); } catch (_) {}
        }
        const actionType = category === 'ERROR_FIXED' ? 'RELOAD_HOTPATCH' : (category === 'UPDATE' ? 'UPDATE_APP' : '');
        if (btn) btn.disabled = true;
        try {
            const resp = await fetch('/api/notifications', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-operator-uid': getOperatorUid()
                },
                body: JSON.stringify({
                    title,
                    message,
                    category,
                    actionType,
                    actionUrl,
                    ...(targetInfo ? {
                        targetUid: targetInfo.uid || '',
                        targetMobile: targetInfo.mobile || '',
                        targetOperatorName: targetInfo.name || ''
                    } : {})
                })
            });
            const data = await resp.json();
            if (data && data.success) {
                if (titleEl) titleEl.value = '';
                if (msgEl) msgEl.value = '';
                if (urlEl) urlEl.value = '';
                await loadAdminBroadcastList();
                renderAdminRadarModal();
                if (typeof window.refreshOperatorNotifications === 'function') {
                    window.refreshOperatorNotifications(true);
                }
                showToastMsg(targetInfo
                    ? `🎯 ${targetInfo.name || 'ஆபரேட்டர்'}-க்கு தனிப்பட்ட அறிவிப்பு அனுப்பப்பட்டது!`
                    : '🚀 அறிவிப்பு அனைத்து ஆபரேட்டர்களுக்கும் அனுப்பப்பட்டது!');
            } else {
                showToastMsg('⚠️ ' + (data?.error || 'அனுப்ப முடியவில்லை'));
            }
        } catch (_) {
            showToastMsg('⚠️ இணைப்புப் பிழை — மீண்டும் முயற்சிக்கவும்');
        } finally {
            if (btn) btn.disabled = false;
        }
    };

    window.deleteAdminBroadcastNotification = async function (id) {
        if (!id) return;
        try {
            await fetch(`/api/notifications/${encodeURIComponent(id)}`, {
                method: 'DELETE',
                headers: { 'x-operator-uid': getOperatorUid() }
            });
            await loadAdminBroadcastList();
            renderAdminRadarModal();
            if (typeof window.refreshOperatorNotifications === 'function') {
                window.refreshOperatorNotifications(true);
            }
            showToastMsg('🗑️ அறிவிப்பு நீக்கப்பட்டது!');
        } catch (_) {}
    };

    function renderAdminRadarModal() {
        const snap = radarSnapshot;
        if (!snap) return;

        const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = String(val); };
        setTxt('adminRadarStatCritical', snap.unreadCritical || 0);
        setTxt('adminRadarStatSilent', snap.unreadSilent || 0);
        setTxt('adminRadarStatFeedback', snap.feedbackCount || 0);
        setTxt('adminRadarStatLearned', snap.learnedCount || 0);
        setTxt('adminRadarStatDownloads', snap.downloadFunnel?.counts?.clicked || 0);

        document.querySelectorAll('.admin-radar-tab-btn').forEach(btn => {
            const tab = btn.getAttribute('data-radar-tab');
            const isActive = tab === activeTab;
            btn.style.background = isActive ? '#0f172a' : '#f1f5f9';
            btn.style.color = isActive ? '#ffffff' : '#334155';
        });

        const body = document.getElementById('adminRadarBody');
        if (!body) return;

        if (activeTab === 'critical') {
            body.innerHTML = renderGroupCards(snap.criticalGroups, 'எந்த முக்கிய ஆட்டோமேஷன் எரரும் இல்லை!');
        } else if (activeTab === 'silent') {
            body.innerHTML = renderGroupCards(snap.silentGroups, 'எந்த அமைதியான பிழையும் (Mismatch / Unknown Doc / Override) பதிவாகவில்லை!');
        } else if (activeTab === 'feedback') {
            body.innerHTML = renderFeedbackTab(snap.feedbacks);
        } else if (activeTab === 'downloads') {
            body.innerHTML = renderDownloadFunnelTab(snap.downloadFunnel);
        } else if (activeTab === 'broadcast') {
            body.innerHTML = renderBroadcastTab();
        } else {
            body.innerHTML = renderLearnedTab(snap.learnedMemory, snap.minPromoteCount || 2);
        }
    }

    window.openAdminRadarModal = async function () {
        const modal = document.getElementById('adminRadarModal');
        if (!modal) return;
        modal.style.display = 'flex';
        if (radarSnapshot) markRadarSnapshotSeen(radarSnapshot);
        const body = document.getElementById('adminRadarBody');
        if (body && !radarSnapshot) {
            body.innerHTML = '<div style="text-align:center; padding:36px; color:#64748b; font-weight:700;">📡 Cloud & Local எரர் விவரங்கள் ஏற்றப்படுகின்றன...</div>';
        }
        const data = await fetchAdminRadarSummary(false);
        if (data) {
            markRadarSnapshotSeen(data);
            // Auto-focus Silent tab if no critical alerts exist but silent alerts exist
            if (activeTab === 'critical' && (data.unreadCritical || 0) === 0 && (data.unreadSilent || 0) > 0) {
                activeTab = 'silent';
            }
            renderAdminRadarModal();
        } else if (body) {
            body.innerHTML = '<div style="text-align:center; padding:36px; color:#dc2626; font-weight:700;">⚠️ Admin அனுமதி சரிபார்க்கப்படவில்லை.</div>';
        }
    };

    window.closeAdminRadarModal = function () {
        if (radarSnapshot) markRadarSnapshotSeen(radarSnapshot);
        const modal = document.getElementById('adminRadarModal');
        if (modal) modal.style.display = 'none';
    };

    window.switchAdminRadarTab = async function (tabName) {
        activeTab = tabName || 'critical';
        if (activeTab === 'broadcast') {
            await loadAdminBroadcastList();
        }
        renderAdminRadarModal();
    };

    window.refreshAdminRadar = async function () {
        showToastMsg('🔄 புதுப்பிக்கப்படுகிறது...');
        await fetchAdminRadarSummary(false);
        renderAdminRadarModal();
        showToastMsg('✅ புதுப்பிக்கப்பட்டது!');
    };

    window.copyAllUnreadRadarAlerts = function () {
        if (!radarSnapshot) return;
        const openAlerts = [
            ...(radarSnapshot.criticalGroups || []).filter(g => !g.isResolved),
            ...(radarSnapshot.silentGroups || []).filter(g => !g.isResolved)
        ];
        if (openAlerts.length === 0) {
            showToastMsg('✅ தீர்க்கப்படாத புதிய எரர்கள் எதுவும் இல்லை!');
            return;
        }
        const combined = `இன்றைய Admin Radar அறிக்கை (${openAlerts.length} புதிய எரர்கள் — இவற்றை ஆராய்ந்து சரிசெய்யவும்):\n\n` +
            openAlerts.map((g, i) => `--- #${i + 1} ---\n${g.copyText}`).join('\n\n');
        copyTextToClipboard(combined, `📋 ${openAlerts.length} எரர்களும் AI-க்கு நகலெடுக்கப்பட்டன!`);
    };

    window.__adminRadarCopyGroup = function (copyKey) {
        if (!radarSnapshot || !copyKey) return;
        const [tab, idxStr] = String(copyKey).split('_');
        const list = tab === 'silent' ? radarSnapshot.silentGroups : radarSnapshot.criticalGroups;
        const item = list && list[Number(idxStr)];
        if (item && item.copyText) {
            copyTextToClipboard(item.copyText, '📋 இந்த எரர் விவரம் AI-க்கு நகலெடுக்கப்பட்டது!');
        }
    };

    window.__adminRadarResolveAndNotify = async function (copyKey) {
        const uid = getOperatorUid();
        const g = groupPayloadCache.get(copyKey);
        if (!uid || !g) return;
        const targets = Array.isArray(g.operatorTargets) ? g.operatorTargets.filter(t => t && (t.uid || t.mobile)) : [];
        if (targets.length === 0) return;

        try {
            await fetch('/api/admin-radar/resolve', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-operator-uid': uid
                },
                body: JSON.stringify({ fingerprint: g.fingerprint, resolved: true })
            });

            const svcName = String(g.serviceName || 'அரசு சேவை').split('(')[0].trim();
            const title = `✅ ${svcName} சிக்கல் சரி செய்யப்பட்டது!`;
            const message = `உங்களுக்கு முன்பு வந்த "${String(g.sampleMessage || 'ஆட்டோமேஷன்').slice(0, 120)}" சிக்கல் சரி செய்யப்பட்டுவிட்டது. கீழே "⚡ திருத்தத்தைப் புதுப்பி" அழுத்தி உடனே மீண்டும் Start பண்ணலாம்!`;

            const sentNames = [];
            for (const t of targets) {
                const resp = await fetch('/api/notifications', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'x-operator-uid': uid
                    },
                    body: JSON.stringify({
                        category: 'ERROR_FIXED',
                        title,
                        message,
                        targetUid: t.uid || '',
                        targetMobile: t.mobile || '',
                        targetOperatorName: t.name || 'Operator',
                        actionType: 'RELOAD_HOTPATCH'
                    })
                });
                if (resp.ok) sentNames.push(t.name || t.mobile || 'Operator');
            }

            showToastMsg(`✅ சரி ஆனதாகக் குறித்து ${sentNames.join(', ') || 'ஆபரேட்டர்'}-க்கு தனிப்பட்ட அறிவிப்பு அனுப்பப்பட்டது!`);
            await fetchAdminRadarSummary(true);
            renderAdminRadarModal();
        } catch (_) {
            showToastMsg('⚠️ அறிவிப்பு அனுப்புவதில் சிக்கல்');
        }
    };

    window.__adminRadarToggleResolve = async function (encodedFp, resolved) {
        const uid = getOperatorUid();
        if (!uid) return;
        const fingerprint = decodeURIComponent(encodedFp || '');
        try {
            const res = await fetch('/api/admin-radar/resolve', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-operator-uid': uid
                },
                body: JSON.stringify({ fingerprint, resolved: Boolean(resolved) })
            });
            if (res.ok) {
                showToastMsg(resolved ? '✅ சரி செய்யப்பட்டதாகக் குறிக்கப்பட்டது!' : '↩️ மீண்டும் திறக்கப்பட்டது!');
                await fetchAdminRadarSummary(true);
                renderAdminRadarModal();
            }
        } catch (_) {}
    };

    window.__adminRadarDeleteGroup = async function (encodedFp) {
        const uid = getOperatorUid();
        if (!uid) return;
        const fingerprint = decodeURIComponent(encodedFp || '');
        try {
            const res = await fetch('/api/admin-radar/delete', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-operator-uid': uid
                },
                body: JSON.stringify({ fingerprint })
            });
            if (res.ok) {
                showToastMsg('🗑️ எரர் நீக்கப்பட்டது!');
                await fetchAdminRadarSummary(true);
                renderAdminRadarModal();
            }
        } catch (_) {}
    };

    window.clearAllResolvedRadarAlerts = async function () {
        const uid = getOperatorUid();
        if (!uid) return;
        try {
            const res = await fetch('/api/admin-radar/delete', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-operator-uid': uid
                },
                body: JSON.stringify({ clearResolved: true })
            });
            if (res.ok) {
                const data = await res.json();
                showToastMsg(`🧹 சரி ஆன ${data.clearedCount || 0} எரர்கள் நீக்கப்பட்டன!`);
                await fetchAdminRadarSummary(true);
                renderAdminRadarModal();
            }
        } catch (_) {}
    };

    window.__adminRadarDeleteFeedback = async function (encodedId) {
        const uid = getOperatorUid();
        if (!uid) return;
        const feedbackId = decodeURIComponent(encodedId || '');
        try {
            const res = await fetch('/api/admin-radar/delete', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-operator-uid': uid
                },
                body: JSON.stringify({ feedbackId })
            });
            if (res.ok) {
                showToastMsg('🗑️ கருத்து நீக்கப்பட்டது!');
                await fetchAdminRadarSummary(true);
                renderAdminRadarModal();
            }
        } catch (_) {}
    };

    window.__adminRadarRemoveLearned = async function (category, encKey, encSub, encFrom, encTo) {
        const uid = getOperatorUid();
        if (!uid) return;
        try {
            const res = await fetch('/api/admin-radar/remove-learned', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-operator-uid': uid
                },
                body: JSON.stringify({
                    category,
                    key: decodeURIComponent(encKey || ''),
                    subKey: decodeURIComponent(encSub || ''),
                    fromVal: decodeURIComponent(encFrom || ''),
                    toVal: decodeURIComponent(encTo || '')
                })
            });
            if (res.ok) {
                showToastMsg('🗑️ அந்த சுய-கற்றல் விதி நீக்கப்பட்டது!');
                await fetchAdminRadarSummary(true);
                renderAdminRadarModal();
            }
        } catch (_) {}
    };

    let _lastCheckedRadarUid = null;
    function syncRadarOnUidChange() {
        const uid = getOperatorUid();
        if (uid !== _lastCheckedRadarUid) {
            _lastCheckedRadarUid = uid;
            fetchAdminRadarSummary(true);
        }
    }

    window.refreshAdminRadarAccess = function () {
        _lastCheckedRadarUid = getOperatorUid();
        return fetchAdminRadarSummary(true);
    };

    // Defer initial Founder-only Radar check slightly after paint (zero cold-boot slowdown!)
    setTimeout(() => {
        syncRadarOnUidChange();
        // Watch for post-login UID arrival cleanly without 403 polling loops for non-founders
        setInterval(syncRadarOnUidChange, 4000);
        if (!pollTimer) {
            pollTimer = setInterval(() => {
                if (radarEnabled) {
                    fetchAdminRadarSummary(true);
                }
            }, 5 * 60 * 1000);
        }
    }, 1800);
})();
