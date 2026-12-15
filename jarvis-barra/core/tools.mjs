// Ferramentas que a IA pode usar no PC (e algumas que agem no celular).
import { win, sh, isWindows } from './win.mjs';

const KNOWN_APPS = {
  chrome: 'start chrome',
  'google chrome': 'start chrome',
  edge: 'start msedge',
  navegador: 'start msedge',
  firefox: 'start firefox',
  spotify: 'start spotify:',
  whatsapp: 'start whatsapp:',
  calculadora: 'start calc',
  'bloco de notas': 'start notepad',
  notepad: 'start notepad',
  explorador: 'start explorer',
  'explorador de arquivos': 'start explorer',
  arquivos: 'start explorer',
  downloads: 'start "" "%USERPROFILE%\\Downloads"',
  documentos: 'start "" "%USERPROFILE%\\Documents"',
  configuracoes: 'start ms-settings:',
  'configurações': 'start ms-settings:',
  terminal: 'start wt || start cmd',
  cmd: 'start cmd',
  powershell: 'start powershell',
  'vs code': 'start code',
  vscode: 'start code',
  code: 'start code',
  'gerenciador de tarefas': 'start taskmgr',
  paint: 'start mspaint',
  camera: 'start microsoft.windows.camera:',
  'câmera': 'start microsoft.windows.camera:',
  email: 'start outlookmail:',
  calendario: 'start outlookcal:',
  'calendário': 'start outlookcal:',
  loja: 'start ms-windows-store:',
  steam: 'start steam:',
  discord: 'start discord:',
};

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

async function getText(url, opts = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), opts.timeout || 12000);
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'pt-BR,pt;q=0.9' }, signal: ctrl.signal, ...opts });
    if (!r.ok) throw new Error(`site respondeu ${r.status}`);
    return await r.text();
  } finally {
    clearTimeout(t);
  }
}

const decode = (s) =>
  String(s || '')
    .replace(/<!\[CDATA\[|\]\]>/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .trim();

export async function youtubeFirst(query) {
  const html = await getText(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}&hl=pt-BR`);
  const m = html.match(/"videoRenderer":\{"videoId":"([\w-]{11})"[\s\S]{0,1500}?"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/);
  if (m) return { id: m[1], title: JSON.parse(`"${m[2]}"`) };
  const id = html.match(/"videoId":"([\w-]{11})"/)?.[1];
  if (!id) throw new Error('não achei esse vídeo no YouTube');
  return { id, title: query };
}

export async function weather(city) {
  const q = city || 'São Paulo';
  const geo = JSON.parse(await getText(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=pt`));
  const g = geo.results?.[0];
  if (!g) throw new Error(`não achei a cidade ${q}`);
  const w = JSON.parse(
    await getText(
      `https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m&hourly=temperature_2m,weather_code,precipitation_probability&forecast_hours=12&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&timezone=auto&forecast_days=3`,
    ),
  );
  const codes = {
    0: 'céu limpo', 1: 'quase limpo', 2: 'parcialmente nublado', 3: 'nublado', 45: 'neblina', 48: 'neblina', 51: 'garoa fraca', 53: 'garoa', 55: 'garoa forte',
    61: 'chuva fraca', 63: 'chuva', 65: 'chuva forte', 71: 'neve', 80: 'pancadas de chuva', 81: 'pancadas de chuva', 82: 'temporal', 95: 'tempestade', 96: 'tempestade com granizo', 99: 'tempestade com granizo',
  };
  const dias = w.daily.time.map((d, i) => ({
    dia: d,
    max: w.daily.temperature_2m_max[i],
    min: w.daily.temperature_2m_min[i],
    chance_chuva: w.daily.precipitation_probability_max[i],
    condicao: codes[w.daily.weather_code[i]] || '',
  }));
  return {
    cidade: `${g.name}${g.admin1 ? ', ' + g.admin1 : ''}`,
    agora: {
      temperatura: w.current.temperature_2m,
      sensacao: w.current.apparent_temperature,
      umidade: w.current.relative_humidity_2m,
      vento_kmh: w.current.wind_speed_10m,
      condicao: codes[w.current.weather_code] || '',
      codigo: w.current.weather_code,
    },
    por_hora: (w.hourly?.time || []).slice(1, 6).map((t, i) => ({
      hora: t.slice(11, 13) + 'h',
      temp: w.hourly.temperature_2m[i + 1],
      codigo: w.hourly.weather_code[i + 1],
      chuva: w.hourly.precipitation_probability?.[i + 1] ?? 0,
    })),
    proximos_dias: dias,
  };
}

export async function news(topic) {
  const url = topic
    ? `https://news.google.com/rss/search?q=${encodeURIComponent(topic)}&hl=pt-BR&gl=BR&ceid=BR:pt-419`
    : 'https://news.google.com/rss?hl=pt-BR&gl=BR&ceid=BR:pt-419';
  const xml = await getText(url);
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 6);
  return items.map((m) => {
    const it = m[1];
    const get = (tag) => decode(it.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`))?.[1] || '');
    const fonte = get('source');
    let titulo = get('title');
    if (fonte && titulo.endsWith(' - ' + fonte)) titulo = titulo.slice(0, -(fonte.length + 3));
    return { titulo, link: get('link'), fonte };
  });
}

export async function webSearch(q) {
  const html = await getText(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}&kl=br-pt`);
  const out = [];
  const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?class="result__snippet"[^>]*>([\s\S]*?)<\/(?:a|td|div)>/g;
  let m;
  while ((m = re.exec(html)) && out.length < 5) {
    let link = decode(m[1]);
    const u = link.match(/uddg=([^&]+)/);
    if (u) link = decodeURIComponent(u[1]);
    out.push({ titulo: decode(m[2]), resumo: decode(m[3]), link });
  }
  return out;
}

function normUrl(u) {
  u = String(u || '').trim();
  if (!u) throw new Error('faltou o endereço');
  if (/^[a-z][\w+.-]*:/i.test(u)) return u;
  return 'https://' + u.replace(/^\/+/, '');
}
const q = (s) => String(s).replace(/"/g, "'");

export function createPcTools({ store, scheduler, hub, openExternal, openPath, notifyBar }) {
  // Executa a ação no aparelho certo (PC ou celular).
  async function onDevice(args, ctx, phoneAction, pcFn) {
    const where = args.onde === 'celular' || args.onde === 'pc' ? args.onde : ctx.device;
    if (where === 'celular') {
      if (ctx.device === 'celular') {
        ctx.actions.push(phoneAction);
        return { ok: true, onde: 'celular' };
      }
      if (!hub.phoneOnline()) throw new Error('o celular não está conectado agora');
      hub.sendToPhones(phoneAction);
      return { ok: true, onde: 'celular' };
    }
    await pcFn();
    return { ok: true, onde: 'pc' };
  }
  const openPc = (url) => openExternal(url);
  const onde = { type: 'string', enum: ['pc', 'celular'], description: 'Onde fazer. Padrão: o aparelho de onde veio o pedido.' };

  return [
    {
      name: 'falar',
      description: 'Só responde algo para o usuário (uso interno).',
      parameters: { type: 'object', properties: { texto: { type: 'string' } }, required: ['texto'] },
      run: async (a) => ({ ok: true, fala: a.texto }),
    },
    {
      name: 'hora',
      description: 'Mostra a hora e a data de agora num cartão.',
      parameters: { type: 'object', properties: {} },
      run: async () => {
        const d = new Date();
        return { ok: true, fala: `Agora são ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}, ${d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}.` };
      },
    },
    {
      name: 'agenda',
      description: 'Resumo do dia do usuário ("meu dia", "o que tenho hoje"): tarefas pendentes e lembretes de hoje, num cartão.',
      parameters: { type: 'object', properties: {} },
      run: async () => {
        const fim = new Date();
        fim.setHours(23, 59, 59, 999);
        const lembretes = scheduler.listReminders().filter((r) => r.quando <= fim.getTime());
        const tarefas = store.data.tasks.filter((t) => !t.feita).map((t) => t.texto);
        return { ok: true, tarefas, lembretes: lembretes.map((r) => ({ texto: r.texto, quando: r.quando })) };
      },
    },
    {
      name: 'abrir_app',
      description: 'Abre um programa no PC (Chrome, Spotify, VS Code, Steam, OBS, Discord, calculadora...) ou um app no celular.',
      parameters: { type: 'object', properties: { nome: { type: 'string' }, onde }, required: ['nome'] },
      run: async (a, ctx) => {
        const nome = String(a.nome).trim();
        const key = nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
        return onDevice(a, ctx, { type: 'openApp', name: nome }, async () => {
          const known = KNOWN_APPS[key] || KNOWN_APPS[nome.toLowerCase()];
          if (known) return sh(known);
          const found = await win('findApp', { nome });
          if (found?.path) return openPath(found.path);
          if (found?.appid) return sh(`start "" explorer.exe "shell:AppsFolder\\${found.appid}"`);
          await sh(`start "" "${q(nome)}"`).catch(() => {
            throw new Error(`não achei o programa ${nome}`);
          });
        });
      },
    },
    {
      name: 'fechar_app',
      description: 'Fecha um programa aberto no PC.',
      parameters: { type: 'object', properties: { nome: { type: 'string' } }, required: ['nome'] },
      confirm: (a) => `Fecho o ${a.nome}? Se tiver algo não salvo, pode perder.`,
      run: async (a) => {
        const n = await win('closeApp', { nome: a.nome });
        return n ? { ok: true, fala: `Fechei o ${a.nome}.` } : { ok: false, erro: `não achei o ${a.nome} aberto` };
      },
    },
    {
      name: 'abrir_site',
      description: 'Abre um site ou link no navegador do PC ou do celular.',
      parameters: { type: 'object', properties: { url: { type: 'string' }, onde }, required: ['url'] },
      run: async (a, ctx) => {
        const url = normUrl(a.url);
        return onDevice(a, ctx, { type: 'open', url }, () => openPc(url));
      },
    },
    {
      name: 'tocar_youtube',
      description: 'Toca um vídeo ou música no YouTube (pesquisa e abre o primeiro resultado).',
      parameters: { type: 'object', properties: { busca: { type: 'string' }, onde }, required: ['busca'] },
      run: async (a, ctx) => {
        const v = await youtubeFirst(a.busca);
        const url = `https://www.youtube.com/watch?v=${v.id}`;
        const r = await onDevice(a, ctx, { type: 'open', url }, () => openPc(url + '&autoplay=1'));
        return { ...r, tocando: v.title };
      },
    },
    {
      name: 'tocar_spotify',
      description: 'Abre o Spotify pesquisando uma música, artista ou playlist.',
      parameters: { type: 'object', properties: { busca: { type: 'string' }, onde }, required: ['busca'] },
      run: async (a, ctx) => {
        const uri = `spotify:search:${encodeURIComponent(a.busca)}`;
        const r = await onDevice(a, ctx, { type: 'open', url: uri }, () => openPc(uri));
        return { ...r, busca: a.busca, obs: 'abriu a busca no Spotify; o usuário escolhe a faixa (ou peça "play")' };
      },
    },
    {
      name: 'midia',
      description: 'Controla a música/vídeo que está tocando no PC: play_pause, proxima, anterior, parar.',
      parameters: { type: 'object', properties: { acao: { type: 'string', enum: ['play_pause', 'proxima', 'anterior', 'parar'] } }, required: ['acao'] },
      run: async (a) => {
        await win('media', { acao: a.acao });
        return { ok: true };
      },
    },
    {
      name: 'volume',
      description:
        'Volume do PC. nivel = 0 a 100; mudar = somar/subtrair (ex: 10 ou -10); mudo = true/false; app = nome do programa para mudar só o volume dele (ex: spotify, chrome, discord); listar = true mostra os apps tocando som.',
      parameters: {
        type: 'object',
        properties: { nivel: { type: 'number' }, mudar: { type: 'number' }, mudo: { type: 'boolean' }, app: { type: 'string' }, listar: { type: 'boolean' } },
      },
      run: async (a) => {
        if (a.listar) return { ok: true, apps: await win('listApps') };
        if (a.app) {
          let nivel = a.nivel ?? -1;
          if (a.mudar != null) {
            const apps = await win('listApps');
            const cur = apps.find((x) => x.app.toLowerCase().includes(a.app.toLowerCase()));
            nivel = Math.max(0, Math.min(100, (cur?.volume ?? 50) + a.mudar));
          }
          const n = await win('setAppVolume', { app: a.app, nivel, mudo: a.mudo == null ? -1 : a.mudo ? 1 : 0 });
          if (!n) return { ok: false, erro: `o ${a.app} não está tocando som agora` };
          return { ok: true, app: a.app, nivel };
        }
        if (a.mudo != null) {
          await win('setMute', { mudo: !!a.mudo });
          return { ok: true, mudo: !!a.mudo };
        }
        let nivel = a.nivel;
        if (a.mudar != null) nivel = (await win('getVolume')).volume + a.mudar;
        if (nivel == null) return { ok: true, ...(await win('getVolume')) };
        return { ok: true, volume: await win('setVolume', { nivel }) };
      },
    },
    {
      name: 'clima',
      description: 'Previsão do tempo agora e nos próximos dias.',
      parameters: { type: 'object', properties: { cidade: { type: 'string' } } },
      run: async (a) => ({ ok: true, ...(await weather(a.cidade || store.config.city)) }),
    },
    {
      name: 'noticias',
      description: 'Manchetes de notícias do Brasil, ou sobre um tema.',
      parameters: { type: 'object', properties: { tema: { type: 'string' } } },
      run: async (a) => ({ ok: true, manchetes: await news(a.tema) }),
    },
    {
      name: 'pesquisar_web',
      description: 'Pesquisa na internet e devolve resultados para você resumir. Use para fatos atuais, preços, dúvidas.',
      parameters: { type: 'object', properties: { consulta: { type: 'string' } }, required: ['consulta'] },
      run: async (a) => ({ ok: true, resultados: await webSearch(a.consulta) }),
    },
    {
      name: 'lembrete',
      description: 'Cria lembrete/timer (em_minutos OU horario HH:MM), lista ou cancela lembretes. Avisa no PC e no celular.',
      parameters: {
        type: 'object',
        properties: {
          acao: { type: 'string', enum: ['criar', 'listar', 'cancelar'] },
          texto: { type: 'string' },
          em_minutos: { type: 'number' },
          horario: { type: 'string', description: 'HH:MM' },
          id: { type: 'string' },
        },
      },
      run: async (a) => {
        const acao = a.acao || 'criar';
        if (acao === 'listar')
          return { ok: true, lembretes: scheduler.listReminders().map((r) => ({ id: r.id, texto: r.texto, quando: new Date(r.quando).toLocaleString('pt-BR') })) };
        if (acao === 'cancelar') return { ok: scheduler.cancelReminder(a.id) };
        const r = scheduler.addReminder(a);
        hub.sendToPhones({ type: 'reminders', reminders: scheduler.listReminders() });
        return { ok: true, texto: r.texto, quando: new Date(r.quando).toLocaleString('pt-BR', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) };
      },
    },
    {
      name: 'tarefas',
      description: 'Lista de tarefas: adicionar, listar, concluir (pelo texto ou número), limpar concluídas.',
      parameters: { type: 'object', properties: { acao: { type: 'string', enum: ['adicionar', 'listar', 'concluir', 'limpar'] }, texto: { type: 'string' } }, required: ['acao'] },
      run: async (a) => {
        const tasks = store.data.tasks;
        if (a.acao === 'adicionar') tasks.push({ texto: a.texto, feita: false, criada: Date.now() });
        if (a.acao === 'concluir') {
          const n = Number(a.texto);
          const pend = tasks.filter((t) => !t.feita);
          const t = !isNaN(n) && n > 0 ? pend[n - 1] : pend.find((x) => x.texto.toLowerCase().includes(String(a.texto || '').toLowerCase()));
          if (!t) return { ok: false, erro: 'não achei essa tarefa' };
          t.feita = true;
        }
        if (a.acao === 'limpar') store.data.tasks = tasks.filter((t) => !t.feita);
        store.saveData();
        const pend = store.data.tasks.filter((t) => !t.feita);
        return { ok: true, pendentes: pend.map((t, i) => `${i + 1}. ${t.texto}`), pendentes_lista: pend.map((t) => t.texto) };
      },
    },
    {
      name: 'memorizar',
      description: 'Guarda um fato sobre o usuário para lembrar para sempre (gostos, nomes, telefones, rotina).',
      parameters: { type: 'object', properties: { fato: { type: 'string' } }, required: ['fato'] },
      run: async (a) => {
        store.data.memories.push(a.fato);
        if (store.data.memories.length > 200) store.data.memories.shift();
        store.saveData();
        return { ok: true };
      },
    },
    {
      name: 'esquecer',
      description: 'Apaga da memória fatos que contenham um trecho.',
      parameters: { type: 'object', properties: { trecho: { type: 'string' } }, required: ['trecho'] },
      run: async (a) => {
        const before = store.data.memories.length;
        store.data.memories = store.data.memories.filter((m) => !m.toLowerCase().includes(a.trecho.toLowerCase()));
        store.saveData();
        return { ok: true, apagados: before - store.data.memories.length };
      },
    },
    {
      name: 'bloquear_pc',
      description: 'Bloqueia a tela do PC.',
      parameters: { type: 'object', properties: {} },
      run: async () => {
        await win('lock');
        return { ok: true };
      },
    },
    {
      name: 'desligar_pc',
      description: 'Desliga, reinicia ou suspende o PC (opcionalmente daqui a X minutos), ou cancela um desligamento agendado.',
      parameters: { type: 'object', properties: { acao: { type: 'string', enum: ['desligar', 'reiniciar', 'suspender', 'cancelar'] }, em_minutos: { type: 'number' } }, required: ['acao'] },
      confirm: (a) =>
        a.acao === 'cancelar' ? 'Cancelo o desligamento agendado?' : `Confirma ${a.acao} o PC${a.em_minutos ? ` daqui a ${a.em_minutos} minutos` : ' agora'}?`,
      run: async (a) => {
        const s = Math.round((a.em_minutos || 0) * 60);
        if (a.acao === 'cancelar') await sh('shutdown /a');
        else if (a.acao === 'desligar') await sh(`shutdown /s /t ${s || 5}`);
        else if (a.acao === 'reiniciar') await sh(`shutdown /r /t ${s || 5}`);
        else await sh('rundll32.exe powrprof.dll,SetSuspendState 0,1,0');
        return { ok: true };
      },
    },
    {
      name: 'limpar_pc',
      description: 'Limpa arquivos temporários, caches e (opcional) a lixeira, criando antes um ponto de restauração do Windows.',
      parameters: { type: 'object', properties: { lixeira: { type: 'boolean' } } },
      confirm: (a) => `Vou criar um ponto de restauração e apagar arquivos temporários${a.lixeira ? ' e esvaziar a lixeira' : ''}. O Windows vai pedir permissão de administrador. Posso?`,
      run: async (a) => {
        const r = await win('clean', { restorePoint: true, lixeira: !!a.lixeira }, 300000);
        return { ok: true, ...r };
      },
    },
    {
      name: 'apps_inicializacao',
      description: 'Lista os programas que iniciam junto com o Windows (para deixar o PC mais leve).',
      parameters: { type: 'object', properties: {} },
      run: async () => ({ ok: true, apps: await win('startupApps') }),
    },
    {
      name: 'info_pc',
      description: 'Uso de CPU, RAM, disco, bateria e janela ativa do PC.',
      parameters: { type: 'object', properties: {} },
      run: async () => ({ ok: true, ...(await win('sysinfo')), janela_ativa: await win('activeWindow').catch(() => '') }),
    },
    {
      name: 'digitar',
      description: 'Digita (cola) um texto na janela ativa do PC.',
      parameters: { type: 'object', properties: { texto: { type: 'string' } }, required: ['texto'] },
      run: async (a) => {
        notifyBar({ hideSoon: true });
        await new Promise((r) => setTimeout(r, 400));
        await win('type', { texto: a.texto });
        return { ok: true };
      },
    },
    {
      name: 'area_transferencia',
      description: 'Copia um texto para a área de transferência do PC ou do celular, ou lê o que está copiado no PC.',
      parameters: { type: 'object', properties: { acao: { type: 'string', enum: ['copiar', 'ler'] }, texto: { type: 'string' }, onde } },
      run: async (a, ctx) => {
        if (a.acao === 'ler') return { ok: true, texto: String(await win('getClipboard')).slice(0, 3000) };
        return onDevice(a, ctx, { type: 'clipboard', text: a.texto }, () => win('setClipboard', { texto: a.texto }));
      },
    },
    {
      name: 'enviar_celular',
      description: 'Manda uma notificação para o celular do usuário (texto e/ou link). Use para "manda pro meu celular".',
      parameters: { type: 'object', properties: { texto: { type: 'string' }, link: { type: 'string' } }, required: ['texto'] },
      run: async (a) => {
        if (!hub.phoneOnline()) return { ok: false, erro: 'o celular não está conectado agora' };
        hub.sendToPhones({ type: 'notify', title: store.config.name, body: a.texto, url: a.link || '' });
        return { ok: true };
      },
    },
    {
      name: 'whatsapp',
      description: 'Abre o WhatsApp com uma mensagem pronta (para um número com DDD, ou para escolher o contato). O usuário só aperta enviar.',
      parameters: { type: 'object', properties: { numero: { type: 'string', description: 'só dígitos com DDI 55, ex 5511999998888' }, mensagem: { type: 'string' }, onde }, required: ['mensagem'] },
      run: async (a, ctx) => {
        const num = String(a.numero || '').replace(/\D/g, '');
        const url = num ? `https://wa.me/${num}?text=${encodeURIComponent(a.mensagem)}` : `whatsapp://send?text=${encodeURIComponent(a.mensagem)}`;
        return onDevice(a, ctx, { type: 'open', url }, () => openPc(url));
      },
    },
    {
      name: 'email',
      description: 'Abre um e-mail pronto no Gmail (ou outro) para o usuário revisar e enviar.',
      parameters: {
        type: 'object',
        properties: { para: { type: 'string' }, assunto: { type: 'string' }, corpo: { type: 'string' }, servico: { type: 'string', enum: ['gmail', 'outlook', 'padrao'] }, onde },
      },
      run: async (a, ctx) => {
        const e = encodeURIComponent;
        let url;
        if (a.servico === 'outlook') url = `https://outlook.live.com/mail/0/deeplink/compose?to=${e(a.para || '')}&subject=${e(a.assunto || '')}&body=${e(a.corpo || '')}`;
        else if (a.servico === 'padrao') url = `mailto:${a.para || ''}?subject=${e(a.assunto || '')}&body=${e(a.corpo || '')}`;
        else url = `https://mail.google.com/mail/?view=cm&fs=1&to=${e(a.para || '')}&su=${e(a.assunto || '')}&body=${e(a.corpo || '')}`;
        return onDevice(a, ctx, { type: 'open', url }, () => openPc(url));
      },
    },
    {
      name: 'telegram',
      description: 'Abre o Telegram para compartilhar uma mensagem.',
      parameters: { type: 'object', properties: { mensagem: { type: 'string' }, onde }, required: ['mensagem'] },
      run: async (a, ctx) => {
        const url = `tg://msg?text=${encodeURIComponent(a.mensagem)}`;
        return onDevice(a, ctx, { type: 'open', url }, () => openPc(url));
      },
    },
    {
      name: 'claude_code',
      description: 'Abre o Claude Code no terminal do PC já com um pedido de programação, numa pasta de projeto.',
      parameters: { type: 'object', properties: { pedido: { type: 'string' }, pasta: { type: 'string' } }, required: ['pedido'] },
      run: async (a) => {
        const pasta = a.pasta || store.config.claudeFolder || '%USERPROFILE%';
        const pedido = String(a.pedido).replace(/["%^&|<>]/g, ' ');
        await sh(`start "Claude Code" cmd /k "cd /d "${q(pasta)}" && claude "${pedido}""`);
        return { ok: true, pasta };
      },
    },
    {
      name: 'atalho',
      description: `Roda um atalho/automação criado pelo usuário (teclas para OBS/jogos, comandos, sites, webhooks de casa inteligente, n8n, Zapier, Make, IFTTT, Home Assistant). Atalhos: ${'${ATALHOS}'}`,
      parameters: { type: 'object', properties: { nome: { type: 'string' } }, required: ['nome'] },
      run: async (a, ctx) => {
        const list = store.config.shortcuts || [];
        const n = String(a.nome).toLowerCase();
        const s = list.find((x) => x.nome.toLowerCase() === n) || list.find((x) => x.nome.toLowerCase().includes(n) || n.includes(x.nome.toLowerCase()));
        if (!s) return { ok: false, erro: `não existe atalho "${a.nome}". Existentes: ${list.map((x) => x.nome).join(', ') || 'nenhum'}` };
        if (s.tipo === 'teclas') await win('sendKeys', { keys: s.valor });
        else if (s.tipo === 'comando') await sh(s.valor, { timeout: 60000 });
        else if (s.tipo === 'site') await openPc(normUrl(s.valor));
        else if (s.tipo === 'webhook') {
          const r = await fetch(s.valor, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ origem: store.config.name, atalho: s.nome, aparelho: ctx.device, quando: new Date().toISOString() }),
          });
          if (!r.ok) return { ok: false, erro: `o webhook respondeu ${r.status}` };
        }
        return { ok: true, atalho: s.nome };
      },
    },
  ].map((t) => (t.name === 'atalho' ? { ...t, get description() { return t.description.replace('${ATALHOS}', (store.config.shortcuts || []).map((x) => x.nome).join(', ') || 'nenhum ainda'); } } : t))
    .filter((t) => isWindows || !['midia', 'bloquear_pc', 'limpar_pc', 'digitar', 'apps_inicializacao'].includes(t.name) || process.env.JB_ALL_TOOLS);
}
