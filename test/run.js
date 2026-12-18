// Автопроверки без зависимостей: `node test/run.js` (или `npm test`).
//  1. perft — число позиций на глубине N для эталонных позиций сравнивается с известными значениями.
//  2. уроки — каждый шаг каждого урока корректен и решаем на нашем движке.
//  3. задачи и этюды — каждое решение проходит ходами, легальными на нашем движке.
import * as C from '../js/chess.js';
import { SECTIONS } from '../js/lessons.js';
import { PUZZLE_SETS, EXTRA_PUZZLES } from '../js/puzzles.js';
import * as R from '../js/rating.js';
import * as P from '../js/progress.js';
import * as O from '../js/openings.js';
import * as AI from '../js/ai.js';
import * as V from '../js/review.js';
import * as T from '../js/tablebase.js';
import * as D from '../js/drills.js';
import * as K from '../js/coach.js';
import * as X from '../js/explain.js';
import { SPRINT_PUZZLES } from '../js/sprint-puzzles.js';

let failures = 0;
const fail = (msg) => { failures++; console.log(`  ✗ ${msg}`); };
const ok = (msg) => console.log(`  ✓ ${msg}`);

// ---------------- perft ----------------
function perft(st, depth) {
  const moves = C.legalMoves(st);
  if (depth === 1) return moves.length;
  let n = 0;
  for (const m of moves) n += perft(C.makeMove(st, m), depth - 1);
  return n;
}

// Эталоны: https://www.chessprogramming.org/Perft_Results
const PERFT = [
  ['start', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [20, 400, 8902, 197281]],
  ['kiwipete', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862, 4085603]],
  ['position 3', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238, 674624]],
  ['position 4', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467, 422333]],
  ['position 4 mirrored', 'r2q1rk1/pP1p2pp/Q4n2/bbp1p3/Np6/1B3NBn/pPPP1PPP/R3K2R b KQ - 0 1', [6, 264, 9467]],
  ['position 5', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379, 2103487]],
  ['position 6', 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', [46, 2079, 89890]],
];

console.log('perft');
for (const [name, fen, counts] of PERFT) {
  const st = C.parseFEN(fen);
  const t = Date.now();
  const got = counts.map((_, d) => perft(st, d + 1));
  const msg = `${name}: ${got.join(', ')} (${Date.now() - t} мс)`;
  if (got.every((n, d) => n === counts[d])) ok(msg);
  else fail(`${msg}, ожидалось ${counts.join(', ')}`);
}

// ---------------- уроки ----------------
const SQ = /^[a-h][1-8]$/;
const matches = (u, pattern) => pattern.split('|').some((e) => u === e || (e.length === 4 && u.slice(0, 4) === e));
const other = (c) => (c === 'w' ? 'b' : 'w');

function checkFEN(fen) {
  const st = C.parseFEN(fen);
  const errs = [];
  if (st.b.length !== 64) errs.push(`в FEN ${st.b.length} клеток вместо 64`);
  if (st.b.some((p) => p && !/^[pnbrqkPNBRQK]$/.test(p))) errs.push('неизвестная фигура в FEN');
  if (!['w', 'b'].includes(st.turn)) errs.push(`очередь хода «${st.turn}»`);
  for (const c of ['w', 'b']) {
    const n = st.b.filter((p) => p === (c === 'w' ? 'K' : 'k')).length;
    if (n > 1) errs.push(`${n} короля цвета ${c}`);
  }
  if (C.inCheck(st, other(st.turn))) errs.push('шах стороне, которая не ходит (невозможная позиция)');
  if (st.b.slice(0, 8).concat(st.b.slice(56)).some((p) => p === 'p' || p === 'P')) errs.push('пешка на крайней горизонтали');
  return { st, errs };
}

// Сбор звёзд: ходят только белые, чёрные стоят. Ищем кратчайшее решение обходом в ширину.
function solveCollect(step, st0) {
  const start = { st: { ...st0, turn: 'w', ep: -1 }, stars: [...(step.stars || [])].sort(), path: [] };
  const done = (n) => !n.stars.length && (step.ignoreBlack || !n.st.b.some((p) => C.colorOf(p) === 'b'));
  if (done(start)) return { error: 'шаг решён ещё до первого хода' };
  const key = (n) => C.toFEN(n.st) + '|' + n.stars.join(',');
  const seen = new Set([key(start)]);
  let frontier = [start];
  for (let depth = 0; depth < 30 && frontier.length; depth++) {
    const next = [];
    for (const n of frontier) {
      for (const m of C.legalMoves(n.st)) {
        const to = C.sqName(m.to);
        const st = { ...C.makeMove(n.st, m), turn: 'w', ep: -1 };
        const child = { st, stars: n.stars.filter((s) => s !== to), path: [...n.path, C.uci(m)] };
        if (done(child)) return { path: child.path };
        const k = key(child);
        if (!seen.has(k)) { seen.add(k); next.push(child); }
      }
    }
    frontier = next;
  }
  return { error: 'нет решения' };
}

// Заданная линия: повторяем логику app.js. Ученик может сыграть любой легальный вариант,
// за компьютер играется первый подходящий легальный ход.
function checkLine(line, st, idx = 0, played = []) {
  if (idx >= line.length) return [];
  const legal = C.legalMoves(st).filter((m) => matches(C.uci(m), line[idx]));
  const where = `ход ${idx + 1} «${line[idx]}»${played.length ? ` после ${played.join(' ')}` : ''}`;
  if (!legal.length) return [`${where}: нет такого легального хода`];
  if (idx % 2 === 1) {
    const m = legal[0];
    return checkLine(line, C.makeMove(st, m), idx + 1, [...played, C.uci(m)]);
  }
  for (const variant of line[idx].split('|')) {
    if (!legal.some((m) => matches(C.uci(m), variant))) return [`${where}: вариант «${variant}» нелегален`];
  }
  return legal.flatMap((m) => checkLine(line, C.makeMove(st, m), idx + 1, [...played, C.uci(m)]));
}

function checkStep(s) {
  const { st, errs } = checkFEN(s.fen);
  if (!s.text) errs.push('нет текста');
  // Ходы в текстах — русской нотацией, как везде в приложении (Кf3, а не Nf3)
  for (const k of ['text', 'hint', 'wrong', 'done']) {
    const en = s[k]?.match(/(?<![A-Za-z0-9/])[KQRBN][a-h]?[1-8]?x?[a-h][1-8]/);
    if (en) errs.push(`английская нотация «${en[0]}» в ${k}`);
  }
  if (s.doneMarks && !s.doneMarks.every((x) => SQ.test(x))) errs.push(`плохие doneMarks ${JSON.stringify(s.doneMarks)}`);
  switch (s.goal) {
    case 'read':
      break;
    case 'square':
      if (!s.squares?.length || !s.squares.every((x) => SQ.test(x))) errs.push(`плохие клетки ${JSON.stringify(s.squares)}`);
      break;
    case 'collect': {
      if (s.stars && !s.stars.every((x) => SQ.test(x))) errs.push(`плохие звёзды ${JSON.stringify(s.stars)}`);
      if (s.stars?.some((x) => st.b[C.sq(x)])) errs.push('звезда стоит на занятой клетке');
      if (!st.b.some((p) => C.colorOf(p) === 'w')) { errs.push('нет белых фигур'); break; }
      const r = solveCollect(s, st);
      if (r.error) errs.push(r.error);
      else return { errs, note: `${r.path.length} ход.: ${r.path.join(' ')}` };
      break;
    }
    case 'line':
      if (!s.line?.length) errs.push('пустая линия');
      else errs.push(...checkLine(s.line, st));
      break;
    case 'mate': {
      const ms = C.legalMoves(st).filter((m) => C.status(C.makeMove(st, m)) === 'mate');
      if (!ms.length) errs.push('нет мата в 1 ход');
      else return { errs, note: ms.map(C.uci).join(', ') };
      break;
    }
    case 'test': {
      if (typeof s.test !== 'function') { errs.push('нет функции test'); break; }
      const ms = C.legalMoves(st).filter((m) => s.test(m, st, C.makeMove(st, m)));
      if (!ms.length) errs.push('ни один легальный ход не проходит test');
      else return { errs, note: `${ms.length} подходящих ходов` };
      break;
    }
    case 'play': {
      const r = T.probe(st);
      if (!r) { errs.push('материал не из эндшпильной базы (нужно K+Q/R/P против K)'); break; }
      if (!['mate', 'promote', 'draw'].includes(s.win)) { errs.push(`неизвестная цель «${s.win}»`); break; }
      if (s.win === 'promote' && !st.b.some((p) => p && p.toUpperCase() === 'P')) errs.push('нет пешки для превращения');
      const mine = r.strong === st.turn;
      if (s.win === 'draw' ? mine || r.win : !mine || !r.win) errs.push(`позиция ${r.win ? 'выиграна' : 'ничейная'} для ${r.strong}, цель «${s.win}» недостижима`);
      else return { errs, note: r.win ? `мат через ${Math.ceil(r.plies / 2)} ход.` : 'ничья' };
      break;
    }
    default:
      errs.push(`неизвестный тип шага «${s.goal}»`);
  }
  return { errs };
}

console.log('\nуроки');
const ids = new Set();
for (const section of SECTIONS) {
  for (const lesson of section.lessons) {
    if (ids.has(lesson.id)) fail(`повторяющийся id урока «${lesson.id}»`);
    ids.add(lesson.id);
    if (!lesson.steps?.length) { fail(`${lesson.id}: нет шагов`); continue; }
    lesson.steps.forEach((s, i) => {
      const name = `${lesson.id} #${i + 1} (${s.goal})`;
      let r;
      try { r = checkStep(s); } catch (e) { r = { errs: [`исключение: ${e.message}`] }; }
      if (r.errs.length) r.errs.forEach((e) => fail(`${name}: ${e}`));
      else ok(r.note ? `${name}: ${r.note}` : name);
    });
  }
}

// ---------------- задачи и этюды ----------------
// Может ли сторона, которая ходит, легально взять фигуру на клетке sq.
const takeable = (st, sq) => C.legalMoves(st).some((x) => x.to === sq && x.captured);
// Задача Lichess: [id, FEN, ходы]; первый ход делает соперник, ученик ходит последним.
// Этюд: { id, fen, moves }; первый и последний ход — ученика.
function checkPuzzle(set, p) {
  const study = !Array.isArray(p);
  const [id, fen, line] = study ? [p.id, p.fen, p.moves] : p;
  const { st: st0, errs } = checkFEN(fen);
  const moves = line.trim().split(/\s+/);
  if (moves.length % 2 !== (study ? 1 : 0)) errs.push(`последний ход должен делать ученик (${moves.length} ходов)`);
  let st = st0;
  moves.forEach((u, i) => {
    if (errs.length) return;
    const m = C.legalMoves(st).find((x) => C.uci(x) === u);
    if (!m) { errs.push(`ход ${i + 1} «${u}» нелегален`); return; }
    st = C.makeMove(st, m);
    const s = C.status(st);
    if (i < moves.length - 1 && (s === 'mate' || s === 'stalemate')) errs.push(`партия кончается раньше времени (${s})`);
  });
  if (!errs.length && set.mate && C.status(st) !== 'mate') errs.push('решение не заканчивается матом');
  if (!errs.length && set.mate) {
    const n = +set.id.replace(/\D/g, '');
    if (moves.length !== n * 2) errs.push(`ожидался мат в ${n}, а ходов ученика ${moves.length / 2}`);
  }
  return { id, errs };
}

console.log('\nзадачи и этюды');
const pids = new Set();
for (const set of PUZZLE_SETS) {
  let good = 0;
  for (const p of set.puzzles) {
    let r;
    try { r = checkPuzzle(set, p); } catch (e) { r = { id: '?', errs: [`исключение: ${e.message}`] }; }
    if (pids.has(r.id)) r.errs.push('повторяющийся id');
    pids.add(r.id);
    if (r.errs.length) r.errs.forEach((e) => fail(`${set.id}/${r.id}: ${e}`));
    else good++;
  }
  if (good === set.puzzles.length) ok(`${set.id}: ${good} проверено`);
}

{
  // «Лишняя фигура: бери!» обещает незащищённую фигуру: первый ход ученика берёт фигуру (не пешку),
  // которую после взятия нечем отыграть (легальным ходом: связанный защитник не в счёт).
  // Комбинации со жертвами и отвлечением сюда не годятся. Ход ученика ровно один: второй идеи
  // (шах, вилка, защита от связки) в этой теме нет.
  const set = PUZZLE_SETS.find((s) => s.id === 'material');
  const find = (st, u) => C.legalMoves(st).find((m) => C.sqName(m.from) + C.sqName(m.to) === u.slice(0, 4));
  let bad = 0;
  for (const [id, fen, line] of set.puzzles) {
    const ms = line.split(' ');
    if (ms.length !== 2) { bad++; fail(`material/${id}: в решении ${ms.length - 1} хода, а нужен один`); continue; }
    const [opp, mine] = ms;
    const st = C.makeMove(C.parseFEN(fen), find(C.parseFEN(fen), opp));
    const m = find(st, mine);
    const after = C.makeMove(st, m);
    if (!m.captured || 'pP'.includes(m.captured) || takeable(after, m.to)) { bad++; fail(`material/${id}: первый ход не забирает незащищённую фигуру`); }
  }
  if (!bad) ok(`material: во всех ${set.puzzles.length} задачах один ход — взятие незащищённой фигуры`);
}

{
  // «Взятие с шахом» и «Выгодный размен» (наборы собраны tools/puzzlegen, проверены Stockfish):
  // первый ход ученика берёт фигуру; в первом — с шахом, во втором — защищённую и более ценную,
  // чем берущая фигура.
  const V = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  const find = (st, u) => C.legalMoves(st).find((m) => C.sqName(m.from) + C.sqName(m.to) === u.slice(0, 4));
  for (const [sid, rule, what] of [
    ['checkcapture', (m, after) => C.inCheck(after), 'берёт фигуру с шахом'],
    ['trade', (m, after) => V[m.captured.toLowerCase()] - V[m.piece.toLowerCase()] >= 2 && takeable(after, m.to), 'берёт защищённую фигуру более дешёвой'],
  ]) {
    const set = PUZZLE_SETS.find((s) => s.id === sid);
    if (!set) { fail(`${sid}: раздела нет`); continue; }
    let bad = 0;
    for (const [id, fen, line] of set.puzzles) {
      const [opp, mine] = line.split(' ');
      const st = C.makeMove(C.parseFEN(fen), find(C.parseFEN(fen), opp));
      const m = find(st, mine);
      if (!m.captured || 'pP'.includes(m.captured) || !rule(m, C.makeMove(st, m))) { bad++; fail(`${sid}/${id}: первый ход не ${what}`); }
    }
    if (!bad) ok(`${sid}: во всех ${set.puzzles.length} задачах первый ход ${what}`);
  }
}

{
  // Добавочные задачи случайного режима: тема — id одного из наборов выше.
  const sets = new Map(PUZZLE_SETS.map((s) => [s.id, s]));
  let good = 0;
  for (const p of EXTRA_PUZZLES) {
    const set = sets.get(p[4]);
    let r;
    if (!set || set.study) r = { id: p[0], errs: [`неизвестная тема «${p[4]}»`] };
    else try { r = checkPuzzle(set, p); } catch (e) { r = { id: p[0], errs: [`исключение: ${e.message}`] }; }
    if (pids.has(r.id)) r.errs.push('повторяющийся id');
    pids.add(r.id);
    if (r.errs.length) r.errs.forEach((e) => fail(`extra/${r.id}: ${e}`));
    else good++;
  }
  if (good === EXTRA_PUZZLES.length) ok(`extra: ${good} проверено`);
}

// ---------------- эндшпильная база ----------------
// Оценка каждой позиции должна сходиться с оценками позиций после всех легальных ходов
// (по генератору ходов chess.js): так проверяются и правила, и ретроанализ.
console.log('\nэндшпильная база');
{
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  for (const t of 'QRP') {
    let n = 0, bad = 0;
    while (n < 1500) {
      const b = Array(64).fill(null);
      const strong = rnd(2) ? 'w' : 'b';
      const [k1, k2, x] = [rnd(64), rnd(64), rnd(64)];
      if (new Set([k1, k2, x]).size < 3 || (t === 'P' && (x < 8 || x >= 56))) continue;
      if (Math.abs((k1 >> 3) - (k2 >> 3)) <= 1 && Math.abs((k1 & 7) - (k2 & 7)) <= 1) continue;
      b[k1] = strong === 'w' ? 'K' : 'k'; b[k2] = strong === 'w' ? 'k' : 'K'; b[x] = strong === 'w' ? t : t.toLowerCase();
      const st = { b, turn: rnd(2) ? 'w' : 'b', castling: '-', ep: -1 };
      if (C.inCheck(st, other(st.turn))) continue;
      n++;
      const r = T.probe(st);
      const kids = C.legalMoves(st).map((m) => T.probe(C.makeMove(st, m))?.plies ?? -1);
      let want;
      if (!kids.length) want = C.inCheck(st) ? 0 : -1;
      else if (st.turn === strong) { const w = kids.filter((v) => v >= 0); want = w.length ? Math.min(...w) + 1 : -1; }
      else want = kids.some((v) => v < 0) ? -1 : Math.max(...kids) + 1;
      if (r.plies !== want) { bad++; if (bad < 4) fail(`K${t}K ${C.toFEN(st)}: база ${r.plies}, по ходам ${want}`); }
    }
    if (!bad) ok(`K${t}K: ${n} случайных позиций согласованы`);
  }
  const longest = (fen) => T.probe(C.parseFEN(fen)).plies;
  const kq = longest('8/8/8/3k4/8/8/4Q3/4K3 w - - 0 1');
  const check = (cond, name) => (cond ? ok(name) : fail(name));
  check(kq > 0 && kq <= 19, `KQK: мат не дальше 10 ходов (здесь ${Math.ceil(kq / 2)})`);
  check(!T.probe(C.parseFEN('7k/8/6KP/8/8/8/8/8 w - - 0 1')).win, 'KPK: ладейная пешка против короля в углу — ничья');
  check(T.probe(C.parseFEN('4k3/8/4K3/4P3/8/8/8/8 b - - 0 1')).win, 'KPK: король на 6-й перед пешкой — выигрыш');
}

// ---------------- рейтинг ----------------
console.log('\nрейтинг');
{
  const check = (cond, name) => (cond ? ok(name) : fail(name));
  const p0 = { ...R.START, at: 0 };
  const win = R.update(p0, 700, 1), loss = R.update(p0, 700, 0), half = R.update(p0, 700, 0.5);
  check(win.r > 700 && loss.r < 700 && half.r === 700, `равная задача: +${win.r - 700} / ${loss.r - 700} / 0`);
  check(win.rd < p0.rd, 'неопределённость падает после задачи');
  let p = { ...p0 };
  for (let i = 0; i < 40; i++) p = R.update(p, 1200, R.expected(1200, 1200), i * 1000);
  check(p.rd === R.RD_MIN, 'неопределённость не ниже минимума');
  const easy = R.update(p, 600, 1, 41000), hard = R.update(p, 1800, 1, 41000);
  check(easy.r - p.r < hard.r - p.r, 'сложная задача даёт больше, чем лёгкая');
  const s = (o) => R.attemptScore({ solved: true, moves: 1, ...o });
  check(s({ seconds: 5 }) === 1 && s({ seconds: 300 }) === 0.8, 'время влияет только мягко');
  check(s({ mistakes: 1 }) < s({ seconds: 300 }) && s({ hint2: 1, hint1: 1 }) < s({ mistakes: 1 }), 'ошибка и подсказка снижают балл');
  check(s({ mistakes: 5 }) === 0.1 && R.attemptScore({ solved: false }) === 0, 'сдался — 0, решил с трудом — 0,1');
  const base = { r: 1000, rd: 80, streak: 0 };
  check(R.targetRating(base) < R.targetRating({ ...base, streak: 3 }), 'серия поднимает сложность');
  check(R.targetRating({ ...base, streak: 3, cap: 700 }) === 700, '«Слишком сложно» ограничивает следующую');
  const pool = [...Array(200)].map((_, i) => ({ id: 'p' + i, rating: 400 + i * 8 }));
  const pick = R.pickPuzzle(pool, 1000, (id, strict) => strict && id === 'p75');
  check(Math.abs(pick.rating - 1000) <= 40 && pick.id !== 'p75', `подбор: цель 1000 → ${pick.rating}`);
}

// ---------------- тренер ----------------
// [FEN, ход, ожидается ли предупреждение о зевке]
console.log('\nтренер');
const ITALIAN = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
const COACH = [
  [ITALIAN, 'f3e5', true, 'конь за защищённую пешку'],
  [ITALIAN, 'f1a6', true, 'слон под пешку'],
  [ITALIAN, 'f1c4', false, 'нормальное развитие'],
  ['rnbqkb1r/pppp1ppp/5n2/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR w KQkq - 2 3', 'f1c4', true, 'ферзь остался под конём'],
  ['rnbqkbnr/pppp1ppp/8/4p3/6P1/8/PPPPPP1P/RNBQKBNR w KQkq - 0 2', 'f2f3', true, 'дурацкий мат'],
  ['r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', 'h5f7', false, 'мат — не зевок'],
  ['r1bqkbnr/pppp1ppp/2n5/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq d3 0 3', 'e5d4', false, 'равный размен'],
];
for (const [fen, u, expect, name] of COACH) {
  const st = C.parseFEN(fen);
  const m = C.legalMoves(st).find((x) => C.uci(x) === u);
  if (!m) { fail(`${name}: ход ${u} нелегален`); continue; }
  const got = !!C.blunder(st, m);
  if (got === expect) ok(`${name}: ${u} ${got ? 'зевок' : 'без предупреждения'}`);
  else fail(`${name}: ${u} — ожидалось ${expect ? 'предупреждение' : 'без предупреждения'}`);
}

// ---------------- прогресс: цель дня, серия, достижения, резервная копия ----------------
console.log('\nпрогресс');
{
  const check = (c, msg) => (c ? ok(msg) : fail(msg));
  const T = (key) => new Date(`${key}T15:00`).getTime();
  check(P.addDays('2026-03-28', 2) === '2026-03-30' && P.addDays('2026-01-01', -1) === '2025-12-31', 'даты: сдвиг через смену времени и год');
  const a = P.fresh();
  for (const k of ['2026-12-10', '2026-12-11', '2026-12-12']) { P.record(a, 'lesson', {}, T(k)); P.record(a, 'puzzle', {}, T(k)); P.record(a, 'puzzle', {}, T(k)); }
  P.record(a, 'puzzle', {}, T('2026-12-08'));
  check(P.goalMet(a, '2026-12-12') && !P.goalMet(a, '2026-12-08'), 'цель дня: 5 очков (урок 3 + 2 задачи)');
  let s = P.streak(a, '2026-12-13');
  check(s.n === 3 && s.atRisk && !s.today, 'серия не сгорает, пока день не кончился');
  check(P.streak(a, '2026-12-14').n === 0, 'пропущенный день обнуляет серию');
  P.record(a, 'game', { win: true }, T('2026-12-13')); P.record(a, 'puzzle', {}, T('2026-12-13')); P.record(a, 'puzzle', {}, T('2026-12-13'));
  s = P.streak(a, '2026-12-13');
  check(s.n === 4 && s.today && P.dayOf(a, '2026-12-13').w === 1, 'партия даёт 3 очка, серия растёт');
  check(P.bestStreak(a) === 4, 'лучшая серия');
  P.setGoal(a, 20);
  check(P.goalMet(a, '2026-12-12'), 'смена цели не переписывает прошлые дни');
  {
    const b = P.fresh(), t = T('2026-12-20');
    for (let i = 0; i < 6; i++) P.record(b, 'puzzle', {}, t);
    P.setPlan(b, 1, 4, t);
    check(!P.goalMet(b, '2026-12-20'), 'цель дня — весь план: очков хватает, но выполнен 1 пункт из 4');
    P.setPlan(b, 4, 4, t);
    check(P.goalMet(b, '2026-12-20'), 'все пункты плана выполнены — цель выполнена');
    P.setPlan(b, 4, 5, t);
    check(P.goalMet(b, '2026-12-20'), 'новый пункт в плане не отменяет выполненную цель');
  }
  for (let i = 0; i < 6; i++) P.recordTheme(a, 'fork', i < 1);
  for (let i = 0; i < 6; i++) P.recordTheme(a, 'pin', i < 5);
  P.recordTheme(a, 'mate1', false);
  const w = P.weakThemes(a);
  check(w[0].id === 'fork' && !w.some((x) => x.id === 'mate1'), 'слабая тема — вилка; тема с 1 попыткой не в счёт');
  const ctx = { lessons: 1, lessonsTotal: 21, sections: 0, solved: 0, studies: 0, rating: 1100, rated: false, streak: 3, bestRun: 0, wins: 0, strongWins: 0, learned: 0 };
  const got = P.checkAchievements(a, ctx).map((x) => x.id);
  check(got.includes('lesson1') && got.includes('streak3') && !got.includes('r1000') && !got.includes('streak7'), `достижения: ${got.join(', ')}`);
  check(P.checkAchievements(a, ctx).length === 0, 'достижение выдаётся один раз');
  const mem = new Map([['chess-tutor-progress', '{"board":true}'], ['other-app', 'x']]);
  const store = { get length() { return mem.size; }, key: (i) => [...mem.keys()][i], getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  const b = P.makeBackup(store);
  check(Object.keys(b.data).length === 1, 'копия берёт только данные приложения');
  mem.set('chess-tutor-rating', '{}');
  P.applyBackup(store, P.parseBackup(JSON.stringify(b)).data);
  check(!mem.has('chess-tutor-rating') && mem.get('chess-tutor-progress') === '{"board":true}' && mem.get('other-app') === 'x', 'восстановление заменяет данные приложения');
  let err = '';
  try { P.parseBackup('{"foo":1}'); } catch (e) { err = e.message; }
  check(err.includes('не файл'), 'чужой файл отклоняется');
}

// ---------------- сильный движок (js/ai.js) ----------------
console.log('\nдвижок');
{
  const e = new AI.Engine();
  const perftE = (d) => {
    if (!d) return 1;
    const l = new Int32Array(256), n = e.gen(l, false);
    let c = 0;
    for (let k = 0; k < n; k++) { if (!e.make(l[k])) continue; c += perftE(d - 1); e.unmake(); }
    return c;
  };
  for (const [name, fen, counts] of PERFT) {
    const d = Math.min(counts.length, 4);
    e.load(C.parseFEN(fen));
    const h = e.hl;
    const got = perftE(d);
    if (got === counts[d - 1] && e.hl === h) ok(`perft ${name}, глубина ${d}: ${got}`);
    else fail(`perft ${name}: ${got}, ожидалось ${counts[d - 1]} (или хэш не восстановился)`);
  }
}
const MATES = [
  ['6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'a1a8', 1, 'мат по последней горизонтали'],
  ['r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', 'h5f7', 1, 'детский мат'],
  ['6k1/pp4pp/8/8/8/8/1Q4PP/4R1K1 w - - 0 1', null, 2, 'мат в 2'],
];
for (const [fen, want, n, name] of MATES) {
  const r = AI.analyse(C.parseFEN(fen), { time: 3000 });
  if (r.mate === n && (!want || r.move === want)) ok(`${name}: ${r.move}, мат в ${r.mate}`);
  else fail(`${name}: ${r.move}, мат ${r.mate}, ожидалось ${want || ''} мат в ${n}`);
}
{
  // забирает висящего ферзя на любом уровне, кроме новичка
  const st = C.parseFEN('rnb1kbnr/pppp1ppp/8/4p3/4P2q/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 3');
  const r = AI.analyse(st, { time: 500 });
  r.move === 'f3h4' ? ok('сильный уровень забирает ферзя: Kxh4') : fail(`ожидался f3h4, а не ${r.move}`);
  const picks = new Set(Array.from({ length: 6 }, () => AI.levelMove(st, 3)));
  picks.has('f3h4') && picks.size === 1 ? ok('«Сильный» не отдаёт ферзя даром') : fail(`«Сильный» ходил ${[...picks]}`);
}

// ---------------- разбор партии и PGN ----------------
console.log('\nразбор партии');
{
  const g = V.parsePGN('[White "Я"]\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 5. Nxf7 Qxg2 6. Rf1 Qxe4+ 7. Be2 Nf3# 0-1');
  g.moves.length === 14 ? ok('PGN прочитан: 14 полуходов') : fail(`PGN: ${g.moves.length} полуходов`);
  const A = g.states.map((st, k) => {
    const r = AI.analyse(st, { time: 250 }, g.states.slice(0, k));
    return { s: r.score, m: r.mate, b: r.move, pv: r.pv };
  });
  const J = g.moves.map((_, k) => V.judge(g.states, g.moves, A, k));
  J[8].cls === 'blunder' ? ok(`5. Kxf7 — зевок: ${J[8].text}`) : fail(`5. Kxf7 оценён как ${J[8].cls}`);
  /ладью/.test(J[8].text) ? ok('объяснение называет потерянную фигуру') : fail(`объяснение: ${J[8].text}`);
  ['blunder', 'mistake'].includes(J[12].cls) && /мат/.test(J[12].text) ? ok(`7. Be2 пропускает мат: ${J[12].text}`) : fail(`7. Be2: ${J[12].cls} ${J[12].text}`);
  J[13].text.startsWith('Мат') ? ok('последний ход — мат') : fail(`последний ход: ${J[13].text}`);
  const sw = V.summary(J, 'w'), sb = V.summary(J, 'b');
  sw.acc < sb.acc ? ok(`точность белых ${sw.acc}% ниже, чем у чёрных ${sb.acc}%`) : fail(`точность ${sw.acc} / ${sb.acc}`);
  const pgn = V.toPGN({ states: g.states, moves: g.moves, judged: J, A, headers: { Result: '0-1' } });
  const back = V.parsePGN(pgn);
  back.moves.map(C.uci).join() === g.moves.map(C.uci).join() ? ok('экспорт PGN читается обратно') : fail('экспорт PGN не совпал при обратном чтении');
  /Nxf7\?\?/.test(pgn) ? ok('зевок помечен ?? в PGN') : fail('в PGN нет ??');
}
{
  const ru = V.parsePGN('1. е4 е5 2. Кf3 Кc6 3. Сb5 a6 4. Сxc6 dxc6 5. O-O');
  ru.moves.length === 9 ? ok('русская запись и кириллица в «е4» понимаются') : fail('русская запись не прочитана');
  const fen = V.parsePGN('[FEN "4k3/8/8/8/8/8/4P3/4K3 b - - 0 1"]\n1... Kd7 2. e4');
  fen.moves.length === 2 && fen.states[0].turn === 'b' ? ok('партия с позиции (FEN, ход чёрных)') : fail('FEN-партия не прочитана');
  let err = '';
  try { V.parsePGN('1. e4 e5 2. Ke3'); } catch (e) { err = e.message; }
  /2\. Ke3/.test(err) ? ok(`ошибка указывает ход: «${err}»`) : fail(`ошибка разбора: «${err}»`);
}

// ---------------- тренировки ----------------
console.log('\nтренировки');
{
  const chk = (c, m) => (c ? ok(m) : fail(m));
  // добавочные задачи спринта: ходы легальны, id не повторяются, рейтинги по возрастанию
  let bad = 0, prev = 0;
  for (const [id, fen, moves, r] of SPRINT_PUZZLES) {
    let st = C.parseFEN(fen), okk = true;
    for (const u of moves.split(' ')) { const m = C.legalMoves(st).find((x) => C.uci(x) === u); if (!m) { okk = false; break; } st = C.makeMove(st, m); }
    if (!okk || pids.has(id) || r < prev) { bad++; if (bad < 5) fail(`sprint/${id}: ${!okk ? 'нелегальный ход' : pids.has(id) ? 'повторяющийся id' : 'порядок рейтинга'}`); }
    pids.add(id); prev = r;
  }
  if (!bad) ok(`спринт: ${SPRINT_PUZZLES.length} задач проверено`);

  chk(D.knightDistance(C.sq('a1'), C.sq('b3')) === 1 && D.knightDistance(C.sq('a1'), C.sq('h8')) === 6 && D.knightDistance(C.sq('a1'), C.sq('b2')) === 4, 'кратчайший путь коня');
  const rnd = D.rng(7);
  let tasksOk = true;
  for (let i = 0; i < 50; i++) { const t = D.knightTask(rnd, i); if (t.d < 2 || t.d > 4 || D.knightDistance(t.from, t.to) !== t.d) tasksOk = false; }
  chk(tasksOk, 'задания «Ход конём»: путь 2…4 хода');

  const st = C.parseFEN('4k3/8/8/8/8/8/3n4/R3K2R w KQ - 0 1');
  const caps = D.targetMoves(st, 'captures'), checks = D.targetMoves(st, 'checks');
  chk(caps.size === 1 && caps.has('e1d2'), `взятия найдены (${[...caps]})`);
  chk(checks.size === 2 && checks.has('a1a8') && checks.has('h1h8'), `шахи найдены (${[...checks]})`);
  chk(D.targetMoves(C.parseFEN('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1'), 'captures').has('e5d6'), 'взятие на проходе — тоже взятие');

  const pool = Array.from({ length: 200 }, (_, i) => ({ id: `p${i}`, rating: 400 + i * 8 }));
  const used = new Set();
  const a1 = D.pickNear(pool, 1000, used, D.rng(1));
  chk(Math.abs(a1.rating - 1000) <= 48, `спринт берёт задачу рядом с целью (${a1.rating})`);
  for (let i = 0; i < 30; i++) used.add(D.pickNear(pool, 1000, used, D.rng(i)).id);
  chk(!used.has(D.pickNear(pool, 1000, new Set(used), D.rng(99)).id) || used.size >= 12, 'спринт не повторяет задачи');
  chk(D.sprintStart(1200) === 900 && D.sprintStart(500) === 400, 'лесенка спринта начинается ниже рейтинга');

  const a = D.fresh();
  const id1 = D.dailyPick(a, pool, 900, '2026-12-16');
  chk(D.dailyPick(a, pool, 1500, '2026-12-16') === id1, 'задача дня не меняется в течение дня');
  const b = D.fresh();
  chk(D.dailyPick(b, pool, 900, '2026-12-16') === id1, 'задача дня зависит только от даты и уровня');
  D.dailySolved(a, true, '2026-12-14'); D.dailySolved(a, false, '2026-12-15');
  chk(D.dailyStreak(a, '2026-12-16') === 2, 'серия задач дня не рвётся до конца сегодняшнего дня');
  D.dailySolved(a, true, '2026-12-16');
  chk(D.dailyStreak(a, '2026-12-16') === 3 && D.dailyStreak(a, '2026-12-18') === 0, 'серия задач дня');

  const r1 = D.recordRun(a, 'sprint3', 12), r2 = D.recordRun(a, 'sprint3', 9), r3 = D.recordRun(a, 'sprint3', 15);
  chk(r1.isNew && !r2.isNew && r3.isNew && r3.prev === 12 && D.bestOf(a, 'sprint3') === 15, 'рекорды забегов');
  chk(D.runPoints('sprint3', 0) === 0 && D.runPoints('sprint3', 2) === 1 && D.runPoints('sprint3', 40) === 5 && D.runPoints('knight', 3) === 2, 'очки цели дня за забег');
  const act = P.fresh();
  P.record(act, 'drill', { pts: 4 }, new Date('2026-12-16T12:00').getTime());
  chk(act.days['2026-12-16'].pts === 4 && act.days['2026-12-16'].d === 1, 'забег засчитывается в цель дня');
}

// ---------------- дебюты ----------------
// Каждая линия проходит легальными ходами, у каждого хода есть пояснение, лишних пояснений нет.
console.log('\nдебюты');
{
  const check = (c, msg) => (c ? ok(msg) : fail(msg));
  for (const o of O.OPENINGS) {
    const used = new Set();
    o.lines.forEach((l, k) => {
      try {
        const steps = O.lineSteps(o, k);
        const sans = l.moves.split(' ');
        const silent = steps.filter((x) => !x.note).map((x) => x.san);
        sans.forEach((_, i) => used.add(sans.slice(0, i + 1).join(' ')));
        check(!silent.length, `${o.name}: ${l.name} — ${steps.length} полуходов${silent.length ? `, без пояснения: ${silent.join(' ')}` : ''}`);
      } catch (e) { fail(e.message); }
    });
    const orphan = Object.keys(o.notes).filter((k) => !used.has(k));
    check(!orphan.length, `${o.name}: пояснения без ходов — ${orphan.length ? orphan.join(' | ') : 'нет'}`);
  }
  const st = C.parseFEN(O.START_FEN);
  check(O.moveFromSan(st, 'Nf3') && !O.moveFromSan(st, 'Nf4') && O.ruSan('Nbd7') === 'Кbd7' && O.ruSan('O-O') === 'O-O', 'разбор записи ходов');
  const T = (key) => new Date(`${key}T15:00`).getTime();
  const s = O.fresh();
  const id = 'italian:0';
  O.learn(s, id, T('2026-12-10'));
  check(O.dueLines(s, T('2026-12-10')).length === 0 && O.dueLines(s, T('2026-12-11')).length === 1, 'изученная линия ждёт повторения завтра');
  let r = O.drill(s, id, 0, T('2026-12-10'));
  check(!r.counted && s.lines[id].s === 0, 'досрочная тренировка без ошибок не сдвигает расписание');
  r = O.drill(s, id, 0, T('2026-12-11'));
  check(r.counted && s.lines[id].s === 1 && O.dueLines(s, T('2026-12-13')).length === 0 && O.dueLines(s, T('2026-12-14')).length === 1, 'чистое повторение: следующее через 3 дня');
  O.drill(s, id, 0, T('2026-12-14')); O.drill(s, id, 0, T('2026-12-21'));
  check(O.isKnown(s.lines[id]), 'после трёх чистых повторений линия выучена');
  O.drill(s, id, 2, T('2026-12-22'));
  check(s.lines[id].s === 0 && O.dueLines(s, T('2026-12-23')).length === 1, 'ошибка возвращает линию на завтра');
  O.learn(s, 'caro:0', T('2026-12-22'));
  const sum = O.summary(s);
  check(sum.sides === 2 && sum.openings === 0 && sum.linesLearned === 2, 'сводка для достижений');
  check(O.load('{bad').lines && O.load('{"lines":null}').lines, 'испорченные данные не ломают загрузку');
  const a = P.fresh();
  P.record(a, 'opening', {}, T('2026-12-10'));
  check(P.dayOf(a, '2026-12-10').pts === P.POINTS.opening && P.dayOf(a, '2026-12-10').o === 1, 'дебют приносит очки в цель дня');
}

console.log('Service worker: офлайн-кэш');
{
  const check = (c, m) => (c ? ok(m) : fail(m));
  const { readFileSync, readdirSync, existsSync } = await import('node:fs');
  const root = new URL('../', import.meta.url);
  const sw = readFileSync(new URL('sw.js', root), 'utf8');
  const assets = JSON.parse(sw.match(/const ASSETS = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"').replace(/,\s*\]/, ']'));
  const missing = readdirSync(new URL('js/', root)).filter((f) => f.endsWith('.js') && !assets.includes(`js/${f}`));
  check(!missing.length, `все модули в кэше${missing.length ? ': нет ' + missing.join(', ') : ''}`);
  const absent = assets.filter((a) => a !== './' && !existsSync(new URL(a, root)));
  check(!absent.length, `все файлы из списка существуют${absent.length ? ': нет ' + absent.join(', ') : ''}`);
  check(/cache: 'reload'/.test(sw), 'установка берёт файлы мимо HTTP-кэша');
}

console.log('Персональный тренер');
{
  const check = (c, m) => (c ? ok(m) : fail(m));
  const an = (st) => { const r = AI.analyse(st, { time: 200 }); return { s: r.score, m: r.mate, b: r.move, pv: r.pv }; };
  const motif = (fen, u, ply = 30) => {
    const st = C.parseFEN(fen), m = C.legalMoves(st).find((x) => C.uci(x) === u);
    return K.classify(st, m, an(st), an(C.makeMove(st, m)), ply);
  };
  check(motif('rnbqkbnr/ppp2ppp/8/3pp3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3', 'd1g4') === 'hanging', 'ферзь под боем — «фигура под боем»');
  check(motif('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'a1a7') === 'mateMissed', 'упущенный мат по последней горизонтали');
  check(motif('r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1', 'e1e2') === 'fork', 'упущенная вилка конём');
  check(motif('rnbqkb1r/pppp1ppp/8/4n3/8/8/PPPPQPPP/RNB1KBNR w KQkq - 0 1', 'a2a3') === 'free', 'не взял незащищённого коня');
  check(motif('4r1k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'd1d7') === 'mateAllowed', 'пропущенная угроза мата');
  check(K.isEndgame(C.parseFEN('8/5pk1/8/8/8/8/5PK1/3R4 w - - 0 1')) && !K.isEndgame(C.parseFEN(O.START_FEN)), 'эндшпиль распознаётся');
  const op = K.openingOf('e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 a2a3'.split(' '), 'w');
  check(op && op.id.startsWith('italian') && op.m === 6 && op.dev, 'партия по Итальянской: ученик вышел из линии на 7-м полуходе');

  // Партия, где белые зевают ферзя: ошибки попадают в «Мои ошибки»
  const T0 = new Date('2026-12-14T15:00').getTime();
  const ucis = 'e2e4 e7e5 d1h5 b8c6 f1c4 g8f6 h5f7'.split(' ');
  const states = [C.parseFEN(O.START_FEN)], moves = [];
  for (const u of ucis) { const m = V.fromUci(states.at(-1), u); moves.push(m); states.push(C.makeMove(states.at(-1), m)); }
  const A = states.map((st) => (C.status(st) === 'mate' ? { s: -30000, m: 0, b: null, pv: [] } : an(st)));
  const J = moves.map((_, k) => V.judge(states, moves, A, k));
  const s = K.fresh();
  const g = { id: 1, human: 'b', date: T0, res: 'loss', states, moves, A, J };
  const added = K.harvest(s, g, T0);
  check(added.length >= 1 && s.mist[added[0]].motif && s.games[1], `ошибка из партии сохранена (${added.map((id) => s.mist[id].motif).join(', ')})`);
  check(K.harvest(s, g, T0).length === 0, 'партия не разбирается дважды');
  const id = added[0];
  check(K.dueMistakes(s, T0).includes(id), 'новая ошибка ждёт повторения в тот же день');
  let r = K.answer(s, id, false, T0);
  check(r.next === 1 && !K.dueMistakes(s, T0 + 3600e3).includes(id) && K.dueMistakes(s, T0 + 864e5).includes(id), 'неверный ответ — повтор завтра');
  let t = T0 + 864e5;
  for (const gap of K.INTERVALS) { r = K.answer(s, id, true, t); t += gap * 864e5; }
  check(!r.fixed && s.mist[id].st === K.INTERVALS.length, 'чистые решения: 1, 3, 7, 21 день');
  check(!K.answer(s, id, true, t - 864e5 * 5).next && !s.mist[id].done, 'досрочное решение не сдвигает расписание');
  r = K.answer(s, id, true, t);
  check(r.fixed && s.mist[id].done && K.mistakeStats(s, t).fixed === 1, 'после всех повторений ошибка исправлена');
  check(K.weekRec(s, t).fx === 1, 'исправленная ошибка попадает в отчёт недели');
  check(K.altOk({ s0: 150, motif: 'tactic' }, { s: -140, m: null }) && !K.altOk({ s0: 150, motif: 'tactic' }, { s: 200, m: null }), 'другой сильный ход засчитывается, слабый — нет');
  check(!K.altOk({ s0: 9990, motif: 'mateMissed' }, { s: -900, m: null }), 'упущенный мат засчитывается только матом');

  // Профиль, главная мысль и план
  const s2 = K.fresh();
  for (let i = 0; i < 4; i++) s2.games[i] = { at: T0 - i * 864e5, n: 20, acc: 70, bl: 2, mi: 1, m: { hanging: 2, fork: i % 2 } };
  const themes = { fork: { n: 20, c: 16 }, mate1: { n: 12, c: 11 } };
  const prof = K.profile(s2, { themes });
  const safety = prof.find((x) => x.id === 'safety');
  check(safety.score < 30 && K.weakest(prof).id === 'safety', `зевки в каждой партии — внимательность самая слабая (${safety.score})`);
  check(prof.find((x) => x.id === 'vision').score === null, 'без данных навык не оценивается');
  const head = K.headline(s2, prof);
  check(head.motif === 'hanging' && /4 из 4/.test(head.text), `главная мысль опирается на факты: «${head.text}»`);
  const names = { set: (x) => x, lesson: (x) => x };
  const ctx = { prof, goal: 10, mistDue: 3, rvDue: 0, opDue: 1, nextLesson: { id: 'castle', title: 'Рокировка' }, lessons: {}, themes, gamesTotal: 4, lastGameDays: 0, names };
  const plan = K.buildPlan(s2, ctx);
  check(plan[0].kind === 'mist' && plan.some((x) => x.id === 'lesson:hanging') && plan.some((x) => x.kind === 'focus' && x.ref === 'material'), `план: свои ошибки, урок и задачи по слабому месту (${plan.map((x) => x.id).join(', ')})`);
  check(plan.length <= 5 && plan.every((x) => x.why && x.why.length > 20), 'у каждого пункта плана есть объяснение');
  {
    const V = (x, done) => ({ ...x, done, h: '#/x' });
    const hm = K.heroMessage(head, [V({ kind: 'mist', why: 'x' }, true), V({ f: 1, kind: 'focus', ref: 'material', why: head.text }, true), V({ kind: 'lesson', ref: 'spanish', why: 'y' }, false)], names);
    check(/фокус дня выполнен/.test(hm.text) && /урок «spanish»/.test(hm.text) && !/Над этим и поработаем\./.test(hm.text) && hm.cta.label === 'Открыть урок', `тренер говорит о следующем шаге, когда фокус выполнен: «${hm.text}»`);
    const h2 = K.heroMessage(head, plan.map((x) => V(x, false)), names);
    check(/но сначала повторим ошибки/.test(h2.text) && h2.cta.label === 'Повторить ошибки', `до фокуса — сначала ошибки из партий: «${h2.text}»`);
    const h3 = K.heroMessage(head, plan.map((x) => V(x, x.kind === 'mist')), names);
    check(/поработаем: (пройдём урок|решим задачи)/.test(h3.text), `следующий шаг — сам фокус: «${h3.text}»`);
    const h4 = K.heroMessage(head, plan.map((x) => V(x, true)), names);
    check(!h4.cta && /план выполнен/.test(h4.text), 'план выполнен — без кнопки');
    check(Object.values(['mist', 'rv', 'focus', 'random', 'lesson', 'op', 'opnew', 'drill', 'game', 'daily']).every((k) => K.heroMessage(head, [V({ kind: k, ref: 'a' }, false)], names).cta.label.length <= 17), 'надписи на кнопке короткие');
  }
  const s3 = K.fresh();
  const p3 = K.buildPlan(s3, { ...ctx, prof: K.profile(s3, {}), mistDue: 0, opDue: 0, gamesTotal: 0, lastGameDays: null });
  check(p3.some((x) => x.kind === 'random') && p3.some((x) => x.kind === 'lesson'), 'новичку: урок и задачи своего уровня, чтобы узнать его');
  const n1 = K.todayPlan(s2, ctx, T0).length;
  const day1b = K.todayPlan(s2, { ...ctx, rvDue: 2 }, T0 + 3600e3);
  check(day1b.length === n1 + 1 && day1b[0].kind === 'rv' && K.todayPlan(s2, ctx, T0 + 864e5)[0].kind === 'mist', 'план стоит весь день, новое повторение дописывается, завтра — новый план');

  // Отчёт недели
  const act = P.fresh();
  const wk = K.weekKey(T0);
  check(wk === '2026-12-14' && K.weekKey(new Date('2026-12-20T23:00').getTime()) === '2026-12-14', 'неделя начинается с понедельника');
  for (const [k, pts] of [['2026-12-14', 6], ['2026-12-15', 12], ['2026-12-16', 3], ['2026-12-08', 5]]) act.days[k] = { pts, p: pts, l: 0, g: 0, w: 0, goal: 5 };
  act.hist = [[Math.round(new Date('2026-12-10T12:00').getTime() / 1000), 900], [Math.round(new Date('2026-12-15T12:00').getTime() / 1000), 960]];
  const rep = K.weekReport(act, s2, wk, { prof }, names);
  const txt = rep.insights.map((x) => x.text).join(' ');
  check(rep.cur.active === 3 && rep.prev.active === 1 && /на 2 больше/.test(txt), 'отчёт: дни занятий и сравнение с прошлой неделей');
  check(/вырос на 60: 900 → 960/.test(txt), 'отчёт: рост рейтинга за неделю');
  check(/вторник: 12/.test(txt) && rep.focus?.skill === 'safety', 'отчёт: лучший день и фокус следующей недели');
  check(K.load('{bad').mist && K.load('{"mist":null}').mist, 'испорченные данные не ломают загрузку');
}

console.log('\nОбъяснение решений');
{
  const check = (c, m) => (c ? ok(m) : fail(m));
  // Позиция со скриншота ученика: Фa2-a1 — мат по первой горизонтали.
  const st = C.parseFEN('rn2Nk2/ppp2p1p/8/5b2/1bPP4/4BP2/qP2Q1PP/2KR1B1R b - - 0 1');
  const ex = X.explainLine(st, ['a2a1']);
  const t = ex.mate.text.join('\n');
  check(ex.motif === 'mate1' && /Фa1# — сразу мат/.test(ex.lead) && /последней горизонтали/.test(ex.lead), `мат в 1: «${ex.lead}»`);
  check(/Шах даёт ферзь a1/.test(t) && /b1 — под ударом слона f5 и ферзя a1/.test(t) && /c2 — под ударом слона f5/.test(t) && /d2 — под ударом слона b4/.test(t), 'поля короля: кто держит b1, c2, d2');
  check(/b2, d1 — заняты своими фигурами/.test(t) && /Взять ферзя нечем/.test(t) && /Закрыться на b1 нечем/.test(t), 'свои фигуры, взять нечем, закрыться нечем');
  const arrows = X.mateArrows(ex.mate);
  check(arrows.some((a) => a.from === C.sq('f5') && a.to === C.sq('c2')) && arrows.some((a) => a.check && a.from === C.sq('a1')), 'стрелки карты мата');
  check(X.mateArrows(ex.mate, C.sq('d2')).every((a) => a.to === C.sq('d2') && a.from === C.sq('b4')), 'стрелки одного поля');
  const html = X.toHTML(ex, { wrong: { title: 'Почему не Фe2?', text: 'x' } });
  check(/Почему это мат/.test(html) && /data-sq="c2"/.test(html) && /Почему не Фe2\?/.test(html), 'карточка объяснения');

  // Спёртый мат, двойной шах, защита фигуры, связка блокирующей фигуры
  const sm = X.explainMate(C.parseFEN('6rk/5Npp/8/8/8/8/8/6K1 b - - 0 1'));
  check(sm?.name === 'Спёртый мат' && /От шаха конём закрыться нельзя/.test(sm.block), 'спёртый мат');
  const def = X.explainMate(C.parseFEN('6k1/5pQp/6p1/8/8/8/1B6/6K1 b - - 0 1'));
  check(/защищает слон b2/.test(def.capture) && /вплотную/.test(def.block), `ферзь вплотную под защитой: «${def.capture}»`);
  const pinned = X.explainMate(C.parseFEN('R6k/7p/5r1P/8/8/8/1B6/6K1 b - - 0 1'));
  check(/нельзя: ладья f6 связана/.test(pinned?.block) && /g7 — под ударом пешки h6/.test(pinned.text.join(' ')), `связанная фигура не может закрыться: «${pinned?.block}»`);

  // Мотивы и вариант
  const fork = X.explainLine(C.parseFEN('r3k3/8/8/8/8/8/8/3NK3 w - - 0 1'), ['d1c3']);
  check(fork && !fork.mate, 'ход без мата разбирается');
  const f2 = X.explainLine(C.parseFEN('2r1k3/8/8/1N6/8/8/8/4K3 w - - 0 1'), ['b5d6', 'e8d7', 'd6c8']);
  check(f2.motif === 'fork' && /вилка/.test(f2.lead) && /качество/.test(f2.lead) && f2.steps.at(-1).san === 'Крxc8' && f2.steps[1].note.includes('король уходит'), `вилка: «${f2.lead}»`);
  // Тихий защитный ход в конце варианта не должен выглядеть зевком (Xypt7: 1…Лxd7 2.Сb4 Кd6)
  const blk = X.explainLine(C.makeMove(C.parseFEN('2R2bk1/5pp1/7p/4N3/4n3/1PB1P3/6PK/3r4 w - - 2 31'), V.fromUci(C.parseFEN('2R2bk1/5pp1/7p/4N3/4n3/1PB1P3/6PK/3r4 w - - 2 31'), 'e5d7')), ['d1d7', 'c3b4', 'e4d6']);
  check(/нападает на слона f8/.test(blk.steps[1].note) && /закрывает слона f8/.test(blk.steps[2].note) && /защищён/.test(blk.steps[2].note) && /Кd6: закрывает/.test(blk.lead), `защитный ход объясняется: «${blk.lead}»`);
  // Последнее взятие можно отыграть (01Y2F: 1…exf5 2.Кd6+ Сxd6, а пешка e5 берёт слона): показать ответ и считать итог с ним,
  // вместе с ходом соперника перед задачей (Лxf5 забрала коня) — это качество, а не целая ладья.
  const s01 = C.parseFEN('r3kb1r/pp1q1ppp/4p3/4Pn2/3pN3/2P4P/PP3RP1/R1BQ2K1 w kq - 0 15');
  const rec = X.explainLine(C.makeMove(s01, V.fromUci(s01, 'f2f5')), ['e6f5', 'e4d6', 'f8d6'], { prev: { st: s01, u: 'f2f5' } });
  check(rec.line.join(' ') === 'e6f5 e4d6 f8d6 e5d6' && rec.steps.at(-1).san === 'exd6' && /берёт слона/.test(rec.steps.at(-1).note) && /качество/.test(rec.lead), `ответное взятие в конце варианта: «${rec.lead}» ${rec.line.join(' ')}`);
  const clean = X.explainLine(C.parseFEN('4k3/8/8/8/8/8/3r4/3RK3 w - - 0 1'), ['d1d2']);
  check(clean.line.length === 1 && /выигрываешь ладью/.test(clean.lead), `чистое взятие не дополняется: «${clean.lead}»`);
  const sac = X.explainLine(C.parseFEN('6k1/5ppp/8/8/8/8/1r3PPP/1R1Q2K1 w - - 0 1'), ['d1d8']);
  check(sac.mate?.name === 'Мат по последней горизонтали', 'мат по последней горизонтали ферзём');

  // Каждое объяснение мата в базе задач согласовано с доской: каждое свободное поле кем-то держится,
  // каждая названная фигура действительно бьёт поле, а король действительно не может туда пойти.
  let n = 0, bad = 0, motifs = 0, total = 0;
  for (const p of [...PUZZLE_SETS.filter((s) => !s.study).flatMap((s) => s.puzzles), ...EXTRA_PUZZLES]) {
    let s0 = C.parseFEN(p[1]);
    const mv = p[2].split(' ');
    s0 = C.makeMove(s0, C.legalMoves(s0).find((x) => C.uci(x) === mv[0]));
    const e = X.explainLine(s0, mv.slice(1));
    total++;
    if (e.lead) motifs++;
    if (!e.mate) continue;
    n++;
    const end = e.end, side = end.turn, opp = side === 'w' ? 'b' : 'w';
    const kingMoves = C.legalMoves(end).filter((x) => x.from === e.mate.king);
    for (const s of e.mate.squares) {
      if (kingMoves.some((x) => x.to === s.sq)) bad++;
      if (s.why === 'own') { if (C.colorOf(end.b[s.sq]) !== side) bad++; continue; }
      if (!s.by.length) bad++;
      for (const f of s.by) {
        if (C.colorOf(end.b[f]) !== opp) bad++;
        const b2 = end.b.slice(); b2[e.mate.king] = null; b2[s.sq] = null;
        if (!X.attackers(b2, s.sq, opp).includes(f)) bad++;
      }
    }
  }
  check(n > 250 && bad === 0, `объяснения мата сходятся с доской: ${n} матов, расхождений ${bad}`);
  check(motifs / total > 0.85, `у задач есть объяснение идеи: ${motifs} из ${total}`);

  // Почему не этот ход
  const st2 = C.parseFEN('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1');
  const wrong = C.legalMoves(st2).find((m) => C.uci(m) === 'd1d7');
  const a1 = AI.analyse(C.makeMove(st2, wrong), { depth: 4 });
  const w = X.whyWrong(st2, wrong, a1, ['d1d8']);
  check(/Лd7 не ставит мат/.test(w), `почему не Лd7: «${w}»`);
  const st3 = C.parseFEN('6k1/5ppp/8/8/8/8/q4PPP/3R2K1 w - - 0 1');
  const bl = C.legalMoves(st3).find((m) => C.uci(m) === 'd1d2');
  const w3 = X.whyWrong(st3, bl, AI.analyse(C.makeMove(st3, bl), { depth: 4 }), ['d1d8']);
  check(/забирает ладью|мат/.test(w3), `зевок объясняется: «${w3}»`);
}

console.log(failures ? `\n${failures} ошибок` : '\nВсё в порядке');
process.exit(failures ? 1 : 0);
