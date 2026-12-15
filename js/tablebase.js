// Точная эндшпильная база для трёх фигур: король + ферзь, ладья или пешка против короля.
// Считается ретроанализом прямо в браузере (доли секунды) и кэшируется в памяти.
// По ней урок знает, сохранил ли ученик выигрыш, а соперник защищается идеально.
//
// Позиция хранится как (очередь, белый король, чёрный король, фигура); сильная сторона — белые.
// Если лишняя фигура у чёрных, доска отражается по горизонтали и цвета меняются местами.
// Значение — число полуходов до мата при лучшей игре, -1 — ничья.
import * as C from './chess.js';

const KMOVES = [];
const ADJ = new Uint8Array(64 * 64);
for (let s = 0; s < 64; s++) {
  const r = s >> 3, f = s & 7, list = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let df = -1; df <= 1; df++) {
      if (!dr && !df) continue;
      const rr = r + dr, ff = f + df;
      if (rr < 0 || rr > 7 || ff < 0 || ff > 7) continue;
      list.push(rr * 8 + ff);
    }
  }
  KMOVES.push(list);
}
for (let a = 0; a < 64; a++) for (const b of KMOVES[a]) ADJ[a * 64 + b] = 1;
for (let a = 0; a < 64; a++) ADJ[a * 64 + a] = 1; // король не встаёт на поле другого короля

const ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
// RAYS.Q[x], RAYS.R[x] — лучи из поля x (массивы полей по порядку).
// LINE[x*64+s]: 1 — по прямой, 2 — по диагонали; BETWEEN[(x*64+s)*64+w] — поле w лежит между x и s.
const RAYS = { Q: [], R: [] };
const LINE = new Uint8Array(64 * 64), BETWEEN = new Uint8Array(64 * 64 * 64);
for (let x = 0; x < 64; x++) {
  const q = [], r = [];
  for (const d of ORTH.concat(DIAG)) {
    const ray = [];
    for (let rr = (x >> 3) + d[0], ff = (x & 7) + d[1]; rr >= 0 && rr < 8 && ff >= 0 && ff < 8; rr += d[0], ff += d[1]) {
      const s = rr * 8 + ff;
      for (const w of ray) BETWEEN[(x * 64 + s) * 64 + w] = 1;
      ray.push(s);
      LINE[x * 64 + s] = d[0] && d[1] ? 2 : 1;
    }
    q.push(ray);
    if (!(d[0] && d[1])) r.push(ray);
  }
  RAYS.Q.push(q); RAYS.R.push(r);
}

// Бьёт ли белая фигура t с поля x поле s (мешать может только белый король wk).
function attacks(t, x, s, wk) {
  if (t === 'P') return (s >> 3) === (x >> 3) - 1 && Math.abs((s & 7) - (x & 7)) === 1;
  const l = LINE[x * 64 + s];
  return (l === 1 || (l === 2 && t === 'Q')) && !BETWEEN[(x * 64 + s) * 64 + wk];
}

const idx = (wk, bk, x) => (wk * 64 + bk) * 64 + x;
const SIZE = 64 * 64 * 64;
const tables = {};

function legalSetup(t, wk, bk, x, whiteToMove) {
  if (wk === bk || wk === x || bk === x || ADJ[wk * 64 + bk]) return false;
  if (t === 'P' && (x < 8 || x >= 56)) return false;
  return !(whiteToMove && attacks(t, x, bk, wk));
}

// Ответы чёрных пишутся в buf (индексы белых позиций; -1 — взятие фигуры, то есть ничья).
const buf = new Int32Array(64);
function blackMoves(t, wk, bk, x) {
  let n = 0;
  for (const s of KMOVES[bk]) {
    if (ADJ[wk * 64 + s]) continue;
    if (s === x) { buf[n++] = -1; continue; }
    if (attacks(t, x, s, wk)) continue;
    buf[n++] = idx(wk, s, x);
  }
  return n;
}

// Ходы белых пишутся в buf: индекс чёрной позиции + SIZE * (0 — та же таблица, 1 — ферзь, 2 — ладья).
function whiteMoves(t, wk, bk, x) {
  let n = 0;
  for (const s of KMOVES[wk]) {
    if (s === x || ADJ[bk * 64 + s]) continue;
    buf[n++] = idx(s, bk, x);
  }
  if (t === 'P') {
    const one = x - 8;
    if (one === wk || one === bk) return n;
    if (one < 8) { buf[n++] = idx(wk, bk, one) + SIZE; buf[n++] = idx(wk, bk, one) + 2 * SIZE; return n; }
    buf[n++] = idx(wk, bk, one);
    if (x >> 3 === 6 && x - 16 !== wk && x - 16 !== bk) buf[n++] = idx(wk, bk, x - 16);
    return n;
  }
  for (const ray of RAYS[t][x]) {
    for (const s of ray) {
      if (s === wk || s === bk) break;
      buf[n++] = idx(wk, bk, s);
    }
  }
  return n;
}

function build(t) {
  if (tables[t]) return tables[t];
  if (t === 'P') { build('Q'); build('R'); }
  const W = new Int16Array(SIZE).fill(-1), B = new Int16Array(SIZE).fill(-1);
  let openW = [], openB = [];
  for (let wk = 0; wk < 64; wk++) {
    for (let bk = 0; bk < 64; bk++) {
      for (let x = 0; x < 64; x++) {
        const i = idx(wk, bk, x);
        if (legalSetup(t, wk, bk, x, true)) openW.push(i);
        if (!legalSetup(t, wk, bk, x, false)) continue;
        const n = blackMoves(t, wk, bk, x);
        if (!n) { if (attacks(t, x, bk, wk)) B[i] = 0; continue; } // мат или пат
        if (!buf.subarray(0, n).includes(-1)) openB.push(i); // фигуру можно взять — ничья
      }
    }
  }
  tables[t] = { W, B };
  const T3 = [B, tables.Q?.B, tables.R?.B];
  // После превращения мат может быть далеко: не останавливаемся, пока не пройдём эти глубины.
  let limit = 0;
  if (t === 'P') for (const u of 'QR') for (const v of tables[u].B) if (v > limit) limit = v;
  for (let k = 1; ; k += 2) {
    let changed = false, m = 0;
    for (const i of openW) {
      const wk = i >> 12, bk = (i >> 6) & 63, x = i & 63;
      const n = whiteMoves(t, wk, bk, x);
      let best = -1;
      for (let a = 0; a < n; a++) {
        const j = buf[a], v = T3[(j / SIZE) | 0][j % SIZE];
        if (v >= 0 && (best < 0 || v < best)) best = v;
      }
      if (best >= 0 && best < k) { W[i] = best + 1; changed = true; } else openW[m++] = i;
    }
    openW.length = m;
    m = 0;
    for (const i of openB) {
      const wk = i >> 12, bk = (i >> 6) & 63, x = i & 63;
      const n = blackMoves(t, wk, bk, x);
      let worst = -1;
      for (let a = 0; a < n; a++) {
        const v = W[buf[a]];
        if (v < 0) { worst = -2; break; }
        if (v > worst) worst = v;
      }
      if (worst >= 0) { B[i] = worst + 1; changed = true; } else openB[m++] = i;
    }
    openB.length = m;
    if (!changed && k > limit) break;
  }
  return tables[t];
}

// st — позиция в формате chess.js ({ b: [64], turn }). Возвращает null, если материал не тот,
// иначе { strong: 'w'|'b', win: true|false, plies } — plies: полуходов до мата сильной стороны.
export function probe(st) {
  const pieces = [];
  for (let i = 0; i < 64; i++) if (st.b[i]) pieces.push([st.b[i], i]);
  if (pieces.length !== 3) return null;
  const extra = pieces.find(([p]) => p.toUpperCase() !== 'K');
  if (!extra || !'QRP'.includes(extra[0].toUpperCase())) return null;
  const strong = extra[0] === extra[0].toUpperCase() ? 'w' : 'b';
  const m = (i) => (strong === 'w' ? i : i ^ 56);
  const wk = m(pieces.find(([p]) => p === (strong === 'w' ? 'K' : 'k'))[1]);
  const bk = m(pieces.find(([p]) => p === (strong === 'w' ? 'k' : 'K'))[1]);
  const t = extra[0].toUpperCase();
  const { W, B } = build(t);
  const v = (st.turn === strong ? W : B)[idx(wk, bk, m(extra[1]))];
  return { strong, win: v >= 0, plies: v };
}

// Оценка позиции и всех ходов из неё: { now, moves: [[uci, { win, plies }]] }.
// Ход, после которого материала не хватает (фигуру взяли или превратили в лёгкую), — ничья.
const DRAW = { win: false, plies: -1 };
export function analyse(st) {
  const res = (s) => probe(s) || { ...DRAW, strong: null };
  return {
    now: res(st),
    moves: C.legalMoves(st).map((m) => {
      const a = C.makeMove(st, m);
      const r = res(a);
      return [C.uci(m), { win: r.win, plies: r.plies, strong: r.strong, end: C.status(a) }];
    }),
  };
}

// Ход компьютера в учебной партии. Слабая сторона держит ничью, а без неё дольше всех тянет время.
// Сильная — выигрывает быстрее всех, а если выигрыша нет, ставит ловушку: выбирает ход,
// после которого у ученика больше всего проигрывающих ответов.
export function reply(st) {
  const own = analyse(st);
  if (!own.moves.length) return null;
  const strong = own.now.strong;
  const legal = C.legalMoves(st);
  const replies = (u) => analyse(C.makeMove(st, legal.find((m) => C.uci(m) === u))).moves;
  const score = ([u, r]) => {
    if (strong && strong !== st.turn) { // защищаемся: при равной длине — где у ученика меньше верных ходов
      if (!r.win) return 1e7;
      return r.plies * 100 - replies(u).filter(([, q]) => q.win).length;
    }
    if (r.win) return 1e7 - r.plies;
    // Выигрыша нет: ставим ловушки и двигаем пешку вперёд, чтобы ученику было что ловить
    const push = /[pP]/.test(st.b[C.sq(u.slice(0, 2))]) ? 1 : 0;
    return replies(u).filter(([, q]) => q.win).length * 10 + push * 5;
  };
  let best = null, bestScore = -Infinity;
  for (const mv of own.moves) {
    const sc = score(mv);
    if (sc > bestScore) { bestScore = sc; best = mv[0]; }
  }
  return best;
}
