import { createOrb, applyTheme } from '../shared/orb.mjs';
import { createListener } from './voice.mjs';
import { cardFor, newsCard, CARD_CSS } from '../shared/cards.mjs';

const st = document.createElement('style');
st.textContent = CARD_CSS;
document.head.appendChild(st);

const $ = (id) => document.getElementById(id);
const shell = $('shell');
const orbRaw = createOrb($('orb'));
const meterDots = [...document.querySelectorAll('#meter i')];
const orb = {
  ...orbRaw,
  setState: (x) => orbRaw.setState(x),
  setColors: (c) => orbRaw.setColors(c),
  setLevel(v) {
    orbRaw.setLevel(v);
    meterDots.forEach((d, i) => (d.style.height = `${4 + Math.max(0, v * 16 * (0.5 + Math.abs(Math.sin(Date.now() / 120 + i))))}px`));
  },
};
let cfg = await window.api.getConfig();
let listener = null;
let collapseTimer = 0;
let hovering = false;
let speaking = null;
let state = 'idle';

function idleStatus() {
  if (!cfg.setupDone) return 'Clique na engrenagem para configurar';
  if (listener && cfg.wakeEnabled) return `Diga “${wakeLabel()}”`;
  return `${cfg.hotkey.replace('Control', 'Ctrl')} para falar comigo`;
}
const wakeLabel = () => cfg.wakeWord || `Ei, ${cfg.name}`;

function applyConfig() {
  $('name').textContent = cfg.name;
  orb.setColors(applyTheme(cfg.theme));
  listener?.setEnabled(!!cfg.wakeEnabled);
  if (state === 'idle') $('status').textContent = idleStatus();
}
applyConfig();

function setState(s, status) {
  state = s;
  shell.classList.remove('idle', 'listening', 'thinking', 'speaking', 'error');
  shell.classList.add(s);
  orb.setState(s);
  $('status').textContent = status ?? (s === 'idle' ? idleStatus() : '');
  window.api.busy(s !== 'idle');
}

// ---- abrir / fechar ----
function open(focusInput) {
  clearTimeout(collapseTimer);
  shell.classList.add('open');
  if (focusInput) {
    window.api.interactive(true);
    setTimeout(() => $('input').focus(), 60);
  }
}
function close() {
  shell.classList.remove('open');
  $('input').blur();
  if (!hovering) window.api.interactive(false);
}
function scheduleClose(ms = 7000) {
  clearTimeout(collapseTimer);
  collapseTimer = setTimeout(() => {
    if (document.activeElement === $('input') && $('input').value) return;
    if (state === 'idle') close();
  }, ms);
}

shell.addEventListener('mouseenter', () => {
  hovering = true;
  shell.classList.add('hover');
  window.api.interactive(true);
});
shell.addEventListener('mouseleave', () => {
  hovering = false;
  shell.classList.remove('hover');
  if (!shell.classList.contains('open') || document.activeElement !== $('input')) window.api.interactive(false);
});
window.addEventListener('blur', () => {
  if (state === 'idle' && !$('input').value) scheduleClose(1500);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    stopSpeaking();
    listener?.cancel();
    setState('idle');
    close();
  }
});

$('btnCfg').onclick = () => window.api.openSettings();
$('btnClose').onclick = () => {
  stopSpeaking();
  listener?.cancel();
  setState('idle');
  close();
};
$('btnKey').onclick = () => open(true);
$('btnMic').onclick = () => startListening();

// ---- voz: falar ----
function stopSpeaking() {
  if (speaking) {
    try {
      speaking.pause();
    } catch {}
    speaking = null;
  }
  speechSynthesis.cancel();
  listener?.setMuted(false);
}

async function speak(text) {
  if (!cfg.speakReplies || !text) return;
  stopSpeaking();
  listener?.setMuted(true);
  setState('speaking', 'Falando…');
  try {
    const wav = await window.api.synth(text);
    if (wav) {
      await playWav(wav);
    } else {
      await speakSystem(text);
    }
  } catch (e) {
    console.error(e);
  }
  listener?.setMuted(false);
  orb.setLevel(0);
  if (state === 'speaking') setState('idle');
}

function playWav(bytes) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
    const audio = new Audio(url);
    speaking = audio;
    const ac = new AudioContext();
    const an = ac.createAnalyser();
    an.fftSize = 256;
    const src = ac.createMediaElementSource(audio);
    src.connect(an);
    an.connect(ac.destination);
    const buf = new Uint8Array(an.frequencyBinCount);
    let raf;
    const tick = () => {
      an.getByteFrequencyData(buf);
      let s = 0;
      for (const v of buf) s += v;
      orb.setLevel(s / buf.length / 110);
      raf = requestAnimationFrame(tick);
    };
    const done = () => {
      cancelAnimationFrame(raf);
      URL.revokeObjectURL(url);
      ac.close();
      speaking = null;
      resolve();
    };
    audio.onended = done;
    audio.onpause = done;
    audio.onerror = done;
    audio.play().then(tick, done);
  });
}

function speakSystem(text) {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'pt-BR';
    u.rate = cfg.voiceRate || 1;
    const v = speechSynthesis.getVoices().find((x) => x.lang?.toLowerCase().startsWith('pt'));
    if (v) u.voice = v;
    let iv = setInterval(() => orb.setLevel(0.25 + Math.random() * 0.5), 120);
    u.onend = u.onerror = () => {
      clearInterval(iv);
      resolve();
    };
    speechSynthesis.speak(u);
  });
}

// ---- pedir ----
const TOOL_LABEL = {
  abrir_app: 'abrindo app', abrir_site: 'abrindo site', tocar_youtube: 'YouTube', tocar_spotify: 'Spotify', midia: 'mídia',
  volume: 'volume', clima: 'clima', noticias: 'notícias', pesquisar_web: 'pesquisando', lembrete: 'lembrete', tarefas: 'tarefas',
  memorizar: 'memorizei', esquecer: 'esqueci', bloquear_pc: 'bloqueando', desligar_pc: 'energia', limpar_pc: 'limpeza',
  info_pc: 'status do PC', digitar: 'digitando', area_transferencia: 'copiado', enviar_celular: 'enviado ao celular',
  whatsapp: 'WhatsApp', email: 'e-mail', telegram: 'Telegram', claude_code: 'Claude Code', atalho: 'atalho', fechar_app: 'fechando app',
};
window.api.onTool(({ name, ok }) => {
  if (['falar', 'hora', 'clima', 'agenda', 'tarefas', 'noticias', 'tocar_youtube', 'info_pc'].includes(name)) return;
  const c = document.createElement('span');
  c.className = 'chip tool';
  c.textContent = `${ok ? '✓' : '✗'} ${TOOL_LABEL[name] || name}`;
  $('chips').appendChild(c);
});

async function ask(text) {
  text = String(text || '').trim();
  if (!text) return;
  stopSpeaking();
  open(false);
  $('you').classList.remove('partial');
  $('you').textContent = text;
  $('reply').innerHTML = '<span class="dots"><span>•</span><span>•</span><span>•</span></span>';
  $('chips').innerHTML = '';
  $('cards').innerHTML = '';
  setState('thinking', 'Pensando…');
  let out;
  try {
    out = await window.api.ask(text);
  } catch (e) {
    out = { reply: 'Deu um erro aqui: ' + e.message, error: true };
  }
  $('reply').textContent = out.reply;
  await renderCards(out.results);
  if (out.error) setState('error', 'Problema com a IA');
  else setState('idle');
  await speak(out.reply);
  if (out.awaitingConfirm) {
    addChip('Sim', () => ask('sim'));
    addChip('Não', () => ask('não'));
    if (listener) startListening();
  }
  scheduleClose($('cards').innerHTML ? 20000 : out.reply.length > 160 ? 14000 : 8000);
}

// ---- cartões (hora, clima, seu dia, notícias, tocando agora) ----
let news = { items: [], i: 0 };
async function renderCards(results) {
  const box = $('cards');
  box.innerHTML = '';
  if (!results?.length) return;
  let state = {};
  if (results.some((r) => r.tool === 'tarefas')) state = await window.api.state().catch(() => ({}));
  const seen = new Set();
  for (const r of results) {
    if (seen.has(r.tool)) continue;
    seen.add(r.tool);
    if (r.tool === 'noticias') news = { items: r.out.manchetes || [], i: 0 };
    const html = cardFor(r.tool, r.out, { reminders: state.reminders || [], newsIndex: 0 });
    if (html) box.insertAdjacentHTML('beforeend', html);
  }
}
$('cards').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'open') window.api.openExternal(b.dataset.url);
  if (b.dataset.act === 'news-next' && news.items.length) {
    news.i = (news.i + 1) % news.items.length;
    const card = b.closest('.card');
    card.outerHTML = newsCard(news.items, news.i);
    clearTimeout(collapseTimer);
    scheduleClose(20000);
  }
});

function addChip(label, fn) {
  const c = document.createElement('button');
  c.className = 'chip';
  c.textContent = label;
  c.onclick = fn;
  $('chips').appendChild(c);
}

$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('input').value;
  $('input').value = '';
  ask(v);
});

// ---- ouvir ----
function startListening() {
  if (!listener) {
    open(true);
    $('reply').textContent = cfg.hasVoskModel ? 'O microfone ainda está carregando…' : 'A voz offline não está instalada. Digite seu pedido.';
    return;
  }
  stopSpeaking();
  open(false);
  $('you').textContent = '';
  $('reply').textContent = '';
  $('chips').innerHTML = '';
  $('cards').innerHTML = '';
  setState('listening', 'Ouvindo…');
  listener.listenNow();
}

async function initVoice() {
  if (!cfg.hasVoskModel) return;
  try {
    listener = await createListener({
      modelUrl: `${cfg.resBase}/vosk/model.tar.gz`,
      getName: () => cfg.wakeWord ? cfg.wakeWord.replace(/^(ei|ok|oi)[ ,]+/i, '') : cfg.name,
      onWake: () => {
        stopSpeaking();
        open(false);
        $('you').textContent = '';
        $('reply').textContent = '';
        $('chips').innerHTML = '';
        $('cards').innerHTML = '';
        setState('listening', 'Ouvindo…');
        new Audio('data:audio/wav;base64,' + chime()).play().catch(() => {});
      },
      onPartial: (p) => {
        $('you').classList.add('partial');
        $('you').textContent = p;
      },
      onCommand: (cmd) => {
        if (!cmd) {
          setState('idle');
          scheduleClose(1500);
          return;
        }
        ask(cmd);
      },
      onLevel: (v) => state === 'listening' && orb.setLevel(v),
      onError: (e) => console.error(e),
    });
    listener.setEnabled(!!cfg.wakeEnabled);
    if (state === 'idle') $('status').textContent = idleStatus();
  } catch (e) {
    console.error('voz', e);
    $('status').textContent = 'Microfone indisponível — use o teclado';
  }
}

// Bipe curto gerado na hora (sem arquivo).
function chime() {
  const sr = 16000;
  const n = Math.round(sr * 0.16);
  const buf = new DataView(new ArrayBuffer(44 + n * 2));
  const w = (o, s) => [...s].forEach((c, i) => buf.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); buf.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); buf.setUint32(16, 16, true);
  buf.setUint16(20, 1, true); buf.setUint16(22, 1, true); buf.setUint32(24, sr, true); buf.setUint32(28, sr * 2, true);
  buf.setUint16(32, 2, true); buf.setUint16(34, 16, true); w(36, 'data'); buf.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const f = i < n / 2 ? 880 : 1320;
    const env = Math.sin((Math.PI * i) / n);
    buf.setInt16(44 + i * 2, Math.sin((2 * Math.PI * f * i) / sr) * env * 9000, true);
  }
  let s = '';
  const bytes = new Uint8Array(buf.buffer);
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

// ---- eventos do processo principal ----
window.api.onActivate((mode) => (mode === 'voice' ? startListening() : open(true)));
window.api.onConfig((c) => {
  cfg = { ...cfg, ...c };
  applyConfig();
});
window.api.onPhone((online) => $('phoneDot').classList.toggle('on', !!online));
window.api.onEvent(async (ev) => {
  if (ev.kind === 'reminder' || ev.kind === 'say') {
    open(false);
    $('you').textContent = '';
    $('reply').textContent = ev.text;
    $('chips').innerHTML = '';
    $('cards').innerHTML = '';
    await speak(ev.text);
    scheduleClose(10000);
  } else if (ev.kind === 'phone-ask') {
    open(false);
    $('you').textContent = '📱 ' + ev.text;
    $('cards').innerHTML = '';
    $('reply').innerHTML = '<span class="dots"><span>•</span><span>•</span><span>•</span></span>';
    $('chips').innerHTML = '';
  } else if (ev.kind === 'phone-reply') {
    $('reply').textContent = ev.text;
    await renderCards(ev.results);
    scheduleClose($('cards').innerHTML ? 15000 : 6000);
  } else if (ev.kind === 'hide-soon') {
    close();
    window.api.interactive(false);
  }
});
window.api.phoneOnline().then((on) => $('phoneDot').classList.toggle('on', on));

// Relógio + sugestão de hábito
function clock() {
  $('clock').textContent = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
clock();
setInterval(clock, 10000);
setInterval(async () => {
  if (state !== 'idle' || shell.classList.contains('open')) return;
  const st = await window.api.state().catch(() => null);
  if (st?.suggestion && !sessionStorage.getItem('sug:' + st.suggestion.cmd + new Date().toDateString())) {
    sessionStorage.setItem('sug:' + st.suggestion.cmd + new Date().toDateString(), '1');
    open(false);
    $('you').textContent = '';
    $('reply').textContent = `Nesse horário você costuma ${st.suggestion.label}. Quer que eu faça?`;
    $('chips').innerHTML = '';
    addChip('Sim, faz', () => ask(st.suggestion.cmd));
    addChip('Agora não', () => close());
    scheduleClose(15000);
  }
}, 5 * 60000);

setState('idle');
initVoice();
