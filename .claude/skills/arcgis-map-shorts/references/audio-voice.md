# เสียงพากย์ ElevenLabs ประจำช่อง

## ค่าประจำช่อง

| รายการ | ค่า |
|---|---|
| Voice | `ArcGIS Map Shorts - Thai Narrator` (Voice Design, Voice 1.2) |
| Voice ID | `XIQF40QhaIi7gSvlD6pv` — ถ้าตั้ง `ELEVENLABS_VOICE_ID` จะใช้ค่านั้นก่อน (ต้องเป็นบัญชีที่สร้างเสียงนี้) |
| API key | `ELEVENLABS_API_KEY` (environment เท่านั้น ห้ามเขียนลงไฟล์/ลง log) |
| โมเดล | ที่รองรับไทยในบัญชี เช่น `eleven_v4` หรือ `eleven_v3` — เลือกตามผลฟัง แล้วล็อกใน `project.voice.model_id` |
| tempo | `1.30×` (ค่าเริ่มต้นแบบแก้ได้) หรือ `1.35×` ด้วย FFmpeg `atempo` คงระดับเสียงสูงต่ำ จากเสียงต้นฉบับเดียวกัน |
| บันทึกใน config | `voice_id`, `model_id`, `tempo`, `settings` → ใช้เสียงเดิมทุกตอน |

ตรวจเสียงมีอยู่จริงโดยไม่ใช้เครดิต: `node scripts/amp.mjs check --live` (ตรวจแล้ว 2026-12-02: พบ “ArcGIS Map Shorts - Thai Narrator”)

## บุคลิก

ชายไทยสำเนียงไทยกลาง เสียงทุ้มกังวาน ออกเสียงชัด ดุดันแบบคุมอารมณ์ เปิดฮุกหนักแน่น เพิ่มแรงกดดันตามเนื้อหา เว้นจังหวะสั้นก่อนเฉลย ออกชื่อสถานที่ ตัวเลข หน่วย และวรรณยุกต์ให้ครบ

- ไฟล์เสียงแนบของผู้ใช้เป็นตัวอ้างอิงบุคลิก (`voice.reference_audio`) — ใช้เทียบตอนฟัง ไม่ได้ส่งเข้า API; สร้างเสียงจากบทใหม่ของแต่ละคลิปเสมอ
- กำกับอารมณ์รายบรรทัดด้วย `voice_tags` ของ eleven_v3 เช่น `"[serious] "`, `"[tense] "` (ระบบตัดแท็กออกจาก alignment อัตโนมัติ)
- เว้นจังหวะก่อนเฉลยด้วย `pause_after_ms` (เช่น 400–600 ms หลังบรรทัดคำถาม)

## ขั้นตอน

1. `node scripts/amp.mjs voice <project> --audition`
   - สังเคราะห์ทีละบรรทัดผ่าน `POST /v1/text-to-speech/{voice_id}/with-timestamps` (ได้ timestamps ระดับตัวอักษรจากโมเดลจริง)
   - ต่อบรรทัดพร้อมช่วงเงียบแบบ sample-accurate → `audio/narration.raw.wav`
   - สร้าง `narration.1.30x.wav` และ `narration.1.35x.wav` (atempo) พร้อม alignment ที่สเกลเวลา ÷ tempo
   - ค่าที่เลือก (`voice.tempo`) ถูกคัดลอกเป็น `narration.wav` + `alignment.json` — **ทุกอย่าง (แผนที่ ธง มาตรวัด ซับ SFX) จับเวลาจากไฟล์นี้**
   - แคชต่อบรรทัดด้วย hash ของ (ข้อความ, voice, model, settings) — รันซ้ำไม่เสียเครดิต
2. ให้ผู้ใช้ฟัง 1.30× กับ 1.35× เลือก แล้วตั้ง `voice.tempo` + `tempo_locked_by_user: true`
3. `output/review.html`: คลิกคำเพื่อฟังช่วงเวลาที่ใช้ไฮไลต์ คำสีทอง = `pronunciation_watch`, ตัวเลข, หน่วย
4. แก้ไข:
   - ออกเสียงผิด → แก้การสะกดในบท (เช่นเขียนคำอ่าน) แล้ว `voice --force --lines L3` (โมเดล/เสียง/การตั้งค่าเดิม)
   - เวลาคำคลาด → `audio/alignment.overrides.json` `[{"line":"L3","phrase":"กิโลเมตร","shift_start":-0.04,"shift_end":0.05}]` แล้วรัน `voice` อีกครั้ง (ใช้แคช)
5. ผู้ใช้ฟังผ่าน → `node scripts/amp.mjs review <project> --approve` (`produce` จะไม่ส่งออกงานจริงก่อนขั้นนี้ เว้นแต่ใช้ `--allow-unreviewed` ซึ่งจะติดป้ายในภาพ)

## ความสอดคล้อง

- บทเปลี่ยน (script hash ไม่ตรง) → alignment เดิมใช้ไม่ได้ ต้องสร้างเสียงใหม่
- ไม่สลับเสียง/โมเดลเงียบ ๆ เมื่อ API ล้ม — รายงานข้อผิดพลาดให้ผู้ใช้
- ไม่มี API key → ผลิตได้เฉพาะ `preview.mp4` (ภาพ + SFX, ซับ timing ชั่วคราว) และต้องแจ้งว่าเป็นพรีวิว
