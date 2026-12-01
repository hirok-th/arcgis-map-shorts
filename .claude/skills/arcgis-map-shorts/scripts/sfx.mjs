// Procedural, original sound effects + a sample-accurate cue sheet bound to the resolved timeline.
// Every cue lands on the exact frame of its event / camera move (48 kHz, no drift).
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs, readJSON, writeJSON, ensureDir, run, log, warn, exists } from './lib/util.mjs';

export const SR = 48000;

/* ---------- tiny DSP ---------- */
function rng(seed = 1) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1; }
const N = s => Math.max(1, Math.round(s * SR));
function biquadBP(x, fOf, q = 2) { // time-varying band-pass (RBJ)
  const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const w = 2 * Math.PI * Math.min(fOf(i / SR), SR * 0.45) / SR, al = Math.sin(w) / (2 * q), cs = Math.cos(w), a0 = 1 + al;
    const v = (al * x[i] - al * x2 - (-2 * cs) * y1 - (1 - al) * y2) / a0;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}
function lowpass(x, f) { const y = new Float32Array(x.length); const a = 1 - Math.exp(-2 * Math.PI * f / SR); let v = 0; for (let i = 0; i < x.length; i++) { v += a * (x[i] - v); y[i] = v; } return y; }
function highpass(x, f) { const l = lowpass(x, f); return x.map((v, i) => v - l[i]); }
function noise(n, seed) { const r = rng(seed); const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = r(); return a; }
function env(n, att, rel, shape = 2) { const a = new Float32Array(n); const A = N(att), R = N(rel); for (let i = 0; i < n; i++) { const up = A ? Math.min(1, i / A) : 1, dn = Math.min(1, (n - i) / Math.max(1, R)); a[i] = Math.pow(Math.min(up, dn), shape); } return a; }
const mul = (a, b) => a.map((v, i) => v * b[i]);
function norm(a, peakDb = -1) { let m = 0; for (const v of a) m = Math.max(m, Math.abs(v)); const g = m ? Math.pow(10, peakDb / 20) / m : 0; return a.map(v => v * g); }
function sine(n, fOf, phase = 0) { const a = new Float32Array(n); let p = phase; for (let i = 0; i < n; i++) { p += 2 * Math.PI * fOf(i / SR) / SR; a[i] = Math.sin(p); } return a; }

/* ---------- library (all synthesized here — original, no third-party samples) ---------- */
export const LIB = {
  whoosh: ({ dur = 0.9, dir = 'in', seed = 3 } = {}) => {
    const n = N(dur), x = noise(n, seed);
    const f = t => { const u = t / dur; const k = dir === 'in' ? u : 1 - u; return 250 * Math.pow(14, k); };
    const e = new Float32Array(n).map((_, i) => { const u = i / n; return Math.pow(Math.sin(Math.PI * Math.pow(u, 0.8)), 2); });
    return norm(mul(biquadBP(x, f, 1.4), e));
  },
  swoosh: ({ dur = 0.45, seed = 5 } = {}) => { const n = N(dur), x = noise(n, seed); return norm(mul(biquadBP(x, t => 900 + 5000 * (t / dur), 2.2), env(n, dur * 0.35, dur * 0.6, 1.5))); },
  zoom_zip: ({ dur = 0.35 } = {}) => { const n = N(dur); return norm(mul(sine(n, t => 300 + 2200 * Math.pow(t / dur, 2)), env(n, 0.02, dur * 0.7))); },
  pop: ({ dur = 0.12 } = {}) => { const n = N(dur); const s = sine(n, t => 950 * Math.exp(-t * 22) + 260); const c = mul(noise(n, 9), env(n, 0, 0.01, 1)); return norm(mul(s.map((v, i) => v + c[i] * 0.3), env(n, 0.002, dur * 0.85))); },
  tick: ({ dur = 0.03 } = {}) => { const n = N(dur); return norm(mul(highpass(noise(n, 11), 2500), env(n, 0, dur, 3))); },
  ding: ({ dur = 1.3, f = 1318.5 } = {}) => { const n = N(dur); const p = [[1, 1], [2.76, 0.35], [5.4, 0.15]]; const a = new Float32Array(n); for (const [m, g] of p) { const s = sine(n, () => f * m); for (let i = 0; i < n; i++) a[i] += s[i] * g * Math.exp(-i / SR * (3 + m)); } return norm(a); },
  check: () => { const a = LIB.ding({ dur: 0.9, f: 1318.5 }), b = LIB.ding({ dur: 1.1, f: 1975.5 }); const off = N(0.11); const o = new Float32Array(off + b.length); o.set(a); for (let i = 0; i < b.length; i++) o[off + i] += b[i] * 0.8; return norm(o); },
  riser: ({ dur = 1.6, seed = 13 } = {}) => { const n = N(dur); const x = biquadBP(noise(n, seed), t => 400 + 6000 * Math.pow(t / dur, 2), 1.2); const s = sine(n, t => 180 + 700 * (t / dur)); return norm(x.map((v, i) => (v + s[i] * 0.25) * Math.pow(i / n, 2.2))); },
  impact: ({ dur = 1.4, seed = 17 } = {}) => { const n = N(dur); const s = sine(n, t => 38 + 70 * Math.exp(-t * 10)); const b = lowpass(noise(n, seed), 900); return norm(s.map((v, i) => (v * Math.exp(-i / SR * 3.2) + b[i] * 2.2 * Math.exp(-i / SR * 14)))); },
  flag_flutter: ({ dur = 2, seed = 19 } = {}) => { const n = N(dur); const x = biquadBP(noise(n, seed), () => 1400, 0.9); const r = rng(seed + 1); let ph = 0; const am = new Float32Array(n); for (let i = 0; i < n; i++) { ph += 2 * Math.PI * (9 + 4 * Math.sin(i / SR * 3.1)) / SR; am[i] = 0.55 + 0.45 * Math.sin(ph) * (0.8 + 0.2 * r()); } return norm(mul(mul(x, am), env(n, 0.12, 0.35, 1))); },
  draw: ({ dur = 1.5, seed = 23 } = {}) => { const n = N(dur); const x = highpass(noise(n, seed), 3000); const t = sine(n, () => 23).map(v => 0.6 + 0.4 * v); return norm(mul(mul(x, t), env(n, 0.05, 0.15, 1))); },
  scan: ({ dur = 1.2 } = {}) => { const n = N(dur); return norm(mul(sine(n, t => 600 + 900 * Math.abs(Math.sin(Math.PI * t / dur))), env(n, 0.05, 0.2, 1)).map(v => v * 0.6)); },
  shimmer: ({ dur = 0.6, seed = 29 } = {}) => { const n = N(dur); return norm(mul(biquadBP(noise(n, seed), t => 7000 - 3000 * t / dur, 5), env(n, 0.01, dur * 0.8))); },
  rain: ({ dur = 4, seed = 31 } = {}) => { const n = N(dur); const bed = lowpass(highpass(noise(n, seed), 400), 6000); const r = rng(seed + 5); for (let i = 0; i < n; i += 200 + Math.floor(Math.abs(r()) * 900)) for (let k = 0; k < 60 && i + k < n; k++) bed[i + k] += r() * Math.exp(-k / 9) * 0.8; return norm(mul(bed, env(n, 0.6, 0.8, 1))); },
  ocean: ({ dur = 8, seed = 37 } = {}) => { const n = N(dur); const b = lowpass(noise(n, seed), 500); const sw = sine(n, () => 0.11).map(v => 0.55 + 0.45 * v); return norm(mul(mul(b, sw), env(n, 1.5, 1.5, 1))); },
  wind: ({ dur = 6, seed = 41 } = {}) => { const n = N(dur); return norm(mul(biquadBP(noise(n, seed), t => 500 + 250 * Math.sin(t * 0.7), 1.5), env(n, 1, 1.2, 1))); },
  flow: ({ dur = 3, seed = 43 } = {}) => { const n = N(dur); return norm(mul(biquadBP(noise(n, seed), t => 700 + 300 * Math.sin(t * 2.3), 3), env(n, 0.4, 0.6, 1))); },
  horn: ({ dur = 1.6 } = {}) => { const n = N(dur); const a = new Float32Array(n); for (const h of [1, 2, 3, 4, 5]) { const s = sine(n, () => 98 * h); for (let i = 0; i < n; i++) a[i] += s[i] / h; } return norm(mul(lowpass(a, 900), env(n, 0.12, 0.4, 1))); },
  clack: ({ dur = 2.4, bpm = 160 } = {}) => { const n = N(dur); const a = new Float32Array(n); const step = N(60 / bpm); for (let i = 0, k = 0; i < n; i += (k++ % 2 ? step * 0.35 : step * 0.65) | 0) { const c = LIB.tick({ dur: 0.05 }); for (let j = 0; j < c.length && i + j < n; j++) a[i + j] += c[j]; } return norm(lowpass(a, 3000)); },
  arcs: ({ dur = 1.5 } = {}) => LIB.whoosh({ dur, dir: 'out', seed: 47 }),
  question: ({ dur = 0.5 } = {}) => { const n = N(dur); return norm(mul(sine(n, t => (t < dur / 2 ? 660 : 880)), env(n, 0.01, 0.15, 1))); }
};

const DEFAULT_GAIN = { whoosh: -13, swoosh: -14, zoom_zip: -22, pop: -17, tick: -24, ding: -16, check: -15, riser: -17, impact: -9, flag_flutter: -21, draw: -25, scan: -22, shimmer: -21, rain: -24, ocean: -28, wind: -28, flow: -27, horn: -16, clack: -20, arcs: -16, question: -18 };

/* event type → default cue(s) (relative to event start) */
export const EVENT_SFX = {
  pin: [{ name: 'pop' }], label: [{ name: 'pop', gain_db: -21 }], pulse_ring: [{ name: 'pop', gain_db: -20 }],
  route_draw: [{ name: 'draw', fit: true }], area_highlight: [{ name: 'shimmer' }], focus_lift: [{ name: 'shimmer', gain_db: -19 }],
  gauge: [{ name: 'scan', fit: true, max: 1.6 }], counter: [{ name: 'tick', repeat: 0.07, fit: true, max: 1.8 }],
  scan: [{ name: 'scan', fit: true }], rain: [{ name: 'rain', fit: true }], flow: [{ name: 'flow', fit: true }],
  icon_chain: [{ name: 'pop', per_item: true, gain_db: -20 }], split_cross_section: [{ name: 'swoosh' }, { name: 'swoosh', at_end: true, gain_db: -17 }],
  world_arcs: [{ name: 'arcs' }], country_flag_wave: [{ name: 'flag_flutter', fit: true }], arrow: [{ name: 'swoosh', gain_db: -19 }],
  measure: [{ name: 'zoom_zip' }], question_ring: [{ name: 'question' }], check_mark: [{ name: 'check' }], counter_end: [{ name: 'ding' }],
  object: [], badge: [{ name: 'pop', gain_db: -22 }], period_label: [{ name: 'pop', gain_db: -21 }]
};

function placeCue(buf, clip, t, gainDb) { const g = Math.pow(10, gainDb / 20); const i0 = Math.round(t * SR); for (let i = 0; i < clip.length; i++) { const k = i0 + i; if (k >= 0 && k < buf.length) buf[k] += clip[i] * g; } }

function loadFileClip(file) { const r = run('ffmpeg', ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', String(SR), '-'], { encoding: 'buffer' }); return new Float32Array(r.stdout.buffer, r.stdout.byteOffset, r.stdout.length / 4).slice(); }

/** Build cue list from resolved timeline (events + camera moves). */
export function buildCues(tl, project) {
  const cfg = project.sfx || {};
  if (cfg.enabled === false) return [];
  const cues = [];
  // camera moves → whoosh centered on the fastest part of the move
  const cam = tl.camera;
  for (let i = 1; i < cam.length; i++) {
    const a = cam[i - 1], b = cam[i];
    const t0 = a.t + (a.hold || 0), t1 = b.t; const d = t1 - t0; if (d <= 0.05) continue;
    const dz = Math.abs((b.zoom ?? a.zoom) - (a.zoom ?? 0));
    const dist = Math.hypot(b.center[0] - a.center[0], b.center[1] - a.center[1]) * Math.pow(2, Math.min(a.zoom, b.zoom)) / 360;
    if (b.sfx === false || (dz < 0.6 && dist < 0.25)) continue;
    const dur = Math.min(1.8, Math.max(0.45, d * 0.8));
    cues.push({ name: b.sfx?.name || 'whoosh', t: t0 + d / 2 - dur * 0.6, dur, dir: (b.zoom ?? 0) >= (a.zoom ?? 0) ? 'in' : 'out', gain_db: b.sfx?.gain_db ?? (dz > 2.5 ? -11 : -14), src: `camera→${b.id || i}` });
  }
  for (const e of tl.events) {
    if (e.sfx === false) continue;
    const list = e.sfx ? [].concat(e.sfx).map(s => typeof s === 'string' ? { name: s } : s) : (EVENT_SFX[e.type] || []);
    for (const s of list) {
      const t = e.t + (s.offset || 0) + (s.at_end ? e.dur : 0);
      if (s.per_item && e.params?.count) { const step = e.params.step || 0.12; for (let k = 0; k < e.params.count; k++) cues.push({ ...s, t: t + k * step, src: e.id }); continue; }
      if (s.repeat) { const end = t + Math.min(e.dur, s.max || 99); for (let x = t; x < end; x += s.repeat) cues.push({ ...s, t: x, src: e.id }); cues.push({ name: 'ding', t: end, gain_db: -18, src: e.id + ':end' }); continue; }
      cues.push({ ...s, t, dur: s.fit ? Math.min(e.dur, s.max || 99) : s.dur, src: e.id });
    }
    if (e.reveal) cues.push({ name: 'riser', t: e.t - 1.6, dur: 1.6, src: e.id + ':riser' }, { name: 'impact', t: e.t, src: e.id + ':hit', gain_db: -12 });
  }
  if (cfg.hook_impact !== false) { const first = tl.events.find(e => e.t < 5); cues.push({ name: 'impact', t: first ? first.t : 0.05, src: 'hook' }); }
  for (const a of cfg.ambience || []) cues.push({ name: a.name, t: a.from ?? 0, dur: (a.to ?? tl.duration) - (a.from ?? 0), gain_db: a.gain_db, src: 'ambience', file: a.file });
  for (const c of cfg.cues || []) cues.push({ ...c, src: c.src || 'manual' });
  return cues.sort((a, b) => a.t - b.t);
}

export function renderSfx(tl, project, projectDir, outFile) {
  const cues = buildCues(tl, project);
  const files = project.sfx?.files || {};
  const buf = new Float32Array(Math.ceil((tl.duration + 2) * SR));
  for (const c of cues) {
    let clip;
    const f = c.file || files[c.name]?.file;
    if (f) clip = loadFileClip(path.resolve(projectDir, f));
    else if (LIB[c.name]) clip = LIB[c.name]({ dur: c.dur, dir: c.dir, seed: Math.round(c.t * 1000) % 997 + 1 });
    else { warn(`ไม่รู้จักเสียง ${c.name}`); continue; }
    placeCue(buf, clip, c.t, (c.gain_db ?? files[c.name]?.gain_db ?? DEFAULT_GAIN[c.name] ?? -18) + (project.sfx?.master_db ?? 0));
  }
  // soft limiter
  for (let i = 0; i < buf.length; i++) buf[i] = Math.tanh(buf[i] * 1.2) / 1.2;
  writeWavF32(outFile, buf);
  writeJSON(outFile.replace(/\.wav$/, '.cues.json'), cues.map(c => ({ ...c, frame: Math.round(c.t * (project.meta.fps || 30)) })));
  log(`SFX: ${cues.length} คิว → ${path.basename(outFile)}`);
  return cues;
}

export function writeWavF32(file, f32) {
  ensureDir(path.dirname(file));
  const pcm = Buffer.alloc(f32.length * 2);
  for (let i = 0; i < f32.length; i++) pcm.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(f32[i] * 32767))), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8); h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, pcm]));
}

/** Export the whole library as individual WAVs (for audition / editing in a DAW). */
export function exportLibrary(dir) {
  ensureDir(dir);
  for (const [k, fn] of Object.entries(LIB)) writeWavF32(path.join(dir, `${k}.wav`), fn({}).map(v => v * Math.pow(10, (DEFAULT_GAIN[k] ?? -18) / 20 + 0.5)));
}

if (process.argv[1]?.endsWith('sfx.mjs')) {
  const a = parseArgs(process.argv.slice(2));
  if (a.library) { exportLibrary(a.library); log('exported', Object.keys(LIB).length, 'sounds →', a.library); }
}
