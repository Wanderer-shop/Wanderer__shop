const roomFields = 'r.id,r.member_id,r.order_id,r.closed,r.customer_read,r.admin_read,r.updated_at,u.name,g.display_name AS guest_name';
const roomJoins = 'LEFT JOIN users u ON u.id=r.member_id LEFT JOIN chat_guest_profiles g ON g.room_id=r.id';

export async function chatRoute(shop, r, url, path, {respond,err,hash,validateSlipImage}) {
  const db=shop.db, method=r.method;
  const adminPath=path.startsWith('/admin/chat');
  if (adminPath) await shop.admin(r);
  const settings=await db.prepare('SELECT enabled,welcome,offline,sound,online_until FROM chat_settings WHERE id=1').first();
  const status=()=>({enabled:Boolean(settings.enabled),welcome:settings.welcome,offline:settings.offline,online:settings.enabled===1&&settings.online_until>Date.now()});
  if (path==='/chat/status'&&method==='GET') return respond(status());

  if (path==='/admin/chat/settings') {
    if (method==='GET') return respond({...status(),sound:Boolean(settings.sound)});
    if (method==='PUT') {
      const {enabled,welcome,offline,sound}=await shop.body(r);
      if (typeof enabled!=='boolean'||typeof sound!=='boolean'||typeof welcome!=='string'||typeof offline!=='string'||welcome.length>500||offline.length>500)
        err('การตั้งค่าแชทไม่ถูกต้อง');
      await db.prepare('UPDATE chat_settings SET enabled=?,welcome=?,offline=?,sound=?,online_until=0 WHERE id=1')
        .bind(Number(enabled),welcome.trim(),offline.trim(),Number(sound)).run();
      return respond({ok:true});
    }
  }
  if (path==='/admin/chat/heartbeat'&&method==='POST') {
    await db.prepare('UPDATE chat_settings SET online_until=? WHERE id=1 AND enabled=1').bind(Date.now()+45000).run();
    return respond({ok:true});
  }
  if (path==='/admin/chat/rooms'&&method==='GET') {
    const q=(url.searchParams.get('q')||'').trim().slice(0,120).toLowerCase();
    const member=url.searchParams.get('member')||'';
    const kind=url.searchParams.get('kind')||'';
    const unread=url.searchParams.get('unread')==='1';
    const page=Math.min(100000,Math.max(0,parseInt(url.searchParams.get('page'),10)||0));
    const rows=await db.prepare(`SELECT ${roomFields},
      CASE WHEN latest.body<>'' THEN substr(latest.body,1,160) WHEN latest.image IS NOT NULL THEN 'ส่งรูปภาพ' END AS latest_text,
      latest.created_at AS latest_at, latest.sender AS latest_sender,
      (SELECT COUNT(*) FROM chat_messages m WHERE m.room_id=r.id AND m.sender='customer' AND m.id>r.admin_read) AS unread
      FROM chat_rooms r ${roomJoins}
      LEFT JOIN chat_messages latest ON latest.id=(SELECT m.id FROM chat_messages m WHERE m.room_id=r.id ORDER BY m.id DESC LIMIT 1)
      WHERE (?='' OR r.member_id=?) AND (?='' OR (?='member' AND r.member_id IS NOT NULL) OR (?='guest' AND r.member_id IS NULL))
      AND (?=0 OR EXISTS(SELECT 1 FROM chat_messages m WHERE m.room_id=r.id AND m.sender='customer' AND m.id>r.admin_read))
      AND (instr(lower(r.id),?)>0 OR instr(lower(COALESCE(r.order_id,'')),?)>0 OR instr(lower(COALESCE(u.name,'')),?)>0 OR instr(lower(COALESCE(u.email,'')),?)>0 OR instr(lower(COALESCE(g.display_name,'')),?)>0)
      ORDER BY r.updated_at DESC,latest.id DESC,r.id DESC LIMIT 21 OFFSET ?`).bind(member,member,kind,kind,kind,Number(unread),q,q,q,q,q,page*20).all();
    return respond({rooms:rows.results.slice(0,20),hasNext:rows.results.length>20});
  }

  let user=null, guestHash=null;
  if (!adminPath) {
    if (r.headers.has('X-Customer-JWT') || r.headers.has('Authorization')) {
      user=await shop.user(r);
      if (user.role!=='customer') err('ใช้บัญชีลูกค้าเพื่อเปิดแชท',403);
    } else {
      const guest=r.headers.get('X-Chat-Guest')||'';
      if (!/^[a-f0-9]{64}$/.test(guest)) err('กรุณาเปิดแชทจากเบราว์เซอร์เดิม',401);
      guestHash=await hash(guest);
    }
  }
  if (path==='/chat/room'&&method==='POST') {
    const data=guestHash&&r.body ? await shop.body(r,4000) : {};
    const guestName=typeof data?.guestName==='string' ? data.guestName.trim() : '';
    if (guestName.length>60||(/[\x00-\x1f\x7f]/.test(guestName))) err('ชื่อที่แสดงไม่ถูกต้อง');
    const find=()=>db.prepare('SELECT r.id,g.display_name AS guest_name FROM chat_rooms r LEFT JOIN chat_guest_profiles g ON g.room_id=r.id WHERE r.member_id=? OR r.guest_hash=?').bind(user?.id||null,guestHash).first();
    const withName=async room=>{
      if (guestName&&!room.guest_name) {
        await db.prepare('INSERT OR IGNORE INTO chat_guest_profiles(room_id,display_name) VALUES(?,?)').bind(room.id,guestName).run();
        return find();
      }
      return room;
    };
    const existing=await find();
    if (existing) return respond(await withName(existing));
    if (!settings.enabled) err('ร้านปิดระบบแชท',403);
    await db.prepare('INSERT OR IGNORE INTO chat_rooms(id,member_id,guest_hash) SELECT ?,?,? FROM chat_settings WHERE id=1 AND enabled=1')
      .bind(crypto.randomUUID(),user?.id||null,guestHash).run();
    const room=await find();
    if (!room) err('ร้านปิดระบบแชท',403);
    return respond(await withName(room),201);
  }

  const match=path.match(/^\/(?:admin\/)?chat\/rooms\/([a-f0-9-]{36})(?:\/(messages|read|order))?$/);
  if (!match) err('ไม่พบรายการ',404);
  const [,id,action]=match;
  const room=await db.prepare('SELECT '+roomFields+' FROM chat_rooms r '+roomJoins+' WHERE r.id=? AND (?=1 OR r.member_id=? OR r.guest_hash=?)')
    .bind(id,Number(adminPath),user?.id||null,guestHash).first();
  if (!room) err('ไม่พบการสนทนา',404);
  const reader=adminPath?'admin_read':'customer_read';
  const sender=adminPath?'admin':'customer';
  const peer=adminPath?'customer':'admin';
  if (action==='messages'&&method==='GET') {
    const after=Math.max(0,Number.parseInt(url.searchParams.get('after'),10)||0);
    const before=Math.max(0,Number.parseInt(url.searchParams.get('before'),10)||0);
    const select='SELECT id,sender,body,image,created_at FROM chat_messages WHERE room_id=?';
    const rows=await db.prepare(after ? select+' AND id>? ORDER BY id LIMIT 20'
      : select+' AND (?=0 OR id<?) ORDER BY id DESC LIMIT 21').bind(...(after?[id,after]:[id,before,before])).all();
    const unread=await db.prepare('SELECT COUNT(*) AS count FROM chat_messages WHERE room_id=? AND sender=? AND id>?').bind(id,peer,room[reader]).first();
    return respond({messages:after?rows.results:rows.results.slice(0,20).reverse(),hasOlder:!after&&rows.results.length>20,unread:unread.count,room,...status()});
  }
  if (action==='messages'&&method==='POST') {
    const data=await shop.body(r,370000);
    const body=typeof data.text==='string'?data.text.trim():'';
    const image=data.image||null;
    const requestId=data.requestId??null;
    if(requestId!==null&&(typeof requestId!=='string'||! /^[a-f0-9-]{36}$/.test(requestId))) err('รหัสข้อความไม่ถูกต้อง');
    if ((!body&&!image)||body.length>2000) err('กรุณาใส่ข้อความไม่เกิน 2,000 ตัวอักษร หรือแนบรูป');
    if (image) validateSlipImage(image);
    const changes=await db.batch([
      db.prepare(`INSERT OR IGNORE INTO chat_messages(room_id,sender,body,image,request_id)
        SELECT r.id,?,?,?,? FROM chat_rooms r JOIN chat_settings s ON s.id=1
        WHERE r.id=? AND r.closed=0 AND s.enabled=1`).bind(sender,body,image,requestId,id),
      db.prepare('UPDATE chat_rooms SET updated_at=CURRENT_TIMESTAMP WHERE id=? AND changes()=1').bind(id)
    ]);
    if (!changes[0].meta.changes) {
      const prior=requestId&&await db.prepare('SELECT id FROM chat_messages WHERE room_id=? AND sender=? AND request_id=?').bind(id,sender,requestId).first();
      if(prior) return respond({ok:true},201);
      err('การสนทนาหรือระบบแชทปิดอยู่',409);
    }
    return respond({ok:true},201);
  }
  if (action==='read'&&method==='POST') {
    const {through}=await shop.body(r);
    if (!Number.isSafeInteger(through)||through<1) err('ตำแหน่งข้อความไม่ถูกต้อง');
    await db.prepare(`UPDATE chat_rooms SET ${reader}=MAX(${reader},?) WHERE id=? AND EXISTS(SELECT 1 FROM chat_messages WHERE room_id=? AND id=?)`)
      .bind(through,id,id,through).run();
    const unread=await db.prepare(`SELECT COUNT(*) AS count FROM chat_messages m JOIN chat_rooms r ON r.id=m.room_id
      WHERE m.room_id=? AND m.sender=? AND m.id>r.${reader}`).bind(id,peer).first();
    return respond({ok:true,unread:unread.count});
  }
  if (action==='order'&&method==='PUT'&&!adminPath) {
    const {orderId,orderToken}=await shop.body(r);
    const row=await db.prepare("SELECT id FROM orders WHERE id=? AND (user_id=? OR (user_id IS NULL AND ? IS NOT NULL AND json_extract(payload,'$.token')=?))")
      .bind(String(orderId||''),user?.id||null,guestHash,typeof orderToken==='string'&&/^[a-f0-9]{64}$/.test(orderToken)?orderToken:null).first();
    if (!row) err('ไม่พบออเดอร์ที่คุณมีสิทธิ์',404);
    await db.prepare('UPDATE chat_rooms SET order_id=? WHERE id=?').bind(row.id,id).run();
    return respond({ok:true});
  }
  if (!action&&method==='PATCH'&&adminPath) {
    const {closed}=await shop.body(r);
    if (typeof closed!=='boolean') err('สถานะการสนทนาไม่ถูกต้อง');
    await db.prepare('UPDATE chat_rooms SET closed=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').bind(Number(closed),id).run();
    return respond({ok:true});
  }
  err('ไม่พบรายการ',404);
}
