// Ferramentas que o celular usa sozinho quando o PC está fora do ar.
export function createPhoneTools({ getState, save, open, copy, notifyAt }) {
  const enc = encodeURIComponent;
  return [
    { name: 'falar', description: 'Responde algo.', parameters: { type: 'object', properties: { texto: { type: 'string' } } }, run: async (a) => ({ ok: true, fala: a.texto }) },
    {
      name: 'hora',
      description: 'Hora e data de agora.',
      parameters: { type: 'object', properties: {} },
      run: async () => ({ ok: true, fala: `Agora são ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.` }),
    },
    {
      name: 'abrir_site',
      description: 'Abre um site ou link no celular.',
      parameters: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
      run: async (a) => (await open(/^[a-z][\w+.-]*:/i.test(a.url) ? a.url : 'https://' + a.url), { ok: true }),
    },
    {
      name: 'abrir_app',
      description: 'Abre um app do celular (whatsapp, spotify, youtube, instagram, telegram, maps).',
      parameters: { type: 'object', properties: { nome: { type: 'string' } }, required: ['nome'] },
      run: async (a) => {
        const k = { whatsapp: 'whatsapp://', spotify: 'spotify:', youtube: 'vnd.youtube:', instagram: 'instagram://', telegram: 'tg://', maps: 'geo:0,0' }[String(a.nome).toLowerCase()];
        await open(k || `market://search?q=${enc(a.nome)}`);
        return { ok: true };
      },
    },
    {
      name: 'tocar_youtube',
      description: 'Procura e toca algo no YouTube.',
      parameters: { type: 'object', properties: { busca: { type: 'string' } }, required: ['busca'] },
      run: async (a) => (await open(`https://m.youtube.com/results?search_query=${enc(a.busca)}`), { ok: true }),
    },
    {
      name: 'tocar_spotify',
      description: 'Abre o Spotify pesquisando algo.',
      parameters: { type: 'object', properties: { busca: { type: 'string' } }, required: ['busca'] },
      run: async (a) => (await open(`spotify:search:${enc(a.busca)}`), { ok: true }),
    },
    {
      name: 'whatsapp',
      description: 'Abre o WhatsApp com mensagem pronta (numero com 55 + DDD opcional).',
      parameters: { type: 'object', properties: { numero: { type: 'string' }, mensagem: { type: 'string' } }, required: ['mensagem'] },
      run: async (a) => {
        const n = String(a.numero || '').replace(/\D/g, '');
        await open(n ? `https://wa.me/${n}?text=${enc(a.mensagem)}` : `whatsapp://send?text=${enc(a.mensagem)}`);
        return { ok: true };
      },
    },
    {
      name: 'email',
      description: 'Abre um e-mail pronto.',
      parameters: { type: 'object', properties: { para: { type: 'string' }, assunto: { type: 'string' }, corpo: { type: 'string' } } },
      run: async (a) => (await open(`mailto:${a.para || ''}?subject=${enc(a.assunto || '')}&body=${enc(a.corpo || '')}`), { ok: true }),
    },
    {
      name: 'lembrete',
      description: 'Cria um lembrete no celular (em_minutos ou horario HH:MM).',
      parameters: { type: 'object', properties: { texto: { type: 'string' }, em_minutos: { type: 'number' }, horario: { type: 'string' } } },
      run: async (a) => {
        let when;
        if (a.em_minutos != null) when = Date.now() + Number(a.em_minutos) * 60000;
        else {
          const m = String(a.horario || '').match(/(\d{1,2})[:h](\d{2})?/);
          if (!m) return { ok: false, erro: 'diga em quantos minutos ou a que horas' };
          const d = new Date();
          d.setHours(+m[1], +(m[2] || 0), 0, 0);
          if (d < new Date()) d.setDate(d.getDate() + 1);
          when = d.getTime();
        }
        await notifyAt(a.texto || 'lembrete', when);
        return { ok: true, quando: new Date(when).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) };
      },
    },
    {
      name: 'clima',
      description: 'Previsão do tempo.',
      parameters: { type: 'object', properties: { cidade: { type: 'string' } } },
      run: async (a) => {
        const g = (await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${enc(a.cidade || 'São Paulo')}&count=1&language=pt`)).json()).results?.[0];
        if (!g) return { ok: false, erro: 'cidade não encontrada' };
        const w = await (
          await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}&current=temperature_2m,apparent_temperature,weather_code&hourly=temperature_2m,weather_code,precipitation_probability&forecast_hours=12&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=2`)
        ).json();
        return {
          ok: true,
          cidade: g.name + (g.admin1 ? ', ' + g.admin1 : ''),
          agora: { temperatura: w.current.temperature_2m, sensacao: w.current.apparent_temperature, codigo: w.current.weather_code, condicao: '' },
          proximos_dias: [{ max: w.daily.temperature_2m_max[0], min: w.daily.temperature_2m_min[0], chance_chuva: w.daily.precipitation_probability_max[0] }],
          por_hora: (w.hourly?.time || []).slice(1, 6).map((t, i) => ({ hora: t.slice(11, 13) + 'h', temp: w.hourly.temperature_2m[i + 1], codigo: w.hourly.weather_code[i + 1], chuva: w.hourly.precipitation_probability?.[i + 1] ?? 0 })),
        };
      },
    },
    {
      name: 'area_transferencia',
      description: 'Copia um texto no celular.',
      parameters: { type: 'object', properties: { texto: { type: 'string' } }, required: ['texto'] },
      run: async (a) => (await copy(a.texto), { ok: true }),
    },
    {
      name: 'memorizar',
      description: 'Guarda um fato sobre o usuário.',
      parameters: { type: 'object', properties: { fato: { type: 'string' } }, required: ['fato'] },
      run: async (a) => {
        getState().memories.push(a.fato);
        save();
        return { ok: true };
      },
    },
  ];
}
