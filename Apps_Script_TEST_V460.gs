/**
 * WANDERER_SHOP v4.60 TEST — Cloudflare D1 -> Google Sheets
 * Use only a new TEST deployment and spreadsheet.
 * No Supabase, Appwrite, or timer-based sync.
 * Deploy Web App: Execute as Me; Access: Anyone.
 * Configure TEST_SPREADSHEET_ID and SYNC_SHARED_SECRET in Script Properties.
 */
const LEGACY_SPREADSHEET_ID = '1BC_ANdUyktk6gRZ_xUnnmf55rNRcJR1CwoQXO0OTWWU';
const TEST_ORDER_TAB = 'ออเดอร์สำรอง TEST';
const TEST_ORDER_HEADERS = ['Order ID', 'Created at', 'Source', 'Total THB', 'Items JSON'];
const TEST_PRODUCT_TABS = ['แอพพรีเมี่ยม','แอพตัดต่อ-AI','สติ๊กเกอร์ไลน์','เติมเกม','เติมเหรียญนิยาย','แอพ Android'];

function openTestSpreadsheet_() {
  const id = String(PropertiesService.getScriptProperties().getProperty('TEST_SPREADSHEET_ID') || '').trim();
  if (!/^[A-Za-z0-9_-]+$/.test(id) || id === LEGACY_SPREADSHEET_ID) {
    throw new Error('Configure a separate TEST spreadsheet');
  }
  return SpreadsheetApp.openById(id);
}

const PRODUCT_HEADERS = [
  'หมวดหลัก (ชื่อแอป)', 'รายละเอียดแอป', 'หมวดหมู่แพ็กเกจ',
  'ชื่อแพ็กเกจย่อย', 'ราคา', 'ลิงก์รูป', 'รายละเอียดแพ็กเกจ',
  'สถานะ', 'ID', 'แบบฟอร์มข้อมูลลูกค้า', 'ต้นทุน', 'กำไรต่อแพ็กเกจ'
];

function initializeTestSheets() {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const spreadsheet = openTestSpreadsheet_();
    for (const name of TEST_PRODUCT_TABS) {
      const sheet = spreadsheet.getSheetByName(name) || spreadsheet.insertSheet(name);
      if (!sheet.getLastRow()) {
        sheet.getRange(1, 1, 1, PRODUCT_HEADERS.length).setValues([PRODUCT_HEADERS]);
        sheet.setFrozenRows(1);
      }
    }
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

// Only category sheets are written by this script.
const PROTECTED_TABS = new Set([
  'ตั้งค่าร้าน', 'ออเดอร์', 'สถิติ', 'ประวัติซิงค์',
  'รายงานตรวจสอบซิงค์', 'ข้อมูลร้าน', 'รีวิว', 'Reviews', 'สรุปกำไรรายวัน', TEST_ORDER_TAB
]);
const RESERVED_CATEGORY_NAMES = new Set([
  ...PROTECTED_TABS,
  'WandererCatalog', 'WandererCatalogManifest', 'Apps', 'Packages',
  'Orders', 'StoreInfo', 'Visitors', 'Categories', 'Products',
  'Database', 'OrderItems', 'Visits'
]);

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  try {
    openTestSpreadsheet_();
    return json_({success: true, service: 'WANDERER_SHOP TEST', environment: 'TEST', orderBackup: true});
  } catch (_) {
    return json_({success: false, service: 'WANDERER_SHOP TEST'});
  }
}

function safeText_(value) {
  if (value === null || value === undefined) return '';
  let text = typeof value === 'object' ? JSON.stringify(value) : String(value);
  if (/^\s*[=+@]/.test(text)) text = "'" + text;
  return text.slice(0, 40000);
}

function sameSecret_(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) {
    difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return difference === 0;
}

function validCategoryName_(name) {
  return !!name && name.length <= 100 &&
    !/[\\/?*\[\]:]/.test(name) &&
    !RESERVED_CATEGORY_NAMES.has(name);
}

function statusOf_(pkg) {
  const raw = String(pkg.status || '').trim();
  const lower = raw.toLowerCase();
  if (pkg.active === false || pkg.isActive === false || lower === 'inactive') {
    return 'INACTIVE';
  }
  if (['restock', 'pending_stock', 'รอเติมของ'].includes(lower)) {
    return 'รอเติมของ';
  }
  if (pkg.inStock === false || ['out_of_stock', 'ไม่พร้อมส่ง', 'unavailable'].includes(lower)) {
    return 'ไม่พร้อมส่ง';
  }
  return raw || 'ready';
}

// Validate the whole catalog before touching any sheet.
function buildPlans_(data) {
  const categories = data.categories;
  const apps = data.apps;
  const packages = data.packages;
  if (!Array.isArray(categories) || !categories.length ||
      !Array.isArray(apps) || !apps.length ||
      !Array.isArray(packages) || !packages.length) {
    throw new Error('Empty or invalid catalog; no changes made');
  }

  const categoryIds = new Set();
  const categoryNames = new Set();
  const appIds = new Set();
  const pkgIds = new Set();
  const packagesByApp = new Map();

  for (const cat of categories) {
    const id = String(cat && cat.id || '');
    const name = String(cat && cat.name || '').trim();
    if (!id || categoryIds.has(id) || !validCategoryName_(name) || categoryNames.has(name)) {
      throw new Error('Invalid, duplicate or reserved category: ' + name);
    }
    categoryIds.add(id);
    categoryNames.add(name);
  }

  for (const app of apps) {
    const id = String(app && app.id || '');
    const categoryId = String(app && app.categoryId || '');
    if (!id || appIds.has(id) || !categoryIds.has(categoryId)) {
      throw new Error('Invalid app or category reference: ' + id);
    }
    appIds.add(id);
  }

  for (const pkg of packages) {
    const id = String(pkg && pkg.id || '');
    const appId = String(pkg && pkg.appId || '');
    const price = Number(pkg && pkg.price);
    if (!id || pkgIds.has(id) || !appIds.has(appId) ||
        !Number.isFinite(price) || price < 0) {
      throw new Error('Invalid package, reference or price: ' + id);
    }
    pkgIds.add(id);
    if (!packagesByApp.has(appId)) packagesByApp.set(appId, []);
    packagesByApp.get(appId).push(pkg);
  }

  const plans = [];
  for (const cat of categories) {
    if (cat.active === false || cat.isActive === false) continue;
    const name = String(cat.name).trim();
    const categoryApps = apps.filter(app => String(app.categoryId) === String(cat.id));
    const rows = [];
    for (const app of categoryApps) {
      for (const pkg of (packagesByApp.get(String(app.id)) || [])) {
        rows.push([
          safeText_(app.name), safeText_(app.description),
          safeText_(pkg.groupName || 'ทั่วไป'), safeText_(pkg.name || app.name),
          Number(pkg.price), safeText_(pkg.imageUrl || ''),
          safeText_(pkg.description || app.description), statusOf_(pkg),
          safeText_(pkg.id)
        ]);
      }
    }
    if (categoryApps.length > 0 && rows.length === 0) {
      throw new Error('Category has apps but no packages: ' + name);
    }
    // An empty category creates a header-only tab if new; if existing it is not cleared.
    plans.push({name, rows, empty: rows.length === 0});
  }
  if (!plans.length) throw new Error('No active categories to sync');
  return plans;
}

/**
 * Run this once from Apps Script editor to create K/L headings and migrate
 * v4.21 cost in J to K, without touching J when it is customer-template data.
 * Catalog sync uses the same mapping automatically; this is optional.
 */

function setupProfitColumnsV422() {
  const ss = openTestSpreadsheet_();
  const names = [
    'แอพพรีเมี่ยม',
    'แอพตัดต่อ-AI',
    'สติ๊กเกอร์ไลน์',
    'เติมเกม',
    'เติมเหรียญนิยาย',
    'แอพ Android'
  ];

  const results = [];

  for (const name of names) {
    try {
      const sh = ss.getSheetByName(name);

      if (!sh) {
        results.push(name + ': ไม่พบแท็บ');
        continue;
      }

      // ให้มีอย่างน้อย 12 คอลัมน์ (A-L)
      const maxCols = sh.getMaxColumns();

      if (maxCols < 12) {
        sh.insertColumnsAfter(maxCols, 12 - maxCols);
      }

      // ตรวจหัวคอลัมน์เดิมก่อนแก้ไข
      const jHeader = String(sh.getRange('J1').getDisplayValue()).trim();
      const kHeader = String(sh.getRange('K1').getDisplayValue()).trim();

      // หากยังเป็นรูปแบบเก่า J=ต้นทุน K=กำไร
      // ให้หยุดเพื่อป้องกันการเขียนทับต้นทุนเดิม
      if (jHeader === 'ต้นทุน' &&
          kHeader === 'กำไรต่อแพ็กเกจ') {
        results.push(name + ': ต้องย้ายต้นทุน J ไป K ก่อน');
        continue;
      }

      // ห้ามลบหรือเปลี่ยนข้อมูล J เดิม
      sh.getRange('K1').setValue('ต้นทุน');
      sh.getRange('L1').setValue('กำไรต่อแพ็กเกจ');

      const lastRow = sh.getLastRow();

      if (lastRow >= 2) {
        const formulas = [];

        for (let row = 2; row <= lastRow; row++) {
          formulas.push([
            '=IF(OR(E' + row +
            '="",K' + row +
            '=""),"",E' + row +
            '-K' + row + ')'
          ]);
        }

        sh.getRange(2, 12, formulas.length, 1)
          .setFormulas(formulas);
      }

      results.push(name + ': สำเร็จ');

    } catch (e) {
      results.push(name + ': ERROR - ' + e.message);
    }
  }

  SpreadsheetApp.flush();
  Logger.log(results.join('\n'));
  return results;
}



function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error('Missing POST body');
    }
    const data = JSON.parse(e.postData.contents);
    const expected = PropertiesService.getScriptProperties()
      .getProperty('SYNC_SHARED_SECRET') || '';
    if (!sameSecret_(String(data.syncToken || ''), expected)) {
      throw new Error('Unauthorized sync request');
    }
    if (data.action === 'preview_catalog_from_sheets') {
      return wandererSheetPreview_(data);
    }
    if (data.action === 'daily_profit_summary') return wsWriteDailyProfit_(data);
    if (data.action === 'backup_central_order') return backupTestOrder_(data);
    if (data.action !== 'sync_catalog_to_sheets') {
      throw new Error('Unsupported action');
    }

    const plans = buildPlans_(data);
    const lock = LockService.getScriptLock();
    lock.waitLock(25000);
    try {
      const ss = openTestSpreadsheet_();
      const results = {};
      for (const plan of plans) {
        let sheet = ss.getSheetByName(plan.name);
        if (plan.empty && sheet) {
          results[plan.name] = 'skipped_empty';
          continue;
        }
        if (!sheet) sheet = ss.insertSheet(plan.name);

        const oldRows = Math.max(1, sheet.getLastRow());
        const neededRows = plan.rows.length + 1;
        if (sheet.getMaxRows() < neededRows) {
          sheet.insertRowsAfter(sheet.getMaxRows(), neededRows - sheet.getMaxRows());
        }
        if (sheet.getMaxColumns() < PRODUCT_HEADERS.length) {
          sheet.insertColumnsAfter(sheet.getMaxColumns(),
            PRODUCT_HEADERS.length - sheet.getMaxColumns());
        }

        // v4.22: I=package ID, J=customer form (preserved), K=cost, L=profit.
        // Preserve J and K values by package ID even when rows are reordered.
        // Also migrate v4.21 layout (J=cost, K=profit) without losing costs.
        const previousHeaders = sheet.getRange(1,1,1,12).getDisplayValues()[0].map(x=>String(x||'').trim());
        const oldLayout = previousHeaders[9] === 'ต้นทุน' && previousHeaders[10] === 'กำไรต่อแพ็กเกจ';
        const existing = oldRows >= 2
          ? sheet.getRange(2,1,oldRows-1,12).getValues() : [];
        const oldForms = new Map(), priorCosts = new Map(), oldImages = new Map();
        for (const old of existing) {
          const id=String(old[8]??'').trim();
          if (!id) continue;
          if (String(old[5]??'').trim()) oldImages.set(id,String(old[5]).trim());
          if (!oldLayout && old[9] !== '' && old[9] !== null) oldForms.set(id,old[9]);
          const raw=oldLayout ? old[9] : old[10];
          if (raw !== '' && raw !== null && Number.isFinite(Number(raw)) && Number(raw)>=0) {
            priorCosts.set(id,Number(raw));
          }
        }
        // Only managed columns A-L are rewritten; data beyond L is untouched.
        // Never clear J unless rebuilding it from the preserved package-ID map.
        sheet.getRange(1, 1, Math.max(oldRows, neededRows), 12).clearContent();
        const headers = PRODUCT_HEADERS.slice();
        // Existing J heading may have been customized; retain it if it is not the old cost field.
        if (!oldLayout && previousHeaders[9]) headers[9] = previousHeaders[9];
        sheet.getRange(1,1,1,12).setValues([headers]);
        if(plan.rows.length){
          const output=plan.rows.map((row,i)=>{
            const id=String(row[8]??'').trim();
            const form=oldForms.has(id)?oldForms.get(id):'';
            const cost=priorCosts.has(id)?priorCosts.get(id):'';
            const imageLink=String(row[5]||'').trim() || oldImages.get(id) || '';
            return [...row.slice(0,5),imageLink,...row.slice(6),form,cost,`=IF(OR(E${i+2}="",K${i+2}=""),"",E${i+2}-K${i+2})`];
          });
          sheet.getRange(2,1,output.length,12).setValues(output);
          sheet.getRange(2,5,output.length,1).setNumberFormat('#,##0.00');
          sheet.getRange(2,11,output.length,2).setNumberFormat('#,##0.00');
        }
        sheet.setFrozenRows(1);
        results[plan.name] = plan.rows.length;
      }
      SpreadsheetApp.flush();
      return json_({
        success: true,
        action: 'sync_catalog_to_sheets',
        sheets: results,
        updatedAt: String(data.updatedAt || ''),
        revision: String(data.idempotencyKey || '')
      });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    console.error('Catalog sync failed:', String(err && err.stack || err));
    return json_({success: false, error: String(err && err.message || err)});
  }
}

function backupTestOrder_(data) {
  const {orderId, createdAt, source, total, items} = data;
  if (data.environment !== 'TEST' || typeof orderId !== 'string' || !/^[A-Za-z0-9_-]{1,36}$/.test(orderId) ||
      typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt)) ||
      !['WEBSITE', 'LINE_OA'].includes(source) || typeof total !== 'number' || !Number.isFinite(total) || total < 0 ||
      !Array.isArray(items) || !items.length || items.length > 100 ||
      items.some(item => !item || typeof item.id !== 'string' || !item.id || item.id.length > 120 ||
        !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 100)) {
    throw new Error('Invalid TEST order backup');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(4000);
  try {
    const spreadsheet = openTestSpreadsheet_();
    const sheet = spreadsheet.getSheetByName(TEST_ORDER_TAB) || spreadsheet.insertSheet(TEST_ORDER_TAB);
    if (!sheet.getLastRow()) {
      sheet.getRange(1, 1, 1, TEST_ORDER_HEADERS.length).setValues([TEST_ORDER_HEADERS]);
      sheet.setFrozenRows(1);
    } else {
      const columns = sheet.getRange(1, 1, 1, TEST_ORDER_HEADERS.length).getValues()[0];
      if (TEST_ORDER_HEADERS.some((name, index) => columns[index] !== name)) {
        throw new Error('Invalid TEST order sheet headers');
      }
    }
    const last = sheet.getLastRow();
    const existing = last > 1 && sheet.getRange(2, 1, last - 1, 1)
      .createTextFinder(orderId).matchEntireCell(true).matchCase(true).findNext();
    if (!existing) {
      const row = last + 1;
      const itemSummary = items.map(({id, quantity}) => ({id, quantity}));
      if (row > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 1);
      sheet.getRange(row, 1, 1, 3).setNumberFormat('@');
      sheet.getRange(row, 1, 1, TEST_ORDER_HEADERS.length)
        .setValues([[orderId, createdAt, source, total, JSON.stringify(itemSummary)]]);
      SpreadsheetApp.flush();
    }
    return json_({success: true, environment: 'TEST', orderId, duplicate: Boolean(existing)});
  } finally {
    lock.releaseLock();
  }
}

/**
 * WANDERER_SHOP: ฟังก์ชันอ่านข้อมูลจาก 6 แท็บสำหรับ Preview (อ่านอย่างเดียว)
 */
function wandererSheetPreview_(data) {
  var json = function(x) { return ContentService.createTextOutput(JSON.stringify(x)).setMimeType(ContentService.MimeType.JSON); };
  var expected = PropertiesService.getScriptProperties().getProperty('SYNC_SHARED_SECRET');
  if (!expected || !data || String(data.syncToken || '') !== expected) return json({success:false,error:'Unauthorized sync request'});
  var ss = openTestSpreadsheet_();
  var tabs = TEST_PRODUCT_TABS;
  var rows = [];
  tabs.forEach(function(tabName) {
    var tab = ss.getSheetByName(tabName); if(!tab) throw new Error('ไม่พบแท็บ '+tabName);
    var values = tab.getDataRange().getDisplayValues(); if(values.length < 2) return;
    var headers = values[0].map(function(x){return String(x).trim();});
    var col = function(names){for(var i=0;i<names.length;i++){var j=headers.indexOf(names[i]);if(j>=0)return j;}return -1;};
    var jId=col(['ID','รหัสแพ็กเกจ']), jApp=col(['หมวดหลัก (ชื่อแอป)','ชื่อแอป']), jPkg=col(['ชื่อแพ็กเกจย่อย','ชื่อแพ็กเกจ']),jPrice=col(['ราคา']);
    var jStatus=col(['สถานะ','สถานะสินค้า']);
    if([jId,jApp,jPkg,jPrice,jStatus].some(function(j){return j<0;})) throw new Error('หัวคอลัมน์ไม่ครบใน '+tabName);
    var jDesc=col(['รายละเอียดแพ็กเกจ']), jGroup=col(['หมวดหมู่แพ็กเกจ']),jImg=col(['ลิงก์รูป']),jCost=col(['ต้นทุน']);
    for(var i=1;i<values.length;i++) {
      var v=values[i];if(!String(v[jId]||'').trim())continue;
      rows.push({category:tabName,id:String(v[jId]).trim(),appName:String(v[jApp]).trim(),packageName:String(v[jPkg]).trim(),price:v[jPrice],cost:(jCost>=0?v[jCost]:''),status:v[jStatus],description:jDesc>=0?v[jDesc]:'',packageCategory:jGroup>=0?v[jGroup]:'',imageUrl:jImg>=0?v[jImg]:''});
    }
  });
  return json({success:true,rows:rows});
}

// One row per Bangkok date and product category. Same date+category is overwritten (idempotent).
// Called ONLY from Worker cron at 16:59 UTC = 23:59 Asia/Bangkok.
function wsWriteDailyProfit_(data){
  var date=String(data.date||'');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new Error('Invalid Bangkok date');
  if(!Array.isArray(data.categories))throw new Error('Invalid category summary');
  var ss=openTestSpreadsheet_();
  var lock=LockService.getScriptLock();lock.waitLock(25000);
  try{
    var sh=ss.getSheetByName('สรุปกำไรรายวัน')||ss.insertSheet('สรุปกำไรรายวัน');
    var headers=['วันที่ (ไทย)','ชื่อแท็บสินค้า','ออเดอร์รวม','รายได้ (฿)','ต้นทุน (฿)','กำไร (฿)','รายการที่ยังไม่ระบุต้นทุน','อัปเดตเมื่อ'];
    if(sh.getMaxColumns()<headers.length)sh.insertColumnsAfter(sh.getMaxColumns(),headers.length-sh.getMaxColumns());
    sh.getRange(1,1,1,headers.length).setValues([headers]);sh.setFrozenRows(1);
    var last=sh.getLastRow();
    var rows=last>=2?sh.getRange(2,1,last-1,headers.length).getValues():[];
    var indexes=new Map();rows.forEach(function(r,i){indexes.set(String(r[0])+'|'+String(r[1]),i+2)});
    var items=data.categories.slice();
    items.push({tab:'รวมทุกหมวด',orders:data.orders,revenue:data.revenue,cost:data.cost,profit:data.profit,missing:data.missingCostItems});
    var now=new Date();
    items.forEach(function(x){
      var name=String(x.tab||''); if(!name)return;
      var v=[date,name,Number(x.orders||0),Number(x.revenue||0),Number(x.cost||0),x.profit==null?'':Number(x.profit),Number(x.missing||0),now];
      var key=date+'|'+name;
      var row=indexes.get(key);
      if(!row){row=sh.getLastRow()+1;indexes.set(key,row)}
      sh.getRange(row,1,1,1).setNumberFormat('@');
      sh.getRange(row,1,1,headers.length).setValues([v]);
    });
    return json_({success:true,date:date,rows:items.length});
  }finally{lock.releaseLock()}
}

/**
 * V4.27: Assign IDs only to blank ID (column I) rows in the six product tabs.
 * Run manually from Apps Script; never runs on sheet preview or catalog save.
 * Maintains existing C028 -> C029 and ID_..._387 -> ID_..._388 families.
 * If a tab has no recognizable existing IDs, skip it rather than guessing.
 */
function assignMissingPackageIdsV427() {
  const ss=openTestSpreadsheet_();
  const tabs=['แอพพรีเมี่ยม','แอพตัดต่อ-AI','สติ๊กเกอร์ไลน์','เติมเกม','เติมเหรียญนิยาย','แอพ Android'];
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try {
    const groups=[];const used=new Set();
    for(const name of tabs){
      const sh=ss.getSheetByName(name);if(!sh)continue;
      const n=Math.max(0,sh.getLastRow()-1);
      const rows=n?sh.getRange(2,1,n,9).getDisplayValues():[];
      for(const row of rows){const id=String(row[8]||'').trim();if(id)used.add(id)}
      groups.push({name,sh,rows});
    }
    const results=[];
    for(const {name,sh,rows} of groups){
      const existing=rows.map(r=>String(r[8]||'').trim()).filter(Boolean);
      const families=new Map();
      for(const id of existing){
        const match=id.match(/^(C)(\d+)$/i)||id.match(/^(ID_\d+_)(\d+)$/i);
        if(!match)continue;
        const prefix=match[1],digit=match[2],max=Number(digit);
        const state=families.get(prefix)||{prefix,max:-1,width:digit.length,count:0};
        state.max=Math.max(state.max,max);state.width=Math.max(state.width,digit.length);state.count++;
        families.set(prefix,state);
      }
      // Choose the family used most recently in the tab (last recognized existing ID).
      const lastRecognized=existing.slice().reverse().find(id=>/^(?:C\d+|ID_\d+_\d+)$/i.test(id));
      const lastPrefix=lastRecognized&&(lastRecognized.match(/^(C)\d+$/i)||lastRecognized.match(/^(ID_\d+_)\d+$/i))[1];
      const family=lastPrefix?families.get(lastPrefix):null;
      if(!family){results.push(name+': ไม่มีชุด ID ที่รู้จัก ข้ามแถวว่าง');continue}
      // Honor the maximum used suffix across every tab sharing this family prefix.
      for(const id of used){if(!id.startsWith(family.prefix))continue;const suffix=id.slice(family.prefix.length);if(/^\d+$/.test(suffix))family.max=Math.max(family.max,Number(suffix))}
      let added=0;
      for(let i=0;i<rows.length;i++){
        const row=rows[i];
        if(String(row[8]||'').trim())continue;
        // Skip completely blank rows; require app name, package name and price.
        if(!String(row[0]||'').trim()||!String(row[3]||'').trim()||!String(row[4]||'').trim())continue;
        let id;
        do {family.max++;id=family.prefix+String(family.max).padStart(family.width,'0')}while(used.has(id));
        sh.getRange(i+2,9).setValue(id);used.add(id);added++;
      }
      results.push(name+': กำหนด ID ใหม่ '+added+' รายการ');
    }
    SpreadsheetApp.flush();Logger.log(results.join('\n'));return results;
  }finally{lock.releaseLock()}
}
