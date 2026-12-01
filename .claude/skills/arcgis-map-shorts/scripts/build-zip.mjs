// Build upload archives into <repo>/dist:
//   arcgis-map-shorts-claude-app.zip — for Claude app (claude.ai / Desktop: Settings → Capabilities → Skills → Upload)
//     frontmatter reduced to name + description (the app rejects Claude-Code-only keys), no node_modules/downloaded assets
//   arcgis-map-shorts-skill.zip      — portable skill folder (Claude Code / Codex / Antigravity manual install)
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { SKILL_DIR, ensureDir } from './lib/util.mjs';

const NAME = 'arcgis-map-shorts';
const out = ensureDir(path.resolve(process.argv[2] || path.join(SKILL_DIR, '..', '..', '..', 'dist')));
const SKIP_DIRS = new Set(['node_modules', 'out', '.git', 'sfx']);
const SKIP_FILES = /^(ne_\d+m_admin_0_countries\.geojson|.*\.ttf|SOURCES\.json|package-lock\.json)$/;
function copy(src, dst) { ensureDir(dst); for (const f of fs.readdirSync(src)) { const s = path.join(src, f), d = path.join(dst, f); if (fs.statSync(s).isDirectory()) { if (!SKIP_DIRS.has(f)) copy(s, d); } else if (!SKIP_FILES.test(f)) fs.copyFileSync(s, d); } }
function zip(stageRoot, file) {
  if (fs.existsSync(file)) fs.unlinkSync(file);
  const r = process.platform === 'win32'
    ? spawnSync('C:/Windows/System32/tar.exe', ['-a', '-c', '-f', file, NAME], { cwd: stageRoot })
    : spawnSync('zip', ['-qr', file, NAME], { cwd: stageRoot });
  if (r.status !== 0) throw new Error(String(r.error?.message || r.stderr));
}
for (const kind of ['skill', 'claude-app']) {
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'ams-zip-'));
  const dst = path.join(stage, NAME);
  copy(SKILL_DIR, dst);
  if (kind === 'claude-app') {
    const p = path.join(dst, 'SKILL.md'); let s = fs.readFileSync(p, 'utf8');
    s = s.replace(/^---\r?\n([\s\S]*?)\r?\n---/, (_, fm) => '---\n' + fm.split(/\r?\n/).filter(l => /^(name|description):/.test(l)).join('\n') + '\n---');
    fs.writeFileSync(p, s);
    fs.rmSync(path.join(dst, 'agents'), { recursive: true, force: true });
  }
  const file = path.join(out, `${NAME}-${kind}.zip`);
  zip(stage, file); fs.rmSync(stage, { recursive: true, force: true });
  console.log(`${file} (${(fs.statSync(file).size / 1024).toFixed(0)} KB)`);
}
