# Quantum Circuit Playground

An interactive browser-based quantum circuit simulator and state visualizer for 1 to 4 qubits, built with vanilla JavaScript and HTML5 Canvas.

## Features

- **Circuit Editor**: Build circuits with 1 to 4 qubits using single-qubit gates (`H`, `X`, `Y`, `Z`, `S`, `T`, `I`), rotation gates (`RX`, `RY`, `RZ`), and two-qubit gates (`CNOT`, `CZ`, `SWAP`).
- **Step Scrubber**: Step through the circuit column by column to see how each gate changes the quantum state.
- **Statevector View**: Inspect basis state probabilities, complex amplitudes, and phase colors in real time.
- **Bloch Sphere**: Interactive 3D-projected Bloch sphere per qubit (shows reduced state and vector length `|r|` for entangled qubits).
- **Measurement Simulation**: Sample 100 to 10,000 shots or collapse a single measurement.
- **Presets & Language Toggle**: Includes Bell state, GHZ state, coin flip, phase interference, and 4-qubit superposition presets, with English and Indonesian UI support.

## Run Locally

Because the app uses ES modules, serve the folder over HTTP:

```bash
git clone https://github.com/NextGenQuantumAI/quantum-circuit-playground.git
cd quantum-circuit-playground
python3 -m http.server 8000
```

Then open `http://localhost:8000` in your browser.

## Run Tests

Requires Node.js 18+:

```bash
node --test tests/quantum.test.mjs
```

## Project Structure

```text
quantum-circuit-playground/
├── index.html
├── styles.css
├── src/
│   ├── app.js
│   ├── bloch.js
│   ├── i18n.js
│   └── quantum.js
├── tests/
│   └── quantum.test.mjs
├── LICENSE
└── README.md
```

## License

[MIT](LICENSE)
