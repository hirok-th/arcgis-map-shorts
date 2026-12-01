// Install / sync this skill for Claude Code, Codex and Antigravity.
//   node scripts/install.mjs --platform claude|codex|antigravity|all --scope project|user [--workspace <dir>] [--apply] [--replace]
// Without --apply it only prints the plan. node_modules, tests/out and generated assets are not copied;
// the destination gets its own `npm install` + `npm run setup` when --apply is used.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { SKILL_DIR, parseArgs, exists, ensureDir } from './lib/util.mjs';

const NAME = 'arcgis-map-shorts';
const a = parseArgs(process.argv.slice(2));
const ws = path.resolve(a.workspace || process.cwd());
const home = os.homedir();
const TARGETS = {
  claude: { project: path.join(ws, '.claude', 'skills', NAME), user: path.join(home, '.claude', 'skills', NAME), invoke: `/${NAME} plan "..."` },
  codex: { project: path.join(ws, '.agents', 'skills', NAME), user: path.join(home, '.agents', 'skills', NAME), invoke: `$${NAME} plan "..."  (หรือพิมพ์ชื่อสกิลในคำขอ)` },
  antigravity: { project: path.join(ws, '.agents', 'skills', NAME), user: path.join(home, '.gemini', 'config', 'skills', NAME), invoke: `/${NAME} plan "..."` }
};
const SKIP = new Set(['node_modules', 'out', '.git']);
const SKIP_FILES = /^(ne_\d+m_admin_0_countries\.geojson|.*\.ttf|SOURCES\.json)$/;

function copy(src, dst) {
  ensureDir(dst);
  for (const f of fs.readdirSync(src)) {
    if (SKIP.has(f)) continue;
    const s = path.join(src, f), d = path.join(dst, f);
    if (fs.statSync(s).isDirectory()) { if (s === path.join(SKILL_DIR, 'assets', 'sfx')) continue; copy(s, d); }
    else if (!SKIP_FILES.test(f)) fs.copyFileSync(s, d);
  }
}

const plats = a.platform === 'all' || !a.platform ? Object.keys(TARGETS) : String(a.platform).split(',');
const scope = a.scope === 'user' ? 'user' : 'project';
const done = new Set();
for (const p of plats) {
  const t = TARGETS[p]; if (!t) { console.error('ไม่รู้จักแพลตฟอร์ม', p); continue; }
  const dst = t[scope];
  if (path.resolve(dst) === path.resolve(SKILL_DIR)) { console.log(`• ${p}: ${dst} (ต้นฉบับอยู่ที่นี่แล้ว)`); continue; }
  console.log(`• ${p} (${scope}) → ${dst}\n  เรียกใช้: ${t.invoke}`);
  if (!a.apply || done.has(dst)) continue;
  if (exists(dst)) {
    if (!a.replace) { console.log('  มีอยู่แล้ว — ใส่ --replace เพื่อแทนที่ (ของเดิมจะถูกเปลี่ยนชื่อเป็น .bak-<เวลา>)'); continue; }
    fs.renameSync(dst, `${dst}.bak-${Date.now()}`);
  }
  copy(SKILL_DIR, dst); done.add(dst);
  for (const [cmd, args] of [['npm', ['install', '--no-audit', '--no-fund']], ['npm', ['run', 'setup']]]) {
    const r = spawnSync(cmd, args, { cwd: dst, stdio: 'inherit', shell: process.platform === 'win32' });
    if (r.status !== 0) console.log(`  ⚠️ ${cmd} ${args.join(' ')} ล้มเหลว — รันเองใน ${dst}`);
  }
  console.log('  ✅ ติดตั้งแล้ว');
}
if (!a.apply) console.log('\n(แสดงแผนเท่านั้น — ใส่ --apply เพื่อคัดลอก)');
