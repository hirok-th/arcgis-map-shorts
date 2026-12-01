// Project loading, validation and timing resolution.
import fs from 'node:fs';
import path from 'node:path';
import { readJSON, writeJSON, sha256, exists, warn } from './util.mjs';

export const EVENT_TYPES = [
  'pin', 'route_draw', 'pulse_ring', 'area_highlight', 'focus_lift', 'gauge', 'counter', 'scan',
  'rain', 'flow', 'icon_chain', 'split_cross_section', 'world_arcs', 'country_flag_wave',
  // supporting graphics seen in the reference language
  'label', 'arrow', 'measure', 'question_ring', 'object', 'badge', 'check_mark', 'period_label'
];

export const ASPECTS = { '9:16': [1080, 1920], '16:9': [1920, 1080] };

export function loadProject(projectDir) {
  const dir = path.resolve(projectDir);
  const p = path.join(dir, 'project.json');
  if (!exists(p)) throw new Error(`ไม่พบ ${p}`);
  const project = readJSON(p);
  const script = readJSON(path.join(dir, 'script.json'));
  const timeline = readJSON(path.join(dir, 'timeline.json'));
  const evidence = exists(path.join(dir, 'evidence.json')) ? readJSON(path.join(dir, 'evidence.json')) : { sources: [], claims: [] };
  return { dir, project, script, timeline, evidence };
}

export function applyCliOverrides(ctx, args) {
  const m = ctx.project.meta;
  if (args.duration) m.duration_s = Number(args.duration);
  if (args.aspect) m.aspect = String(args.aspect);
  if (args.tempo) ctx.project.voice.tempo = Number(args.tempo);
  if (args.fps) m.fps = Number(args.fps);
  const wh = ASPECTS[m.aspect] || ASPECTS['9:16'];
  m.width = wh[0]; m.height = wh[1];
  return ctx;
}

export function scriptText(script) { return script.lines.map(l => l.th).join('\n'); }
export function scriptHash(script) { return sha256(JSON.stringify(script.lines.map(l => [l.id, l.th, l.pause_after_ms ?? null, l.voice_tags ?? null]))); }

export function validate(ctx, { final = false } = {}) {
  const errs = [], warns = [];
  const { project, script, timeline, evidence } = ctx;
  const m = project.meta || {};
  if (!m.title) errs.push('meta.title ว่าง');
  if (!ASPECTS[m.aspect || '9:16']) errs.push(`aspect ไม่รองรับ: ${m.aspect}`);
  const dur = m.duration_s || 72;
  if (!((dur >= 70 && dur <= 75) || (dur >= 120 && dur <= 180) || m.allow_custom_duration)) warns.push(`duration ${dur}s อยู่นอกช่วงมาตรฐาน 70–75 หรือ 120–180`);
  if (!script.lines?.length) errs.push('script.json ไม่มีบท');
  const ids = new Set();
  for (const l of script.lines || []) {
    if (!l.id || ids.has(l.id)) errs.push(`line id ซ้ำ/ว่าง: ${l.id}`); ids.add(l.id);
    if (!l.th) errs.push(`${l.id}: ไม่มีข้อความไทย`);
    if (!l.pairs?.length) warns.push(`${l.id}: ไม่มี pairs ไทย–อังกฤษ (ซับอังกฤษจะไม่ไฮไลต์ตามความหมาย)`);
    else {
      const joined = l.pairs.map(p => p.th).join('');
      if (joined.replace(/\s/g, '') !== l.th.replace(/\s/g, '')) errs.push(`${l.id}: pairs.th รวมกันไม่ตรงกับ th`);
    }
  }
  const types = new Set();
  for (const e of timeline.events || []) {
    if (!EVENT_TYPES.includes(e.type)) errs.push(`event ${e.id}: type ไม่รู้จัก ${e.type}`);
    if (!e.at && e.t === undefined) errs.push(`event ${e.id}: ต้องมี at{line,phrase} หรือ t`);
    if (e.at && !ids.has(e.at.line)) errs.push(`event ${e.id}: at.line ${e.at.line} ไม่มีในบท`);
    types.add(e.type);
  }
  for (const k of timeline.camera || []) {
    if (typeof k.center === 'string') { if (!/^(place|country|geodata):/.test(k.center)) errs.push(`camera key ${k.id}: center อ้างอิงไม่ถูกต้อง ${k.center}`); }
    else if (!Array.isArray(k.center) || k.center.length !== 2) errs.push(`camera key ${k.id}: center ต้องเป็น [lon,lat] หรือ place:/country:/geodata:`);
    else if (Math.abs(k.center[0]) > 180 || Math.abs(k.center[1]) > 85) errs.push(`camera key ${k.id}: พิกัดเกินช่วง WGS84/WebMercator`);
  }
  for (const g of project.geodata || []) {
    for (const f of ['source_id', 'certainty']) if (!g[f]) warns.push(`geodata ${g.id}: ไม่มี ${f}`);
    if (g.source_id && !(evidence.sources || []).some(s => s.id === g.source_id)) warns.push(`geodata ${g.id}: source_id ${g.source_id} ไม่อยู่ใน evidence.json`);
  }
  for (const c of evidence.claims || []) if (!c.source_id) warns.push(`claim "${(c.text || '').slice(0, 30)}" ไม่มีแหล่งข้อมูล`);
  if (final) {
    if (!project.imagery?.terms_reviewed) errs.push('imagery.terms_reviewed=false — ต้องตรวจเงื่อนไข Esri Master License / Terms of Use ก่อน export');
    if (project.imagery?.mock_preview) errs.push('imagery.mock_preview=true — งานจริงต้องใช้ ArcGIS World Imagery');
  }
  return { errs, warns, types: [...types] };
}

/* ---------------- Timing ----------------
 * alignment.json (after tempo) = { tempo, lines:[{id, start, end, chars:[{c,s,e}]}], words:[...], source, provisional }
 * Every event/camera key with `at:{line, phrase, occurrence?, edge?:'start'|'end', offset?}` is resolved here.
 */
export function findPhrase(lineAl, phrase, occurrence = 1) {
  const text = lineAl.chars.map(c => c.c).join('');
  let idx = -1, from = 0;
  for (let i = 0; i < occurrence; i++) { idx = text.indexOf(phrase, from); if (idx < 0) break; from = idx + 1; }
  if (idx < 0) return null;
  const cs = lineAl.chars.slice(idx, idx + phrase.length).filter(c => c.s != null);
  if (!cs.length) return null;
  return { start: cs[0].s, end: cs[cs.length - 1].e };
}

export function resolveAt(at, alignment) {
  const L = alignment.lines.find(l => l.id === at.line);
  if (!L) throw new Error(`alignment ไม่มีบรรทัด ${at.line}`);
  let span = { start: L.start, end: L.end };
  if (at.phrase) {
    const f = findPhrase(L, at.phrase, at.occurrence || 1);
    if (!f) throw new Error(`หา "${at.phrase}" ใน ${at.line} ไม่เจอ`);
    span = f;
  }
  const t = (at.edge === 'end' ? span.end : span.start) + (at.offset || 0);
  return { t, span };
}

export function resolveTimeline(ctx, alignment) {
  const tl = structuredClone(ctx.timeline);
  const total = alignment.duration + (ctx.project.meta.tail_s ?? 1.2);
  for (const k of tl.camera) {
    if (k.at) { const r = resolveAt(k.at, alignment); k.t = r.t; }
  }
  tl.camera.sort((a, b) => a.t - b.t);
  for (const e of tl.events) {
    if (e.at) {
      const r = resolveAt(e.at, alignment);
      e.t = r.t; e.speech = r.span;
      if (e.dur === undefined && e.until) e.dur = Math.max(0.3, resolveAt(e.until, alignment).t - e.t);
    }
    if (e.dur === undefined) e.dur = 2.5;
  }
  // country flags driven by actual narration
  tl.events.push(...autoCountryFlags(ctx, alignment, tl));
  tl.events.sort((a, b) => a.t - b.t);
  tl.duration = Math.max(total, ...tl.events.map(e => e.t + 0.2));
  return tl;
}

/* country_flag_wave events from narration: appear when the name STARTS being spoken; re-mention
 * while visible extends; several countries open in spoken order. */
export function autoCountryFlags(ctx, alignment, tl) {
  const cfg = ctx.project.countries || [];
  const base = ctx.project.flag_defaults || {};
  const manual = new Set(tl.events.filter(e => e.type === 'country_flag_wave').map(e => e.params?.iso2));
  const hits = [];
  for (const c of cfg) {
    if (c.auto === false || manual.has(c.iso2)) continue;
    const names = [c.name_th, ...(c.aliases || [])].filter(Boolean).sort((a, b) => b.length - a.length);
    for (const L of alignment.lines) {
      const text = L.chars.map(x => x.c).join('');
      const taken = new Array(text.length).fill(false);
      for (const n of names) {
        let i = text.indexOf(n);
        while (i >= 0) {
          if (!taken.slice(i, i + n.length).some(Boolean)) {
            for (let k = i; k < i + n.length; k++) taken[k] = true;
            const cs = L.chars.slice(i, i + n.length).filter(x => x.s != null);
            if (cs.length) hits.push({ c, t: cs[0].s, end: cs[cs.length - 1].e, line: L.id, name: n });
          }
          i = text.indexOf(n, i + 1);
        }
      }
    }
  }
  hits.sort((a, b) => a.t - b.t);
  const out = [];
  const minDur = base.min_s ?? 1.5, maxDur = base.max_s ?? 2.5;
  for (const h of hits) {
    const open = out.find(e => e.params.iso2 === h.c.iso2 && h.t <= e.t + e.dur);
    if (open) { open.dur = Math.max(open.dur, h.t - open.t + clampDur(h, minDur, maxDur)); open.mentions.push(h.t); continue; }
    out.push({
      id: `flag_${h.c.iso2}_${out.length}`, type: 'country_flag_wave', t: h.t, dur: clampDur(h, minDur, maxDur),
      auto: true, mentions: [h.t], speech: { start: h.t, end: h.end, line: h.line, name: h.name },
      anchor: h.c.anchor, params: { iso2: h.c.iso2, name_th: h.c.name_th, flag: h.c.flag, period: h.c.period, mode: h.c.mode || base.mode || 'fill_country', geometry: h.c.geometry, fill_alpha: h.c.fill_alpha ?? base.fill_alpha, lift: h.c.focus_lift ?? false, slot: out.filter(e => h.t < e.t + e.dur).length }
    });
  }
  return out;
}
function clampDur(h, a, b) { return Math.min(b, Math.max(a, (h.end - h.t) + 1.4)); }

/* Provisional alignment for visual previews only (no audio). Clearly flagged. */
export function provisionalAlignment(script, wordsPerSec = 5.2) {
  let t = 0.25; const lines = [];
  const seg = new Intl.Segmenter('th', { granularity: 'word' });
  for (const l of script.lines) {
    const chars = []; const start = t;
    for (const s of seg.segment(l.th)) {
      const d = s.isWordLike ? 1 / wordsPerSec : 0.05;
      const n = s.segment.length;
      for (let i = 0; i < n; i++) chars.push({ c: s.segment[i], s: t + d * i / n, e: t + d * (i + 1) / n });
      t += d;
    }
    lines.push({ id: l.id, start, end: t, chars });
    t += (l.pause_after_ms ?? 280) / 1000;
  }
  return { provisional: true, source: 'PROVISIONAL — ไม่ได้มาจากเสียงจริง ใช้พรีวิวภาพเท่านั้น', tempo: 1, duration: t, lines };
}

export function saveResolved(ctx, tl) { writeJSON(path.join(ctx.dir, 'build', 'timeline.resolved.json'), tl); }
export { warn };
