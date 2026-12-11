// Мини-движок шахмат: разбор FEN, генерация легальных ходов, шах/мат, простой ИИ.
// Доска — массив из 64 клеток, индекс 0 = a8, 63 = h1. Белые фигуры — заглавные буквы.
const FILES = 'abcdefgh';

export const sq = (n) => (8 - Number(n[1])) * 8 + FILES.indexOf(n[0]);
export const sqName = (i) => FILES[i & 7] + (8 - (i >> 3));
export const colorOf = (p) => (p ? (p === p.toUpperCase() ? 'w' : 'b') : null);
const inside = (r, f) => r >= 0 && r < 8 && f >= 0 && f < 8;

const KN = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const ALL = [...DIAG, ...ORTH];

export function parseFEN(fen) {
  const [pos, turn = 'w', castling = '-', ep = '-'] = fen.trim().split(/\s+/);
  const b = [];
  for (const ch of pos.replace(/\//g, '')) {
    if (/\d/.test(ch)) for (let k = 0; k < +ch; k++) b.push(null);
    else b.push(ch);
  }
  return { b, turn, castling, ep: ep === '-' ? -1 : sq(ep) };
}

export function toFEN(st) {
  let s = '';
  for (let r = 0; r < 8; r++) {
    let e = 0;
    for (let f = 0; f < 8; f++) {
      const p = st.b[r * 8 + f];
      if (!p) e++;
      else { if (e) s += e; e = 0; s += p; }
    }
    if (e) s += e;
    if (r < 7) s += '/';
  }
  return `${s} ${st.turn} ${st.castling || '-'} ${st.ep < 0 ? '-' : sqName(st.ep)}`;
}

export function attacked(b, i, by) {
  const r = i >> 3, f = i & 7;
  const P = by === 'w' ? 'P' : 'p', N = by === 'w' ? 'N' : 'n', K = by === 'w' ? 'K' : 'k';
  const B = by === 'w' ? 'B' : 'b', R = by === 'w' ? 'R' : 'r', Q = by === 'w' ? 'Q' : 'q';
  const pr = r + (by === 'w' ? 1 : -1);
  for (const df of [-1, 1]) if (inside(pr, f + df) && b[pr * 8 + f + df] === P) return true;
  for (const [dr, df] of KN) if (inside(r + dr, f + df) && b[(r + dr) * 8 + f + df] === N) return true;
  for (const [dr, df] of ALL) if (inside(r + dr, f + df) && b[(r + dr) * 8 + f + df] === K) return true;
  for (const [dirs, a, c] of [[DIAG, B, Q], [ORTH, R, Q]]) {
    for (const [dr, df] of dirs) {
      let rr = r + dr, ff = f + df;
      while (inside(rr, ff)) {
        const p = b[rr * 8 + ff];
        if (p) { if (p === a || p === c) return true; break; }
        rr += dr; ff += df;
      }
    }
  }
  return false;
}

const kingSq = (b, c) => b.indexOf(c === 'w' ? 'K' : 'k');

export function inCheck(st, c = st.turn) {
  const k = kingSq(st.b, c);
  return k >= 0 && attacked(st.b, k, c === 'w' ? 'b' : 'w');
}

function pseudoMoves(st) {
  const { b, turn } = st, moves = [], enemy = turn === 'w' ? 'b' : 'w';
  const add = (from, to, extra = {}) => moves.push({ from, to, piece: b[from], captured: b[to], ...extra });
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (!p || colorOf(p) !== turn) continue;
    const r = i >> 3, f = i & 7, t = p.toUpperCase();
    if (t === 'P') {
      const dr = turn === 'w' ? -1 : 1, start = turn === 'w' ? 6 : 1, last = turn === 'w' ? 0 : 7;
      const push = (to, extra) => {
        if ((to >> 3) === last) for (const pr of 'QRBN') add(i, to, { ...extra, promo: turn === 'w' ? pr : pr.toLowerCase() });
        else add(i, to, extra);
      };
      if (inside(r + dr, f) && !b[(r + dr) * 8 + f]) {
        push((r + dr) * 8 + f);
        if (r === start && !b[(r + 2 * dr) * 8 + f]) add(i, (r + 2 * dr) * 8 + f, { double: true });
      }
      for (const df of [-1, 1]) {
        if (!inside(r + dr, f + df)) continue;
        const to = (r + dr) * 8 + f + df;
        if (b[to] && colorOf(b[to]) === enemy) push(to);
        else if (to === st.ep) add(i, to, { ep: true, captured: turn === 'w' ? 'p' : 'P' });
      }
    } else if (t === 'N' || t === 'K') {
      for (const [dr, df] of t === 'N' ? KN : ALL) {
        if (!inside(r + dr, f + df)) continue;
        const to = (r + dr) * 8 + f + df;
        if (!b[to] || colorOf(b[to]) === enemy) add(i, to);
      }
      if (t === 'K') {
        const home = turn === 'w' ? 60 : 4, cs = st.castling || '';
        const [kc, qc] = turn === 'w' ? ['K', 'Q'] : ['k', 'q'];
        const rook = turn === 'w' ? 'R' : 'r';
        if (i === home && !attacked(b, i, enemy)) {
          if (cs.includes(kc) && !b[i + 1] && !b[i + 2] && b[i + 3] === rook &&
              !attacked(b, i + 1, enemy) && !attacked(b, i + 2, enemy)) add(i, i + 2, { castle: 'K' });
          if (cs.includes(qc) && !b[i - 1] && !b[i - 2] && !b[i - 3] && b[i - 4] === rook &&
              !attacked(b, i - 1, enemy) && !attacked(b, i - 2, enemy)) add(i, i - 2, { castle: 'Q' });
        }
      }
    } else {
      const dirs = t === 'B' ? DIAG : t === 'R' ? ORTH : ALL;
      for (const [dr, df] of dirs) {
        let rr = r + dr, ff = f + df;
        while (inside(rr, ff)) {
          const to = rr * 8 + ff;
          if (b[to]) { if (colorOf(b[to]) === enemy) add(i, to); break; }
          add(i, to);
          rr += dr; ff += df;
        }
      }
    }
  }
  return moves;
}

export function makeMove(st, m) {
  const b = st.b.slice();
  b[m.to] = m.promo || b[m.from];
  b[m.from] = null;
  if (m.ep) b[m.to + (st.turn === 'w' ? 8 : -8)] = null;
  if (m.castle === 'K') { b[m.to - 1] = b[m.to + 1]; b[m.to + 1] = null; }
  if (m.castle === 'Q') { b[m.to + 1] = b[m.to - 2]; b[m.to - 2] = null; }
  let c = st.castling || '-';
  const strip = (chars) => { for (const ch of chars) c = c.replace(ch, ''); };
  if (m.piece === 'K') strip('KQ');
  if (m.piece === 'k') strip('kq');
  for (const s of [m.from, m.to]) {
    if (s === 63) strip('K'); if (s === 56) strip('Q');
    if (s === 7) strip('k'); if (s === 0) strip('q');
  }
  return {
    b,
    turn: st.turn === 'w' ? 'b' : 'w',
    castling: c || '-',
    ep: m.double ? (m.from + m.to) / 2 : -1,
  };
}

export function legalMoves(st) {
  return pseudoMoves(st).filter((m) => !inCheck(makeMove(st, m), st.turn));
}

export function status(st) {
  const moves = legalMoves(st);
  if (moves.length) return inCheck(st) ? 'check' : 'play';
  return inCheck(st) ? 'mate' : 'stalemate';
}

// ---------- Ничьи: троекратное повторение, правило 50 ходов, недостаток материала ----------
// Ключ позиции для повторения: фигуры, очередь хода, рокировки и взятие на проходе
// (поле e.p. учитывается, только если взятие действительно возможно).
export function positionKey(st) {
  const epLegal = st.ep >= 0 && legalMoves(st).some((m) => m.ep);
  return toFEN({ ...st, ep: epLegal ? st.ep : -1 });
}

const squareColor = (i) => ((i >> 3) + (i & 7)) & 1;

// Ни у одной стороны нет материала для мата: K–K, K+С–K, K+К–K, K+С(ы)–K+С(ы) на полях одного цвета.
export function insufficientMaterial(b) {
  const minors = [];
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (!p || p.toUpperCase() === 'K') continue;
    const t = p.toUpperCase();
    if (t !== 'B' && t !== 'N') return false;
    minors.push({ t, i });
  }
  if (minors.length <= 1) return true;
  return minors.every((m) => m.t === 'B') && new Set(minors.map((m) => squareColor(m.i))).size === 1;
}

// states[k] — позиция до хода moves[k]; states.at(-1) — текущая позиция.
// Возвращает 'repetition' | 'fifty' | 'material' | null. Мат и пат проверяются отдельно (status).
export function drawReason(states, moves) {
  const st = states.at(-1);
  if (insufficientMaterial(st.b)) return 'material';
  let quiet = 0;
  for (let k = moves.length - 1; k >= 0; k--) {
    const m = moves[k];
    if (m.captured || m.piece.toUpperCase() === 'P') break;
    quiet++;
  }
  if (quiet >= 100) return 'fifty';
  // Повторы возможны только среди позиций без взятий и ходов пешкой, с той же очередью хода.
  const key = positionKey(st);
  let seen = 1;
  for (let k = states.length - 3; k >= states.length - 1 - quiet; k -= 2) {
    if (positionKey(states[k]) === key && ++seen >= 3) return 'repetition';
  }
  return null;
}

export const uci = (m) => sqName(m.from) + sqName(m.to) + (m.promo ? m.promo.toLowerCase() : '');

// ---------- Простой ИИ: альфа-бета на небольшую глубину ----------
const VAL = { P: 100, N: 300, B: 315, R: 500, Q: 900, K: 0 };
function evaluate(st) {
  let s = 0;
  for (let i = 0; i < 64; i++) {
    const p = st.b[i];
    if (!p) continue;
    const t = p.toUpperCase(), r = i >> 3, f = i & 7;
    let v = VAL[t];
    const center = 3.5 - Math.max(Math.abs(3.5 - r), Math.abs(3.5 - f));
    if (t === 'N' || t === 'B') v += center * 8;
    if (t === 'P') v += (colorOf(p) === 'w' ? 6 - r : r - 1) * 6 + (f > 1 && f < 6 ? center * 4 : 0);
    if (t === 'Q') v += center * 2;
    s += colorOf(p) === 'w' ? v : -v;
  }
  return st.turn === 'w' ? s : -s;
}

function search(st, depth, alpha, beta) {
  const moves = legalMoves(st);
  if (!moves.length) return inCheck(st) ? -100000 - depth : 0;
  if (depth === 0) return evaluate(st);
  moves.sort((a, b) => (b.captured ? VAL[b.captured.toUpperCase()] : 0) - (a.captured ? VAL[a.captured.toUpperCase()] : 0));
  for (const m of moves) {
    const v = -search(makeMove(st, m), depth - 1, -beta, -alpha);
    if (v >= beta) return beta;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

export function bestMove(st, depth = 2, noise = 30) {
  const moves = legalMoves(st);
  let best = null, bestV = -Infinity;
  for (const m of moves) {
    const v = -search(makeMove(st, m), depth - 1, -Infinity, Infinity) + Math.random() * noise;
    if (v > bestV) { bestV = v; best = m; }
  }
  return best;
}

// ---------- Тренер: не зевнул ли ученик материал ----------
// Считаем только материал (пешка 1, лёгкая фигура 3, ладья 5, ферзь 9): ученику важны зевки,
// а не позиционные тонкости. Ответ соперника + наш ответ, затем все взятия до конца.
const MAT = { P: 100, N: 300, B: 300, R: 500, Q: 900, K: 0 };
const MATE = 100000;
const material = (b, c) => b.reduce((s, p) => (p ? s + (colorOf(p) === c ? MAT[p.toUpperCase()] : -MAT[p.toUpperCase()]) : s), 0);
const isTactical = (m) => m.captured || m.promo;

function quiesce(st, alpha, beta, ply) {
  const moves = legalMoves(st);
  if (!moves.length) return inCheck(st) ? -MATE + ply : 0;
  const stand = material(st.b, st.turn);
  if (stand >= beta) return stand;
  if (stand > alpha) alpha = stand;
  const caps = moves.filter(isTactical)
    .sort((a, b) => (b.captured ? MAT[b.captured.toUpperCase()] : 0) - (a.captured ? MAT[a.captured.toUpperCase()] : 0));
  for (const m of caps) {
    const v = -quiesce(makeMove(st, m), -beta, -alpha, ply + 1);
    if (v >= beta) return v;
    if (v > alpha) alpha = v;
  }
  return alpha;
}

function threatSearch(st, depth, alpha, beta, ply) {
  if (depth === 0) return { v: quiesce(st, alpha, beta, ply) };
  const moves = legalMoves(st);
  if (!moves.length) return { v: inCheck(st) ? -MATE + ply : 0 };
  moves.sort((a, b) => (b.captured ? MAT[b.captured.toUpperCase()] : 0) - (a.captured ? MAT[a.captured.toUpperCase()] : 0));
  let best = null;
  for (const m of moves) {
    const v = -threatSearch(makeMove(st, m), depth - 1, -beta, -alpha, ply + 1).v;
    if (v > alpha || !best) { alpha = Math.max(alpha, v); best = m; }
    if (alpha >= beta) break;
  }
  return { v: alpha, move: best };
}

// Сколько материала (в сотых пешки) теряет сторона, сделавшая ход m из позиции st.
// Возвращает { loss, mate, reply }: mate — после хода соперник ставит мат в 1 ход,
// reply — лучший ответ соперника (обычно взятие зевнутой фигуры).
export function moveLoss(st, m) {
  const after = makeMove(st, m);
  const s = status(after);
  if (s === 'mate' || s === 'stalemate') return { loss: 0, mate: false, reply: null };
  const base = material(st.b, st.turn);
  const r = threatSearch(after, 2, -Infinity, Infinity, 0);
  return { loss: base + r.v, mate: r.v >= MATE - 1, reply: r.move };
}

// Зевок, о котором стоит предупредить: ход теряет хотя бы minLoss (или пропускает мат в 1),
// а есть другой ход, который теряет заметно меньше.
export function blunder(st, m, minLoss = 200) {
  const r = moveLoss(st, m);
  if (r.loss < minLoss && !r.mate) return null;
  for (const o of legalMoves(st)) {
    if (o.from === m.from && o.to === m.to && o.promo === m.promo) continue;
    const q = moveLoss(st, o);
    if (r.mate ? !q.mate : !q.mate && q.loss <= r.loss - minLoss) return r;
  }
  return null;
}
