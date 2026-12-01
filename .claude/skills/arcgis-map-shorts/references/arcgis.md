# คู่มือ ArcGIS World Imagery

## แหล่งภาพ

| รายการ | ค่า |
|---|---|
| Map Viewer | https://www.arcgis.com/apps/mapviewer/index.html?layers=10df2279f9684e4a9f6a7f08febac2a9 |
| Item ID | `10df2279f9684e4a9f6a7f08febac2a9` |
| Metadata | https://www.arcgis.com/sharing/rest/content/items/10df2279f9684e4a9f6a7f08febac2a9?f=pjson |
| MapServer | https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer |
| SDK | ArcGIS Maps SDK for JavaScript 4.34 (`imagery.arcgis_js_version`), `MapView` 2D |
| ระบบพิกัด tile | Web Mercator (WKID 102100 / 3857), LOD0 scale 591,657,527.591555 @96dpi |
| เครดิต (ตรวจ 2026-12-02) | Esri, Vantor, Earthstar Geographics, and the GIS User Community |

ตัวเรนเดอร์โหลด `TileLayer({ portalItem: { id } })` ถ้าล้มจะลองผ่าน MapServer URL ถ้ายังล้มจะ **ไม่** ส่งออกงานจริง ใน `plan`/`render` จะสลับเป็นภาพจำลอง (วาดจาก Natural Earth) พร้อมแถบแดง “PREVIEW · ภาพจำลองแผนที่ — <สาเหตุ>” และ `render-info.json → map_mode: "mock"`

`ARCGIS_API_KEY` (ถ้ามี) ถูกตั้งใน `esriConfig.apiKey` ตอนรันเท่านั้น ไม่ถูกเขียนลงไฟล์

## พิกัดและการฉาย

- เก็บพิกัดทุกอย่างในโปรเจกต์แบบ WGS84 `[longitude, latitude]`
- ทุกเฟรม: `cameraAt(t)` → `{lon, lat, zoom, rotation, tilt}` → `view.goTo({center, scale: 591657527.591555 / 2^zoom, rotation}, {animate:false})` → รอ `view.updating === false` (สูงสุด 25 วินาที/เฟรม นับ timeout ใน QC) → วาดกราฟิก
- `planePt(lon,lat)`: Web Mercator → px ด้วยสูตรเดียวกับ tile (256·2^zoom px ต่อโลก) หมุนตาม `rotation` (ตามเข็มนาฬิกา) — ทดสอบกับ `view.toScreen()` ที่ zoom 6.6, 9.37, 12.81 และ rotation 25° คลาดสูงสุด 0.000 px
- เหตุที่ส่ง `scale` แทน `zoom`: ArcGIS ประมาณ scale **เชิงเส้น** ระหว่าง LOD เมื่อ zoom เป็นเศษส่วน ทำให้คลาดจาก 2^z ได้ถึง ~6% (วัดได้ 5–13 px ก่อนแก้)
- `tilt` (มุมกด) ใช้ CSS perspective กับระนาบแผนที่ + overlay ระนาบเดียวกัน กราฟิกตั้งตรง (ป้าย ธง วัตถุ) วางด้วย `screenPt()` ที่คำนวณ perspective เดียวกัน
- การกระโดดข้ามเส้นแบ่งวันใช้ระยะสั้นที่สุดรอบโลก
- **แผนที่เต็มเฟรมเสมอ**: มุมกดขยายระนาบ (`tiltScale`) ให้ขอบบนไม่ว่าง, ช่วงเบลอขยายระนาบ 4σ ทุกด้านกันขอบดำจากเบลอ, ฉากแบ่งจอเลื่อนระนาบแล้วตัดเฉพาะส่วนแผนที่; ทะเลสีน้ำเงินเข้มเรียบเป็นภาพจริงของ World Imagery (ตรวจด้วยพื้นหลังสีทดสอบแล้ว) — QC รายงาน “แผนที่เต็มเฟรม” ทุกการเรนเดอร์

## Geometry ที่มีแหล่งข้อมูล

- เส้นทาง/เขตแดน/ขอบพื้นที่: GeoJSON ใน `data/` อ้างจาก `project.geodata[]` พร้อม `source_id`, `units`, `date`, `certainty` (`measured | reported | estimated | approximate | schematic`)
- เขตแดนประเทศสำเร็จรูป: Natural Earth 1:50m (public domain) `country:XX` — สำหรับเขตแดนตามยุคหรือพื้นที่พิพาท ให้ใช้ geometry เฉพาะยุคจากแหล่งที่ตรวจได้แทน
- ระดับ `approximate`/`schematic` ต้องแสดงป้าย “แนวโดยประมาณ” (`route_draw.params.approx_label`)

## เงื่อนไขการใช้ภาพ — ตรวจก่อน capture/export ทุกงาน

จาก metadata (ตรวจ 2026-12-02): ชั้นข้อมูลอยู่ภายใต้ **Esri Master License Agreement** (ลิงก์ View Summary / View Terms of Use ใน metadata) และระบุว่า layer นี้ไม่ได้มีไว้ export tile สำหรับใช้ออฟไลน์ (สำหรับงาน export ให้พิจารณา *World Imagery (for Export)*)

ขั้นตอน:
1. `node scripts/amp.mjs check --live` ดึง metadata ล่าสุด (เครดิต + licenseInfo)
2. แจ้งผู้ใช้สาระสำคัญและลิงก์ terms ให้ผู้ใช้ตัดสินว่าการเผยแพร่วิดีโอของเขาสอดคล้องเงื่อนไข (ช่องทาง เชิงพาณิชย์หรือไม่ บัญชี ArcGIS ที่ใช้)
3. เมื่อผู้ใช้ยืนยัน ตั้ง `imagery.terms_reviewed: true` และบันทึกสรุปใน `imagery.terms_notes` — `produce` จะไม่ export งานจริงถ้ายังเป็น `false`
4. เครดิตในเฟรมใช้ `layer.copyright` สด (หรือ `imagery.credit_override`) ใส่คำนำ “ภาพดาวเทียม:” และต้องอ่านได้บนมือถือ

เอเจนต์ไม่ใช่ที่ปรึกษากฎหมาย ให้รายงานข้อความเงื่อนไขตามจริงและให้ผู้ใช้ตัดสินใจ
