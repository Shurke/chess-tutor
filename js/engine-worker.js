// Фоновый поток для расчёта ходов: интерфейс не замирает, пока компьютер думает.
import * as C from './chess.js';
import * as T from './tablebase.js';

const OPS = {
  bestMove: C.bestMove,
  blunder: C.blunder,
  tbAnalyse: (st) => T.analyse(st),
  tbReply: (st) => T.reply(st),
};
self.onmessage = (e) => {
  const { id, op, args } = e.data;
  self.postMessage({ id, r: OPS[op](...args) });
};
