// Sample video generator – see generate.html.
import { Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, canEncodeAudio } from 'mediabunny';

const W = 1280, H = 720, FPS = 30, SCENE = 6, DUR = SCENE * 3;
const cv = document.getElementById('c');
const g = cv.getContext('2d');

// Deterministic pseudo-random numbers (same video every run).
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

const lerp = (a, b, t) => a + (b - a) * t;
const grad = (stops, y0 = 0, y1 = H) => {
  const gr = g.createLinearGradient(0, y0, 0, y1);
  stops.forEach(([o, c]) => gr.addColorStop(o, c));
  return gr;
};
const hill = (base, amp, freq, phase, color) => {
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(0, H);
  for (let x = 0; x <= W; x += 8) g.lineTo(x, base + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 2.7 + phase * 1.3) * amp * 0.35);
  g.lineTo(W, H);
  g.fill();
};

// --- Scene 1: sunrise over hills -----------------------------------------
const birds = Array.from({ length: 6 }, () => ({ x: rnd() * 400 - 300, y: 140 + rnd() * 120, s: 0.6 + rnd() * 0.6, p: rnd() * 6 }));
function sunrise(t) {
  const k = t / SCENE;
  g.fillStyle = grad([[0, `hsl(${lerp(250, 205, k)} 55% ${lerp(30, 55, k)}%)`], [0.6, `hsl(${lerp(15, 30, k)} 85% ${lerp(55, 70, k)}%)`], [1, `hsl(40 90% ${lerp(65, 80, k)}%)`]]);
  g.fillRect(0, 0, W, H);
  const sy = lerp(560, 300, k);
  const glow = g.createRadialGradient(820, sy, 10, 820, sy, 260);
  glow.addColorStop(0, 'rgba(255,240,200,0.9)');
  glow.addColorStop(1, 'rgba(255,200,120,0)');
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff3d6';
  g.beginPath(); g.arc(820, sy, 62, 0, Math.PI * 2); g.fill();
  hill(470, 40, 0.004, t * 0.05, '#7a5c8c');
  hill(530, 35, 0.006, 1 + t * 0.1, '#4d3f6e');
  hill(610, 30, 0.009, 2 + t * 0.2, '#2b2545');
  g.strokeStyle = '#2b2545'; g.lineWidth = 3; g.lineCap = 'round';
  for (const b of birds) {
    const x = b.x + t * 70 * b.s, y = b.y + Math.sin(t * 1.5 + b.p) * 8, f = Math.sin(t * 9 + b.p) * 6;
    g.beginPath(); g.moveTo(x - 14 * b.s, y - f * b.s); g.lineTo(x, y); g.lineTo(x + 14 * b.s, y - f * b.s); g.stroke();
  }
}

// --- Scene 2: the sea --------------------------------------------------------
const sparkles = Array.from({ length: 70 }, () => ({ x: rnd() * W, y: 380 + rnd() * 300, p: rnd() * 6 }));
function sea(t) {
  g.fillStyle = grad([[0, '#3a8fd8'], [1, '#bfe3f7']], 0, 380);
  g.fillRect(0, 0, W, 380);
  // Clouds
  g.fillStyle = '#f1f7fc';
  for (let i = 0; i < 4; i++) {
    const cx = ((i * 380 + t * 18) % (W + 300)) - 150, cy = 90 + (i % 2) * 70;
    for (const [dx, dy, r] of [[0, 0, 38], [40, -14, 46], [86, 0, 36], [44, 12, 40]]) { g.beginPath(); g.arc(cx + dx, cy + dy, r, 0, Math.PI * 2); g.fill(); }
  }
  g.fillStyle = grad([[0, '#1f6fae'], [1, '#0b3557']], 380, H);
  g.fillRect(0, 380, W, H - 380);
  for (let i = 0; i < 6; i++) {
    const y = 400 + i * 55;
    g.strokeStyle = `rgba(255,255,255,${0.25 - i * 0.03})`; g.lineWidth = 2;
    g.beginPath();
    for (let x = 0; x <= W; x += 10) g.lineTo(x, y + Math.sin(x * 0.02 + t * (1.5 + i * 0.3) + i) * (4 + i * 2));
    g.stroke();
  }
  for (const s of sparkles) {
    const a = Math.max(0, Math.sin(t * 4 + s.p));
    g.fillStyle = `rgba(255,255,255,${a * 0.8})`; g.fillRect(s.x, s.y, 3, 2);
  }
  // Sailboat
  const bx = lerp(-120, W + 120, t / SCENE), by = 455 + Math.sin(t * 2) * 6;
  g.save(); g.translate(bx, by); g.rotate(Math.sin(t * 2) * 0.04);
  g.fillStyle = '#5b3a29'; g.beginPath(); g.moveTo(-70, 0); g.lineTo(70, 0); g.lineTo(50, 26); g.lineTo(-50, 26); g.fill();
  g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(0, -130); g.lineTo(0, -6); g.lineTo(60, -6); g.fill();
  g.fillStyle = '#f2c94c'; g.beginPath(); g.moveTo(-6, -110); g.lineTo(-6, -6); g.lineTo(-55, -6); g.fill();
  g.fillStyle = '#333'; g.fillRect(-3, -135, 4, 135);
  g.restore();
}

// --- Scene 3: city at night --------------------------------------------------
const stars = Array.from({ length: 120 }, () => ({ x: rnd() * W, y: rnd() * 380, p: rnd() * 6, r: rnd() * 1.6 + 0.4 }));
const buildings = [];
for (let x = -20; x < W + 40;) {
  const w = 70 + rnd() * 90, h = 160 + rnd() * 300;
  buildings.push({ x, w, h, hue: 220 + rnd() * 30, wins: Array.from({ length: 80 }, () => rnd()) });
  x += w + 6;
}
function city(t) {
  g.fillStyle = grad([[0, '#060b24'], [1, '#2a1d4f']], 0, 600);
  g.fillRect(0, 0, W, H);
  for (const s of stars) {
    g.fillStyle = `rgba(255,255,255,${0.4 + 0.6 * Math.abs(Math.sin(t * 1.5 + s.p))})`;
    g.beginPath(); g.arc(s.x, s.y, s.r, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = '#f5f1dc'; g.beginPath(); g.arc(1050, 120, 46, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#0c0f2c'; g.beginPath(); g.arc(1070, 108, 42, 0, Math.PI * 2); g.fill();
  const ground = 600;
  for (const b of buildings) {
    g.fillStyle = `hsl(${b.hue} 30% 14%)`;
    g.fillRect(b.x, ground - b.h, b.w, b.h);
    let i = 0;
    for (let wy = ground - b.h + 16; wy < ground - 20; wy += 26) {
      for (let wx = b.x + 10; wx < b.x + b.w - 16; wx += 20) {
        const r = b.wins[i++ % b.wins.length];
        const on = r > 0.45 && !(r > 0.9 && Math.floor(t * 0.8 + r * 10) % 2);
        g.fillStyle = on ? `hsl(${45 + r * 10} 90% ${55 + r * 15}%)` : 'rgba(255,255,255,0.05)';
        g.fillRect(wx, wy, 10, 14);
      }
    }
  }
  g.fillStyle = '#121022'; g.fillRect(0, ground, W, H - ground);
  g.fillStyle = '#d9d4b8';
  for (let x = (-t * 120) % 80; x < W; x += 80) g.fillRect(x, ground + 58, 40, 4);
  // Cars: head- and tail-lights
  for (const [speed, lane, color, off] of [[260, 30, '#fff6c8', 0], [-200, 90, '#ff4d4d', 500], [320, 30, '#fff6c8', 900]]) {
    const x = (((off + t * speed) % (W + 200)) + W + 200) % (W + 200) - 100;
    const lg = g.createRadialGradient(x, ground + lane, 2, x, ground + lane, 40);
    lg.addColorStop(0, color); lg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = lg; g.fillRect(x - 40, ground + lane - 40, 80, 80);
  }
}

function frame(t) {
  if (t < SCENE) sunrise(t);
  else if (t < SCENE * 2) sea(t - SCENE);
  else city(t - SCENE * 2);
  // Fade out to black (no fade-in: the first frame is the thumbnail).
  const fade = Math.min(1, (DUR - t) / 0.8);
  if (fade < 1) { g.fillStyle = `rgba(0,0,0,${1 - Math.max(0, fade)})`; g.fillRect(0, 0, W, H); }
}

// --- Soundtrack: chord pads, an arpeggio and a soft kick (all synthesized) ---
async function soundtrack() {
  const SR = 48000;
  const ac = new OfflineAudioContext(2, SR * DUR, SR);
  const master = ac.createGain(); master.gain.value = 0.5; master.connect(ac.destination);
  master.gain.setValueAtTime(0, 0); master.gain.linearRampToValueAtTime(0.5, 1); master.gain.setValueAtTime(0.5, DUR - 1.5); master.gain.linearRampToValueAtTime(0, DUR);
  const hz = (m) => 440 * 2 ** ((m - 69) / 12);
  // C – Am – F – G, twice (2.25 s per chord).
  const chords = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]];
  const len = DUR / 8;
  for (let c = 0; c < 8; c++) {
    const notes = chords[c % 4], t0 = c * len;
    for (const n of notes) for (const det of [-4, 4]) {
      const o = ac.createOscillator(), gn = ac.createGain(), p = ac.createStereoPanner();
      o.type = 'triangle'; o.frequency.value = hz(n - 12); o.detune.value = det; p.pan.value = det / 8;
      gn.gain.setValueAtTime(0, t0); gn.gain.linearRampToValueAtTime(0.05, t0 + 0.4); gn.gain.setValueAtTime(0.05, t0 + len - 0.3); gn.gain.linearRampToValueAtTime(0, t0 + len + 0.1);
      o.connect(gn).connect(p).connect(master); o.start(t0); o.stop(t0 + len + 0.2);
    }
    // Arpeggio on eighth notes.
    const arp = [...notes, notes[1] + 12, notes[2], notes[0] + 12];
    for (let i = 0; i < 6; i++) {
      const tt = t0 + i * (len / 6), o = ac.createOscillator(), gn = ac.createGain();
      o.type = 'sine'; o.frequency.value = hz(arp[i] + 12);
      gn.gain.setValueAtTime(0.12, tt); gn.gain.exponentialRampToValueAtTime(0.001, tt + 0.35);
      o.connect(gn).connect(master); o.start(tt); o.stop(tt + 0.4);
    }
    // Soft kick on each beat (from the second chord on).
    if (c > 0) for (let b = 0; b < 3; b++) {
      const tt = t0 + b * (len / 3), o = ac.createOscillator(), gn = ac.createGain();
      o.frequency.setValueAtTime(110, tt); o.frequency.exponentialRampToValueAtTime(40, tt + 0.15);
      gn.gain.setValueAtTime(0.35, tt); gn.gain.exponentialRampToValueAtTime(0.001, tt + 0.25);
      o.connect(gn).connect(master); o.start(tt); o.stop(tt + 0.3);
    }
  }
  return ac.startRendering();
}

async function main() {
  const audioCodec = (await canEncodeAudio('aac')) ? 'aac' : 'opus';
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const video = new CanvasSource(cv, { codec: 'avc', bitrate: 1_100_000, keyFrameInterval: 2 });
  const audio = new AudioBufferSource({ codec: audioCodec, bitrate: 128_000 });
  output.addVideoTrack(video, { frameRate: FPS });
  output.addAudioTrack(audio);
  await output.start();
  await audio.add(await soundtrack());
  const n = DUR * FPS;
  for (let i = 0; i < n; i++) {
    frame(i / FPS);
    await video.add(i / FPS, 1 / FPS);
  }
  video.close(); audio.close();
  await output.finalize();
  const bytes = new Uint8Array(output.target.buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  window.__sample = btoa(bin);
  document.getElementById('s').textContent = `done: ${bytes.length} bytes, audio ${audioCodec}`;
}
main().catch((e) => { document.getElementById('s').textContent = 'error: ' + e; window.__sampleError = String(e); });
