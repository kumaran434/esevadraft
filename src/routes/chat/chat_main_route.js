const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const uploadDir = path.join(__dirname, '../../../uploads');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const ALLOWED_MIME_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf'
]);
const ALLOWED_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf']);

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
        const rawExt = path.extname(file.originalname || '').toLowerCase().replace(/[^a-z0-9.]/g, '');
        const safeExt = /^\.[a-z0-9]{2,5}$/.test(rawExt) ? rawExt : '.jpeg';
        const safeStem = path.basename(file.originalname || 'Upload', path.extname(file.originalname || '')).replace(/[^a-zA-Z0-9]/g, '').slice(0, 24) || 'Upload';
        cb(null, `${safeStem}${Date.now()}${safeExt}`);
    }
});
const upload = multer({
    storage,
    limits: { fileSize: 15 * 1024 * 1024 },
    fileFilter: (req, file, cb) => {
        const ext = path.extname(file.originalname || '').toLowerCase();
        const mime = (file.mimetype || '').toLowerCase();
        if (ALLOWED_MIME_TYPES.has(mime) || ALLOWED_EXTS.has(ext)) {
            cb(null, true);
        } else {
            cb(new Error(`அனுமதிக்கப்படாத கோப்பு வகை (${ext || mime}). JPG, PNG அல்லது PDF மட்டுமே பதிவேற்ற முடியும்.`));
        }
    }
});

const { resolveChatContext } = require('./chat_context');
const { handlePhoneBind } = require('./chat_phone_bind');
const { handleChatCommands } = require('./chat_commands');
const { handleAutomationStarter } = require('./chat_automation_starter');
const { handleServiceSelector } = require('./chat_service_selector');
const { handleDraftResume } = require('./chat_draft_resume');
const { handleTnegaIntake } = require('./chat_tnega_intake');
const { handleFallbackResponse } = require('./chat_fallback_responder');
const { resolveServicePlugin } = require('../../../public/js/modules/service_plugins');
const { getCartridgeById } = require('../../cartridges');

router.post('/api/chat', (req, res, next) => {
    upload.any()(req, res, (err) => {
        if (err) {
            return res.status(400).json({ error: err.message, success: false });
        }
        next();
    });
}, async (req, res) => {
    try {
        const text = (req.body.text || req.body.message || '').trim();
        const uploadedFile = (req.files && req.files.length > 0) ? req.files[0] : null;

        console.log(`\n📨 Received - Text: "${text}", File: ${uploadedFile ? uploadedFile.filename : 'None'}`);

        const ctx = await resolveChatContext(req, text, uploadedFile);

        if (await handlePhoneBind(ctx, req, res)) return;
        if (await handleChatCommands(ctx, req, res)) return;
        if (await handleAutomationStarter(ctx, req, res)) return;
        if (await handleServiceSelector(ctx, req, res)) return;
        if (await handleDraftResume(ctx, req, res)) return;

        // Hard Portal Plugin Firewall: TNPDS and TNeGA NEVER share or fall through into each other's step handlers!
        const activePlugin = resolveServicePlugin(ctx.sess, { overrideHint: text });
        if (activePlugin && ctx.sess) {
            ctx.sess.pluginId = activePlugin.id;
        }
        const activePortal = activePlugin ? activePlugin.portal : null;

        if (activePortal !== 'TNPDS') {
            if (await handleTnegaIntake(ctx, req, res)) return;
        }
        if (activePortal !== 'TNEGA') {
            const newCardCart = getCartridgeById('TNPDS_NEW_CARD');
            if (newCardCart && newCardCart.intake && typeof newCardCart.intake.handleIntake === 'function') {
                if (await newCardCart.intake.handleIntake(ctx, req, res)) return;
            }
        }

        return handleFallbackResponse(ctx, req, res);
    } catch (err) {
        console.error('Server error in /api/chat:', err);
        return res.status(500).json({ error: err.message });
    }
});

module.exports = router;
