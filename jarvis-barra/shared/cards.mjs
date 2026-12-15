// Cartões visuais que descem da barra (hora, clima, seu dia, notícias,
// tocando agora...). Usado no PC, no celular e na demonstração.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Ícones de tempo desenhados em SVG (sem imagens externas).
export function weatherIcon(kind, size = 34) {
  const sun = '<circle cx="20" cy="16" r="7" fill="#fcd34d"/><g stroke="#fcd34d" stroke-width="2" stroke-linecap="round"><path d="M20 3v3M20 26v3M7 16h3M30 16h3M11 7l2 2M27 23l2 2M29 7l-2 2M13 23l-2 2"/></g>';
  const cloud = (y = 0, c = '#cbd5e1') => `<path transform="translate(0 ${y})" d="M12 30h17a7 7 0 0 0 0-14 9 9 0 0 0-17 2 6 6 0 0 0 0 12z" fill="${c}"/>`;
  const drops = '<g stroke="#38bdf8" stroke-width="2" stroke-linecap="round"><path d="M14 33l-2 4M21 33l-2 4M28 33l-2 4"/></g>';
  const bolt = '<path d="M22 31l-4 7h4l-2 5 6-8h-4l2-4z" fill="#facc15"/>';
  const body = {
    sol: sun,
    parcial: `<g transform="translate(6 -4) scale(.8)">${sun}</g>${cloud(2)}`,
    nublado: cloud(0),
    chuva: cloud(-3) + drops,
    tempestade: cloud(-4, '#94a3b8') + bolt,
    neblina: '<g stroke="#cbd5e1" stroke-width="3" stroke-linecap="round"><path d="M8 14h24M5 21h28M9 28h22"/></g>',
  }[kind] || cloud(0);
  return `<svg class="wi" width="${size}" height="${size}" viewBox="0 0 40 40" aria-hidden="true">${body}</svg>`;
}
export function codeKind(code) {
  if (code === 0) return 'sol';
  if (code <= 2) return 'parcial';
  if (code === 3) return 'nublado';
  if (code === 45 || code === 48) return 'neblina';
  if (code >= 95) return 'tempestade';
  if (code >= 51) return 'chuva';
  return 'nublado';
}

const head = (label, extra = '') => `<div class="ch"><span class="lbl">${esc(label)}</span>${extra}</div>`;

export function timeCard(d = new Date()) {
  const wd = d.toLocaleDateString('pt-BR', { weekday: 'long' });
  return `<div class="card c-hora">
    <svg class="clk" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="17" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M20 10v10l7 4" stroke="currentColor" stroke-width="2.5" fill="none" stroke-linecap="round"/></svg>
    <div>${head(wd)}<div class="big">${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div>
    <div class="sub">${d.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })}</div></div></div>`;
}

export function weatherCard(w) {
  if (!w?.agora) return '';
  const hours = (w.por_hora || [])
    .map((h, i) => `<div class="hr${i === 0 ? ' now' : ''}"><span>${esc(h.hora)}</span>${weatherIcon(codeKind(h.codigo), 26)}<b>${Math.round(h.temp)}°</b><small>${h.chuva ?? 0}%</small></div>`)
    .join('');
  const hoje = w.proximos_dias?.[0];
  return `<div class="card c-clima">
    <div class="wtop">
      <div class="wnow">${weatherIcon(codeKind(w.agora.codigo), 46)}<div><div class="big">${Math.round(w.agora.temperatura)}°</div><div class="sub">${esc(cap(w.agora.condicao))}</div></div></div>
      <div class="wplace"><b>${esc(w.cidade)}</b>${hoje ? `<span class="acc">Máx ${Math.round(hoje.max)}° · Mín ${Math.round(hoje.min)}°</span>` : ''}
      <span class="sub">Chuva ${hoje?.chance_chuva ?? 0}% · Sensação ${Math.round(w.agora.sensacao)}°</span></div>
    </div>
    ${hours ? `<div class="hours">${hours}</div>` : ''}</div>`;
}

export function dayCard(tasks = [], reminders = []) {
  const items = [
    ...reminders.map((r) => `<li><i class="ring"></i><span>${esc(r.texto)}</span><time>${new Date(r.quando).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</time></li>`),
    ...tasks.map((t, i) => `<li data-task="${i}"><i class="ring"></i><span>${esc(t)}</span></li>`),
  ];
  return `<div class="card c-dia">
    <svg class="fold" viewBox="0 0 40 40" aria-hidden="true"><path d="M4 10a3 3 0 0 1 3-3h9l4 4h13a3 3 0 0 1 3 3v17a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z" fill="#facc15"/><path d="M4 15h32v16a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z" fill="#fde047"/></svg>
    <div>${head('Seu dia')}<ul>${items.join('') || '<li class="sub">Nada pendente. Dia livre!</li>'}</ul></div></div>`;
}

export function newsCard(items = [], i = 0) {
  const n = items[i];
  if (!n) return '';
  const next = items
    .slice(i + 1, i + 5)
    .map((x) => `<span class="nx">${esc(x.titulo.slice(0, 48))}…</span>`)
    .join('');
  return `<div class="card c-news">
    ${head(`${String(i + 1).padStart(2, '0')} · ${i + 1} de ${items.length}`)}
    <div class="ntitle">${esc(n.titulo)}</div>
    ${n.fonte ? `<div class="sub">${esc(n.fonte)}</div>` : ''}
    <div class="nbtn"><button data-act="news-next">Próxima notícia ▸</button>${n.link ? `<button data-act="open" data-url="${esc(n.link)}">Ver notícia</button>` : ''}</div>
    ${next ? `<div class="nrow">${next}</div>` : ''}</div>`;
}

export function playingCard(title, source = 'YouTube') {
  return `<div class="card c-play">
    <div class="eq"><i></i><i></i><i></i><i></i></div>
    <div class="pmeta">${head(`Tocando agora · ${source}`)}<div class="ptitle">${esc(title)}</div>
    <div class="prog"><span></span></div></div></div>`;
}

export function reminderCard(texto, quando) {
  return `<div class="card c-dia">${head('Lembrete')}<div class="ptitle">${esc(texto)}</div>${quando ? `<div class="sub">${esc(quando)}</div>` : ''}</div>`;
}

export function pcCard(i) {
  const bar = (label, v, txt) => `<div class="mt"><span>${label}</span><div class="mbar"><i style="width:${Math.max(2, Math.min(100, v))}%"></i></div><b>${esc(txt)}</b></div>`;
  return `<div class="card c-pc">${head('Seu PC')}
    ${bar('CPU', i.cpu_percent, `${i.cpu_percent}%`)}
    ${bar('RAM', (i.ram_usada_gb / i.ram_total_gb) * 100, `${i.ram_usada_gb}/${i.ram_total_gb} GB`)}
    ${bar('Disco', 100 - (i.disco_livre_gb / i.disco_total_gb) * 100, `${i.disco_livre_gb} GB livres`)}
    ${i.bateria != null ? bar('Bateria', i.bateria, `${i.bateria}%`) : ''}</div>`;
}

export function volumeCard(v, app) {
  return `<div class="card c-pc">${head(app ? `Volume · ${app}` : 'Volume')}<div class="mt"><span>🔊</span><div class="mbar"><i style="width:${v}%"></i></div><b>${v}%</b></div></div>`;
}

// Escolhe o cartão certo para o resultado de uma ferramenta.
export function cardFor(tool, out, state = {}) {
  if (!out || out.ok === false) return '';
  switch (tool) {
    case 'hora':
      return timeCard();
    case 'clima':
      return weatherCard(out);
    case 'tarefas':
      return dayCard(out.pendentes_lista || (out.pendentes || []).map((x) => x.replace(/^\d+\.\s*/, '')), state.reminders || []);
    case 'agenda':
      return dayCard(out.tarefas || [], out.lembretes || []);
    case 'noticias':
      return newsCard(out.manchetes || [], state.newsIndex || 0);
    case 'tocar_youtube':
      return playingCard(out.tocando || '', 'YouTube');
    case 'tocar_spotify':
      return playingCard(out.busca || 'Spotify', 'Spotify');
    case 'lembrete':
      return out.quando ? reminderCard(out.texto || 'Lembrete criado', `às ${out.quando}`) : '';
    case 'info_pc':
      return out.cpu_percent != null ? pcCard(out) : '';
    case 'volume':
      return out.volume != null ? volumeCard(out.volume) : out.app ? volumeCard(out.nivel, out.app) : '';
    default:
      return '';
  }
}

function cap(s) {
  s = String(s || '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// CSS dos cartões (injetado pela página que usa).
export const CARD_CSS = `
.card{background:#0a0a0a;border:1px solid rgba(255,255,255,.08);border-radius:18px;padding:14px 16px;color:#f2f2f2;margin-top:10px;animation:cardIn .35s cubic-bezier(.2,.9,.2,1.1)}
@keyframes cardIn{from{opacity:0;transform:translateY(-8px) scale(.98)}}
.card .lbl{color:var(--accent);font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
.card .ch{display:flex;justify-content:space-between;align-items:center;margin-bottom:2px}
.card .big{font-size:34px;font-weight:700;line-height:1.05;letter-spacing:-.02em}
.card .sub{color:#9a9a9a;font-size:12.5px}
.card .acc{color:var(--accent);font-size:12.5px;font-weight:600}
.c-hora{display:flex;gap:14px;align-items:center}.c-hora .clk{width:40px;height:40px;color:#e5e5e5;flex:none}
.c-clima .wtop{display:flex;justify-content:space-between;gap:12px;align-items:center}
.c-clima .wnow{display:flex;gap:10px;align-items:center}.c-clima .wplace{display:grid;text-align:right;font-size:13px}
.c-clima .hours{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin-top:12px}
.c-clima .hr{background:#161616;border-radius:12px;padding:6px 4px;display:grid;justify-items:center;font-size:11.5px;color:#bbb}
.c-clima .hr b{color:#fff;font-size:13.5px}.c-clima .hr small{color:#38bdf8;font-size:10.5px}
.c-clima .hr.now{background:linear-gradient(180deg,color-mix(in srgb,var(--accent) 55%,#14532d),#14532d);color:#fff}
.c-dia{display:flex;gap:12px}.c-dia .fold{width:38px;height:38px;flex:none}.c-dia ul{list-style:none;margin:4px 0 0;padding:0;display:grid;gap:5px;font-size:14px}
.c-dia li{display:flex;align-items:center;gap:8px}.c-dia li time{margin-left:auto;color:#9a9a9a;font-size:12px}
.c-dia .ring{width:13px;height:13px;border-radius:50%;border:2px solid var(--accent);flex:none}
.c-news .ntitle{font-size:16px;font-weight:700;line-height:1.3;margin:4px 0}
.c-news .nbtn{display:flex;gap:8px;margin-top:10px}.c-news button{background:#1a1a1a;color:#fff;border:1px solid #2a2a2a;border-radius:10px;padding:7px 12px;font:inherit;font-size:12.5px;cursor:pointer}
.c-news button:first-child{border-color:var(--accent);color:var(--accent)}
.c-news .nrow{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin-top:10px}.c-news .nx{background:#141414;border-radius:10px;padding:6px 8px;font-size:11px;color:#bbb;line-height:1.25}
.c-play{display:flex;gap:12px;align-items:center}.c-play .pmeta{flex:1}.c-play .ptitle,.c-dia .ptitle{font-size:15px;font-weight:700}
.c-play .eq{width:40px;height:40px;border-radius:10px;background:#161616;display:flex;align-items:flex-end;justify-content:center;gap:3px;padding:9px;flex:none}
.c-play .eq i{width:4px;background:var(--accent);border-radius:2px;animation:eq 1s infinite ease-in-out}.c-play .eq i:nth-child(2){animation-delay:.2s}.c-play .eq i:nth-child(3){animation-delay:.4s}.c-play .eq i:nth-child(4){animation-delay:.1s}
@keyframes eq{0%,100%{height:5px}50%{height:20px}}
.c-play .prog{height:3px;background:#262626;border-radius:2px;margin-top:8px;overflow:hidden}.c-play .prog span{display:block;height:100%;width:30%;background:var(--accent);animation:prog 30s linear infinite}
@keyframes prog{to{width:100%}}
.c-pc .mt{display:grid;grid-template-columns:54px minmax(0,1fr) auto;gap:8px;align-items:center;font-size:12.5px;margin-top:6px}.c-pc .mt b{font-weight:600}
.c-pc .mbar{height:6px;background:#262626;border-radius:3px;overflow:hidden}.c-pc .mbar i{display:block;height:100%;background:var(--accent)}
@media(prefers-reduced-motion:reduce){.card,.c-play .eq i,.c-play .prog span{animation:none}}
`;
