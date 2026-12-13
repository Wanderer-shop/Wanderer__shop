WANDERER SHOP v4.64 TEST
1. สำรองไฟล์เดิม และแตก ZIP ทับโฟลเดอร์โปรเจกต์ development-ui โดยรักษาโครงสร้างโฟลเดอร์
2. ใช้ node .\tests\local-regression.mjs และตรวจว่า exit code = 0
3. ใช้ powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\DEPLOY_TEST_V464.ps1
4. สคริปต์ตรวจ TEST Worker/D1 UUID และถาม TEST ก่อน deploy; ห้ามใช้ wrangler deploy แบบไม่ระบุ config
5. เปิด https://wanderer-shop-test.pages.dev/ และ Ctrl+F5
แก้: รองรับ ID ภาษาไทยจาก CSV import, ข้อผิดพลาดระบุชื่อรายการ, modal รีเซ็ตพื้นหลังทึบ, การ์ดแจ้งเตือนแยกประเภท/สถานะอ่าน, กรอง LINE order ที่สร้างมาพร้อมสถานะพร้อมส่งมอบ
ไม่เปลี่ยน D1 schema, ไม่เปลี่ยน production config, ไม่ต้อง migration เพิ่ม
ข้อจำกัด: ยังไม่ได้ทดสอบไฟล์ JSON จริงหรือ Browser/Windows/Cloudflare ออนไลน์ สถานะอ่านอยู่ในหน่วยความจำของหน้าเว็บ ไม่ใช่การอ่านแชทในฐานข้อมูล และยังไม่มีปุ่มเปิดห้องแชทโดยตรง