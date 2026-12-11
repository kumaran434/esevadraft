const express = require('express');
const router = express.Router();
const { saveOperatorFeedback, listOperatorFeedback, deleteOperatorFeedback } = require('../../firestore_db');

router.post('/api/feedback', async (req, res) => {
    try {
        const body = req.body || {};
        const comment = String(body.comment || '').trim();
        if (!comment) {
            return res.status(400).json({
                success: false,
                error: 'கருத்து அல்லது ஆலோசனையை உள்ளிடவும்.'
            });
        }

        const operatorUid = body.operatorUid || req.headers['x-operator-uid'] || 'anonymous';
        const operatorName = body.operatorName || req.headers['x-operator-name'] || 'e-Seva Operator';
        const operatorMobile = body.operatorMobile || req.headers['x-session-mobile'] || '';

        const result = await saveOperatorFeedback({
            ...body,
            comment,
            operatorUid,
            operatorName,
            operatorMobile
        });

        if (!result.success) {
            return res.status(400).json(result);
        }

        return res.json({
            success: true,
            id: result.id,
            savedToFirebase: Boolean(result.savedToFirebase),
            entry: result.entry,
            messageTamil: result.savedToFirebase
                ? 'உங்கள் கருத்து Firebase-ல் வெற்றிகரமாகச் சேமிக்கப்பட்டது!'
                : 'உங்கள் கருத்து வெற்றிகரமாகச் சேமிக்கப்பட்டது!'
        });
    } catch (err) {
        console.error('Feedback POST Error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
});

router.get('/api/feedback', async (req, res) => {
    try {
        const operatorUid = req.query.operatorUid !== undefined
            ? req.query.operatorUid
            : (req.headers['x-operator-uid'] || '');
        const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 5));
        const items = await listOperatorFeedback({ operatorUid, limit });
        return res.json({ success: true, items });
    } catch (err) {
        console.error('Feedback GET Error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
});

router.delete('/api/feedback/:id', async (req, res) => {
    try {
        const result = await deleteOperatorFeedback(req.params.id);
        return res.json(result);
    } catch (err) {
        console.error('Feedback DELETE Error:', err);
        return res.status(500).json({ success: false, error: err.message });
    }
});

module.exports = router;
