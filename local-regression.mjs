import assert from 'node:assert/strict';
import {readFileSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {mockAppsScript} from './sheets-fixture.mjs';
import worker from '../worker.mjs';

const fixture = name => readFileSync(new URL('../'+name,import.meta.url),'utf8');
const inlineDir=mkdtempSync(join(tmpdir(),'wanderer-inline-'));
let scriptCount=0;
try {
  for(const [,script] of fixture('index.html').matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)){
    const file=join(inlineDir,++scriptCount+'.js');
    writeFileSync(file,script);
    execFileSync(process.execPath,['--check',file]);
  }
} finally {
  rmSync(inlineDir,{recursive:true,force:true});
}
console.log(scriptCount+' inline scripts: syntax OK');

const db=new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
db.exec(fixture('test-env/schema.sql'));
db.prepare('INSERT INTO users(id,email,name,role,password_hash,salt) VALUES(?,?,?,?,?,?)').run('old-id','old-name@members.wanderer.invalid','Old name','customer','fixture-hash','fixture-salt');
db.prepare('INSERT INTO sessions VALUES (?,?,?)').run('fixture-session','old-id',123456);
const legacyRows=()=>[db.prepare('SELECT * FROM users WHERE id=?').get('old-id'),db.prepare('SELECT * FROM sessions WHERE user_id=?').get('old-id')];
const beforeMigrations=legacyRows();
for(const migration of ['migration_v417_review_images.sql','migration_v421_private_costs.sql','migration_v429_analytics.sql','migration_v457_members.sql','migration_v458_chat.sql'])
  db.exec(fixture(migration));
db.exec(fixture('migration_v457_members.sql'));
db.exec(fixture('migration_v458_chat.sql'));
const legacyRoom='00000000-0000-4000-8000-000000000459';
db.prepare('INSERT INTO chat_rooms(id,guest_hash) VALUES(?,?)').run(legacyRoom,'legacy-guest-hash');
db.prepare('INSERT INTO chat_messages(room_id,sender,body) VALUES(?,?,?)').run(legacyRoom,'customer','Preserved chat');
db.exec(fixture('migration_v459_chat_ui.sql'));
assert.deepEqual({...db.prepare('SELECT body,request_id FROM chat_messages WHERE room_id=?').get(legacyRoom)},{body:'Preserved chat',request_id:null});
assert.deepEqual(legacyRows(),beforeMigrations);
assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);

function statement(query,args=[]){
  const sql=db.prepare(query);
  assert(args.length<=100,'D1 bound parameter limit');
  const params=args.map(value=>value instanceof ArrayBuffer?new Uint8Array(value):value);
  const runSync=()=>sql.columns().length?{results:sql.all(...params)}:{meta:sql.run(...params)};
  return {bind:(...values)=>statement(query,values),first:async()=>sql.get(...params),all:async()=>({results:sql.all(...params)}),run:async()=>runSync(),runSync};
}
const env={
  DB:{
    prepare:statement,
    batch(statements){
      db.exec('BEGIN');
      try {const result=statements.map(sql=>sql.runSync());db.exec('COMMIT');return result;}
      catch(error){db.exec('ROLLBACK');throw error;}
    }
  },
  SHEETS_WEBAPP_URL:'https://sheets.example.invalid/mock',
  SYNC_SHARED_SECRET:'fixture-only',
  ADMIN_BOOTSTRAP_SECRET:'fixture-only',
  ALLOWED_ORIGINS:'https://wanderer-shop-test.pages.dev,http://127.0.0.1:8788,http://localhost:8788'
};
const outbound=[];
const originalFetch=globalThis.fetch;
const originalError=console.error;
globalThis.fetch=async(url,init)=>{
  assert.equal(String(url),env.SHEETS_WEBAPP_URL,'All external traffic must be mocked');
  const request=JSON.parse(init.body);
  outbound.push(request);
  const rows=[{id:'p1',packageName:'Package',price:50,appName:'Sample',category:'Category',status:'ready'}];
  return Response.json({success:true,rows});
};
console.error=(label,error)=>{if(!error?.status)originalError(label,error);};
const origin='https://worker.example.invalid';
const password='fixture password 123';
const headers=key=>({Authorization:'Bearer '+key});
const customer=key=>({'X-Customer-JWT':key});
const guest=id=>({'X-Chat-Guest':id.repeat(64)});
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZwQAAAAASUVORK5CYII=','base64');
const image='data:image/png;base64,'+png.toString('base64');
async function request(path,status=200,{method='GET',body,headers:auth={}}={}){
  const data=body instanceof FormData?body:body===undefined?undefined:JSON.stringify(body);
  const response=await worker.fetch(new Request(origin+path,{method,body:data,headers:auth}),env,{});
  const json=await response.json();
  assert.equal(response.status,status,JSON.stringify({path,status:response.status,json}));
  return json;
}
const action=(path,status,method,body,auth)=>request(path,status,{method,body,headers:auth});
try {
  for(const allowed of env.ALLOWED_ORIGINS.split(',')){
    const preflight=await worker.fetch(new Request(origin+'/chat/room',{method:'OPTIONS',headers:{
      Origin:allowed,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type,x-chat-guest'
    }}),env,{});
    assert.equal(preflight.status,204);
    assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),allowed);
    assert.match(preflight.headers.get('Access-Control-Allow-Headers'),/X-Chat-Guest/);
  }
  const rejected=await worker.fetch(new Request(origin+'/chat/room',{method:'OPTIONS',headers:{Origin:'https://wanderer.wanderer-shop.workers.dev'}}),env,{});
  assert.equal(rejected.status,403);
  assert.equal(rejected.headers.get('Access-Control-Allow-Origin'),null);
  await action('/auth/bootstrap',403,'POST',{email:'none@example.invalid',password,name:'Admin'});
  const setup=await Promise.all(['admin@example.invalid','concurrent@example.invalid'].map(async email=>{
    const response=await worker.fetch(new Request(origin+'/auth/bootstrap',{method:'POST',
      headers:{'X-Bootstrap-Secret':'fixture-only'},body:JSON.stringify({email,password,name:'Admin'})
    }),env,{});
    return {email,status:response.status};
  }));
  assert.deepEqual(setup.map(result=>result.status).sort(),[201,409]);
  const admin=headers((await action('/auth/login',200,'POST',{email:setup.find(result=>result.status===201).email,password})).session);
  const member=(await action('/auth/register',201,'POST',{username:'new-user',password})).user;
  await action('/auth/register',409,'POST',{username:'NEW-USER',password});
  let first=customer((await action('/auth/login',200,'POST',{username:'new-user',password})).session);
  const second=customer((await action('/auth/login',200,'POST',{username:'new-user',password})).session);
  assert.equal((await request('/auth/me',200,{headers:first})).user.id,member.id);
  const storedUser=db.prepare('SELECT salt,password_hash FROM users WHERE id=?').get(member.id);
  assert.match(storedUser.password_hash,/^[a-f0-9]{64}$/);
  assert.notEqual(storedUser.password_hash,password);
  assert(storedUser.salt);
  assert.equal(db.prepare('SELECT user_id FROM sessions WHERE token_hash=?').get(first['X-Customer-JWT']),undefined);
  const expired=customer((await action('/auth/login',200,'POST',{username:'new-user',password})).session);
  const expiredHash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(expired['X-Customer-JWT']))).toString('hex');
  assert.equal(db.prepare('UPDATE sessions SET expires_at=0 WHERE token_hash=?').run(expiredHash).changes,1);
  await request('/auth/me',401,{headers:expired});
  const loggedOut=customer((await action('/auth/login',200,'POST',{username:'new-user',password})).session);
  await action('/auth/logout',200,'POST',undefined,loggedOut);
  await request('/auth/me',401,{headers:loggedOut});
  await request('/auth/me',200,{headers:second});
  await request('/admin/members',403,{headers:first});
  for(let i=0;i<21;i++)db.prepare('INSERT INTO users(id,email,name,role,password_hash,salt) VALUES(?,?,?,?,?,?)').run('bulk-'+i,'list-'+i+'@members.wanderer.invalid','Sample '+i,'customer','fixture-hash','fixture-salt');
  const list=await request('/admin/members',200,{headers:admin});
  assert.equal(list.members.length,20);
  assert.equal(list.total,23);
  assert.deepEqual(list.overview,{total:23,active:23,suspended:0,ordered:0});
  assert(list.hasNext);
  assert.equal((await request('/admin/members?page=1',200,{headers:admin})).members.length,3);
  const old=(await request('/admin/members?q=old-id',200,{headers:admin})).members[0];
  assert.equal(old.id,'old-id');
  assert(old.registeredAt);
  const memberPath='/admin/members/'+member.id;
  await action(memberPath,200,'PATCH',{name:'Edited name'},admin);
  const result=await request('/admin/members?q=edited+name',200,{headers:admin});
  assert.equal(result.members[0].username,'new-user');
  assert(result.members[0].lastLoginAt);
  await action(memberPath,200,'PATCH',{suspended:true},admin);
  const suspended=await request('/admin/members?status=suspended&sort=newest',200,{headers:admin});
  assert.equal(suspended.total,1);
  assert.equal(suspended.members[0].id,member.id);
  assert.deepEqual(suspended.overview,{total:23,active:22,suspended:1,ordered:0});
  await request('/admin/members?status=unknown',400,{headers:admin});
  await request('/admin/members?sort=constructor',400,{headers:admin});
  await request('/auth/me',401,{headers:first});
  await request('/auth/me',401,{headers:second});
  await action('/auth/login',403,'POST',{username:'new-user',password});
  await action(memberPath,200,'PATCH',{suspended:false},admin);
  await request('/auth/me',401,{headers:second});
  assert.equal((await request(memberPath+'/audit',200,{headers:admin})).audit.length,3);
  first=customer((await action('/auth/login',200,'POST',{username:'new-user',password})).session);
  const backup=(await action('/auth/recovery-code',200,'POST',{password},first)).code;
  assert.equal(backup.length,64);
  await action('/auth/recover',200,'POST',{code:backup,password:'new fixture password'});
  await action('/auth/recover',403,'POST',{code:backup,password});
  await request('/auth/me',401,{headers:first});
  first=customer((await action('/auth/login',200,'POST',{username:'new-user',password:'new fixture password'})).session);
  console.log('Members: registration, duplicate, role, pagination, search, audit, suspension, recovery');

  const payload={
    categories:[{id:'cat',name:'Category'}],apps:[{id:'app1',categoryId:'cat',name:'Sample'}],
    packages:[{id:'p1',appId:'app1',name:'Package',price:42,cost:12}],
    promotions:{combos:[{id:'combo',name:'Combo',packageIds:['p1'],price:35}]},
    settings:{websiteTheme:{chatColor:'#112233',fontFamily:'prompt',cardBg:'#ffffff'}}
  };
  await action('/catalog',200,'PUT',{payload,expectedRevision:null},admin);
  const catalog=(await request('/catalog')).payload;
  assert.equal(catalog.packages[0].price,42);
  assert(!('cost' in catalog.packages[0]));
  assert.equal(catalog.settings.websiteTheme.chatColor,'#112233');
  assert.equal(outbound.at(-1).action,'sync_catalog_to_sheets');
  const preview=await action('/catalog/import-preview',200,'POST',{},admin);
  assert.equal(outbound.at(-1).action,'preview_catalog_from_sheets');
  assert(Array.isArray(preview.changes));
  await action('/catalog/import-confirm',409,'POST',{expectedRevision:'stale'},admin);
  assert.match(fixture('Apps_Script_TEST_V427.gs'),/preview_catalog_from_sheets/);
  const orderToken='a'.repeat(64);
  const order=(id,fields={})=>({token:orderToken,order:{id,items:[{id:'p1'}],total:42,paymentMethod:'bank',...fields}});
  await action('/orders',409,'POST',order('forged-price',{total:1}),first);
  await action('/orders',201,'POST',order('promo',{items:[{promotionType:'combo',promotionId:'combo'}],total:35}),first);
  const guestCreated=await action('/orders',201,'POST',order('guest-order'));
  assert(!('cost' in guestCreated.order.items[0]));
  for(const count of [1,2,3]){
    const id='slips-'+count;
    const imgs=Array(count).fill(image);
    const response=await action('/orders',201,'POST',order(id,{slipImg:imgs[0],slipExtraImages:imgs.slice(1),customerRequirements:{0:{note:'fixture',image}}}),first);
    assert.equal(response.order.status,'VERIFYING_SLIP');
    assert(!('slipImg' in response.order));
    assert(!('cost' in response.order.items[0]));
    const saved=(await request('/orders/'+id,200,{headers:admin})).order;
    assert.equal(saved.items[0].cost,12);
    assert.deepEqual([saved.slipImg,...saved.slipExtraImages],imgs);
    assert.equal(saved.customerRequirements[0].image,image);
  }
  await action('/orders',400,'POST',order('bad-image',{slipImg:'data:image/jpeg;base64,'+png.toString('base64')}));
  await action('/orders',413,'POST',order('too-large',{slipImg:image+'A'.repeat(350000)}));
  const largeSlip='data:image/png;base64,'+Buffer.concat([png,Buffer.alloc(250000)]).toString('base64');
  const largeAttachments={slipImg:largeSlip,slipExtraImages:[largeSlip,largeSlip]};
  await action('/orders',413,'POST',order('oversized-row',{
    ...largeAttachments,customerRequirements:{0:{note:'ก'.repeat(340000)}}
  }));
  assert.equal(db.prepare('SELECT id FROM orders WHERE id=?').get('oversized-row'),undefined);
  const legacy=db.prepare('SELECT payload FROM orders WHERE id=?').get('slips-1');
  const legacyPayload=JSON.parse(legacy.payload);delete legacyPayload.slipExtraImages;
  db.prepare('UPDATE orders SET payload=? WHERE id=?').run(JSON.stringify(legacyPayload),'slips-1');
  assert.equal((await request('/orders/slips-1',200,{headers:admin})).order.slipImg,image);
  const buyer={'X-Order-Token':orderToken};
  const readBefore=await request('/orders/slips-3',200,{headers:buyer});
  assert(!('deliveryData' in readBefore.order));
  const three=(await request('/orders/slips-3',200,{headers:admin})).order;
  await action('/orders/slips-3',403,'PATCH',{revision:three.revision,status:'READY_FOR_DELIVERY'},first);
  await action('/orders/slips-3',200,'PATCH',{revision:three.revision,status:'READY_FOR_DELIVERY',deliveryData:'mock delivery'},admin);
  assert.equal((await request('/orders/slips-3',200,{headers:buyer})).order.deliveryData,'mock delivery');
  await action('/orders/slips-3',409,'PATCH',{revision:three.revision,status:'COMPLETED'},admin);
  await action('/orders/slips-2/slip',200,'DELETE',{},admin);
  assert.equal((await request('/orders/slips-2',200,{headers:admin})).order.slipExtraImages.length,0);
  assert.equal((await request(memberPath+'/orders',200,{headers:admin})).totalPaid,42);
  const paidMembers=await request('/admin/members?status=ordered&sort=spend',200,{headers:admin});
  assert.equal(paidMembers.total,1);
  assert.equal(paidMembers.overview.ordered,1);
  assert.equal(paidMembers.members[0].orderCount,4);
  assert.equal(paidMembers.members[0].totalPaid,42);
  assert.equal((await request('/admin/members?status=ordered&sort=oldest',200,{headers:admin})).members[0].id,member.id);
  db.prepare('INSERT INTO shop_package_costs(package_id,cost) VALUES(?,?)').run('p1',12);
  assert.equal((await request('/admin/profit-summary',200,{headers:admin})).profit,30);
  await action('/admin/profit-report',200,'POST',{},admin);
  assert.equal(outbound.at(-1).action,'daily_profit_summary');
  db.prepare("INSERT INTO shop_feature_config(key,value) VALUES('points_v2',?)").run(JSON.stringify({enabled:true,categoryCardMap:{Category:'premium'}}));
  const makeClaim=()=>action('/admin/points/v2/links',200,'POST',{orderId:'slips-3',source:'WEB',cardType:'premium',points:2},admin);
  let code=(await makeClaim()).claimCode;
  const normalBatch=env.DB.batch;
  env.DB.batch=statements=>{
    env.DB.batch=normalBatch;
    db.prepare('UPDATE points_v2_links SET expires_at=? WHERE order_id=?').run('2000-01-01','slips-3');
    return normalBatch(statements);
  };
  await action('/points/v2/claim',409,'POST',{claimCode:code},first);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM points_v2_stamps WHERE order_id='slips-3'").get().n,0);
  code=(await makeClaim()).claimCode;
  await action('/points/v2/claim',200,'POST',{claimCode:code},first);
  await action('/points/v2/claim',409,'POST',{claimCode:code},first);
  assert.equal((await request(memberPath+'/points',200,{headers:admin})).card.progress.premium,2);
  db.prepare("UPDATE shop_feature_config SET value=json_set(value,'$.thresholds.premium',2) WHERE key='points_v2'").run();
  async function fulfillAndIssue(id){
    const order=(await request('/orders/'+id,200,{headers:admin})).order;
    await action('/orders/'+id,200,'PATCH',{revision:order.revision,status:'READY_FOR_DELIVERY'},admin);
    return (await action('/admin/points/v2/links',200,'POST',{orderId:id,source:'WEB',cardType:'premium',points:2},admin)).claimCode;
  }
  const racedCode=await fulfillAndIssue('slips-1');
  let batches=0;
  env.DB.batch=statements=>{
    if(++batches===2){
      // Simulate another request spending the selected stamps after the initial read.
      db.prepare('UPDATE points_v2_stamps SET remaining_points=0 WHERE owner_id=?').run('member:'+member.id);
    }
    return normalBatch(statements);
  };
  try {
    await action('/points/v2/claim',200,'POST',{claimCode:racedCode},first);
  } finally {env.DB.batch=normalBatch;}
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM points_v2_tickets').get().n,0);
  const otherCode=await fulfillAndIssue('slips-2');
  await action('/points/v2/claim',200,'POST',{claimCode:otherCode},first);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM points_v2_tickets').get().n,1);
  assert.equal((await request(memberPath+'/points',200,{headers:admin})).card.progress.premium||0,0);
  assert.equal(preview.changes[0].id,'p1');
  await action('/catalog/import-confirm',200,'POST',{
    expectedRevision:preview.revision,previewDigest:preview.previewDigest,approvedIds:['p1']
  },admin);
  assert.equal((await request('/catalog')).payload.packages[0].price,50);
  const templates=await request('/admin/delivery-templates',200,{headers:admin});
  await action('/admin/delivery-templates',200,'PUT',{
    key:'cat_app1',content:'Private fixture',lineOrderTemplate:'Synthetic LINE template',expectedRevision:templates.revision
  },admin);
  assert.equal((await request('/admin/delivery-templates',200,{headers:admin})).deliveryTemplates.cat_app1,'Private fixture');
  assert(!('deliveryTemplates' in (await request('/catalog')).payload.formTemplates));
  assert((await request('/customer/orders',200,{headers:first})).orders.some(o=>o.id==='slips-3'&&!('slipImg' in o)));
  const visitor='00000000-0000-4000-8000-000000000001';
  await action('/visits',200,'POST',{visitId:visitor});
  await action('/visits',200,'POST',{visitId:visitor});
  await action('/store-interest',200,'POST',{visitorId:visitor,channel:'line'});
  const stats=await request('/store-stats');
  assert.equal(stats.soldOrders,3);
  assert.equal(stats.visitors,1);
  assert.deepEqual((await request('/store-best-sellers')).apps,[{appId:'app1',units:3}]);
  console.log('Existing: catalog, price and combo, 1–3 slips, checkout, delivery, points view, profit, Sheets request contract');

  const pics=Array.from({length:4},(_,i)=>'https://images.example.invalid/'+i+'.png');
  await action('/admin/app-terms',200,'PUT',{appId:'app1',text:'Terms',imageUrls:pics},admin);
  assert.deepEqual((await request('/app-terms?appId=app1')).terms.imageUrls,pics);
  const review=new FormData();
  review.set('author','Fixture');review.set('rating','5');review.set('text','Mock review');
  for(let i=0;i<4;i++)review.append('images[]',new File([png],i+'.png',{type:'image/png'}));
  await action('/reviews',201,'POST',review);
  assert.equal((await request('/reviews')).reviews[0].imageUrls.length,4);
  for(let i=0;i<110;i++)db.prepare('INSERT INTO shop_reviews(id,hidden) VALUES(?,1)').run('hidden-'+i);
  assert.equal((await request('/admin/reviews',200,{headers:admin})).reviews.length,111);
  await action('/analytics/visit',200,'POST',{});
  await action('/analytics/visit',200,'POST',{categoryId:'cat'});
  const analytics=await request('/admin/analytics',200,{headers:admin});
  assert.equal(analytics.hours.reduce((total,n)=>total+n,0),1);
  assert.deepEqual(analytics.categories,[{name:'Category',count:1}]);
  const faq=await request('/faq');
  await action('/admin/faq',200,'PUT',{expectedRevision:faq.revision,items:[{title:'Mock',description:'Answer'}]},admin);
  assert.equal((await request('/faq')).items[0].title,'Mock');
  const steps=(await request('/store-guide')).guide.steps;
  await action('/admin/store-guide',200,'PUT',{title:'Fixture guide',steps,gallery:[]},admin);
  assert.equal((await request('/store-guide')).guide.title,'Fixture guide');
  console.log('Existing: app terms and review with four images, FAQ, guide, analytics');

  await action('/chat/room',403,'POST',{},guest('b'));
  await action('/admin/chat/settings',200,'PUT',{enabled:true,sound:true,welcome:'Welcome',offline:'Offline'},admin);
  await action('/admin/chat/heartbeat',200,'POST',{},admin);
  assert.equal((await request('/chat/status')).online,true);
  const room=(await action('/chat/room',201,'POST',{},first)).id;
  const guestRoom=(await action('/chat/room',201,'POST',{guestName:'Fixture Guest'},guest('b'))).id;
  assert.equal((await action('/chat/room',200,'POST',{},guest('b'))).id,guestRoom);
  assert.equal((await request('/admin/chat/rooms?kind=guest&q=fixture+guest',200,{headers:admin})).rooms[0].guest_name,'Fixture Guest');
  const chat='/chat/rooms/'+room;
  const guestChat='/chat/rooms/'+guestRoom;
  const staff='/admin'+chat;
  await request(chat+'/messages',404,{headers:guest('b')});
  await action(chat+'/messages',404,'POST',{text:'denied'},guest('b'));
  await action(chat+'/read',404,'POST',{through:1},guest('b'));
  await action(chat+'/order',404,'PUT',{orderId:'slips-3'},guest('b'));
  await request(guestChat+'/messages',404,{headers:first});
  await request(guestChat+'/messages',404,{headers:guest('c')});
  await request(chat+'/messages',401);
  await request(staff+'/messages',403,{headers:first});
  await action(chat+'/order',200,'PUT',{orderId:'slips-3'},first);
  await action(guestChat+'/order',404,'PUT',{orderId:'slips-3',orderToken},guest('b'));
  await action(guestChat+'/order',404,'PUT',{orderId:'guest-order'},guest('b'));
  await action(guestChat+'/order',200,'PUT',{orderId:'guest-order',orderToken},guest('b'));
  const messageRequest={text:'Hi',image,requestId:crypto.randomUUID()};
  await action(chat+'/messages',201,'POST',messageRequest,first);
  await action(chat+'/messages',201,'POST',messageRequest,first);
  await action(chat+'/messages',413,'POST',{image:image+'A'.repeat(350000)},first);
  await action(chat+'/messages',400,'POST',{image:'data:image/svg+xml;base64,AAAA'},first);
  const inbox=await request('/admin/chat/rooms?kind=member',200,{headers:admin});
  assert.equal(inbox.rooms[0].unread,1);
  assert.equal(inbox.rooms[0].latest_text,'Hi');
  const incoming=await request(staff+'/messages',200,{headers:admin});
  assert.equal(incoming.messages[0].image,image);
  await action(staff+'/read',200,'POST',{through:incoming.messages[0].id},admin);
  assert.equal((await request(chat+'/messages',200,{headers:first})).room.admin_read,incoming.messages[0].id);
  await action(staff+'/messages',201,'POST',{text:'Hi back',image},admin);
  const reply=await request(chat+'/messages?after='+incoming.messages[0].id,200,{headers:first});
  assert.equal(reply.unread,1);
  const lineNoticeFixture={id:'LINE-notice-fixture',source:'LINE',status:'READY_FOR_DELIVERY',lineDeliveredConfirmed:true};
  db.prepare('INSERT INTO orders(id,user_id,payload,created_at) VALUES(?,?,?,?)').run(lineNoticeFixture.id,null,JSON.stringify(lineNoticeFixture),new Date().toISOString());
  assert(!(await request('/admin/notifications',200,{headers:admin})).orders.some(o=>o.id===lineNoticeFixture.id));
  db.prepare('UPDATE orders SET payload=? WHERE id=?').run(JSON.stringify({...lineNoticeFixture,status:'COMPLETED',deliveryNoticeAt:new Date().toISOString()}),lineNoticeFixture.id);
  assert((await request('/admin/notifications',200,{headers:admin})).orders.some(o=>o.id===lineNoticeFixture.id));
  db.prepare('DELETE FROM orders WHERE id=?').run(lineNoticeFixture.id);
  const memberNotices=await request('/notifications',200,{headers:first});
  assert(memberNotices.orders.every(o=>['READY_FOR_DELIVERY','COMPLETED'].includes(o.status)));
  assert.equal(memberNotices.chats.find(c=>c.roomId===room).unread,1);
  await request('/admin/notifications',403,{headers:first});
  await request('/notifications',401);
  await action('/admin/chat/rooms/'+guestRoom+'/messages',201,'POST',{text:'Guest reply'},admin);
  const guestNotices=await action('/notifications/guest',200,'POST',{orders:[]},guest('b'));
  assert.equal(guestNotices.chats.find(c=>c.roomId===guestRoom).unread,1);
  assert.equal((await action('/notifications/guest',200,'POST',{orders:[]},guest('c'))).chats.length,0);
  assert.equal((await action('/notifications/guest',200,'POST',{orders:[{id:'slips-3',token:orderToken}]},guest('b'))).orders.length,0);
  assert.equal((await action('/notifications/guest',200,'POST',{orders:[{id:'guest-order',token:orderToken}]},guest('b'))).orders.length,0);
  console.log('Delivery/chat notices: status filter, member/guest isolation and admin authorization');

  await action(chat+'/read',200,'POST',{through:reply.messages[0].id},first);
  assert.equal((await request(chat+'/messages',200,{headers:first})).unread,0);
  await action(staff,200,'PATCH',{closed:true},admin);
  await action(chat+'/messages',409,'POST',{text:'closed'},first);
  await action(staff,200,'PATCH',{closed:false},admin);
  for(let i=0;i<22;i++)await action(chat+'/messages',201,'POST',{text:'History '+i},first);
  const newest=await request(chat+'/messages',200,{headers:first});
  assert(newest.hasOlder);
  assert.equal((await request(chat+'/messages?before='+newest.messages[0].id,200,{headers:first})).messages.length,4);
  await action('/admin/chat/settings',200,'PUT',{enabled:false,sound:false,welcome:'Welcome',offline:'Offline'},admin);
  await action(chat+'/messages',409,'POST',{text:'disabled'},first);
  await request(chat+'/messages',200,{headers:first});
  console.log('Chat: settings, presence, ownership, order access, images, unread, pagination, closing and reopening');

  await action('/auth/register',201,'POST',{username:'other-buyer',password});
  const otherJwt=customer((await action('/auth/login',200,'POST',{username:'other-buyer',password})).session);
  assert.deepEqual(await request('/notifications',200,{headers:otherJwt}),{orders:[],chats:[]});
  async function uploadDelivery(id){
    const form=new FormData();
    form.set('orderId',id);
    form.set('file',new File([png],'mock.png',{type:'image/png'}));
    return (await action('/admin/media/delivery',201,'POST',form,admin)).url;
  }
  async function checkMedia(url,headers,status){
    const response=await worker.fetch(new Request(origin+new URL(url).pathname,{headers}),env,{});
    assert.equal(response.status,status);
    if(status===200){
      assert.equal(response.headers.get('Cache-Control'),'no-store');
      assert.deepEqual(Buffer.from(await response.arrayBuffer()),png);
    }
  }
  const memberImage=await uploadDelivery('slips-3');
  const memberMediaHeaders={'X-Order-Id':'slips-3',...first};
  await checkMedia(memberImage,admin,200);
  await checkMedia(memberImage,memberMediaHeaders,404); // Staged but not attached.
  const guestImage=await uploadDelivery('guest-order');
  const guestMediaHeaders={'X-Order-Id':'guest-order',...buyer};
  async function attachDelivery(id,url,status){
    const saved=(await request('/orders/'+id,200,{headers:admin})).order;
    return action('/orders/'+id,200,'PATCH',{revision:saved.revision,status,deliveryData:'Private fixture',deliveryImages:[url]},admin);
  }
  const legacyMediaUrl='https://old-worker.example.invalid'+new URL(memberImage).pathname;
  await attachDelivery('slips-3',legacyMediaUrl,'COMPLETED');
  await attachDelivery('guest-order',guestImage,'PROCESSING');
  await checkMedia(guestImage,guestMediaHeaders,404);
  await attachDelivery('guest-order',guestImage,'READY_FOR_DELIVERY');
  assert((await action('/notifications/guest',200,'POST',{orders:[{id:'guest-order',token:orderToken}]},guest('b'))).orders.some(o=>o.id==='guest-order'&&o.status==='READY_FOR_DELIVERY'));
  assert.equal((await action('/notifications/guest',200,'POST',{orders:[{id:'guest-order',token:'b'.repeat(64)}]},guest('b'))).orders.length,0);
  assert((await request('/notifications',200,{headers:first})).orders.some(o=>o.id==='slips-3'&&o.status==='COMPLETED'));
  await checkMedia(guestImage,guestMediaHeaders,200);
  await checkMedia(memberImage,memberMediaHeaders,200);
  await checkMedia(memberImage,{},404);
  await checkMedia(memberImage,{'X-Order-Id':'slips-3'},404);
  await checkMedia(memberImage,{'X-Order-Id':'slips-3',...otherJwt},404);
  await checkMedia(memberImage,guestMediaHeaders,404);
  await checkMedia(guestImage,{'X-Order-Id':'guest-order','X-Order-Token':'b'.repeat(64)},404);
  await checkMedia(guestImage,{'X-Order-Id':'guest-order',...first},404);
  await checkMedia(guestImage,{'X-Order-Token':orderToken},404);
  await checkMedia(memberImage,headers('invalid-admin-token'),401);
  await request('/orders/slips-3',404);
  await request('/orders/slips-3',404,{headers:otherJwt});
  for(const [id,credentials] of [['slips-3',first],['guest-order',buyer]]){
    const {order}=await request('/orders/'+id,200,{headers:credentials});
    assert.equal(order.deliveryData,'Private fixture');
    for(const field of ['token','slipImg','slipExtraImages','customerRequirements','adminNote'])assert(!(field in order));
    assert(!('cost' in order.items[0]));
  }
  await request('/orders',403,{headers:otherJwt});
  await request('/customer/orders',401,{headers:buyer});
  assert.deepEqual((await request('/customer/orders',200,{headers:otherJwt})).orders,[]);
  await action('/orders/slips-3/slip',403,'DELETE',{},first);
  await action('/orders/slips-3/slip',401,'DELETE',{},buyer);
  console.log('Order access: admin, owner, guest token, third party, anonymous, private delivery media and slip redaction');

  async function rawAction(path,method,body,auth={}){
    const response=await worker.fetch(new Request(origin+path,{
      method,headers:auth,body:body===undefined?undefined:JSON.stringify(body)
    }),env,{});
    return {status:response.status,data:await response.json()};
  }
  const concurrentOrder={...order('concurrent-order'),order:{...order('concurrent-order').order,total:50}};
  assert.equal((await rawAction('/orders','POST',concurrentOrder,customer('expired-fixture-session'))).status,401);
  const createTogether=await Promise.all([1,2].map(()=>rawAction('/orders','POST',concurrentOrder,first)));
  assert.deepEqual(createTogether.map(r=>r.status).sort(),[200,201]);
  assert.equal(createTogether.filter(r=>r.data.created).length,1);
  assert.equal(createTogether[0].data.order.revision,createTogether[1].data.order.revision);
  assert.equal((await rawAction('/orders','POST',{...concurrentOrder,token:'b'.repeat(64)},otherJwt)).status,409);
  const confirmation={revision:createTogether[0].data.order.revision,status:'READY_FOR_DELIVERY',deliveryData:'Fixture delivery'};
  const confirmTogether=await Promise.all([1,2].map(()=>rawAction('/orders/concurrent-order','PATCH',confirmation,admin)));
  assert.deepEqual(confirmTogether.map(r=>r.status).sort(),[200,409]);
  const confirmed=confirmTogether.find(r=>r.status===200).data;
  assert.equal(confirmed.statusChanged,true);
  const repeated=await action('/orders/concurrent-order',200,'PATCH',{...confirmation,revision:confirmed.order.revision},admin);
  assert.equal(repeated.statusChanged,false);
  assert.equal(repeated.order.revision,confirmed.order.revision);
  assert.equal(repeated.order.slipApprovedAt,confirmed.order.slipApprovedAt);
  console.log('Order concurrency: one creation, one confirmation, and no-op retries');

  const adminOnly=[
    ['PUT','/admin/faq'],['GET','/admin/analytics'],['POST','/admin/profit-report'],['GET','/admin/profit-summary'],
    ['POST','/admin/costs/import'],['PUT','/admin/app-terms'],['PUT','/admin/store-guide'],['POST','/admin/guide-image'],
    ['GET','/admin/reviews'],['PATCH','/admin/reviews/mock'],['DELETE','/admin/reviews/mock'],['POST','/admin/media/delivery'],
    ['POST','/visits/reset'],['GET','/admin/points/v2'],['PUT','/admin/points/v2'],['POST','/admin/points/v2/line-orders'],
    ['POST','/admin/points/v2/links'],['GET','/admin/points/v2/tickets'],['PATCH','/admin/points/v2/tickets'],
    ['GET','/admin/points/config'],['PUT','/admin/points/config'],['GET','/admin/points/redemptions'],['PATCH','/admin/points/redemptions/abcd'],
    ['GET','/admin/delivery-templates'],['PUT','/admin/delivery-templates'],['GET','/admin/catalog/next-package-id'],
    ['POST','/catalog/import-preview'],['POST','/catalog/import-confirm'],['PUT','/catalog'],['POST','/sync/sheets/retry'],
    ['GET','/admin/chat/settings'],['PUT','/admin/chat/settings'],['POST','/admin/chat/heartbeat'],['GET','/admin/chat/rooms']
  ];
  for(const [method,path] of adminOnly){
    assert.equal((await rawAction(path,method)).status,401,path);
    assert.equal((await rawAction(path,method,undefined,otherJwt)).status,403,path);
  }
  assert.equal((await request('/health')).version,'v4.64');
  assert.match(fixture('index.html'),/v4.64 Live/);
  assert.match(fixture('test-env/Build-TestSite.ps1'),/v4.64 TEST/);
  const healthResponse=await worker.fetch(new Request(origin+'/health'),{...env,DISABLE_EXTERNAL_INTEGRATIONS:'true'},{});
  assert.equal((await healthResponse.json()).channel,'TEST');
  for(const path of ['/auth/login','/auth/bootstrap','/points/v2/redeem','/visits']){
    for(const suffix of ['', '/']){
      const limited=await worker.fetch(new Request(origin+path+suffix,{method:'POST'}),{
        ...env,RATE_LIMITER:{limit:async({key})=>{
          assert.equal(key,'unknown:'+path);
          return {success:false};
        }}
      },{});
      assert.equal(limited.status,429);
    }
  }
  console.log('Authorization matrix, rate limiter response and release marker passed');

  const legacyScript=mockAppsScript(fixture('Apps_Script_TEST_V427.gs'));
  const sheets=mockAppsScript(fixture('test-env/Apps_Script_TEST_V460.gs'));
  sheets.initialize();
  sheets.initialize();
  assert.equal(sheets.tabs.size,6);
  const legacyRequest={action:'backup_central_order',orderId:'concurrent-order'};
  assert.equal(legacyScript.post(legacyRequest).error,'Unauthorized sync request');
  assert.equal(legacyScript.post({...legacyRequest,syncToken:legacyScript.properties.SYNC_SHARED_SECRET}).error,'Unsupported action');
  assert.equal(sheets.post({...legacyRequest,syncToken:'wrong'}).error,'Unauthorized sync request');
  assert.equal(sheets.post({action:'unknown',syncToken:sheets.properties.SYNC_SHARED_SECRET}).error,'Unsupported action');
  assert(!fixture('index.html').includes('backup_central_order'));

  const testEnv={...env,DISABLE_EXTERNAL_INTEGRATIONS:'true',
    SHEETS_TEST_WEBAPP_URL:'https://script.google.com/macros/s/isolated_fixture/exec',
    SHEETS_TEST_SYNC_SECRET:sheets.properties.SYNC_SHARED_SECRET};
  const background=[];
  const context={waitUntil:promise=>background.push(promise)};
  const testRequest=async(path,status,method,body,target=testEnv,auth=admin)=>{
    const response=await worker.fetch(new Request(origin+path,{
      method,headers:auth,body:body===undefined?undefined:JSON.stringify(body)
    }),target,context);
    const data=await response.json();
    assert.equal(response.status,status,JSON.stringify({path,data}));
    return data;
  };
  let failAfterWrite=false;
  let failBeforeWrite=false;
  let wrongEndpoint=false;
  const backups=[];
  globalThis.fetch=async(url,init)=>{
    assert.equal(url,testEnv.SHEETS_TEST_WEBAPP_URL);
    if(!init.method)return Response.json(wrongEndpoint?legacyScript.get():sheets.get());
    assert.equal(init.method,'POST');
    const data=JSON.parse(init.body);
    if(data.action==='backup_central_order'){
      assert(db.prepare('SELECT 1 FROM orders WHERE id=?').get(data.orderId));
      assert(db.prepare('SELECT 1 FROM order_sheet_outbox WHERE order_id=?').get(data.orderId));
      assert.deepEqual(Object.keys(data).sort(),['action','createdAt','environment','items','orderId','source','syncToken','total']);
      backups.push(data);
      if(failBeforeWrite)throw new DOMException('Timed out','TimeoutError');
    }
    const receipt=sheets.post(data);
    if(data.action==='backup_central_order'&&failAfterWrite)throw Error('Lost receipt');
    return Response.json(receipt);
  };
  const catalogBefore=JSON.parse(db.prepare('SELECT payload FROM catalog WHERE id=1').get().payload);
  const productTab='แอพพรีเมี่ยม';
  const targetCatalog={...catalogBefore,categories:catalogBefore.categories.map(c=>({...c,name:productTab}))};
  assert.equal((await testRequest('/catalog',200,'PUT',{payload:targetCatalog,expectedRevision:catalogBefore.revision})).sheet.status,'saved');
  const productRows=sheets.tabs.get(productTab).cells;
  assert.equal(productRows[1][4],50);
  productRows[1][4]=55;
  productRows[1][10]=19;
  const testPreview=await testRequest('/catalog/import-preview',200,'POST',{});
  assert.equal(testPreview.changes[0].id,'p1');
  const currentCatalog=JSON.parse(db.prepare('SELECT payload FROM catalog WHERE id=1').get().payload);
  await testRequest('/catalog/import-confirm',200,'POST',{
    expectedRevision:currentCatalog.revision,previewDigest:testPreview.previewDigest,approvedIds:['p1']
  });
  assert.equal(JSON.parse(db.prepare('SELECT payload FROM catalog WHERE id=1').get().payload).packages[0].price,55);
  assert.equal((await testRequest('/admin/costs/import',200,'POST',{})).updated,1);
  assert.equal(db.prepare('SELECT cost FROM shop_package_costs WHERE package_id=?').get('p1').cost,19);
  const refreshed=JSON.parse(db.prepare('SELECT payload FROM catalog WHERE id=1').get().payload);
  await testRequest('/catalog',200,'PUT',{payload:refreshed,expectedRevision:refreshed.revision});
  assert.equal(sheets.tabs.get(productTab).cells[1][10],19);
  await testRequest('/admin/profit-report',200,'POST',{date:'2020-01-01'});
  const profitRows=sheets.tabs.get('สรุปกำไรรายวัน').cells;
  const firstProfitRowCount=profitRows.length;
  await testRequest('/admin/profit-report',200,'POST',{date:'2020-01-01'});
  assert.equal(profitRows.length,firstProfitRowCount);

  db.exec(fixture('migration_v460_order_sheet_outbox.sql'));
  db.exec(fixture('migration_v460_order_sheet_outbox.sql'));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM order_sheet_outbox').get().n,0);
  await testRequest('/sync/sheets/orders/retry',401,'POST',{},testEnv,{});
  await testRequest('/sync/sheets/orders/retry',403,'POST',{},testEnv,first);
  await testRequest('/sync/sheets/orders/retry',503,'POST',{},{
    ...testEnv,SHEETS_TEST_WEBAPP_URL:testEnv.SHEETS_TEST_WEBAPP_URL,SHEETS_WEBAPP_URL:testEnv.SHEETS_TEST_WEBAPP_URL
  });
  await testRequest('/orders',409,'POST',order('sheets-invalid',{total:1}),testEnv,first);
  assert.equal(background.length,0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM order_sheet_outbox').get().n,0);
  const backupOrder=order('sheets-backup',{total:55,slipImg:image,paymentMethod:'LINE',
    customerRequirements:{note:'Private fixture'}});
  wrongEndpoint=true;
  await testRequest('/catalog/import-preview',502,'POST',{});
  wrongEndpoint=false;
  failBeforeWrite=true;
  await testRequest('/orders',201,'POST',backupOrder,testEnv,first);
  await Promise.all(background.splice(0));
  assert(!sheets.tabs.has('ออเดอร์สำรอง TEST'));
  assert.equal(db.prepare('SELECT attempts FROM order_sheet_outbox').get().attempts,1);
  await testRequest('/orders',200,'POST',backupOrder,testEnv,first);
  assert.equal(background.length,0);
  failBeforeWrite=false;
  failAfterWrite=true;
  assert.equal((await testRequest('/sync/sheets/orders/retry',200,'POST',{})).results[0].ok,false);
  const orderRows=sheets.tabs.get('ออเดอร์สำรอง TEST').cells;
  assert.equal(orderRows.length,2);
  assert.equal(orderRows[1][0],'sheets-backup');
  assert.equal(orderRows[1][2],'LINE_OA');
  assert.equal(orderRows[1][3],55);
  assert.equal(orderRows[1][4],JSON.stringify([{id:'p1',quantity:1}]));
  failAfterWrite=false;
  assert.equal((await testRequest('/sync/sheets/orders/retry',200,'POST',{})).results[0].ok,true);
  assert.equal(orderRows.length,2);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM order_sheet_outbox').get().n,0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM orders WHERE id=?').get('sheets-backup').n,1);
  assert.equal(backups.length,3);

  await testRequest('/orders',201,'POST',order('sheets-auto',{total:55}),testEnv,first);
  await Promise.all(background.splice(0));
  assert.equal(orderRows.length,3);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM order_sheet_outbox').get().n,0);
  await testRequest('/orders',201,'POST',order('sheets-wrong-token',{total:55}),{
    ...testEnv,SHEETS_TEST_SYNC_SECRET:'wrong'
  },first);
  await Promise.all(background.splice(0));
  assert.equal(orderRows.length,3);
  assert.equal(db.prepare('SELECT attempts FROM order_sheet_outbox WHERE order_id=?').get('sheets-wrong-token').attempts,1);
  assert.equal((await testRequest('/sync/sheets/orders/retry',200,'POST',{})).results[0].ok,true);
  assert.equal(orderRows.length,4);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM order_sheet_outbox').get().n,0);
  console.log('Sheets TEST: catalog round trip, cost import, profit, committed order backup, retry and deduplication');

  // v4.64 restore: only public catalog fields, TEST-only, revision guard, no Sheets calls.
  const restorePath='/admin/catalog/restore-test';
  const oldCatalog=JSON.parse(db.prepare('SELECT payload FROM catalog WHERE id=1').get().payload);
  const beforeCount=db.prepare('SELECT COUNT(*) AS n FROM orders').get().n;
  const oldUsers=db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  const restoreData={categories:[{id:'cat-import-แอพพรีเมี่ยม',name:'Restore Category'}],apps:[{id:'r-app',categoryId:'cat-import-แอพพรีเมี่ยม',name:'Restore App',description:'App with \"quotes\"',iconUrl:image,password:'NOT_IMPORTED'}],packages:[{id:'r-pkg',appId:'r-app',name:'Restore Package',price:42,customerRequirements:{password:'NOT_IMPORTED'},customerFields:[{value:'NOT_IMPORTED'}]}],settings:{workerNotifyUrl:'NOT_IMPORTED'},orders:[{private:'NOT_IMPORTED'}],users:[{private:'NOT_IMPORTED'}]};
  const restoreBody={catalog:restoreData,expectedRevision:oldCatalog.revision};
  await testRequest(restorePath,401,'POST',restoreBody,testEnv,{});
  await testRequest(restorePath,403,'POST',restoreBody,testEnv,first);
  await testRequest(restorePath,403,'POST',restoreBody,env,admin);
  await testRequest(restorePath,409,'POST',{...restoreBody,expectedRevision:'wrong'});
  await testRequest(restorePath,400,'POST',{...restoreBody,catalog:{...restoreData,categories:[{id:'r-cat',name:'<img src=x>',icon:'fa-box'}]}});
  await testRequest(restorePath,400,'POST',{...restoreBody,catalog:{...restoreData,packages:[{...restoreData.packages[0],appId:'missing'}]}});
  const oldBackupCount=backups.length;
  const mockFetch=globalThis.fetch;
  globalThis.fetch=async()=>{throw Error('Restore must not call external integrations');};
  let restored;try{restored=await testRequest(restorePath,200,'POST',restoreBody);}finally{globalThis.fetch=mockFetch;}
  assert.equal(restored.counts.packages,1);
  const newCatalog=JSON.parse(db.prepare('SELECT payload FROM catalog WHERE id=1').get().payload);
  assert.equal(newCatalog.packages[0].id,'r-pkg');assert.equal(newCatalog.packages[0].price,42);
  assert.equal(newCatalog.apps[0].iconUrl,image);
  assert.equal(newCatalog.apps[0].description,'App with \"quotes\"');
  assert.equal((await testRequest('/catalog',200,'GET')).payload.revision,restored.revision);
  assert(!JSON.stringify(newCatalog).includes('NOT_IMPORTED'));
  assert.deepEqual(newCatalog.settings,oldCatalog.settings);assert.deepEqual(newCatalog.bankAccounts,oldCatalog.bankAccounts);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM orders').get().n,beforeCount);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users').get().n,oldUsers);
  assert.equal(backups.length,oldBackupCount);
  await testRequest(restorePath,409,'POST',restoreBody);
  console.log('v4.64 restore: TEST-only, private fields removed, reference validation, D1 persisted, stale revision rejected');
  // Admin reset: reauthentication, role, session and recovery invalidation, audit.
  const resetTarget=(await action('/auth/register',201,'POST',{username:'reset-fixture',password})).user;
  const oldSession=customer((await action('/auth/login',200,'POST',{username:'reset-fixture',password})).session);
  const oldRecovery=(await action('/auth/recovery-code',200,'POST',{password},oldSession)).code;
  const resetPath='/admin/members/'+resetTarget.id+'/reset-password';
  const newPassword='new reset fixture 462';
  await action(resetPath,401,'POST',{adminPassword:password,newPassword});
  await action(resetPath,403,'POST',{adminPassword:password,newPassword},oldSession);
  await action(resetPath,403,'POST',{adminPassword:'incorrect',newPassword},admin);
  await action(resetPath,400,'POST',{adminPassword:password,newPassword:'short'},admin);
  const adminId=(await request('/auth/me',200,{headers:admin})).user.id;
  await action('/admin/members/'+adminId+'/reset-password',404,'POST',{adminPassword:password,newPassword},admin);
  await action(resetPath,200,'POST',{adminPassword:password,newPassword},admin);
  await request('/auth/me',401,{headers:oldSession});
  await action('/auth/recover',403,'POST',{code:oldRecovery,password});
  await action('/auth/login',401,'POST',{username:'reset-fixture',password});
  const resetSession=customer((await action('/auth/login',200,'POST',{username:'reset-fixture',password:newPassword})).session);
  assert.equal((await request('/auth/me',200,{headers:resetSession})).user.id,resetTarget.id);
  const audit=(await request('/admin/members/'+resetTarget.id+'/audit',200,{headers:admin})).audit;
  assert.deepEqual(audit[0].changes,{action:'password_reset'});
  assert(!JSON.stringify(audit).includes(newPassword));
  console.log('v4.64 reset: admin reauth, customer-only, password hashed, old sessions/recovery invalid, audit redacted');
} finally {
  console.error=originalError;
  globalThis.fetch=originalFetch;
  db.close();
}
