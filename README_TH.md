# WANDERER SHOP TEST

Worker คือ `wanderer-api-dev`, D1 คือ `wanderer-shop-db-dev` และ Pages คือ `wanderer-shop-test` โดยใช้ branch `production` ของโปรเจกต์ Pages ทดสอบ

ตัวสร้างหน้า TEST อ่าน `index.html` ล่าสุดและเปลี่ยน API ในสำเนาเท่านั้น นโยบาย CSP จำกัด Fetch/XHR จากสำเนาให้ไปได้เฉพาะ Worker ทดสอบ จึงใช้ทดสอบ UI โดยไม่ส่งการแจ้งเตือน LINE OA หรือคำขอไป Google Sheets จริง Worker TEST ไม่มี URL หรือ Secret ของ Sheets จริง ข้อมูลตัวอย่างมีเฉพาะแค็ตตาล็อก ออเดอร์ ต้นทุน และสถิติจำลอง

## ตั้งรหัสผ่านแอดมิน TEST

เปิด PowerShell ในโฟลเดอร์โปรเจกต์แล้วรันคำสั่งนี้ด้วยบัญชี Wrangler ที่เข้าถึง D1 TEST ได้ สคริปต์ตรวจชื่อและ UUID ของ D1 ก่อนถามรหัสผ่านใหม่และให้ยืนยันอีกครั้ง โดยซ่อนอักขระที่พิมพ์ ตั้งรหัสเฉพาะ TEST ที่ต่างจากรหัสเว็บจริงและมีความยาว 12–128 ตัวอักษร D1 เก็บค่าแฮช PBKDF2-SHA256 พร้อม salt และ Session เก่าของแอดมิน TEST จะถูกยกเลิก

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\test-env\Set-TestAdminPassword.ps1
```

เข้าสู่ [หน้า TEST](https://wanderer-shop-test.pages.dev/) แล้วเลือก **ผู้ดูแลระบบ** ใช้อีเมล `s6741050006@kktech.ac.th` กับรหัสที่ตั้งใน PowerShell

## เตรียมและรันในเครื่อง

รันจากราก repository ใช้ PowerShell แบบ process-local สำหรับไฟล์สคริปต์หากเครื่องตั้งนโยบายปิดการรันสคริปต์

```powershell
node .\tests\local-regression.mjs
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\test-env\Initialize-TestDb.ps1
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\test-env\Build-TestSite.ps1 -Local

# เทอร์มินัลที่หนึ่ง
$env:CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV = 'false'
wrangler.cmd dev --local --config .\wrangler.dev.toml --persist-to .\.wrangler\dev-isolated --ip 127.0.0.1 --port 8787

# เทอร์มินัลที่สอง
python -m http.server 8788 --bind 127.0.0.1 --directory .\site-dev-local
```

เปิด `http://127.0.0.1:8788` และตรวจ `http://127.0.0.1:8787/health` ก่อนทดลองเขียนข้อมูล ในเครื่องเปล่าสามารถตั้ง `ADMIN_BOOTSTRAP_SECRET` เฉพาะ local ผ่านตัวเลือก `--var` เพื่อสร้างแอดมินจำลองด้วย `POST /auth/bootstrap` และส่ง header `X-Bootstrap-Secret` กับ JSON ที่มี `email`, `name` และ `password` จากนั้นสมัครสมาชิกจำลองผ่านหน้าเว็บได้ตามปกติ

## สร้างและเผยแพร่ TEST ภายหลังเมื่อได้รับอนุญาต

ตรวจว่าบัญชี Cloudflare ที่ใช้งานคือ `Wanderer_shop` และโปรเจกต์ `wanderer-shop-test` ตั้ง Production Branch เป็น `production` อยู่แล้ว ถ้า D1 ทดสอบมีอยู่แล้วให้ข้ามคำสั่งสร้าง แล้วใช้ตัวตรวจชื่อกับ UUID ตามขั้นตอนเดิม

```powershell
wrangler.cmd whoami
wrangler.cmd d1 create wanderer-shop-db-dev --config .\wrangler.dev.toml --location apac --update-config=false
if ($LASTEXITCODE -ne 0) { throw 'D1 creation failed' }

$dbJson = wrangler.cmd d1 list --json --config .\wrangler.dev.toml
if ($LASTEXITCODE -ne 0) { throw 'D1 listing failed' }
$dbList = ($dbJson -join "`n") | ConvertFrom-Json
$devD1 = @($dbList | Where-Object name -eq 'wanderer-shop-db-dev')
if ($devD1.Count -ne 1 -or $devD1[0].uuid -notmatch '^[0-9a-f-]{36}$') {
    throw 'Expected exactly one wanderer-shop-db-dev database'
}
$remoteConfig = Join-Path (Get-Location) 'wrangler.dev.remote.toml'
$template = [IO.File]::ReadAllText((Join-Path (Get-Location) 'wrangler.dev.toml'))
$resolved = $template.Replace('00000000-0000-0000-0000-000000000000', $devD1[0].uuid)
[IO.File]::WriteAllText($remoteConfig, $resolved, [Text.UTF8Encoding]::new($false))

powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\test-env\Initialize-TestDb.ps1 -Config $remoteConfig -Remote
if ($LASTEXITCODE -ne 0) { throw 'TEST schema or migration failed' }
wrangler.cmd deploy --config $remoteConfig
if ($LASTEXITCODE -ne 0) { throw 'TEST Worker deployment failed' }

$health = Invoke-RestMethod 'https://wanderer-api-dev.wanderer-shop.workers.dev/health'
if (-not $health.ok) { throw 'TEST Worker health check failed' }
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\test-env\Build-TestSite.ps1
if ($LASTEXITCODE -ne 0) { throw 'TEST site build failed' }
wrangler.cmd pages deploy .\site-dev-pages --project-name wanderer-shop-test --branch production --commit-dirty=true
```

สำหรับสร้างแอดมิน TEST ภายหลัง ให้ตั้ง Secret ชื่อ `ADMIN_BOOTSTRAP_SECRET` เฉพาะ Worker `wanderer-api-dev` ผ่านแดชบอร์ด แล้วใช้ `POST /auth/bootstrap` กับบัญชีจำลอง การตั้ง Secret เป็นการเปลี่ยนการตั้งค่า Worker จึงอยู่ในขั้นตอนหลังได้รับอนุญาตเช่นกัน

## เตรียม Google Sheets และ Apps Script TEST

1. สร้าง Google Spreadsheet **เปล่า** ชื่อเช่น **Wanderer Shop TEST** ใช้บัญชีที่ได้รับอนุญาตสำหรับ TEST คงสิทธิ์แชร์ของ Spreadsheet เป็นแบบจำกัดและใช้ข้อมูลจำลองเท่านั้น คัดลอก Spreadsheet ID จากส่วนระหว่าง `/d/` กับ `/edit` ใน URL
2. สร้าง **Apps Script project ใหม่** จาก Spreadsheet TEST ผ่าน **Extensions → Apps Script** วางโค้ดทั้งหมดจาก [Apps_Script_TEST_V460.gs](Apps_Script_TEST_V460.gs) ลงใน `Code.gs` แล้ว Save ใน **Project Settings → Script properties** เพิ่ม `TEST_SPREADSHEET_ID` เป็น ID จากข้อแรก และ `SYNC_SHARED_SECRET` เป็นค่าลับสุ่มเฉพาะ TEST ที่จัดเก็บในตัวจัดการรหัสผ่าน
3. ในตัวแก้ไข เลือกฟังก์ชัน `initializeTestSheets` แล้วกด **Run** และอนุญาตสิทธิ์กับบัญชี TEST ฟังก์ชันสร้างแท็บสินค้ามาตรฐานหกแท็บพร้อมหัวคอลัมน์เมื่อแท็บว่าง แท็บ `ออเดอร์สำรอง TEST` และ `สรุปกำไรรายวัน` จะสร้างเมื่อมีข้อมูลจำลองส่งถึง
4. เลือก **Deploy → New deployment → Web app** ตั้ง **Execute as** เป็นบัญชีเจ้าของสคริปต์ TEST และเลือกสิทธิ์เข้าถึง **Anyone** สำหรับ Worker ที่ไม่ได้เข้าสู่ระบบ Google การเขียนข้อมูลต้องผ่านโทเคนใน Script Properties ตรวจให้แน่ใจว่าใช้โครงการ TEST ใหม่ แล้วคัดลอก URL ที่ลงท้าย `/exec` เปิด URL ใหม่ด้วย GET และตรวจว่าได้ `success: true`, `environment: TEST` และ `orderBackup: true` ตรวจ Spreadsheet ID ใน Script Properties เทียบกับไฟล์ TEST ที่สร้างอีกครั้งก่อนส่ง POST [คู่มือ Web apps ของ Google](https://developers.google.com/apps-script/guides/web)
5. ตรวจบัญชี Cloudflare, ชื่อ Worker, binding `DB`, UUID ของ `wanderer-shop-db-dev` และ Pages branch ตามด้านบน ใช้ migration `migration_v460_order_sheet_outbox.sql` ผ่านตัวตั้งค่า TEST ที่ตรวจ UUID ก่อนสร้างคิว คง `DISABLE_EXTERNAL_INTEGRATIONS="true"` เพื่อแยกช่องทาง TEST และ LINE OA จากนั้นตั้ง Secrets `SHEETS_TEST_WEBAPP_URL` เป็น URL ใหม่จากข้อ 4 และ `SHEETS_TEST_SYNC_SECRET` เป็นค่าเดียวกับ `SYNC_SHARED_SECRET` ใน Apps Script TEST เฉพาะ Worker `wanderer-api-dev` ปฏิบัติตามเงื่อนไขอนุมัติก่อนเปลี่ยนการตั้งค่าที่เผยแพร่
6. ทดสอบด้วยข้อมูลจำลองใน TEST หลังยืนยันการแยกบริการครบแล้ว สั่งผ่านเว็บด้วยสลิปจำลอง 3 รูป และสร้างออเดอร์ทาง LINE โดยทดสอบเฉพาะขั้นตอนสร้างและคัดลอกข้อความ ตรวจว่าแต่ละ Order ID อยู่ใน D1 และมีเพียงหนึ่งแถวในแท็บสำรอง โดยห้าคอลัมน์เก็บเลขออเดอร์ เวลา ช่องทาง ยอด และรหัสแพ็กเกจกับจำนวน
7. ทดสอบ retry โดยทำให้ Apps Script TEST ปฏิเสธด้วยการตั้งโทเคนจำลองผิดเฉพาะ TEST ชั่วคราว สร้างออเดอร์จำลอง และตรวจว่าออเดอร์อยู่ใน D1 พร้อมค้างใน `order_sheet_outbox` หลังคืนค่าโทเคน TEST ให้ถูกต้อง ใช้ session แอดมิน TEST เรียก `POST /sync/sheets/orders/retry` พร้อม JSON `{}` และ header `Authorization: Bearer <TEST admin session>` เส้นทางนี้ลองส่งได้ครั้งละ 5 งาน เรียกซ้ำแล้ว Order ID เดิมต้องปรากฏเพียงแถวเดียว เก็บ session และ Secret ไว้ในเครื่องมือที่จัดการค่าลับ และหลีกเลี่ยงการพิมพ์ค่าจริงลงเอกสารหรือ log
8. ใช้แค็ตตาล็อกจำลองจากหลังบ้านบันทึกลง Sheets จากนั้นแก้ราคาในแท็บสินค้าและใช้ Preview/Confirm เพื่อนำกลับ D1 ใช้การนำเข้าต้นทุนเพื่อตรวจค่าที่แก้ในคอลัมน์ K และส่งรายงานกำไรรายวันสองครั้งสำหรับวันเดียวกันเพื่อยืนยันการอัปเดตแถวเดิมตามวันและหมวด

ทิศทางการซิงก์เดิมคือแค็ตตาล็อกและแพ็กเกจไปและกลับ ต้นทุนอ่านจาก Sheets เข้า D1 และคงค่าคอลัมน์ K เมื่อเขียนแค็ตตาล็อก ส่วนสรุปกำไรและออเดอร์ส่งจาก D1 ไป Sheets ใช้ D1 เป็นแหล่งข้อมูลต้นทางของธุรกรรมและไม่ย้อนนำออเดอร์หรือกำไรจากชีตกลับเข้าฐานข้อมูล

หากต้องหยุดการเชื่อมต่อ TEST ให้ปิดการตั้งค่า URL หรือ Secret เฉพาะ Worker TEST แล้วคงตารางคิวและออเดอร์ไว้เพื่อส่งซ้ำภายหลัง Migration เพิ่มตาราง ดัชนี และ trigger สำหรับออเดอร์ใหม่โดยไม่มีการส่งออเดอร์เก่าย้อนหลัง
