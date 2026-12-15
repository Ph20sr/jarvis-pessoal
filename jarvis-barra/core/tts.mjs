// Voz offline com Piper (pt-BR). Se o Piper não estiver disponível, a barra
// usa a voz do próprio Windows.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function createTts(resDir) {
  const exe = path.join(resDir, 'piper', process.platform === 'win32' ? 'piper.exe' : 'piper');
  const voice = path.join(resDir, 'voz', 'voz.onnx');
  const available = () => fs.existsSync(exe) && fs.existsSync(voice);

  async function synth(text, rate = 1) {
    if (!available()) return null;
    const out = path.join(os.tmpdir(), `barra-voz-${Date.now()}-${Math.random().toString(36).slice(2)}.wav`);
    const lengthScale = (1 / Math.max(0.5, Math.min(2, rate || 1))).toFixed(2);
    await new Promise((resolve, reject) => {
      const p = spawn(exe, ['--model', voice, '--output_file', out, '--length_scale', lengthScale, '--sentence_silence', '0.15'], {
        windowsHide: true,
        cwd: path.dirname(exe),
      });
      let err = '';
      p.stderr.on('data', (d) => (err += d));
      p.on('error', reject);
      p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(err.slice(-300) || `piper saiu com ${code}`))));
      p.stdin.end(text.replace(/\s+/g, ' ').trim() + '\n', 'utf8');
    });
    const buf = fs.readFileSync(out);
    fs.rm(out, () => {});
    return buf;
  }
  return { available, synth };
}
