// Cérebro do assistente: conversa com qualquer IA compatível com a API da
// OpenAI (Gemini, Groq, OpenRouter, Ollama...) e deixa a IA chamar
// ferramentas. Roda igual no PC (Electron) e no celular (Android).
import { parseSimple } from './simple.mjs';

export const PROVIDERS = {
  gemini: {
    label: 'Google Gemini (grátis com chave do AI Studio)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
    needsKey: true,
    keyUrl: 'https://aistudio.google.com/apikey',
  },
  groq: {
    label: 'Groq (grátis, muito rápido)',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    needsKey: true,
    keyUrl: 'https://console.groq.com/keys',
  },
  openrouter: {
    label: 'OpenRouter (modelos gratuitos)',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'meta-llama/llama-3.3-70b-instruct:free',
    needsKey: true,
    keyUrl: 'https://openrouter.ai/keys',
  },
  ollama: {
    label: 'Ollama no próprio PC (offline)',
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'qwen3:4b',
    needsKey: false,
  },
  custom: {
    label: 'Outro servidor compatível com OpenAI',
    baseUrl: '',
    model: '',
    needsKey: false,
  },
  simples: {
    label: 'Modo simples (sem IA, só comandos)',
    needsKey: false,
  },
};

const PERSONALITIES = {
  parceiro:
    'Você é um parceiro brasileiro, descontraído e bem-humorado. Fala de forma natural, como um amigo esperto, com uma piadinha leve de vez em quando.',
  mordomo:
    'Você é um mordomo digital elegante e levemente irônico, sempre educado. Chama o usuário de "senhor" e tem um humor seco e refinado.',
  direto:
    'Você é extremamente objetivo. Responde no menor número de palavras possível, sem enfeites.',
  sarcastico:
    'Você é sarcástico e provocador, mas no fundo leal e prestativo. Faz comentários espirituosos, sem nunca ser ofensivo.',
  animado:
    'Você é animado e motivador, cheio de energia positiva, e comemora as pequenas vitórias do usuário.',
};
export const PERSONALITY_NAMES = Object.keys(PERSONALITIES);

export function buildSystemPrompt(cfg, extra = {}) {
  const now = new Date();
  const lines = [
    `Seu nome é ${cfg.name || 'Jarvis'}. Você é o assistente pessoal de ${cfg.userName || 'o usuário'}, que vive numa barra no topo da tela do PC e também no celular dele.`,
    PERSONALITIES[cfg.personality] || PERSONALITIES.parceiro,
    'Sempre responda em português do Brasil.',
    'Suas respostas são faladas em voz alta: seja curto (1 a 3 frases), sem markdown, sem listas longas, sem emojis.',
    'Quando o pedido puder ser resolvido com uma ferramenta, use a ferramenta em vez de explicar como fazer. Nunca invente que fez algo que não fez.',
    'Se uma ferramenta pedir confirmação, pergunte ao usuário de forma curta antes de seguir.',
    `Agora são ${now.toLocaleString('pt-BR', { dateStyle: 'full', timeStyle: 'short' })}.`,
    `O pedido veio do ${extra.device === 'celular' ? 'CELULAR' : 'PC'}. Ações como abrir sites, tocar música ou abrir apps acontecem por padrão nesse aparelho, a menos que o usuário diga outro.`,
  ];
  if (extra.phoneOnline !== undefined)
    lines.push(extra.phoneOnline ? 'O celular está conectado ao PC agora.' : 'O celular não está conectado agora.');
  if (extra.pcOnline === false) lines.push('O PC está desligado ou fora de alcance: só dá para agir no celular.');
  if (extra.memories?.length)
    lines.push('Coisas que você sabe sobre o usuário:\n- ' + extra.memories.join('\n- '));
  if (extra.habits?.length) lines.push('Hábitos observados: ' + extra.habits.join('; '));
  if (cfg.customPrompt) lines.push(cfg.customPrompt);
  return lines.join('\n');
}

function toOpenAiTools(tools) {
  return tools.map((t) => ({
    type: 'function',
    function: { name: t.name, description: t.description, parameters: t.parameters || { type: 'object', properties: {} } },
  }));
}

export function createBrain({ getConfig, getTools, getContext, fetchImpl }) {
  const doFetch = fetchImpl || ((...a) => fetch(...a));
  const histories = new Map(); // por aparelho

  function history(device) {
    if (!histories.has(device)) histories.set(device, []);
    return histories.get(device);
  }

  async function callModel(cfg, messages, tools) {
    const p = PROVIDERS[cfg.provider] || PROVIDERS.gemini;
    const baseUrl = (cfg.baseUrl || p.baseUrl || '').replace(/\/$/, '');
    const model = cfg.model || p.model;
    const headers = { 'Content-Type': 'application/json' };
    if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
    const body = { model, messages, temperature: 0.6 };
    if (tools.length) {
      body.tools = toOpenAiTools(tools);
      body.tool_choice = 'auto';
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45000);
    try {
      const res = await doFetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      const text = await res.text();
      if (!res.ok) throw new Error(`IA respondeu ${res.status}: ${text.slice(0, 300)}`);
      const data = JSON.parse(text);
      return data.choices?.[0]?.message || { role: 'assistant', content: '' };
    } finally {
      clearTimeout(timer);
    }
  }

  async function runTool(tools, name, args, ctx) {
    const tool = tools.find((t) => t.name === name);
    if (!tool) return { ok: false, erro: `ferramenta ${name} não existe` };
    try {
      let out = await tool.run(args || {}, ctx);
      if (out === undefined) out = { ok: true };
      ctx.results?.push({ tool: name, out });
      return out;
    } catch (e) {
      return { ok: false, erro: String(e?.message || e) };
    }
  }

  // Modo simples: entende comandos comuns sem IA nenhuma.
  async function askSimple(text, ctx, tools) {
    const intent = parseSimple(text, getConfig());
    if (!intent) {
      return {
        reply: 'No modo simples eu só entendo comandos diretos, tipo "toca lofi", "abre o Chrome", "volume 30" ou "me lembra de beber água em 20 minutos".',
        actions: ctx.actions, results: ctx.results,
      };
    }
    const tool = tools.find((t) => t.name === intent.tool);
    if (!tool) return { reply: 'Isso eu não consigo fazer neste aparelho.', actions: ctx.actions, results: ctx.results, usedTools: [] };
    if (tool.confirm) {
      pendingConfirm.set(ctx.device, { name: intent.tool, args: intent.args });
      return { reply: tool.confirm(intent.args), actions: [], usedTools: [intent.tool], awaitingConfirm: true };
    }
    const out = await runTool(tools, intent.tool, intent.args, ctx);
    const reply = out?.fala || out?.erro || intent.say || 'Feito.';
    ctx.onTool?.(intent.tool, intent.args, out);
    return { reply, actions: ctx.actions, results: ctx.results, usedTools: [intent.tool] };
  }

  async function ask(text, { device = 'pc', onTool } = {}) {
    const cfg = getConfig();
    const tools = getTools(device);
    const ctx = { device, actions: [], onTool, confirmed: false, results: [] };
    const pending = pendingConfirm.get(device);

    // Resposta a uma confirmação pendente ("sim"/"não").
    if (pending) {
      pendingConfirm.delete(device);
      if (/^\s*(sim|pode|confirmo|claro|manda|vai|ok|isso|positivo|faz)\b/i.test(text)) {
        const out = await runTool(tools, pending.name, pending.args, { ...ctx, confirmed: true });
        onTool?.(pending.name, pending.args, out);
        return { reply: out?.fala || (out?.ok === false ? `Não deu: ${out.erro}` : 'Feito.'), actions: ctx.actions, results: ctx.results };
      }
      if (/^\s*(n[aã]o|cancela|deixa|esquece|para)\b/i.test(text)) return { reply: 'Beleza, cancelado.', actions: [] };
    }

    if (cfg.provider === 'simples') return askSimple(text, ctx, tools);

    const p = PROVIDERS[cfg.provider];
    if (p?.needsKey && !cfg.apiKey) {
      // Sem chave: usa o modo simples para não deixar o usuário na mão.
      const r = await askSimple(text, ctx, tools);
      if (r.usedTools) return r;
      return { reply: 'Ainda não tenho uma chave de IA. Abra as configurações e cole sua chave grátis do Gemini ou do Groq.', actions: [] };
    }

    const hist = history(device);
    const system = buildSystemPrompt(cfg, { device, ...(await getContext?.(device)) });
    hist.push({ role: 'user', content: text });
    while (hist.length > 16) hist.shift();
    // Não deixa uma resposta de ferramenta órfã no começo do histórico.
    while (hist.length && hist[0].role !== 'user') hist.shift();

    const messages = [{ role: 'system', content: system }, ...hist];
    const used = [];
    try {
      for (let round = 0; round < 6; round++) {
        const msg = await callModel(cfg, messages, tools);
        const calls = msg.tool_calls || [];
        if (!calls.length) {
          const reply = cleanReply(msg.content) || 'Feito.';
          hist.push({ role: 'assistant', content: reply });
          return { reply, actions: ctx.actions, results: ctx.results, usedTools: used };
        }
        const assistantMsg = { role: 'assistant', content: msg.content || '', tool_calls: calls };
        messages.push(assistantMsg);
        hist.push(assistantMsg);
        for (const call of calls) {
          let args = {};
          try {
            args = JSON.parse(call.function?.arguments || '{}');
          } catch {}
          const name = call.function?.name;
          const tool = tools.find((t) => t.name === name);
          let out;
          if (tool?.confirm && !ctx.confirmed) {
            pendingConfirm.set(device, { name, args });
            out = { ok: false, precisa_confirmar: true, fala: tool.confirm(args) };
          } else {
            out = await runTool(tools, name, args, ctx);
          }
          used.push(name);
          onTool?.(name, args, out);
          const toolMsg = { role: 'tool', tool_call_id: call.id, content: JSON.stringify(out).slice(0, 6000) };
          messages.push(toolMsg);
          hist.push(toolMsg);
          if (out?.precisa_confirmar) {
            hist.push({ role: 'assistant', content: out.fala });
            return { reply: out.fala, actions: ctx.actions, results: ctx.results, usedTools: used, awaitingConfirm: true };
          }
        }
      }
      return { reply: 'Fiz o que deu, mas me perdi no meio do caminho. Pode repetir?', actions: ctx.actions, results: ctx.results, usedTools: used };
    } catch (e) {
      hist.pop();
      // IA fora do ar: tenta resolver como comando simples.
      const r = await askSimple(text, ctx, tools);
      if (r.usedTools) return r;
      return { reply: `Minha IA não respondeu agora (${String(e.message || e).slice(0, 120)}).`, actions: [], error: true };
    }
  }

  const pendingConfirm = new Map();

  return {
    ask,
    reset(device) {
      histories.delete(device);
      pendingConfirm.delete(device);
    },
  };
}

function cleanReply(s) {
  if (!s) return '';
  return String(s)
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .replace(/\*\*?|__|`+|#+\s/g, '')
    .trim();
}
