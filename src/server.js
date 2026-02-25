const express = require('express');
const cors = require('cors');
const path = require('path');
const QRCode = require('qrcode');
const db = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// ==================== API Routes ====================

// GET /api/stats - Dashboard statistics
app.get('/api/stats', (req, res) => {
    try {
        const stats = db.getStats();
        res.json(stats);
    } catch (err) {
        res.status(500).json({ error: 'Erro ao buscar estatísticas' });
    }
});

// GET /api/esims - List all eSIMs
app.get('/api/esims', (req, res) => {
    try {
        const { status, search } = req.query;
        const esims = db.getAllEsims(status, search);
        res.json(esims);
    } catch (err) {
        res.status(500).json({ error: 'Erro ao buscar eSIMs' });
    }
});

// GET /api/esims/:id - Get single eSIM
app.get('/api/esims/:id', (req, res) => {
    try {
        const esim = db.getEsimById(req.params.id);
        if (!esim) return res.status(404).json({ error: 'eSIM não encontrado' });
        res.json(esim);
    } catch (err) {
        res.status(500).json({ error: 'Erro ao buscar eSIM' });
    }
});

// POST /api/esims - Create new eSIM
app.post('/api/esims', (req, res) => {
    try {
        const result = db.createEsim(req.body);
        if (!result.success) {
            return res.status(400).json({ errors: result.errors });
        }
        const esim = db.getEsimById(result.id);
        res.status(201).json(esim);
    } catch (err) {
        console.error('Error creating eSIM:', err);
        res.status(500).json({ error: 'Erro ao criar eSIM' });
    }
});

// PUT /api/esims/:id - Update eSIM
app.put('/api/esims/:id', (req, res) => {
    try {
        const result = db.updateEsim(req.params.id, req.body);
        if (!result.success) {
            return res.status(400).json({ errors: result.errors });
        }
        const esim = db.getEsimById(req.params.id);
        res.json(esim);
    } catch (err) {
        console.error('Error updating eSIM:', err);
        res.status(500).json({ error: 'Erro ao atualizar eSIM' });
    }
});

// DELETE /api/esims/:id - Delete eSIM
app.delete('/api/esims/:id', (req, res) => {
    try {
        const deleted = db.deleteEsim(req.params.id);
        if (!deleted) return res.status(404).json({ error: 'eSIM não encontrado' });
        res.json({ message: 'eSIM removido com sucesso' });
    } catch (err) {
        res.status(500).json({ error: 'Erro ao remover eSIM' });
    }
});

// POST /api/esims/:id/activate - Activate eSIM
app.post('/api/esims/:id/activate', (req, res) => {
    try {
        const result = db.activateEsim(req.params.id);
        if (!result.success) {
            return res.status(400).json({ error: result.error });
        }
        const esim = db.getEsimById(req.params.id);
        res.json({ message: 'eSIM ativado com sucesso', esim });
    } catch (err) {
        res.status(500).json({ error: 'Erro ao ativar eSIM' });
    }
});

// POST /api/esims/:id/error - Mark eSIM with error
app.post('/api/esims/:id/error', (req, res) => {
    try {
        const { message } = req.body;
        const result = db.setEsimError(req.params.id, message);
        if (!result.success) {
            return res.status(400).json({ error: result.error });
        }
        const esim = db.getEsimById(req.params.id);
        res.json({ message: 'eSIM marcado com erro', esim });
    } catch (err) {
        res.status(500).json({ error: 'Erro ao marcar eSIM com erro' });
    }
});

// POST /api/esims/:id/reset - Reset eSIM status
app.post('/api/esims/:id/reset', (req, res) => {
    try {
        const result = db.resetEsim(req.params.id);
        if (!result.success) {
            return res.status(400).json({ error: result.error });
        }
        const esim = db.getEsimById(req.params.id);
        res.json({ message: 'Status do eSIM resetado', esim });
    } catch (err) {
        res.status(500).json({ error: 'Erro ao resetar eSIM' });
    }
});

// GET /api/esims/:id/qrcode - Generate QR Code
app.get('/api/esims/:id/qrcode', async (req, res) => {
    try {
        const esim = db.getEsimById(req.params.id);
        if (!esim) return res.status(404).json({ error: 'eSIM não encontrado' });

        // Build LPA activation string
        const smdpAddr = esim.smdp_address || db.getSetting('default_smdp_address') || 'smdp.example.com';
        const matchingId = esim.matching_id || esim.iccid;
        const lpaString = `LPA:1$${smdpAddr}$${matchingId}`;

        const format = req.query.format || 'png';

        if (format === 'svg') {
            const svg = await QRCode.toString(lpaString, {
                type: 'svg',
                width: 400,
                margin: 2,
                color: { dark: '#000000', light: '#FFFFFF' },
            });
            res.type('svg').send(svg);
        } else if (format === 'base64') {
            const dataUrl = await QRCode.toDataURL(lpaString, {
                width: 400,
                margin: 2,
                color: { dark: '#000000', light: '#FFFFFF' },
            });
            res.json({ qrcode: dataUrl, lpa: lpaString, esim });
        } else {
            const buffer = await QRCode.toBuffer(lpaString, {
                width: 400,
                margin: 2,
                color: { dark: '#000000', light: '#FFFFFF' },
            });
            res.type('png').send(buffer);
        }
    } catch (err) {
        console.error('Error generating QR code:', err);
        res.status(500).json({ error: 'Erro ao gerar QR Code' });
    }
});

// GET /api/settings - Get all settings
app.get('/api/settings', (req, res) => {
    try {
        const smdp = db.getSetting('default_smdp_address') || '';
        const prefix = db.getSetting('default_matching_id_prefix') || '';
        res.json({ default_smdp_address: smdp, default_matching_id_prefix: prefix });
    } catch (err) {
        res.status(500).json({ error: 'Erro ao buscar configurações' });
    }
});

// PUT /api/settings - Update settings
app.put('/api/settings', (req, res) => {
    try {
        const { default_smdp_address, default_matching_id_prefix } = req.body;
        if (default_smdp_address !== undefined) db.setSetting('default_smdp_address', default_smdp_address);
        if (default_matching_id_prefix !== undefined) db.setSetting('default_matching_id_prefix', default_matching_id_prefix);
        res.json({ message: 'Configurações atualizadas' });
    } catch (err) {
        res.status(500).json({ error: 'Erro ao atualizar configurações' });
    }
});

// Fallback to index.html for SPA
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

// Start server
app.listen(PORT, () => {
    console.log(`
╔══════════════════════════════════════════════════╗
║     eSIM Manager — FWA 4G                        ║
║     Servidor rodando em http://localhost:${PORT}     ║
╚══════════════════════════════════════════════════╝
  `);
});
