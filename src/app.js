import {
  GATE_DEFS,
  PRESET_CIRCUITS,
  cAbs2,
  cArg,
  getBasisLabels,
  getBlochVector,
  getProbabilities,
  sampleMeasurements,
  simulateCircuit,
} from './quantum.js';
import { BlochRenderer } from './bloch.js';
import { t } from './i18n.js';

const SINGLE_GATES = ['H', 'X', 'Y', 'Z', 'S', 'T', 'I'];
const ROTATION_GATES = ['RX', 'RY', 'RZ'];
const TWO_GATES = ['CNOT', 'CZ', 'SWAP'];

const state = {
  lang: 'en',
  numQubits: 2,
  // Each column is an array of operations on disjoint qubits.
  columns: [],
  selectedGate: 'H',
  angleDeg: 90,
  pendingTwoQubit: null, // { col, firstQubit }
  activeStep: 0,
  selectedBlochQubit: 0,
  hideZero: false,
  shots: 1000,
  lastCounts: null,
  lastSingleShot: null,
};

const el = {
  title: document.getElementById('app-title'),
  subtitle: document.getElementById('app-subtitle'),
  lblQubits: document.getElementById('lbl-qubits'),
  lblPresets: document.getElementById('lbl-presets'),
  presetSelect: document.getElementById('preset-select'),
  btnClear: document.getElementById('btn-clear'),
  lblSingle: document.getElementById('lbl-single-qubit'),
  lblRotations: document.getElementById('lbl-rotations'),
  lblTwo: document.getElementById('lbl-two-qubit'),
  lblAngle: document.getElementById('lbl-angle'),
  angleSlider: document.getElementById('angle-slider'),
  angleReadout: document.getElementById('angle-readout'),
  singleGates: document.getElementById('single-gates'),
  rotationGates: document.getElementById('rotation-gates'),
  twoGates: document.getElementById('two-gates'),
  paletteHint: document.getElementById('palette-hint'),
  lblCircuitTitle: document.getElementById('lbl-circuit-title'),
  lblCircuitSub: document.getElementById('lbl-circuit-sub'),
  lblStep: document.getElementById('lbl-step'),
  stepSlider: document.getElementById('step-slider'),
  btnStepAll: document.getElementById('btn-step-all'),
  circuitGrid: document.getElementById('circuit-grid'),
  lblProbTitle: document.getElementById('lbl-probabilities-title'),
  lblHideZero: document.getElementById('lbl-hide-zero'),
  toggleHideZero: document.getElementById('toggle-hide-zero'),
  stateBars: document.getElementById('state-bars'),
  lblBlochTitle: document.getElementById('lbl-bloch-title'),
  lblBlochDrag: document.getElementById('lbl-bloch-drag'),
  blochQubitTabs: document.getElementById('bloch-qubit-tabs'),
  blochCanvas: document.getElementById('bloch-canvas'),
  blochStats: document.getElementById('bloch-stats'),
  lblMeasurementTitle: document.getElementById('lbl-measurement-title'),
  lblShots: document.getElementById('lbl-shots'),
  shotsSelect: document.getElementById('shots-select'),
  btnRunShots: document.getElementById('btn-run-shots'),
  btnMeasureOnce: document.getElementById('btn-measure-once'),
  singleOutcomeBanner: document.getElementById('single-outcome-banner'),
  measurementBars: document.getElementById('measurement-bars'),
};

const blochRenderer = new BlochRenderer(el.blochCanvas);

function formatAngleLabel(deg) {
  const map = {
    '-180': '-π (-180°)',
    '-135': '-3π/4 (-135°)',
    '-90': '-π/2 (-90°)',
    '-45': '-π/4 (-45°)',
    '0': '0 (0°)',
    '45': 'π/4 (45°)',
    '90': 'π/2 (90°)',
    '135': '3π/4 (135°)',
    '180': 'π (180°)',
  };
  return map[String(deg)] || `${deg}°`;
}

function formatComplex(c) {
  const re = Math.abs(c.re) < 1e-6 ? 0 : c.re;
  const im = Math.abs(c.im) < 1e-6 ? 0 : c.im;
  if (im === 0) return re.toFixed(3);
  if (re === 0) return `${im.toFixed(3)}i`;
  const sign = im >= 0 ? '+' : '-';
  return `${re.toFixed(2)}${sign}${Math.abs(im).toFixed(2)}i`;
}

function formatPhase(amp) {
  const prob = cAbs2(amp);
  if (prob < 1e-6) return '';
  let deg = Math.round((cArg(amp) * 180) / Math.PI);
  if (deg === -180) deg = 180;
  if (Object.is(deg, -0)) deg = 0;
  return `∠${deg}°`;
}

function trimTrailingEmptyColumns() {
  while (state.columns.length > 0 && state.columns[state.columns.length - 1].length === 0) {
    state.columns.pop();
  }
}

function getFlattenedOps(maxCols = state.activeStep) {
  const ops = [];
  const limit = Math.min(maxCols, state.columns.length);
  for (let c = 0; c < limit; c++) {
    for (const op of state.columns[c]) {
      ops.push(op);
    }
  }
  return ops;
}

function getColumnCount() {
  return Math.max(6, state.columns.length + 1);
}

function getSlotStatus(colIdx, qubit) {
  const colOps = state.columns[colIdx] || [];
  for (let idx = 0; idx < colOps.length; idx++) {
    const op = colOps[idx];
    if (op.control === undefined) {
      if (op.target === qubit) {
        return { kind: 'single', op, opIndex: idx };
      }
    } else {
      const minQ = Math.min(op.control, op.target);
      const maxQ = Math.max(op.control, op.target);
      if (op.control === qubit) {
        return { kind: 'control', op, opIndex: idx };
      }
      if (op.target === qubit) {
        return { kind: 'target', op, opIndex: idx };
      }
      if (qubit > minQ && qubit < maxQ) {
        return { kind: 'span', op, opIndex: idx };
      }
    }
  }
  return { kind: 'empty' };
}

function canPlaceTwoQubit(colIdx, qA, qB) {
  const minQ = Math.min(qA, qB);
  const maxQ = Math.max(qA, qB);
  for (let q = minQ; q <= maxQ; q++) {
    if (getSlotStatus(colIdx, q).kind !== 'empty') {
      return false;
    }
  }
  return true;
}

function setActiveToEnd() {
  trimTrailingEmptyColumns();
  state.activeStep = state.columns.length;
}

function loadPreset(presetId) {
  const preset = PRESET_CIRCUITS.find((p) => p.id === presetId);
  if (!preset) return;

  state.numQubits = preset.numQubits;
  state.columns = preset.operations.map((op) => [{ ...op }]);
  state.pendingTwoQubit = null;
  state.selectedBlochQubit = 0;
  state.lastSingleShot = null;
  setActiveToEnd();
  if (state.numQubits === 1 && TWO_GATES.includes(state.selectedGate)) {
    state.selectedGate = 'H';
  }
  runShots();
  renderAll();
}

function handleSlotClick(colIdx, qubit) {
  const status = getSlotStatus(colIdx, qubit);

  // Clicking any occupied gate removes it (and clears pending 2-qubit selection).
  if (status.kind === 'single' || status.kind === 'control' || status.kind === 'target') {
    state.columns[colIdx].splice(status.opIndex, 1);
    state.pendingTwoQubit = null;
    state.lastSingleShot = null;
    setActiveToEnd();
    runShots();
    renderAll();
    return;
  }

  if (status.kind === 'span') {
    return;
  }

  const def = GATE_DEFS[state.selectedGate];
  if (!def) return;

  while (state.columns.length <= colIdx) {
    state.columns.push([]);
  }

  if (def.type === 'single') {
    state.pendingTwoQubit = null;
    const op = { gate: state.selectedGate, target: qubit };
    if (def.parametric) {
      op.angle = (state.angleDeg * Math.PI) / 180;
    }
    state.columns[colIdx].push(op);
    state.lastSingleShot = null;
    setActiveToEnd();
    runShots();
    renderAll();
    return;
  }

  // Two-qubit gate flow
  if (!state.pendingTwoQubit || state.pendingTwoQubit.col !== colIdx) {
    state.pendingTwoQubit = { col: colIdx, firstQubit: qubit };
    renderAll();
    return;
  }

  if (state.pendingTwoQubit.firstQubit === qubit) {
    state.pendingTwoQubit = null;
    renderAll();
    return;
  }

  const firstQ = state.pendingTwoQubit.firstQubit;
  if (!canPlaceTwoQubit(colIdx, firstQ, qubit)) {
    // Move to a fresh column at the end if qubits span across an existing gate.
    const freshCol = state.columns.length;
    state.columns.push([{ gate: state.selectedGate, control: firstQ, target: qubit }]);
    state.pendingTwoQubit = null;
    state.lastSingleShot = null;
    setActiveToEnd();
    runShots();
    renderAll();
    return;
  }

  state.columns[colIdx].push({
    gate: state.selectedGate,
    control: firstQ,
    target: qubit,
  });
  state.pendingTwoQubit = null;
  state.lastSingleShot = null;
  setActiveToEnd();
  runShots();
  renderAll();
}

function getCurrentStatevector() {
  const ops = getFlattenedOps(state.activeStep);
  return simulateCircuit(state.numQubits, ops);
}

function runShots() {
  const sv = getCurrentStatevector();
  state.lastCounts = sampleMeasurements(sv, state.shots);
}

function measureOnce() {
  const sv = getCurrentStatevector();
  const counts = sampleMeasurements(sv, 1);
  const idx = counts.findIndex((c) => c === 1);
  const labels = getBasisLabels(state.numQubits);
  state.lastSingleShot = labels[idx];
  renderMeasurements();
}

function renderPalette() {
  const makeButtons = (container, gates) => {
    container.innerHTML = '';
    for (const g of gates) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gate-btn';
      if (state.selectedGate === g) btn.classList.add('selected');
      if (TWO_GATES.includes(g) && state.numQubits < 2) {
        btn.disabled = true;
      }
      btn.textContent = g;
      btn.title = t(state.lang, 'gateDesc')[g] || g;
      btn.addEventListener('click', () => {
        state.selectedGate = g;
        state.pendingTwoQubit = null;
        renderPalette();
        renderCircuit();
      });
      container.appendChild(btn);
    }
  };

  makeButtons(el.singleGates, SINGLE_GATES);
  makeButtons(el.rotationGates, ROTATION_GATES);
  makeButtons(el.twoGates, TWO_GATES);

  const gateDesc = t(state.lang, 'gateDesc')[state.selectedGate] || '';
  let actionHint = '';
  if (TWO_GATES.includes(state.selectedGate)) {
    if (state.pendingTwoQubit) {
      const key = state.selectedGate === 'SWAP' ? 'clickHintSwapStep2' : 'clickHintTwoStep2';
      actionHint = t(state.lang, key, { col: state.pendingTwoQubit.col + 1 });
    } else {
      const key = state.selectedGate === 'SWAP' ? 'clickHintSwapStep1' : 'clickHintTwoStep1';
      actionHint = t(state.lang, key, { gate: state.selectedGate });
    }
  } else {
    actionHint = t(state.lang, 'clickHintSingle', { gate: state.selectedGate });
  }
  el.paletteHint.textContent = `${gateDesc} — ${actionHint}`;
}

function renderCircuit() {
  const totalCols = getColumnCount();
  el.circuitGrid.innerHTML = '';

  // Step slider
  el.stepSlider.max = String(state.columns.length);
  el.stepSlider.value = String(state.activeStep);
  el.lblStep.textContent = `${t(state.lang, 'step')} ${state.activeStep} / ${state.columns.length}`;

  for (let q = 0; q < state.numQubits; q++) {
    const row = document.createElement('div');
    row.className = 'wire-row';

    const label = document.createElement('div');
    label.className = 'wire-label';
    label.textContent = `q${q} |0⟩`;
    row.appendChild(label);

    const slots = document.createElement('div');
    slots.className = 'wire-slots';

    for (let c = 0; c < totalCols; c++) {
      const status = getSlotStatus(c, q);
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'slot-cell';
      cell.dataset.col = String(c);
      cell.dataset.qubit = String(q);

      if (c >= state.activeStep && status.kind !== 'empty') {
        cell.classList.add('inactive-step');
      }

      if (
        state.pendingTwoQubit &&
        state.pendingTwoQubit.col === c &&
        state.pendingTwoQubit.firstQubit === q
      ) {
        cell.classList.add('pending-control');
        cell.textContent = state.selectedGate === 'SWAP' ? '×?' : '●?';
      } else if (status.kind === 'single') {
        const op = status.op;
        cell.classList.add(GATE_DEFS[op.gate].parametric ? 'filled-rot' : 'filled');
        if (GATE_DEFS[op.gate].parametric) {
          const deg = Math.round((op.angle * 180) / Math.PI);
          cell.innerHTML = `<span>${op.gate}<span class="gate-sub">${deg}°</span></span>`;
        } else {
          cell.textContent = op.gate;
        }
      } else if (status.kind === 'control') {
        cell.classList.add('filled-two');
        cell.textContent = status.op.gate === 'SWAP' ? '×' : '●';
      } else if (status.kind === 'target') {
        cell.classList.add('filled-two');
        if (status.op.gate === 'CNOT') cell.textContent = '⊕';
        else if (status.op.gate === 'CZ') cell.textContent = '●';
        else cell.textContent = '×';
      } else if (status.kind === 'span') {
        cell.classList.add('blocked');
        cell.disabled = true;
      }

      cell.addEventListener('click', () => handleSlotClick(c, q));
      slots.appendChild(cell);
    }

    row.appendChild(slots);
    el.circuitGrid.appendChild(row);
  }

  // Draw vertical connector lines for 2-qubit gates
  requestAnimationFrame(() => {
    const gridRect = el.circuitGrid.getBoundingClientRect();
    for (let c = 0; c < state.columns.length; c++) {
      for (const op of state.columns[c]) {
        if (op.control === undefined) continue;
        const minQ = Math.min(op.control, op.target);
        const maxQ = Math.max(op.control, op.target);
        const topCell = el.circuitGrid.querySelector(
          `.slot-cell[data-col="${c}"][data-qubit="${minQ}"]`
        );
        const botCell = el.circuitGrid.querySelector(
          `.slot-cell[data-col="${c}"][data-qubit="${maxQ}"]`
        );
        if (!topCell || !botCell) continue;
        const topRect = topCell.getBoundingClientRect();
        const botRect = botCell.getBoundingClientRect();

        const line = document.createElement('div');
        line.className = 'connector-line';
        const left = topRect.left - gridRect.left + topRect.width / 2 - 1;
        const top = topRect.top - gridRect.top + topRect.height / 2;
        const height = botRect.top - topRect.top;
        line.style.left = `${left}px`;
        line.style.top = `${top}px`;
        line.style.height = `${height}px`;
        if (c >= state.activeStep) {
          line.style.opacity = '0.35';
        }
        el.circuitGrid.appendChild(line);
      }
    }
  });
}

function renderStateBars() {
  const sv = getCurrentStatevector();
  const probs = getProbabilities(sv);
  const labels = getBasisLabels(state.numQubits);
  el.stateBars.innerHTML = '';

  for (let i = 0; i < labels.length; i++) {
    const p = probs[i];
    if (state.hideZero && p < 1e-6) continue;

    const row = document.createElement('div');
    row.className = 'bar-row';

    const basis = document.createElement('div');
    basis.className = 'bar-basis';
    basis.textContent = `|${labels[i]}⟩`;

    const track = document.createElement('div');
    track.className = 'bar-track';

    const fill = document.createElement('div');
    fill.className = 'bar-fill';
    fill.style.width = `${(p * 100).toFixed(2)}%`;
    track.appendChild(fill);

    const phase = formatPhase(sv[i]);
    const meta = document.createElement('div');
    meta.className = 'bar-meta';
    meta.textContent = phase
      ? `${(p * 100).toFixed(1)}% · ${formatComplex(sv[i])} · ${phase}`
      : `${(p * 100).toFixed(1)}% · ${formatComplex(sv[i])}`;

    row.appendChild(basis);
    row.appendChild(track);
    row.appendChild(meta);
    el.stateBars.appendChild(row);
  }
}

function renderBloch() {
  if (state.selectedBlochQubit >= state.numQubits) {
    state.selectedBlochQubit = 0;
  }

  el.blochQubitTabs.innerHTML = '';
  for (let q = 0; q < state.numQubits; q++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = `q${q}`;
    if (q === state.selectedBlochQubit) btn.classList.add('active');
    btn.addEventListener('click', () => {
      state.selectedBlochQubit = q;
      renderBloch();
    });
    el.blochQubitTabs.appendChild(btn);
  }

  const sv = getCurrentStatevector();
  const vec = getBlochVector(sv, state.numQubits, state.selectedBlochQubit);
  blochRenderer.setVector(vec);

  const isEntangled = vec.purity < 0.99;
  el.blochStats.innerHTML = `
    <div class="stat-card">
      <div class="stat-row"><span>x</span><span>${vec.x.toFixed(3)}</span></div>
      <div class="stat-row"><span>y</span><span>${vec.y.toFixed(3)}</span></div>
      <div class="stat-row"><span>z</span><span>${vec.z.toFixed(3)}</span></div>
      <div class="stat-row"><span>${t(state.lang, 'purityLabel')}</span><span>${vec.purity.toFixed(3)}</span></div>
    </div>
    <div class="stat-note">${t(state.lang, isEntangled ? 'entangledNote' : 'pureNote')}</div>
  `;
}

function renderMeasurements() {
  if (!state.lastCounts || state.lastCounts.length !== 1 << state.numQubits) {
    runShots();
  }

  if (state.lastSingleShot !== null) {
    el.singleOutcomeBanner.textContent = t(state.lang, 'singleOutcome', {
      state: state.lastSingleShot,
    });
    el.singleOutcomeBanner.classList.remove('hidden');
  } else {
    el.singleOutcomeBanner.classList.add('hidden');
  }

  const labels = getBasisLabels(state.numQubits);
  const counts = state.lastCounts;
  const total = counts.reduce((a, b) => a + b, 0) || 1;
  el.measurementBars.innerHTML = '';

  for (let i = 0; i < labels.length; i++) {
    const count = counts[i];
    if (state.hideZero && count === 0) continue;

    const pct = (count / total) * 100;
    const row = document.createElement('div');
    row.className = 'bar-row';

    const basis = document.createElement('div');
    basis.className = 'bar-basis';
    basis.textContent = `|${labels[i]}⟩`;

    const track = document.createElement('div');
    track.className = 'bar-track';

    const fill = document.createElement('div');
    fill.className = 'bar-fill measurement-fill';
    fill.style.width = `${pct.toFixed(2)}%`;
    track.appendChild(fill);

    const meta = document.createElement('div');
    meta.className = 'bar-meta';
    meta.textContent = `${count} (${pct.toFixed(1)}%)`;

    row.appendChild(basis);
    row.appendChild(track);
    row.appendChild(meta);
    el.measurementBars.appendChild(row);
  }
}

function renderTexts() {
  el.title.textContent = t(state.lang, 'title');
  el.subtitle.textContent = t(state.lang, 'subtitle');
  el.lblQubits.textContent = t(state.lang, 'qubits');
  el.lblPresets.textContent = t(state.lang, 'presets');
  el.btnClear.textContent = t(state.lang, 'clear');
  el.lblSingle.textContent = t(state.lang, 'singleQubit');
  el.lblRotations.textContent = t(state.lang, 'rotations');
  el.lblTwo.textContent = t(state.lang, 'twoQubit');
  el.lblAngle.textContent = t(state.lang, 'angle');
  el.lblCircuitTitle.textContent = t(state.lang, 'circuitTitle');
  el.lblCircuitSub.textContent = t(state.lang, 'circuitSub');
  el.btnStepAll.textContent = t(state.lang, 'allSteps');
  el.lblProbTitle.textContent = t(state.lang, 'probabilitiesTitle');
  el.lblHideZero.textContent = t(state.lang, 'hideZero');
  el.lblBlochTitle.textContent = t(state.lang, 'blochTitle');
  el.lblBlochDrag.textContent = t(state.lang, 'blochDrag');
  el.lblMeasurementTitle.textContent = t(state.lang, 'measurementTitle');
  el.lblShots.textContent = t(state.lang, 'shots');
  el.btnRunShots.textContent = t(state.lang, 'runShots');
  el.btnMeasureOnce.textContent = t(state.lang, 'measureOnce');

  // Rebuild preset options
  const prev = el.presetSelect.value;
  el.presetSelect.innerHTML = `<option value="">${t(state.lang, 'presetNone')}</option>`;
  const names = t(state.lang, 'presetNames');
  for (const p of PRESET_CIRCUITS) {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = names[p.id] || p.id;
    el.presetSelect.appendChild(opt);
  }
  el.presetSelect.value = prev;

  // Sync topbar segmented buttons
  document.querySelectorAll('#qubit-selector button').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.qubits) === state.numQubits);
  });
  document.querySelectorAll('#lang-selector button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.lang === state.lang);
  });
}

function renderAll() {
  renderTexts();
  renderPalette();
  renderCircuit();
  renderStateBars();
  renderBloch();
  renderMeasurements();
}

function bindEvents() {
  document.querySelectorAll('#qubit-selector button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const n = Number(btn.dataset.qubits);
      if (n === state.numQubits) return;
      state.numQubits = n;
      state.columns = [];
      state.pendingTwoQubit = null;
      state.selectedBlochQubit = 0;
      state.lastSingleShot = null;
      el.presetSelect.value = '';
      if (n === 1 && TWO_GATES.includes(state.selectedGate)) {
        state.selectedGate = 'H';
      }
      setActiveToEnd();
      runShots();
      renderAll();
    });
  });

  document.querySelectorAll('#lang-selector button').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.lang = btn.dataset.lang;
      renderAll();
    });
  });

  el.presetSelect.addEventListener('change', (e) => {
    if (e.target.value) {
      loadPreset(e.target.value);
    }
  });

  el.btnClear.addEventListener('click', () => {
    state.columns = [];
    state.pendingTwoQubit = null;
    state.lastSingleShot = null;
    el.presetSelect.value = '';
    setActiveToEnd();
    runShots();
    renderAll();
  });

  el.angleSlider.addEventListener('input', (e) => {
    state.angleDeg = Number(e.target.value);
    el.angleReadout.textContent = formatAngleLabel(state.angleDeg);
  });

  el.stepSlider.addEventListener('input', (e) => {
    state.activeStep = Number(e.target.value);
    state.lastSingleShot = null;
    runShots();
    renderCircuit();
    renderStateBars();
    renderBloch();
    renderMeasurements();
  });

  el.btnStepAll.addEventListener('click', () => {
    state.activeStep = state.columns.length;
    state.lastSingleShot = null;
    runShots();
    renderCircuit();
    renderStateBars();
    renderBloch();
    renderMeasurements();
  });

  el.toggleHideZero.addEventListener('change', (e) => {
    state.hideZero = e.target.checked;
    renderStateBars();
    renderMeasurements();
  });

  el.shotsSelect.addEventListener('change', (e) => {
    state.shots = Number(e.target.value);
    runShots();
    renderMeasurements();
  });

  el.btnRunShots.addEventListener('click', () => {
    state.lastSingleShot = null;
    runShots();
    renderMeasurements();
  });

  el.btnMeasureOnce.addEventListener('click', measureOnce);

  window.addEventListener('resize', () => blochRenderer.draw());
}

// Initialize with the Bell State preset so the playground shows something interesting right away.
bindEvents();
el.angleReadout.textContent = formatAngleLabel(state.angleDeg);
loadPreset('bell');
el.presetSelect.value = 'bell';
