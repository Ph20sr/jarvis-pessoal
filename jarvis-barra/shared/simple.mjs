// Entende comandos comuns sem IA (modo simples e reserva quando a IA cai).
// Devolve { tool, args } ou null.

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[?!.,;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const NUM = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  quinze: 15, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, meia: 30, cem: 100,
};
const num = (w) => (w == null ? null : /^\d+$/.test(w) ? Number(w) : NUM[w] ?? null);

export function parseSimple(text, cfg = {}) {
  let t = norm(text);
  // Tira o nome do assistente e cortesias do começo.
  const name = norm(cfg.name || 'jarvis');
  t = t.replace(new RegExp(`^(ei |e ai |ok |oi )?${name}\\s*`), '').replace(/^(por favor |pode |voce pode |consegue )/, '').trim();
  let m;
  const onde = /\b(no|pro|para o) (celular|telefone)\b/.test(t) ? 'celular' : /\b(no|pro|para o) (pc|computador)\b/.test(t) ? 'pc' : undefined;
  t = t.replace(/\b(no|pro|para o) (celular|telefone|pc|computador)\b/g, '').trim();

  // Mídia
  if (/^(pausa|pausar|pause|continua|continuar|play|despausa|retoma)\b/.test(t)) return { tool: 'midia', args: { acao: 'play_pause' } };
  if (/^(proxima|pula|passa|avanca)( musica| faixa)?$/.test(t)) return { tool: 'midia', args: { acao: 'proxima' } };
  if (/^(anterior|volta)( musica| faixa)?$/.test(t)) return { tool: 'midia', args: { acao: 'anterior' } };

  // Volume
  if ((m = t.match(/^(?:coloca |deixa |poe )?(?:o )?volume (?:do |da )?(\w[\w ]*?) (?:em|no|para|pra) (\d+)/))) {
    const app = m[1];
    if (!/^(geral|pc|computador|sistema)$/.test(app)) return { tool: 'volume', args: { app, nivel: Number(m[2]) } };
    return { tool: 'volume', args: { nivel: Number(m[2]) } };
  }
  if ((m = t.match(/volume (?:em |no |para |pra )?(\d+)/))) return { tool: 'volume', args: { nivel: Number(m[1]) } };
  if (/^(aumenta|sobe)( o)? (volume|som)/.test(t)) return { tool: 'volume', args: { mudar: 10 } };
  if (/^(abaixa|diminui|baixa)( o)? (volume|som)/.test(t)) return { tool: 'volume', args: { mudar: -10 } };
  if (/^(muta|mudo|silencia|tira o som)/.test(t)) return { tool: 'volume', args: { mudo: true } };
  if (/^(desmuta|volta o som|liga o som)/.test(t)) return { tool: 'volume', args: { mudo: false } };

  // Música
  if ((m = t.match(/^(?:toca|tocar|coloca|bota|poe) (.+?) (?:no|na) spotify$/))) return { tool: 'tocar_spotify', args: { busca: m[1], onde } };
  if ((m = t.match(/^(?:toca|tocar|coloca|bota|poe)(?: no youtube)? (.+?)(?: no youtube)?$/))) return { tool: 'tocar_youtube', args: { busca: m[1], onde } };

  // Lembretes
  if ((m = t.match(/^(?:me )?(?:lembra|lembre|avisa)(?:-me)? (?:de |que |para |pra )?(.+?) (?:em|daqui a|daqui) (\w+) (minutos?|min|horas?|segundos?)$/))) {
    let n = num(m[2]) || 1;
    if (m[3].startsWith('hora')) n *= 60;
    if (m[3].startsWith('segundo')) n = Math.max(1, Math.round(n / 60));
    return { tool: 'lembrete', args: { texto: m[1], em_minutos: n } };
  }
  if ((m = t.match(/^(?:me )?(?:lembra|lembre|avisa)(?:-me)? (?:de |que |para |pra )?(.+?) as (\d{1,2})(?:[:h ](\d{2}))?(?: horas)?$/)))
    return { tool: 'lembrete', args: { texto: m[1], horario: `${m[2].padStart(2, '0')}:${m[3] || '00'}` } };
  if ((m = t.match(/^(?:timer|temporizador|cronometro) (?:de )?(\w+) (minutos?|min)/)))
    return { tool: 'lembrete', args: { texto: 'o timer acabou', em_minutos: num(m[1]) || 1 } };

  // Tarefas
  if ((m = t.match(/^(?:adiciona|anota|coloca) (.+?) (?:na|nas) (?:lista|tarefas|minhas tarefas)/))) return { tool: 'tarefas', args: { acao: 'adicionar', texto: m[1] } };
  if (/(quais|minhas|lista de) tarefas|o que (eu )?tenho (pra|para) fazer/.test(t)) return { tool: 'tarefas', args: { acao: 'listar' } };

  // Sistema
  if (/^(bloqueia|trava)( o)? (pc|computador|tela)/.test(t)) return { tool: 'bloquear_pc', args: {} };
  if (/^(desliga)( o)? (pc|computador)/.test(t)) return { tool: 'desligar_pc', args: { acao: 'desligar' } };
  if (/^(reinicia)( o)? (pc|computador)/.test(t)) return { tool: 'desligar_pc', args: { acao: 'reiniciar' } };
  if (/(limpa|limpeza)( o| do)? (pc|computador)/.test(t)) return { tool: 'limpar_pc', args: {} };
  if ((m = t.match(/^(?:fecha|fechar|encerra) (?:o |a )?(.+)$/))) return { tool: 'fechar_app', args: { nome: m[1] } };

  // Informações
  if (/\b(que horas|horas sao)\b/.test(t)) return { tool: 'hora', args: {} };
  if (/\b(meu dia|minha agenda|o que (eu )?tenho (pra )?hoje|resumo do dia)\b/.test(t)) return { tool: 'agenda', args: {} };
  if (/\b(que dia|data de hoje)\b/.test(t))
    return { tool: 'falar', args: { texto: `Hoje é ${new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}.` } };
  if ((m = t.match(/\b(?:clima|tempo|previsao|temperatura)(?: (?:em|de|no|na) (.+))?$/))) return { tool: 'clima', args: { cidade: m[1] || '' } };
  if ((m = t.match(/^(?:noticias|novidades)(?: (?:de|sobre) (.+))?$/))) return { tool: 'noticias', args: { tema: m[1] || '' } };
  if ((m = t.match(/^(?:pesquisa|pesquise|procura|busca|google) (?:por |sobre )?(.+)$/))) return { tool: 'abrir_site', args: { url: `https://www.google.com/search?q=${encodeURIComponent(m[1])}`, onde } };

  // Atalhos e celular
  if ((m = t.match(/^(?:atalho|executa|roda|ativa|aciona) (.+)$/))) return { tool: 'atalho', args: { nome: m[1] } };
  if ((m = t.match(/^(?:manda|envia) (?:pro|para o) (?:meu )?(?:celular|telefone) (.+)$/))) return { tool: 'enviar_celular', args: { texto: m[1] } };

  // Abrir
  if ((m = t.match(/^(?:abre|abrir|abra|inicia|liga) (?:o |a )?(.+)$/))) {
    const alvo = m[1];
    if (/\.(com|br|net|org|io)\b/.test(alvo)) return { tool: 'abrir_site', args: { url: alvo, onde } };
    return { tool: 'abrir_app', args: { nome: alvo, onde } };
  }
  return null;
}
