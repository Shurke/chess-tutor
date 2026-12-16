// Экраны персонального тренера: «Тренер» (#/coach) — главная мысль, план на день с объяснениями, профиль навыков,
// свои ошибки и отчёт за неделю; «Мои ошибки» (#/coach/mistakes, #/coach/m/<id>) — позиции из своих партий,
// где нужно найти ход, который был нужен. Логика — в js/coach.js, данные о прогрессе собирает app.js (deps.data()).
import * as C from './chess.js';
import * as V from './review.js';
import * as K from './coach.js';
import * as X from './explain.js';

export function createCoach({ Board, icon, plural, S, chime, haptic, E, drawArrows, mateMap, linePlayer, stopLine, track, trainer, save, data, gameExists, onChange }) {
  const $ = (s) => document.querySelector(s);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  const dateText = (t) => { const d = new Date(t); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
  const rangeText = (a, b) => {
    const x = new Date(`${a}T12:00`), y = new Date(`${b}T12:00`);
    return x.getMonth() === y.getMonth() ? `${x.getDate()}–${y.getDate()} ${MONTHS[y.getMonth()]}` : `${dateText(x)} – ${dateText(y)}`;
  };
  const inDays = (due) => {
    const d = Math.max(0, Math.round((due - K.dayStart(Date.now())) / 864e5));
    return d <= 0 ? 'сегодня' : d === 1 ? 'завтра' : `через ${d} ${plural(d, 'день', 'дня', 'дней')}`;
  };
  let weekTab = 0;

  // ---------------- Экран «Тренер» ----------------
  function greet() {
    const h = new Date().getHours();
    return h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер';
  }

  function radar(prof) {
    const N = prof.length, R = 74, cx = 110, cy = 96;
    const pt = (i, f) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / N; return [cx + Math.cos(a) * R * f, cy + Math.sin(a) * R * f]; };
    const poly = (f) => prof.map((_, i) => pt(i, typeof f === 'function' ? f(i) : f).map((v) => v.toFixed(1)).join(',')).join(' ');
    const rings = [0.25, 0.5, 0.75, 1].map((f) => `<polygon class="rd-ring" points="${poly(f)}"/>`).join('');
    const axes = prof.map((_, i) => { const [x, y] = pt(i, 1); return `<line class="rd-axis" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`; }).join('');
    const known = prof.some((x) => x.score != null);
    const shape = known ? `<polygon class="rd-shape" points="${poly((i) => Math.max(0.06, (prof[i].score ?? 0) / 100))}"/>`
      + prof.map((x, i) => (x.score == null ? '' : `<circle class="rd-dot" cx="${pt(i, Math.max(0.06, x.score / 100))[0].toFixed(1)}" cy="${pt(i, Math.max(0.06, x.score / 100))[1].toFixed(1)}" r="3"/>`)).join('') : '';
    const labels = prof.map((x, i) => {
      const [lx, ly] = pt(i, 1.22);
      const anchor = Math.abs(lx - cx) < 4 ? 'middle' : lx > cx ? 'start' : 'end';
      return `<text class="rd-label ${x.score == null ? 'is-unknown' : ''}" x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="${anchor}">${x.short}${x.score == null ? '' : ` ${x.score}`}</text>`;
    }).join('');
    return `<svg class="radar" viewBox="-34 -4 288 204" role="img" aria-label="Профиль навыков: ${prof.map((x) => `${x.name} ${x.score ?? 'нет данных'}`).join(', ')}">${rings}${axes}${shape}${labels}</svg>`;
  }

  function skillRows(prof, focus) {
    return `<div class="sk-list">${prof.map((x) => `
      <div class="sk-row ${x.id === focus ? 'is-focus' : ''}">
        <span class="sk-name">${x.name}${x.id === focus ? '<em class="sk-tag">фокус</em>' : ''}</span>
        <span class="sk-val tnum">${x.score ?? '—'}</span>
        <span class="pbar"><i class="${x.score == null ? '' : x.score < 50 ? 'lo' : x.score < 70 ? 'mid' : 'hi'}" style="width:${x.score ?? 0}%"></i></span>
        <small class="sk-note">${x.note || (x.score == null ? `пока мало данных · ${x.text}` : x.text)}</small>
      </div>`).join('')}</div>`;
  }

  function planList(items) {
    return `<ol class="cplan">${items.map((x, i) => `
      <li class="cplan-item ${x.done ? 'is-done' : ''}">
        <a href="${x.h}">
          <span class="cplan-n">${x.done ? icon('check') : i + 1}</span>
          <span class="cplan-body"><b>${esc(x.t)}</b><small>${esc(x.why)}</small></span>
          <em class="tnum">${x.v || ''}</em>
        </a>
      </li>`).join('')}</ol>`;
  }

  function mistakesCard(d) {
    const ms = d.ms;
    const minis = d.recent.slice(0, 4);
    const body = !ms.total
      ? `<p class="pempty">${d.gamesTotal ? 'В разобранных партиях серьёзных ошибок не нашлось — так держать!' : 'Сыграй партию с компьютером — я разберу её и сложу сюда позиции, где ты ошибся. Каждую будем повторять, пока не закрепится.'}</p>
         ${d.gamesTotal ? '' : '<a class="btn primary" href="#/play/new">Сыграть партию</a>'}`
      : `<div class="cm-stats">
          <span><b class="tnum">${ms.due}</b><small>${plural(ms.due, 'ждёт', 'ждут', 'ждут')} сегодня</small></span>
          <span><b class="tnum">${ms.active}</b><small>в работе</small></span>
          <span><b class="tnum">${ms.fixed}</b><small>${plural(ms.fixed, 'исправлена', 'исправлены', 'исправлено')}</small></span>
        </div>
        ${minis.length ? `<div class="cm-minis">${minis.map(([id, r]) => `
          <a class="cm-mini" href="#/coach/m/${id}" aria-label="${esc(K.MOTIFS[r.motif]?.name || 'Ошибка')}, ${dateText(r.at)}">
            <div class="board mini-board" data-fen="${esc(r.fen)}" aria-hidden="true"></div>
            <small>${K.MOTIFS[r.motif]?.name || 'Ошибка'}</small>
          </a>`).join('')}</div>` : ''}
        ${ms.due ? `<a class="btn primary" href="#/coach/mistakes">${icon('repeat')}<span>Повторить ${ms.due} ${plural(ms.due, 'позицию', 'позиции', 'позиций')}</span></a>`
          : ms.active ? `<p class="pnote">Следующее повторение ${inDays(d.nextDue)}.</p>` : ''}`;
    return `<section class="pcard cm-card"><header class="pcard-h"><h3>Мои ошибки из партий</h3>${ms.total ? `<span class="pcard-x tnum">${ms.total}</span>` : ''}</header>${body}</section>`;
  }

  const delta = (a, b, unit = '') => {
    if (a == null || b == null || a === b) return '';
    const d = a - b;
    return `<em class="${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d)}${unit}</em>`;
  };
  function weekCard(d) {
    const rep = weekTab ? d.weeks.prev : d.weeks.cur;
    const c = rep.cur, p = rep.prev;
    const tile = (label, v, dl) => `<span class="wk-tile"><small>${label}</small><b class="tnum">${v}</b>${dl}</span>`;
    return `<section class="pcard wk-card">
      <header class="pcard-h"><h3>Неделя · ${rangeText(rep.start, rep.end)}</h3></header>
      <div class="seg wk-seg" role="tablist">
        <button role="tab" aria-selected="${!weekTab}" class="${weekTab ? '' : 'on'}" data-wk="0">Эта неделя</button>
        <button role="tab" aria-selected="${!!weekTab}" class="${weekTab ? 'on' : ''}" data-wk="1">Прошлая</button>
      </div>
      <div class="wk-tiles">
        ${tile('Дни занятий', `${c.active}<i>/7</i>`, delta(c.active, p.active))}
        ${tile('Задачи', c.p, delta(c.p, p.p))}
        ${tile('Партии', c.games || c.g, delta(c.games || c.g, p.games || p.g))}
        ${tile('Точность', c.acc != null ? `${c.acc}%` : '—', delta(c.acc, p.acc, '%'))}
      </div>
      <ul class="wk-ins">${rep.insights.map((x) => `<li class="${x.tone}"><span class="wk-ic">${icon(x.ic)}</span><span>${esc(x.text)}</span></li>`).join('')}</ul>
      ${rep.focus ? `<p class="wk-focus">${icon('target')}<span><b>Фокус ${weekTab ? 'этой' : 'следующей'} недели:</b> ${esc(rep.focus.text)}</span></p>` : ''}
    </section>`;
  }

  function renderScreen() {
    const d = data();
    const next = d.plan.find((x) => !x.done);
    const doneN = d.plan.filter((x) => x.done).length;
    $('#coach-body').innerHTML = `
      <section class="coach-hero">
        <span class="coach-ava" aria-hidden="true">${icon('spark')}</span>
        <div class="coach-hero-t">
          <small>${greet()}! · Тренер</small>
          <h3>${esc(d.head.title)}</h3>
          <p>${esc(d.head.text)}</p>
          ${d.study.busy ? `<p class="coach-study"><span class="spin" aria-hidden="true"></span>Разбираю твои партии: ${d.study.done} из ${d.study.total}…</p>`
            : d.study.pending ? `<p class="coach-study">${d.study.pending} ${plural(d.study.pending, 'партия ждёт', 'партии ждут', 'партий ждут')} разбора — открой этот экран ненадолго, и я их изучу.</p>` : ''}
          ${next ? `<a class="btn primary coach-go" href="${next.h}">${icon('play')}<span>${doneN ? 'Продолжить' : 'Начать'}: ${esc(next.t)}</span></a>`
            : `<p class="coach-done">${icon('check')} План на сегодня выполнен. Отличная работа!</p>`}
        </div>
      </section>
      <div class="coach-grid">
        <section class="pcard plan-card">
          <header class="pcard-h"><h3>План на сегодня</h3><span class="pcard-x tnum">${doneN}/${d.plan.length}</span></header>
          ${planList(d.plan)}
          <p class="pnote">План собран из твоих ошибок в партиях и задачах, повторений и следующего урока. Он не меняется в течение дня — разве что добавятся ошибки из новой партии.</p>
        </section>
        ${mistakesCard(d)}
        <section class="pcard sk-card">
          <header class="pcard-h"><h3>Профиль навыков</h3></header>
          ${radar(d.prof)}
          ${skillRows(d.prof, d.head.skill)}
          <p class="pnote">Оценки по последним 10 партиям, задачам по темам, дебютам и тренировкам. Чем больше играешь и решаешь, тем точнее профиль.</p>
        </section>
        ${weekCard(d)}
      </div>`;
    for (const el of document.querySelectorAll('#coach-body .cm-mini .board')) {
      const b = new Board(el, { coords: false, silent: true });
      const st = C.parseFEN(el.dataset.fen);
      b.flip = st.turn === 'b';
      b.set(st, { interactive: false });
    }
    for (const b of document.querySelectorAll('#coach-body [data-wk]')) b.onclick = () => { weekTab = +b.dataset.wk; haptic(); renderScreen(); };
  }

  // ---------------- «Мои ошибки» ----------------
  const T = { queue: [], qi: 0, id: null, r: null, st: null, me: 'w', clean: true, errs: 0, hint: 0, solved: false, busy: false, run: 0, single: false, results: [] };
  const board = new Board($('#cm-board'), { onMove });

  function open(id) {
    T.run++;
    T.single = !!id && id !== 'mistakes';
    if (T.single) {
      if (!trainer().mist[id]) { location.replace('#/coach'); return; }
      T.queue = [id];
    } else T.queue = K.dueMistakes(trainer()).slice(0, 8);
    T.qi = 0;
    T.results = [];
    if (!T.queue.length) return finish(true);
    start();
  }

  function start() {
    T.id = T.queue[T.qi];
    T.r = trainer().mist[T.id];
    T.st = C.parseFEN(T.r.fen);
    T.me = T.st.turn;
    stopLine();
    T.clean = true; T.errs = 0; T.hint = 0; T.solved = false; T.busy = false;
    board.flip = T.me === 'b';
    const played = V.fromUci(T.st, T.r.u);
    const sanPlayed = played ? V.san(T.st, played) : T.r.u;
    const M = K.MOTIFS[T.r.motif];
    $('#cm-step').textContent = T.single ? '' : `${T.qi + 1}/${T.queue.length}`;
    $('#cm-text').innerHTML = `<b>${T.me === 'w' ? 'Ход белых' : 'Ход чёрных'}.</b> Партия ${dateText(T.r.at)}, ${Math.floor(T.r.k / 2) + 1}-й ход. Ты сыграл <b class="cm-bad">${esc(sanPlayed)}${T.r.cls === 'blunder' ? '??' : '?'}</b> — найди ход сильнее.`;
    $('#cm-tag').innerHTML = `${M ? `<span class="cm-motif">${M.name}</span>` : ''}${T.r.n ? `<span>повторение ${Math.min(T.r.st + 1, K.INTERVALS.length + 1)} из ${K.INTERVALS.length + 1}</span>` : '<span>впервые</span>'}`;
    $('#cm-more').innerHTML = '';
    feedback('');
    buttons();
    draw();
    // напоминание: какой ход был сыгран в партии
    if (played) drawArrows(board, [{ from: played.from, to: played.to, cls: 'played' }]);
  }

  function draw(marks) {
    board.set(T.st, { marks, interactive: !T.solved && !T.busy });
  }
  function feedback(text, kind = '') {
    const el = $('#cm-feedback');
    el.textContent = text;
    el.className = 'feedback ' + kind;
  }
  function buttons() {
    $('#cm-hint').hidden = T.solved;
    $('#cm-show').hidden = T.solved || T.errs + T.hint < 2;
    $('#cm-next').hidden = !T.solved;
    $('#cm-next').textContent = T.single || T.qi >= T.queue.length - 1 ? 'Готово' : 'Дальше';
  }

  async function onMove(m) {
    if (T.solved || T.busy) return;
    drawArrows(board, []);
    const u = C.uci(m);
    const after = C.makeMove(T.st, m);
    if (u === T.r.b || C.status(after) === 'mate') return solved(m, true);
    T.busy = true;
    const run = T.run;
    draw();
    board.set(after, { last: m, interactive: false });
    feedback('Проверяю ход…');
    const r = await E.analyse(after, { time: 350, depth: 18 });
    if (run !== T.run || T.id == null) return;
    T.busy = false;
    const a = { s: r.score, m: r.mate, b: r.move, pv: r.pv || [] };
    if (K.altOk(T.r, a)) return solved(m, false, false, a);
    T.clean = false;
    T.errs++;
    S.play('error');
    board.shake();
    const reply = a.pv.length ? V.sanLine(after, a.pv, 1) : '';
    feedback(reply ? `Не то: у соперника есть ${reply}. Попробуй ещё раз!` : 'Не то. Попробуй ещё раз!', 'bad');
    draw();
    if (T.errs >= 2 && !T.hint) hint();
    buttons();
  }

  function hint() {
    if (T.solved || T.busy) return;
    T.clean = false;
    T.hint++;
    const b = T.r.b;
    if (T.hint === 1) {
      feedback(`${feedbackText()}Обрати внимание на подсвеченную фигуру.`);
      draw({ [C.sq(b.slice(0, 2))]: 'hintsq' });
    } else {
      feedback('Сходи с синей клетки на зелёную.');
      draw({ [C.sq(b.slice(0, 2))]: 'hintsq', [C.sq(b.slice(2, 4))]: 'good' });
    }
    buttons();
  }
  const feedbackText = () => {
    const M = K.MOTIFS[T.r.motif];
    const tip = { mateMissed: 'Здесь есть мат. ', fork: 'Ищи вилку. ', free: 'Что-то можно забрать. ', hanging: 'Сначала подумай о безопасности своих фигур. ', mateAllowed: 'Соперник угрожает матом. ', threat: 'Что задумал соперник? ' };
    return M ? tip[T.r.motif] || '' : '';
  };

  function show() {
    const m = V.fromUci(T.st, T.r.b);
    if (m) { T.clean = false; solved(m, true, true); }
  }

  function solved(m, isBest, shown = false, alt = null) {
    T.solved = true;
    T.busy = false;
    const after = C.makeMove(T.st, m);
    const best = V.fromUci(T.st, T.r.b);
    const bestSan = best ? V.san(T.st, best) : '';
    board.set(after, { last: m, interactive: false });
    if (!shown) { chime(); requestAnimationFrame(() => board.celebrate()); haptic(); }
    const res = K.answer(trainer(), T.id, T.clean);
    save();
    if (!shown) track('puzzle');
    T.results.push(T.clean);
    // Объяснение: вариант, который нашёл ученик (или лучший из анализа партии), с пометками и картой мата
    const u = C.uci(m);
    const pv = alt ? [u, ...(alt.pv || [])] : u === T.r.b && T.r.pv ? T.r.pv.split(' ') : [u];
    const ex = X.explainLine(T.st, pv.slice(0, 9), { cp: alt ? -V.povCp(alt) : T.r.s0 });
    const played = V.fromUci(T.st, T.r.u);
    const head = shown ? `Нужный ход — ${bestSan}.` : isBest ? (T.clean ? `Верно! ${bestSan}.` : `Да, ${bestSan}.`) : `Тоже сильный ход! Движок предпочитал ${bestSan}.`;
    const sched = res.fixed ? 'Ошибка исправлена насовсем — ты нашёл ход во всех повторениях!'
      : res.next ? `Эта позиция вернётся ${res.next === 1 ? 'завтра' : `через ${res.next} ${plural(res.next, 'день', 'дня', 'дней')}`}.` : '';
    feedback(`${head} ${sched}`, shown ? '' : 'ok');
    $('#cm-more').innerHTML = X.toHTML(ex, {
      title: isBest ? 'Почему этот ход лучший' : 'Почему твой ход тоже хорош',
      wrong: T.r.why ? { title: `Почему не ${played ? V.san(T.st, played) : T.r.u}?`, text: T.r.why } : null,
      extra: gameExists(T.r.g) ? `<a class="link-btn cm-game" href="#/review/${T.r.g}">Открыть разбор этой партии</a>` : '',
      play: true,
    }).replace('class="card ex-card"', 'class="card ex-card cm-explain"');
    const arrows = () => {
      if (ex?.mate) { mateMap(board, ex.mate, $('#cm-more')); return; }
      // твой ход из партии (красная) и лучший ход (зелёная)
      const arr = [];
      if (played && C.uci(played) !== u) arr.push({ from: played.from, to: played.to, cls: 'played blunder' });
      if (best && !isBest) arr.push({ from: best.from, to: best.to, cls: 'best' });
      drawArrows(board, arr);
    };
    arrows();
    linePlayer(board, T.st, pv.slice(0, 9), $('#cm-more'), () => { board.set(after, { last: m, interactive: false }); drawArrows(board, []); arrows(); });
    buttons();
    onChange?.();
  }

  function next() {
    if (!T.solved) return;
    if (!T.single && T.qi < T.queue.length - 1) { T.qi++; start(); window.scrollTo(0, 0); return; }
    finish(false);
  }

  function finish(empty) {
    stopLine();
    T.id = null;
    drawArrows(board, []);
    const ms = K.mistakeStats(trainer());
    const clean = T.results.filter(Boolean).length;
    $('#cm-step').textContent = '';
    $('#cm-tag').innerHTML = '';
    $('#cm-text').innerHTML = empty
      ? (ms.active ? `<b>На сегодня всё повторено.</b> Следующая позиция — ${inDays(nextDue())}.` : '<b>Здесь пока пусто.</b> После каждой партии я нахожу моменты, где ты ошибся, и кладу их сюда.')
      : `<b>Готово!</b> ${T.results.length} ${plural(T.results.length, 'позиция', 'позиции', 'позиций')}, с первой попытки — ${clean}.${ms.fixed ? ` Исправлено насовсем: ${ms.fixed}.` : ''}`;
    board.flip = false;
    board.set(C.parseFEN(T.r?.fen || V.START_FEN), { interactive: false });
    feedback('');
    $('#cm-hint').hidden = true; $('#cm-show').hidden = true;
    $('#cm-next').hidden = true;
    $('#cm-more').innerHTML = `<a class="btn primary big" href="#/coach">К плану тренера</a>`;
    T.single = false;
  }
  const nextDue = () => Math.min(...K.active(trainer()).map(([, r]) => r.due));

  $('#cm-hint').onclick = hint;
  $('#cm-show').onclick = show;
  $('#cm-next').onclick = next;

  return {
    renderScreen, open, hint, next,
    setWeekTab: (k) => { weekTab = k; },
    stop: () => { T.run++; T.busy = false; T.id = null; },
    solved: () => T.solved,
  };
}
