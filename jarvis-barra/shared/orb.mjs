// Orbe animado que dá "vida" ao assistente. Usado no PC e no celular.
export const THEMES = {
  lima: ['#c6f432', '#65a30d'],
  ciano: ['#22d3ee', '#3b82f6'],
  roxo: ['#a78bfa', '#ec4899'],
  verde: ['#34d399', '#06b6d4'],
  laranja: ['#fb923c', '#f43f5e'],
  rosa: ['#f472b6', '#8b5cf6'],
  dourado: ['#fbbf24', '#f97316'],
  vermelho: ['#f87171', '#b91c1c'],
};

export function applyTheme(name, root = document.documentElement) {
  const [a, b] = THEMES[name] || THEMES.lima;
  root.style.setProperty('--accent', a);
  root.style.setProperty('--accent2', b);
  return [a, b];
}

// state: idle | listening | thinking | speaking | error
export function createOrb(canvas) {
  const ctx = canvas.getContext('2d');
  let colors = THEMES.lima;
  let state = 'idle';
  let level = 0;
  let smooth = 0;
  let t = 0;
  let raf = 0;

  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  function frame() {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth * dpr;
    const h = canvas.clientHeight * dpr;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    t += 1 / 60;
    smooth += (level - smooth) * 0.25;
    const cx = w / 2;
    const cy = h / 2;
    const base = Math.min(w, h) * 0.25;
    ctx.clearRect(0, 0, w, h);

    let pulse;
    if (state === 'idle') pulse = 1 + Math.sin(t * 1.6) * 0.05;
    else if (state === 'listening') pulse = 1.05 + smooth * 0.45 + Math.sin(t * 6) * 0.02;
    else if (state === 'thinking') pulse = 1 + Math.sin(t * 4) * 0.06;
    else if (state === 'speaking') pulse = 1.05 + smooth * 0.5;
    else pulse = 1;
    const r = base * pulse;
    const [c1, c2] = state === 'error' ? ['#f87171', '#7f1d1d'] : colors;

    // brilho externo
    const glow = ctx.createRadialGradient(cx, cy, r * 0.5, cx, cy, r * 1.65);
    glow.addColorStop(0, hexA(c1, state === 'idle' ? 0.35 : 0.55));
    glow.addColorStop(1, hexA(c1, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.65, 0, Math.PI * 2);
    ctx.fill();

    // corpo com bolhas internas
    ctx.save();
    ctx.beginPath();
    const pts = 48;
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const wob = state === 'idle' ? 0.03 : 0.06 + smooth * 0.12;
      const rr = r * (1 + Math.sin(a * 3 + t * 2.2) * wob * 0.6 + Math.sin(a * 5 - t * 3.1) * wob * 0.4);
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath();
    const body = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r * 1.1);
    body.addColorStop(0, '#ffffff');
    body.addColorStop(0.25, c1);
    body.addColorStop(1, c2);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.clip();
    for (let k = 0; k < 3; k++) {
      const ang = t * (0.7 + k * 0.35) + k * 2.1;
      const bx = cx + Math.cos(ang) * r * 0.45;
      const by = cy + Math.sin(ang * 1.3) * r * 0.45;
      const g = ctx.createRadialGradient(bx, by, 0, bx, by, r * 0.8);
      g.addColorStop(0, hexA(k % 2 ? c2 : '#ffffff', 0.35));
      g.addColorStop(1, hexA(c1, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();

    // anel girando quando pensa
    if (state === 'thinking') {
      ctx.strokeStyle = hexA(c1, 0.9);
      ctx.lineWidth = Math.max(1.5, r * 0.09);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.32, t * 5, t * 5 + Math.PI * 0.7);
      ctx.stroke();
    }
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  return {
    setState(s) {
      state = s;
    },
    setLevel(v) {
      level = Math.max(0, Math.min(1, v));
    },
    setColors(c) {
      colors = c;
    },
    stop() {
      cancelAnimationFrame(raf);
    },
  };
}
