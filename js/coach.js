// Персональный тренер. Собирает в одну картину всё, что ученик делает в приложении: ошибки из его партий
// (по разбору движка), задачи по темам, дебюты, эндшпиль и зрение доски. Из этого строит профиль навыков,
// план на день с объяснением «почему именно это», интервальное повторение собственных ошибок и отчёт за неделю.
// Только данные и чистые функции (без DOM) — их проверяет test/run.js. Хранится локально в браузере.
import * as C from './chess.js';
import * as V from './review.js';
import * as O from './openings.js';

export const KEY = 'chess-tutor-trainer';
/** Интервалы повторения своих ошибок (дни). Новая ошибка ждёт уже сегодня, затем через 1, 3, 7 и 21 день; после пятого чистого решения — исправлена. */
export const INTERVALS = [1, 3, 7, 21];
const MAX_MIST = 160, MAX_GAMES = 60, MAX_WEEKS = 16, PER_GAME = 5;

export const fresh = () => ({ v: 1, mist: {}, games: {}, wk: {}, day: null, plan: null, seenWeek: null });
export function load(raw) {
  let d = null;
  try { d = JSON.parse(raw || 'null'); } catch { d = null; }
  const s = { ...fresh(), ...(d && typeof d === 'object' ? d : {}) };
  for (const k of ['mist', 'games', 'wk']) if (!s[k] || typeof s[k] !== 'object') s[k] = {};
  return s;
}

// ---------------- Даты ----------------
export function dayKey(t = Date.now()) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function dayStart(t, days = 0) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d.getTime();
}
/** Понедельник недели, в которую попадает t: «2026-12-14». */
export function weekKey(t = Date.now()) {
  const d = new Date(dayStart(t));
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return dayKey(d.getTime());
}
const keyTime = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12).getTime(); };
export const addDays = (key, n) => { const [y, m, d] = key.split('-').map(Number); return dayKey(new Date(y, m - 1, d + n, 12).getTime()); };

const plural = (n, one, few, many) => {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
};
const pct = (x) => `${Math.round(x * 100)}%`;
const clamp01 = (x) => Math.max(0, Math.min(1, x));

// ---------------- Навыки и мотивы ошибок ----------------
export const SKILLS = [
  { id: 'tactics', name: 'Тактика', short: 'Тактика', text: 'вилки, связки, удары, жертвы' },
  { id: 'attack', name: 'Атака на короля', short: 'Атака', text: 'матовые идеи и комбинации' },
  { id: 'safety', name: 'Внимательность', short: 'Внимание', text: 'не зевать фигуры и угрозы' },
  { id: 'opening', name: 'Дебют', short: 'Дебют', text: 'первые ходы и свой репертуар' },
  { id: 'endgame', name: 'Эндшпиль', short: 'Эндшпиль', text: 'король и пешки, техника реализации' },
  { id: 'vision', name: 'Зрение доски', short: 'Зрение', text: 'клетки, ходы фигур, шахи и взятия' },
];
export const skillById = (id) => SKILLS.find((x) => x.id === id);

// Темы задач → навык
export const THEME_SKILL = { fork: 'tactics', pin: 'tactics', xray: 'tactics', decoy: 'tactics', material: 'tactics', checkcapture: 'tactics', trade: 'tactics', mate1: 'attack', mate2: 'attack', mate3: 'attack', endgame: 'endgame' };

// Мотив ошибки в партии: к какому навыку относится и чем лечить (тема задач, урок)
export const MOTIFS = {
  hanging: { name: 'Фигура под боем', skill: 'safety', set: 'material', lesson: 'hanging', few: 'оставил фигуру под боем' },
  threat: { name: 'Пропущенная угроза', skill: 'safety', set: 'decoy', lesson: 'hanging', few: 'не заметил угрозу соперника' },
  mateAllowed: { name: 'Пропущен мат', skill: 'safety', set: 'mate2', lesson: 'backrank', few: 'пропустил матовую угрозу' },
  mateMissed: { name: 'Упущенный мат', skill: 'attack', set: 'mate2', lesson: 'mate2', few: 'не увидел мат' },
  fork: { name: 'Упущенная вилка', skill: 'tactics', set: 'fork', lesson: 'fork', few: 'упустил вилку' },
  free: { name: 'Не взял фигуру', skill: 'tactics', set: 'material', lesson: 'value', few: 'не взял незащищённую фигуру' },
  tactic: { name: 'Упущенная комбинация', skill: 'tactics', set: 'decoy', lesson: 'removal', few: 'упустил выигрыш материала' },
  opening: { name: 'Неточность в дебюте', skill: 'opening', lesson: 'opening', few: 'неточно сыграл дебют' },
  endgame: { name: 'Ошибка в эндшпиле', skill: 'endgame', set: 'endgame', lesson: 'kpk', few: 'ошибся в эндшпиле' },
  plan: { name: 'Слабый ход', skill: null, few: 'ухудшил позицию' },
};

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
/** Эндшпиль: мало фигур (пешки и короли не в счёт). */
export function isEndgame(st) {
  let np = 0, queens = 0;
  for (const p of st.b) if (p) { const t = p.toLowerCase(); np += VAL[t]; if (t === 'q') queens++; }
  return np <= 10 || (!queens && np <= 16);
}

/** Вилка: после хода фигура бьёт две ценные цели (король считается целью, если ход с шахом). */
export function isFork(st, m) {
  const s2 = C.makeMove(st, m);
  const s3 = { ...s2, turn: st.turn, ep: -1 };
  const targets = new Set();
  for (const x of C.legalMoves(s3)) {
    if (x.from !== m.to || !x.captured) continue;
    const t = x.captured.toLowerCase();
    if (t === 'k' || VAL[t] >= 3 || VAL[t] > VAL[m.piece.toLowerCase()]) targets.add(x.to);
  }
  if (C.inCheck(s2)) {
    const k = s2.b.findIndex((p) => p === (st.turn === 'w' ? 'k' : 'K'));
    targets.add(k);
  }
  return targets.size >= 2;
}

/**
 * Мотив ошибки хода m в позиции st. a0 — анализ до хода (за сторону, которая ходит), a1 — после (за соперника).
 * ply — номер полухода в партии (для дебюта).
 */
export function classify(st, m, a0, a1, ply = 99) {
  const color = st.turn;
  if (a0.m > 0) return 'mateMissed';
  if (a1.m > 0 && !(a0.m < 0)) return 'mateAllowed';
  const played = V.playLine(st, [C.uci(m), ...(a1.pv || [])], color, 9);
  const best = V.playLine(st, a0.pv || [], color, 9);
  if (played.net <= -200 && played.lost) return played.lostAt === 1 ? 'hanging' : 'threat';
  if (best.net - played.net >= 200 && best.won) {
    const bm = V.fromUci(st, a0.b);
    if (bm && isFork(st, bm)) return 'fork';
    if (bm && bm.captured && best.wonAt === 0) return 'free';
    return 'tactic';
  }
  if (isEndgame(st)) return 'endgame';
  if (ply < 20) return 'opening';
  return 'plan';
}

/** Какой из линий репертуара следовала партия и кто из неё вышел первым. */
export function openingOf(ucis, human) {
  let bestLine = null, bestM = 0;
  for (const x of O.ALL_LINES) {
    if (x.o.side !== human) continue;
    const steps = O.lineSteps(x.o, x.k);
    let m = 0;
    while (m < steps.length && m < ucis.length && C.uci(steps[m].m) === ucis[m]) m++;
    if (m > bestM) { bestM = m; bestLine = x; }
  }
  if (!bestLine || bestM < 4) return null;
  const len = O.lineSteps(bestLine.o, bestLine.k).length;
  const mine = (bestM % 2 === 0) === (human === 'w');
  return { id: bestLine.id, m: bestM, dev: bestM < len && bestM < ucis.length && mine };
}

// ---------------- Сбор ошибок из партии ----------------
/**
 * Разобрать партию: g = { id, human, date, res, states, moves, A (анализ позиций), J (оценки ходов) }.
 * Записывает итог партии в s.games и до 5 самых серьёзных ошибок в s.mist. Повторно партию не разбирает.
 * Возвращает добавленные ошибки.
 */
export function harvest(s, g, t = Date.now()) {
  if (!g || !g.human || s.games[g.id]) return [];
  const mine = g.J.filter((j) => j && j.color === g.human);
  if (mine.length < 3) return [];
  const sum = V.summary(g.J, g.human);
  const log = { at: g.date, res: g.res, n: mine.length, acc: sum.acc, bl: sum.blunder, mi: sum.mistake, m: {} };
  const ucis = g.moves.map(C.uci);
  const op = openingOf(ucis, g.human);
  if (op) log.op = op;
  const cand = [];
  g.J.forEach((j, k) => {
    if (!j || j.color !== g.human || (j.cls !== 'blunder' && j.cls !== 'mistake')) return;
    const a0 = g.A[k], a1 = g.A[k + 1];
    if (!a0 || !a1 || !a0.b || a0.b === ucis[k]) return;
    const motif = classify(g.states[k], g.moves[k], a0, a1, k);
    log.m[motif] = (log.m[motif] || 0) + 1;
    // «просто слабый ход» без ясной идеи плохо годится для тренировки — берём только явные зевки
    if (motif !== 'plan' || j.cls === 'blunder') cand.push({ k, j, a0, motif });
  });
  s.games[g.id] = log;
  const added = [];
  for (const c of cand.sort((x, y) => y.j.loss - x.j.loss).slice(0, PER_GAME)) {
    const id = `${g.id}-${c.k}`;
    if (s.mist[id]) continue;
    s.mist[id] = {
      g: g.id, k: c.k, fen: C.toFEN(g.states[c.k]), b: c.a0.b, pv: (c.a0.pv || []).slice(0, 8).join(' '),
      u: ucis[c.k], cls: c.j.cls, motif: c.motif, why: c.j.text, s0: V.povCp(c.a0), loss: Math.round(c.j.loss),
      at: g.date || t, st: 0, due: dayStart(t), n: 0,
    };
    added.push(id);
  }
  prune(s);
  return added;
}

function prune(s) {
  const games = Object.entries(s.games).sort((a, b) => (b[1].at || 0) - (a[1].at || 0));
  for (const [id] of games.slice(MAX_GAMES)) delete s.games[id];
  const ms = Object.entries(s.mist);
  if (ms.length > MAX_MIST) {
    // сначала уходят исправленные, затем самые старые
    ms.sort((a, b) => (!!b[1].done - !!a[1].done) || (a[1].at - b[1].at));
    for (const [id] of ms.slice(0, ms.length - MAX_MIST)) delete s.mist[id];
  }
  const weeks = Object.keys(s.wk).sort();
  for (const k of weeks.slice(0, Math.max(0, weeks.length - MAX_WEEKS))) delete s.wk[k];
}

// ---------------- Повторение своих ошибок ----------------
export const active = (s) => Object.entries(s.mist).filter(([, r]) => !r.done);
export function dueMistakes(s, t = Date.now()) {
  return active(s).filter(([, r]) => r.due <= t)
    .sort((a, b) => a[1].due - b[1].due || b[1].loss - a[1].loss).map(([id]) => id);
}
export function mistakeStats(s, t = Date.now()) {
  const all = Object.values(s.mist);
  const act = all.filter((r) => !r.done);
  return { due: act.filter((r) => r.due <= t).length, active: act.length, fixed: all.filter((r) => r.done).length, total: all.length };
}

/**
 * Ответ на свою ошибку: clean — нашёл ход без ошибок и подсказок. Досрочное чистое решение расписание не двигает.
 * Возвращает { fixed, next } — исправлена ли ошибка окончательно и через сколько дней следующий раз.
 */
export function answer(s, id, clean, t = Date.now()) {
  const r = s.mist[id];
  if (!r || r.done) return { fixed: false, next: null };
  r.n++;
  const d = dayRec(s, t);
  d.m++;
  const w = weekRec(s, t);
  w.mn++;
  if (clean) w.mc++;
  if (!clean) { r.st = 0; r.due = dayStart(t, 1); return { fixed: false, next: 1 }; }
  if (r.due > t) return { fixed: false, next: null };
  if (r.st >= INTERVALS.length) {
    r.done = Math.round(t / 1000);
    w.fx++;
    return { fixed: true, next: null };
  }
  const next = INTERVALS[r.st];
  r.st++;
  r.due = dayStart(t, next);
  return { fixed: false, next };
}

/** Можно ли засчитать другой ход: потеря шансов не больше 5 %, а упущенный мат — только матом. */
export function altOk(r, aAfter) {
  const after = -V.povCp(aAfter);
  if (r.motif === 'mateMissed' || r.s0 >= 9000) return after >= 9000;
  return V.winPct(r.s0) - V.winPct(after) < 5;
}

// ---------------- Учёт дня и недели ----------------
export function dayRec(s, t = Date.now()) {
  const key = dayKey(t);
  if (!s.day || s.day.key !== key) s.day = { key, m: 0, th: {} };
  return s.day;
}
export function weekRec(s, t = Date.now()) {
  return (s.wk[weekKey(t)] ??= { th: {}, mn: 0, mc: 0, fx: 0 });
}
/** Попытка задачи по теме (из любого режима): для фокуса дня и отчёта недели. */
export function recordTheme(s, theme, clean, t = Date.now()) {
  const d = dayRec(s, t);
  d.th[theme] = (d.th[theme] || 0) + 1;
  const w = weekRec(s, t);
  const x = (w.th[theme] ??= [0, 0]);
  x[0]++;
  if (clean) x[1]++;
}

// ---------------- Профиль навыков ----------------
const smooth = (n, c) => (c + 1.8) / (n + 3);
const recentGames = (s, n = 10) => Object.values(s.games).filter((g) => g.n >= 3).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, n);
const motifCount = (games, motifs) => games.reduce((x, g) => x + motifs.reduce((y, m) => y + (g.m[m] || 0), 0), 0);
const motifsOf = (skill) => Object.keys(MOTIFS).filter((m) => MOTIFS[m].skill === skill);

/**
 * Профиль: ctx = { themes (act.themes), op (состояние дебютов), arcade ({ best }), lessons ({ [id]: true }), endLessons [id] }.
 * Для каждого навыка — оценка 0…100 (или null, если данных мало), сколько данных за ней и пояснение.
 */
export function profile(s, ctx = {}) {
  const themes = ctx.themes || {}, games = recentGames(s);
  const G = games.length;
  const out = [];
  for (const sk of SKILLS) {
    const sig = []; // [значение 0…1, вес]
    const notes = [];
    const ths = Object.keys(THEME_SKILL).filter((th) => THEME_SKILL[th] === sk.id && themes[th]?.n);
    let tn = 0, tc = 0;
    for (const th of ths) { const x = themes[th]; sig.push([smooth(x.n, x.c), Math.min(x.n, 30)]); tn += x.n; tc += x.c; }
    if (tn) notes.push(`задачи: ${pct(tc / tn)} без ошибок из ${tn}`);
    const ms = motifsOf(sk.id);
    if (G && ms.length) {
      const k = motifCount(games, ms);
      const bad = sk.id === 'safety' ? 1.2 : 1.6; // столько ошибок за партию — уже совсем плохо
      sig.push([clamp01(1 - k / G / bad), 4 * G]);
      notes.push(k ? `${k} ${plural(k, 'ошибка', 'ошибки', 'ошибок')} в ${G} ${plural(G, 'партии', 'партиях', 'партиях')}` : `без таких ошибок в ${G} ${plural(G, 'партии', 'партиях', 'партиях')}`);
    }
    if (sk.id === 'opening') {
      const recs = Object.values(ctx.op?.lines || {});
      if (recs.length) {
        const v = recs.reduce((a, r) => a + Math.min(r.s, 3) / 3, 0) / recs.length;
        sig.push([0.45 + 0.55 * v, 3 * recs.length]);
        notes.push(`изучено линий: ${recs.length}`);
      }
      const devs = games.filter((g) => g.op?.dev).length, follows = games.filter((g) => g.op).length;
      if (follows) sig.push([clamp01(1 - devs / follows), 2 * follows]);
    }
    if (sk.id === 'endgame') {
      const ids = ctx.endLessons || [];
      const done = ids.filter((id) => ctx.lessons?.[id]).length;
      if (done) { sig.push([0.5 + 0.5 * done / ids.length, 2 * done]); notes.push(`уроков эндшпиля: ${done} из ${ids.length}`); }
    }
    if (sk.id === 'vision') {
      const b = ctx.arcade?.best || {};
      const sq = b.squares?.s, kn = b.knight?.s, ch = b.checks?.s;
      if (sq) sig.push([clamp01(sq / 24), 6]);
      if (kn) sig.push([clamp01(kn / 12), 6]);
      if (ch) sig.push([clamp01(ch / 15), 6]);
      if (sq) notes.push(`рекорд «Найди клетку»: ${sq}`);
    }
    const w = sig.reduce((a, x) => a + x[1], 0);
    const score = w >= 4 ? Math.round((100 * sig.reduce((a, x) => a + x[0] * x[1], 0)) / w) : null;
    out.push({ ...sk, score, w: Math.round(w), note: notes.join(' · ') });
  }
  return out;
}

/** Самый слабый навык, где данных достаточно (null — пока не знаем). */
export function weakest(prof, minW = 8) {
  const known = prof.filter((x) => x.score != null && x.w >= minW).sort((a, b) => a.score - b.score);
  return known[0] || null;
}
export function strongest(prof, minW = 8) {
  const known = prof.filter((x) => x.score != null && x.w >= minW).sort((a, b) => b.score - a.score);
  return known[0] || null;
}

/** Главный мотив ошибок в последних партиях: { motif, k, games }. */
export function topMotif(s, n = 8, skill = null) {
  const games = recentGames(s, n);
  const cnt = {};
  for (const g of games) for (const [m, k] of Object.entries(g.m)) if (MOTIFS[m]?.skill && (!skill || MOTIFS[m].skill === skill)) cnt[m] = (cnt[m] || 0) + k;
  const best = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0];
  return best && best[1] >= 2 ? { motif: best[0], k: best[1], games: games.length, inGames: games.filter((g) => g.m[best[0]]).length } : null;
}

/** Самая слабая тема задач внутри навыка (для фокуса дня). */
export function weakTheme(skill, themes = {}, s = null) {
  const ths = Object.keys(THEME_SKILL).filter((th) => THEME_SKILL[th] === skill);
  if (!ths.length) return null;
  // мотивы из партий подталкивают соответствующую тему
  const push = {};
  if (s) for (const g of recentGames(s)) for (const [m, k] of Object.entries(g.m)) if (MOTIFS[m]?.set) push[MOTIFS[m].set] = (push[MOTIFS[m].set] || 0) + k;
  return ths.map((th) => {
    const x = themes[th] || { n: 0, c: 0 };
    return { th, v: smooth(x.n, x.c) - 0.04 * (push[th] || 0) };
  }).sort((a, b) => a.v - b.v)[0].th;
}

// ---------------- Главная мысль тренера ----------------
/** Одна фраза: что сейчас важнее всего и почему. ctx — как у profile. */
export function headline(s, prof) {
  const games = Object.keys(s.games).length;
  const w = weakest(prof);
  // главный мотив ошибок — внутри самого слабого навыка, а если слабое место ещё не ясно — любой частый
  const tm = topMotif(s, 8, w ? w.id : null) || (w ? null : topMotif(s));
  if (tm) {
    const M = MOTIFS[tm.motif];
    const h = {
      skill: M.skill, motif: tm.motif,
      title: HEAD_TITLE[tm.motif] || `Главное сейчас: ${skillById(M.skill).name.toLowerCase()}`,
      fact: `В ${tm.inGames} из ${tm.games} последних ${plural(tm.games, 'партии', 'партий', 'партий')} ты ${M.few}${tm.k > tm.inGames ? ` — всего ${tm.k} ${plural(tm.k, 'раз', 'раза', 'раз')}` : ''}.`,
    };
    h.text = `${h.fact} Над этим и поработаем.`;
    return h;
  }
  if (w) {
    const st = strongest(prof);
    return {
      skill: w.id,
      title: `Главное сейчас: ${w.name.toLowerCase()}`,
      text: `${w.name} — ${w.score} из 100 (${w.note || w.text}).${st && st.id !== w.id ? ` Сильная сторона — ${st.name.toLowerCase()}: ${st.score}.` : ''}`,
    };
  }
  return {
    skill: null,
    title: games ? 'Изучаю твою игру' : 'Давай знакомиться',
    text: 'Я замечаю, где ты ошибаешься в партиях и задачах, и строю план на каждый день. Сыграй партию или реши несколько задач — и я покажу твои сильные и слабые стороны.',
  };
}
const HEAD_TITLE = {
  hanging: 'Главное сейчас — защищать фигуры',
  threat: 'Главное сейчас — видеть угрозы соперника',
  mateAllowed: 'Главное сейчас — безопасность короля',
  mateMissed: 'Ты пропускаешь маты',
  fork: 'Ты упускаешь вилки',
  free: 'Ты не берёшь отданные фигуры',
  tactic: 'Ты упускаешь комбинации',
  opening: 'Главное сейчас — дебют',
  endgame: 'Главное сейчас — эндшпиль',
};

// Совет на партию по главному мотиву
export const GAME_TIP = {
  hanging: 'Перед каждым ходом проверь: защищены ли твои фигуры, особенно та, которой ходишь.',
  threat: 'После хода соперника спроси себя: что он хочет сделать? Какие фигуры он атакует?',
  mateAllowed: 'Следи за последней горизонталью и полями вокруг короля — сделай «форточку» пешкой.',
  mateMissed: 'Каждый ход смотри на шахи: шах может оказаться матом.',
  fork: 'Ищи ходы, которыми одна фигура нападает сразу на две — особенно конём.',
  free: 'Перед ходом проверь: нет ли у соперника незащищённых фигур? Бери, если это безопасно.',
  tactic: 'Перед ходом проверь шахи, взятия и угрозы — в этом порядке.',
  opening: 'В дебюте: центр, развитие коней и слонов, рокировка. Не ходи одной фигурой дважды без причины.',
  endgame: 'В эндшпиле король — сильная фигура: веди его в центр и помогай пешкам.',
};

// ---------------- План на день ----------------
/**
 * План на день. ctx — что сейчас известно о прогрессе (собирает app.js):
 * { prof, goal, today (запись дня из activity), mistDue, rvDue, opDue, opNext ({ href, name } | null), nextLesson ({ id, title } | null),
 *   lessons ({ id: true }), themes, dailyDone, gamesTotal, lastGameDays, level ({ k, name }), names: { set(id), lesson(id) } }
 * Возвращает до 6 пунктов { id, kind, ref, target, why } — заголовки и прогресс считает planView в app.js.
 */
export function buildPlan(s, ctx) {
  const items = [];
  const add = (x) => { if (!items.some((i) => i.id === x.id)) items.push(x); };
  const names = ctx.names || { set: (x) => x, lesson: (x) => x };
  const head = headline(s, ctx.prof);
  const tm = head.motif ? topMotif(s, 8, head.skill) : topMotif(s);
  const target = ctx.goal >= 20 ? 10 : ctx.goal >= 10 ? 5 : 3;

  if (ctx.mistDue) {
    add({ id: 'mist', kind: 'mist', why: `Позиции из твоих партий, где ты ошибся. Найти ход, который был нужен, — лучший способ не повторить ошибку. Каждая вернётся через 1, 3, 7 и 21 день, пока не закрепится.` });
  }
  if (ctx.rvDue) add({ id: 'rv', kind: 'rv', why: 'Задачи, в которых ты ошибся раньше. Повторение через несколько дней превращает решение в навык.' });

  // Фокус дня — самый слабый навык
  const skill = head.skill;
  if (skill === 'opening') {
    if (ctx.opDue) add({ f: 1, id: 'op', kind: 'op', why: `${head.text} Повтори линии по памяти, пока они не забылись.` });
    else if (ctx.opNext) add({ f: 1, id: 'opnew', kind: 'opnew', ref: ctx.opNext.href, name: ctx.opNext.name, why: `${head.text} Выучи линию «${ctx.opNext.name}» — с ней первые ходы будут уверенными.` });
    else if (!ctx.lessons?.opening) add({ f: 1, id: 'lesson:opening', kind: 'lesson', ref: 'opening', why: `${head.text} Урок о принципах дебюта поможет.` });
  } else if (skill === 'vision') {
    add({ f: 1, id: 'drill', kind: 'drill', ref: 'squares', target: 1, why: `${head.text} Пара минут «Найди клетку» каждый день — и доска станет «прозрачной».` });
  } else if (skill) {
    const M = tm && MOTIFS[tm.motif].skill === skill ? MOTIFS[tm.motif] : null;
    const lesson = M?.lesson && !ctx.lessons?.[M.lesson] ? M.lesson : null;
    if (lesson) add({ f: 1, id: `lesson:${lesson}`, kind: 'lesson', ref: lesson, why: `${head.text} Сначала урок «${names.lesson(lesson)}» — там разобрано, как этого избежать.` });
    const set = skill === 'safety' ? (M?.set || 'material') : skill === 'endgame' ? 'endgame' : (M?.set && THEME_SKILL[M.set] === skill ? M.set : weakTheme(skill, ctx.themes, s));
    if (set) {
      const th = ctx.themes?.[set];
      const acc = th && th.n >= 4 ? ` Сейчас без ошибок решаешь ${pct(th.c / th.n)}.` : '';
      add({ f: 1, id: `focus:${set}`, kind: 'focus', ref: set, target, why: `${lesson ? '' : `${head.text} `}Задачи на тему «${names.set(set)}» тренируют именно это.${acc}` });
    }
  }

  // Новое знание: следующий урок (если фокус — не урок)
  if (ctx.nextLesson && !items.some((x) => x.kind === 'lesson')) {
    add({ id: `lesson:${ctx.nextLesson.id}`, kind: 'lesson', ref: ctx.nextLesson.id, why: 'Следующий урок по программе: новое знание каждый день держит учёбу в движении.' });
  }
  if (ctx.opDue && skill !== 'opening') add({ id: 'op', kind: 'op', why: 'Дебютные линии ждут повторения — сегодня их легче всего вспомнить.' });

  // Без слабого места (мало данных) — задачи своего уровня: так тренер узнаёт ученика
  if (!items.some((x) => x.kind === 'focus' || x.kind === 'drill')) {
    add({ id: 'random', kind: 'random', target, why: skill ? 'Задачи своего уровня: держат тактическое зрение в форме.' : 'Задачи твоего уровня. По ним я пойму, какие темы даются легко, а какие стоит подтянуть.' });
  }

  // Применить в партии: если давно не играл или главная проблема видна в партиях
  const idle = ctx.lastGameDays == null || ctx.lastGameDays >= 2;
  if ((idle || tm) && (!ctx.nextLesson || ctx.gamesTotal > 0 || Object.keys(ctx.lessons || {}).length >= 8)) {
    const tip = tm ? GAME_TIP[tm.motif] : null;
    add({ id: 'game', kind: 'game', why: tip ? `Проверь себя в игре. Совет на партию: ${tip.charAt(0).toLowerCase()}${tip.slice(1)}` : ctx.gamesTotal ? 'Партия — главный экзамен. После неё я разберу ходы и добавлю твои ошибки в повторение.' : 'Сыграй первую партию: я разберу её и найду, над чем поработать.' });
  }
  add({ id: 'daily', kind: 'daily', why: 'Одна красивая задача в день — маленький ритуал, который держит серию.' });

  const cap = ctx.goal >= 20 ? 6 : ctx.goal >= 10 ? 5 : 4;
  return items.slice(0, cap);
}

// ---------------- Слова тренера к плану ----------------
/** Что делаем в пункте плана — «Дальше …», «но сначала …». */
function doPhrase(x, names) {
  switch (x.kind) {
    case 'mist': return 'повторим ошибки из твоих партий';
    case 'rv': return 'повторим задачи, в которых ты ошибся';
    case 'focus': return `решим задачи на тему «${names.set(x.ref)}»`;
    case 'random': return 'решим задачи твоего уровня';
    case 'lesson': return `пройдём урок «${names.lesson(x.ref)}»`;
    case 'op': return 'повторим дебютные линии';
    case 'opnew': return `выучим линию «${x.name || 'дебюта'}»`;
    case 'drill': return 'потренируем зрение доски';
    case 'game': return 'сыграем партию';
    default: return 'решим задачу дня';
  }
}
const CTA = { mist: 'Повторить ошибки', rv: 'Повторить задачи', focus: 'Решать задачи', random: 'Решать задачи', lesson: 'Открыть урок', op: 'Повторить дебюты', opnew: 'Учить линию', drill: 'Начать тренировку', game: 'Сыграть партию', daily: 'Задача дня' };

/**
 * Текст под заголовком тренера и кнопка — всегда про один и тот же следующий шаг плана.
 * plan — пункты с done (planView), names — как в buildPlan. Возвращает { text, cta: { label, h } | null }.
 */
export function heroMessage(head, plan, names = { set: (x) => x, lesson: (x) => x }) {
  const fact = head.fact || head.text;
  // фокус дня — пункты про главное слабое место (у планов, собранных до флага f, узнаём по объяснению)
  const isFocus = (x) => !!x.f || x.kind === 'focus' || x.kind === 'drill' || (!!head.skill && !!x.why?.startsWith(fact));
  const next = plan.find((x) => !x.done);
  const focus = plan.filter(isFocus);
  const cta = next ? { label: CTA[next.kind] || 'Продолжить', h: next.h } : null;
  if (!head.skill || !focus.length) {
    return { text: next && plan.some((x) => x.done) ? `${head.text} Дальше по плану ${doPhrase(next, names)}.` : head.text, cta };
  }
  if (!next) return { text: `${fact} Сегодня ты над этим поработал, и весь план выполнен. Завтра продолжим.`, cta };
  if (isFocus(next)) return { text: `${fact} Над этим и поработаем: ${doPhrase(next, names)}.`, cta };
  if (focus.every((x) => x.done)) return { text: `${fact} Над этим сегодня уже поработали — фокус дня выполнен. Теперь ${doPhrase(next, names)}.`, cta };
  return { text: `${fact} Над этим и поработаем, но сначала ${doPhrase(next, names)}.`, cta };
}

/** План дня: берём сохранённый на сегодня (чтобы не менялся на глазах) и дописываем новое — например, ошибки из только что сыгранной партии. */
export function todayPlan(s, ctx, t = Date.now()) {
  const key = dayKey(t);
  const fresh = buildPlan(s, ctx);
  if (!s.plan || s.plan.key !== key) { s.plan = { key, items: fresh }; return s.plan.items; }
  for (const x of fresh) {
    if (s.plan.items.some((i) => i.id === x.id)) continue;
    if ((x.kind === 'mist' || x.kind === 'rv' || x.kind === 'op') && s.plan.items.length < 7) s.plan.items.unshift(x);
  }
  return s.plan.items;
}

// ---------------- Отчёт за неделю ----------------
function weekMetrics(act, s, games, start) {
  const days = [];
  for (let i = 0; i < 7; i++) days.push(addDays(start, i));
  const m = { start, active: 0, met: 0, pts: 0, p: 0, l: 0, g: 0, w: 0, o: 0, d: 0, best: null };
  for (const k of days) {
    const d = act.days?.[k];
    if (!d || !d.pts) continue;
    m.active++;
    if ('pn' in d ? d.pm : d.pts >= (d.goal ?? act.goal)) m.met++; // как P.dayMet: цель — весь план дня
    m.pts += d.pts; m.p += d.p || 0; m.l += d.l || 0; m.g += d.g || 0; m.w += d.w || 0; m.o += d.o || 0; m.d += d.d || 0;
    if (!m.best || d.pts > m.best.pts) m.best = { key: k, pts: d.pts };
  }
  const t0 = keyTime(start) - 12 * 3600e3, t1 = t0 + 7 * 864e5;
  const gs = Object.values(s.games).filter((g) => g.n >= 3 && g.at >= t0 && g.at < t1);
  m.games = gs.length;
  m.acc = gs.length ? Math.round(gs.reduce((a, g) => a + (g.acc || 0), 0) / gs.length) : null;
  m.blunders = gs.reduce((a, g) => a + (g.bl || 0), 0);
  m.motifs = {};
  for (const g of gs) for (const [k, v] of Object.entries(g.m)) m.motifs[k] = (m.motifs[k] || 0) + v;
  const wk = s.wk[start] || { th: {}, mn: 0, mc: 0, fx: 0 };
  m.th = wk.th; m.mn = wk.mn; m.mc = wk.mc; m.fx = wk.fx;
  const hist = act.hist || [];
  const before = hist.filter((x) => x[0] * 1000 < t0).at(-1), inside = hist.filter((x) => x[0] * 1000 >= t0 && x[0] * 1000 < t1);
  m.r0 = before ? before[1] : inside[0]?.[1] ?? null;
  m.r1 = inside.length ? inside.at(-1)[1] : null;
  return m;
}

const DOW = ['понедельник', 'вторник', 'среду', 'четверг', 'пятницу', 'субботу', 'воскресенье'];
/**
 * Отчёт за неделю, которая начинается в понедельник start: цифры недели, сравнение с прошлой и выводы простыми словами.
 * ctx — как у profile (для «фокуса на следующую неделю»).
 */
export function weekReport(act, s, start, ctx = {}, names = { set: (x) => x }) {
  const cur = weekMetrics(act, s, null, start), prev = weekMetrics(act, s, null, addDays(start, -7));
  const ins = [];
  const say = (tone, ic, text) => ins.push({ tone, ic, text });
  if (!cur.active) {
    say('flat', 'flame', prev.active ? `На этой неделе занятий не было (неделей раньше — ${prev.active} ${plural(prev.active, 'день', 'дня', 'дней')}). Начни с короткого плана на сегодня.` : 'Занятий пока не было. План на сегодня займёт 10–15 минут.');
  } else {
    const dd = cur.active - prev.active;
    say(dd > 0 ? 'up' : dd < 0 ? 'down' : 'flat', 'flame', `Ты занимался ${cur.active} ${plural(cur.active, 'день', 'дня', 'дней')} из 7${prev.active ? (dd > 0 ? ` — на ${dd} больше, чем неделей раньше` : dd < 0 ? ` — на ${-dd} меньше, чем неделей раньше` : ', как и неделей раньше') : ''}. Цель дня выполнена ${cur.met} ${plural(cur.met, 'раз', 'раза', 'раз')}.`);
  }
  if (cur.r0 != null && cur.r1 != null && cur.r1 !== cur.r0) {
    const d = cur.r1 - cur.r0;
    say(d > 0 ? 'up' : 'down', 'target', d > 0 ? `Рейтинг задач вырос на ${d}: ${cur.r0} → ${cur.r1}.` : `Рейтинг задач опустился на ${-d}: ${cur.r0} → ${cur.r1}. Так бывает, когда задачи становятся сложнее — это нормально.`);
  }
  if (cur.games) {
    const bpg = cur.blunders / cur.games, pbpg = prev.games ? prev.blunders / prev.games : null;
    const accTxt = cur.acc != null ? `средняя точность ${cur.acc}%${prev.acc != null ? ` (неделей раньше ${prev.acc}%)` : ''}` : '';
    say(prev.acc != null && cur.acc != null ? (cur.acc > prev.acc ? 'up' : cur.acc < prev.acc ? 'down' : 'flat') : 'flat', 'trophy',
      `${cur.games} ${plural(cur.games, 'партия', 'партии', 'партий')}, ${cur.w} ${plural(cur.w, 'победа', 'победы', 'побед')}${accTxt ? `, ${accTxt}` : ''}.`);
    if (pbpg != null && Math.abs(bpg - pbpg) >= 0.3) {
      say(bpg < pbpg ? 'up' : 'down', 'alert', bpg < pbpg ? `Зевков стало меньше: ${bpg.toFixed(1)} за партию против ${pbpg.toFixed(1)}. Внимательность растёт!` : `Зевков стало больше: ${bpg.toFixed(1)} за партию против ${pbpg.toFixed(1)}. Не торопись с ходом — проверь, что фигуры защищены.`);
    } else if (cur.blunders === 0) say('up', 'alert', 'Ни одного зевка за неделю — отличная внимательность.');
  }
  // Тема, которая подтянулась сильнее всего
  let bestT = null;
  for (const [th, [n, c]] of Object.entries(cur.th)) {
    if (n < 4) continue;
    const p0 = prev.th[th], acc = c / n;
    const gain = p0 && p0[0] >= 4 ? acc - p0[1] / p0[0] : null;
    if (gain != null && gain >= 0.1 && (!bestT || gain > bestT.gain)) bestT = { th, acc, gain, was: p0[1] / p0[0] };
  }
  if (bestT) say('up', 'puzzle', `«${names.set(bestT.th)}»: ${pct(bestT.acc)} без ошибок — заметно лучше прошлой недели (${pct(bestT.was)}).`);
  else if (cur.p) {
    const all = Object.values(cur.th).reduce((a, x) => [a[0] + x[0], a[1] + x[1]], [0, 0]);
    say('flat', 'puzzle', `Решено ${cur.p} ${plural(cur.p, 'задача', 'задачи', 'задач')}${all[0] >= 5 ? `, ${pct(all[1] / all[0])} — без ошибок и подсказок` : ''}.`);
  }
  if (cur.fx) say('up', 'repeat', `${cur.fx} ${plural(cur.fx, 'ошибка из партий исправлена', 'ошибки из партий исправлены', 'ошибок из партий исправлено')} насовсем: ты нашёл верный ход во всех повторениях.`);
  else if (cur.mn) say('flat', 'repeat', `Повторено ${cur.mn} ${plural(cur.mn, 'позиция', 'позиции', 'позиций')} из твоих партий, ${cur.mc} — с первой попытки.`);
  if (cur.l || cur.o) say('up', 'book', [cur.l && `${cur.l} ${plural(cur.l, 'урок', 'урока', 'уроков')}`, cur.o && `${cur.o} ${plural(cur.o, 'тренировка', 'тренировки', 'тренировок')} дебютов`].filter(Boolean).join(' и ') + ' — новое знание в копилку.');
  if (cur.best && cur.active >= 2) {
    const dow = (new Date(keyTime(cur.best.key)).getDay() + 6) % 7;
    say('flat', 'bolt', `Самый продуктивный день — ${DOW[dow]}: ${cur.best.pts} ${plural(cur.best.pts, 'очко', 'очка', 'очков')}.`);
  }
  const prof = ctx.prof || profile(s, ctx);
  const h = headline(s, prof);
  const focus = h.skill ? { skill: h.skill, title: skillById(h.skill).name, text: h.title } : null;
  return { start, end: addDays(start, 6), cur, prev, insights: ins, focus };
}
