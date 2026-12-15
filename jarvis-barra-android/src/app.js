// App Android: conversa por voz/texto com o assistente que roda no PC,
// controla o PC à distância e recebe avisos. Sem PC, usa IA própria.
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { App } from '@capacitor/app';
import { AppLauncher } from '@capacitor/app-launcher';
import { Clipboard } from '@capacitor/clipboard';
import { LocalNotifications } from '@capacitor/local-notifications';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { createOrb, applyTheme } from '../../jarvis-barra/shared/orb.mjs';
import { createBrain } from '../../jarvis-barra/shared/brain.mjs';
import { cardFor, newsCard, CARD_CSS } from '../../jarvis-barra/shared/cards.mjs';

const cardStyle = document.createElement('style');
cardStyle.textContent = CARD_CSS;
document.head.appendChild(cardStyle);
import { createPhoneTools } from './phone-tools.js';
import { discoverPc } from './discover.js';

const $ = (id) => document.getElementById(id);
const native = Capacitor.isNativePlatform();

// ---------- estado salvo ----------
const S = {
  base: '',
  token: '',
  name: 'Jarvis',
  theme: 'lima',
  speak: true,
  rate: 1.0,
  autoListen: false,
  geminiKey: '',
  solo: false,
  memories: [],
};
async function load() {
  const { value } = await Preferences.get({ key: 'estado' });
  if (value) Object.assign(S, JSON.parse(value));
}
function persist() {
  Preferences.set({ key: 'estado', value: JSON.stringify(S) });
}

function toast(msg) {
  $('toast').textContent = msg;
  $('toast').classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => $('toast').classList.remove('show'), 2400);
}

// ---------- conexão com o PC ----------
let ws = null;
let wsRetry = 0;
let pcOnline = false;

function api(path, body) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), path === '/api/chat' ? 60000 : 8000);
  return fetch(S.base + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + S.token },
    body: body ? JSON.stringify(body) : undefined,
    signal: ctrl.signal,
  })
    .then(async (r) => {
      const data = await r.json().catch(() => ({}));
      if (r.status === 401) {
        setPc(false);
        throw new Error('O PC desconectou este celular. Pareie de novo.');
      }
      if (!r.ok) throw new Error(data.error || `PC respondeu ${r.status}`);
      return data;
    })
    .finally(() => clearTimeout(timer));
}

function setPc(online) {
  pcOnline = online;
  const el = $('pcStatus');
  el.classList.toggle('on', online);
  el.classList.toggle('solo', !online && !S.base);
  el.querySelector('span').textContent = online ? 'Conectado ao PC' : S.base ? 'PC offline — usando o celular' : 'Só no celular';
}

function connectWs() {
  if (!S.base || !S.token) return;
  try {
    ws?.close();
  } catch {}
  const url = S.base.replace(/^http/, 'ws') + '/ws?token=' + encodeURIComponent(S.token);
  ws = new WebSocket(url);
  ws.onopen = () => {
    wsRetry = 0;
    setPc(true);
    refreshState();
  };
  ws.onmessage = (e) => {
    let m;
    try {
      m = JSON.parse(e.data);
    } catch {
      return;
    }
    handlePush(m);
  };
  ws.onclose = () => {
    setPc(false);
    ws = null;
    const wait = Math.min(30000, 1500 * 2 ** wsRetry++);
    clearTimeout(connectWs.t);
    connectWs.t = setTimeout(connectWs, wait);
  };
  ws.onerror = () => {};
}

// Mensagens que chegam do PC.
async function handlePush(m) {
  if (m.type === 'hello') {
    S.name = m.name || S.name;
    S.theme = m.theme || S.theme;
    persist();
    applyLook();
  } else if (m.type === 'notify') {
    addMsg('ai', m.body);
    notify(m.title || S.name, m.body);
    if (m.url) addMsg('sys', m.url);
    if (m.reminder) say(m.body);
  } else if (m.type === 'reminders') {
    scheduleReminders(m.reminders || []);
    renderReminders(m.reminders || []);
  } else {
    await runAction(m);
  }
}

// Ações que o cérebro pede para fazer no celular.
async function runAction(a) {
  try {
    if (a.type === 'open') {
      if (native) await AppLauncher.openUrl({ url: a.url });
      else window.open(a.url, '_blank');
    } else if (a.type === 'openApp') {
      const known = { whatsapp: 'whatsapp://', spotify: 'spotify:', youtube: 'vnd.youtube:', instagram: 'instagram://', telegram: 'tg://', maps: 'geo:0,0', 'google maps': 'geo:0,0', camera: 'intent:#Intent;action=android.media.action.STILL_IMAGE_CAMERA;end' };
      const url = known[a.name.toLowerCase()] || `market://search?q=${encodeURIComponent(a.name)}`;
      await AppLauncher.openUrl({ url });
    } else if (a.type === 'clipboard') {
      await Clipboard.write({ string: a.text });
      toast('Copiado');
    } else if (a.type === 'notify') {
      notify(a.title, a.body);
    }
  } catch (e) {
    addMsg('sys', 'Não consegui abrir: ' + e.message);
  }
}

async function notify(title, body) {
  try {
    await LocalNotifications.schedule({ notifications: [{ id: Math.floor(Math.random() * 1e9), title, body, schedule: { at: new Date(Date.now() + 300) } }] });
  } catch {}
}
// Lembretes do PC também tocam no celular, mesmo com o app fechado.
async function scheduleReminders(list) {
  try {
    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications.filter((n) => n.extra?.pc);
    if (ours.length) await LocalNotifications.cancel({ notifications: ours.map((n) => ({ id: n.id })) });
    const future = list.filter((r) => r.quando > Date.now() + 5000);
    if (future.length)
      await LocalNotifications.schedule({
        notifications: future.map((r, i) => ({ id: 500000 + i, title: S.name, body: `Lembrete: ${r.texto}`, schedule: { at: new Date(r.quando), allowWhileIdle: true }, extra: { pc: true } })),
      });
  } catch {}
}

async function refreshState() {
  if (!pcOnline) return;
  try {
    const st = await api('/api/state');
    if (st.volume != null) {
      $('vol').value = st.volume;
      $('volVal').textContent = st.muted ? '(mudo)' : `${st.volume}%`;
    }
    renderTasks(st.tasks || []);
    renderReminders(st.reminders || []);
    scheduleReminders(st.reminders || []);
  } catch {}
}

// ---------- cérebro local (quando o PC está fora) ----------
const localTools = createPhoneTools({
  getState: () => S,
  save: persist,
  open: (url) => runAction({ type: 'open', url }),
  copy: (text) => runAction({ type: 'clipboard', text }),
  notifyAt: async (texto, when) => {
    await LocalNotifications.schedule({ notifications: [{ id: Math.floor(Math.random() * 1e9), title: S.name, body: `Lembrete: ${texto}`, schedule: { at: new Date(when), allowWhileIdle: true } }] });
  },
});
const localBrain = createBrain({
  getConfig: () => ({ name: S.name, personality: 'parceiro', provider: S.geminiKey ? 'gemini' : 'simples', apiKey: S.geminiKey }),
  getTools: () => localTools,
  getContext: async () => ({ memories: S.memories, pcOnline: false }),
});

// ---------- conversa ----------
function addMsg(kind, text, chips) {
  const d = document.createElement('div');
  d.className = 'msg ' + kind;
  d.textContent = text;
  if (chips?.length) {
    const c = document.createElement('div');
    c.className = 'chips';
    for (const [label, fn] of chips) {
      const b = document.createElement('button');
      b.textContent = label;
      b.onclick = fn;
      c.appendChild(b);
    }
    d.appendChild(c);
  }
  $('chat').appendChild(d);
  $('chat').scrollTop = $('chat').scrollHeight;
  return d;
}

// Cartões iguais aos da barra do PC.
let news = { items: [], i: 0 };
function renderCards(results) {
  const seen = new Set();
  for (const r of results || []) {
    if (seen.has(r.tool)) continue;
    seen.add(r.tool);
    if (r.tool === 'noticias') news = { items: r.out.manchetes || [], i: 0 };
    const html = cardFor(r.tool, r.out, {});
    if (!html) continue;
    const wrap = document.createElement('div');
    wrap.className = 'cardwrap';
    wrap.innerHTML = html;
    $('chat').appendChild(wrap);
  }
  $('chat').scrollTop = $('chat').scrollHeight;
}
$('chat').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  if (b.dataset.act === 'open') runAction({ type: 'open', url: b.dataset.url });
  if (b.dataset.act === 'news-next' && news.items.length) {
    news.i = (news.i + 1) % news.items.length;
    b.closest('.card').outerHTML = newsCard(news.items, news.i);
  }
});

let busy = false;
async function ask(text) {
  text = String(text || '').trim();
  if (!text || busy) return;
  busy = true;
  addMsg('me', text);
  const wait = addMsg('ai', '…');
  orb.setState('thinking');
  let out;
  try {
    if (pcOnline) {
      out = await api('/api/chat', { text });
    } else {
      const ctx = await localBrain.ask(text, { device: 'celular' });
      out = { ...ctx, actions: [] };
    }
  } catch (e) {
    if (pcOnline) {
      // PC caiu no meio: tenta sozinho.
      setPc(false);
      const r = await localBrain.ask(text, { device: 'celular' }).catch((x) => ({ reply: 'Erro: ' + x.message }));
      out = { ...r, actions: [] };
    } else out = { reply: 'Erro: ' + e.message, actions: [] };
  }
  wait.remove();
  const chips = out.awaitingConfirm ? [['Sim', () => ask('sim')], ['Não', () => ask('não')]] : null;
  addMsg('ai', out.reply, chips);
  renderCards(out.results);
  for (const a of out.actions || []) await runAction(a);
  orb.setState('idle');
  busy = false;
  await say(out.reply);
  if (out.awaitingConfirm) listen();
  refreshState();
}

async function say(text) {
  if (!S.speak || !text) return;
  orb.setState('speaking');
  const iv = setInterval(() => orb.setLevel(0.2 + Math.random() * 0.6), 110);
  try {
    if (native) await TextToSpeech.speak({ text, lang: 'pt-BR', rate: S.rate, pitch: 1.0, volume: 1.0, category: 'playback' });
    else
      await new Promise((r) => {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'pt-BR';
        u.rate = S.rate;
        u.onend = u.onerror = r;
        speechSynthesis.speak(u);
      });
  } catch {}
  clearInterval(iv);
  orb.setLevel(0);
  orb.setState('idle');
}

// ---------- ouvir ----------
let listening = false;
let lastHeard = '';
async function listen() {
  if (listening) {
    stopListening(true);
    return;
  }
  try {
    if (native) {
      const { available } = await SpeechRecognition.available();
      if (!available) return toast('Reconhecimento de voz indisponível neste celular');
      const perm = await SpeechRecognition.requestPermissions();
      if (perm.speechRecognition !== 'granted') return toast('Permita o microfone para falar comigo');
      try {
        await TextToSpeech.stop();
      } catch {}
      listening = true;
      lastHeard = '';
      $('btnMic').classList.add('on');
      orb.setState('listening');
      $('live').textContent = 'Ouvindo…';
      await SpeechRecognition.start({ language: 'pt-BR', maxResults: 1, partialResults: true, popup: false });
      clearTimeout(listen.t);
      listen.t = setTimeout(() => stopListening(true), 12000);
    } else {
      const R = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!R) return toast('Sem reconhecimento de voz aqui');
      const r = new R();
      r.lang = 'pt-BR';
      r.interimResults = true;
      listening = true;
      $('btnMic').classList.add('on');
      orb.setState('listening');
      r.onresult = (e) => {
        lastHeard = [...e.results].map((x) => x[0].transcript).join(' ');
        $('live').textContent = lastHeard;
      };
      r.onend = () => finishListening();
      r.start();
    }
  } catch (e) {
    finishListening();
    toast('Microfone: ' + e.message);
  }
}
async function stopListening(submit) {
  clearTimeout(listen.t);
  if (native) {
    try {
      await SpeechRecognition.stop();
    } catch {}
  }
  if (submit) finishListening();
}
function finishListening() {
  if (!listening) return;
  listening = false;
  clearTimeout(listen.t);
  $('btnMic').classList.remove('on');
  $('live').textContent = '';
  orb.setState('idle');
  const text = lastHeard.trim();
  lastHeard = '';
  if (text) ask(text);
}
if (native) {
  SpeechRecognition.addListener('partialResults', (d) => {
    lastHeard = d.matches?.[0] || lastHeard;
    $('live').textContent = lastHeard;
    clearTimeout(listen.t);
    listen.t = setTimeout(() => stopListening(true), 2500);
  });
  SpeechRecognition.addListener('listeningState', (d) => {
    if (d.status === 'stopped') finishListening();
  });
}

// ---------- telas ----------
let orb;
function applyLook() {
  const colors = applyTheme(S.theme);
  orb?.setColors(colors);
  orbConnect?.setColors(colors);
  $('aiName').textContent = S.name;
  document.title = S.name;
}
const orbConnect = createOrb($('orbConnect'));

function showMain() {
  $('scrConnect').hidden = true;
  $('scrMain').hidden = false;
  if (!orb) orb = createOrb($('orb'));
  applyLook();
  setPc(false);
  connectWs();
  if (!$('chat').children.length) addMsg('ai', `Oi! Eu sou ${S.name}. Toque no microfone ou digite.`);
  if (S.autoListen) setTimeout(listen, 600);
}
function showConnect() {
  $('scrMain').hidden = true;
  $('scrConnect').hidden = false;
  $('addr').value = S.base.replace(/^https?:\/\//, '');
}

$('btnScan').onclick = async () => {
  $('scanStatus').textContent = 'Procurando na rede Wi-Fi…';
  $('btnScan').disabled = true;
  const found = await discoverPc((p) => ($('scanStatus').textContent = `Procurando… ${p}%`));
  $('btnScan').disabled = false;
  if (found) {
    $('addr').value = found.host;
    $('scanStatus').textContent = `Achei: ${found.name} em ${found.host}. Agora digite o código.`;
    $('code').focus();
  } else $('scanStatus').textContent = 'Não achei. Confira se o PC está com o app aberto e no mesmo Wi-Fi, ou digite o endereço.';
};

$('btnPair').onclick = async () => {
  $('pairErr').textContent = '';
  let host = $('addr').value.trim().replace(/\/+$/, '');
  if (!host) return ($('pairErr').textContent = 'Digite o endereço do PC.');
  if (!/^https?:\/\//.test(host)) host = 'http://' + host;
  if (!/:\d+$/.test(host)) host += ':7777';
  try {
    const r = await fetch(host + '/api/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: $('code').value.trim(), deviceName: 'Android' }),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || 'falhou');
    Object.assign(S, { base: host, token: d.token, name: d.name || S.name, theme: d.theme || S.theme, solo: false });
    persist();
    try {
      await LocalNotifications.requestPermissions();
    } catch {}
    toast('Conectado!');
    showMain();
  } catch (e) {
    $('pairErr').textContent = e.name === 'TypeError' ? 'Não consegui falar com o PC nesse endereço.' : e.message;
  }
};
$('btnSolo').onclick = () => {
  S.solo = true;
  persist();
  showMain();
};

// abas
document.querySelectorAll('.tabs button').forEach(
  (b) =>
    (b.onclick = () => {
      document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('active', x === b));
      document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === b.dataset.tab));
      if (b.dataset.tab !== 'chat') refreshState();
    }),
);

$('askForm').onsubmit = (e) => {
  e.preventDefault();
  const v = $('askInput').value;
  $('askInput').value = '';
  ask(v);
};
$('btnMic').onclick = listen;

// controle do PC
async function quick(action, value) {
  if (!pcOnline) return toast('O PC está offline');
  try {
    const st = await api('/api/quick', { action, value });
    if (st.volume != null) {
      $('vol').value = st.volume;
      $('volVal').textContent = st.muted ? '(mudo)' : `${st.volume}%`;
    }
  } catch (e) {
    toast(e.message);
  }
}
document.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => quick(b.dataset.q)));
document.querySelectorAll('[data-ask]').forEach(
  (b) =>
    (b.onclick = () => {
      document.querySelector('.tabs button[data-tab="chat"]').click();
      ask(b.dataset.ask);
    }),
);
$('vol').onchange = () => quick('volume', $('vol').value);
$('btnSendClip').onclick = async () => {
  if (!pcOnline) return toast('O PC está offline');
  const { value } = await Clipboard.read();
  await api('/api/clipboard', { text: value });
  toast('Enviado para a área de transferência do PC');
};
$('btnSayPc').onclick = async () => {
  if (!pcOnline) return toast('O PC está offline');
  const t = prompt('O que o PC deve falar?');
  if (t) await api('/api/say', { text: t });
};

// tarefas
function renderTasks(tasks) {
  const ul = $('tasks');
  ul.innerHTML = tasks.length ? '' : '<li class="muted">Nenhuma tarefa.</li>';
  tasks.forEach((t, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.className = 'done';
    b.textContent = '✓';
    b.onclick = async () => {
      const st = await api('/api/task', { op: 'done', index: i });
      renderTasks(st.tasks || []);
    };
    li.appendChild(b);
    li.appendChild(document.createTextNode(t));
    ul.appendChild(li);
  });
}
function renderReminders(list) {
  const ul = $('reminders');
  ul.innerHTML = list.length ? '' : '<li class="muted">Nenhum lembrete.</li>';
  for (const r of list) {
    const li = document.createElement('li');
    li.textContent = `${new Date(r.quando).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} — ${r.texto}`;
    ul.appendChild(li);
  }
}
$('taskForm').onsubmit = async (e) => {
  e.preventDefault();
  const v = $('taskInput').value.trim();
  if (!v) return;
  if (!pcOnline) return toast('As tarefas ficam no PC: conecte para adicionar');
  $('taskInput').value = '';
  const st = await api('/api/task', { op: 'add', text: v });
  renderTasks(st.tasks || []);
};

// ajustes
$('btnSettings').onclick = () => {
  $('optSpeak').checked = S.speak;
  $('optRate').value = S.rate;
  $('rateVal').textContent = `${Number(S.rate).toFixed(2)}x`;
  $('optAuto').checked = S.autoListen;
  $('optKey').value = S.geminiKey;
  $('pcInfo').textContent = S.base ? `PC: ${S.base.replace('http://', '')}` : 'Nenhum PC pareado.';
  $('sheet').hidden = false;
};
$('optRate').oninput = () => ($('rateVal').textContent = `${Number($('optRate').value).toFixed(2)}x`);
$('btnCloseSheet').onclick = () => {
  S.speak = $('optSpeak').checked;
  S.rate = Number($('optRate').value);
  S.autoListen = $('optAuto').checked;
  S.geminiKey = $('optKey').value.trim();
  persist();
  $('sheet').hidden = true;
};
$('btnReconnect').onclick = () => {
  $('sheet').hidden = true;
  showConnect();
};

App.addListener('resume', () => {
  if (S.base && !pcOnline) connectWs();
  if (S.autoListen && !$('scrMain').hidden) setTimeout(listen, 400);
});

// ---------- início ----------
await load();
applyLook();
if (S.token || S.solo) showMain();
else showConnect();
