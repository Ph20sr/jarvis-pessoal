// Servidor que conecta o celular ao PC pela rede (Wi-Fi de casa ou Tailscale).
import http from 'node:http';
import os from 'node:os';
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';

export function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      if (a.address.startsWith('169.254.')) continue;
      out.push({ name, address: a.address, tailscale: a.address.startsWith('100.') || /tailscale/i.test(name) });
    }
  }
  // Wi-Fi/Ethernet de casa primeiro.
  return out.sort((x, y) => Number(/^192\.168\./.test(y.address)) - Number(/^192\.168\./.test(x.address)));
}

export function createHub({ store, getBrain, handlers, version }) {
  const sockets = new Set();
  let pairCode = newCode();
  let pairCodeAt = Date.now();
  const failures = new Map();

  function newCode() {
    return String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  }
  function currentCode() {
    if (Date.now() - pairCodeAt > 10 * 60000) {
      pairCode = newCode();
      pairCodeAt = Date.now();
    }
    return pairCode;
  }

  function send(res, status, obj) {
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    });
    res.end(JSON.stringify(obj));
  }
  function readBody(req) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > 1e6) {
          reject(new Error('grande demais'));
          req.destroy();
        } else chunks.push(c);
      });
      req.on('end', () => {
        try {
          resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {});
        } catch {
          reject(new Error('JSON inválido'));
        }
      });
    });
  }
  function auth(req) {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : new URL(req.url, 'http://x').searchParams.get('token');
    return store.deviceByToken(token);
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'OPTIONS') return send(res, 204, {});
    try {
      if (url.pathname === '/api/hello') return send(res, 200, { app: 'jarvis-barra', name: store.config.name, version, theme: store.config.theme });

      if (url.pathname === '/api/pair' && req.method === 'POST') {
        const ip = req.socket.remoteAddress;
        const f = failures.get(ip) || { n: 0, until: 0 };
        if (f.until > Date.now()) return send(res, 429, { error: 'Muitas tentativas. Espere 1 minuto.' });
        const body = await readBody(req);
        if (String(body.code || '').trim() !== currentCode()) {
          f.n++;
          if (f.n >= 5) {
            f.until = Date.now() + 60000;
            f.n = 0;
          }
          failures.set(ip, f);
          return send(res, 403, { error: 'Código errado. Confira o código nas configurações do PC.' });
        }
        failures.delete(ip);
        const token = store.addDevice(String(body.deviceName || 'Celular').slice(0, 40));
        pairCode = newCode();
        pairCodeAt = Date.now();
        handlers.onPaired?.();
        return send(res, 200, { token, name: store.config.name, theme: store.config.theme });
      }

      const device = auth(req);
      if (!device) return send(res, 401, { error: 'Celular não pareado. Pareie de novo.' });
      device.lastSeen = Date.now();

      if (url.pathname === '/api/chat' && req.method === 'POST') {
        const { text } = await readBody(req);
        if (!text) return send(res, 400, { error: 'texto vazio' });
        handlers.onPhoneAsk?.(text);
        const out = await getBrain().ask(String(text).slice(0, 4000), { device: 'celular', onTool: handlers.onTool });
        handlers.onPhoneReply?.(text, out.reply, out.results);
        return send(res, 200, out);
      }
      if (url.pathname === '/api/state') return send(res, 200, await handlers.state());
      if (url.pathname === '/api/quick' && req.method === 'POST') {
        const { action, value } = await readBody(req);
        return send(res, 200, await handlers.quick(action, value));
      }
      if (url.pathname === '/api/clipboard' && req.method === 'POST') {
        const { text } = await readBody(req);
        await handlers.clipboard(String(text || ''));
        return send(res, 200, { ok: true });
      }
      if (url.pathname === '/api/say' && req.method === 'POST') {
        const { text } = await readBody(req);
        handlers.say(String(text || '').slice(0, 500));
        return send(res, 200, { ok: true });
      }
      if (url.pathname === '/api/task' && req.method === 'POST') {
        const { op, index, text } = await readBody(req);
        return send(res, 200, await handlers.task(op, index, text));
      }
      return send(res, 404, { error: 'não existe' });
    } catch (e) {
      return send(res, 500, { error: String(e.message || e) });
    }
  });

  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname !== '/ws' || !auth(req)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      return socket.destroy();
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.alive = true;
      ws.on('pong', () => (ws.alive = true));
      ws.on('message', (m) => {
        try {
          const msg = JSON.parse(m);
          if (msg.type === 'ping') ws.send(JSON.stringify({ type: 'pong' }));
        } catch {}
      });
      ws.on('close', () => {
        sockets.delete(ws);
        handlers.onPhoneStatus?.(sockets.size > 0);
      });
      sockets.add(ws);
      handlers.onPhoneStatus?.(true);
      ws.send(JSON.stringify({ type: 'hello', name: store.config.name, theme: store.config.theme }));
    });
  });
  const beat = setInterval(() => {
    for (const ws of sockets) {
      if (!ws.alive) {
        ws.terminate();
        continue;
      }
      ws.alive = false;
      try {
        ws.ping();
      } catch {}
    }
  }, 20000);

  let port = store.config.phonePort || 7777;
  function listen() {
    return new Promise((resolve) => {
      server.once('error', (e) => {
        console.error('[hub] não consegui abrir a porta', port, e.message);
        resolve(false);
      });
      server.listen(port, '0.0.0.0', () => resolve(true));
    });
  }

  return {
    listen,
    get port() {
      return port;
    },
    pairInfo() {
      return { code: currentCode(), port, addresses: lanAddresses(), devices: store.data.devices.map((d) => ({ id: d.id, name: d.name, created: d.created })) };
    },
    newPairCode() {
      pairCode = newCode();
      pairCodeAt = Date.now();
      return pairCode;
    },
    phoneOnline: () => sockets.size > 0,
    sendToPhones(msg) {
      const s = JSON.stringify(msg);
      for (const ws of sockets) {
        try {
          ws.send(s);
        } catch {}
      }
    },
    revoke(id) {
      store.removeDevice(id);
      for (const ws of sockets) ws.terminate();
    },
    close() {
      clearInterval(beat);
      for (const ws of sockets) ws.terminate();
      server.close();
    },
  };
}
