#!/usr/bin/env node
// Channel memory for ArcGIS Map Shorts — remembers locked settings, every episode, pronunciation fixes,
// user preferences and production notes across clips and across Claude Code / Codex / Antigravity.
//
//   node scripts/memory.mjs where                         where the memory lives
//   node scripts/memory.mjs init [--dir <path>]           create memory (from template) and remember its location
//   node scripts/memory.mjs show                          summary to read BEFORE planning a new clip
//   node scripts/memory.mjs check-topic "<หัวข้อ>"          similar past episodes (avoid repeats / link back)
//   node scripts/memory.mjs apply <project>               copy channel settings + pronunciation watch into a project
//   node scripts/memory.mjs log <project> [--status planned|produced|published] [--url <link>] [--note "..."]
//   node scripts/memory.mjs set <key.path>=<value> ...    e.g. voice.tempo=1.35 voice.tempo_locked_by_user=true
//   node scripts/memory.mjs pref add "<กฎ/ความชอบ>"        append a user rule (dated)
//   node scripts/memory.mjs note add "<บันทึก>"            append a production note (dated)
//   node scripts/memory.mjs pron add <คำ> <เขียนในบทแบบนี้> [--note "..."]
//
// Location: --dir → $AMS_MEMORY_DIR → ~/.arcgis-map-shorts/config.json {memory_dir} → ./channel-memory (walking up)
//           → ~/.arcgis-map-shorts/channel-memory
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SKILL_DIR, parseArgs, readJSON, writeJSON, ensureDir, exists, log } from './lib/util.mjs';

const CONF = path.join(os.homedir(), '.arcgis-map-shorts', 'config.json');
const TEMPLATE = path.join(SKILL_DIR, 'templates', 'channel-memory');
const today = () => new Date().toLocaleDateString('sv-SE'); // local date (YYYY-MM-DD)

export function memoryDir(explicit) {
  if (explicit) return path.resolve(explicit);
  if (process.env.AMS_MEMORY_DIR) return path.resolve(process.env.AMS_MEMORY_DIR);
  if (exists(CONF)) { try { const c = readJSON(CONF); if (c.memory_dir) return c.memory_dir; } catch {} }
  let d = process.cwd();
  for (;;) { const c = path.join(d, 'channel-memory'); if (exists(path.join(c, 'channel.json'))) return c; const up = path.dirname(d); if (up === d) break; d = up; }
  return path.join(os.homedir(), '.arcgis-map-shorts', 'channel-memory');
}

export function loadMemory(dir = memoryDir()) {
  if (!exists(path.join(dir, 'channel.json'))) return null;
  const rd = (f, d) => exists(path.join(dir, f)) ? (f.endsWith('.json') ? readJSON(path.join(dir, f)) : fs.readFileSync(path.join(dir, f), 'utf8')) : d;
  return { dir, channel: rd('channel.json', {}), episodes: rd('episodes.json', { episodes: [] }), pron: rd('pronunciation.json', { words: [] }), prefs: rd('preferences.md', ''), notes: rd('notes.md', '') };
}

export function initMemory(dir) {
  dir = path.resolve(dir || memoryDir());
  ensureDir(dir);
  for (const f of fs.readdirSync(TEMPLATE)) if (!exists(path.join(dir, f))) fs.copyFileSync(path.join(TEMPLATE, f), path.join(dir, f));
  ensureDir(path.dirname(CONF));
  const c = exists(CONF) ? readJSON(CONF) : {};
  c.memory_dir = dir; writeJSON(CONF, c);
  log(`ความจำช่อง → ${dir} (บันทึกตำแหน่งไว้ที่ ${CONF})`);
  return dir;
}

/* ---------- topic similarity (Thai word tokens + countries/places) ---------- */
const STOP = new Set(['ที่', 'และ', 'ของ', 'ใน', 'การ', 'ได้', 'ไป', 'มา', 'จะ', 'ให้', 'เป็น', 'มี', 'ว่า', 'ทำไม', 'อย่างไร', 'ยัง', 'ไง', 'แล้ว', 'กับ', 'จาก', 'ถึง', 'บาง', 'ชนิด', 'จึง', 'เดิม', 'the', 'a', 'of', 'and', 'how', 'why']);
function tokens(s) {
  const seg = new Intl.Segmenter('th', { granularity: 'word' });
  return new Set([...seg.segment(String(s || '').toLowerCase())].filter(x => x.isWordLike && x.segment.length > 1 && !STOP.has(x.segment)).map(x => x.segment));
}
export function similarEpisodes(mem, topic, extra = []) {
  const a = new Set([...tokens(topic), ...extra.map(x => String(x).toLowerCase())]);
  return (mem.episodes.episodes || []).map(ep => {
    const b = new Set([...tokens(`${ep.title} ${ep.topic} ${ep.hook || ''}`), ...(ep.countries || []).map(x => x.toLowerCase()), ...(ep.places || []).map(x => x.toLowerCase())]);
    const inter = [...a].filter(x => b.has(x));
    const score = inter.length / Math.max(1, Math.min(a.size, b.size));
    return { ep, score, shared: inter };
  }).filter(r => r.score >= 0.34 && r.shared.length >= 1).sort((x, y) => y.score - x.score);
}

/* ---------- summary for the agent ---------- */
export function summary(mem) {
  if (!mem) return 'ยังไม่มีความจำช่อง — รัน: node scripts/memory.mjs init';
  const c = mem.channel, eps = mem.episodes.episodes || [];
  const L = [`# ความจำช่อง ArcGIS Map Shorts (${mem.dir})`, ''];
  L.push('## ค่าที่ล็อก', `- ค่าเริ่มต้น: ${c.defaults?.aspect} · ${c.defaults?.duration_s}s · ${c.defaults?.fps}fps`,
    `- เสียง: ${c.voice?.voice_name} (${c.voice?.voice_id}) model ${c.voice?.model_id} · tempo ${c.voice?.tempo}× ${c.voice?.tempo_locked_by_user ? '(ผู้ใช้ล็อกแล้ว)' : '(ยังไม่ล็อก — ให้ผู้ใช้ฟัง 1.30/1.35 แล้วเลือก)'}`,
    `- เงื่อนไขภาพ Esri: ${c.imagery?.terms_reviewed ? `ยืนยันแล้ว ${c.imagery.terms_reviewed_at || ''} ${c.imagery.terms_notes || ''}` : 'ยังไม่ยืนยัน'}`,
    `- ธง: ${c.flag_defaults?.mode} ${c.flag_defaults?.min_s}–${c.flag_defaults?.max_s}s` + (Object.keys(c.style?.palette || {}).length ? ` · พาเลตที่แก้: ${JSON.stringify(c.style.palette)}` : ''),
    c.output_root ? `- โฟลเดอร์ผลงาน: ${c.output_root}` : '', '');
  const prefs = mem.prefs.split('\n').filter(l => /^\s*[-*]/.test(l));
  L.push('## กฎ/ความชอบของผู้ใช้ (ต้องทำตาม)', ...(prefs.length ? prefs : ['- (ยังไม่มี)']), '');
  L.push(`## ตอนที่ทำแล้ว (${eps.length})`);
  for (const e of eps.slice(-15)) L.push(`- ${e.date} · **${e.title}** [${e.status}] ${e.aspect || ''} ${e.duration_s ? e.duration_s + 's' : ''} · ประเทศ: ${(e.countries || []).join(', ') || '-'}${e.url ? ' · ' + e.url : ''}`);
  if (!eps.length) L.push('- (ยังไม่มี)');
  L.push('', `## คำอ่านที่แก้แล้ว (${(mem.pron.words || []).length})`, ...((mem.pron.words || []).map(w => `- "${w.word}" → เขียนในบทว่า "${w.write_as}"${w.note ? ' — ' + w.note : ''}`)), '');
  const notes = mem.notes.split('\n').filter(l => /^\s*[-*]/.test(l)).slice(-10);
  if (notes.length) L.push('## บันทึกการผลิตล่าสุด', ...notes, '');
  return L.filter(x => x !== '').join('\n').replace(/\n## /g, '\n\n## ');
}

/* ---------- apply channel memory to a project ---------- */
export function applyToProject(mem, projectDir, { onlyNew = false } = {}) {
  if (!mem) return false;
  const p = path.join(projectDir, 'project.json'); const pj = readJSON(p); const c = mem.channel;
  const set = (obj, k, v) => { if (v === null || v === undefined || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length)) return; obj[k] = v; };
  if (!onlyNew || !pj.meta.duration_s) { set(pj.meta, 'aspect', c.defaults?.aspect); set(pj.meta, 'duration_s', c.defaults?.duration_s); set(pj.meta, 'fps', c.defaults?.fps); }
  for (const k of ['voice_name', 'voice_id', 'model_id', 'tempo', 'tempo_locked_by_user', 'settings']) set(pj.voice, k, c.voice?.[k]);
  if (c.voice?.persona_notes) pj.voice.persona = `${pj.voice.persona} ${c.voice.persona_notes}`.trim();
  if (c.imagery?.terms_reviewed) { pj.imagery.terms_reviewed = true; pj.imagery.terms_notes = `${c.imagery.terms_notes || ''} (จากความจำช่อง ${c.imagery.terms_reviewed_at || ''})`.trim(); }
  if (c.style?.palette && Object.keys(c.style.palette).length) pj.style.palette = { ...pj.style.palette, ...c.style.palette };
  set(pj.style, 'motion_blur', c.style?.motion_blur); if (c.style?.credit) pj.style.credit = { ...pj.style.credit, ...c.style.credit };
  if (c.captions && Object.keys(c.captions).length) pj.captions = { ...pj.captions, ...c.captions };
  if (c.flag_defaults) pj.flag_defaults = { ...pj.flag_defaults, ...c.flag_defaults };
  if (c.sfx) pj.sfx = { ...pj.sfx, ...c.sfx };
  const watch = new Set([...(pj.voice.pronunciation_watch || []), ...(mem.pron.words || []).map(w => w.word)]);
  pj.voice.pronunciation_watch = [...watch];
  pj.meta.memory = { dir: mem.dir, applied: today() };
  writeJSON(p, pj);
  return true;
}

/* ---------- episode log ---------- */
export function logEpisode(mem, projectDir, { status, url, note } = {}) {
  if (!mem) return null;
  const dir = path.resolve(projectDir);
  const pj = readJSON(path.join(dir, 'project.json'));
  const sc = exists(path.join(dir, 'script.json')) ? readJSON(path.join(dir, 'script.json')) : { lines: [] };
  const info = exists(path.join(dir, 'output', 'render-info.json')) ? readJSON(path.join(dir, 'output', 'render-info.json')) : null;
  const eps = mem.episodes.episodes = mem.episodes.episodes || [];
  let ep = eps.find(e => e.project === dir);
  if (!ep) { ep = { id: `ep${String(eps.length + 1).padStart(3, '0')}`, project: dir, date: today() }; eps.push(ep); }
  Object.assign(ep, {
    title: pj.meta.title, topic: pj.meta.topic, aspect: pj.meta.aspect, duration_s: pj.meta.duration_s,
    hook: sc.lines?.[0]?.th || ep.hook, countries: (pj.countries || []).map(c => c.name_th), places: (pj.places || []).map(p => p.name_th).filter(Boolean),
    tempo: pj.voice?.tempo, model_id: pj.voice?.model_id, updated: today()
  });
  if (status) ep.status = status; else ep.status = ep.status || 'planned';
  if (info) ep.output = { file: path.join(dir, 'output', info.file), preview: info.preview, map_mode: info.map_mode, rendered: info.rendered };
  if (url) ep.url = url;
  if (note) ep.notes = [...(ep.notes || []), `${today()} ${note}`];
  writeJSON(path.join(mem.dir, 'episodes.json'), mem.episodes);
  return ep;
}

function appendLine(file, text) { fs.appendFileSync(file, `- ${today()} ${text.trim()}\n`, 'utf8'); }
function setPath(obj, keyPath, raw) {
  let v = raw; if (/^(true|false)$/.test(raw)) v = raw === 'true'; else if (/^-?\d+(\.\d+)?$/.test(raw)) v = Number(raw); else if (/^[\[{]/.test(raw)) v = JSON.parse(raw);
  const ks = keyPath.split('.'); let o = obj; for (const k of ks.slice(0, -1)) o = o[k] = o[k] ?? {}; o[ks.at(-1)] = v;
}

if (process.argv[1]?.endsWith('memory.mjs')) {
  const a = parseArgs(process.argv.slice(2)); const [cmd, ...rest] = a._;
  try {
    if (cmd === 'init') { initMemory(a.dir); process.exit(0); }
    const dir = memoryDir(a.dir); const mem = loadMemory(dir);
    if (cmd === 'where') { console.log(dir, mem ? '' : '(ยังไม่ได้สร้าง — รัน init)'); process.exit(0); }
    if (!mem) throw new Error(`ยังไม่มีความจำช่องที่ ${dir} — รัน: node scripts/memory.mjs init --dir <โฟลเดอร์>`);
    switch (cmd) {
      case 'show': case undefined: console.log(summary(mem)); break;
      case 'check-topic': {
        const r = similarEpisodes(mem, rest.join(' '));
        console.log(r.length ? `พบตอนที่ใกล้เคียง ${r.length} ตอน:\n` + r.map(x => `- ${x.ep.date} "${x.ep.title}" [${x.ep.status}] คล้าย ${(x.score * 100) | 0}% (คำร่วม: ${x.shared.join(', ')})`).join('\n') : 'ไม่พบตอนที่ซ้ำ');
        break;
      }
      case 'apply': applyToProject(mem, rest[0]); log(`ใช้ค่าความจำช่องกับ ${rest[0]}`); break;
      case 'log': { const ep = logEpisode(mem, rest[0], { status: a.status, url: a.url, note: a.note }); log(`บันทึกตอน ${ep.id} "${ep.title}" [${ep.status}]`); break; }
      case 'set': {
        for (const kv of rest) { const i = kv.indexOf('='); setPath(mem.channel, kv.slice(0, i), kv.slice(i + 1)); }
        if (rest.some(k => k.startsWith('imagery.terms_reviewed=true'))) mem.channel.imagery.terms_reviewed_at = today();
        mem.channel.updated = today(); writeJSON(path.join(dir, 'channel.json'), mem.channel); log('บันทึกค่าช่องแล้ว'); break;
      }
      case 'pref': if (rest[0] !== 'add') throw new Error('ใช้: pref add "<ข้อความ>"'); appendLine(path.join(dir, 'preferences.md'), rest.slice(1).join(' ')); log('เพิ่มกฎ/ความชอบแล้ว'); break;
      case 'note': if (rest[0] !== 'add') throw new Error('ใช้: note add "<ข้อความ>"'); appendLine(path.join(dir, 'notes.md'), rest.slice(1).join(' ')); log('เพิ่มบันทึกแล้ว'); break;
      case 'pron': {
        if (rest[0] !== 'add' || rest.length < 3) throw new Error('ใช้: pron add <คำ> <เขียนแบบนี้>');
        const words = mem.pron.words = mem.pron.words || []; const w = words.find(x => x.word === rest[1]);
        const rec = { word: rest[1], write_as: rest.slice(2).join(' '), note: a.note || '', verified: today() };
        w ? Object.assign(w, rec) : words.push(rec);
        writeJSON(path.join(dir, 'pronunciation.json'), mem.pron); log(`จำคำอ่าน "${rec.word}" → "${rec.write_as}"`); break;
      }
      default: throw new Error(`ไม่รู้จักคำสั่ง ${cmd}`);
    }
  } catch (e) { console.error('❌ ' + e.message); process.exit(1); }
}
