# Timeline: camera keyframes + events

`timeline.json` แยกสองส่วน: `camera` (กล้อง) และ `events` (วัตถุ/กราฟิก) ทุกอีเวนต์มี **เวลา** (`at` หรือ `t`), **จุดยึด** (`anchor`/`params.path`/`params.area`) และ **ช่วงคำพากย์** (`speech` คำนวณจาก `at` บนเสียงจริง)

## การผูกเวลา

```json
"at":    { "line": "L3", "phrase": "ชายฝั่ง", "occurrence": 1, "edge": "start", "offset": 0.0 },
"until": { "line": "L4", "phrase": "เมตร", "edge": "end", "offset": 0.6 },
"dur": 2.5
```

- `at` = วินาทีที่เริ่มออกเสียง `phrase` ในบรรทัดนั้น (จาก ElevenLabs character timestamps หลัง atempo); `edge:"end"` = จบคำ; `offset` วินาที
- ไม่มี `dur` แต่มี `until` → `dur = until − at`; ไม่มีทั้งคู่ → 2.5 s
- `t` (วินาทีตายตัว) ใช้ได้ แต่ไม่แนะนำสำหรับงานจริง
- ตัวเลือกทั่วไป: `in_s`, `out_s`, `post` (ค้างหลังจบ), `sfx` (`"pop"`, `false`, `{name, gain_db, offset}` หรือ array), `reveal:true` (riser + impact ก่อนเฉลย)

## Camera keyframe

```json
{ "id": "K2", "at": {"line":"L2","phrase":"เส้นทาง"}, "center": [102.4, 11.4] | "place:port" | "country:TH" | "geodata:route",
  "zoom": 7.0, "rotation": 0, "tilt": 0, "hold": 2.0, "ease": "inOutCubic", "arc_zoom": 0, "sfx": {"name":"whoosh","gain_db":-12} | false }
```

กล้องเคลื่อนจาก key ก่อนหน้า (หลัง `hold`) ไปถึง key นี้ตรงเวลา `at` — `zoom` เป็นซูม Web Mercator มาตรฐาน (ส่งเป็น scale ให้ ArcGIS), `arc_zoom` = ถอยกล้องกลางทางเมื่อบินไกล, `tilt` = มุมกด (องศา)

## จุดยึด (anchor/center/from/to/origin/targets)

`[lon, lat]` · `"place:<id>"` (project.places) · `"country:<ISO2>"` (จุด label Natural Earth) · `"geodata:<id>"` (centroid/anchor)

## อีเวนต์ที่รองรับ

| type | ใช้เมื่อ | params หลัก |
|---|---|---|
| `pin` | จุดสำคัญ + ป้าย | `label, value, unit, icon, label_dir, radius, color` |
| `route_draw` | เส้นทางวาดตามลำดับ | `path` (geodata id หรือ coords), `dashed, dash, march, color, width, glow, arrow, draw_s, ease, approx_label, rider:{object,size_px}` |
| `pulse_ring` | วงแหวนกระเพื่อม | `rings, period, radius, color` |
| `area_highlight` | ขอบพื้นที่/ประเทศ | `area:"geodata:id"` หรือ `country:"KH"`, `fill, fill_alpha, stroke, dashed, pulse, label` |
| `focus_lift` | ยก 2.5D เฉพาะสิ่งที่ไฮไลต์ | `area`, `lift_px` (12–24), `rise_s` (0.25–0.45), `side, edge`, `object` |
| `gauge` | มาตรวัด | `value, min, max, unit, decimals, label, pos, sweep_s, colors` |
| `counter` | ตัวเลขนับขึ้น | `from, to, unit, decimals, label, pos, size, count_s` |
| `scan` | แถบสแกนในพื้นที่ | `area, period, direction, color` |
| `rain` | ฝน | `anchor`+`radius` หรือ `area`, `drops, angle, speed, intensity` |
| `flow` | เส้นไหล (กระแสน้ำ ลม การจราจร) | `lines:[geodata ids/coords], speed, color, heads` |
| `icon_chain` | ไอคอนต่อกันเล่าจำนวน | `icon, count, per_row, size, step, circle:[index], dim_after, label, pos` |
| `split_cross_section` | ภาพตัดข้างบน 40/ล่าง 60 (16:9 ซ้าย/ขวา) | `sky, water{level,colors,dashed_level,level_label}, ground{profile,colors,layers}, items[], disclaimer` |
| `world_arcs` | เส้นโค้งข้ามภูมิภาค (great-circle) | `origin, targets:[coord | {coord,color}], height, stagger, draw_s, dashed` |
| `country_flag_wave` | ธงโบกบนแผนที่ภายในเขตประเทศ เมื่อเอ่ยชื่อประเทศ | อัตโนมัติจาก `project.countries`; manual: `iso2, flag, geometry, fill_alpha, lift, show_label` |
| `label` | ป้ายกรมท่า + เส้นนำ | `text, value, unit, dir, leader` |
| `arrow` | ลูกศรฟ้าใหญ่ชี้ทิศ | `from, to, bend, width, color` |
| `measure` | เส้นวัดปลายขีด + ป้ายตัวเลข | `from, to, text, value, unit` |
| `question_ring` | วงแหวน + ? ก่อนเฉลย | `radius` |
| `object` | วัตถุหลัก (มุมบน) ยึดพิกัดหรือวิ่งตามเส้น | `object, view, heading, size_px, path, from, to, travel_s` |
| `check_mark` | ถูก/ผิด | `ok, size, pos` |
| `badge` | ป้ายเล็ก เช่น “ภาพจำลอง ไม่ตรงสัดส่วน” | `text, pos` |
| `period_label` | ป้ายช่วงเวลา | `text, pos, size` |

เลือกเปิดเฉพาะอีเวนต์ที่ใช้เล่าเรื่องนั้น — ไม่ต้องใช้ครบทุกชนิดในหนึ่งคลิป

## split_cross_section.items

`{kind:"object", object, x, on:"water|ground", size_px, draft, bob_px, flip, at}` ·
`{kind:"icon", icon, x, count, spacing, size, depth}` · `{kind:"rock", x, size}` ·
`{kind:"check"|"cross", x, on:"free", y}` · `{kind:"value", x, text, value, unit, above}` ·
`{kind:"dim", x, y0, y1, text}` · `{kind:"text", x, text}` — `x,y` เป็นสัดส่วน 0–1 ของแผงภาพ, `at` = วินาทีหลังเริ่ม split

## country_flag_wave อัตโนมัติ

1. ตัวระบบสแกน alignment ของเสียงจริงหา `countries[].name_th` และ `aliases` (ชื่อย่อ ชื่อตามยุค) — ชื่อที่ยาวกว่าจับก่อน
2. ธงขึ้นที่ **ตัวอักษรแรกของชื่อ** โบก 1.5–2.5 s (`flag_defaults.min_s/max_s`)
3. เอ่ยซ้ำขณะธงยังอยู่ → ยืดเวลาและโบกต่อ (ไม่สร้างธงใหม่)
4. หลายประเทศ → เปิดตามลำดับเสียง
5. **ค่าเริ่มต้น (ไม่มีธงเสา)**: ลายธงโบกเต็มพื้นที่ภายในเส้นเขตแดนประเทศบนแผนที่ (ตัดตาม polygon จริง, โคนธงฝั่งตะวันตก คลื่นไหลไปปลายธง ปลายแกว่งแรงกว่า แสงเงาตามรอยพับ, ภาพดาวเทียมจาง ๆ ทะลุ `fill_alpha` 0.8) + ขอบขาวเรือง + ป้ายชื่อประเทศ; `focus_lift:true` → ยกพื้นที่ธงพร้อมเงา
   - เขตแดนจาก Natural Earth 1:50m; ประเทศตามยุคหรือพื้นที่พิพาทให้ตั้ง `countries[].geometry: "geodata:<id>"`
   - (ตัวเลือกเสริมที่ไม่ใช้เป็นค่าเริ่มต้น: `mode:"pole"`)
6. ประเทศตามยุค: ใส่ไฟล์ธงยุคนั้นใน `assets/` แล้วตั้ง `countries[].flag` + `period`; ใส่อีเวนต์ manual ที่มี `iso2` เดียวกันเพื่อปิดอัตโนมัติ
