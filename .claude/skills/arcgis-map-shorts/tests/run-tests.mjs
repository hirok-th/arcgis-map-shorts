// Automated tests on MOCK data. node tests/run-tests.mjs [--no-browser] [--mock-map]
// Writes tests/out/test-report.md and visual sheets for human review.
import fs from 'node:fs';
import path from 'node:path';
import { SKILL_DIR, ensureDir, readJSON, run, parseArgs } from '../scripts/lib/util.mjs';
import { loadProject, resolveTimeline, provisionalAlignment, validate, autoCountryFlags } from '../scripts/lib/project.mjs';
import { buildPages, buildASS, captionStyle } from '../scripts/captions.mjs';
import { buildCues } from '../scripts/sfx.mjs';
import { resolveRefs, browserConfig, openRenderer } from '../scripts/render.mjs';

const args = parseArgs(process.argv.slice(2));
const FIX = path.join(SKILL_DIR, 'tests', 'fixtures', 'mock-project');
const OUT = ensureDir(path.join(SKILL_DIR, 'tests', 'out'));
const results = [];
const T = (name, pass, detail = '') => { results.push({ name, pass, detail }); console.log(`${pass ? '✅' : '❌'} ${name}${detail ? ' — ' + detail : ''}`); };

const ctx = loadProject(FIX);
ctx.project.meta.width = 1080; ctx.project.meta.height = 1920;
const v = validate(ctx); T('validate mock project', v.errs.length === 0, v.errs.join('; '));
const al = provisionalAlignment(ctx.script);

/* ---- captions ---- */
{
  const st = captionStyle(ctx.project, '9:16');
  const pages = buildPages(ctx, al, st);
  const ass = buildASS(pages, st, 1080, 1920);
  const dl = ass.split('\n').filter(l => l.startsWith('Dialogue:'));
  T('captions: every dialogue keeps black outline colour', dl.every(l => l.includes('\\3c&H00000000&')), `${dl.length} dialogues`);
  T('captions: outline width > 0 in both styles', /Style: TH,[^\n]*,1,5\.5,0,2/.test(ass) && /Style: EN,[^\n]*,1,4\.5,0,8/.test(ass));
  T('captions: EN font ~15–20% smaller than TH', (() => { const r = st.en_size / st.th_size; return r >= 0.8 && r <= 0.85; })(), `${st.en_size}/${st.th_size}`);
  // monotonic, non-overlapping highlights; EN highlight follows the meaning pair of the Thai chunk
  let ok = true, enOk = true;
  for (const p of pages) for (let i = 1; i < p.chunks.length; i++) if (p.chunks[i].s < p.chunks[i - 1].s) ok = false;
  const hl = '{\\1c&H00F0E622&';
  for (const l of dl) { const n = l.split(hl).length - 1; if (n > 1) ok = false; }
  // L6 has en_order [2,1,0,3]: English shows "About 12 boats like this every year use the same route." and highlights "About 12" when Thai says "ราว 12 ลำ"
  const p6 = pages.find(p => p.line === 'L6');
  const c12 = p6.chunks.find(c => p6.thFull.slice(c.a, c.b).includes('12'));
  const at = (c12.s + c12.e) / 2;
  const enLine = dl.find(l => l.includes(',EN,') && tIn(l, at));
  const HL = '\\1c&H00F0E622&\\3c&H00000000&}';
  enOk = !!enLine && enLine.includes(HL + 'About 12{') && !enLine.includes(HL + 'boats') && !enLine.includes(HL + 'every');
  T('captions: Thai chunk highlight order + one highlight per row', ok);
  T('captions: EN highlight follows meaning when word order differs (en_order)', enOk, enLine ? enLine.slice(enLine.indexOf('}{')) : 'no line');
  const numUnit = pages.filter(p => p.line === 'L1').some(pg => pg.chunks.some(c => pg.thFull.slice(c.a, c.b).trim() === '420 กิโลเมตร'));
  T('captions: number + unit highlighted as one unit', numUnit);
  fs.writeFileSync(path.join(OUT, 'captions.test.ass'), '﻿' + ass, 'utf8');
  // render a few caption frames on a mid-grey/satellite-like background to inspect Thai marks + outline
  const fontsDir = path.join(SKILL_DIR, 'assets', 'fonts');
  const times = [p6.chunks[0].s + 0.02, at, pages[0].chunks[1].s + 0.02];
  const imgs = times.map((t, i) => { const f = path.join(OUT, `cap_${i}.png`); run('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', `color=c=0x3d5a3a:s=1080x1920:d=${(t + 0.2).toFixed(2)}`, '-vf', `ass=captions.test.ass:fontsdir=${path.relative(OUT, fontsDir).replace(/\\/g, '/')}`, '-ss', t.toFixed(3), '-frames:v', '1', path.basename(f)], { cwd: OUT }); return f; });
  run('ffmpeg', ['-y', '-v', 'error', ...imgs.flatMap(f => ['-i', path.basename(f)]), '-filter_complex', `${imgs.map((_, i) => `[${i}]crop=1080:420:0:1150[c${i}]`).join(';')};${imgs.map((_, i) => `[c${i}]`).join('')}vstack=${imgs.length}`, 'captions-sheet.png'], { cwd: OUT });
  T('captions: rendered with libass (visual sheet)', fs.existsSync(path.join(OUT, 'captions-sheet.png')), 'tests/out/captions-sheet.png');
}
function tIn(line, t) { const m = line.match(/Dialogue: \d+,([\d:.]+),([\d:.]+)/); const s = x => { const [h, mm, ss] = x.split(':'); return +h * 3600 + +mm * 60 + +ss; }; return s(m[1]) <= t && t < s(m[2]); }

/* ---- timeline / flags / sfx ---- */
const tl = resolveRefs(ctx, resolveTimeline(ctx, al));
{
  const flags = tl.events.filter(e => e.type === 'country_flag_wave');
  const th = flags.find(f => f.params.iso2 === 'TH'), vn = flags.find(f => f.params.iso2 === 'VN');
  const L2 = al.lines.find(l => l.id === 'L2'); const txt = L2.chars.map(c => c.c).join(''); const i = txt.indexOf('ไทย');
  T('flags: appear exactly when the country name starts being spoken', th && Math.abs(th.t - L2.chars[i].s) < 1e-9, `TH at ${th?.t.toFixed(3)}s`);
  T('flags: duration 1.5–2.5 s', flags.every(f => f.dur >= 1.5 && f.dur <= 2.5 || f.mentions.length > 1), flags.map(f => `${f.params.iso2}:${f.dur.toFixed(2)}`).join(' '));
  T('flags: several countries open in spoken order', flags.map(f => f.params.iso2).join(',') === 'TH,KH,VN', flags.map(f => f.params.iso2).join(','));
  // re-mention while visible extends
  const fake = { lines: [{ id: 'X', start: 0, end: 3, chars: [...'ไทยและไทย'].map((c, k) => ({ c, s: k * 0.12, e: (k + 1) * 0.12 })) }] };
  const ext = autoCountryFlags({ project: { countries: [{ iso2: 'TH', name_th: 'ไทย' }] } }, fake, { events: [] });
  T('flags: repeated name while visible extends one flag', ext.length === 1 && ext[0].mentions.length === 2, `events=${ext.length} mentions=${ext[0]?.mentions.length}`);
  const cues = buildCues(tl, ctx.project);
  const exact = tl.events.filter(e => (e.type === 'pin' || e.type === 'check_mark')).every(e => cues.some(c => c.src === e.id && Math.abs(c.t - e.t) < 1e-9));
  T('sfx: event cues land on the event start (sample-exact)', exact, `${cues.length} cues`);
  T('sfx: split transition has in + out swoosh', cues.filter(c => c.src === 'split').length === 2);
  T('sfx: camera moves get whooshes', cues.some(c => c.src.startsWith('camera')));
  T('events: camera keyframes separate from object events', Array.isArray(tl.camera) && tl.camera.every(k => !k.type));
  const required = ['pin', 'route_draw', 'pulse_ring', 'area_highlight', 'focus_lift', 'gauge', 'counter', 'scan', 'rain', 'flow', 'icon_chain', 'split_cross_section', 'world_arcs', 'country_flag_wave'];
  const have = new Set(tl.events.map(e => e.type));
  T('events: mock uses all 14 required types', required.every(r => have.has(r)), required.filter(r => !have.has(r)).join(','));
}

/* ---- browser tests ---- */
if (!args['no-browser']) {
  const cfg = browserConfig(ctx, tl, { captionRect: [130, 1170, 950, 1500], mock: !!args['mock-map'] });
  const R = await openRenderer(ctx, cfg);
  const mode = R.info.mode;
  T(`browser: renderer up (${mode})`, true, R.info.status.mockReason || R.info.credit);
  const page = R.page;
  // 1) projection vs ArcGIS view.toScreen while zooming/rotating
  const proj = await page.evaluate(async () => {
    const A = window.AMS, S = A.S; const pts = [[100.88, 12.66], [104.4, 10.15], [102.0, 11.0], [100.5, 13.75]];
    const cams = [{ lon: 102.2, lat: 11.4, zoom: 6.6, rotation: 0 }, { lon: 100.9, lat: 12.6, zoom: 9.37, rotation: 0 }, { lon: 100.9, lat: 12.6, zoom: 12.81, rotation: 0 }, { lon: 101.5, lat: 12.0, zoom: 8.2, rotation: 25 }];
    let max = 0; const rows = [];
    for (const c of cams) {
      S.cam = { ...c, tilt: 0 };
      if (S.mode === 'arcgis') { await S.view.goTo({ center: [c.lon, c.lat], scale: A.zoomToScale(c.zoom), rotation: c.rotation }, { animate: false }); await new Promise(r => setTimeout(r, 400)); }
      for (const p of pts) {
        const mine = A.planePt(p[0], p[1]);
        if (S.mode !== 'arcgis') continue;
        const q = S.view.center.clone(); q.longitude = p[0]; q.latitude = p[1]; const sp = S.view.toScreen(q);
        const d = Math.hypot(mine[0] - sp.x, mine[1] - sp.y); max = Math.max(max, d); rows.push([c.zoom, c.rotation, d.toFixed(3)]);
      }
    }
    return { max, rows, mode: S.mode };
  });
  if (proj.mode === 'arcgis') T('projection: overlay coords == ArcGIS toScreen at zoom 6.6→12.8 and rotation 25°', proj.max < 1.0, `max error ${proj.max.toFixed(3)} px`);
  else T('projection: ArcGIS comparison', false, 'ArcGIS not loaded — run again online');
  // anchor stays on its coordinate across a zoom
  const anchor = await page.evaluate(async () => { const A = window.AMS; const out = []; for (const t of [0.6, 1.0, 1.4, 1.8]) { const r = await A.renderFrame(t); const L = r.layout.find(l => l.kind === 'object'); const p = A.screenPt(100.88, 12.66); out.push({ t, zoom: r.cam.zoom.toFixed(2), obj: L ? [(L.rect[0] + L.rect[2]) / 2, (L.rect[1] + L.rect[3]) / 2] : null, p }); } return out; });
  T('anchor: object centre follows its coordinate during zoom', anchor.every(a => a.obj && Math.hypot(a.obj[0] - a.p[0], a.obj[1] - a.p[1]) < 1.5), anchor.map(a => `z${a.zoom}`).join(' '));
  // 1b) tilted (มุมกด) view: plane covers the frame and upright HUD items sit on the tilted map coordinate
  {
    const tk = tl.camera.find(k => k.tilt); const tt = tk.t + 0.3;
    const pre = await page.evaluate(async (t) => { const A = window.AMS, S = A.S; S._keepT = S.tl.events; S.tl.events = []; const r = await A.renderFrame(t);
      const O = S.ctxO; const pts = [[103.2, 10.6], [102.0, 11.6], [104.4, 9.9]]; O.fillStyle = '#ff00ff'; const want = [];
      for (const p of pts) { const q = A.planePt(...p); O.beginPath(); O.arc(q[0], q[1], 5, 0, 7); O.fill(); want.push(A.screenPt(...p)); }
      return { want, tilt: r.cam.tilt }; }, tt);
    const shot = await page.screenshot({ type: 'png', path: path.join(OUT, 'tilt_check.png') });
    const found = await page.evaluate(async (b64, want) => { const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data; let topDark = 0; for (let X = 0; X < c.width; X += 8) { const i = (2 * c.width + X) * 4; if (d[i] + d[i + 1] + d[i + 2] < 30) topDark++; }
      return { errs: want.map(w => { let sx = 0, sy = 0, n = 0; for (let y = Math.max(0, w[1] - 25 | 0); y < Math.min(c.height, w[1] + 25); y++) for (let X = Math.max(0, w[0] - 25 | 0); X < Math.min(c.width, w[0] + 25); X++) { const i = (y * c.width + X) * 4; if (d[i] > 200 && d[i + 1] < 60 && d[i + 2] > 200) { sx += X; sy += y; n++; } } return n ? Math.hypot(sx / n - w[0], sy / n - w[1]) : 99; }), topDark }; }, Buffer.from(shot).toString('base64'), pre.want);
    await page.evaluate(() => { const S = window.AMS.S; S.tl.events = S._keepT; });
    T(`tilt ${pre.tilt.toFixed(0)}°: upright items match tilted map coords and no empty band at top`, found.errs.every(e => e < 2) && found.topDark < 5, `errors px ${found.errs.map(e => e.toFixed(2)).join(', ')} · dark top samples ${found.topDark}`);
  }
  // 1c) map always fills the frame: fastest camera moves (motion blur), tilt, split — renderer bg is pure black
  {
    const times = await page.evaluate(() => { const A = window.AMS, S = A.S, ks = S.tl.camera; const out = [];
      for (let i = 1; i < ks.length; i++) { const t0 = ks[i - 1].t + (ks[i - 1].hold || 0), t1 = ks[i].t; if (t1 > t0) out.push((t0 + t1) / 2, t0 + (t1 - t0) * 0.3); }
      const sp = S.tl.events.find(e => e.type === 'split_cross_section'); if (sp) out.push(sp.t + 0.2, sp.t + 1.5, sp.t + sp.dur + 0.2);
      return out; });
    let worst = 0, worstT = 0, maxBlur = 0;
    for (const t of times) {
      const r = await page.evaluate(async tt => { const A = window.AMS, S = A.S; S._k2 = S._k2 || S.tl.events; S.tl.events = []; const x = await A.renderFrame(tt); S.tl.events = S._k2; return x; }, t);
      maxBlur = Math.max(maxBlur, ...r.blur);
      const shot = await page.screenshot({ type: 'png' });
      const frac = await page.evaluate(async b64 => { const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data;
        let blk = 0, tot = 0; const chk = (X, Y) => { const i = (Y * c.width + X) * 4; tot++; if (d[i] + d[i + 1] + d[i + 2] < 24) blk++; };
        for (let X = 0; X < c.width; X += 3) for (const Y of [0, 3, c.height - 4, c.height - 1]) chk(X, Y); for (let Y = 0; Y < c.height; Y += 3) for (const X of [0, 3, c.width - 4, c.width - 1]) chk(X, Y); return blk / tot; }, Buffer.from(shot).toString('base64'));
      if (frac > worst) { worst = frac; worstT = t; }
    }
    T('map fills the frame during fast moves (motion blur), tilt and split', worst < 0.01, `${times.length} frames, worst black edge ${(worst * 100).toFixed(2)}% at ${worstT.toFixed(2)}s, max blur σ ${maxBlur.toFixed(1)}px`);
  }
  // 2) focus_lift lifts only the highlighted area; map plane untouched
  const lift = await page.evaluate(async () => {
    const A = window.AMS, S = A.S; const ev = S.tl.events.find(e => e.type === 'focus_lift'); const keep = S.tl.events; S.tl.events = [ev];
    const t = ev.t + 1.0; await A.renderFrame(t);
    const O = S.ctxO.getImageData(0, 0, S.W, S.H).data;
    let bb = [1e9, 1e9, -1e9, -1e9]; for (const c of ev.geom.coordinates[0]) { const p = A.planePt(c[0], c[1]); bb = [Math.min(bb[0], p[0]), Math.min(bb[1], p[1]), Math.max(bb[2], p[0]), Math.max(bb[3], p[1])]; }
    const m = 40; let outside = 0, inside = 0;
    for (let y = 0; y < S.H; y += 2) for (let x = 0; x < S.W; x += 2) { const a = O[(y * S.W + x) * 4 + 3]; if (!a) continue; if (x < bb[0] - m || x > bb[2] + m || y < bb[1] - m - 30 || y > bb[3] + m) outside++; else inside++; }
    const tf = S.world.style.transform; const L = S.layout.find(l => l.kind === 'focus_lift');
    S.tl.events = keep; return { outside, inside, tf, lift: L?.lift };
  });
  T('focus_lift: lift 12–24 px, only inside highlighted area, map plane not transformed', lift.outside === 0 && lift.inside > 100 && lift.lift >= 12 && lift.lift <= 24 && !/rotateX/.test(lift.tf), JSON.stringify(lift));
  // 3b) flag waving INSIDE the country boundary on the map (default mode fill_country, no pole)
  const fill = await page.evaluate(async () => {
    const A = window.AMS, S = A.S; const ev = S.tl.events.find(e => e.type === 'country_flag_wave' && e.params.iso2 === 'TH'); const keep = S.tl.events; S.tl.events = [ev];
    const sums = [], west = [], east = []; let outside = 0, inside = 0, mode = ev.params.mode;
    for (let k = 0; k < 3; k++) {
      await A.renderFrame(ev.t + 0.6 + k * 0.12);
      const L = S.layout.find(l => l.kind === 'flag_fill'); if (!L) return { missing: true, mode };
      const d = S.ctxO.getImageData(0, 0, S.W, S.H).data; let s = 0;
      for (let y = 0; y < S.H; y += 3) for (let x = 0; x < S.W; x += 3) { const i = (y * S.W + x) * 4; if (!d[i + 3]) continue; const inBox = x >= L.rect[0] - 20 && x <= L.rect[2] + 20 && y >= L.rect[1] - 20 && y <= L.rect[3] + 20; inBox ? inside++ : outside++; s += d[i] + d[i + 2] * 3; }
      sums.push(s);
      const col = x => { let c = 0; const xx = Math.min(S.W - 1, Math.max(0, Math.round(x))); for (let y = Math.max(0, Math.round(L.rect[1])); y < Math.min(S.H, L.rect[3]); y += 2) { const q = (y * S.W + xx) * 4; c += d[q] * 3 + d[q + 1] * 5 + d[q + 2] * 7; } return c; };
      west.push(col(L.rect[0] + (L.rect[2] - L.rect[0]) * 0.08)); east.push(col(L.rect[0] + (L.rect[2] - L.rect[0]) * 0.9));
    }
    const rng = a => Math.max(...a) - Math.min(...a); S.tl.events = keep; return { mode, outside, inside, moving: new Set(sums).size === sums.length, hoistΔ: rng(west), flyΔ: rng(east) };
  });
  T('flag on map: waving flag fills the country boundary when named (no pole), fly side waves more than hoist side', !fill.missing && fill.mode === 'fill_country' && fill.flyΔ > fill.hoistΔ && fill.outside === 0 && fill.inside > 2000 && fill.moving, JSON.stringify(fill));
  // 4) visual sheets: object top vs side, flag frames, split, lift, all events
  const shots = [];
  const snap = async (t, name, only) => { await page.evaluate(async (tt, ids) => { const A = window.AMS, S = A.S; S._keep = S._keep || S.tl.events; S.tl.events = ids ? S._keep.filter(e => ids.includes(e.id) || ids.includes(e.type)) : S._keep; await A.renderFrame(tt); }, t, only || null); const f = path.join(OUT, name + '.png'); await page.screenshot({ path: f }); shots.push(f); };
  const ev = id => tl.events.find(e => e.id === id || e.type === id);
  await snap(ev('route').t + 3.5, 'v1_object_top_on_route', ['route', 'boat_start']);
  await snap(ev('split').t + 2.8, 'v2_object_side_cross_section', ['split']);
  await snap(ev('lift_island').t + 1.0, 'v3_focus_lift', ['lift_island']);
  const fl = tl.events.find(e => e.type === 'country_flag_wave' && e.params.iso2 === 'TH');
  for (let k = 0; k < 4; k++) await snap(fl.t + 0.45 + k * 0.1, `v4_flag_f${k}`, [fl.id]);
  await snap(ev('rain').t + 1.5, 'v5_rain_flow_arrow', ['rain', 'flow', 'arrow_vn']);
  await snap(ev('chain').t + 2.0, 'v6_icon_chain_arcs', ['chain', 'arcs']);
  await snap(ev('gauge_tide').t + 1.6, 'v7_gauge', ['gauge_tide']);
  await page.evaluate(() => { const S = window.AMS.S; if (S._keep) S.tl.events = S._keep; });
  await R.close();
  const sheet = (files, name) => run('ffmpeg', ['-y', '-v', 'error', ...files.flatMap(f => ['-i', f]), '-filter_complex', `${files.map((_, i) => `[${i}]scale=360:-1[s${i}]`).join(';')};${files.map((_, i) => `[s${i}]`).join('')}hstack=${files.length}`, path.join(OUT, name)]);
  sheet(shots.filter(f => /v[1237]_/.test(f)), 'sheet-objects-lift-gauge.png');
  sheet(shots.filter(f => /v4_/.test(f)), 'sheet-flag-frames.png');
  sheet(shots.filter(f => /v[56]_/.test(f)), 'sheet-rain-flow-chain.png');
  T('visual sheets written', true, 'tests/out/sheet-*.png');
  if (R.logs.length) fs.writeFileSync(path.join(OUT, 'browser.log'), R.logs.join('\n'));
}

const pass = results.filter(r => r.pass).length;
fs.writeFileSync(path.join(OUT, 'test-report.md'), `# arcgis-map-shorts — test report (${new Date().toISOString()})\n\nข้อมูลจำลอง (mock) · ${pass}/${results.length} ผ่าน\n\n${results.map(r => `- ${r.pass ? '✅' : '❌'} ${r.name}${r.detail ? ` — ${r.detail}` : ''}`).join('\n')}\n\n## ยังไม่ได้ทดสอบในรอบนี้ (ต้องทดสอบขณะผลิต)\n- เสียง ElevenLabs จริง + การฟังตรวจคำยาก/จังหวะ (ทดสอบด้วย timing ชั่วคราว)\n- ซิงก์ซับกับเสียงจริงหลัง atempo 1.30×/1.35×\n- 16:9 แบบเต็มคลิป\n`, 'utf8');
console.log(`\n${pass}/${results.length} passed → tests/out/test-report.md`);
process.exit(pass === results.length ? 0 : 1);
