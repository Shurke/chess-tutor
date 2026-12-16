// Асинхронный доступ к движку: считаем в Web Worker, а если модульные воркеры не поддерживаются —
// в основном потоке (результат тот же, просто без фона).
import * as C from './chess.js';
import * as AI from './ai.js';
import * as T from './tablebase.js';

let worker = null;
let seq = 0;
const pending = new Map();

function fail() {
  worker?.terminate?.();
  worker = false;
  for (const p of pending.values()) p.resolve(p.fallback());
  pending.clear();
}

export function warm() {
  if (worker !== null) return worker || null;
  try {
    worker = new Worker(new URL('./engine-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const p = pending.get(e.data.id);
      pending.delete(e.data.id);
      p?.resolve(e.data.r);
    };
    worker.onerror = fail;
  } catch { worker = false; }
  return worker || null;
}

function run(op, args, fallback) {
  const w = warm();
  if (!w) return Promise.resolve(fallback());
  return new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, { resolve, fallback });
    w.postMessage({ id, op, args });
  });
}

// Ход из воркера приходит строкой UCI; возвращаем «родной» объект хода из списка легальных.
const native = (st, u) => (u ? C.legalMoves(st).find((x) => C.uci(x) === u) || null : null);

// Ход компьютера на уровне level (0…4). history — предыдущие позиции партии (повторения, правило 50 ходов).
export const levelMove = async (st, level, history = []) =>
  native(st, await run('levelMove', [st, level, history], () => AI.levelMove(st, level, history)));
// Анализ позиции: { move, score, mate, pv, depth }
export const analyse = (st, opts, history = []) => run('analyse', [st, opts, history], () => AI.analyse(st, opts, history));
export const best = async (st, opts, history = []) => native(st, (await analyse(st, opts, history)).move);
export const blunder = (st, m) => run('blunder', [st, m], () => C.blunder(st, m));
// Эндшпильная база (король + ферзь, ладья или пешка против короля): первая оценка строит таблицу (~1 с).
export const tbAnalyse = (st) => run('tbAnalyse', [st], () => T.analyse(st));
export const tbReply = async (st) => {
  const u = await run('tbReply', [st], () => T.reply(st));
  return C.legalMoves(st).find((m) => C.uci(m) === u) || null;
};
