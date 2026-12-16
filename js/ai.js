// Сильный движок: доска 0x88 с ходом/откатом, хэши Зобриста и таблица транспозиций,
// итеративное углубление с PVS, нулевой ход, сокращение поздних ходов, форсированный
// просмотр взятий (quiescence) и оценка PeSTO с плавным переходом в эндшпиль.
// Работает с состояниями js/chess.js ({ b, turn, castling, ep }), наружу отдаёт ходы в UCI.

const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
const BLACK = 8;
export const MATE = 30000;
const INF = 32000;
const MAXPLY = 96;

const CHAR = { p: PAWN, n: KNIGHT, b: BISHOP, r: ROOK, q: QUEEN, k: KING };
const LETTER = ['', 'p', 'n', 'b', 'r', 'q', 'k'];
const KN = [-33, -31, -18, -14, 14, 18, 31, 33];
const DG = [-17, -15, 15, 17];
const OR = [-16, -1, 1, 16];
const KG = [...DG, ...OR];

const to88 = (i) => ((i >> 3) << 4) | (i & 7);
const to64 = (s) => ((s >> 4) << 3) | (s & 7);
export const sqName88 = (s) => 'abcdefgh'[s & 7] + (8 - (s >> 4));
export const moveFrom = (m) => m & 127;
export const moveTo = (m) => (m >> 8) & 127;
const movePromo = (m) => (m >> 16) & 7;
const moveFlag = (m) => m >> 20;
const EP = 1, CASTLE = 2, DOUBLE = 4;
const mk = (from, to, promo = 0, flag = 0) => from | (to << 8) | (promo << 16) | (flag << 20);
export const moveUci = (m) => (m ? sqName88(moveFrom(m)) + sqName88(moveTo(m)) + (movePromo(m) ? LETTER[movePromo(m)] : '') : null);

// ---------- Оценка: таблицы PeSTO (миттельшпиль / эндшпиль), поле a8 = индекс 0 ----------
const MG_VAL = [0, 82, 337, 365, 477, 1025, 0];
const EG_VAL = [0, 94, 281, 297, 512, 936, 0];
const PHASE = [0, 0, 1, 1, 2, 4, 0];
const MG_PST = [[], [
  0, 0, 0, 0, 0, 0, 0, 0, 98, 134, 61, 95, 68, 126, 34, -11, -6, 7, 26, 31, 65, 56, 25, -20, -14, 13, 6, 21, 23, 12, 17, -23,
  -27, -2, -5, 12, 17, 6, 10, -25, -26, -4, -4, -10, 3, 3, 33, -12, -35, -1, -20, -23, -15, 24, 38, -22, 0, 0, 0, 0, 0, 0, 0, 0,
], [
  -167, -89, -34, -49, 61, -97, -15, -107, -73, -41, 72, 36, 23, 62, 7, -17, -47, 60, 37, 65, 84, 129, 73, 44, -9, 17, 19, 53, 37, 69, 18, 22,
  -13, 4, 16, 13, 28, 19, 21, -8, -23, -9, 12, 10, 19, 17, 25, -16, -29, -53, -12, -3, -1, 18, -14, -19, -105, -21, -58, -33, -17, -28, -19, -23,
], [
  -29, 4, -82, -37, -25, -42, 7, -8, -26, 16, -18, -13, 30, 59, 18, -47, -16, 37, 43, 40, 35, 50, 37, -2, -4, 5, 19, 50, 37, 37, 7, -2,
  -6, 13, 13, 26, 34, 12, 10, 4, 0, 15, 15, 15, 14, 27, 18, 10, 4, 15, 16, 0, 7, 21, 33, 1, -33, -3, -14, -21, -13, -12, -39, -21,
], [
  32, 42, 32, 51, 63, 9, 31, 43, 27, 32, 58, 62, 80, 67, 26, 44, -5, 19, 26, 36, 17, 45, 61, 16, -24, -11, 7, 26, 24, 35, -8, -20,
  -36, -26, -12, -1, 9, -7, 6, -23, -45, -25, -16, -17, 3, 0, -5, -33, -44, -16, -20, -9, -1, 11, -6, -71, -19, -13, 1, 17, 16, 7, -37, -26,
], [
  -28, 0, 29, 12, 59, 44, 43, 45, -24, -39, -5, 1, -16, 57, 28, 54, -13, -17, 7, 8, 29, 56, 47, 57, -27, -27, -16, -16, -1, 17, -2, 1,
  -9, -26, -9, -10, -2, -4, 3, -3, -14, 2, -11, -2, -5, 2, 14, 5, -35, -8, 11, 2, 8, 15, -3, 1, -1, -18, -9, 10, -15, -25, -31, -50,
], [
  -65, 23, 16, -15, -56, -34, 2, 13, 29, -1, -20, -7, -8, -4, -38, -29, -9, 24, 2, -16, -20, 6, 22, -22, -17, -20, -12, -27, -30, -25, -14, -36,
  -49, -1, -27, -39, -46, -44, -33, -51, -14, -14, -22, -46, -44, -30, -15, -27, 1, 7, -8, -64, -43, -16, 9, 8, -15, 36, 12, -54, 8, -28, 24, 14,
]];
const EG_PST = [[], [
  0, 0, 0, 0, 0, 0, 0, 0, 178, 173, 158, 134, 147, 132, 165, 187, 94, 100, 85, 67, 56, 53, 82, 84, 32, 24, 13, 5, -2, 4, 17, 17,
  13, 9, -3, -7, -7, -8, 3, -1, 4, 7, -6, 1, 0, -5, -1, -8, 13, 8, 8, 10, 13, 0, 2, -7, 0, 0, 0, 0, 0, 0, 0, 0,
], [
  -58, -38, -13, -28, -31, -27, -63, -99, -25, -8, -25, -2, -9, -25, -24, -52, -24, -20, 10, 9, -1, -9, -19, -41, -17, 3, 22, 22, 22, 11, 8, -18,
  -18, -6, 16, 25, 16, 17, 4, -18, -23, -3, -1, 15, 10, -3, -20, -22, -42, -20, -10, -5, -2, -20, -23, -44, -29, -51, -23, -15, -22, -18, -50, -64,
], [
  -14, -21, -11, -8, -7, -9, -17, -24, -8, -4, 7, -12, -3, -13, -4, -14, 2, -8, 0, -1, -2, 6, 0, 4, -3, 9, 12, 9, 14, 10, 3, 2,
  -6, 3, 13, 19, 7, 10, -3, -9, -12, -3, 8, 10, 13, 3, -7, -15, -14, -18, -7, -1, 4, -9, -15, -27, -23, -9, -23, -5, -9, -16, -5, -17,
], [
  13, 10, 18, 15, 12, 12, 8, 5, 11, 13, 13, 11, -3, 3, 8, 3, 7, 7, 7, 5, 4, -3, -5, -3, 4, 3, 13, 1, 2, 1, -1, 2,
  3, 5, 8, 4, -5, -6, -8, -11, -4, 0, -5, -1, -7, -12, -8, -16, -6, -6, 0, 2, -9, -9, -11, -3, -9, 2, 3, -1, -5, -13, 4, -20,
], [
  -9, 22, 22, 27, 27, 19, 10, 20, -17, 20, 32, 41, 58, 25, 30, 0, -20, 6, 9, 49, 47, 35, 19, 9, 3, 22, 24, 45, 57, 40, 57, 36,
  -18, 28, 19, 47, 31, 34, 39, 23, -16, -27, 15, 6, 9, 17, 10, 5, -22, -23, -30, -16, -16, -23, -36, -32, -33, -28, -22, -43, -5, -32, -20, -41,
], [
  -74, -35, -18, -18, -11, 15, 4, -17, -12, 17, 14, 17, 17, 38, 23, 11, 10, 17, 23, 15, 20, 45, 44, 13, -8, 22, 24, 27, 26, 33, 26, 3,
  -18, -4, 21, 24, 27, 23, 9, -11, -19, -3, 11, 21, 23, 16, 7, -9, -27, -11, 4, 13, 14, 4, -5, -17, -53, -34, -21, -11, -28, -14, -24, -43,
]];
// Готовые таблицы «фигура × поле 0x88» (цвет учтён, знак — с точки зрения белых)
const MG = Array.from({ length: 16 }, () => new Int16Array(128));
const EG = Array.from({ length: 16 }, () => new Int16Array(128));
for (let t = 1; t <= 6; t++) {
  for (let i = 0; i < 64; i++) {
    MG[t][to88(i)] = MG_VAL[t] + MG_PST[t][i];
    EG[t][to88(i)] = EG_VAL[t] + EG_PST[t][i];
    MG[t | BLACK][to88(i)] = -(MG_VAL[t] + MG_PST[t][i ^ 56]);
    EG[t | BLACK][to88(i)] = -(EG_VAL[t] + EG_PST[t][i ^ 56]);
  }
}
const SEE_VAL = [0, 100, 320, 330, 500, 950, 20000];
const PASSED_MG = [0, 0, 5, 10, 18, 30, 50, 0];
const PASSED_EG = [0, 0, 12, 20, 38, 65, 105, 0];

// ---------- Хэши Зобриста (детерминированный генератор, чтобы хэши совпадали в любом потоке) ----------
let seed = 0x9e3779b9;
const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; };
const ZL = new Int32Array(16 * 128), ZH = new Int32Array(16 * 128);
for (let k = 0; k < ZL.length; k++) { ZL[k] = rnd(); ZH[k] = rnd(); }
const Z_SIDE_L = rnd(), Z_SIDE_H = rnd();
const ZC_L = Int32Array.from({ length: 16 }, rnd), ZC_H = Int32Array.from({ length: 16 }, rnd);
const ZE_L = Int32Array.from({ length: 8 }, rnd), ZE_H = Int32Array.from({ length: 8 }, rnd);

const CASTLE_MASK = new Uint8Array(128).fill(15);
CASTLE_MASK[112] = 15 & ~2; CASTLE_MASK[119] = 15 & ~1; CASTLE_MASK[116] = 15 & ~3;
CASTLE_MASK[0] = 15 & ~8; CASTLE_MASK[7] = 15 & ~4; CASTLE_MASK[4] = 15 & ~12;

// Таблица транспозиций: 2^18 записей
const TT_BITS = 18, TT_SIZE = 1 << TT_BITS, TT_MASK = TT_SIZE - 1;
const EXACT = 1, LOWER = 2, UPPER = 3;

export class Engine {
  constructor() {
    this.b = new Int8Array(128);
    this.ttKey = new Int32Array(TT_SIZE);
    this.ttMove = new Int32Array(TT_SIZE);
    this.ttScore = new Int16Array(TT_SIZE);
    this.ttDepth = new Int8Array(TT_SIZE);
    this.ttFlag = new Int8Array(TT_SIZE);
    this.moves = Array.from({ length: MAXPLY + 8 }, () => new Int32Array(256));
    this.scores = Array.from({ length: MAXPLY + 8 }, () => new Int32Array(256));
    this.killers = new Int32Array((MAXPLY + 8) * 2);
    this.hist = new Int32Array(16 * 128);
    this.undo = [];
    this.repL = new Int32Array(1024);
    this.repH = new Int32Array(1024);
  }

  // ---------- Позиция ----------
  // st — состояние chess.js; history — предыдущие состояния партии (для повторений и правила 50 ходов).
  load(st, history = []) {
    const b = this.b;
    b.fill(0);
    this.hl = 0; this.hh = 0; this.mg = 0; this.eg = 0; this.phase = 0;
    this.kings = [-1, -1];
    for (let i = 0; i < 64; i++) {
      const p = st.b[i];
      if (!p) continue;
      const t = CHAR[p.toLowerCase()];
      this.put(to88(i), p === p.toLowerCase() ? t | BLACK : t);
    }
    this.side = st.turn === 'w' ? 0 : 1;
    this.castle = 0;
    const cs = st.castling || '';
    if (cs.includes('K')) this.castle |= 1;
    if (cs.includes('Q')) this.castle |= 2;
    if (cs.includes('k')) this.castle |= 4;
    if (cs.includes('q')) this.castle |= 8;
    this.ep = st.ep >= 0 ? to88(st.ep) : -1;
    this.hashState();
    // история: хэши предыдущих позиций и счётчик полуходов без взятий и ходов пешкой
    this.rep = 0;
    this.half = 0;
    const pawnsOf = (s) => s.b.map((p) => (p === 'p' || p === 'P' ? p : '')).join(',');
    const countOf = (s) => s.b.filter(Boolean).length;
    for (let k = history.length - 1; k >= 0; k--) {
      const next = k === history.length - 1 ? st : history[k + 1];
      if (countOf(history[k]) !== countOf(next) || pawnsOf(history[k]) !== pawnsOf(next)) break;
      this.half++;
    }
    const saved = { b: this.b.slice(), side: this.side, castle: this.castle, ep: this.ep, hl: this.hl, hh: this.hh, mg: this.mg, eg: this.eg, phase: this.phase, kings: this.kings.slice() };
    for (const h of history.slice(-this.half)) {
      if (this.half === 0) break;
      this.loadBare(h);
      this.repL[this.rep] = this.hl; this.repH[this.rep] = this.hh; this.rep++;
    }
    Object.assign(this, saved, { b: this.b });
    this.b.set(saved.b);
    this.undo.length = 0;
  }

  loadBare(st) {
    const b = this.b;
    b.fill(0);
    this.hl = 0; this.hh = 0;
    for (let i = 0; i < 64; i++) {
      const p = st.b[i];
      if (!p) continue;
      const t = CHAR[p.toLowerCase()], s = to88(i), pc = p === p.toLowerCase() ? t | BLACK : t;
      b[s] = pc; this.hl ^= ZL[pc * 128 + s]; this.hh ^= ZH[pc * 128 + s];
    }
    this.side = st.turn === 'w' ? 0 : 1;
    let c = 0;
    const cs = st.castling || '';
    if (cs.includes('K')) c |= 1; if (cs.includes('Q')) c |= 2; if (cs.includes('k')) c |= 4; if (cs.includes('q')) c |= 8;
    this.castle = c;
    this.ep = st.ep >= 0 ? to88(st.ep) : -1;
    if (this.side) { this.hl ^= Z_SIDE_L; this.hh ^= Z_SIDE_H; }
    this.hl ^= ZC_L[c]; this.hh ^= ZC_H[c];
    if (this.ep >= 0) { this.hl ^= ZE_L[this.ep & 7]; this.hh ^= ZE_H[this.ep & 7]; }
  }

  hashState() {
    if (this.side) { this.hl ^= Z_SIDE_L; this.hh ^= Z_SIDE_H; }
    this.hl ^= ZC_L[this.castle]; this.hh ^= ZC_H[this.castle];
    if (this.ep >= 0) { this.hl ^= ZE_L[this.ep & 7]; this.hh ^= ZE_H[this.ep & 7]; }
  }

  put(s, pc) {
    this.b[s] = pc;
    this.hl ^= ZL[pc * 128 + s]; this.hh ^= ZH[pc * 128 + s];
    this.mg += MG[pc][s]; this.eg += EG[pc][s]; this.phase += PHASE[pc & 7];
    if ((pc & 7) === KING) this.kings[pc >> 3] = s;
  }

  remove(s) {
    const pc = this.b[s];
    this.b[s] = 0;
    this.hl ^= ZL[pc * 128 + s]; this.hh ^= ZH[pc * 128 + s];
    this.mg -= MG[pc][s]; this.eg -= EG[pc][s]; this.phase -= PHASE[pc & 7];
  }

  // Атакует ли сторона by (0 — белые, 1 — чёрные) поле s
  attacked(s, by) {
    const b = this.b, col = by ? BLACK : 0;
    if (by === 0) {
      if (!((s + 15) & 0x88) && b[s + 15] === PAWN) return true;
      if (!((s + 17) & 0x88) && b[s + 17] === PAWN) return true;
    } else {
      if (!((s - 15) & 0x88) && b[s - 15] === (PAWN | BLACK)) return true;
      if (!((s - 17) & 0x88) && b[s - 17] === (PAWN | BLACK)) return true;
    }
    for (let k = 0; k < 8; k++) {
      const t = s + KN[k];
      if (!(t & 0x88) && b[t] === (KNIGHT | col)) return true;
      const u = s + KG[k];
      if (!(u & 0x88) && b[u] === (KING | col)) return true;
    }
    for (let k = 0; k < 4; k++) {
      let t = s + DG[k];
      while (!(t & 0x88)) {
        const p = b[t];
        if (p) { if (p === (BISHOP | col) || p === (QUEEN | col)) return true; break; }
        t += DG[k];
      }
      t = s + OR[k];
      while (!(t & 0x88)) {
        const p = b[t];
        if (p) { if (p === (ROOK | col) || p === (QUEEN | col)) return true; break; }
        t += OR[k];
      }
    }
    return false;
  }

  inCheck(side = this.side) { return this.attacked(this.kings[side], side ^ 1); }

  // ---------- Генерация псевдолегальных ходов ----------
  gen(list, capsOnly) {
    const b = this.b, side = this.side, col = side ? BLACK : 0, enemy = side ? 0 : BLACK;
    let n = 0;
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        const s = (r << 4) | f, p = b[s];
        if (!p || (p & BLACK) !== col) continue;
        const t = p & 7;
        if (t === PAWN) {
          const dir = side ? 16 : -16, startRow = side ? 1 : 6, lastRow = side ? 7 : 0;
          const one = s + dir;
          if (!b[one]) {
            if ((one >> 4) === lastRow) {
              list[n++] = mk(s, one, QUEEN);
              if (!capsOnly) { list[n++] = mk(s, one, KNIGHT); list[n++] = mk(s, one, ROOK); list[n++] = mk(s, one, BISHOP); }
            } else if (!capsOnly) {
              list[n++] = mk(s, one);
              if ((s >> 4) === startRow && !b[one + dir]) list[n++] = mk(s, one + dir, 0, DOUBLE);
            }
          }
          for (const d of [dir - 1, dir + 1]) {
            const c = s + d;
            if (c & 0x88) continue;
            if (b[c] && (b[c] & BLACK) === enemy) {
              if ((c >> 4) === lastRow) {
                list[n++] = mk(s, c, QUEEN);
                if (!capsOnly) { list[n++] = mk(s, c, KNIGHT); list[n++] = mk(s, c, ROOK); list[n++] = mk(s, c, BISHOP); }
              } else list[n++] = mk(s, c);
            } else if (c === this.ep) list[n++] = mk(s, c, 0, EP);
          }
        } else if (t === KNIGHT || t === KING) {
          const offs = t === KNIGHT ? KN : KG;
          for (let k = 0; k < 8; k++) {
            const c = s + offs[k];
            if (c & 0x88) continue;
            const q = b[c];
            if (q ? (q & BLACK) === enemy : !capsOnly) list[n++] = mk(s, c);
          }
          if (t === KING && !capsOnly) {
            const home = side ? 4 : 116, kc = side ? 4 : 1, qc = side ? 8 : 2, opp = side ^ 1;
            if (s === home && (this.castle & (kc | qc)) && !this.attacked(s, opp)) {
              if ((this.castle & kc) && !b[s + 1] && !b[s + 2] && b[s + 3] === (ROOK | col) &&
                  !this.attacked(s + 1, opp) && !this.attacked(s + 2, opp)) list[n++] = mk(s, s + 2, 0, CASTLE);
              if ((this.castle & qc) && !b[s - 1] && !b[s - 2] && !b[s - 3] && b[s - 4] === (ROOK | col) &&
                  !this.attacked(s - 1, opp) && !this.attacked(s - 2, opp)) list[n++] = mk(s, s - 2, 0, CASTLE);
            }
          }
        } else {
          const dirs = t === BISHOP ? DG : t === ROOK ? OR : KG;
          for (let k = 0; k < dirs.length; k++) {
            let c = s + dirs[k];
            while (!(c & 0x88)) {
              const q = b[c];
              if (q) { if ((q & BLACK) === enemy) list[n++] = mk(s, c); break; }
              if (!capsOnly) list[n++] = mk(s, c);
              c += dirs[k];
            }
          }
        }
      }
    }
    return n;
  }

  // ---------- Ход и откат ----------
  // Возвращает false (и сразу откатывает), если ход оставляет своего короля под шахом.
  make(m) {
    const from = m & 127, to = (m >> 8) & 127, promo = (m >> 16) & 7, flag = m >> 20;
    const b = this.b, side = this.side, p = b[from];
    let capSq = to;
    if (flag & EP) capSq = side ? to - 16 : to + 16;
    const cap = b[capSq];
    this.undo.push(m, cap, this.castle, this.ep, this.half, this.hl, this.hh);
    this.repL[this.rep] = this.hl; this.repH[this.rep] = this.hh; this.rep++;
    this.hl ^= ZC_L[this.castle]; this.hh ^= ZC_H[this.castle];
    if (this.ep >= 0) { this.hl ^= ZE_L[this.ep & 7]; this.hh ^= ZE_H[this.ep & 7]; }
    if (cap) this.remove(capSq);
    this.remove(from);
    this.put(to, promo ? promo | (p & BLACK) : p);
    if (flag & CASTLE) {
      if (to > from) { const r = b[to + 1]; this.remove(to + 1); this.put(to - 1, r); }
      else { const r = b[to - 2]; this.remove(to - 2); this.put(to + 1, r); }
    }
    this.castle &= CASTLE_MASK[from] & CASTLE_MASK[to];
    this.ep = flag & DOUBLE ? (from + to) >> 1 : -1;
    this.hl ^= ZC_L[this.castle]; this.hh ^= ZC_H[this.castle];
    if (this.ep >= 0) { this.hl ^= ZE_L[this.ep & 7]; this.hh ^= ZE_H[this.ep & 7]; }
    this.half = cap || (p & 7) === PAWN ? 0 : this.half + 1;
    this.side ^= 1;
    this.hl ^= Z_SIDE_L; this.hh ^= Z_SIDE_H;
    if (this.attacked(this.kings[side], side ^ 1)) { this.unmake(); return false; }
    return true;
  }

  unmake() {
    const u = this.undo, hh = u.pop(), hl = u.pop(), half = u.pop(), ep = u.pop(), castle = u.pop(), cap = u.pop(), m = u.pop();
    const from = m & 127, to = (m >> 8) & 127, promo = (m >> 16) & 7, flag = m >> 20;
    this.side ^= 1;
    const side = this.side, b = this.b;
    const p = promo ? PAWN | (side ? BLACK : 0) : b[to];
    if (flag & CASTLE) {
      if (to > from) { const r = b[to - 1]; this.remove(to - 1); this.put(to + 1, r); }
      else { const r = b[to + 1]; this.remove(to + 1); this.put(to - 2, r); }
    }
    this.remove(to);
    this.put(from, p);
    if (cap) this.put(flag & EP ? (side ? to - 16 : to + 16) : to, cap);
    this.castle = castle; this.ep = ep; this.half = half; this.hl = hl; this.hh = hh;
    this.rep--;
  }

  makeNull() {
    this.undo.push(0, 0, this.castle, this.ep, this.half, this.hl, this.hh);
    this.repL[this.rep] = this.hl; this.repH[this.rep] = this.hh; this.rep++;
    if (this.ep >= 0) { this.hl ^= ZE_L[this.ep & 7]; this.hh ^= ZE_H[this.ep & 7]; }
    this.ep = -1;
    this.half++;
    this.side ^= 1;
    this.hl ^= Z_SIDE_L; this.hh ^= Z_SIDE_H;
  }

  unmakeNull() {
    const u = this.undo;
    this.hh = u.pop(); this.hl = u.pop(); this.half = u.pop(); this.ep = u.pop(); this.castle = u.pop(); u.pop(); u.pop();
    this.side ^= 1;
    this.rep--;
  }

  legal() {
    const list = new Int32Array(256), out = [];
    const n = this.gen(list, false);
    for (let k = 0; k < n; k++) if (this.make(list[k])) { this.unmake(); out.push(list[k]); }
    return out;
  }

  // ---------- Оценка (с точки зрения стороны, которая ходит) ----------
  evaluate() {
    const b = this.b;
    let mg = this.mg, eg = this.eg;
    const pf = [new Int8Array(10), new Int8Array(10)]; // пешки по вертикалям (со сдвигом на 1)
    let wb = 0, bb = 0, wMat = 0, bMat = 0, wPawns = 0, bPawns = 0, minors = 0, majors = 0;
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const p = b[(r << 4) | f];
      if (!p) continue;
      const t = p & 7, black = p & BLACK;
      if (t === PAWN) { pf[black ? 1 : 0][f + 1]++; if (black) bPawns++; else wPawns++; }
      else if (t !== KING) {
        if (black) bMat += SEE_VAL[t]; else wMat += SEE_VAL[t];
        if (t === BISHOP) { if (black) bb++; else wb++; }
        if (t === KNIGHT || t === BISHOP) minors++; else majors++;
      }
    }
    // ничья по недостатку материала
    if (!wPawns && !bPawns && !majors && minors <= 1) return 0;
    if (wb >= 2) { mg += 30; eg += 50; }
    if (bb >= 2) { mg -= 30; eg -= 50; }
    // пешечная структура и ладьи на открытых линиях
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const s = (r << 4) | f, p = b[s];
      if (!p) continue;
      const t = p & 7, c = p & BLACK ? 1 : 0, sg = c ? -1 : 1;
      if (t === PAWN) {
        const own = pf[c], opp = pf[c ^ 1];
        if (!own[f] && !own[f + 2]) { mg -= 10 * sg; eg -= 14 * sg; }
        if (own[f + 1] > 1) { mg -= 6 * sg; eg -= 12 * sg; }
        // проходная: впереди на своей и соседних вертикалях нет пешек соперника
        let passed = true;
        const dir = c ? 1 : -1;
        for (let rr = r + dir; rr >= 0 && rr < 8 && passed; rr += dir) {
          for (let df = -1; df <= 1; df++) {
            const ff = f + df;
            if (ff < 0 || ff > 7) continue;
            if (b[(rr << 4) | ff] === (PAWN | (c ? 0 : BLACK))) { passed = false; break; }
          }
        }
        if (passed) {
          const rel = c ? r : 7 - r;
          mg += PASSED_MG[rel] * sg; eg += PASSED_EG[rel] * sg;
          // путь свободен — ещё ценнее
          if (!b[s + (c ? 16 : -16)]) eg += (PASSED_EG[rel] >> 2) * sg;
        }
        void opp;
      } else if (t === ROOK) {
        if (!pf[c][f + 1]) { const open = !pf[c ^ 1][f + 1]; mg += (open ? 22 : 10) * sg; eg += (open ? 8 : 4) * sg; }
      }
    }
    const ph = Math.min(this.phase, 24);
    let score = ((mg * ph + eg * (24 - ph)) / 24) | 0;
    // добивание одинокого короля: прижимаем его к краю и подводим своего
    const diff = wMat - bMat;
    if (ph <= 8 && Math.abs(diff) >= 300 && (diff > 0 ? !bPawns : !wPawns)) {
      const win = diff > 0 ? 0 : 1, lk = this.kings[win ^ 1], wk = this.kings[win];
      const lr = lk >> 4, lf = lk & 7;
      const edge = Math.max(3 - lr, lr - 4) + Math.max(3 - lf, lf - 4);
      const dist = Math.abs(lr - (wk >> 4)) + Math.abs(lf - (wk & 7));
      const bonus = edge * 20 + (14 - dist) * 6;
      score += win ? -bonus : bonus;
    }
    // без пешек с перевесом меньше ладьи выиграть трудно
    if (diff > 0 && !wPawns && diff < 400) score >>= 2;
    if (diff < 0 && !bPawns && -diff < 400) score >>= 2;
    score += this.side ? -10 : 10; // право хода
    return this.side ? -score : score;
  }

  // ---------- Поиск ----------
  isRepetition() {
    const end = Math.max(0, this.rep - this.half);
    for (let k = this.rep - 2; k >= end; k -= 2) if (this.repL[k] === this.hl && this.repH[k] === this.hh) return true;
    return false;
  }

  timeUp() {
    if (this.stopped) return true;
    if ((this.nodes & 1023) === 0 && (Date.now() > this.deadline || this.nodes > this.maxNodes)) this.stopped = true;
    return this.stopped;
  }

  orderMoves(list, scores, n, ttMove, ply) {
    const b = this.b;
    for (let k = 0; k < n; k++) {
      const m = list[k];
      if (m === ttMove) { scores[k] = 1 << 30; continue; }
      const to = (m >> 8) & 127, from = m & 127, victim = b[to] & 7, promo = (m >> 16) & 7;
      if (victim || (m >> 20) & EP) scores[k] = 1e8 + SEE_VAL[victim || PAWN] * 16 - SEE_VAL[b[from] & 7] / 16;
      else if (promo) scores[k] = promo === QUEEN ? 9e7 : -1e6;
      else if (m === this.killers[ply * 2]) scores[k] = 8e7;
      else if (m === this.killers[ply * 2 + 1]) scores[k] = 7e7;
      else scores[k] = this.hist[b[from] * 128 + to];
    }
  }

  pick(list, scores, n, k) {
    let best = k;
    for (let j = k + 1; j < n; j++) if (scores[j] > scores[best]) best = j;
    if (best !== k) {
      const m = list[k]; list[k] = list[best]; list[best] = m;
      const s = scores[k]; scores[k] = scores[best]; scores[best] = s;
    }
    return list[k];
  }

  quiesce(alpha, beta, ply) {
    this.nodes++;
    if (this.timeUp()) return 0;
    const stand = this.evaluate();
    if (ply >= MAXPLY) return stand;
    if (stand >= beta) return stand;
    if (stand > alpha) alpha = stand;
    const list = this.moves[ply], scores = this.scores[ply];
    const n = this.gen(list, true);
    this.orderMoves(list, scores, n, 0, ply);
    for (let k = 0; k < n; k++) {
      const m = this.pick(list, scores, n, k);
      const victim = this.b[(m >> 8) & 127] & 7;
      // дельта-отсечение: даже взятие не дотянет до alpha
      if (!((m >> 16) & 7) && stand + SEE_VAL[victim || PAWN] + 200 < alpha) continue;
      if (!this.make(m)) continue;
      const v = -this.quiesce(-beta, -alpha, ply + 1);
      this.unmake();
      if (this.stopped) return 0;
      if (v > alpha) { alpha = v; if (v >= beta) return v; }
    }
    return alpha;
  }

  hasPieces(side) {
    const col = side ? BLACK : 0;
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) { s += 7; continue; }
      const p = this.b[s];
      if (p && (p & BLACK) === col && (p & 7) !== PAWN && (p & 7) !== KING) return true;
    }
    return false;
  }

  search(depth, alpha, beta, ply, canNull) {
    if (ply && (this.half >= 100 || this.isRepetition())) return 0;
    const check = this.inCheck();
    if (check) depth++;
    if (depth <= 0) return this.quiesce(alpha, beta, ply);
    this.nodes++;
    if (this.timeUp()) return 0;
    if (ply >= MAXPLY) return this.evaluate();
    // расстояние до мата
    if (ply) {
      alpha = Math.max(alpha, -MATE + ply);
      beta = Math.min(beta, MATE - ply - 1);
      if (alpha >= beta) return alpha;
    }
    const pv = beta - alpha > 1;
    const idx = this.hl & TT_MASK;
    let ttMove = 0;
    if (this.ttKey[idx] === this.hh) {
      ttMove = this.ttMove[idx];
      if (ply && !pv && this.ttDepth[idx] >= depth) {
        let s = this.ttScore[idx];
        if (s > MATE - 500) s -= ply; else if (s < -MATE + 500) s += ply;
        const fl = this.ttFlag[idx];
        if (fl === EXACT || (fl === LOWER && s >= beta) || (fl === UPPER && s <= alpha)) return s;
      }
    }
    if (!pv && !check) {
      const ev = this.evaluate();
      // обратное отсечение по запасу: позиция и так намного лучше beta
      if (depth <= 3 && ev - 110 * depth >= beta && Math.abs(beta) < MATE - 500) return ev;
      // нулевой ход: даже пропустив ход, остаёмся выше beta
      if (canNull && depth >= 3 && ev >= beta && this.hasPieces(this.side)) {
        this.makeNull();
        const R = depth >= 7 ? 3 : 2;
        const v = -this.search(depth - 1 - R, -beta, -beta + 1, ply + 1, false);
        this.unmakeNull();
        if (this.stopped) return 0;
        if (v >= beta && v < MATE - 500) return beta;
      }
    }
    const list = this.moves[ply], scores = this.scores[ply];
    const n = this.gen(list, false);
    this.orderMoves(list, scores, n, ttMove, ply);
    let best = -INF, bestMove = 0, legal = 0;
    const a0 = alpha;
    for (let k = 0; k < n; k++) {
      const m = this.pick(list, scores, n, k);
      const quiet = !this.b[(m >> 8) & 127] && !((m >> 16) & 7) && !((m >> 20) & EP);
      if (!this.make(m)) continue;
      legal++;
      let v;
      if (legal === 1) v = -this.search(depth - 1, -beta, -alpha, ply + 1, true);
      else {
        let red = 0;
        if (depth >= 3 && legal > 3 && quiet && !check && !this.inCheck()) red = legal > 10 ? 2 : 1;
        v = -this.search(depth - 1 - red, -alpha - 1, -alpha, ply + 1, true);
        if (v > alpha && red) v = -this.search(depth - 1, -alpha - 1, -alpha, ply + 1, true);
        if (v > alpha && v < beta) v = -this.search(depth - 1, -beta, -alpha, ply + 1, true);
      }
      this.unmake();
      if (this.stopped) return 0;
      if (v > best) {
        best = v; bestMove = m;
        if (v > alpha) {
          alpha = v;
          if (v >= beta) {
            if (quiet) {
              if (this.killers[ply * 2] !== m) { this.killers[ply * 2 + 1] = this.killers[ply * 2]; this.killers[ply * 2] = m; }
              this.hist[this.b[m & 127] * 128 + ((m >> 8) & 127)] += depth * depth;
            }
            break;
          }
        }
      }
    }
    if (!legal) return check ? -MATE + ply : 0;
    let s = best;
    if (s > MATE - 500) s += ply; else if (s < -MATE + 500) s -= ply;
    this.ttKey[idx] = this.hh; this.ttMove[idx] = bestMove; this.ttScore[idx] = s; this.ttDepth[idx] = depth;
    this.ttFlag[idx] = best >= beta ? LOWER : best > a0 ? EXACT : UPPER;
    return best;
  }

  // Корень: оценка каждого хода отдельно (для мягких уровней и разбора).
  rootSearch(depth, alpha, beta, rootMoves) {
    let best = -INF, bestMove = rootMoves[0].m;
    for (let k = 0; k < rootMoves.length; k++) {
      const r = rootMoves[k];
      this.make(r.m);
      let v;
      if (k === 0) v = -this.search(depth - 1, -beta, -alpha, 1, true);
      else {
        v = -this.search(depth - 1, -alpha - 1, -alpha, 1, true);
        if (v > alpha && v < beta) v = -this.search(depth - 1, -beta, -alpha, 1, true);
      }
      this.unmake();
      if (this.stopped) break;
      r.score = v;
      if (v > best) { best = v; bestMove = r.m; if (v > alpha) alpha = v; }
    }
    return { best, bestMove };
  }

  pvFrom(first, max = 8) {
    const pv = [first];
    let made = 0;
    if (this.make(first)) made++; else return pv;
    const seen = new Set();
    while (pv.length < max) {
      const idx = this.hl & TT_MASK;
      if (this.ttKey[idx] !== this.hh || seen.has(this.hl)) break;
      seen.add(this.hl);
      const m = this.ttMove[idx];
      if (!m || !this.legal().includes(m)) break;
      this.make(m); made++;
      pv.push(m);
    }
    while (made--) this.unmake();
    return pv;
  }

  // Основной вход: { time (мс), depth, nodes } → { move, score, mate, pv, depth, nodes }
  // score — в сотых пешки с точки зрения стороны, которая ходит; mate — ходов до мата (минус — нам мат).
  think({ time = 1000, depth = 64, nodes = Infinity, multi = false } = {}) {
    this.nodes = 0; this.stopped = false;
    this.deadline = Date.now() + time;
    this.maxNodes = nodes;
    this.killers.fill(0);
    for (let k = 0; k < this.hist.length; k++) this.hist[k] >>= 2;
    const moves = this.legal();
    if (!moves.length) return { move: null, score: this.inCheck() ? -MATE : 0, mate: this.inCheck() ? 0 : null, pv: [], depth: 0, nodes: 0, scores: [] };
    let rootMoves = moves.map((m) => ({ m, score: -INF }));
    const idx = this.hl & TT_MASK;
    if (this.ttKey[idx] === this.hh) {
      const t = rootMoves.findIndex((r) => r.m === this.ttMove[idx]);
      if (t > 0) rootMoves.unshift(...rootMoves.splice(t, 1));
    }
    let result = { move: rootMoves[0].m, score: 0, depth: 0 };
    let scores = null;
    for (let d = 1; d <= depth; d++) {
      // при multi каждый ход корня считается с полным окном — честные оценки всех ходов
      const r = multi ? this.rootMulti(d, rootMoves) : this.rootSearch(d, -INF, INF, rootMoves);
      if (this.stopped && d > 1) break;
      result = { move: r.bestMove, score: r.best, depth: d };
      rootMoves.sort((a, b) => b.score - a.score);
      scores = rootMoves.map((x) => ({ uci: moveUci(x.m), score: x.score }));
      if (this.stopped) break;
      if (Math.abs(r.best) > MATE - 200 && d >= (MATE - Math.abs(r.best)) + 2) break;
      if (moves.length === 1 && d >= 4) break;
    }
    const s = result.score;
    const mate = s > MATE - 500 ? Math.ceil((MATE - s) / 2) : s < -MATE + 500 ? -Math.ceil((MATE + s) / 2) : null;
    return { move: moveUci(result.move), score: s, mate, pv: this.pvFrom(result.move).map(moveUci), depth: result.depth, nodes: this.nodes, scores };
  }

  rootMulti(depth, rootMoves) {
    let best = -INF, bestMove = rootMoves[0].m;
    for (const r of rootMoves) {
      this.make(r.m);
      const v = -this.search(depth - 1, -INF, INF, 1, true);
      this.unmake();
      if (this.stopped) break;
      r.score = v;
      if (v > best) { best = v; bestMove = r.m; }
    }
    return { best, bestMove };
  }
}

// ---------- Уровни компьютера ----------
// Слабые уровни честно считают все ходы и выбирают с «ошибкой» (softmax по оценке);
// сильные — думают по времени и играют лучший найденный ход.
export const LEVELS = [
  { name: 'Новичок', text: 'Ходит почти наугад, отдаёт фигуры', depth: 1, temp: 260, time: 300 },
  { name: 'Лёгкий', text: 'Видит взятия, но часто ошибается', depth: 1, temp: 90, time: 300 },
  { name: 'Средний', text: 'Замечает простые угрозы и зевки', depth: 2, temp: 35, time: 400 },
  { name: 'Сильный', text: 'Считает варианты и редко ошибается', depth: 4, temp: 12, time: 600 },
  { name: 'Мастер', text: 'Полная сила движка: думает пару секунд', depth: 64, temp: 0, time: 2000 },
];

let shared = null;
const engine = () => (shared ||= new Engine());

export function analyse(st, opts = {}, history = []) {
  const e = engine();
  e.load(st, history);
  return e.think(opts);
}

// Ход компьютера на уровне level. rand — источник случайности (для тестов).
export function levelMove(st, level, history = [], rand = Math.random) {
  const L = LEVELS[level] ?? LEVELS[2];
  const e = engine();
  e.load(st, history);
  if (!L.temp) return e.think({ time: L.time, depth: L.depth }).move;
  const r = e.think({ time: L.time, depth: L.depth, multi: true });
  if (!r.scores?.length) return r.move;
  const top = r.scores[0].score;
  // мат в один ход видят все уровни, кроме новичка
  if (top > MATE - 10 && level > 0) return r.scores[0].uci;
  const w = r.scores.map((x) => Math.exp((Math.max(x.score, top - 2000) - top) / L.temp));
  let x = rand() * w.reduce((a, b) => a + b, 0);
  for (let k = 0; k < w.length; k++) if ((x -= w[k]) <= 0) return r.scores[k].uci;
  return r.scores[0].uci;
}
