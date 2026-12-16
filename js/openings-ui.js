// Экраны тренажёра дебютов: список дебютов (#/openings) и тренировка линии (#/opening/<дебют>/<линия>).
// Два режима: «Изучить» — ход подсвечен и объяснён; «По памяти» — без подсказок, итог идёт в интервальное
// повторение (js/openings.js). Очередь повторения — #/opening/review.
// Доску, звуки и учёт очков даёт app.js через deps, чтобы не дублировать их здесь.
import * as C from './chess.js';
import * as O from './openings.js';

export function createOpenings({ Board, icon, glyphIcon, plural, track, S, chime, haptic, onChange }) {
  const $ = (s) => document.querySelector(s);
  let state = O.load(localStorage.getItem(O.KEY));
  const save = () => { localStorage.setItem(O.KEY, JSON.stringify(state)); onChange?.(); };

  const T = { o: null, k: 0, steps: [], ply: 0, mode: 'learn', me: 'w', errs: 0, wrongHere: 0, hint: 0, done: false, busy: false, timer: 0, queue: null, qi: 0 };
  const board = new Board($('#op-board'), { onMove });

  const nLines = (n) => `${n} ${plural(n, 'линия', 'линии', 'линий')}`;
  const nMoves = (n) => `${n} ${plural(n, 'ход', 'хода', 'ходов')}`;
  const inDays = (due) => {
    const d = Math.max(0, Math.round((due - O.dayStart(Date.now())) / 864e5));
    return d <= 0 ? 'сегодня' : d === 1 ? 'завтра' : `через ${d} ${plural(d, 'день', 'дня', 'дней')}`;
  };
  const mv = (i) => `${O.moveNo(i)} ${O.ruSan(T.steps[i].san)}`;
  const due = () => O.dueLines(state);

  // ---------------- Список ----------------
  function lineStatus(id) {
    const r = state.lines[id];
    if (!r) return { cls: '', ic: 'book', s: 'Не изучена' };
    if (r.due <= Date.now()) return { cls: 'is-due', ic: 'repeat', s: 'Пора повторить' };
    if (O.isKnown(r)) return { cls: 'is-done', ic: 'check', s: `Выучена · повтор ${inDays(r.due)}` };
    return { cls: 'is-learning', ic: 'repeat', s: `Изучена · повтор ${inDays(r.due)}` };
  }

  function renderList() {
    const sum = O.summary(state);
    $('#op-count').textContent = `${sum.linesLearned}/${O.ALL_LINES.length}`;
    $('#op-bar').style.width = `${(sum.linesLearned / O.ALL_LINES.length) * 100}%`;
    const d = due().length;
    let sub, href = '', count = '';
    if (d) { sub = `${d} ${plural(d, 'линия ждёт', 'линии ждут', 'линий ждут')} повторения`; href = 'href="#/opening/review"'; count = `<span class="pz-count">${d}</span>`; }
    else if (sum.linesLearned) {
      const next = Math.min(...Object.values(state.lines).map((r) => r.due));
      sub = `Следующее повторение ${inDays(next)}`;
    } else sub = 'Изученные линии будут возвращаться сюда, пока не запомнятся надолго';
    $('#op-review').innerHTML = `
      <${href ? 'a' : 'div'} class="lesson-item review-item ${href ? '' : 'is-idle'}" ${href}>
        <span class="lesson-icon">${icon('repeat')}</span>
        <span><div class="t">Повторение дебютов</div><div class="s">${sub}</div></span>
        ${count}
      </${href ? 'a' : 'div'}>`;
    const group = (side, title) => `<h3 class="setup-h">${title}</h3>` + O.OPENINGS.filter((o) => o.side === side).map((o) => {
      const st = O.openingStats(state, o);
      return `
      <section class="section op-card" id="op-${o.id}">
        <header class="op-head">
          <div class="board mini-board op-mini" data-op="${o.id}" aria-hidden="true"></div>
          <span class="op-head-t"><b>${o.name}</b><small>${o.text}</small></span>
          <span class="section-count ${st.learned === st.total ? 'is-full' : ''}">${st.learned}/${st.total}</span>
        </header>
        <div class="lesson-list">${o.lines.map((l, k) => {
          const id = O.lineId(o, k), ls = lineStatus(id);
          const learned = !!state.lines[id];
          return `
          <a class="lesson-item op-line ${ls.cls}" href="#/opening/${o.id}/${k + 1}${learned ? '/drill' : ''}">
            <span class="lesson-icon">${icon(ls.ic)}</span>
            <span><div class="t">${l.name}</div><div class="s">${ls.s} · ${nMoves(Math.ceil(O.lineSteps(o, k).length / 2))}</div></span>
            <span class="op-go">${learned ? 'По памяти' : 'Изучить'}</span>
          </a>`;
        }).join('')}</div>
      </section>`;
    }).join('');
    $('#op-list').innerHTML = group('w', 'За белых') + group('b', 'За чёрных');
    // миниатюры: позиция после главных ходов первой линии
    for (const el of $('#op-list').querySelectorAll('.op-mini')) {
      const o = O.OPENINGS.find((x) => x.id === el.dataset.op);
      const steps = O.lineSteps(o, 0), n = Math.min(o.show ?? 4, steps.length);
      const b = new Board(el, { coords: false, silent: true });
      b.flip = o.side === 'b';
      b.set(steps[n - 1].after, { last: steps[n - 1].m, interactive: false });
    }
  }

  // ---------------- Тренировка ----------------
  function open(id, n, mode) {
    clearTimeout(T.timer);
    if (id === 'review') {
      if (!T.queue || n === undefined) { T.queue = due().map((x) => x.id); T.qi = 0; } else T.qi = n;
      if (T.qi >= T.queue.length) { location.replace('#/openings'); return; }
      const x = O.findLine(T.queue[T.qi]);
      T.o = x.o; T.k = x.k; T.mode = 'drill';
    } else {
      T.queue = null;
      T.o = O.OPENINGS.find((o) => o.id === id) || O.OPENINGS[0];
      T.k = Math.max(0, Math.min(T.o.lines.length - 1, n || 0));
      T.mode = mode === 'drill' ? 'drill' : 'learn';
    }
    T.steps = O.lineSteps(T.o, T.k);
    T.me = T.o.side;
    $('#op-title').textContent = T.o.name;
    start();
  }

  const myIdx = (i) => (i % 2 === 0) === (T.me === 'w');

  function start() {
    clearTimeout(T.timer);
    T.ply = 0; T.errs = 0; T.wrongHere = 0; T.hint = 0; T.done = false; T.busy = false;
    board.flip = T.me === 'b';
    feedback('');
    if (!myIdx(0)) { T.busy = true; draw(); T.timer = setTimeout(reply, 650); }
    else { draw(); }
  }

  // Ход соперника по линии
  function reply() {
    T.busy = false;
    if (T.ply < T.steps.length) T.ply++;
    if (T.ply >= T.steps.length) return finish();
    draw();
  }

  function draw() {
    const cur = T.steps[T.ply];
    const st = T.done ? T.steps.at(-1).after : cur.before;
    const last = T.ply > 0 ? T.steps[T.ply - 1].m : null;
    let marks = {};
    if (!T.done && !T.busy && T.mode === 'learn') marks = { [cur.m.from]: 'hintsq', [cur.m.to]: 'good' };
    else if (!T.done && !T.busy && T.hint) marks = T.hint > 1 ? { [cur.m.from]: 'hintsq', [cur.m.to]: 'good' } : { [cur.m.from]: 'hintsq' };
    board.set(st, { last, marks, interactive: !T.done && !T.busy });
    renderText();
    renderMoves();
    renderChrome();
  }

  function renderText() {
    const prev = T.ply > 0 ? T.ply - 1 : -1;
    const prevNote = prev >= 0 ? `<span class="op-prev"><b>${mv(prev)}</b> ${T.steps[prev].note}</span>` : '';
    let html;
    if (T.done) html = `<span class="op-prev"><b>${mv(T.steps.length - 1)}</b> ${T.steps.at(-1).note}</span>`;
    else if (T.busy) html = prevNote || `<b>${T.o.lines[T.k].name}.</b> ${T.me === 'b' ? 'Белые делают первый ход.' : ''}`;
    else if (T.mode === 'learn') html = `${prevNote}<span><b>Твой ход: ${mv(T.ply)}.</b> ${T.steps[T.ply].note}</span>`;
    else html = `${prevNote}<span><b>Твой ход.</b> ${T.ply < 2 ? 'Что играют в этой линии?' : 'Какой ход дальше по плану?'}</span>`;
    $('#op-text').innerHTML = html;
  }

  function renderMoves() {
    const n = T.done ? T.steps.length : T.ply;
    let html = '';
    for (let i = 0; i < n; i++) {
      if (i % 2 === 0) html += `<b>${i / 2 + 1}.</b>`;
      html += `<span class="mv ${i === n - 1 ? 'cur' : ''} ${myIdx(i) ? 'mine' : ''}">${O.ruSan(T.steps[i].san)}</span>`;
    }
    if (!T.done) html += `${n % 2 === 0 ? `<b>${n / 2 + 1}.</b>` : ''}<span class="mv op-q">?</span>`;
    const el = $('#op-moves');
    el.innerHTML = html;
    el.scrollLeft = el.scrollWidth;
  }

  function renderChrome() {
    const review = !!T.queue;
    $('#op-step').textContent = review ? `${T.qi + 1}/${T.queue.length}` : `${T.k + 1}/${T.o.lines.length}`;
    $('#op-mode').hidden = review;
    $('#op-mode').querySelectorAll('button').forEach((b) => {
      const on = b.dataset.mode === T.mode;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', on);
    });
    $('#op-back').hidden = T.mode !== 'learn' || T.done;
    $('#op-back').disabled = T.busy || T.ply < 2;
    $('#op-hint').hidden = T.mode !== 'drill' || T.done;
    $('#op-next').hidden = !T.done;
    $('#op-retry').textContent = T.done ? 'Ещё раз' : 'Заново';
    const r = state.lines[O.lineId(T.o, T.k)];
    $('#op-meta').textContent = [T.o.lines[T.k].name, nMoves(Math.ceil(T.steps.length / 2)),
      r ? (r.due <= Date.now() ? 'пора повторить' : `повтор ${inDays(r.due)}`) : 'ещё не изучена'].join(' · ');
  }

  function feedback(text, kind = '') {
    const el = $('#op-feedback');
    el.textContent = text;
    el.className = 'feedback ' + kind;
  }

  function onMove(m) {
    if (T.done || T.busy) return;
    const exp = T.steps[T.ply];
    if (C.uci(m) !== C.uci(exp.m)) {
      S.play('error');
      board.shake();
      if (T.mode === 'learn') feedback(`В этой линии играют ${mv(T.ply)}. Сходи по подсветке.`, 'bad');
      else {
        T.errs++;
        T.wrongHere++;
        if (T.wrongHere >= 2 && !T.hint) T.hint = 1;
        feedback(T.wrongHere >= 2 ? 'Не тот ход. Подсветили фигуру, которой нужно ходить.' : 'Не тот ход. Вспомни план и попробуй ещё.', 'bad');
      }
      draw();
      return;
    }
    T.ply++;
    T.wrongHere = 0;
    T.hint = 0;
    if (T.ply >= T.steps.length) { finish(); return; }
    T.busy = true;
    feedback(T.mode === 'learn' ? '' : 'Верно!', 'ok');
    draw();
    T.timer = setTimeout(() => { reply(); if (!T.done) feedback(''); }, 650);
  }

  function finish() {
    T.done = true;
    T.busy = false;
    const id = O.lineId(T.o, T.k);
    let text;
    if (T.mode === 'learn') {
      const fresh = !state.lines[id];
      O.learn(state, id);
      save();
      if (fresh) track('opening');
      text = fresh ? 'Линия изучена! Завтра проверим, как ты её запомнил.' : 'Линия пройдена. Проверь себя по памяти.';
    } else {
      const { rec, counted } = O.drill(state, id, T.errs);
      save();
      if (counted) track('opening');
      text = T.errs
        ? `Ошибок: ${T.errs}. Повторим завтра — так линия запомнится лучше.`
        : counted ? `Без ошибок! Следующее повторение ${inDays(rec.due)}.` : 'Без ошибок! Повторение по расписанию — в списке дебютов.';
    }
    feedback(text, T.errs ? '' : 'ok');
    if (!T.errs) { chime(); requestAnimationFrame(() => board.celebrate()); }
    haptic();
    $('#op-next').textContent = nextLabel();
    draw();
  }

  function nextLabel() {
    if (T.queue) return T.qi < T.queue.length - 1 ? 'Следующая линия' : 'Готово';
    if (T.mode === 'learn') return 'Проверить по памяти';
    return T.k < T.o.lines.length - 1 ? 'Следующая линия' : 'К дебютам';
  }

  function next() {
    if (!T.done) return;
    if (T.queue) { location.hash = T.qi < T.queue.length - 1 ? `#/opening/review/${T.qi + 2}` : '#/openings'; return; }
    if (T.mode === 'learn') { location.hash = `#/opening/${T.o.id}/${T.k + 1}/drill`; return; }
    if (T.k < T.o.lines.length - 1) {
      const nk = T.k + 1;
      location.hash = `#/opening/${T.o.id}/${nk + 1}${state.lines[O.lineId(T.o, nk)] ? '/drill' : ''}`;
    } else location.hash = '#/openings';
  }

  function back() {
    if (T.mode !== 'learn' || T.busy || T.done || T.ply < 2) return;
    T.ply -= 2;
    feedback('');
    draw();
  }

  function hint() {
    if (T.mode !== 'drill' || T.done || T.busy) return;
    T.errs++;
    T.hint = Math.min(2, T.hint + 1);
    feedback(T.hint > 1 ? 'Сходи с синей клетки на зелёную.' : 'Обрати внимание на подсвеченную фигуру.');
    draw();
  }

  $('#op-next').onclick = next;
  $('#op-retry').onclick = start;
  $('#op-back').onclick = back;
  $('#op-hint').onclick = hint;
  $('#op-mode').querySelectorAll('button').forEach((b) => {
    b.onclick = () => { if (b.dataset.mode !== T.mode) location.replace(`#/opening/${T.o.id}/${T.k + 1}${b.dataset.mode === 'drill' ? '/drill' : ''}`); };
  });

  return {
    renderList, open, next, back, hint,
    stop: () => { clearTimeout(T.timer); T.busy = false; },
    done: () => T.done,
    state: () => state,
    reload: () => { state = O.load(localStorage.getItem(O.KEY)); },
    dueCount: () => due().length,
    firstDue: () => due()[0] || null,
    summary: () => O.summary(state),
    stats: (o) => O.openingStats(state, o),
  };
}
