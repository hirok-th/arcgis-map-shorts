// Bilingual (TH over EN) captions synced to the FINAL narration alignment.
// Output: captions.bilingual.ass (white text, ALWAYS black outline, cyan highlight per spoken chunk),
//         captions.th.srt, captions.en.srt, build/captions.pages.json
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs, readJSON, writeJSON, ensureDir, log, warn } from './lib/util.mjs';
import { loadProject, applyCliOverrides } from './lib/project.mjs';

const THAI_MARK = /[ัิ-ฺ็-๎]/; // above/below vowels & tone marks (zero advance)

export function captionStyle(project, aspect) {
  const c = project.captions || {};
  const portrait = aspect !== '16:9';
  const d = portrait
    ? { th_size: 66, en_size: 55, th_y: 1330, gap: 24, max_w: 820, th_outline: 5.5, en_outline: 4.5 }
    : { th_size: 54, en_size: 45, th_y: 900, gap: 18, max_w: 1400, th_outline: 4.5, en_outline: 3.8 };
  const o = { ...d, ...(portrait ? c.portrait : c.landscape) };
  return {
    ...o,
    th_font: c.th_font || 'Kanit SemiBold', en_font: c.en_font || 'Noto Sans SemiBold',
    base: c.base_color || '#FFFFFF', highlight: c.highlight_color || '#22E6F0',
    en_highlight: c.en_highlight_color || c.highlight_color || '#22E6F0', outline: '#000000',
    bilingual: c.bilingual !== false, max_th_chars: c.max_th_chars || (portrait ? 24 : 40), max_en_chars: c.max_en_chars || (portrait ? 36 : 60)
  };
}

const assColor = hex => { const h = hex.replace('#', ''); return `&H00${h.slice(4, 6)}${h.slice(2, 4)}${h.slice(0, 2)}&`.toUpperCase(); };
const assEsc = s => s.replace(/\\/g, '\\\\').replace(/\{/g, '｛').replace(/\}/g, '｝').replace(/\n/g, ' ');
const assTime = t => { t = Math.max(0, t); const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60; return `${h}:${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`; };
const srtTime = t => { t = Math.max(0, t); const ms = Math.round(t * 1000); const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
export const visibleLen = s => [...s].filter(ch => !THAI_MARK.test(ch)).length;

/** Thai highlight chunks: word segmentation (keeps vowels/tone marks attached), number+unit kept together. */
export function thaiChunks(text, from, to) {
  const seg = new Intl.Segmenter('th', { granularity: 'word' });
  const raw = [...seg.segment(text.slice(from, to))].map(s => ({ a: from + s.index, b: from + s.index + s.segment.length, w: s.isWordLike, s: s.segment }));
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const r = raw[i];
    if (!r.w) { if (out.length) out.at(-1).b = r.b; continue; } // attach spaces/punct to previous
    const last = out.at(-1);
    const isNum = /^[\d.,]+$/.test(r.s);
    // number + unit read together ("1,200 กิโลเมตร") → one highlight unit
    if (last && last.num && !isNum && /^\s*$/.test(text.slice(last.bWord, r.a))) { last.b = r.b; last.bWord = r.b; last.num = false; continue; }
    out.push({ a: r.a, b: r.b, bWord: r.b, num: isNum });
  }
  return out;
}

function mapPairs(line, L) {
  // char offsets of each pair inside line.th (whitespace tolerant)
  const th = line.th; let p = 0; const res = [];
  for (const pr of line.pairs || [{ th, en: line.en || '' }]) {
    while (p < th.length && /\s/.test(th[p]) && !/^\s/.test(pr.th)) p++;
    const a = p; let k = 0;
    while (k < pr.th.length && p < th.length) { if (/\s/.test(pr.th[k]) && th[p] !== pr.th[k]) { k++; continue; } p++; k++; }
    res.push({ ...pr, a, b: p });
  }
  const timeOf = (a, b) => { const cs = L.chars.slice(a, b).filter(c => c.c.trim() && c.s != null); return cs.length ? { s: cs[0].s, e: cs.at(-1).e } : null; };
  for (const r of res) Object.assign(r, timeOf(r.a, r.b) || { s: null, e: null });
  return { res, timeOf };
}

export function buildPages(ctx, alignment, st) {
  const pages = [];
  for (const line of ctx.script.lines) {
    const L = alignment.lines.find(l => l.id === line.id);
    if (!L) { warn(`alignment ไม่มี ${line.id}`); continue; }
    const { res: pairs, timeOf } = mapPairs(line, L);
    // group pairs into pages that fit on screen
    let cur = [];
    const flush = () => { if (cur.length) pages.push({ line: line.id, pairs: cur }); cur = []; };
    for (const pr of pairs) {
      const thLen = visibleLen(cur.map(x => x.th).join('') + pr.th);
      const enLen = (cur.map(x => x.en).join(' ') + ' ' + (pr.en || '')).trim().length;
      if (cur.length && (thLen > st.max_th_chars || enLen > st.max_en_chars || pr.page_break)) flush();
      cur.push(pr);
    }
    flush();
    for (const pg of pages.filter(p => p.line === line.id && !p.done)) {
      pg.done = true;
      pg.th = pg.pairs.map(p => line.th.slice(p.a, p.b)).join('').trim();
      pg.enParts = orderEn(pg.pairs, line.en_order, pairs);
      pg.en = pg.enParts.map(p => p.en).filter(Boolean).join(' ').replace(/\s+([,.;:!?])/g, '$1');
      pg.start = Math.min(...pg.pairs.map(p => p.s ?? Infinity));
      pg.end = Math.max(...pg.pairs.map(p => p.e ?? -Infinity));
      pg.chunks = [];
      const a0 = pg.pairs[0].a, b0 = pg.pairs.at(-1).b;
      for (const pr of pg.pairs) for (const ch of thaiChunks(line.th, pr.a, pr.b)) {
        const t = timeOf(ch.a, ch.b); if (!t) continue;
        pg.chunks.push({ a: ch.a - a0, b: ch.b - a0, s: t.s, e: t.e, pair: pg.pairs.indexOf(pr) });
      }
      pg.thFull = line.th.slice(a0, b0);
    }
  }
  pages.forEach((p, i) => { delete p.done; const nx = pages[i + 1]; p.showEnd = nx ? Math.min(nx.start, p.end + 0.6) : p.end + 0.8; if (nx && nx.start - p.end < 0.25) p.showEnd = nx.start; });
  return pages;
}
function orderEn(pagePairs, enOrder, allPairs) {
  if (!enOrder) return pagePairs.map((p, i) => ({ en: p.en, pair: i }));
  const idx = enOrder.map(i => allPairs[i]).filter(p => pagePairs.includes(p));
  return idx.map(p => ({ en: p.en, pair: pagePairs.indexOf(p) }));
}

export function buildASS(pages, st, W, H) {
  const cx = W / 2;
  const head = `[Script Info]
; arcgis-map-shorts bilingual captions — TH (Kanit SemiBold) over EN; black outline always on
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 0
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: TH,${st.th_font},${st.th_size},${assColor(st.base)},${assColor(st.highlight)},${assColor(st.outline)},&H64000000&,0,0,0,0,100,100,0,0,1,${st.th_outline},0,2,${(W - st.max_w) / 2},${(W - st.max_w) / 2},10,222
Style: EN,${st.en_font},${st.en_size},${assColor(st.base)},${assColor(st.en_highlight)},${assColor(st.outline)},&H64000000&,0,0,0,0,100,100,0,0,1,${st.en_outline},0,8,${(W - st.max_w) / 2},${(W - st.max_w) / 2},10,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const ev = [];
  const hl = c => `{\\1c${assColor(c)}\\3c${assColor(st.outline)}}`;
  const base = `{\\1c${assColor(st.base)}\\3c${assColor(st.outline)}}`;
  for (const pg of pages) {
    // boundaries: page start, every chunk start/end, page end
    const cuts = new Set([pg.start, pg.showEnd]);
    for (const c of pg.chunks) { cuts.add(c.s); cuts.add(c.e); }
    const ts = [...cuts].filter(t => t >= pg.start && t <= pg.showEnd).sort((a, b) => a - b);
    for (let i = 0; i < ts.length - 1; i++) {
      const t0 = ts[i], t1 = ts[i + 1]; if (t1 - t0 < 0.005) continue;
      const mid = (t0 + t1) / 2;
      const act = pg.chunks.find(c => mid >= c.s && mid < c.e);
      let th;
      if (act) th = assEsc(pg.thFull.slice(0, act.a)) + hl(st.highlight) + assEsc(pg.thFull.slice(act.a, act.b)) + base + assEsc(pg.thFull.slice(act.b));
      else th = assEsc(pg.thFull);
      ev.push(`Dialogue: 1,${assTime(t0)},${assTime(t1)},TH,,0,0,0,,{\\an2\\pos(${cx},${st.th_y})}${base}${th.trim()}`);
      if (st.bilingual && pg.en) {
        const parts = pg.enParts.map(p => {
          const on = act && p.pair === act.pair && p.en;
          return on ? hl(st.en_highlight) + assEsc(p.en) + base : assEsc(p.en || '');
        }).filter(Boolean).join(' ');
        ev.push(`Dialogue: 0,${assTime(t0)},${assTime(t1)},EN,,0,0,0,,{\\an8\\pos(${cx},${st.th_y + st.gap})}${base}${parts.replace(/\s+([,.;:!?])/g, '$1')}`);
      }
    }
  }
  return head + ev.join('\n') + '\n';
}

export function buildSRT(pages, key) {
  return pages.filter(p => p[key]).map((p, i) => `${i + 1}\n${srtTime(p.start)} --> ${srtTime(p.showEnd)}\n${p[key]}\n`).join('\n');
}

export function makeCaptions(projectDir, args = {}) {
  const ctx = applyCliOverrides(loadProject(projectDir), args);
  const { width: W, height: H, aspect } = ctx.project.meta;
  const alPath = args.alignment || path.join(ctx.dir, 'audio', 'alignment.json');
  const alignment = readJSON(alPath);
  const st = captionStyle(ctx.project, aspect);
  const pages = buildPages(ctx, alignment, st);
  const out = ensureDir(path.join(ctx.dir, 'output'));
  fs.writeFileSync(path.join(out, 'captions.bilingual.ass'), '﻿' + buildASS(pages, st, W, H), 'utf8');
  fs.writeFileSync(path.join(out, 'captions.th.srt'), buildSRT(pages, 'th'), 'utf8');
  fs.writeFileSync(path.join(out, 'captions.en.srt'), buildSRT(pages, 'en'), 'utf8');
  const thTop = st.th_y - st.th_size * 2.4, enBottom = st.th_y + st.gap + st.en_size * 2.4;
  writeJSON(path.join(ctx.dir, 'build', 'captions.pages.json'), { provisional: !!alignment.provisional, safe_rect: [(W - st.max_w) / 2, thTop, (W + st.max_w) / 2, enBottom], style: st, pages });
  log(`ซับ: ${pages.length} หน้า → output/captions.bilingual.ass, captions.th.srt, captions.en.srt${alignment.provisional ? ' (PROVISIONAL — ยังไม่ได้ซิงก์กับเสียงจริง)' : ''}`);
  return { pages, st };
}

if (process.argv[1]?.endsWith('captions.mjs')) {
  const a = parseArgs(process.argv.slice(2));
  try { makeCaptions(a._[0], a); } catch (e) { console.error(e.message); process.exit(1); }
}
