import * as C from './chess.js';
import { SECTIONS, ALL_LESSONS } from './lessons.js';
import { PUZZLE_SETS, EXTRA_PUZZLES } from './puzzles.js';
import * as R from './rating.js';
import { icon, glyphIcon } from './icons.js';
import { createPalette } from './palette.js';
import * as S from './sound.js';
import * as FX from './fx.js';
import { calm } from './fx.js';
import * as E from './engine.js';
import * as P from './progress.js';
import { LEVELS } from './ai.js';
import * as V from './review.js';
import { createArcade } from './arcade.js';
import * as O from './openings.js';
import { createOpenings } from './openings-ui.js';
import * as K from './coach.js';
import { createCoach } from './coach-ui.js';
import * as X from './explain.js';

const $ = (s) => document.querySelector(s);
// Чтение сохранённого: повреждённая запись (или запрет хранилища) не должна ронять приложение при запуске.
const load = (key, def) => { try { return JSON.parse(localStorage.getItem(key)) ?? def; } catch { return def; } };
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const VS15 = '︎'; // просим iOS рисовать символ, а не эмодзи

// ---------------- Оформление ----------------
// Цвет доски, стиль фигур, вибрация и анимации. Применяется атрибутами на <html>, цвета — в CSS.
const LOOK_KEY = 'chess-tutor-look';
const BOARDS = [
  { id: 'green', name: 'Зелёная' }, { id: 'wood', name: 'Дерево' }, { id: 'ocean', name: 'Море' },
  { id: 'slate', name: 'Графит' }, { id: 'rose', name: 'Коралл' }, { id: 'contrast', name: 'Контраст' },
];
const PIECES = [
  { id: 'classic', name: 'Классика' }, { id: 'ivory', name: 'Кость и эбен' }, { id: 'bold', name: 'Чёткие' },
];
const look = { board: 'green', pieces: 'classic', haptic: true, motion: true, ...load(LOOK_KEY, {}) };
function applyLook() {
  const d = document.documentElement.dataset;
  d.board = BOARDS.some((b) => b.id === look.board) ? look.board : 'green';
  d.pieces = PIECES.some((p) => p.id === look.pieces) ? look.pieces : 'classic';
  if (look.motion) delete d.motion; else d.motion = 'off';
}
const saveLook = () => { localStorage.setItem(LOOK_KEY, JSON.stringify(look)); applyLook(); };
applyLook();

// ---------------- Прогресс ----------------
const PKEY = 'chess-tutor-progress';
let progress = load(PKEY, {});
const saveProgress = () => localStorage.setItem(PKEY, JSON.stringify(progress));
// Цель дня, серия, история рейтинга, темы, достижения (js/progress.js)
let act = P.load(localStorage.getItem(P.KEY));
const saveAct = () => localStorage.setItem(P.KEY, JSON.stringify(act));
// Персональный тренер (js/coach.js): ошибки из партий, профиль навыков, план дня, отчёт недели
let trainer = K.load(localStorage.getItem(K.KEY));
const saveTrainer = () => { try { localStorage.setItem(K.KEY, JSON.stringify(trainer)); } catch {} };
const OKEY = 'chess-tutor-open-sections';
let openSections = load(OKEY, {});

// ---------------- Модальное окно ----------------
// Открывается в тот же кадр (анимация через @keyframes, без ожидания requestAnimationFrame).
// Esc и клик по фону — отмена (если у диалога есть значение отмены), Enter — главная кнопка.
let modalKey = null;
function ask(title, options, { cancel } = {}) {
  return new Promise((resolve) => {
    const modal = $('#modal'), box = $('#modal-options');
    const back = document.activeElement;
    $('#modal-title').textContent = title;
    box.textContent = '';
    const close = (v) => {
      modalKey = null;
      modal.onclick = null;
      modal.classList.add('closing');
      setTimeout(() => { modal.hidden = true; modal.classList.remove('closing'); }, 120);
      back?.focus?.({ preventScroll: true });
      resolve(v);
    };
    for (const o of options) {
      const b = document.createElement('button');
      b.innerHTML = o.label;
      if (o.cls) b.className = o.cls;
      b.onclick = () => close(o.value);
      box.append(b);
    }
    modal.onclick = (e) => { if (e.target === modal && cancel !== undefined) close(cancel); };
    modalKey = (e) => {
      if (e.key === 'Escape' && cancel !== undefined) close(cancel);
      else if (e.key === 'Enter' && !e.target.closest?.('#modal-options')) (box.querySelector('.primary') || box.firstChild)?.click();
      else return false;
      return true;
    };
    modal.classList.remove('closing');
    modal.hidden = false;
    (box.querySelector('.primary') || box.firstChild)?.focus({ preventScroll: true });
  });
}

// ---------------- Уведомления (тосты) ----------------
// Не перекрывают работу и не требуют ответа; кнопка действия — например, «Вернуть».
function toast(text, { action, onAction, ms = 6000 } = {}) {
  const box = $('#toasts');
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.innerHTML = `<span></span>${action ? `<button>${action}</button>` : ''}`;
  el.firstChild.textContent = text;
  let timer = 0;
  const hide = () => {
    clearTimeout(timer);
    el.classList.add('out');
    setTimeout(() => el.remove(), 160);
  };
  if (action) el.querySelector('button').onclick = () => { onAction?.(); hide(); };
  box.append(el);
  while (box.children.length > 3) box.firstChild.remove();
  timer = setTimeout(hide, ms);
  el.onpointerenter = () => clearTimeout(timer);
  el.onpointerleave = () => { timer = setTimeout(hide, 2500); };
}

// ---------------- Отклик ----------------
// Лёгкая вибрация: Android — vibrate, iPhone (Safari 18+) — клик по скрытому переключателю.
// Узор зависит от события: короткий тик на ход, двойной на успех, «тук-тук» на ошибку, длинный на победу.
// На iPhone узоров нет — повторяем тик по тем же меткам времени.
const hapticEl = $('#haptic');
const BUZZ = { tap: [12], success: [14, 70, 22], error: [28, 50, 28], win: [18, 60, 18, 60, 40] };
function haptic(kind = 'tap') {
  if (!look.haptic) return;
  const pat = BUZZ[kind] || BUZZ.tap;
  if (navigator.vibrate) { navigator.vibrate(pat); return; }
  if (!hapticEl) return;
  let t = 0;
  pat.forEach((d, i) => { if (i % 2 === 0) setTimeout(() => hapticEl.click(), t); t += d; });
}

// Звук хода: мат, рокировка, превращение, взятие, шах — по убыванию важности
function moveSound(m, st) {
  if (st && C.inCheck(st)) return C.legalMoves(st).length ? (m.captured ? 'capture' : 'check') : 'mate';
  return m.castle ? 'castle' : m.promo ? 'promote' : m.captured ? 'capture' : 'move';
}

// ---------------- Доска ----------------
// Ход можно сделать касанием (фигура → клетка) или перетаскиванием фигуры пальцем.
const ROOK_CASTLE = { 62: [63, 61], 58: [56, 59], 6: [7, 5], 2: [0, 3] };
class Board {
  constructor(el, opts = {}) {
    this.el = el;
    this.opts = opts;
    this.sel = null;
    this.flip = false;
    this.cells = [];
    this.drag = null;
    this.hints = [];
    // кэш последнего состояния каждой клетки: DOM трогаем только там, где что-то поменялось
    this.cls = new Array(64).fill('');
    this.html = new Array(64).fill(null);
    this.lab = new Array(64).fill(null);
    // Клавиатура и экранный диктор: доска — один элемент в порядке Tab, стрелки водят курсор по клеткам,
    // Enter/пробел — «коснуться» клетки. Название клетки и фигуры читается через aria-activedescendant.
    this.kbd = !opts.silent;
    this.cur = null;
    if (this.kbd) {
      el.tabIndex = 0;
      el.setAttribute('role', 'grid');
      el.setAttribute('aria-roledescription', 'шахматная доска');
      el.setAttribute('aria-label', 'Доска. Стрелки выбирают клетку, Enter или пробел — взять фигуру и поставить её');
      el.addEventListener('keydown', (e) => this.key(e));
      // Курсор показываем, только если на доску пришли с клавиатуры: щелчок мышью оставляет стрелки
      // за просмотром ходов. Нажатие стрелки на доске включает клавиатурный режим в любом случае.
      el.addEventListener('pointerdown', () => { this.ptrAt = performance.now(); this.setKbd(false); }, true);
      el.addEventListener('focus', () => { if (performance.now() - (this.ptrAt || -1e9) > 600) this.setKbd(true); });
      el.addEventListener('blur', () => this.setKbd(false));
    }
    for (let k = 0; k < 64; k++) {
      const d = document.createElement('div');
      if (this.kbd) {
        // строки таблицы для диктора; display: contents — на раскладку доски не влияют
        if (k % 8 === 0) { this.row = document.createElement('div'); this.row.setAttribute('role', 'row'); this.row.className = 'brow'; el.append(this.row); }
        d.id = `${el.id}-${k}`;
        d.setAttribute('role', 'gridcell');
      }
      d.addEventListener('click', () => {
        if (this.dropped) { this.dropped = false; return; }
        this.tap(this.flip ? 63 - k : k);
      });
      (this.kbd ? this.row : el).append(d);
      this.cells.push(d);
    }
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointercancel', () => this.cancelDrag());
  }

  set(st, extra = {}) {
    const last = extra.last ?? null;
    // звук — только когда на доске появился новый ход (не при каждой перерисовке)
    const fresh = last && last !== this.last && this.st && !this.opts.silent;
    if (fresh) {
      S.play(moveSound(last, st));
      announce(moveSpeech(last, st));
    }
    // Новый ход доезжает сам, если вызывающий не решил иначе (партия и разбор управляют этим явно).
    // Ход «назад по истории» не анимируем: на старом месте фигуры уже нет.
    const prevSt = this.st;
    const auto = extra.animate === undefined && fresh && !this.dropped && prevSt.b[last.from] && !st.b[last.from];
    this.st = st;
    this.last = last;
    this.stars = extra.stars ?? new Set();
    this.marks = extra.marks ?? {};
    this.interactive = extra.interactive ?? true;
    this.sel = null;
    this.moves = this.interactive && st ? C.legalMoves(st) : [];
    this.render();
    if ((extra.animate || auto) && this.last) this.animate(this.last, prevSt);
  }

  mark(name, cls, ms) {
    this.marks = { ...this.marks, [C.sq(name)]: cls };
    this.render();
    if (ms) setTimeout(() => { delete this.marks[C.sq(name)]; this.render(); }, ms);
  }

  // Отметка «решено»: мягкая зелёная вспышка рамки и галочка на поле последнего хода
  celebrate() {
    this.el.classList.remove('win');
    void this.el.offsetWidth;
    this.el.classList.add('win');
    this.badge?.remove();
    const to = this.last?.to;
    if (to == null) return;
    const k = this.flip ? 63 - to : to;
    const b = document.createElement('span');
    b.className = 'win-badge';
    b.style.left = `${(k & 7) * 12.5}%`;
    b.style.top = `${(k >> 3) * 12.5}%`;
    b.innerHTML = icon('check');
    this.el.append(b);
    this.badge = b;
    haptic('success');
    requestAnimationFrame(() => FX.burst(this.cellOf(to), 1));
    setTimeout(() => { if (this.badge === b) { b.remove(); this.badge = null; } }, 1600);
  }

  shake() {
    haptic('error');
    this.el.classList.remove('shake');
    void this.el.offsetWidth;
    this.el.classList.add('shake');
  }

  cellOf(i) { return this.cells[this.flip ? 63 - i : i]; }

  // Плавно «доезжаем» фигурой с поля from на поле to (и ладьёй при рокировке).
  // Взятая фигура не исчезает мгновенно, а тает и уменьшается на своём поле.
  animate(m, prevSt) {
    if (calm()) return;
    const dur = Math.round(Math.min(260, Math.max(170, 120 + 20 * Math.hypot((m.from & 7) - (m.to & 7), (m.from >> 3) - (m.to >> 3)))));
    const slide = (from, to, delay = 0) => {
      const pc = this.cellOf(to).querySelector('.piece');
      if (!pc) return;
      const a = this.cellOf(from).getBoundingClientRect(), b = this.cellOf(to).getBoundingClientRect();
      pc.style.transition = 'none';
      pc.style.translate = `${a.left - b.left}px ${a.top - b.top}px`;
      pc.style.zIndex = 5;
      void pc.offsetWidth;
      pc.style.transition = `translate ${dur}ms cubic-bezier(.25,.8,.3,1) ${delay}ms`;
      pc.style.translate = '0 0';
      pc.classList.remove('land');
      clearTimeout(pc.landT);
      pc.landT = setTimeout(() => { pc.style.zIndex = ''; pc.classList.add('land'); }, dur + delay);
    };
    if (m.captured && prevSt) {
      const at = m.ep ? m.to + (prevSt.turn === 'w' ? 8 : -8) : m.to;
      const p = prevSt.b[at];
      if (p) {
        const g = document.createElement('span');
        g.className = `piece ${C.colorOf(p)} taken`;
        g.innerHTML = `${GLYPH[p.toLowerCase()]}${VS15}`;
        g.style.animationDelay = `${Math.round(dur * 0.55)}ms`;
        this.cellOf(at).append(g);
        setTimeout(() => g.remove(), dur + 400);
      }
    }
    slide(m.from, m.to);
    if (m.castle) { const [rf, rt] = ROOK_CASTLE[m.to]; slide(rf, rt, 60); }
  }

  squareAt(x, y) {
    const r = this.el.getBoundingClientRect();
    const f = Math.floor(((x - r.left) / r.width) * 8), rk = Math.floor(((y - r.top) / r.height) * 8);
    if (f < 0 || f > 7 || rk < 0 || rk > 7) return null;
    const k = rk * 8 + f;
    return this.flip ? 63 - k : k;
  }

  down(e) {
    if (this.opts.onSquare || !this.interactive || !this.st || e.button > 0) return;
    const i = this.squareAt(e.clientX, e.clientY);
    const p = i === null ? null : this.st.b[i];
    if (!p || C.colorOf(p) !== this.st.turn) return;
    this.drag = { from: i, x: e.clientX, y: e.clientY, on: false, id: e.pointerId };
  }

  move(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    if (!d.on) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return;
      d.on = true;
      try { this.el.setPointerCapture(d.id); } catch {}
      this.sel = d.from;
      this.render();
      const src = this.cellOf(d.from).querySelector('.piece');
      const size = this.cellOf(d.from).getBoundingClientRect().width;
      d.ghost = src.cloneNode(true);
      d.ghost.classList.add('ghost');
      d.ghost.style.cssText = `width:${size * 1.5}px;height:${size * 1.5}px;font-size:${size * 1.4}px`;
      document.body.append(d.ghost);
      src.classList.add('lifted');
      d.src = src;
    }
    // фигура висит над пальцем, чтобы её было видно
    d.ghost.style.transform = `translate(${e.clientX}px, ${e.clientY}px) translate(-50%, -85%)`;
    const over = this.squareAt(e.clientX, e.clientY);
    if (over !== d.over) {
      if (d.over != null) this.cellOf(d.over).classList.remove('hover');
      d.over = over;
      if (over != null && this.moves.some((m) => m.from === d.from && m.to === over)) this.cellOf(over).classList.add('hover');
    }
  }

  up(e) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    if (!d.on) return; // обычное касание — обработает click
    this.dropped = true;
    setTimeout(() => { this.dropped = false; }, 0);
    d.ghost.remove();
    d.src.classList.remove('lifted');
    if (d.over != null) this.cellOf(d.over).classList.remove('hover');
    const to = this.squareAt(e.clientX, e.clientY);
    const cands = this.moves.filter((m) => m.from === d.from && m.to === to);
    if (cands.length) this.commit(cands, false);
    else this.render(); // фигура вернулась, выбор остаётся — можно дотронуться до клетки
  }

  cancelDrag() {
    const d = this.drag;
    this.drag = null;
    if (!d?.on) return;
    d.ghost.remove();
    d.src.classList.remove('lifted');
    if (d.over != null) this.cellOf(d.over).classList.remove('hover');
    this.render();
  }

  async commit(cands, animate = true) {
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
    this.opts.onMove?.(m, animate);
  }

  async tap(i) {
    if (this.opts.onSquare) return this.opts.onSquare(i);
    if (!this.interactive || !this.st) return;
    if (this.sel !== null) {
      const cands = this.moves.filter((m) => m.from === this.sel && m.to === i);
      if (cands.length) return this.commit(cands);
    }
    const p = this.st.b[i];
    this.sel = p && C.colorOf(p) === this.st.turn && this.sel !== i ? i : null;
    this.render();
  }

  render() {
    const st = this.st;
    const targets = new Set(this.sel === null ? [] : this.moves.filter((m) => m.from === this.sel).map((m) => m.to));
    const checkSq = st && C.inCheck(st) ? st.b.indexOf(st.turn === 'w' ? 'K' : 'k') : -1;
    const mated = checkSq >= 0 && !this.opts.silent && C.legalMoves(st).length === 0;
    for (let k = 0; k < 64; k++) {
      const i = this.flip ? 63 - k : k;
      const r = i >> 3, f = i & 7;
      const cls = ['sq', (r + f) % 2 ? 'd' : 'l'];
      if (this.last && (this.last.from === i || this.last.to === i)) cls.push('last');
      if (this.sel === i) cls.push('sel');
      if (this.cur === i) cls.push('cur');
      if (i === checkSq) cls.push(mated ? 'check mated' : 'check');
      if (this.marks[i]) cls.push(this.marks[i]);
      const p = st?.b[i];
      if (this.interactive && p && C.colorOf(p) === st.turn && !this.opts.onSquare) cls.push('mine');
      const cell = this.cells[k];
      const c = cls.join(' ');
      if (this.cls[k] !== c) { cell.className = c; this.cls[k] = c; }
      let html = '';
      if (p) html += `<span class="piece ${C.colorOf(p)}">${GLYPH[p.toLowerCase()]}${VS15}</span>`;
      else if (this.stars.has(C.sqName(i))) html += '<span class="star">★</span>';
      if (targets.has(i)) html += p ? '<span class="ring"></span>' : '<span class="dot"></span>';
      const bottom = this.flip ? r === 0 : r === 7;
      const left = this.flip ? f === 7 : f === 0;
      if (bottom && this.opts.coords !== false) html += `<span class="coord f">${'abcdefgh'[f]}</span>`;
      if (left && this.opts.coords !== false) html += `<span class="coord r">${8 - r}</span>`;
      if (this.html[k] !== html) { cell.innerHTML = html; this.html[k] = html; }
      if (this.kbd) {
        const lab = squareLabel(i, p, this.sel === i, targets.has(i), this.stars.has(C.sqName(i)), this.marks[i]);
        if (this.lab[k] !== lab) { cell.setAttribute('aria-label', lab); this.lab[k] = lab; }
      }
    }
  }

  // Курсор клавиатуры: dx/dy — в экранных направлениях (с учётом разворота доски)
  moveCursor(dx, dy) {
    let i = this.cur;
    if (i === null) {
      // старт: выбранная фигура, последний ход, свой король или любая своя фигура
      const b = this.st?.b || [];
      let own = b.indexOf(this.st?.turn === 'w' ? 'K' : 'k');
      if (own < 0) own = b.findIndex((p) => p && C.colorOf(p) === this.st.turn);
      i = this.sel ?? this.last?.to ?? (own >= 0 ? own : this.flip ? 7 : 56);
    }
    let k = this.flip ? 63 - i : i;
    const r = Math.max(0, Math.min(7, (k >> 3) + dy)), f = Math.max(0, Math.min(7, (k & 7) + dx));
    k = r * 8 + f;
    this.cur = this.flip ? 63 - k : k;
    this.el.setAttribute('aria-activedescendant', this.cells[k].id);
    this.render();
  }

  setKbd(on) {
    this.kmode = on;
    this.el.classList.toggle('kbd', on);
    if (on && this.cur === null) this.moveCursor(0, 0);
  }

  key(e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!this.kmode) {
      // после щелчка мышью ← → и Enter работают как раньше (ходы, «Дальше»); ↑ ↓ включают курсор на доске
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
      this.setKbd(true);
      e.preventDefault(); e.stopPropagation();
      return;
    }
    if (dir) this.moveCursor(...dir);
    else if ((e.key === 'Enter' || e.key === ' ') && this.cur !== null) this.tap(this.cur);
    else if (e.key === 'Escape' && this.sel !== null) { this.sel = null; this.render(); }
    else return;
    e.preventDefault();
    e.stopPropagation(); // стрелки и Enter на доске не должны листать ходы или переходить дальше
  }
}

// ---------------- Экранный диктор ----------------
// Ходы и смена позиции озвучиваются через скрытую «живую» область (VoiceOver, TalkBack, NVDA).
const PIECE_NAME = { k: 'король', q: 'ферзь', r: 'ладья', b: 'слон', n: 'конь', p: 'пешка' };
const PIECE_ACC_L = { q: 'ферзя', r: 'ладью', b: 'слона', n: 'коня', p: 'пешку' };
const FEM = { r: true, p: true };
function squareLabel(i, p, sel, target, star, mark) {
  let t = C.sqName(i);
  if (p) {
    const k = p.toLowerCase(), w = C.colorOf(p) === 'w';
    t += `, ${FEM[k] ? (w ? 'белая' : 'чёрная') : (w ? 'белый' : 'чёрный')} ${PIECE_NAME[k]}`;
  } else t += ', пусто';
  if (star) t += ', звёздочка';
  if (sel) t += ', выбрана';
  if (target) t += p ? ', можно взять' : ', можно пойти';
  if (mark === 'hintsq' || mark === 'hintfrom') t += ', подсказка';
  if (mark === 'threat') t += ', угроза';
  return t;
}
function moveSpeech(m, st) {
  const who = C.colorOf(m.piece) === 'w' ? 'Белые' : 'Чёрные';
  let t;
  if (m.castle) t = `рокировка в ${m.castle === 'K' ? 'короткую' : 'длинную'} сторону`;
  else {
    t = `${PIECE_NAME[m.piece.toLowerCase()]} ${C.sqName(m.from)}–${C.sqName(m.to)}`;
    if (m.captured) t += `, берёт ${PIECE_ACC_L[m.captured.toLowerCase()] || 'фигуру'}`;
    if (m.promo) t += `, превращается в ${PIECE_ACC_L[m.promo.toLowerCase()]}`;
  }
  const s = st ? C.status(st) : 'play';
  return `${who}: ${t}${s === 'mate' ? '. Мат' : s === 'check' ? '. Шах' : s === 'stalemate' ? '. Пат' : ''}.`;
}
let srTimer = 0;
function announce(text) {
  const el = $('#sr');
  if (!el || !text) return;
  // очищаем и пишем заново: одинаковый текст подряд тоже будет прочитан
  el.textContent = '';
  clearTimeout(srTimer);
  srTimer = setTimeout(() => { el.textContent = text; }, 30);
}

// ---------------- Главная ----------------
function renderHome() {
  const total = ALL_LESSONS.length;
  const done = ALL_LESSONS.filter((l) => progress[l.id]).length;
  const nextL = nextLesson();
  $('#lessons-sub').textContent = !done ? `${total} ${plural(total, 'урок', 'урока', 'уроков')}: от правил до эндшпиля и стратегии`
    : `Пройдено ${done} из ${total}` + (nextL ? ` · дальше: ${nextL.title}` : ' · все пройдены');
  const pz = totalSolved();
  const due = dueIds().length;
  $('#quick-sub').textContent = rating.n ? `Сразу к задаче · рейтинг ${ratingText()}${R.isProvisional(rating) ? ' (примерный)' : ''}` : 'Сразу к задаче твоего уровня';
  $('#puzzles-sub').textContent = (pz ? `Решено ${pz} из ${TOTAL_PZ}` : 'Тренируй глаз: найди лучший ход')
    + (rating.n ? ` · рейтинг ${ratingText()}${R.isProvisional(rating) ? ' (примерный)' : ''}` : '') + (due ? ` · к повторению: ${due}` : '');
  const os = OP.summary(), odue = OP.dueCount();
  $('#openings-sub').textContent = !os.linesLearned ? 'Итальянская, Каро-Канн и другие: ходы и их смысл'
    : `Изучено ${os.linesLearned} из ${O.ALL_LINES.length} линий` + (odue ? ` · к повторению: ${odue}` : '');
  if (!G.states.length) loadGame();
  const live = G.states.length && gameActive();
  renderHero(live, nextL, due);
  renderStats(done, total);
  renderToday();
  renderCoachCard();
  renderInstall();
  const ar = AR.stats();
  $('#arcade-sub').textContent = (AR.dailyDone() ? 'Задача дня решена' : 'Задача дня ждёт') + (ar.sprintBest ? ` · рекорд спринта ${ar.sprintBest}` : ' · спринт на время, зрение доски');
  const nG = archive.length;
  $('#games-sub').textContent = nG ? `${nG} ${plural(nG, 'партия', 'партии', 'партий')} · разбор каждого хода` : 'Сыгранные партии и их разбор';
  $('#play-head').textContent = live ? 'Продолжить партию' : 'Сыграть с компьютером';
  $('#play-sub').textContent = live
    ? `${LEVELS[G.level].name} соперник · ход ${Math.floor(G.moves.length / 2) + 1}`
    : 'Закрепи знания в настоящей партии';
}

// Главная: «Продолжить» — самое полезное следующее действие с миниатюрой позиции
let heroBoard = null;
function renderHero(live, nextL, due) {
  heroBoard ??= new Board($('#hero-board'), { coords: false, silent: true });
  let h, kicker, title, sub, go, st, last = null, flip = false;
  if (live && G.moves.length) {
    h = '#/play'; kicker = 'Партия идёт'; title = 'Продолжить партию'; go = 'Играть';
    sub = `${LEVELS[G.level].name} соперник · ход ${Math.floor(G.moves.length / 2) + 1}`;
    st = G.states.at(-1); last = G.moves.at(-1); flip = G.human === 'b';
  } else if (K.dueMistakes(trainer).length) {
    const n = K.dueMistakes(trainer).length, r = trainer.mist[K.dueMistakes(trainer)[0]];
    h = '#/coach/mistakes'; kicker = 'Тренер'; title = 'Мои ошибки из партий'; go = 'Повторить';
    sub = `${n} ${plural(n, 'позиция ждёт', 'позиции ждут', 'позиций ждут')}: найди ход, который был нужен`;
    st = C.parseFEN(r.fen); flip = st.turn === 'b';
  } else if (due) {
    const { set, k } = PZ_INDEX.get(dueIds()[0]);
    h = '#/puzzle/review'; kicker = 'Повторение'; title = 'Работа над ошибками'; go = 'Повторить';
    sub = `${due} ${plural(due, 'задача ждёт', 'задачи ждут', 'задач ждут')} повторения`;
    st = C.parseFEN(puzzleAt(set, k).fen);
  } else if (OP.dueCount()) {
    const x = OP.firstDue(), n = OP.dueCount(), steps = O.lineSteps(x.o, x.k), at = Math.min(x.o.show ?? 4, steps.length) - 1;
    h = '#/opening/review'; kicker = 'Повторение'; title = 'Дебюты'; go = 'Повторить';
    sub = `${n} ${plural(n, 'линия ждёт', 'линии ждут', 'линий ждут')} повторения · ${x.o.name}`;
    st = steps[at].after; last = steps[at].m; flip = x.o.side === 'b';
  } else if (nextL) {
    const sec = SECTIONS.find((x) => x.lessons.includes(nextL));
    h = `#/lesson/${nextL.id}`; kicker = Object.keys(progress).length ? 'Следующий урок' : 'Начни отсюда'; title = nextL.title; go = 'Начать урок';
    sub = `${sec.title} · ${nextL.steps.length} ${plural(nextL.steps.length, 'шаг', 'шага', 'шагов')}`;
    st = C.parseFEN(nextL.steps.find((x) => x.goal !== 'read')?.fen || nextL.steps[0].fen);
  } else {
    h = '#/puzzle/random'; kicker = 'Все уроки пройдены'; title = 'Задача твоего уровня'; go = 'Решать';
    sub = rating.n ? `Рейтинг ${ratingText()}` : 'Сложность подстроится под тебя';
    st = C.parseFEN(START_FEN);
  }
  $('#hero').href = h;
  $('#hero-kicker').textContent = kicker;
  $('#hero-title').textContent = title;
  $('#hero-sub').textContent = sub;
  $('#hero-go').innerHTML = `${go}${icon('chev')}`;
  heroBoard.flip = flip;
  heroBoard.set(st, { last, interactive: false });
}

function renderStats(done, total) {
  const games = Object.values(stats).reduce((a, x) => ({ w: a.w + x.w, n: a.n + x.w + x.d + x.l }), { w: 0, n: 0 });
  const tile = (label, value, sub, pct) => `
    <div class="stat">
      ${pct == null ? '' : `<svg class="ring" viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.5"/><circle cx="18" cy="18" r="15.5" class="ring-on" style="stroke-dasharray:${(pct * 97.4).toFixed(1)} 97.4"/></svg>`}
      <span><small>${label}</small><b class="tnum">${value}</b><em>${sub}</em></span>
    </div>`;
  $('#stats').innerHTML =
    tile('Уроки', `${done}/${total}`, done === total ? 'все пройдены' : 'пройдено', done / total)
    + tile('Рейтинг', rating.n ? ratingText() : '—', rating.n ? (R.isProvisional(rating) ? 'примерный' : `${rating.n} ${plural(rating.n, 'задача', 'задачи', 'задач')}`) : 'реши задачу', null)
    + tile('Партии', games.n ? `${games.w}/${games.n}` : '—', games.n ? 'побед' : 'ещё не играл', games.n ? games.w / games.n : null);
}

// ---------------- Список уроков ----------------
function renderLessons() {
  const total = ALL_LESSONS.length;
  const done = ALL_LESSONS.filter((l) => progress[l.id]).length;
  $('#progress-count').textContent = `${done}/${total}`;
  $('#progress-bar').style.width = `${(done / total) * 100}%`;
  const nl = nextLesson();
  const nextIdx = SECTIONS.findIndex((s) => s.lessons.includes(nl));
  $('#sections').innerHTML = SECTIONS.map((s, si) => {
    const sd = s.lessons.filter((l) => progress[l.id]).length;
    const open = s.title in openSections ? openSections[s.title] : si === nextIdx;
    return `
    <details class="section ${sd === s.lessons.length ? 'is-complete' : ''}" data-title="${s.title}" ${open ? 'open' : ''}>
      <summary class="section-head">
        <span class="section-name">${s.title}</span>
        <span class="section-count">${sd}/${s.lessons.length}</span>
        <span class="sec-chev" aria-hidden="true">${icon('chev')}</span>
      </summary>
      <div class="lesson-list">
        ${s.lessons.map((l) => `
          <a class="lesson-item ${progress[l.id] ? 'is-done' : ''}" href="#/lesson/${l.id}">
            <span class="lesson-icon">${glyphIcon(l.icon)}</span>
            <span><div class="t">${l.title}</div><div class="s">${l.steps.length} ${plural(l.steps.length, 'шаг', 'шага', 'шагов')}</div></span>
            <span class="done">${icon('check')}</span>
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
// Сброс без подтверждения, но с возможностью отменить (как в Linear/Gmail): меньше кликов, нет страха ошибиться.
$('#reset-progress').onclick = () => {
  const snap = { progress, openSections };
  progress = {}; saveProgress(); openSections = {}; localStorage.removeItem(OKEY); renderLessons(); renderSide();
  toast('Прогресс уроков сброшен', {
    action: 'Вернуть',
    onAction: () => {
      ({ progress, openSections } = snap);
      saveProgress(); localStorage.setItem(OKEY, JSON.stringify(openSections));
      if (!$('#lessons').hidden) renderLessons();
      renderSide();
    },
  });
};

// ---------------- Урок ----------------
// timer/token: ответ соперника приходит с задержкой; при переходе на другой шаг он должен потеряться.
// tb — оценка эндшпильной базой текущей позиции и всех ходов (для шагов «play»).
const L = { lesson: null, i: 0, st: null, last: null, lineIdx: 0, stars: new Set(), solved: false, busy: false,
  timer: 0, token: 0, tb: null, plays: 0 };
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

function stopLessonTimers() {
  clearTimeout(L.timer);
  L.token++;
}

function startStep() {
  const s = step();
  stopLessonTimers();
  L.tb = null;
  L.plays = 0;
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
  lessonBoard.flip = !!s.flip;
  drawLesson();
  if (s.goal === 'play') analysePlay('');
}

// Шаг «play»: доиграть позицию против идеальной защиты (эндшпильная база в фоновом потоке).
// Первая оценка строит таблицу, поэтому показываем, что готовимся.
function analysePlay(text) {
  const tok = L.token;
  L.busy = true;
  const slow = setTimeout(() => { if (tok === L.token) feedback('Готовлю позицию…'); }, 250);
  E.tbAnalyse(L.st).then((tb) => {
    clearTimeout(slow);
    if (tok !== L.token) return;
    L.tb = tb;
    L.busy = false;
    feedback(text, text ? 'ok' : '');
    drawLesson();
  });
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
const chime = () => setTimeout(() => S.play('success'), 140);
function solved() {
  L.solved = true;
  chime();
  requestAnimationFrame(() => lessonBoard.celebrate());
  const s = step();
  // done — пояснение после сыгранного варианта (вместо похвалы), doneMarks — на что смотреть
  if (s.done) {
    $('#lesson-feedback').innerHTML = s.done;
    $('#lesson-feedback').className = 'feedback ok';
  } else feedback(PRAISE[Math.floor(Math.random() * PRAISE.length)], 'ok');
  $('#btn-next').hidden = false;
  $('#btn-hint').hidden = true;
  $('#btn-retry').hidden = false;
  drawLesson();
  for (const sq of s.doneMarks || []) lessonBoard.mark(sq, 'wrong');
}

function wrong(msg = 'Не совсем. Попробуй ещё раз!') {
  feedback(msg, 'bad');
  S.play('error');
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
      L.timer = setTimeout(() => {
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
      if (C.status(after) === 'mate') { applyLesson(m); feedback(''); solved(); feedback('Мат!', 'ok'); }
      else wrong(C.inCheck(after) ? 'Это шах, но не мат: король может спастись.' : 'Это не мат. Попробуй ещё!');
      break;
    case 'test':
      if (s.test(m, before, after)) { applyLesson(m); solved(); }
      else wrong(s.wrong);
      break;
    case 'play':
      onPlayStepMove(s, m, after, u);
      break;
  }
}

const twoKings = (st) => st.b.filter(Boolean).length === 2;
// Король защищающейся стороны встал на пути пешки, впереди неё: блокада, пешке не пройти.
function blockade(st, me) {
  const k = st.b.indexOf(me === 'w' ? 'K' : 'k');
  const p = st.b.indexOf(me === 'w' ? 'p' : 'P');
  if (k < 0 || p < 0 || (k & 7) !== (p & 7)) return false;
  return me === 'w' ? k > p : k < p; // чёрная пешка идёт вниз (к большим индексам), белая — вверх
}

function onPlayStepMove(s, m, after, u) {
  const r = L.tb?.moves.find(([x]) => x === u)?.[1];
  if (!r) return;
  const strong = L.tb.now.strong === L.st.turn; // ученик играет на выигрыш или защищается
  if (strong ? !r.win : r.win) {
    let msg = s.wrong || (strong ? 'После этого хода выигрыша уже нет: соперник удержит ничью.' : 'После этого хода пешка пройдёт в ферзи.');
    if (strong && r.end === 'stalemate') msg = 'Пат! У соперника нет ходов, а шаха нет — это ничья.';
    else if (strong && C.legalMoves(after).some((x) => x.captured)) msg = 'Так фигуру съедят — и мат ставить будет нечем.';
    else if (strong && m.promo && 'BN'.includes(m.promo.toUpperCase())) msg = 'Слоном или конём мат не поставить. Превращай в ферзя!';
    return wrong(msg);
  }
  applyLesson(m);
  L.plays++;
  const me = L.st.turn === 'w' ? 'b' : 'w'; // ход уже сделан: очередь соперника
  const done = s.win === 'mate' ? C.status(after) === 'mate'
    : s.win === 'promote' ? !!m.promo
    : twoKings(after) || C.status(after) === 'stalemate' || blockade(after, me);
  if (done) {
    solved();
    if (s.win === 'mate') feedback('Мат!', 'ok');
    else if (s.win === 'promote') feedback('Пешка стала ферзём — дальше мат дело техники!', 'ok');
    else feedback(twoKings(after) ? 'Пешка поймана — ничья!' : C.status(after) === 'stalemate' ? 'Пат — ничья!' : 'Король встал перед пешкой — ей не пройти. Ничья!', 'ok');
    return;
  }
  if (L.plays >= 50 && s.win === 'draw') {
    solved();
    feedback('50 ходов — а пешка так и не прошла. Ничья!', 'ok');
    return;
  }
  if (L.plays >= 50) {
    feedback('Ходов слишком много: по правилу 50 ходов это уже ничья. Попробуй действовать быстрее — нажми «Заново».', 'bad');
    L.busy = true;
    drawLesson();
    return;
  }
  feedback('Ответ соперника…', 'ok');
  L.busy = true;
  drawLesson();
  const tok = L.token;
  L.timer = setTimeout(async () => {
    const reply = await E.tbReply(L.st);
    if (tok !== L.token || !reply) return;
    applyLesson(reply);
    drawLesson();
    analysePlay('Твой ход.');
  }, 450);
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
  if (s.goal === 'play' && L.tb) {
    // Сильной стороне — самый быстрый выигрыш, слабой — любой ход, сохраняющий ничью
    const strong = L.tb.now.strong === L.st.turn;
    const good = L.tb.moves.filter(([, r]) => (strong ? r.win : !r.win));
    good.sort((a, b) => (strong ? a[1].plies - b[1].plies : 0));
    if (good.length) from = good[0][0].slice(0, 2);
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
  const sec = SECTIONS.find((x) => x.lessons.includes(L.lesson));
  const secWas = sec?.lessons.every((l) => progress[l.id]);
  progress[L.lesson.id] = true;
  saveProgress();
  const secNow = !secWas && sec?.lessons.every((l) => progress[l.id]);
  const allNow = secNow && ALL_LESSONS.every((l) => progress[l.id]);
  if (allNow) { S.play('fanfare'); FX.confetti(1.6); setTimeout(() => FX.shower(1.5), 400); }
  else if (secNow) { S.play('fanfare'); FX.confetti(1.3); }
  else FX.confetti(0.7);
  haptic('win');
  track('lesson');
  persistStorage();
  renderSide();
  const idx = ALL_LESSONS.indexOf(L.lesson);
  const next = ALL_LESSONS[idx + 1];
  ask(allNow ? 'Весь учебник пройден!' : secNow ? `Раздел «${sec.title}» пройден!` : `Урок «${L.lesson.title}» пройден`, [
    { label: 'К урокам', value: 'lessons', cls: 'txt' },
    next ? { label: 'Следующий', value: 'next', cls: 'txt primary' } : { label: 'Сыграть', value: 'play', cls: 'txt primary' },
  ], { cancel: 'lessons' }).then((v) => {
    location.hash = v === 'next' ? `#/lesson/${next.id}` : v === 'play' ? '#/play' : '#/lessons';
  });
};

// ---------------- Партия с компьютером ----------------
// Сначала экран настроек (#/play/new), затем чистый экран партии (#/play) без лишних кнопок.
const GKEY = 'chess-tutor-game';
const SKEY = 'chess-tutor-play-settings';
const STKEY = 'chess-tutor-play-stats';
const START_FEN = V.START_FEN;
// Было три уровня (Лёгкий, Средний, Сильный), стало пять: сдвигаем сохранённые номера на один вверх.
if (!localStorage.getItem('chess-tutor-levels-v2')) {
  const bump = (key, fn) => { try { const d = JSON.parse(localStorage.getItem(key)); if (d) localStorage.setItem(key, JSON.stringify(fn(d))); } catch {} };
  bump(SKEY, (d) => ({ ...d, level: (d.level ?? 1) + 1 }));
  bump(GKEY, (d) => ({ ...d, level: (d.level ?? 1) + 1 }));
  bump(STKEY, (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [+k + 1, v])));
  localStorage.setItem('chess-tutor-levels-v2', '1');
}
const G = { moves: [], states: [], level: 2, human: 'w', thinking: false, resigned: false, recorded: false, hint: null, start: START_FEN, id: 0 };
const playBoard = new Board($('#play-board'), { onMove: onPlayMove });
let settings = { color: 'w', level: 2, ...load(SKEY, {}) };
const saveSettings = () => localStorage.setItem(SKEY, JSON.stringify(settings));
let stats = load(STKEY, {});

function saveGame() {
  localStorage.setItem(GKEY, JSON.stringify({
    moves: G.moves.map(C.uci), level: G.level, human: G.human, resigned: G.resigned, recorded: G.recorded,
    start: G.start === START_FEN ? undefined : G.start, id: G.id,
  }));
}

function loadGame() {
  try {
    const d = JSON.parse(localStorage.getItem(GKEY));
    if (!d) return false;
    G.level = LEVELS[d.level] ? d.level : 2; G.human = d.human === 'b' ? 'b' : 'w'; G.resigned = !!d.resigned; G.recorded = !!d.recorded;
    G.id = d.id || 0;
    resetGame(d.start);
    for (const u of d.moves) {
      const st = G.states.at(-1);
      const m = C.legalMoves(st).find((mv) => C.uci(mv) === u);
      if (!m) break;
      G.moves.push(m); G.states.push(C.makeMove(st, m));
    }
    return true;
  } catch { return false; }
}

function resetGame(start = START_FEN) {
  G.view = null;
  G.moves = [];
  G.start = start;
  G.states = [C.parseFEN(start)];
  G.hint = null;
}

const san = (st, m) => V.san(st, m);
const DRAW_MSG = {
  stalemate: 'Пат — ничья.',
  repetition: 'Ничья: позиция повторилась три раза.',
  fifty: 'Ничья по правилу 50 ходов: 50 ходов подряд без взятий и ходов пешкой.',
  material: 'Ничья: ни у кого не хватает фигур, чтобы поставить мат.',
};

// Текущее состояние партии: 'play' | 'check' | 'mate' | 'stalemate' | 'repetition' | 'fifty' | 'material' | 'resign'
function gameStatus() {
  if (G.resigned) return 'resign';
  const s = C.status(G.states.at(-1));
  if (s === 'mate' || s === 'stalemate') return s;
  return C.drawReason(G.states, G.moves) || s;
}
const isOver = (s) => s !== 'play' && s !== 'check';
// Идёт ли незаконченная партия (её можно продолжить)
const gameActive = () => G.states.length > 0 && !isOver(gameStatus());
function outcome(s = gameStatus()) {
  if (s === 'resign') return 'loss';
  if (s === 'mate') return G.states.at(-1).turn === G.human ? 'loss' : 'win';
  return isOver(s) ? 'draw' : null;
}

// Взятые фигуры и перевес по материалу
const VAL = { q: 9, r: 5, b: 3, n: 3, p: 1 };
const START_N = { q: 1, r: 2, b: 2, n: 2, p: 8 };
function capturedBy(st, color) {
  // фигуры соперника, которых не хватает на доске
  const left = { q: 0, r: 0, b: 0, n: 0, p: 0 };
  for (const p of st.b) if (p && C.colorOf(p) !== color && p.toLowerCase() !== 'k') left[p.toLowerCase()]++;
  const out = [];
  for (const t of 'qrbnp') for (let k = left[t]; k < START_N[t]; k++) out.push(t);
  return out;
}
function materialOf(st, color) {
  return st.b.reduce((n, p) => n + (p && C.colorOf(p) === color && p.toLowerCase() !== 'k' ? VAL[p.toLowerCase()] : 0), 0);
}
function capsHtml(st, color) {
  const opp = color === 'w' ? 'b' : 'w';
  const list = capturedBy(st, color).map((t) => `<span class="piece ${opp}">${GLYPH[t]}${VS15}</span>`).join('');
  const diff = materialOf(st, color) - materialOf(st, opp);
  return list + (diff > 0 ? `<em>+${diff}</em>` : '');
}

// Обозначение хода считается один раз и запоминается за объектом хода.
const sanCache = new WeakMap();
const sanOf = (k) => {
  const m = G.moves[k];
  let t = sanCache.get(m);
  if (t === undefined) { t = san(G.states[k], m); sanCache.set(m, t); }
  return t;
};

// Просмотр истории: G.view — номер показанной позиции (null — текущая).
const viewing = () => G.view != null && G.view < G.states.length - 1;
function setView(v) {
  const last = G.states.length - 1;
  v = Math.max(0, Math.min(last, v));
  G.view = v === last ? null : v;
  haptic();
  drawGame();
}

function drawGame(animate = false) {
  const now = G.states.at(-1);
  const view = viewing();
  const st = view ? G.states[G.view] : now;
  const s = gameStatus();
  const over = isOver(s);
  const myTurn = now.turn === G.human;
  const comp = G.human === 'w' ? 'b' : 'w';
  playBoard.flip = G.human === 'b';
  playBoard.set(st, { last: view ? G.moves[G.view - 1] : G.moves.at(-1), interactive: !view && !over && !G.thinking && myTurn, animate,
    marks: G.hint && !view ? { [G.hint.from]: 'hintfrom', [G.hint.to]: 'hintto' } : {} });
  $('#play').classList.toggle('is-viewing', view);

  $('#opp-name').textContent = `Компьютер · ${LEVELS[G.level].name}`;
  $('#me-ava').innerHTML = `<span class="piece ${G.human}">♚${VS15}</span>`;
  $('#opp-row .ava').innerHTML = `<span class="piece ${comp}">♚${VS15}</span>`;
  $('#me-caps').innerHTML = capsHtml(st, G.human);
  $('#opp-caps').innerHTML = capsHtml(st, comp);

  const res = outcome(s);
  let me = '', opp = '', meCls = '', oppCls = '';
  if (res === 'win') { me = 'Победа'; meCls = 'ok'; opp = s === 'mate' ? 'Мат' : ''; oppCls = 'bad'; }
  else if (res === 'loss') { me = s === 'resign' ? 'Сдался' : 'Мат'; meCls = 'bad'; opp = 'Победа'; oppCls = 'ok'; }
  else if (res === 'draw') { me = opp = 'Ничья'; }
  else if (G.thinking) { opp = 'Думает<i class="dots"><i></i><i></i><i></i></i>'; oppCls = 'think'; }
  else if (myTurn) { me = s === 'check' ? 'Шах! Защити короля' : 'Твой ход'; meCls = s === 'check' ? 'bad' : 'go'; }
  $('#me-pill').innerHTML = me; $('#me-pill').className = 'pill ' + meCls;
  $('#opp-pill').innerHTML = opp; $('#opp-pill').className = 'pill ' + oppCls;
  $('#me-row').classList.toggle('turn', !over && myTurn);
  $('#opp-row').classList.toggle('turn', !over && !myTurn);

  const curK = view ? G.view - 1 : G.moves.length - 1;
  const off = G.states[0].turn === 'b' ? 1 : 0;
  const parts = G.moves.map((m, k) => {
    const cur = k === curK ? ' cur' : '';
    // номер хода по цвету: если партия началась с хода чёрных, первая запись — «1…»
    const num = (k + off) % 2 === 0 ? `<b>${(k + off) / 2 + 1}.</b>` : k === 0 ? '<b>1…</b><span></span>' : '';
    return num + `<button class="mv${cur}" data-ply="${k + 1}">${sanOf(k)}</button>`;
  });
  const list = $('#move-list');
  list.innerHTML = G.hint && !view ? `<span class="hint-txt on">Подсказка: ${san(st, G.hint)} — ход отмечен на доске</span>`
    : (parts.join('') || `<span class="hint-txt">${fine.matches ? 'Ходи щелчком или перетаскивай фигуру мышью' : 'Ходи касанием или перетаскивай фигуру пальцем'}</span>`)
      + (view ? '<button class="live-btn" data-ply="live">Вернуться к партии</button>' : '');
  const curEl = list.querySelector('.mv.cur');
  if (!view) list.scrollLeft = list.scrollWidth;
  if (curEl) curEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });

  const canUndo = G.moves.some((m, k) => G.states[k].turn === G.human);
  $('#btn-undo').disabled = !canUndo;
  const hintBtn = $('#play-hint');
  hintBtn.classList.toggle('primary', over && G.moves.length > 0);
  hintBtn.querySelector('span').textContent = over && G.moves.length ? 'Разбор' : 'Подсказка';
  hintBtn.disabled = over ? !G.moves.length : G.thinking || !myTurn || view;
  const end = $('#btn-end');
  end.classList.toggle('primary', over);
  end.querySelector('span').textContent = over ? 'Новая партия' : 'Сдаться';
}

$('#move-list').addEventListener('click', (e) => {
  const b = e.target.closest('[data-ply]');
  if (!b) return;
  setView(b.dataset.ply === 'live' ? Infinity : +b.dataset.ply);
});
const fine = matchMedia('(pointer: fine)');

function pushMove(m) {
  G.view = null;
  const st = G.states.at(-1);
  G.moves.push(m);
  G.states.push(C.makeMove(st, m));
  G.hint = null;
  saveGame();
}

// Тренер: перед ходом проверяет, не отдаёт ли ученик материал даром. Можно выключить.
const CKEY = 'chess-tutor-coach';
let coachOn = localStorage.getItem(CKEY) !== '0';
const setCoach = (on) => { coachOn = on; localStorage.setItem(CKEY, on ? '1' : '0'); };
const PIECE_ACC = { P: 'пешку', N: 'коня', B: 'слона', R: 'ладью', Q: 'ферзя' };

async function coachWarning(st, m) {
  if (!coachOn) return null;
  const r = await E.blunder(st, m);
  if (!r) return null;
  const rep = r.reply;
  if (r.mate) return { text: 'После этого хода соперник поставит тебе мат!', rep };
  if (rep?.captured) {
    return { text: `Соперник сможет взять ${PIECE_ACC[rep.captured.toUpperCase()]} на ${C.sqName(rep.to)} — и ты потеряешь материал.`, rep };
  }
  return { text: 'После этого хода соперник выиграет материал. Посмотри, что он атакует.', rep };
}

// Предупреждение тренера — нижним листом, чтобы доска с отмеченной угрозой оставалась видна
function coachSheet(st, m, warn) {
  return new Promise((resolve) => {
    const marks = { [m.from]: 'sel', [m.to]: 'hintfrom' };
    if (warn.rep) { marks[warn.rep.from] = 'threat'; marks[warn.rep.to] = 'wrong'; }
    playBoard.set(st, { last: G.moves.at(-1), interactive: false, marks });
    let done = false;
    const finish = (v) => { if (done) return; done = true; sheetOnClose = null; closeSheet(); resolve(v); };
    openSheet(`
      <div class="coach-head"><span class="coach-ico">${icon('eye')}</span><b>Тренер: осторожно!</b></div>
      <p class="coach-text">${warn.text}${warn.rep ? ' Угроза отмечена на доске красным.' : ''}</p>
      <div class="sheet-row">
        <button class="btn ghost" data-act="go">Всё равно ${san(st, m)}</button>
        <button class="btn primary" data-act="think">Подумаю ещё</button>
      </div>`, {
      think: () => finish(false),
      go: () => finish(true),
    }, 'coach');
    sheetOnClose = () => finish(false);
  });
}

async function onPlayMove(m, animate) {
  const st = G.states.at(-1);
  if (G.checking) return;
  G.checking = true;
  const warn = await coachWarning(st, m);
  G.checking = false;
  if (G.states.at(-1) !== st) return; // пока проверяли, партию изменили
  if (warn) {
    haptic();
    const go = await coachSheet(st, m, warn);
    if (!go || G.states.at(-1) !== st) { drawGame(); return; }
  }
  pushMove(m);
  haptic();
  afterMove(animate && !warn);
}

function afterMove(animate) {
  const over = isOver(gameStatus());
  if (!over && G.states.at(-1).turn !== G.human) G.thinking = true;
  drawGame(animate); // одна перерисовка, чтобы не оборвать анимацию хода
  if (over) finishGame();
  else if (G.thinking) computerMove();
}

let compTimer = 0;
function maybeComputer() {
  const st = G.states.at(-1);
  if (st.turn === G.human || isOver(gameStatus())) return;
  G.thinking = true;
  drawGame();
  computerMove();
}
function computerMove() {
  const st = G.states.at(-1);
  clearTimeout(compTimer);
  const t0 = Date.now();
  compTimer = setTimeout(async () => {
    const m = await E.levelMove(st, G.level, G.states.slice(0, -1)); // считается в фоновом потоке
    if (G.states.at(-1) !== st) return;
    // ход компьютера не мгновенный, чтобы глаз успевал за ним
    compTimer = setTimeout(() => {
      if (G.states.at(-1) !== st) return; // партию успели изменить (ход назад, новая партия)
      G.thinking = false;
      if (m) { pushMove(m); haptic(); afterMove(true); }
      else drawGame();
    }, Math.max(0, 450 - (Date.now() - t0)));
  }, 16);
}

// ---------- Итог партии ----------
const RESULT = {
  win: { icon: icon('trophy'), title: 'Победа!' },
  loss: { icon: icon('flag'), title: 'Поражение' },
  draw: { icon: '½', title: 'Ничья' },
};
function statLine(level) {
  const x = stats[level];
  if (!x) return '';
  return `Победы ${x.w} · ничьи ${x.d} · поражения ${x.l}`;
}
function finishGame() {
  const s = gameStatus();
  const res = outcome(s);
  if (!G.recorded && G.moves.length >= 2) {
    if (G.start === START_FEN) {
      const x = (stats[G.level] ??= { w: 0, d: 0, l: 0 });
      x[res[0]]++;
      localStorage.setItem(STKEY, JSON.stringify(stats));
    }
    G.recorded = true;
    archiveCurrent();
    saveGame();
    track('game', { win: res === 'win' });
  }
  haptic(res === 'win' ? 'win' : res === 'loss' ? 'error' : 'tap');
  renderSide();
  setTimeout(() => S.play(res === 'win' ? 'fanfare' : res === 'draw' ? 'end' : 'error'), s === 'resign' ? 0 : 500);
  if (res === 'win') setTimeout(() => FX.confetti(1.3), 700);
  const why = s === 'mate' ? (res === 'win' ? 'Ты поставил мат. Отличная партия!' : 'Компьютер поставил мат. Посмотри, где была ошибка, — можно вернуть ходы назад.')
    : s === 'resign' ? 'Ты сдал партию.' : DRAW_MSG[s];
  const gameSt = G.states.at(-1);
  setTimeout(() => $('#play').hidden || G.states.at(-1) !== gameSt || openSheet(`
    <div class="result ${res}">
      <div class="result-icon">${RESULT[res].icon}</div>
      <h3>${RESULT[res].title}</h3>
      <p>${why}</p>
      <p class="muted">Соперник «${LEVELS[G.level].name}»${statLine(G.level) ? `<br>${statLine(G.level)}` : ''}</p>
    </div>
    ${G.moves.length >= 2 ? `<button class="btn primary big" data-act="review">Разобрать партию</button>
    <p class="result-note">Компьютер покажет ошибки и лучшие ходы, а с любого момента можно переиграть.</p>` : ''}
    <div class="sheet-row">
      <button class="btn ${G.moves.length >= 2 ? 'ghost' : 'primary'}" data-act="again">Сыграть ещё</button>
      <button class="btn ghost" data-act="look">Посмотреть доску</button>
    </div>
    <button class="link-btn" data-act="setup">Другой соперник или цвет</button>`, {
    again: () => { closeSheet(); startGame(); },
    review: () => { closeSheet(); openReviewOf(archiveCurrent()); },
    look: closeSheet,
    setup: () => { closeSheet(); location.hash = '#/play/new'; },
  }), s === 'resign' ? 0 : 700);
}

// ---------- Нижний лист ----------
// Появляется сразу (keyframes), закрывается за 140 мс; Esc, клик по фону и свайп вниз закрывают.
let sheetOnClose = null;
let sheetTimer = 0;
function openSheet(html, actions = {}, kind = '') {
  const back = $('#sheet');
  clearTimeout(sheetTimer);
  back.dataset.kind = kind;
  $('#sheet-body').innerHTML = html;
  $('.sheet').setAttribute('aria-label', $('#sheet-body').querySelector('h3, b')?.textContent || 'Окно');
  sheetBack = sheetBack && !back.hidden ? sheetBack : document.activeElement;
  $('#sheet-body').onclick = (e) => {
    const b = e.target.closest('[data-act]');
    if (b && actions[b.dataset.act]) actions[b.dataset.act](b);
  };
  back.classList.remove('closing');
  back.hidden = false;
  back.classList.add('open');
  $('#sheet-body').querySelector('.btn.primary')?.focus({ preventScroll: true });
}
function closeSheet() {
  const back = $('#sheet');
  if (back.hidden) return;
  back.classList.remove('open');
  back.classList.add('closing');
  $('.sheet').style.transform = '';
  clearTimeout(sheetTimer);
  sheetTimer = setTimeout(() => { back.hidden = true; back.classList.remove('closing'); }, 140);
  if (sheetBack?.isConnected && !sheetBack.closest('[hidden]')) sheetBack.focus({ preventScroll: true });
  sheetBack = null;
}
let sheetBack = null; // куда вернуть фокус после закрытия листа
const dismissSheet = () => (sheetOnClose ? sheetOnClose() : closeSheet());
$('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') dismissSheet(); });

// Свайп вниз по листу (телефон): лист едет за пальцем, отпустили ниже 80 px — закрываем.
{
  const sheet = $('.sheet');
  let drag = null;
  sheet.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || e.target.closest('button, input, label, a, .seg, .keys')) return;
    drag = { y: e.clientY, t: e.timeStamp, dy: 0 };
  });
  sheet.addEventListener('pointermove', (e) => {
    if (!drag) return;
    drag.dy = Math.max(0, e.clientY - drag.y);
    if (drag.dy > 4) { sheet.style.transition = 'none'; sheet.style.transform = `translateY(${drag.dy}px)`; }
  }, { passive: true });
  const end = (e) => {
    if (!drag) return;
    const { dy, t } = drag;
    drag = null;
    sheet.style.transition = '';
    const fast = dy / Math.max(1, e.timeStamp - t) > 0.5;
    if (dy > 80 || (fast && dy > 20)) dismissSheet();
    else sheet.style.transform = '';
  };
  sheet.addEventListener('pointerup', end);
  sheet.addEventListener('pointercancel', end);
}

// Клавиатура для диалогов: Esc/Enter в модальном окне, Esc закрывает лист
document.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') {
    // фокус не уходит из открытого окна под ним (как в нативных диалогах)
    const box = !$('#modal').hidden ? $('.modal-box') : !$('#sheet').hidden ? $('.sheet') : null;
    const f = box ? [...box.querySelectorAll('button, input, a[href], [tabindex="0"]')].filter((x) => !x.disabled && x.offsetParent) : [];
    if (f.length) {
      const i = f.indexOf(document.activeElement);
      if (e.shiftKey ? i <= 0 : i === f.length - 1 || i < 0) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
    }
    return;
  }
  if (!$('#modal').hidden) { if (modalKey?.(e)) e.preventDefault(); return; }
  const typing = e.target.closest?.('input, textarea, [contenteditable]');
  if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing)) {
    e.preventDefault();
    palette.open();
    return;
  }
  if (!$('#sheet').hidden) { if (e.key === 'Escape') { e.preventDefault(); dismissSheet(); } return; }
  if (typing || e.altKey) return;
  if ((e.metaKey || e.ctrlKey) && e.code === 'KeyZ' && !$('#play').hidden) { e.preventDefault(); clickIf('#btn-undo'); return; }
  if (e.metaKey || e.ctrlKey) return;
  const key = SHORTCUTS[screenId()]?.[e.code] || SHORTCUTS[screenId()]?.[e.key] || SHORTCUTS.all[e.code] || SHORTCUTS.all[e.key];
  if (key && key() !== false) e.preventDefault();
});

// ---------- Горячие клавиши ----------
// Коды клавиш (KeyH), а не символы: работают и в русской раскладке.
const screenId = () => document.querySelector('.screen:not([hidden])')?.id;
const clickIf = (sel) => { const b = $(sel); if (!b || b.hidden || b.disabled) return false; b.click(); return true; };
const PARENT = { coach: '#/', cm: '#/coach', progress: '#/', lessons: '#/', puzzles: '#/', setup: '#/', play: '#/', arcade: '#/', lesson: '#/lessons', puzzle: '#/puzzles', games: '#/', review: '#/games', drill: '#/arcade', openings: '#/', opening: '#/openings' };
const SHORTCUTS = {
  all: {
    '?': () => showKeys(),
    KeyM: () => toggleSound(),
    Escape: () => { const h = PARENT[screenId()]; if (!h) return false; location.hash = screenId() === 'setup' ? $('#setup-back').getAttribute('href') : h; },
  },
  lesson: { KeyH: () => clickIf('#btn-hint'), KeyR: () => clickIf('#btn-retry'), Enter: () => clickIf('#btn-next'), ArrowRight: () => clickIf('#btn-next') },
  puzzle: { KeyH: () => clickIf('#pz-hint'), KeyR: () => clickIf('#pz-retry'), KeyN: () => clickIf('#pz-next'), Enter: () => Z.solved && clickIf('#pz-next') },
  play: { ArrowLeft: () => setView((G.view ?? G.states.length - 1) - 1), ArrowRight: () => G.view != null && setView(G.view + 1),
    Home: () => setView(0), End: () => G.view != null && setView(Infinity),
    KeyU: () => clickIf('#btn-undo'), Backspace: () => clickIf('#btn-undo'), KeyH: () => clickIf('#play-hint'), KeyN: () => { location.hash = '#/play/new'; }, Comma: () => clickIf('#btn-settings') },
  setup: {
    Digit1: () => pickLevel(0), Digit2: () => pickLevel(1), Digit3: () => pickLevel(2), Digit4: () => pickLevel(3), Digit5: () => pickLevel(4),
    KeyW: () => pickColor('w'), KeyB: () => pickColor('b'), KeyR: () => pickColor('r'), Enter: () => clickIf('#btn-start'),
  },
  review: { ArrowLeft: () => clickIf('#rv-prev'), ArrowRight: () => clickIf('#rv-next'), Home: () => clickIf('#rv-first'), End: () => clickIf('#rv-last'),
    KeyN: () => clickIf('#rv-mistake'), KeyB: () => clickIf('#rv-card [data-act="best"]'), KeyR: () => clickIf('#rv-card [data-act="retry"], #rv-card [data-act="from"]'),
    KeyE: () => clickIf('#rv-export') },
  games: { KeyI: () => clickIf('#games-import') },
  cm: { KeyH: () => clickIf('#cm-hint'), KeyN: () => clickIf('#cm-next'), Enter: () => COACH.solved() && clickIf('#cm-next') },
  home: { KeyC: () => { location.hash = '#/coach'; }, KeyS: () => { location.hash = '#/progress'; }, KeyL: () => { location.hash = '#/lessons'; }, KeyP: () => { location.hash = '#/puzzle/random'; }, KeyG: () => { location.hash = '#/play'; }, KeyT: () => { location.hash = '#/arcade'; }, KeyO: () => { location.hash = '#/openings'; } },
  drill: { Enter: () => AR.enter() },
  opening: { KeyH: () => clickIf('#op-hint'), KeyR: () => clickIf('#op-retry'), Enter: () => clickIf('#op-next'), KeyN: () => clickIf('#op-next'), ArrowLeft: () => clickIf('#op-back') },
  arcade: { KeyD: () => { location.hash = '#/puzzle/daily'; }, Digit1: () => { location.hash = '#/drill/sprint3'; }, Digit2: () => { location.hash = '#/drill/sprint5'; } },
  welcome: { Digit1: () => pickPlacement(0), Digit2: () => pickPlacement(1), Digit3: () => pickPlacement(2), Digit4: () => pickPlacement(3), Enter: () => clickIf('#welcome-go') },
};
function pickLevel(k) { settings.level = k; saveSettings(); renderSetup(); }
function pickColor(c) { settings.color = c; saveSettings(); renderSetup(); }

const KEYS = [
  ['Везде', [['⌘K / Ctrl K', 'Поиск и быстрый переход'], ['/', 'Поиск'], ['Esc', 'Назад или закрыть окно'], ['?', 'Эта справка'], ['M', 'Звуки вкл/выкл']]],
  ['Главная', [['C', 'Тренер'], ['S', 'Прогресс'], ['L', 'Уроки'], ['P', 'Задача своего уровня'], ['G', 'Партия'], ['T', 'Тренировки'], ['O', 'Дебюты']]],
  ['Дебют', [['H', 'Подсказка (по памяти)'], ['←', 'Ход назад (изучение)'], ['R', 'Заново'], ['Enter', 'Дальше']]],
  ['Тренировки', [['D', 'Задача дня'], ['1 / 2', 'Спринт 3 / 5 минут'], ['Enter', 'Начать забег, ещё раз']]],
  ['Урок и задача', [['H', 'Подсказка'], ['R', 'Заново'], ['Enter', 'Дальше'], ['N', 'Следующая задача / пропустить']]],
  ['Партия', [['U / Backspace / ⌘Z', 'Ход назад'], ['H', 'Подсказка'], ['← →', 'Просмотр ходов'], [',', 'Настройки'], ['N', 'Новая партия']]],
  ['Доска', [['Tab', 'Перейти к доске'], ['↑ ↓ ← →', 'Выбрать клетку'], ['Enter / Пробел', 'Взять фигуру и поставить её'], ['Esc', 'Отменить выбор фигуры']]],
  ['Разбор партии', [['← →', 'Ходы'], ['N', 'Следующая ошибка'], ['B', 'Как было лучше'], ['R', 'Переиграть с этого места'], ['E', 'Запись PGN']]],
  ['Новая партия', [['W / B / R', 'Белые / чёрные / случайно'], ['1–5', 'Уровень соперника'], ['Enter', 'Начать']]],
];
function showKeys() {
  openSheet(`
    <h3 class="sheet-title">Горячие клавиши</h3>
    <div class="keys">${KEYS.map(([g, rows]) => `
      <h4 class="setup-h">${g}</h4>
      ${rows.map(([k, t]) => `<div class="key-row"><span>${t}</span><span>${k.split(' / ').map((x) => `<kbd>${x}</kbd>`).join(' ')}</span></div>`).join('')}`).join('')}
    </div>
    <button class="btn primary big" data-act="done">Понятно</button>`, { done: closeSheet }, 'keys');
}
$('#side-keys').onclick = showKeys;
function toggleSound() { S.setSound(!S.soundOn()); renderSoundBtn(); toast(S.soundOn() ? 'Звуки включены' : 'Звуки выключены', { ms: 1800 }); }
function renderSoundBtn() {
  const on = S.soundOn();
  $('#side-sound').innerHTML = `${icon(on ? 'sound' : 'mute')}<span>${on ? 'Звуки включены' : 'Звуки выключены'}</span><kbd>M</kbd>`;
}
$('#side-sound').onclick = toggleSound;
renderSoundBtn();

// ---------- Оформление и отклик: доска, фигуры, звук, вибрация, анимации ----------
const LOOK_FEN = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/3P1N2/PPP2PPP/RNBQK2R w KQkq - 1 5';
function showLook() {
  const sw = BOARDS.map((b) => `<button type="button" class="swatch ${b.id === look.board ? 'on' : ''}" data-act="board" data-v="${b.id}" data-board="${b.id}" aria-pressed="${b.id === look.board}">
    <i aria-hidden="true"></i><span>${b.name}</span></button>`).join('');
  const pc = PIECES.map((p) => `<button type="button" class="${p.id === look.pieces ? 'on' : ''}" data-act="pieces" data-v="${p.id}" data-pieces="${p.id}" aria-pressed="${p.id === look.pieces}">
    <span class="pc-sample ${p.id}" aria-hidden="true"><span class="piece w">♞${VS15}</span><span class="piece b">♞${VS15}</span></span>${p.name}</button>`).join('');
  const sys = matchMedia('(prefers-reduced-motion: reduce)').matches;
  openSheet(`
    <h3 class="sheet-title">Оформление</h3>
    <div class="look-preview"><div id="look-board" class="board look-board" aria-hidden="true"></div></div>
    <h4 class="setup-h">Доска</h4>
    <div class="swatches">${sw}</div>
    <h4 class="setup-h">Фигуры</h4>
    <div class="seg piece-seg">${pc}</div>
    <label class="toggle-row">
      <span><b>Звуки</b><small>Ходы, взятия, шах, решённые задачи</small></span>
      <input type="checkbox" class="switch" id="look-sound" ${S.soundOn() ? 'checked' : ''}>
    </label>
    <label class="toggle-row">
      <span><b>Вибрация</b><small>Лёгкий отклик на ходы и ответы</small></span>
      <input type="checkbox" class="switch" id="look-haptic" ${look.haptic ? 'checked' : ''}>
    </label>
    <label class="toggle-row">
      <span><b>Анимации и конфетти</b><small>${sys ? 'В системе включено «Уменьшить движение» — эффекты выключены' : 'Плавные ходы и праздник за успехи'}</small></span>
      <input type="checkbox" class="switch" id="look-motion" ${look.motion && !sys ? 'checked' : ''} ${sys ? 'disabled' : ''}>
    </label>
    <button class="btn primary big" data-act="done">Готово</button>`, {
    board: (b) => { look.board = b.dataset.v; saveLook(); haptic(); markOn(b); },
    pieces: (b) => { look.pieces = b.dataset.v; saveLook(); haptic(); markOn(b); },
    done: closeSheet,
  }, 'look');
  const markOn = (b) => b.parentNode.querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
  const st = C.parseFEN(LOOK_FEN);
  const m = C.legalMoves(st).find((x) => C.uci(x) === 'c4f7');
  const after = C.makeMove(st, m);
  const lb = new Board($('#look-board'), { silent: true, coords: false });
  lb.set(st, { interactive: false });
  setTimeout(() => { if ($('#look-board')?.isConnected) lb.set(after, { last: m, interactive: false, animate: true }); }, 350);
  $('#look-sound').onchange = (e) => { S.setSound(e.target.checked); renderSoundBtn(); };
  $('#look-haptic').onchange = (e) => { look.haptic = e.target.checked; saveLook(); haptic(); };
  $('#look-motion').onchange = (e) => {
    look.motion = e.target.checked; saveLook();
    if (look.motion) FX.burst($('#look-board'), 0.8);
  };
}
$('#side-look').onclick = showLook;
$('#home-look').onclick = showLook;

// ---------- Кнопки партии ----------
$('#btn-undo').onclick = () => {
  if ($('#btn-undo').disabled) return;
  // можно передумать, даже пока компьютер думает над ответом
  clearTimeout(compTimer);
  G.thinking = false;
  // откатываем до последнего хода человека
  G.view = null;
  do { G.moves.pop(); G.states.pop(); } while (G.states.length > 1 && G.states.at(-1).turn !== G.human);
  G.resigned = false;
  G.hint = null;
  saveGame();
  haptic();
  drawGame();
};
$('#play-hint').onclick = () => {
  if ($('#play-hint').disabled) return;
  if (isOver(gameStatus())) { openReviewOf(archiveCurrent()); return; }
  const st = G.states.at(-1);
  if (G.hint) return;
  $('#play-hint').disabled = true;
  E.best(st, { time: 500 }, G.states.slice(0, -1)).then((m) => {
    if (G.states.at(-1) !== st) return;
    G.hint = m;
    haptic();
    drawGame();
  });
};
$('#btn-end').onclick = async () => {
  if (isOver(gameStatus())) { location.hash = '#/play/new'; return; }
  if (G.moves.length < 2) { location.hash = '#/play/new'; return; }
  const ok = await ask('Сдаться и закончить партию?', [
    { label: 'Играть дальше', value: false, cls: 'txt primary' },
    { label: 'Сдаться', value: true, cls: 'txt' },
  ], { cancel: false });
  if (!ok) return;
  clearTimeout(compTimer);
  G.thinking = false;
  G.resigned = true;
  saveGame();
  drawGame();
  finishGame();
};
$('#btn-settings').onclick = () => {
  const levelBtns = LEVELS.map((l, k) => `<button data-act="level" data-level="${k}" class="${k === G.level ? 'on' : ''}">${l.name}</button>`).join('');
  openSheet(`
    <h3 class="sheet-title">Настройки партии</h3>
    <h4 class="setup-h">Соперник</h4>
    <div class="seg">${levelBtns}</div>
    <label class="toggle-row">
      <span><b>Тренер</b><small>Предупредит, если отдаёшь фигуру даром</small></span>
      <input type="checkbox" class="switch" id="coach-sheet" ${coachOn ? 'checked' : ''}>
    </label>
    <label class="toggle-row sound-row">
      <span><b>Звуки</b><small>Ходы, взятия, шах и решённые задачи</small></span>
      <input type="checkbox" class="switch" id="sound-sheet" ${S.soundOn() ? 'checked' : ''}>
    </label>
    <button class="btn primary big" data-act="done">Готово</button>
    <button class="link-btn" data-act="look">Доска, фигуры и эффекты</button>
    <button class="link-btn" data-act="new">Начать новую партию</button>`, {
    level: (b) => {
      G.level = settings.level = +b.dataset.level;
      saveGame(); saveSettings(); drawGame();
      b.parentNode.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    },
    done: closeSheet,
    look: showLook,
    new: () => { closeSheet(); location.hash = '#/play/new'; },
  });
  $('#coach-sheet').onchange = (e) => setCoach(e.target.checked);
  $('#sound-sheet').onchange = (e) => { S.setSound(e.target.checked); renderSoundBtn(); };
};

function startGame() {
  clearTimeout(compTimer);
  G.human = settings.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : settings.color;
  G.level = settings.level;
  G.thinking = false; G.resigned = false; G.recorded = false;
  G.id = 0;
  resetGame();
  saveGame();
  S.play('start');
  if (location.hash !== '#/play') location.hash = '#/play';
  else openPlay();
}

// ---------- Экран настроек ----------
function renderSetup() {
  $('#setup-back').href = gameActive() ? '#/play' : '#/';
  document.querySelectorAll('#color-pick button').forEach((b) => {
    b.classList.toggle('on', b.dataset.color === settings.color);
    b.setAttribute('aria-checked', b.dataset.color === settings.color);
  });
  $('#level-pick').innerHTML = LEVELS.map((l, k) => `
    <button data-level="${k}" role="radio" aria-checked="${k === settings.level}" class="level-card ${k === settings.level ? 'on' : ''}">
      <span class="lv-dots">${LEVELS.map((_, j) => `<i class="${j <= k ? 'on' : ''}"></i>`).join('')}</span>
      <span class="lv-text"><b>${l.name}</b><small>${l.text}</small>${statLine(k) ? `<small class="lv-stat">${statLine(k)}</small>` : ''}</span>
      <span class="radio"></span>
    </button>`).join('');
  $('#coach-setup').checked = coachOn;
  $('#btn-start').textContent = gameActive() ? 'Начать новую партию' : 'Начать партию';
}
$('#color-pick').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  settings.color = b.dataset.color; saveSettings(); haptic(); renderSetup();
};
$('#level-pick').onclick = (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  settings.level = +b.dataset.level; saveSettings(); haptic(); renderSetup();
};
$('#coach-setup').onchange = (e) => setCoach(e.target.checked);
$('#btn-start').onclick = () => { haptic(); startGame(); };

function openPlay() {
  E.warm();
  if (!G.states.length) loadGame();
  drawGame();
  maybeComputer();
}

// ---------------- Мои партии: архив ----------------
// Законченные партии (последние 50) с кэшем анализа: [оценка, мат, лучший ход, вариант] на каждую позицию.
const GAMES_KEY = 'chess-tutor-games';
let archive = [];
try { archive = JSON.parse(localStorage.getItem(GAMES_KEY) || '[]'); } catch { archive = []; }
function saveArchive() {
  try { localStorage.setItem(GAMES_KEY, JSON.stringify(archive)); }
  catch {
    // хранилище переполнено: у старых партий убираем анализ (его можно посчитать заново)
    for (const g of archive.slice(10)) delete g.A;
    try { localStorage.setItem(GAMES_KEY, JSON.stringify(archive)); } catch {}
  }
}

// Текущая партия → запись архива (создаёт или обновляет; возвращает запись)
function archiveCurrent() {
  const s = gameStatus();
  const data = {
    start: G.start === START_FEN ? undefined : G.start, moves: G.moves.map(C.uci).join(' '),
    human: G.human, level: G.level, res: outcome(s), why: s, date: Date.now(),
  };
  let e = G.id && archive.find((x) => x.id === G.id);
  if (e) {
    if (e.moves !== data.moves || e.res !== data.res) { Object.assign(e, data); delete e.A; delete e.acc; }
  } else {
    G.id = Date.now();
    e = { id: G.id, ...data };
    archive.unshift(e);
    archive = archive.slice(0, 50);
    saveGame();
  }
  saveArchive();
  return e;
}

function gameOf(e) {
  const states = [C.parseFEN(e.start || START_FEN)], moves = [];
  for (const u of e.moves.split(' ').filter(Boolean)) {
    const st = states.at(-1);
    const m = V.fromUci(st, u);
    if (!m) break;
    moves.push(m);
    states.push(C.makeMove(st, m));
  }
  return { states, moves };
}

const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const dateText = (t) => { const d = new Date(t); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const RES_TEXT = { win: 'Победа', loss: 'Поражение', draw: 'Ничья' };
const fullMoves = (e) => Math.ceil(e.moves.split(' ').filter(Boolean).length / 2);
function gameTitle(e) {
  if (e.imported) return `${e.white || 'Белые'} — ${e.black || 'Чёрные'}`;
  return `${RES_TEXT[e.res] || 'Партия'} · ${LEVELS[e.level]?.name || 'компьютер'}`;
}
function gameSub(e) {
  const parts = [];
  if (!e.imported) parts.push(e.human === 'w' ? 'белыми' : 'чёрными');
  else if (e.result && e.result !== '*') parts.push(e.result.replace('1/2-1/2', '½–½'));
  parts.push(`${fullMoves(e)} ${plural(fullMoves(e), 'ход', 'хода', 'ходов')}`);
  parts.push(dateText(e.date));
  return parts.join(' · ');
}

function renderGames() {
  const list = $('#games-list');
  if (!archive.length) {
    list.innerHTML = `<div class="card empty-card">
      <p><b>Здесь будут твои партии</b>Сыграй с компьютером — после партии можно разобрать каждый ход: где была ошибка и как было лучше.</p>
      <a class="btn primary" href="#/play/new">Сыграть партию</a></div>`;
    return;
  }
  list.innerHTML = archive.map((e) => {
    const ic = e.imported ? icon('book') : e.res === 'win' ? icon('trophy') : e.res === 'loss' ? icon('flag') : '½';
    const acc = e.acc && (e.imported ? null : e.acc[e.human]);
    return `<a class="lesson-item game-item ${e.res || ''}" href="#/review/${e.id}">
      <span class="lesson-icon">${ic}</span>
      <span><div class="t">${esc(gameTitle(e))}</div><div class="s">${esc(gameSub(e))}</div></span>
      <span class="pz-count ${acc != null ? 'acc' : ''}">${acc != null ? `${acc}%` : e.A ? '' : 'не разобрана'}</span>
    </a>`;
  }).join('');
}
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

$('#games-import').onclick = () => openImport();
function openImport(err = '', text = '') {
  openSheet(`
    <h3 class="sheet-title">Загрузить партию</h3>
    <p class="sheet-note">Вставь запись партии в формате PGN — например, из Lichess или Chess.com. Компьютер разберёт каждый ход. А строку FEN можно сразу сыграть с компьютером.</p>
    <textarea id="pgn-in" class="pgn-box" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="1. e4 e5 2. Nf3 Nc6 3. Bb5 …">${esc(text)}</textarea>
    <p class="sheet-err" ${err ? '' : 'hidden'}>${esc(err)}</p>
    <button class="btn primary big" data-act="go">Разобрать</button>
    <button class="link-btn" data-act="file">Открыть файл .pgn</button>`, {
    go: () => importPGN($('#pgn-in').value),
    file: () => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.pgn,.txt,application/x-chess-pgn,text/plain';
      inp.onchange = async () => { const f = inp.files[0]; if (f) importPGN(await f.text()); };
      inp.click();
    },
  }, 'import');
  setTimeout(() => $('#pgn-in')?.focus(), 50);
}
// Одна строка FEN без ходов: позицию не разобрать, но можно сразу сыграть её с компьютером
function fenPosition(text) {
  const t = String(text).trim();
  if (!/^([pnbrqkPNBRQK1-8]{1,8}\/){7}[pnbrqkPNBRQK1-8]{1,8}(\s+[wb](\s+\S+){0,4})?$/.test(t)) return null;
  const st = C.parseFEN(t);
  const kings = (k) => st.b.filter((p) => p === k).length;
  if (st.b.length !== 64 || kings('K') !== 1 || kings('k') !== 1) return null;
  if ([...st.b.slice(0, 8), ...st.b.slice(56)].some((p) => p === 'P' || p === 'p')) return null;
  // права на рокировку — только если король и ладья на своих полях; взятие на проходе не переносим
  const can = { K: st.b[60] === 'K' && st.b[63] === 'R', Q: st.b[60] === 'K' && st.b[56] === 'R', k: st.b[4] === 'k' && st.b[7] === 'r', q: st.b[4] === 'k' && st.b[0] === 'r' };
  st.castling = [...(st.castling || '')].filter((c) => can[c]).join('') || '-';
  st.ep = -1;
  if (C.inCheck(st, st.turn === 'w' ? 'b' : 'w') || !C.legalMoves(st).length) return null;
  return st;
}
function importPGN(text) {
  const pos = fenPosition(text);
  if (pos) { playPosition(pos, pos.turn, settings.level); return; }
  let g;
  try { g = V.parsePGN(text); } catch (err) { openImport(err.message, text); return; }
  const h = g.headers;
  const e = {
    id: Date.now(), imported: true, start: h.FEN, moves: g.moves.map(C.uci).join(' '),
    white: h.White && h.White !== '?' ? h.White : '', black: h.Black && h.Black !== '?' ? h.Black : '',
    result: h.Result || '*', date: Date.now(), human: null, event: h.Event || '',
  };
  archive.unshift(e);
  archive = archive.slice(0, 50);
  saveArchive();
  closeSheet();
  location.hash = `#/review/${e.id}`;
}

// ---------------- Разбор партии ----------------
const RV = { e: null, states: [], moves: [], A: [], J: [], k: 0, best: false, run: 0 };
const rvBoard = new Board($('#rv-board'), { silent: true });
const unpackA = (x) => (x ? { s: x[0], m: x[1], b: x[2], pv: x[3] ? x[3].split(' ') : [] } : null);
const packA = (a) => [a.s, a.m, a.b, a.pv.slice(0, 10).join(' ')];
const SYM = { blunder: '??', mistake: '?', inacc: '?!' };

function openReviewOf(e) { location.hash = `#/review/${e.id}`; }

function openReview(id) {
  const e = archive.find((x) => String(x.id) === String(id));
  if (!e) { location.replace('#/games'); return; }
  E.warm();
  const g = gameOf(e);
  RV.e = e; RV.states = g.states; RV.moves = g.moves;
  RV.A = (e.A || []).map(unpackA);
  RV.J = g.moves.map((_, k) => (RV.A[k] && RV.A[k + 1] ? V.judge(g.states, g.moves, RV.A, k) : null));
  RV.k = g.moves.length; RV.best = false;
  // открываем на первой серьёзной ошибке игрока, если анализ уже есть
  const first = firstBad(0);
  if (first != null) RV.k = first + 1;
  drawReview();
  runAnalysis();
}

const reviewColor = () => RV.e.human;
// индекс хода (0…), начиная с from, где игрок ошибся (или любая сторона в загруженной партии)
function firstBad(from, dir = 1, kinds = ['blunder', 'mistake']) {
  for (let k = from; k >= 0 && k < RV.moves.length; k += dir) {
    const j = RV.J[k];
    if (j && kinds.includes(j.cls) && (!reviewColor() || j.color === reviewColor())) return k;
  }
  return null;
}

function terminalA(k) {
  const st = RV.states[k];
  const s = C.status(st);
  if (s === 'mate') return { s: -30000, m: 0, b: null, pv: [] };
  if (s === 'stalemate') return { s: 0, m: null, b: null, pv: [] };
  if (k === RV.states.length - 1 && C.drawReason(RV.states, RV.moves)) return { s: 0, m: null, b: null, pv: [] };
  return null;
}

let rvFrame = 0;
const redrawSoon = () => { if (!rvFrame) rvFrame = requestAnimationFrame(() => { rvFrame = 0; if (!$('#review').hidden && !LP.shown) drawReview(); }); };

async function runAnalysis() {
  const run = ++RV.run, e = RV.e, n = RV.states.length;
  let fresh = 0;
  for (let k = 0; k < n; k++) {
    if (RV.run !== run) return;
    if (RV.A[k]) continue;
    let a = terminalA(k);
    if (!a) {
      const r = await E.analyse(RV.states[k], { time: 300, depth: 22 }, RV.states.slice(Math.max(0, k - 60), k));
      if (RV.run !== run) return;
      a = { s: r.score, m: r.mate, b: r.move, pv: r.pv };
    }
    RV.A[k] = a;
    if (k > 0) RV.J[k - 1] = V.judge(RV.states, RV.moves, RV.A, k - 1);
    if (++fresh % 8 === 0) { e.A = RV.A.map((x) => x && packA(x)); saveArchive(); }
    redrawSoon();
  }
  if (!fresh) return;
  e.A = RV.A.map(packA);
  e.acc = { w: V.summary(RV.J, 'w').acc, b: V.summary(RV.J, 'b').acc };
  saveArchive();
  const added = harvestEntry(e);
  if (added.length) toast(`Тренер добавил ${added.length} ${plural(added.length, 'позицию', 'позиции', 'позиций')} в «Мои ошибки»`, { action: 'Смотреть', onAction: go('#/coach') });
  // анализ закончился, а игрок ещё смотрит конец партии — переходим к первой ошибке
  if (RV.k === RV.moves.length && !RV.touched) { const f = firstBad(0); if (f != null) RV.k = f + 1; }
  redrawSoon();
}

function rvSetK(k, step = false) {
  const n = RV.moves.length;
  k = Math.max(0, Math.min(n, k));
  if (k === RV.k && !RV.best) return;
  const fwd = step && k === RV.k + 1;
  RV.k = k; RV.best = false; RV.touched = true;
  haptic();
  drawReview(fwd);
  if (fwd) S.play(RV.moves[k - 1].captured ? 'capture' : C.inCheck(RV.states[k]) ? 'check' : 'move');
}

function sideName(c) {
  const e = RV.e;
  if (e.imported) return (c === 'w' ? e.white : e.black) || (c === 'w' ? 'Белые' : 'Чёрные');
  return c === e.human ? 'Ты' : `Компьютер · ${LEVELS[e.level]?.name || ''}`;
}

function drawReview(animate = false) {
  stopLine(); LP.shown = false;
  const { states, moves, A, J, k } = RV;
  const n = moves.length;
  const done = A.filter(Boolean).length;
  const ready = done >= states.length;
  const j = k > 0 ? J[k - 1] : null;
  const showBest = RV.best && k > 0 && A[k - 1]?.b;
  const st = showBest ? states[k - 1] : states[k];
  rvBoard.flip = RV.e.human === 'b';
  rvBoard.set(st, { last: showBest ? null : moves[k - 1], interactive: false, animate });
  // стрелки: сыгранный ход (цветом оценки) и ход сильнее (зелёная) — на неточностях и ошибках сразу,
  // а по «Как было лучше» — на позиции до хода
  const arrows = [];
  const alt = rvAlt();
  if (alt && (showBest || V.BAD.has(j?.cls))) {
    arrows.push({ from: alt.played.from, to: alt.played.to, cls: `played ${showBest ? '' : j.cls}` });
    arrows.push({ from: alt.best.from, to: alt.best.to, cls: 'best' });
  }
  drawArrows(rvBoard, arrows);
  $('#rv-board').classList.toggle('is-alt', !!showBest);

  // сводка по сторонам
  const sum = (c) => {
    const s = V.summary(J, c);
    const chips = ['blunder', 'mistake', 'inacc'].filter((t) => s[t])
      .map((t) => `<button class="chip ${t}" data-jump="${t}" data-color="${c}" title="${V.CLASSES[t].name}: ${s[t]}"><b>${SYM[t]}</b>${s[t]}</button>`).join('');
    const clean = ready && !chips ? '<span class="rv-clean">без ошибок</span>' : '';
    return `<div class="rv-side ${c === RV.e.human ? 'me' : ''}">
      <span class="rv-name"><span class="rv-pc ${c}"><span class="piece ${c}">♚${VS15}</span></span><b>${esc(sideName(c))}</b></span>
      <span class="rv-line"><span class="rv-acc tnum">${ready && s.acc != null ? `${s.acc}<small>%</small>` : '…'}</span><span class="rv-chips">${chips}${clean}</span></span></div>`;
  };
  const order = RV.e.human === 'b' ? ['b', 'w'] : ['w', 'b'];
  $('#rv-sum').innerHTML = `<div class="rv-sides">${order.map(sum).join('')}</div>`
    + (ready ? '' : `<div class="rv-progress"><span>Компьютер разбирает партию</span><span class="tnum">${Math.min(done, states.length)}/${states.length}</span><div class="bar"><div class="bar-fill" style="width:${(100 * done) / states.length}%"></div></div></div>`);

  drawGraph();

  // карточка хода
  const card = $('#rv-card');
  if (!k) {
    card.innerHTML = `<div class="rv-head"><b>Начальная позиция</b></div>
      <p class="rv-text">${n ? 'Листай ходы стрелками или нажми на график, чтобы перейти к нужному моменту.' : 'В партии нет ходов.'}</p>
      ${actionsHtml(null)}`;
  } else {
    const m = moves[k - 1];
    const off = states[0].turn === 'b' ? 1 : 0;
    const num = `${Math.floor((k - 1 + off) / 2) + 1}${(k - 1 + off) % 2 ? '…' : '.'}`;
    const cls = j?.cls;
    const badge = cls ? `<span class="rv-badge ${cls}">${SYM[cls] || (cls === 'best' || cls === 'excellent' ? icon('check') : cls === 'forced' ? '□' : '')}</span>` : '';
    const ev = A[k] ? V.evalText(A[k], states[k].turn) : '';
    card.innerHTML = `<div class="rv-head">${badge}<b>${num} ${V.san(states[k - 1], m)}${cls && SYM[cls] ? SYM[cls] : ''}</b>
        ${cls ? `<span class="rv-cls ${cls}">${V.CLASSES[cls].name}</span>` : ''}<span class="rv-eval tnum">${ev}</span></div>
      <p class="rv-text">${j ? (RV.e.imported ? '' : j.color === RV.e.human ? '' : '<span class="rv-by">Ход компьютера. </span>') + esc(j.text) : '<span class="muted">Компьютер ещё не дошёл до этого хода…</span>'}</p>
      ${legendHtml(j)}${pvHtml(j)}${actionsHtml(j)}`;
    const alt = rvAlt();
    if (alt && $('#rv-card .line-play')) linePlayer(rvBoard, states[k - 1], A[k - 1].pv?.length ? A[k - 1].pv : [A[k - 1].b], card, () => drawReview());
  }

  // список ходов
  const off = states[0].turn === 'b' ? 1 : 0;
  $('#rv-moves').innerHTML = moves.map((m, i) => {
    const num = (i + off) % 2 === 0 ? `<b>${(i + off) / 2 + 1}.</b>` : i === 0 ? '<b>1…</b><span></span>' : '';
    const c = J[i]?.cls || '';
    return `${num}<button class="mv ${c}${i === k - 1 ? ' cur' : ''}" data-ply="${i + 1}">${V.san(states[i], m)}${SYM[c] ? `<i>${SYM[c]}</i>` : ''}</button>`;
  }).join('');
  // прокручиваем только сам список (на широком экране он со своей прокруткой), а не страницу
  const box = $('#rv-moves'), cur = box.querySelector('.cur');
  if (cur && box.scrollHeight > box.clientHeight + 2) {
    const top = cur.offsetTop - box.offsetTop;
    if (top < box.scrollTop || top + cur.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = top - box.clientHeight / 2;
  }

  $('#rv-prev').disabled = $('#rv-first').disabled = k === 0;
  $('#rv-next').disabled = $('#rv-last').disabled = k === n;
  $('#rv-mistake').disabled = firstBad(k) == null && firstBad(0) == null;
}

// сыгранный ход и лучший ход движка, если они различаются
function rvAlt() {
  const { k, A, states, moves } = RV;
  if (k < 1 || !A[k - 1]?.b) return null;
  const best = V.fromUci(states[k - 1], A[k - 1].b), played = moves[k - 1];
  if (!best || C.uci(best) === C.uci(played)) return null;
  return { best, played, bestSan: V.san(states[k - 1], best), playedSan: V.san(states[k - 1], played) };
}

function legendHtml(j) {
  const alt = rvAlt();
  if (!alt || !(RV.best || V.BAD.has(j?.cls))) return '';
  return `<div class="rv-legend" aria-hidden="true"><span class="lg ${RV.best ? 'played' : j.cls}"><i></i>${esc(alt.playedSan)} — сыграно</span>`
    + `<span class="lg best"><i></i>${esc(alt.bestSan)} — сильнее</span></div>`;
}

// лучший вариант движка с кнопкой «Показать на доске»
function pvHtml(j) {
  const alt = rvAlt();
  if (!alt || !j || j.cls === 'best' || j.cls === 'forced') return '';
  const a = RV.A[RV.k - 1], off = RV.states[0].turn === 'b' ? 1 : 0;
  let st = RV.states[RV.k - 1], ply = RV.k - 1 + off;
  const items = [];
  for (const u of (a.pv?.length ? a.pv : [a.b]).slice(0, 8)) {
    const m = V.fromUci(st, u);
    if (!m) break;
    const num = ply % 2 === 0 ? `${ply / 2 + 1}. ` : items.length ? '' : `${Math.floor(ply / 2) + 1}… `;
    items.push(`<li class="${st.turn === RV.states[RV.k - 1].turn ? 'mine' : 'opp'}"><b>${num}${esc(V.san(st, m))}</b></li>`);
    st = C.makeMove(st, m); ply++;
  }
  return `<div class="rv-pv"><span class="rv-pv-t">Лучший вариант</span><ol class="ex-line">${items.join('')}</ol>${X.LINE_CONTROLS}</div>`;
}

function actionsHtml(j) {
  const k = RV.k;
  const bad = j && V.BAD.has(j.cls);
  const mine = j && (!RV.e.human || j.color === RV.e.human);
  const s = C.status(RV.states[k]);
  const over = s === 'mate' || s === 'stalemate' || (k === RV.moves.length && !!C.drawReason(RV.states, RV.moves));
  const btns = [];
  if (k > 0 && RV.A[k - 1]?.b && j && j.cls !== 'best' && j.cls !== 'forced') {
    btns.push(`<button class="btn ghost" data-act="best">${RV.best ? 'Вернуть ход партии' : 'Как было лучше'}</button>`);
  }
  if (bad && mine) btns.push('<button class="btn primary" data-act="retry">Переиграть ход</button>');
  else if (!over) btns.push('<button class="btn ghost" data-act="from">Играть отсюда</button>');
  return btns.length ? `<div class="rv-actions">${btns.join('')}</div>` : '';
}

$('#rv-card').addEventListener('click', (e) => {
  if (e.target.closest('[data-lp]')) RV.touched = true;
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const act = b.dataset.act;
  if (act === 'best') { RV.best = !RV.best; haptic(); drawReview(); }
  else if (act === 'retry') playFrom(RV.k - 1);
  else if (act === 'from') playFrom(RV.k);
});
$('#rv-moves').addEventListener('click', (e) => { const b = e.target.closest('[data-ply]'); if (b) rvSetK(+b.dataset.ply); });
$('#rv-sum').addEventListener('click', (e) => {
  const b = e.target.closest('[data-jump]');
  if (!b) return;
  const want = b.dataset.jump, color = b.dataset.color;
  const list = RV.J.map((j, i) => (j && j.cls === want && j.color === color ? i : -1)).filter((i) => i >= 0);
  if (!list.length) return;
  const next = list.find((i) => i + 1 > RV.k) ?? list[0];
  rvSetK(next + 1);
});
$('#rv-first').onclick = () => rvSetK(0);
$('#rv-prev').onclick = () => rvSetK(RV.k - 1);
$('#rv-next').onclick = () => rvSetK(RV.k + 1, true);
$('#rv-last').onclick = () => rvSetK(Infinity);
$('#rv-mistake').onclick = () => {
  const next = firstBad(RV.k, 1, ['blunder', 'mistake', 'inacc']) ?? firstBad(0, 1, ['blunder', 'mistake', 'inacc']);
  if (next != null) rvSetK(next + 1);
};

// График оценки: белое поле — перевес белых, тёмное — чёрных; точки — ошибки.
function drawGraph() {
  const { A, states, J, k } = RV;
  const n = states.length - 1;
  const box = $('#rv-graph');
  if (!n) { box.innerHTML = ''; return; }
  const pts = [];
  for (let i = 0; i <= n; i++) {
    if (!A[i]) break;
    pts.push([(i / n) * 100, 100 - V.winPct(V.whiteCp(A[i], states[i].turn))]);
  }
  const area = pts.length ? `M0,100 L${pts.map((p) => p.join(',')).join(' L')} L${pts.at(-1)[0]},100 Z` : '';
  const line = pts.length ? `M${pts.map((p) => p.join(',')).join(' L')}` : '';
  const dots = J.map((j, i) => (j && V.BAD.has(j.cls) && j.cls !== 'inacc' && pts[i + 1]
    ? `<i class="gdot ${j.cls}" style="left:${pts[i + 1][0]}%;top:${pts[i + 1][1]}%"></i>` : '')).join('');
  box.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path class="g-area" d="${area}"/><path class="g-mid" d="M0,50 L100,50"/><path class="g-line" d="${line}"/>
    </svg>${dots}<i class="gcur" style="left:${(k / n) * 100}%"></i>`;
}
{
  const g = $('#rv-graph');
  let down = false;
  const seek = (e) => {
    const r = g.getBoundingClientRect();
    const n = RV.states.length - 1;
    rvSetK(Math.round(((e.clientX - r.left) / r.width) * n));
  };
  g.addEventListener('pointerdown', (e) => { down = true; g.setPointerCapture(e.pointerId); seek(e); });
  g.addEventListener('pointermove', (e) => { if (down) seek(e); });
  g.addEventListener('pointerup', () => { down = false; });
  g.addEventListener('pointercancel', () => { down = false; });
}

// Стрелки поверх доски (лучший ход — зелёная, сыгранный — красная)
function drawArrows(board, arrows) {
  let svg = board.el.querySelector('svg.arrows');
  if (!arrows.length) { svg?.remove(); return; }
  if (!svg) {
    svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'arrows');
    svg.setAttribute('viewBox', '0 0 8 8');
    board.el.append(svg);
  }
  const xy = (i) => { const d = board.flip ? 63 - i : i; return [(d & 7) + 0.5, (d >> 3) + 0.5]; };
  svg.innerHTML = arrows.map(({ from, to, cls }) => {
    const [x1, y1] = xy(from), [x2, y2] = xy(to);
    const len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len;
    const hx = x2 - ux * 0.42, hy = y2 - uy * 0.42; // основание наконечника
    const w = 0.11, hw = 0.3;
    const sx = x1 + ux * 0.18, sy = y1 + uy * 0.18;
    const p = [[sx - uy * w, sy + ux * w], [hx - uy * w, hy + ux * w], [hx - uy * hw, hy + ux * hw], [x2 - ux * 0.08, y2 - uy * 0.08],
      [hx + uy * hw, hy - ux * hw], [hx + uy * w, hy - ux * w], [sx + uy * w, sy - ux * w]];
    return `<polygon class="${cls}" points="${p.map((q) => q.map((v) => v.toFixed(3)).join(',')).join(' ')}"/>`;
  }).join('');
}

async function playFrom(k) {
  const st = RV.states[k];
  if (!st) return;
  playPosition(st, RV.e.human || st.turn, RV.e.imported ? settings.level : RV.e.level ?? settings.level, 'Твой ход: найди продолжение получше');
}
async function playPosition(st, human, level, mine = 'Позиция поставлена. Твой ход') {
  if (G.states.length && gameActive() && G.moves.length >= 2) {
    const ok = await ask('Начать партию с этой позиции? Текущая партия будет закрыта.', [
      { label: 'Отмена', value: false, cls: 'txt' },
      { label: 'Начать', value: true, cls: 'txt primary' },
    ], { cancel: false });
    if (!ok) return;
  }
  clearTimeout(compTimer);
  G.human = human;
  G.level = level;
  closeSheet();
  G.thinking = false; G.resigned = false; G.recorded = false; G.id = 0;
  resetGame(C.toFEN(st));
  saveGame();
  toast(st.turn === G.human ? mine : 'Позиция поставлена. Компьютер ходит первым');
  location.hash = '#/play';
}

$('#rv-export').onclick = () => {
  const e = RV.e;
  const res = e.imported ? e.result : e.res === 'draw' ? '1/2-1/2' : (e.res === 'win') === (e.human === 'w') ? '1-0' : '0-1';
  const comp = `Компьютер (${LEVELS[e.level]?.name || ''})`;
  const pgn = V.toPGN({
    states: RV.states, moves: RV.moves, judged: RV.J, A: RV.A,
    headers: {
      Event: e.imported ? e.event || 'Партия' : 'Партия с компьютером', Date: V.pgnDate(e.date),
      White: e.imported ? e.white || '?' : e.human === 'w' ? 'Игрок' : comp,
      Black: e.imported ? e.black || '?' : e.human === 'b' ? 'Игрок' : comp,
      Result: res,
    },
  });
  const file = `partiya-${V.pgnDate(e.date).replace(/\./g, '-')}.pgn`;
  openSheet(`
    <h3 class="sheet-title">Запись партии</h3>
    <p class="sheet-note">Формат PGN понимают Lichess, Chess.com и любые шахматные программы. Ошибки отмечены знаками ?! ? ??, оценки — в комментариях.</p>
    <textarea class="pgn-box" readonly>${esc(pgn)}</textarea>
    <div class="sheet-row">
      <button class="btn ghost" data-act="copy">${icon('copy')}<span>Скопировать</span></button>
      <button class="btn primary" data-act="${navigator.share ? 'share' : 'save'}">${icon(navigator.share ? 'share' : 'download')}<span>${navigator.share ? 'Поделиться' : 'Скачать'}</span></button>
    </div>
    ${navigator.share ? '<button class="link-btn" data-act="save">Скачать файл .pgn</button>' : ''}`, {
    copy: async () => {
      try { await navigator.clipboard.writeText(pgn); toast('Запись скопирована', { ms: 1800 }); }
      catch { const t = $('#sheet .pgn-box'); t.select(); document.execCommand?.('copy'); toast('Запись скопирована', { ms: 1800 }); }
    },
    share: async () => {
      const f = typeof File === 'function' ? new File([pgn], file, { type: 'application/x-chess-pgn' }) : null;
      try {
        if (f && navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], title: 'Партия' });
        else await navigator.share({ text: pgn, title: 'Партия' });
      } catch {}
    },
    save: () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([pgn], { type: 'application/x-chess-pgn' }));
      a.download = file;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },
  }, 'pgn');
};

// ---------------- Задачи и этюды ----------------
// Прогресс: { [id задачи]: 1 — решена с первой попытки, 2 — решена с ошибками или подсказкой }
const ZKEY = 'chess-tutor-puzzles';
let solvedPz = load(ZKEY, {});
const savePz = () => localStorage.setItem(ZKEY, JSON.stringify(solvedPz));

// Задачи Lichess хранятся массивами, этюды — объектами; приводим к одному виду.
function puzzleAt(set, k) {
  const p = set.puzzles[k];
  if (!Array.isArray(p)) return { ...p, moves: p.moves.split(' '), pre: false };
  const [id, fen, moves, rating] = p;
  return { id, fen, moves: moves.split(' '), rating, pre: true };
}
const pzId = (set, k) => { const p = set.puzzles[k]; return Array.isArray(p) ? p[0] : p.id; }; // без разбора строки ходов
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
let review = load(RKEY, null);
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
  if (r && r.due <= Date.now()) P.today(act).rv = 1; // повторяли сегодня — пункт плана не пропадёт, когда очередь опустеет
  if (!clean) review[id] = { stage: 0, due: dayStart(INTERVALS[0]) };
  else if (r && r.due <= Date.now()) {
    if (r.stage + 1 >= INTERVALS.length) { delete review[id]; act.learned++; saveAct(); }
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
      <span class="lesson-icon">${icon('repeat')}</span>
      <span><div class="t">Работа над ошибками</div><div class="s">${sub}</div></span>
      ${count}
    </${href ? 'a' : 'div'}>`;
}

// ---------------- Случайные задачи ----------------
// Задачи подбираются под рейтинг ученика (формулы — в js/rating.js). Текущая задача и штрафы по ней
// сохраняются, чтобы перезагрузка или «Заново» не давали сменить задачу или стереть ошибки.
const AKEY = 'chess-tutor-rating';
const freshRating = () => ({ ...R.START, at: 0, n: 0, streak: 0, cap: 0, last: null, recent: [], cur: null, stat: null });
let rating = { ...freshRating(), ...load(AKEY, {}) };
const saveRating = () => localStorage.setItem(AKEY, JSON.stringify(rating));
const ratingText = () => `${rating.r}`;
// Пока рейтинг не устоялся, честно говорим, сколько задач осталось до точной оценки.
const settleText = (who = '') => {
  const k = R.settleLeft(rating);
  return k ? `${who}примерный, уточнится через ${k} ${plural(k, 'задачу', 'задачи', 'задач')}` : '';
};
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
  P.pushRating(act, rating.r);
  saveAct();
  renderSide();
  return rating.last;
}
const signed = (d) => (d > 0 ? `+${d}` : d < 0 ? `−${-d}` : '±0');

function renderRandomCard() {
  const sub = rating.n
    ? `Твой рейтинг ${ratingText()}${settleText() ? ` — ${settleText()}` : ` · ${rating.n} ${plural(rating.n, 'задача', 'задачи', 'задач')}`}${rating.streak > 1 ? ` · серия ${rating.streak}` : ''}`
    :'Сложность растёт вместе с тобой';
  $('#random-card').innerHTML = `
    <a class="lesson-item random-item" href="#/puzzle/random">
      <span class="lesson-icon">${icon('bolt')}</span>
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
        <span class="lesson-icon">${glyphIcon(s.icon)}</span>
        <span><div class="t">${s.title}</div><div class="s">${sub}</div></span>
        <span class="pz-count">${d}/${n}</span>
      </a>`;
  }).join('');
}

$('#reset-puzzles').onclick = () => {
  const snap = { solvedPz, review, rating };
  solvedPz = {}; savePz(); review = {}; saveReview(); rating = freshRating(); saveRating(); renderPuzzleList(); renderSide();
  toast('Задачи и рейтинг сброшены', {
    action: 'Вернуть',
    onAction: () => {
      ({ solvedPz, review, rating } = snap);
      savePz(); saveReview(); saveRating();
      if (!$('#puzzles').hidden) renderPuzzleList();
      renderSide();
    },
  });
};

const Z = { note: '', set: null, k: 0, p: null, st: null, last: null, ply: 0, solved: false, busy: false, clean: true, hint: 0, timer: 0 };
const pzBoard = new Board($('#puzzle-board'), { onMove: onPuzzleMove });

function openPuzzle(setId, k) {
  if (setId === 'random') {
    if (!rating.cur || !PZ_INDEX.has(rating.cur)) nextRandom();
    const { set, k: i } = PZ_INDEX.get(rating.cur);
    Z.set = { id: 'random', random: true, title: 'Случайные задачи', puzzles: [set.puzzles[i]] };
    k = 0;
  } else if (setId === 'daily') {
    const id = AR.dailyId(RANDOM_POOL.filter((p) => !solvedPz[p.id] || p.id === dailyToday()), rating.r);
    const { set, k: i } = PZ_INDEX.get(id);
    Z.set = { id: 'daily', daily: true, title: 'Задача дня', text: 'Найди лучший ход.', puzzles: [set.puzzles[i]] };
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
  Z.base = null; Z.line = []; Z.wrong = null; Z.exRun = (Z.exRun || 0) + 1;
  pzExplain(null);
  if (Z.set.random && rating.cur === Z.p.id) { const s = rating.stat; Z.clean = !(s.m || s.h1 || s.h2); }
  // Сторона ученика — та, что ходит после первого хода соперника (в этюдах — сразу).
  const me = Z.p.pre ? (Z.st.turn === 'w' ? 'b' : 'w') : Z.st.turn;
  pzBoard.flip = me === 'b';
  $('#puzzle-step').textContent = Z.set.random ? `★ ${ratingText()}` : Z.set.daily ? new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '') : `${Z.k + 1}/${Z.set.puzzles.length}`;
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
    Z.timer = setTimeout(() => { pzReply(); Z.base = Z.st; Z.busy = false; pzFeedback(`${Z.note || ''}Твой ход.`); Z.note = ''; drawPuzzle(); myTurn(); }, 600);
  } else {
    Z.busy = false;
    Z.base = Z.st;
    drawPuzzle();
    myTurn();
  }
}

function pzMeta() {
  const src = Z.set.review ? Z.set.src[Z.k] : Z.set;
  const was = solvedPz[Z.p.id];
  // Задачи из партий (tools/puzzlegen/games.py): id = «g» + id партии Lichess (8 знаков) + номер полухода.
  const fromGame = /^g[A-Za-z0-9]{8}\d+$/.test(Z.p.id);
  const href = fromGame ? `https://lichess.org/${Z.p.id.slice(1, 9)}#${Z.p.id.slice(9)}` : `https://lichess.org/training/${Z.p.id}`;
  const lichess = `<a href="${href}" target="_blank" rel="noopener">Lichess</a>`;
  // Одна короткая строка: тема (в случайном режиме — только после решения, чтобы не подсказывать), рейтинг, источник.
  const parts = Z.set.random || Z.set.daily
    ? [Z.solved && themeOf(Z.p.id).title, `сложность ${Z.p.rating}`, lichess]
    : Z.p.pre
      ? [Z.set.review && src.title, `рейтинг ${Z.p.rating}`, was && 'решена ✓', lichess]
      : [Z.set.review && src.title, was && 'решён ✓'];
  $('#puzzle-meta').innerHTML = parts.filter(Boolean).join(' · ');
}

// Начало хода ученика — для учёта времени в случайном режиме.
function myTurn() { Z.turnAt = Date.now(); }

function pzButtons() {
  $('#pz-hint').hidden = Z.solved;
  $('#pz-next').textContent = Z.set.daily ? (Z.solved ? 'К тренировкам' : 'Позже') : Z.set.random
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
  if (Z.base) Z.line.push(u);
}

function pzSolved() {
  Z.solved = true;
  chime();
  requestAnimationFrame(() => pzBoard.celebrate());
  Z.busy = false;
  const prev = solvedPz[Z.p.id];
  solvedPz[Z.p.id] = prev === 1 || Z.clean ? 1 : 2;
  savePz();
  persistStorage();
  const prevWrong = review[Z.p.id]?.w || null;
  recordReview(Z.p.id, Z.clean);
  if (review[Z.p.id] && (Z.wrong || prevWrong)) { review[Z.p.id].w = Z.wrong || prevWrong; saveReview(); }
  const d = rateRandom(true);
  pzAttempt(true);
  const mate = C.status(Z.st) === 'mate';
  const daily = Z.set.daily ? AR.dailySolved(Z.clean) : '';
  pzFeedback((mate ? 'Мат!' : 'Решено!') + (d === null ? '' : ` Рейтинг ${signed(d)}`) + (daily ? ` ${daily}` : ''), 'ok');
  if (daily) checkAch();
  if (Z.set.random) $('#puzzle-step').textContent = `★ ${ratingText()}`;
  // серия решённых подряд: каждая пятая — маленький салют
  if (Z.set.random && rating.streak >= 5 && rating.streak % 5 === 0) setTimeout(() => { FX.confetti(0.6); S.play('fanfare'); }, 450);
  pzMeta();
  pzButtons();
  drawPuzzle();
  pzExplain(Z.wrong ? { ...Z.wrong, now: true } : Z.set.review ? prevWrong : null);
}

// ---------------- Объяснение решения ----------------
// После решения: почему ход лучший (идея, вариант с пометками, карта мата) и чем плох неверный ход ученика.
function pzExplain(wrong) {
  const box = $('#pz-explain');
  stopLine();
  drawArrows(pzBoard, []);
  const src = Z.set.review ? Z.set.src[Z.k] : Z.set;
  if (!Z.solved || src.study || !Z.base || !Z.line.length) { box.hidden = true; box.innerHTML = ''; return; }
  const run = Z.exRun;
  const prev = Z.p.pre ? { st: C.parseFEN(Z.p.fen), u: Z.p.moves[0] } : null;
  const ex = X.explainLine(Z.base, Z.line, { prev });
  if (!ex) return;
  let why = null;
  const paint = () => {
    if (run !== Z.exRun) return;
    stopLine();
    box.innerHTML = X.toHTML(ex, { wrong: why, play: true });
    box.hidden = false;
    mateMap(pzBoard, ex.mate, box);
    linePlayer(pzBoard, Z.base, ex.line, box, () => { drawPuzzle(); drawArrows(pzBoard, []); mateMap(pzBoard, ex.mate, box); });
  };
  paint();
  // итог без мата и без выигрыша материала — оценим конечную позицию движком
  if (!ex.mate && !/Итог/.test(ex.lead)) {
    E.analyse(ex.end, { time: 200, depth: 14 }).then((r) => {
      const e2 = X.explainLine(Z.base, Z.line, { prev, endEval: { s: r.score, m: r.mate } });
      if (e2) { ex.lead = e2.lead; paint(); }
    });
  }
  if (wrong) {
    const st = C.parseFEN(wrong.f), m = V.fromUci(st, wrong.u);
    if (!m) return;
    const title = `Почему не ${V.san(st, m)}?`;
    const prefix = wrong.now ? '' : 'В прошлый раз ты сыграл так. ';
    E.analyse(C.makeMove(st, m), { time: 300, depth: 16 }).then((r) => {
      const text = X.whyWrong(st, m, r, (wrong.b || '').split(' ').filter(Boolean));
      if (text) { why = { title, text: prefix + text }; paint(); }
    });
  }
}

// Проигрывание варианта на доске по кнопке: ходы по очереди с анимацией, текущий ход подсвечен в списке,
// нажатие на ход в списке — сразу к нему, «Вернуть позицию» — назад к тому, что было на доске.
const LP = { run: 0, timer: 0, shown: false };
function stopLine() { LP.run++; clearTimeout(LP.timer); }
function linePlayer(board, start, ucis, box, restore) {
  const play = box.querySelector('[data-lp="play"]'), back = box.querySelector('[data-lp="back"]');
  if (!play) return;
  const states = [start], moves = [];
  for (const u of ucis) {
    const m = V.fromUci(states.at(-1), u);
    if (!m) break;
    moves.push(m); states.push(C.makeMove(states.at(-1), m));
  }
  if (!moves.length) { play.parentElement.remove(); return; }
  const items = [...box.querySelectorAll('.ex-line li')];
  let i = 0, playing = false;
  const label = () => { play.innerHTML = `${icon(playing ? 'pause' : 'play')}${playing ? 'Пауза' : i >= moves.length ? 'Ещё раз' : i ? 'Дальше' : 'Показать на доске'}`; };
  const show = (k, animate) => {
    i = k; LP.shown = true;
    drawArrows(board, []);
    board.set(states[k], { last: k ? moves[k - 1] : null, interactive: false, animate });
    items.forEach((li, n) => li.classList.toggle('cur', n === k - 1));
    back.hidden = false;
    label();
  };
  const tick = (run) => {
    if (run !== LP.run || !box.isConnected) return;
    if (i >= moves.length) { playing = false; label(); return; }
    show(i + 1, true);
    LP.timer = setTimeout(() => tick(run), 950);
  };
  const stop = () => { stopLine(); playing = false; label(); };
  play.onclick = () => {
    if (playing) { stop(); return; }
    stopLine();
    playing = true;
    if (i >= moves.length || i === 0) { show(0, false); }
    LP.timer = setTimeout(() => tick(LP.run), i === 0 ? 350 : 0);
    label();
  };
  back.onclick = () => {
    stop(); i = 0; label(); back.hidden = true; LP.shown = false;
    items.forEach((li) => li.classList.remove('cur'));
    restore();
  };
  items.forEach((li, n) => {
    if (n >= moves.length) return;
    li.classList.add('tap');
    li.addEventListener('click', () => { stop(); show(n + 1, true); label(); });
  });
  label();
}

// Карта мата на доске: стрелки от фигур, которые держат поля вокруг короля. Нажатие на поле в списке — только его стрелки.
function mateMap(board, mate, box) {
  if (!mate) return;
  const show = (only = null) => drawArrows(board, X.mateArrows(mate, only).map((a) => ({ ...a, cls: a.check ? 'check' : 'cover' })));
  show();
  for (const li of box.querySelectorAll('.ex-sq li')) {
    const sq = li.dataset.sq.split(',').map((x) => C.sq(x.trim()));
    li.tabIndex = 0;
    li.onclick = () => {
      const on = li.classList.toggle('on');
      for (const o of box.querySelectorAll('.ex-sq li')) if (o !== li) o.classList.remove('on');
      show(on ? sq : null);
    };
  }
}

function onPuzzleMove(m) {
  if (Z.solved || Z.busy) return;
  const u = C.uci(m);
  const after = C.makeMove(Z.st, m);
  const expected = Z.p.moves[Z.ply];
  // Мат любым ходом тоже засчитываем (как на Lichess).
  if (u !== expected && C.status(after) !== 'mate') {
    Z.clean = false;
    // первый неверный ход запоминаем: после решения объясним, чем он плох
    if (!Z.wrong && Z.base) Z.wrong = { f: C.toFEN(Z.st), u, b: Z.p.moves.slice(Z.ply).join(' ') };
    if (Z.set.random && rating.cur === Z.p.id) { rating.stat.m++; saveRating(); }
    pzFeedback('Не тот ход. Подумай ещё!', 'bad');
    S.play('error');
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
  if (Z.base) Z.line.push(u);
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
  // задачу дня «Позже» можно отложить без штрафа: она останется на сегодня
  if (Z.set.daily) { location.hash = '#/arcade'; return; }
  if (!Z.solved) pzAttempt(false);
  if (Z.set.random) {
    if (!Z.solved) { // «Слишком сложно»: 0 баллов и следующая задача проще
      const d = rateRandom(false);
      Z.note = d === null ? '' : `Задача попроще, рейтинг ${signed(d)}. `;
    }
    openPuzzle('random');
    window.scrollTo(0, 0);
    return;
  }
  const n = Z.set.puzzles.length;
  if (Z.k < n - 1) location.hash = `#/puzzle/${Z.set.id}/${Z.k + 2}`;
  else location.hash = '#/puzzles';
};

// ---------------- Тренировки: спринт, задача дня, зрение доски (js/arcade.js) ----------------
const AR = createArcade({
  $, Board, icon, S, plural, haptic, dayKey: () => P.dayKey(),
  track: (kind, extra) => track(kind, extra),
  rating: () => rating.r,
  basePool: () => RANDOM_POOL.map(({ id }) => { const { set, k } = PZ_INDEX.get(id); return puzzleAt(set, k); }),
  recordMiss: (id) => { if (PZ_INDEX.has(id)) recordReview(id, false); },
  onFinish: () => renderSide(),
});
// ---------------- Дебюты (js/openings-ui.js) ----------------
const OP = createOpenings({ Board, icon, glyphIcon, plural, track: (k) => track(k), S, chime, haptic, onChange: () => renderSide() });

// ---------------- Персональный тренер (js/coach.js, js/coach-ui.js) ----------------
// Тренер сам разбирает законченные партии в фоне (пока ученик не играет), складывает ошибки в «Мои ошибки»,
// строит профиль навыков и план на день. Задачи, дебюты, уроки и тренировки тоже идут в профиль.
const END_LESSONS = ['kqk', 'krk', 'square', 'opposition', 'kpk'];
const profCtx = () => ({ themes: act.themes, op: OP.state(), arcade: load('chess-tutor-arcade', {}), lessons: progress, endLessons: END_LESSONS });
const coachNames = { set: (id) => PUZZLE_SETS.find((x) => x.id === id)?.title || id, lesson: (id) => lessonById(id)?.title || id };

function harvestEntry(e) {
  if (e.imported || !e.human || !e.A || trainer.games[e.id]) return [];
  const g = gameOf(e);
  const A = e.A.map(unpackA);
  if (A.length < g.states.length || A.slice(0, g.states.length).some((x) => !x)) return [];
  const J = g.moves.map((_, k) => V.judge(g.states, g.moves, A, k));
  const added = K.harvest(trainer, { id: e.id, human: e.human, date: e.date, res: e.res, states: g.states, moves: g.moves, A, J });
  trainer.games[e.id] ??= { at: e.date, n: 0, m: {} }; // слишком короткая партия: отмечаем, чтобы не разбирать снова
  saveTrainer();
  renderSide();
  return added;
}

function terminalOf(states, moves, k) {
  const s = C.status(states[k]);
  if (s === 'mate') return { s: -30000, m: 0, b: null, pv: [] };
  if (s === 'stalemate') return { s: 0, m: null, b: null, pv: [] };
  if (k === states.length - 1 && C.drawReason(states, moves)) return { s: 0, m: null, b: null, pv: [] };
  return null;
}

const STUDY = { busy: false, done: 0, total: 0 };
// Фоновый разбор не мешает движку там, где он нужен ученику: в партии, разборе, уроке, тренировке и «Моих ошибках».
const studyPage = () => {
  const [, page, id] = (location.hash || '#/').split('/');
  return !['play', 'review', 'lesson', 'drill', 'opening'].includes(page) && !(page === 'coach' && id);
};
const studyTodo = () => archive.filter((e) => !e.imported && e.human && !trainer.games[e.id] && e.moves.split(' ').filter(Boolean).length >= 10);

async function analyseEntry(e) {
  const g = gameOf(e), moves0 = e.moves;
  const A = (e.A || []).map(unpackA);
  let fresh = 0;
  const flush = () => { if (fresh) { e.A = Array.from(A, (x) => (x ? packA(x) : null)); saveArchive(); } };
  for (let k = 0; k < g.states.length; k++) {
    if (A[k]) continue;
    if (!studyPage() || e.moves !== moves0 || (RV.e === e && !$('#review').hidden)) { flush(); return false; }
    let a = terminalOf(g.states, g.moves, k);
    if (!a) {
      const r = await E.analyse(g.states[k], { time: 220, depth: 20 }, g.states.slice(Math.max(0, k - 60), k));
      if (e.moves !== moves0) return false;
      a = { s: r.score, m: r.mate, b: r.move, pv: r.pv || [] };
    }
    A[k] = a;
    if (++fresh % 10 === 0) flush();
  }
  e.A = A.map(packA);
  const J = g.moves.map((_, k) => V.judge(g.states, g.moves, A, k));
  e.acc = { w: V.summary(J, 'w').acc, b: V.summary(J, 'b').acc };
  saveArchive();
  return true;
}

async function coachStudy() {
  if (STUDY.busy || !studyPage()) return;
  const todo = studyTodo().slice(0, 10);
  if (!todo.length) return;
  Object.assign(STUDY, { busy: true, done: 0, total: todo.length });
  refreshCoach();
  let added = 0;
  try {
    for (const e of todo) {
      if (!(await analyseEntry(e))) break;
      added += harvestEntry(e).length;
      STUDY.done++;
      refreshCoach();
    }
  } finally { STUDY.busy = false; }
  refreshCoach();
  if (added && $('#coach').hidden && studyPage()) toast(`Тренер разобрал партии: ${added} ${plural(added, 'позиция', 'позиции', 'позиций')} в «Мои ошибки»`, { action: 'Смотреть', onAction: go('#/coach') });
}
function refreshCoach() {
  if (!$('#coach').hidden) COACH.renderScreen();
  if (!$('#home').hidden) { renderToday(); renderCoachCard(); }
  renderSide();
}

const lineRef = (o, k) => ({ href: `#/opening/${o.id}/${k + 1}`, name: `${o.name}: ${o.lines[k].name}` });
function nextOpeningLine() {
  const st = OP.state();
  // линия, из которой ученик вышел в партии, — если ещё не изучена
  for (const g of Object.values(trainer.games).sort((a, b) => (b.at || 0) - (a.at || 0))) {
    if (!g.op?.dev || st.lines[g.op.id]) continue;
    const x = O.findLine(g.op.id);
    if (x) return lineRef(x.o, x.k);
  }
  // следующая линия начатого дебюта, иначе первый дебют за белых
  for (const o of O.OPENINGS) {
    if (!o.lines.some((_, k) => st.lines[O.lineId(o, k)])) continue;
    const k = o.lines.findIndex((_, i) => !st.lines[O.lineId(o, i)]);
    if (k >= 0) return lineRef(o, k);
  }
  const o = O.OPENINGS.find((x) => !x.lines.some((_, k) => st.lines[O.lineId(x, k)]));
  return o ? lineRef(o, 0) : null;
}

function planCtx(prof) {
  const own = archive.filter((e) => !e.imported);
  return {
    prof, goal: act.goal, mistDue: K.dueMistakes(trainer).length, rvDue: dueIds().length, opDue: OP.dueCount(), opNext: nextOpeningLine(),
    nextLesson: nextLesson(), lessons: progress, themes: act.themes, gamesTotal: own.length,
    lastGameDays: own[0] ? Math.round((K.dayStart(Date.now()) - K.dayStart(own[0].date)) / 864e5) : null, names: coachNames,
  };
}

// Пункт плана → заголовок, ссылка, прогресс и «выполнено» (по сегодняшним занятиям)
function planView(x) {
  const d = P.dayOf(act, P.dayKey());
  const day = trainer.day?.key === P.dayKey() ? trainer.day : { m: 0, th: {} };
  const tgt = x.target || 3;
  switch (x.kind) {
    case 'mist': { const n = K.dueMistakes(trainer).length; return { done: !n, t: n ? `Мои ошибки из партий: ${n}` : 'Ошибки из партий повторены', h: n ? '#/coach/mistakes' : '#/coach', v: n ? `${n}` : '' }; }
    case 'rv': { const n = dueIds().length; return { done: !n, t: n ? `Повторить ошибки: ${n}` : 'Ошибки повторены', h: n ? '#/puzzle/review' : '#/puzzles', v: n ? `${n}` : '' }; }
    case 'focus': { const n = day.th[x.ref] || 0; return { done: n >= tgt, t: `Фокус: ${coachNames.set(x.ref)}`, h: `#/puzzle/${x.ref}`, v: `${Math.min(n, tgt)}/${tgt}` }; }
    case 'random': return { done: d.p >= tgt, t: `Решить ${tgt} ${plural(tgt, 'задачу', 'задачи', 'задач')}`, h: '#/puzzle/random', v: `${Math.min(d.p, tgt)}/${tgt}` };
    case 'lesson': return { done: !!progress[x.ref], t: `Урок «${coachNames.lesson(x.ref)}»`, h: `#/lesson/${x.ref}`, v: progress[x.ref] ? '' : `+${P.POINTS.lesson}` };
    case 'op': { const n = OP.dueCount(); return { done: !n, t: n ? `Повторить дебюты: ${n}` : 'Дебюты повторены', h: n ? '#/opening/review' : '#/openings', v: n ? `${n}` : '' }; }
    case 'opnew': return { done: (d.o || 0) > 0, t: `Новая линия: ${x.name || 'дебют'}`, h: x.ref, v: `+${P.POINTS.opening}` };
    case 'drill': return { done: (d.d || 0) > 0, t: 'Зрение доски: «Найди клетку»', h: '#/drill/squares', v: '' };
    case 'game': return { done: d.g > 0, t: d.g ? 'Партия сыграна' : 'Сыграть партию', h: '#/play', v: d.g ? '' : `+${P.POINTS.game}` };
    default: return { done: AR.dailyDone(), t: AR.dailyDone() ? 'Задача дня решена' : 'Задача дня', h: AR.dailyDone() ? '#/arcade' : '#/puzzle/daily', v: '' };
  }
}
function coachPlan() {
  const prof = K.profile(trainer, profCtx());
  // тренер узнал новые партии, а к плану ещё не приступали — собираем план заново, уже с их учётом
  const sig = Object.keys(trainer.games).length;
  if (trainer.plan && trainer.plan.sig !== sig && !trainer.plan.items.some((x) => planView(x).done)) trainer.plan = null;
  const items = K.todayPlan(trainer, planCtx(prof)).map((x) => ({ ...x, ...planView(x) }));
  trainer.plan.sig = sig;
  saveTrainer();
  // цель дня — весь план: отмечаем в записи дня, сколько пунктов выполнено
  const was = P.goalMet(act, P.dayKey());
  const d = P.dayOf(act, P.dayKey()), done = items.filter((x) => x.done).length;
  if (d.pd !== done || d.pn !== items.length || (!was && done >= items.length && d.pts > 0)) {
    P.setPlan(act, done, items.length);
    saveAct();
    if (!was && P.goalMet(act, P.dayKey())) goalReached();
  }
  return { prof, items };
}

function coachData() {
  const { prof, items } = coachPlan();
  const actv = K.active(trainer);
  const wk = K.weekKey();
  const head = K.headline(trainer, prof);
  return {
    head, hero: K.heroMessage(head, items, coachNames), prof, plan: items, ms: K.mistakeStats(trainer),
    recent: actv.sort((a, b) => b[1].at - a[1].at || a[1].k - b[1].k),
    nextDue: actv.length ? Math.min(...actv.map(([, r]) => r.due)) : null,
    gamesTotal: archive.filter((e) => !e.imported).length,
    study: { busy: STUDY.busy, done: STUDY.done, total: STUDY.total, pending: STUDY.busy ? 0 : studyTodo().length },
    weeks: { cur: K.weekReport(act, trainer, wk, { prof }, coachNames), prev: K.weekReport(act, trainer, K.addDays(wk, -7), { prof }, coachNames) },
  };
}
// Отчёт за прошлую неделю готов: в понедельник (и до первого просмотра) тренер открывается на нём
const weekReady = () => trainer.seenWeek !== K.weekKey() && Object.keys(act.days).some((k) => k >= K.addDays(K.weekKey(), -7) && k < K.weekKey() && act.days[k].pts);

function renderCoachCard() {
  const prof = K.profile(trainer, profCtx());
  const h = K.headline(trainer, prof);
  const n = K.dueMistakes(trainer).length;
  const sub = STUDY.busy ? `Разбираю твои партии: ${STUDY.done} из ${STUDY.total}…`
    : n && h.skill ? `Фокус: ${K.skillById(h.skill).name.toLowerCase()} · план с объяснениями и профиль навыков`
      : n ? `${n} ${plural(n, 'позиция', 'позиции', 'позиций')} из твоих партий ${plural(n, 'ждёт', 'ждут', 'ждут')} повторения`
      : weekReady() ? 'Готов отчёт за прошлую неделю'
        : h.skill ? 'План с объяснениями, профиль навыков, отчёт за неделю' : 'Слабые места, план на день и отчёт за неделю';
  $('#coach-card').innerHTML = `<span class="coach-ava" aria-hidden="true">${icon('spark')}</span>
    <span class="coach-card-t"><small>Тренер</small><b>${h.title}</b><em>${sub}</em></span>
    ${n ? `<span class="coach-badge tnum">${n}</span>` : ''}<span class="chev">${icon('chev')}</span>`;
}

const COACH = createCoach({
  Board, icon, plural, S, chime, haptic, E, drawArrows, mateMap, linePlayer, stopLine,
  track: (k) => track(k),
  trainer: () => trainer, save: saveTrainer, data: coachData,
  gameExists: (id) => archive.some((e) => e.id === id),
  onChange: () => renderSide(),
});

const dailyToday = () => { const a = load('chess-tutor-arcade', {}); return a.daily?.key === P.dayKey() ? a.daily.id : null; };

// ---------------- Прогресс и мотивация ----------------
// Очки за занятия → цель дня → серия дней. План на сегодня на главной, подробности — на экране «Прогресс».
const nDays = (n) => `${n} ${plural(n, 'день', 'дня', 'дней')}`;
const nPts = (n) => `${n} ${plural(n, 'очко', 'очка', 'очков')}`;
const pct = (x) => `${Math.round(x * 100)}%`;

const STREAK_MARKS = [3, 7, 14, 30, 50, 100, 200, 365];
function track(kind, extra) {
  P.record(act, kind, extra);
  saveAct();
  // пункты плана смотрят на итог занятия (урок пройден, ошибка повторена) — он записывается чуть позже
  setTimeout(() => { coachPlan(); checkAch(); }, 0);
}
// Все пункты плана выполнены впервые за день
function goalReached() {
  const n = P.streak(act).n;
  setTimeout(() => {
    S.play('goal'); haptic('win'); FX.confetti(1);
    if (STREAK_MARKS.includes(n)) setTimeout(() => FX.shower(1.2), 500);
  }, 700);
  setTimeout(() => toast(n > 1 ? `Цель дня выполнена · ${nDays(n)} подряд` : 'Цель дня выполнена',
    { action: 'Прогресс', onAction: go('#/progress') }), 900);
}
const nItems = (n) => `${n} ${plural(n, 'пункт', 'пункта', 'пунктов')}`;

// Итог попытки задачи: тема (для рекомендаций), серия чистых решений, очки.
function pzAttempt(solved) {
  const clean = solved && Z.clean;
  const th = PZ_INDEX.has(Z.p.id) ? themeOf(Z.p.id) : null;
  if (th && !th.study) { P.recordTheme(act, th.id, clean); K.recordTheme(trainer, th.id, clean); saveTrainer(); }
  act.run = clean ? act.run + 1 : 0;
  act.bestRun = Math.max(act.bestRun, act.run);
  if (solved) track('puzzle');
  else saveAct();
}

function achCtx() {
  const studies = PUZZLE_SETS.find((s) => s.study);
  return {
    lessons: ALL_LESSONS.filter((l) => progress[l.id]).length, lessonsTotal: ALL_LESSONS.length,
    sections: SECTIONS.filter((s) => s.lessons.every((l) => progress[l.id])).length,
    solved: Object.keys(solvedPz).length, studies: studies ? setDone(studies) : 0,
    rating: rating.r, rated: rating.n > 0 && !R.isProvisional(rating),
    streak: Math.max(P.bestStreak(act), P.streak(act).n), bestRun: act.bestRun,
    wins: Object.values(stats).reduce((n, x) => n + x.w, 0), strongWins: (stats[3]?.w || 0) + (stats[4]?.w || 0), learned: act.learned,
    ...AR.stats(),
    ...OP.summary(),
  };
}
function checkAch(silent = false) {
  const got = P.checkAchievements(act, achCtx());
  if (!got.length) return;
  saveAct();
  if (silent) return;
  got.slice(0, 3).forEach((x, i) => setTimeout(() => medal(x), 1500 + i * 3400));
  if (got.length > 3) setTimeout(() => toast(`И ещё ${got.length - 3} ${plural(got.length - 3, 'достижение', 'достижения', 'достижений')}`, { action: 'Смотреть', onAction: go('#/progress') }), 1500 + 3 * 3400);
}

// Медаль сверху экрана: монета переворачивается, по карточке пробегает блик, вокруг — искры.
function medal(x) {
  document.querySelector('.medal-pop')?.remove();
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'medal-pop';
  el.setAttribute('role', 'status');
  el.innerHTML = `<span class="medal-ico">${icon(x.icon || 'medal')}</span>
    <span class="medal-txt"><small>Новое достижение</small><b>${x.title}</b><span>${x.text}</span></span>`;
  document.body.append(el);
  S.play('achieve');
  haptic('success');
  setTimeout(() => FX.burst(el.querySelector('.medal-ico'), 1.1), 260);
  const hide = () => { el.classList.add('closing'); setTimeout(() => el.remove(), 260); };
  const t = setTimeout(hide, 3100);
  el.onclick = () => { clearTimeout(t); hide(); location.hash = '#/progress'; };
}

// Кольцо цели дня
function goalRing(cur, goal, size = 44) {
  const f = Math.min(1, cur / goal);
  return `<svg class="goal-ring ${f >= 1 ? 'is-met' : ''}" viewBox="0 0 36 36" width="${size}" height="${size}" aria-hidden="true">
    <circle cx="18" cy="18" r="15.5"/><circle cx="18" cy="18" r="15.5" class="on" style="stroke-dasharray:${(f * 97.4).toFixed(1)} 97.4"/>
    ${f >= 1 ? '<path class="tick" d="m12.5 18.5 4 4 7-8"/>' : `<text x="18" y="18" class="tnum">${cur}</text>`}</svg>`;
}
const puzzleTarget = () => (act.goal >= 20 ? 10 : act.goal >= 10 ? 5 : 3);

// План на сегодня собирает тренер (js/coach.js): свои ошибки, фокус на слабом месте, урок, партия
function planItems() { return coachPlan().items; }

function renderToday() {
  const plan = planItems();
  const d = P.dayOf(act, P.dayKey());
  const s = P.streak(act);
  const met = P.goalMet(act, P.dayKey());
  const done = plan.filter((x) => x.done).length, left = plan.length - done;
  const sub = met ? `Выполнена${d.pts ? ` · ${nPts(d.pts)}` : ''}`
    : s.atRisk ? `Ещё ${nItems(left)} плана — и серия продолжится`
      : `${done} из ${plan.length} · ещё ${nItems(left)}`;
  // Выполненная цель сворачивается до строки заголовка; выбор «развернуть» помним до конца дня
  const open = !met || todayOpen();
  const el = $('#today');
  el.classList.toggle('is-folded', !open);
  el.innerHTML = `
    <div class="today-top">
    <a class="today-head" href="#/progress">
      ${goalRing(met ? plan.length : done, plan.length)}
      <span class="today-txt"><b>Цель дня</b><small>${sub}</small></span>
      <span class="streak-pill ${s.n ? (s.today ? 'on' : 'risk') : ''}" title="Серия дней с выполненной целью">${icon('flame')}<b class="tnum">${s.n}</b></span>
    </a>${met ? `
    <button type="button" class="today-tog" id="today-tog" aria-expanded="${open}" aria-controls="today-plan" aria-label="${open ? 'Свернуть план дня' : 'Показать план дня'}">${icon('chev')}</button>` : ''}
    </div>
    <div class="plan" id="today-plan"${open ? '' : ' hidden'}>${plan.map((x) => `
      <a class="plan-item ${x.done ? 'is-done' : ''}" href="${x.h}">
        <span class="tick">${icon('check')}</span><span class="plan-t">${x.t}</span><em class="tnum">${x.v}</em>
      </a>`).join('')}
    </div>`;
}

const TODAY_UI = 'chess-tutor-today-ui';
function todayOpen() {
  try { const v = JSON.parse(localStorage.getItem(TODAY_UI)); return !!v && v.day === P.dayKey() && v.open === true; } catch { return false; }
}
document.addEventListener('click', (e) => {
  if (!e.target.closest('#today-tog')) return;
  localStorage.setItem(TODAY_UI, JSON.stringify({ day: P.dayKey(), open: !todayOpen() }));
  renderToday();
  $('#today-tog')?.focus();
});

// ---------- Экран «Прогресс» ----------
const card = (cls, title, body, extra = '') => `<section class="pcard ${cls}">${title ? `<header class="pcard-h"><h3>${title}</h3>${extra}</header>` : ''}${body}</section>`;
const bar = (f, cls = '') => `<span class="pbar ${cls}"><i style="width:${(Math.max(0, Math.min(1, f)) * 100).toFixed(1)}%"></i></span>`;
const fmtDay = (key) => new Date(`${key}T12:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });

function heatmap() {
  const WEEKS = wide.matches ? 26 : 17;
  const todayKey = P.dayKey();
  const dow = (new Date().getDay() + 6) % 7; // понедельник = 0
  const start = P.addDays(todayKey, -(WEEKS - 1) * 7 - dow);
  let cells = '';
  for (let i = 0; i < WEEKS * 7; i++) {
    const key = P.addDays(start, i);
    if (key > todayKey) { cells += '<i class="fut"></i>'; continue; }
    const d = P.dayOf(act, key), g = P.goalOf(act, key);
    const lv = !d.pts ? 0 : d.pts < g ? 1 : d.pts < 2 * g ? 2 : 3;
    cells += `<i class="l${lv}${key === todayKey ? ' now' : ''}" title="${fmtDay(key)}: ${d.pts ? nPts(d.pts) : 'без занятий'}${P.goalMet(act, key) ? ', цель выполнена' : ''}"></i>`;
  }
  return `<div class="heat" style="--weeks:${WEEKS}" role="img" aria-label="Занятия по дням за ${WEEKS} недель">${cells}</div>
    <div class="heat-key"><span>${WEEKS} ${plural(WEEKS, 'неделя', 'недели', 'недель')}</span><span class="heat-scale">Меньше <i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i> Больше</span></div>`;
}

function streakCard() {
  const s = P.streak(act), best = Math.max(P.bestStreak(act), s.n);
  const d = P.dayOf(act, P.dayKey());
  const done = d.pd || 0, total = d.pn || P.GOALS.find((g) => g.pts === act.goal)?.items || 4;
  const left = Math.max(0, total - done);
  const sub = s.today ? 'Цель на сегодня выполнена' : s.atRisk ? `Сегодня ещё ${nItems(left)} плана — и серия продолжится` : 'Выполни весь план дня, чтобы начать серию';
  return card('streak-card', '', `
    <div class="streak-top">
      <span class="streak-ico ${s.n ? (s.today ? 'on' : 'risk') : ''}">${icon('flame')}</span>
      <span class="streak-txt"><b><span class="tnum">${s.n}</span> ${plural(s.n, 'день', 'дня', 'дней')} подряд</b><small>${sub}${best > s.n ? ` · рекорд ${nDays(best)}` : ''}</small></span>
      ${goalRing(s.today ? total : done, total, 48)}
    </div>
    ${heatmap()}
    <div class="goal-pick" role="radiogroup" aria-label="Цель дня">${P.GOALS.map((g) => `
      <button role="radio" aria-checked="${act.goal === g.pts}" data-goal="${g.pts}"><b class="tnum">${g.items}</b><span>${g.name}</span><small>${nItems(g.items).replace(/^\d+ /, '')} · ${g.text}</small></button>`).join('')}
    </div>
    <p class="pnote">Цель дня — выполнить все пункты плана на главной. Серия растёт каждый день, когда план выполнен целиком.</p>`);
}

function recommendations() {
  const out = [];
  const mdue = K.dueMistakes(trainer).length;
  if (mdue) out.push({ ic: 'repeat', t: 'Мои ошибки из партий', s: `${mdue} ${plural(mdue, 'позиция ждёт', 'позиции ждут', 'позиций ждут')} — найди ход, который был нужен`, h: '#/coach/mistakes' });
  const due = dueIds().length;
  if (due) out.push({ ic: 'repeat', t: 'Работа над ошибками', s: `${due} ${plural(due, 'задача ждёт', 'задачи ждут', 'задач ждут')} повторения — так ошибки не повторятся в партии`, h: '#/puzzle/review' });
  for (const w of P.weakThemes(act).filter((x) => x.acc < 0.75).slice(0, 2)) {
    const set = PUZZLE_SETS.find((x) => x.id === w.id);
    if (set) out.push({ ic: null, glyph: set.icon, t: `Тема «${set.title}»`, s: `Без ошибок ${pct(w.acc)} из ${w.n} ${plural(w.n, 'попытки', 'попыток', 'попыток')} — потренируйся на задачах этой темы`, h: `#/puzzle/${set.id}` });
  }
  const odue = OP.dueCount();
  if (odue) out.push({ ic: 'repeat', t: 'Повторение дебютов', s: `${odue} ${plural(odue, 'линия ждёт', 'линии ждут', 'линий ждут')} — повтори, пока не забылись`, h: '#/opening/review' });
  else if (!OP.summary().linesLearned && ALL_LESSONS.filter((l) => progress[l.id]).length >= 6) {
    out.push({ ic: null, glyph: '♗', t: 'Первый дебют', s: 'Итальянская партия: понятные ходы и зачем они нужны', h: '#/opening/italian/1' });
  }
  const nextL = nextLesson();
  if (nextL) out.push({ ic: 'book', t: `Урок «${nextL.title}»`, s: `${SECTIONS.find((x) => x.lessons.includes(nextL)).title} · следующий по порядку`, h: `#/lesson/${nextL.id}` });
  if (!rating.n) out.push({ ic: 'bolt', t: 'Узнай свой рейтинг', s: 'Реши несколько задач — сложность подстроится под тебя', h: '#/puzzle/random' });
  else if (!nextL) {
    const lv = Math.min(4, Math.max(1, ...[0, 1, 2, 3].filter((k) => stats[k]?.w).map((k) => k + 1)));
    out.push({ ic: null, glyph: '♞', t: `Партия с соперником «${LEVELS[lv].name}»`, s: 'Проверь знания в игре', h: '#/play/new' });
  }
  return out.slice(0, 3);
}

function ratingChart() {
  const h = act.hist;
  if (h.length < 2) return `<p class="pempty">График появится, когда решишь пару задач в режиме <a href="#/puzzle/random">«Решать задачи»</a>.</p>`;
  const W = 320, H = 120, PL = 2, PR = 36, PT = 10, PB = 10;
  const rs = h.map((x) => x[1]);
  let lo = Math.min(...rs), hi = Math.max(...rs);
  const pad = Math.max(20, (hi - lo) * 0.12); lo = Math.floor((lo - pad) / 50) * 50; hi = Math.ceil((hi + pad) / 50) * 50;
  const X = (i) => PL + (i / (h.length - 1)) * (W - PL - PR);
  const Y = (r) => PT + (1 - (r - lo) / (hi - lo)) * (H - PT - PB);
  const pts = h.map((x, i) => `${X(i).toFixed(1)},${Y(x[1]).toFixed(1)}`).join(' ');
  const mid = Math.round((lo + hi) / 2 / 50) * 50;
  const grid = [hi, mid, lo].map((v) => `<line x1="${PL}" x2="${W - PR}" y1="${Y(v)}" y2="${Y(v)}"/>`).join('');
  // Подписи оси — HTML поверх SVG: при растяжении графика по ширине текст не искажается
  const labels = [hi, mid, lo].map((v) => `<span class="chart-y tnum" style="top:${(Y(v) / H) * 100}%">${v}</span>`).join('');
  return `<div class="chart" data-lo="${lo}" data-hi="${hi}">
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="chart-svg" role="img" aria-label="Рейтинг: от ${rs[0]} до ${rs.at(-1)}">
      <g class="grid">${grid}</g>
      <polygon class="area" points="${PL},${H - PB} ${pts} ${X(h.length - 1)},${H - PB}"/>
      <polyline class="line" points="${pts}"/>
      <line class="cross" x1="0" x2="0" y1="${PT}" y2="${H - PB}" style="display:none"/>
    </svg>${labels}
    <span class="chart-dot" style="left:${(X(h.length - 1) / W) * 100}%;top:${(Y(rs.at(-1)) / H) * 100}%"></span>
    <span class="chart-tip" hidden></span>
  </div>`;
}
// Подсказка над графиком: ближайшая точка к указателю
function bindChart(root) {
  const el = root.querySelector('.chart');
  if (!el) return;
  const svg = el.querySelector('svg'), cross = el.querySelector('.cross'), dot = el.querySelector('.chart-dot'), tip = el.querySelector('.chart-tip');
  const h = act.hist, W = 320, H = 120, PR = 36, PT = 10, PB = 10;
  const rs = h.map((x) => x[1]);
  const lo = +el.dataset.lo, hi = +el.dataset.hi;
  const X = (i) => 2 + (i / (h.length - 1)) * (W - 2 - PR);
  const Y = (r) => PT + (1 - (r - lo) / (hi - lo)) * (H - PT - PB);
  const show = (i) => {
    const x = X(i), y = Y(rs[i]);
    cross.style.display = ''; cross.setAttribute('x1', x); cross.setAttribute('x2', x);
    dot.style.left = `${(x / W) * 100}%`; dot.style.top = `${(y / H) * 100}%`;
    tip.hidden = false;
    tip.innerHTML = `<b class="tnum">${rs[i]}</b> ${new Date(h[i][0] * 1000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}`;
    tip.style.left = `${Math.min(88, Math.max(12, (x / W) * 100))}%`;
  };
  const reset = () => { cross.style.display = 'none'; tip.hidden = true; dot.style.left = `${(X(h.length - 1) / W) * 100}%`; dot.style.top = `${(Y(rs.at(-1)) / H) * 100}%`; };
  el.onpointermove = (e) => {
    const r = svg.getBoundingClientRect();
    const fx = ((e.clientX - r.left) / r.width) * W;
    show(Math.max(0, Math.min(h.length - 1, Math.round(((fx - 2) / (W - 2 - PR)) * (h.length - 1)))));
  };
  el.onpointerleave = reset;
}

function ratingCard() {
  const h = act.hist;
  const weekAgo = Date.now() / 1000 - 7 * 86400;
  const base = h.find((x) => x[0] >= weekAgo);
  const idx = base ? h.indexOf(base) : -1;
  const from = idx > 0 ? h[idx - 1][1] : h[0]?.[1];
  const delta = h.length && base ? rating.r - from : null;
  const best = h.length ? Math.max(...h.map((x) => x[1])) : null;
  const head = rating.n
    ? `<div class="big-num"><b class="tnum">${rating.r}</b><span>${delta ? `<em class="${delta > 0 ? 'up' : 'down'}">${signed(delta)}</em> за неделю` : ''}${best && best > rating.r ? `${delta ? ' · ' : ''}лучший ${best}` : ''}${R.isProvisional(rating) ? `${delta || (best && best > rating.r) ? ' · ' : ''}${settleText()}` : ''}</span></div>`
    : '';
  return card('rating-card', 'Рейтинг задач', head + ratingChart());
}

function themesCard() {
  const rows = PUZZLE_SETS.filter((s) => !s.study && act.themes[s.id]).map((s) => ({ s, t: act.themes[s.id] }));
  if (!rows.length) return card('themes-card', 'Темы задач', '<p class="pempty">Здесь будет видно, какие темы получаются лучше, а какие стоит подтянуть.</p>');
  rows.sort((a, b) => a.t.c / a.t.n - b.t.c / b.t.n);
  return card('themes-card', 'Темы задач', `<div class="prows">${rows.map(({ s, t }) => `
    <a class="prow" href="#/puzzle/${s.id}"><span class="prow-t">${s.title}</span>${bar(t.c / t.n)}<em class="tnum">${pct(t.c / t.n)}<small> · ${t.n}</small></em></a>`).join('')}
    </div><p class="pnote">Доля задач, решённых без ошибок и подсказок · число попыток</p>`);
}

function lessonsCard() {
  return card('lessons-card', 'Уроки', `<div class="prows">${SECTIONS.map((s) => {
    const d = s.lessons.filter((l) => progress[l.id]).length;
    return `<a class="prow" href="#/lessons"><span class="prow-t">${s.title}</span>${bar(d / s.lessons.length)}<em class="tnum">${d}/${s.lessons.length}</em></a>`;
  }).join('')}</div>`);
}

function openingsCard() {
  if (!OP.summary().linesLearned) return card('openings-card', 'Дебюты', '<p class="pempty">Изучи первую линию — здесь будет видно, какие дебюты ты уже знаешь. <a href="#/openings">К дебютам</a></p>');
  return card('openings-card', 'Дебюты', `<div class="prows">${O.OPENINGS.map((o) => {
    const x = OP.stats(o);
    const seg = (v, c) => (v ? `<i class="${c}" style="flex:${v}"></i>` : '');
    return `<a class="prow" href="#/openings"><span class="prow-t">${o.name}</span><span class="pbar stack">${seg(x.known, 'w') + seg(x.learned - x.known, 'd') + seg(x.total - x.learned, 'e')}</span><em class="tnum">${x.learned}/${x.total}</em></a>`;
  }).join('')}</div>
    <p class="pnote legend"><span><i class="w"></i>Выучено</span><span><i class="d"></i>В повторении</span></p>`);
}

function gamesCard() {
  const any = LEVELS.some((_, k) => stats[k]);
  if (!any) return card('games-card', 'Партии', '<p class="pempty">Сыграй с компьютером — здесь появятся результаты по каждому сопернику. <a href="#/play/new">Новая партия</a></p>');
  return card('games-card', 'Партии', `<div class="prows">${LEVELS.map((lv, k) => {
    const x = stats[k] || { w: 0, d: 0, l: 0 }, n = x.w + x.d + x.l;
    const seg = (v, c) => (v ? `<i class="${c}" style="flex:${v}"></i>` : '');
    return `<div class="prow"><span class="prow-t">${lv.name}</span><span class="pbar stack">${n ? seg(x.w, 'w') + seg(x.d, 'd') + seg(x.l, 'l') : ''}</span><em class="tnum">${n ? `${x.w} · ${x.d} · ${x.l}` : '—'}</em></div>`;
  }).join('')}</div>
    <p class="pnote legend"><span><i class="w"></i>Победы</span><span><i class="d"></i>Ничьи</span><span><i class="l"></i>Поражения</span></p>`);
}

function achCard() {
  const ctx = achCtx();
  const got = P.ACHIEVEMENTS.filter((x) => act.ach[x.id]).length;
  return card('ach-card', 'Достижения', `<div class="ach-grid">${P.ACHIEVEMENTS.map((x) => {
    const at = act.ach[x.id];
    const [v, need] = x.of(ctx);
    const sub = at ? new Date(at * 1000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) : x.text;
    return `<div class="ach ${at ? 'is-got' : ''}" title="${x.text}">
      <span class="ach-ico">${icon(at ? x.icon : 'lock')}</span>
      <span class="ach-txt"><b>${x.title}</b><small>${sub}</small>${!at && need > 1 && v > 0 ? `${bar(v / need, 'thin')}<small class="tnum">${Math.min(v, need)} из ${need}</small>` : ''}</span>
    </div>`;
  }).join('')}</div>`, `<span class="pcount tnum">${got}/${P.ACHIEVEMENTS.length}</span>`);
}

function backupCard() {
  return card('backup-card', 'Резервная копия', `
    <p class="pnote">Прогресс хранится только на этом устройстве. Сохрани его в файл, чтобы не потерять или перенести на другой телефон или компьютер.</p>
    <div class="sheet-row">
      <button class="btn ghost" id="btn-export">${icon('download')}Сохранить в файл</button>
      <button class="btn ghost" id="btn-import">${icon('upload')}Загрузить из файла</button>
    </div>`);
}

function renderProgress() {
  const rec = recommendations();
  $('#progress-body').innerHTML = streakCard()
    + (rec.length ? card('rec-card', 'Что дальше', `<div class="lesson-list">${rec.map((x) => `
      <a class="lesson-item" href="${x.h}"><span class="lesson-icon">${x.ic ? icon(x.ic) : glyphIcon(x.glyph)}</span>
        <span><div class="t">${x.t}</div><div class="s">${x.s}</div></span><span class="chev">${icon('chev')}</span></a>`).join('')}</div>`) : '')
    + ratingCard() + themesCard() + lessonsCard() + openingsCard() + gamesCard() + achCard() + backupCard();
  const body = $('#progress-body');
  body.querySelectorAll('[data-goal]').forEach((b) => {
    b.onclick = () => { P.setGoal(act, +b.dataset.goal); saveAct(); checkAch(); renderProgress(); renderSide(); };
  });
  bindChart(body);
  $('#btn-export').onclick = exportProgress;
  $('#btn-import').onclick = () => $('#import-file').click();
}

// ---------- Резервная копия: файл JSON со всеми данными приложения ----------
async function exportProgress() {
  const name = `chess-progress-${P.dayKey()}.json`;
  const blob = new Blob([JSON.stringify(P.makeBackup(localStorage))], { type: 'application/json' });
  // На iPhone «Поделиться» — самый надёжный путь сохранить файл (в «Файлы», AirDrop, почту).
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare) {
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast('Файл с прогрессом сохранён', { ms: 2500 });
}
const UNDO_KEY = 'chess-tutor-import-undo';
$('#import-file').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  let b;
  try { b = P.parseBackup(await f.text()); } catch (err) { toast(err.message); return; }
  // Текущие данные — в sessionStorage, чтобы после перезагрузки можно было нажать «Вернуть».
  sessionStorage.setItem(UNDO_KEY, JSON.stringify({ data: P.makeBackup(localStorage).data, at: b.at }));
  P.applyBackup(localStorage, b.data);
  location.reload();
};
function importedToast() {
  const u = JSON.parse(sessionStorage.getItem(UNDO_KEY) || 'null');
  if (!u) return;
  sessionStorage.removeItem(UNDO_KEY);
  const when = u.at ? ` от ${new Date(u.at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}` : '';
  toast(`Прогресс загружен из файла${when}`, { action: 'Вернуть', ms: 10000, onAction: () => { P.applyBackup(localStorage, u.data); location.reload(); } });
}

// ---------------- Командная палитра ----------------
const go = (h) => () => { location.hash = h; };
const palette = createPalette({
  items() {
    const out = [];
    const A = (title, ic, h, hint = '', keywords = '') => out.push({ group: 'Действия', title, icon: icon(ic), run: go(h), hint, keywords });
    if (!G.states.length) loadGame();
    if (G.states.length > 1 && gameActive()) A('Продолжить партию', 'play', '#/play', `ход ${Math.floor(G.moves.length / 2) + 1}`, 'игра компьютер');
    A('Новая партия', 'plus', '#/play/new', '', 'игра компьютер сыграть');
    A('Мои партии', 'history', '#/games', archive.length ? `${archive.length}` : '', 'архив разбор анализ pgn');
    out.push({ group: 'Действия', title: 'Загрузить партию (PGN)', icon: icon('upload'), keywords: 'импорт разбор анализ lichess chess.com', run: () => { location.hash = '#/games'; setTimeout(openImport, 0); } });
    if (archive[0]) A('Разобрать последнюю партию', 'chart', `#/review/${archive[0].id}`, '', 'анализ ошибки');
    A('Случайная задача', 'bolt', '#/puzzle/random', rating.n ? `рейтинг ${rating.r}` : '', 'решать');
    const due = dueIds().length;
    if (due) A('Работа над ошибками', 'repeat', '#/puzzle/review', `${due}`, 'повторение');
    out.push({ group: 'Действия', title: 'Оформление: доска, фигуры, эффекты', icon: icon('palette'), keywords: 'тема цвет доска фигуры вибрация анимация конфетти настройки', run: showLook });
    out.push({ group: 'Действия', title: S.soundOn() ? 'Выключить звуки' : 'Включить звуки', icon: icon(S.soundOn() ? 'mute' : 'sound'), keywords: 'звук громкость', run: toggleSound });
    out.push({ group: 'Действия', title: 'Горячие клавиши', icon: icon('keyboard'), hint: '?', keywords: 'клавиатура', run: showKeys });
    A('Главная', 'home', '#/');
    const mdue = K.dueMistakes(trainer).length;
    A('Тренер', 'spark', '#/coach', mdue ? `${mdue}` : '', 'план слабые места профиль навыки отчёт неделя совет');
    if (mdue) A('Мои ошибки из партий', 'repeat', '#/coach/mistakes', `${mdue}`, 'повторение ошибки партии');
    A('Подобрать уровень заново', 'target', '#/welcome', '', 'знакомство начало новичок уровень');
    A('Прогресс', 'chart', '#/progress', P.streak(act).n ? `серия ${P.streak(act).n}` : '', 'статистика достижения серия цель рейтинг');
    out.push({ group: 'Действия', title: 'Сохранить прогресс в файл', icon: icon('download'), keywords: 'резервная копия экспорт бэкап', run: exportProgress });
    out.push({ group: 'Действия', title: 'Загрузить прогресс из файла', icon: icon('upload'), keywords: 'резервная копия импорт восстановить', run: () => $('#import-file').click() });
    A('Тренировки', 'bolt', '#/arcade', '', 'спринт время скорость задача дня зрение доски');
    A('Задача дня', 'target', '#/puzzle/daily', AR.dailyDone() ? 'решена' : '', 'ежедневная');
    A('Спринт · 3 минуты', 'bolt', '#/drill/sprint3', '', 'на время скорость шторм');
    A('Спринт · 5 минут', 'bolt', '#/drill/sprint5', '', 'на время скорость шторм');
    A('Найди клетку', 'eye', '#/drill/squares', '', 'координаты зрение доски');
    A('Ход конём', 'eye', '#/drill/knight', '', 'конь маршрут зрение доски');
    A('Шахи и взятия', 'eye', '#/drill/checks', '', 'найди все шахи взятия зрение');
    const odue = OP.dueCount();
    if (odue) A('Повторение дебютов', 'repeat', '#/opening/review', `${odue}`, 'дебют линии повторить');
    A('Дебюты', 'book', '#/openings', '', 'дебют начало партии репертуар');
    A('Все уроки', 'book', '#/lessons');
    A('Задачи и этюды', 'puzzle', '#/puzzles');
    for (const s of SECTIONS) for (const l of s.lessons) {
      out.push({ group: 'Уроки', title: l.title, icon: glyphIcon(l.icon), hint: progress[l.id] ? 'пройден' : s.title, keywords: s.title, run: go(`#/lesson/${l.id}`) });
    }
    for (const o of O.OPENINGS) o.lines.forEach((l, k) => {
      out.push({ group: 'Дебюты', title: `${o.name}: ${l.name}`, icon: glyphIcon(o.icon), hint: o.side === 'w' ? 'за белых' : 'за чёрных', keywords: 'дебют', run: go(`#/opening/${o.id}/${k + 1}`) });
    });
    for (const s of PUZZLE_SETS) {
      out.push({ group: 'Задачи', title: s.title, icon: glyphIcon(s.icon), hint: `${setDone(s)}/${s.puzzles.length}`, run: go(`#/puzzle/${s.id}`) });
    }
    return out;
  },
});
$('#side-search').onclick = () => palette.open();
$('#home-search').onclick = () => palette.open();
if (!/Mac|iPhone|iPad/.test(navigator.platform)) document.querySelectorAll('.kbd-mod').forEach((k) => { k.textContent = 'Ctrl K'; });

// ---------------- Первый запуск ----------------
// Короткая расстановка по уровню: ученик выбирает, как играет сейчас, и сразу попадает туда, где ему
// интересно. Пропущенные основы не отмечаются пройденными — их всегда можно открыть в «Уроках».
const PROFILE = 'chess-tutor-profile';
let profile = load(PROFILE, null);
const PLACEMENT = [
  { name: 'Только начинаю', text: 'Пока не знаю, как ходят фигуры', from: 'board', rating: 600, play: 0 },
  { name: 'Знаю, как ходят фигуры', text: 'Путаюсь в шахе, мате и рокировке', from: 'check', rating: 750, play: 1 },
  { name: 'Играю иногда', text: 'Правила знаю, но часто теряю фигуры', from: 'value', rating: 950, play: 2 },
  { name: 'Играю уверенно', text: 'Знаю вилки и связки, хочу практики', from: 'fork', rating: 1250, play: 3, puzzles: true },
];
let placement = null;
// Приветствие — только совсем новому ученику; у кого уже есть прогресс, его не видят.
const needsWelcome = () => !profile && !Object.keys(progress).length && !rating.n && !Object.keys(solvedPz).length && !localStorage.getItem(GKEY);
const lessonById = (id) => ALL_LESSONS.find((l) => l.id === id);
function nextLesson() {
  const undone = (l) => !progress[l.id];
  const from = ALL_LESSONS.indexOf(lessonById(profile?.from));
  return (from > 0 && ALL_LESSONS.slice(from).find(undone)) || ALL_LESSONS.find(undone);
}
function renderWelcome() {
  $('#welcome-pick').innerHTML = PLACEMENT.map((o, k) => `
    <button data-k="${k}" role="radio" aria-checked="${k === placement}" class="level-card ${k === placement ? 'on' : ''}">
      <span class="lv-dots four" aria-hidden="true">${'<i></i>'.repeat(k + 1)}</span>
      <span class="lv-text"><b>${o.name}</b><small>${o.text}</small></span>
      <span class="radio"></span>
    </button>`).join('');
  const o = PLACEMENT[placement];
  const go = $('#welcome-go');
  go.disabled = !o;
  go.textContent = !o ? 'Выбери вариант' : o.puzzles ? 'Решать задачи своего уровня' : `Начать с урока «${lessonById(o.from).title}»`;
  $('#welcome-note').textContent = !o ? ''
    : placement === 0 ? 'Начнём с доски и фигур. Каждый урок — несколько коротких шагов прямо на доске.'
      : o.puzzles ? 'Сложность задач подстроится под тебя за первые несколько решений. Уроки по тактике и эндшпилю тоже ждут.'
        : 'Основы, которые ты уже знаешь, останутся открытыми в разделе «Уроки» — к ним можно вернуться в любой момент.';
}
function pickPlacement(k) { placement = k; haptic(); renderWelcome(); }
$('#welcome-pick').onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) pickPlacement(+b.dataset.k); };
$('#welcome-pick').onkeydown = (e) => {
  // стрелки внутри группы выбора, как у обычных радиокнопок
  const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
  if (!d) return;
  e.preventDefault(); e.stopPropagation();
  pickPlacement(((placement ?? -1) + d + PLACEMENT.length) % PLACEMENT.length);
  $(`#welcome-pick [data-k="${placement}"]`).focus();
};
$('#welcome-go').onclick = () => {
  const o = PLACEMENT[placement];
  if (!o) return;
  profile = { level: placement, from: o.from, at: Date.now() };
  localStorage.setItem(PROFILE, JSON.stringify(profile));
  if (!rating.n) { rating.r = o.rating; saveRating(); } // стартовая оценка; неопределённость остаётся большой
  settings.level = o.play; saveSettings();
  location.hash = o.puzzles ? '#/puzzle/random' : `#/lesson/${o.from}`;
};
$('#welcome-skip').onclick = () => {
  profile = { level: null, at: Date.now() };
  localStorage.setItem(PROFILE, JSON.stringify(profile));
  location.hash = '#/';
  if (location.hash === '#/') route();
};

// ---------------- Установка и надёжное хранение ----------------
// Safari стирает данные сайтов, которые не открывали неделю; у приложения на экране «Домой» такого нет.
// Поэтому после первых успехов мягко подсказываем установку и просим браузер не чистить хранилище.
const IKEY = 'chess-tutor-install-hidden';
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let installPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; if (!$('#home').hidden) renderInstall(); });
window.addEventListener('appinstalled', () => { installPrompt = null; renderInstall(); });
const engaged = () => Object.keys(progress).length >= 1 || rating.n >= 3 || Object.values(stats).length > 0;
function renderInstall() {
  const box = $('#install-card');
  const show = !standalone() && !localStorage.getItem(IKEY) && engaged() && (isIOS || installPrompt);
  if (!show) { box.textContent = ''; return; }
  const ipad = /iPad/.test(navigator.userAgent) || navigator.maxTouchPoints > 1 && navigator.platform === 'MacIntel';
  box.innerHTML = `
    <div class="note-card" role="region" aria-label="Установка">
      <span class="play-icon">${icon(isIOS ? 'share' : 'download')}</span>
      <span>
        <b>${isIOS ? `Добавь учебник на экран «Домой»` : 'Установи учебник как приложение'}</b>
        <p>${isIOS
          ? `Нажми ${icon('share', 'inline')} «Поделиться» ${ipad ? 'вверху' : 'внизу'} Safari, затем «На экран „Домой“». Прогресс сохранится надёжнее, а учебник откроется в один тап, даже без интернета.`
          : 'Откроется в своём окне в один клик и будет работать без интернета.'}</p>
        ${installPrompt ? '<button class="btn primary note-act" id="install-go">Установить</button>' : ''}
      </span>
      <button class="icon-btn" id="install-hide" aria-label="Скрыть подсказку">${icon('x')}</button>
    </div>`;
  $('#install-hide').onclick = () => { localStorage.setItem(IKEY, '1'); renderInstall(); };
  const b = $('#install-go');
  if (b) b.onclick = async () => { const p = installPrompt; installPrompt = null; p.prompt(); await p.userChoice.catch(() => {}); renderInstall(); };
}
let persistAsked = false;
function persistStorage() {
  // Firefox на это спрашивает разрешение — там не беспокоим; Chrome и Safari решают сами, без окна.
  if (persistAsked || !navigator.storage?.persist || /Firefox/.test(navigator.userAgent)) return;
  persistAsked = true;
  navigator.storage.persisted().then((p) => p || navigator.storage.persist()).catch(() => {});
}
if (standalone() || engaged()) persistStorage();

// ---------------- Навигация ----------------
// Глубина экрана: при возврате «наверх» анимация идёт в обратную сторону
const DEPTH = { '': 0, welcome: 0, coach: 1, progress: 1, lessons: 1, puzzles: 1, play: 1, games: 1, arcade: 1, openings: 1, lesson: 2, puzzle: 2, review: 2, drill: 2, opening: 2 };
let lastDepth = 0;
function route() {
  stopLine();
  const h = location.hash || '#/';
  const depth = DEPTH[h.split('/')[1] || ''] ?? 0;
  document.body.classList.toggle('back-nav', depth < lastDepth);
  lastDepth = depth;
  const [, page, id] = h.split('/');
  for (const s of document.querySelectorAll('.screen')) s.hidden = true;
  $('#sheet').hidden = true; $('#sheet').classList.remove('open', 'closing');
  if (!$('#modal').hidden && modalKey) modalKey({ key: 'Escape', target: document.body });
  if (page !== 'play') { clearTimeout(compTimer); G.thinking = false; }
  if (page !== 'lesson') stopLessonTimers();
  if (page !== 'puzzle') clearTimeout(Z.timer);
  if (page !== 'opening') OP.stop();
  if (page !== 'review') RV.run++; // ушли с разбора — анализ останавливается (продолжится при возврате)
  if (page !== 'drill') AR.leave();
  if (!(page === 'coach' && id)) COACH.stop();
  if (page === 'lesson') { $('#lesson').hidden = false; openLesson(id); }
  else if (page === 'lessons') { $('#lessons').hidden = false; renderLessons(); }
  else if (page === 'progress') { $('#progress').hidden = false; renderProgress(); }
  else if (page === 'coach' && id) { $('#cm').hidden = false; COACH.open(id === 'm' ? h.split('/')[3] : id); }
  else if (page === 'coach') {
    $('#coach').hidden = false;
    if (weekReady()) COACH.setWeekTab(1);
    trainer.seenWeek = K.weekKey(); saveTrainer();
    COACH.renderScreen();
  }
  else if (page === 'play' && id === 'new') { $('#setup').hidden = false; if (!G.states.length) loadGame(); renderSetup(); }
  else if (page === 'play') {
    if (!G.states.length) loadGame();
    if (!G.states.length || (isOver(gameStatus()) && !G.moves.length)) { location.replace('#/play/new'); return; }
    $('#play').hidden = false; openPlay();
  }
  else if (page === 'openings') { $('#openings').hidden = false; OP.renderList(); }
  else if (page === 'opening') {
    const parts = h.split('/');
    $('#opening').hidden = false;
    OP.open(id, parts[3] ? +parts[3] - 1 : undefined, parts[4]);
  }
  else if (page === 'puzzles') { $('#puzzles').hidden = false; renderPuzzleList(); }
  else if (page === 'games') { $('#games').hidden = false; renderGames(); }
  else if (page === 'review') { $('#review').hidden = false; openReview(id); }
  else if (page === 'arcade') { $('#arcade').hidden = false; AR.renderList(); }
  else if (page === 'drill') { $('#drill').hidden = false; AR.open(id); }
  else if (page === 'puzzle') { $('#puzzle').hidden = false; openPuzzle(id, h.split('/')[3] ? +h.split('/')[3] - 1 : undefined); }
  else if (page === 'welcome' || needsWelcome()) { $('#welcome').hidden = false; renderWelcome(); }
  else { $('#home').hidden = false; renderHome(); }
  document.body.dataset.nav = !$('#welcome').hidden ? 'welcome' : page === 'lesson' ? 'lessons' : page === 'puzzle' ? (id === 'random' ? 'random' : id === 'daily' ? 'arcade' : 'puzzles') : page === 'review' ? 'games' : page === 'drill' ? 'arcade' : page === 'opening' ? 'openings' : page || 'home';
  renderSide();
  window.scrollTo(0, 0);
  $('#main').scrollTop = 0;
  if (!page || page === 'coach' || page === 'games' || page === 'progress') setTimeout(coachStudy, 1200);
}

// Боковая панель (широкие экраны): короткие счётчики у разделов
function renderSide() {
  if (!wide.matches) return;
  const done = ALL_LESSONS.filter((l) => progress[l.id]).length;
  $('#side-lessons').textContent = `${done}/${ALL_LESSONS.length}`;
  $('#side-rating').textContent = rating.n ? `${rating.r}` : '';
  const sn = P.streak(act);
  $('#side-streak').innerHTML = sn.n ? `${icon('flame')}${sn.n}` : '';
  $('#side-streak').classList.toggle('risk', sn.atRisk);
  const mdue = K.dueMistakes(trainer).length;
  $('#side-coach').textContent = mdue ? `${mdue}` : '';
  $('#side-coach').classList.toggle('badge', !!mdue);
  const due = dueIds().length;
  $('#side-due').textContent = due ? `${due}` : '';
  $('#side-due').classList.toggle('badge', !!due);
  const sb = AR.stats().sprintBest;
  $('#side-arcade').textContent = sb ? `${sb}` : '';
  const odue = OP.dueCount();
  $('#side-openings').textContent = odue ? `${odue}` : '';
  $('#side-openings').classList.toggle('badge', !!odue);
  if (!G.states.length) loadGame();
  $('#side-play').textContent = G.states.length > 1 && gameActive() ? 'идёт' : '';
  $('#side-games').textContent = archive.length ? `${archive.length}` : '';
}
const wide = matchMedia('(min-width: 960px)');
wide.addEventListener('change', renderSide);
window.addEventListener('hashchange', route);
checkAch(true); // уже заработанное до появления достижений отмечаем молча
route();
importedToast();
requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.remove('boot')));

// ---------------- Офлайн ----------------
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
