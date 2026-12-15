// Procura o PC na rede Wi-Fi testando os endereços mais comuns de roteador.
const SUBNETS = ['192.168.0', '192.168.1', '192.168.15', '192.168.100', '192.168.2', '192.168.3', '192.168.10', '192.168.18', '192.168.31', '192.168.43', '192.168.88', '10.0.0', '10.0.1', '172.16.0'];

async function probe(host, ms = 900) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(`http://${host}/api/hello`, { signal: ctrl.signal });
    const d = await r.json();
    return d.app === 'jarvis-barra' ? { host, name: d.name } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

export async function discoverPc(onProgress, port = 7777) {
  const last = localStorage.getItem('ultimoPc');
  if (last) {
    const r = await probe(last, 1500);
    if (r) return r;
  }
  const hosts = [];
  for (const s of SUBNETS) for (let i = 2; i < 255; i++) hosts.push(`${s}.${i}:${port}`);
  let found = null;
  let done = 0;
  let idx = 0;
  async function worker() {
    while (!found && idx < hosts.length) {
      const h = hosts[idx++];
      const r = await probe(h);
      done++;
      if (done % 50 === 0) onProgress?.(Math.round((done / hosts.length) * 100));
      if (r && !found) found = r;
    }
  }
  await Promise.all(Array.from({ length: 96 }, worker));
  if (found) localStorage.setItem('ultimoPc', found.host);
  return found;
}
