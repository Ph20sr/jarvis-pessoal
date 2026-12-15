import { createOrb, applyTheme, THEMES } from '../shared/orb.mjs';

const $ = (id) => document.getElementById(id);
const api = window.api;
let cfg = await api.getConfig();
const orb = createOrb($('orb'));

function toast(msg) {
  $('toast').textContent = msg;
  $('toast').classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => $('toast').classList.remove('show'), 2200);
}

// ---- abas ----
function showTab(tab) {
  tab = tab || 'inicio';
  document.querySelectorAll('section').forEach((s) => s.classList.toggle('active', s.dataset.tab === tab));
  document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('active', a.dataset.tab === tab));
  if (tab === 'celular') refreshPhone();
  if (tab === 'memoria') refreshData();
}
document.querySelectorAll('nav a').forEach((a) => (a.onclick = () => showTab(a.dataset.tab)));
api.onSettingsTab(showTab);
showTab(new URLSearchParams(location.search).get('tab'));

document.addEventListener('click', (e) => {
  const l = e.target.closest('[data-link]');
  if (l) {
    e.preventDefault();
    api.openExternal(l.dataset.link);
  }
});

// ---- campos ligados à configuração ----
function fill() {
  $('brandName').textContent = cfg.name;
  $('ver').textContent = 'versão ' + cfg.version;
  orb.setColors(applyTheme(cfg.theme));
  $('wakeHint').textContent = `“${cfg.wakeWord || 'Ei, ' + cfg.name}”`;
  $('hkHint').textContent = cfg.hotkey.replace('Control', 'Ctrl').replace('Space', 'Espaço');
  document.querySelectorAll('[data-cfg]').forEach((el) => {
    const v = cfg[el.dataset.cfg];
    if (el.type === 'checkbox') el.checked = !!v;
    else if (document.activeElement !== el) el.value = v ?? '';
  });
  $('rateVal').textContent = `${Number(cfg.voiceRate).toFixed(2)}x`;
  renderThemes();
  renderProvider();
  $('voskState').textContent = cfg.hasVoskModel ? '✓ Reconhecimento de voz offline instalado.' : '✗ Modelo de voz offline não encontrado (reinstale o app).';
  $('piperState').textContent = cfg.hasPiper ? '✓ Voz neural offline instalada.' : 'Voz neural não encontrada: usando a voz do Windows.';
  $('quickKeyStatus').textContent = cfg.keysSaved?.gemini ? '✓ Chave do Gemini salva.' : '';
}

async function save(patch) {
  await api.setConfig(patch);
  cfg = { ...cfg, ...patch };
  fill();
}
document.querySelectorAll('[data-cfg]').forEach((el) => {
  const ev = el.tagName === 'SELECT' || el.type === 'checkbox' || el.type === 'range' ? 'change' : 'change';
  el.addEventListener(ev, () => {
    let v = el.type === 'checkbox' ? el.checked : el.value;
    if (el.type === 'range' || el.type === 'number') v = Number(v);
    save({ [el.dataset.cfg]: v });
    toast('Salvo');
  });
  if (el.type === 'range') el.addEventListener('input', () => ($('rateVal').textContent = `${Number(el.value).toFixed(2)}x`));
});

function renderThemes() {
  const box = $('themes');
  box.innerHTML = '';
  for (const [name, [a, b]] of Object.entries(THEMES)) {
    const d = document.createElement('div');
    d.className = 'theme' + (cfg.theme === name ? ' sel' : '');
    d.title = name;
    d.style.background = `radial-gradient(circle at 35% 30%, #fff, ${a} 35%, ${b})`;
    d.onclick = () => save({ theme: name });
    box.appendChild(d);
  }
}

// ---- IA ----
function renderProvider() {
  const sel = $('provider');
  if (!sel.options.length) {
    for (const [k, p] of Object.entries(cfg.providers)) sel.add(new Option(p.label, k));
  }
  sel.value = cfg.provider;
  const p = cfg.providers[cfg.provider] || {};
  $('keyBox').style.display = cfg.provider === 'simples' ? 'none' : '';
  $('keyState').textContent = cfg.keysSaved?.[cfg.provider] ? '(salva ✓)' : p.needsKey ? '(necessária)' : '(opcional)';
  $('keyLink').textContent = p.keyUrl || '—';
  $('keyLink').dataset.link = p.keyUrl || '';
  $('model').placeholder = p.model || '';
  $('baseUrl').placeholder = p.baseUrl || '';
}
$('saveKey').onclick = async () => {
  await api.setSecret(cfg.provider, $('apiKey').value);
  $('apiKey').value = '';
  cfg = await api.getConfig();
  fill();
  toast('Chave salva (criptografada)');
};
$('quickKeySave').onclick = async () => {
  if (!$('quickKey').value.trim()) return;
  await api.setSecret('gemini', $('quickKey').value);
  $('quickKey').value = '';
  await save({ provider: 'gemini' });
  cfg = await api.getConfig();
  fill();
  toast('Chave do Gemini salva');
};
async function testAi(out) {
  out.textContent = 'Testando…';
  const r = await api.testAi();
  out.textContent = (r.error ? '✗ ' : '✓ ') + r.reply;
}
$('testAi').onclick = () => testAi($('testAiOut'));
$('testAll').onclick = () => testAi($('testOut'));

async function testVoice() {
  const text = `Olá${cfg.userName ? ', ' + cfg.userName : ''}! Eu sou ${cfg.name}, e estou pronto para ajudar.`;
  const wav = await api.synth(text);
  if (wav) {
    const a = new Audio(URL.createObjectURL(new Blob([wav], { type: 'audio/wav' })));
    a.play();
  } else {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'pt-BR';
    u.rate = cfg.voiceRate;
    speechSynthesis.speak(u);
  }
}
$('testVoice').onclick = testVoice;
$('testVoice2').onclick = testVoice;
$('finish').onclick = async () => {
  await save({ setupDone: true });
  toast('Tudo pronto!');
  setTimeout(() => window.close(), 700);
};

// ---- celular ----
async function refreshPhone() {
  const info = await api.phoneInfo();
  $('pairCode').textContent = info.code;
  $('addrs').innerHTML = info.addresses.length
    ? info.addresses.map((a) => `<li>${a.address}:${info.port} <span class="hint">${a.tailscale ? '(Tailscale)' : a.name}</span></li>`).join('')
    : '<li class="hint">Sem rede encontrada</li>';
  $('devices').innerHTML = info.devices.length ? '' : '<li class="empty">Nenhum celular pareado ainda.</li>';
  for (const d of info.devices) {
    const li = document.createElement('li');
    li.innerHTML = `<span>📱 ${escapeHtml(d.name)} <span class="hint">desde ${new Date(d.created).toLocaleDateString('pt-BR')}</span></span>`;
    const b = document.createElement('button');
    b.className = 'ghost danger';
    b.textContent = 'Desconectar';
    b.onclick = async () => {
      await api.revokePhone(d.id);
      refreshPhone();
    };
    li.appendChild(b);
    $('devices').appendChild(li);
  }
  setOnline(await api.phoneOnline());
}
function setOnline(on) {
  $('phoneOnline').textContent = on ? 'online' : 'offline';
  $('phoneOnline').classList.toggle('on', on);
}
$('newCode').onclick = async () => {
  $('pairCode').textContent = await api.newPairCode();
};
api.onSettingsPhone(setOnline);
api.onPaired(() => {
  toast('Celular conectado!');
  refreshPhone();
});
setInterval(() => document.querySelector('section[data-tab="celular"].active') && refreshPhone(), 15000);

// ---- atalhos ----
function renderShortcuts() {
  const body = $('shortcuts');
  body.innerHTML = '';
  (cfg.shortcuts || []).forEach((s, i) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td><input value="${escapeAttr(s.nome)}" data-k="nome" /></td>
      <td><select data-k="tipo">${['teclas', 'comando', 'site', 'webhook'].map((t) => `<option ${t === s.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select></td>
      <td><input value="${escapeAttr(s.valor)}" data-k="valor" /></td>
      <td><button class="ghost danger" title="Apagar">✕</button></td>`;
    tr.querySelectorAll('[data-k]').forEach((el) =>
      el.addEventListener('change', () => {
        const list = [...cfg.shortcuts];
        list[i] = { ...list[i], [el.dataset.k]: el.value };
        save({ shortcuts: list }).then(() => toast('Atalho salvo'));
      }),
    );
    tr.querySelector('button').onclick = () => {
      const list = cfg.shortcuts.filter((_, j) => j !== i);
      save({ shortcuts: list }).then(renderShortcuts);
    };
    body.appendChild(tr);
  });
}
$('addShortcut').onclick = () => save({ shortcuts: [...(cfg.shortcuts || []), { nome: 'novo atalho', tipo: 'teclas', valor: '' }] }).then(renderShortcuts);

// ---- memória ----
async function refreshData() {
  const d = await api.getData();
  const list = (el, items, render) => {
    el.innerHTML = items.length ? '' : '<li class="empty">Nada ainda.</li>';
    items.forEach((x, i) => el.appendChild(render(x, i)));
  };
  list($('memories'), d.memories, (m, i) => {
    const li = document.createElement('li');
    li.innerHTML = `<span>${escapeHtml(m)}</span>`;
    const b = document.createElement('button');
    b.className = 'ghost danger';
    b.textContent = 'Esquecer';
    b.onclick = async () => {
      await api.forget(i);
      refreshData();
    };
    li.appendChild(b);
    return li;
  });
  list($('tasks'), d.tasks.filter((t) => !t.feita), (t) => li(t.texto));
  list($('reminders'), d.reminders, (r) => li(`${r.texto} — ${new Date(r.quando).toLocaleString('pt-BR')}`));
  list($('habits'), d.habits, (h) => li(h));
}
function li(text) {
  const el = document.createElement('li');
  el.textContent = text;
  return el;
}
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const escapeAttr = escapeHtml;

fill();
renderShortcuts();
