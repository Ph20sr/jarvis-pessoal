// Baixa o que vai dentro do instalador: modelo de voz offline (Vosk pt),
// motor de voz neural (Piper) e a voz pt-BR. Roda no GitHub Actions.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const res = path.join(root, 'resources');
const tmp = path.join(root, '.tmp-recursos');
fs.mkdirSync(res, { recursive: true });
fs.mkdirSync(tmp, { recursive: true });

const VOSK = 'https://alphacephei.com/vosk/models/vosk-model-small-pt-0.3.zip';
const PIPER = 'https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip';
const VOICE = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_BR/faber/medium/pt_BR-faber-medium.onnx';

async function download(url, dest) {
  if (fs.existsSync(dest) && fs.statSync(dest).size > 1000) return;
  console.log('baixando', url);
  const r = await fetch(url, { redirect: 'follow' });
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
}
function unzip(zip, dir) {
  fs.mkdirSync(dir, { recursive: true });
  if (process.platform === 'win32') execFileSync('tar', ['-xf', zip, '-C', dir], { stdio: 'inherit' });
  else execFileSync('unzip', ['-q', '-o', zip, '-d', dir], { stdio: 'inherit' });
}

// 1) Vosk: o zip vira .tar.gz (formato que o reconhecedor do app lê).
const voskOut = path.join(res, 'vosk', 'model.tar.gz');
if (!fs.existsSync(voskOut)) {
  const zip = path.join(tmp, 'vosk.zip');
  await download(VOSK, zip);
  const dir = path.join(tmp, 'vosk');
  unzip(zip, dir);
  const folder = fs.readdirSync(dir).find((f) => f.startsWith('vosk-model'));
  fs.mkdirSync(path.dirname(voskOut), { recursive: true });
  execFileSync('tar', ['-czf', voskOut, '-C', dir, folder], { stdio: 'inherit' });
}

// 2) Piper (só Windows).
const piperDir = path.join(res, 'piper');
if (!fs.existsSync(path.join(piperDir, 'piper.exe'))) {
  const zip = path.join(tmp, 'piper.zip');
  await download(PIPER, zip);
  unzip(zip, res); // o zip já contém a pasta "piper"
}

// 3) Voz pt-BR.
const vozDir = path.join(res, 'voz');
fs.mkdirSync(vozDir, { recursive: true });
await download(VOICE, path.join(vozDir, 'voz.onnx'));
await download(VOICE + '.json', path.join(vozDir, 'voz.onnx.json'));

fs.rmSync(tmp, { recursive: true, force: true });
console.log('recursos prontos em', res);
for (const f of fs.readdirSync(res, { recursive: true })) {
  const p = path.join(res, f);
  if (fs.statSync(p).isFile() && fs.statSync(p).size > 1e6) console.log(' ', f, (fs.statSync(p).size / 1e6).toFixed(1), 'MB');
}
