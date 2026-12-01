// Environment checker — reports what is ready and what blocks production. Read-only except --live probes.
//   node scripts/check-env.mjs [projectDir] [--live]   (--live: ArcGIS metadata + ElevenLabs voice lookup, no credits used)
import fs from 'node:fs';
import path from 'node:path';
import { SKILL_DIR, ASSETS, which, run, exists, findBrowser, parseArgs, readJSON } from './lib/util.mjs';

const ITEM = '10df2279f9684e4a9f6a7f08febac2a9';
const rows = [];
const ok = (k, v) => rows.push(['✅', k, v]);
const bad = (k, v) => rows.push(['❌', k, v]);
const meh = (k, v) => rows.push(['⚠️', k, v]);

export async function checkEnv(projectDir, live = false) {
  const nodeMajor = +process.versions.node.split('.')[0];
  (nodeMajor >= 20 ? ok : bad)('Node.js', process.version + (nodeMajor >= 20 ? '' : ' (ต้อง ≥ 20)'));
  try { new Intl.Segmenter('th', { granularity: 'word' }); ok('ตัดคำไทย (Intl.Segmenter)', 'ใช้ได้'); } catch { bad('ตัดคำไทย', 'Node ไม่มี full-icu'); }
  if (which('ffmpeg')) {
    const v = run('ffmpeg', ['-hide_banner', '-version'], { allowFail: true }).stdout.split('\n')[0];
    const cfg = run('ffmpeg', ['-hide_banner', '-buildconf'], { allowFail: true }).stdout;
    const filters = run('ffmpeg', ['-hide_banner', '-filters'], { allowFail: true }).stdout;
    ok('FFmpeg', v);
    (/enable-libass/.test(cfg) && /\sass\s/.test(filters) ? ok : bad)('libass (ฝังซับ ASS + Thai shaping)', /enable-libass/.test(cfg) ? 'มี' : 'ไม่มี');
    (/enable-libharfbuzz|harfbuzz/.test(cfg) ? ok : meh)('HarfBuzz (จัดรูปสระ/วรรณยุกต์ไทยใน libass)', /harfbuzz/.test(cfg) ? 'มี' : 'ไม่พบใน buildconf — ตรวจเฟรมซับจริง');
    (/enable-libx264/.test(cfg) ? ok : bad)('libx264', /enable-libx264/.test(cfg) ? 'มี' : 'ไม่มี');
    (/\satempo\s/.test(filters) ? ok : bad)('atempo (ปรับ 1.30×/1.35× คงระดับเสียง)', 'มี');
    (/sidechaincompress/.test(filters) ? ok : meh)('sidechaincompress (duck SFX ใต้เสียงพากย์)', 'มี');
  } else bad('FFmpeg', 'ไม่พบใน PATH');
  if (which('ffprobe')) ok('ffprobe', 'มี'); else bad('ffprobe', 'ไม่พบ');
  const br = findBrowser(); (br ? ok : bad)('Chrome/Edge (headless)', br || 'ตั้ง AMS_BROWSER');
  (exists(path.join(SKILL_DIR, 'node_modules', 'puppeteer-core')) ? ok : bad)('puppeteer-core', exists(path.join(SKILL_DIR, 'node_modules', 'puppeteer-core')) ? 'ติดตั้งแล้ว' : `รัน npm install ใน ${SKILL_DIR}`);
  (exists(path.join(SKILL_DIR, 'node_modules', 'flag-icons')) ? ok : bad)('flag-icons (ธงปัจจุบัน 4:3, MIT)', exists(path.join(SKILL_DIR, 'node_modules', 'flag-icons')) ? 'ติดตั้งแล้ว' : 'npm install');
  for (const f of ['fonts/Kanit-SemiBold.ttf', 'fonts/NotoSans-SemiBold.ttf', 'geodata/ne_50m_admin_0_countries.geojson'])
    (exists(path.join(ASSETS, f)) ? ok : bad)(`assets/${f}`, exists(path.join(ASSETS, f)) ? 'มี' : 'รัน npm run setup');
  (process.env.ELEVENLABS_API_KEY ? ok : meh)('ELEVENLABS_API_KEY', process.env.ELEVENLABS_API_KEY ? 'ตั้งค่าแล้ว (ไม่แสดงค่า)' : 'ไม่มี → produce ได้แค่พรีวิวไร้เสียง');
  const vid = process.env.ELEVENLABS_VOICE_ID;
  (vid ? ok : meh)('ELEVENLABS_VOICE_ID', vid ? vid : 'ไม่ได้ตั้ง → ใช้ voice_id ใน project.json (XIQF40QhaIi7gSvlD6pv)');
  if (process.env.ARCGIS_API_KEY) ok('ARCGIS_API_KEY', 'ตั้งค่าแล้ว'); else meh('ARCGIS_API_KEY', 'ไม่ได้ตั้ง (บริการ World Imagery สาธารณะยังโหลดได้; ตรวจเงื่อนไขใช้งานเชิงพาณิชย์)');

  if (live) {
    try {
      const r = await fetch(`https://www.arcgis.com/sharing/rest/content/items/${ITEM}?f=pjson`); const j = await r.json();
      ok('ArcGIS item metadata', `${j.title} — credit: ${j.accessInformation}`);
      const lic = (j.licenseInfo || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      meh('ArcGIS license (ต้องอ่านก่อน export)', lic.slice(0, 300) + '…');
    } catch (e) { bad('ArcGIS item metadata', e.message); }
    try { const r = await fetch('https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer?f=json'); const j = await r.json(); ok('World_Imagery MapServer', j.copyrightText); }
    catch (e) { bad('World_Imagery MapServer', e.message); }
    if (process.env.ELEVENLABS_API_KEY) {
      try {
        const id = vid || 'XIQF40QhaIi7gSvlD6pv';
        const r = await fetch(`https://api.elevenlabs.io/v1/voices/${id}`, { headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY } });
        const j = await r.json();
        if (r.ok) ok('ElevenLabs voice', `${j.name} (${j.voice_id})`); else bad('ElevenLabs voice', `HTTP ${r.status} ${JSON.stringify(j).slice(0, 160)}`);
        const m = await fetch('https://api.elevenlabs.io/v1/models', { headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY } });
        if (m.ok) { const ms = await m.json(); const ids = ms.filter(x => x.can_do_text_to_speech).map(x => x.model_id); ok('ElevenLabs models (TTS)', ids.join(', ')); }
      } catch (e) { bad('ElevenLabs', e.message); }
    }
  }
  if (projectDir) {
    const p = path.join(projectDir, 'project.json');
    if (exists(p)) { const pj = readJSON(p); (pj.imagery?.terms_reviewed ? ok : meh)('project: imagery.terms_reviewed', String(!!pj.imagery?.terms_reviewed)); }
  }
  console.log('\narcgis-map-shorts — ตรวจสภาพแวดล้อม\n');
  for (const [s, k, v] of rows) console.log(`${s} ${k}: ${v}`);
  const blockers = rows.filter(r => r[0] === '❌');
  console.log(blockers.length ? `\nยังติด ${blockers.length} ข้อ` : '\nพร้อมเรนเดอร์');
  return { rows, blockers: blockers.length };
}

if (process.argv[1]?.endsWith('check-env.mjs')) { const a = parseArgs(process.argv.slice(2)); checkEnv(a._[0], !!a.live).then(r => process.exit(r.blockers ? 2 : 0)); }
