// =========================================================================
// eSevaDraft Desktop App — Support Services & Telemetry
// =========================================================================
let app = null;
let dialog = null;
try { ({ app, dialog } = require('electron')); } catch (_) {}
let autoUpdater = null;
const path = require('path');
const fs = require('fs');

function getSafeUserDataDir() {
    if (process.env.ESEVA_TEST_USERDATA) return process.env.ESEVA_TEST_USERDATA;
    try {
        if (app && typeof app.getPath === 'function') return app.getPath('userData');
    } catch (_) {}
    return path.join(__dirname, '..', 'data');
}

function getActiveFlightFilePath() {
    return path.join(getSafeUserDataDir(), 'data', 'active_run_flight.json');
}

function isPreSubmitReached(textOrRes) {
    if (!textOrRes) return false;
    if (typeof textOrRes === 'object') {
        if (
            textOrRes.status === 'PRE_SUBMIT_GATE' ||
            textOrRes.preSubmitGate === true ||
            textOrRes.isPreSubmitGate === true ||
            Boolean(textOrRes.applicationNumber) ||
            Boolean(textOrRes.canNumber)
        ) {
            return true;
        }
        const combined = `${textOrRes.step || ''} ${textOrRes.message || ''}`;
        return /PRE_SUBMIT_GATE|Pre-Submit\s*(?:Human\s*)?Gate|மனிதப்\s*பூட்டு|ஆவணங்கள்\s*வெற்றிகரமாகப்\s*பதிவேற்றப்பட்டன|பதிவேற்றத்திற்குத்\s*தயார்|இறுதிச்?\s*சமர்ப்பிப்புக்கு\s*முன்/i.test(combined);
    }
    return /PRE_SUBMIT_GATE|Pre-Submit\s*(?:Human\s*)?Gate|மனிதப்\s*பூட்டு|ஆவணங்கள்\s*வெற்றிகரமாகப்\s*பதிவேற்றப்பட்டன|பதிவேற்றத்திற்குத்\s*தயார்|இறுதிச்?\s*சமர்ப்பிப்புக்கு\s*முன்/i.test(String(textOrRes));
}

function writeActiveRunFlight(data = {}) {
    try {
        const filePath = getActiveFlightFilePath();
        const dir = path.dirname(filePath);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(filePath, JSON.stringify({
            updatedAt: new Date().toISOString(),
            ...data
        }, null, 2), 'utf8');
        return true;
    } catch (_) {
        return false;
    }
}

function clearActiveRunFlight() {
    try {
        const filePath = getActiveFlightFilePath();
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
        return true;
    } catch (_) {
        return false;
    }
}

async function syncLatestAutomationEngine() {
    try {
        const workspaceEngine = 'd:\\downloads\\ai assitant 2\\tnpds_automation.js';
        if (fs.existsSync(workspaceEngine)) {
            console.log('[Desktop] Local workspace detected. Skipping cloud sync to preserve latest code.');
            return;
        }

        const https = require('https');
        const http = require('http');
        const userDataDir = app.getPath('userData');
        const baseUrl = process.env.ESEVA_DEV_URL || 'https://esevadraft.in';
        const filesToSync = ['tnpds_automation.js', 'govt_automation_core.js', 'photo_studio.js', 'tn_district_mapper.js'];

        for (const file of filesToSync) {
            const targetPath = path.join(userDataDir, file);
            const targetUrl = `${baseUrl}/api/desktop/asset/${file}`;
            const urlObj = new URL(targetUrl);
            const client = urlObj.protocol === 'https:' ? https : http;

            await new Promise((resolve) => {
                const req = client.get(targetUrl, (res) => {
                    if (res.statusCode === 200) {
                        const chunks = [];
                        res.on('data', (c) => chunks.push(c));
                        res.on('end', () => {
                            const code = Buffer.concat(chunks).toString('utf8');
                            if (code && code.length > 50) {
                                fs.writeFileSync(targetPath, code, 'utf8');
                            }
                            resolve(true);
                        });
                    } else {
                        resolve(false);
                    }
                });
                req.on('error', () => resolve(false));
                req.setTimeout(5000, () => { req.abort(); resolve(false); });
            });
        }
    } catch (e) {
        // Non-blocking sync
    }
}

function readLocalOperatorSessionFallback() {
    try {
        const sessFile = path.join(getSafeUserDataDir(), 'data', 'active_operator_session.json');
        if (fs.existsSync(sessFile)) {
            return JSON.parse(fs.readFileSync(sessFile, 'utf8')) || {};
        }
    } catch (_) {}
    return {};
}

function readTailLinesSafe(filePath, maxLines = 25) {
    try {
        if (!fs.existsSync(filePath)) return [];
        const raw = fs.readFileSync(filePath, 'utf8');
        const lines = raw.split(/\r?\n/).filter(Boolean);
        return lines.slice(-maxLines);
    } catch (_) {
        return [];
    }
}

function readFlightActionsSafe(maxItems = 10) {
    try {
        const candidates = [
            path.join(getSafeUserDataDir(), 'data', 'telemetry', 'app_flight_recorder.json'),
            path.join(__dirname, '..', 'data', 'telemetry', 'app_flight_recorder.json')
        ];
        for (const p of candidates) {
            if (fs.existsSync(p)) {
                const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
                if (parsed && Array.isArray(parsed.timeline)) {
                    return parsed.timeline.slice(-maxItems);
                }
            }
        }
    } catch (_) {}
    return [];
}

function buildBaseTelemetryPayload(data = {}, includeDiagnostics = true) {
    const sess = readLocalOperatorSessionFallback();
    const base = {
        appVersion: (app && typeof app.getVersion === 'function') ? (app.getVersion() || '1.1.31') : '1.1.31',
        platform: process.platform,
        arch: process.arch,
        timestamp: new Date().toISOString(),
        ...data,
        operatorUid: data.operatorUid || sess.operatorUid || '',
        operatorName: data.operatorName || sess.displayName || 'unknown',
        operatorMobile: data.operatorMobile || sess.mobileNumber || '',
        __fromCloudRelay: true
    };
    if (includeDiagnostics) {
        base.runLogTail = Array.isArray(data.runLogTail) && data.runLogTail.length
            ? data.runLogTail
            : readTailLinesSafe(path.join(getSafeUserDataDir(), 'logs', 'latest_run.log'), 25);
        base.lastUiActions = Array.isArray(data.lastUiActions) && data.lastUiActions.length
            ? data.lastUiActions
            : readFlightActionsSafe(10);
    }
    return base;
}

function sendCloudTelemetryPost(endpointPath, data = {}, includeDiagnostics = true) {
    try {
        const payload = buildBaseTelemetryPayload(data, includeDiagnostics);
        if (typeof global.__esevaTestTelemetrySink === 'function') {
            try { global.__esevaTestTelemetrySink({ ...payload, __endpoint: endpointPath }); } catch (_) {}
            return payload;
        }

        const isTestEnv = Boolean(
            process.env.NODE_ENV === 'test' ||
            process.env.ESEVA_SKIP_CLOUD_SYNC === '1' ||
            process.env.REGRESSION_TEST === 'true' ||
            process.env.ESEVA_TEST_USERDATA ||
            process.argv.some(a => a.includes('regression_suite') || a.includes('test_'))
        );
        if (isTestEnv) return payload;

        const baseUrl = process.env.ESEVA_DEV_URL || 'https://esevadraft.in';
        const targetUrl = `${baseUrl}${endpointPath}`;
        const postData = JSON.stringify(payload);
        const urlObj = new URL(targetUrl);
        const client = urlObj.protocol === 'https:' ? require('https') : require('http');

        const req = client.request({
            hostname: urlObj.hostname,
            port: urlObj.port || (urlObj.protocol === 'https:' ? 443 : 80),
            path: urlObj.pathname,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(postData, 'utf8'),
                'User-Agent': 'eSevaDraft-Desktop-Telemetry/1.0'
            },
            timeout: 6000
        }, (res) => {
            res.resume();
        });

        req.on('error', () => {});
        req.on('timeout', () => { req.destroy(); });
        req.write(postData);
        req.end();
        return payload;
    } catch (_) {
        // Telemetry must never crash desktop app
        return null;
    }
}

function reportOperatorTelemetry(errorData = {}) {
    return sendCloudTelemetryPost('/api/telemetry/error', errorData, true);
}

function reportOperatorCorrection(correctionData = {}) {
    return sendCloudTelemetryPost('/api/telemetry/correction', correctionData, false);
}

async function launchVisibleBrowser() {
    const { chromium } = require('playwright-core');
    const launchArgs = ['--start-maximized', '--disable-blink-features=AutomationControlled', '--no-sandbox'];
    try {
        console.log('[Desktop] Launching Google Chrome...');
        return await chromium.launch({ headless: false, channel: 'chrome', args: launchArgs });
    } catch (e1) {
        console.warn('[Desktop] Chrome launch failed, trying Microsoft Edge:', e1.message);
    }
    try {
        console.log('[Desktop] Launching Microsoft Edge...');
        return await chromium.launch({ headless: false, channel: 'msedge', args: launchArgs });
    } catch (e2) {
        console.warn('[Desktop] Edge launch failed, trying default chromium:', e2.message);
    }
    try {
        return await chromium.launch({ headless: false, args: launchArgs });
    } catch (e3) {
        reportOperatorTelemetry({
            step: 'LAUNCH_VISIBLE_BROWSER',
            errorType: 'BROWSER_LAUNCH_FAIL',
            errorMessage: `Neither Chrome nor Edge launched: ${e3.message}`,
            chromeFound: false
        });
        throw e3;
    }
}

function parseSemver(verStr) {
    const m = String(verStr || '').replace(/^v/i, '').match(/(\d+)\.(\d+)\.(\d+)/);
    if (!m) return 0;
    return parseInt(m[1], 10) * 1000000 + parseInt(m[2], 10) * 1000 + parseInt(m[3], 10);
}

let currentAppUpdateState = { status: 'idle', version: null, percent: 0, downloadUrl: null };
let latestGetMainWindowRef = null;

function broadcastAppUpdateState(getMainWindow, patch = {}) {
    currentAppUpdateState = { ...currentAppUpdateState, ...patch };
    try {
        const resolver = getMainWindow || latestGetMainWindowRef;
        const win = typeof resolver === 'function' ? resolver() : null;
        if (win && !win.isDestroyed() && win.webContents) {
            win.webContents.send('app-update-status', currentAppUpdateState);
        }
    } catch (_) {}
}

function getAppUpdateState() {
    return { ...currentAppUpdateState };
}

/**
 * Spawns a lightweight detached native Windows progress card (WinForms via PowerShell STA)
 * right before silent NSIS update so operators NEVER stare at an empty desktop during the
 * 10-20s install handoff. Automatically detects the new eSevaDraft Desktop window and closes.
 */
function launchWindowsUpdateProgressSplash(targetVersion) {
    if (process.platform !== 'win32') return false;
    try {
        const os = require('os');
        const { spawn } = require('child_process');
        const safeVer = String(targetVersion || '').replace(/[^0-9a-zA-Z._-]/g, '').slice(0, 24);
        const verLabel = safeVer ? `v${safeVer}` : 'புதிய பதிப்பு';
        const oldPid = Number(process.pid) || 0;
        const scriptPath = path.join(os.tmpdir(), 'esevadraft_update_progress.ps1');

        const psScript = [
            'Add-Type -AssemblyName System.Windows.Forms',
            'Add-Type -AssemblyName System.Drawing',
            '[System.Windows.Forms.Application]::EnableVisualStyles()',
            `$oldPid = ${oldPid}`,
            `$verLabel = '${verLabel}'`,
            '$form = New-Object System.Windows.Forms.Form',
            '$form.Text = "eSevaDraft Desktop Updater"',
            '$form.Size = New-Object System.Drawing.Size(440, 178)',
            '$form.StartPosition = "CenterScreen"',
            '$form.FormBorderStyle = "None"',
            '$form.TopMost = $true',
            '$form.BackColor = [System.Drawing.Color]::White',
            '$form.ShowInTaskbar = $true',
            '$form.Add_Paint({ param($s, $e)',
            '    $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(228, 228, 231), 2)',
            '    $e.Graphics.DrawRectangle($pen, 1, 1, $s.Width - 2, $s.Height - 2)',
            '    $accent = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(5, 150, 105))',
            '    $e.Graphics.FillRectangle($accent, 0, 0, $s.Width, 5)',
            '})',
            '$titleLbl = New-Object System.Windows.Forms.Label',
            '$titleLbl.Text = "eSevaDraft Desktop புதுப்பிக்கப்படுகிறது..."',
            '$titleLbl.Font = New-Object System.Drawing.Font("Nirmala UI", 12, [System.Drawing.FontStyle]::Bold)',
            '$titleLbl.ForeColor = [System.Drawing.Color]::FromArgb(17, 24, 39)',
            '$titleLbl.Location = New-Object System.Drawing.Point(22, 22)',
            '$titleLbl.Size = New-Object System.Drawing.Size(396, 28)',
            '$form.Controls.Add($titleLbl)',
            '$subLbl = New-Object System.Windows.Forms.Label',
            '$subLbl.Text = "$verLabel நிறுவப்படுகிறது — ஆப் தானாகவே மீண்டும் திறக்கும்"',
            '$subLbl.Font = New-Object System.Drawing.Font("Nirmala UI", 9.5, [System.Drawing.FontStyle]::Regular)',
            '$subLbl.ForeColor = [System.Drawing.Color]::FromArgb(113, 113, 122)',
            '$subLbl.Location = New-Object System.Drawing.Point(22, 52)',
            '$subLbl.Size = New-Object System.Drawing.Size(396, 22)',
            '$form.Controls.Add($subLbl)',
            '$track = New-Object System.Windows.Forms.Panel',
            '$track.BackColor = [System.Drawing.Color]::FromArgb(244, 244, 245)',
            '$track.Location = New-Object System.Drawing.Point(22, 88)',
            '$track.Size = New-Object System.Drawing.Size(396, 12)',
            '$form.Controls.Add($track)',
            '$fill = New-Object System.Windows.Forms.Panel',
            '$fill.BackColor = [System.Drawing.Color]::FromArgb(5, 150, 105)',
            '$fill.Location = New-Object System.Drawing.Point(0, 0)',
            '$fill.Size = New-Object System.Drawing.Size(32, 12)',
            '$track.Controls.Add($fill)',
            '$stepLbl = New-Object System.Windows.Forms.Label',
            '$stepLbl.Text = "பழைய பதிப்பு மூடப்படுகிறது..."',
            '$stepLbl.Font = New-Object System.Drawing.Font("Nirmala UI", 9.5, [System.Drawing.FontStyle]::Bold)',
            '$stepLbl.ForeColor = [System.Drawing.Color]::FromArgb(63, 63, 70)',
            '$stepLbl.Location = New-Object System.Drawing.Point(22, 112)',
            '$stepLbl.Size = New-Object System.Drawing.Size(315, 24)',
            '$form.Controls.Add($stepLbl)',
            '$pctLbl = New-Object System.Windows.Forms.Label',
            '$pctLbl.Text = "8%"',
            '$pctLbl.TextAlign = "MiddleRight"',
            '$pctLbl.Font = New-Object System.Drawing.Font("Segoe UI", 10, [System.Drawing.FontStyle]::Bold)',
            '$pctLbl.ForeColor = [System.Drawing.Color]::FromArgb(5, 150, 105)',
            '$pctLbl.Location = New-Object System.Drawing.Point(340, 110)',
            '$pctLbl.Size = New-Object System.Drawing.Size(78, 24)',
            '$form.Controls.Add($pctLbl)',
            '$hintLbl = New-Object System.Windows.Forms.Label',
            '$hintLbl.Text = "தயவுசெய்து காத்திருக்கவும் — புதுப்பிப்பு முடிந்ததும் ஆப் தானாகவே திறக்கும்"',
            '$hintLbl.Font = New-Object System.Drawing.Font("Nirmala UI", 8.5, [System.Drawing.FontStyle]::Regular)',
            '$hintLbl.ForeColor = [System.Drawing.Color]::FromArgb(161, 161, 170)',
            '$hintLbl.Location = New-Object System.Drawing.Point(22, 142)',
            '$hintLbl.Size = New-Object System.Drawing.Size(396, 20)',
            '$form.Controls.Add($hintLbl)',
            '$script:start = Get-Date',
            '$script:oldExited = $false',
            '$script:doneAt = $null',
            '$timer = New-Object System.Windows.Forms.Timer',
            '$timer.Interval = 400',
            '$timer.Add_Tick({',
            '    $elapsed = ((Get-Date) - $script:start).TotalSeconds',
            '    if ($script:doneAt -ne $null) {',
            '        if (((Get-Date) - $script:doneAt).TotalSeconds -ge 1.2) { $timer.Stop(); $form.Close() }',
            '        return',
            '    }',
            '    $setupRunning = $null -ne (Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -like "eSevaDraft-Desktop-Setup*" } | Select-Object -First 1)',
            '    if ($elapsed -ge 300 -or ($elapsed -ge 90 -and -not $setupRunning)) { $timer.Stop(); $form.Close(); return }',
            '    if (-not $script:oldExited) {',
            '        $oldP = Get-Process -Id $oldPid -ErrorAction SilentlyContinue',
            '        if ($null -eq $oldP -or $elapsed -ge 4) { $script:oldExited = $true }',
            '    }',
            '    if ($script:oldExited -and $elapsed -ge 4) {',
            '        $newWin = Get-Process -Name "eSevaDraft Desktop" -ErrorAction SilentlyContinue | Where-Object { $_.Id -ne $oldPid -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1',
            '        if ($null -ne $newWin) {',
            '            $fill.Width = 396',
            '            $pctLbl.Text = "100%"',
            '            $stepLbl.Text = "புதுப்பிப்பு முடிந்தது! ஆப் திறக்கப்படுகிறது..."',
            '            $script:doneAt = Get-Date',
            '            return',
            '        }',
            '    }',
            '    $pct = [int][Math]::Min(95, [Math]::Max(8, 8 + ($elapsed * 3.8)))',
            '    if ($elapsed -gt 22) { $pct = [int][Math]::Min(97, 92 + (($elapsed - 22) * 0.08)) }',
            '    $fill.Width = [int](396 * ($pct / 100.0))',
            '    $pctLbl.Text = "$pct%"',
            '    if ($pct -lt 22) { $stepLbl.Text = "பழைய கோப்புகள் நீக்கப்படுகின்றன..." }',
            '    elseif ($pct -lt 62) { $stepLbl.Text = "புதிய பதிப்பு $verLabel நிறுவப்படுகிறது..." }',
            '    elseif ($pct -lt 90) { $stepLbl.Text = "ஆப் கோப்புகள் புதுப்பிக்கப்படுகின்றன..." }',
            '    elseif ($setupRunning) { $stepLbl.Text = "நிறுவல் தொடர்கிறது... தயவுசெய்து காத்திருக்கவும்" }',
            '    else { $stepLbl.Text = "eSevaDraft மீண்டும் தொடங்கப்படுகிறது..." }',
            '})',
            '$timer.Start()',
            '[void]$form.ShowDialog()',
            'Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue'
        ].join('\r\n');

        // UTF-8 with BOM (\uFEFF) ensures Windows PowerShell 5.1 renders Tamil strings cleanly!
        fs.writeFileSync(scriptPath, '\uFEFF' + psScript, 'utf8');
        const child = spawn('powershell.exe', [
            '-NoProfile',
            '-NonInteractive',
            '-ExecutionPolicy', 'Bypass',
            '-WindowStyle', 'Hidden',
            '-STA',
            '-File', scriptPath
        ], {
            detached: true,
            stdio: 'ignore',
            windowsHide: true
        });
        child.unref();
        return true;
    } catch (_) {
        return false;
    }
}

function installDownloadedUpdateNow() {
    try {
        if (currentAppUpdateState.status === 'fallback-available' && currentAppUpdateState.downloadUrl) {
            const { shell } = require('electron');
            shell.openExternal(currentAppUpdateState.downloadUrl);
            return { success: true, mode: 'external-fallback' };
        }
        if (!autoUpdater) {
            try { autoUpdater = require('electron-updater').autoUpdater; } catch (_) {}
        }
        if (autoUpdater && currentAppUpdateState.status === 'ready') {
            global.__esevaUpdating = true;
            try {
                launchWindowsUpdateProgressSplash(currentAppUpdateState.version);
            } catch (_) {}
            try {
                const { stopLocalServer } = require('./local_server');
                if (typeof stopLocalServer === 'function') stopLocalServer();
            } catch (_) {}
            setImmediate(() => {
                // Antigravity-style 1-click silent NSIS upgrade (isSilent=true, isForceRunAfter=true)
                // paired with live native Windows progress card so operators always see real-time progress!
                autoUpdater.quitAndInstall(true, true);
            });
            return { success: true, mode: 'silent-restart' };
        }
        return { success: false, error: 'Update is not ready yet' };
    } catch (e) {
        return { success: false, error: e.message };
    }
}

function checkRemoteVersionFallback(getMainWindow, getPromptShown, setPromptShown) {
    try {
        const https = require('https');
        const currentVer = (typeof app !== 'undefined' && app.getVersion) ? app.getVersion() : '1.1.24';
        const currentNum = parseSemver(currentVer);
        const baseUrl = process.env.ESEVA_DEV_URL || 'https://esevadraft.in';

        const notifyFallbackHeaderPill = (latestTag, dlUrl) => {
            const latestNum = parseSemver(latestTag);
            if (latestNum <= currentNum || getPromptShown()) return false;
            // Never clobber an active background download or ready-to-restart state
            if (currentAppUpdateState.status === 'downloading' || currentAppUpdateState.status === 'ready') return false;
            setPromptShown(true);
            // Non-intrusive header pill ONLY (ZERO blocking modal popups interrupting operator work!)
            broadcastAppUpdateState(getMainWindow, {
                status: 'fallback-available',
                version: latestTag,
                percent: 0,
                downloadUrl: dlUrl
            });
            return true;
        };

        const checkGitHubBackup = () => {
            const gReq = https.get('https://api.github.com/repos/kumaran434/esevadraft/releases/latest', {
                headers: { 'User-Agent': 'eSevaDraft-Desktop-Updater' },
                timeout: 8000
            }, (res) => {
                if (res.statusCode !== 200) { res.resume(); return; }
                let body = '';
                res.on('data', c => { body += c; });
                res.on('end', () => {
                    try {
                        const data = JSON.parse(body);
                        const latestTag = String(data.tag_name || '').replace(/^v/i, '');
                        const exeAsset = Array.isArray(data.assets) ? data.assets.find(a => a.name && a.name.endsWith('.exe')) : null;
                        const dlUrl = (exeAsset && exeAsset.browser_download_url) || `https://github.com/kumaran434/esevadraft/releases/download/v${latestTag}/eSevaDraft-Desktop-Setup-${latestTag}.exe`;
                        notifyFallbackHeaderPill(latestTag, dlUrl);
                    } catch (_) {}
                });
            });
            gReq.on('error', () => {});
            gReq.on('timeout', () => { gReq.destroy(); });
        };

        // Primary: Zero-rate-limit esevadraft.in/api/download/version endpoint; GitHub API only as backup
        const req = https.get(`${baseUrl}/api/download/version`, {
            headers: { 'User-Agent': 'eSevaDraft-Desktop-Updater' },
            timeout: 8000
        }, (res) => {
            if (res.statusCode !== 200) {
                res.resume();
                return checkGitHubBackup();
            }
            let body = '';
            res.on('data', c => { body += c; });
            res.on('end', () => {
                try {
                    const data = JSON.parse(body);
                    const latestTag = String(data.latestVersion || '').replace(/^v/i, '');
                    if (!latestTag) return checkGitHubBackup();
                    const dlUrl = `${baseUrl}/api/download/desktop-app`;
                    notifyFallbackHeaderPill(latestTag, dlUrl);
                } catch (_) {
                    checkGitHubBackup();
                }
            });
        });
        req.on('error', () => checkGitHubBackup());
        req.on('timeout', () => { req.destroy(); checkGitHubBackup(); });
    } catch (_) {}
}

let hotpatchSchedulerStarted = false;
function startCloudHotpatchScheduler() {
    if (hotpatchSchedulerStarted) return;
    hotpatchSchedulerStarted = true;
    const runHotpatchSyncSafe = () => {
        try {
            const { checkAndApplyCloudHotpatch } = require('../src/services/cloud_hotpatch_service');
            checkAndApplyCloudHotpatch().then((res) => {
                if (res && res.applied) {
                    try {
                        const localSrv = require('./local_server');
                        if (typeof localSrv.clearStaticFilePathCache === 'function') {
                            localSrv.clearStaticFilePathCache();
                        }
                    } catch (_) {}
                }
            }).catch(() => {});
        } catch (_) {}
    };
    const _hpInitTimer = setTimeout(runHotpatchSyncSafe, 6000);
    if (typeof _hpInitTimer.unref === 'function') _hpInitTimer.unref();
    const _hpPollTimer = setInterval(runHotpatchSyncSafe, 30 * 60 * 1000);
    if (typeof _hpPollTimer.unref === 'function') _hpPollTimer.unref();
}

async function checkForAppUpdatesNow() {
    try {
        if (currentAppUpdateState.status === 'ready') {
            return installDownloadedUpdateNow();
        }
        if (currentAppUpdateState.status === 'downloading') {
            return { success: true, mode: 'downloading', state: currentAppUpdateState };
        }
        if (process.windowsStore) {
            return { success: true, mode: 'store-managed', state: currentAppUpdateState };
        }
        if (!autoUpdater) {
            try { autoUpdater = require('electron-updater').autoUpdater; } catch (_) {}
        }
        if (autoUpdater && typeof autoUpdater.checkForUpdates === 'function') {
            await autoUpdater.checkForUpdates().catch(() => null);
            return { success: true, mode: 'checked', state: currentAppUpdateState };
        }
        return { success: true, mode: 'unavailable', state: currentAppUpdateState };
    } catch (e) {
        return { success: false, error: e.message, state: currentAppUpdateState };
    }
}

function setupAutoUpdater(getMainWindow) {
    latestGetMainWindowRef = getMainWindow;
    let promptShown = false;
    let updateDownloading = false;
    startCloudHotpatchScheduler();
    const isLocalDev = process.env.USERNAME === 'ADMIN' && fs.existsSync('d:\\downloads\\ai assitant 2');
    if (!app.isPackaged && isLocalDev && process.env.NODE_ENV !== 'production') {
        console.log('[AutoUpdater] Development mode: skipping automatic update check.');
        return;
    }
    if (process.windowsStore) {
        console.log('[AutoUpdater] Microsoft Store runtime detected: Store manages app updates natively.');
        return;
    }
    if (!autoUpdater) {
        try {
            autoUpdater = require('electron-updater').autoUpdater;
        } catch (e) {
            console.warn('[AutoUpdater] init bypassed:', e.message);
        }
    }

    if (autoUpdater) {
        // Antigravity-style silent background download + seamless 1-click restart (or auto-install on quit)
        autoUpdater.autoDownload = true;
        autoUpdater.autoInstallOnAppQuit = true;
        autoUpdater.disableWebInstaller = true;
        // Disable differential .blockmap range downloads that frequently stall mid-way on unstable broadband/4G
        autoUpdater.disableDifferentialDownload = true;

        let lastProgressAt = 0;
        let lastBytesTransferred = 0;
        let lastSentPct = -1;
        let stallTimer = null;
        let activeUpdateVersion = '';

        const clearDownloadWatchdog = () => {
            if (stallTimer) {
                clearInterval(stallTimer);
                stallTimer = null;
            }
            try {
                const mainWindow = getMainWindow ? getMainWindow() : null;
                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.setProgressBar(-1);
                }
            } catch (_) {}
        };

        autoUpdater.on('update-available', (info) => {
            updateDownloading = true;
            activeUpdateVersion = String(info?.version || '').replace(/^v/i, '');
            lastProgressAt = Date.now();
            lastBytesTransferred = 0;
            lastSentPct = 0;
            console.log('[AutoUpdater] New update found on GitHub, silently downloading in background:', activeUpdateVersion);
            broadcastAppUpdateState(getMainWindow, {
                status: 'downloading',
                version: activeUpdateVersion,
                percent: 0,
                downloadUrl: null
            });
            if (stallTimer) clearInterval(stallTimer);
            stallTimer = setInterval(() => {
                if (!updateDownloading) {
                    clearInterval(stallTimer);
                    stallTimer = null;
                    return;
                }
                if (Date.now() - lastProgressAt > 90000) {
                    console.warn('[AutoUpdater] Download stalled for >90s — showing non-blocking header fallback.');
                    updateDownloading = false;
                    clearDownloadWatchdog();
                    if (!promptShown) {
                        checkRemoteVersionFallback(getMainWindow, () => promptShown, (v) => { promptShown = v; });
                    }
                }
            }, 15000);
        });

        autoUpdater.on('download-progress', (progressObj) => {
            const pct = typeof progressObj?.percent === 'number' ? Math.max(0, Math.min(100, progressObj.percent)) : 0;
            const roundedPct = Math.round(pct);
            const transferred = Number(progressObj?.transferred || 0);
            if (transferred > lastBytesTransferred || pct > 0) {
                lastBytesTransferred = transferred;
                lastProgressAt = Date.now();
            }
            try {
                const mainWindow = getMainWindow ? getMainWindow() : null;
                if (mainWindow && !mainWindow.isDestroyed()) {
                    mainWindow.setProgressBar(pct / 100);
                }
            } catch (_) {}
            if (roundedPct !== lastSentPct && (roundedPct === 100 || roundedPct - lastSentPct >= 2)) {
                lastSentPct = roundedPct;
                broadcastAppUpdateState(getMainWindow, {
                    status: 'downloading',
                    version: activeUpdateVersion,
                    percent: roundedPct,
                    downloadUrl: null
                });
            }
        });

        autoUpdater.on('error', (err) => {
            updateDownloading = false;
            clearDownloadWatchdog();
            console.warn('[AutoUpdater] Updater error:', err?.message || err);
            if (!promptShown && currentAppUpdateState.status !== 'ready') {
                checkRemoteVersionFallback(getMainWindow, () => promptShown, (v) => { promptShown = v; });
            }
        });

        autoUpdater.on('update-downloaded', (info) => {
            const ver = String(info?.version || activeUpdateVersion || '').replace(/^v/i, '');
            console.log('[AutoUpdater] New update silently downloaded & ready for 1-click Restart:', ver);
            updateDownloading = false;
            clearDownloadWatchdog();
            promptShown = true;
            // Zero blocking modal popups! Light up the sleek Antigravity-style "Restart to Update" button in the top header.
            broadcastAppUpdateState(getMainWindow, {
                status: 'ready',
                version: ver,
                percent: 100,
                downloadUrl: null
            });
        });

        setTimeout(() => {
            autoUpdater.checkForUpdates().catch((err) => {
                console.warn('[AutoUpdater] Check notice:', err.message);
                if (!updateDownloading && currentAppUpdateState.status !== 'ready') {
                    checkRemoteVersionFallback(getMainWindow, () => promptShown, (v) => { promptShown = v; });
                }
            });
        }, 2500);

        setInterval(() => {
            if (currentAppUpdateState.status === 'ready' || updateDownloading) return;
            autoUpdater.checkForUpdates().catch((err) => {
                console.warn('[AutoUpdater] Periodic check notice:', err.message);
            });
        }, 60 * 60 * 1000);
    }

    // Gentle non-blocking fallback check after 60s ONLY if electron-updater is idle (never interrupts an active download!)
    setTimeout(() => {
        if (!promptShown && !updateDownloading && currentAppUpdateState.status === 'idle') {
            checkRemoteVersionFallback(getMainWindow, () => promptShown, (v) => { promptShown = v; });
        }
    }, 60000);
}

function detectOrphanedMidRunOnStartup(telemetryReporter = reportOperatorTelemetry) {
    try {
        const filePath = getActiveFlightFilePath();
        if (!fs.existsSync(filePath)) return { orphaned: false };
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8') || '{}');
        clearActiveRunFlight();
        if (parsed && parsed.runId && !parsed.reachedPreSubmit) {
            const payload = {
                runId: parsed.runId,
                operatorUid: parsed.operatorUid || '',
                operatorMobile: parsed.operatorMobile || '',
                operatorName: parsed.operatorName || '',
                customerMobile: parsed.customerMobile || '',
                serviceName: parsed.serviceName || '',
                step: parsed.lastProgressMsg || 'ORPHANED_MID_RUN',
                errorType: 'AUTOMATION_ORPHANED_APP_CLOSE',
                errorMessage: 'Desktop app closed or restarted mid-run before reaching Pre-Submit Gate',
                startedAt: parsed.startedAt || '',
                lastProgressAt: parsed.lastProgressAt || ''
            };
            if (typeof telemetryReporter === 'function') telemetryReporter(payload);
            return { orphaned: true, payload };
        }
        return { orphaned: false };
    } catch (_) {
        clearActiveRunFlight();
        return { orphaned: false };
    }
}

module.exports = {
    syncLatestAutomationEngine,
    reportOperatorTelemetry,
    reportOperatorCorrection,
    launchVisibleBrowser,
    setupAutoUpdater,
    startCloudHotpatchScheduler,
    checkForAppUpdatesNow,
    getAppUpdateState,
    installDownloadedUpdateNow,
    getActiveFlightFilePath,
    writeActiveRunFlight,
    clearActiveRunFlight,
    detectOrphanedMidRunOnStartup,
    isPreSubmitReached
};
