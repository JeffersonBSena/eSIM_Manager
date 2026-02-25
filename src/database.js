const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const DB_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = path.join(DB_DIR, 'esims.db');

// Ensure data directory exists
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const db = new Database(DB_PATH);

// Enable WAL mode for better performance
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS esims (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    iccid TEXT NOT NULL UNIQUE,
    imsi TEXT NOT NULL,
    msisdn TEXT NOT NULL,
    ki TEXT NOT NULL,
    opc TEXT NOT NULL,
    smdp_address TEXT DEFAULT '',
    matching_id TEXT DEFAULT '',
    status TEXT DEFAULT 'disponivel' CHECK(status IN ('disponivel', 'ativo', 'erro')),
    error_message TEXT DEFAULT NULL,
    activated_at DATETIME DEFAULT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

// Insert default settings if not exists
const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
insertSetting.run('default_smdp_address', '');
insertSetting.run('default_matching_id_prefix', '');

// ==================== Validation ====================

function validateICCID(iccid) {
  if (!iccid || !/^\d{19,20}$/.test(iccid)) {
    return 'ICCID deve ter 19-20 dígitos numéricos';
  }
  return null;
}

function validateIMSI(imsi) {
  if (!imsi || !/^\d{15}$/.test(imsi)) {
    return 'IMSI deve ter exatamente 15 dígitos numéricos';
  }
  return null;
}

function validateMSISDN(msisdn) {
  if (!msisdn || !/^\d{10,15}$/.test(msisdn)) {
    return 'MSISDN deve ter 10-15 dígitos numéricos';
  }
  return null;
}

function validateKI(ki) {
  if (!ki || !/^[0-9A-Fa-f]{32}$/.test(ki)) {
    return 'KI deve ter exatamente 32 caracteres hexadecimais';
  }
  return null;
}

function validateOPC(opc) {
  if (!opc || !/^[0-9A-Fa-f]{32}$/.test(opc)) {
    return 'OPC deve ter exatamente 32 caracteres hexadecimais';
  }
  return null;
}

function validateEsim(data) {
  const errors = [];
  const iccidErr = validateICCID(data.iccid);
  const imsiErr = validateIMSI(data.imsi);
  const msisdnErr = validateMSISDN(data.msisdn);
  const kiErr = validateKI(data.ki);
  const opcErr = validateOPC(data.opc);

  if (iccidErr) errors.push(iccidErr);
  if (imsiErr) errors.push(imsiErr);
  if (msisdnErr) errors.push(msisdnErr);
  if (kiErr) errors.push(kiErr);
  if (opcErr) errors.push(opcErr);

  return errors.length > 0 ? errors : null;
}

// ==================== CRUD Operations ====================

const queries = {
  getAll: db.prepare(`
    SELECT * FROM esims ORDER BY created_at DESC
  `),

  getAllByStatus: db.prepare(`
    SELECT * FROM esims WHERE status = ? ORDER BY created_at DESC
  `),

  getById: db.prepare(`
    SELECT * FROM esims WHERE id = ?
  `),

  search: db.prepare(`
    SELECT * FROM esims
    WHERE iccid LIKE ? OR imsi LIKE ? OR msisdn LIKE ?
    ORDER BY created_at DESC
  `),

  create: db.prepare(`
    INSERT INTO esims (iccid, imsi, msisdn, ki, opc, smdp_address, matching_id)
    VALUES (@iccid, @imsi, @msisdn, @ki, @opc, @smdp_address, @matching_id)
  `),

  update: db.prepare(`
    UPDATE esims
    SET iccid = @iccid, imsi = @imsi, msisdn = @msisdn, ki = @ki, opc = @opc,
        smdp_address = @smdp_address, matching_id = @matching_id,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = @id
  `),

  activate: db.prepare(`
    UPDATE esims
    SET status = 'ativo', activated_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP,
        error_message = NULL
    WHERE id = ? AND status = 'disponivel'
  `),

  setError: db.prepare(`
    UPDATE esims
    SET status = 'erro', error_message = ?, updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `),

  resetStatus: db.prepare(`
    UPDATE esims
    SET status = 'disponivel', error_message = NULL, activated_at = NULL,
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `),

  delete: db.prepare(`
    DELETE FROM esims WHERE id = ?
  `),

  stats: db.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN status = 'disponivel' THEN 1 ELSE 0 END) as disponiveis,
      SUM(CASE WHEN status = 'ativo' THEN 1 ELSE 0 END) as ativos,
      SUM(CASE WHEN status = 'erro' THEN 1 ELSE 0 END) as erros
    FROM esims
  `),

  getSetting: db.prepare('SELECT value FROM settings WHERE key = ?'),
  setSetting: db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)'),
};

// ==================== Exported Functions ====================

function getAllEsims(status, search) {
  if (search) {
    const term = `%${search}%`;
    return queries.search.all(term, term, term);
  }
  if (status && ['disponivel', 'ativo', 'erro'].includes(status)) {
    return queries.getAllByStatus.all(status);
  }
  return queries.getAll.all();
}

function getEsimById(id) {
  return queries.getById.get(id);
}

function createEsim(data) {
  const errors = validateEsim(data);
  if (errors) {
    return { success: false, errors };
  }

  const defaultSmdp = queries.getSetting.get('default_smdp_address');
  const defaultPrefix = queries.getSetting.get('default_matching_id_prefix');

  try {
    const result = queries.create.run({
      iccid: data.iccid.trim(),
      imsi: data.imsi.trim(),
      msisdn: data.msisdn.trim(),
      ki: data.ki.trim().toUpperCase(),
      opc: data.opc.trim().toUpperCase(),
      smdp_address: data.smdp_address || (defaultSmdp ? defaultSmdp.value : ''),
      matching_id: data.matching_id || (defaultPrefix ? `${defaultPrefix.value}${data.iccid}` : ''),
    });
    return { success: true, id: result.lastInsertRowid };
  } catch (err) {
    if (err.message.includes('UNIQUE constraint failed')) {
      return { success: false, errors: ['ICCID já cadastrado no sistema'] };
    }
    throw err;
  }
}

function updateEsim(id, data) {
  const existing = queries.getById.get(id);
  if (!existing) {
    return { success: false, errors: ['eSIM não encontrado'] };
  }

  const errors = validateEsim(data);
  if (errors) {
    return { success: false, errors };
  }

  try {
    queries.update.run({
      id,
      iccid: data.iccid.trim(),
      imsi: data.imsi.trim(),
      msisdn: data.msisdn.trim(),
      ki: data.ki.trim().toUpperCase(),
      opc: data.opc.trim().toUpperCase(),
      smdp_address: data.smdp_address || existing.smdp_address,
      matching_id: data.matching_id || existing.matching_id,
    });
    return { success: true };
  } catch (err) {
    if (err.message.includes('UNIQUE constraint failed')) {
      return { success: false, errors: ['ICCID já cadastrado no sistema'] };
    }
    throw err;
  }
}

function activateEsim(id) {
  const esim = queries.getById.get(id);
  if (!esim) return { success: false, error: 'eSIM não encontrado' };
  if (esim.status === 'ativo') return { success: false, error: 'eSIM já está ativo' };
  if (esim.status === 'erro') return { success: false, error: 'eSIM com erro. Corrija os dados antes de ativar.' };

  const result = queries.activate.run(id);
  return result.changes > 0
    ? { success: true }
    : { success: false, error: 'Não foi possível ativar' };
}

function setEsimError(id, message) {
  const esim = queries.getById.get(id);
  if (!esim) return { success: false, error: 'eSIM não encontrado' };

  queries.setError.run(message || 'Erro de validação dos dados', id);
  return { success: true };
}

function resetEsim(id) {
  const esim = queries.getById.get(id);
  if (!esim) return { success: false, error: 'eSIM não encontrado' };

  queries.resetStatus.run(id);
  return { success: true };
}

function deleteEsim(id) {
  const result = queries.delete.run(id);
  return result.changes > 0;
}

function getStats() {
  return queries.stats.get();
}

function getSetting(key) {
  const row = queries.getSetting.get(key);
  return row ? row.value : null;
}

function setSetting(key, value) {
  queries.setSetting.run(key, value);
}

module.exports = {
  getAllEsims,
  getEsimById,
  createEsim,
  updateEsim,
  activateEsim,
  setEsimError,
  resetEsim,
  deleteEsim,
  getStats,
  getSetting,
  setSetting,
  validateEsim,
  db,
};
