#!/usr/bin/env node
// arcgis-map-shorts CLI
//   new      <dir> [--title "..."] [--aspect 9:16|16:9] [--duration 72]
//   check    [dir] [--live]
//   plan     <dir> [--no-stills]                      → output/plan.md + storyboard stills (provisional timing)
//   voice    <dir> [--audition] [--tempo 1.30] [--force] [--lines L2,L5]
//   review   <dir> [--approve]                        → output/review.html (listen & mark words), approve after listening
//   captions <dir>
//   sfx      <dir>
//   render   <dir> [--preview] [--from s --to s] [--stills 1.5,8,20] [--mock]
//   produce  <dir> [--duration N] [--aspect 9:16|16:9] [--tempo 1.30|1.35] [--allow-unreviewed]
//   qc       <dir>
//   memory                                            ความจำช่อง (ดู scripts/memory.mjs สำหรับคำสั่งแก้ไข)
import fs from 'node:fs';
import path from 'node:path';
import { SKILL_DIR, parseArgs, readJSON, writeJSON, ensureDir, exists, log, warn, fmtTime, run, ffprobeDuration } from './lib/util.mjs';
import { loadProject, applyCliOverrides, validate, resolveTimeline, provisionalAlignment, scriptHash, EVENT_TYPES } from './lib/project.mjs';
import { makeCaptions } from './captions.mjs';
import { renderSfx } from './sfx.mjs';
import { resolveRefs, browserConfig, openRenderer, renderStills, renderVideo, mux } from './render.mjs';
import { qc } from './qc.mjs';
import { loadMemory, applyToProject, logEpisode, similarEpisodes, summary as memorySummary } from './memory.mjs';

const a = parseArgs(process.argv.slice(2));
const [cmd, dirArg] = a._;
const dir = dirArg ? path.resolve(dirArg) : null;

function copyDir(src, dst) { ensureDir(dst); for (const f of fs.readdirSync(src)) { const s = path.join(src, f), d = path.join(dst, f); fs.statSync(s).isDirectory() ? copyDir(s, d) : fs.copyFileSync(s, d); } }

function getAlignment(ctx, { requireReal = false } = {}) {
  const f = path.join(ctx.dir, 'audio', 'alignment.json');
  if (exists(f)) {
    const al = readJSON(f);
    if (al.script_hash && al.script_hash !== scriptHash(ctx.script)) {
      if (requireReal) throw new Error('บทถูกแก้หลังสร้างเสียง (script hash ไม่ตรง) — รัน voice ใหม่');
      warn('script hash ไม่ตรงกับเสียง — ใช้ timing ชั่วคราว');
      return provisionalAlignment(ctx.script);
    }
    return al;
  }
  if (requireReal) throw new Error('ยังไม่มีเสียงพากย์ (audio/alignment.json) — รัน voice ก่อน');
  return provisionalAlignment(ctx.script);
}

function prepare(ctx, alignment) {
  ensureDir(path.join(ctx.dir, 'build'));
  if (alignment.provisional) writeJSON(path.join(ctx.dir, 'build', 'alignment.provisional.json'), alignment);
  const { st } = makeCaptions(ctx.dir, { ...a, alignment: alignment.provisional ? path.join(ctx.dir, 'build', 'alignment.provisional.json') : undefined, aspect: ctx.project.meta.aspect, duration: ctx.project.meta.duration_s });
  const tl = resolveRefs(ctx, resolveTimeline(ctx, alignment));
  writeJSON(path.join(ctx.dir, 'build', 'timeline.resolved.json'), tl);
  const pages = readJSON(path.join(ctx.dir, 'build', 'captions.pages.json'));
  return { tl, st, captionRect: pages.safe_rect };
}

async function cmdPlan() {
  const ctx = applyCliOverrides(loadProject(dir), a);
  const v = validate(ctx);
  const alignment = getAlignment(ctx);
  const { tl, captionRect } = prepare(ctx, alignment);
  const P = ctx.project, m = P.meta;
  const L = [];
  L.push(`# แผนคลิป: ${m.title}`, '', `- หัวข้อ: ${m.topic || ''}`, `- สัดส่วน ${m.aspect} · ${m.width}×${m.height} · ${m.fps} fps · เป้าหมาย ${m.duration_s}s · timing ${alignment.provisional ? '**ชั่วคราว (ยังไม่มีเสียงจริง)**' : `จากเสียงจริง @ ${alignment.tempo}×`}`, `- เสียง: ${P.voice.voice_name} (${P.voice.voice_id}) model ${P.voice.model_id} tempo ${P.voice.tempo}×`, '');
  const mem = loadMemory();
  if (mem) {
    const sim = similarEpisodes(mem, `${m.title} ${m.topic || ''}`, (P.countries || []).map(c => c.name_th)).filter(r => r.ep.project !== ctx.dir);
    L.push('## ความจำช่อง', '', `- ความจำ: \`${mem.dir}\` · ตอนก่อนหน้า ${(mem.episodes.episodes || []).length} ตอน`,
      sim.length ? `- ⚠️ หัวข้อคล้ายตอนเดิม: ${sim.slice(0, 3).map(r => `"${r.ep.title}" (${r.ep.date}, คล้าย ${(r.score * 100) | 0}%)`).join(', ')} — เปลี่ยนมุมเล่า หรืออ้างถึงตอนเดิม` : '- ✅ ไม่ซ้ำกับตอนเดิม',
      ...mem.prefs.split('\n').filter(l => /^\s*[-*]/.test(l)).map(l => `- กฎช่อง: ${l.replace(/^\s*[-*]\s*/, '')}`), '');
  } else L.push('## ความจำช่อง', '', '- ยังไม่มี — `node scripts/memory.mjs init --dir <โฟลเดอร์>`', '');
  L.push('## ฮุก (5 วินาทีแรก)', '', `> ${ctx.script.lines[0]?.th}`, `> _${ctx.script.lines[0]?.en || ''}_`, '');
  L.push('## บท (ไทย / อังกฤษ)', '', '| id | ไทย | English | หยุดหลัง (ms) |', '|---|---|---|---|');
  for (const l of ctx.script.lines) L.push(`| ${l.id} | ${l.th} | ${l.en || (l.pairs || []).map(p => p.en).join(' ')} | ${l.pause_after_ms ?? 260} |`);
  L.push('', '## สตอรีบอร์ด (เรียงตามเวลา)', '', '| เวลา | อีเวนต์ | ประเภท | จุดยึด | คำพากย์ที่ผูก | SFX |', '|---|---|---|---|---|---|');
  for (const e of tl.events) L.push(`| ${fmtTime(e.t)}–${fmtTime(e.t + e.dur)} | ${e.id} | ${e.type} | ${e.anchor ? e.anchor.map(x => x.toFixed(4)).join(', ') : '-'} | ${e.at ? `${e.at.line}: "${e.at.phrase || ''}"` : e.speech?.name ? `ชื่อประเทศ "${e.speech.name}"` : '-'} | ${e.sfx === false ? 'ปิด' : e.sfx ? JSON.stringify(e.sfx) : 'ค่าเริ่มต้น'} |`);
  L.push('', '## แผนกล้อง (keyframes แยกจากอีเวนต์)', '', '| เวลา | id | center [lon,lat] | zoom | rotation | tilt | hold | ease |', '|---|---|---|---|---|---|---|---|');
  for (const k of tl.camera) L.push(`| ${fmtTime(k.t)} | ${k.id || ''} | ${k.center.map(x => x.toFixed(4)).join(', ')} | ${k.zoom} | ${k.rotation || 0} | ${k.tilt || 0} | ${k.hold || 0} | ${k.ease || 'inOutCubic'} |`);
  L.push('', '## พิกัดและข้อมูลภูมิศาสตร์', '', '| id | ชนิด | แหล่ง | หน่วย | วันที่ | ความแน่ชัด |', '|---|---|---|---|---|---|');
  for (const g of P.geodata || []) L.push(`| ${g.id} | ${g.type} | ${g.source_id || '❗'} | ${g.units || '-'} | ${g.date || '-'} | ${g.certainty || '❗'} |`);
  for (const p of P.places || []) L.push(`| ${p.id} | place ${p.name_th || ''} | ${p.source_id || '❗'} | - | - | ${p.certainty || '-'} |`);
  L.push('', '## วัตถุที่ต้องวาด (มุมบน + มุมข้าง แสงหลักบนเยื้องซ้าย)', '');
  for (const [id, o] of Object.entries(P.objects || {})) L.push(`- **${id}** — ${o.description || ''} · top: \`${o.top || '❗ยังไม่มี'}\` · side: \`${o.side || '❗ยังไม่มี'}\` · การเคลื่อน: ${JSON.stringify(o.motion || {})}`);
  L.push('', '## แหล่งข้อมูล', '');
  for (const s of ctx.evidence.sources || []) L.push(`- [${s.id}] ${s.title} — ${s.url} (เข้าถึง ${s.accessed || '?'})`);
  for (const c of ctx.evidence.claims || []) L.push(`  - ข้อความ: "${c.text}" → ${c.source_id} · ${c.value ?? ''} ${c.units ?? ''} · ${c.certainty || ''}`);
  L.push('', '## ซับ (ฉบับร่าง)', '', `- ไทยแถวบน Kanit SemiBold / อังกฤษแถวล่าง Noto Sans SemiBold · ขาว + ขอบดำตลอด · ไฮไลต์ #22E6F0`, `- พื้นที่ซับ (px): ${captionRect.map(Math.round).join(', ')} — ป้ายบนแผนที่จะหลบพื้นที่นี้`, '');
  L.push('## ตรวจสอบ', '', ...v.errs.map(x => `- ❌ ${x}`), ...v.warns.map(x => `- ⚠️ ${x}`), v.errs.length + v.warns.length ? '' : '- ✅ ผ่าน', '');
  const out = ensureDir(path.join(ctx.dir, 'output'));
  if (!a['no-stills']) {
    const times = [...new Set([0.3, ...tl.camera.map(k => k.t + (k.hold || 0) / 2), ...tl.events.map(e => e.t + Math.min(e.dur * 0.6, 1.4))].map(t => +Math.min(t, tl.duration - 0.05).toFixed(2)))].sort((x, y) => x - y).slice(0, a.max_stills ? +a.max_stills : 18);
    const cfg = browserConfig(ctx, tl, { captionRect, mock: a.mock, previewStamp: 'STORYBOARD · timing ชั่วคราว' });
    const R = await openRenderer(ctx, cfg);
    log(`โหมดแผนที่: ${R.info.mode}${R.info.status.mockReason ? ' — ' + R.info.status.mockReason : ''}`);
    const st = await renderStills(R, times, path.join(out, 'storyboard'), 'sb');
    await R.close();
    L.push('## ภาพสตอรีบอร์ด', '', ...st.map(s => `- ${fmtTime(s.t)} → \`output/storyboard/${path.basename(s.file)}\``));
    if (R.logs.length) L.push('', '<details><summary>browser log</summary>', '', ...R.logs.slice(0, 30).map(x => '    ' + x), '</details>');
  }
  fs.writeFileSync(path.join(out, 'plan.md'), L.join('\n'), 'utf8');
  if (mem) { const ep = logEpisode(mem, ctx.dir); log(`ความจำช่อง: บันทึกตอน ${ep.id} [${ep.status}]`); }
  log('แผน → output/plan.md');
  if (v.errs.length) { console.error(v.errs.join('\n')); process.exitCode = 1; }
}

function cmdReview() {
  const ctx = loadProject(dir);
  const alf = path.join(ctx.dir, 'audio', 'alignment.json');
  if (!exists(alf)) throw new Error('ยังไม่มีเสียง');
  const al = readJSON(alf);
  if (a.approve) { al.reviewed = true; al.reviewed_at = new Date().toISOString(); writeJSON(alf, al); log('บันทึก: ฟังเสียงและตรวจเวลาคำแล้ว (alignment.reviewed=true)'); return; }
  const seg = new Intl.Segmenter('th', { granularity: 'word' });
  const watch = new Set(ctx.project.voice?.pronunciation_watch || []);
  const rows = [];
  for (const L of al.lines) {
    const text = L.chars.map(c => c.c).join('');
    for (const s of seg.segment(text)) {
      if (!s.isWordLike) continue;
      const cs = L.chars.slice(s.index, s.index + s.segment.length).filter(c => c.c.trim());
      if (!cs.length) continue;
      rows.push({ line: L.id, w: s.segment, s: cs[0].s, e: cs.at(-1).e, hard: watch.has(s.segment) || /\d/.test(s.segment) });
    }
  }
  const html = `<!doctype html><meta charset="utf-8"><title>ตรวจเสียงพากย์</title>
<style>body{font-family:Kanit,system-ui;background:#0f1722;color:#eef;margin:24px}button{font:inherit;margin:2px;padding:4px 8px;border-radius:6px;border:1px solid #345;background:#1b2838;color:#fff;cursor:pointer}.hard{border-color:#FFD46F;color:#FFD46F}.L{margin:14px 0}small{color:#89a}</style>
<h2>ตรวจเสียงพากย์ @ ${al.tempo}× — คลิกคำเพื่อฟังช่วงเวลาที่ใช้ไฮไลต์</h2>
<p><small>คำสีทอง = คำออกเสียงยาก/ตัวเลข/หน่วย ฟังให้ครบ · ถ้าเวลาคลาด ให้ใส่ใน audio/alignment.overrides.json: [{"line":"L3","phrase":"คำ","shift_start":-0.05,"shift_end":0.04}] แล้วรัน voice อีกครั้ง (ใช้แคช ไม่เสียเครดิต) · ฟังครบแล้วรัน <code>amp.mjs review &lt;dir&gt; --approve</code></small></p>
<audio id=a controls src="../audio/narration.wav" style="width:100%"></audio>
${al.lines.map(L => `<div class=L><b>${L.id}</b> <small>${L.start.toFixed(2)}–${L.end.toFixed(2)}s</small><br>${rows.filter(r => r.line === L.id).map(r => `<button class="${r.hard ? 'hard' : ''}" onclick="p(${r.s.toFixed(3)},${r.e.toFixed(3)})" title="${r.s.toFixed(2)}–${r.e.toFixed(2)}">${r.w}</button>`).join('')}</div>`).join('')}
<script>const A=document.getElementById('a');let stop=0;function p(s,e){A.currentTime=Math.max(0,s-0.04);stop=e+0.06;A.play()}A.ontimeupdate=()=>{if(stop&&A.currentTime>=stop){A.pause();stop=0}}</script>`;
  fs.writeFileSync(path.join(ensureDir(path.join(ctx.dir, 'output')), 'review.html'), html, 'utf8');
  log(`หน้าตรวจเสียง → output/review.html (${rows.length} คำ, คำเฝ้าระวัง ${rows.filter(r => r.hard).length})`);
}

async function cmdRender({ final = false } = {}) {
  const ctx = applyCliOverrides(loadProject(dir), a);
  const v = validate(ctx, { final });
  v.warns.forEach(w => warn(w));
  if (v.errs.length) throw new Error('ตรวจโปรเจกต์ไม่ผ่าน:\n- ' + v.errs.join('\n- '));
  let alignment = getAlignment(ctx, { requireReal: final });
  if (final && !alignment.reviewed && !a['allow-unreviewed']) { cmdReview(); throw new Error('ยังไม่ได้ฟังตรวจเสียง — เปิด output/review.html ฟังคำยาก/จังหวะ แล้วรัน review --approve (หรือ --allow-unreviewed เพื่อเรนเดอร์ที่ติดป้ายว่าไม่ได้ตรวจ)'); }
  const { tl, captionRect } = prepare(ctx, alignment);
  const build = ensureDir(path.join(ctx.dir, 'build')), out = ensureDir(path.join(ctx.dir, 'output'));
  const sfxFile = path.join(build, 'sfx.wav');
  renderSfx(tl, ctx.project, ctx.dir, sfxFile);
  const preview = !final || alignment.provisional;
  const stamp = preview ? (alignment.provisional ? 'PREVIEW · ไม่มีเสียงพากย์จริง · timing ชั่วคราว' : 'PREVIEW') : (final && !alignment.reviewed ? 'เสียงยังไม่ผ่านการฟังตรวจ' : null);
  const cfg = browserConfig(ctx, tl, { captionRect, mock: a.mock, previewStamp: stamp });
  const R = await openRenderer(ctx, cfg);
  log(`โหมดแผนที่: ${R.info.mode}${R.info.status.mockReason ? ' — ' + R.info.status.mockReason : ''} · เครดิต: ${R.info.credit}`);
  if (final && R.info.mode !== 'arcgis') { await R.close(); throw new Error(`ArcGIS World Imagery โหลดไม่ได้ (${R.info.status.mockReason}) — ไม่ส่งออกงานจริงด้วยภาพจำลอง`); }
  try {
    if (a.stills) { const st = await renderStills(R, String(a.stills).split(',').map(Number), path.join(out, 'stills')); log(`stills: ${st.length}`); return; }
    const from = a.from ? +a.from : 0, to = a.to ? Math.min(+a.to, tl.duration) : tl.duration;
    const vid = path.join(build, 'video.noaudio.mp4');
    await renderVideo(R, cfg, vid, { from, to, layoutLog: path.join(build, 'layout.jsonl') });
    const narr = !alignment.provisional ? path.join(ctx.dir, 'audio', 'narration.wav') : null;
    const name = preview ? 'preview.mp4' : (ctx.project.meta.output_name || 'final.mp4');
    let narrIn = narr, sfxIn = sfxFile;
    if (from > 0) { // partial render: trim audio to the same window
      if (narr) { narrIn = path.join(build, 'narr.part.wav'); run('ffmpeg', ['-y', '-v', 'error', '-ss', String(from), '-t', String(to - from), '-i', narr, narrIn]); }
      sfxIn = path.join(build, 'sfx.part.wav'); run('ffmpeg', ['-y', '-v', 'error', '-ss', String(from), '-t', String(to - from), '-i', sfxFile, sfxIn]);
    }
    const assFile = path.join(out, 'captions.bilingual.ass');
    let assUse = assFile;
    if (from > 0) { assUse = path.join(build, 'captions.part.ass'); run('ffmpeg', ['-y', '-v', 'error', '-itsoffset', String(-from), '-i', assFile, assUse]); }
    mux(ctx, { video: vid, narration: narrIn, sfx: sfxIn, music: ctx.project.music?.file ? { file: path.resolve(ctx.dir, ctx.project.music.file), gain_db: ctx.project.music.gain_db } : null, ass: assUse, out: path.join(out, name), preview });
    writeJSON(path.join(out, 'render-info.json'), { file: name, preview, width: ctx.project.meta.width, height: ctx.project.meta.height, aspect: ctx.project.meta.aspect, map_mode: R.info.mode, credit: R.info.credit, status: R.info.status, alignment: { provisional: !!alignment.provisional, tempo: alignment.tempo, reviewed: !!alignment.reviewed, audio_sha256: alignment.audio_sha256 }, browser_log: R.logs.slice(0, 50), range: [from, to], rendered: new Date().toISOString() });
    if (!preview || a.bundle) bundleProject(ctx);
    if (final && !preview) { const mem = loadMemory(); if (mem) { const ep = logEpisode(mem, ctx.dir, { status: 'produced' }); log(`ความจำช่อง: ตอน ${ep.id} → produced`); } }
    await qc(ctx.dir, { file: name });
  } finally { await R.close(); }
}

function bundleProject(ctx) {
  const dst = ensureDir(path.join(ctx.dir, 'output', 'editable-project'));
  for (const f of ['project.json', 'script.json', 'timeline.json', 'evidence.json']) if (exists(path.join(ctx.dir, f))) fs.copyFileSync(path.join(ctx.dir, f), path.join(dst, f));
  for (const d of ['assets', 'data']) if (exists(path.join(ctx.dir, d))) copyDir(path.join(ctx.dir, d), path.join(dst, d));
  ensureDir(path.join(dst, 'audio'));
  for (const f of ['alignment.json', 'alignment.raw.json', 'narration.wav', 'narration.raw.wav']) if (exists(path.join(ctx.dir, 'audio', f))) fs.copyFileSync(path.join(ctx.dir, 'audio', f), path.join(dst, 'audio', f));
  for (const f of ['timeline.resolved.json', 'sfx.cues.json']) if (exists(path.join(ctx.dir, 'build', f))) fs.copyFileSync(path.join(ctx.dir, 'build', f), path.join(dst, f));
  log('โปรเจกต์แก้ไขได้ → output/editable-project/');
}

async function main() {
  switch (cmd) {
    case 'new': {
      if (!dir) throw new Error('ระบุโฟลเดอร์โปรเจกต์');
      if (exists(path.join(dir, 'project.json')) && !a.force) throw new Error(`${dir} มีโปรเจกต์อยู่แล้ว`);
      copyDir(path.join(SKILL_DIR, 'templates', 'project'), dir);
      const p = readJSON(path.join(dir, 'project.json'));
      if (a.title) p.meta.title = a.title; if (a.topic) p.meta.topic = a.topic;
      if (a.aspect) p.meta.aspect = a.aspect; if (a.duration) p.meta.duration_s = +a.duration; if (a.tempo) p.voice.tempo = +a.tempo;
      p.meta.created = new Date().toISOString().slice(0, 10);
      writeJSON(path.join(dir, 'project.json'), p);
      log(`สร้างโปรเจกต์ว่าง → ${dir}`);
      {
        const mem = loadMemory();
        if (mem) {
          applyToProject(mem, dir); log(`ใช้ค่าจากความจำช่อง (${mem.dir})`);
          const sim = similarEpisodes(mem, `${a.title || ''} ${a.topic || ''}`);
          if (sim.length) console.log('⚠️ หัวข้อคล้ายตอนเดิม:\n' + sim.slice(0, 5).map(r => `- ${r.ep.date} "${r.ep.title}" คล้าย ${(r.score * 100) | 0}%`).join('\n'));
        }
      }
      break;
    }
    case 'check': { const { checkEnv } = await import('./check-env.mjs'); await checkEnv(dir, !!a.live); break; }
    case 'plan': await cmdPlan(); break;
    case 'voice': { const { synthesize } = await import('./voice.mjs'); await synthesize(dir, a); cmdReview(); break; }
    case 'review': cmdReview(); break;
    case 'captions': { const ctx = applyCliOverrides(loadProject(dir), a); prepare(ctx, getAlignment(ctx)); break; }
    case 'sfx': { const ctx = applyCliOverrides(loadProject(dir), a); const { tl } = prepare(ctx, getAlignment(ctx)); renderSfx(tl, ctx.project, ctx.dir, path.join(ctx.dir, 'build', 'sfx.wav')); break; }
    case 'render': await cmdRender({ final: false }); break;
    case 'produce': {
      const ctx = applyCliOverrides(loadProject(dir), a);
      if (a.duration || a.aspect || a.tempo) writeJSON(path.join(ctx.dir, 'project.json'), ctx.project);
      // check every gate BEFORE spending voice credits
      const pre = validate(ctx, { final: !!process.env.ELEVENLABS_API_KEY });
      if (pre.errs.length) throw new Error('ตรวจโปรเจกต์ไม่ผ่าน (ยังไม่ได้เรียก ElevenLabs):\n- ' + pre.errs.join('\n- '));
      if (process.env.ELEVENLABS_API_KEY) {
        const al = exists(path.join(ctx.dir, 'audio', 'alignment.json')) ? readJSON(path.join(ctx.dir, 'audio', 'alignment.json')) : null;
        if (!al || al.script_hash !== scriptHash(ctx.script) || Math.abs((al.tempo || 0) - ctx.project.voice.tempo) > 1e-6) {
          const { synthesize } = await import('./voice.mjs'); await synthesize(dir, a);
        }
        await cmdRender({ final: true });
      } else { warn('ไม่มี ELEVENLABS_API_KEY → เรนเดอร์ได้เฉพาะ PREVIEW (ภาพ + SFX, ไม่มีเสียงพากย์)'); await cmdRender({ final: false }); }
      break;
    }
    case 'qc': await qc(dir, a); break;
    case 'memory': console.log(memorySummary(loadMemory())); break;
    case 'events': console.log(EVENT_TYPES.join('\n')); break;
    default: console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter(l => l.startsWith('//')).join('\n'));
  }
}
main().catch(e => { console.error('\n❌ ' + e.message); process.exit(1); });
