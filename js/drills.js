// Тренировки: «Спринт» на время, «Задача дня» и упражнения на зрение доски.
// Только данные и чистые функции (без DOM) — их проверяет test/run.js.
import * as C from './chess.js';
import { dayKey, addDays } from './progress.js';

export const KEY = 'chess-tutor-arcade';
export const fresh = () => ({ best: {}, runs: {}, daily: null, dailyDone: {} });
export function load(raw) {
  let d = null;
  try { d = JSON.parse(raw || 'null'); } catch { d = null; }
  return { ...fresh(), ...(d && typeof d === 'object' ? d : {}) };
}

// Режимы. secs — длительность, penalty — сколько секунд отнимает ошибка.
export const MODES = {
  sprint3: { kind: 'sprint', title: 'Спринт · 3 минуты', short: 'Спринт 3 мин', secs: 180, lives: 3 },
  sprint5: { kind: 'sprint', title: 'Спринт · 5 минут', short: 'Спринт 5 мин', secs: 300, lives: 3 },
  squares: { kind: 'squares', title: 'Найди клетку', short: 'Найди клетку', secs: 30, penalty: 2 },
  knight: { kind: 'knight', title: 'Ход конём', short: 'Ход конём', secs: 90 },
  checks: { kind: 'checks', title: 'Шахи и взятия', short: 'Шахи и взятия', secs: 120, penalty: 5 },
};

/** Записать результат забега: возвращает { best, prev, isNew }. */
export function recordRun(a, mode, score, t = Date.now()) {
  const prev = a.best[mode]?.s ?? 0;
  a.runs[mode] = (a.runs[mode] || 0) + 1;
  const isNew = score > prev;
  if (isNew) a.best[mode] = { s: score, at: Math.round(t / 1000) };
  return { best: Math.max(prev, score), prev, isNew };
}
export const bestOf = (a, mode) => a.best[mode]?.s ?? 0;

/** Очки цели дня за забег: спринт — по одному за каждые 4 решённые задачи (1…5), упражнение — 2. */
export function runPoints(mode, score) {
  if (score <= 0) return 0;
  return MODES[mode].kind === 'sprint' ? Math.max(1, Math.min(5, Math.round(score / 4))) : 2;
}

// ---------------- Случайность ----------------
/** Детерминированный генератор (mulberry32) — для задачи дня и для тестов. */
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ---------------- Спринт ----------------
// Сложность растёт лесенкой: первая задача заметно проще рейтинга ученика, каждая следующая — на STEP выше.
export const STEP = 30;
export const sprintStart = (rating) => Math.max(400, Math.min(1700, Math.round(rating) - 300));

/**
 * Следующая задача спринта: из пула [{ id, rating }] (отсортирован по рейтингу) — случайная
 * среди 12 ближайших к цели, ещё не встречавшихся в этом забеге.
 */
export function pickNear(pool, target, used, rand = Math.random) {
  let lo = 0, hi = pool.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (pool[mid].rating < target) lo = mid + 1; else hi = mid; }
  const near = [];
  for (let l = lo - 1, r = lo; near.length < 12 && (l >= 0 || r < pool.length);) {
    const takeR = r < pool.length && (l < 0 || pool[r].rating - target <= target - pool[l].rating);
    const p = takeR ? pool[r++] : pool[l--];
    if (!used.has(p.id)) near.push(p);
  }
  return near.length ? near[Math.floor(rand() * near.length)] : pool[Math.floor(rand() * pool.length)];
}

// ---------------- Задача дня ----------------
/**
 * Задача дня: одна на день, выбирается по дате из задач около рейтинга ученика (±120).
 * Выбор запоминается в a.daily, чтобы задача не менялась, если рейтинг сдвинулся днём.
 */
export function dailyPick(a, pool, rating, key = dayKey()) {
  if (a.daily?.key === key && pool.some((p) => p.id === a.daily.id)) return a.daily.id;
  const target = Math.max(500, Math.min(1900, Math.round(rating) + 50));
  let band = pool.filter((p) => Math.abs(p.rating - target) <= 120);
  if (band.length < 5) band = pool;
  band = [...band].sort((x, y) => (x.id < y.id ? -1 : 1));
  const id = band[hash(key) % band.length].id;
  a.daily = { key, id };
  return id;
}
/** Отметить задачу дня решённой: 1 — чисто, 2 — с ошибками или подсказкой. */
export function dailySolved(a, clean, key = dayKey()) {
  const was = a.dailyDone[key];
  a.dailyDone[key] = was === 1 || clean ? 1 : 2;
  return !was;
}
/** Серия дней подряд с решённой задачей дня (сегодня ещё не потеряна). */
export function dailyStreak(a, today = dayKey()) {
  let k = a.dailyDone[today] ? today : addDays(today, -1);
  let n = 0;
  while (a.dailyDone[k]) { n++; k = addDays(k, -1); }
  return n;
}

// ---------------- Найди клетку ----------------
export function randomSquare(rand = Math.random, prev = -1) {
  let i;
  do i = Math.floor(rand() * 64); while (i === prev);
  return i;
}

// ---------------- Ход конём ----------------
const KN = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
export function knightMoves(i) {
  const r = i >> 3, f = i & 7, out = [];
  for (const [dr, df] of KN) { const rr = r + dr, ff = f + df; if (rr >= 0 && rr < 8 && ff >= 0 && ff < 8) out.push(rr * 8 + ff); }
  return out;
}
/** Наименьшее число ходов конём с поля a на поле b. */
export function knightDistance(a, b) {
  const dist = new Array(64).fill(-1);
  dist[a] = 0;
  const q = [a];
  while (q.length) {
    const i = q.shift();
    if (i === b) return dist[i];
    for (const j of knightMoves(i)) if (dist[j] < 0) { dist[j] = dist[i] + 1; q.push(j); }
  }
  return -1;
}
/** Задание: старт и цель на расстоянии 2…4 ходов (чем дальше в забеге, тем длиннее путь). */
export function knightTask(rand = Math.random, round = 0) {
  const want = round < 2 ? 2 : round < 5 ? 2 + Math.floor(rand() * 2) : 2 + Math.floor(rand() * 3);
  for (;;) {
    const from = Math.floor(rand() * 64), to = Math.floor(rand() * 64);
    const d = knightDistance(from, to);
    if (d === want) return { from, to, d };
  }
}

// ---------------- Шахи и взятия ----------------
/** Все ходы стороны, которая ходит, дающие шах (kind = 'checks') или берущие фигуру ('captures'). Ключ — «e2e4», превращения слиты. */
export function targetMoves(st, kind) {
  const out = new Set();
  for (const m of C.legalMoves(st)) {
    const key = C.sqName(m.from) + C.sqName(m.to);
    if (kind === 'captures' ? !!(m.captured || m.ep) : C.inCheck(C.makeMove(st, m))) out.add(key);
  }
  return out;
}
/** Позиция для упражнения: после первого хода соперника из задачи; подходит, если целей 1…6. */
export function drillPosition(fen, firstUci, kind) {
  let st = C.parseFEN(fen);
  if (firstUci) {
    const m = C.legalMoves(st).find((x) => C.uci(x) === firstUci);
    if (!m) return null;
    st = C.makeMove(st, m);
  }
  if (C.status(st) !== 'play' && C.status(st) !== 'check') return null;
  const targets = targetMoves(st, kind);
  return targets.size >= 1 && targets.size <= 6 ? { st, targets } : null;
}
