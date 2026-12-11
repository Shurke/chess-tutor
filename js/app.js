import * as C from './chess.js';
import { SECTIONS, ALL_LESSONS } from './lessons.js';
import { PUZZLE_SETS, EXTRA_PUZZLES } from './puzzles.js';
import * as R from './rating.js';

const $ = (s) => document.querySelector(s);
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const VS15 = '︎'; // просим iOS рисовать символ, а не эмодзи

// ---------------- Прогресс ----------------
const PKEY = 'chess-tutor-progress';
let progress = JSON.parse(localStorage.getItem(PKEY) || '{}');
const saveProgress = () => localStorage.setItem(PKEY, JSON.stringify(progress));
const OKEY = 'chess-tutor-open-sections';
let openSections = JSON.parse(localStorage.getItem(OKEY) || '{}');

// ---------------- Модальное окно ----------------
function ask(title, options) {
  return new Promise((resolve) => {
    $('#modal-title').textContent = title;
    const box = $('#modal-options');
    box.innerHTML = '';
    for (const o of options) {
      const b = document.createElement('button');
      b.innerHTML = o.label;
      if (o.cls) b.className = o.cls;
      b.onclick = () => { $('#modal').hidden = true; resolve(o.value); };
      box.append(b);
    }
    $('#modal').hidden = false;
  });
}

// ---------------- Доска ----------------
class Board {
  constructor(el, opts = {}) {
    this.el = el;
    this.opts = opts;
    this.sel = null;
    this.flip = false;
    this.cells = [];
    for (let k = 0; k < 64; k++) {
      const d = document.createElement('div');
      d.addEventListener('click', () => this.tap(this.flip ? 63 - k : k));
      el.append(d);
      this.cells.push(d);
    }
  }

  set(st, extra = {}) {
    this.st = st;
    this.last = extra.last ?? null;
    this.stars = extra.stars ?? new Set();
    this.marks = extra.marks ?? {};
    this.interactive = extra.interactive ?? true;
    this.sel = null;
    this.moves = this.interactive && st ? C.legalMoves(st) : [];
    this.render();
  }

  mark(name, cls, ms) {
    this.marks = { ...this.marks, [C.sq(name)]: cls };
    this.render();
    if (ms) setTimeout(() => { delete this.marks[C.sq(name)]; this.render(); }, ms);
  }

  shake() {
    this.el.classList.remove('shake');
    void this.el.offsetWidth;
    this.el.classList.add('shake');
  }

  async tap(i) {
    if (this.opts.onSquare) return this.opts.onSquare(i);
    if (!this.interactive || !this.st) return;
    if (this.sel !== null) {
      const cands = this.moves.filter((m) => m.from === this.sel && m.to === i);
      if (cands.length) {
        let m = cands[0];
        if (cands.length > 1) {
          const white = this.st.turn === 'w';
          const pr = await ask('Превратить пешку в…', ['q', 'r', 'b', 'n'].map((p) => ({
            label: `<span class="piece ${white ? 'w' : 'b'}" style="font-size:40px">${GLYPH[p]}${VS15}</span>`,
            value: white ? p.toUpperCase() : p,
          })));
          m = cands.find((c) => c.promo === pr);
        }
        this.sel = null;
        this.render();
        this.opts.onMove?.(m);
        return;
      }
    }
    const p = this.st.b[i];
    this.sel = p && C.colorOf(p) === this.st.turn && this.sel !== i ? i : null;
    this.render();
  }

  render() {
    const st = this.st;
    const targets = new Set(this.sel === null ? [] : this.moves.filter((m) => m.from === this.sel).map((m) => m.to));
    const checkSq = st && C.inCheck(st) ? st.b.indexOf(st.turn === 'w' ? 'K' : 'k') : -1;
    for (let k = 0; k < 64; k++) {
      const i = this.flip ? 63 - k : k;
      const r = i >> 3, f = i & 7;
      const cls = ['sq', (r + f) % 2 ? 'd' : 'l'];
      if (this.last && (this.last.from === i || this.last.to === i)) cls.push('last');
      if (this.sel === i) cls.push('sel');
      if (i === checkSq) cls.push('check');
      if (this.marks[i]) cls.push(this.marks[i]);
      const cell = this.cells[k];
      cell.className = cls.join(' ');
      let html = '';
      const p = st?.b[i];
      if (p) html += `<span class="piece ${C.colorOf(p)}">${GLYPH[p.toLowerCase()]}${VS15}</span>`;
      else if (this.stars.has(C.sqName(i))) html += '<span class="star">★</span>';
      if (targets.has(i)) html += p ? '<span class="ring"></span>' : '<span class="dot"></span>';
      const bottom = this.flip ? r === 0 : r === 7;
      const left = this.flip ? f === 7 : f === 0;
      if (bottom) html += `<span class="coord f">${'abcdefgh'[f]}</span>`;
      if (left) html += `<span class="coord r">${8 - r}</span>`;
      cell.innerHTML = html;
    }
  }
}

// ---------------- Главная ----------------
function renderHome() {
  const total = ALL_LESSONS.length;
  const done = ALL_LESSONS.filter((l) => progress[l.id]).length;
  const nextL = ALL_LESSONS.find((l) => !progress[l.id]);
  $('#lessons-sub').textContent = !done ? 'С нуля: доска, фигуры, правила'
    : `Пройдено ${done} из ${total}` + (nextL ? ` · дальше: ${nextL.title}` : ' · все пройдены 🏆');
  const pz = totalSolved();
  const due = dueIds().length;
  $('#puzzles-sub').textContent = (pz ? `Решено ${pz} из ${TOTAL_PZ}` : 'Тренируй глаз: найди лучший ход')
    + (rating.n ? ` · рейтинг ${ratingText()}` : '') + (due ? ` · к повторению: ${due}` : '');
}

// ---------------- Список уроков ----------------
function renderLessons() {
  const total = ALL_LESSONS.length;
  const done = ALL_LESSONS.filter((l) => progress[l.id]).length;
  $('#progress-count').textContent = `${done}/${total}`;
  $('#progress-bar').style.width = `${(done / total) * 100}%`;
  const nextIdx = SECTIONS.findIndex((s) => s.lessons.some((l) => !progress[l.id]));
  $('#sections').innerHTML = SECTIONS.map((s, si) => {
    const sd = s.lessons.filter((l) => progress[l.id]).length;
    const open = s.title in openSections ? openSections[s.title] : si === nextIdx;
    return `
    <details class="section ${sd === s.lessons.length ? 'is-complete' : ''}" data-title="${s.title}" ${open ? 'open' : ''}>
      <summary class="section-head">
        <span class="section-name">${s.title}</span>
        <span class="section-count">${sd}/${s.lessons.length}</span>
        <span class="sec-chev" aria-hidden="true">›</span>
      </summary>
      <div class="lesson-list">
        ${s.lessons.map((l) => `
          <a class="lesson-item ${progress[l.id] ? 'is-done' : ''}" href="#/lesson/${l.id}">
            <span class="lesson-icon">${l.icon}${l.icon.length === 1 ? VS15 : ''}</span>
            <span><div class="t">${l.title}</div><div class="s">${l.steps.length} ${plural(l.steps.length, 'шаг', 'шага', 'шагов')}</div></span>
            <span class="done">✓</span>
          </a>`).join('')}
      </div>
    </details>`;
  }).join('');
  // Запоминаем только ручные переключения (toggle срабатывает и при первичной отрисовке)
  $('#sections').querySelectorAll('details.section > summary').forEach((sum) => {
    sum.addEventListener('click', () => {
      const d = sum.parentElement;
      openSections[d.dataset.title] = !d.open;
      localStorage.setItem(OKEY, JSON.stringify(openSections));
    });
  });
}
function plural(n, a, b, c) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return a;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return b;
  return c;
}
$('#reset-progress').onclick = async () => {
  const ok = await ask('Сбросить весь прогресс?', [
    { label: 'Отмена', value: false, cls: 'txt' },
    { label: 'Сбросить', value: true, cls: 'txt primary' },
  ]);
  if (ok) { progress = {}; saveProgress(); openSections = {}; localStorage.removeItem(OKEY); renderLessons(); }
};

// ---------------- Урок ----------------
const L = { lesson: null, i: 0, st: null, last: null, lineIdx: 0, stars: new Set(), solved: false, busy: false };
const lessonBoard = new Board($('#lesson-board'), { onMove: onLessonMove });
let squareMode = false;
lessonBoard.opts.onSquare = null;

function openLesson(id) {
  L.lesson = ALL_LESSONS.find((l) => l.id === id) || ALL_LESSONS[0];
  L.i = 0;
  $('#lesson-title').textContent = L.lesson.title;
  startStep();
}

function step() { return L.lesson.steps[L.i]; }

function startStep() {
  const s = step();
  L.st = C.parseFEN(s.fen);
  L.last = null;
  L.lineIdx = 0;
  L.stars = new Set(s.stars || []);
  L.solved = s.goal === 'read';
  L.busy = false;
  squareMode = s.goal === 'square';
  lessonBoard.opts.onSquare = squareMode ? onLessonSquare : null;
  $('#lesson-text').innerHTML = s.text;
  $('#lesson-step').textContent = `${L.i + 1}/${L.lesson.steps.length}`;
  $('#lesson-dots').innerHTML = L.lesson.steps.map((_, k) => `<i class="${k <= L.i ? 'on' : ''}"></i>`).join('');
  feedback('');
  $('#btn-next').hidden = !L.solved;
  $('#btn-hint').hidden = L.solved;
  $('#btn-retry').hidden = L.solved;
  $('#btn-next').textContent = isLastStep() ? 'Завершить' : 'Дальше';
  drawLesson();
}

const isLastStep = () => L.i === L.lesson.steps.length - 1;

function drawLesson(marks) {
  const s = step();
  lessonBoard.set(L.st, {
    last: L.last,
    stars: L.stars,
    marks,
    interactive: !L.solved && !L.busy && !['read', 'square'].includes(s.goal),
  });
}

function feedback(text, kind = '') {
  const el = $('#lesson-feedback');
  el.textContent = text;
  el.className = 'feedback ' + kind;
}

const PRAISE = ['Отлично!', 'Верно!', 'Здорово!', 'Молодец!', 'Точно!'];
function solved() {
  L.solved = true;
  feedback(PRAISE[Math.floor(Math.random() * PRAISE.length)], 'ok');
  $('#btn-next').hidden = false;
  $('#btn-hint').hidden = true;
  $('#btn-retry').hidden = false;
  drawLesson();
}

function wrong(msg = 'Не совсем. Попробуй ещё раз!') {
  feedback(msg, 'bad');
  lessonBoard.shake();
  drawLesson();
}

function onLessonSquare(i) {
  if (L.solved) return;
  const name = C.sqName(i);
  if (step().squares.includes(name)) {
    lessonBoard.mark(name, 'good');
    solved();
    lessonBoard.mark(name, 'good');
  } else {
    feedback(`Это ${name}. Попробуй ещё!`, 'bad');
    lessonBoard.mark(name, 'wrong', 600);
  }
}

const matches = (u, pattern) => pattern.split('|').some((e) => u === e || (e.length === 4 && u.slice(0, 4) === e));

function applyLesson(m) {
  L.st = C.makeMove(L.st, m);
  L.last = m;
}

function onLessonMove(m) {
  if (L.solved || L.busy) return;
  const s = step();
  const before = L.st, after = C.makeMove(before, m), u = C.uci(m);
  switch (s.goal) {
    case 'collect': {
      applyLesson(m);
      L.st = { ...L.st, turn: 'w', ep: -1 }; // чёрные не ходят
      L.stars.delete(C.sqName(m.to));
      const blackLeft = !s.ignoreBlack && L.st.b.some((p) => C.colorOf(p) === 'b');
      if (!L.stars.size && !blackLeft) solved();
      else drawLesson();
      break;
    }
    case 'line': {
      if (!matches(u, s.line[L.lineIdx])) return wrong();
      applyLesson(m);
      L.lineIdx++;
      if (L.lineIdx >= s.line.length) return solved();
      feedback('Хорошо! Ответ соперника…', 'ok');
      L.busy = true;
      drawLesson();
      setTimeout(() => {
        const reply = C.legalMoves(L.st).find((mv) => matches(C.uci(mv), s.line[L.lineIdx]));
        if (reply) { applyLesson(reply); L.lineIdx++; }
        L.busy = false;
        if (L.lineIdx >= s.line.length) return solved();
        feedback('Твой ход.', 'ok');
        drawLesson();
      }, 650);
      break;
    }
    case 'mate':
      if (C.status(after) === 'mate') { applyLesson(m); feedback(''); solved(); feedback('Мат! 🎉', 'ok'); }
      else wrong(C.inCheck(after) ? 'Это шах, но не мат: король может спастись.' : 'Это не мат. Попробуй ещё!');
      break;
    case 'test':
      if (s.test(m, before, after)) { applyLesson(m); solved(); }
      else wrong(s.wrong);
      break;
  }
}

function showHint() {
  const s = step();
  let from = null;
  if (s.goal === 'line') from = s.line[L.lineIdx].split('|')[0].slice(0, 2);
  if (s.goal === 'mate') {
    const m = C.legalMoves(L.st).find((mv) => C.status(C.makeMove(L.st, mv)) === 'mate');
    if (m) from = C.sqName(m.from);
  }
  if (s.goal === 'test') {
    const m = C.legalMoves(L.st).find((mv) => s.test(mv, L.st, C.makeMove(L.st, mv)));
    if (m) from = C.sqName(m.from);
  }
  if (s.goal === 'square') {
    feedback(`Буква — вертикаль, цифра — горизонталь. Ищи «${s.squares[0][0]}» внизу и «${s.squares[0][1]}» слева.`);
    return;
  }
  if (s.hint) feedback(s.hint);
  else if (s.goal === 'collect') feedback('Нажми на фигуру — точки покажут, куда она может пойти.');
  else feedback(from ? 'Обрати внимание на подсвеченную фигуру.' : '');
  if (from) lessonBoard.mark(from, 'hintsq', 2500);
}

$('#btn-hint').onclick = showHint;
$('#btn-retry').onclick = startStep;
$('#btn-next').onclick = () => {
  if (!isLastStep()) { L.i++; startStep(); return; }
  progress[L.lesson.id] = true;
  saveProgress();
  const idx = ALL_LESSONS.indexOf(L.lesson);
  const next = ALL_LESSONS[idx + 1];
  ask(`Урок «${L.lesson.title}» пройден! 🏆`, [
    { label: 'К урокам', value: 'lessons', cls: 'txt' },
    next ? { label: 'Следующий', value: 'next', cls: 'txt primary' } : { label: 'Сыграть', value: 'play', cls: 'txt primary' },
  ]).then((v) => {
    location.hash = v === 'next' ? `#/lesson/${next.id}` : v === 'play' ? '#/play' : '#/lessons';
  });
};

// ---------------- Партия с компьютером ----------------
const GKEY = 'chess-tutor-game';
const LEVELS = [{ depth: 1, noise: 120 }, { depth: 2, noise: 40 }, { depth: 3, noise: 8 }];
const G = { moves: [], states: [], level: 1, human: 'w', thinking: false };
const playBoard = new Board($('#play-board'), { onMove: onPlayMove });

function saveGame() {
  localStorage.setItem(GKEY, JSON.stringify({ moves: G.moves.map(C.uci), level: G.level, human: G.human }));
}

function loadGame() {
  try {
    const d = JSON.parse(localStorage.getItem(GKEY));
    if (!d) return false;
    G.level = d.level; G.human = d.human;
    resetGame();
    for (const u of d.moves) {
      const st = G.states.at(-1);
      const m = C.legalMoves(st).find((mv) => C.uci(mv) === u);
      if (!m) break;
      G.moves.push(m); G.states.push(C.makeMove(st, m));
    }
    return true;
  } catch { return false; }
}

function resetGame() {
  G.moves = [];
  G.states = [C.parseFEN('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')];
}

function san(st, m) {
  if (m.castle) return m.castle === 'K' ? 'O-O' : 'O-O-O';
  const t = m.piece.toUpperCase();
  const after = C.makeMove(st, m);
  const s = C.status(after);
  const suffix = s === 'mate' ? '#' : s === 'check' ? '+' : '';
  const to = C.sqName(m.to);
  if (t === 'P') {
    return (m.captured ? C.sqName(m.from)[0] + 'x' : '') + to + (m.promo ? '=' + m.promo.toUpperCase() : '') + suffix;
  }
  const others = C.legalMoves(st).filter((o) => o.piece === m.piece && o.to === m.to && o.from !== m.from);
  let dis = '';
  if (others.length) {
    const ff = C.sqName(m.from);
    dis = others.some((o) => C.sqName(o.from)[0] === ff[0]) ? ff[1] : ff[0];
    if (others.some((o) => C.sqName(o.from)[0] === ff[0]) && others.some((o) => C.sqName(o.from)[1] === ff[1])) dis = ff;
  }
  const RU = { K: 'Кр', Q: 'Ф', R: 'Л', B: 'С', N: 'К' };
  return RU[t] + dis + (m.captured ? 'x' : '') + to + suffix;
}

const DRAW_MSG = {
  stalemate: 'Пат — ничья.',
  repetition: 'Ничья: позиция повторилась три раза.',
  fifty: 'Ничья по правилу 50 ходов: 50 ходов подряд без взятий и ходов пешкой.',
  material: 'Ничья: ни у кого не хватает фигур, чтобы поставить мат.',
};

// Текущее состояние партии: 'play' | 'check' | 'mate' | 'stalemate' | 'repetition' | 'fifty' | 'material'
function gameStatus() {
  const s = C.status(G.states.at(-1));
  if (s === 'mate' || s === 'stalemate') return s;
  return C.drawReason(G.states, G.moves) || s;
}
const isOver = (s) => s !== 'play' && s !== 'check';

function drawGame() {
  const st = G.states.at(-1);
  const s = gameStatus();
  const over = isOver(s);
  playBoard.flip = G.human === 'b';
  playBoard.set(st, { last: G.moves.at(-1), interactive: !over && !G.thinking && st.turn === G.human });
  let msg = '';
  if (s === 'mate') msg = st.turn === G.human ? 'Мат. Компьютер победил — попробуй ещё!' : 'Мат! Победа за тобой! 🏆';
  else if (DRAW_MSG[s]) msg = DRAW_MSG[s];
  else if (G.thinking) msg = 'Компьютер думает…';
  else if (s === 'check') msg = st.turn === G.human ? 'Тебе шах!' : 'Шах!';
  else msg = st.turn === G.human ? 'Твой ход' : '';
  const el = $('#play-status');
  el.textContent = msg;
  el.className = 'feedback ' + (s === 'mate' && st.turn !== G.human ? 'ok' : s === 'check' || s === 'mate' ? 'bad' : '');
  const parts = [];
  G.moves.forEach((m, k) => {
    const txt = san(G.states[k], m);
    parts.push(k % 2 === 0 ? `<b>${k / 2 + 1}.</b> ${txt}` : txt);
  });
  const list = $('#move-list');
  list.innerHTML = parts.join(' ');
  list.scrollTop = list.scrollHeight;
  document.querySelectorAll('#level-seg button').forEach((b) => b.classList.toggle('on', +b.dataset.level === G.level));
  $('#coach-toggle').checked = coachOn;
}

function pushMove(m) {
  const st = G.states.at(-1);
  G.moves.push(m);
  G.states.push(C.makeMove(st, m));
  saveGame();
}

// Тренер: перед ходом проверяет, не отдаёт ли ученик материал даром. Можно выключить.
const CKEY = 'chess-tutor-coach';
let coachOn = localStorage.getItem(CKEY) !== '0';
const PIECE_ACC = { P: 'пешку', N: 'коня', B: 'слона', R: 'ладью', Q: 'ферзя' };

function coachWarning(st, m) {
  if (!coachOn) return null;
  const r = C.blunder(st, m);
  if (!r) return null;
  if (r.mate) return 'После этого хода соперник поставит тебе мат!';
  const rep = r.reply;
  if (rep?.captured) {
    return `Соперник сможет взять ${PIECE_ACC[rep.captured.toUpperCase()]} на ${C.sqName(rep.to)} — и ты потеряешь материал.`;
  }
  return 'После этого хода соперник выиграет материал. Посмотри, что он атакует.';
}

async function onPlayMove(m) {
  const st = G.states.at(-1);
  const warn = coachWarning(st, m);
  if (warn) {
    const go = await ask(`Осторожно! ${warn}`, [
      { label: 'Подумаю ещё', value: false, cls: 'txt primary' },
      { label: 'Всё равно сходить', value: true, cls: 'txt' },
    ]);
    if (!go || G.states.at(-1) !== st) { drawGame(); return; }
  }
  pushMove(m);
  drawGame();
  maybeComputer();
}

function maybeComputer() {
  const st = G.states.at(-1);
  if (st.turn === G.human || isOver(gameStatus())) return;
  G.thinking = true;
  drawGame();
  setTimeout(() => {
    const { depth, noise } = LEVELS[G.level];
    const m = C.bestMove(st, depth, noise);
    G.thinking = false;
    if (m && G.states.at(-1) === st) pushMove(m);
    drawGame();
  }, 350);
}

async function newGame() {
  const color = await ask('Чем будешь играть?', [
    { label: `<span class="piece w">♚${VS15}</span>`, value: 'w' },
    { label: `<span class="piece b">♚${VS15}</span>`, value: 'b' },
  ]);
  G.human = color;
  G.thinking = false;
  resetGame();
  saveGame();
  drawGame();
  maybeComputer();
}

$('#btn-new').onclick = newGame;
$('#btn-undo').onclick = () => {
  if (G.thinking) return;
  // откатываем до последнего хода человека
  do { G.moves.pop(); G.states.pop(); } while (G.states.length > 1 && G.states.at(-1).turn !== G.human);
  saveGame();
  drawGame();
  maybeComputer();
};
document.querySelectorAll('#level-seg button').forEach((b) => {
  b.onclick = () => { G.level = +b.dataset.level; saveGame(); drawGame(); };
});

$('#coach-toggle').onchange = (e) => {
  coachOn = e.target.checked;
  localStorage.setItem(CKEY, coachOn ? '1' : '0');
};

function openPlay() {
  if (!G.states.length && !loadGame()) resetGame();
  drawGame();
  maybeComputer();
}

// ---------------- Задачи и этюды ----------------
// Прогресс: { [id задачи]: 1 — решена с первой попытки, 2 — решена с ошибками или подсказкой }
const ZKEY = 'chess-tutor-puzzles';
let solvedPz = JSON.parse(localStorage.getItem(ZKEY) || '{}');
const savePz = () => localStorage.setItem(ZKEY, JSON.stringify(solvedPz));

// Задачи Lichess хранятся массивами, этюды — объектами; приводим к одному виду.
function puzzleAt(set, k) {
  const p = set.puzzles[k];
  if (!Array.isArray(p)) return { ...p, moves: p.moves.split(' '), pre: false };
  const [id, fen, moves, rating] = p;
  return { id, fen, moves: moves.split(' '), rating, pre: true };
}
const pzId = (set, k) => puzzleAt(set, k).id;
const setDone = (set) => set.puzzles.filter((_, k) => solvedPz[pzId(set, k)]).length;
const TOTAL_PZ = PUZZLE_SETS.reduce((n, s) => n + s.puzzles.length, 0);
const totalSolved = () => PUZZLE_SETS.reduce((n, s) => n + setDone(s), 0);
// Добавочные задачи живут только в случайном режиме, но могут попасть и в «Работу над ошибками».
const EXTRA_SET = { id: 'extra', title: 'Случайные задачи', text: 'Найди лучший ход.', puzzles: EXTRA_PUZZLES };
const PZ_INDEX = new Map([...PUZZLE_SETS, EXTRA_SET].flatMap((set) => set.puzzles.map((_, k) => [pzId(set, k), { set, k }])));

// ---------------- Работа над ошибками ----------------
// Задача, решённая с ошибкой, подсказкой или пропущенная после ошибки, возвращается через 1 день.
// Каждое чистое решение отодвигает следующее повторение (3, затем 7 дней); после третьего — задача выучена.
const RKEY = 'chess-tutor-review';
const INTERVALS = [1, 3, 7];
let review = JSON.parse(localStorage.getItem(RKEY) || 'null');
const saveReview = () => localStorage.setItem(RKEY, JSON.stringify(review));
if (!review) {
  // Первый запуск раздела: задачи, уже решённые с ошибками, — сразу к повторению.
  review = {};
  for (const [id, v] of Object.entries(solvedPz)) if (v === 2) review[id] = { stage: 0, due: Date.now() };
  saveReview();
}
const dayStart = (days) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + days); return d.getTime(); };
const reviewIds = () => Object.keys(review).filter((id) => PZ_INDEX.has(id));
const dueIds = () => reviewIds().filter((id) => review[id].due <= Date.now()).sort((a, b) => review[a].due - review[b].due);

function recordReview(id, clean) {
  const r = review[id];
  if (!clean) review[id] = { stage: 0, due: dayStart(INTERVALS[0]) };
  else if (r && r.due <= Date.now()) {
    if (r.stage + 1 >= INTERVALS.length) delete review[id];
    else review[id] = { stage: r.stage + 1, due: dayStart(INTERVALS[r.stage + 1]) };
  } else return;
  saveReview();
}

let reviewSnap = null; // список задач на текущее повторение (не меняется, пока его решают)
function makeReviewSet() {
  const ids = dueIds();
  return {
    id: 'review', review: true, title: 'Работа над ошибками',
    puzzles: ids.map((id) => { const { set, k } = PZ_INDEX.get(id); return set.puzzles[k]; }),
    src: ids.map((id) => PZ_INDEX.get(id).set),
  };
}

function renderReviewCard() {
  const due = dueIds().length, all = reviewIds().length;
  let sub, href = '', count = '';
  if (due) { sub = `К повторению сегодня: ${due}`; href = 'href="#/puzzle/review"'; count = `<span class="pz-count">${due}</span>`; }
  else if (all) {
    const next = Math.min(...reviewIds().map((id) => review[id].due));
    const days = Math.max(1, Math.round((next - dayStart(0)) / 864e5));
    sub = `${all} ${plural(all, 'задача', 'задачи', 'задач')} в очереди · следующее повторение ${days === 1 ? 'завтра' : `через ${days} ${plural(days, 'день', 'дня', 'дней')}`}`;
  } else sub = 'Задачи, решённые с ошибкой, вернутся сюда, чтобы ты их закрепил';
  $('#review-card').innerHTML = `
    <${href ? 'a' : 'div'} class="lesson-item review-item ${href ? '' : 'is-idle'}" ${href}>
      <span class="lesson-icon">🔁</span>
      <span><div class="t">Работа над ошибками</div><div class="s">${sub}</div></span>
      ${count}
    </${href ? 'a' : 'div'}>`;
}

// ---------------- Случайные задачи ----------------
// Задачи подбираются под рейтинг ученика (формулы — в js/rating.js). Текущая задача и штрафы по ней
// сохраняются, чтобы перезагрузка или «Заново» не давали сменить задачу или стереть ошибки.
const AKEY = 'chess-tutor-rating';
const freshRating = () => ({ ...R.START, at: 0, n: 0, streak: 0, cap: 0, last: null, recent: [], cur: null, stat: null });
let rating = { ...freshRating(), ...JSON.parse(localStorage.getItem(AKEY) || '{}') };
const saveRating = () => localStorage.setItem(AKEY, JSON.stringify(rating));
const ratingText = () => `${rating.r}${rating.rd > 110 ? '?' : ''}`; // «?» — рейтинг ещё не устоялся
const RANDOM_POOL = [...PZ_INDEX].filter(([, e]) => !e.set.study).map(([id, e]) => ({ id, rating: e.set.puzzles[e.k][3] }));
const themeOf = (id) => {
  const { set, k } = PZ_INDEX.get(id);
  return set === EXTRA_SET ? PUZZLE_SETS.find((s) => s.id === set.puzzles[k][4]) : set;
};

function nextRandom() {
  const recent = new Set(rating.recent);
  const p = R.pickPuzzle(RANDOM_POOL, R.targetRating(rating), (id, strict) => recent.has(id) || (strict && solvedPz[id] === 1));
  rating.cur = p.id;
  rating.stat = { m: 0, h1: 0, h2: 0, t: 0 };
  rating.cap = 0;
  rating.recent = [p.id, ...rating.recent].slice(0, 80);
  saveRating();
}

// Засчитать текущую задачу; возвращает изменение рейтинга (или null, если задача уже засчитана).
function rateRandom(solved) {
  if (!Z.set?.random || rating.cur !== Z.p.id) return null;
  const st = rating.stat;
  const score = R.attemptScore({ solved, mistakes: st.m, hint1: st.h1, hint2: st.h2, seconds: st.t, moves: Z.p.moves.length / 2 });
  const before = rating.r;
  Object.assign(rating, R.update(rating, Z.p.rating, score));
  rating.n++;
  rating.streak = score >= 0.8 ? rating.streak + 1 : 0;
  if (!solved) rating.cap = Z.p.rating - R.EASIER; // «Слишком сложно» — следующая заметно проще
  rating.last = rating.r - before;
  rating.cur = null;
  saveRating();
  return rating.last;
}
const signed = (d) => (d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '±0');

function renderRandomCard() {
  const sub = rating.n
    ? `Твой рейтинг ${ratingText()} · ${rating.n} ${plural(rating.n, 'задача', 'задачи', 'задач')}${rating.streak > 1 ? ` · серия ${rating.streak}` : ''}`
    : 'Сложность растёт вместе с тобой';
  $('#random-card').innerHTML = `
    <a class="lesson-item random-item" href="#/puzzle/random">
      <span class="lesson-icon">🎲</span>
      <span><div class="t">Случайные задачи</div><div class="s">${sub}</div></span>
      <span class="pz-count">${rating.n ? `★ ${ratingText()}` : 'Начать'}</span>
    </a>`;
}

function renderPuzzleList() {
  renderRandomCard();
  renderReviewCard();
  const done = totalSolved();
  $('#puzzles-count').textContent = `${done}/${TOTAL_PZ}`;
  $('#puzzles-bar').style.width = `${(done / TOTAL_PZ) * 100}%`;
  $('#puzzle-sets').innerHTML = PUZZLE_SETS.map((s) => {
    const d = setDone(s), n = s.puzzles.length;
    const r = s.study ? null : [puzzleAt(s, 0).rating, puzzleAt(s, n - 1).rating];
    const sub = s.study ? `${n} ${plural(n, 'этюд', 'этюда', 'этюдов')}` : `${n} ${plural(n, 'задача', 'задачи', 'задач')} · рейтинг ${r[0]}–${r[1]}`;
    return `
      <a class="lesson-item ${d === n ? 'is-done' : ''}" href="#/puzzle/${s.id}">
        <span class="lesson-icon">${s.icon}${s.icon.length === 1 ? VS15 : ''}</span>
        <span><div class="t">${s.title}</div><div class="s">${sub}</div></span>
        <span class="pz-count">${d}/${n}</span>
      </a>`;
  }).join('');
}

$('#reset-puzzles').onclick = async () => {
  const ok = await ask('Сбросить решённые задачи и рейтинг?', [
    { label: 'Отмена', value: false, cls: 'txt' },
    { label: 'Сбросить', value: true, cls: 'txt primary' },
  ]);
  if (ok) { solvedPz = {}; savePz(); review = {}; saveReview(); rating = freshRating(); saveRating(); renderPuzzleList(); }
};

const Z = { set: null, k: 0, p: null, st: null, last: null, ply: 0, solved: false, busy: false, clean: true, hint: 0, timer: 0 };
const pzBoard = new Board($('#puzzle-board'), { onMove: onPuzzleMove });

function openPuzzle(setId, k) {
  if (setId === 'random') {
    if (!rating.cur || !PZ_INDEX.has(rating.cur)) nextRandom();
    const { set, k: i } = PZ_INDEX.get(rating.cur);
    Z.set = { id: 'random', random: true, title: 'Случайные задачи', puzzles: [set.puzzles[i]] };
    k = 0;
  } else if (setId === 'review') {
    if (!reviewSnap || k === undefined || Number.isNaN(k)) { reviewSnap = makeReviewSet(); k = 0; }
    if (!reviewSnap.puzzles.length) { location.hash = '#/puzzles'; return; }
    Z.set = reviewSnap;
  } else Z.set = PUZZLE_SETS.find((s) => s.id === setId) || PUZZLE_SETS[0];
  const n = Z.set.puzzles.length;
  if (k === undefined || Number.isNaN(k)) {
    // первая нерешённая, иначе первая
    k = Z.set.puzzles.findIndex((_, i) => !solvedPz[pzId(Z.set, i)]);
    if (k < 0) k = 0;
  }
  Z.k = Math.max(0, Math.min(n - 1, k));
  $('#puzzle-title').textContent = Z.set.title;
  startPuzzle();
}

function startPuzzle() {
  clearTimeout(Z.timer);
  Z.p = puzzleAt(Z.set, Z.k);
  Z.st = C.parseFEN(Z.p.fen);
  Z.last = null;
  Z.ply = 0;
  Z.solved = false;
  Z.clean = true;
  Z.hint = 0;
  if (Z.set.random && rating.cur === Z.p.id) { const s = rating.stat; Z.clean = !(s.m || s.h1 || s.h2); }
  // Сторона ученика — та, что ходит после первого хода соперника (в этюдах — сразу).
  const me = Z.p.pre ? (Z.st.turn === 'w' ? 'b' : 'w') : Z.st.turn;
  pzBoard.flip = me === 'b';
  $('#puzzle-step').textContent = Z.set.random ? `★ ${ratingText()}` : `${Z.k + 1}/${Z.set.puzzles.length}`;
  const who = me === 'w' ? 'Ход белых' : 'Ход чёрных';
  const src = Z.set.review ? Z.set.src[Z.k] : Z.set;
  $('#puzzle-text').innerHTML = src.study
    ? `<b>${Z.p.title}.</b> ${Z.p.text}`
    : `<b>${who}.</b> ${Z.set.random ? 'Найди лучший ход.' : src.text}`;
  pzMeta();
  pzFeedback('');
  pzButtons();
  if (Z.p.pre) {
    Z.busy = true;
    drawPuzzle();
    Z.timer = setTimeout(() => { pzReply(); Z.busy = false; pzFeedback('Твой ход.'); drawPuzzle(); myTurn(); }, 600);
  } else {
    Z.busy = false;
    drawPuzzle();
    myTurn();
  }
}

function pzMeta() {
  const src = Z.set.review ? Z.set.src[Z.k] : Z.set;
  const was = solvedPz[Z.p.id];
  const lichess = `<a href="https://lichess.org/training/${Z.p.id}" target="_blank" rel="noopener">задача ${Z.p.id} на Lichess</a>`;
  let html;
  if (Z.set.random) {
    // Тему показываем только после решения, чтобы она не подсказывала ход.
    html = [`Рейтинг задачи ${Z.p.rating}`, Z.solved && `тема: ${themeOf(Z.p.id).title}`,
      !Z.solved && rating.last !== null && `прошлая: ${signed(rating.last)}`, lichess].filter(Boolean).join(' · ');
  } else {
    html = (Z.set.review ? `Из набора «${src.title}» · ` : '') + (Z.p.pre
      ? `Рейтинг ${Z.p.rating}${was ? ' · уже решена ✓' : ''} · ${lichess}`
      : (was ? 'Уже решён ✓' : ''));
  }
  $('#puzzle-meta').innerHTML = html;
}

// Начало хода ученика — для учёта времени в случайном режиме.
function myTurn() { Z.turnAt = Date.now(); }

function pzButtons() {
  $('#pz-hint').hidden = Z.solved;
  $('#pz-next').textContent = Z.set.random
    ? (Z.solved ? 'Дальше' : 'Слишком сложно')
    : Z.solved ? (Z.k < Z.set.puzzles.length - 1 ? 'Дальше' : 'К списку') : 'Пропустить';
}

function drawPuzzle(marks) {
  pzBoard.set(Z.st, { last: Z.last, marks, interactive: !Z.solved && !Z.busy });
}

function pzFeedback(text, kind = '') {
  const el = $('#puzzle-feedback');
  el.textContent = text;
  el.className = 'feedback ' + kind;
}

// Ход по сценарию (ответ соперника)
function pzReply() {
  const u = Z.p.moves[Z.ply];
  const m = C.legalMoves(Z.st).find((mv) => C.uci(mv) === u);
  if (!m) return;
  Z.st = C.makeMove(Z.st, m);
  Z.last = m;
  Z.ply++;
}

function pzSolved() {
  Z.solved = true;
  Z.busy = false;
  const prev = solvedPz[Z.p.id];
  solvedPz[Z.p.id] = prev === 1 || Z.clean ? 1 : 2;
  savePz();
  recordReview(Z.p.id, Z.clean);
  const d = rateRandom(true);
  const mate = C.status(Z.st) === 'mate';
  pzFeedback((mate ? 'Мат! 🎉' : Z.clean ? 'Решено! 🎉' : 'Решено!') + (d === null ? '' : ` Рейтинг ${signed(d)}`), 'ok');
  if (Z.set.random) $('#puzzle-step').textContent = `★ ${ratingText()}`;
  pzMeta();
  pzButtons();
  drawPuzzle();
}

function onPuzzleMove(m) {
  if (Z.solved || Z.busy) return;
  const u = C.uci(m);
  const after = C.makeMove(Z.st, m);
  const expected = Z.p.moves[Z.ply];
  // Мат любым ходом тоже засчитываем (как на Lichess).
  if (u !== expected && C.status(after) !== 'mate') {
    Z.clean = false;
    if (Z.set.random && rating.cur === Z.p.id) { rating.stat.m++; saveRating(); }
    pzFeedback('Не тот ход. Подумай ещё!', 'bad');
    pzBoard.shake();
    drawPuzzle();
    return;
  }
  if (Z.set.random && rating.cur === Z.p.id && Z.turnAt) {
    rating.stat.t += Math.min(300, (Date.now() - Z.turnAt) / 1000); // ушёл из приложения — не больше 5 минут на ход
    saveRating();
  }
  Z.st = after;
  Z.last = m;
  Z.ply++;
  Z.hint = 0;
  if (Z.ply >= Z.p.moves.length || C.status(after) === 'mate') return pzSolved();
  Z.busy = true;
  pzFeedback('Верно! Ответ соперника…', 'ok');
  drawPuzzle();
  Z.timer = setTimeout(() => {
    pzReply();
    Z.busy = false;
    if (Z.ply >= Z.p.moves.length) return pzSolved();
    pzFeedback('Твой ход.', 'ok');
    drawPuzzle();
    myTurn();
  }, 600);
}

$('#pz-hint').onclick = () => {
  if (Z.solved || Z.busy) return;
  const u = Z.p.moves[Z.ply];
  Z.clean = false;
  Z.hint++;
  if (Z.set.random && rating.cur === Z.p.id && Z.hint <= 2) { rating.stat[Z.hint === 1 ? 'h1' : 'h2']++; saveRating(); }
  if (Z.hint === 1) {
    pzFeedback('Обрати внимание на подсвеченную фигуру.');
    pzBoard.mark(u.slice(0, 2), 'hintsq', 2500);
  } else {
    pzFeedback('Сходи с синей клетки на зелёную.');
    drawPuzzle({ [C.sq(u.slice(0, 2))]: 'hintsq', [C.sq(u.slice(2, 4))]: 'good' });
  }
};
$('#pz-retry').onclick = startPuzzle;
$('#pz-next').onclick = () => {
  if (!Z.solved && !Z.clean) recordReview(Z.p.id, false); // пропуск после ошибки — тоже к повторению
  if (Z.set.random) {
    if (!Z.solved) rateRandom(false); // «Слишком сложно»: 0 баллов и следующая задача проще
    openPuzzle('random');
    window.scrollTo(0, 0);
    return;
  }
  const n = Z.set.puzzles.length;
  if (Z.k < n - 1) location.hash = `#/puzzle/${Z.set.id}/${Z.k + 2}`;
  else location.hash = '#/puzzles';
};

// ---------------- Навигация ----------------
function route() {
  const h = location.hash || '#/';
  const [, page, id] = h.split('/');
  for (const s of document.querySelectorAll('.screen')) s.hidden = true;
  if (page === 'lesson') { $('#lesson').hidden = false; openLesson(id); }
  else if (page === 'lessons') { $('#lessons').hidden = false; renderLessons(); }
  else if (page === 'play') { $('#play').hidden = false; openPlay(); }
  else if (page === 'puzzles') { $('#puzzles').hidden = false; renderPuzzleList(); }
  else if (page === 'puzzle') { $('#puzzle').hidden = false; openPuzzle(id, h.split('/')[3] ? +h.split('/')[3] - 1 : undefined); }
  else { $('#home').hidden = false; renderHome(); }
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
route();

// ---------------- Офлайн ----------------
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
