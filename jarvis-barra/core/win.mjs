// Cliente da ponte com o Windows (bridge.ps1). Em outro sistema, as funções
// respondem com erro amigável para o app continuar funcionando.
import { spawn, exec } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';

let proc = null;
let seq = 0;
const waiting = new Map();
let scriptPath = '';
let stopping = false;

export const isWindows = process.platform === 'win32';

export function initBridge(appDir) {
  scriptPath = path.join(appDir, 'core', 'bridge.ps1').replace('app.asar', 'app.asar.unpacked');
  if (isWindows) start();
}

function start() {
  proc = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  proc.stdin.setDefaultEncoding('utf8');
  const rl = readline.createInterface({ input: proc.stdout });
  rl.on('line', (line) => {
    let msg;
    try {
      msg = JSON.parse(line.replace(/^﻿/, ''));
    } catch {
      return;
    }
    const w = waiting.get(msg.id);
    if (!w) return;
    waiting.delete(msg.id);
    clearTimeout(w.timer);
    msg.ok ? w.resolve(msg.data) : w.reject(new Error(msg.error || 'erro no Windows'));
  });
  proc.stderr.on('data', (d) => console.error('[bridge]', String(d).trim()));
  proc.on('exit', () => {
    proc = null;
    for (const w of waiting.values()) w.reject(new Error('ponte do Windows reiniciando'));
    waiting.clear();
    if (!stopping) setTimeout(() => isWindows && start(), 1500);
  });
}

export function win(cmd, args = {}, timeoutMs = 20000) {
  if (!isWindows) return Promise.reject(new Error('essa ação só funciona no Windows'));
  if (!proc) start();
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      waiting.delete(id);
      reject(new Error('o Windows demorou para responder'));
    }, timeoutMs);
    waiting.set(id, { resolve, reject, timer });
    proc.stdin.write(JSON.stringify({ id, cmd, args }) + '\n');
  });
}

export function stopBridge() {
  stopping = true;
  try {
    proc?.kill();
  } catch {}
  proc = null;
}

// Executa um comando de shell sem janela.
export function sh(command, opts = {}) {
  return new Promise((resolve, reject) => {
    exec(command, { windowsHide: true, timeout: opts.timeout || 20000, ...opts }, (err, stdout, stderr) => {
      if (err) reject(new Error((stderr || err.message).toString().trim().slice(0, 300)));
      else resolve(String(stdout).trim());
    });
  });
}
