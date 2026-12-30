// Interactive 3D-projected Bloch Sphere renderer on HTML5 Canvas.

export class BlochRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.yaw = 0.65;
    this.pitch = 0.35;
    this.vector = { x: 0, y: 0, z: 1, purity: 1 };
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;

    this._bindEvents();
  }

  _bindEvents() {
    const startDrag = (x, y) => {
      this.dragging = true;
      this.lastX = x;
      this.lastY = y;
    };

    const moveDrag = (x, y) => {
      if (!this.dragging) return;
      const dx = x - this.lastX;
      const dy = y - this.lastY;
      this.lastX = x;
      this.lastY = y;
      this.yaw += dx * 0.01;
      this.pitch = Math.max(-1.4, Math.min(1.4, this.pitch + dy * 0.01));
      this.draw();
    };

    const endDrag = () => {
      this.dragging = false;
    };

    this.canvas.addEventListener('mousedown', (e) => startDrag(e.clientX, e.clientY));
    window.addEventListener('mousemove', (e) => moveDrag(e.clientX, e.clientY));
    window.addEventListener('mouseup', endDrag);

    this.canvas.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 1) {
          startDrag(e.touches[0].clientX, e.touches[0].clientY);
        }
      },
      { passive: true }
    );
    window.addEventListener(
      'touchmove',
      (e) => {
        if (this.dragging && e.touches.length === 1) {
          moveDrag(e.touches[0].clientX, e.touches[0].clientY);
        }
      },
      { passive: true }
    );
    window.addEventListener('touchend', endDrag);
  }

  setVector(vec) {
    this.vector = vec;
    this.draw();
  }

  // Maps physics coordinates (x: front-right, y: right-back, z: up) to 2D canvas.
  _project(x, y, z, cx, cy, radius) {
    const cosY = Math.cos(this.yaw);
    const sinY = Math.sin(this.yaw);
    const cosP = Math.cos(this.pitch);
    const sinP = Math.sin(this.pitch);

    // Rotate around Z (yaw)
    const x1 = x * cosY - y * sinY;
    const y1 = x * sinY + y * cosY;
    const z1 = z;

    // Tilt around horizontal screen axis (pitch)
    const screenX = cx + y1 * radius;
    const depth = x1 * cosP + z1 * sinP;
    const screenY = cy - (z1 * cosP - x1 * sinP) * radius;

    return { sx: screenX, sy: screenY, depth };
  }

  draw() {
    const canvas = this.canvas;
    const ctx = this.ctx;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(240, rect.width || 280);
    const height = Math.max(240, rect.height || 280);

    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.min(width, height) * 0.35;

    // Outer sphere glow
    const grad = ctx.createRadialGradient(
      cx - radius * 0.25,
      cy - radius * 0.25,
      radius * 0.1,
      cx,
      cy,
      radius
    );
    grad.addColorStop(0, 'rgba(56, 189, 248, 0.10)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0.35)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Draw equator & meridians
    const drawCircle = (fn, color, dashed = false) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      if (dashed) ctx.setLineDash([4, 4]);
      ctx.beginPath();
      const steps = 64;
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const [x, y, z] = fn(a);
        const p = this._project(x, y, z, cx, cy, radius);
        if (i === 0) ctx.moveTo(p.sx, p.sy);
        else ctx.lineTo(p.sx, p.sy);
      }
      ctx.stroke();
      ctx.restore();
    };

    drawCircle((a) => [Math.cos(a), Math.sin(a), 0], 'rgba(148, 163, 184, 0.28)', false);
    drawCircle((a) => [Math.cos(a), 0, Math.sin(a)], 'rgba(148, 163, 184, 0.15)', true);
    drawCircle((a) => [0, Math.cos(a), Math.sin(a)], 'rgba(148, 163, 184, 0.15)', true);

    // Draw axes
    const axes = [
      { from: [-1, 0, 0], to: [1, 0, 0], labelPos: [1.18, 0, 0], label: '+X |+⟩', negLabel: '-X |-⟩', negPos: [-1.18, 0, 0] },
      { from: [0, -1, 0], to: [0, 1, 0], labelPos: [0, 1.18, 0], label: '+Y |+i⟩', negLabel: '-Y |-i⟩', negPos: [0, -1.18, 0] },
      { from: [0, 0, -1], to: [0, 0, 1], labelPos: [0, 0, 1.18], label: '|0⟩', negLabel: '|1⟩', negPos: [0, 0, -1.18] },
    ];

    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const axis of axes) {
      const p0 = this._project(...axis.from, cx, cy, radius);
      const p1 = this._project(...axis.to, cx, cy, radius);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.stroke();

      const lp = this._project(...axis.labelPos, cx, cy, radius);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(axis.label, lp.sx, lp.sy);

      const nlp = this._project(...axis.negPos, cx, cy, radius);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(axis.negLabel, nlp.sx, nlp.sy);
    }

    // Draw origin dot
    ctx.fillStyle = '#64748b';
    ctx.beginPath();
    ctx.arc(cx, cy, 3, 0, Math.PI * 2);
    ctx.fill();

    // Draw state vector arrow
    const { x, y, z } = this.vector;
    const len = Math.sqrt(x * x + y * y + z * z);
    const tip = this._project(x, y, z, cx, cy, radius);

    if (len > 0.02) {
      // Shadow projection onto equator
      const eqTip = this._project(x, y, 0, cx, cy, radius);
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(eqTip.sx, eqTip.sy);
      ctx.lineTo(tip.sx, tip.sy);
      ctx.stroke();
      ctx.restore();

      // Main state vector line
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(tip.sx, tip.sy);
      ctx.stroke();

      // Arrowhead
      const angle = Math.atan2(tip.sy - cy, tip.sx - cx);
      const headLen = 10;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(tip.sx, tip.sy);
      ctx.lineTo(
        tip.sx - headLen * Math.cos(angle - Math.PI / 6),
        tip.sy - headLen * Math.sin(angle - Math.PI / 6)
      );
      ctx.lineTo(
        tip.sx - headLen * Math.cos(angle + Math.PI / 6),
        tip.sy - headLen * Math.sin(angle + Math.PI / 6)
      );
      ctx.closePath();
      ctx.fill();
    }

    // State point
    ctx.fillStyle = len > 0.02 ? '#f472b6' : '#fbbf24';
    ctx.beginPath();
    ctx.arc(tip.sx, tip.sy, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.restore();
  }
}
