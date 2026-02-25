// ==================== State ====================
let currentFilter = '';
let currentSearch = '';
let currentQrEsim = null;

// ==================== API Helpers ====================
const API = '/api';

async function api(endpoint, options = {}) {
  const url = `${API}${endpoint}`;
  const config = {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  };
  if (config.body && typeof config.body === 'object') {
    config.body = JSON.stringify(config.body);
  }
  const res = await fetch(url, config);
  const data = await res.json();
  if (!res.ok) {
    throw { status: res.status, ...data };
  }
  return data;
}

// ==================== Toast Notifications ====================
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;

  const icons = {
    success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>',
    error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
  };

  toast.innerHTML = `${icons[type] || icons.info}<span>${message}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    if (toast.parentNode) toast.remove();
  }, 4000);
}

// ==================== Stats ====================
async function loadStats() {
  try {
    const stats = await api('/stats');
    animateNumber('stat-total', stats.total || 0);
    animateNumber('stat-disponiveis', stats.disponiveis || 0);
    animateNumber('stat-ativos', stats.ativos || 0);
    animateNumber('stat-erros', stats.erros || 0);
  } catch (err) {
    console.error('Error loading stats:', err);
  }
}

function animateNumber(elementId, target) {
  const el = document.getElementById(elementId);
  const current = parseInt(el.textContent) || 0;
  if (current === target) return;

  const duration = 400;
  const start = performance.now();

  function update(time) {
    const elapsed = time - start;
    const progress = Math.min(elapsed / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    el.textContent = Math.round(current + (target - current) * eased);
    if (progress < 1) requestAnimationFrame(update);
  }
  requestAnimationFrame(update);
}

// ==================== eSIM List ====================
async function loadEsims() {
  try {
    let endpoint = '/esims';
    const params = new URLSearchParams();
    if (currentFilter) params.set('status', currentFilter);
    if (currentSearch) params.set('search', currentSearch);
    if (params.toString()) endpoint += `?${params}`;

    const esims = await api(endpoint);
    renderEsimTable(esims);
  } catch (err) {
    console.error('Error loading eSIMs:', err);
    showToast('Erro ao carregar eSIMs', 'error');
  }
}

function renderEsimTable(esims) {
  const tbody = document.getElementById('esim-tbody');

  if (!esims || esims.length === 0) {
    tbody.innerHTML = `
      <tr class="empty-row">
        <td colspan="6">
          <div class="empty-state">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="48" height="48">
              <rect x="5" y="2" width="14" height="20" rx="2"/>
              <path d="M12 18h.01"/>
            </svg>
            <p>${currentFilter || currentSearch ? 'Nenhum eSIM encontrado' : 'Nenhum eSIM cadastrado'}</p>
            <span>${currentFilter || currentSearch ? 'Tente outro filtro ou busca' : 'Cadastre o primeiro eSIM usando o formulário acima'}</span>
          </div>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = esims.map(esim => `
    <tr>
      <td>
        <span class="iccid-cell" onclick="showDetails(${esim.id})" title="Ver detalhes">${esim.iccid}</span>
      </td>
      <td>
        <span class="msisdn-cell" style="color: var(--text-secondary)">${esim.imsi}</span>
      </td>
      <td>
        <span class="msisdn-cell">${formatMSISDN(esim.msisdn)}</span>
      </td>
      <td>
        <span class="status-badge status-${esim.status}">
          <span class="dot"></span>
          ${getStatusLabel(esim.status)}
        </span>
      </td>
      <td>
        <span class="date-cell">${formatDate(esim.created_at)}</span>
      </td>
      <td>
        <div class="actions-cell">
          ${esim.status === 'disponivel' ? `
            <button class="btn-icon" onclick="activateEsim(${esim.id})" title="Ativar eSIM">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16">
                <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
                <polyline points="22 4 12 14.01 9 11.01"/>
              </svg>
            </button>
          ` : ''}
          <button class="btn-icon" onclick="showQRCode(${esim.id})" title="Gerar QR Code">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16">
              <rect x="3" y="3" width="7" height="7"/>
              <rect x="14" y="3" width="7" height="7"/>
              <rect x="3" y="14" width="7" height="7"/>
              <rect x="14" y="14" width="3" height="3"/>
              <rect x="18" y="18" width="3" height="3"/>
              <rect x="18" y="14" width="3" height="1"/>
              <rect x="14" y="18" width="1" height="3"/>
            </svg>
          </button>
          <button class="btn-icon" onclick="openEdit(${esim.id})" title="Editar">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
            </svg>
          </button>
          ${esim.status !== 'erro' ? `
            <button class="btn-icon danger" onclick="openErrorModal(${esim.id})" title="Reportar erro">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16">
                <circle cx="12" cy="12" r="10"/>
                <line x1="12" y1="8" x2="12" y2="12"/>
                <line x1="12" y1="16" x2="12.01" y2="16"/>
              </svg>
            </button>
          ` : `
            <button class="btn-icon" onclick="resetEsim(${esim.id})" title="Resetar para Disponível">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16">
                <polyline points="23 4 23 10 17 10"/>
                <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>
              </svg>
            </button>
          `}
          <button class="btn-icon danger" onclick="deleteEsim(${esim.id})" title="Excluir">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16">
              <polyline points="3 6 5 6 21 6"/>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
            </svg>
          </button>
        </div>
      </td>
    </tr>
  `).join('');
}

// ==================== CRUD Operations ====================
async function handleCreateEsim(event) {
  event.preventDefault();
  const form = event.target;
  const btn = document.getElementById('btn-submit');

  const data = {
    iccid: form.iccid.value.trim(),
    imsi: form.imsi.value.trim(),
    msisdn: form.msisdn.value.trim(),
    ki: form.ki.value.trim(),
    opc: form.opc.value.trim(),
  };

  btn.disabled = true;
  btn.innerHTML = '<span class="skeleton" style="width:18px;height:18px;display:inline-block;border-radius:50%"></span> Cadastrando...';

  try {
    await api('/esims', { method: 'POST', body: data });
    showToast('eSIM cadastrado com sucesso!', 'success');
    form.reset();
    await Promise.all([loadEsims(), loadStats()]);
  } catch (err) {
    const msg = err.errors ? err.errors.join(', ') : 'Erro ao cadastrar eSIM';
    showToast(msg, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg> Cadastrar eSIM';
  }
}

async function activateEsim(id) {
  if (!confirm('Confirmar ativação deste eSIM?\nStatus mudará de Disponível para Ativo.')) return;

  try {
    await api(`/esims/${id}/activate`, { method: 'POST' });
    showToast('eSIM ativado com sucesso!', 'success');
    await Promise.all([loadEsims(), loadStats()]);
  } catch (err) {
    showToast(err.error || 'Erro ao ativar eSIM', 'error');
  }
}

async function deleteEsim(id) {
  if (!confirm('Tem certeza que deseja excluir este eSIM?\nEsta ação não pode ser desfeita.')) return;

  try {
    await api(`/esims/${id}`, { method: 'DELETE' });
    showToast('eSIM excluído com sucesso', 'success');
    await Promise.all([loadEsims(), loadStats()]);
  } catch (err) {
    showToast(err.error || 'Erro ao excluir eSIM', 'error');
  }
}

async function resetEsim(id) {
  if (!confirm('Resetar este eSIM para status Disponível?')) return;

  try {
    await api(`/esims/${id}/reset`, { method: 'POST' });
    showToast('eSIM resetado para Disponível', 'success');
    await Promise.all([loadEsims(), loadStats()]);
  } catch (err) {
    showToast(err.error || 'Erro ao resetar eSIM', 'error');
  }
}

// ==================== Edit ====================
async function openEdit(id) {
  try {
    const esim = await api(`/esims/${id}`);
    document.getElementById('edit-id').value = esim.id;
    document.getElementById('edit-iccid').value = esim.iccid;
    document.getElementById('edit-imsi').value = esim.imsi;
    document.getElementById('edit-msisdn').value = esim.msisdn;
    document.getElementById('edit-ki').value = esim.ki;
    document.getElementById('edit-opc').value = esim.opc;
    openModal('edit-modal');
  } catch (err) {
    showToast('Erro ao carregar dados para edição', 'error');
  }
}

async function handleUpdateEsim(event) {
  event.preventDefault();
  const id = document.getElementById('edit-id').value;
  const data = {
    iccid: document.getElementById('edit-iccid').value.trim(),
    imsi: document.getElementById('edit-imsi').value.trim(),
    msisdn: document.getElementById('edit-msisdn').value.trim(),
    ki: document.getElementById('edit-ki').value.trim(),
    opc: document.getElementById('edit-opc').value.trim(),
  };

  try {
    await api(`/esims/${id}`, { method: 'PUT', body: data });
    showToast('eSIM atualizado com sucesso!', 'success');
    closeModal('edit-modal');
    await loadEsims();
  } catch (err) {
    const msg = err.errors ? err.errors.join(', ') : 'Erro ao atualizar eSIM';
    showToast(msg, 'error');
  }
}

// ==================== Error Handling ====================
function openErrorModal(id) {
  document.getElementById('error-esim-id').value = id;
  document.getElementById('error-message').value = '';
  openModal('error-modal');
}

async function handleSetError(event) {
  event.preventDefault();
  const id = document.getElementById('error-esim-id').value;
  const message = document.getElementById('error-message').value.trim();

  try {
    await api(`/esims/${id}/error`, { method: 'POST', body: { message } });
    showToast('eSIM marcado com erro', 'info');
    closeModal('error-modal');
    await Promise.all([loadEsims(), loadStats()]);
  } catch (err) {
    showToast(err.error || 'Erro ao registrar', 'error');
  }
}

// ==================== QR Code ====================
async function showQRCode(id) {
  currentQrEsim = id;
  const container = document.getElementById('qr-container');
  const info = document.getElementById('qr-info');

  container.innerHTML = '<div class="qr-loading">Gerando QR Code...</div>';
  info.innerHTML = '';
  openModal('qr-modal');

  try {
    const data = await api(`/esims/${id}/qrcode?format=base64`);
    container.innerHTML = `<img src="${data.qrcode}" alt="eSIM QR Code" />`;
    info.innerHTML = `
      <div class="qr-label">String LPA</div>
      <div class="qr-lpa">${data.lpa}</div>
    `;
  } catch (err) {
    container.innerHTML = '<div class="qr-loading" style="color: var(--status-error)">Erro ao gerar QR Code</div>';
  }
}

function downloadQRCode() {
  if (!currentQrEsim) return;
  const link = document.createElement('a');
  link.href = `${API}/esims/${currentQrEsim}/qrcode`;
  link.download = `esim_qrcode_${currentQrEsim}.png`;
  link.click();
}

// ==================== Details ====================
async function showDetails(id) {
  try {
    const esim = await api(`/esims/${id}`);
    const body = document.getElementById('detail-body');

    body.innerHTML = `
      <div class="detail-grid">
        <div class="detail-item">
          <span class="detail-label">ICCID</span>
          <span class="detail-value">${esim.iccid}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">IMSI</span>
          <span class="detail-value">${esim.imsi}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">MSISDN</span>
          <span class="detail-value">${formatMSISDN(esim.msisdn)}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">KI</span>
          <span class="detail-value">${esim.ki}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">OPC</span>
          <span class="detail-value">${esim.opc}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">Status</span>
          <span class="status-badge status-${esim.status}">
            <span class="dot"></span>
            ${getStatusLabel(esim.status)}
          </span>
        </div>
        <div class="detail-item">
          <span class="detail-label">SM-DP+ Address</span>
          <span class="detail-value">${esim.smdp_address || '—'}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">Matching ID</span>
          <span class="detail-value">${esim.matching_id || '—'}</span>
        </div>
        <div class="detail-item">
          <span class="detail-label">Criado em</span>
          <span class="detail-value" style="font-family: inherit">${formatDate(esim.created_at)}</span>
        </div>
        ${esim.activated_at ? `
          <div class="detail-item">
            <span class="detail-label">Ativado em</span>
            <span class="detail-value" style="font-family: inherit">${formatDate(esim.activated_at)}</span>
          </div>
        ` : ''}
        ${esim.error_message ? `
          <div class="detail-error">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="18" height="18">
              <circle cx="12" cy="12" r="10"/>
              <line x1="12" y1="8" x2="12" y2="12"/>
              <line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
            <span>${esim.error_message}</span>
          </div>
        ` : ''}
      </div>
    `;
    openModal('detail-modal');
  } catch (err) {
    showToast('Erro ao carregar detalhes', 'error');
  }
}

// ==================== Settings ====================
async function openSettings() {
  try {
    const settings = await api('/settings');
    document.getElementById('setting-smdp').value = settings.default_smdp_address || '';
    document.getElementById('setting-prefix').value = settings.default_matching_id_prefix || '';
    openModal('settings-modal');
  } catch (err) {
    showToast('Erro ao carregar configurações', 'error');
  }
}

async function handleSaveSettings(event) {
  event.preventDefault();
  const data = {
    default_smdp_address: document.getElementById('setting-smdp').value.trim(),
    default_matching_id_prefix: document.getElementById('setting-prefix').value.trim(),
  };

  try {
    await api('/settings', { method: 'PUT', body: data });
    showToast('Configurações salvas!', 'success');
    closeModal('settings-modal');
  } catch (err) {
    showToast('Erro ao salvar configurações', 'error');
  }
}

// ==================== Filters / Search ====================
function filterByStatus(status) {
  currentFilter = status;
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.status === status);
  });
  loadEsims();
}

let searchTimeout;
function handleSearch() {
  clearTimeout(searchTimeout);
  searchTimeout = setTimeout(() => {
    currentSearch = document.getElementById('search-input').value.trim();
    loadEsims();
  }, 300);
}

// ==================== Form Toggle ====================
function toggleForm() {
  const wrapper = document.getElementById('form-wrapper');
  const chevron = document.getElementById('form-chevron');
  wrapper.classList.toggle('collapsed');
  chevron.classList.toggle('collapsed');
}

// ==================== Modals ====================
function openModal(id) {
  document.getElementById(id).classList.add('active');
  document.body.style.overflow = 'hidden';
}

function closeModal(id) {
  document.getElementById(id).classList.remove('active');
  document.body.style.overflow = '';
}

// ESC to close modals
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal-overlay.active').forEach(modal => {
      modal.classList.remove('active');
    });
    document.body.style.overflow = '';
  }
});

// ==================== Helpers ====================
function getStatusLabel(status) {
  const labels = {
    disponivel: 'Disponível',
    ativo: 'Ativo',
    erro: 'Erro',
  };
  return labels[status] || status;
}

function formatMSISDN(msisdn) {
  if (!msisdn) return '—';
  if (msisdn.length === 13 && msisdn.startsWith('55')) {
    return `+${msisdn.slice(0, 2)} (${msisdn.slice(2, 4)}) ${msisdn.slice(4, 9)}-${msisdn.slice(9)}`;
  }
  return msisdn;
}

function formatDate(dateStr) {
  if (!dateStr) return '—';
  const date = new Date(dateStr);
  return date.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// ==================== Init ====================
document.addEventListener('DOMContentLoaded', () => {
  loadStats();
  loadEsims();

  // Auto-refresh every 30 seconds
  setInterval(() => {
    loadStats();
    loadEsims();
  }, 30000);
});
