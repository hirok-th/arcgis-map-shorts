# ความจำช่อง (channel memory)

ให้ทุกคลิปจำสิ่งที่ตัดสินใจไปแล้ว ไม่ต้องถามซ้ำ ไม่ทำหัวข้อซ้ำ และไม่พลาดคำอ่านเดิม — ใช้ร่วมกันได้ทั้ง Claude Code, Codex และ Antigravity เพราะเป็นไฟล์ธรรมดาในโฟลเดอร์เดียว

## ตำแหน่ง

ค้นหาตามลำดับ: `--dir` → `$AMS_MEMORY_DIR` → `~/.arcgis-map-shorts/config.json` (`memory_dir`, เขียนโดย `memory.mjs init`) → `channel-memory/` ในโฟลเดอร์ปัจจุบันหรือโฟลเดอร์แม่ → `~/.arcgis-map-shorts/channel-memory/`

```bash
node scripts/memory.mjs where
node scripts/memory.mjs init --dir "D:/my-channel/channel-memory"
```

ไม่ควรอัปโหลดโฟลเดอร์ความจำขึ้น repo สาธารณะ (มีข้อมูลการทำงานของช่อง) — repo ของสกิล ignore `channel-memory/` ไว้แล้ว

## ไฟล์

| ไฟล์ | เก็บอะไร | ใครเขียน |
|---|---|---|
| `channel.json` | ค่าที่ล็อก: สัดส่วน/ความยาวเริ่มต้น, เสียง (voice_id, model_id, tempo, ล็อกหรือยัง), เงื่อนไข Esri ที่ยืนยัน, พาเลต, ซับ, ธง, SFX, โฟลเดอร์ผลงาน | `memory.mjs set` |
| `episodes.json` | ทุกตอน: ชื่อ หัวข้อ ฮุก ประเทศ สถานที่ สัดส่วน ความยาว tempo สถานะ (`planned`/`produced`/`published`) ไฟล์ผลงาน ลิงก์ | อัตโนมัติจาก `plan`/`produce` + `memory.mjs log` |
| `pronunciation.json` | คำที่เสียงอ่านผิด → วิธีเขียนในบทที่ฟังแล้วถูก | `memory.mjs pron add` |
| `preferences.md` | กฎ/ความชอบที่ผู้ใช้สั่ง (มีผลเหนือค่าเริ่มต้นของสกิล) | `memory.mjs pref add` |
| `notes.md` | บทเรียนการผลิต (ปัญหา/วิธีแก้) | `memory.mjs note add` |

## การทำงานอัตโนมัติ

- `amp.mjs new` → นำค่าช่องไปใส่ `project.json` ใหม่ + เติม `pronunciation_watch` + เตือนหัวข้อคล้าย
- `amp.mjs plan` → ใส่หัวข้อ “ความจำช่อง” ใน `plan.md` (หัวข้อซ้ำ + กฎช่อง) และบันทึกตอน `planned`
- `amp.mjs produce` สำเร็จ (ไม่ใช่พรีวิว) → อัปเดตตอนเป็น `produced` พร้อมไฟล์ผลงาน
- `amp.mjs memory` → แสดงสรุปความจำ

## การกันหัวข้อซ้ำ

เทียบคำไทย (ตัดคำ) + ชื่อประเทศ/สถานที่ของหัวข้อใหม่กับทุกตอน แจ้งเมื่อคล้าย ≥ 34% — เป็นคำเตือน ให้ผู้ใช้ตัดสินใจ ไม่บล็อกงาน
