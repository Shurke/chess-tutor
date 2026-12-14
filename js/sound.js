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
  }
}
