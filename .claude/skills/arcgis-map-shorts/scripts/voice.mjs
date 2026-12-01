// ElevenLabs narration with real character timestamps, tempo (atempo) and alignment.
// node scripts/voice.mjs <projectDir> [--tempo 1.30] [--audition] [--force] [--lines L3,L5]
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs, readJSON, writeJSON, sha256, ensureDir, run, ffprobeDuration, log, warn, exists } from './lib/util.mjs';
import { loadProject, scriptHash } from './lib/project.mjs';

const API = 'https://api.elevenlabs.io';
const SR = 44100;

export function voiceSettings(project) {
  const v = project.voice || {};
  return {
    voice_id: process.env.ELEVENLABS_VOICE_ID || v.voice_id,
    model_id: v.model_id || 'eleven_v3',
    output_format: v.output_format || 'mp3_44100_128',
    settings: v.settings || { stability: 0.5, similarity_boost: 0.8, style: 0.35, use_speaker_boost: true },
    tempo: Number(v.tempo || 1.30),
    language_code: v.language_code || 'th'
  };
}

async function api(pathname, opts = {}) {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new Error('ไม่มี ELEVENLABS_API_KEY ใน environment');
  const r = await fetch(API + pathname, { ...opts, headers: { 'xi-api-key': key, 'content-type': 'application/json', ...(opts.headers || {}) } });
  if (!r.ok) throw new Error(`ElevenLabs ${pathname} → HTTP ${r.status}: ${(await r.text()).slice(0, 500)}`);
  return r.json();
}

export async function checkVoice(project) {
  const vs = voiceSettings(project);
  const voice = await api(`/v1/voices/${vs.voice_id}`);
  let models = [];
  try { models = await api('/v1/models'); } catch (e) { warn(e.message); }
  const thai = models.filter(m => (m.languages || []).some(l => /^th/i.test(l.language_id || '')) || /v3|v4|multilingual/.test(m.model_id));
  return { voice: { id: voice.voice_id, name: voice.name, category: voice.category }, models: thai.map(m => ({ id: m.model_id, name: m.name, tts: m.can_do_text_to_speech })) };
}

function decodePCM(file) {
  const r = run('ffmpeg', ['-v', 'error', '-i', file, '-f', 's16le', '-ac', '1', '-ar', String(SR), '-'], { encoding: 'buffer' });
  return r.stdout;
}
function wavHeader(dataLen, sr = SR, ch = 1) {
  const b = Buffer.alloc(44);
  b.write('RIFF', 0); b.writeUInt32LE(36 + dataLen, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(ch, 22); b.writeUInt32LE(sr, 24);
  b.writeUInt32LE(sr * ch * 2, 28); b.writeUInt16LE(ch * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(dataLen, 40);
  return b;
}

export async function synthesize(projectDir, args = {}) {
  const ctx = loadProject(projectDir);
  const vs = voiceSettings(ctx.project);
  if (args.tempo) vs.tempo = Number(args.tempo);
  if (!vs.voice_id) throw new Error('ไม่มี voice_id');
  const vdir = ensureDir(path.join(ctx.dir, 'audio', 'lines'));
  const only = args.lines ? new Set(String(args.lines).split(',')) : null;
  const rawLines = [];
  for (const line of ctx.script.lines) {
    const tags = line.voice_tags || '';           // e.g. "[serious] " for eleven_v3 delivery direction
    const text = tags + line.th;
    const key = sha256(JSON.stringify([text, vs.voice_id, vs.model_id, vs.settings, vs.output_format, line.seed ?? ctx.project.voice?.seed ?? null]));
    const mp3 = path.join(vdir, `${line.id}.mp3`), meta = path.join(vdir, `${line.id}.json`);
    let m = exists(meta) ? readJSON(meta) : null;
    const need = args.force && (!only || only.has(line.id)) || !m || m.key !== key || !exists(mp3);
    if (need) {
      log(`ElevenLabs → ${line.id} (${line.th.length} ตัวอักษร) model=${vs.model_id}`);
      const body = { text, model_id: vs.model_id, voice_settings: vs.settings, language_code: vs.language_code };
      if (line.seed ?? ctx.project.voice?.seed) body.seed = line.seed ?? ctx.project.voice.seed;
      let res;
      try { res = await api(`/v1/text-to-speech/${vs.voice_id}/with-timestamps?output_format=${vs.output_format}`, { method: 'POST', body: JSON.stringify(body) }); }
      catch (e) { if (/language_code/.test(e.message)) { delete body.language_code; res = await api(`/v1/text-to-speech/${vs.voice_id}/with-timestamps?output_format=${vs.output_format}`, { method: 'POST', body: JSON.stringify(body) }); } else throw e; }
      fs.writeFileSync(mp3, Buffer.from(res.audio_base64, 'base64'));
      const al = res.alignment || res.normalized_alignment;
      m = { key, line: line.id, text, tags_len: tags.length, model_id: vs.model_id, voice_id: vs.voice_id, created: new Date().toISOString(),
        alignment: { chars: al.characters, s: al.character_start_times_seconds, e: al.character_end_times_seconds }, audio_sha256: sha256(fs.readFileSync(mp3)) };
      writeJSON(meta, m);
    }
    rawLines.push({ line, m, mp3 });
  }
  // concatenate with exact pauses (sample accurate) → narration.raw.wav (1.00×)
  const parts = []; const lines = []; let cursor = Math.round((ctx.project.voice?.lead_in_s ?? 0.15) * SR);
  parts.push(Buffer.alloc(cursor * 2));
  for (const { line, m, mp3 } of rawLines) {
    const pcm = decodePCM(mp3);
    const t0 = cursor / SR;
    const al = m.alignment;
    // map returned characters back to the Thai text (skip v3 tag prefix)
    const chars = [];
    for (let i = m.tags_len; i < al.chars.length; i++) chars.push({ c: al.chars[i], s: t0 + al.s[i], e: t0 + al.e[i] });
    const joined = chars.map(c => c.c).join('');
    if (joined !== line.th) warn(`${line.id}: ข้อความใน alignment ไม่ตรงกับบท 100% (normalized) — ตรวจคำ: "${joined.slice(0, 40)}"`);
    parts.push(pcm); cursor += pcm.length / 2;
    const voiced = chars.filter(c => c.c.trim());
    lines.push({ id: line.id, start: voiced[0]?.s ?? t0, end: voiced.at(-1)?.e ?? cursor / SR, clip_start: t0, clip_end: cursor / SR, chars });
    const pause = Math.round(((line.pause_after_ms ?? 260) / 1000) * SR);
    parts.push(Buffer.alloc(pause * 2)); cursor += pause;
  }
  const data = Buffer.concat(parts);
  const adir = path.join(ctx.dir, 'audio');
  const raw = path.join(adir, 'narration.raw.wav');
  fs.writeFileSync(raw, Buffer.concat([wavHeader(data.length), data]));
  const rawAlign = { source: 'elevenlabs/with-timestamps', tempo: 1, voice_id: vs.voice_id, model_id: vs.model_id, script_hash: scriptHash(ctx.script), audio_sha256: sha256(data), duration: cursor / SR, lines };
  writeJSON(path.join(adir, 'alignment.raw.json'), rawAlign);
  const tempos = args.audition ? [1.30, 1.35] : [vs.tempo];
  for (const tp of tempos) applyTempo(ctx.dir, tp, rawAlign);
  if (!args.audition || tempos.includes(vs.tempo)) applyTempo(ctx.dir, vs.tempo, rawAlign, true);
  return rawAlign;
}

/** Speed up with FFmpeg atempo (pitch preserved) and scale every timestamp by 1/tempo. */
export function applyTempo(projectDir, tempo, rawAlign, makeCurrent = false) {
  const adir = path.join(projectDir, 'audio');
  const raw = path.join(adir, 'narration.raw.wav');
  const tag = tempo.toFixed(2);
  const out = path.join(adir, `narration.${tag}x.wav`);
  run('ffmpeg', ['-y', '-v', 'error', '-i', raw, '-af', `atempo=${tempo}`, '-ar', '48000', '-ac', '1', out]);
  const k = 1 / tempo;
  const al = structuredClone(rawAlign);
  al.tempo = tempo; al.audio_file = path.basename(out); al.duration = ffprobeDuration(out);
  for (const L of al.lines) {
    for (const f of ['start', 'end', 'clip_start', 'clip_end']) L[f] *= k;
    for (const c of L.chars) { c.s *= k; c.e *= k; }
  }
  al.audio_sha256 = sha256(fs.readFileSync(out));
  al.reviewed = false;
  writeJSON(path.join(adir, `alignment.${tag}x.json`), al);
  if (makeCurrent) {
    // keep manual review overrides (word nudges) if they exist
    const ov = path.join(projectDir, 'audio', 'alignment.overrides.json');
    if (exists(ov)) applyOverrides(al, readJSON(ov));
    writeJSON(path.join(adir, 'alignment.json'), al);
    fs.copyFileSync(out, path.join(adir, 'narration.wav'));
    log(`เสียงหลัก: narration.wav @ ${tag}× ยาว ${al.duration.toFixed(2)}s`);
  }
  return al;
}

/* overrides: [{line, phrase, occurrence?, shift_start, shift_end}] — from listening review */
export function applyOverrides(al, overrides) {
  for (const o of overrides || []) {
    const L = al.lines.find(l => l.id === o.line); if (!L) continue;
    const text = L.chars.map(c => c.c).join('');
    let idx = -1, from = 0;
    for (let i = 0; i < (o.occurrence || 1); i++) { idx = text.indexOf(o.phrase, from); from = idx + 1; }
    if (idx < 0) continue;
    const cs = L.chars.slice(idx, idx + o.phrase.length);
    if (o.shift_start) cs[0].s += o.shift_start;
    if (o.shift_end) cs[cs.length - 1].e += o.shift_end;
  }
  al.overrides_applied = (overrides || []).length;
}

if (import.meta.url === `file://${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('voice.mjs')) {
  const a = parseArgs(process.argv.slice(2));
  const dir = a._[0];
  if (a.check) checkVoice(loadProject(dir).project).then(r => console.log(JSON.stringify(r, null, 2))).catch(e => { console.error(e.message); process.exit(1); });
  else synthesize(dir, a).catch(e => { console.error(e.message); process.exit(1); });
}
