import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocket } from 'ws';
import { parseSimple } from '../shared/simple.mjs';
import { createBrain } from '../shared/brain.mjs';
import { Store } from '../core/store.mjs';
import { Scheduler } from '../core/scheduler.mjs';
import { createHub } from '../core/server.mjs';
import { findWake } from '../renderer/voice.mjs';

test('modo simples entende comandos comuns', () => {
  const c = { name: 'Jarvis' };
  assert.deepEqual(parseSimple('Jarvis, toca lofi', c), { tool: 'tocar_youtube', args: { busca: 'lofi', onde: undefined } });
  assert.equal(parseSimple('toca Coldplay no Spotify', c).tool, 'tocar_spotify');
  assert.deepEqual(parseSimple('volume 30', c), { tool: 'volume', args: { nivel: 30 } });
  assert.deepEqual(parseSimple('coloca o volume do spotify em 20', c), { tool: 'volume', args: { app: 'spotify', nivel: 20 } });
  assert.deepEqual(parseSimple('me lembra de beber água em 20 minutos', c).args, { texto: 'beber agua', em_minutos: 20 });
  assert.equal(parseSimple('me lembra de ligar pro João às 15:30', c).args.horario, '15:30');
  assert.equal(parseSimple('abre o chrome', c).tool, 'abrir_app');
  assert.equal(parseSimple('abre youtube.com no celular', c).args.onde, 'celular');
  assert.equal(parseSimple('bloqueia o pc', c).tool, 'bloquear_pc');
  assert.equal(parseSimple('próxima', c).args.acao, 'proxima');
  assert.equal(parseSimple('como está o tempo em Curitiba', c).args.cidade, 'curitiba');
  assert.equal(parseSimple('qual o sentido da vida', c), null);
});

test('palavra de ativação tolera erros de reconhecimento', () => {
  assert.equal(findWake('ei jarvis toca lofi', 'Jarvis').after, 'toca lofi');
  assert.equal(findWake('ei jarbas abre o chrome', 'Jarvis').after, 'abre o chrome');
  assert.ok(findWake('jar vis', 'Jarvis'));
  assert.equal(findWake('vou comprar pão', 'Jarvis'), null);
});

function mockAi(script) {
  const calls = [];
  const srv = http.createServer((req, res) => {
    let b = '';
    req.on('data', (c) => (b += c));
    req.on('end', () => {
      const body = JSON.parse(b);
      calls.push({ body, auth: req.headers.authorization });
      const msg = script(body, calls.length);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: msg }] }));
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, calls, url: `http://127.0.0.1:${srv.address().port}` })));
}

test('cérebro chama ferramenta e responde', async () => {
  const ai = await mockAi((body, n) =>
    n === 1
      ? { role: 'assistant', content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'volume', arguments: '{"nivel":40}' } }] }
      : { role: 'assistant', content: 'Volume em **40**.' },
  );
  let ran = null;
  const brain = createBrain({
    getConfig: () => ({ provider: 'custom', baseUrl: ai.url, model: 'x', apiKey: 'k', name: 'Jarvis' }),
    getTools: () => [{ name: 'volume', description: 'v', parameters: { type: 'object', properties: {} }, run: async (a) => ((ran = a), { ok: true }) }],
  });
  const out = await brain.ask('volume 40');
  assert.deepEqual(ran, { nivel: 40 });
  assert.equal(out.reply, 'Volume em 40.');
  assert.equal(ai.calls[0].auth, 'Bearer k');
  assert.equal(ai.calls[0].body.tools[0].function.name, 'volume');
  assert.equal(ai.calls[1].body.messages.at(-1).role, 'tool');
  ai.srv.close();
});

test('ação perigosa pede confirmação antes', async () => {
  const ai = await mockAi(() => ({ role: 'assistant', content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'desligar', arguments: '{}' } }] }));
  let ran = 0;
  const brain = createBrain({
    getConfig: () => ({ provider: 'custom', baseUrl: ai.url, model: 'x' }),
    getTools: () => [{ name: 'desligar', description: 'd', confirm: () => 'Confirma?', run: async () => (ran++, { ok: true, fala: 'Desligando.' }) }],
  });
  const a = await brain.ask('desliga o pc');
  assert.equal(a.reply, 'Confirma?');
  assert.equal(ran, 0);
  const b = await brain.ask('sim');
  assert.equal(ran, 1);
  assert.equal(b.reply, 'Desligando.');
  ai.srv.close();
});

test('IA fora do ar cai para o modo simples', async () => {
  let ran = null;
  const brain = createBrain({
    getConfig: () => ({ provider: 'custom', baseUrl: 'http://127.0.0.1:9', model: 'x', name: 'Jarvis' }),
    getTools: () => [{ name: 'midia', description: 'm', run: async (a) => ((ran = a), { ok: true }) }],
  });
  const out = await brain.ask('pausa');
  assert.deepEqual(ran, { acao: 'play_pause' });
  assert.equal(out.reply, 'Feito.');
});

test('lembretes e hábitos', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jb-'));
  const store = new Store(dir);
  const fired = [];
  const s = new Scheduler(store, (r) => fired.push(r));
  const r = s.addReminder({ texto: 'água', em_minutos: 0 });
  r.quando = Date.now() - 1;
  s.tick();
  assert.equal(fired.length, 1);
  const now = Date.now();
  for (let d = 1; d <= 3; d++) store.data.habits.push({ key: 'abrir_app:spotify', label: 'abrir spotify', cmd: 'abre spotify', hour: new Date().getHours(), day: new Date(now - d * 86400000).toDateString(), t: now });
  assert.deepEqual(s.suggestion(), { label: 'abrir spotify', cmd: 'abre spotify' });
  assert.match(s.habitsSummary()[0], /costuma abrir spotify/);
  s.stop();
});

test('celular pareia com código, conversa e recebe avisos', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jb-'));
  const store = new Store(dir);
  store.setConfig({ phonePort: 0 });
  const hub = createHub({
    store,
    version: 't',
    getBrain: () => ({ ask: async (text, o) => ({ reply: `eco ${text} ${o.device}`, actions: [{ type: 'open', url: 'https://x' }] }) }),
    handlers: { state: async () => ({ ok: 1 }), quick: async () => ({ ok: true }) },
  });
  await hub.listen();
  const port = hub._port ?? null;
  // descobre a porta aberta
  const addr = [...process._getActiveHandles()].find((h) => h instanceof http.Server && h.address()?.port && h.listening && h.address().address === '0.0.0.0');
  const base = `http://127.0.0.1:${addr.address().port}`;
  const hello = await (await fetch(base + '/api/hello')).json();
  assert.equal(hello.app, 'jarvis-barra');
  const bad = await fetch(base + '/api/pair', { method: 'POST', body: JSON.stringify({ code: '000000x' }) });
  assert.equal(bad.status, 403);
  const code = hub.pairInfo().code;
  const ok = await (await fetch(base + '/api/pair', { method: 'POST', body: JSON.stringify({ code, deviceName: 'Moto' }) })).json();
  assert.ok(ok.token);
  assert.equal((await fetch(base + '/api/chat', { method: 'POST', body: '{"text":"oi"}' })).status, 401);
  const chat = await (await fetch(base + '/api/chat', { method: 'POST', headers: { Authorization: 'Bearer ' + ok.token }, body: '{"text":"oi"}' })).json();
  assert.equal(chat.reply, 'eco oi celular');
  const ws = new WebSocket(`ws://127.0.0.1:${addr.address().port}/ws?token=${ok.token}`);
  const msgs = [];
  await new Promise((r) => ws.on('message', (m) => (msgs.push(JSON.parse(m)), msgs.length === 1 && r())));
  assert.equal(hub.phoneOnline(), true);
  hub.sendToPhones({ type: 'notify', body: 'teste' });
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(msgs[1].body, 'teste');
  ws.close();
  hub.close();
  void port;
});
