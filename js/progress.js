// Прогресс и мотивация: цель дня, серия дней, история рейтинга, успехи по темам, достижения, резервная копия.
// Только данные и чистые функции (без DOM) — их проверяет test/run.js. Всё хранится локально в браузере.

export const KEY = 'chess-tutor-activity';
export const POINTS = { puzzle: 1, lesson: 3, game: 3, drill: 2, opening: 2 };
export const GOALS = [
  { pts: 5, items: 4, name: 'Спокойно', text: '≈ 10 минут' },
  { pts: 10, items: 5, name: 'Регулярно', text: '≈ 20 минут' },
  { pts: 20, items: 6, name: 'Всерьёз', text: '≈ 40 минут' },
];

export const fresh = () => ({ goal: 5, days: {}, themes: {}, hist: [], ach: {}, run: 0, bestRun: 0, learned: 0 });
export function load(raw) {
  let d = null;
  try { d = JSON.parse(raw || 'null'); } catch { d = null; }
  return { ...fresh(), ...(d && typeof d === 'object' ? d : {}) };
}

/** Ключ дня по местному времени: «2026-12-15». */
export function dayKey(t = Date.now()) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const addDays = (key, n) => {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + n, 12).getTime()); // полдень: не спотыкаемся о переход на летнее время
};

export const dayOf = (a, key) => a.days[key] ?? { pts: 0, l: 0, p: 0, g: 0, w: 0 };
/** Запись сегодняшнего дня (создаётся при первом обращении). */
// В записи дня хранится цель, действовавшая в тот день: смена цели не переписывает прошлые серии.
export const today = (a, t = Date.now()) => (a.days[dayKey(t)] ??= { pts: 0, l: 0, p: 0, g: 0, w: 0, goal: a.goal });
export function setGoal(a, pts) { a.goal = pts; today(a).goal = pts; }

/** Записать занятие: kind — puzzle | lesson | game | drill | opening; extra — { win } или { pts } (очки забега). */
export function record(a, kind, extra = {}, t = Date.now()) {
  const d = today(a, t);
  d.pts += extra.pts ?? POINTS[kind];
  if (kind === 'drill') d.d = (d.d || 0) + 1;
  if (kind === 'opening') d.o = (d.o || 0) + 1;
  if (kind === 'puzzle') d.p++;
  if (kind === 'lesson') d.l++;
  if (kind === 'game') { d.g++; if (extra.win) d.w++; }
  return d;
}

export const goalOf = (a, key) => a.days[key]?.goal ?? a.goal;
/**
 * Цель дня — весь план на сегодня. pd/pn — выполнено/всего пунктов, pm — план был выполнен целиком
 * (флаг не снимается, даже если днём в план добавятся новые пункты). Дни до появления плана (без pn) — по очкам.
 */
export function setPlan(a, done, total, t = Date.now()) {
  const d = today(a, t);
  d.pd = done; d.pn = total;
  if (total && done >= total && d.pts > 0) d.pm = 1;
  return d;
}
export const dayMet = (d, goal) => !!d && ('pn' in d ? !!d.pm : d.pts >= (d.goal ?? goal));
export const goalMet = (a, key) => dayMet(a.days[key], a.goal);

/**
 * Серия: подряд идущие дни с выполненной целью. Сегодняшний день ещё не потерян —
 * если цель пока не выполнена, серия считается до вчера включительно.
 */
export function streak(a, today = dayKey()) {
  let k = goalMet(a, today) ? today : addDays(today, -1);
  let n = 0;
  while (goalMet(a, k)) { n++; k = addDays(k, -1); }
  return { n, today: goalMet(a, today), atRisk: n > 0 && !goalMet(a, today) };
}

/** Лучшая серия за всё время. */
export function bestStreak(a) {
  const keys = Object.keys(a.days).filter((k) => goalMet(a, k)).sort();
  let best = 0, cur = 0, prev = null;
  for (const k of keys) {
    cur = prev && addDays(prev, 1) === k ? cur + 1 : 1;
    best = Math.max(best, cur);
    prev = k;
  }
  return best;
}

/** Активные дни за последние n дней (для теплокарты): [{ key, pts }] от старых к новым. */
export function lastDays(a, n, today = dayKey()) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) { const key = addDays(today, -i); out.push({ key, pts: dayOf(a, key).pts }); }
  return out;
}

/** Попытка задачи по теме: n — попыток, c — решено без ошибок и подсказок. */
export function recordTheme(a, theme, clean) {
  const t = (a.themes[theme] ??= { n: 0, c: 0 });
  t.n++;
  if (clean) t.c++;
}

/**
 * Слабые темы: точность ниже средней, не меньше minN попыток. Точность сглажена к 60 %,
 * чтобы две случайные ошибки не делали тему «самой слабой».
 */
export function weakThemes(a, minN = 4) {
  return Object.entries(a.themes)
    .filter(([, t]) => t.n >= minN)
    .map(([id, t]) => ({ id, n: t.n, acc: t.c / t.n, score: (t.c + 3 * 0.6) / (t.n + 3) }))
    .sort((x, y) => x.score - y.score);
}

/** История рейтинга: точка после каждой задачи, не больше 400 последних. */
export function pushRating(a, r, t = Date.now()) {
  a.hist.push([Math.round(t / 1000), r]);
  if (a.hist.length > 400) a.hist.splice(0, a.hist.length - 400);
}

// ---------------- Достижения ----------------
// Только настоящие вехи обучения. ctx собирает app.js: { lessons, lessonsTotal, sections, solved, studies,
// rating, rated, streak, bestRun, wins, strongWins, learned, sprintBest, dailyStreak, squaresBest }.
export const ACHIEVEMENTS = [
  { id: 'lesson1', icon: 'book', title: 'Первый урок', text: 'Пройди любой урок', of: (c) => [c.lessons, 1] },
  { id: 'section1', icon: 'columns', title: 'Целый раздел', text: 'Пройди все уроки одного раздела', of: (c) => [c.sections, 1] },
  { id: 'lessonsAll', icon: 'book', title: 'Весь учебник', text: 'Пройди все уроки', of: (c) => [c.lessons, c.lessonsTotal] },
  { id: 'pz1', icon: 'puzzle', title: 'Первая задача', text: 'Реши задачу', of: (c) => [c.solved, 1] },
  { id: 'pz50', icon: 'puzzle', title: '50 задач', text: 'Реши 50 разных задач', of: (c) => [c.solved, 50] },
  { id: 'pz250', icon: 'puzzle', title: '250 задач', text: 'Реши 250 разных задач', of: (c) => [c.solved, 250] },
  { id: 'run10', icon: 'bolt', title: 'Без ошибок', text: '10 задач подряд без ошибок и подсказок', of: (c) => [c.bestRun, 10] },
  { id: 'r1000', icon: 'target', title: 'Рейтинг 1000', text: 'Подними рейтинг задач до 1000', of: (c) => [c.rated ? c.rating : 0, 1000] },
  { id: 'r1300', icon: 'target', title: 'Рейтинг 1300', text: 'Подними рейтинг задач до 1300', of: (c) => [c.rated ? c.rating : 0, 1300] },
  { id: 'study', icon: 'columns', title: 'Классика', text: 'Реши классический этюд', of: (c) => [c.studies, 1] },
  { id: 'streak3', icon: 'flame', title: 'Три дня подряд', text: 'Выполни цель дня 3 дня подряд', of: (c) => [c.streak, 3] },
  { id: 'streak7', icon: 'flame', title: 'Неделя', text: 'Выполни цель дня 7 дней подряд', of: (c) => [c.streak, 7] },
  { id: 'streak30', icon: 'flame', title: 'Месяц', text: 'Выполни цель дня 30 дней подряд', of: (c) => [c.streak, 30] },
  { id: 'win1', icon: 'trophy', title: 'Первая победа', text: 'Выиграй партию у компьютера', of: (c) => [c.wins, 1] },
  { id: 'winStrong', icon: 'trophy', title: 'Сильнее машины', text: 'Обыграй соперника «Сильный»', of: (c) => [c.strongWins, 1] },
  { id: 'sprint15', icon: 'bolt', title: 'Спринтер', text: 'Реши 15 задач в одном спринте', of: (c) => [c.sprintBest ?? 0, 15] },
  { id: 'sprint30', icon: 'bolt', title: 'Молния', text: 'Реши 30 задач в одном спринте', of: (c) => [c.sprintBest ?? 0, 30] },
  { id: 'daily7', icon: 'flame', title: 'Задача дня', text: 'Решай задачу дня 7 дней подряд', of: (c) => [c.dailyStreak ?? 0, 7] },
  { id: 'vision', icon: 'eye', title: 'Зоркий глаз', text: 'Найди 20 клеток за 30 секунд', of: (c) => [c.squaresBest ?? 0, 20] },
  { id: 'opening1', icon: 'book', title: 'Свой дебют', text: 'Изучи все линии одного дебюта', of: (c) => [c.openings || 0, 1] },
  { id: 'repertoire', icon: 'columns', title: 'Репертуар', text: 'Изучи хотя бы одну линию за белых и одну за чёрных', of: (c) => [c.sides || 0, 2] },
  { id: 'lines5', icon: 'repeat', title: 'Дебют назубок', text: 'Доведи 5 линий до «выучена» в повторении', of: (c) => [c.linesKnown || 0, 5] },
  { id: 'learned', icon: 'repeat', title: 'Ошибка исправлена', text: 'Доведи задачу из «Работы над ошибками» до конца', of: (c) => [c.learned, 1] },
];

/** Проверить достижения: отмечает новые в a.ach и возвращает их. */
export function checkAchievements(a, ctx, t = Date.now()) {
  const fresh = [];
  for (const x of ACHIEVEMENTS) {
    if (a.ach[x.id]) continue;
    const [v, need] = x.of(ctx);
    if (v >= need) { a.ach[x.id] = Math.round(t / 1000); fresh.push(x); }
  }
  return fresh;
}

// ---------------- Резервная копия ----------------
export const PREFIX = 'chess-tutor';

/** Собрать копию всех ключей приложения из хранилища (объект вида localStorage). */
export function makeBackup(store, t = Date.now()) {
  const data = {};
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k && k.startsWith(PREFIX)) data[k] = store.getItem(k);
  }
  return { app: 'chess-tutor', v: 1, at: new Date(t).toISOString(), data };
}

/** Разобрать файл копии; при ошибке — исключение с понятным текстом. */
export function parseBackup(text) {
  let b;
  try { b = JSON.parse(text); } catch { throw new Error('Это не файл прогресса: не удалось прочитать'); }
  if (!b || b.app !== 'chess-tutor' || typeof b.data !== 'object' || !b.data) throw new Error('Это не файл прогресса «Шахматы: учебник»');
  if (b.v > 1) throw new Error('Файл из более новой версии приложения — обнови приложение');
  const data = {};
  for (const [k, v] of Object.entries(b.data)) if (k.startsWith(PREFIX) && typeof v === 'string') data[k] = v;
  return { at: b.at, data };
}

/** Заменить данные приложения в хранилище данными из копии. */
export function applyBackup(store, data) {
  const old = [];
  for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k && k.startsWith(PREFIX)) old.push(k); }
  old.forEach((k) => store.removeItem(k));
  for (const [k, v] of Object.entries(data)) store.setItem(k, v);
}
