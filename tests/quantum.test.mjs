import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GATE_DEFS,
  cAbs2,
  cAdd,
  cConj,
  cMul,
  createZeroState,
  getBasisLabels,
  getBlochVector,
  getProbabilities,
  sampleMeasurements,
  simulateCircuit,
} from '../src/quantum.js';

function assertClose(actual, expected, eps = 1e-9, msg = '') {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `${msg} expected ${expected}, got ${actual}`
  );
}

test('all single-qubit gate matrices are unitary (U^dagger * U = I)', () => {
  const angles = [0, Math.PI / 4, Math.PI / 2, 1.23];
  for (const [name, def] of Object.entries(GATE_DEFS)) {
    if (def.type !== 'single') continue;
    const testAngles = def.parametric ? angles : [undefined];
    for (const angle of testAngles) {
      const u = def.matrix(angle);
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 2; c++) {
          let sum = { re: 0, im: 0 };
          for (let k = 0; k < 2; k++) {
            sum = cAdd(sum, cMul(cConj(u[k][r]), u[k][c]));
          }
          const expectedRe = r === c ? 1 : 0;
          assertClose(sum.re, expectedRe, 1e-9, `${name} (${angle}) Re[${r},${c}]`);
          assertClose(sum.im, 0, 1e-9, `${name} (${angle}) Im[${r},${c}]`);
        }
      }
    }
  }
});

test('H -> Z -> H acts like Pauli-X on |0>', () => {
  const state = simulateCircuit(1, [
    { gate: 'H', target: 0 },
    { gate: 'Z', target: 0 },
    { gate: 'H', target: 0 },
  ]);
  const probs = getProbabilities(state);
  assertClose(probs[0], 0);
  assertClose(probs[1], 1);
  const bloch = getBlochVector(state, 1, 0);
  assertClose(bloch.x, 0);
  assertClose(bloch.y, 0);
  assertClose(bloch.z, -1);
});

test('S gate rotates |+> to |+i> on the +Y Bloch axis', () => {
  const state = simulateCircuit(1, [
    { gate: 'H', target: 0 },
    { gate: 'S', target: 0 },
  ]);
  const bloch = getBlochVector(state, 1, 0);
  assertClose(bloch.x, 0);
  assertClose(bloch.y, 1);
  assertClose(bloch.z, 0);
  assertClose(bloch.purity, 1);
});

test('Bell state produces (|00> + |11>)/sqrt(2) and maximally mixed reduced qubits', () => {
  const state = simulateCircuit(2, [
    { gate: 'H', target: 0 },
    { gate: 'CNOT', control: 0, target: 1 },
  ]);
  const probs = getProbabilities(state);
  assertClose(probs[0], 0.5);
  assertClose(probs[1], 0);
  assertClose(probs[2], 0);
  assertClose(probs[3], 0.5);

  const b0 = getBlochVector(state, 2, 0);
  const b1 = getBlochVector(state, 2, 1);
  assertClose(b0.purity, 0);
  assertClose(b1.purity, 0);
});

test('GHZ state produces 50% |000> and 50% |111>', () => {
  const state = simulateCircuit(3, [
    { gate: 'H', target: 0 },
    { gate: 'CNOT', control: 0, target: 1 },
    { gate: 'CNOT', control: 1, target: 2 },
  ]);
  const probs = getProbabilities(state);
  assertClose(probs[0], 0.5);
  assertClose(probs[7], 0.5);
  for (let i = 1; i < 7; i++) {
    assertClose(probs[i], 0);
  }
});

test('SWAP exchanges qubit states in big-endian ordering', () => {
  // Prepare |10> (q0 = 1, q1 = 0), then SWAP(0, 1) -> |01>
  const state = simulateCircuit(2, [
    { gate: 'X', target: 0 },
    { gate: 'SWAP', control: 0, target: 1 },
  ]);
  const labels = getBasisLabels(2);
  const probs = getProbabilities(state);
  assert.deepEqual(labels, ['00', '01', '10', '11']);
  assertClose(probs[1], 1);
  assertClose(probs[2], 0);
});

test('CZ applies -1 phase only to |11>', () => {
  const state = simulateCircuit(2, [
    { gate: 'H', target: 0 },
    { gate: 'H', target: 1 },
    { gate: 'CZ', control: 0, target: 1 },
  ]);
  assertClose(state[0].re, 0.5);
  assertClose(state[1].re, 0.5);
  assertClose(state[2].re, 0.5);
  assertClose(state[3].re, -0.5);
  const totalProb = state.reduce((sum, amp) => sum + cAbs2(amp), 0);
  assertClose(totalProb, 1);
});

test('sampleMeasurements returns exact total shot count', () => {
  const state = createZeroState(2);
  const counts = sampleMeasurements(state, 500);
  assert.equal(counts[0], 500);
  assert.equal(
    counts.reduce((a, b) => a + b, 0),
    500
  );
});
