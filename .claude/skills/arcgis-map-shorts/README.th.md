# ArcGIS Map Shorts — สกิลทำวิดีโอสารคดีแผนที่

ทำคลิปสั้นแนวสารคดีแผนที่ดาวเทียม **ArcGIS World Imagery** จากหัวข้อหรือบทของคุณ: กล้องแพน/ซูมบนพิกัดจริง กราฟิกแผนที่ ธงโบกบนเขตประเทศเมื่อเอ่ยชื่อประเทศ เสียงพากย์ ElevenLabs ประจำช่อง เอฟเฟกต์เสียงตรงจังหวะฉาก และซับไทย–อังกฤษเปลี่ยนสีตามเสียง

ใช้ได้ใน **Claude Code**, **Codex** และ **Antigravity** — เป็นแพ็กเกจอิสระ ไม่ใช้ไฟล์จากสกิลอื่น

## ติดตั้งครั้งแรก

ต้องมี Node.js ≥ 20, FFmpeg (มี libass + libx264), Chrome หรือ Edge

```bash
cd <โฟลเดอร์สกิลนี้>
npm install
npm run setup                       # ฟอนต์ Kanit/Noto Sans, เขตแดน Natural Earth, เสียงเอฟเฟกต์
node scripts/amp.mjs check --live   # ตรวจความพร้อม (ไม่ใช้เครดิต)
```

ตั้งค่า environment:

| ตัวแปร | ใช้ทำอะไร |
|---|---|
| `ELEVENLABS_API_KEY` | สร้างเสียงพากย์ (จำเป็นสำหรับงานจริง) |
| `ELEVENLABS_VOICE_ID` | (ไม่บังคับ) แทน Voice ID ใน project.json — ค่าเริ่มต้น `XIQF40QhaIi7gSvlD6pv` |
| `ARCGIS_API_KEY` | (ไม่บังคับ) ใช้กับ ArcGIS ตามบัญชีของคุณ |
| `AMS_BROWSER` | (ไม่บังคับ) path ของ Chrome/Edge |

ติดตั้งให้ Codex / Antigravity: `node scripts/install.mjs --platform all --scope project --workspace <โปรเจกต์> --apply`

## วิธีใช้

```text
/arcgis-map-shorts plan "ทำไมสัตว์ทะเลบางชนิดจึงกลับมาที่ชายฝั่งเดิม" --duration 90
/arcgis-map-shorts produce "ขบวนรถไฟข้ามภูเขาได้อย่างไร" --duration 150 --aspect 9:16 --tempo 1.30
```

(Codex ใช้ `$arcgis-map-shorts ...` หรือพิมพ์ชื่อสกิลในคำขอ)

- **plan** → `output/plan.md` (ฮุก บท สตอรีบอร์ด พิกัด วัตถุที่ต้องวาด แหล่งข้อมูล แผนกล้อง ตำแหน่งซับ) + ภาพสตอรีบอร์ดบนแผนที่จริง
- **produce** → เสียง 1.30×/1.35× ให้ฟังเลือก → หน้าเว็บฟังตรวจคำยาก (`output/review.html`) → เมื่อคุณฟังผ่าน → `final.mp4` (H.264/AAC), `captions.bilingual.ass`, `captions.th.srt`, `captions.en.srt`, โปรเจกต์แก้ไขได้ และรายงาน QC

## สิ่งที่คุณต้องตัดสินใจเอง

1. **เงื่อนไขการใช้ภาพ Esri** — สกิลจะแสดงเงื่อนไขล่าสุดจาก metadata ให้อ่าน คุณยืนยันแล้วจึงส่งออกงานจริงได้
2. **ความเร็วเสียง** 1.30× หรือ 1.35× (ค่าเริ่มต้น 1.30×)
3. **ฟังเสียงพากย์** คำยาก ตัวเลข หน่วย จังหวะ ก่อนอนุมัติ (`review --approve`)

## คำสั่งทั้งหมด

```bash
node scripts/amp.mjs new <dir> --title "..." --aspect 9:16 --duration 72
node scripts/amp.mjs plan <dir>
node scripts/amp.mjs voice <dir> --audition
node scripts/amp.mjs review <dir> [--approve]
node scripts/amp.mjs render <dir> [--from 10 --to 20] [--stills 1.5,8]
node scripts/amp.mjs produce <dir> [--duration 72] [--aspect 16:9] [--tempo 1.35]
node scripts/amp.mjs qc <dir>
npm test
```

## โครงสร้าง

```
SKILL.md                 คำสั่งหลักของเอเจนต์
references/              คู่มือ ArcGIS, ภาษาภาพ, timeline/อีเวนต์, เสียง, ซับ, SFX, แพลตฟอร์ม, การทดสอบ
templates/project/       เทมเพลตโปรเจกต์ว่าง (project, script, timeline, evidence)
scripts/amp.mjs          CLI หลัก
scripts/renderer/        ตัวเรนเดอร์ ArcGIS + กราฟิก + ธง + ภาพตัดข้าง
scripts/voice.mjs        ElevenLabs + atempo + alignment
scripts/captions.mjs     ซับ ASS/SRT สองภาษา
scripts/sfx.mjs          เสียงเอฟเฟกต์สังเคราะห์ + cue sheet ตรงเฟรม
scripts/qc.mjs           ตรวจไฟล์ + contact sheet
assets/icons/            ไอคอนต้นฉบับ
tests/                   ชุดทดสอบด้วยข้อมูลจำลอง
```

## ลิขสิทธิ์ของทรัพยากร

- โค้ด ไอคอน และเสียงเอฟเฟกต์: สร้างใหม่ในสกิลนี้
- Kanit, Noto Sans: SIL Open Font License · Natural Earth: public domain · flag-icons: MIT
- ภาพดาวเทียม: Esri World Imagery ภายใต้ Esri Master License Agreement — ต้องแสดงเครดิตและตรวจเงื่อนไขก่อนเผยแพร่
