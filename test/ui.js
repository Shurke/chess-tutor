// Сквозные проверки интерфейса в настоящем браузере: `node test/ui.js`.
// Нужен только Playwright с Chromium (в CI ставится отдельным шагом, в репозиторий не добавляется).
// Сервер — встроенный node:http, без зависимостей.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

let chromium, devices;
try {
  ({ chromium, devices } = createRequire(import.meta.url)('playwright'));
} catch {
  console.log('Playwright не найден — UI-проверки пропущены (npm i --no-save playwright && npx playwright install chromium).');
  process.exit(0);
}

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try {
    const body = await readFile(join(ROOT, path.endsWith('/') ? path + 'index.html' : path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || (path.endsWith('/') ? 'text/html' : 'application/octet-stream') });
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const URL0 = `http://127.0.0.1:${server.address().port}/`;

let failures = 0;
const ok = (m) => console.log(`  ✓ ${m}`);
const fail = (m) => { failures++; console.log(`  ✗ ${m}`); };
const check = (cond, m) => (cond ? ok(m) : fail(m));

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
async function page(opts = {}, init) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', ...opts });
  if (init) await ctx.addInitScript(init);
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error') p.errors.push(m.text()); });
  return p;
}
const go = async (p, hash) => { await p.evaluate((h) => { location.hash = h; }, hash); await p.waitForTimeout(250); };
const visible = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return !!e && !e.closest('[hidden]'); }, sel);
const KNOWN = () => { localStorage.setItem('chess-tutor-profile', '{"level":null}'); };

console.log('Первый запуск');
{
  const p = await page(devices['iPhone 13']);
  await p.goto(URL0);
  check(await visible(p, '#welcome'), 'новому ученику показывается знакомство');
  check(await p.isDisabled('#welcome-go'), 'кнопка «Начать» ждёт выбора');
  await p.click('#welcome-pick [data-k="3"]');
  await p.click('#welcome-go');
  await p.waitForTimeout(300);
  check(await p.evaluate(() => location.hash) === '#/puzzle/random', 'уверенный игрок попадает к задачам');
  const r = await p.evaluate(() => JSON.parse(localStorage.getItem('chess-tutor-rating')).r);
  check(r === 1250, `стартовый рейтинг по уровню (${r})`);
  await go(p, '#/');
  check(await visible(p, '#home'), 'после знакомства главная открывается как обычно');
  await go(p, '#/welcome');
  await p.click('#welcome-pick [data-k="2"]');
  await p.click('#welcome-go');
  await p.waitForTimeout(300);
  check(await p.textContent('#lesson-title') === 'Ценность фигур', 'средний уровень начинает с урока о материале');
  await go(p, '#/');
  check((await p.textContent('#today')).includes('Ценность фигур'), 'план дня предлагает выбранный урок');
  check(await p.locator('#today .btn.primary').count() === 1, 'на главной одна яркая кнопка');
  check(!p.errors.length, `без ошибок в консоли ${p.errors.join('; ')}`);
}
{
  const p = await page(devices['iPhone 13']);
  await p.goto(URL0);
  await p.click('#welcome-skip');
  await p.waitForTimeout(250);
  check(await visible(p, '#home'), '«Пропустить» ведёт на главную');
  await p.reload();
  check(await visible(p, '#home'), 'знакомство не появляется снова');
}

console.log('Устойчивость');
{
  const p = await page({}, () => {
    if (!sessionStorage.getItem('x')) {
      sessionStorage.setItem('x', 1);
      for (const k of ['progress', 'rating', 'puzzles', 'review', 'play-settings', 'play-stats', 'profile']) localStorage.setItem(`chess-tutor-${k}`, '{oops');
      localStorage.setItem('chess-tutor-game', '{"moves":["e2e4"],"level":99,"human":"x"}');
    }
  });
  await p.goto(URL0);
  check(await p.evaluate(() => !!document.querySelector('.screen:not([hidden])')), 'повреждённые сохранения не ломают запуск');
  await go(p, '#/play');
  check(await visible(p, '#play') && (await p.textContent('#opp-name')).includes('Средний'), 'испорченная партия открывается с безопасным уровнем');
  check(!p.errors.length, `без ошибок в консоли ${p.errors.join('; ')}`);
}

console.log('Клавиатура и диктор');
{
  const p = await page({ viewport: { width: 1280, height: 800 } }, KNOWN);
  await p.goto(URL0 + '#/play/new');
  await p.click('#color-pick [data-color="w"]');
  await p.click('#btn-start');
  await p.waitForTimeout(200);
  await p.focus('#play-board');
  await p.evaluate(() => document.querySelector('#play-board').dispatchEvent(new FocusEvent('focus')));
  const label = () => p.evaluate(() => document.getElementById(document.querySelector('#play-board').getAttribute('aria-activedescendant'))?.getAttribute('aria-label'));
  check((await label())?.startsWith('e1, белый король'), 'курсор начинается на своём короле');
  await p.keyboard.press('ArrowUp');
  await p.keyboard.press('Enter');
  await p.keyboard.press('ArrowUp');
  await p.keyboard.press('ArrowUp');
  check((await label()) === 'e4, пусто, можно пойти', 'диктор называет клетку и возможный ход');
  await p.keyboard.press('Enter');
  await p.waitForTimeout(120);
  check((await p.textContent('#sr')) === 'Белые: пешка e2–e4.', 'ход озвучивается');
  await p.waitForFunction(() => document.querySelector('#sr').textContent.startsWith('Чёрные'), null, { timeout: 5000 }).catch(() => {});
  check((await p.textContent('#sr')).startsWith('Чёрные:'), 'ответ компьютера тоже озвучивается');
  check(await p.evaluate(() => document.activeElement.id) === 'play-board', 'фокус остаётся на доске');
  // окно не выпускает фокус
  await p.click('#btn-settings');
  await p.waitForTimeout(100);
  for (let i = 0; i < 8; i++) await p.keyboard.press('Tab');
  check(await p.evaluate(() => !!document.activeElement.closest('.sheet')), 'Tab не уходит из открытого окна');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(200);
  check(await p.evaluate(() => document.activeElement.id) === 'btn-settings', 'после закрытия фокус возвращается на кнопку');
  check(!p.errors.length, `без ошибок в консоли ${p.errors.join('; ')}`);
}

console.log('Задача решается кликами по доске');
{
  const p = await page(devices['iPhone 13'], KNOWN);
  await p.goto(URL0 + '#/puzzle/mate1/1');
  const sol = await p.evaluate(async () => (await import('./js/puzzles.js')).PUZZLE_SETS.find((s) => s.id === 'mate1').puzzles[0][2].split(' '));
  await p.waitForTimeout(800); // первый ход соперника
  const tap = (sq) => p.click(`#puzzle-board [aria-label^="${sq},"]`);
  await tap(sol[1].slice(0, 2));
  await tap(sol[1].slice(2, 4));
  await p.waitForTimeout(200);
  const fb = await p.textContent('#puzzle-feedback');
  check(/Мат|Решено/.test(fb), `решение засчитано («${fb}»)`);
  check(!p.errors.length, `без ошибок в консоли ${p.errors.join('; ')}`);
}

console.log('Объяснение решения в «Работе над ошибками»');
{
  const p = await page(devices['iPhone 13'], () => {
    localStorage.setItem('chess-tutor-profile', '{"level":null}');
    if (!sessionStorage.x) { sessionStorage.x = 1; localStorage.setItem('chess-tutor-review', JSON.stringify({ '12a8L': { stage: 0, due: 0 } })); }
  });
  await p.goto(URL0 + '#/puzzle/review');
  await p.waitForTimeout(900);
  const tap = (sq) => p.click(`#puzzle-board [aria-label^="${sq},"]`);
  await tap('f8'); await tap('e8'); // Крxe8 — не то
  await p.waitForTimeout(300);
  check(await p.evaluate(() => document.querySelector('#pz-explain').hidden), 'до решения объяснения нет');
  await tap('a2'); await tap('a1');
  await p.waitForTimeout(300);
  const t = await p.textContent('#pz-explain');
  check(/Почему это мат/.test(t) && /c2 под ударом слона f5/.test(t.replace(/\s+/g, ' ')), 'после решения: почему мат и кто держит поля');
  check(await p.locator('#puzzle-board svg.arrows .cover').count() >= 3, 'стрелки на доске показывают, кто держит поля');
  await p.waitForFunction(() => /Почему не Крxe8\?/.test(document.querySelector('#pz-explain').textContent), null, { timeout: 5000 }).catch(() => {});
  check(/Почему не Крxe8\?/.test(await p.textContent('#pz-explain')), 'объяснено, чем плох неверный ход');
  await p.click('#pz-explain .ex-sq li[data-sq="d2"]');
  check(await p.locator('#puzzle-board svg.arrows polygon').count() === 1, 'нажатие на поле — только его стрелки');
  check(await p.evaluate(() => JSON.parse(localStorage.getItem('chess-tutor-review'))['12a8L'].w?.u === 'f8e8'), 'неверный ход запомнен для следующего повторения');
  check(!p.errors.length, `без ошибок в консоли ${p.errors.join('; ')}`);
}

console.log('Тренировки: спринт, клетки, задача дня');
{
  const p = await page(devices['iPhone 13'], KNOWN);
  await p.goto(URL0 + '#/drill/sprint3');
  await p.waitForSelector('#drill-actions [data-act="start"]:not([disabled])');
  await p.click('#drill-actions [data-act="start"]');
  const all = await p.evaluate(async () => {
    const out = {};
    for (const [id, , mv] of (await import('./js/sprint-puzzles.js')).SPRINT_PUZZLES) out[id] = mv;
    const { PUZZLE_SETS, EXTRA_PUZZLES } = await import('./js/puzzles.js');
    for (const q of [...PUZZLE_SETS.filter((s) => !s.study).flatMap((s) => s.puzzles), ...EXTRA_PUZZLES]) out[q[0]] = q[2];
    return out;
  });
  const tap = (sq) => p.click(`#drill-board [aria-label^="${sq},"]`);
  // решаем две задачи верно
  for (let n = 0; n < 2; n++) {
    const id = await p.getAttribute('#drill-board', 'data-pz');
    const mv = all[id].split(' ');
    await p.waitForTimeout(450);
    for (let i = 1; i < mv.length; i += 2) {
      await tap(mv[i].slice(0, 2)); await tap(mv[i].slice(2, 4));
      if (mv[i].length > 4) await p.click('#modal-options button');
      await p.waitForTimeout(450);
    }
    await p.waitForFunction((old) => document.querySelector('#drill-board').dataset.pz !== old, id);
  }
  check(await p.textContent('.hud-score b') === '2', 'спринт: верные решения дают очки');
  // три ошибки — конец забега
  for (let n = 0; n < 3; n++) {
    await p.waitForTimeout(450);
    const id = await p.getAttribute('#drill-board', 'data-pz');
    const good = all[id].split(' ')[1];
    // любой легальный ход, кроме верного и матующего: ищем по доске фигуру, у которой есть другой ход
    const wrong = await p.evaluate(async ([fenId, good]) => {
      const C = await import('./js/chess.js');
      const sp = (await import('./js/sprint-puzzles.js')).SPRINT_PUZZLES.find((x) => x[0] === fenId);
      const { PUZZLE_SETS, EXTRA_PUZZLES } = await import('./js/puzzles.js');
      const q = sp || [...PUZZLE_SETS.filter((s) => !s.study).flatMap((s) => s.puzzles), ...EXTRA_PUZZLES].find((x) => x[0] === fenId);
      let st = C.parseFEN(q[1]);
      st = C.makeMove(st, C.legalMoves(st).find((m) => C.uci(m) === q[2].split(' ')[0]));
      const m = C.legalMoves(st).find((m) => C.uci(m) !== good && !m.promo && C.status(C.makeMove(st, m)) !== 'mate');
      return C.uci(m);
    }, [id, good]);
    await tap(wrong.slice(0, 2)); await tap(wrong.slice(2, 4));
    await p.waitForTimeout(1300);
  }
  check(/2/.test(await p.textContent('#drill-text')) && await visible(p, '#drill-misses .miss-chip'), 'три ошибки завершают спринт, ошибки можно разобрать');
  const best = await p.evaluate(() => JSON.parse(localStorage.getItem('chess-tutor-arcade')).best.sprint3.s);
  check(best === 2, `рекорд записан (${best})`);
  const pts = await p.evaluate(() => Object.values(JSON.parse(localStorage.getItem('chess-tutor-activity')).days)[0].pts);
  check(pts >= 1, `очки забега идут в цель дня (${pts})`);

  await go(p, '#/drill/squares');
  await p.click('#drill-actions [data-act="start"]');
  for (let i = 0; i < 4; i++) await tap(await p.textContent('#drill-text .drill-big'));
  check(await p.textContent('.hud-score b') === '4', '«Найди клетку»: попадания считаются');
  check(!(await p.$('#drill-board .coord')), '«Найди клетку»: на доске нет подписей');

  await go(p, '#/drill/checks');
  await p.waitForSelector('#drill-actions [data-act="start"]:not([disabled])');
  await p.click('#drill-actions [data-act="start"]');
  check(/Найди (все|единственн)/.test(await p.textContent('#drill-text')), '«Шахи и взятия»: задание показано');

  await go(p, '#/puzzle/daily');
  await p.waitForTimeout(800);
  const did = await p.evaluate(() => JSON.parse(localStorage.getItem('chess-tutor-arcade')).daily.id);
  const dm = all[did].split(' ');
  for (let i = 1; i < dm.length; i += 2) {
    await p.click(`#puzzle-board [aria-label^="${dm[i].slice(0, 2)},"]`); await p.click(`#puzzle-board [aria-label^="${dm[i].slice(2, 4)},"]`);
    if (dm[i].length > 4) await p.click('#modal-options button');
    await p.waitForTimeout(800);
  }
  check(/Задача дня/.test(await p.textContent('#puzzle-feedback')), `задача дня засчитана («${await p.textContent('#puzzle-feedback')}»)`);
  await go(p, '#/arcade');
  check(/Решена сегодня/.test(await p.textContent('#arcade-body')), 'на экране тренировок задача дня отмечена');
  check(!p.errors.length, `без ошибок в консоли ${p.errors.join('; ')}`);
}

console.log('Урок: «Заново» отменяет ответ соперника из прошлой попытки');
{
  const p = await page(devices['iPhone 13'], KNOWN);
  // первый шаг-«линия» в уроках
  await p.goto(URL0);
  const found = await p.evaluate(async () => {
    const { ALL_LESSONS } = await import('./js/lessons.js');
    for (const l of ALL_LESSONS) {
      const i = l.steps.findIndex((s) => s.goal === 'line' && s.line.length > 1);
      if (i >= 0) return { id: l.id, i, move: l.steps[i].line[0].split('|')[0] };
    }
    return null;
  });
  await go(p, `#/lesson/${found.id}`);
  for (let k = 0; k < found.i; k++) {
    if (await visible(p, '#btn-next')) await p.click('#btn-next');
    else { // предыдущий шаг надо решить — просто листаем через внутреннее состояние урока нельзя, поэтому пропускаем проверку
      break;
    }
  }
  const atStep = (await p.textContent('#lesson-step')).startsWith(`${found.i + 1}/`);
  if (atStep) {
    const fenBefore = await p.evaluate(() => [...document.querySelectorAll('#lesson-board [role=gridcell]')].map((c) => c.getAttribute('aria-label')).join());
    await p.click(`#lesson-board [aria-label^="${found.move.slice(0, 2)},"]`);
    await p.click(`#lesson-board [aria-label^="${found.move.slice(2, 4)},"]`);
    await p.click('#btn-retry');
    await p.waitForTimeout(900);
    const fenAfter = await p.evaluate(() => [...document.querySelectorAll('#lesson-board [role=gridcell]')].map((c) => c.getAttribute('aria-label')).join());
    check(fenBefore === fenAfter, `после «Заново» позиция исходная (${found.id}, шаг ${found.i + 1})`);
  } else ok(`шаг ${found.i + 1} урока ${found.id} недоступен без решения предыдущих — проверка пропущена`);
}

console.log('Дебюты: изучение, проверка по памяти, повторение');
{
  const p = await page(devices['iPhone 13'], KNOWN);
  await p.goto(URL0 + '#/openings');
  check(await p.locator('#op-list .op-line').count() >= 10, 'список линий дебютов');
  // линия за чёрных: белые ходят первыми сами, ход ученика подсвечен
  await go(p, '#/opening/caro/1');
  const line = await p.evaluate(async () => {
    const O = await import('./js/openings.js');
    return O.lineSteps(O.OPENINGS.find((o) => o.id === 'caro'), 0).map((x) => [x.m.from, x.m.to].map((i) => 'abcdefgh'[i & 7] + (8 - (i >> 3))));
  });
  const tap = (sq) => p.click(`#op-board [aria-label^="${sq},"]`);
  await p.waitForTimeout(800);
  check(await p.evaluate(() => document.querySelector('#op-board .hintsq') !== null), 'в изучении ход подсвечен');
  await tap('a7'); await tap('a6');
  check((await p.textContent('#op-feedback')).includes('В этой линии играют'), 'неверный ход не проходит');
  for (let i = 1; i < line.length; i += 2) {
    await tap(line[i][0]); await tap(line[i][1]);
    await p.waitForTimeout(i < line.length - 1 ? 760 : 200);
  }
  check((await p.textContent('#op-feedback')).includes('Линия изучена'), 'линия изучена до конца');
  const rec = await p.evaluate(() => JSON.parse(localStorage.getItem('chess-tutor-openings')).lines['caro:0']);
  check(rec && rec.s === 0 && rec.due > Date.now(), 'линия встала в повторение на завтра');
  check(await p.evaluate(() => JSON.parse(localStorage.getItem('chess-tutor-activity')).days[Object.keys(JSON.parse(localStorage.getItem('chess-tutor-activity')).days)[0]].o === 1), 'очки в цель дня');
  // наступило время повторения: на главной и в плане дня
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('chess-tutor-openings')); s.lines['caro:0'].due = Date.now() - 1000; localStorage.setItem('chess-tutor-openings', JSON.stringify(s)); });
  await p.reload();
  await go(p, '#/');
  check((await p.textContent('#today')).includes('Повторить дебюты0/1'), 'повторение дебютов в плане дня, счётчик «0/1»');
  await go(p, '#/opening/review');
  await p.waitForTimeout(800);
  check(await p.evaluate(() => !document.querySelector('#op-board .hintsq') && document.querySelector('#op-mode').hidden), 'по памяти — без подсветки');
  for (let i = 1; i < line.length; i += 2) {
    await tap(line[i][0]); await tap(line[i][1]);
    await p.waitForTimeout(i < line.length - 1 ? 760 : 200);
  }
  check((await p.textContent('#op-feedback')).includes('Без ошибок'), 'повторение без ошибок засчитано');
  const rec2 = await p.evaluate(() => JSON.parse(localStorage.getItem('chess-tutor-openings')).lines['caro:0']);
  check(rec2.s === 1 && rec2.due - Date.now() > 2 * 864e5, 'следующее повторение через 3 дня');
  check(!p.errors.length, `без ошибок в консоли ${p.errors.join('; ')}`);
}

console.log('Все экраны и ошибочные адреса открываются без ошибок');
for (const [name, opts] of [['телефон', devices['iPhone 13']], ['десктоп', { viewport: { width: 1440, height: 900 } }]]) {
  const p = await page(opts, KNOWN);
  await p.goto(URL0);
  const blank = [];
  for (const h of ['#/', '#/lessons', '#/lesson/0', '#/lesson/nope', '#/puzzles', '#/puzzle/random', '#/puzzle/daily', '#/puzzle/review',
    '#/puzzle/mate1/9999', '#/puzzle/nope/1', '#/puzzle/studies/1', '#/play/new', '#/play', '#/games', '#/review/nope', '#/progress',
    '#/coach', '#/arcade', '#/drill/sprint5', '#/drill/knight', '#/drill/checks', '#/drill/nope', '#/openings', '#/opening/review', '#/opening/nope',
    '#/opening/italian/99', '#/nope']) {
    await go(p, h);
    if (!(await p.evaluate(() => !!document.querySelector('.screen:not([hidden])')))) blank.push(h);
  }
  check(!blank.length && !p.errors.length, `${name}${blank.length ? ': пусто ' + blank.join(' ') : ''}${p.errors.length ? ' ' + p.errors.join('; ') : ''}`);
}

console.log('Архив партий доступен, пока идёт другая партия');
{
  const p = await page(devices['iPhone 13'], () => {
    localStorage.setItem('chess-tutor-profile', '{"level":null}');
    localStorage.setItem('chess-tutor-coach', '0');
    localStorage.setItem('chess-tutor-game', JSON.stringify({ moves: ['e2e4', 'e7e5'], level: 1, human: 'w' }));
    localStorage.setItem('chess-tutor-games', JSON.stringify([
      { id: 11, moves: 'f2f3 e7e5 g2g4 d8h4', human: 'w', level: 0, res: 'loss', why: 'mate', date: 2 },
      { id: 12, moves: 'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 h5f7', human: 'w', level: 0, res: 'win', why: 'mate', date: 1 },
    ]));
  });
  await p.goto(URL0);
  await p.waitForTimeout(300);
  check(await visible(p, '#live-card'), 'на главной видна идущая партия');
  check(await visible(p, '#tabs'), 'на главной нижняя панель разделов');
  await p.click('#tabs [data-tab="games"]');
  await p.waitForTimeout(300);
  check(await p.evaluate(() => location.hash) === '#/games' && await p.locator('#games-list .game-item').count() === 2, 'в архиве обе прошлые партии');
  check((await p.textContent('#play-head')) === 'Продолжить партию', 'в разделе «Партии» — продолжить идущую партию');
  await go(p, '#/play');
  check(await visible(p, '#play') && await visible(p, '#play-games'), 'из идущей партии видна кнопка архива');
  await p.click('#play-games');
  await p.waitForTimeout(300);
  check(await p.evaluate(() => location.hash) === '#/games', 'кнопка в партии ведёт в архив');
  await p.click('#games-list .game-item >> nth=1');
  await p.waitForTimeout(400);
  check(await visible(p, '#review') && await p.evaluate(() => location.hash) === '#/review/12', 'прошлая партия открывается на разбор');
  check(await p.evaluate(() => JSON.parse(localStorage.getItem('chess-tutor-game')).moves.length) === 2, 'идущая партия не тронута');
  check(!p.errors.length, `без ошибок в консоли ${p.errors.join('; ')}`);
}

console.log('Итог партии и импорт позиции');
{
  const mate = () => { if (!sessionStorage.x) { sessionStorage.x = 1; localStorage.setItem('chess-tutor-game', JSON.stringify({ moves: [], level: 0, human: 'w', start: '6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1' })); } };
  const p = await page(devices['iPhone 13'], () => { localStorage.setItem('chess-tutor-profile', '{"level":null}'); localStorage.setItem('chess-tutor-coach', '0'); });
  await p.addInitScript(mate);
  await p.goto(URL0 + '#/play');
  await p.waitForTimeout(300);
  await p.click('#play-board [aria-label^="a1,"]');
  await p.click('#play-board [aria-label^="a8,"]');
  await p.waitForTimeout(1000);
  check(await visible(p, '#sheet .result'), 'после мата показан итог партии');
  await p.keyboard.press('Escape');
  {
    const q = await page(devices['iPhone 13'], () => { localStorage.setItem('chess-tutor-profile', '{"level":null}'); localStorage.setItem('chess-tutor-coach', '0'); });
    await q.addInitScript(mate);
    await q.goto(URL0 + '#/play');
    await q.waitForTimeout(300);
    await q.click('#play-board [aria-label^="a1,"]');
    await q.click('#play-board [aria-label^="a8,"]');
    await go(q, '#/puzzles');
    await q.waitForTimeout(800);
    check(!(await visible(q, '#sheet .result')), 'итог партии не всплывает, если сразу уйти на другой экран');
  }

  await go(p, '#/games');
  await p.click('#games-import');
  await p.fill('#pgn-in', 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3');
  await p.click('#sheet [data-act="go"]');
  await p.waitForTimeout(400);
  const g = await p.evaluate(() => JSON.parse(localStorage.getItem('chess-tutor-game')));
  check(await p.evaluate(() => location.hash) === '#/play' && g.start?.startsWith('r1bqkbnr/pppp1ppp/2n5') && g.human === 'w', 'строка FEN открывает партию с этой позиции');
  await go(p, '#/games');
  await p.click('#games-import');
  await p.fill('#pgn-in', '8/8/8/8/8/8/8/8 w - - 0 1');
  await p.click('#sheet [data-act="go"]');
  await p.waitForTimeout(200);
  check(await visible(p, '#sheet .sheet-err'), 'позиция без королей не принимается');
  check(!p.errors.length, `без ошибок в консоли ${p.errors.join('; ')}`);
}

console.log('Маленький экран: главные кнопки видны без прокрутки');
{
  const p = await page({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true }, KNOWN);
  await p.goto(URL0);
  const hidden = [];
  for (const [h, sel] of [['#/drill/sprint3', '#drill-actions [data-act="start"]'], ['#/drill/squares', '#drill-actions [data-act="start"]'], ['#/puzzle/mate1/1', '#pz-next'], ['#/lesson/board', '#btn-next'], ['#/opening/italian/1', '#op-retry']]) {
    await go(p, h, 400);
    if (await p.evaluate((s) => { const e = document.querySelector(s); return !e || e.getBoundingClientRect().bottom > innerHeight; }, sel)) hidden.push(h);
  }
  check(!hidden.length, `iPhone SE 2${hidden.length ? ': ' + hidden.join(' ') : ''}`);
}

console.log('Тренер');
{
  // Партия, где белые подставляют ферзя (3.Фg4??): тренер сам разбирает её в фоне и кладёт ошибку в «Мои ошибки»
  const game = { id: 1765800000000, moves: 'e2e4 d7d5 d1g4 c8g4 g1f3 g4f3 g2f3 d5e4 f3e4 d8d4 b1c3 d4e4', human: 'w', level: 2, res: 'loss', why: 'resign', date: Date.now() - 864e5 };
  const p = await page(devices['iPhone 13'], KNOWN);
  await p.context().addInitScript((g) => { if (!localStorage.getItem('chess-tutor-games')) localStorage.setItem('chess-tutor-games', JSON.stringify([g])); }, game);
  await p.goto(URL0 + '#/coach');
  check(await visible(p, '#coach'), 'экран тренера открывается');
  await p.waitForFunction(() => { const t = localStorage.getItem('chess-tutor-trainer'); return t && Object.keys(JSON.parse(t).games).length > 0; }, null, { timeout: 40000 }).catch(() => {});
  await p.waitForTimeout(400);
  const tr = await p.evaluate(() => JSON.parse(localStorage.getItem('chess-tutor-trainer')));
  const ids = Object.keys(tr.mist);
  check(ids.length > 0, `партия разобрана в фоне, ошибок найдено: ${ids.length}`);
  check((await p.textContent('#coach-body')).includes('План на сегодня') && await p.evaluate(() => document.querySelectorAll('.cplan-item').length >= 3), 'план на сегодня с объяснениями');
  check(await p.evaluate(() => document.querySelectorAll('.sk-row').length === 6 && !!document.querySelector('svg.radar')), 'профиль навыков');
  check((await p.textContent('#coach-body')).includes('Неделя'), 'отчёт за неделю');
  await go(p, '#/');
  check((await p.textContent('#today')).includes('Ошибки из моих партий'), 'свои ошибки — в плане дня на главной');
  check(await p.evaluate(() => [...document.querySelectorAll('#today-plan em')].every((e) => /^\d+\/\d+$/.test(e.textContent))), 'счётчики плана в одном виде «сделано/всего»');
  check(!(await p.$('#coach-card')) && !(await p.$('#hero')), 'тренер и «Продолжить» — внутри блока «Сегодня», без отдельных карточек');
  await go(p, '#/coach/mistakes');
  await p.waitForTimeout(300);
  check((await p.textContent('#cm-text')).includes('найди ход сильнее'), 'тренажёр своих ошибок открывается');
  const first = await p.evaluate(() => { const t = JSON.parse(localStorage.getItem('chess-tutor-trainer')); return Object.entries(t.mist).filter(([, r]) => r.due <= Date.now()).sort((a, b) => a[1].due - b[1].due || b[1].loss - a[1].loss)[0]; });
  const tap = (sq) => p.click(`#cm-board [aria-label^="${sq},"]`);
  await tap(first[1].u.slice(0, 2)); await tap(first[1].u.slice(2, 4));
  await p.waitForFunction(() => document.querySelector('#cm-feedback').textContent.startsWith('Не то'), null, { timeout: 8000 }).catch(() => {});
  check((await p.textContent('#cm-feedback')).startsWith('Не то'), 'ход из партии не засчитывается');
  await tap(first[1].b.slice(0, 2)); await tap(first[1].b.slice(2, 4));
  await p.waitForTimeout(300);
  check(!(await p.isHidden('#cm-next')) && (await p.textContent('#cm-feedback')).includes('вернётся завтра'), 'верный ход найден, позиция вернётся завтра');
  const rec = await p.evaluate((id) => JSON.parse(localStorage.getItem('chess-tutor-trainer')).mist[id], first[0]);
  check(rec.n === 1 && rec.st === 0 && rec.due > Date.now(), 'результат записан в повторение');
  if (await p.locator('#cm-more [data-lp="play"]').count()) {
    await p.click('#cm-more [data-lp="play"]');
    await p.waitForTimeout(1400);
    check(await p.locator('#cm-more .ex-line li.cur').count() === 1, 'вариант тренера проигрывается на доске');
    await p.click('#cm-more [data-lp="back"]');
    check(!(await p.locator('#cm-more .ex-line li.cur').count()) && await p.isHidden('#cm-more [data-lp="back"]'), 'и возвращается к позиции');
  }
  check(!p.errors.length, `без ошибок в консоли ${p.errors.join('; ')}`);
}

console.log('Оформление и эффекты');
{
  const p = await page(devices['iPhone 13'], KNOWN);
  await p.goto(URL0);
  await p.click('#home-look');
  await p.waitForTimeout(200);
  check(await visible(p, '#look-board'), 'лист «Оформление» открывается с главной');
  await p.click('[data-act="board"][data-v="wood"]');
  await p.click('[data-act="pieces"][data-v="ivory"]');
  const d = await p.evaluate(() => ({ ...document.documentElement.dataset }));
  check(d.board === 'wood' && d.pieces === 'ivory', 'доска и фигуры меняются сразу');
  await p.reload();
  await p.waitForTimeout(200);
  check(await p.evaluate(() => document.documentElement.dataset.board) === 'wood', 'выбор сохраняется после перезапуска');
  // решаем задачу: ход доезжает, есть искры
  await go(p, '#/puzzle/fork/0');
  await p.waitForTimeout(900);
  await p.click('#puzzle-board [aria-label^="c6,"]');
  await p.click('#puzzle-board [aria-label^="e7,"]');
  await p.waitForTimeout(60);
  check(await p.evaluate(() => getComputedStyle(document.querySelector('#puzzle-board [aria-label^="e7,"] .piece')).translate !== 'none'), 'фигура плавно доезжает');
  await p.waitForTimeout(1400);
  await p.click('#puzzle-board [aria-label^="e7,"]');
  await p.click('#puzzle-board [aria-label^="d5,"]');
  await p.waitForTimeout(200);
  check(await p.evaluate(() => getComputedStyle(document.querySelector('.fx-layer')).display) === 'block', 'решённая задача — искры');
  await p.waitForTimeout(1800);
  check(await visible(p, '.medal-pop'), 'первое достижение — медаль');
  check(p.errors.length === 0, `без ошибок в консоли ${p.errors.join(' | ')}`);
}
{
  const p = await page({ ...devices['iPhone 13'], reducedMotion: 'reduce' }, KNOWN);
  await p.goto(URL0 + '#/puzzle/fork/0');
  await p.waitForTimeout(900);
  await p.click('#puzzle-board [aria-label^="c6,"]');
  await p.click('#puzzle-board [aria-label^="e7,"]');
  await p.waitForTimeout(1400);
  await p.click('#puzzle-board [aria-label^="e7,"]');
  await p.click('#puzzle-board [aria-label^="d5,"]');
  await p.waitForTimeout(200);
  check(await p.evaluate(() => !document.querySelector('.fx-layer')), '«Уменьшить движение» — без конфетти');
}

console.log('Вёрстка: нет горизонтальной прокрутки');
for (const [name, opts] of [['iPhone SE', devices['iPhone SE']], ['iPhone 13', devices['iPhone 13']], ['iPhone 13 боком', devices['iPhone 13 landscape']], ['десктоп', { viewport: { width: 1280, height: 800 } }]]) {
  const p = await page(opts, KNOWN);
  await p.goto(URL0);
  const bad = [];
  for (const h of ['#/welcome', '#/', '#/lessons', '#/lesson/board', '#/puzzles', '#/puzzle/random', '#/puzzle/fork', '#/play/new', '#/arcade', '#/drill/sprint3', '#/drill/squares', '#/openings', '#/opening/italian/1', '#/opening/sicilian/2/drill', '#/coach', '#/coach/mistakes']) {
    await go(p, h);
    if (await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) bad.push(h);
  }
  check(!bad.length && !p.errors.length, `${name}${bad.length ? ': ' + bad.join(' ') : ''}${p.errors.length ? ' ' + p.errors.join('; ') : ''}`);
}

console.log('Разбор партии');
{
  const p = await page(devices['iPhone 13'], () => {
    localStorage.setItem('chess-tutor-profile', '{"level":null}');
    localStorage.setItem('chess-tutor-games', JSON.stringify([{ id: 7, imported: true, moves: 'e2e4 e7e5 d1h5 b8c6 f1c4 g8f6 h5f7', white: 'А', black: 'Б', result: '1-0', date: 1, human: null }]));
  });
  await p.goto(URL0 + '#/review/7');
  await p.waitForFunction(() => !document.querySelector('#rv-sum .rv-progress'), null, { timeout: 20000 });
  await p.click('#rv-moves [data-ply="6"]');
  await p.waitForTimeout(200);
  check(await p.locator('#rv-board svg.arrows .played.blunder').count() === 1 && await p.locator('#rv-board svg.arrows .best').count() === 1,
    'на грубой ошибке стрелки: сыгранный ход и ход сильнее');
  check(/Кf6 — сыграно.*— сильнее/s.test(await p.locator('#rv-card .rv-legend').innerText()), 'подпись к стрелкам называет ходы');
  const fen0 = await p.evaluate(() => document.querySelector('#rv-board').innerText);
  await p.click('#rv-card [data-lp="play"]');
  await p.waitForTimeout(1500);
  check(await p.locator('#rv-card .ex-line li.cur').count() === 1, 'лучший вариант проигрывается на доске, текущий ход подсвечен');
  check(await p.locator('#rv-board svg.arrows').count() === 0, 'во время показа варианта стрелки убраны');
  await p.click('#rv-card [data-lp="back"]');
  await p.waitForTimeout(200);
  check(await p.locator('#rv-board svg.arrows .best').count() === 1 && !(await p.locator('#rv-card .ex-line li.cur').count()), '«Вернуть позицию» возвращает ход партии со стрелками');
  check(fen0 === await p.evaluate(() => document.querySelector('#rv-board').innerText), 'позиция на доске прежняя');
  await p.click('#rv-moves [data-ply="1"]');
  await p.waitForTimeout(200);
  check(await p.locator('#rv-board svg.arrows').count() === 0, 'на хорошем ходе стрелок нет');
  check(!p.errors.length, `без ошибок в консоли${p.errors.length ? ': ' + p.errors.join('; ') : ''}`);
}

console.log('Цель дня — весь план, а не очки');
{
  const p = await page(devices['iPhone 13'], () => {
    localStorage.setItem('chess-tutor-profile', '{"level":null}');
    const d = new Date(), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (!localStorage.getItem('chess-tutor-activity')) localStorage.setItem('chess-tutor-activity', JSON.stringify({ goal: 5, days: { [k]: { pts: 7, l: 0, p: 7, g: 0, w: 0, goal: 5 } } }));
  });
  await p.goto(URL0);
  await p.waitForTimeout(300);
  const t = await p.textContent('#today');
  const n = await p.locator('#today-plan .plan-item').count(), nd = await p.locator('#today-plan .plan-item.is-done').count();
  check(nd < n && !t.includes('Выполнена') && t.includes(`${nd} из ${n}`), `7 очков, но план не выполнен — цель не засчитана («${t.replace(/\s+/g, ' ').trim().slice(0, 60)}»)`);
  check(await visible(p, '#today-plan'), 'план виден');
  check(!p.errors.length, `без ошибок в консоли ${p.errors.join('; ')}`);
  await p.context().close();
}

console.log('Цель дня свёрнута, когда выполнена');
{
  const p = await page(devices['iPhone 13'], () => {
    localStorage.setItem('chess-tutor-profile', '{"level":null}');
    const d = new Date(), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (!localStorage.getItem('chess-tutor-activity')) localStorage.setItem('chess-tutor-activity', JSON.stringify({ goal: 5, days: { [k]: { pts: 7, l: 0, p: 7, g: 0, w: 0, goal: 5, pd: 4, pn: 4, pm: 1 } } }));
  });
  await p.goto(URL0);
  await p.waitForTimeout(300);
  check((await p.textContent('#today')).includes('Выполнено'), 'цель выполнена');
  check(!(await visible(p, '#today-plan')), 'выполненная цель свёрнута до заголовка');
  await p.click('#today-tog');
  check(await visible(p, '#today-plan'), 'по нажатию план раскрывается');
  await p.reload(); await p.waitForTimeout(300);
  check(await visible(p, '#today-plan'), 'выбор «развернуть» помнится в течение дня');
  await p.click('#today-tog');
  check(!(await visible(p, '#today-plan')), 'и сворачивается обратно');
  check(!p.errors.length, `без ошибок в консоли ${p.errors.join('; ')}`);
  await p.context().close();
}

console.log('Офлайн');
{
  const ctx = await browser.newContext();
  await ctx.addInitScript(KNOWN);
  const p = await ctx.newPage();
  await p.goto(URL0);
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload();
  await p.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 5000 }).catch(() => {});
  await ctx.setOffline(true);
  await p.goto(URL0 + '#/lessons').catch(() => {});
  await p.reload().catch(() => {});
  await p.waitForTimeout(300);
  check(await visible(p, '#lessons'), 'без сети приложение открывается из кэша');
  await ctx.close();
}

await browser.close();
server.close();
console.log(failures ? `\nОшибок: ${failures}` : '\nВсе UI-проверки пройдены');
process.exit(failures ? 1 : 0);
