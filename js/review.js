// Разбор партии: запись ходов (SAN), оценка каждого хода по анализу движка, объяснения
// простым языком, точность игры и PGN (экспорт и импорт). Без DOM — проверяется в node.
import * as C from './chess.js';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const RU = { K: 'Кр', Q: 'Ф', R: 'Л', B: 'С', N: 'К' };
const EN = { K: 'K', Q: 'Q', R: 'R', B: 'B', N: 'N' };

// Запись хода: русская (Кf3) или международная (Nf3) — для PGN.
export function san(st, m, en = false) {
  const after = C.makeMove(st, m);
  const s = C.status(after);
  const suffix = s === 'mate' ? '#' : s === 'check' ? '+' : '';
  if (m.castle) return (m.castle === 'K' ? 'O-O' : 'O-O-O') + suffix;
  const t = m.piece.toUpperCase();
  const to = C.sqName(m.to);
  const L = en ? EN : RU;
  if (t === 'P') {
    return (m.captured ? C.sqName(m.from)[0] + 'x' : '') + to + (m.promo ? '=' + (en ? m.promo.toUpperCase() : L[m.promo.toUpperCase()]) : '') + suffix;
  }
  const others = C.legalMoves(st).filter((o) => o.piece === m.piece && o.to === m.to && o.from !== m.from);
  let dis = '';
  if (others.length) {
    const ff = C.sqName(m.from);
    const sameFile = others.some((o) => C.sqName(o.from)[0] === ff[0]);
    const sameRank = others.some((o) => C.sqName(o.from)[1] === ff[1]);
    dis = sameFile ? (sameRank ? ff : ff[1]) : ff[0];
  }
  return L[t] + dis + (m.captured ? 'x' : '') + to + suffix;
}

export const fromUci = (st, u) => (u ? C.legalMoves(st).find((m) => C.uci(m) === u) || null : null);

// Цепочка ходов из UCI: «1. Кf3 Кc6 2. …» с номерами относительно позиции st.
export function sanLine(st, ucis, max = 8) {
  const out = [];
  let s = st;
  for (const u of ucis.slice(0, max)) {
    const m = fromUci(s, u);
    if (!m) break;
    out.push(san(s, m));
    s = C.makeMove(s, m);
  }
  return out.join(' ');
}

// ---------- Оценка позиций ----------
// Запись анализа позиции: { s — оценка в сотых пешки за сторону, которая ходит; m — мат (ходов, минус — мат нам,
// 0 — уже мат); b — лучший ход (UCI); pv — лучший вариант }.
export const povCp = (a) => (a.m == null ? a.s : a.m > 0 ? 10000 - a.m : -10000 - a.m);
export function winPct(cp) {
  if (cp >= 9000) return 100;
  if (cp <= -9000) return 0;
  const c = Math.max(-1000, Math.min(1000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * c)) - 1);
}
// Оценка для людей: «+1.2» (за белых) или «М3»
export function evalText(a, turn) {
  const sign = turn === 'w' ? 1 : -1;
  if (a.m != null) return a.m === 0 ? (turn === 'w' ? '0-1' : '1-0') : `${a.m * sign > 0 ? '+' : '−'}М${Math.abs(a.m)}`;
  const v = (a.s * sign) / 100;
  return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1);
}
// Оценка за белых в сотых пешки (для графика), с потолком
export function whiteCp(a, turn) {
  const cp = povCp(a) * (turn === 'w' ? 1 : -1);
  return Math.max(-1000, Math.min(1000, cp));
}

export const CLASSES = {
  best: { name: 'Лучший ход', sym: '' },
  excellent: { name: 'Отличный ход', sym: '' },
  good: { name: 'Хороший ход', sym: '' },
  forced: { name: 'Единственный ход', sym: '' },
  inacc: { name: 'Неточность', sym: '?!' },
  mistake: { name: 'Ошибка', sym: '?' },
  blunder: { name: 'Зевок', sym: '??' },
};
export const BAD = new Set(['inacc', 'mistake', 'blunder']);

const MAT = { p: 100, n: 300, b: 300, r: 500, q: 900, k: 0 };
const ACC = { p: 'пешку', n: 'коня', b: 'слона', r: 'ладью', q: 'ферзя' };
const GEN = { p: 'пешки', n: 'коня', b: 'слона', r: 'ладьи', q: 'ферзя' };

// Разыгрываем вариант и считаем, сколько материала потеряла/приобрела сторона color.
// Конец варианта может оборваться посреди размена, поэтому итог берём в последней «спокойной» точке
// (следующий ход — не взятие), а взаимные размены одинаковых фигур не считаем.
export function playLine(st, all, color, max) {
  const ucis = all.slice(0, max), cut = all.length > max;
  let s = st;
  const sans = [], steps = [];
  for (const u of ucis) {
    const m = fromUci(s, u);
    if (!m) break;
    sans.push(san(s, m));
    steps.push(m);
    s = C.makeMove(s, m);
  }
  let end = steps.length;
  if (cut) while (end > 1 && steps[end - 1].captured) end--; // вариант оборван посреди размена — хвост не учитываем
  let net = 0;
  const lostT = [], wonT = [];
  for (let k = 0; k < end; k++) {
    const m = steps[k];
    if (m.captured) {
      const t = m.captured.toLowerCase();
      if (C.colorOf(m.captured) === color) { net -= MAT[t]; lostT.push(t); } else { net += MAT[t]; wonT.push(t); }
    }
    if (m.promo) net += (C.colorOf(m.piece) === color ? 1 : -1) * (MAT[m.promo.toLowerCase()] - 100);
  }
  // взаимно уничтожаем одинаковые фигуры: «отдал ладью, взял ладью» — не потеря
  const lost = lostT.slice(), won = wonT.slice();
  for (let k = lost.length - 1; k >= 0; k--) { const j = won.indexOf(lost[k]); if (j >= 0) { won.splice(j, 1); lost.splice(k, 1); } }
  // конь за слона — тоже размен
  for (let k = lost.length - 1; k >= 0; k--) { const j = won.findIndex((t) => 'nb'.includes(t) && 'nb'.includes(lost[k])); if (j >= 0) { won.splice(j, 1); lost.splice(k, 1); } }
  const top = (arr) => arr.reduce((a, t) => (!a || MAT[t] > MAT[a] ? t : a), null);
  const lostTop = top(lost), wonTop = top(won);
  const at = (t, own) => steps.findIndex((m, k) => k < end && m.captured && m.captured.toLowerCase() === t && (C.colorOf(m.captured) === color) === own);
  return { net, lost: lostTop, won: wonTop, lostAt: lostTop ? at(lostTop, true) : -1, wonAt: wonTop ? at(wonTop, false) : -1, sans, end };
}

const plural = (n, one, few, many) => {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
};
const movesWord = (n) => `${n} ${plural(n, 'ход', 'хода', 'ходов')}`;

// Положение словами, с точки зрения стороны (cp — за неё)
export function standing(cp) {
  if (cp >= 9000) return 'форсированный мат';
  if (cp <= -9000) return 'неизбежный мат';
  if (cp >= 500) return 'выигранная позиция';
  if (cp >= 200) return 'большой перевес';
  if (cp >= 70) return 'небольшой перевес';
  if (cp > -70) return 'равная позиция';
  if (cp > -200) return 'позиция чуть хуже';
  if (cp > -500) return 'тяжёлая позиция';
  return 'проигранная позиция';
}

// Оценка хода k: states[k] → states[k+1] ходом moves[k]; A — анализ позиций (A[k], A[k+1]).
export function judge(states, moves, A, k) {
  const st = states[k], m = moves[k], a0 = A[k], a1 = A[k + 1];
  if (!a0 || !a1) return null;
  const color = st.turn;
  const before = povCp(a0), after = -povCp(a1);
  const loss = Math.max(0, winPct(before) - winPct(after));
  const u = C.uci(m);
  let cls;
  if (C.legalMoves(st).length === 1) cls = 'forced';
  else if (u === a0.b) cls = 'best';
  else if (loss < 2) cls = 'excellent';
  else if (loss < 5) cls = 'good';
  else if (loss < 10) cls = 'inacc';
  else if (loss < 18) cls = 'mistake';
  else cls = 'blunder';
  // упущенный форсированный мат — минимум неточность, даже если позиция всё равно выиграна
  if (a0.m > 0 && !(after >= 9000) && !BAD.has(cls) && cls !== 'forced') cls = 'inacc';
  // ход, после которого соперник ставит форсированный мат (а до него мата не было), — всегда серьёзная ошибка
  if (a1.m > 0 && !(a0.m < 0) && cls !== 'forced') cls = before > -500 ? 'blunder' : cls === 'blunder' ? cls : 'mistake';
  const acc = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
  return { cls, loss, acc, before, after, color, text: explain(st, m, a0, a1, cls, before, after, color) };
}

function explain(st, m, a0, a1, cls, before, after, color) {
  const after1 = C.makeMove(st, m);
  const s = C.status(after1);
  const bestSan = a0.b ? sanLine(st, [a0.b], 1) : '';
  if (s === 'mate') return 'Мат! Партия окончена.';
  if (cls === 'forced') return 'Единственный возможный ход.';
  if (!BAD.has(cls)) {
    const parts = [];
    if (m.captured) parts.push(`Забирает ${ACC[m.captured.toLowerCase()]}.`);
    if (a0.m > 0 && cls === 'best') parts.push(a0.m === 1 ? 'Ставит мат.' : `Ведёт к мату в ${movesWord(a0.m)}.`);
    if (cls === 'best') return ['Лучший ход.', ...parts].join(' ');
    return [`${CLASSES[cls].name}.`, ...parts, cls === 'good' && bestSan ? `Чуть точнее было ${bestSan}.` : ''].filter(Boolean).join(' ');
  }
  const out = [];
  let showBest = true;
  const oppMate = a1.m > 0; // у соперника (он ходит после нас) есть мат
  if (oppMate && !(a0.m < 0)) {
    const n = a1.m;
    out.push(n === 1 ? `Теперь соперник ставит мат в один ход: ${sanLine(after1, a1.pv, 1)}.`
      : `Теперь у соперника мат в ${movesWord(n)}: ${sanLine(after1, a1.pv, 2 * n - 1)}.`);
  } else if (a0.m > 0 && !(after >= 9000)) {
    const n = a0.m;
    out.push(n === 1 ? `Здесь был мат в один ход: ${sanLine(st, a0.pv, 1)}.` : `Здесь был мат в ${movesWord(n)}: ${sanLine(st, a0.pv, 2 * n - 1)}.`);
    showBest = false;
  } else {
    const played = playLine(st, [C.uci(m), ...(a1.pv || [])], color, 9);
    const best = playLine(st, a0.pv || [], color, 9);
    if (played.net <= -200 && played.lost) {
      const reply = played.sans[1];
      const caught = played.lostAt === 1;
      out.push(caught && reply ? `Соперник отвечает ${reply} и забирает ${ACC[played.lost]}.`
        : `Соперник выигрывает ${ACC[played.lost]}: ${played.sans.slice(1, Math.max(2, played.lostAt + 1)).join(' ')}.`);
    } else if (best.net - played.net >= 200 && best.won) {
      out.push(`Можно было выиграть ${ACC[best.won]}: ${best.sans.slice(0, Math.max(1, best.wonAt + 1)).join(' ')}.`);
      showBest = false;
    } else {
      const was = standing(before), now = standing(after);
      out.push(was === now ? 'Позиция заметно ухудшилась.' : `Было: ${was}. Стало: ${now}.`);
    }
  }
  if (showBest && bestSan) out.push(`Сильнее было ${bestSan}.`);
  return out.join(' ');
}

// Сводка по стороне: точность и число ошибок разных видов
export function summary(judged, color) {
  const mine = judged.filter((j) => j && j.color === color);
  const count = (c) => mine.filter((j) => j.cls === c).length;
  const acc = mine.length ? Math.round(mine.reduce((s, j) => s + j.acc, 0) / mine.length) : null;
  return { acc, blunder: count('blunder'), mistake: count('mistake'), inacc: count('inacc'), best: count('best'), n: mine.length };
}

// ---------- PGN ----------
const pad = (n) => String(n).padStart(2, '0');
export const pgnDate = (t) => { const d = new Date(t); return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`; };

// game: { states, moves, headers, judged? (для ?!, ?, ??), A? (оценки) }
export function toPGN({ states, moves, headers = {}, judged = [], A = [] }) {
  const start = C.toFEN(states[0]);
  const h = { Event: 'Партия', Site: 'Шахматы: учебник', Date: '????.??.??', White: '?', Black: '?', Result: '*', ...headers };
  if (!start.startsWith(START_FEN.split(' ').slice(0, 4).join(' '))) { h.SetUp = '1'; h.FEN = `${start} 0 1`; }
  const head = Object.entries(h).map(([k, v]) => `[${k} "${String(v).replace(/["\\]/g, '')}"]`).join('\n');
  const toks = [];
  const blackFirst = states[0].turn === 'b';
  moves.forEach((m, k) => {
    const st = states[k];
    const num = Math.floor((k + (blackFirst ? 1 : 0)) / 2) + 1;
    if (st.turn === 'w') toks.push(`${num}.`);
    else if (k === 0) toks.push(`${num}...`);
    const j = judged[k];
    toks.push(san(st, m, true) + (j ? CLASSES[j.cls].sym : ''));
    const a = A[k + 1];
    if (a) {
      const turn = states[k + 1].turn, sign = turn === 'w' ? 1 : -1;
      const ev = a.m != null ? (a.m === 0 ? null : `#${a.m * sign}`) : ((a.s * sign) / 100).toFixed(2);
      if (ev) toks.push(`{ [%eval ${ev}] }`);
    }
  });
  toks.push(h.Result);
  const lines = [];
  let line = '';
  for (const t of toks) {
    if (line && line.length + t.length + 1 > 80) { lines.push(line); line = t; } else line = line ? `${line} ${t}` : t;
  }
  if (line) lines.push(line);
  return `${head}\n\n${lines.join('\n')}\n`;
}

const RU_PIECE = [['Кр', 'K'], ['Ф', 'Q'], ['Л', 'R'], ['С', 'B'], ['К', 'N']];
// Разбор PGN (первая партия в тексте). Понимает комментарии, варианты, NAG, русские буквы фигур и UCI.
export function parsePGN(text) {
  const headers = {};
  text = String(text).replace(/\r/g, '').replace(/^\uFEFF/, '');
  text = text.replace(/^\s*\[(\w+)\s+"((?:[^"\\]|\\.)*)"\]\s*$/gm, (_, k, v) => { if (!(k in headers)) headers[k] = v; return ''; });
  let body = text.replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
  // варианты (могут быть вложенными)
  let prev;
  do { prev = body; body = body.replace(/\([^()]*\)/g, ' '); } while (body !== prev);
  body = body.replace(/\$\d+/g, ' ');
  let st = C.parseFEN(headers.FEN || START_FEN);
  const states = [st], moves = [];
  const tokens = body.split(/\s+/).filter(Boolean);
  for (let tok of tokens) {
    if (/^(1-0|0-1|1\/2-1\/2|\*)$/.test(tok)) break;
    tok = tok.replace(/^\d+\.+/, '');
    if (!tok || /^\d+\.*$/.test(tok)) continue;
    const m = matchSan(st, tok);
    if (!m) {
      const n = Math.floor(moves.length / 2) + 1;
      throw new Error(`Не получилось прочитать ход ${n}${st.turn === 'w' ? '.' : '…'} ${tok}`);
    }
    moves.push(m);
    st = C.makeMove(st, m);
    states.push(st);
  }
  if (!moves.length) throw new Error('В тексте не нашлось ходов партии');
  return { headers, states, moves };
}

export function matchSan(st, tok) {
  let t = tok.replace(/[+#!?]+$/g, '').replace(/[+#]/g, '');
  // кириллица, похожая на латиницу (е4, Кхс3): частая опечатка в русской раскладке
  t = t.replace(/[асеох]/g, (ch) => ({ а: 'a', с: 'c', е: 'e', о: 'o', х: 'x' })[ch]);
  for (const [ru, en] of RU_PIECE) t = t.replace(new RegExp('^' + ru), en).replace(new RegExp('=' + ru + '$'), '=' + en);
  const legal = C.legalMoves(st);
  if (/^[0O]-[0O]-[0O]$/.test(t)) return legal.find((m) => m.castle === 'Q') || null;
  if (/^[0O]-[0O]$/.test(t)) return legal.find((m) => m.castle === 'K') || null;
  if (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(t)) return legal.find((m) => C.uci(m) === t) || null;
  const r = /^([KQRBN])?([a-h])?([1-8])?[x:]?([a-h][1-8])(?:=?([QRBNqrbn]))?$/.exec(t);
  if (!r) return null;
  const [, pc = 'P', ff, fr, to, promo] = r;
  const found = legal.filter((m) => m.piece.toUpperCase() === pc && C.sqName(m.to) === to &&
    (!ff || C.sqName(m.from)[0] === ff) && (!fr || C.sqName(m.from)[1] === fr) &&
    (m.promo ? promo && m.promo.toUpperCase() === promo.toUpperCase() : !promo));
  // «bxc3» без указания фигуры — пешка; если строчная «b» совпала с вертикалью у слона, приоритет пешке
  return found.length === 1 ? found[0] : null;
}
