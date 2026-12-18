// Объяснение решения простым языком: почему ход лучший, что делает каждый ход варианта, почему мат
// (куда не может уйти король и кто держит каждое поле) и чем плох ход ученика. Всё выводится из позиции
// на доске, без заготовленных текстов под конкретные задачи. Без DOM — проверяется в node.
import * as C from './chess.js';
import * as V from './review.js';

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const NOM = { p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король' };
const ACC = { p: 'пешку', n: 'коня', b: 'слона', r: 'ладью', q: 'ферзя', k: 'короля' };
const GEN = { p: 'пешки', n: 'коня', b: 'слона', r: 'ладьи', q: 'ферзя', k: 'короля' };
const INS = { p: 'пешкой', n: 'конём', b: 'слоном', r: 'ладьёй', q: 'ферзём', k: 'королём' };
const FEM = { r: true, p: true }; // ладья, пешка — женский род
const KN = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const inside = (r, f) => r >= 0 && r < 8 && f >= 0 && f < 8;
const type = (p) => p.toLowerCase();
const enemy = (c) => (c === 'w' ? 'b' : 'w');
const N = C.sqName;

const plural = (n, one, few, many) => {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
};
const movesWord = (n) => `${n} ${plural(n, 'ход', 'хода', 'ходов')}`;
const list = (arr) => (arr.length < 2 ? arr.join('') : `${arr.slice(0, -1).join(', ')} и ${arr[arr.length - 1]}`);
const protects = (arr) => (arr.length > 1 ? 'защищают' : 'защищает');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** «ферзь a1», «слона f5» — фигура с полем в нужном падеже. */
export const pieceAt = (b, i, cases = NOM) => `${cases[type(b[i])]} ${N(i)}`;

/** Все фигуры цвета by, которые бьют поле i (с учётом заслонов на доске b). */
export function attackers(b, i, by) {
  const r = i >> 3, f = i & 7, out = [];
  const own = (p) => p && C.colorOf(p) === by;
  const pr = r + (by === 'w' ? 1 : -1);
  for (const df of [-1, 1]) if (inside(pr, f + df) && own(b[pr * 8 + f + df]) && type(b[pr * 8 + f + df]) === 'p') out.push(pr * 8 + f + df);
  for (const [dr, df] of KN) { const j = (r + dr) * 8 + f + df; if (inside(r + dr, f + df) && own(b[j]) && type(b[j]) === 'n') out.push(j); }
  for (const [dr, df] of [...DIAG, ...ORTH]) { const j = (r + dr) * 8 + f + df; if (inside(r + dr, f + df) && own(b[j]) && type(b[j]) === 'k') out.push(j); }
  for (const [dirs, kind] of [[DIAG, 'b'], [ORTH, 'r']]) {
    for (const [dr, df] of dirs) {
      let rr = r + dr, ff = f + df;
      while (inside(rr, ff)) {
        const p = b[rr * 8 + ff];
        if (p) { if (own(p) && (type(p) === kind || type(p) === 'q')) out.push(rr * 8 + ff); break; }
        rr += dr; ff += df;
      }
    }
  }
  return out;
}

/** Поля, которые бьёт фигура на поле i (без учёта связок). */
export function attacksFrom(b, i) {
  const p = b[i], c = C.colorOf(p), t = type(p), r = i >> 3, f = i & 7, out = [];
  if (t === 'p') { const dr = c === 'w' ? -1 : 1; for (const df of [-1, 1]) if (inside(r + dr, f + df)) out.push((r + dr) * 8 + f + df); return out; }
  if (t === 'n' || t === 'k') {
    for (const [dr, df] of t === 'n' ? KN : [...DIAG, ...ORTH]) if (inside(r + dr, f + df)) out.push((r + dr) * 8 + f + df);
    return out;
  }
  const dirs = t === 'b' ? DIAG : t === 'r' ? ORTH : [...DIAG, ...ORTH];
  for (const [dr, df] of dirs) {
    let rr = r + dr, ff = f + df;
    while (inside(rr, ff)) { out.push(rr * 8 + ff); if (b[rr * 8 + ff]) break; rr += dr; ff += df; }
  }
  return out;
}

const kingOf = (b, c) => b.indexOf(c === 'w' ? 'K' : 'k');
const checkers = (st) => { const k = kingOf(st.b, st.turn); return k < 0 ? [] : attackers(st.b, k, enemy(st.turn)); };

// Поля между двумя клетками на одной линии (не включая их)
function between(a, b) {
  const dr = Math.sign((b >> 3) - (a >> 3)), df = Math.sign((b & 7) - (a & 7));
  const out = [];
  let r = (a >> 3) + dr, f = (a & 7) + df;
  while (r * 8 + f !== b) { out.push(r * 8 + f); r += dr; f += df; }
  return out;
}

/**
 * Почему в позиции st (ход стороны, которой поставлен мат) — мат. Возвращает разбор:
 * { king, checkers, squares: [{sq, why: 'own'|'attacked'|'defended', by: [поля]}], capture, block, pattern, text: [строки] }
 */
export function explainMate(st) {
  if (C.status(st) !== 'mate') return null;
  const side = st.turn, opp = enemy(side), b = st.b;
  const k = kingOf(b, side);
  const chk = checkers(st);
  // Поля вокруг короля. Король «прозрачен» для дальнобойных фигур: отступить вдоль линии шаха нельзя.
  const noKing = b.slice(); noKing[k] = null;
  const squares = [];
  for (const [dr, df] of [...DIAG, ...ORTH]) {
    const r = (k >> 3) + dr, f = (k & 7) + df;
    if (!inside(r, f)) continue;
    const i = r * 8 + f, p = b[i];
    if (p && C.colorOf(p) === side) { squares.push({ sq: i, why: 'own' }); continue; }
    if (chk.length === 1 && i === chk[0]) continue; // взять фигуру, дающую шах, — отдельной строкой ниже
    const tmp = noKing.slice(); tmp[i] = null;
    const by = attackers(tmp, i, opp);
    squares.push({ sq: i, why: p ? 'defended' : 'attacked', by });
  }
  squares.sort((x, y) => (x.sq & 7) - (y.sq & 7) || (y.sq >> 3) - (x.sq >> 3));
  const text = [];
  const ch = chk[0];
  const double = chk.length > 1;
  // Название мата
  let pattern = null;
  const homeRank = side === 'w' ? 7 : 0;
  if (double) pattern = 'double';
  else if (type(b[ch]) === 'n' && squares.every((s) => s.why === 'own')) pattern = 'smothered';
  else if ((k >> 3) === homeRank && (ch >> 3) === homeRank && 'rq'.includes(type(b[ch]))) pattern = 'backrank';
  const PATTERN = { double: 'Двойной шах и мат', smothered: 'Спёртый мат', backrank: 'Мат по последней горизонтали' };

  text.push(double
    ? `Шах дают сразу две фигуры: ${pieceAt(b, chk[0])} и ${pieceAt(b, chk[1])}. От двойного шаха нельзя закрыться и нельзя взять обе фигуры сразу — остаётся только уйти королём.`
    : `Шах даёт ${pieceAt(b, ch)}.`);

  // Куда не может уйти король
  const kingName = `${side === 'w' ? 'Белому' : 'Чёрному'} королю ${N(k)}`;
  if (!squares.length) text.push(`${kingName} некуда отступить.`);
  else {
    const lines = [];
    const own = squares.filter((s) => s.why === 'own').map((s) => N(s.sq));
    // по полям, бьющим одними и теми же фигурами, — одной строкой
    const groups = new Map();
    for (const s of squares.filter((x) => x.why !== 'own')) {
      const key = s.by.slice().sort((x, y) => x - y).join(',') + s.why;
      if (!groups.has(key)) groups.set(key, { sqs: [], s });
      groups.get(key).sqs.push(s.sq);
    }
    for (const { sqs, s } of groups.values()) {
      const who = list(s.by.map((i) => pieceAt(b, i, GEN)));
      if (s.why === 'defended') {
        for (const q of sqs) lines.push(`${N(q)} — взять ${ACC[type(b[q])]} нельзя: ${FEM[type(b[q])] ? 'её' : 'его'} ${protects(s.by)} ${list(s.by.map((i) => pieceAt(b, i)))}`);
      } else lines.push(`${sqs.map(N).join(', ')} — под ударом ${who}`);
    }
    if (own.length) lines.push(`${own.join(', ')} — ${own.length > 1 ? 'заняты своими фигурами' : 'занято своей фигурой'}`);
    text.push(`${kingName} некуда уйти:`);
    text.push(...lines.map((l) => `• ${l}`));
  }

  // Взять фигуру, которая даёт шах, и закрыться
  let capture = null, block = null;
  if (!double) {
    const tn = ACC[type(b[ch])];
    const takers = attackers(b, ch, side).filter((i) => i !== k);
    const kingNear = attackers(b, ch, side).includes(k);
    const tmp = b.slice(); tmp[k] = null; tmp[ch] = b[k];
    const guard = attackers(tmp, ch, opp);
    const parts = [];
    if (kingNear && guard.length) parts.push(`Король не может взять ${tn}: ${FEM[type(b[ch])] ? 'её' : 'его'} ${protects(guard)} ${list(guard.map((i) => pieceAt(b, i)))}.`);
    if (takers.length) parts.push(`${cap(list(takers.map((i) => pieceAt(b, i))))} ${takers.length > 1 ? 'могли бы взять' : 'мог' + (FEM[type(b[takers[0]])] ? 'ла' : '') + ' бы взять'} ${tn}, но ${takers.length > 1 ? 'они связаны' : FEM[type(b[takers[0]])] ? 'она связана' : 'он связан'} — ход открыл бы своего короля.`);
    if (!kingNear && !takers.length) parts.push(`Взять ${tn} нечем.`);
    capture = parts.join(' ');
    const t = type(b[ch]);
    const gap = 'n' === t || 'p' === t ? [] : between(k, ch);
    if (t === 'n') block = 'От шаха конём закрыться нельзя.';
    else if (!gap.length) block = `${cap(NOM[t])} стоит вплотную к королю — закрыться нельзя.`;
    else {
      // кто мог бы встать на линию шаха, но не может (связан)
      const could = new Set();
      for (const g of gap) {
        for (const i of attackers(b, g, side)) if (i !== k && type(b[i]) !== 'p') could.add(i);
        // пешка закрывает ходом вперёд, а не взятием
        const dir = side === 'w' ? 8 : -8;
        for (const i of [g + dir, g + 2 * dir]) {
          if (i < 0 || i > 63 || !b[i] || b[i] !== (side === 'w' ? 'P' : 'p')) continue;
          if (i === g + 2 * dir && (b[g + dir] || (i >> 3) !== (side === 'w' ? 6 : 1))) continue;
          could.add(i);
        }
      }
      const where = gap.map(N).join(', ');
      block = could.size
        ? `Закрыться на ${where} нельзя: ${list([...could].map((i) => pieceAt(b, i)))} ${could.size > 1 ? 'связаны' : 'связан' + (FEM[type(b[[...could][0]])] ? 'а' : '')}.`
        : `Закрыться на ${where} нечем.`;
    }
    text.push(`${capture} ${block}`);
  }
  return { king: k, checkers: chk, squares, capture, block, pattern, name: PATTERN[pattern] || null, text };
}

// ---------- Что делает ход ----------
// Фигуры соперника, на которые нападает фигура на поле i (вилка: две и больше ценные цели).
function targetsOf(b, i) {
  const me = C.colorOf(b[i]), v = VAL[type(b[i])];
  return attacksFrom(b, i).filter((j) => {
    const p = b[j];
    if (!p || C.colorOf(p) === me) return false;
    const t = type(p);
    if (t === 'k') return true;
    if (VAL[t] > v) return true;
    return VAL[t] >= 3 && !attackers(b, j, enemy(me)).length; // незащищённая фигура
  });
}

// Связка: дальнобойная фигура на поле i бьёт фигуру соперника, за которой стоит король или более ценная.
function pinOf(b, i) {
  const t = type(b[i]), me = C.colorOf(b[i]);
  if (!'brq'.includes(t)) return null;
  const dirs = t === 'b' ? DIAG : t === 'r' ? ORTH : [...DIAG, ...ORTH];
  for (const [dr, df] of dirs) {
    let r = (i >> 3) + dr, f = (i & 7) + df, first = -1;
    while (inside(r, f)) {
      const j = r * 8 + f, p = b[j];
      if (p) {
        if (C.colorOf(p) === me) break;
        if (first < 0) { first = j; if (type(p) === 'k') break; }
        else {
          const a = type(b[first]), z = type(p);
          if (VAL[a] >= 3 && (z === 'k' || VAL[z] > VAL[a])) return { pinned: first, behind: j };
          break;
        }
      }
      r += dr; f += df;
    }
  }
  return null;
}

// Линейный удар: дальнобойная фигура на поле i шахует, а за королём на той же линии стоит фигура соперника.
function skewerOf(b, i) {
  const t = type(b[i]), me = C.colorOf(b[i]);
  if (!'brq'.includes(t)) return null;
  const k = kingOf(b, enemy(me));
  const dr = Math.sign((k >> 3) - (i >> 3)), df = Math.sign((k & 7) - (i & 7));
  let r = (k >> 3) + dr, f = (k & 7) + df;
  while (inside(r, f)) {
    const p = b[r * 8 + f];
    if (p) return C.colorOf(p) !== me && VAL[type(p)] >= 3 ? r * 8 + f : null;
    r += dr; f += df;
  }
  return null;
}

// Вскрытое нападение: ход освободил линию, и другая своя дальнобойная фигура теперь бьёт ценную цель.
function discoveredOf(before, after, m) {
  const me = C.colorOf(m.piece);
  for (const j of attackers(after.b, m.from, me)) {
    if (j === m.to || !'brq'.includes(type(after.b[j]))) continue;
    const dr = Math.sign((m.from >> 3) - (j >> 3)), df = Math.sign((m.from & 7) - (j & 7));
    let r = (m.from >> 3) + dr, f = (m.from & 7) + df;
    while (inside(r, f)) {
      const p = after.b[r * 8 + f];
      if (p) {
        const tt = type(p);
        if (C.colorOf(p) !== me && tt !== 'k' && (VAL[tt] > VAL[type(after.b[j])] || (VAL[tt] >= 3 && !attackers(after.b, r * 8 + f, enemy(me)).length))) return { by: j, target: r * 8 + f };
        break;
      }
      r += dr; f += df;
    }
  }
  return null;
}

// Угроза мата: если бы снова ходила та же сторона — есть ли мат в один ход.
function mateThreat(st, me) {
  const s = { ...st, turn: me, ep: -1 };
  if (C.inCheck(s, enemy(me))) return null;
  for (const m of C.legalMoves(s)) if (C.status(C.makeMove(s, m)) === 'mate') return m;
  return null;
}

// Фигуру на поле sq можно выгодно взять: её бьют, а защиты нет, или бьёт более дешёвая фигура, или нападающих больше.
function enPrise(b, sq) {
  const p = b[sq];
  if (!p || type(p) === 'k') return false;
  const c = C.colorOf(p), att = attackers(b, sq, enemy(c));
  if (!att.length) return false;
  const def = attackers(b, sq, c);
  return !def.length || Math.min(...att.map((i) => VAL[type(b[i])])) < VAL[type(p)] || att.length > def.length;
}

const mineOf = (b, c) => b.map((p, i) => (p && C.colorOf(p) === c && type(p) !== 'k' ? i : -1)).filter((i) => i >= 0);
const defendedBy = (b, i) => `${FEM[type(b[i])] ? 'защищена' : 'защищён'} ${list(attackers(b, i, C.colorOf(b[i])).map((j) => pieceAt(b, j, INS)))}`;

/**
 * Пометка к одному ходу варианта: { tags: [...], note: 'текст', idea: 'объяснение идеи' }.
 * mine — ход ученика (атакующей стороны). next — следующий ход варианта (для «жертвы» и «размена»).
 */
export function moveNote(st, m, mine, next = null, next2 = null) {
  const after = C.makeMove(st, m);
  const s = C.status(after);
  const t = type(m.piece), tags = [], parts = [];
  const tn = m.captured ? type(m.captured) : null;
  let idea = '';
  const add = (tag, text, why = '') => { tags.push(tag); if (text) parts.push(text); if (why && !idea) idea = why; };
  if (mine) {
    const chk = checkers(after);
    const recaptured = !!(next && next.captured && next.to === m.to);
    // размен: соперник взял, а мы сразу забрали обратно не меньшую фигуру — это не жертва
    const traded = recaptured && next2 && next2.captured && next2.to === m.to && VAL[type(next2.captured)] >= VAL[t];
    if (s === 'mate') add('mate', 'мат');
    if (m.promo) add('promo', `пешка превращается в ${ACC[type(m.promo)]}`, `пешка проходит в ${ACC[type(m.promo)] === 'ферзя' ? 'ферзи' : ACC[type(m.promo)]}`);
    if (tn) add('capture', `забирает ${ACC[tn]}`);
    const sac = s !== 'mate' && recaptured && !traded && !m.promo && VAL[t] >= 3 && VAL[t] > (tn ? VAL[tn] : 0);
    if (sac) add('sacrifice', `жертва ${GEN[t]}`, `жертва ${GEN[t]}: соперник вынужден взять, и это раскрывает его позицию`);
    if (s !== 'mate') {
      if (chk.length > 1) add('double', 'двойной шах', 'двойной шах: от него можно только уйти королём');
      else if (chk.length === 1 && chk[0] !== m.to && !m.castle) add('discovered', `вскрытый шах ${pieceAt(after.b, chk[0], INS)}`, `вскрытый шах: ход открыл линию для ${pieceAt(after.b, chk[0], GEN)}, и пока соперник спасается от шаха, ${NOM[t]} делает своё дело`);
      else if (s === 'check') add('check', 'шах');
    }
    if (s !== 'mate' && !sac) {
      const tg = targetsOf(after.b, m.to);
      const sk = s === 'check' && chk[0] === m.to ? skewerOf(after.b, m.to) : null;
      const pin = s === 'check' ? null : pinOf(after.b, m.to);
      const disc = chk.some((j) => j !== m.to) ? null : discoveredOf(st, after, m);
      if (recaptured) { /* фигуру сразу забирают — ни вилки, ни связки она уже не держит */ } else if (tg.length >= 2) {
        const what = list(tg.map((j) => ACC[type(after.b[j])]));
        add('fork', `вилка: нападает на ${what}`, `вилка: ${NOM[t]} нападает сразу на ${what}, и соперник не может спасти всё`);
      } else if (sk != null) {
        add('skewer', `линейный удар: за королём ${pieceAt(after.b, sk)}`, `линейный удар: король обязан уйти с линии, и ${pieceAt(after.b, sk)} за ним остаётся под боем`);
      } else if (pin) {
        const a = type(after.b[pin.pinned]), z = type(after.b[pin.behind]);
        const txt = z === 'k' ? `связка: ${pieceAt(after.b, pin.pinned)} не может уйти — за ${FEM[a] ? 'ней' : 'ним'} король`
          : `связка: за ${INS[a]} ${N(pin.pinned)} стоит ${NOM[z]}`;
        add('pin', txt, txt);
      } else if (disc) {
        const txt = `вскрытое нападение: ход открыл линию, и ${pieceAt(after.b, disc.by)} нападает на ${pieceAt(after.b, disc.target, ACC)}`;
        add('discAttack', txt, txt);
      }
      const r7 = (m.to >> 3) === (st.turn === 'w' ? 1 : 6);
      if (t === 'p' && r7 && !tags.length) add('push', 'пешка в шаге от превращения', 'пешка подходит к полю превращения, и остановить её уже нельзя');
      if (s === 'none' && !tn) {
        const th = mateThreat(after, st.turn);
        if (th) { const ms = V.san({ ...after, turn: st.turn, ep: -1 }, th); add('threat', `угрожает матом ${ms}`, `тихий ход с угрозой мата ${ms}`); }
      }
    }
    if (tn && !recaptured && !tags.some((g) => ['sacrifice', 'mate'].includes(g)) && !idea) idea = `${ACC[tn]} можно просто забрать`;
    // Тихий ход без тактики: что он делает. Иначе ход вроде «Кd6» под боем слона выглядит как зевок.
    if (s !== 'mate' && !recaptured) {
      const me = st.turn;
      const saved = mineOf(st.b, me).filter((i) => i !== m.from && enPrise(st.b, i) && !enPrise(after.b, i));
      const blocked = saved.filter((i) => attackers(st.b, i, enemy(me)).some((a) => 'brq'.includes(type(st.b[a])) && between(a, i).includes(m.to)));
      if (blocked.length) add('block', `закрывает ${list(blocked.map((i) => pieceAt(after.b, i, ACC)))}`);
      else if (!tn && !tags.length && enPrise(st.b, m.from) && !enPrise(after.b, m.to)) add('escape', 'уходит из-под удара');
      const tg = targetsOf(after.b, m.to).filter((j) => type(after.b[j]) !== 'k');
      if (tg.length === 1 && !tags.some((g) => g !== 'block' && g !== 'capture')) add('attack', `нападает на ${pieceAt(after.b, tg[0], ACC)}`);
      if (attackers(after.b, m.to, enemy(me)).length && attackers(after.b, m.to, me).length && !enPrise(after.b, m.to)) add('defended', defendedBy(after.b, m.to));
    }
  } else {
    const n = C.legalMoves(st).length;
    const wasCheck = C.inCheck(st);
    if (tn) parts.push(`берёт ${ACC[tn]}`);
    else if (wasCheck && t === 'k') parts.push('король уходит от шаха');
    else if (wasCheck) parts.push('закрывается от шаха');
    // Ответ соперника с угрозой: на что он нападает
    if (s !== 'mate') {
      const me = enemy(st.turn);
      const hit = mineOf(after.b, me).filter((i) => enPrise(after.b, i) && !enPrise(st.b, i) && attacksFrom(after.b, m.to).includes(i));
      if (hit.length) parts.push(`нападает на ${list(hit.map((i) => pieceAt(after.b, i, ACC)))}`);
    }
    if (n === 1) { tags.push('forced'); parts.push('единственный ход'); }
    if (s === 'check') parts.push('шах');
  }
  return { tags, note: parts.join(', '), idea };
}

/**
 * Разбор решения. st — позиция, где ходит ученик; line — ходы UCI (ученик, соперник, ученик…).
 * opts.endEval — оценка конечной позиции движком { s, m } за сторону, которая там ходит (необязательно);
 * opts.cp — готовая оценка за ученика в сотых пешки (вместо endEval).
 * Возвращает { lead, steps: [{ san, num, mine, note, tags }], mate: explainMate|null, motif, end }.
 */
export function explainLine(st, line, opts = {}) {
  const me = st.turn;
  const moves = [];
  let s = st;
  for (const u of line) {
    const m = V.fromUci(s, u);
    if (!m) break;
    moves.push({ st: s, m });
    s = C.makeMove(s, m);
  }
  if (!moves.length) return null;
  // Вариант кончается взятием ученика, а взявшую фигуру можно выгодно забрать (Сxd6, а пешка e5 берёт слона):
  // покажем это ответное взятие, иначе кажется, что фигура выиграна даром, а итог считается неверно.
  const last = moves.at(-1).m;
  if (moves.at(-1).st.turn === me && last.captured && !['mate', 'stalemate'].includes(C.status(s)) && enPrise(s.b, last.to)) {
    const back = C.legalMoves(s).filter((x) => x.to === last.to)
      .sort((a, b) => VAL[type(a.piece)] - VAL[type(b.piece)])[0];
    if (back) { moves.push({ st: s, m: back }); s = C.makeMove(s, back); }
  }
  const full = moves.map(({ m }) => C.uci(m));
  const end = s;
  const blackFirst = st.turn === 'b';
  const steps = moves.map(({ st: p, m }, k) => {
    const mine = p.turn === me;
    const { note, tags, idea } = moveNote(p, m, mine, moves[k + 1]?.m || null, moves[k + 2]?.m || null);
    const num = Math.floor((k + (blackFirst ? 1 : 0)) / 2) + 1;
    return { san: V.san(p, m), num: p.turn === 'w' ? `${num}.` : `${num}…`, mine, note, tags, idea, from: m.from, to: m.to };
  });
  const isMate = C.status(end) === 'mate' && end.turn !== me;
  const mate = isMate ? explainMate(end) : null;
  const myMoves = steps.filter((x) => x.mine);
  const n = myMoves.length;
  const first = steps[0];
  const lead = [];
  const KEY = ['fork', 'skewer', 'pin', 'discAttack', 'double', 'discovered', 'sacrifice', 'threat', 'promo', 'push'];
  const key = myMoves.find((x) => x.tags.some((g) => KEY.includes(g)) && x.idea);
  const motif = isMate ? (n === 1 ? 'mate1' : 'mateN') : key ? KEY.find((g) => key.tags.includes(g)) : first.idea ? 'capture' : null;
  if (isMate) {
    if (n === 1) lead.push(`${first.san} — сразу мат.`);
    else {
      lead.push(`${first.san} ведёт к форсированному мату в ${movesWord(n)}.`);
      if (key) lead.push(`${key === first ? 'Идея' : `Главный ход — ${key.san}`}: ${key.idea}.`);
      const allChecks = myMoves.slice(0, -1).every((x) => x.tags.some((g) => ['check', 'double', 'discovered'].includes(g)));
      const forced = steps.filter((x) => !x.mine).every((x) => x.tags.includes('forced'));
      if (allChecks) lead.push(forced ? 'Каждый ход — с шахом, и у соперника всякий раз единственный ответ.' : 'Каждый ход — с шахом, поэтому соперник не успевает защититься.');
      else if (forced) lead.push('У соперника каждый раз единственный ответ.');
    }
    if (mate.name) lead.push(`${mate.name}.`);
  } else {
    if (key) lead.push(key === first ? `${cap(first.san)} — ${key.idea}.` : `Главный ход — ${key.san}: ${key.idea}.`);
    else if (first.idea) lead.push(`${first.san}: ${first.idea}.`);
    // Защитный ответ ученика дальше по варианту — сказать прямо, чтобы ход не казался зевком
    const k2 = steps.findIndex((x, k) => k > 0 && x.mine && x.tags.some((g) => g === 'block' || g === 'escape'));
    if (k2 > 0 && !steps[k2 - 1].mine) lead.push(`На ${steps[k2 - 1].san} — ${steps[k2].san}: ${steps[k2].note}.`);
    // opts.prev = { st, u } — ход соперника перед задачей; если он что-то взял, это тоже входит в итог
    // (Лxf5 забрала коня, exf5 забирает ладью: чёрные выигрывают ладью за коня, а не целую ладью).
    const pm = opts.prev && V.fromUci(opts.prev.st, opts.prev.u);
    const net = pm?.captured ? V.playLine(opts.prev.st, [opts.prev.u, ...full], me, full.length + 1) : V.playLine(st, full, me, full.length);
    const promo = myMoves.find((x) => x.tags.includes('promo'));
    if (net.won === 'r' && 'nb'.includes(net.lost || '-') && net.net === 200) lead.push('Итог: ты выигрываешь качество — ладью за лёгкую фигуру.');
    else if (net.net >= 200 && net.won) lead.push(`Итог: ты выигрываешь ${ACC[net.won]}${net.lost ? ` за ${ACC[net.lost]}` : ''}.`);
    else if (net.net >= 100 && net.won === 'p') lead.push('Итог: ты выигрываешь пешку.');
    else if (promo && net.net >= 0) lead.push(`Итог: у тебя появляется ${type(promo.san.slice(-1)) === 'ф' ? 'новый ферзь' : 'новая фигура'}.`);
    else if (opts.cp != null) lead.push(`Итог: ${V.standing(opts.cp)}.`);
    else if (opts.endEval) {
      const cp = V.povCp(opts.endEval) * (end.turn === me ? 1 : -1);
      lead.push(`Итог: ${V.standing(cp)}.`);
    }
  }
  return { lead: lead.join(' '), steps, mate, motif, end, line: full };
}

export function whyWrong(st, m, a1, best = []) {
  const me = st.turn;
  const after = C.makeMove(st, m);
  const mv = V.san(st, m);
  const s = C.status(after);
  if (s === 'stalemate') return `После ${mv} у соперника нет ходов, но и шаха нет — это пат, ничья вместо победы.`;
  if (s === 'mate') return '';
  const pv = a1?.pv || [];
  const reply = pv.length ? V.sanLine(after, pv, 1) : '';
  if (a1?.mate > 0) {
    const k = a1.mate;
    return k === 1 ? `После ${mv} соперник сам ставит мат: ${reply}.` : `После ${mv} у соперника мат в ${movesWord(k)}: ${V.sanLine(after, pv, 2 * k - 1)}.`;
  }
  const played = V.playLine(st, [C.uci(m), ...pv], me, 9);
  if (played.net <= -200 && played.lost) {
    return played.lostAt === 1 && reply ? `После ${mv} соперник отвечает ${reply} и забирает ${ACC[played.lost]}.`
      : `После ${mv} соперник выигрывает ${ACC[played.lost]}: ${played.sans.slice(1, Math.max(2, played.lostAt + 1)).join(' ')}.`;
  }
  const bestEnd = (() => { let x = st; for (const u of best) { const mm = V.fromUci(x, u); if (!mm) break; x = C.makeMove(x, mm); } return x; })();
  const bestMate = best.length && C.status(bestEnd) === 'mate';
  const bp = best.length ? V.playLine(st, best, me, best.length) : null;
  const cp = a1 && a1.score != null ? -V.povCp({ s: a1.score, m: a1.mate }) : null;
  const tail = cp == null ? '' : ` Оценка после этого: ${V.standing(cp)}.`;
  if (bestMate) return `${mv} не ставит мат${reply ? `: соперник отвечает ${reply} и защищается` : ''}.${tail}`;
  if (bp && bp.net >= 200 && bp.won && played.net < bp.net - 100) return `После ${mv} ${ACC[bp.won]} уже не выиграть${reply ? `: соперник отвечает ${reply}` : ''}.${tail}`;
  return reply ? `После ${mv} соперник отвечает ${reply}, и преимущество упущено.${tail}` : `${mv} упускает преимущество.${tail}`;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * Карточка объяснения (HTML-строка). ex — результат explainLine; opts.wrong — «почему не мой ход»
 * ({ title, text }); opts.title — заголовок; opts.extra — дополнительный абзац (уже готовый HTML).
 */
/** Кнопки проигрывания варианта на доске (обработчики вешает интерфейс). */
export const LINE_CONTROLS = '<div class="line-play"><button class="btn ghost" data-lp="play">Показать на доске</button><button class="btn ghost" data-lp="back" hidden>Вернуть позицию</button></div>';

export function toHTML(ex, opts = {}) {
  if (!ex) return '';
  const steps = ex.steps.map((x, k) => `<li class="${x.mine ? 'mine' : 'opp'}" data-k="${k}"><b>${esc(k === 0 || x.num.endsWith('.') ? x.num + ' ' : '')}${esc(x.san)}</b>${x.note ? ` <span>${esc(x.note)}</span>` : ''}</li>`).join('');
  let mate = '';
  if (ex.mate) {
    const [head, ...rest] = ex.mate.text;
    const items = rest.filter((l) => l.startsWith('• '));
    const other = rest.filter((l) => !l.startsWith('• '));
    const intro = other.filter((l) => l.endsWith(':'));
    const tail = other.filter((l) => !l.endsWith(':'));
    mate = `<div class="ex-mate"><p><b>Почему это мат.</b> ${esc(head)} ${esc(intro.join(' '))}</p>
      ${items.length ? `<ul class="ex-sq">${items.map((l) => { const [sq, why] = l.slice(2).split(' — '); return `<li data-sq="${esc(sq)}"><b>${esc(sq)}</b> ${esc(why)}</li>`; }).join('')}</ul>` : ''}
      ${tail.length ? `<p>${esc(tail.join(' '))}</p>` : ''}</div>`;
  }
  return `<div class="card ex-card">
    <h3 class="ex-title">${esc(opts.title || 'Почему этот ход лучший')}</h3>
    ${ex.lead ? `<p class="ex-lead">${esc(ex.lead)}</p>` : ''}
    ${ex.steps.length > 1 ? `<ol class="ex-line">${steps}</ol>${opts.play ? LINE_CONTROLS : ''}` : ''}
    ${mate}
    ${opts.wrong ? `<p class="ex-wrong"><b>${esc(opts.wrong.title)}</b> ${esc(opts.wrong.text)}</p>` : ''}
    ${opts.extra || ''}
  </div>`;
}

/** Стрелки «кто держит поле» для карты мата: [{ from, to }] без повторов. */
export function mateArrows(mate, only = null) {
  if (!mate) return [];
  const out = [];
  for (const s of mate.squares) {
    if (s.why === 'own' || (only != null && ![].concat(only).includes(s.sq))) continue;
    for (const f of s.by) out.push({ from: f, to: s.sq });
  }
  for (const c of mate.checkers) if (only == null) out.push({ from: c, to: mate.king, check: true });
  return out;
}
