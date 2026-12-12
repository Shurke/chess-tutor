// Рейтинг ученика в режиме «Случайные задачи».
// Упрощённый Glicko-1 (так считает и Lichess), но результат попытки не 0/1, а дробный:
// чистое быстрое решение — 1, ошибки и подсказки снижают балл, «Слишком сложно» — 0.
// Рейтинг задачи берётся из базы Lichess, её неопределённость считаем постоянной.

const Q = Math.log(10) / 400;
export const START = { r: 700, rd: 350 }; // новичок; большая неопределённость — первые задачи быстро находят уровень
export const RD_MIN = 80;     // не даём рейтингу «застыть»: сдвиг за задачу не меньше ~±10–15
export const RD_MAX = 350;
const PUZZLE_RD = 80;
const RD_DRIFT = 24;          // рост неопределённости за день без задач (через месяц паузы ~150)
const MAX_STEP = 100;         // предел изменения за одну задачу

const g = (rd) => 1 / Math.sqrt(1 + (3 * Q * Q * rd * rd) / (Math.PI * Math.PI));

/** Ожидаемый балл ученика с рейтингом r на задаче с рейтингом pr (0..1). */
export const expected = (r, pr) => 1 / (1 + 10 ** ((-g(PUZZLE_RD) * (r - pr)) / 400));

/**
 * Балл за попытку (0..1).
 *  mistakes — неверных ходов; hint1 — сколько раз подсвечивали фигуру; hint2 — сколько раз показали ход целиком;
 *  seconds — время на ходы ученика; moves — сколько ходов ученика в решении.
 */
export function attemptScore({ solved, mistakes = 0, hint1 = 0, hint2 = 0, seconds = 0, moves = 1 }) {
  if (!solved) return 0;
  const clean = !mistakes && !hint1 && !hint2;
  if (clean) {
    // Время учитываем мягко и только при чистом решении: до 20 с на ход — 1, дольше 2 минут — 0,8.
    const per = seconds / Math.max(1, moves);
    return 1 - 0.2 * Math.min(1, Math.max(0, (per - 20) / 100));
  }
  const s = 1 - 0.3 * mistakes - 0.25 * hint1 - 0.4 * hint2;
  return Math.max(0.1, Math.min(0.9, s)); // решил сам до конца — хоть немного, но лучше, чем сдаться
}

/** Неопределённость растёт, пока ученик не решает задачи. */
export function decay(p, now = Date.now()) {
  const days = p.at ? Math.max(0, (now - p.at) / 864e5) : 0;
  return { ...p, rd: Math.min(RD_MAX, Math.sqrt(p.rd * p.rd + RD_DRIFT * RD_DRIFT * days)) };
}

/** Новый рейтинг после задачи с рейтингом pr и баллом s. */
export function update(p, pr, s, now = Date.now()) {
  const { r, rd } = decay(p, now);
  const gg = g(PUZZLE_RD), e = expected(r, pr);
  const d2 = 1 / (Q * Q * gg * gg * e * (1 - e));
  const k = Q / (1 / (rd * rd) + 1 / d2);
  const step = Math.max(-MAX_STEP, Math.min(MAX_STEP, k * gg * (s - e)));
  return {
    ...p,
    r: Math.round(Math.max(100, r + step)),
    rd: Math.max(RD_MIN, Math.sqrt(1 / (1 / (rd * rd) + 1 / d2))),
    at: now,
  };
}

// Подбор сложности: базово задача на 100 ниже рейтинга (успех ~64%), каждая удачная задача подряд
// поднимает планку на 60 (до +140 — успех ~30%), неудача сбрасывает серию.
export const BASE_OFFSET = -100;
export const STREAK_STEP = 60;
export const STREAK_MAX = 4;
export const EASIER = 250; // «Слишком сложно»: следующая минимум на столько ниже отвергнутой

export function targetRating(p) {
  const t = p.r + BASE_OFFSET + STREAK_STEP * Math.min(STREAK_MAX, p.streak || 0);
  return p.cap ? Math.min(t, p.cap) : t;
}

/**
 * Выбор задачи: случайная из ближайших к целевому рейтингу.
 * pool — [{ id, rating }], skip(id) — задачи, которые лучше не давать (недавние, уже решённые чисто).
 */
export function pickPuzzle(pool, target, skip, rnd = Math.random) {
  for (const filter of [(p) => !skip(p.id, true), (p) => !skip(p.id, false), () => true]) {
    const cand = pool.filter(filter);
    if (!cand.length) continue;
    for (let w = 40; ; w += 40) {
      const near = cand.filter((p) => Math.abs(p.rating - target) <= w);
      if (near.length >= 3 || w > 2000) return near.length ? near[Math.floor(rnd() * near.length)] : cand[0];
    }
  }
  return null;
}

// Пока неопределённость велика, рейтинг «примерный» (на Lichess его помечают «?»).
export const PROVISIONAL_RD = 110;
export const isProvisional = (p, now = Date.now()) => decay(p, now).rd > PROVISIONAL_RD;

/** Сколько ещё задач (примерно) нужно, чтобы рейтинг перестал быть примерным. */
export function settleLeft(p, now = Date.now()) {
  let q = decay(p, now), n = 0;
  while (q.rd > PROVISIONAL_RD && n < 50) {
    q = update({ ...q, at: now }, q.r + BASE_OFFSET, expected(q.r, q.r + BASE_OFFSET), now);
    n++;
  }
  return n;
}
