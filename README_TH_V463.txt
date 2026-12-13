WANDERER SHOP v4.63 TEST — ปรับแจ้งเตือนหน้าเว็บ
ฐาน: v4.62 TEST ที่ส่งก่อนหน้านี้ (คงระบบกู้คืน JSON และรีเซ็ตรหัสผ่าน)
แจ้งเตือนเฉพาะ READY_FOR_DELIVERY (พร้อมส่งมอบ), COMPLETED (จัดส่งเสร็จแล้ว) และแชทจากอีกฝ่ายที่ยังไม่อ่าน
ไม่แสดงสถานะรอชำระ รอตรวจสลิป รอดำเนินการ กำลังดำเนินการ ยกเลิก หรือข้อความที่ตัวเองส่ง
รายการออเดอร์ล่าสุดสูงสุด 20 รายการ, แชทที่ยังไม่อ่านสูงสุด 20 ห้อง; ตรวจข้อมูลทุก 45 วินาทีขณะเปิดหน้าเว็บ
เปิดกระดิ่งเพื่ออ่านสถานะจัดส่ง (ตัวนับการเปลี่ยนแปลงเริ่มใหม่เมื่อโหลดหน้าเว็บ); ข้อความแชทจะหายจากรายการเมื่ออ่านผ่านระบบแชทเดิม
ไม่ใช่ push notification เมื่อปิดเว็บไซต์; ไม่เปลี่ยน LINE OA หรือ Google Sheets

ติดตั้ง: สำรองไฟล์เดิมก่อน แตก ZIP ลง D:\WANDERER_SHOP\Wanderer_GitHub โดยรักษาโฟลเดอร์ test-env และ tests
ใช้ wrangler.dev.remote.toml เดิมที่ชี้ Worker wanderer-api-dev / D1 wanderer-shop-db-dev เท่านั้น
คงไฟล์ฐานข้อมูล Migration เดิม, tests/sheets-fixture.mjs, test-env/schema.sql, Apps_Script_TEST_V427.gs และ test-env/Apps_Script_TEST_V460.gs
ไม่ต้อง Migration ใหม่หาก TEST รุ่นเดิมมีตาราง orders, chat_rooms, chat_messages ครบ
PowerShell:
  cd "D:\WANDERER_SHOP\Wanderer_GitHub"
  node .\tests\local-regression.mjs
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\DEPLOY_TEST_V463.ps1
พิมพ์ TEST เมื่อผ่านการตรวจสอบและยืนยันเป้าหมาย
เปิด https://wanderer-shop-test.pages.dev/ และกด Ctrl+F5
ตรวจ https://wanderer-api-dev.wanderer-shop.workers.dev/health ให้ได้ v4.63 และ channel TEST
ทดสอบรอชำระ/รอตรวจสลิปไม่ขึ้นกระดิ่ง, พร้อมส่งมอบ/จัดส่งเสร็จแล้วแสดง, ส่งแชททั้งสองฝั่ง, อ่านแล้วหาย, ไม่เห็นข้อมูลข้ามบัญชี
รอบแก้ไขนี้: ตรวจ node --check ผ่าน worker.mjs, members.mjs, chat.mjs และ tests/local-regression.mjs; ยังไม่ได้รัน Local Regression ครบชุดหรือทดสอบ PowerShell Windows, browser และ Cloudflare จริง
ไม่ Deploy Production, ไม่ push GitHub, ไม่เปลี่ยน config หรือ secret
แก้ไขสคริปต์ Deploy ให้ตรวจ v4.63 TEST และ Build ให้หยุดหาก HTML ไม่ใช่ v4.63 Live
ก่อน Commit ให้ตรวจระบบ Deploy อัตโนมัติ และข้อมูลลับในไฟล์ทั้งหมด
ย้ายไฟล์ทดสอบและ schema/seed เดิมไปยัง tests/ และ test-env/ ตามโครงสร้าง ไม่รัน Migration ซ้ำ
