// Праздничные эффекты: конфетти и искры на одном холсте поверх страницы.
// Холст создаётся при первом эффекте, цикл анимации работает только пока есть частицы,
// потом холст очищается и прячется — в покое ничего не тратит.
// При «уменьшить движение» в системе или выключенных анимациях в настройках эффекты не показываются.
const RM = matchMedia('(prefers-reduced-motion: reduce)');
export const calm = () => RM.matches || document.documentElement.dataset.motion === 'off';

const COLORS = ['#2f7d55', '#45b87c', '#f5b301', '#f7e36a', '#ff7a59', '#4a90e2', '#ffffff'];
const MAX = 420;
let cv = null, cx = null, parts = [], raf = 0, prev = 0, dpr = 1;

function ensure() {
  if (cv) return;
  cv = document.createElement('canvas');
  cv.className = 'fx-layer';
  cv.setAttribute('aria-hidden', 'true');
  document.body.append(cv);
  addEventListener('resize', () => { if (parts.length) size(); });
}
function size() {
  dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = Math.round(innerWidth * dpr);
  cv.height = Math.round(innerHeight * dpr);
  cx = cv.getContext('2d');
  cx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

const rnd = (a, b) => a + Math.random() * (b - a);

// angle — направление выброса (радианы, 0 = вправо, -π/2 = вверх), spread — разброс вокруг него
function spawn(x, y, n, { angle = -Math.PI / 2, spread = Math.PI * 2, speed = [3, 9], drag = 0.985, gravity = 0.18, life = [70, 120], sparks = 0.25 } = {}) {
  n = Math.min(n, MAX - parts.length);
  for (let i = 0; i < n; i++) {
    const a = angle + rnd(-spread / 2, spread / 2), v = rnd(...speed);
    const spark = Math.random() < sparks;
    parts.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      g: spark ? gravity * 0.35 : gravity, drag: spark ? 0.95 : drag,
      w: spark ? rnd(2, 3.5) : rnd(6, 10), h: spark ? 0 : rnd(3.5, 6),
      r: rnd(0, Math.PI * 2), vr: rnd(-0.25, 0.25), flip: rnd(0, Math.PI * 2), vf: rnd(0.08, 0.2),
      c: COLORS[(Math.random() * COLORS.length) | 0], spark,
      t: 0, life: rnd(...life) * (spark ? 0.6 : 1),
    });
  }
  if (!raf) { size(); cv.style.display = 'block'; prev = performance.now(); raf = requestAnimationFrame(tick); }
}

function tick(now) {
  const k = Math.min(3, (now - prev) / 16.67); // шаг в «кадрах по 60 Гц»: на 120 Гц экранах та же скорость
  prev = now;
  cx.clearRect(0, 0, innerWidth, innerHeight);
  const H = innerHeight + 40;
  parts = parts.filter((p) => p.t < p.life && p.y < H);
  for (const p of parts) {
    p.t += k;
    p.vx *= p.drag ** k; p.vy = p.vy * p.drag ** k + p.g * k;
    p.x += p.vx * k; p.y += p.vy * k;
    p.r += p.vr * k; p.flip += p.vf * k;
    const fade = Math.min(1, (p.life - p.t) / 25);
    cx.globalAlpha = fade;
    cx.fillStyle = p.c;
    if (p.spark) {
      cx.beginPath(); cx.arc(p.x, p.y, p.w * (0.6 + 0.4 * fade), 0, Math.PI * 2); cx.fill();
    } else {
      // бумажка вращается и «переворачивается» — ширина меняется по косинусу
      cx.save(); cx.translate(p.x, p.y); cx.rotate(p.r); cx.scale(1, Math.cos(p.flip));
      cx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      cx.restore();
    }
  }
  cx.globalAlpha = 1;
  if (parts.length) raf = requestAnimationFrame(tick);
  else { raf = 0; cx.clearRect(0, 0, innerWidth, innerHeight); cv.style.display = 'none'; }
}

function center(el) {
  if (!el) return { x: innerWidth / 2, y: innerHeight / 2 };
  if ('x' in el && 'y' in el && !(el instanceof Element)) return el;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

// Небольшой «хлопок» искр из элемента или точки: решённая задача, верный ход в упражнении.
export function burst(el, power = 1) {
  if (calm() || document.hidden) return;
  ensure();
  const { x, y } = center(el);
  spawn(x, y, Math.round(26 * power), { speed: [2, 6.5 * Math.sqrt(power)], gravity: 0.12, life: [45, 80], sparks: 0.45 });
}

// Конфетти из двух нижних углов экрана: цель дня, победа, рекорд, пройденный раздел.
export function confetti(power = 1) {
  if (calm() || document.hidden) return;
  ensure();
  const n = Math.round(70 * power), h = innerHeight;
  const sp = [9, 15 + 3 * power].map((v) => v * Math.min(1.25, Math.max(0.8, h / 800)));
  spawn(-10, h * 0.85, n, { angle: -Math.PI / 3, spread: 0.7, speed: sp, life: [110, 170] });
  spawn(innerWidth + 10, h * 0.85, n, { angle: -Math.PI * 2 / 3, spread: 0.7, speed: sp, life: [110, 170] });
}

// Дождь конфетти сверху — для самых больших событий (весь учебник, длинная серия).
export function shower(power = 1) {
  if (calm() || document.hidden) return;
  ensure();
  const n = Math.round(30 * power);
  for (let i = 0; i < 4; i++) {
    setTimeout(() => {
      for (let j = 0; j < n; j++) spawn(rnd(0, innerWidth), -10, 1, { angle: Math.PI / 2, spread: 0.6, speed: [1, 3], gravity: 0.08, drag: 0.99, life: [160, 230], sparks: 0.1 });
    }, i * 180);
  }
}
