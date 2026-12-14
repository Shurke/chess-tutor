// Фоновый поток для расчёта ходов: интерфейс не замирает, пока компьютер думает.
import * as C from './chess.js';

const OPS = { bestMove: C.bestMove, blunder: C.blunder };
self.onmessage = (e) => {
  const { id, op, args } = e.data;
  self.postMessage({ id, r: OPS[op](...args) });
};
