import {memberRoute, memberUsername} from './members.mjs';
import {chatRoute} from './chat.mjs';

// WANDERER_SHOP Cloudflare D1 API — no Appwrite or Supabase
const respond=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...extra}});
const err=(msg,status=400)=>{throw Object.assign(new Error(msg),{status})};
const fail = err;
function ws441Active(p,now=Date.now()){if(p.startAt==null&&p.endAt==null)return true;const a=Date.parse(p.startAt),b=Date.parse(p.endAt);return Number.isFinite(a)&&Number.isFinite(b)&&a<b&&now>=a&&now<b;}

const clean=(v)=>JSON.parse(JSON.stringify(v));
function ws462CatalogFromBackup(data) {
  const invalid=message=>{throw new Error(message);};
  const obj=(v,label)=>{if(!v||typeof v!=='object'||Array.isArray(v))invalid('ข้อมูล '+label+' ไม่ถูกต้อง');return v;};
  const arr=(v,label,max=10000)=>{if(!Array.isArray(v)||v.length>max)invalid('รายการ '+label+' ไม่ถูกต้องหรือมีจำนวนมากเกินไป');return v;};
  const text=(v,label,max=2000)=>{if(v==null)return '';if(typeof v!=='string'||v.length>max||/[<>\x00-\x08\x0b\x0c\x0e-\x1f]/.test(v))invalid('ข้อความ '+label+' มีอักขระที่ไม่รองรับหรือยาวเกินไป');return v;};
  const id=(v,label)=>{const s=typeof v==='number'?String(v):v;if(typeof s!=='string'||!/^[-A-Za-z0-9_.:\u0E01-\u0E3A\u0E40-\u0E4E\u0E50-\u0E59]{1,120}$/.test(s))invalid('รหัส '+label+' ไม่ถูกต้อง (ต้องเป็นตัวเลข อักษรไทย/อังกฤษ หรือ - _ . :)');return s;};
  const price=(v,label)=>{if((typeof v!=='number'&&typeof v!=='string')||String(v).trim()===''||!Number.isFinite(Number(v))||Number(v)<0||Number(v)>10000000)invalid('ราคา '+label+' ไม่ถูกต้อง');return Number(v);};
  const url=(v,label)=>{if(v==null||v==='')return '';if(typeof v!=='string'||v.length>2000||/[<>"'`\s\\]/.test(v))invalid('URL '+label+' ไม่ถูกต้อง (ใช้ลิงก์รูปสาธารณะ ไม่ใช้ Base64)');let u;try{u=new URL(v);}catch{invalid('URL '+label+' ไม่ถูกต้อง');}if(!['https:','http:'].includes(u.protocol)||u.username||u.password||/(?:^|\.)(?:google\.com|googleusercontent\.com)$/i.test(u.hostname)&&/^(?:docs|script|drive)\./i.test(u.hostname)||/\/media\/(?:delivery|slip|chat|customer|requirement)/i.test(u.pathname))invalid('URL '+label+' ต้องเป็นลิงก์สาธารณะที่ไม่ใช่ข้อมูลส่วนตัว');return u.href;};
  const inlineImage=(v,label)=>{
    if(typeof v==='string'&&/^data:image\//i.test(v)){
      const m=/^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(v);
      if(!m||v.length>350000||m[2].length%4!==0)invalid('รูป '+label+' ไม่ถูกต้องหรือใหญ่เกิน 350 KB กรุณาใช้ URL รูปสาธารณะ');
      let h;try{h=atob(m[2].slice(0,16));}catch{invalid('รูป '+label+' ไม่ถูกต้อง');}
      const t=m[1].toLowerCase();
      if(!(t==='png'&&h.startsWith('\x89PNG\r\n\x1a\n')||t==='jpeg'&&h.startsWith('\xff\xd8\xff')||t==='webp'&&h.startsWith('RIFF')&&h.slice(8,12)==='WEBP'||t==='gif'&&/^GIF8[79]a/.test(h)))invalid('ชนิดรูป '+label+' ไม่ตรงกับข้อมูล');
      return v;
    }
    return url(v,label);
  };
  const fields=(row,kind,required)=>{obj(row,kind);const result={id:id(row.id,kind+' '+(typeof row.name==='string'?row.name.slice(0,80):''))};for(const k of required){result[k]=text(row[k],kind+'.'+k,200);if(!result[k].trim())invalid('ชื่อ '+kind+' ว่าง');}return result;};
  const copyText=(dest,row,keys)=>{for(const k of keys)if(row[k]!=null)dest[k]=text(row[k],k);};
  const copyBool=(dest,row,keys)=>{for(const k of keys)if(typeof row[k]==='boolean')dest[k]=row[k];};
  const distinct=(rows,label)=>{const ids=new Set(rows.map(x=>x.id));if(ids.size!==rows.length)invalid('พบรหัส '+label+' ซ้ำ');return ids;};
  obj(data,'JSON');
  const categories=arr(data.categories,'หมวดหมู่').map(r=>{const x=fields(r,'หมวดหมู่',['name']);copyText(x,r,['description']);if(r.icon!=null){if(typeof r.icon!=='string'||r.icon.length>120||!/^[-A-Za-z0-9 ]*$/.test(r.icon))invalid('คลาสไอคอนหมวดหมู่ไม่ถูกต้อง: '+x.id);x.icon=r.icon;}copyBool(x,r,['showPackageImages']);return x;});
  const cats=distinct(categories,'หมวดหมู่');
  const apps=arr(data.apps,'แอป').map(r=>{const x=fields(r,'แอป',['name']);x.categoryId=id(r.categoryId,'หมวดหมู่ของแอป');if(!cats.has(x.categoryId))invalid('แอปอ้างถึงหมวดหมู่ที่ไม่มี: '+x.id);copyText(x,r,['description','osType']);if(r.iconUrl!=null)x.iconUrl=inlineImage(r.iconUrl,'โลโก้แอป');return x;});
  const appIds=distinct(apps,'แอป');
  const packages=arr(data.packages,'แพ็กเกจ').map(r=>{const x=fields(r,'แพ็กเกจ',['name']);x.appId=id(r.appId,'แอปของแพ็กเกจ');if(!appIds.has(x.appId))invalid('แพ็กเกจอ้างถึงแอปที่ไม่มี: '+x.id);x.price=price(r.price,x.id);copyText(x,r,['description','groupName','packageCategory','status','stockStatus','availability']);copyBool(x,r,['inStock','active','isActive']);if(r.imageUrl!=null)x.imageUrl=inlineImage(r.imageUrl,'รูปแพ็กเกจ');x.customerRequirementTemplateId='crt-none';x.requirementType='NONE';x.customerRequirementType='NONE';x.customerFields=[];x.loginMethods=[];return x;});
  const pkgIds=distinct(packages,'แพ็กเกจ');
  const result={categories,apps,packages};
  if(data.promotions!=null){const p=obj(data.promotions,'โปรโมชั่น'),tiers=p.androidPrices||{3:90,6:170,9:250};const combos=arr(p.combos||[],'โปรโมชั่น',1000).map(r=>{const x=fields(r,'โปรโมชั่น',['name']);x.price=price(r.price,x.id);x.packageIds=arr(r.packageIds,'แพ็กเกจโปรโมชั่น',3).map(v=>id(v,'แพ็กเกจโปรโมชั่น'));if(!x.packageIds.length||new Set(x.packageIds).size!==x.packageIds.length||x.packageIds.some(v=>!pkgIds.has(v)))invalid('โปรโมชั่นอ้างถึงแพ็กเกจที่ไม่มีหรือซ้ำ: '+x.id);copyBool(x,r,['enabled']);if(r.startAt!=null||r.endAt!=null){const a=Date.parse(r.startAt),b=Date.parse(r.endAt);if(!Number.isFinite(a)||!Number.isFinite(b)||a>=b)invalid('ช่วงเวลาโปรโมชั่นไม่ถูกต้อง: '+x.id);x.startAt=new Date(a).toISOString();x.endAt=new Date(b).toISOString();}return x;});distinct(combos,'โปรโมชั่น');result.promotions={androidPrices:{3:price(tiers[3],'3'),6:price(tiers[6],'6'),9:price(tiers[9],'9')},combos};}
  if(data.websiteServices!=null){result.websiteServices=arr(data.websiteServices,'บริการเว็บ',300).map(r=>{const x=fields(r,'บริการเว็บ',['name']);copyText(x,r,['description','saleType','status']);copyBool(x,r,['inStock','active','isActive']);for(const k of ['cardBg','cardBorder','titleColor'])if(typeof r[k]==='string'&&/^#[a-f0-9]{6}$/i.test(r[k]))x[k]=r[k];if(r.logoUrl!=null)x.logoUrl=inlineImage(r.logoUrl,'โลโก้เว็บไซต์');x.detailImages=arr(r.detailImages||[],'รูปบริการเว็บ',4).map(v=>url(v,'รูปบริการเว็บ')).filter(Boolean);x.options=arr(r.options||[],'ตัวเลือกราคา',15).map(o=>{const v=fields(o,'ตัวเลือกราคา',['name']);v.price=price(o.price,v.id);copyBool(v,o,['inStock','active','isActive']);return v;});distinct(x.options,'ตัวเลือกราคา');if(new Set(x.options.map(o=>o.name)).size!==x.options.length)invalid('ชื่อตัวเลือกราคาซ้ำ');x.price=x.options.length?Math.min(...x.options.map(o=>o.price)):price(r.price,x.id);return x;});distinct(result.websiteServices,'บริการเว็บ');}
  return result;
}
const normalizePath=pathname=>pathname.replace(/\/$/,'')||'/';
const privateCatalogField=/^(cost|costPrice|purchaseCost|supplierCost|profit|password|secret|syncToken|adminToken|deliveryData|deliveryImages|customerRequirements|sheetCategoriesUrl|sheetAppsUrl|sheetPackagesUrl)$/i;
function scrubCatalogFields(value){
  if(Array.isArray(value))value.forEach(scrubCatalogFields);
  else if(value&&typeof value==='object'){
    for(const key of Object.keys(value)){
      if(privateCatalogField.test(key))delete value[key];
      else scrubCatalogFields(value[key]);
    }
  }
}
const maxSlipDataUrlBytes=350000;
const maxOrderPayloadBytes=1999000; // Leave space for the other columns in D1's 2 MB row.
function serializeOrder(order){
  const payload=JSON.stringify(order);
  if(new TextEncoder().encode(payload).byteLength>maxOrderPayloadBytes)err('ข้อมูลออเดอร์รวมใหญ่เกินไป กรุณาลดขนาดรูปหรือข้อมูลแนบ',413);
  return payload;
}
function validateSlipImage(image){
  if(typeof image!=='string')err('รูปสลิปไม่ถูกต้อง');
  if(image.length>maxSlipDataUrlBytes)err('สลิปแต่ละรูปใหญ่เกินไป',413);
  const match=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
  if(!match||match[0]!==image||match[2].length%4!==0)err('รูปสลิปไม่ถูกต้อง');
  const [,type,encoded]=match;
  const header=atob(encoded.slice(0,16));
  const matchesType={
    png: header.startsWith('\x89PNG\r\n\x1a\n'),
    jpeg: header.startsWith('\xff\xd8\xff'),
    webp: header.startsWith('RIFF')&&header.slice(8,12)==='WEBP'
  };
  if(!matchesType[type])err('ชนิดไฟล์สลิปไม่ตรงกับรูปภาพ');
}
const encode=s=>new TextEncoder().encode(s);
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const hash=async s=>hex(await crypto.subtle.digest('SHA-256',encode(s)));
const passwordHash=async(password,salt)=>hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:encode(salt),iterations:100000},await crypto.subtle.importKey('raw',encode(password),'PBKDF2',false,['deriveBits']),256));
const token=()=>crypto.randomUUID()+'.'+crypto.randomUUID();
// 20 independent symbols from a 32-character alphabet = 100 bits of entropy.
const pointsCode20=()=>{const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';const bytes=new Uint8Array(20);crypto.getRandomValues(bytes);return Array.from(bytes,b=>alphabet[b&31]).join('')};
// Server-side media checks. Image objects use unpredictable capability keys; avoid indexing them publicly.
const MEDIA_TYPES = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'};
const mediaKey=(kind,ext)=>kind+'/'+crypto.randomUUID()+'-'+crypto.randomUUID()+'.'+ext;
const mediaUrl=(r,key)=>new URL('/media/'+key,new URL(r.url).origin).href;
const deliveryKeyPattern=/^delivery\/[a-f0-9-]{36}-[a-f0-9-]{36}\.(jpg|png|webp)$/;
const canReadDelivery=order=>['READY_FOR_DELIVERY','COMPLETED'].includes(order.status);
function deliveryMediaKey(image){
  const url=typeof image==='string'?image:image?.src;
  if(typeof url!=='string'||!(/^(?:https?:\/\/|\/media\/)/i.test(url)))return '';
  try{
    const path=new URL(url,'https://placeholder.invalid').pathname;
    const key=path.startsWith('/media/')?path.slice(7):'';
    return deliveryKeyPattern.test(key)?key:'';
  }catch{return '';}
}
const checkMedia=(file,max)=>{
  if(!(file instanceof File)||!MEDIA_TYPES[file.type]||file.size<=0||file.size>max)err('รูปต้องเป็น JPG, PNG, WebP หรือ GIF และมีขนาดไม่เกิน '+Math.round(max/1048576)+' MB',413);
};
// D1 BLOB storage: compressed photos only, never store the original 5 MB file.
const saveD1Media=async(db,key,file,keepDays,orderId)=>{
  const now=new Date(),expiresAt=keepDays===null?'9999-12-31T23:59:59.999Z':new Date(now.getTime()+keepDays*86400000).toISOString();
  const bytes=await file.arrayBuffer();
  if(bytes.byteLength>350000)err('รูปหลังบีบอัดยังใหญ่เกิน 350 KB กรุณาลดขนาดรูป',413);
  await db.prepare('INSERT INTO shop_media(media_key,mime,bytes,order_id,created_at,expires_at) VALUES(?,?,?,?,?,?)')
    .bind(key,file.type,bytes,orderId,now.toISOString(),expiresAt).run();
  return expiresAt;
};
const safeCompare=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0};
// Private profit computations: costs are NEVER placed in /catalog response.
const wsMoney=n=>Math.round((Number(n)||0)*100)/100;
const wsThaiDay=(s)=>{const date=new Date(s);if(!Number.isFinite(date.getTime()))return '';const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);return ['year','month','day'].map(k=>parts.find(p=>p.type===k)?.value).join('-');};
async function wsProfitSummary(db,day=null){
  const costs=await db.prepare('SELECT package_id,cost FROM shop_package_costs').all();
  const costMap=new Map((costs.results||[]).map(x=>[String(x.package_id),Number(x.cost)]));
  const raw=await db.prepare(`SELECT id,created_at,
    json_object('total',json_extract(payload,'$.total'),'items',json_extract(payload,'$.items'),
      'completedAt',json_extract(payload,'$.completedAt'),'fulfilledAt',json_extract(payload,'$.fulfilledAt'),
      'slipApprovedAt',json_extract(payload,'$.slipApprovedAt'),'createdAt',json_extract(payload,'$.createdAt')) AS payload
    FROM orders WHERE json_extract(payload,'$.status') IN ('READY_FOR_DELIVERY','COMPLETED')`).all();
  const catRow=await db.prepare('SELECT payload FROM catalog WHERE id=1').first();
  const cat=catRow?JSON.parse(catRow.payload):{};
  const apps=new Map((cat.apps||[]).map(a=>[String(a.id),a]));
  const cats=new Map((cat.categories||[]).map(c=>[String(c.id),String(c.name)]));
  let revenue=0,cost=0,orders=0,missingCostItems=0,knownRevenue=0; const missingItems=new Map();
  const byTab=new Map();
  for(const row of raw.results||[]){
    const o=JSON.parse(row.payload);
    const finalDate=o.completedAt||o.fulfilledAt||o.slipApprovedAt||o.createdAt||row.created_at;
    if(day && (!finalDate || wsThaiDay(finalDate)!==day))continue;
    orders++;
    const orderRevenue=Number(o.total||0);
    if(Number.isFinite(orderRevenue))revenue+=orderRevenue;
    const items=Array.isArray(o.items)?o.items:[];
    const valueOf=items.reduce((s,i)=>s+Number(i.price||0)*Math.max(1,Number(i.qty??i.quantity??1)||1),0);
    if(!items.length){missingCostItems++;missingItems.set('order:'+row.id,{name:'ออเดอร์ '+row.id+' ไม่มีรายการสินค้า',qty:1});continue;}
    for(const item of items){
      const id=String(item.id||'');const qty=Math.max(1,Number(item.qty??item.quantity??1)||1);
      const app=apps.get(String(item.appId));const tab=cats.get(String(app?.categoryId))||'ไม่ระบุหมวด';
      const entry=byTab.get(tab)||{tab,revenue:0,cost:0,missing:0,orders:0};
      if(!entry._orders)entry._orders=new Set();
      entry._orders.add(String(o.id||row.id));entry.orders=entry._orders.size;
      const share=valueOf>0?orderRevenue*(Number(item.price||0)*qty/valueOf):orderRevenue/items.length;
      entry.revenue+=share;
      const ids=item.promotionType==='combo'&&Array.isArray(item.promotionPackageIds)?item.promotionPackageIds.map(String):[id];
      const missing=ids.filter(k=>!costMap.has(k)||!Number.isFinite(costMap.get(k))||costMap.get(k)<0);
      if(ids.length&&!missing.length){
        const itemCost=ids.reduce((sum,k)=>sum+costMap.get(k),0)*qty;
        knownRevenue+=share;entry.knownRevenue=(entry.knownRevenue||0)+share;cost+=itemCost;entry.cost+=itemCost;
      }else{missingCostItems++;entry.missing++;for(const k of missing.length?missing:[id]){const pkg=(cat.packages||[]).find(p=>String(p.id)===k);const a=apps.get(String(pkg?.appId));const label=[a?.name||item.appName,pkg?.groupName||item.groupName,pkg?.name||item.name].filter(Boolean).join(' / ');const prev=missingItems.get(k)||{id:k,name:label||k,qty:0};prev.qty+=qty;missingItems.set(k,prev);}}
      byTab.set(tab,entry);
    }
  }
  return {orders,revenue:wsMoney(revenue),cost:wsMoney(cost),profit:wsMoney(knownRevenue-cost),knownRevenue:wsMoney(knownRevenue),missingCostItems,missingItems:[...missingItems.values()],
    byTab:[...byTab.values()].map(v=>({tab:v.tab,orders:v.orders,revenue:wsMoney(v.revenue),cost:wsMoney(v.cost),missing:v.missing,profit:wsMoney((v.knownRevenue||0)-v.cost),knownRevenue:wsMoney(v.knownRevenue||0)}))};
}
function testSheetsConfig(env){
  if(env.DISABLE_EXTERNAL_INTEGRATIONS!=='true'||!env.SHEETS_TEST_SYNC_SECRET)return null;
  const endpoint=String(env.SHEETS_TEST_WEBAPP_URL||'').trim();
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint))return null;
  const legacyEndpoints=[
    'https://script.google.com/macros/s/AKfycbwBAlaboFqTY0vk0eDkeBgMoG6ELF5X8Fsl62WZnRCZ9pOAaeGdYTjp5GDVc7iVPe6F/exec',
    'https://script.google.com/macros/s/AKfycbwdOQuh2FWyfT24o4WBuC_PeZi4iu06IjlPn8JlOMtsfwOQldGA5Da7H5ObsOMPO8n5gg/exec',
    env.SHEETS_WEBAPP_URL,env.PROFIT_SHEETS_WEBAPP_URL
  ];
  if(legacyEndpoints.some(url=>String(url||'').trim()===endpoint))return null;
  return {endpoint,secret:env.SHEETS_TEST_SYNC_SECRET,isTest:true};
}
function sheetsConfig(env,profit=false){
  if(env.DISABLE_EXTERNAL_INTEGRATIONS==='true')return testSheetsConfig(env);
  const endpoint=(profit&&env.PROFIT_SHEETS_WEBAPP_URL)||env.SHEETS_WEBAPP_URL;
  return endpoint&&env.SYNC_SHARED_SECRET?{endpoint,secret:env.SYNC_SHARED_SECRET}:null;
}
async function verifyTestSheetsEndpoint(config,signal){
  if(!config.isTest)return;
  const response=await fetch(config.endpoint,{signal,cache:'no-store'});
  const receipt=await response.json();
  if(!response.ok||receipt?.success!==true||receipt.environment!=='TEST'||receipt.orderBackup!==true)
    throw Error('Google Sheets TEST endpoint did not identify itself');
}
async function wsPublishProfitDay(env,day){
  const config=sheetsConfig(env,true);
  if(!config)err('ยังไม่ได้ตั้งค่า Google Sheets สำหรับสรุปกำไร',503);
  const {endpoint,secret}=config;
  let d;try{d=await wsProfitSummary(env.DB,day)}catch(e){console.error('Profit calculation failed');err('อ่านข้อมูลกำไรจาก D1 ไม่สำเร็จ กรุณาตรวจ Worker logs และตารางต้นทุน',500)}
  const report={action:'daily_profit_summary',syncToken:secret,date:day,orders:d.orders,revenue:d.revenue,cost:d.cost,profit:d.missingCostItems?null:d.profit,partialProfit:d.profit,knownRevenue:d.knownRevenue,missingCostItems:d.missingCostItems,missingItems:d.missingItems,categories:d.byTab.map(v=>({...v,partialProfit:v.profit,profit:v.missing?null:v.profit}))};
  let response;try{const signal=AbortSignal.timeout(25000);await verifyTestSheetsEndpoint(config,signal);response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify(report),signal})}catch(e){err('ติดต่อ Google Apps Script ไม่สำเร็จหรือหมดเวลา กรุณาตรวจ URL และการ Deploy',502)}
  if(!response.ok)err('Google Apps Script ตอบ HTTP '+response.status+' กรุณาตรวจสิทธิ์ Web App',502);
  let payload;try{payload=await response.json()}catch{err('Google Apps Script ไม่ได้ตอบ JSON กรุณาตรวจสิทธิ์ Web App และ doPost',502)}
  if(payload?.success!==true){const msg=String(payload?.error||payload?.message||'');if(/token|secret|unauthoriz|forbidden|permission/i.test(msg))err('Apps Script ปฏิเสธสิทธิ์หรือ Sync Secret กรุณาตรวจค่าทั้งสองฝั่ง',502);err('Apps Script ไม่ยืนยันการบันทึก กรุณาตรวจว่ารองรับ action daily_profit_summary และส่ง success: true',502)}
  return {success:true,date:day,orders:d.orders,partialProfit:d.profit,missingCostItems:d.missingCostItems};
}
const DEFAULT_FAQ_V431=[{"title": "สั่งซื้อสินค้าอย่างไร?", "description": "เลือกแอป เลือกแพ็กเกจ แล้วดำเนินการผ่านตะกร้า"}, {"title": "ตรวจสอบสถานะออเดอร์ได้ที่ไหน?", "description": "ใช้เมนูเช็คสถานะออเดอร์จากเบราว์เซอร์ที่ใช้สั่งซื้อ"}, {"title": "ดูบัญชีชำระเงินได้ที่ไหน?", "description": "กดปุ่มบัญชีชำระเงินบนหน้าเว็บไซต์"}, {"title": "ติดต่อร้านค้าได้อย่างไร?", "description": "เลือกช่องทางติดต่อร้านค้าจากเมนูหลัก"}];
class Shop {
 constructor(env,ctx){this.env=env;this.db=env.DB;this.ctx=ctx}
  async body(r,limit=2500000){
    const reader=r.body?.pipeThrough(new TextDecoderStream()).getReader();
    const chunks=[];
    let length=0;
    if(reader){
      try {
        while(true){
          const {value,done}=await reader.read();
          if(done)break;
          length+=value.length;
          if(length>limit){await reader.cancel();err('ข้อมูลใหญ่เกินไป',413);}
          chunks.push(value);
        }
      } finally {reader.releaseLock();}
    }
    try{return JSON.parse(chunks.join(''));}catch{err('รูปแบบ JSON ไม่ถูกต้อง');}
  }
 async user(r,optional=false){const raw=(r.headers.get('Authorization')||r.headers.get('X-Customer-JWT')||'').replace(/^Bearer\s+/i,'');if(!raw){if(optional)return null;err('กรุณาเข้าสู่ระบบ',401)}const h=await hash(raw);const x=await this.db.prepare('SELECT users.id,users.email,users.name,users.role FROM sessions JOIN users ON users.id=sessions.user_id WHERE sessions.token_hash=? AND sessions.expires_at>? AND NOT EXISTS(SELECT 1 FROM member_profiles p WHERE p.user_id=users.id AND p.suspended=1)').bind(h,Date.now()).first();if(!x){if(optional)return null;err('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่',401)}return x}
 async admin(r){const u=await this.user(r);if(u.role!=='admin')err('ไม่มีสิทธิ์แอดมิน',403);return u}
 publicCatalog(c){const x=clean(c||{});for(const k of ['orders','cart','pendingCustomerRequirements','customerFeedbacks','isAdminLoggedIn','adminUser','users','adminPassword'])delete x[k];if(x.formTemplates&&typeof x.formTemplates==='object')delete x.formTemplates.deliveryTemplates;if(x.settings)for(const k of ['workerNotifyUrl','sheetBackupUrl','sheetAppsScriptUrl','syncToken','notificationHistory','syncHistory','adminToken'])delete x.settings[k];return x}
 ws429PublicCatalog(c){const x=this.publicCatalog(c);scrubCatalogFields(x);return x}
 async catalog(){const c=await this.db.prepare('SELECT payload FROM catalog WHERE id=1').first();return c?JSON.parse(c.payload):null}
 async createSession(u){
  const t=token(), now=Date.now();
  const results=await this.db.batch([
    this.db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) SELECT ?,id,? FROM users WHERE id=? AND password_hash=? AND NOT EXISTS(SELECT 1 FROM member_profiles WHERE user_id=users.id AND suspended=1)')
      .bind(await hash(t),now+7*86400000,u.id,u.password_hash),
    this.db.prepare("INSERT INTO member_profiles(user_id,last_login_at) SELECT ?,? WHERE changes()=1 AND ?='customer' ON CONFLICT(user_id) DO UPDATE SET last_login_at=excluded.last_login_at")
      .bind(u.id,new Date(now).toISOString(),u.role)
  ]);
  if(!results[0].meta.changes)err('บัญชีไม่สามารถเข้าสู่ระบบได้',403);
  return t;
 }
 async authCreate(b,role='customer'){const email=String(b.email||'').trim().toLowerCase(),name=String(b.name||'').trim(),pw=String(b.password||'');if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||pw.length<10||pw.length>128||name.length>120)err('อีเมลหรือรหัสผ่านไม่ถูกต้อง (อย่างน้อย 10 ตัวอักษร)');if(role==='customer'&&name.length<3)err('กรุณากรอกชื่ออย่างน้อย 3 ตัวอักษร');const id=crypto.randomUUID(),salt=crypto.randomUUID();try{
   const sql=role==='admin'
     ? "INSERT INTO users (id,email,name,password_hash,salt,role) SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM users WHERE role='admin')"
     : 'INSERT INTO users (id,email,name,password_hash,salt,role) VALUES (?,?,?,?,?,?)';
   const result=await this.db.prepare(sql).bind(id,email,name||email,await passwordHash(pw,salt),salt,role).run();
   if(!result.meta?.changes)err('มีบัญชีแอดมินแล้ว',409);
 }catch(e){if(String(e).includes('UNIQUE'))err('อีเมลนี้ถูกใช้แล้ว',409);throw e}return {id,email,name:name||email,role}}
 customerOrder(o){const x=clean(o);scrubCatalogFields(x.items);delete x.token;delete x.adminNote;delete x.customerRequirements;delete x.slipImg;delete x.slipExtraImages;if(!canReadDelivery(x)){delete x.deliveryData;delete x.deliveryImages;delete x.pointsClaimLink;}return x}
 async ownsOrder(r,ownerId,token){
   const supplied=r.headers.get('X-Order-Token');
   if(typeof token==='string'&&/^[a-f0-9]{64}$/.test(token)&&safeCompare(supplied,token))return true;
   if(!ownerId||!r.headers.has('X-Customer-JWT'))return false;
   const user=await this.user(r,true);
   return user?.role==='customer'&&user.id===ownerId;
 }
 async sheetSync(c){
   const config=sheetsConfig(this.env);
   if(!config)return {status:'not_configured'};
   const signal=AbortSignal.timeout(25000);
   await verifyTestSheetsEndpoint(config,signal);
   const res=await fetch(config.endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action:'sync_catalog_to_sheets',syncToken:config.secret,updatedAt:c.updatedAt,categories:c.categories||[],apps:c.apps||[],packages:c.packages||[],formTemplates:{...(c.formTemplates||{}),deliveryTemplates:{}},idempotencyKey:c.revision}),signal});
   let result;try{result=await res.json()}catch{throw Error('Google Apps Script response ไม่ใช่ JSON')}
   if(!res.ok||!result?.success)throw Error('Google Sheets sync failed');
   return {status:'saved',result};
 }
 async sendOrderBackup(orderId,config){
   const row=await this.db.prepare(`SELECT o.created_at,
     json_extract(o.payload,'$.total') AS total, json_extract(o.payload,'$.source') AS source,
     (SELECT json_group_array(json_object('id',substr(CAST(json_extract(i.value,'$.id') AS TEXT),1,120),
       'quantity',COALESCE(json_extract(i.value,'$.qty'),1))) FROM json_each(o.payload,'$.items') i) AS items
     FROM order_sheet_outbox q JOIN orders o ON o.id=q.order_id WHERE q.order_id=?`).bind(orderId).first();
   if(!row)return {id:orderId,ok:true};
   try{
     const signal=AbortSignal.timeout(12000);
     await verifyTestSheetsEndpoint(config,signal);
     const response=await fetch(config.endpoint,{
       method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},
       body:JSON.stringify({action:'backup_central_order',environment:'TEST',syncToken:config.secret,
         orderId,createdAt:row.created_at,total:row.total,source:row.source,items:JSON.parse(row.items)}),
       signal
     });
     const result=await response.json();
     if(!response.ok||result?.success!==true||result.environment!=='TEST'||result.orderId!==orderId)
       throw Error('Order backup receipt rejected');
     await this.db.prepare('DELETE FROM order_sheet_outbox WHERE order_id=?').bind(orderId).run();
     return {id:orderId,ok:true};
   }catch{
     await this.db.prepare('UPDATE order_sheet_outbox SET attempts=attempts+1 WHERE order_id=?').bind(orderId).run();
     return {id:orderId,ok:false,error:'Order Sheets backup pending'};
   }
 }
  available(pkg){
    const status=String(pkg.status??pkg.stockStatus??pkg.availability??'').trim().toLowerCase().replace(/[\s-]+/g,'_');
    if(['out_of_stock','not_ready','waiting','unavailable','notready','not_ready_to_send'].includes(status))return false;
    return pkg.inStock!==false && pkg.active!==false && pkg.isActive!==false;
  }
  calculateCart(c,input){
    const packs=Array.isArray(c.packages)?c.packages:[],apps=Array.isArray(c.apps)?c.apps:[],cats=Array.isArray(c.categories)?c.categories:[];
    const promos=c.promotions||{},combos=Array.isArray(promos.combos)?promos.combos:[];
    const tiers=promos.androidPrices||{3:90,6:170,9:250};
    const catIds=new Set(cats.filter(x=>/แอ[พป].*android|android.*แอ[พป]/i.test(x.name||'')).map(x=>String(x.id)));
    const appMap=new Map(apps.map(a=>[String(a.id),a]));
    const byApp=new Map();let subtotal=0;
    const items=input.map(i=>{
      const qty=Number(i.qty??i.quantity??1);
      if(!Number.isInteger(qty)||qty<1||qty>100)fail('จำนวนสินค้าไม่ถูกต้อง');
      if(i.promotionType==='combo'){
        const combo=combos.find(x=>String(x.id)===String(i.promotionId)&&x.enabled!==false&&ws441Active(x));
        if(!combo||!Array.isArray(combo.packageIds)||![1,2,3].includes(combo.packageIds.length)||new Set(combo.packageIds.map(String)).size!==combo.packageIds.length)fail('โปรโมชั่นจับคู่ไม่พร้อมขาย');
        if(combo.packageIds.some(id=>!packs.some(p=>String(p.id)===String(id)&&this.available(p))))fail('แพ็กเกจในโปรโมชั่นไม่พร้อมขาย');
        const price=Number(combo.price);
        if(!Number.isFinite(price)||price<0)fail('ราคาโปรโมชั่นไม่ถูกต้อง');
        subtotal+=Math.round(price*100)*qty;
        return {id:'promo-combo-'+combo.id,name:String(combo.name||'โปรโมชั่นจับคู่'),appId:'promo-combo',appName:'โปรโมชั่นจับคู่',price,qty,promotionType:'combo',promotionId:combo.id,promotionPackageIds:combo.packageIds,promotionItems:combo.packageIds.map(id=>{const p=packs.find(x=>String(x.id)===String(id));return {id:p.id,appId:p.appId,appName:appMap.get(String(p.appId))?.name||p.appName||'',name:p.name,groupName:p.groupName||p.packageCategory||'',price:p.price};})};
      }
      if(String(i.id||'').startsWith('websvc-pkg-')){
        const id=String(i.id);let selected=null;
        for(const service of (Array.isArray(c.websiteServices)?c.websiteServices:[])){
          if(!service||!this.available(service)||['ไม่พร้อมส่ง','รอเติมของ','หมดสต็อก'].includes(String(service.status||'').trim()))continue;
          const base='websvc-pkg-'+String(service.id);
          const options=Array.isArray(service.options)&&service.options.length?service.options:[null];
          for(const option of options){
            if(id!==(option?base+'::'+String(option.id):base))continue;
            if(option&&!this.available(option))continue;
            const rawPrice=option?option.price:service.price;const price=Number(rawPrice);
            if(rawPrice==null||String(rawPrice).trim()===''||!Number.isFinite(price)||price<0||price>10000000)fail('ราคาบริการเว็บไม่ถูกต้อง');
            if(selected)fail('รหัสบริการเว็บซ้ำ');
            selected={id,name:String(service.name||'เว็บสำเร็จรูป')+(option?' / '+String(option.name):''),price,qty,productType:'website-service',websiteServiceId:String(service.id),...(option?{websiteOptionId:String(option.id)}:{})};
          }
        }
        if(!selected)fail('บริการเว็บไม่พร้อมขายหรือไม่พบตัวเลือก');
        subtotal+=Math.round(selected.price*100)*qty;return selected;
      }
      const pkg=packs.find(x=>String(x.id)===String(i.id));
      if(!pkg||!this.available(pkg))fail('สินค้าหมดหรือไม่พบสินค้า: '+String(i.id));
      const price=Number(pkg.price);
      if(!Number.isFinite(price)||price<0)fail('ราคาสินค้าไม่ถูกต้อง');
      subtotal+=Math.round(price*100)*qty;
      const app=appMap.get(String(pkg.appId));
      if(app&&catIds.has(String(app.categoryId))){
        const key=String(app.id),prev=byApp.get(key);
        if(!prev||price>prev.price)byApp.set(key,{id:key,price});
      }
      return {...pkg,qty};
    });
    const eligible=[...byApp.values()].sort((a,b)=>b.price-a.price),n=eligible.length,prefix=[0];
    eligible.forEach(x=>prefix.push(prefix.at(-1)+Math.round(x.price*100)));
    const dp=Array(n+1).fill(-Infinity);dp[0]=0;
    for(let i=0;i<=n;i++){
      if(!Number.isFinite(dp[i]))continue;
      if(i<n)dp[i+1]=Math.max(dp[i+1],dp[i]);
      for(const size of [3,6,9]){
        if(i+size>n)continue;
        const promo=Number(tiers[size]);
        if(!Number.isFinite(promo)||promo<0)continue;
        const discount=Math.max(0,prefix[i+size]-prefix[i]-Math.round(promo*100));
        dp[i+size]=Math.max(dp[i+size],dp[i]+discount);
      }
    }
    const total=Math.max(0,subtotal-Math.max(0,dp[n]));
    return {items,total:total/100,subtotal:subtotal/100,discount:Math.max(0,dp[n])/100};
  }

  async readSheetProductRows(){
    const config=sheetsConfig(this.env);
    if(!config)err('ยังไม่ได้กำหนด Google Sheets ใน Worker',503);
    const signal=AbortSignal.timeout(25000);
    let response;
    try{
      await verifyTestSheetsEndpoint(config,signal);
      response=await fetch(config.endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({action:'preview_catalog_from_sheets',syncToken:config.secret}),signal});
    }catch{err('ติดต่อ Google Apps Script ไม่สำเร็จ',502);}
    let data;try{data=await response.json()}catch{err('Apps Script ไม่ได้ตอบ JSON; กรุณาติดตั้งส่วนอ่านชีตก่อน',502)}
    if(!response.ok||!data.success||!Array.isArray(data.rows))err(data.error||'Apps Script ยังไม่รองรับ preview_catalog_from_sheets',502);
    if(data.rows.length>5000)err('ข้อมูลชีตมากเกินกว่าที่รองรับ',413);
    return data.rows;
  }
  compareSheets(c,rows){
    const apps=new Map((c.apps||[]).map(a=>[String(a.id),a]));
    const pkgMap=new Map((c.packages||[]).map(p=>[String(p.id),p]));
    const categories=new Map((c.categories||[]).map(x=>[String(x.id),x.name]));
    const changes=[],ignored=[],warnings=[];const ids=new Set();const sheetSamples=[];
    const sheetIds=new Set(rows.map(x=>String(x.id||'').trim()).filter(Boolean));
    const norm=x=>String(x??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('th-TH');
    const identity=(appId,name,group)=>[String(appId),norm(name),norm(group||'ทั่วไป')].join('\u001f');
    const missingIdByIdentity=new Map();
    for(const pkg of c.packages||[]){
      if(sheetIds.has(String(pkg.id)))continue; // Still present in sheet: not an ID rename.
      const key=identity(pkg.appId,pkg.name,pkg.groupName||pkg.packageCategory);
      const list=missingIdByIdentity.get(key)||[];
      list.push(pkg);missingIdByIdentity.set(key,list);
    }
    const claimedOldIds=new Set();
    for(const row of rows){
      const id=String(row.id||'').trim();
      if(!id){ignored.push('แถวไม่มี ID');continue}
      if(ids.has(id))err('พบ ID ซ้ำใน Google Sheets: '+id,409);
      ids.add(id);
      if(sheetSamples.length<8)sheetSamples.push({id,tab:row.category,appName:row.appName,price:row.price,status:row.status});
      if(!/^[A-Za-z0-9_-]{1,100}$/.test(id)){ignored.push('รูปแบบ ID ไม่ปลอดภัย: '+id);continue}
      let old=pkgMap.get(id);
      let kind='update',previousId=null;
      let app=old?apps.get(String(old.appId)):null;
      if(old){
        if(!app||norm(app.name)!==norm(row.appName)||norm(categories.get(String(app.categoryId)))!==norm(row.category)){
          ignored.push('ID '+id+' อยู่กับสินค้า/หมวดอื่นใน D1 — ห้ามนำเข้าทับ');continue;
        }
      } else {
        const possibleApps=[...apps.values()].filter(a=>norm(a.name)===norm(row.appName)&&norm(categories.get(String(a.categoryId)))===norm(row.category));
        if(possibleApps.length!==1){ignored.push('แอป/หมวดไม่ตรงหรือชื่อซ้ำ: '+id+' / '+row.appName+' / '+row.category+' — เพิ่มแอปในเว็บก่อน');continue}
        app=possibleApps[0];
        const key=identity(app.id,row.packageName,row.packageCategory);
        const candidates=(missingIdByIdentity.get(key)||[]).filter(x=>!claimedOldIds.has(String(x.id)));
        if(candidates.length>1){ignored.push('ชื่อแพ็กเกจซ้ำ จับคู่ ID เดิมไม่แน่ชัด: '+id+' — ข้ามเพื่อความปลอดภัย');continue}
        if(candidates.length===1){
          old=candidates[0];previousId=String(old.id);kind='id_changed';claimedOldIds.add(previousId);
        } else {
          old={id,appId:app.id,name:'',groupName:'',price:null,inStock:false};kind='new';
        }
      }
      const priceStr=String(row.price??'').replace(/[,฿\s]/g,'');
      const price=Number(priceStr);
      if(priceStr===''||!Number.isFinite(price)||price<0||price>10000000){ignored.push('ราคาไม่ถูกต้อง: '+id);continue}
      const raw=String(row.status||'').trim().toLowerCase().replace(/[\s-]/g,'_');
      const yes=['พร้อมส่ง','พร้อม','in_stock','ready','true','1','เปิดขาย'];
      const no=['ไม่พร้อมส่ง','หมด','หมดสต็อก','out_of_stock','not_ready','waiting','false','0','ปิดขาย'];
      if(!yes.includes(raw)&&!no.includes(raw)){ignored.push('สถานะไม่รู้จัก: '+id);continue}
      const inStock=yes.includes(raw);
      const sheetGroup=String(row.packageCategory||'').trim();
      // Column C is the storefront group title. Keep both legacy groupName and packageCategory in sync.
      const fields={price,inStock,status:inStock?'IN_STOCK':'OUT_OF_STOCK',name:String(row.packageName||'').trim(),description:String(row.description||'').trim(),packageCategory:sheetGroup,groupName:sheetGroup};
      // V4.26: Sheet column F (ลิงก์รูป) maps to the PACKAGE imageUrl field.
      // Empty F means leave the existing package picture untouched.
      const imageInput=String(row.imageUrl??'').trim();
      if(imageInput){
        let imageUrl=imageInput;
        if(/^\/\//.test(imageUrl))imageUrl='https:'+imageUrl;
        else if(!/^https?:\/\//i.test(imageUrl) && /^[a-z0-9.-]+\.[a-z]{2,}(?:[\/?#]|$)/i.test(imageUrl))imageUrl='https://'+imageUrl;
        try{
          const link=new URL(imageUrl);
          if(!['http:','https:'].includes(link.protocol)||!link.hostname||imageUrl.length>2000)throw Error('invalid');
          if(/(^|\.)google\.[^/]+$/i.test(link.hostname)&&link.pathname==='/imgres'){
            const direct=link.searchParams.get('imgurl');
            if(direct && /^https?:\/\//i.test(direct))imageUrl=direct;
            else {warnings.push('ลิงก์รูปของ '+id+' เป็นหน้า Google Images ไม่ใช่ไฟล์รูป — ไม่แก้รูปเดิม');imageUrl='';}
          }else if((/(^|\.)google\.[^/]+$/i.test(link.hostname)&&/^\/(search|imghp)/.test(link.pathname)) || (/(^|\.)bing\.com$/i.test(link.hostname)&&link.pathname.startsWith('/images/search'))){
            warnings.push('ลิงก์รูปของ '+id+' เป็นหน้าค้นหารูป — ไม่แก้รูปเดิม');imageUrl='';
          }
          if(imageUrl && imageUrl!==String(old.imageUrl||''))fields.imageUrl=imageUrl;
        }catch{warnings.push('ลิงก์รูปคอลัมน์ F ไม่ถูกต้องสำหรับ '+id+' — ไม่แก้รูปเดิม');}
      }

      // Column J optionally selects one of the configured customer-information templates.
      // Blank cells intentionally mean 'keep existing', not clear existing requirements.
      // Sheet J accepts human-readable template names; old IDs remain readable for compatibility.
      // Unknown/ambiguous names never overwrite the existing D1 customer form.
      const rawTemplate=String(row.customerRequirementTemplateId??'').trim();
      if(rawTemplate){
        const templates=[...(c.formTemplates?.customerRequirementTemplates||[])];
        for(const builtin of [{id:'crt-none',name:'ไม่ต้องรับข้อมูลเพิ่มเติม',fields:[]},{id:'crt-email-pass',name:'อีเมล / รหัสผ่าน',fields:[]},{id:'crt-uid',name:'UID',fields:[]}]){
          if(!templates.some(t=>String(t.id)===builtin.id))templates.push(builtin);
        }
        const normalized=x=>String(x??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('th-TH');
        const aliases={'อีเมล + รหัสผ่าน':'crt-email-pass','อีเมลและรหัสผ่าน':'crt-email-pass','email / password':'crt-email-pass','email + password':'crt-email-pass','ไม่ต้องรับข้อมูล':'crt-none','ไม่ต้องระบุข้อมูลเพิ่มเติม':'crt-none','ไม่ต้องระบุข้อมูล':'crt-none','ไม่ต้องระบุ':'crt-none','ไม่มี':'crt-none','none':'crt-none','uid เกม':'crt-uid'};
        const legacy=(rawTemplate.match(/\[([^\[\]]+)\]$/)||[])[1]||rawTemplate;
        const exactId=templates.find(t=>String(t.id)===legacy);
        const requestedName=normalized(rawTemplate);
        const matched=exactId?[exactId]:templates.filter(t=>normalized(t.name)===requestedName);
        if(!matched.length && aliases[requestedName])matched.push(...templates.filter(t=>t.id===aliases[requestedName]));
        if(matched.length!==1){
          warnings.push((matched.length?'ชื่อแบบฟอร์มซ้ำ: ':'ไม่พบแบบฟอร์มข้อมูลลูกค้า: ')+rawTemplate+' สำหรับ '+id+' — คงแบบฟอร์มเดิมใน D1');
        } else {
          const t=matched[0],requested=String(t.id);
          fields.customerRequirementTemplateId=requested;
          fields.requirementType=requested==='crt-email-pass'?'EMAIL_PASS':requested==='crt-uid'?'UID':(t.fields||[]).length?'CUSTOM':'NONE';
          fields.customerRequirementType=fields.requirementType;
          fields.customerFields=JSON.parse(JSON.stringify(t.fields||[]));
          fields.loginMethods=(t.loginOptions||[]).map(x=>x.key);
        }
      }
      if(!fields.name){ignored.push('ชื่อแพ็กเกจว่าง: '+id);continue}
      const fieldChanges={};
      for(const [k,v] of Object.entries(fields)){
        if(k==='status'){if(Boolean(old.inStock)!==inStock)fieldChanges.status={from:old.status||'',to:v};continue}
        if(k==='inStock'){if(Boolean(old.inStock)!==v)fieldChanges.inStock={from:old.inStock,to:v};continue}
        if(k==='price'){if(Number(old.price)!==v)fieldChanges.price={from:old.price,to:v};continue}
        if((v&&typeof v==='object'?JSON.stringify(v):String(v))!==(old[k]&&typeof old[k]==='object'?JSON.stringify(old[k]):String(old[k]??'')))fieldChanges[k]={from:old[k]??'',to:v};
      }
      if(kind==='id_changed')fieldChanges.id={from:previousId,to:id};
      if(kind==='new')fieldChanges.id={from:'(ไม่มีใน D1)',to:id};
      if(Object.keys(fieldChanges).length)changes.push({id,kind,previousId,appId:String(app.id),appName:app.name,category:String(categories.get(String(app.categoryId))||""),fields:fieldChanges,values:fields});
    }
    return {changes,ignored,warnings,checked:ids.size,sheetSamples};
  }
  defaultPointsConfig(){return {enabled:true, categoryPoints:{'แอพพรีเมี่ยม':10,'เติมเกม':15},slipPoints:1,rewards:[],slipAutoDelete:true,slipRetentionDays:3}}
  async pointsConfig(){const x=await this.db.prepare("SELECT value FROM shop_feature_config WHERE key='points_v1'").first();if(!x)return this.defaultPointsConfig();try{return {...this.defaultPointsConfig(),...JSON.parse(x.value)}}catch{return this.defaultPointsConfig()}}
  async pointsBalance(userId){const row=await this.db.prepare('SELECT COALESCE(SUM(delta),0) AS balance FROM point_events WHERE user_id=?').bind(userId).first();return Number(row?.balance||0)}
  v2Defaults(){return {enabled:false,slipAutoDelete:true,slipRetentionDays:3, thresholds:{premium:10,game:15}, cardTypes:[{id:'premium',name:'⭐ แอพ / นิยาย'},{id:'game',name:'🎮 เติมเกม'}], cards:{premium:{mode:'same',images:[],filledImage:'',emptyImage:''},game:{mode:'same',images:[],filledImage:'',emptyImage:''}}, categoryEarnPoints:{},categoryDescriptions:{},categoryCardMap:{'แอพพรีเมี่ยม':'premium','เติมเหรียญนิยาย':'premium','เติมเกม':'game','แอพตัดต่อ-AI':'','สติ๊กเกอร์ไลน์':'','แอพ Android':''},rewardGroups:[{id:'grp_premium',type:'premium',name:'รางวัลแอพ/นิยาย',options:['สติกเกอร์ LINE 50 Coins','WeTV 30 วัน','Viu 30 วัน','iQIYI 7 วัน','Netflix 3 วัน','Disney+ 1 วัน','YouTube ตามเงื่อนไขร้าน','ส่วนลด 10–20 บาท'],active:true},{id:'grp_game',type:'game',name:'รางวัลเติมเกม',options:['สติกเกอร์ LINE 50 Coins','WeTV 30 วัน','Viu 30 วัน','iQIYI 7 วัน','ส่วนลด 10–20 บาท','แพ็กเล็กของเกมที่เติมประจำ'],active:true}]}}
  async v2Config(){const x=await this.db.prepare("SELECT value FROM shop_feature_config WHERE key='points_v2'").first();const defaults=this.v2Defaults();if(!x)return defaults;try{const saved=JSON.parse(x.value);return {...defaults,...saved,cardTypes:Array.isArray(saved.cardTypes)&&saved.cardTypes.length?saved.cardTypes:defaults.cardTypes}}catch{return defaults}}
  async v2View(owner){
    const cfg=await this.v2Config();
    try {
      const progress=await this.db.prepare('SELECT type, COALESCE(SUM(remaining_points),0) AS stamps FROM points_v2_stamps WHERE owner_id=? AND ticket_id IS NULL GROUP BY type').bind(owner).all();
      const tickets=await this.db.prepare("SELECT id,type,earned_at,expires_at,status,reward_name FROM points_v2_tickets WHERE owner_id=? ORDER BY earned_at DESC LIMIT 100").bind(owner).all();
      const activity=await this.db.prepare('SELECT type,order_id,points,created_at FROM points_v2_stamps WHERE owner_id=? ORDER BY created_at DESC LIMIT 50').bind(owner).all();
      return {config:{thresholds:cfg.thresholds,cardTypes:cfg.cardTypes,cards:cfg.cards,rewardGroups:cfg.rewardGroups,enabled:cfg.enabled},progress:Object.fromEntries((progress.results||[]).map(x=>[x.type,x.stamps])),tickets:tickets.results||[],activity:activity.results||[]};
    } catch(e) {
      console.error('Points member view error: check points_v2_* schema', e);
      err('โหลดบัตรสะสมแต้มไม่ได้ กรุณาตรวจตาราง points_v2_stamps และ points_v2_tickets ใน D1 (ดู Worker logs)',503);
    }
  }
  isManualLineOrder(o){return o.source==='LINE' && o.linePaidConfirmed===true && o.lineDeliveredConfirmed===true && !!o.lineApprovedBy}
  orderSalesChannel(o){
    if(this.isManualLineOrder(o))return 'LINE';
    const method=String(o.paymentMethod||'').toLowerCase();
    return o.source==='LINE_OA'||o.source==='LINE'||/line/.test(method)?'LINE':'WEB';
  }
  eligiblePaidOrder(o){return ['READY_FOR_DELIVERY','COMPLETED'].includes(o.status) && (o.source==='LINE'&&!this.isManualLineOrder(o)?false:true)}
  orderPointTypes(o,catalog,cfg){if(this.isManualLineOrder(o))return (cfg.cardTypes||[]).some(t=>t.id===o.lineCardType)?[o.lineCardType]:[];const apps=new Map((catalog?.apps||[]).map(a=>[String(a.id),a]));const cats=new Map((catalog?.categories||[]).map(c=>[String(c.id),String(c.name)]));const types=new Set();for(const item of o.items||[]){const cat=cats.get(String(apps.get(String(item.appId))?.categoryId))||'';const mapped=cfg.categoryCardMap?.[cat]??(cat==='เติมเกม'?'game':(['แอพพรีเมี่ยม','เติมเหรียญนิยาย'].includes(cat)?'premium':''));if((cfg.cardTypes||[]).some(t=>t.id===mapped))types.add(mapped)}return [...types]}
  orderPointAmount(o,catalog,cfg,type){if(this.isManualLineOrder(o)&&o.lineCardType===type)return Number(o.linePointAmount||1);const apps=new Map((catalog?.apps||[]).map(a=>[String(a.id),a]));const cats=new Map((catalog?.categories||[]).map(c=>[String(c.id),String(c.name)]));let amount=0;for(const item of o.items||[]){const name=cats.get(String(apps.get(String(item.appId))?.categoryId))||'';if(cfg.categoryCardMap?.[name]===type){const n=Number(cfg.categoryEarnPoints?.[name]??1);if(Number.isInteger(n)&&n>=1&&n<=15)amount=Math.max(amount,n)}}return amount}
  async v2Award(o,owner){if(!owner||!this.eligiblePaidOrder(o))return;const cfg=await this.v2Config();if(!cfg.enabled)return;const catalog=await this.catalog();const types=this.orderPointTypes(o,catalog,cfg);if(types.length!==1)return;const type=types[0],amount=this.orderPointAmount(o,catalog,cfg,type);if(!amount)return;const id='approved:'+o.id;const saved=await this.db.prepare('INSERT OR IGNORE INTO points_v2_stamps(id,owner_id,order_id,type,points,remaining_points) VALUES(?,?,?,?,?,?)').bind(id,owner,o.id,type,amount,amount).run();if(saved.meta?.changes)await this.v2Issue(owner,type,cfg)}
  async v2Issue(owner,type,cfg){
    const required=Number(cfg.thresholds?.[type]??(type==='game'?15:10));
    if(!Number.isInteger(required)||required<1||required>100)err('threshold invalid');
    for(let cycle=0;cycle<10;cycle++){
      const {results}=await this.db.prepare('SELECT id,remaining_points FROM points_v2_stamps WHERE owner_id=? AND type=? AND ticket_id IS NULL AND remaining_points>0 ORDER BY created_at,id LIMIT 200').bind(owner,type).all();
      let needed=required;
      const selected=[];
      for(const stamp of results){
        const before=Number(stamp.remaining_points);
        const used=Math.min(needed,before);
        selected.push({id:stamp.id,before,after:before-used});
        needed-=used;
        if(!needed)break;
      }
      if(needed)return;
      const ticketId=crypto.randomUUID(),earned=new Date(),expires=new Date(earned);
      expires.setUTCMonth(expires.getUTCMonth()+2);
      // Reserve the ticket only if every selected stamp still matches this snapshot.
      // D1 executes the reservation and the conditional debits in one transaction.
      const reserve=this.db.prepare(`INSERT INTO points_v2_tickets(id,owner_id,type,earned_at,expires_at,status)
        SELECT ?,?,?,?,?,'AVAILABLE'
        WHERE NOT EXISTS(
          SELECT 1 FROM json_each(?) AS expected
          LEFT JOIN points_v2_stamps s ON s.id=json_extract(expected.value,'$.id')
          WHERE s.id IS NULL OR s.owner_id<>? OR s.type<>? OR s.ticket_id IS NOT NULL
            OR s.remaining_points<>json_extract(expected.value,'$.before')
        )`).bind(ticketId,owner,type,earned.toISOString(),expires.toISOString(),JSON.stringify(selected),owner,type);
      const debit=this.db.prepare(`UPDATE points_v2_stamps AS s
        SET remaining_points=(SELECT json_extract(value,'$.after') FROM json_each(?) WHERE json_extract(value,'$.id')=s.id)
        WHERE s.id IN (SELECT json_extract(value,'$.id') FROM json_each(?))
          AND EXISTS(SELECT 1 FROM points_v2_tickets WHERE id=?)`).bind(JSON.stringify(selected),JSON.stringify(selected),ticketId);
      const [saved]=await this.db.batch([reserve,debit]);
      if(!saved.meta?.changes)continue;
    }
  }

 async route(r){const u=new URL(r.url),p=normalizePath(u.pathname),m=r.method;
  // v4.31 FAQ: public text only; admin-only writes; independent of catalog/Sheets.
  if((p==='/faq'&&m==='GET')||(p==='/admin/faq'&&m==='PUT')){
    if(m==='PUT')await this.admin(r);
    const row=await this.db.prepare("SELECT value FROM shop_feature_config WHERE key='faq_v1'").first();
    const current=row?JSON.parse(row.value):{revision:null,items:DEFAULT_FAQ_V431};
    if(m==='GET')return respond({revision:current.revision,items:current.items.map(x=>({title:x.title,description:x.description}))});
    const b=await this.body(r);if(!b||!Array.isArray(b.items)||b.items.length>100)err('FAQ ต้องเป็นรายการไม่เกิน 100 ข้อ');
    if(b.expectedRevision!==current.revision)err('FAQ ถูกแก้ไขจากอีกหน้าต่าง กรุณาโหลดใหม่',409);
    const items=b.items.map(x=>{if(!x||typeof x.title!=='string'||typeof x.description!=='string')err('ข้อมูล FAQ ไม่ถูกต้อง');const title=x.title.trim(),description=x.description.trim();if(!title||title.length>200||!description||description.length>3000)err('ชื่อไม่เกิน 200 และรายละเอียดไม่เกิน 3000 ตัวอักษร');return {title,description};});
    const next={revision:crypto.randomUUID(),items};const raw=JSON.stringify(next);
    const saved=row?await this.db.prepare("UPDATE shop_feature_config SET value=?,updated_at=CURRENT_TIMESTAMP WHERE key='faq_v1' AND value=?").bind(raw,row.value).run():await this.db.prepare("INSERT OR IGNORE INTO shop_feature_config(key,value) VALUES('faq_v1',?)").bind(raw).run();
    if(saved.meta?.changes!==1)err('FAQ ถูกแก้ไขจากอีกหน้าต่าง กรุณาโหลดใหม่',409);return respond(next);
  }

  // v4.29 aggregate analytics, no IP, account or browser identifier retained.
  if(p==='/analytics/visit'&&m==='POST'){
    const b=await this.body(r);let category='';
    if(b.categoryId!==null&&b.categoryId!==undefined){category=String(b.categoryId);const c=await this.catalog();if(!category||!(c?.categories||[]).some(x=>String(x.id)===category))err('Invalid category',400);}
    const bucket=new Date().toISOString().slice(0,13)+':00:00Z';
    await this.db.prepare('INSERT INTO ws429_analytics(bucket,category_id,count) VALUES(?,?,1) ON CONFLICT(bucket,category_id) DO UPDATE SET count=count+1').bind(bucket,category).run();return respond({ok:true});
  }
  if(p==='/admin/analytics'&&m==='GET'){
    await this.admin(r);const cutoff=new Date(Date.now()-30*86400000).toISOString().slice(0,13)+':00:00Z';
    const rows=await this.db.prepare("SELECT strftime('%H',bucket,'+7 hours') AS hour,SUM(count) AS n FROM ws429_analytics WHERE bucket>=? AND category_id='' GROUP BY hour").bind(cutoff).all();
    const groups=await this.db.prepare("SELECT category_id,SUM(count) AS n FROM ws429_analytics WHERE bucket>=? AND category_id<>'' GROUP BY category_id ORDER BY n DESC").bind(cutoff).all();
    const hours=Array(24).fill(0);for(const x of rows.results||[])hours[Number(x.hour)]=Number(x.n);
    const c=await this.catalog(),names=new Map((c?.categories||[]).map(x=>[String(x.id),String(x.name)]));return respond({hours,categories:(groups.results||[]).map(x=>({name:names.get(x.category_id)||'หมวดที่ถูกลบ',count:Number(x.n)}))});
  }

  if(p==='/admin/profit-report'&&m==='POST'){
    await this.admin(r);
    const b=await this.body(r);
    const date=String(b.date||wsThaiDay(new Date()));
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date))err('วันที่ไม่ถูกต้อง');
    return respond(await wsPublishProfitDay(this.env,date));
  }
  if(p==='/admin/profit-summary'&&m==='GET'){
    await this.admin(r);
    return respond(await wsProfitSummary(this.db));
  }
  if(p==='/admin/costs/import'&&m==='POST'){
    await this.admin(r);
    const c=await this.catalog();if(!c)err('ไม่มีรายการสินค้า',404);
    const ids=new Set((c.packages||[]).map(x=>String(x.id)));
    const rows=await this.readSheetProductRows();
    const updates=[];let skipped=0;
    for(const row of rows){
      if(!ids.has(String(row.id))){skipped++;continue;}
      const raw=String(row.cost??'').trim().replace(/,/g,'');
      if(!raw){skipped++;continue;}
      const val=Number(raw);
      if(!Number.isFinite(val)||val<0||val>10000000)err('ต้นทุนไม่ถูกต้อง ID '+row.id);
      updates.push(this.db.prepare('INSERT INTO shop_package_costs(package_id,cost) VALUES(?,?) ON CONFLICT(package_id) DO UPDATE SET cost=excluded.cost,updated_at=CURRENT_TIMESTAMP').bind(String(row.id),val));
    }
    for(let i=0;i<updates.length;i+=70)await this.db.batch(updates.slice(i,i+70));
    return respond({success:true,updated:updates.length,skipped});
  }
 // Public guide and storefront action stats (no admin access to private orders).
 if((p==='/app-terms'&&m==='GET')||(p==='/admin/app-terms'&&m==='PUT')){
   const write=m==='PUT';if(write)await this.admin(r);const b=write?await this.body(r):{};const id=String(write?b.appId||'':u.searchParams.get('appId')||'');const catalog=await this.catalog();if(!id||id.length>150||!(catalog?.apps||[]).some(a=>String(a.id)===id))err('ไม่พบแอป',404);const key='app_terms_v1:'+id;
   if(!write){const row=await this.db.prepare('SELECT value FROM shop_feature_config WHERE key=?').bind(key).first();return respond({terms:row?JSON.parse(row.value):null});}
   const text=String(b.text||'').trim();const raw=b.imageUrls===undefined?[b.imageUrl||'']:b.imageUrls;if(!Array.isArray(raw)||raw.length>4||raw.some(x=>typeof x!=='string'))err('แนบรูปได้สูงสุด 4 รูป',400);const imageUrls=raw.map(x=>x.trim()).filter(Boolean);if(text.length>5000)err('ข้อมูลข้อตกลงยาวเกินกำหนด',400);for(const imageUrl of imageUrls){if(imageUrl.length>1000)err('URL รูปยาวเกินกำหนด',400);let url;try{url=new URL(imageUrl)}catch{err('URL รูปไม่ถูกต้อง',400)}if(url.protocol!=='https:'||url.username||url.password)err('ใช้ URL รูป HTTPS เท่านั้น',400);}
   await this.db.prepare('INSERT INTO shop_feature_config(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP').bind(key,JSON.stringify({text,imageUrl:imageUrls[0]||'',imageUrls})).run();return respond({success:true});
 }
 if(p==='/store-guide'&&m==='GET'){
   const row=await this.db.prepare("SELECT value FROM shop_feature_config WHERE key='store_guide_v1'").first();
   let guide=null;try{guide=row?JSON.parse(row.value):null}catch{}
   return respond({guide:guide||{title:'วิธีใช้งานเว็บ',steps:[
     {title:'1. เช็คสถานะร้าน',text:'ตรวจสถานะเปิดร้านและประกาศก่อนสั่งซื้อ',imageUrl:''},
     {title:'2. กดเลือกสินค้า',text:'เลือกหมวดหมู่ แอป และแพ็กเกจ ตรวจราคาและรายละเอียด จากนั้นกดสั่งซื้อหรือเพิ่มลงตะกร้า',imageUrl:''},
     {title:'3. ชำระเงินหรือทัก LINE',text:'เลือกชำระผ่านเว็บและแนบสลิป หรือกดสั่งผ่าน LINE OA',imageUrl:''},
     {title:'4. ตรวจสถานะและรับสินค้า',text:'เก็บเลขออเดอร์เพื่อเช็คสถานะ และติดต่อร้านหากเกินเวลาส่งที่แจ้งไว้',imageUrl:''}
   ]}});
 }
 if(p==='/admin/store-guide'&&m==='PUT'){
   await this.admin(r);const b=await this.body(r);
   if(typeof b.title!=='string'||b.title.length<1||b.title.length>100||!Array.isArray(b.steps)||b.steps.length!==4)err('ข้อมูลคู่มือไม่ถูกต้อง');
   const steps=b.steps.map(s=>({title:String(s.title||'').trim(),text:String(s.text||'').trim()}));
   if(steps.some(s=>!s.title||s.title.length>100||!s.text||s.text.length>1000))err('ข้อมูลขั้นตอนไม่ถูกต้อง');
   if(!Array.isArray(b.gallery)||b.gallery.length>8)err('รูปตัวอย่างต้องไม่เกิน 8 รูป');
   const gallery=b.gallery.map(s=>({title:String(s.title||'').trim(),imageUrl:String(s.imageUrl||'')}));
   if(gallery.some(s=>!s.title||s.title.length>100||s.imageUrl.length>350||!/^https:\/\//i.test(s.imageUrl)))err('ชื่อรูปหรือ URL รูปตัวอย่างไม่ถูกต้อง');
   await this.db.prepare("INSERT INTO shop_feature_config(key,value) VALUES('store_guide_v1',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP").bind(JSON.stringify({title:b.title.trim(),steps,gallery})).run();
   return respond({success:true});
 }
 if(p==='/admin/guide-image'&&m==='POST'){
   await this.admin(r);const fd=await r.formData(),file=fd.get('image');checkMedia(file,350000);
   const key=mediaKey('guide',MEDIA_TYPES[file.type]);await saveD1Media(this.db,key,file,null,null);
   return respond({imageUrl:mediaUrl(r,key)});
 }
 if(p==='/store-interest'&&m==='POST'){
   const b=await this.body(r),visitorId=String(b.visitorId||''),channel=String(b.channel||'');
   if(!/^[a-f0-9-]{36}$/i.test(visitorId)||!['web','line'].includes(channel))err('ข้อมูลไม่ถูกต้อง');
   await this.db.prepare('INSERT OR IGNORE INTO shop_purchase_interest(visitor_id,channel) VALUES(?,?)').bind(visitorId,channel).run();
   return respond({ok:true});
 }
 if(p==='/store-best-sellers'&&m==='GET'){
   const rows=await this.db.prepare(`WITH purchased AS (
     SELECT item.value AS v, CASE WHEN CAST(COALESCE(json_extract(item.value,'$.qty'),json_extract(item.value,'$.quantity'),1) AS INTEGER) BETWEEN 1 AND 100
       THEN CAST(COALESCE(json_extract(item.value,'$.qty'),json_extract(item.value,'$.quantity'),1) AS INTEGER) ELSE 1 END AS units
     FROM orders o JOIN json_each(o.payload,'$.items') AS item
     WHERE julianday(o.created_at)>=julianday('now','-7 days') AND julianday(o.created_at)<=julianday('now')
       AND UPPER(COALESCE(json_extract(o.payload,'$.status'),'')) IN ('READY_FOR_DELIVERY','COMPLETED')
   ), app_units AS (
     SELECT json_extract(v,'$.appId') AS appId,units FROM purchased
     WHERE json_extract(v,'$.appId') IS NOT NULL AND json_extract(v,'$.appId')<>'promo-combo'
       AND COALESCE(json_extract(v,'$.productType'),'')<>'website-service'
     UNION ALL
     SELECT json_extract(component.value,'$.appId'),p.units FROM purchased p
       JOIN json_each(p.v,'$.promotionItems') component
       WHERE json_extract(p.v,'$.appId')='promo-combo' AND json_extract(component.value,'$.appId') IS NOT NULL
   ) SELECT CAST(appId AS TEXT) AS appId,SUM(units) AS units
     FROM app_units WHERE appId<>'' AND appId<>'promo-combo'
     GROUP BY appId ORDER BY units DESC,appId ASC`).all();
   return respond({apps:(rows.results||[]).filter(x=>x.appId).map(x=>({appId:x.appId,units:Number(x.units||0)})),periodDays:7});
 }
 if(p==='/store-stats'&&m==='GET'){
   // v4.15: Public shop statistics are calculated from the central D1 database.
   // Count completed/ready-to-deliver order IDs once, including LINE orders saved in D1.
   // Pending, processing, and cancelled orders are not completed sales.
   const soldOrders=await this.db.prepare(`SELECT COUNT(*) AS n FROM orders
     WHERE UPPER(COALESCE(json_extract(payload,'$.status'),'')) IN ('READY_FOR_DELIVERY','COMPLETED')`).first();
   const visits=await this.db.prepare('SELECT COUNT(*) AS n FROM visitors').first();
   // This is the number of available packages, NOT available inventory quantity.
   // Reuse the same package eligibility rules applied by calculateCart().
   const catalog=await this.catalog();
   const availablePackages=Array.isArray(catalog?.packages)
     ? catalog.packages.filter(pkg=>pkg && this.available(pkg)).length : 0;
   // Backwards-compatible fields for older clients still using /store-stats.
   const allOrders=await this.db.prepare(`SELECT COUNT(*) AS n FROM orders
     WHERE 1=1`).first();
   const soldUnits=await this.db.prepare(`SELECT COALESCE(SUM(CASE WHEN CAST(COALESCE(json_extract(item.value,'$.qty'),json_extract(item.value,'$.quantity'),1) AS INTEGER) BETWEEN 1 AND 100 THEN CAST(COALESCE(json_extract(item.value,'$.qty'),json_extract(item.value,'$.quantity'),1) AS INTEGER) ELSE 1 END),0) AS n FROM orders o JOIN json_each(o.payload,'$.items') item WHERE json_extract(o.payload,'$.status') IN ('READY_FOR_DELIVERY','COMPLETED')`).first();
   return respond({
     soldOrders:Number(soldOrders?.n||0),visitors:Number(visits?.n||0),availablePackages,
     orderCount:Number(allOrders?.n||0),purchaseInterest:Number(allOrders?.n||0),soldUnits:Number(soldUnits?.n||0),
     countMode:'fulfilled-order-ids',
     note:'Sold orders count unique fulfilled D1 order IDs (web + LINE). Available packages count purchasable package entries, not stock quantity.'
   });
 }
 // v4.17: Review attachments are separate D1 records, preserving old image_key reviews.
 const reviewImagesFor=async(rows)=>{
   const map=new Map();
   for(const row of rows)map.set(row.id,[]);
   for(let i=0;i<rows.length;i+=100){
     const ids=rows.slice(i,i+100).map(x=>x.id);
     const binds=ids.map(()=>'?').join(',');
     const results=await this.db.prepare(`SELECT review_id,image_key,position FROM shop_review_images WHERE review_id IN (${binds}) ORDER BY position`).bind(...ids).all();
     for(const row of results.results||[])if(map.has(row.review_id))map.get(row.review_id).push(mediaUrl(r,row.image_key));
   }
   return rows.map(row=>{
     const urls=map.get(row.id)||[];
     // Old single-image reviews remain visible without migration of the image data.
     if(!urls.length&&row.image_key)urls.push(mediaUrl(r,row.image_key));
     return {id:row.id,author:row.author,rating:row.rating,text:row.text,date:row.created_at,hidden:!!row.hidden,imageUrl:urls[0]||null,imageUrls:urls};
   });
 };
 if(p==='/reviews'&&m==='GET'){
   const rows=await this.db.prepare('SELECT id,author,rating,text,hidden,image_key,created_at FROM shop_reviews WHERE hidden=0 ORDER BY created_at DESC LIMIT 100').all();
   return respond({reviews:await reviewImagesFor(rows.results||[])});
 }
 if(p==='/reviews'&&m==='POST'){
   const ct=r.headers.get('Content-Type')||'';
   let b,images=[];
   if(ct.includes('multipart/form-data')){
     const form=await r.formData();b={author:form.get('author'),text:form.get('text'),rating:form.get('rating')};
     // New client uses images[]; accept the old image key for compatibility.
     images=[...form.getAll('images[]'),...form.getAll('image')].filter(x=>x instanceof File&&x.size>0);
   }else b=await this.body(r);
   const author=String(b.author||'').trim(),bodyText=String(b.text||'').trim(),rating=Number(b.rating);
   if(author.normalize('NFKC').replace(/[\s\u200B-\u200D\uFEFF]/g,'').toLowerCase()==='admin')await this.admin(r);
   if(author.length<2||author.length>60||bodyText.length<4||bodyText.length>700||!Number.isInteger(rating)||rating<1||rating>5)err('ชื่อ รีวิว หรือคะแนนไม่ถูกต้อง');
   if(images.length>4)err('แนบรูปรีวิวได้สูงสุด 4 รูป',413);
   for(const image of images)checkMedia(image,350000); // Each browser-compressed image <=350KB.
   const id='db-'+crypto.randomUUID(),keys=[];
   try{
     for(const image of images){
       const key=mediaKey('reviews',MEDIA_TYPES[image.type]);
       await saveD1Media(this.db,key,image,null,null);keys.push(key);
     }
     await this.db.prepare('INSERT INTO shop_reviews(id,author,rating,text,image_key) VALUES(?,?,?,?,?)').bind(id,author,rating,bodyText,null).run();
     for(let i=0;i<keys.length;i++)await this.db.prepare('INSERT INTO shop_review_images(review_id,image_key,position) VALUES(?,?,?)').bind(id,keys[i],i).run();
   }catch(e){
     // Prevent half-created reviews and orphaned photos on partial failure.
     await this.db.prepare('DELETE FROM shop_review_images WHERE review_id=?').bind(id).run().catch(()=>{});
     await this.db.prepare('DELETE FROM shop_reviews WHERE id=?').bind(id).run().catch(()=>{});
     for(const key of keys)await this.db.prepare('DELETE FROM shop_media WHERE media_key=?').bind(key).run().catch(()=>{});
     throw e;
   }
   return respond({success:true,id,imageUrl:keys[0]?mediaUrl(r,keys[0]):null,imageUrls:keys.map(k=>mediaUrl(r,k))},201);
 }
 if(p==='/admin/reviews'&&m==='GET'){
   await this.admin(r);
   const rows=await this.db.prepare('SELECT id,author,rating,text,hidden,image_key,created_at FROM shop_reviews ORDER BY created_at DESC LIMIT 200').all();
   return respond({reviews:await reviewImagesFor(rows.results||[])});
 }
 if(p.startsWith('/admin/reviews/')&&(m==='PATCH'||m==='DELETE')){
   await this.admin(r);const id=decodeURIComponent(p.slice('/admin/reviews/'.length));
   if(!/^db-[a-f0-9-]{36}$/.test(id))err('Review ID invalid');
   if(m==='PATCH'){
     const b=await this.body(r);if(b.action==='author'){const author=String(b.author||'').trim();if(author.length<2||author.length>60)err('ชื่อไม่ถูกต้อง');const result=await this.db.prepare('UPDATE shop_reviews SET author=? WHERE id=?').bind(author,id).run();if(!result.meta?.changes)err('ไม่พบรีวิว',404);return respond({success:true});}
     const result=await this.db.prepare('UPDATE shop_reviews SET hidden=CASE WHEN hidden=0 THEN 1 ELSE 0 END WHERE id=?').bind(id).run();
     if(!result.meta?.changes)err('ไม่พบรีวิว',404);return respond({success:true});
   }
   const oldReview=await this.db.prepare('SELECT image_key FROM shop_reviews WHERE id=?').bind(id).first();
   if(!oldReview)err('ไม่พบรีวิว',404);
   const images=await this.db.prepare('SELECT image_key FROM shop_review_images WHERE review_id=?').bind(id).all();
   await this.db.batch([
     this.db.prepare('DELETE FROM shop_review_images WHERE review_id=?').bind(id),
     this.db.prepare('DELETE FROM shop_reviews WHERE id=?').bind(id)
   ]);
   const keys=[oldReview.image_key,...(images.results||[]).map(x=>x.image_key)].filter(Boolean);
   for(const key of keys)await this.db.prepare('DELETE FROM shop_media WHERE media_key=?').bind(key).run().catch(e=>console.error('Review media cleanup:',e));
   return respond({success:true});
 }
 if(p.startsWith('/media/')&&m==='GET'){
   const key=decodeURIComponent(p.slice('/media/'.length));
   if(!/^(delivery|reviews|guide)\/[a-f0-9-]{36}-[a-f0-9-]{36}\.(jpg|png|webp)$/.test(key))err('ไม่พบรูป',404);
   const delivery=deliveryKeyPattern.test(key);
   let row;
   if(delivery&&r.headers.has('Authorization')){
     await this.admin(r);
   }else if(delivery){
     const orderId=r.headers.get('X-Order-Id');
     if(!orderId||!/^[A-Za-z0-9_-]{1,36}$/.test(orderId))err('ไม่พบรูป',404);
     row=await this.db.prepare(`SELECT m.mime,m.bytes,m.expires_at,o.user_id,
       json_extract(o.payload,'$.token') AS order_token,json_extract(o.payload,'$.status') AS status,
       json_extract(o.payload,'$.deliveryImages') AS delivery_images
       FROM shop_media m JOIN orders o ON o.id=m.order_id WHERE m.media_key=? AND o.id=?`)
       .bind(key,orderId).first();
     if(!row||!canReadDelivery(row)||!await this.ownsOrder(r,row.user_id,row.order_token))err('ไม่พบรูป',404);
     const images=JSON.parse(row.delivery_images||'[]');
     if(!Array.isArray(images)||!images.some(image=>deliveryMediaKey(image)===key))err('ไม่พบรูป',404);
   }
   if(!row)row=await this.db.prepare('SELECT mime, bytes, expires_at FROM shop_media WHERE media_key=?').bind(key).first();
   if(!row || row.expires_at <= new Date().toISOString())err('รูปหมดอายุหรือถูกลบแล้ว',404);
   const content = row.bytes instanceof ArrayBuffer ? row.bytes : new Uint8Array(row.bytes || []);
   return new Response(content,{headers:{'Content-Type':row.mime,'X-Content-Type-Options':'nosniff','Cache-Control':delivery?'no-store':'private,max-age=300','Cross-Origin-Resource-Policy':'cross-origin'}});
 }
 if(p==='/admin/media/delivery'&&m==='POST'){
   await this.admin(r);
   const form=await r.formData(),orderId=String(form.get('orderId')||''),file=form.get('file');
   if(!/^[A-Za-z0-9_-]{1,36}$/.test(orderId))err('เลขออเดอร์ไม่ถูกต้อง',400);
   const ord=await this.db.prepare('SELECT id FROM orders WHERE id=?').bind(orderId).first();if(!ord)err('ไม่พบออเดอร์',404);
   checkMedia(file,350000);
   const keepDays=Number(form.get('keepDays')||7);
   if(![1,3,7,30].includes(keepDays))err('วันเก็บรูปต้องเป็น 1, 3, 7 หรือ 30 วัน');
   const key=mediaKey('delivery',MEDIA_TYPES[file.type]);
   const expiresAt=await saveD1Media(this.db,key,file,keepDays,orderId);
   return respond({url:mediaUrl(r,key),expiresAt},201);
 }
 if(p.startsWith('/admin/members')||p==='/auth/recovery-code'||p==='/auth/recover')
    return memberRoute(this,r,u,p,{respond,err,hash,passwordHash,safeCompare});
 if(p.startsWith('/chat/')||p.startsWith('/admin/chat/'))
    return chatRoute(this,r,u,p,{respond,err,hash,validateSlipImage});
 if(p==='/health')return respond({ok:true,backend:'cloudflare-d1',version:'v4.64',channel:this.env.DISABLE_EXTERNAL_INTEGRATIONS==='true'?'TEST':'Live',mediaStorage:'d1',reviewImages:true,reviewMultiImage:true,reviewImageLimit:4,statsMode:'soldOrders-visitors-availablePackages'});
 if(p==='/auth/bootstrap'&&m==='POST'){if(!this.env.ADMIN_BOOTSTRAP_SECRET||!safeCompare(r.headers.get('X-Bootstrap-Secret'),this.env.ADMIN_BOOTSTRAP_SECRET))err('Unauthorized',403);const already=await this.db.prepare("SELECT id FROM users WHERE role='admin' LIMIT 1").first();if(already)err('มีบัญชีแอดมินแล้ว',409);return respond({user:await this.authCreate(await this.body(r),'admin')},201)}
 if(p==='/auth/register'&&m==='POST'){
    const b=await this.body(r);
    const username=String(b.username||'').trim().normalize('NFKC').toLowerCase();
    if(!/^[\p{L}\p{N}_.-]{3,32}$/u.test(username))err('ชื่อผู้ใช้ต้องมี 3–32 ตัวอักษร ใช้อักษร ตัวเลข จุด ขีดกลาง หรือขีดล่างได้');
    // Store a private internal login key in the existing NOT NULL email column.
    // No email address is requested from, or sent to, a customer.
    const internalEmail=username+'@members.wanderer.invalid';
    const old=await this.db.prepare('SELECT id FROM users WHERE email=?').bind(internalEmail).first();
    if(old)err('ชื่อผู้ใช้นี้มีคนใช้แล้ว',409);
    const user=await this.authCreate({email:internalEmail,name:username,password:b.password},'customer');
    return respond({user:{id:user.id,name:user.name,username:user.name,role:user.role}},201);
  }
 if(p==='/auth/login'&&m==='POST'){
    const b=await this.body(r);
    const typed=String(b.username||b.email||'').trim().normalize('NFKC').toLowerCase();
    const loginKey=typed.includes('@')?typed:typed+'@members.wanderer.invalid';
    const password=String(b.password||'');
    const user=await this.db.prepare('SELECT * FROM users WHERE email=?').bind(loginKey).first();
    if(!user||password.length>128||!safeCompare(await passwordHash(password,user.salt),user.password_hash))err('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง',401);
    const session=await this.createSession(user);
    return respond({session,user:{id:user.id,$id:user.id,email:user.email,name:user.name,username:memberUsername(user.email),role:user.role}});
  }
 if(p==='/auth/me'){const x=await this.user(r);return respond({user:{id:x.id,$id:x.id,email:x.email,name:x.name,username:memberUsername(x.email),role:x.role}})}
 if(p==='/auth/logout'&&m==='POST'){const raw=(r.headers.get('Authorization')||r.headers.get('X-Customer-JWT')||'').replace(/^Bearer\s+/i,'');if(raw)await this.db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await hash(raw)).run();return respond({ok:true})}
 if(p==='/visits'&&m==='GET'){const n=await this.db.prepare('SELECT COUNT(*) AS count FROM visitors').first();return respond({count:n?.count||0})}
 if(p==='/visits'&&m==='POST'){const b=await this.body(r);if(!/^[a-f\d-]{36}$/i.test(String(b.visitId||'')))err('Invalid visit ID');await this.db.prepare('INSERT OR IGNORE INTO visitors (id) VALUES (?)').bind(b.visitId).run();return respond({count:(await this.db.prepare('SELECT count(*) AS count FROM visitors').first()).count})}
 if(p==='/visits/reset'&&m==='POST'){await this.admin(r);await this.db.prepare('DELETE FROM visitors').run();return respond({count:0})}
  if(p==='/admin/points/v2'&&m==='GET'){await this.admin(r);return respond({config:await this.v2Config()})}
  if(p==='/admin/points/v2'&&m==='PUT'){
    await this.admin(r);const b=await this.body(r),old=await this.v2Config(),c=b.config||{};
    const cardTypes=Array.isArray(c.cardTypes)?c.cardTypes.map(t=>({id:String(t.id||''),name:String(t.name||'').trim()})):old.cardTypes;
    if(cardTypes.length<2||cardTypes.length>20||cardTypes.some(t=>!/^[a-z][a-z0-9_]{1,39}$/.test(t.id)||!t.name||t.name.length>70)||new Set(cardTypes.map(t=>t.id)).size!==cardTypes.length||!cardTypes.some(t=>t.id==='premium')||!cardTypes.some(t=>t.id==='game'))err('ประเภทบัตรต้องมี 2 บัตรเดิม รหัสไม่ซ้ำ และสูงสุด 20 ประเภท');
    const typeIds=new Set(cardTypes.map(t=>t.id));const thresholds={};for(const t of cardTypes){const raw=c.thresholds?.[t.id]??old.thresholds?.[t.id]??10;const n=Number(raw);if(!Number.isInteger(n)||n<1||n>100)err('แต้มครบแลกรางวัลต้องอยู่ระหว่าง 1–100: '+t.name);thresholds[t.id]=n}
    const groups=Array.isArray(c.rewardGroups)?c.rewardGroups:[];
    if(groups.length>30)err('จำนวนชุดรางวัลเกินกำหนด');
    const rewardGroups=groups.map(x=>({id:String(x.id||''),type:String(x.type||''),name:String(x.name||'').trim(),options:Array.isArray(x.options)?x.options.map(v=>String(v).trim()).filter(Boolean):[],active:x.active!==false}));
    if(rewardGroups.some(x=>!/^[a-zA-Z0-9_-]{1,80}$/.test(x.id)||!(typeIds.has(x.type)||x.type==='both')||!x.name||x.name.length>100||x.options.length<1||x.options.length>30||x.options.some(y=>y.length>100))||new Set(rewardGroups.map(x=>x.id)).size!==rewardGroups.length)err('รูปแบบชุดรางวัลไม่ถูกต้อง');
    const days=Number(c.slipRetentionDays);if(!Number.isInteger(days)||days<1||days>365)err('วันเก็บสลิปไม่ถูกต้อง');
    const cards={};for(const {id:t} of cardTypes){const v=c.cards?.[t]||{};const mode=String(v.mode||'same');if(!['same','cycle','custom'].includes(mode))err('โหมดรูปไม่ถูกต้อง');const images=Array.isArray(v.images)?v.images.map(x=>String(x).trim()):[];if(images.length>15||images.some(x=>x&&!/^https:\/\//.test(x)||x.length>500))err('ใช้ URL รูป HTTPS เท่านั้น');cards[t]={mode,images,filledImage:'',emptyImage:''}}
    const categoryCardMap={...old.categoryCardMap};const catalog=await this.catalog();const allowed=new Set((catalog?.categories||[]).map(x=>String(x.name)));for(const [name,t] of Object.entries(c.categoryCardMap||{})){if(!allowed.has(name)||!(typeIds.has(String(t))||String(t)===''))err('กำหนดบัตรของหมวดไม่ถูกต้อง: '+name);categoryCardMap[name]=String(t)}
     const categoryEarnPoints={...old.categoryEarnPoints},categoryDescriptions={...old.categoryDescriptions};for(const name of allowed){const n=Number(c.categoryEarnPoints?.[name]??old.categoryEarnPoints?.[name]??1);if(!Number.isInteger(n)||n<1||n>15)err('จำนวนแต้มต้องเป็น 1–15: '+name);categoryEarnPoints[name]=n;const d=String(c.categoryDescriptions?.[name]??old.categoryDescriptions?.[name]??'').trim();if(d.length>500)err('รายละเอียดหมวดยาวเกิน 500 ตัวอักษร: '+name);categoryDescriptions[name]=d}const next={...old,enabled:c.enabled===true,cardTypes,thresholds,rewardGroups,cards,categoryCardMap,categoryEarnPoints,categoryDescriptions,slipAutoDelete:c.slipAutoDelete!==false,slipRetentionDays:days};
    await this.db.prepare("INSERT INTO shop_feature_config(key,value) VALUES('points_v2',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP").bind(JSON.stringify(next)).run();return respond({success:true,config:next});
  }
  if(p==='/points/v2/me'&&m==='GET'){const user=await this.user(r);return respond(await this.v2View('member:'+user.id))}
  if(p==='/points/v2/guest/create'&&m==='POST'){
    if(!(await this.v2Config()).enabled)err('ระบบบัตรแต้มยังไม่เปิด',403);
    const raw=token()+token(),id=crypto.randomUUID();await this.db.prepare('INSERT INTO points_v2_guests(id,secret_hash) VALUES(?,?)').bind(id,await hash(raw)).run();return respond({cardId:id,secret:raw,warning:'เก็บรหัสกู้คืนไว้ รหัสนี้แสดงครั้งเดียว'},201)
  }
  if(p==='/points/v2/guest'&&m==='POST'){const b=await this.body(r),id=String(b.cardId||'');const row=await this.db.prepare('SELECT secret_hash FROM points_v2_guests WHERE id=?').bind(id).first();if(!row||!safeCompare(row.secret_hash,await hash(String(b.secret||''))))err('รหัสบัตรไม่ถูกต้อง',403);return respond(await this.v2View('guest:'+id))}
  // Only a logged-in admin may register a separate LINE purchase after verifying payment and delivery.
  // Existing orders are never overwritten; reusing an order number returns 409.
  if(p==='/admin/points/v2/line-orders'&&m==='POST'){
    const admin=await this.admin(r),b=await this.body(r);
    const orderId=String(b.orderId||'').trim(),cardType=String(b.cardType||'');
    const points=Number(b.points);
    if(!/^LINE-[A-Za-z0-9_-]{3,30}$/.test(orderId))err('ใช้เลขออเดอร์ขึ้นต้น LINE- ตามด้วยอักษร/ตัวเลขอย่างน้อย 3 ตัว',400);
    const cfg=await this.v2Config();
    if(!cfg.enabled)err('กรุณาเปิดระบบสะสมแต้มก่อน',409);
    if(!(cfg.cardTypes||[]).some(t=>t.id===cardType))err('ประเภทบัตรไม่ถูกต้อง',400);
    if(!Number.isInteger(points)||points<1||points>Number(cfg.thresholds?.[cardType]||1))err('จำนวนแต้มเกินเกณฑ์บัตรที่เลือก',400);
    if(b.confirmPaid!==true||b.confirmDelivered!==true)err('ต้องยืนยันว่าตรวจรับเงินและส่งรหัสเรียบร้อยแล้ว',400);
    const existed=await this.db.prepare('SELECT id FROM orders WHERE id=?').bind(orderId).first();
    if(existed)err('เลขออเดอร์นี้มีอยู่ในระบบแล้ว ห้ามบันทึกซ้ำ',409);
    const now=new Date().toISOString();
    const o={id:orderId,source:'LINE',date:new Date().toLocaleString('th-TH',{timeZone:'Asia/Bangkok'}),createdAt:now,
      items:[],total:null,status:'READY_FOR_DELIVERY',lineCardType:cardType,linePointAmount:points,
      linePaidConfirmed:true,lineDeliveredConfirmed:true,lineApprovedBy:admin.id,lineApprovedAt:now,
      revision:crypto.randomUUID()};
    try{await this.db.prepare('INSERT INTO orders(id,user_id,payload,created_at) VALUES(?,?,?,?)')
      .bind(orderId,null,JSON.stringify(o),now).run()}catch(e){if(String(e).includes('UNIQUE'))err('ออเดอร์ซ้ำ',409);throw e}
    return respond({success:true,orderId,cardType,points},201);
  }
  if(p==='/admin/points/v2/links'&&m==='POST'){
    await this.admin(r);const b=await this.body(r),orderId=String(b.orderId||''),cardId='*';if(!/^[A-Za-z0-9_-]{1,36}$/.test(orderId))err('Order ID ไม่ถูกต้อง');
    const o=await this.db.prepare('SELECT payload FROM orders WHERE id=?').bind(orderId).first();if(!o)err('ไม่พบออเดอร์',404);const order=JSON.parse(o.payload);
    if(['CANCELLED'].includes(order.status))err('ออเดอร์ถูกยกเลิก ไม่สามารถออกลิงก์ได้',409);
    // Link may be issued before fulfillment. Only claim endpoint awards points after fulfillment.
    const requestedSource=String(b.source||'WEB');if(!['WEB','LINE'].includes(requestedSource))err('ช่องทางสั่งซื้อไม่ถูกต้อง',400);if(this.orderSalesChannel(order)!==requestedSource)err('ช่องทางสั่งซื้อไม่ตรงกับออเดอร์ กรุณาเลือกให้ถูกต้อง',409);
    const cfg=await this.v2Config(),eligible=this.orderPointTypes(order,await this.catalog(),cfg);
    const requested=String(b.cardType||'');if(!(cfg.cardTypes||[]).some(t=>t.id===requested))err('กรุณาเลือกบัตรสะสมแต้ม',400);if(!eligible.includes(requested))err('บัตรที่เลือกไม่ตรงกับหมวดสินค้าของออเดอร์',409);
    // The same 20-character code is issued for both member and guest orders.
    const allowedPoints=this.isManualLineOrder(order)?Number(order.linePointAmount||1):Number(cfg.thresholds?.[requested]||1);
    const requestedPoints=Number(b.points??this.orderPointAmount(order,await this.catalog(),cfg,requested));
    if(!Number.isInteger(requestedPoints)||requestedPoints<1||requestedPoints>Number(cfg.thresholds?.[requested]||1))err('จำนวนแต้มเกินเกณฑ์บัตรที่เลือก',400);
    // Admin-issued codes use the selected card threshold; automatic awards retain category rules.
    // For manually verified LINE purchases, the amount is fixed at registration to prevent silent changes.
    if(!allowedPoints||requestedPoints>allowedPoints||(this.isManualLineOrder(order)&&requestedPoints!==allowedPoints))
      err('จำนวนแต้มเกินสิทธิ์ของออเดอร์ หรือไม่ตรงกับออเดอร์ LINE ที่บันทึกไว้',409);
    // Prevent issuing another active claim for the same order. Guest card binding occurs at redemption.
     const existingStamp=await this.db.prepare('SELECT id FROM points_v2_stamps WHERE order_id=?').bind(orderId).first();if(existingStamp)err('ออเดอร์นี้รับแต้มไปแล้ว',409);
     const priorRows=await this.db.prepare('SELECT id,used_at,expires_at FROM points_v2_links WHERE order_id=? ORDER BY expires_at DESC LIMIT 3').bind(orderId).all();
     const previous=priorRows.results||[];
     if(previous.some(x=>x.used_at))err('ออเดอร์นี้เคยใช้รหัสแล้ว',409);
     if(previous.some(x=>x.expires_at>new Date().toISOString()))err('ยังมีรหัสรับแต้มที่ไม่หมดอายุ กรุณาใช้รหัสเดิม',409);
     if(previous.length>=2)err('ออเดอร์นี้ออกโค้ดครบ 2 รอบแล้ว ไม่สามารถออกใหม่อีก',409);
     const raw=pointsCode20();const expiry=new Date(Date.now()+24*60*60000).toISOString();
    const linkId=crypto.randomUUID();
    if(!['premium','game'].includes(requested))err('ฐานข้อมูลลิงก์เดิมยังรองรับเฉพาะบัตรแอพ/นิยายและเติมเกม ต้องขยายโครงสร้าง D1 ก่อนใช้บัตรประเภทใหม่',409);
    await this.db.batch([
      this.db.prepare('INSERT INTO points_v2_links(id,token_hash,order_id,guest_id,type,expires_at) VALUES(?,?,?,?,?,?)').bind(linkId,await hash(raw),orderId,cardId,requested,expiry),
      this.db.prepare('INSERT INTO points_v2_link_points(link_id,points) VALUES(?,?)').bind(linkId,requestedPoints)
    ]);
    return respond({claimCode:raw,expiresAt:expiry,issueRound:previous.length+1,awaitingFulfillment:!this.eligiblePaidOrder(order),kind:order.userId?'member':'guest'});
  }
  if(p==='/points/v2/claim'&&m==='POST'){
    const b=await this.body(r),code=String(b.claimCode||'').trim().toUpperCase();
    if(!/^[A-HJ-NP-Z2-9]{20}$/.test(code))err('รหัสรับแต้มต้องมี 20 ตัวอักษร',400);
    if(!(await this.v2Config()).enabled)err('ระบบสะสมแต้มยังไม่เปิด',403);
    const link=await this.db.prepare('SELECT l.id,l.order_id,l.type,m.points AS claim_points FROM points_v2_links l LEFT JOIN points_v2_link_points m ON m.link_id=l.id WHERE l.token_hash=? AND l.used_at IS NULL AND l.expires_at>?')
      .bind(await hash(code),new Date().toISOString()).first();
    if(!link)err('รหัสไม่ถูกต้อง หมดอายุ หรือถูกใช้แล้ว',409);
    const ordRow=await this.db.prepare('SELECT payload FROM orders WHERE id=?').bind(link.order_id).first();
    const order=ordRow?JSON.parse(ordRow.payload):null;
    if(!order||!this.eligiblePaidOrder(order))err('ยังไม่ยืนยันชำระเงิน/ส่งสินค้า จึงยังรับแต้มไม่ได้',409);
    let owner;
    if(order.userId){
      const member=await this.user(r); // Never allow someone else to redeem a member's purchase.
      if(String(member.id)!==String(order.userId))err('ออเดอร์นี้เป็นของสมาชิกอีกบัญชี',403);
      owner='member:'+member.id;
    }else{
      const id=String(b.cardId||'');
      const guest=await this.db.prepare('SELECT secret_hash FROM points_v2_guests WHERE id=?').bind(id).first();
      if(!guest||!safeCompare(guest.secret_hash,await hash(String(b.secret||''))))err('กรุณาสร้าง/เปิดบัตรสะสมบนเครื่องนี้ก่อน',403);
      owner='guest:'+id;
    }
    const config=await this.v2Config(),types=this.orderPointTypes(order,await this.catalog(),config),claimType=String(link.type).split('~')[0];
    if(!types.includes(claimType))err('ประเภทบัตรไม่ตรงกับออเดอร์',409);
    const maxPoints=this.isManualLineOrder(order)?Number(order.linePointAmount||1):Number(config.thresholds?.[claimType]||1);
    const amount=link.claim_points!=null?Number(link.claim_points):this.orderPointAmount(order,await this.catalog(),config,claimType);
    if(!Number.isInteger(amount)||amount<1||amount>Number(config.thresholds?.[claimType]||1)||amount>maxPoints||(this.isManualLineOrder(order)&&amount!==maxPoints))err('จำนวนแต้มของรหัสไม่ตรงกับสิทธิ์ออเดอร์',409);
    const prior=await this.db.prepare('SELECT id FROM points_v2_stamps WHERE order_id=?').bind(link.order_id).first();
    if(prior)err('ออเดอร์นี้ได้รับแต้มแล้ว ไม่สามารถรับซ้ำ',409);
    const result=await this.db.batch([
      this.db.prepare('UPDATE points_v2_links SET used_at=CURRENT_TIMESTAMP WHERE id=? AND used_at IS NULL AND expires_at>? AND NOT EXISTS(SELECT 1 FROM points_v2_stamps WHERE order_id=?)').bind(link.id,new Date().toISOString(),link.order_id),
      this.db.prepare('INSERT OR IGNORE INTO points_v2_stamps(id,owner_id,order_id,type,points,remaining_points) SELECT ?,?,?,?,?,? WHERE changes()=1').bind('approved:'+link.order_id,owner,link.order_id,claimType,amount,amount)
    ]);
    if(result[0].meta?.changes!==1||result[1].meta?.changes!==1)err('รหัสหรือออเดอร์นี้ถูกใช้ไปแล้ว',409);
    await this.v2Issue(owner,claimType,config);
    return respond({success:true,pointsAdded:amount,view:await this.v2View(owner)});
  }
  if(p==='/points/v2/redeem'&&m==='POST'){
    const b=await this.body(r);let owner;if(b.cardId){const guest=await this.db.prepare('SELECT secret_hash FROM points_v2_guests WHERE id=?').bind(String(b.cardId)).first();if(!guest||!safeCompare(guest.secret_hash,await hash(String(b.secret||''))))err('บัตรไม่ถูกต้อง',403);owner='guest:'+b.cardId}else{const user=await this.user(r);owner='member:'+user.id}
    const ticket=await this.db.prepare('SELECT id,type,status,expires_at FROM points_v2_tickets WHERE id=? AND owner_id=?').bind(String(b.ticketId),owner).first();if(!ticket||ticket.status!=='AVAILABLE'||ticket.expires_at<=new Date().toISOString())err('สิทธิ์ไม่พร้อมใช้งานหรือหมดอายุ',409);
    const cfg=await this.v2Config(),reward=cfg.rewardGroups.find(x=>x.id===b.groupId&&(x.type===ticket.type||x.type==='both')&&x.active);if(!reward||!reward.options.includes(b.choice))err('รางวัลไม่อยู่ในตัวเลือกที่อนุญาต',400);
    const update=await this.db.prepare("UPDATE points_v2_tickets SET status='PENDING',reward_name=? WHERE id=? AND owner_id=? AND status='AVAILABLE' AND expires_at>?").bind(String(b.choice),ticket.id,owner,new Date().toISOString()).run();if(!update.meta?.changes)err('สิทธิ์ถูกใช้แล้ว',409);return respond({success:true})
  }
  if(p==='/admin/points/v2/tickets'&&m==='GET'){await this.admin(r);const data=await this.db.prepare("SELECT id,owner_id,type,reward_name,status,expires_at FROM points_v2_tickets WHERE status='PENDING' ORDER BY earned_at DESC LIMIT 100").all();return respond({tickets:data.results||[]})}
  if(p==='/admin/points/v2/tickets'&&m==='PATCH'){await this.admin(r);const b=await this.body(r);const result=await this.db.prepare("UPDATE points_v2_tickets SET status='FULFILLED' WHERE id=? AND status='PENDING'").bind(String(b.id)).run();return respond({success:!!result.meta?.changes})}
  if(p==='/admin/points/config'&&m==='GET'){await this.admin(r);return respond({config:await this.pointsConfig()})}
  if(p==='/admin/points/config'&&m==='PUT'){
    await this.admin(r);const b=await this.body(r),c=b.config||{};
    const days=Number(c.slipRetentionDays),slip=Number(c.slipPoints);
    if(!Number.isInteger(days)||days<1||days>365)err('จำนวนวันต้องอยู่ระหว่าง 1 ถึง 365');
    if(!Number.isInteger(slip)||slip<0||slip>10000)err('แต้มสลิปไม่ถูกต้อง');
    const catalog=await this.catalog(),validNames=new Set((catalog?.categories||[]).map(x=>x.name));
    const categoryPoints={};for(const [name,v] of Object.entries(c.categoryPoints||{})){const n=Number(v);if(!validNames.has(name)||!Number.isInteger(n)||n<0||n>10000)err('แต้มหมวดหมู่ไม่ถูกต้อง: '+name);categoryPoints[name]=n}
    if(!Array.isArray(c.rewards)||c.rewards.length>100)err('จำนวนรางวัลไม่ถูกต้อง');
    const rewards=c.rewards.map(x=>({id:String(x.id||''),name:String(x.name||'').trim(),cost:Number(x.cost),active:x.active!==false}));
    if(rewards.some(x=>!x.id||!/^[a-zA-Z0-9_-]{1,80}$/.test(x.id)||!x.name||x.name.length>100||!Number.isInteger(x.cost)||x.cost<1||x.cost>1000000))err('ข้อมูลของรางวัลไม่ถูกต้อง');
    if(new Set(rewards.map(x=>x.id)).size!==rewards.length)err('รหัสรางวัลซ้ำ');
    const next={enabled:c.enabled!==false,categoryPoints,slipPoints:slip,rewards,slipAutoDelete:c.slipAutoDelete!==false,slipRetentionDays:days};
    await this.db.prepare("INSERT INTO shop_feature_config(key,value) VALUES('points_v1',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP").bind(JSON.stringify(next)).run();return respond({success:true,config:next});
  }
  if(p==='/points/me'&&m==='GET'){
    const user=await this.user(r),config=await this.pointsConfig();
    const rows=await this.db.prepare('SELECT event_key,order_id,delta,kind,description,created_at FROM point_events WHERE user_id=? ORDER BY created_at DESC LIMIT 100').bind(user.id).all();
    const red=await this.db.prepare('SELECT id,reward_name,cost,status,created_at FROM point_redemptions WHERE user_id=? ORDER BY created_at DESC LIMIT 50').bind(user.id).all();
    return respond({balance:await this.pointsBalance(user.id),events:rows.results||[],redemptions:red.results||[],rewards:config.rewards.filter(x=>x.active),enabled:config.enabled});
  }
  if(p==='/points/redeem'&&m==='POST')err('ใช้ระบบบัตรสะสมแต้มใหม่แทน',410);
  if(p==='/admin/points/redemptions'&&m==='GET'){
    await this.admin(r);const rows=await this.db.prepare("SELECT r.id,r.user_id,r.reward_name,r.cost,r.status,r.created_at,u.name AS username FROM point_redemptions r LEFT JOIN users u ON u.id=r.user_id ORDER BY r.created_at DESC LIMIT 200").all();return respond({redemptions:rows.results||[]});
  }
  if(/^\/admin\/points\/redemptions\/[a-f0-9-]+$/.test(p)&&m==='PATCH'){
    await this.admin(r);const id=p.split('/').pop(),b=await this.body(r);
    if(!['PENDING','FULFILLED'].includes(b.status))err('สถานะไม่ถูกต้อง');
    await this.db.prepare('UPDATE point_redemptions SET status=? WHERE id=? AND status!=?').bind(b.status,id,'CANCELLED').run();return respond({success:true});
  }
  // Delivery templates are admin-only and do not trigger catalog -> Sheets sync.
  if(p==='/admin/delivery-templates'&&m==='GET'){
    await this.admin(r);
    const c=await this.catalog();if(!c)err('ไม่พบข้อมูลร้าน',404);
    return respond({revision:c.revision,deliveryTemplates:c.formTemplates?.deliveryTemplates||{},lineOrderTemplate:c.formTemplates?.lineOrderTemplate||''});
  }
  if(p==='/admin/delivery-templates'&&m==='PUT'){
    await this.admin(r);const b=await this.body(r),c=await this.catalog();
    if(!c)err('ไม่พบข้อมูลร้าน',404);
    if(b.expectedRevision!==c.revision)err('ข้อมูลร้านเปลี่ยนไปแล้ว กรุณาโหลดข้อมูลใหม่ก่อนบันทึก',409);
    const key=String(b.key||'');
    const validApp=new Map((c.apps||[]).map(a=>[String(a.id),a]));
    const matched=(c.categories||[]).some(cat=>{
      const prefix=String(cat.id)+'_';
      if(!key.startsWith(prefix))return false;
      const app=validApp.get(key.slice(prefix.length));
      return app&&String(app.categoryId)===String(cat.id);
    });
    if(!matched)err('หมวดหมู่และแอปไม่ตรงกับข้อมูล D1',400);
    const content=b.content;
    if(typeof content!=='string'||content.length>20000)err('ข้อความแม่แบบต้องมีความยาวไม่เกิน 20,000 ตัวอักษร',400);
    const line=b.lineOrderTemplate;
    if(typeof line!=='string'||line.length>20000)err('ข้อความฟอร์มสั่งซื้อ LINE ไม่ถูกต้อง',400);
    const templates={...(c.formTemplates||{}),deliveryTemplates:{...(c.formTemplates?.deliveryTemplates||{})}};
    // Preserve all other app templates and empty content when intentionally cleared.
    templates.deliveryTemplates[key]=content;
    templates.lineOrderTemplate=line;
    const next={...c,formTemplates:templates,revision:crypto.randomUUID(),updatedAt:new Date().toISOString()};
    if(JSON.stringify(next).length>1800000)err('ข้อมูลร้านใหญ่เกินไป',413);
    const saved=await this.db.prepare('UPDATE catalog SET payload=? WHERE id=1 AND payload=?').bind(JSON.stringify(next),JSON.stringify(c)).run();
    if(!saved.meta?.changes)err('มีคนแก้ข้อมูลร้านพร้อมกัน กรุณาลองใหม่',409);
    return respond({success:true,revision:next.revision,updatedAt:next.updatedAt,key});
  }
  // V4.27: new package created inside Admin should continue the latest
  // sheet ID family for its category, rather than falling back to pkg-timestamp.
  if(p==='/admin/catalog/next-package-id'&&m==='GET'){
    await this.admin(r);
    const c=await this.catalog();if(!c)err('ไม่มีแค็ตตาล็อก',404);
    const appId=String(u.searchParams.get('appId')||'');
    const app=(c.apps||[]).find(a=>String(a.id)===appId);
    const category=(c.categories||[]).find(cat=>String(cat.id)===String(app?.categoryId));
    if(!app||!category)err('ไม่พบแอปหรือหมวดที่เลือก',404);
    const rows=await this.readSheetProductRows();
    const ids=rows.map(x=>String(x.id||'').trim()).filter(Boolean);
    ids.push(...(c.packages||[]).map(x=>String(x.id||'').trim()).filter(Boolean));
    const categoryIds=rows.filter(x=>String(x.category||'').trim()===String(category.name||'').trim())
      .map(x=>String(x.id||'').trim()).filter(Boolean);
    const recognized=categoryIds.slice().reverse().find(id=>/^(?:C\d+|ID_\d+_\d+)$/i.test(id));
    let proposed=null,source='sheet';
    if(recognized){
      const parsed=recognized.match(/^(C)(\d+)$/i)||recognized.match(/^(ID_\d+_)(\d+)$/i);
      const prefix=parsed[1],width=parsed[2].length;
      let max=0;
      for(const id of ids){
        if(!id.startsWith(prefix))continue;
        const suffix=id.slice(prefix.length);
        if(/^\d+$/.test(suffix))max=Math.max(max,Number(suffix));
      }
      const used=new Set(ids);
      do {max++;proposed=prefix+String(max).padStart(width,'0')}while(used.has(proposed));
    }else{
      // Existing shops with no C###/ID_... family keep legacy ID format.
      // Collision check still applies, including sheet IDs.
      source='legacy-fallback';
      const used=new Set(ids);
      do{proposed='pkg-'+Date.now()+'-'+crypto.randomUUID().slice(0,8)}while(used.has(proposed));
    }
    return respond({success:true,id:proposed,source,category:String(category.name)});
  }
  if(p==='/catalog/import-preview'&&m==='POST'){
    await this.admin(r);const c=await this.catalog();if(!c)err('ไม่พบข้อมูลสินค้า',404);
    const rows=await this.readSheetProductRows();const check=this.compareSheets(c,rows);
    const digest=await hash(JSON.stringify(check.changes));
    return respond({revision:c.revision,previewDigest:digest,checked:check.checked,changes:check.changes.map(({id,kind,previousId,appName,category,fields})=>({id,kind,previousId,appName,category,fields})),ignored:check.ignored.slice(0,30),ignoredCount:check.ignored.length,warnings:check.warnings.slice(0,50),warningCount:check.warnings.length,sheetSamples:check.sheetSamples,source:"Apps Script /exec read only",readAt:new Date().toISOString()});
  }
  if(p==='/catalog/import-confirm'&&m==='POST'){
    await this.admin(r);const b=await this.body(r),c=await this.catalog();
    if(!c||b.expectedRevision!==c.revision)err('D1 มีการเปลี่ยนแปลงหลัง Preview กรุณาตรวจสอบใหม่',409);
    const rows=await this.readSheetProductRows();const check=this.compareSheets(c,rows);
    // Invalid or unrecognized rows are excluded by compareSheets. Apply only explicitly approved valid IDs.
    // Keep the full comparison digest so intervening sheet changes still invalidate the approval.
    if(b.previewDigest!==await hash(JSON.stringify(check.changes)))err('Google Sheets มีการเปลี่ยนหลัง Preview กรุณาตรวจสอบใหม่',409);
    if(!check.changes.length)return respond({success:true,updated:0,revision:c.revision});
    const approved=Array.isArray(b.approvedIds)?b.approvedIds.map(String):[];
    if(!approved.length||approved.length>100||new Set(approved).size!==approved.length)err('กรุณาเลือกแพ็กเกจที่จะนำเข้า 1–100 รายการ ไม่ซ้ำกัน');
    const available=new Map(check.changes.map(x=>[String(x.id),x]));
    if(approved.some(id=>!available.has(id)))err('มี ID ไม่ตรงกับรายการ Preview กรุณาตรวจใหม่',409);
    const byId=new Map(approved.map(id=>[id,available.get(id)]));
    const renames=new Map();
    for(const item of byId.values())if(item.kind==='id_changed')renames.set(item.previousId,item.id);
    const finalIds=new Set(),packages=[];
    for(const pkg of c.packages){
      const replacement=renames.has(String(pkg.id))?byId.get(renames.get(String(pkg.id))):byId.get(String(pkg.id));
      const updated=replacement?{...pkg,...replacement.values,id:replacement.id}:pkg;
      if(finalIds.has(String(updated.id)))err('ID ซ้ำระหว่างอัปเดต: '+updated.id,409);
      finalIds.add(String(updated.id));packages.push(updated);
    }
    for(const item of byId.values())if(item.kind==='new'){
      if(finalIds.has(item.id))err('ID ใหม่ซ้ำ: '+item.id,409);
      finalIds.add(item.id);
      packages.push({id:item.id,appId:item.appId,...item.values});
    }
    if(packages.length>5000)err('จำนวนแพ็กเกจเกินขอบเขตที่รองรับ',413);
    // Promotions point to current package IDs; old orders keep their historical IDs.
    const promotions=JSON.parse(JSON.stringify(c.promotions||{}));
    if(Array.isArray(promotions.combos))for(const combo of promotions.combos){
      if(Array.isArray(combo.packageIds))combo.packageIds=combo.packageIds.map(id=>renames.get(String(id))||id);
    }
    const next={...c,packages,promotions,revision:crypto.randomUUID(),updatedAt:new Date().toISOString()};
    if(JSON.stringify(next).length>1800000)err('ข้อมูลสินค้ามากเกินไป',413);
    const saved=await this.db.prepare('UPDATE catalog SET payload=? WHERE id=1 AND payload=?').bind(JSON.stringify(next),JSON.stringify(c)).run();
    if(!saved.meta?.changes)err('ข้อมูล D1 เปลี่ยนระหว่างนำเข้า กรุณาลองใหม่',409);
    // Preserve historical cost IDs for past orders, clone costs for the new ID.
    for(const [oldId,newId] of renames){
      await this.db.prepare('INSERT OR IGNORE INTO shop_package_costs(package_id,cost) SELECT ?,cost FROM shop_package_costs WHERE package_id=?').bind(newId,oldId).run();
    }
    // DO NOT call sheetSync here: Google Sheets is the source of this import.
    return respond({success:true,updated:approved.length,renamed:renames.size,added:[...byId.values()].filter(x=>x.kind==='new').length,revision:next.revision});
  }
 if(p==='/catalog'&&m==='GET'){const c=await this.catalog();const result=respond({payload:c?this.ws429PublicCatalog(c):null,updated_at:c?.updatedAt||null});result.headers.set('Cache-Control','public,max-age=30,stale-while-revalidate=120');return result}
 if(p==='/admin/catalog/restore-test'&&m==='POST'){
   await this.admin(r);
   if(this.env.DISABLE_EXTERNAL_INTEGRATIONS!=='true')err('กู้คืน JSON แบบทดสอบใช้ได้เฉพาะ TEST',403);
   const body=await this.body(r,1900000);
   let imported;try{imported=ws462CatalogFromBackup(body.catalog);}catch(e){err(e.message,400);}
   const row=await this.db.prepare('SELECT payload FROM catalog WHERE id=1').first();
   const current=row?JSON.parse(row.payload):{};
   if((body.expectedRevision??null)!==(current.revision??null))err('ข้อมูลร้านเปลี่ยนแล้ว กรุณาโหลดใหม่ก่อนกู้คืน',409);
   const next={...current,...imported,revision:crypto.randomUUID(),updatedAt:new Date().toISOString()};
   // Old combo references must not survive a catalog replacement if the backup omits promotions.
   if(!imported.promotions)next.promotions={androidPrices:current.promotions?.androidPrices||{3:90,6:170,9:250},combos:[]};
   const raw=JSON.stringify(next);
   if(encode(raw).length>1800000)err('ข้อมูลร้านรวมใหญ่เกินไป กรุณาลดรายการหรือใช้ URL รูปสาธารณะ',413);
   const saved=row?await this.db.prepare('UPDATE catalog SET payload=? WHERE id=1 AND payload=?').bind(raw,row.payload).run():await this.db.prepare('INSERT OR IGNORE INTO catalog(id,payload) VALUES(1,?)').bind(raw).run();
   if(saved.meta?.changes!==1)err('ข้อมูลร้านเปลี่ยนระหว่างกู้คืน กรุณาโหลดใหม่',409);
   return respond({ok:true,revision:next.revision,counts:{categories:imported.categories.length,apps:imported.apps.length,packages:imported.packages.length,combos:next.promotions?.combos?.length||0,websiteServices:next.websiteServices?.length||0}});
 }
 if(p==='/catalog'&&m==='PUT'){
   await this.admin(r);const b=await this.body(r);
   if(!b.payload||!Array.isArray(b.payload.apps)||!Array.isArray(b.payload.packages)||!Array.isArray(b.payload.categories))err('ข้อมูลแค็ตตาล็อกไม่ครบ',400);
   const row=await this.db.prepare('SELECT payload FROM catalog WHERE id=1').first();
   const current=row?JSON.parse(row.payload):null;
   if((b.expectedRevision??null)!==(current?.revision??null))err('ข้อมูลร้านถูกเปลี่ยนแล้ว กรุณาโหลดใหม่',409);
   const c={...this.publicCatalog(b.payload),revision:crypto.randomUUID(),updatedAt:new Date().toISOString()};
   if(c.settings?.extraContacts!==undefined){const arr=c.settings.extraContacts;if(!Array.isArray(arr)||arr.length>(c.settings.contactListVersion===1?23:20))err('ช่องทางติดต่อไม่ถูกต้อง',400);c.settings.extraContacts=arr.map(x=>{const platform=String(x?.platform||'').trim(),name=String(x?.name||'').trim(),url=String(x?.url||'').trim();if(!['Instagram','TikTok','Telegram','Discord','WhatsApp','YouTube','LINE','Facebook','X','อีเมล','อื่นๆ'].includes(platform)||name.length>120||url.length>1000||(!name&&!url))err('ช่องทางติดต่อไม่ถูกต้อง',400);if(url){let u;try{u=new URL(url)}catch{err('URL ช่องทางติดต่อไม่ถูกต้อง',400)}if(!['http:','https:'].includes(u.protocol))err('URL ช่องทางติดต่อไม่ถูกต้อง',400)}return {platform,name,url,enabled:x.enabled===true}})}
   if(c.websiteServices!==undefined&&JSON.stringify(c.websiteServices)!==JSON.stringify(current?.websiteServices)){
     if(!Array.isArray(c.websiteServices)||c.websiteServices.length>300)err('ข้อมูลบริการเว็บไม่ถูกต้อง');
     const seen=new Set();
     for(const service of c.websiteServices){
       if(!service||typeof service.id!=='string'||!service.id||service.id.length>120||seen.has(service.id))err('รหัสบริการเว็บไม่ถูกต้อง');seen.add(service.id);
       const before=(current?.websiteServices||[]).find(x=>x.id===service.id);if(JSON.stringify(before)===JSON.stringify(service))continue;
       if(typeof service.name!=='string'||!service.name.trim()||service.name.length>200)err('ชื่อบริการเว็บไม่ถูกต้อง');
       const validPrice=x=>x!==null&&x!==undefined&&String(x).trim()!==''&&Number.isFinite(Number(x))&&Number(x)>=0&&Number(x)<=10000000;
       const options=service.options??[];if(!Array.isArray(options)||options.length>15)err('ตัวเลือกบริการเว็บไม่ถูกต้อง');const ids=new Set(),names=new Set();
       if(!options.length&&!validPrice(service.price))err('ราคาบริการเว็บไม่ถูกต้อง');
       for(const o of options){if(!o||typeof o.id!=='string'||!o.id||o.id.length>120||ids.has(o.id)||typeof o.name!=='string'||!o.name.trim()||o.name.length>200||names.has(o.name)||!validPrice(o.price))err('ตัวเลือกบริการเว็บไม่ถูกต้อง');ids.add(o.id);names.add(o.name);}
       const images=service.detailImages??[];if(!Array.isArray(images)||images.length>4||images.some(url=>typeof url!=='string'||url.length>2000||!/^https?:\/\//i.test(url)))err('URL รูปรายละเอียดบริการไม่ถูกต้อง');
     }
   }
   c.formTemplates={...(c.formTemplates||{}),deliveryTemplates:{...(current?.formTemplates?.deliveryTemplates||{})}};
   const raw=JSON.stringify(c);
   if(encode(raw).length>1800000)err('ข้อมูลร้านใหญ่เกินไป กรุณาใช้ลิงก์รูปแทนภาพ Base64',413);
   let saved;
   try{saved=row?await this.db.prepare('UPDATE catalog SET payload=? WHERE id=1 AND payload=?').bind(raw,row.payload).run():await this.db.prepare('INSERT OR IGNORE INTO catalog(id,payload) VALUES(1,?)').bind(raw).run();}catch(e){console.error('Catalog D1 write failed:',e);err('เขียนแค็ตตาล็อกลง D1 ไม่สำเร็จ ตรวจ Worker logs',500);}
   if(saved.meta?.changes!==1)err('ข้อมูลร้านถูกเปลี่ยนแล้ว กรุณาโหลดใหม่',409);
   let sheet={status:'not_configured'};
   try{sheet=await this.sheetSync(c);}catch(e){
     console.error('Catalog Sheets sync failed:',String(e.message||e));
     sheet={status:'failed',error:'Google Sheets sync failed',queued:false};
     try{await this.db.prepare('INSERT INTO sheet_jobs(id,payload,error) VALUES(?,?,?)').bind(c.revision,raw,'Google Sheets sync failed').run();sheet.queued=true;}catch(queueError){console.error('Catalog already saved; Sheets retry queue failed:',queueError);}
   }
   return respond({payload:c,updated_at:c.updatedAt,sheet});
 }

 if(p==='/sync/sheets/retry'&&m==='POST'){await this.admin(r);const rows=await this.db.prepare('SELECT * FROM sheet_jobs ORDER BY rowid LIMIT 5').all(),results=[];for(const row of rows.results){try{const result=await this.sheetSync(JSON.parse(row.payload));if(result.status!=='saved'){results.push({id:row.id,ok:false,error:'Google Sheets not configured'});continue;}await this.db.prepare('DELETE FROM sheet_jobs WHERE id=?').bind(row.id).run();results.push({id:row.id,ok:true})}catch{results.push({id:row.id,ok:false,error:'Google Sheets sync failed'})}}return respond({results})}
 if(p==='/sync/sheets/orders/retry'&&m==='POST'){
   await this.admin(r);
   const config=testSheetsConfig(this.env);
   if(!config)err('ยังไม่ได้ตั้งค่า Google Sheets TEST สำหรับสำรองออเดอร์',503);
   const {results:jobs}=await this.db.prepare('SELECT order_id FROM order_sheet_outbox ORDER BY attempts,queued_at,order_id LIMIT 5').all();
   const results=[];
   for(const job of jobs)results.push(await this.sendOrderBackup(job.order_id,config));
   return respond({results});
 }
 if(p==='/orders'&&m==='POST'){const b=await this.body(r),o=b.order;if(!o||!Array.isArray(o.items)||!o.items.length||o.items.length>100)err('รายการสินค้าไม่ถูกต้อง');if(!/^[a-f0-9]{64}$/.test(b.token||''))err('Missing order access token');if(!/^[A-Za-z0-9_-]{1,36}$/.test(o.id||''))err('Order ID invalid');const findExisting=()=>this.db.prepare('SELECT payload FROM orders WHERE id=?').bind(o.id).first();const replayOrder=row=>{
   if(!row)err('Order creation conflicted',409);
   const saved=JSON.parse(row.payload);
   if(!safeCompare(saved.token,b.token))err('Order ID exists',409);
   return respond({order:this.customerOrder(saved),created:false});
 };const existing=await findExisting();if(existing)return replayOrder(existing);const c=await this.catalog();if(!c)err('ยังไม่มีข้อมูลสินค้าในระบบกลาง',503);const priced=this.calculateCart(c,o.items);if(!Number.isFinite(Number(o.total))||Math.round(Number(o.total)*100)!==Math.round(priced.total*100))err('ราคาสินค้าเปลี่ยน กรุณารีเฟรชตะกร้า',409);const customer=r.headers.has('X-Customer-JWT')?await this.user(r):null;if(customer&&customer.role!=='customer')err('Customer account required',403);const extras=o.slipExtraImages===undefined?[]:o.slipExtraImages;if(!Array.isArray(extras)||extras.length>2||(!o.slipImg&&extras.length))err('แนบสลิปได้ไม่เกิน 3 รูป และต้องมีรูปแรก');if(o.slipImg!=null&&o.slipImg!=='')validateSlipImage(o.slipImg);for(const img of extras)validateSlipImage(img);const order={id:o.id,date:new Date().toLocaleString('th-TH',{timeZone:'Asia/Bangkok'}),createdAt:new Date().toISOString(),items:priced.items,total:priced.total,paymentMethod:String(o.paymentMethod||''),source:(String(o.paymentMethod||'').toLowerCase().includes('line')?'LINE_OA':'WEBSITE'),customerRequirements:o.customerRequirements||{},slipImg:o.slipImg||'',slipExtraImages:extras,slipSubmittedAt:o.slipImg?new Date().toISOString():null,status:o.slipImg?'VERIFYING_SLIP':'AWAITING_PAYMENT',deliveryData:'',deliveryImages:[],revision:crypto.randomUUID(),token:b.token,...(customer?{userId:customer.id}:{})};const inserted=await this.db.prepare('INSERT INTO orders(id,user_id,payload,created_at) VALUES(?,?,?,?) ON CONFLICT(id) DO NOTHING').bind(order.id,customer?.id||null,serializeOrder(order),order.createdAt).run();if(inserted.meta?.changes!==1)return replayOrder(await findExisting());
   const config=testSheetsConfig(this.env);
   if(config&&this.ctx?.waitUntil){
     this.ctx.waitUntil(this.sendOrderBackup(order.id,config).catch(()=>console.error('Order Sheets backup dispatch failed')));
   }
   return respond({order:this.customerOrder(order),created:true},201);
 }
 // Only delivery milestones and unread chat messages are exposed in the notification feed.
 if((p==='/notifications' || p==='/admin/notifications' || p==='/notifications/guest')&&m===(p.endsWith('/guest')?'POST':'GET')){
   const admin=p==='/admin/notifications', guest=p.endsWith('/guest');
   const user=guest?null:admin?await this.admin(r):await this.user(r);
   if(!guest&&!admin&&user.role!=='customer')err('ใช้บัญชีลูกค้า',403);
   const delivery="(json_extract(payload,'$.status') IN ('READY_FOR_DELIVERY','COMPLETED') AND (COALESCE(json_extract(payload,'$.lineDeliveredConfirmed'),0)<>1 OR json_extract(payload,'$.status')='COMPLETED' OR json_extract(payload,'$.deliveryNoticeAt') IS NOT NULL))";
   const fields="SELECT id,json_extract(payload,'$.status') AS status,COALESCE(json_extract(payload,'$.updatedAt'),created_at) AS at FROM orders";
   let orders=[], guestHash=null;
   if(guest){
     const body=await this.body(r,8000),entries=body?.orders;
     if(!Array.isArray(entries)||entries.length>20||entries.some(e=>!e||!/^[A-Za-z0-9_-]{1,36}$/.test(e.id||'')||!/^[a-f0-9]{64}$/.test(e.token||'')))err('ข้อมูลไม่ถูกต้อง');
     const key=r.headers.get('X-Chat-Guest')||'';
     if(key&&!/^[a-f0-9]{64}$/.test(key))err('ข้อมูลไม่ถูกต้อง');
     if(key)guestHash=await hash(key);
     for(const entry of new Map(entries.map(e=>[e.id,e])).values()){
       const row=await this.db.prepare("SELECT id,user_id,json_extract(payload,'$.token') AS token,json_extract(payload,'$.status') AS status,COALESCE(json_extract(payload,'$.updatedAt'),created_at) AS at FROM orders WHERE id=? AND "+delivery).bind(entry.id).first();
       if(row&&!row.user_id&&safeCompare(row.token,entry.token))orders.push({id:row.id,status:row.status,at:row.at});
     }
     orders.sort((a,b)=>String(b.at).localeCompare(String(a.at)));
   }else{
     const sql=fields+' WHERE '+delivery+(admin?'':' AND user_id=?')+' ORDER BY at DESC,id DESC LIMIT 20';
     orders=(await (admin?this.db.prepare(sql):this.db.prepare(sql).bind(user.id)).all()).results||[];
   }
   const peer=admin?'customer':'admin', read=admin?'admin_read':'customer_read';
   const chatSQL=`SELECT r.id AS roomId,COUNT(m.id) AS unread,MAX(m.id) AS lastId,MAX(m.created_at) AS at FROM chat_rooms r JOIN chat_messages m ON m.room_id=r.id WHERE m.sender=? AND m.id>r.${read}`;
   const filter=admin?'':guest?' AND r.guest_hash=?':' AND r.member_id=?';
   const query=chatSQL+filter+' GROUP BY r.id ORDER BY lastId DESC LIMIT 20';
   const chats=guest&&!guestHash?[]:(await (admin?this.db.prepare(query).bind(peer):this.db.prepare(query).bind(peer,guest?guestHash:user.id)).all()).results||[];
   return respond({orders,chats});
 }
 if(p==='/customer/orders'&&m==='GET'){const user=await this.user(r);const rows=await this.db.prepare('SELECT payload FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT 100').bind(user.id).all();return respond({orders:rows.results.map(x=>this.customerOrder(JSON.parse(x.payload)))})}
 if(p==='/orders'&&m==='GET'){await this.admin(r);const cursor=Math.max(0,Number(u.searchParams.get('cursor'))||0);const rows=await this.db.prepare('SELECT payload FROM orders ORDER BY created_at DESC LIMIT 25 OFFSET ?').bind(cursor).all();return respond({orders:rows.results.map(x=>{const o=JSON.parse(x.payload);delete o.token;o.hasSlip=Boolean(o.slipImg);delete o.slipImg;delete o.slipExtraImages;delete o.deliveryImages;return o}),cursor:rows.results.length===25?String(cursor+25):null})}
 if(m==='DELETE' && /^\/orders\/[A-Za-z0-9_-]+\/slip$/.test(p)){
   await this.admin(r);
   const id=p.split('/')[2];
   const row=await this.db.prepare('SELECT payload FROM orders WHERE id=?').bind(id).first();
   if(!row)err('ไม่พบออเดอร์',404);
   const o=JSON.parse(row.payload);
   if(!o.slipImg)return respond({ok:true,alreadyDeleted:true});
   o.slipImg='';o.slipExtraImages=[];o.slipExpiredAt=new Date().toISOString();o.revision=crypto.randomUUID();
   const saved=await this.db.prepare('UPDATE orders SET payload=? WHERE id=? AND payload=?').bind(JSON.stringify(o),id,row.payload).run();
   if(!saved.meta?.changes)err('ออเดอร์ถูกแก้ไขพร้อมกัน กรุณาลองใหม่',409);
   return respond({ok:true});
 }
 const match=p.match(/^\/orders\/([A-Za-z0-9_-]+)$/);if(match){const row=await this.db.prepare('SELECT payload,user_id FROM orders WHERE id=?').bind(match[1]).first();if(!row)err('ไม่พบออเดอร์',404);const o=JSON.parse(row.payload);if(m==='GET'){if(r.headers.get('Authorization')){await this.admin(r);const x=clean(o);delete x.token;return respond({order:x})}if(!await this.ownsOrder(r,row.user_id,o.token))err('ไม่มีสิทธิ์ดูออเดอร์',404);return respond({order:this.customerOrder(o)})}if(m==='PATCH'){await this.admin(r);const b=await this.body(r);if(b.revision!==o.revision)err('ออเดอร์ถูกเปลี่ยนแล้ว',409);if(!['AWAITING_PAYMENT','VERIFYING_SLIP','PENDING','PROCESSING','READY_FOR_DELIVERY','COMPLETED','CANCELLED'].includes(b.status))err('สถานะไม่ถูกต้อง');const images=Array.isArray(b.deliveryImages)?b.deliveryImages:[];
 if(images.length>8)err('แนบรูปส่งงานได้ไม่เกิน 8 รูป',400);
 for(const img of images){const src=String(typeof img==='string'?img:img?.src||'');if(!src||src.length>500000||!(src.startsWith(new URL(r.url).origin+'/media/delivery/')||/^data:image\/(png|jpeg|webp);base64,/.test(src)||/^https:\/\//.test(src)))err('ลิงก์รูปส่งงานไม่ถูกต้อง',400)}
 const update={status:b.status,deliveryData:String(b.deliveryData||''),pointsClaimLink:String(b.pointsClaimLink||'').trim().slice(0,1000),deliveryImages:images,adminNote:String(b.adminNote||'')};
 const statusChanged=update.status!==o.status;
 if(!statusChanged&&update.deliveryData===(o.deliveryData||'')&&update.pointsClaimLink===(o.pointsClaimLink||'')&&update.adminNote===(o.adminNote||'')&&JSON.stringify(images)===JSON.stringify(o.deliveryImages||[])){
   const unchanged=clean(o);delete unchanged.token;return respond({order:unchanged,statusChanged:false});
 }
 const next={...o,...update,deliveryNoticeAt:statusChanged?(['READY_FOR_DELIVERY','COMPLETED'].includes(b.status)?new Date().toISOString():null):o.deliveryNoticeAt,slipApprovedAt:(['READY_FOR_DELIVERY','COMPLETED'].includes(b.status)&&this.eligiblePaidOrder({...o,status:b.status}))?(o.slipApprovedAt||new Date().toISOString()):o.slipApprovedAt,revision:crypto.randomUUID(),updatedAt:new Date().toISOString()};const saved=await this.db.prepare('UPDATE orders SET payload=? WHERE id=? AND payload=?').bind(serializeOrder(next),o.id,row.payload).run();if(!saved.meta?.changes)err('ออเดอร์ถูกแก้ไขพร้อมกัน กรุณาลองใหม่',409);/* Points are claimed with a 20-character code for both members and guests; no automatic award. */delete next.token;return respond({order:next,statusChanged})}}
 err('Not found',404)
 }
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      // 16:59 UTC is 23:59 Thailand: save daily profit snapshot to Sheets, never modify the catalog.
      if(event.cron==='59 16 * * *'){
        const today=wsThaiDay(new Date(event.scheduledTime||Date.now()));
        console.log('Daily profit saved',await wsPublishProfitDay(env,today));
        return;
      }
      const featureConfig = await new Shop(env).pointsConfig();
      await env.DB.prepare("UPDATE points_v2_tickets SET status='EXPIRED' WHERE status='AVAILABLE' AND expires_at<=?").bind(new Date().toISOString()).run();
      // Delete only expired rows in small daily batches; preserve orders/reviews metadata.
      try{
        const cleanup=await env.DB.prepare('DELETE FROM shop_media WHERE media_key IN (SELECT media_key FROM shop_media WHERE expires_at<=? ORDER BY expires_at LIMIT 300)').bind(new Date().toISOString()).run();
        console.log('D1 media expired cleanup',cleanup.meta?.changes||0);
      }catch(mediaError){console.error('D1 media cleanup failed',mediaError)}
      if (!featureConfig.slipAutoDelete) return;
      const olderThan = new Date(Date.now() - featureConfig.slipRetentionDays * 86400000).toISOString();
      let removed=0;
      // Five small batches, bounded work per daily run. Never delete the order itself.
      for(let batch=0; batch<5; batch++) {
        const rows=await env.DB.prepare(`SELECT id,payload FROM orders WHERE created_at < ? AND payload LIKE '%"slipImg":"data:image/%' LIMIT 100`).bind(olderThan).all();
        if (!(rows.results||[]).length) break;
        for(const row of rows.results||[]) {
          const order=JSON.parse(row.payload);
          if(!order.slipImg)continue;
          order.slipImg='';order.slipExtraImages=[];
          order.slipExpiredAt=new Date().toISOString();
          // Optimistic guard prevents overwriting an order edited during cleanup.
          const result=await env.DB.prepare('UPDATE orders SET payload=? WHERE id=? AND payload=?').bind(JSON.stringify(order),row.id,row.payload).run();
          if(result.meta?.changes)removed++;
        }
      }
      console.log('Expired order slip cleanup',removed);
    })());
  },
  async fetch(r, env, ctx) {
    const origin = r.headers.get('Origin');
    const allowed = String(env.ALLOWED_ORIGINS || '')
      .split(',')
      .map(s => s.trim());

    const cors = {
      ...(origin && allowed.includes(origin) ? { 'Access-Control-Allow-Origin': origin } : {}),
      'Vary': 'Origin',
      'Access-Control-Allow-Headers':
        'Content-Type,Authorization,X-Order-Id,X-Order-Token,X-Customer-JWT,X-Bootstrap-Secret,X-Chat-Guest',
      'Access-Control-Allow-Methods':
        'GET,POST,PUT,PATCH,DELETE,OPTIONS'
    };

    if (origin && !allowed.includes(origin)) {
      return respond({ error: 'Origin denied' }, 403, cors);
    }

    if (r.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: cors
      });
    }

    try {
      const path = normalizePath(new URL(r.url).pathname);

      if (
        (['/auth/bootstrap', '/auth/login', '/auth/register', '/auth/recover', '/auth/recovery-code', '/chat/room', '/orders', '/points/v2/guest/create', '/points/v2/guest', '/points/v2/claim', '/points/v2/redeem', '/reviews', '/store-interest', '/visits', '/analytics/visit', '/notifications/guest'].includes(path) || /^\/chat\/rooms\/[a-f0-9-]+\/messages$/.test(path) || /^\/admin\/members\/[\w-]+\/reset-password$/.test(path) || path==='/admin/catalog/restore-test') &&
        r.method === 'POST' &&
        env.RATE_LIMITER
      ) {
        const check = await env.RATE_LIMITER.limit({
          key: (r.headers.get('CF-Connecting-IP') || 'unknown') + ':' + (/^\/admin\/members\/[\w-]+\/reset-password$/.test(path)?'/admin/members/reset-password':path)
        });

        if (!check.success) {
          return respond({ error: 'Too many requests' }, 429, cors);
        }
      }

      const result = await new Shop(env,ctx).route(r);

      Object.entries(cors).forEach(([key, value]) => {
        result.headers.set(key, value);
      });

      return result;

    } catch (e) {
      console.error('Worker request failed:', e);

      return respond(
        {
          error: e.status
            ? e.message
            : 'Server error; check Worker logs'
        },
        e.status || 500,
        cors
      );
    }
  }
};
