// =========================================================================
// eSevaDraft Desktop App — Live Automation Runner & Profile Resolver
// =========================================================================
let app = null;
try { ({ app } = require('electron')); } catch (_) {}
const path = require('path');
const fs = require('fs');
const {
    syncLatestAutomationEngine,
    reportOperatorTelemetry,
    reportOperatorCorrection,
    writeActiveRunFlight,
    clearActiveRunFlight,
    isPreSubmitReached
} = require('./desktop_services');

let wrapChromiumWithEditTracker = null;
for (const trackerCand of [
    '../src/portal/common/operator_edit_tracker',
    process.resourcesPath ? path.join(process.resourcesPath, 'src', 'portal', 'common', 'operator_edit_tracker.js') : ''
].filter(Boolean)) {
    try {
        const mod = require(trackerCand);
        if (mod && typeof mod.wrapChromiumWithEditTracker === 'function') {
            wrapChromiumWithEditTracker = mod.wrapChromiumWithEditTracker;
            break;
        }
    } catch (_) {}
}

let wrapChromiumWithHumanBridge = null;
for (const bridgeCand of [
    '../src/portal/common/browser_human_bridge',
    process.resourcesPath ? path.join(process.resourcesPath, 'src', 'portal', 'common', 'browser_human_bridge.js') : ''
].filter(Boolean)) {
    try {
        const mod = require(bridgeCand);
        if (mod && typeof mod.wrapChromiumWithHumanBridge === 'function') {
            wrapChromiumWithHumanBridge = mod.wrapChromiumWithHumanBridge;
            break;
        }
    } catch (_) {}
}

function extractClean10DigitMobile(val) {
    if (!val) return '';
    const base = String(val).trim().split('_')[0];
    let digits = base.replace(/\D/g, '');
    if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
    return digits.length > 10 ? digits.slice(-10) : digits;
}

function readDiskDraftOnly(customerMobile, draftId = '') {
    const mobClean = extractClean10DigitMobile(customerMobile);
    const idKey = String(draftId || '').trim();
    const keysToTry = Array.from(new Set([idKey, mobClean].filter(Boolean)));
    if (keysToTry.length === 0) return { diskDraft: null, mobClean };
    for (const key of keysToTry) {
        const candidates = [
            app ? path.join(app.getPath('userData'), 'data', 'drafts', `${key}.json`) : '',
            path.join(__dirname, '..', 'data', 'drafts', `${key}.json`),
            path.join(process.cwd(), 'data', 'drafts', `${key}.json`)
        ].filter(Boolean);
        for (const p of candidates) {
            if (fs.existsSync(p)) {
                try {
                    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
                    if (parsed && (parsed.citizenProfile || parsed.gasDetails)) {
                        return { diskDraft: parsed, mobClean };
                    }
                } catch (_) {}
            }
        }
    }
    return { diskDraft: null, mobClean };
}

function resolveDiskDraftAndGas(customerMobile, draftData) {
    const mobClean = extractClean10DigitMobile(customerMobile);
    const draftIdKey = String(draftData?.draftId || draftData?.citizenProfile?.draftId || '').trim();
    const localMobUploads = path.join(app.getPath('userData'), 'data', 'uploads', mobClean);
    let localGasFound = null;

    if (mobClean && fs.existsSync(localMobUploads)) {
        const gasNames = ['gas.jpg', 'gas.jpeg', 'gas.png', 'gas.pdf', 'gasBook.jpg', 'gasBook.jpeg', 'gasBook.png', 'gasBook.pdf', 'residenceProof.jpg', 'residenceProof.jpeg', 'residenceProof.pdf'];
        for (const gn of gasNames) {
            const gp = path.join(localMobUploads, gn);
            if (fs.existsSync(gp) && fs.statSync(gp).size > 100) {
                localGasFound = gp;
                break;
            }
        }
    }

    let diskDraft = null;
    const keysToTry = Array.from(new Set([draftIdKey, mobClean].filter(Boolean)));
    for (const key of keysToTry) {
        const potentialDraftPaths = [
            path.join(app.getPath('userData'), 'data', 'drafts', `${key}.json`),
            path.join(__dirname, '..', 'data', 'drafts', `${key}.json`),
            path.join(process.cwd(), 'data', 'drafts', `${key}.json`)
        ];
        for (const p of potentialDraftPaths) {
            if (fs.existsSync(p)) {
                try {
                    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
                    if (parsed && (parsed.citizenProfile || parsed.gasDetails)) {
                        diskDraft = parsed;
                        break;
                    }
                } catch (_) {}
            }
        }
        if (diskDraft) break;
    }

    const diskProfile = diskDraft?.citizenProfile || diskDraft || {};
    const diskGas = diskProfile.gasDetails || {};
    const effectiveResidence = draftData?.residenceProof ||
                               draftData?.citizenProfile?.residenceProof ||
                               diskProfile.residenceProof ||
                               null;
    const resTypeUp = String(effectiveResidence?.type || '').toUpperCase();
    const isNonGasResProof = Boolean(resTypeUp && resTypeUp !== 'GAS_BOOK');

    // NEVER treat a non-Gas residence proof (Rent Agreement, EB Bill, Property Tax, Water Tax, Aadhaar) as a Gas Book!
    const existingGas = draftData?.gasDetails?.gasBookPath ||
                        draftData?.citizenProfile?.gasDetails?.gasBookPath ||
                        diskGas?.gasBookPath ||
                        draftData?.documents?.gasBook ||
                        diskDraft?.documents?.gasBook ||
                        (!isNonGasResProof ? (
                            draftData?.residenceProof?.docPath ||
                            draftData?.citizenProfile?.residenceProof?.docPath ||
                            diskProfile?.residenceProof?.docPath ||
                            draftData?.documents?.residenceProof ||
                            localGasFound
                        ) : null);

    const isGasExplicitOff = Boolean(
        draftData?.gasDetails?.hasGas === false ||
        draftData?.citizenProfile?.gasDetails?.hasGas === false ||
        (isNonGasResProof && !draftData?.gasDetails?.consumerNumber && !draftData?.citizenProfile?.gasDetails?.consumerNumber && draftData?.gasDetails?.hasGas !== true && draftData?.citizenProfile?.gasDetails?.hasGas !== true)
    );
    const effectiveGasDetails = isGasExplicitOff
        ? { ...(draftData?.citizenProfile?.gasDetails || {}), ...(draftData?.gasDetails || {}), hasGas: false }
        : {
            ...(diskGas || {}),
            ...(draftData?.citizenProfile?.gasDetails || {}),
            ...(draftData?.gasDetails || {})
        };
    if (!isGasExplicitOff) {
        if (diskGas.consumerNumber && !effectiveGasDetails.consumerNumber) effectiveGasDetails.consumerNumber = diskGas.consumerNumber;
        if (diskGas.agencyName && !effectiveGasDetails.agencyName) effectiveGasDetails.agencyName = diskGas.agencyName;
        if (diskGas.cylinders && (!effectiveGasDetails.cylinders || effectiveGasDetails.cylinders === '0')) effectiveGasDetails.cylinders = diskGas.cylinders;
        if (diskGas.oilCompany && !effectiveGasDetails.oilCompany) effectiveGasDetails.oilCompany = diskGas.oilCompany;
        if (diskGas.oilCompanyDisplay && !effectiveGasDetails.oilCompanyDisplay) effectiveGasDetails.oilCompanyDisplay = diskGas.oilCompanyDisplay;
        if (effectiveGasDetails.consumerNumber || (existingGas && !isNonGasResProof)) {
            effectiveGasDetails.hasGas = true;
            if (!effectiveGasDetails.gasBookPath && existingGas) effectiveGasDetails.gasBookPath = existingGas;
            if (!effectiveGasDetails.cylinders || effectiveGasDetails.cylinders === '0') effectiveGasDetails.cylinders = '1';
            if (!effectiveGasDetails.oilCompany) effectiveGasDetails.oilCompany = 'IOC';
            if (!effectiveGasDetails.oilCompanyDisplay) effectiveGasDetails.oilCompanyDisplay = 'Indane Gas (IOCL)';
        }
    }

    const finalEffectiveResidence = effectiveResidence ||
                                    (existingGas ? { type: 'GAS_BOOK', typeTam: 'எரிவாயு நுகர்வோர் அட்டை', docPath: existingGas } : null);

    return { diskDraft, effectiveGasDetails, effectiveResidence: finalEffectiveResidence, existingGas, mobClean };
}

function purgeAutomationRequireCache() {
    try {
        for (const key of Object.keys(require.cache)) {
            if (key.includes('tnpds_automation') ||
                key.includes('govt_automation_core') ||
                key.includes('photo_studio') ||
                key.includes('tnega') ||
                key.includes(path.join('src', 'portal')) ||
                key.includes(path.join('src', 'services'))) {
                delete require.cache[key];
            }
        }
    } catch (_) {}
}

function loadAutomationModule() {
    purgeAutomationRequireCache();

    const workspacePath = path.join('d:', 'downloads', 'ai assitant 2', 'tnpds_automation.js');
    if (fs.existsSync(workspacePath)) {
        try {
            return require(workspacePath);
        } catch (_) {}
    }

    const userEnginePath = path.join(app.getPath('userData'), 'tnpds_automation.js');
    if (!app.isPackaged) {
        const localPath = path.join(__dirname, '..', 'tnpds_automation.js');
        if (fs.existsSync(localPath)) {
            return require(localPath);
        }
    }
    if (fs.existsSync(userEnginePath)) {
        try {
            return require(userEnginePath);
        } catch (_) {
            try { fs.unlinkSync(userEnginePath); } catch (_) {}
        }
    }
    const bundledCandidates = [
        path.join(process.resourcesPath || '', 'tnpds_automation.js'),
        path.join(process.resourcesPath || '', 'app.asar.unpacked', 'tnpds_automation.js'),
        path.join(__dirname, '..', 'tnpds_automation.js'),
        path.join(__dirname, 'tnpds_automation.js')
    ];
    for (const bc of bundledCandidates) {
        if (fs.existsSync(bc)) {
            try {
                const mod = require(bc);
                if (mod) return mod;
            } catch (_) {}
        }
    }
    return null;
}

function loadTnegaAutomationModule() {
    purgeAutomationRequireCache();
    const candidates = [
        path.join('d:', 'downloads', 'ai assitant 2', 'tnega_can_automation.js'),
        path.join(app.getPath('userData'), 'tnega_can_automation.js'),
        path.join(process.resourcesPath || '', 'tnega_can_automation.js'),
        path.join(process.resourcesPath || '', 'app.asar.unpacked', 'tnega_can_automation.js'),
        path.join(__dirname, '..', 'tnega_can_automation.js'),
        path.join(__dirname, 'tnega_can_automation.js')
    ];
    for (const c of candidates) {
        if (fs.existsSync(c)) {
            try {
                const mod = require(c);
                if (mod) return mod;
            } catch (err) {
                console.warn(`[TNeGA Loader] Could not load candidate ${c}:`, err.message);
            }
        }
    }
    return null;
}

function loadServicePluginManifest() {
    const candidates = [
        path.join(__dirname, '..', 'public', 'js', 'modules', 'service_plugins.js'),
        path.join(process.resourcesPath || '', 'public', 'js', 'modules', 'service_plugins.js'),
        path.join(app ? app.getPath('userData') : '', 'public', 'js', 'modules', 'service_plugins.js'),
        path.join('d:', 'downloads', 'ai assitant 2', 'public', 'js', 'modules', 'service_plugins.js')
    ];
    for (const c of candidates) {
        if (c && fs.existsSync(c)) {
            try { return require(c); } catch (_) {}
        }
    }
    return null;
}

function loadCartridgesRegistry() {
    const candidates = [
        path.join(__dirname, '..', 'src', 'cartridges', 'index.js'),
        path.join(process.resourcesPath || '', 'src', 'cartridges', 'index.js'),
        path.join('d:', 'downloads', 'ai assitant 2', 'src', 'cartridges', 'index.js')
    ];
    for (const c of candidates) {
        if (c && fs.existsSync(c)) {
            try { return require(c); } catch (_) {}
        }
    }
    return null;
}

function resolveAutomationTarget(draftData = {}) {
    const pluginManifest = loadServicePluginManifest();
    const resolvedPlugin = pluginManifest?.resolveServicePlugin ? pluginManifest.resolveServicePlugin(draftData) : null;
    const cartridgesReg = loadCartridgesRegistry();
    const matchedCartridge = cartridgesReg?.getCartridgeById && resolvedPlugin?.id
        ? cartridgesReg.getCartridgeById(resolvedPlugin.id)
        : (cartridgesReg?.resolveCartridge ? cartridgesReg.resolveCartridge(draftData) : null);

    if (resolvedPlugin) {
        return {
            pluginId: resolvedPlugin.id,
            cartridgeId: matchedCartridge?.id || resolvedPlugin.id,
            folder: matchedCartridge?.folder || null,
            portal: resolvedPlugin.portal,
            subService: resolvedPlugin.subService,
            runnerName: matchedCartridge?.automation?.runnerName || resolvedPlugin.runner
        };
    }
    if (matchedCartridge) {
        return {
            pluginId: matchedCartridge.id,
            cartridgeId: matchedCartridge.id,
            folder: matchedCartridge.folder || null,
            portal: matchedCartridge.portal,
            subService: matchedCartridge.subService,
            runnerName: matchedCartridge.automation?.runnerName || 'startTnpdsRationCardFlow'
        };
    }
    return {
        pluginId: 'TNPDS_NEW_CARD',
        cartridgeId: 'TNPDS_NEW_CARD',
        folder: 'tnpds_new_card',
        portal: 'TNPDS',
        subService: 'NEW_CARD',
        runnerName: 'startTnpdsRationCardFlow'
    };
}

function resolveStorageService() {
    const candidates = [
        path.join(process.resourcesPath || '', 'src', 'services', 'storage_service.js'),
        path.join(process.resourcesPath || '', 'src', 'services', 'storage_service'),
        path.join(__dirname, '..', 'src', 'services', 'storage_service.js'),
        path.join('d:', 'downloads', 'ai assitant 2', 'src', 'services', 'storage_service.js')
    ];
    for (const c of candidates) {
        if (fs.existsSync(c)) {
            try { return require(c); } catch (_) {}
        }
    }
    try { return require('../src/services/storage_service'); } catch (_) { return null; }
}

let activeAutomationAborted = false;
let lastMainWindowRef = null;
let lastActiveTnpdsModule = null;
let lastActiveTnegaModule = null;
let activeRunContext = null;

function finalizeMidRunTelemetryIfNeeded(ctx, { errorType, errorMessage, step, allowEvenIfAborted = true } = {}) {
    if (!ctx) return null;
    try {
        if (ctx.stuckWatchdogTimer) {
            clearInterval(ctx.stuckWatchdogTimer);
            ctx.stuckWatchdogTimer = null;
        }
    } catch (_) {}
    clearActiveRunFlight();
    if (activeRunContext && activeRunContext.runId === ctx.runId) {
        activeRunContext = null;
    }
    const isRealFailure = errorType === 'AUTOMATION_FAILED' || errorType === 'AUTOMATION_CRASH';
    if (ctx.reachedPreSubmit && !isRealFailure) {
        return { promptFaultReason: false, runId: ctx.runId, serviceName: ctx.serviceName, lastStep: ctx.lastProgressMsg };
    }
    if (!ctx.midRunTelemetrySent && (allowEvenIfAborted || !activeAutomationAborted)) {
        ctx.midRunTelemetrySent = true;
        reportOperatorTelemetry({
            runId: ctx.runId,
            operatorUid: ctx.operatorUid || '',
            operatorMobile: ctx.operatorMobile || '',
            operatorName: ctx.operatorName || '',
            customerMobile: ctx.customerMobile || '',
            serviceName: ctx.serviceName || '',
            step: step || ctx.lastProgressMsg || 'MID_RUN_DROP',
            errorType: errorType || 'AUTOMATION_ABANDONED_MID_RUN',
            errorMessage: errorMessage || 'Automation stopped before reaching Pre-Submit Gate',
            startedAt: ctx.startedAt,
            lastProgressAt: ctx.lastProgressAt,
            operatorCorrections: Array.isArray(ctx.operatorCorrections) ? ctx.operatorCorrections.slice(-25) : []
        });
    }
    return {
        promptFaultReason: true,
        runId: ctx.runId,
        serviceName: ctx.serviceName,
        lastStep: ctx.lastProgressMsg
    };
}

function reportMidRunStopIfNeeded({ silent = false, reason = 'Operator stopped automation mid-run before Pre-Submit Gate' } = {}) {
    const ctx = activeRunContext;
    if (!ctx) return null;
    if (silent) {
        try {
            if (ctx.stuckWatchdogTimer) clearInterval(ctx.stuckWatchdogTimer);
        } catch (_) {}
        clearActiveRunFlight();
        activeRunContext = null;
        return null;
    }
    return finalizeMidRunTelemetryIfNeeded(ctx, {
        errorType: 'AUTOMATION_ABANDONED_MID_RUN',
        errorMessage: reason
    });
}

async function executeLiveDesktopAutomation(draftData, mainWindow, getActiveModule, setActiveModule) {
    activeAutomationAborted = false;
    lastMainWindowRef = mainWindow;
    const runTimestamp = Date.now();
    const customerMobile = extractClean10DigitMobile(draftData?.mobileNumber || draftData?.citizenProfile?.mobileNumber) || 'run';
    const logFileName = `live_desktop_${customerMobile}_${runTimestamp}.log`;
    const appDataLogsDir = path.join(app.getPath('userData'), 'logs');
    const wsLogsDir = path.join('d:', 'downloads', 'ai assitant 2', 'public', 'logs');
    try { if (!fs.existsSync(appDataLogsDir)) fs.mkdirSync(appDataLogsDir, { recursive: true }); } catch (_) {}
    try { if (!fs.existsSync(wsLogsDir)) fs.mkdirSync(wsLogsDir, { recursive: true }); } catch (_) {}
    const appDataLogPath = path.join(appDataLogsDir, logFileName);
    const wsLogPath = path.join(wsLogsDir, logFileName);
    const appDataLatestLog = path.join(appDataLogsDir, 'latest_run.log');
    const wsLatestLog = path.join(wsLogsDir, 'latest_run.log');

    const writeLogEntry = (line) => {
        const formatted = `[${new Date().toISOString()}] ${line}\n`;
        for (const t of [appDataLogPath, wsLogPath, appDataLatestLog, wsLatestLog]) {
            try { fs.appendFileSync(t, formatted, 'utf8'); } catch (_) {}
        }
    };

    const pluginManifest = loadServicePluginManifest();
    const resolvedPlugin = pluginManifest?.resolveServicePlugin ? pluginManifest.resolveServicePlugin(draftData) : null;
    const resolvedPid = resolvedPlugin?.id || '';

    const explicitSub = draftData?.subService || draftData?.citizenProfile?.subService;
    const explicitSubUpper = String(explicitSub || '').toUpperCase();
    const targetServiceHint = String(draftData?.targetService || draftData?.citizenProfile?.targetService || '').toUpperCase();
    const serviceHint = String(draftData?.service || draftData?.citizenProfile?.service || '').toUpperCase();
    const serviceIdHint = String(draftData?.serviceId || draftData?.citizenProfile?.serviceId || '').toUpperCase();
    const intakeStateHint = String(draftData?.intakeState || draftData?.citizenProfile?.intakeState || '').toUpperCase();

    const isExplicitTnpdsRationSub = (resolvedPlugin?.portal === 'TNPDS') || [
        'NEW_CARD', 'NEW_RATION_CARD', 'NEW_CARD_REGISTER', 'NEW_SMART_CARD', 'RATION',
        'ADD_MEMBER', 'REMOVE_MEMBER', 'CHANGE_ADDRESS', 'ADDRESS_CHANGE',
        'UPDATE_MOBILE', 'CHANGE_MOBILE', 'CHANGE_OF_MOBILE_NUMBER',
        'CHANGE_HEAD', 'FAMILY_HEAD_MEMBER_CHANGE'
    ].includes(explicitSubUpper) ||
        intakeStateHint === 'RESIDENCE_PROOF_TYPE' ||
        intakeStateHint === 'RESIDENCE_PROOF_DOC';

    const hasCan = Boolean(
        (draftData?.canNumber && /^\d{11,15}$/.test(String(draftData.canNumber).trim())) ||
        (draftData?.citizenProfile?.canNumber && /^\d{11,15}$/.test(String(draftData.citizenProfile.canNumber).trim()))
    );

    // 1. High-Priority Certificate Service Detection (Golden Rule 6 & 11)
    // Explicitly locked OFF whenever a TNPDS Ration Card service is active so stale caste/income/residenceProof never hijack Ration Card!
    const isWidow = !isExplicitTnpdsRationSub && Boolean(
        explicitSub === 'WIDOW' ||
        explicitSub === 'WIDOW_CERTIFICATE' ||
        explicitSub === 'TNEGA_WIDOW' ||
        explicitSub === 'TNEGA_WIDOW_CERTIFICATE' ||
        targetServiceHint === 'WIDOW' ||
        targetServiceHint.includes('WIDOW') ||
        serviceIdHint === 'WIDOW_CERTIFICATE' ||
        serviceIdHint === 'TNEGA_WIDOW' ||
        serviceIdHint === 'REV-109' ||
        serviceHint.includes('விதவை') ||
        serviceHint.includes('WIDOW') ||
        intakeStateHint.includes('WIDOW')
    );

    const isLegalHeir = !isExplicitTnpdsRationSub && !isWidow && Boolean(
        explicitSub === 'LEGAL_HEIR' ||
        explicitSub === 'LEGAL_HEIR_CERTIFICATE' ||
        explicitSub === 'TNEGA_LEGAL_HEIR' ||
        targetServiceHint === 'LEGAL_HEIR' ||
        targetServiceHint.includes('LEGAL_HEIR') ||
        serviceIdHint === 'LEGAL_HEIR_CERTIFICATE' ||
        serviceIdHint === 'REV-114' ||
        serviceHint.includes('வாரிசு') ||
        serviceHint.includes('LEGAL HEIR') ||
        intakeStateHint.includes('LEGAL_HEIR')
    );

    const isObc = !isExplicitTnpdsRationSub && !isWidow && !isLegalHeir && Boolean(
        explicitSub === 'OBC' ||
        explicitSub === 'OBC_CERTIFICATE' ||
        explicitSub === 'TNEGA_OBC' ||
        explicitSub === 'TNEGA_OBC_CERTIFICATE' ||
        targetServiceHint === 'OBC' ||
        targetServiceHint.includes('OBC') ||
        serviceIdHint === 'OBC_CERTIFICATE' ||
        serviceIdHint === 'TNEGA_OBC' ||
        serviceIdHint === 'REV-115' ||
        serviceHint.includes('OBC') ||
        serviceHint.includes('இதர பிற்படுத்தப்பட்டோர்') ||
        intakeStateHint.includes('OBC')
    );

    const isCommunity = !isExplicitTnpdsRationSub && !isWidow && !isLegalHeir && !isObc && Boolean(
        explicitSub === 'COMMUNITY' ||
        explicitSub === 'COMMUNITY_CERTIFICATE' ||
        targetServiceHint === 'COMMUNITY' ||
        targetServiceHint.includes('COMMUNITY') ||
        serviceIdHint === 'COMMUNITY_CERTIFICATE' ||
        serviceIdHint === 'TNEGA_COMMUNITY' ||
        serviceHint.includes('சாதி') ||
        serviceHint.includes('COMMUNITY') ||
        intakeStateHint.includes('COMMUNITY') ||
        (!explicitSubUpper && Boolean(draftData?.citizenProfile?.caste || draftData?.caste))
    );

    const isTnegaResidenceIntake = Boolean(
        (intakeStateHint.startsWith('RESIDENCE_') && intakeStateHint !== 'RESIDENCE_PROOF_TYPE' && intakeStateHint !== 'RESIDENCE_PROOF_DOC') ||
        intakeStateHint === 'READY_TO_APPLY_RESIDENCE' ||
        intakeStateHint.includes('NATIVITY')
    );
    const isResidence = !isExplicitTnpdsRationSub && !isWidow && !isLegalHeir && !isObc && !isCommunity && Boolean(
        explicitSub === 'RESIDENCE' ||
        explicitSub === 'RESIDENCE_CERTIFICATE' ||
        explicitSub === 'NATIVITY' ||
        explicitSub === 'NATIVITY_CERTIFICATE' ||
        targetServiceHint === 'RESIDENCE' ||
        targetServiceHint.includes('RESIDENCE') ||
        serviceIdHint === 'RESIDENCE_CERTIFICATE' ||
        serviceIdHint === 'NATIVITY_CERTIFICATE' ||
        serviceIdHint === 'TNEGA_RESIDENCE' ||
        serviceHint.includes('இருப்பிடம்') ||
        serviceHint.includes('RESIDENCE') ||
        isTnegaResidenceIntake
    );

    const isIncome = !isExplicitTnpdsRationSub && !isWidow && !isLegalHeir && !isObc && !isCommunity && !isResidence && Boolean(
        explicitSub === 'INCOME' ||
        explicitSub === 'INCOME_CERTIFICATE' ||
        targetServiceHint === 'INCOME' ||
        targetServiceHint.includes('INCOME') ||
        serviceIdHint === 'INCOME_CERTIFICATE' ||
        serviceIdHint === 'TNEGA_INCOME' ||
        serviceHint.includes('வருமானம்') ||
        serviceHint.includes('INCOME') ||
        intakeStateHint.includes('INCOME') ||
        (!explicitSubUpper && Boolean(draftData?.citizenProfile?.annualIncome || draftData?.annualIncome))
    );

    const isFirstGraduate = !isExplicitTnpdsRationSub && !isWidow && !isLegalHeir && !isObc && !isCommunity && !isResidence && !isIncome && Boolean(
        explicitSub === 'FIRST_GRADUATE' ||
        explicitSub === 'FIRST_GRADUATE_CERTIFICATE' ||
        targetServiceHint === 'FIRST_GRADUATE' ||
        targetServiceHint.includes('FIRST_GRADUATE') ||
        serviceIdHint === 'FIRST_GRADUATE_CERTIFICATE' ||
        serviceIdHint === 'TNEGA_FIRST_GRADUATE' ||
        serviceHint.includes('முதல் பட்டதாரி') ||
        serviceHint.includes('FIRST_GRADUATE') ||
        intakeStateHint.includes('FIRST_GRADUATE') ||
        (!explicitSubUpper && Boolean(draftData?.citizenProfile?.currentCourse || draftData?.currentCourse))
    );

    // 2. CAN Operations Detection (ONLY if no target certificate goal is active, and NOT already having a CAN)
    const isCanRegister = !isWidow && !isLegalHeir && !isObc && !isCommunity && !isResidence && !isIncome && !isFirstGraduate && !hasCan && Boolean(
        explicitSub === 'CAN_REGISTER' ||
        draftData?.subService === 'CAN_REGISTER' ||
        serviceIdHint === 'TNEGA_CAN_REGISTER' ||
        intakeStateHint.startsWith('READY_TO_APPLY_CAN') ||
        intakeStateHint.startsWith('CAN_REGISTER_INTAKE')
    );

    const isCanSearch = !isWidow && !isLegalHeir && !isObc && !isCommunity && !isResidence && !isIncome && !isFirstGraduate && !isCanRegister && Boolean(
        explicitSub === 'CAN_SEARCH' ||
        draftData?.subService === 'CAN_SEARCH' ||
        serviceIdHint === 'TNEGA_CAN_SEARCH' ||
        intakeStateHint.startsWith('CAN_SEARCH_INTAKE')
    );

    const isExplicitNewCard = !isWidow && !isLegalHeir && !isObc && !isCommunity && !isResidence && !isIncome && !isFirstGraduate && !isCanRegister && !isCanSearch && (
                          explicitSub === 'NEW_CARD' ||
                          explicitSub === 'NEW_RATION_CARD' ||
                          explicitSub === 'new_smart_card' ||
                          explicitSub === 'புதிய ரேஷன் கார்டு' ||
                          explicitSub === 'ration' ||
                          explicitSub === 'NEW_CARD_REGISTER' ||
                          explicitSub === 'NEW_SMART_CARD'
                        );

    const isChangeAddress = !isExplicitNewCard && !isCanRegister && !isCanSearch && !isWidow && !isLegalHeir && !isObc && !isIncome && !isResidence && !isCommunity && !isFirstGraduate && (
                            explicitSub === 'CHANGE_ADDRESS' ||
                            (!explicitSub && (
                                (draftData?.intakeState && draftData.intakeState.startsWith('RATION_CHANGE_ADDRESS')) ||
                                Boolean(draftData?.subServiceData?.doorNo) ||
                                Boolean(draftData?.citizenProfile?.subServiceData?.doorNo)
                            )));
    const isRemoveMember = !isExplicitNewCard && !isCanRegister && !isCanSearch && !isWidow && !isLegalHeir && !isObc && !isIncome && !isResidence && !isCommunity && !isFirstGraduate && !isChangeAddress && explicitSub !== 'CHANGE_HEAD' && (
                                explicitSub === 'REMOVE_MEMBER' ||
                                (draftData?.intakeState && draftData.intakeState.startsWith('RATION_REMOVE_MEMBER')) ||
                                (!explicitSub && (
                                    (Boolean(draftData?.subServiceData?.memberName) && Boolean(draftData?.subServiceData?.reason)) ||
                                    (Boolean(draftData?.citizenProfile?.subServiceData?.memberName) && Boolean(draftData?.citizenProfile?.subServiceData?.reason))
                                ))
                            );
    const isAddMember = !isExplicitNewCard && !isCanRegister && !isCanSearch && !isWidow && !isLegalHeir && !isObc && !isIncome && !isResidence && !isCommunity && !isFirstGraduate && !isChangeAddress && !isRemoveMember && (
                            explicitSub === 'ADD_MEMBER' ||
                            (draftData?.intakeState && draftData.intakeState.startsWith('RATION_ADD_MEMBER')) ||
                            (!explicitSub && (
                                Boolean(draftData?.subServiceData?.memberName) ||
                                Boolean(draftData?.citizenProfile?.subServiceData?.memberName)
                            ))
                        );
    const isChangeMobile = !isExplicitNewCard && !isCanRegister && !isCanSearch && !isWidow && !isLegalHeir && !isObc && !isIncome && !isResidence && !isCommunity && !isFirstGraduate && !isChangeAddress && !isRemoveMember && !isAddMember && (
                            explicitSub === 'UPDATE_MOBILE' ||
                            explicitSub === 'CHANGE_MOBILE' ||
                            explicitSub === 'CHANGE_OF_MOBILE_NUMBER' ||
                            (draftData?.intakeState && draftData.intakeState.startsWith('RATION_CHANGE_MOBILE')) ||
                            (!explicitSub && (
                                Boolean(draftData?.subServiceData?.newMobile) ||
                                Boolean(draftData?.citizenProfile?.subServiceData?.newMobile)
                            ))
                        );
    const isChangeHead = !isExplicitNewCard && !isCanRegister && !isCanSearch && !isWidow && !isLegalHeir && !isObc && !isIncome && !isResidence && !isCommunity && !isFirstGraduate && !isChangeAddress && !isRemoveMember && !isAddMember && !isChangeMobile && (
                            explicitSub === 'CHANGE_HEAD' ||
                            explicitSub === 'FAMILY_HEAD_MEMBER_CHANGE' ||
                            (draftData?.intakeState && draftData.intakeState.startsWith('RATION_CHANGE_HEAD')) ||
                            (!explicitSub && (
                                Boolean(draftData?.subServiceData?.newHeadName) ||
                                Boolean(draftData?.citizenProfile?.subServiceData?.newHeadName)
                            ))
                        );

    const isNewCard = !isCanRegister && !isCanSearch && !isWidow && !isLegalHeir && !isObc && !isIncome && !isResidence && !isCommunity && !isFirstGraduate &&
                      !isChangeAddress && !isRemoveMember && !isAddMember && !isChangeMobile && !isChangeHead;

    const serviceName = isNewCard ? 'NEW_RATION_CARD (புதிய குடும்ப அட்டை)' :
                       (isWidow ? 'WIDOW_CERTIFICATE (விதவைச் சான்றிதழ் - REV-109)' :
                       (isLegalHeir ? 'LEGAL_HEIR_CERTIFICATE (வாரிசு சான்றிதழ் - REV-114)' :
                       (isObc ? 'OBC_CERTIFICATE (OBC சான்றிதழ் - REV-115)' :
                       (isCommunity ? 'COMMUNITY_CERTIFICATE (சாதிச் சான்றிதழ் - REV-101)' :
                       (isResidence ? 'RESIDENCE_CERTIFICATE (இருப்பிடச் சான்றிதழ் - REV-102)' :
                       (isIncome ? 'INCOME_CERTIFICATE (வருமானச் சான்றிதழ் - REV-103)' :
                       (isFirstGraduate ? 'FIRST_GRADUATE_CERTIFICATE (முதல் பட்டதாரி சான்றிதழ் - REV-104)' :
                       (isChangeAddress ? 'CHANGE_ADDRESS (முகவரி மாற்றம்)' : 
                       (isRemoveMember ? 'REMOVE_MEMBER (குடும்ப உறுப்பினர் நீக்கம்)' : 
                       (isAddMember ? 'ADD_MEMBER (உறுப்பினர் சேர்க்கை)' : 
                       (isChangeMobile ? 'UPDATE_MOBILE (கைபேசி எண் மாற்றம்)' : 
                       (isChangeHead ? 'CHANGE_HEAD (குடும்பத் தலைவர் மாற்றம்)' : 
                       (isCanRegister ? 'TNEGA_CAN_REGISTER (புதிய CAN பதிவு)' :
                       (isCanSearch ? 'TNEGA_CAN_SEARCH (CAN எண் தேடல்)' :
                       'NEW_RATION_CARD (புதிய குடும்ப அட்டை)'))))))))))))));

    const startHeader = [
        '================================================================================',
        `eSeva LIVE DESKTOP RUN STARTED: Mobile=${customerMobile} Mode=${draftData?.isDryRun ? 'DRY_RUN' : 'LIVE'} Operator=${draftData?.operatorName || 'admin'}`,
        `SERVICE     : ${serviceName}`,
        `STARTED AT  : ${new Date().toISOString()}`,
        '================================================================================\n'
    ].join('\n');
    for (const t of [appDataLatestLog, wsLatestLog, appDataLogPath, wsLogPath]) {
        try { fs.writeFileSync(t, startHeader, 'utf8'); } catch (_) {}
    }

    const runId = `run_${runTimestamp}_${Math.random().toString(36).slice(2, 7)}`;
    const runStartedAtIso = new Date(runTimestamp).toISOString();
    const runCtx = {
        runId,
        operatorUid: draftData?.operatorUid || draftData?.citizenProfile?.operatorUid || '',
        operatorMobile: draftData?.operatorMobile || '',
        operatorName: draftData?.operatorName || 'admin',
        customerMobile,
        serviceName,
        startedAt: runStartedAtIso,
        lastProgressAt: runStartedAtIso,
        lastProgressMs: Date.now(),
        lastProgressMsg: `${serviceName} தொடங்கப்படுகிறது...`,
        lastDiskWriteMs: 0,
        reachedPreSubmit: false,
        midRunTelemetrySent: false,
        stuckWarningSent: false,
        stuckWatchdogTimer: null,
        operatorCorrections: []
    };
    activeRunContext = runCtx;
    try {
        const storageService = resolveStorageService();
        const sess = storageService && customerMobile ? storageService.getOrCreateSession(customerMobile) : null;
        if (sess) {
            sess.isAutomating = true;
            sess.isAutomationRunning = true;
            sess.automationStep = 0;
            sess.automationTotal = 51;
            sess.automationCurrentStepMsg = `${serviceName} தொடங்கப்படுகிறது...`;
            sess.isWaitingForOtp = false;
            sess.otpType = '';
        }
    } catch (_) {}
    writeActiveRunFlight({
        runId: runCtx.runId,
        operatorUid: runCtx.operatorUid,
        operatorMobile: runCtx.operatorMobile,
        operatorName: runCtx.operatorName,
        customerMobile: runCtx.customerMobile,
        serviceName: runCtx.serviceName,
        startedAt: runCtx.startedAt,
        lastProgressAt: runCtx.lastProgressAt,
        lastProgressMsg: runCtx.lastProgressMsg,
        reachedPreSubmit: false
    });

    global.__esevaHudFaultHandler = async (faultPayload = {}) => {
        const reason = faultPayload.reason || faultPayload.note || 'ஆபரேட்டர் பிழை அறிவிப்பு (Chrome HUD)';
        writeLogEntry(`🚨 [ஆபரேட்டர் HUD புகார்] ${reason} (Step: ${faultPayload.hudStepTitle || runCtx.lastProgressMsg})`);
        reportOperatorTelemetry({
            runId: runCtx.runId,
            operatorUid: runCtx.operatorUid,
            operatorMobile: runCtx.operatorMobile,
            operatorName: runCtx.operatorName,
            customerMobile: runCtx.customerMobile,
            serviceName: runCtx.serviceName,
            step: faultPayload.hudStepTitle || runCtx.lastProgressMsg,
            portalUrl: faultPayload.portalUrl || faultPayload.url || '',
            errorType: 'OPERATOR_HUD_FAULT_REPORT',
            errorMessage: reason,
            lastProgressMsg: runCtx.lastProgressMsg
        });
    };

    function isExpectedHumanWaitStep(msg = '') {
        const s = String(msg || '');
        return /OTP|கடவுச்சொல்|கைபேசிக்கு அனுப்பப்பட்டுள்ளது|கேப்ட்சா|Captcha|Human Verification|I am human|பாதுகாப்பு சோதனை|Pre-Submit|இறுதிச் சமர்ப்பிப்பு|Co-Pilot உதவி|Co-Pilot காத்திருப்பு|பதிவு செய்.*அழுத்தவும்/i.test(s);
    }

    runCtx.copilotPromptShownForStep = '';
    runCtx.stuckWatchdogTimer = setInterval(() => {
        try {
            if (activeAutomationAborted || runCtx.reachedPreSubmit) return;
            const idleMs = Date.now() - runCtx.lastProgressMs;

            // Universal Co-Pilot Live Stall Banner (ALL 14 Services):
            // If ANY step stalls for >= 25s (excluding expected OTP / Human Verification waits),
            // immediately guide the operator in BOTH Chrome & Desktop App: "நீங்கள் இதை மட்டும் சரிசெய்யுங்கள் — அடுத்து நான் தொடர்வேன்!"
            if (idleMs >= 25000 && !isExpectedHumanWaitStep(runCtx.lastProgressMsg) && runCtx.copilotPromptShownForStep !== runCtx.lastProgressMsg) {
                runCtx.copilotPromptShownForStep = runCtx.lastProgressMsg || 'ACTIVE_STEP';
                const cleanStepLabel = String(runCtx.lastProgressMsg || 'தற்போதைய படி').replace(/\*\*/g, '').slice(0, 120);
                const copilotGuidance = `🤝 **[Co-Pilot உதவி — ஆட்டோமேஷன் பாதியில் நிற்கிறது]** "${cleanStepLabel}" படியில் ஆட்டோமேஷன் சிக்கியுள்ளது.\n👉 **நீங்கள் Chrome-இல் இந்த ஒரு படியை மட்டும் சரிசெய்து / தேர்ந்தெடுத்து விடுங்கள் — உடனே அடுத்த படியிலிருந்து நான் தானாகத் தொடர்வேன்!**`;
                writeLogEntry(`🤝 [Universal Co-Pilot 25s Stall Guidance] ${cleanStepLabel}`);
                if (mainWindow && !mainWindow.isDestroyed()) {
                    try { mainWindow.webContents.send('automation-step-update', copilotGuidance); } catch (_) {}
                }
                try {
                    const { getLastActivePortalPage } = require('../src/portal/common/browser_human_bridge');
                    const { showUniversalCopilotBanner } = require('../src/portal/common/strict_step_gate');
                    const livePage = getLastActivePortalPage();
                    if (livePage) {
                        showUniversalCopilotBanner(livePage, {
                            stepLabel: cleanStepLabel,
                            reason: 'இந்தப் படியில் ஆட்டோமேஷன் தாமதமாகிறது / சிக்கியுள்ளது',
                            operatorHint: 'நீங்கள் இந்த ஒரு படியை மட்டும் சரிசெய்து / தேர்ந்தெடுத்து விடுங்கள் — உடனே அடுத்த படியிலிருந்து நான் தானாகத் தொடர்வேன்!',
                            showContinueButton: false,
                            mode: 'pause'
                        }).catch(() => {});
                    }
                } catch (_) {}
            }

            if (!runCtx.stuckWarningSent && idleMs >= 120000 && !isExpectedHumanWaitStep(runCtx.lastProgressMsg)) {
                runCtx.stuckWarningSent = true;
                writeLogEntry(`⏰ [120s Stuck Watchdog] ${runCtx.lastProgressMsg}`);
                reportOperatorTelemetry({
                    runId: runCtx.runId,
                    operatorUid: runCtx.operatorUid,
                    operatorMobile: runCtx.operatorMobile,
                    operatorName: runCtx.operatorName,
                    customerMobile: runCtx.customerMobile,
                    serviceName: runCtx.serviceName,
                    step: runCtx.lastProgressMsg,
                    errorType: 'AUTOMATION_STUCK_WARNING',
                    errorMessage: 'No automation progress for 120s before Pre-Submit Gate',
                    startedAt: runCtx.startedAt,
                    lastProgressAt: runCtx.lastProgressAt
                });
            }
        } catch (_) {}
    }, 5000);
    if (typeof runCtx.stuckWatchdogTimer.unref === 'function') runCtx.stuckWatchdogTimer.unref();

    const clearRunningSessionState = () => {
        try {
            const storageService = resolveStorageService();
            if (storageService) {
                const allSessions = storageService.getAllSessions ? storageService.getAllSessions() : [];
                for (const s of allSessions) {
                    if (s) {
                        s.isAutomationRunning = false;
                        s.isAutomating = false;
                        s.automationStep = 0;
                        s.automationCurrentStepMsg = '';
                    }
                }
                if (customerMobile && storageService.getOrCreateSession) {
                    const cSess = storageService.getOrCreateSession(customerMobile);
                    if (cSess) {
                        cSess.isAutomationRunning = false;
                        cSess.isAutomating = false;
                        cSess.automationStep = 0;
                        cSess.automationCurrentStepMsg = '';
                    }
                }
            }
        } catch (_) {}
    };

    const onProgress = (msg) => {
        if (!activeAutomationAborted && mainWindow && !mainWindow.isDestroyed() &&
            !/பிரவுசர் மூடப்பட்டதால் ஆட்டோமேஷன்|Target page, context or browser has been closed|Target closed|Browser has been closed/i.test(String(msg || ''))) {
            // Emit live IPC event FIRST (0ms UI latency before synchronous disk log writes)
            try { mainWindow.webContents.send('automation-step-update', msg); } catch (_) {}
        }
        writeLogEntry(msg);
        if (activeAutomationAborted) return;

        const cleanMsg = String(msg || '').slice(0, 300);
        const nowMs = Date.now();
        // If Co-Pilot stall banner was showing and automation just advanced to a new step, clear it immediately!
        if (runCtx.copilotPromptShownForStep && cleanMsg && cleanMsg !== runCtx.copilotPromptShownForStep && !cleanMsg.includes('[Co-Pilot உதவி')) {
            runCtx.copilotPromptShownForStep = '';
            try {
                const { getLastActivePortalPage } = require('../src/portal/common/browser_human_bridge');
                const { clearUniversalCopilotBanner } = require('../src/portal/common/strict_step_gate');
                const livePage = getLastActivePortalPage();
                if (livePage) clearUniversalCopilotBanner(livePage).catch(() => {});
            } catch (_) {}
        }
        runCtx.lastProgressMsg = cleanMsg || runCtx.lastProgressMsg;
        runCtx.lastProgressAt = new Date(nowMs).toISOString();
        runCtx.lastProgressMs = nowMs;
        if (!runCtx.reachedPreSubmit && isPreSubmitReached(cleanMsg)) {
            runCtx.reachedPreSubmit = true;
            // Universal Pre-Submit -> Post-Submit Handover Banner in Chrome (ALL 14+ services!)
            try {
                const { getLastActivePortalPage } = require('../src/portal/common/browser_human_bridge');
                const { showUniversalPreSubmitBanner } = require('../src/portal/common/universal_presubmit_handover');
                const livePage = getLastActivePortalPage();
                if (livePage) {
                    showUniversalPreSubmitBanner(livePage, { serviceName: runCtx.serviceName }).catch(() => {});
                }
            } catch (_) {}
            writeActiveRunFlight({
                runId: runCtx.runId,
                operatorUid: runCtx.operatorUid,
                operatorMobile: runCtx.operatorMobile,
                operatorName: runCtx.operatorName,
                customerMobile: runCtx.customerMobile,
                serviceName: runCtx.serviceName,
                startedAt: runCtx.startedAt,
                lastProgressAt: runCtx.lastProgressAt,
                lastProgressMsg: runCtx.lastProgressMsg,
                reachedPreSubmit: true
            });
            runCtx.lastDiskWriteMs = nowMs;
        } else if (nowMs - runCtx.lastDiskWriteMs >= 1500) {
            runCtx.lastDiskWriteMs = nowMs;
            writeActiveRunFlight({
                runId: runCtx.runId,
                operatorUid: runCtx.operatorUid,
                operatorMobile: runCtx.operatorMobile,
                operatorName: runCtx.operatorName,
                customerMobile: runCtx.customerMobile,
                serviceName: runCtx.serviceName,
                startedAt: runCtx.startedAt,
                lastProgressAt: runCtx.lastProgressAt,
                lastProgressMsg: runCtx.lastProgressMsg,
                reachedPreSubmit: runCtx.reachedPreSubmit
            });
        }

        if (/பிரவுசர் மூடப்பட்டதால் ஆட்டோமேஷன்|Target page, context or browser has been closed|Target closed|Browser has been closed/i.test(String(msg || ''))) {
            activeAutomationAborted = true;
            clearRunningSessionState();
            const midMeta = finalizeMidRunTelemetryIfNeeded(runCtx, {
                errorType: 'AUTOMATION_ABANDONED_MID_RUN',
                errorMessage: 'Chrome window closed before reaching Pre-Submit Gate'
            });
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('automation-finished', {
                    success: false,
                    stopped: true,
                    browserClosed: true,
                    wasRunning: true,
                    ...(midMeta || {}),
                    message: 'பிரவுசர் மூடப்பட்டதால் ஆட்டோமேஷன் தானாக நிறுத்தப்பட்டது.'
                });
            }
            return;
        }

        try {
            const storageService = resolveStorageService();
            if (storageService && customerMobile && !activeAutomationAborted) {
                const sess = storageService.getOrCreateSession(customerMobile);
                if (sess) {
                    const stepMatch = msg.match(/(?:\[\s*(?:படி|படிகள்|Step)\s*|(?:படி|படிகள்|Step)\s+)(\d+)(?:\s*-\s*\d+)?\s*\/\s*(\d+)\]?/i);
                    if (stepMatch) {
                        sess.automationStep = parseInt(stepMatch[1], 10);
                        sess.automationTotal = parseInt(stepMatch[2], 10) || 51;
                    }
                    sess.automationCurrentStepMsg = msg;
                    sess.isAutomating = true;
                    sess.isAutomationRunning = true;
                    if (sess.automationStep === 21) {
                        sess.isWaitingForOtp = true;
                        sess.otpType = 'mobile';
                    } else if (sess.automationStep === 35) {
                        sess.isWaitingForOtp = true;
                        sess.otpType = 'aadhaar';
                    } else if (sess.automationStep > 21 && sess.automationStep !== 35) {
                        sess.isWaitingForOtp = false;
                    }
                }
            }
        } catch (_) {}
    };

    // Non-blocking background engine check + fast 1.5s pre-run Cloud Hot-Patch sync (zero app restart needed!)
    syncLatestAutomationEngine().catch(() => {});
    try {
        const { checkAndApplyCloudHotpatch } = require('../src/services/cloud_hotpatch_service');
        const hpRes = await Promise.race([
            checkAndApplyCloudHotpatch().catch(() => null),
            new Promise(resolve => setTimeout(() => resolve(null), 1500))
        ]);
        if (hpRes && hpRes.applied) {
            for (const key of Object.keys(require.cache)) {
                const norm = key.replace(/\\/g, '/');
                if (norm.includes('/src/portal/') || norm.includes('/src/cartridges/') || norm.includes('cloud_hotpatch_cache')) {
                    delete require.cache[key];
                }
            }
            writeLogEntry(`⚡ [Cloud Hot-Patch] புதிய திருத்தம் (${hpRes.patchVersion}) தானாகப் புதுப்பிக்கப்பட்டது!`);
        }
    } catch (_) {}
    let playwrightChromium = null;
    try {
        playwrightChromium = require('playwright-core').chromium;
    } catch (_) {
        try {
            const unpacked = path.join(process.resourcesPath || '', 'app.asar.unpacked', 'node_modules', 'playwright-core');
            if (fs.existsSync(unpacked)) playwrightChromium = require(unpacked).chromium;
        } catch (_) {}
    }
    if (!playwrightChromium) {
        try {
            const wsPlaywright = path.join('d:', 'downloads', 'ai assitant 2', 'node_modules', 'playwright');
            if (fs.existsSync(wsPlaywright)) playwrightChromium = require(wsPlaywright).chromium;
        } catch (_) {}
    }


    let rawPlaywrightChromium = playwrightChromium;
    if (playwrightChromium && typeof wrapChromiumWithEditTracker === 'function') {
        playwrightChromium = wrapChromiumWithEditTracker(rawPlaywrightChromium, (editEvt) => {
            if (!editEvt || !editEvt.fieldKey) return;
            const existingIdx = runCtx.operatorCorrections.findIndex(c => c.fieldKey === editEvt.fieldKey && c.url === editEvt.url);
            if (existingIdx !== -1) {
                editEvt.beforeVal = runCtx.operatorCorrections[existingIdx].beforeVal;
                runCtx.operatorCorrections[existingIdx] = editEvt;
            } else {
                runCtx.operatorCorrections.push(editEvt);
            }
            writeLogEntry(`✏️ [ஆப்ரேட்டர் திருத்தம்] ${editEvt.fieldLabel}: "${editEvt.beforeVal || '(காலி)'}" ➡️ "${editEvt.afterVal}"`);
            reportOperatorCorrection({
                type: 'PORTAL_FIELD_CORRECTION',
                runId: runCtx.runId,
                operatorUid: runCtx.operatorUid,
                operatorMobile: runCtx.operatorMobile,
                operatorName: runCtx.operatorName,
                customerMobile: runCtx.customerMobile,
                serviceName: runCtx.serviceName,
                fieldKey: editEvt.fieldKey,
                fieldLabel: editEvt.fieldLabel,
                beforeVal: editEvt.beforeVal,
                afterVal: editEvt.afterVal,
                portalUrl: editEvt.url
            });
        });
    }

    // Immediate Browser-Close UI Cleanup Hook:
    // Whenever the user closes Chrome (either mid-run OR after Dry-Run / Pre-Submit finishes),
    // immediately notify Electron UI so the live stepper card disappears right away!
    let runAlreadyCompleted = false;
    let browserCloseNotified = false;
    const notifyBrowserClosedToUi = () => {
        if (browserCloseNotified) return;
        browserCloseNotified = true;
        clearRunningSessionState();
        try {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('automation-finished', {
                    success: false,
                    stopped: true,
                    browserClosed: true,
                    silent: Boolean(runAlreadyCompleted || activeAutomationAborted),
                    message: 'பிரவுசர் மூடப்பட்டதால் ஆட்டோமேஷன் நிறுத்தப்பட்டது.'
                });
            }
        } catch (_) {}
    };
    if (playwrightChromium) {
        if (typeof wrapChromiumWithHumanBridge === 'function') {
            playwrightChromium = wrapChromiumWithHumanBridge(playwrightChromium, {
                dialogMode: 'automation',
                onContextClose: notifyBrowserClosedToUi,
                onBrowserDisconnected: notifyBrowserClosedToUi
            });
        } else {
            const baseChromium = playwrightChromium;
            playwrightChromium = new Proxy(baseChromium, {
                get(target, prop, receiver) {
                    const orig = Reflect.get(target, prop, receiver);
                    if (prop === 'launchPersistentContext' && typeof orig === 'function') {
                        return async function (...args) {
                            const ctx = await orig.apply(target, args);
                            try {
                                if (ctx && typeof ctx.on === 'function') {
                                    ctx.on('close', notifyBrowserClosedToUi);
                                }
                                const b = ctx && typeof ctx.browser === 'function' ? ctx.browser() : null;
                                if (b && typeof b.on === 'function') {
                                    b.on('disconnected', notifyBrowserClosedToUi);
                                }
                            } catch (_) {}
                            return ctx;
                        };
                    }
                    if (prop === 'launch' && typeof orig === 'function') {
                        return async function (...args) {
                            const br = await orig.apply(target, args);
                            try {
                                if (br && typeof br.on === 'function') {
                                    br.on('disconnected', notifyBrowserClosedToUi);
                                }
                            } catch (_) {}
                            return br;
                        };
                    }
                    return typeof orig === 'function' ? orig.bind(target) : orig;
                }
            });
        }
    }

    let automationModule = loadAutomationModule();
    lastActiveTnpdsModule = automationModule;
    setActiveModule(automationModule);
    if (automationModule?.setChromiumInstance && playwrightChromium) {
        automationModule.setChromiumInstance(playwrightChromium);
    }

    if (!automationModule) {
        const err = 'tnpds_automation தொகுதி கிடைக்கவில்லை';
        writeLogEntry(`❌ ${err}`);
        return { success: false, error: err };
    }

    const resolvedTargetInfo = resolveAutomationTarget(draftData);
    const isTnpdsNewCardTarget = resolvedTargetInfo.cartridgeId === 'TNPDS_NEW_CARD';
    const resolved = isTnpdsNewCardTarget
        ? resolveDiskDraftAndGas(customerMobile, draftData)
        : {
            ...readDiskDraftOnly(customerMobile),
            effectiveGasDetails: null,
            effectiveResidence: null,
            existingGas: null
        };
    let tnegaModule = loadTnegaAutomationModule();
    lastActiveTnegaModule = tnegaModule;
    if (tnegaModule?.setTnegaChromiumInstance && playwrightChromium) {
        tnegaModule.setTnegaChromiumInstance(playwrightChromium);
    }

    let runner = null;
    const cartridgesReg = loadCartridgesRegistry();
    const activeCartridge = cartridgesReg?.getCartridgeById
        ? cartridgesReg.getCartridgeById(resolvedTargetInfo.cartridgeId || resolvedTargetInfo.pluginId)
        : null;

    if (activeCartridge && activeCartridge.automation && typeof activeCartridge.automation.run === 'function') {
        runner = activeCartridge.automation.run;
    } else if (resolvedTargetInfo.runnerName && tnegaModule && typeof tnegaModule[resolvedTargetInfo.runnerName] === 'function') {
        runner = tnegaModule[resolvedTargetInfo.runnerName];
    } else if (resolvedTargetInfo.runnerName && automationModule && typeof automationModule[resolvedTargetInfo.runnerName] === 'function') {
        runner = automationModule[resolvedTargetInfo.runnerName];
    } else if (isWidow) {
        if (tnegaModule?.startTnegaWidowFlow) {
            runner = tnegaModule.startTnegaWidowFlow;
        } else {
            const err = 'TNeGA Widow Certificate தொகுதி (tnega_can_automation) கிடைக்கவில்லை';
            writeLogEntry(`❌ ${err}`);
            return { success: false, error: err };
        }
    } else if (isLegalHeir) {
        if (tnegaModule?.startTnegaLegalHeirFlow) {
            runner = tnegaModule.startTnegaLegalHeirFlow;
        } else {
            const err = 'TNeGA Legal Heir Certificate தொகுதி (tnega_can_automation) கிடைக்கவில்லை';
            writeLogEntry(`❌ ${err}`);
            return { success: false, error: err };
        }
    } else if (isObc) {
        if (tnegaModule?.startTnegaObcFlow) {
            runner = tnegaModule.startTnegaObcFlow;
        } else {
            const err = 'TNeGA OBC Certificate தொகுதி (tnega_can_automation) கிடைக்கவில்லை';
            writeLogEntry(`❌ ${err}`);
            return { success: false, error: err };
        }
    } else if (isCommunity) {
        if (tnegaModule?.startTnegaCommunityFlow) {
            runner = tnegaModule.startTnegaCommunityFlow;
        } else {
            const err = 'TNeGA Community Certificate தொகுதி (tnega_can_automation) கிடைக்கவில்லை';
            writeLogEntry(`❌ ${err}`);
            return { success: false, error: err };
        }
    } else if (isResidence) {
        if (tnegaModule?.startTnegaResidenceFlow) {
            runner = tnegaModule.startTnegaResidenceFlow;
        } else {
            const err = 'TNeGA Residence Certificate தொகுதி (tnega_can_automation) கிடைக்கவில்லை';
            writeLogEntry(`❌ ${err}`);
            return { success: false, error: err };
        }
    } else if (isIncome) {
        if (tnegaModule?.startTnegaIncomeFlow) {
            runner = tnegaModule.startTnegaIncomeFlow;
        } else {
            const err = 'TNeGA Income Certificate தொகுதி (tnega_can_automation) கிடைக்கவில்லை';
            writeLogEntry(`❌ ${err}`);
            return { success: false, error: err };
        }
    } else if (isFirstGraduate) {
        if (tnegaModule?.startTnegaFirstGraduateFlow) {
            runner = tnegaModule.startTnegaFirstGraduateFlow;
        } else {
            const err = 'TNeGA First Graduate Certificate தொகுதி (tnega_can_automation) கிடைக்கவில்லை';
            writeLogEntry(`❌ ${err}`);
            return { success: false, error: err };
        }
    } else if (isCanRegister) {
        if (tnegaModule?.startTnegaCanRegisterFlow) {
            runner = tnegaModule.startTnegaCanRegisterFlow;
        } else {
            const err = 'TNeGA CAN Registration தொகுதி (tnega_can_automation) கிடைக்கவில்லை';
            writeLogEntry(`❌ ${err}`);
            return { success: false, error: err };
        }
    } else if (isCanSearch) {
        if (tnegaModule?.startTnegaCanSearchFlow) {
            runner = tnegaModule.startTnegaCanSearchFlow;
        } else {
            const err = 'TNeGA CAN Search தொகுதி கிடைக்கவில்லை';
            writeLogEntry(`❌ ${err}`);
            return { success: false, error: err };
        }
    } else if (isRemoveMember && automationModule.startTnpdsRemoveMemberFlow) {
        runner = automationModule.startTnpdsRemoveMemberFlow;
    } else if (isAddMember && automationModule.startTnpdsAddMemberFlow) {
        runner = automationModule.startTnpdsAddMemberFlow;
    } else if (isChangeAddress && automationModule.startTnpdsAddressChangeFlow) {
        runner = automationModule.startTnpdsAddressChangeFlow;
    } else if (isChangeMobile && automationModule.startTnpdsMobileChangeFlow) {
        runner = automationModule.startTnpdsMobileChangeFlow;
    } else if (isChangeHead && automationModule.startTnpdsChangeHeadFlow) {
        runner = automationModule.startTnpdsChangeHeadFlow;
    } else {
        runner = automationModule.startTnpdsRationCardFlow;
    }

    const detectedTargetService = isWidow ? 'WIDOW' :
                                  (isLegalHeir ? 'LEGAL_HEIR' :
                                  (isObc ? 'OBC' :
                                  (isCommunity ? 'COMMUNITY' :
                                  (isResidence ? 'RESIDENCE' :
                                  (isIncome ? 'INCOME' :
                                  (isFirstGraduate ? 'FIRST_GRADUATE' :
                                  (draftData?.targetService || 
                                   draftData?.citizenProfile?.targetService || 
                                   draftData?.parentService || 
                                   draftData?.citizenProfile?.parentService ||
                                   (draftData?.service === 'விதவைச் சான்றிதழ்' || draftData?.serviceId === 'WIDOW_CERTIFICATE' ? 'WIDOW' :
                                   (draftData?.service === 'வாரிசு சான்றிதழ்' || draftData?.serviceId === 'LEGAL_HEIR_CERTIFICATE' ? 'LEGAL_HEIR' :
                                   (draftData?.service === 'OBC சான்றிதழ்' || draftData?.serviceId === 'OBC_CERTIFICATE' ? 'OBC' :
                                   (draftData?.service === 'முதல் பட்டதாரி சான்றிதழ்' || draftData?.serviceId === 'FIRST_GRADUATE_CERTIFICATE' ? 'FIRST_GRADUATE' :
                                   (draftData?.service === 'சாதிச் சான்றிதழ்' || draftData?.serviceId === 'COMMUNITY_CERTIFICATE' ? 'COMMUNITY' :
                                   (draftData?.service === 'இருப்பிடச் சான்றிதழ்' || draftData?.serviceId === 'RESIDENCE_CERTIFICATE' ? 'RESIDENCE' :
                                   (draftData?.service === 'வருமானச் சான்றிதழ்' || draftData?.serviceId === 'INCOME_CERTIFICATE' ? 'INCOME' : ''))))))))))))));

    const targetProfile = {
        ...(draftData?.citizenProfile || {}),
        ...(draftData || {}),
        mobileNumber: extractClean10DigitMobile(draftData?.mobileNumber || draftData?.citizenProfile?.mobileNumber || resolved.mobClean),
        draftId: draftData?.draftId || draftData?.citizenProfile?.draftId || resolved.diskDraft?.draftId || '',
        canNumber: String(draftData?.canNumber || draftData?.citizenProfile?.canNumber || resolved.diskDraft?.canNumber || resolved.diskDraft?.citizenProfile?.canNumber || '').replace(/\D+/g, ''),
        subService: isWidow ? 'WIDOW' :
                    (isLegalHeir ? 'LEGAL_HEIR' :
                    (isObc ? 'OBC' :
                    (isCommunity ? 'COMMUNITY' :
                    (isResidence ? 'RESIDENCE' :
                    (isIncome ? 'INCOME' :
                    (isFirstGraduate ? 'FIRST_GRADUATE' :
                    (isCanRegister ? 'CAN_REGISTER' :
                    (isCanSearch ? 'CAN_SEARCH' :
                    (isRemoveMember ? 'REMOVE_MEMBER' :
                    (isAddMember ? 'ADD_MEMBER' :
                    (isChangeAddress ? 'CHANGE_ADDRESS' :
                    (isChangeMobile ? 'UPDATE_MOBILE' :
                    (isChangeHead ? 'CHANGE_HEAD' : 'NEW_CARD'))))))))))))),
        targetService: detectedTargetService || draftData?.targetService || draftData?.citizenProfile?.targetService || '',
        subServiceData: isNewCard ? {} : {
            ...(draftData?.citizenProfile?.subServiceData || {}),
            ...(draftData?.subServiceData || {})
        },
        intakeState: draftData?.intakeState || '',
        residenceProof: resolved.effectiveResidence,
        documents: {
            ...(resolved.diskDraft?.documents || {}),
            ...(draftData?.citizenProfile?.documents || {}),
            ...(draftData?.documents || {}),
            ...(resolved.existingGas ? { gasBook: resolved.existingGas, residenceProof: resolved.existingGas } : {})
        },
        gasDetails: resolved.effectiveGasDetails
    };
    delete targetProfile.citizenProfile;

    const base64Docs = Object.assign({}, draftData?.base64Docs || {}, draftData?.citizenProfile?.base64Docs || {});
    const isRevenueCert = Boolean(isIncome || isResidence || isCommunity || isFirstGraduate || isObc || isLegalHeir || isWidow);
    const tnpdsSharedContext = (!isRevenueCert && !isCanRegister && !isCanSearch && typeof automationModule?.createScopedSessionContext === 'function')
        ? automationModule.createScopedSessionContext(targetProfile.mobileNumber || customerMobile || 'default')
        : undefined;

    const runOptions = {
        isMockSandbox: false,
        mockSandbox: false,
        isMockSandboxMode: false,
        headless: false,
        chromium: playwrightChromium,
        targetService: detectedTargetService || targetProfile.targetService,
        canNumber: targetProfile.canNumber,
        draftData,
        subServiceData: targetProfile.subServiceData,
        operatorUid: draftData?.operatorUid || draftData?.citizenProfile?.operatorUid || '',
        operatorMobile: draftData?.operatorMobile || '',
        operatorName: draftData?.operatorName || 'admin',
        isDryRun: draftData?.isDryRun !== false,
        enableFinalSubmit: draftData?.enableSubmit === true,
        base64Docs,
        geminiApiKey: process.env.GEMINI_API_KEY || '',
        serverUrl: process.env.ESEVA_DEV_URL || 'https://esevadraft.in'
    };

    writeLogEntry(`⚡ [இயந்திரம் தயார்] Target=${resolvedTargetInfo.cartridgeId || serviceName}, Runner=${resolvedTargetInfo.runnerName || runner?.name || 'cartridge.run'}`);

    runRevenueServiceWithAutoCan({
        isRevenueCert,
        tnegaModule,
        runner,
        targetProfile,
        onProgress,
        runOptions,
        sharedContext: tnpdsSharedContext,
        writeLogEntry
    }).then(res => {
        clearRunningSessionState();
        const isPortalBlocked = Boolean(res && (res.isSingleMemberCard || res.isBlockedBySingleMemberHead || res.portalBlocked || res.ruleBlocked));
        writeLogEntry(`[முடிவு நிலை] ஆட்டோமேஷன் நிறைவுற்றது: Success=${res?.success}${isPortalBlocked ? ' [PORTAL_BLOCKED]' : ''}`);
        const didSucceed = Boolean(res && !isPortalBlocked && (res.success === true || isPreSubmitReached(res)));
        if (didSucceed || isPortalBlocked) runAlreadyCompleted = true;
        if (didSucceed) {
            runCtx.reachedPreSubmit = true;
            runCtx.midRunTelemetrySent = true;
            try { if (runCtx.stuckWatchdogTimer) { clearInterval(runCtx.stuckWatchdogTimer); runCtx.stuckWatchdogTimer = null; } } catch (_) {}
            clearActiveRunFlight();
            if (activeRunContext && activeRunContext.runId === runCtx.runId) activeRunContext = null;

            // Universal Pre-Submit -> Post-Submit Handover Completion / Passive Ref-No Observer:
            // - If already submitted (applicationNumber captured), clear the Pre-Submit handover banner cleanly.
            // - If finished at Pre-Submit Gate on a non-TNPDS service (e.g. TNeGA / future service), show the
            //   Pre-Submit handover banner and passively capture any Application Ref No after operator submits (zero clicks!).
            try {
                const { getLastActivePortalPage } = require('../src/portal/common/browser_human_bridge');
                const {
                    hasBuiltInPostSubmitAutomation,
                    showUniversalPreSubmitBanner,
                    clearUniversalPreSubmitBanner,
                    startPassivePostSubmitObserver
                } = require('../src/portal/common/universal_presubmit_handover');
                const livePage = getLastActivePortalPage();
                if (livePage) {
                    if (res?.applicationNumber || res?.appRefNo) {
                        clearUniversalPreSubmitBanner(livePage).catch(() => {});
                    } else if (!hasBuiltInPostSubmitAutomation(runCtx.serviceName)) {
                        showUniversalPreSubmitBanner(livePage, { serviceName: runCtx.serviceName }).catch(() => {});
                        startPassivePostSubmitObserver(livePage, {
                            serviceName: runCtx.serviceName,
                            onRefCaptured: (capturedRef) => {
                                writeLogEntry(`🎉 [Post-Submit Ref Captured] ${runCtx.serviceName}: ${capturedRef}`);
                                if (mainWindow && !mainWindow.isDestroyed()) {
                                    try {
                                        mainWindow.webContents.send('automation-step-update', `🎉 **விண்ணப்பம் சமர்ப்பிக்கப்பட்டது!** அரசு விண்ணப்ப எண் தானாகப் பதிவு செய்யப்பட்டது: **${capturedRef}**`);
                                    } catch (_) {}
                                }
                            }
                        });
                    }
                }
            } catch (_) {}

            reportOperatorCorrection({
                type: runCtx.operatorCorrections.length > 0 ? 'RUN_COMPLETED_WITH_EDITS' : 'RUN_COMPLETED',
                runId: runCtx.runId,
                operatorUid: runCtx.operatorUid,
                operatorMobile: runCtx.operatorMobile,
                operatorName: runCtx.operatorName,
                customerMobile: runCtx.customerMobile,
                serviceName: runCtx.serviceName,
                correctionsCount: runCtx.operatorCorrections.length,
                corrections: runCtx.operatorCorrections.slice(-25),
                applicationNumber: res?.applicationNumber || res?.appRefNo || '',
                note: res?.message || 'Automation completed cleanly'
            });

            // Silent Guard 1 & 3 Post-Run Audit: Catch silent portal doc-type/gas mismatches or heavy manual portal overrides
            try {
                const { reportPortalMismatchGuard, reportOperatorOverrideGuard } = require('../src/services/admin_radar_service');
                const expectedDocType = targetProfile?.residenceProof?.type || draftData?.residenceProof?.type || targetProfile?.proofType || '';
                const selectedPortalOption = res?.selectedResidenceOption || res?.selectedProofOption || '';
                const gasChecked = Boolean(res?.gasChecked === true);
                reportPortalMismatchGuard({
                    expectedDocType,
                    selectedPortalOption,
                    gasChecked,
                    serviceName: runCtx.serviceName,
                    step: 'POST_RUN_MISMATCH_AUDIT',
                    customerMobile: runCtx.customerMobile,
                    operatorUid: runCtx.operatorUid,
                    operatorName: runCtx.operatorName,
                    operatorMobile: runCtx.operatorMobile
                }).catch(() => {});
                if (Array.isArray(runCtx.operatorCorrections) && runCtx.operatorCorrections.length >= 3) {
                    reportOperatorOverrideGuard({
                        serviceName: runCtx.serviceName,
                        changedFields: runCtx.operatorCorrections.map(c => c?.field || c?.name || 'portal_field'),
                        customerMobile: runCtx.customerMobile,
                        operatorUid: runCtx.operatorUid,
                        operatorName: runCtx.operatorName,
                        operatorMobile: runCtx.operatorMobile
                    }).catch(() => {});
                }
            } catch (_) {}
        } else if (isPortalBlocked) {
            runCtx.midRunTelemetrySent = true;
            try { if (runCtx.stuckWatchdogTimer) { clearInterval(runCtx.stuckWatchdogTimer); runCtx.stuckWatchdogTimer = null; } } catch (_) {}
            clearActiveRunFlight();
            if (activeRunContext && activeRunContext.runId === runCtx.runId) activeRunContext = null;
        }

        const isAbandoned = Boolean(res?.stopped || res?.browserClosed);
        if (!didSucceed && !isPortalBlocked && !isAbandoned) {
            // Show clear Universal Co-Pilot reassurance banner in Chrome if still open so operator knows exact halted step!
            try {
                const { getLastActivePortalPage } = require('../src/portal/common/browser_human_bridge');
                const { showUniversalCopilotBanner } = require('../src/portal/common/strict_step_gate');
                const livePage = getLastActivePortalPage();
                if (livePage) {
                    showUniversalCopilotBanner(livePage, {
                        stepLabel: String(res?.step || runCtx.lastProgressMsg || 'தற்போதைய படி').replace(/\*\*/g, '').slice(0, 120),
                        reason: String(res?.error || res?.message || 'இந்தப் படியில் பிழை ஏற்பட்டுள்ளது').slice(0, 180),
                        operatorHint: 'இந்தப் படியில் ஆட்டோமேஷன் நின்றுவிட்டது — நீங்கள் இந்த ஒரு படியை மட்டும் சரிசெய்து இங்கிருந்தே படிவத்தை முடித்து சமர்ப்பிக்கலாம்!',
                        showContinueButton: false,
                        mode: 'halted'
                    }).catch(() => {});
                }
            } catch (_) {}
        }
        const midMeta = (didSucceed || isPortalBlocked)
            ? { promptFaultReason: false, runId: runCtx.runId, serviceName: runCtx.serviceName, lastStep: runCtx.lastProgressMsg }
            : finalizeMidRunTelemetryIfNeeded(runCtx, {
                step: res?.step || runCtx.lastProgressMsg,
                errorType: isAbandoned ? 'AUTOMATION_ABANDONED_MID_RUN' : 'AUTOMATION_FAILED',
                errorMessage: res?.error || res?.message || (isAbandoned ? 'Stopped mid-run before reaching Pre-Submit Gate' : 'Automation finished with failure')
            });
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('automation-finished', {
                ...(res || {}),
                ...(isPortalBlocked ? { portalBlocked: true } : {}),
                ...(midMeta || {})
            });
        }
    }).catch(err => {
        clearRunningSessionState();
        writeLogEntry(`[விபத்து பிழை] ${err.message}\n${err.stack}`);
        // Lock 3 Auto-Rollback: If an active Cloud Hot-Patch was running and crashed, instantly disable it & restore local bundled code!
        try {
            const { getHotpatchStatus, rollbackActiveHotpatch } = require('../src/services/cloud_hotpatch_service');
            const hp = getHotpatchStatus();
            if (hp && hp.activePatchVersion) {
                rollbackActiveHotpatch(`automation_crash:${runCtx.serviceName}:${err.message}`);
                writeLogEntry(`🔄 [Cloud Hot-Patch Auto-Rollback] Reverted patch ${hp.activePatchVersion} back to local safe code!`);
            }
        } catch (_) {}
        const midMeta = finalizeMidRunTelemetryIfNeeded(runCtx, {
            step: 'AUTOMATION_CRASH',
            errorType: 'AUTOMATION_CRASH',
            errorMessage: err.message || 'Automation crashed unexpectedly'
        });
        if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('automation-finished', {
                success: false,
                stopped: true,
                error: err.message,
                ...(midMeta || {}),
                message: `ஆட்டோமேஷன் நிறுத்தப்பட்டது: ${err.message}`
            });
        }
    });

    const portalName = (isCanRegister || isCanSearch || isRevenueCert) ? 'TNeGA' : 'TNPDS';
    return { success: true, message: `${portalName} Chrome திறக்கப்பட்டது — படிவம் தானாக நிரப்பப்படுகிறது!` };
}

/**
 * Universal Revenue Department Pre-CAN + Certificate Chaining Guard.
 * Works across ALL 7 TNeGA Revenue Certificates without modifying frozen certificate files:
 *  - If CAN is missing before launch -> searches portal -> auto-registers CAN if not found -> continues straight to Certificate.
 *  - If certificate still returns { needCanRegister: true } -> auto-registers CAN -> re-enters Certificate up to Pre-Submit Gate.
 */
async function runRevenueServiceWithAutoCan({ isRevenueCert, tnegaModule, runner, targetProfile, onProgress, runOptions, sharedContext, writeLogEntry }) {
    const canRegFn = tnegaModule && (tnegaModule.startTnegaCanRegisterFlow || tnegaModule.registerNewCan);

    if (isRevenueCert && !targetProfile.canNumber && typeof canRegFn === 'function') {
        const msgStart = '🔍 [தானியங்கி CAN + சான்றிதழ் சங்கிலி] சுயவிவரத்தில் CAN எண் இல்லை — போர்ட்டலில் CAN தேடி, இல்லாவிட்டால் உடனடியாக புதிய CAN பதிவு செய்து தொடர்ந்து சான்றிதழ் விண்ணப்பத்தை நிரப்புகிறது...';
        onProgress(msgStart);
        if (typeof writeLogEntry === 'function') writeLogEntry(msgStart);

        const canRes = await canRegFn(targetProfile, onProgress, {
            ...runOptions,
            returnAfterCanResolved: true
        });
        if (!canRes || !canRes.success || !canRes.canNumber) {
            return canRes || { success: false, needCanRegister: true, error: 'CAN resolution halted before certificate stage' };
        }

        const resolvedCan = String(canRes.canNumber).replace(/\D+/g, '');
        targetProfile.canNumber = resolvedCan;
        runOptions.canNumber = resolvedCan;
        if (runOptions.draftData) {
            runOptions.draftData.canNumber = resolvedCan;
            if (runOptions.draftData.citizenProfile) runOptions.draftData.citizenProfile.canNumber = resolvedCan;
        }
        const msgHandover = `✅ CAN எண் (${resolvedCan}) உறுதி செய்யப்பட்டது — இப்போது ${runOptions.targetService || targetProfile.subService} சான்றிதழ் படிவத்திற்குத் தானாகத் தொடர்கிறது!`;
        onProgress(msgHandover);
        if (typeof writeLogEntry === 'function') writeLogEntry(msgHandover);
    }

    let certRes = await runner(targetProfile, onProgress, runOptions, sharedContext);

    if (isRevenueCert && certRes && certRes.needCanRegister === true && typeof canRegFn === 'function') {
        const msgFallback = '🔄 [தானியங்கி மீட்பு] போர்ட்டலில் CAN எண் இல்லாததால் தானாகவே "Register Can" பக்கம் சென்று புதிய CAN பதிவு செய்து சான்றிதழைத் தொடர்கிறது...';
        onProgress(msgFallback);
        if (typeof writeLogEntry === 'function') writeLogEntry(msgFallback);

        targetProfile.canNumber = '';
        runOptions.canNumber = '';
        const canRes = await canRegFn(targetProfile, onProgress, {
            ...runOptions,
            canNumber: '',
            returnAfterCanResolved: true,
            forceNewCanRegister: true
        });
        if (!canRes || !canRes.success || !canRes.canNumber) {
            return canRes || certRes;
        }

        const resolvedCan = String(canRes.canNumber).replace(/\D+/g, '');
        targetProfile.canNumber = resolvedCan;
        runOptions.canNumber = resolvedCan;
        if (runOptions.draftData) {
            runOptions.draftData.canNumber = resolvedCan;
            if (runOptions.draftData.citizenProfile) runOptions.draftData.citizenProfile.canNumber = resolvedCan;
        }
        onProgress(`✅ புதிய CAN எண் (${resolvedCan}) பதிவு செய்யப்பட்டது — சான்றிதழ் படிவம் தொடர்கிறது!`);
        certRes = await runner(targetProfile, onProgress, runOptions);
    }

    return certRes;
}

async function stopActiveAutomation() {
    activeAutomationAborted = true;

    try {
        const mod = lastActiveTnpdsModule || loadAutomationModule();
        if (mod && mod.stopTnpdsAutomation) {
            await mod.stopTnpdsAutomation();
        }
    } catch (_) {}

    try {
        const tnegaMod1 = lastActiveTnegaModule || loadTnegaAutomationModule();
        if (tnegaMod1 && tnegaMod1.stopTnegaAutomation) {
            await tnegaMod1.stopTnegaAutomation();
        }
    } catch (_) {}

    try {
        const tnegaMod2 = require('../tnega_can_automation');
        if (tnegaMod2 && tnegaMod2.stopTnegaAutomation) {
            await tnegaMod2.stopTnegaAutomation();
        }
    } catch (_) {}

    try {
        const storageService = resolveStorageService();
        if (storageService) {
            const allSessions = storageService.getAllSessions ? storageService.getAllSessions() : [];
            for (const s of allSessions) {
                if (s) {
                    s.isAutomationRunning = false;
                    s.isAutomating = false;
                    s.automationStep = 0;
                    s.automationCurrentStepMsg = '';
                }
            }
            const sess = storageService.getSessionState ? storageService.getSessionState() : null;
            if (sess) {
                sess.isAutomationRunning = false;
                sess.isAutomating = false;
                sess.automationStep = 0;
                sess.automationCurrentStepMsg = '';
            }
        }
    } catch (_) {}

    const midMeta = reportMidRunStopIfNeeded({
        silent: false,
        reason: 'Operator stopped automation via stopActiveAutomation before Pre-Submit Gate'
    });
    try {
        if (lastMainWindowRef && !lastMainWindowRef.isDestroyed()) {
            lastMainWindowRef.webContents.send('automation-finished', {
                success: false,
                stopped: true,
                wasRunning: true,
                ...(midMeta || {}),
                message: 'ஆட்டோமேஷன் நிறுத்தப்பட்டது.'
            });
        }
    } catch (_) {}

    try {
        const logPath = path.join(app.getPath('userData'), 'logs', 'latest_run.log');
        if (fs.existsSync(logPath)) {
            fs.appendFileSync(logPath, `\n[${new Date().toISOString()}] 🛑 [ஆட்டோமேஷன் நிறுத்தப்பட்டது] செயல்முறை நிறுத்தப்பட்டு உலாவி சாளரம் பாதுகாப்பாக மூடப்பட்டது.\n`);
        }
    } catch (_) {}
}

let _prewarmDone = false;
function prewarmAutomationEngines() {
    if (_prewarmDone) return true;
    _prewarmDone = true;
    // Chunked non-blocking background warm-up across 3 spaced ticks (zero UI stutter!)
    setTimeout(() => {
        try {
            try {
                require('playwright-core');
            } catch (_) {
                const unpacked = path.join(process.resourcesPath || '', 'app.asar.unpacked', 'node_modules', 'playwright-core');
                if (fs.existsSync(unpacked)) require(unpacked);
            }
        } catch (_) {}
    }, 50);
    setTimeout(() => {
        try { loadAutomationModule(); } catch (_) {}
    }, 650);
    setTimeout(() => {
        try { loadTnegaAutomationModule(); } catch (_) {}
        try { loadCartridgesRegistry(); } catch (_) {}
    }, 1250);
    return true;
}

module.exports = {
    executeLiveDesktopAutomation,
    runRevenueServiceWithAutoCan,
    resolveDiskDraftAndGas,
    loadAutomationModule,
    prewarmAutomationEngines,
    resolveStorageService,
    resolveAutomationTarget,
    loadServicePluginManifest,
    stopActiveAutomation,
    finalizeMidRunTelemetryIfNeeded,
    reportMidRunStopIfNeeded
};
