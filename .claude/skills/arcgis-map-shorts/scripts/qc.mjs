// QC: stream checks, decoded frames at key moments, contact sheet, layout collisions, sync report.
import fs from 'node:fs';
import path from 'node:path';
import { readJSON, ensureDir, exists, run, log, fmtTime } from './lib/util.mjs';

export async function qc(projectDir, opt = {}) {
  const dir = path.resolve(projectDir), out = path.join(dir, 'output');
  const info = exists(path.join(out, 'render-info.json')) ? readJSON(path.join(out, 'render-info.json')) : {};
  const file = path.join(out, opt.file || info.file || 'final.mp4');
  const proj = readJSON(path.join(dir, 'project.json'));
  if (info.width) Object.assign(proj.meta, { width: info.width, height: info.height, aspect: info.aspect }); // size actually rendered (--aspect)
  const R = []; const ok = (k, v) => R.push(`- ✅ ${k}: ${v}`), bad = (k, v) => R.push(`- ❌ ${k}: ${v}`), note = (k, v) => R.push(`- ⚠️ ${k}: ${v}`);
  if (!exists(file)) { bad('ไฟล์วิดีโอ', 'ไม่พบ ' + file); return finish(); }
  const pr = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]).stdout);
  const v = pr.streams.find(s => s.codec_type === 'video'), au = pr.streams.find(s => s.codec_type === 'audio');
  const dur = +pr.format.duration;
  (v?.codec_name === 'h264' ? ok : bad)('วิดีโอ', `${v?.codec_name} ${v?.width}×${v?.height} ${v?.r_frame_rate} ${v?.pix_fmt}`);
  (v?.width === proj.meta.width && v?.height === proj.meta.height ? ok : bad)('ขนาดเฟรม', `${v?.width}×${v?.height} (ต้องการ ${proj.meta.width}×${proj.meta.height})`);
  (au?.codec_name === 'aac' ? ok : info.preview ? note : bad)('เสียง', au ? `${au.codec_name} ${au.sample_rate}Hz ${au.channels}ch` : 'ไม่มีแทร็กเสียง');
  const want = proj.meta.duration_s; const inRange = (dur >= 70 && dur <= 75.5) || (dur >= 120 && dur <= 180.5);
  (inRange ? ok : note)('ความยาว', `${dur.toFixed(2)}s (เป้าหมาย ${want}s; มาตรฐาน 70–75 หรือ 120–180)`);
  (info.map_mode === 'arcgis' ? ok : bad)('แหล่งภาพ', info.map_mode === 'arcgis' ? `ArcGIS World Imagery · เครดิตในเฟรม: ${info.credit}` : `ภาพจำลอง (${info.status?.mockReason || ''}) — ใช้เป็นพรีวิวเท่านั้น`);
  if (info.status?.tileTimeouts) note('tile timeout', `${info.status.tileTimeouts} เฟรมรอ tile เกินเวลา — ตรวจเฟรมว่ามีภาพเบลอ/ว่างหรือไม่`);
  (info.alignment && !info.alignment.provisional ? ok : note)('ซิงก์ซับ/อีเวนต์', info.alignment?.provisional ? 'timing ชั่วคราว (ไม่มีเสียงจริง)' : `จาก ElevenLabs character timestamps @ ${info.alignment?.tempo}× · ฟังตรวจแล้ว: ${info.alignment?.reviewed ? 'ใช่' : 'ยัง'}`);
  if (proj.imagery?.terms_reviewed) ok('เงื่อนไขภาพ', 'ผู้ใช้ตรวจ Esri terms แล้ว'); else note('เงื่อนไขภาพ', 'ยังไม่ได้ยืนยัน imagery.terms_reviewed');
  // loudness
  if (au) {
    const ln = run('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { allowFail: true }).stderr;
    const I = ln.match(/I:\s+(-?[\d.]+) LUFS(?![\s\S]*I:)/); const TP = ln.match(/Peak:\s+(-?[\d.]+) dBFS(?![\s\S]*Peak:)/);
    if (I) ((+I[1] > -20 && +I[1] < -11) ? ok : note)('ความดัง', `${I[1]} LUFS integrated, true peak ${TP?.[1]} dBFS`);
  }
  // empty/uncovered map area: the renderer background is pure black, so any black band at the frame edge
  // means the map did not fill the view (tilt, blur fringe, split offset, missing tiles)
  {
    const sw = 108, sh = Math.round(108 * v.height / v.width);
    const raw = run('ffmpeg', ['-v', 'error', '-i', file, '-vf', `fps=10,scale=${sw}:${sh}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' }).stdout;
    const fsz = sw * sh * 3, n = Math.floor(raw.length / fsz), gaps = [];
    for (let f = 0; f < n; f++) {
      const o = f * fsz; let blk = 0, tot = 0;
      const chk = (x, y) => { const i = o + (y * sw + x) * 3; tot++; if (raw[i] + raw[i + 1] + raw[i + 2] < 24) blk++; };
      for (let x = 0; x < sw; x++) for (const y of [0, 1, sh - 2, sh - 1]) chk(x, y);
      for (let y = 0; y < sh; y++) for (const x of [0, 1, sw - 2, sw - 1]) chk(x, y);
      if (blk / tot > 0.04) gaps.push(`${(f / 10).toFixed(1)}s(${Math.round(100 * blk / tot)}%)`);
    }
    (gaps.length ? bad : ok)('แผนที่เต็มเฟรม', gaps.length ? `พบขอบว่าง ${gaps.length}/${n} ช่วง เช่น ${gaps.slice(0, 8).join(', ')}` : `ไม่มีขอบว่าง (${n} จุดตรวจ ทุก 0.1 s)`);
  }
  // layout collisions (labels vs captions/credit/buttons)
  const lay = path.join(dir, 'build', 'layout.jsonl');
  const pages = exists(path.join(dir, 'build', 'captions.pages.json')) ? readJSON(path.join(dir, 'build', 'captions.pages.json')) : null;
  if (exists(lay) && pages) {
    const cap = pages.safe_rect; let hits = 0, frames = 0; const ex = [];
    for (const line of fs.readFileSync(lay, 'utf8').split('\n')) {
      if (!line) continue; frames++; const f = JSON.parse(line);
      const capOn = pages.pages.some(p => f.t >= p.start && f.t <= p.showEnd);
      for (const l of f.layout) if (capOn && ['label', 'flag', 'object'].includes(l.kind) && l.rect && l.rect[0] < cap[2] && l.rect[2] > cap[0] && l.rect[1] < cap[3] && l.rect[3] > cap[1]) { hits++; if (ex.length < 5) ex.push(`${fmtTime(f.t)} ${l.kind}:${l.id}`); }
    }
    (hits ? note : ok)('ป้ายชนพื้นที่ซับ', hits ? `${hits} ครั้ง เช่น ${ex.join(', ')}` : `ไม่ชน (${frames} เฟรม)`);
  }
  // frames at key moments → contact sheet
  const tl = exists(path.join(dir, 'build', 'timeline.resolved.json')) ? readJSON(path.join(dir, 'build', 'timeline.resolved.json')) : null;
  const qdir = ensureDir(path.join(out, 'qc'));
  for (const f of fs.readdirSync(qdir)) if (f.endsWith('.jpg')) fs.unlinkSync(path.join(qdir, f));
  let times = [0.5, 2.5, 4.5];
  if (tl) times.push(...tl.events.map(e => e.t + Math.min(0.8, e.dur / 2)), ...tl.events.filter(e => e.type === 'country_flag_wave').flatMap(e => [e.t + 0.4, e.t + 0.6, e.t + 0.8]));
  if (pages) times.push(...pages.pages.slice(0, 6).flatMap(p => p.chunks.slice(0, 2).map(c => (c.s + c.e) / 2)));
  times = [...new Set(times.filter(t => t < dur - 0.05).map(t => +t.toFixed(2)))].sort((a, b) => a - b).slice(0, 48);
  times.forEach((t, i) => run('ffmpeg', ['-y', '-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-q:v', '3', path.join(qdir, `f${String(i).padStart(3, '0')}.jpg`)], { allowFail: true }));
  fs.writeFileSync(path.join(qdir, 'index.txt'), times.map((t, i) => `f${String(i).padStart(3, '0')}.jpg\t${t.toFixed(2)}s`).join('\n'), 'utf8');
  const cols = proj.meta.width > proj.meta.height ? 4 : 6, rows = Math.ceil(times.length / cols);
  run('ffmpeg', ['-y', '-v', 'error', '-start_number', '0', '-i', path.join(qdir, 'f%03d.jpg'), '-vf', `scale=${proj.meta.width > proj.meta.height ? 480 : 270}:-1,tile=${cols}x${rows}:padding=6:color=black`, '-frames:v', '1', path.join(out, 'contact-sheet.jpg')], { allowFail: true });
  if (!exists(path.join(out, 'contact-sheet.jpg'))) run('ffmpeg', ['-y', '-v', 'error', '-i', file, '-vf', `fps=${(times.length / dur).toFixed(3)},scale=270:-1,tile=${cols}x${rows}`, '-frames:v', '1', path.join(out, 'contact-sheet.jpg')], { allowFail: true });
  ok('เฟรมตรวจ', `${times.length} เฟรม → output/qc/, output/contact-sheet.jpg`);
  for (const f of ['captions.bilingual.ass', 'captions.th.srt', 'captions.en.srt']) (exists(path.join(out, f)) ? ok : bad)(f, exists(path.join(out, f)) ? 'มี' : 'ไม่มี');
  R.push('', '### ยังต้องตรวจด้วยตา/หู', '- ดูเฟรมใน output/qc บนจอมือถือ: สระ/วรรณยุกต์ไทย, ขอบดำตอนเปลี่ยนสี, ป้ายชนไอคอน/เครดิต', '- ฟังไฟล์สุดท้าย: ชื่อสถานที่ ตัวเลข หน่วย วรรณยุกต์ จังหวะเว้นก่อนเฉลย และ SFX ไม่กลบเสียงพากย์');
  return finish();
  function finish() {
    const txt = `# QC — ${path.basename(file)}\n\n${info.preview ? '**สถานะ: PREVIEW (ไม่ใช่ไฟล์ส่งงานจริง)**\n\n' : ''}${R.join('\n')}\n`;
    fs.writeFileSync(path.join(ensureDir(out), 'qc-report.md'), txt, 'utf8'); log('QC → output/qc-report.md'); console.log(txt); return R;
  }
}
