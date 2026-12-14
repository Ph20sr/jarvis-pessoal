// Lembretes e hábitos.
import crypto from 'node:crypto';

const HABIT_TOOLS = {
  abrir_app: (a) => a.nome && { key: `abrir_app:${a.nome.toLowerCase()}`, label: `abrir ${a.nome}`, cmd: `abre ${a.nome}` },
  tocar_youtube: (a) => a.busca && { key: `yt:${a.busca.toLowerCase()}`, label: `tocar ${a.busca}`, cmd: `toca ${a.busca}` },
  tocar_spotify: (a) => a.busca && { key: `sp:${a.busca.toLowerCase()}`, label: `tocar ${a.busca} no Spotify`, cmd: `toca ${a.busca} no spotify` },
  atalho: (a) => a.nome && { key: `atalho:${a.nome.toLowerCase()}`, label: `rodar o atalho ${a.nome}`, cmd: `atalho ${a.nome}` },
  abrir_site: (a) => a.url && !a.url.includes('google.com/search') && { key: `site:${a.url}`, label: `abrir ${a.url}`, cmd: `abre ${a.url}` },
  noticias: () => ({ key: 'noticias', label: 'ouvir as notícias', cmd: 'notícias' }),
  clima: () => ({ key: 'clima', label: 'ver o clima', cmd: 'como está o tempo' }),
};

export class Scheduler {
  constructor(store, onFire) {
    this.store = store;
    this.onFire = onFire;
    this.timer = setInterval(() => this.tick(), 10000);
    setTimeout(() => this.tick(), 2000);
  }
  stop() {
    clearInterval(this.timer);
  }

  addReminder({ texto, em_minutos, horario }) {
    let when;
    if (em_minutos != null && !isNaN(Number(em_minutos))) when = Date.now() + Number(em_minutos) * 60000;
    else if (horario) {
      const m = String(horario).match(/(\d{1,2})[:h](\d{2})?/);
      if (!m) throw new Error('horário inválido, use HH:MM');
      const d = new Date();
      d.setHours(Number(m[1]), Number(m[2] || 0), 0, 0);
      if (d.getTime() < Date.now() - 30000) d.setDate(d.getDate() + 1);
      when = d.getTime();
    } else throw new Error('diga em quantos minutos ou a que horas');
    const r = { id: crypto.randomUUID(), texto: String(texto || 'lembrete'), quando: when, feito: false };
    this.store.data.reminders.push(r);
    this.store.saveData();
    return r;
  }
  listReminders() {
    return this.store.data.reminders.filter((r) => !r.feito).sort((a, b) => a.quando - b.quando);
  }
  cancelReminder(id) {
    const r = this.store.data.reminders.find((x) => x.id === id);
    if (r) {
      r.feito = true;
      this.store.saveData();
    }
    return !!r;
  }
  tick() {
    const now = Date.now();
    let changed = false;
    for (const r of this.store.data.reminders) {
      if (!r.feito && r.quando <= now) {
        r.feito = true;
        changed = true;
        try {
          this.onFire(r);
        } catch (e) {
          console.error(e);
        }
      }
    }
    // Limpa lembretes antigos.
    const before = this.store.data.reminders.length;
    this.store.data.reminders = this.store.data.reminders.filter((r) => !r.feito || now - r.quando < 86400000);
    if (changed || before !== this.store.data.reminders.length) this.store.saveData();
  }

  // ---- Hábitos: aprende o que você faz em cada horário ----
  logUse(tool, args) {
    const h = HABIT_TOOLS[tool]?.(args || {});
    if (!h) return;
    const d = new Date();
    this.store.data.habits.push({ ...h, hour: d.getHours(), day: d.toDateString(), t: d.getTime() });
    if (this.store.data.habits.length > 600) this.store.data.habits.splice(0, 100);
    this.store.saveData();
  }
  patterns() {
    const groups = new Map();
    for (const e of this.store.data.habits) {
      const k = `${e.key}@${e.hour}`;
      if (!groups.has(k)) groups.set(k, { ...e, days: new Set() });
      groups.get(k).days.add(e.day);
    }
    return [...groups.values()].filter((g) => g.days.size >= 3).sort((a, b) => b.days.size - a.days.size);
  }
  habitsSummary() {
    return this.patterns()
      .slice(0, 8)
      .map((p) => `costuma ${p.label} por volta das ${p.hour}h`);
  }
  // Sugestão para agora: hábito deste horário que ainda não foi feito hoje.
  suggestion() {
    const d = new Date();
    const today = d.toDateString();
    for (const p of this.patterns()) {
      if (p.hour !== d.getHours()) continue;
      if (p.days.has(today)) continue;
      return { label: p.label, cmd: p.cmd };
    }
    return null;
  }
}
