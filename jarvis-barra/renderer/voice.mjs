// Escuta offline com Vosk: detecta a palavra de ativação e transcreve o pedido.
const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function lev(a, b) {
  const m = a.length;
  const n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}
const sim = (a, b) => 1 - lev(a, b) / Math.max(a.length, b.length, 1);

// Variações comuns de como o reconhecedor "ouve" o nome.
function wakeVariants(name) {
  const n = norm(name);
  const v = new Set([n, n.replace(/\s/g, '')]);
  const extra = {
    jarvis: ['jarbas', 'jarves', 'jarvi', 'jarviz', 'jar vis', 'ja vis', 'charles', 'jarvas', 'garvis'],
    sexta: ['sexta feira'],
  };
  for (const x of extra[n] || []) v.add(x);
  return [...v];
}

// Procura o nome no texto; devolve o índice da palavra seguinte ou -1.
export function findWake(text, name) {
  const words = norm(text).split(' ').filter(Boolean);
  const variants = wakeVariants(name);
  for (let i = 0; i < words.length; i++) {
    for (const len of [1, 2]) {
      if (i + len > words.length) continue;
      const chunk = words.slice(i, i + len).join(' ');
      for (const v of variants) {
        if (chunk === v || (v.length >= 4 && sim(chunk, v) >= 0.75)) return { after: words.slice(i + len).join(' '), index: i };
      }
    }
  }
  return null;
}

export async function createListener({ modelUrl, getName, onWake, onPartial, onCommand, onLevel, onError, onReady }) {
  if (!window.Vosk) throw new Error('Vosk não carregou');
  const model = await window.Vosk.createModel(modelUrl);
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  });
  const ac = new AudioContext({ sampleRate: 16000 });
  const src = ac.createMediaStreamSource(stream);
  const proc = ac.createScriptProcessor(4096, 1, 1);
  const rec = new model.KaldiRecognizer(16000);

  let enabled = true; // escutando a palavra de ativação
  let muted = false; // enquanto o assistente fala
  let active = false; // capturando um pedido
  let activeTimer = 0;
  let gotSpeech = false;

  function stopActive() {
    active = false;
    clearTimeout(activeTimer);
  }
  function startActive(ms = 8000) {
    active = true;
    gotSpeech = false;
    clearTimeout(activeTimer);
    activeTimer = setTimeout(() => {
      if (active && !gotSpeech) {
        stopActive();
        onCommand?.('');
      }
    }, ms);
  }

  rec.on('partialresult', (m) => {
    if (muted) return;
    const p = m.result.partial;
    if (!p) return;
    if (active) {
      gotSpeech = true;
      const w = findWake(p, getName());
      onPartial?.(w ? w.after : p);
      clearTimeout(activeTimer);
      activeTimer = setTimeout(() => rec.retrieveFinalResult(), 2500);
      return;
    }
    if (enabled && findWake(p, getName())) {
      startActive();
      onWake?.();
    }
  });
  rec.on('result', (m) => {
    if (muted) return;
    const text = m.result.text || '';
    if (!text) return;
    const w = findWake(text, getName());
    if (active) {
      const cmd = (w ? w.after : text).trim();
      if (!cmd) {
        startActive(); // falou só o nome: espera o pedido
        return;
      }
      stopActive();
      onCommand?.(cmd);
      return;
    }
    if (enabled && w) {
      if (w.after.trim()) {
        onWake?.();
        onCommand?.(w.after.trim());
      } else {
        startActive();
        onWake?.();
      }
    }
  });

  proc.onaudioprocess = (e) => {
    const data = e.inputBuffer.getChannelData(0);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += data[i] * data[i];
    onLevel?.(Math.min(1, Math.sqrt(sum / (data.length / 4)) * 6));
    if (muted || (!enabled && !active)) return;
    try {
      rec.acceptWaveform(e.inputBuffer);
    } catch (err) {
      onError?.(err);
    }
  };
  src.connect(proc);
  proc.connect(ac.destination);
  onReady?.();

  return {
    setEnabled(v) {
      enabled = v;
    },
    setMuted(v) {
      muted = v;
      if (v) stopActive();
    },
    listenNow() {
      if (ac.state === 'suspended') ac.resume();
      startActive(7000);
    },
    cancel() {
      stopActive();
    },
    get active() {
      return active;
    },
  };
}
