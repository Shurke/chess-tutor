// Асинхронный доступ к движку: считаем в Web Worker, а если модульные воркеры не поддерживаются —
// в основном потоке (результат тот же, просто без фона).
import * as C from './chess.js';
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

// Ход из воркера — копия; возвращаем «родной» объект хода из списка легальных.
const native = (st, m) => (m ? C.legalMoves(st).find((x) => C.uci(x) === C.uci(m)) || null : null);

export const bestMove = async (st, depth, noise) => native(st, await run('bestMove', [st, depth, noise], () => C.bestMove(st, depth, noise)));
export const blunder = (st, m) => run('blunder', [st, m], () => C.blunder(st, m));
// Эндшпильная база (король + ферзь, ладья или пешка против короля): первая оценка строит таблицу (~1 с).
export const tbAnalyse = (st) => run('tbAnalyse', [st], () => T.analyse(st));
export const tbReply = async (st) => {
  const u = await run('tbReply', [st], () => T.reply(st));
  return C.legalMoves(st).find((m) => C.uci(m) === u) || null;
};
