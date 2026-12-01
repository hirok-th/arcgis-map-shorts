# ArcGIS Map Shorts — Agent Skill

สกิลสำหรับ AI agent ที่ผลิต **วิดีโอสารคดีแผนที่ดาวเทียม** (Shorts/Reels/TikTok 9:16 หรือ YouTube 16:9) จากหัวข้อหรือบทของคุณ

- แผนที่ดาวเทียม **ArcGIS World Imagery** กล้องแพน/ซูม/มุมกดบนพิกัดจริง (คลาด 0 px เทียบกับ ArcGIS) แผนที่เต็มเฟรมตลอด
- กราฟิกแผนที่ 20+ ชนิด: หมุด เส้นทางวาดตามลำดับ วงแหวน พื้นที่ไฮไลต์ ยกพื้นที่ 2.5D มาตรวัด ตัวเลขนับ สแกน ฝน เส้นไหล ไอคอนต่อกัน ภาพตัดข้าง เส้นโค้งข้ามภูมิภาค ลูกศร เส้นวัด ฯลฯ
- **ธงชาติโบกภายในเขตประเทศบนแผนที่** ขึ้นตรงจังหวะที่ผู้บรรยายเริ่มออกเสียงชื่อประเทศ
- เสียงพากย์ **ElevenLabs** (เสียงประจำช่อง) ปรับ 1.30× / 1.35× โดยไม่เปลี่ยนระดับเสียง
- **ซับไทย + อังกฤษ** ขอบดำตลอด ไฮไลต์สีฟ้าตามคำที่พูด (ASS + SRT แยกภาษา)
- **เสียงประกอบและเสียงเปลี่ยนฉาก** สังเคราะห์เอง วางตรงเฟรมกับทุกอีเวนต์และการเคลื่อนกล้อง
- QC อัตโนมัติ: ขนาด/ความยาว/ความดัง/ป้ายชนซับ/แผนที่เต็มเฟรม + contact sheet

ใช้ได้กับ **Claude Code**, **แอป Claude** (ขั้นวางแผน), **OpenAI Codex** และ **Google Antigravity**

---

## 1. สิ่งที่ต้องมีในเครื่อง (สำหรับเรนเดอร์วิดีโอ)

| โปรแกรม | หมายเหตุ |
|---|---|
| [Node.js](https://nodejs.org) ≥ 20 | |
| [FFmpeg](https://ffmpeg.org/download.html) | ต้องมี libass + libx264 (Windows: build “full” ของ gyan.dev ใช้ได้) |
| Google Chrome หรือ Microsoft Edge | ใช้เรนเดอร์แบบ headless |
| อินเทอร์เน็ต | `js.arcgis.com`, `services.arcgisonline.com`, `api.elevenlabs.io` |

ตัวแปร environment:

| ตัวแปร | จำเป็น | ใช้ทำอะไร |
|---|---|---|
| `ELEVENLABS_API_KEY` | สำหรับงานจริง | สร้างเสียงพากย์ (ไม่มี = ได้แค่วิดีโอพรีวิวไร้เสียง) |
| `ELEVENLABS_VOICE_ID` | ไม่บังคับ | ใช้เสียงอื่นแทนค่าใน `project.json` |
| `ARCGIS_API_KEY` | ไม่บังคับ | ใช้ ArcGIS ผ่านบัญชีของคุณ |
| `AMS_BROWSER` | ไม่บังคับ | path ของ Chrome/Edge ถ้าหาไม่เจอ |

Windows (PowerShell) ตั้งถาวร แล้วเปิดเทอร์มินัล/แอปใหม่:

```powershell
setx ELEVENLABS_API_KEY "ใส่คีย์ของคุณ"
```

---

## 2. ติดตั้ง

### ดาวน์โหลด

```bash
git clone https://github.com/hirok-th/arcgis-map-shorts.git
cd arcgis-map-shorts
```

หรือดาวน์โหลด [`dist/arcgis-map-shorts-skill.zip`](dist/arcgis-map-shorts-skill.zip) แล้วแตกไฟล์

### ติดตั้งให้ทุกโปรแกรมในครั้งเดียว (แนะนำ)

```bash
cd .claude/skills/arcgis-map-shorts
npm install
node scripts/install.mjs --platform all --scope user --apply
```

ตัวติดตั้งคัดลอกสกิลไปยังโฟลเดอร์ของแต่ละโปรแกรม แล้วรัน `npm install` และ `npm run setup` (ดาวน์โหลดฟอนต์ Kanit/Noto Sans และขอบเขตประเทศ Natural Earth) ในแต่ละที่

| โปรแกรม | ระดับผู้ใช้ (ทุกโปรเจกต์) | เฉพาะโปรเจกต์ |
|---|---|---|
| Claude Code | `~/.claude/skills/arcgis-map-shorts/` | `<project>/.claude/skills/arcgis-map-shorts/` |
| Codex | `~/.agents/skills/arcgis-map-shorts/` | `<project>/.agents/skills/arcgis-map-shorts/` |
| Antigravity | `~/.gemini/config/skills/arcgis-map-shorts/` | `<project>/.agents/skills/arcgis-map-shorts/` |

ติดตั้งเฉพาะบางโปรแกรม/บางโปรเจกต์:

```bash
node scripts/install.mjs --platform claude --scope user --apply
node scripts/install.mjs --platform codex,antigravity --scope project --workspace "D:/my-videos" --apply
```

ไม่ใส่ `--apply` = แสดงแผนเท่านั้น · มีของเดิมอยู่แล้วใส่ `--replace` (ของเดิมถูกเก็บเป็น `.bak-<เวลา>`)

ตรวจความพร้อม (ไม่ใช้เครดิต):

```bash
node ~/.claude/skills/arcgis-map-shorts/scripts/amp.mjs check --live
```

---

## 3. เรียกใช้งานในแต่ละโปรแกรม

มี 2 คำสั่ง:

- `plan` — ค้นข้อมูล เขียนฮุก บท สตอรีบอร์ด พิกัด วัตถุที่ต้องวาด แหล่งข้อมูล แผนกล้อง ตำแหน่งซับ + ภาพสตอรีบอร์ดบนแผนที่จริง (ไม่ใช้เครดิตเสียง)
- `produce` — สร้างเสียง → ให้คุณฟังตรวจ → เรนเดอร์ MP4 + ซับ ASS/SRT + โปรเจกต์ที่แก้ไขได้ + รายงาน QC

ตัวเลือก: `--duration 70-75 | 120-180` · `--aspect 9:16 | 16:9` · `--tempo 1.30 | 1.35`

### Claude Code (เทอร์มินัล, VS Code/JetBrains, แท็บ Code ใน Claude Desktop)

```text
/arcgis-map-shorts plan "ทำไมสัตว์ทะเลบางชนิดจึงกลับมาที่ชายฝั่งเดิม" --duration 90
/arcgis-map-shorts produce "ขบวนรถไฟข้ามภูเขาได้อย่างไร" --duration 150 --aspect 9:16 --tempo 1.30
```

สกิลตั้ง `disable-model-invocation: true` จึงทำงานเมื่อพิมพ์ `/arcgis-map-shorts` เท่านั้น

### แอป Claude (claude.ai / แชทใน Claude Desktop / มือถือ)

1. ดาวน์โหลด [`dist/arcgis-map-shorts-claude-app.zip`](dist/arcgis-map-shorts-claude-app.zip)
2. เปิด **Settings → Capabilities** แล้วเปิด *Code execution and file creation*
3. ที่หัวข้อ **Skills** กด **Upload skill** แล้วเลือกไฟล์ ZIP (ไม่ต้องแตกไฟล์)
4. ในแชทพิมพ์ เช่น `ใช้สกิล arcgis-map-shorts วางแผน (plan) คลิปเรื่อง "..." ยาว 72 วินาที`

> ข้อจำกัด: sandbox ของแอป Claude ไม่มี Chrome/FFmpeg และเข้าอินเทอร์เน็ตได้จำกัด จึงใช้ได้กับขั้น **plan** (บท ไทม์ไลน์ ข้อมูล ไฟล์โปรเจกต์) — ดาวน์โหลดโฟลเดอร์โปรเจกต์มารัน `produce` ใน Claude Code / Codex / Antigravity บนเครื่องคุณ

### OpenAI Codex (CLI / แอป / IDE)

```text
$arcgis-map-shorts plan "ทำไมสัตว์ทะเลบางชนิดจึงกลับมาที่ชายฝั่งเดิม" --duration 90
$arcgis-map-shorts produce "ขบวนรถไฟข้ามภูเขาได้อย่างไร" --duration 150
```

หรือพิมพ์ `/skills` แล้วเลือก *ArcGIS Map Shorts* · สกิลตั้ง `allow_implicit_invocation: false` (เรียกเองเท่านั้น) · ถ้า Codex รันใน sandbox ที่ปิดเน็ต ให้อนุญาตเครือข่ายและคำสั่ง `node`, `ffmpeg` เมื่อถูกถาม

### Google Antigravity

```text
/arcgis-map-shorts plan "ทำไมสัตว์ทะเลบางชนิดจึงกลับมาที่ชายฝั่งเดิม" --duration 90
/arcgis-map-shorts produce "ขบวนรถไฟข้ามภูเขาได้อย่างไร" --duration 150
```

หรือพิมพ์ในแชท `ใช้สกิล arcgis-map-shorts produce "..."` · ถ้าไม่เห็นสกิล ให้ติดตั้งแบบโปรเจกต์ (`--scope project`) แล้วเปิดโฟลเดอร์นั้นเป็น workspace (รุ่นเก่าบางรุ่นใช้ `.agent/skills/`)

### รันคำสั่งเองโดยไม่ผ่าน AI

```bash
A=~/.claude/skills/arcgis-map-shorts/scripts/amp.mjs
node $A new ./videos/turtles --title "เต่าทะเลกลับบ้าน" --duration 72
node $A plan ./videos/turtles
node $A voice ./videos/turtles --audition     # สร้างเสียง 1.30× และ 1.35×
node $A review ./videos/turtles              # เปิด output/review.html ฟังตรวจคำยาก
node $A review ./videos/turtles --approve
node $A produce ./videos/turtles
```

---

## 4. ผลลัพธ์ (ในโฟลเดอร์โปรเจกต์ `output/`)

| ไฟล์ | |
|---|---|
| `final.mp4` | H.264/AAC 1080×1920 (หรือ 1920×1080) 30 fps ฝังซับสองภาษา |
| `preview.mp4` | กรณีไม่มีเสียงจริง/ยังไม่ผ่านด่านตรวจ — ติดป้าย PREVIEW |
| `captions.bilingual.ass` | ซับสี ขอบดำ เวลาไฮไลต์ |
| `captions.th.srt`, `captions.en.srt` | อัปโหลดเป็นซับเลือกภาษา |
| `editable-project/` | JSON บท ไทม์ไลน์ ข้อมูล เสียง — แก้แล้วเรนเดอร์ใหม่ได้ |
| `plan.md`, `storyboard/` | แผนและภาพสตอรีบอร์ด |
| `qc-report.md`, `contact-sheet.jpg`, `qc/` | รายงานตรวจคุณภาพ |

## 5. สิ่งที่คุณต้องตัดสินใจเอง

1. **เงื่อนไขการใช้ภาพ Esri World Imagery** (Esri Master License Agreement) — สกิลแสดงเงื่อนไขล่าสุด คุณยืนยันแล้วจึงส่งออกงานจริง (`imagery.terms_reviewed: true`)
2. **ความเร็วเสียง** 1.30× หรือ 1.35×
3. **ฟังเสียงพากย์** คำยาก ตัวเลข หน่วย จังหวะ แล้วอนุมัติ

## 6. ทดสอบ

```bash
cd ~/.claude/skills/arcgis-map-shorts && npm test
```

## โครงสร้าง repo

```
.claude/skills/arcgis-map-shorts/   ต้นฉบับสกิล (SKILL.md, scripts, references, templates, assets, tests)
dist/                               ZIP สำหรับแอป Claude และสกิลแบบพกพา (สร้างด้วย scripts/build-zip.mjs)
AGENTS.md, GEMINI.md                คำแนะนำสำหรับ Codex / Antigravity เมื่อเปิด repo นี้เป็น workspace
```

## สัญญาอนุญาต

- โค้ด ไอคอน และเสียงเอฟเฟกต์ของสกิล: MIT (`LICENSE`)
- ฟอนต์ Kanit, Noto Sans: SIL Open Font License (ดาวน์โหลดตอน `npm run setup`)
- Natural Earth: public domain · flag-icons: MIT
- ภาพดาวเทียม © Esri และผู้ให้ข้อมูล — ใช้ภายใต้เงื่อนไขของ Esri และต้องแสดงเครดิตในวิดีโอ
- เสียง ElevenLabs อยู่ภายใต้เงื่อนไขบัญชี ElevenLabs ของผู้ใช้
