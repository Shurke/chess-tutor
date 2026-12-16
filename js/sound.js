// Звуки синтезируются Web Audio на лету: без файлов, ничего не грузим по сети.
// Контекст создаётся при первом звуке (после жеста пользователя), громкость тихая.
const KEY = 'chess-tutor-sound';
let on = localStorage.getItem(KEY) !== '0';
let ctx = null, out = null, noiseBuf = null;

export const soundOn = () => on;
export function setSound(v) { on = v; localStorage.setItem(KEY, v ? '1' : '0'); if (v) play('move'); }

function init() {
  if (ctx) return ctx.state === 'running' || ctx.resume();
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  out = ctx.createGain();
  out.gain.value = 0.32;
  out.connect(ctx.destination);
  // короткий буфер белого шума — основа «деревянного» щелчка
  noiseBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.08), ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
  return true;
}

function knock(t, freq, q, gain, dur = 0.07) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(bp).connect(g).connect(out);
  src.start(t); src.stop(t + dur + 0.02);
}

function tone(t, freq, gain, dur, type = 'sine') {
  const o = ctx.createOscillator();
  o.type = type; o.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + dur + 0.02);
}

export function play(kind) {
  if (!on || document.hidden || !init()) return;
  const t = ctx.currentTime + 0.005;
  switch (kind) {
    case 'move': knock(t, 1800, 1.4, 0.9); knock(t, 420, 2.5, 0.5, 0.05); break;
    case 'capture': knock(t, 1300, 1.1, 1); knock(t + 0.035, 900, 1.6, 0.7); knock(t, 260, 3, 0.6, 0.09); break;
    case 'check': knock(t, 1800, 1.4, 0.8); tone(t + 0.02, 880, 0.12, 0.18, 'triangle'); break;
    case 'success': tone(t, 659.3, 0.16, 0.22); tone(t + 0.09, 987.8, 0.14, 0.34); break;
    case 'error': tone(t, 196, 0.16, 0.16, 'triangle'); tone(t + 0.07, 174.6, 0.12, 0.2, 'triangle'); break;
    case 'end': tone(t, 523.3, 0.13, 0.25); tone(t + 0.1, 659.3, 0.13, 0.25); tone(t + 0.2, 784, 0.13, 0.45); break;
    // рокировка — два щелчка: король и ладья
    case 'castle': knock(t, 1700, 1.4, 0.85); knock(t, 420, 2.5, 0.45, 0.05); knock(t + 0.09, 1500, 1.4, 0.75); knock(t + 0.09, 380, 2.5, 0.4, 0.05); break;
    // превращение — щелчок и короткий восходящий перелив
    case 'promote': knock(t, 1800, 1.4, 0.8); [659.3, 830.6, 987.8].forEach((f, i) => tone(t + 0.04 + i * 0.05, f, 0.09, 0.2, 'triangle')); break;
    case 'start': tone(t, 392, 0.1, 0.18, 'triangle'); tone(t + 0.08, 587.3, 0.1, 0.3, 'triangle'); break;
    // мат: тяжёлый удар и низкий аккорд
    case 'mate': knock(t, 900, 1.2, 1); knock(t, 180, 3, 0.9, 0.14); tone(t + 0.05, 220, 0.12, 0.6); tone(t + 0.05, 329.6, 0.08, 0.6); break;
    // цель дня — тёплое трезвучие с «искоркой» сверху
    case 'goal': [523.3, 659.3, 784, 1046.5].forEach((f, i) => tone(t + i * 0.075, f, 0.11, 0.5 - i * 0.05)); tone(t + 0.34, 2093, 0.035, 0.35); break;
    // достижение — колокольчик: основной тон + негармонические обертоны
    case 'achieve': [[880, 0.12], [1760, 0.05], [2637, 0.03]].forEach(([f, g]) => tone(t, f, g, 0.9)); [[1318.5, 0.1], [2637, 0.04]].forEach(([f, g]) => tone(t + 0.14, f, g, 1.1)); break;
    // рекорд/победа — короткая фанфара
    case 'fanfare': [[523.3, 0], [659.3, 0.11], [784, 0.22], [1046.5, 0.36]].forEach(([f, d], i) => { tone(t + d, f, 0.12, i === 3 ? 0.7 : 0.16, 'triangle'); tone(t + d, f * 2, 0.03, i === 3 ? 0.5 : 0.12); }); break;
  }
}
