/* ═══════════════════════════════════════════════════════════════
   DRONE 2 DOF — Renderer Process
   ═══════════════════════════════════════════════════════════════ */

'use strict';

// ── State ─────────────────────────────────────────────────────────────────────
const state = {
  roll: 0, pitch: 0, yaw: 0,
  vibration: 0, thrust: 0,
  pressure: 0, load: 0,
  bmp: '--',
  connected: false,
  logging: false,
  logData: [],
  rpHistory:  { roll: Array(120).fill(null), pitch: Array(120).fill(null) },
  vtHistory:  { vib: Array(120).fill(null),  thrust: Array(120).fill(null) },
  animRoll: 0, animPitch: 0
};

const api = window.electronAPI || null;

const $ = id => document.getElementById(id);
const adiCanvas = $('adi-canvas');
const adiCtx    = adiCanvas.getContext('2d');
const rpCanvas  = $('rp-chart');
const vtCanvas  = $('vt-chart');

// ── Port Management ───────────────────────────────────────────────────────────
async function refreshPorts() {
  if (!api) return;
  const ports = await api.listPorts();
  const sel = $('port-select');
  sel.innerHTML = '<option value="">Select Port</option>';
  ports.forEach(p => {
    const opt = document.createElement('option');
    opt.value = p.path;
    opt.textContent = p.manufacturer ? `${p.path} — ${p.manufacturer}` : p.path;
    sel.appendChild(opt);
  });
}

$('btn-refresh').addEventListener('click', refreshPorts);

$('btn-connect').addEventListener('click', async () => {
  if (!api) return;
  const portPath = $('port-select').value;
  const baud     = $('baud-select').value;
  if (!portPath) { setStatus('error', 'Select a port first'); return; }

  const res = await api.connectPort({ path: portPath, baud });
  if (res.success) {
    state.connected = true;
    setStatus('connected', 'Connected');
    $('btn-disconnect').disabled = false;
    api.onSerialData(handleSerialLine);
    api.onSerialError(e => setStatus('error', `Error: ${e}`));
  } else {
    setStatus('error', res.error || 'Failed to connect');
  }
});

$('btn-disconnect').addEventListener('click', async () => {
  if (!api) return;
  await api.disconnectPort();
  state.connected = false;
  $('btn-disconnect').disabled = true;
  setStatus('disconnected', 'Disconnected');
  resetDisplayValues();
});

function setStatus(type, text) {
  const pill = $('status-pill');
  pill.className = 'status-pill ' + (type === 'connected' ? 'connected' : type === 'error' ? 'error' : '');
  $('status-text').textContent = text;
}

function resetDisplayValues() {
  const dashes = ['disp-roll','disp-pitch','disp-yaw','val-roll','val-pitch',
                  'val-vib','val-pressure','val-load','val-bmp','val-irate'];
  dashes.forEach(id => { $(id).textContent = '--'; });
  $('val-thrust').innerHTML     = '--';
  $('badge-vib').textContent    = 'VIB: --';
  $('badge-thrust').textContent = 'THR: -- kg';
  state.rpHistory = { roll: Array(120).fill(null), pitch: Array(120).fill(null) };
  state.vtHistory = { vib:  Array(120).fill(null), thrust: Array(120).fill(null) };
  state.animRoll  = 0;
  state.animPitch = 0;
  state.roll = 0; state.pitch = 0;
}

// ── Serial Data Parser ────────────────────────────────────────────────────────
/*
  Supports THREE formats:

  1) $A-prefixed positional (from ESP-NOW receiver — PRIMARY FORMAT):
     $A,roll,pitch,vibG,loadKg,pressurePa,altRel,headingRel,yawGyro,bmpOK,loadOK
     [0]=$A  [1]=ROLL  [2]=PITCH  [3]=VIB   [4]=LOAD(kg)
     [5]=PRESSURE(Pa)  [6]=ALT    [7]=HEADING(yaw)  [8]=YAW_GYRO
     [9]=BMP_OK  [10]=LOAD_OK

  2) POSITIONAL 12 comma-separated values (no prefix, no keys):
     [0]=ROLL [1]=PITCH [2]=YAW [3]=VIB [4]=THRUST [5]=PRESSURE
     [6]=LOAD [7]=BMP   [8-11]=reserved

  3) KEY:VALUE pairs (any order):
     ROLL:0.0,PITCH:0.0,YAW:0.0,VIB:0.0000,THRUST:0,PRESSURE:0,LOAD:0,BMP:1013
*/
function handleSerialLine(line) {
  if (!line || line.trim() === '') return;

  const trimmed = line.trim();
  const parts   = trimmed.split(',');

  // ── FORMAT 1: $A prefix (ESP-NOW receiver output) ──────────────────────────
  // $A,roll,pitch,vibG,loadKg,pressurePa,altRel,headingRel,yawGyro,bmpOK,loadOK
  if (parts[0].trim().toUpperCase() === '$A') {
    const v = parts.slice(1).map(p => parseFloat(p.trim()));
    // [0]=roll [1]=pitch [2]=vibG [3]=loadKg [4]=pressurePa
    // [5]=altRel [6]=headingRel [7]=yawGyro [8]=bmpOK [9]=loadOK
    if (!isNaN(v[0])) state.roll      = v[0];                   // roll
    if (!isNaN(v[1])) state.pitch     = v[1];                   // pitch
    if (!isNaN(v[7])) state.yaw       = v[7];                   // yawGyro → yaw display
    if (!isNaN(v[2])) state.vibration = v[2];                   // vibG
    if (!isNaN(v[3])) state.thrust    = v[3];                   // loadKg → thrust
    if (!isNaN(v[4])) state.pressure  = v[4] / 100;            // Pa → hPa
    if (!isNaN(v[3])) state.load      = v[3];                   // loadKg → load
    // bmpOK (v[8]) and loadOK (v[9]) are status flags (0/1)
    state.bmp = parts.length > 9
      ? (parseInt(parts[9].trim()) ? 'OK' : 'FAIL')
      : '--';

  // ── FORMAT 3: KEY:VALUE pairs ───────────────────────────────────────────────
  } else if (parts.some(p => p.includes(':'))) {
    const obj = {};
    parts.forEach(p => {
      const idx = p.indexOf(':');
      if (idx < 0) return;
      obj[p.slice(0, idx).trim().toUpperCase()] = p.slice(idx + 1).trim();
    });
    if ('ROLL'     in obj) state.roll      = parseFloat(obj.ROLL)     || 0;
    if ('PITCH'    in obj) state.pitch     = parseFloat(obj.PITCH)    || 0;
    if ('YAW'      in obj) state.yaw       = parseFloat(obj.YAW)      || 0;
    if ('VIB'      in obj) state.vibration = parseFloat(obj.VIB)      || 0;
    if ('THRUST'   in obj) state.thrust    = parseFloat(obj.THRUST)   || 0;
    if ('PRESSURE' in obj) state.pressure  = parseFloat(obj.PRESSURE) || 0;
    if ('LOAD'     in obj) state.load      = parseFloat(obj.LOAD)     || 0;
    if ('BMP'      in obj) state.bmp       = obj.BMP;

  // ── FORMAT 2: Raw positional CSV (legacy fallback) ──────────────────────────
  } else {
    const v = parts.map(p => parseFloat(p.trim()));
    if (parts.length >= 1  && !isNaN(v[0]))  state.roll      = v[0];
    if (parts.length >= 2  && !isNaN(v[1]))  state.pitch     = v[1];
    if (parts.length >= 3  && !isNaN(v[2]))  state.yaw       = v[2];
    if (parts.length >= 4  && !isNaN(v[3]))  state.vibration = v[3];
    if (parts.length >= 5  && !isNaN(v[4]))  state.thrust    = v[4];
    if (parts.length >= 6  && !isNaN(v[5]))  state.pressure  = v[5];
    if (parts.length >= 7  && !isNaN(v[6]))  state.load      = v[6];
    if (parts.length >= 8)                   state.bmp       = parts[7].trim();
  }

  updateLiveData();
  pushHistory();

  if (state.logging) {
    state.logData.push({
      ts:        new Date().toISOString(),
      roll:      state.roll,
      pitch:     state.pitch,
      yaw:       state.yaw,
      vibration: state.vibration,
      thrust:    state.thrust,
      pressure:  state.pressure,
      load:      state.load,
      bmp:       state.bmp
    });
    updateLogInfo();
  }
}

function updateLiveData() {
  $('disp-roll').textContent    = state.roll.toFixed(1)  + '°';
  $('disp-pitch').textContent   = state.pitch.toFixed(1) + '°';
  $('disp-yaw').textContent     = state.yaw.toFixed(1)   + '°';
  $('val-roll').textContent     = state.roll.toFixed(1)  + '°';
  $('val-pitch').textContent    = state.pitch.toFixed(1) + '°';
  $('val-vib').textContent      = state.vibration.toFixed(4) + ' G';
  $('val-thrust').innerHTML     = state.thrust.toFixed(3) + ' <small>kg</small>';
  $('val-pressure').textContent = state.pressure ? state.pressure.toFixed(2) + ' hPa' : '--';
  $('val-load').textContent     = state.load     ? state.load.toFixed(3)     + ' kg'  : '--';
  $('val-bmp').textContent      = state.bmp;
  $('val-irate').textContent    = 'Live';
  $('badge-vib').textContent    = 'VIB: ' + state.vibration.toFixed(4);
  $('badge-thrust').textContent = 'THR: ' + state.thrust.toFixed(1) + ' kg';
}

function pushHistory() {
  state.rpHistory.roll.push(state.roll);       state.rpHistory.roll.shift();
  state.rpHistory.pitch.push(state.pitch);     state.rpHistory.pitch.shift();
  state.vtHistory.vib.push(state.vibration);   state.vtHistory.vib.shift();
  state.vtHistory.thrust.push(state.thrust);   state.vtHistory.thrust.shift();
}

// ════════════════════════════════════════════════════════════════
// ADI — Artificial Direction Indicator
// ════════════════════════════════════════════════════════════════
const ADI_SIZE   = 320;
const ADI_RADIUS = 150;
const LERP_SPEED = 0.12;

function lerpAngle(a, b, t) {
  let diff = b - a;
  while (diff >  180) diff -= 360;
  while (diff < -180) diff += 360;
  return a + diff * t;
}

function drawADI() {
  const ctx = adiCtx;
  const W   = ADI_SIZE;
  const cx  = W / 2, cy = W / 2, R = ADI_RADIUS;

  if (state.connected) {
    state.animRoll  = lerpAngle(state.animRoll,  state.roll,  LERP_SPEED);
    state.animPitch = state.animPitch + (state.pitch - state.animPitch) * LERP_SPEED;
  }

  const rollRad = (state.animRoll * Math.PI) / 180;
  const pitchPx = (state.animPitch / 90) * R;

  ctx.clearRect(0, 0, W, W);

  // Clip to circle
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();

  // Roll + pitch transform
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(rollRad);
  ctx.translate(0, pitchPx);

  // Sky
  const skyGrad = ctx.createLinearGradient(0, -R * 2.5, 0, 0);
  skyGrad.addColorStop(0,   '#0077ff');
  skyGrad.addColorStop(0.5, '#0073ff');
  skyGrad.addColorStop(1,   '#006dfc');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(-R * 2, -R * 2.5, R * 4, R * 2.5);

  // Ground
  const gndGrad = ctx.createLinearGradient(0, 0, 0, R * 2.5);
  gndGrad.addColorStop(0,   '#e78700');
  gndGrad.addColorStop(0.4, '#ff5e00');
  gndGrad.addColorStop(1,   '#ff5900');
  ctx.fillStyle = gndGrad;
  ctx.fillRect(-R * 2, 0, R * 4, R * 2.5);

  // Horizon line
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth   = 2;
  ctx.beginPath();
  ctx.moveTo(-R * 2, 0); ctx.lineTo(R * 2, 0);
  ctx.stroke();

  drawPitchLadder(ctx, R);
  ctx.restore();

  drawFixedOverlay(ctx, cx, cy, R, rollRad);
  ctx.restore();

  // NOT CONNECTED overlay
  if (!state.connected) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fill();
    ctx.fillStyle = 'rgba(55,65,81,0.7)';
    ctx.font      = 'bold 13px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('NOT CONNECTED', cx, cy + 4);
    ctx.restore();
  }

  // Bezel
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  const bz = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  bz.addColorStop(0, 'rgba(156,163,175,0.9)');
  bz.addColorStop(1, 'rgba(75,85,99,0.9)');
  ctx.strokeStyle = bz;
  ctx.lineWidth   = 5;
  ctx.stroke();
  ctx.restore();
}

function drawPitchLadder(ctx, R) {
  const steps = [-60, -45, -30, -20, -10, 10, 20, 30, 45, 60];
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.fillStyle   = 'rgba(255,255,255,0.85)';
  ctx.textAlign   = 'center';
  ctx.font        = 'bold 10px Arial, sans-serif';
  steps.forEach(deg => {
    const y    = -(deg / 90) * R;
    const half = deg % 30 === 0 ? 44 : (deg % 10 === 0 ? 26 : 18);
    ctx.lineWidth = deg % 10 === 0 ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(-half, y); ctx.lineTo(half, y);
    ctx.stroke();
    if (deg % 10 === 0) {
      ctx.fillText(Math.abs(deg), -half - 14, y + 4);
      ctx.fillText(Math.abs(deg),  half + 14, y + 4);
    }
  });
}

function drawFixedOverlay(ctx, cx, cy, R, rollRad) {
  ctx.save();
  ctx.translate(cx, cy);

  // Bank arc
  ctx.strokeStyle = 'rgba(100,116,139,0.5)';
  ctx.lineWidth   = 1;
  ctx.beginPath();
  ctx.arc(0, 0, R - 6, -Math.PI * 0.95, -Math.PI * 0.05);
  ctx.stroke();

  [-60, -45, -30, -20, -10, 10, 20, 30, 45, 60].forEach(a => {
    const r = (a * Math.PI) / 180 - Math.PI / 2;
    ctx.save();
    ctx.rotate(r);
    ctx.strokeStyle = 'rgba(100,116,139,0.7)';
    ctx.lineWidth   = a % 30 === 0 ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(0, -(R - 6));
    ctx.lineTo(0, -(R - 6 - (a % 30 === 0 ? 11 : 7)));
    ctx.stroke();
    ctx.restore();
  });

  // Bank pointer
  ctx.save();
  ctx.rotate(rollRad);
  ctx.fillStyle   = '#1e293b';
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth   = 0.8;
  ctx.beginPath();
  ctx.moveTo(0, -(R-7)); ctx.lineTo(-7, -(R-22)); ctx.lineTo(7, -(R-22));
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();

  // Aircraft symbol
  ctx.strokeStyle = '#1e293b'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-50, 4); ctx.lineTo(-16, 4); ctx.lineTo(-12, 0); ctx.stroke();
  ctx.beginPath(); ctx.moveTo( 50, 4); ctx.lineTo( 16, 4); ctx.lineTo( 12, 0); ctx.stroke();
  ctx.fillStyle = '#1e293b';
  ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 12); ctx.stroke();

  ctx.restore();
}

// ════════════════════════════════════════════════════════════════
// CHARTS — updated colors for light theme
// ════════════════════════════════════════════════════════════════
function resizeCanvas(canvas) {
  const rect = canvas.parentElement.getBoundingClientRect();
  const dpr  = window.devicePixelRatio || 1;
  canvas.width        = rect.width * dpr;
  canvas.height       = parseInt(canvas.getAttribute('height')) * dpr;
  canvas.style.width  = rect.width + 'px';
  canvas.style.height = canvas.getAttribute('height') + 'px';
  canvas.getContext('2d').scale(dpr, dpr);
}

function drawChart(canvas, datasets, connected) {
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const W   = canvas.width / dpr;
  const H   = canvas.height / dpr;
  const pad = { t: 8, r: 8, b: 24, l: 44 };
  const iW  = W - pad.l - pad.r;
  const iH  = H - pad.t - pad.b;

  ctx.clearRect(0, 0, W, H);

  // White background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  if (!connected) {
    ctx.fillStyle = '#9ca3af';
    ctx.font      = '14px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('No data — connect a device', W / 2, H / 2 + 4);
    return;
  }

  // Grid lines
  const gridY = 5;
  ctx.strokeStyle = '#f3f4f6';
  ctx.lineWidth   = 1;
  for (let i = 0; i <= gridY; i++) {
    const y = pad.t + (iH / gridY) * i;
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + iW, y); ctx.stroke();
  }

  // Gather values
  const allVals = datasets.flatMap(d => d.data.filter(v => v !== null));
  if (!allVals.length) return;

  let minV = Math.min(...allVals);
  let maxV = Math.max(...allVals);
  if (minV === maxV) { minV -= 1; maxV += 1; }
  const range = maxV - minV;

  // Y axis labels
  ctx.fillStyle = '#9ca3af';
  ctx.font      = '9px Share Tech Mono, monospace';
  ctx.textAlign = 'right';
  for (let i = 0; i <= gridY; i++) {
    const v = maxV - (range / gridY) * i;
    const y = pad.t + (iH / gridY) * i;
    ctx.fillText(v.toFixed(1), pad.l - 4, y + 3);
  }

  // Lines
  datasets.forEach(({ data, color }) => {
    const n = data.length;
    ctx.strokeStyle = color; ctx.lineWidth = 1.8;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    let drawing = false;
    ctx.beginPath();
    data.forEach((v, i) => {
      if (v === null) { drawing = false; return; }
      const x = pad.l + (i / (n - 1)) * iW;
      const y = pad.t + iH - ((v - minV) / range) * iH;
      if (!drawing) { ctx.moveTo(x, y); drawing = true; } else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Fill
    ctx.save();
    ctx.globalAlpha = 0.08;
    ctx.fillStyle   = color;
    ctx.lineTo(pad.l + iW, pad.t + iH);
    ctx.lineTo(pad.l,      pad.t + iH);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });
}

function renderCharts() {
  drawChart(rpCanvas, [
    { data: state.rpHistory.roll,   color: '#2563eb' },
    { data: state.rpHistory.pitch,  color: '#db2777' }
  ], state.connected);

  drawChart(vtCanvas, [
    { data: state.vtHistory.vib,    color: '#d97706' },
    { data: state.vtHistory.thrust, color: '#16a34a' }
  ], state.connected);
}

// ════════════════════════════════════════════════════════════════
// DATA LOGGING
// ════════════════════════════════════════════════════════════════
$('btn-start-log').addEventListener('click', () => {
  if (!state.connected) { alert('Connect to a device first.'); return; }
  state.logging = true;
  state.logData = [];
  $('log-status').textContent = '● Logging...';
  $('log-status').className   = 'log-status active';
  updateLogInfo();
});

$('btn-stop-log').addEventListener('click', () => {
  state.logging = false;
  $('log-status').textContent = '● Not Logging';
  $('log-status').className   = 'log-status';
  updateLogInfo();
});

$('btn-download-csv').addEventListener('click', () => {
  if (!state.logData.length) { alert('No data to download.'); return; }
  const headers = ['ts','roll','pitch','yaw','vibration','thrust','pressure','load','bmp'];
  const csv     = [headers.join(','), ...state.logData.map(r => headers.map(h => r[h]).join(','))].join('\n');
  const a = Object.assign(document.createElement('a'), {
    href:     URL.createObjectURL(new Blob([csv], { type: 'text/csv' })),
    download: `drone2dof_${new Date().toISOString().replace(/[:.]/g,'-')}.csv`
  });
  a.click();
});

function updateLogInfo() {
  $('log-info').textContent = state.logData.length + ' records collected';
}

// ════════════════════════════════════════════════════════════════
// MAIN LOOP
// ════════════════════════════════════════════════════════════════
function loop() {
  drawADI();
  renderCharts();
  requestAnimationFrame(loop);
}

window.addEventListener('load', () => {
  resizeCanvas(rpCanvas);
  resizeCanvas(vtCanvas);
  if (api) refreshPorts();
  loop();
});

window.addEventListener('resize', () => {
  resizeCanvas(rpCanvas);
  resizeCanvas(vtCanvas);
});