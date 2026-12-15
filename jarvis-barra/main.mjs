// Processo principal do app de PC: barra no topo da tela, bandeja, atalho,
// voz, cérebro e servidor para o celular.
import { app, BrowserWindow, ipcMain, screen, shell, Tray, Menu, globalShortcut, nativeImage, Notification, safeStorage, session } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { Store } from './core/store.mjs';
import { initBridge, win, stopBridge, isWindows } from './core/win.mjs';
import { createPcTools } from './core/tools.mjs';
import { Scheduler } from './core/scheduler.mjs';
import { createHub } from './core/server.mjs';
import { createTts } from './core/tts.mjs';
import { createBrain, PROVIDERS, PERSONALITY_NAMES } from './shared/brain.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VERSION = app.getVersion();
const RES_DIR = app.isPackaged ? path.join(process.resourcesPath, 'res') : path.join(__dirname, 'resources');
const BAR_W = 760;
const BAR_H = 640;

if (!app.requestSingleInstanceLock()) app.quit();
app.setAppUserModelId('com.jarvispessoal.barra');
app.commandLine.appendSwitch('enable-speech-dispatcher');

let store, brain, tools, hub, scheduler, tts, resPort;
let bar = null;
let settingsWin = null;
let tray = null;
let hiddenForFullscreen = false;
let barBusy = false;

function sendBar(ch, payload) {
  if (bar && !bar.isDestroyed()) bar.webContents.send(ch, payload);
}

// ---------- Servidor local dos arquivos grandes (modelo de voz) ----------
function startResourceServer() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '');
      const file = path.join(RES_DIR, rel);
      if (!file.startsWith(RES_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404, { 'Access-Control-Allow-Origin': '*' });
        return res.end();
      }
      res.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'Content-Length': fs.statSync(file).size, 'Content-Type': 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => resolve(srv.address().port));
  });
}

// ---------- Janelas ----------
function createBar() {
  const { workArea } = screen.getPrimaryDisplay();
  bar = new BrowserWindow({
    width: BAR_W,
    height: BAR_H,
    x: Math.round(workArea.x + (workArea.width - BAR_W) / 2),
    y: workArea.y,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: false,
    focusable: true,
    show: false,
    backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), backgroundThrottling: false },
  });
  bar.setAlwaysOnTop(true, 'screen-saver');
  bar.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: false });
  bar.setIgnoreMouseEvents(true, { forward: true });
  bar.loadFile(path.join(__dirname, 'renderer', 'bar.html'));
  bar.once('ready-to-show', () => bar.showInactive());
  bar.on('closed', () => (bar = null));
}

function openSettings(tab) {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.show();
    settingsWin.focus();
    if (tab) settingsWin.webContents.send('settings:tab', tab);
    return;
  }
  settingsWin = new BrowserWindow({
    width: 1000,
    height: 760,
    minWidth: 760,
    minHeight: 600,
    title: `${store.config.name} — Configurações`,
    backgroundColor: '#0b0f17',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs') },
  });
  settingsWin.loadFile(path.join(__dirname, 'renderer', 'settings.html'), { query: { tab: tab || '' } });
  settingsWin.on('closed', () => (settingsWin = null));
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  const menu = () =>
    Menu.buildFromTemplate([
      { label: `Falar com ${store.config.name}`, click: () => activateBar('voice') },
      { label: 'Digitar um pedido', click: () => activateBar('text') },
      { type: 'separator' },
      { label: 'Conectar celular', click: () => openSettings('celular') },
      { label: 'Configurações', click: () => openSettings() },
      {
        label: 'Ouvir palavra de ativação',
        type: 'checkbox',
        checked: store.config.wakeEnabled,
        click: (i) => store.setConfig({ wakeEnabled: i.checked }),
      },
      { type: 'separator' },
      { label: 'Sair', click: () => app.quit() },
    ]);
  tray.setToolTip(store.config.name);
  tray.setContextMenu(menu());
  tray.on('click', () => activateBar('text'));
  store.onChange((k) => k === 'config' && tray && (tray.setContextMenu(menu()), tray.setToolTip(store.config.name)));
}

function activateBar(mode) {
  if (!bar) return;
  if (hiddenForFullscreen) {
    hiddenForFullscreen = false;
    bar.showInactive();
  }
  if (mode === 'text') {
    bar.setIgnoreMouseEvents(false);
    bar.focus();
  }
  sendBar('bar:activate', mode);
}

function registerHotkey() {
  globalShortcut.unregisterAll();
  const key = store.config.hotkey;
  if (!key) return;
  try {
    globalShortcut.register(key, () => activateBar('text'));
  } catch (e) {
    console.error('atalho inválido', key, e.message);
  }
}

// Esconde a barra durante jogos e vídeos em tela cheia.
function watchFullscreen() {
  if (!isWindows) return;
  setInterval(async () => {
    if (!bar || !store.config.hideFullscreen || barBusy) return;
    try {
      const fsApp = await win('fullscreen', { pid: process.pid }, 4000);
      if (fsApp && !hiddenForFullscreen) {
        hiddenForFullscreen = true;
        bar.hide();
      } else if (!fsApp && hiddenForFullscreen) {
        hiddenForFullscreen = false;
        bar.showInactive();
      }
    } catch {}
  }, 1500);
}

function onReminder(r) {
  const text = `Lembrete: ${r.texto}`;
  if (hiddenForFullscreen && bar) bar.showInactive();
  sendBar('bar:event', { kind: 'reminder', text });
  if (Notification.isSupported()) new Notification({ title: store.config.name, body: text, silent: false }).show();
  hub?.sendToPhones({ type: 'notify', title: store.config.name, body: text, reminder: true });
}

async function pcState() {
  let vol = null;
  try {
    vol = await win('getVolume', {}, 4000);
  } catch {}
  return {
    name: store.config.name,
    theme: store.config.theme,
    volume: vol?.volume ?? null,
    muted: vol?.muted ?? null,
    reminders: scheduler.listReminders().map((r) => ({ id: r.id, texto: r.texto, quando: r.quando })),
    tasks: store.data.tasks.filter((t) => !t.feita).map((t) => t.texto),
    suggestion: scheduler.suggestion(),
  };
}

async function quickAction(action, value) {
  switch (action) {
    case 'play_pause':
    case 'proxima':
    case 'anterior':
      await win('media', { acao: action });
      break;
    case 'vol_mais':
    case 'vol_menos': {
      const v = await win('getVolume');
      await win('setVolume', { nivel: v.volume + (action === 'vol_mais' ? 10 : -10) });
      break;
    }
    case 'volume':
      await win('setVolume', { nivel: Number(value) });
      break;
    case 'mudo': {
      const v = await win('getVolume');
      await win('setMute', { mudo: !v.muted });
      break;
    }
    case 'bloquear':
      await win('lock');
      break;
    case 'atalho':
      return tools.find((t) => t.name === 'atalho').run({ nome: value }, { device: 'celular', actions: [] });
    default:
      return { ok: false, error: 'ação desconhecida' };
  }
  return { ok: true, ...(await pcState()) };
}

function onToolUsed(name, args, out) {
  if (out?.ok !== false) scheduler.logUse(name, args);
  sendBar('bar:tool', { name, ok: out?.ok !== false });
}

// ---------- Inicialização ----------
app.whenReady().then(async () => {
  store = new Store(app.getPath('userData'), safeStorage);
  initBridge(app.getAppPath());
  tts = createTts(RES_DIR);
  resPort = await startResourceServer();

  // Microfone liberado só para as janelas do próprio app.
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(['media', 'notifications', 'clipboard-sanitized-write'].includes(perm)));

  scheduler = new Scheduler(store, onReminder);
  hub = createHub({
    store,
    version: VERSION,
    getBrain: () => brain,
    handlers: {
      onTool: onToolUsed,
      onPhoneAsk: (text) => sendBar('bar:event', { kind: 'phone-ask', text }),
      onPhoneReply: (text, reply, results) => sendBar('bar:event', { kind: 'phone-reply', text: reply, results }),
      onPhoneStatus: (online) => {
        sendBar('bar:phone', online);
        settingsWin?.webContents.send('settings:phone', online);
      },
      onPaired: () => settingsWin?.webContents.send('settings:paired'),
      state: pcState,
      quick: quickAction,
      clipboard: (text) => win('setClipboard', { texto: text }),
      say: (text) => sendBar('bar:event', { kind: 'say', text }),
      task: async (op, index, text) => {
        const pend = store.data.tasks.filter((t) => !t.feita);
        if (op === 'add' && text) store.data.tasks.push({ texto: String(text).slice(0, 300), feita: false, criada: Date.now() });
        if (op === 'done' && pend[index]) pend[index].feita = true;
        store.data.tasks = store.data.tasks.filter((t) => !t.feita || Date.now() - (t.criada || 0) < 7 * 86400000);
        store.saveData();
        return pcState();
      },
    },
  });
  tools = createPcTools({
    store,
    scheduler,
    hub,
    openExternal: (url) => shell.openExternal(url),
    openPath: (p) => shell.openPath(p),
    notifyBar: (m) => sendBar('bar:event', { kind: 'hide-soon', ...m }),
  });
  brain = createBrain({
    getConfig: () => store.brainConfig(),
    getTools: () => tools,
    getContext: async () => ({
      memories: store.data.memories.slice(-60),
      habits: scheduler.habitsSummary(),
      phoneOnline: hub.phoneOnline(),
    }),
  });
  await hub.listen();

  createBar();
  createTray();
  registerHotkey();
  watchFullscreen();
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: !!store.config.launchAtLogin });
  if (!store.config.setupDone) openSettings('inicio');

  store.onChange((kind) => {
    if (kind !== 'config') return;
    sendBar('bar:config', store.publicConfig());
    registerHotkey();
    if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: !!store.config.launchAtLogin });
  });
});

app.on('second-instance', () => openSettings());
app.on('window-all-closed', (e) => e.preventDefault());
app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  scheduler?.stop();
  hub?.close();
  stopBridge();
});

// ---------- IPC (barra e configurações) ----------
ipcMain.handle('cfg:get', () => ({
  ...store.publicConfig(),
  providers: PROVIDERS,
  personalities: PERSONALITY_NAMES,
  version: VERSION,
  resBase: `http://127.0.0.1:${resPort}`,
  hasVoskModel: fs.existsSync(path.join(RES_DIR, 'vosk', 'model.tar.gz')),
  hasPiper: tts.available(),
  isWindows,
}));
ipcMain.handle('cfg:set', (_e, patch) => {
  const allowed = Object.keys(store.config);
  const clean = Object.fromEntries(Object.entries(patch || {}).filter(([k]) => allowed.includes(k)));
  return store.setConfig(clean);
});
ipcMain.handle('cfg:secret', (_e, provider, value) => {
  store.setSecret(`key_${provider}`, String(value || '').trim());
  return true;
});
ipcMain.handle('ai:ask', async (_e, text) => {
  barBusy = true;
  try {
    return await brain.ask(String(text).slice(0, 4000), { device: 'pc', onTool: onToolUsed });
  } finally {
    barBusy = false;
  }
});
ipcMain.handle('ai:reset', () => brain.reset('pc'));
ipcMain.handle('ai:test', async () => {
  const r = await brain.ask('Diga apenas: tudo funcionando.', { device: 'teste' });
  brain.reset('teste');
  return r;
});
ipcMain.handle('tts:synth', async (_e, text) => {
  if (store.config.voiceEngine !== 'piper') return null;
  try {
    return await tts.synth(String(text).slice(0, 1500), store.config.voiceRate);
  } catch (e) {
    console.error('[tts]', e.message);
    return null;
  }
});
ipcMain.handle('bar:state', () => pcState());
ipcMain.on('bar:interactive', (_e, on) => {
  if (!bar) return;
  bar.setIgnoreMouseEvents(!on, { forward: true });
  if (!on && bar.isFocused()) bar.blur();
});
ipcMain.on('bar:busy', (_e, on) => (barBusy = !!on));
ipcMain.on('open:settings', (_e, tab) => openSettings(tab));
ipcMain.handle('phone:info', () => hub.pairInfo());
ipcMain.handle('phone:newcode', () => hub.newPairCode());
ipcMain.handle('phone:revoke', (_e, id) => hub.revoke(id));
ipcMain.handle('phone:online', () => hub.phoneOnline());
ipcMain.handle('data:get', () => ({
  memories: store.data.memories,
  tasks: store.data.tasks,
  reminders: scheduler.listReminders(),
  habits: scheduler.habitsSummary(),
}));
ipcMain.handle('data:forget', (_e, i) => {
  store.data.memories.splice(i, 1);
  store.saveData();
  return store.data.memories;
});
ipcMain.handle('open:external', (_e, url) => /^https?:\/\//.test(url) && shell.openExternal(url));
