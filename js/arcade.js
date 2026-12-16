// Экран «Тренировки» и забеги на время: «Спринт» (задачи лесенкой, 3 жизни), «Найди клетку»,
// «Ход конём», «Шахи и взятия». Логика и рекорды — в drills.js; здесь только экран.
// Зависимости из app.js приходят в createArcade(x), чтобы не было циклического импорта.
import * as C from './chess.js';
import * as D from './drills.js';
import * as FX from './fx.js';

const EMPTY = '8/8/8/8/8/8/8/8 w - - 0 1';
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const fmt = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export function createArcade(x) {
  const { $, icon, S, plural } = x;
  let A = D.load(localStorage.getItem(D.KEY));
  const save = () => localStorage.setItem(D.KEY, JSON.stringify(A));

  // Пул задач для спринта и «Шахов и взятий»: основные задачи + добавочный набор (грузится при первом входе).
  let pool = null, byId = null, poolP = null;
  function loadPool() {
    poolP ??= import('./sprint-puzzles.js').catch(() => ({ SPRINT_PUZZLES: [] })).then(({ SPRINT_PUZZLES }) => {
      byId = new Map();
      for (const p of x.basePool()) byId.set(p.id, p);
      for (const [id, fen, moves, rating] of SPRINT_PUZZLES) if (!byId.has(id)) byId.set(id, { id, fen, moves: moves.split(' '), rating });
      pool = [...byId.values()].map(({ id, rating }) => ({ id, rating })).sort((a, b) => a.rating - b.rating);
    });
    return poolP;
  }

  // ---------------- Состояние забега ----------------
  const R = { mode: null, phase: 'intro', score: 0, errors: 0, lives: 0, deadline: 0, tick: 0, timers: [], busy: false };
  const later = (fn, ms) => { R.timers.push(setTimeout(fn, ms)); };
  const board = new x.Board($('#drill-board'), { onMove: (m) => onMove(m) });

  function clearTimers() {
    R.timers.forEach(clearTimeout); R.timers = [];
    clearInterval(R.tick); R.tick = 0;
  }

  const M = () => D.MODES[R.mode];
  function hud() {
    const m = M();
    const left = R.phase === 'run' ? R.deadline - Date.now() : R.phase === 'intro' ? m.secs * 1000 : 0;
    const lives = m.lives ? `<span class="hud-lives" aria-label="Жизни: ${R.lives}">${Array.from({ length: m.lives }, (_, i) => `<i class="${i < R.lives ? 'on' : ''}"></i>`).join('')}</span>` : '';
    $('#drill-hud').innerHTML = `
      <span class="hud-time tnum ${R.phase === 'run' && left < 10000 ? 'warn' : ''}" aria-label="Осталось времени">${icon('bolt')}${fmt(left)}</span>
      ${lives}
      <span class="hud-score"><small>${R.phase === 'done' ? 'итог' : 'счёт'}</small><b class="tnum">${R.score}</b></span>`;
  }
  function feedback(text, kind = '') { const el = $('#drill-feedback'); el.textContent = text; el.className = `feedback ${kind}`; }
  function text(html) { $('#drill-text').innerHTML = html; }
  function actions(list) {
    $('#drill-actions').innerHTML = list.map(([act, label, cls]) => `<button class="btn ${cls}" data-act="${act}">${label}</button>`).join('');
  }
  $('#drill-actions').onclick = (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    if (b.dataset.act === 'start') start();
    else if (b.dataset.act === 'side') { A.side = A.side === 'b' ? 'w' : 'b'; save(); intro(); }
    else if (b.dataset.act === 'list') location.hash = '#/arcade';
    else if (b.dataset.act === 'stop') finish();
  };
  $('#drill-misses').onclick = (e) => {
    const b = e.target.closest('button[data-miss]');
    if (b) replay(R.misses[+b.dataset.miss], b);
  };

  // ---------------- Вход на экран ----------------
  function open(mode) {
    clearTimers();
    R.mode = D.MODES[mode] ? mode : 'sprint3';
    $('#drill-title').textContent = M().title;
    intro();
    if (M().kind === 'sprint' || M().kind === 'checks') {
      if (!pool) {
        $('#drill-actions').querySelector('[data-act="start"]')?.setAttribute('disabled', '');
        loadPool().then(() => { if (R.phase === 'intro') $('#drill-actions').querySelector('[data-act="start"]')?.removeAttribute('disabled'); });
      }
    }
  }

  const RULES = {
    sprint: (m) => `Реши как можно больше задач за ${m.secs / 60} ${plural(m.secs / 60, 'минуту', 'минуты', 'минут')}. Начинаем с простых, каждая следующая чуть сложнее. Ошибка стоит жизни, жизней три.`,
    squares: () => 'На доске нет букв и цифр. Нажми клетку, название которой видишь сверху. 30 секунд, промах отнимает 2 секунды.',
    knight: () => 'Приведи коня на звёздочку за наименьшее число ходов. Засчитываются только кратчайшие пути. 90 секунд.',
    checks: () => 'Найди все шахи или все взятия в позиции: делай ходы на доске. Две минуты, неверный ход отнимает 5 секунд.',
  };

  function intro() {
    clearTimers();
    R.phase = 'intro'; R.score = 0; R.errors = 0; R.lives = M().lives || 0; R.misses = [];
    board.opts.onSquare = null;
    board.opts.coords = true;
    board.flip = false;
    const k = M().kind;
    if (k === 'squares') { board.opts.coords = false; board.flip = A.side === 'b'; board.set(C.parseFEN(EMPTY), { interactive: false }); }
    else if (k === 'knight') { const st = C.parseFEN(EMPTY); st.b[C.sq('g1')] = 'N'; board.set(st, { interactive: false, stars: new Set(['f5']) }); }
    else board.set(C.parseFEN(START), { interactive: false });
    const best = D.bestOf(A, R.mode);
    text(`${RULES[k](M())}${best ? ` <span class="drill-best">Рекорд: <b class="tnum">${best}</b></span>` : ''}`);
    feedback('');
    $('#drill-misses').innerHTML = '';
    $('#drill-step').textContent = '';
    const acts = [['start', 'Начать', 'primary']];
    if (k === 'squares') acts.unshift(['side', A.side === 'b' ? 'За чёрных' : 'За белых', 'ghost']);
    actions(acts);
    hud();
  }

  function start() {
    if ((M().kind === 'sprint' || M().kind === 'checks') && !pool) return;
    clearTimers();
    R.phase = 'run'; R.score = 0; R.errors = 0; R.lives = M().lives || 0; R.misses = []; R.round = 0; R.used = new Set();
    R.deadline = Date.now() + M().secs * 1000;
    R.r0 = x.rating();
    R.tick = setInterval(() => { if (Date.now() >= R.deadline) finish(); else hud(); }, 200);
    actions([['stop', 'Закончить', 'ghost']]);
    feedback('');
    x.haptic();
    ({ sprint: sprintNext, squares: squaresStart, knight: knightNext, checks: checksNext })[M().kind]();
    hud();
  }

  function penalty() {
    R.errors++;
    if (M().penalty) R.deadline -= M().penalty * 1000;
    S.play('error');
    board.shake();
    hud();
  }

  // ---------------- Спринт ----------------
  function sprintNext() {
    const target = D.sprintStart(R.r0) + R.round * D.STEP;
    const pick = D.pickNear(pool, target, R.used);
    R.used.add(pick.id);
    const p = byId.get(pick.id);
    R.p = p; R.ply = 0; R.st = C.parseFEN(p.fen); R.last = null; R.busy = true;
    $('#drill-board').dataset.pz = p.id; // для проверок в test/ui.js
    board.flip = R.st.turn === 'w'; // первый ход — соперника, решаем за другую сторону
    $('#drill-step').textContent = `${p.rating}`;
    text(`<b>${board.flip ? 'Ход чёрных' : 'Ход белых'}.</b> Найди лучший ход.`);
    draw();
    later(() => { reply(); R.busy = false; draw(true); }, 280);
  }
  function reply() {
    const u = R.p.moves[R.ply];
    const m = C.legalMoves(R.st).find((mv) => C.uci(mv) === u);
    if (!m) return;
    R.st = C.makeMove(R.st, m); R.last = m; R.ply++;
  }
  function draw(animate = false, marks) {
    board.set(R.st, { last: R.last, interactive: R.phase === 'run' && !R.busy, animate, marks });
  }
  function sprintMove(m) {
    if (R.busy || R.phase !== 'run') return;
    const after = C.makeMove(R.st, m);
    if (C.uci(m) !== R.p.moves[R.ply] && C.status(after) !== 'mate') {
      // промах: жизнь долой, показываем верный ход и идём дальше
      R.lives--; R.round++;
      R.misses.push({ p: R.p, ply: R.ply });
      x.recordMiss?.(R.p.id);
      penalty();
      const u = R.p.moves[R.ply];
      R.busy = true;
      feedback(R.lives ? `Мимо. Верно было ${u.slice(0, 2)}–${u.slice(2, 4)}` : 'Жизни закончились', 'bad');
      draw(false, { [C.sq(u.slice(0, 2))]: 'hintsq', [C.sq(u.slice(2, 4))]: 'good' });
      later(() => { if (R.lives <= 0) finish(); else { feedback(''); sprintNext(); } }, 1100);
      return;
    }
    R.st = after; R.last = m; R.ply++;
    if (R.ply >= R.p.moves.length || C.status(after) === 'mate') {
      R.score++; R.round++;
      R.busy = true;
      draw();
      S.play('success');
      feedback(R.score % 5 === 0 ? `${R.score} подряд — отлично!` : 'Верно!', 'ok');
      hud();
      later(sprintNext, 320);
      return;
    }
    R.busy = true;
    draw();
    later(() => { reply(); R.busy = false; draw(true); }, 280);
  }

  // ---------------- Найди клетку ----------------
  function squaresStart() {
    board.opts.coords = false;
    board.flip = A.side === 'b';
    board.opts.onSquare = squaresTap;
    board.set(C.parseFEN(EMPTY), { interactive: false });
    squaresNext();
  }
  function squaresNext() {
    R.target = D.randomSquare(Math.random, R.target);
    text(`Нажми клетку <b class="drill-big">${C.sqName(R.target)}</b>`);
  }
  function squaresTap(i) {
    if (R.phase !== 'run') return;
    if (i === R.target) {
      R.score++;
      board.mark(C.sqName(i), 'good', 260);
      S.play('move');
      squaresNext();
      hud();
    } else {
      board.mark(C.sqName(i), 'wrong', 360);
      feedback(`Это ${C.sqName(i)}`, 'bad');
      penalty();
      later(() => feedback(''), 900);
    }
  }

  // ---------------- Ход конём ----------------
  function knightNext() {
    const t = D.knightTask(Math.random, R.round);
    R.kt = { ...t, pos: t.from, n: 0 };
    board.opts.onSquare = knightTap;
    board.flip = false;
    knightDraw(null);
    text(`Приведи коня на звёздочку за <b>${t.d} ${plural(t.d, 'ход', 'хода', 'ходов')}</b>.`);
    $('#drill-step').textContent = `${R.round + 1}`;
  }
  function knightDraw(last) {
    const st = C.parseFEN(EMPTY);
    st.b[R.kt.pos] = 'N';
    board.set(st, { last, interactive: false, stars: new Set([C.sqName(R.kt.to)]) });
  }
  function knightTap(i) {
    if (R.phase !== 'run' || R.busy) return;
    const k = R.kt;
    if (!D.knightMoves(k.pos).includes(i)) { board.mark(C.sqName(i), 'wrong', 300); board.shake(); return; }
    const last = { from: k.pos, to: i, piece: 'N' };
    k.pos = i; k.n++;
    knightDraw(last);
    if (i !== k.to) {
      if (k.n >= k.d) feedback(`Уже ${k.n} ${plural(k.n, 'ход', 'хода', 'ходов')} — кратчайший путь короче`, 'bad');
      return;
    }
    R.round++;
    R.busy = true;
    if (k.n === k.d) { R.score++; S.play('success'); feedback('Кратчайший путь!', 'ok'); board.celebrate(); }
    else { R.errors++; feedback(`Дошёл за ${k.n}, а можно за ${k.d}`, 'bad'); }
    hud();
    later(() => { R.busy = false; feedback(''); knightNext(); }, 650);
  }

  // ---------------- Шахи и взятия ----------------
  function checksNext() {
    const kind = R.round % 2 ? 'captures' : 'checks';
    let pos = null, p = null;
    for (let tries = 0; !pos && tries < 200; tries++) {
      p = byId.get(pool[Math.floor(Math.random() * pool.length)].id);
      if (R.used.has(p.id)) continue;
      pos = D.drillPosition(p.fen, p.moves[0], kind);
    }
    R.used.add(p.id);
    R.ck = { kind, st: pos.st, targets: pos.targets, found: new Set() };
    board.opts.onSquare = null;
    board.flip = pos.st.turn === 'b';
    R.busy = false;
    checksDraw();
    const n = pos.targets.size;
    text(`<b>${pos.st.turn === 'w' ? 'Ход белых' : 'Ход чёрных'}.</b> Найди ${kind === 'checks' ? (n === 1 ? 'единственный шах' : `все шахи: ${n}`) : (n === 1 ? 'единственное взятие' : `все взятия: ${n}`)}.`);
    $('#drill-step').textContent = `${R.round + 1}`;
  }
  function checksDraw(extra = {}) {
    const marks = { ...extra };
    for (const k of R.ck.found) marks[C.sq(k.slice(2, 4))] = 'good';
    board.set(R.ck.st, { interactive: R.phase === 'run' && !R.busy, marks });
  }
  function checksMove(m) {
    if (R.phase !== 'run' || R.busy) return;
    const ck = R.ck;
    const key = C.sqName(m.from) + C.sqName(m.to);
    if (ck.found.has(key)) { feedback('Этот ход уже найден'); checksDraw(); return; }
    if (!ck.targets.has(key)) {
      feedback(ck.kind === 'checks' ? 'Это не шах' : 'Это не взятие', 'bad');
      penalty();
      checksDraw({ [m.to]: 'wrong' });
      return;
    }
    ck.found.add(key);
    S.play(ck.kind === 'checks' ? 'check' : 'capture');
    if (ck.found.size < ck.targets.size) { feedback(`Найдено ${ck.found.size} из ${ck.targets.size}`, 'ok'); checksDraw(); return; }
    R.score++; R.round++;
    R.busy = true;
    feedback('Все найдены!', 'ok');
    checksDraw();
    board.celebrate();
    hud();
    later(() => { feedback(''); checksNext(); }, 700);
  }

  function onMove(m) {
    if (M().kind === 'sprint') sprintMove(m);
    else if (M().kind === 'checks') checksMove(m);
  }

  // ---------------- Итог ----------------
  function finish() {
    if (R.phase !== 'run') return;
    clearTimers();
    R.phase = 'done';
    R.busy = false;
    $('#drill-step').textContent = '';
    board.opts.onSquare = null;
    const res = D.recordRun(A, R.mode, R.score);
    save();
    const pts = D.runPoints(R.mode, R.score);
    x.track('drill', { pts }); // засчитываем после записи рекорда: достижения видят новый результат
    if (R.mode === 'squares') board.opts.coords = true;
    if (M().kind === 'checks') checksDraw(); else if (M().kind === 'sprint') draw(); else board.set(board.st, { interactive: false, last: board.last, stars: board.stars });
    const unit = { sprint: ['задача', 'задачи', 'задач'], squares: ['клетка', 'клетки', 'клеток'], knight: ['путь', 'пути', 'путей'], checks: ['позиция', 'позиции', 'позиций'] }[M().kind];
    const head = res.isNew && res.prev ? 'Новый рекорд!' : res.isNew ? 'Первый результат записан.' : `Рекорд: ${res.best}.`;
    text(`<b class="drill-big tnum">${R.score}</b> ${plural(R.score, ...unit)}. <b>${head}</b>${res.isNew && res.prev ? ` Прошлый — ${res.prev}.` : ''}`);
    feedback(pts ? `+${pts} ${plural(pts, 'очко', 'очка', 'очков')} к цели дня` : '', 'ok');
    if (res.isNew && res.prev) { S.play('fanfare'); board.celebrate(); setTimeout(() => FX.confetti(1.1), 250); }
    hud();
    actions([['start', 'Ещё раз', 'primary'], ['list', 'К тренировкам', 'ghost']]);
    if (R.misses.length) {
      $('#drill-misses').innerHTML = `<h3 class="setup-h">Ошибки — посмотри решение</h3><div class="miss-list">${R.misses.map((mi, i) => `<button class="miss-chip" data-miss="${i}">${i + 1}. рейтинг ${mi.p.rating}</button>`).join('')}</div>`;
    }
    x.onFinish?.();
  }

  // Разбор ошибки: позиция задачи и её решение по ходам
  function replay(mi, btn) {
    clearTimers();
    $('#drill-misses').querySelectorAll(".miss-chip").forEach((c) => c.classList.toggle('on', c === btn));
    let st = C.parseFEN(mi.p.fen), last = null;
    board.flip = st.turn === 'w';
    board.set(st, { interactive: false });
    mi.p.moves.forEach((u, i) => later(() => {
      const m = C.legalMoves(st).find((mv) => C.uci(mv) === u);
      if (!m) return;
      st = C.makeMove(st, m); last = m;
      board.set(st, { last, interactive: false, animate: true });
      if (i === mi.p.moves.length - 1) feedback(`Решение: ${mi.p.moves.slice(1).filter((_, j) => j % 2 === 0).map((v) => `${v.slice(0, 2)}–${v.slice(2, 4)}`).join(', ')}`);
    }, 500 + i * 750));
  }

  function leave() {
    if (R.phase === 'run') { clearTimers(); R.phase = 'intro'; } // ушли с экрана — забег прерван без записи
    clearTimers();
  }

  // Enter на экране забега: начать / ещё раз
  function enter() {
    if (R.phase === 'run') return false;
    start();
  }

  // ---------------- Экран «Тренировки» ----------------
  function dailyInfo() {
    const key = x.dayKey();
    return { done: A.dailyDone[key], streak: D.dailyStreak(A, key) };
  }
  function renderList() {
    loadPool();
    const d = dailyInfo();
    const best = (m) => D.bestOf(A, m);
    const item = (h, ic, t, s, right, cls = '') => `
      <a class="lesson-item ${cls}" href="${h}">
        <span class="lesson-icon">${ic}</span>
        <span><div class="t">${t}</div><div class="s">${s}</div></span>
        <span class="pz-count">${right}</span>
      </a>`;
    const rec = (m) => (best(m) ? `рекорд ${best(m)}` : 'Начать');
    $('#arcade-body').innerHTML = `
      <div class="lesson-list">
        ${item('#/puzzle/daily', icon('target'), 'Задача дня',
          d.done ? `Решена сегодня${d.streak > 1 ? ` · ${d.streak} ${plural(d.streak, 'день', 'дня', 'дней')} подряд` : ''}` : d.streak ? `Серия ${d.streak} ${plural(d.streak, 'день', 'дня', 'дней')} — не прерви её` : 'Одна задача в день, под твой уровень',
          d.done ? icon('check') : 'Решить', d.done ? 'is-done' : '')}
      </div>
      <h3 class="setup-h">На время</h3>
      <div class="lesson-list">
        ${item('#/drill/sprint3', icon('bolt'), 'Спринт · 3 минуты', 'Задачи всё сложнее, три жизни', rec('sprint3'))}
        ${item('#/drill/sprint5', icon('bolt'), 'Спринт · 5 минут', 'Больше времени — дальше по лесенке', rec('sprint5'))}
      </div>
      <h3 class="setup-h">Зрение доски</h3>
      <div class="lesson-list">
        ${item('#/drill/squares', icon('eye'), 'Найди клетку', 'Учим координаты: 30 секунд без подписей', rec('squares'))}
        ${item('#/drill/knight', '<span class="glyph">♞︎</span>', 'Ход конём', 'Кратчайший путь до звёздочки', rec('knight'))}
        ${item('#/drill/checks', icon('target'), 'Шахи и взятия', 'Найди все шахи и все взятия в позиции', rec('checks'))}
      </div>`;
  }

  // ---------------- Для других экранов ----------------
  return {
    open, leave, enter, renderList, loadPool,
    /** id задачи дня из пула [{ id, rating }]. */
    dailyId(poolBase, rating) { const id = D.dailyPick(A, poolBase, rating, x.dayKey()); save(); return id; },
    /** Отметить задачу дня; возвращает текст для подсказки после решения. */
    dailySolved(clean) {
      const first = D.dailySolved(A, clean, x.dayKey());
      const n = D.dailyStreak(A, x.dayKey());
      A.bestDaily = Math.max(A.bestDaily || 0, n);
      save();
      return first ? (n > 1 ? `Задача дня: ${n} ${plural(n, 'день', 'дня', 'дней')} подряд.` : 'Задача дня решена.') : '';
    },
    dailyDone: () => !!A.dailyDone[x.dayKey()],
    stats: () => ({ sprintBest: Math.max(D.bestOf(A, 'sprint3'), D.bestOf(A, 'sprint5')), dailyStreak: Math.max(D.dailyStreak(A, x.dayKey()), A.bestDaily || 0), squaresBest: D.bestOf(A, 'squares') }),
    reload() { A = D.load(localStorage.getItem(D.KEY)); },
  };
}
