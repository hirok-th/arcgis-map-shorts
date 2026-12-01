# สัญญาโปรเจกต์ (ไฟล์ที่ต้องแก้ต่อหัวข้อ)

```
<project>/
  project.json      ตั้งค่า + places + geodata + countries + objects + sfx
  script.json       บทพากย์ (ไทย) + คู่ความหมายอังกฤษ
  timeline.json     camera keyframes + events
  evidence.json     รายการหลักฐาน (แหล่ง หน่วย วันที่ ความแน่ชัด)
  data/             GeoJSON ที่มีแหล่งข้อมูล
  assets/objects/   <id>_top.svg, <id>_side.svg, ชิ้นส่วน rig
  assets/icons/     ไอคอนเฉพาะเรื่อง
  audio/            (สร้างอัตโนมัติ) lines/*.mp3+json, narration.raw.wav, narration.1.30x.wav, narration.1.35x.wav, narration.wav, alignment*.json
  build/            (สร้างอัตโนมัติ) timeline.resolved.json, sfx.wav, sfx.cues.json, layout.jsonl, video.noaudio.mp4
  output/           plan.md, storyboard/, review.html, final.mp4|preview.mp4, captions.*, qc/, contact-sheet.jpg, qc-report.md, editable-project/
```

## project.json

| ฟิลด์ | ความหมาย |
|---|---|
| `meta.title/topic/aspect/fps/duration_s/tail_s/output_name` | ค่าคลิป (`aspect` 9:16 หรือ 16:9) |
| `imagery.*` | แหล่งภาพ ArcGIS + `terms_reviewed` (ต้อง true ก่อน export) + `credit_override` |
| `voice.*` | `voice_id`, `model_id`, `tempo` (1.30/1.35), `tempo_locked_by_user`, `settings`, `persona`, `reference_audio`, `pronunciation_watch` |
| `captions.*` | ฟอนต์ สี ขนาด ตำแหน่ง ความหนาขอบ แยก `portrait`/`landscape` |
| `style.palette` | สีตามหน้าที่ (ดู visual-language.md) |
| `style.credit` | ตำแหน่งเครดิตภาพในเฟรม |
| `sfx` | `enabled, hook_impact, master_db, ambience[{name,from,to,gain_db,file}], cues[], files{name:{file,gain_db,source,license}}` |
| `music` | `file, gain_db, source, license` (ต้องมีสิทธิ์ใช้) |
| `countries[]` | `{iso2, name_th, aliases[], period, flag, mode, anchor, focus_lift, auto}` |
| `places[]` | `{id, name_th, coord:[lon,lat], source_id, certainty}` |
| `geodata[]` | `{id, type: line|polygon|point, file|coordinates|geometry, source_id, units, date, certainty, anchor}` |
| `objects{}` | `{id: {description, top, side, size_px, heading_offset_deg, motion{heading,bob_px,bob_hz,roll_deg,cycle_hz}, rig{top[],side[]}}}` |

rig part: `{id, img, pos:[x,y] (px ในภาพหลัก), pivot:[x,y] (px ในภาพชิ้นส่วน), swing_deg, hz, phase (×π), rest_deg, z: under|over}`

## script.json

```json
{ "lines": [
  { "id": "L1", "th": "...ข้อความไทยที่ส่งเข้า TTS ตรงตัว...", "voice_tags": "[serious] ", "pause_after_ms": 260,
    "pairs": [ { "th": "ส่วนที่ 1", "en": "Part one" }, { "th": "ส่วนที่ 2", "en": "part two." } ],
    "en_order": [1, 0], "seed": 42 }
]}
```

- `pairs[].th` ต่อกัน (ไม่นับช่องว่าง) ต้องเท่ากับ `th` — ตัวตรวจจะแจ้งถ้าไม่ตรง
- `en_order` ใช้เมื่อลำดับวลีอังกฤษต่างจากไทย ไฮไลต์อังกฤษยังผูกกับความหมายของคำไทยที่ได้ยิน
- `page_break: true` ใน pair บังคับขึ้นหน้าซับใหม่
- เขียนตัวเลขและหน่วยแบบที่ต้องการให้อ่านออกเสียง (เช่น “1.8 เมตร” หรือ “หนึ่งจุดแปดเมตร”) แล้วฟังตรวจ

## evidence.json

```json
{ "sources": [ { "id": "noaa2024", "title": "...", "url": "https://...", "accessed": "2026-12-02", "publisher": "..." } ],
  "claims":  [ { "text": "...", "value": 420, "units": "km", "date": "2024", "source_id": "noaa2024", "certainty": "reported", "line": "L1" } ] }
```
