// Core statevector quantum simulator engine.
// Qubit indexing uses big-endian order: q0 is the most significant bit,
// so basis index i corresponds to |q0 q1 ... q_{n-1}>.

export function complex(re = 0, im = 0) {
  return { re, im };
}

export function cAdd(a, b) {
  return { re: a.re + b.re, im: a.im + b.im };
}

export function cSub(a, b) {
  return { re: a.re - b.re, im: a.im - b.im };
}

export function cMul(a, b) {
  return {
    re: a.re * b.re - a.im * b.im,
    im: a.re * b.im + a.im * b.re,
  };
}

export function cConj(a) {
  return { re: a.re, im: -a.im };
}

export function cAbs2(a) {
  return a.re * a.re + a.im * a.im;
}

export function cArg(a) {
  return Math.atan2(a.im, a.re);
}

const SQRT1_2 = Math.SQRT1_2;

export const GATE_DEFS = {
  I: {
    name: 'Identity',
    type: 'single',
    matrix: () => [
      [complex(1, 0), complex(0, 0)],
      [complex(0, 0), complex(1, 0)],
    ],
  },
  H: {
    name: 'Hadamard',
    type: 'single',
    matrix: () => [
      [complex(SQRT1_2, 0), complex(SQRT1_2, 0)],
      [complex(SQRT1_2, 0), complex(-SQRT1_2, 0)],
    ],
  },
  X: {
    name: 'Pauli-X',
    type: 'single',
    matrix: () => [
      [complex(0, 0), complex(1, 0)],
      [complex(1, 0), complex(0, 0)],
    ],
  },
  Y: {
    name: 'Pauli-Y',
    type: 'single',
    matrix: () => [
      [complex(0, 0), complex(0, -1)],
      [complex(0, 1), complex(0, 0)],
    ],
  },
  Z: {
    name: 'Pauli-Z',
    type: 'single',
    matrix: () => [
      [complex(1, 0), complex(0, 0)],
      [complex(0, 0), complex(-1, 0)],
    ],
  },
  S: {
    name: 'Phase (S)',
    type: 'single',
    matrix: () => [
      [complex(1, 0), complex(0, 0)],
      [complex(0, 0), complex(0, 1)],
    ],
  },
  T: {
    name: 'T Gate',
    type: 'single',
    matrix: () => [
      [complex(1, 0), complex(0, 0)],
      [complex(0, 0), complex(SQRT1_2, SQRT1_2)],
    ],
  },
  RX: {
    name: 'Rotate X',
    type: 'single',
    parametric: true,
    matrix: (theta = Math.PI / 2) => {
      const c = Math.cos(theta / 2);
      const s = Math.sin(theta / 2);
      return [
        [complex(c, 0), complex(0, -s)],
        [complex(0, -s), complex(c, 0)],
      ];
    },
  },
  RY: {
    name: 'Rotate Y',
    type: 'single',
    parametric: true,
    matrix: (theta = Math.PI / 2) => {
      const c = Math.cos(theta / 2);
      const s = Math.sin(theta / 2);
      return [
        [complex(c, 0), complex(-s, 0)],
        [complex(s, 0), complex(c, 0)],
      ];
    },
  },
  RZ: {
    name: 'Rotate Z',
    type: 'single',
    parametric: true,
    matrix: (theta = Math.PI / 2) => {
      const c = Math.cos(theta / 2);
      const s = Math.sin(theta / 2);
      return [
        [complex(c, -s), complex(0, 0)],
        [complex(0, 0), complex(c, s)],
      ];
    },
  },
  CNOT: {
    name: 'CNOT',
    type: 'two',
  },
  CZ: {
    name: 'Controlled-Z',
    type: 'two',
  },
  SWAP: {
    name: 'SWAP',
    type: 'two',
  },
};

export function createZeroState(numQubits) {
  if (numQubits < 1 || numQubits > 4) {
    throw new Error('numQubits must be between 1 and 4');
  }
  const dim = 1 << numQubits;
  const state = Array.from({ length: dim }, () => complex(0, 0));
  state[0] = complex(1, 0);
  return state;
}

export function applySingleQubitGate(state, numQubits, target, matrix) {
  if (target < 0 || target >= numQubits) {
    throw new Error(`Invalid target qubit: ${target}`);
  }
  const dim = state.length;
  const next = state.map((c) => ({ ...c }));
  const bitMask = 1 << (numQubits - 1 - target);

  const [[u00, u01], [u10, u11]] = matrix;

  for (let i = 0; i < dim; i++) {
    if ((i & bitMask) === 0) {
      const j = i | bitMask;
      const a0 = state[i];
      const a1 = state[j];
      next[i] = cAdd(cMul(u00, a0), cMul(u01, a1));
      next[j] = cAdd(cMul(u10, a0), cMul(u11, a1));
    }
  }
  return next;
}

export function applyCNOT(state, numQubits, control, target) {
  if (control === target || control < 0 || target < 0 || control >= numQubits || target >= numQubits) {
    throw new Error('Invalid control or target qubit for CNOT');
  }
  const dim = state.length;
  const next = state.map((c) => ({ ...c }));
  const controlMask = 1 << (numQubits - 1 - control);
  const targetMask = 1 << (numQubits - 1 - target);

  for (let i = 0; i < dim; i++) {
    if ((i & controlMask) !== 0 && (i & targetMask) === 0) {
      const j = i | targetMask;
      next[i] = { ...state[j] };
      next[j] = { ...state[i] };
    }
  }
  return next;
}

export function applyCZ(state, numQubits, control, target) {
  if (control === target || control < 0 || target < 0 || control >= numQubits || target >= numQubits) {
    throw new Error('Invalid control or target qubit for CZ');
  }
  const dim = state.length;
  const next = state.map((c) => ({ ...c }));
  const controlMask = 1 << (numQubits - 1 - control);
  const targetMask = 1 << (numQubits - 1 - target);

  for (let i = 0; i < dim; i++) {
    if ((i & controlMask) !== 0 && (i & targetMask) !== 0) {
      next[i] = complex(-state[i].re, -state[i].im);
    }
  }
  return next;
}

export function applySWAP(state, numQubits, qA, qB) {
  if (qA === qB || qA < 0 || qB < 0 || qA >= numQubits || qB >= numQubits) {
    throw new Error('Invalid qubit indices for SWAP');
  }
  const dim = state.length;
  const next = state.map((c) => ({ ...c }));
  const maskA = 1 << (numQubits - 1 - qA);
  const maskB = 1 << (numQubits - 1 - qB);

  for (let i = 0; i < dim; i++) {
    const bitA = (i & maskA) !== 0;
    const bitB = (i & maskB) !== 0;
    if (!bitA && bitB) {
      const j = (i | maskA) & ~maskB;
      next[i] = { ...state[j] };
      next[j] = { ...state[i] };
    }
  }
  return next;
}

export function applyOperation(state, numQubits, op) {
  const def = GATE_DEFS[op.gate];
  if (!def) {
    throw new Error(`Unknown gate: ${op.gate}`);
  }
  if (def.type === 'single') {
    const matrix = def.matrix(op.angle);
    return applySingleQubitGate(state, numQubits, op.target, matrix);
  }
  if (op.gate === 'CNOT') {
    return applyCNOT(state, numQubits, op.control, op.target);
  }
  if (op.gate === 'CZ') {
    return applyCZ(state, numQubits, op.control, op.target);
  }
  if (op.gate === 'SWAP') {
    return applySWAP(state, numQubits, op.control, op.target);
  }
  throw new Error(`Unsupported operation: ${op.gate}`);
}

export function simulateCircuit(numQubits, operations, maxSteps = operations.length) {
  let state = createZeroState(numQubits);
  const limit = Math.min(maxSteps, operations.length);
  for (let idx = 0; idx < limit; idx++) {
    state = applyOperation(state, numQubits, operations[idx]);
  }
  return state;
}

export function getProbabilities(state) {
  return state.map(cAbs2);
}

export function getBasisLabels(numQubits) {
  const dim = 1 << numQubits;
  const labels = [];
  for (let i = 0; i < dim; i++) {
    labels.push(i.toString(2).padStart(numQubits, '0'));
  }
  return labels;
}

export function getBlochVector(state, numQubits, qubit) {
  if (qubit < 0 || qubit >= numQubits) {
    throw new Error(`Invalid qubit index: ${qubit}`);
  }
  const dim = state.length;
  const bitMask = 1 << (numQubits - 1 - qubit);

  let rho00 = 0;
  let rho11 = 0;
  let rho01 = complex(0, 0);

  for (let i = 0; i < dim; i++) {
    if ((i & bitMask) === 0) {
      const j = i | bitMask;
      rho00 += cAbs2(state[i]);
      rho11 += cAbs2(state[j]);
      rho01 = cAdd(rho01, cMul(state[i], cConj(state[j])));
    }
  }

  const x = 2 * rho01.re;
  const y = -2 * rho01.im;
  const z = rho00 - rho11;
  const purity = Math.sqrt(x * x + y * y + z * z);

  return {
    x: Math.abs(x) < 1e-12 ? 0 : x,
    y: Math.abs(y) < 1e-12 ? 0 : y,
    z: Math.abs(z) < 1e-12 ? 0 : z,
    purity: Math.abs(purity) < 1e-12 ? 0 : Math.min(1, purity),
  };
}

export function sampleMeasurements(state, shots = 1000, rng = Math.random) {
  const probs = getProbabilities(state);
  const counts = new Array(probs.length).fill(0);
  const cdf = new Array(probs.length);
  let acc = 0;
  for (let i = 0; i < probs.length; i++) {
    acc += probs[i];
    cdf[i] = acc;
  }
  cdf[cdf.length - 1] = 1;

  for (let s = 0; s < shots; s++) {
    const r = rng();
    let idx = 0;
    while (idx < cdf.length - 1 && r > cdf[idx]) {
      idx++;
    }
    counts[idx]++;
  }
  return counts;
}

export const PRESET_CIRCUITS = [
  {
    id: 'coin',
    numQubits: 1,
    operations: [{ gate: 'H', target: 0 }],
  },
  {
    id: 'bell',
    numQubits: 2,
    operations: [
      { gate: 'H', target: 0 },
      { gate: 'CNOT', control: 0, target: 1 },
    ],
  },
  {
    id: 'ghz',
    numQubits: 3,
    operations: [
      { gate: 'H', target: 0 },
      { gate: 'CNOT', control: 0, target: 1 },
      { gate: 'CNOT', control: 1, target: 2 },
    ],
  },
  {
    id: 'interference',
    numQubits: 1,
    operations: [
      { gate: 'H', target: 0 },
      { gate: 'Z', target: 0 },
      { gate: 'H', target: 0 },
    ],
  },
  {
    id: 'uniform4',
    numQubits: 4,
    operations: [
      { gate: 'H', target: 0 },
      { gate: 'H', target: 1 },
      { gate: 'H', target: 2 },
      { gate: 'H', target: 3 },
    ],
  },
];
