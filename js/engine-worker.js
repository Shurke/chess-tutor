// Фоновый поток для расчёта ходов: интерфейс не замирает, пока компьютер думает.
import * as C from './chess.js';
import * as AI from './ai.js';

const OPS = { levelMove: AI.levelMove, analyse: AI.analyse, blunder: C.blunder };
self.onmessage = (e) => {
  const { id, op, args } = e.data;
  self.postMessage({ id, r: OPS[op](...args) });
};
