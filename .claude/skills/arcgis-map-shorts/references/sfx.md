# เสียงประกอบฉาก เอฟเฟกต์ และเสียงเปลี่ยนฉาก

เสียงทุกตัวในไลบรารีสังเคราะห์ขึ้นใหม่ในสกิลนี้ (`scripts/sfx.mjs`) — เป็นงานต้นฉบับ ไม่มีลิขสิทธิ์บุคคลที่สาม ไฟล์ตัวอย่างอยู่ที่ `assets/sfx/*.wav` (สร้างโดย `npm run setup`)

## ความแม่นยำของเวลา

- สร้าง `build/sfx.wav` แบบ **sample-accurate (48 kHz)**: วางคิวที่ `round(t × 48000)` ตรงกับเวลาอีเวนต์/กล้องที่ resolve จากเสียงจริง → ตรงเฟรมวิดีโอ 30 fps
- `build/sfx.cues.json` บันทึกทุกคิว (ชื่อ เวลา เฟรม ที่มา) ให้ตรวจ/แก้
- มิกซ์: เสียงพากย์ loudnorm −16 LUFS → SFX/ดนตรีถูก duck ด้วย sidechaincompress ใต้เสียงพากย์ → limiter → AAC 192k

## การจับคู่อัตโนมัติ

| สิ่งที่เกิดในภาพ | เสียง | จังหวะ |
|---|---|---|
| ฮุกเปิด (อีเวนต์แรก < 5 s) | `impact` | ตรงอีเวนต์แรก |
| กล้องเปลี่ยนสเกล/ตำแหน่งชัด (Δzoom ≥ 0.6 หรือแพนไกล) | `whoosh` (in = ซูมเข้า เสียงสูงขึ้น / out = ถอย) | ยอดเสียงตรงช่วงกล้องเร็วที่สุด, ความยาวตามระยะเวลาเคลื่อน |
| `split_cross_section` เข้า/ออก | `swoosh` ×2 | ตอนแบ่งจอ และตอนเส้นแบ่งหาย |
| `pin`, `label`, `pulse_ring`, `badge`, `period_label` | `pop` | ตรงจุดปรากฏ |
| `icon_chain` | `pop` ต่อไอคอน | ทุก `step` วินาที |
| `route_draw` | `draw` (ขีดเส้น) | ตลอดการวาด |
| `counter` | `tick` รัว + `ding` ตอนจบ | ทุก 70 ms จนนับเสร็จ |
| `gauge`, `scan` | `scan` | ตลอดการกวาด |
| `area_highlight`, `focus_lift` | `shimmer` | ตอนยก/เรือง |
| `measure` | `zoom_zip` | ตอนเส้นวัดยืด |
| `question_ring` | `question` | ตอนวงแหวนขึ้น |
| `check_mark` / `items.check` | `check` (chime 2 โน้ต) | ตอนขึ้น |
| `country_flag_wave` | `flag_flutter` (ผ้าสะบัด) | ตลอดการโบก |
| `rain` | `rain` | ตลอดอีเวนต์ |
| `flow` | `flow` | ตลอดอีเวนต์ |
| `world_arcs` | `arcs` | ตอนเส้นโค้งพุ่ง |
| `arrow` | `swoosh` | ตอนลูกศรยืด |
| อีเวนต์ `reveal: true` | `riser` 1.6 s → `impact` | riser จบตรงจังหวะเฉลย |

เสียงบรรยากาศ: `project.sfx.ambience: [{ "name": "ocean"|"wind"|"rain"|"flow", "from": 0, "to": 72, "gain_db": -30 }]`
อื่น ๆ: `horn` (เรือ), `clack` (รถไฟ) ใส่ผ่าน `sfx` ของอีเวนต์หรือ `project.sfx.cues`

## ปรับแต่ง

- ต่ออีเวนต์: `"sfx": false` · `"sfx": "ding"` · `"sfx": [{"name":"horn","offset":0.2,"gain_db":-14}]`
- ต่อกล้อง: `camera[].sfx = false | {name, gain_db}`
- ทั้งคลิป: `sfx.enabled`, `sfx.master_db`, `sfx.hook_impact`
- ใช้ไฟล์เสียงภายนอก: `sfx.files.<name> = { file, gain_db, source, license }` — ต้องมีสิทธิ์ใช้และบันทึกแหล่ง/สัญญาอนุญาต
- ดนตรีประกอบ: `music.file` + `music.license` (ต้องมีสิทธิ์ใช้) ถูก duck ใต้เสียงพากย์อัตโนมัติ

ฟังไฟล์สุดท้ายเสมอ — SFX ต้องไม่กลบเสียงพากย์
