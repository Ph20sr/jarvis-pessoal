// Guarda configurações, dados e chaves (chaves criptografadas pelo Windows).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const DEFAULT_CONFIG = {
  setupDone: false,
  name: 'Jarvis',
  userName: '',
  personality: 'parceiro',
  theme: 'ciano',
  wakeEnabled: true,
  wakeWord: '',
  voiceEngine: 'piper',
  voiceRate: 1.0,
  speakReplies: true,
  provider: 'gemini',
  model: '',
  baseUrl: '',
  hotkey: 'Control+Shift+Space',
  hideFullscreen: true,
  launchAtLogin: true,
  city: '',
  phonePort: 7777,
  claudeFolder: '',
  customPrompt: '',
  shortcuts: [
    { nome: 'gravar obs', tipo: 'teclas', valor: '^+{F9}' },
    { nome: 'modo jogo', tipo: 'comando', valor: 'start steam://open/bigpicture' },
  ],
};

const EMPTY_DATA = { memories: [], tasks: [], reminders: [], habits: [], devices: [] };

export class Store {
  constructor(dir, safeStorage) {
    this.dir = dir;
    this.safe = safeStorage;
    fs.mkdirSync(dir, { recursive: true });
    this.config = { ...DEFAULT_CONFIG, ...readJson(this.file('config.json'), {}) };
    this.data = { ...EMPTY_DATA, ...readJson(this.file('data.json'), {}) };
    this.secrets = this.loadSecrets();
    this.listeners = new Set();
  }
  file(n) {
    return path.join(this.dir, n);
  }
  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit(kind) {
    for (const fn of this.listeners) fn(kind);
  }
  setConfig(patch) {
    this.config = { ...this.config, ...patch };
    writeJson(this.file('config.json'), this.config);
    this.emit('config');
    return this.config;
  }
  saveData() {
    writeJson(this.file('data.json'), this.data);
    this.emit('data');
  }

  loadSecrets() {
    const f = this.file('chaves.bin');
    if (!fs.existsSync(f)) return {};
    try {
      const buf = fs.readFileSync(f);
      const txt = this.safe?.isEncryptionAvailable?.() ? this.safe.decryptString(buf) : buf.toString('utf8');
      return JSON.parse(txt);
    } catch {
      return {};
    }
  }
  setSecret(name, value) {
    if (value) this.secrets[name] = value;
    else delete this.secrets[name];
    const txt = JSON.stringify(this.secrets);
    const buf = this.safe?.isEncryptionAvailable?.() ? this.safe.encryptString(txt) : Buffer.from(txt, 'utf8');
    fs.writeFileSync(this.file('chaves.bin'), buf);
    this.emit('config');
  }
  // Configuração que o cérebro usa (com a chave do provedor escolhido).
  brainConfig() {
    const c = this.config;
    return { ...c, apiKey: this.secrets[`key_${c.provider}`] || '' };
  }
  publicConfig() {
    const keys = {};
    for (const k of Object.keys(this.secrets)) if (k.startsWith('key_')) keys[k.slice(4)] = true;
    return { ...this.config, keysSaved: keys };
  }

  // Aparelhos pareados (celulares)
  addDevice(name) {
    const token = crypto.randomBytes(24).toString('hex');
    this.data.devices.push({ id: crypto.randomUUID(), name: name || 'Celular', token, created: Date.now() });
    this.saveData();
    return token;
  }
  deviceByToken(token) {
    if (!token) return null;
    return this.data.devices.find((d) => d.token && safeEq(d.token, token)) || null;
  }
  removeDevice(id) {
    this.data.devices = this.data.devices.filter((d) => d.id !== id);
    this.saveData();
  }
}

function safeEq(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function readJson(f, fallback) {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    return fallback;
  }
}
function writeJson(f, obj) {
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
  fs.renameSync(tmp, f);
}
