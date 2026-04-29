// TimeGuard Popup Script

let currentSettings = {};
let sites = [];
let statusInterval;

const $ = (id) => document.getElementById(id);

// ── Init ──
async function init() {
  const res = await sendMsg({ type: 'GET_STATUS' });
  if (!res) return;

  currentSettings = res.settings || {};
  sites = currentSettings.specificSites || [];

  // Apply settings to UI
  applySettings(currentSettings, res);
  updateStatus(res);

  // Poll status
  statusInterval = setInterval(async () => {
    const r = await sendMsg({ type: 'GET_STATUS' });
    if (r) updateStatus(r);
  }, 2000);
}

function applySettings(settings, statusData) {
  // Master toggle
  const toggle = $('masterToggle');
  toggle.className = 'toggle ' + (settings.enabled !== false ? 'on' : '');

  // Mode
  setMode(settings.mode || 'all');

  // Time inputs
  $('browseLimit').value = settings.browseLimit || 25;
  $('breakDuration').value = settings.breakDuration || 5;
  $('warningAt').value = settings.warningAt || 2;

  // Sites
  renderSites();
}

function updateStatus(res) {
  const sessionTime = res.sessionTime || 0;
  const limit = (res.settings?.browseLimit || 25);
  const breakActive = res.breakActive;

  // Display time
  const totalSec = Math.floor(sessionTime * 60);
  const mm = Math.floor(totalSec / 60);
  const ss = totalSec % 60;
  $('statusTime').textContent = `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;

  // Progress ring
  const pct = Math.min(sessionTime / limit, 1);
  const circumference = 2 * Math.PI * 18;
  const offset = circumference * (1 - pct);
  $('progressRing').style.strokeDashoffset = offset;
  $('progressPct').textContent = Math.round(pct * 100) + '%';

  // Break indicator
  const bi = $('breakIndicator');
  if (breakActive) {
    bi.classList.remove('hidden');
  } else {
    bi.classList.add('hidden');
  }
}

function setMode(mode) {
  currentSettings.mode = mode;
  $('modeAll').classList.toggle('active', mode === 'all');
  $('modeSpecific').classList.toggle('active', mode === 'specific');
  $('sitesSection').classList.toggle('hidden', mode !== 'specific');
}

function renderSites() {
  const list = $('siteList');
  list.innerHTML = '';
  sites.forEach((site, i) => {
    const chip = document.createElement('div');
    chip.className = 'site-chip';
    chip.innerHTML = `
      <span>${site}</span>
      <span class="site-chip-remove" data-index="${i}">×</span>
    `;
    list.appendChild(chip);
  });

  list.querySelectorAll('.site-chip-remove').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.index);
      sites.splice(idx, 1);
      renderSites();
    });
  });
}

function addSite() {
  const input = $('siteInput');
  let val = input.value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
  if (!val) return;
  if (sites.includes(val)) { showToast('Sudah ada'); return; }
  sites.push(val);
  input.value = '';
  renderSites();
}

function showToast(msg, duration = 1800) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), duration);
}

function sendMsg(msg) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, (res) => resolve(res));
  });
}

// ── Event Listeners ──

$('masterToggle').addEventListener('click', () => {
  const isOn = $('masterToggle').classList.contains('on');
  currentSettings.enabled = !isOn;
  $('masterToggle').className = 'toggle ' + (!isOn ? 'on' : '');
});

$('modeAll').addEventListener('click', () => setMode('all'));
$('modeSpecific').addEventListener('click', () => setMode('specific'));

$('addSiteBtn').addEventListener('click', addSite);
$('siteInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') addSite();
});

// Stepper buttons
document.querySelectorAll('.step-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const input = $(btn.dataset.target);
    const min = parseInt(input.min) || 1;
    const max = parseInt(input.max) || 999;
    let val = parseInt(input.value) || 0;
    if (btn.dataset.dir === 'up') val = Math.min(val + 1, max);
    else val = Math.max(val - 1, min);
    input.value = val;
  });
});

$('saveBtn').addEventListener('click', async () => {
  const settings = {
    ...currentSettings,
    specificSites: sites,
    browseLimit: parseInt($('browseLimit').value) || 25,
    breakDuration: parseInt($('breakDuration').value) || 5,
    warningAt: parseInt($('warningAt').value) || 2,
  };
  await sendMsg({ type: 'SAVE_SETTINGS', settings });
  currentSettings = settings;
  showToast('Tersimpan ✓');
});

$('resetBtn').addEventListener('click', async () => {
  await sendMsg({ type: 'RESET_SESSION' });
  showToast('Sesi direset');
  const r = await sendMsg({ type: 'GET_STATUS' });
  if (r) updateStatus(r);
});

$('forceBreakBtn').addEventListener('click', async () => {
  await sendMsg({ type: 'FORCE_BREAK' });
  showToast('Istirahat dimulai');
  const r = await sendMsg({ type: 'GET_STATUS' });
  if (r) updateStatus(r);
});

$('endBreakBtn').addEventListener('click', async () => {
  await sendMsg({ type: 'END_BREAK' });
  const r = await sendMsg({ type: 'GET_STATUS' });
  if (r) updateStatus(r);
});

// Cleanup
window.addEventListener('unload', () => {
  if (statusInterval) clearInterval(statusInterval);
});

// Boot
init();
