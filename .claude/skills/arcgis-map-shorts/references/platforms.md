# ใช้ได้ทั้ง Claude Code, Codex และ Antigravity

แกนกลางเป็นโฟลเดอร์ Agent Skill มาตรฐาน (`SKILL.md` + YAML `name`/`description` + `scripts/` + `references/` + `assets/` + `templates/`) ทุกสคริปต์เป็น Node.js ไม่ผูกกับเครื่องมือของแพลตฟอร์มใด

| แพลตฟอร์ม | โฟลเดอร์ในโปรเจกต์ | โฟลเดอร์ระดับผู้ใช้ | เรียกใช้ |
|---|---|---|---|
| Claude Code | `.claude/skills/arcgis-map-shorts/` | `~/.claude/skills/arcgis-map-shorts/` | `/arcgis-map-shorts plan "..."` (`disable-model-invocation: true` = เรียกเองเท่านั้น) |
| Codex | `.agents/skills/arcgis-map-shorts/` | `~/.agents/skills/arcgis-map-shorts/` | `$arcgis-map-shorts plan "..."` หรือระบุชื่อสกิลในคำขอ (`agents/openai.yaml` ตั้ง `allow_implicit_invocation: false`) |
| Antigravity | `.agents/skills/arcgis-map-shorts/` (รุ่นเก่า `.agent/skills/`) | `~/.gemini/config/skills/arcgis-map-shorts/` | `/arcgis-map-shorts plan "..."` หรือระบุชื่อสกิล |

ตรวจตำแหน่งโฟลเดอร์กับเอกสารล่าสุดของแต่ละผลิตภัณฑ์ก่อนย้าย เพราะรุ่นต่างกันอาจค้นหาสกิลต่างที่กัน

## ติดตั้ง

```bash
node scripts/install.mjs --platform all --scope project --workspace /path/to/project            # ดูแผน
node scripts/install.mjs --platform all --scope project --workspace /path/to/project --apply    # คัดลอก + npm install + npm run setup
node scripts/install.mjs --platform codex --scope user --apply
```

## ความต่างระหว่างแพลตฟอร์ม

- `$ARGUMENTS` ถูกแทนค่าใน Claude Code เท่านั้น — Codex/Antigravity ให้อ่านคำสั่ง (`plan`/`produce`) และหัวข้อจากข้อความผู้ใช้
- `disable-model-invocation` เป็นฟิลด์ของ Claude Code; แพลตฟอร์มอื่นไม่สนใจ จึงตั้งนโยบายเทียบเท่าใน `agents/openai.yaml` สำหรับ Codex
- ทุกแพลตฟอร์มต้องรันคำสั่ง shell (`node`, `npm`, `ffmpeg`) และเข้าเน็ตไปยัง `js.arcgis.com`, `services.arcgisonline.com`, `api.elevenlabs.io` ได้ — sandbox ที่ปิดเน็ตจะได้เฉพาะพรีวิวภาพจำลอง
- environment variables (`ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID`, `ARCGIS_API_KEY`, `AMS_BROWSER`) ต้องตั้งในเชลล์ที่เอเจนต์ใช้รัน
- ทดสอบการค้นพบสกิลจริงในแต่ละผลิตภัณฑ์หลังติดตั้ง (ทดสอบแล้วเฉพาะ Claude Code บนเครื่องที่สร้าง)
