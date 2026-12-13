const memberFields = 'u.id,u.email,u.name,COALESCE(p.registered_at,u.created_at) AS registered_at,p.last_login_at,COALESCE(p.suspended,0) AS suspended';
const memberSource = "FROM users u LEFT JOIN member_profiles p ON p.user_id=u.id WHERE u.role='customer'";
const paidCents = "CASE WHEN json_extract(o.payload,'$.status') IN ('READY_FOR_DELIVERY','COMPLETED') THEN ROUND(json_extract(o.payload,'$.total')*100) ELSE 0 END";
const memberSort = {
  newest: 'registered_at IS NULL, datetime(registered_at) DESC, id',
  oldest: 'registered_at IS NULL, datetime(registered_at) ASC, id',
  name: 'name COLLATE NOCASE, email, id',
  spend: 'paid_cents DESC, id'
};

export function memberUsername(loginKey) {
  return loginKey.replace(/@members\.wanderer\.invalid$/, '');
}

function memberView(row) {
  return {
    id: row.id,
    username: memberUsername(row.email),
    name: row.name,
    registeredAt: row.registered_at || row.created_at || null,
    lastLoginAt: row.last_login_at || null,
    suspended: Boolean(row.suspended),
    ...(row.order_count===undefined?{}:{orderCount:row.order_count,totalPaid:row.paid_cents/100})
  };
}

export async function memberRoute(shop, r, url, path, {respond, err, hash, passwordHash, safeCompare}) {
  const db = shop.db;
  const method = r.method;
  if (path === '/auth/recovery-code' && method === 'POST') {
    const user = await shop.user(r);
    if (user.role !== 'customer') err('ใช้ได้เฉพาะบัญชีสมาชิก', 403);
    const {password} = await shop.body(r);
    const row = await db.prepare('SELECT salt,password_hash FROM users WHERE id=?').bind(user.id).first();
    if (typeof password !== 'string' || password.length > 128 ||
        !safeCompare(await passwordHash(password, row.salt),row.password_hash)) err('รหัสผ่านไม่ถูกต้อง', 403);
    const code = crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
    const saved=await db.prepare(`INSERT INTO member_recovery(user_id,code_hash)
      SELECT id,? FROM users WHERE id=? AND password_hash=? AND NOT EXISTS(SELECT 1 FROM member_profiles WHERE user_id=users.id AND suspended=1)
      ON CONFLICT(user_id) DO UPDATE SET code_hash=excluded.code_hash`).bind(await hash(code),user.id,row.password_hash).run();
    if(!saved.meta.changes) err('บัญชีมีการเปลี่ยนแปลง กรุณาเข้าสู่ระบบใหม่',409);
    return respond({code});
  }
  if (path === '/auth/recover' && method === 'POST') {
    const {code, password} = await shop.body(r);
    if (!/^[a-f0-9]{64}$/.test(code || '') || typeof password !== 'string' || password.length < 10 || password.length > 128)
      err('รหัสกู้คืนหรือรหัสผ่านใหม่ไม่ถูกต้อง');
    const codeHash = await hash(code);
    const salt = crypto.randomUUID();
    const validMember = 'SELECT mr.user_id FROM member_recovery mr LEFT JOIN member_profiles p ON p.user_id=mr.user_id WHERE mr.code_hash=? AND COALESCE(p.suspended,0)=0';
    const result = await db.batch([
      db.prepare('UPDATE users SET salt=?,password_hash=? WHERE id IN ('+validMember+") AND role='customer'").bind(salt, await passwordHash(password,salt), codeHash),
      db.prepare('DELETE FROM sessions WHERE user_id IN ('+validMember+')').bind(codeHash),
      db.prepare('DELETE FROM member_recovery WHERE user_id IN ('+validMember+')').bind(codeHash)
    ]);
    if (!result[0].meta.changes) err('รหัสกู้คืนไม่ถูกต้องหรือใช้ไม่ได้', 403);
    return respond({ok:true});
  }

  const admin = await shop.admin(r);
  if (path === '/admin/members' && method === 'GET') {
    const page = Math.min(100000, Math.max(0, parseInt(url.searchParams.get('page'),10) || 0));
    const q = (url.searchParams.get('q') || '').trim().slice(0,120).normalize('NFKC').toLowerCase();
    const status=url.searchParams.get('status')||'all';
    const sort=url.searchParams.get('sort')||'name';
    if(!['all','active','ordered','suspended'].includes(status)||!Object.hasOwn(memberSort,sort)) err('ตัวกรองสมาชิกไม่ถูกต้อง');
    const hasOrder='EXISTS(SELECT 1 FROM orders WHERE user_id=u.id)';
    const filter=`AND (instr(lower(u.email),?)>0 OR instr(lower(u.name),?)>0 OR instr(lower(u.id),?)>0)
      AND CASE ? WHEN 'active' THEN COALESCE(p.suspended,0)=0 WHEN 'suspended' THEN p.suspended=1
      WHEN 'ordered' THEN ${hasOrder} ELSE 1 END`;
    const candidate='SELECT '+memberFields+' '+memberSource+' '+filter;
    const withOrders=`SELECT c.*,COUNT(o.id) AS order_count,COALESCE(SUM(${paidCents}),0) AS paid_cents
      FROM candidates c LEFT JOIN orders o ON o.user_id=c.id GROUP BY c.id`;
    const rowQuery=sort==='spend'
      ? `WITH candidates AS (${candidate}) ${withOrders} ORDER BY ${memberSort[sort]} LIMIT 20 OFFSET ?`
      : `WITH candidates AS (${candidate} ORDER BY ${memberSort[sort]} LIMIT 20 OFFSET ?) ${withOrders} ORDER BY ${memberSort[sort]}`;
    const [rows, count, overview]=await db.batch([
      db.prepare(rowQuery).bind(q,q,q,status,page*20),
      db.prepare('SELECT COUNT(*) AS total '+memberSource+' '+filter).bind(q,q,q,status),
      db.prepare(`SELECT COUNT(*) AS total,COALESCE(SUM(COALESCE(p.suspended,0)=0),0) AS active,
        COALESCE(SUM(p.suspended=1),0) AS suspended,COALESCE(SUM(${hasOrder}),0) AS ordered ${memberSource}`)
    ]);
    const total=count.results[0].total;
    return respond({members:rows.results.map(memberView),total,overview:overview.results[0],hasNext:(page+1)*20<total});
  }
  const match = path.match(/^\/admin\/members\/([\w-]+)(?:\/(orders|points|audit|reset-password))?$/);
  if (!match) err('ไม่พบรายการ',404);
  const [,id,tab] = match;
  const row = await db.prepare('SELECT '+memberFields+' '+memberSource+' AND u.id=?').bind(id).first();
  if (!row) err('ไม่พบสมาชิก',404);
  if(tab==='reset-password'){
    if(method!=='POST')err('ไม่พบรายการ',404);
    const body=await shop.body(r,4000);
    const {adminPassword,newPassword}=body;
    if(typeof adminPassword!=='string'||!adminPassword||adminPassword.length>128||typeof newPassword!=='string'||newPassword.length<12||newPassword.length>128||newPassword===adminPassword)err('รหัสผ่านใหม่ต้องยาว 12–128 ตัวอักษร และไม่ใช่รหัสแอดมิน',400);
    const actor=await db.prepare("SELECT salt,password_hash FROM users WHERE id=? AND role='admin'").bind(admin.id).first();
    if(!actor||!safeCompare(await passwordHash(adminPassword,actor.salt),actor.password_hash))err('รหัสผ่านแอดมินไม่ถูกต้อง',403);
    const salt=crypto.randomUUID(),nextHash=await passwordHash(newPassword,salt);
    const result=await db.batch([
      db.prepare("UPDATE users SET salt=?,password_hash=? WHERE id=? AND role='customer' AND EXISTS(SELECT 1 FROM users WHERE id=? AND role='admin' AND password_hash=?)").bind(salt,nextHash,id,admin.id,actor.password_hash),
      db.prepare('DELETE FROM sessions WHERE user_id=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND salt=? AND password_hash=?)').bind(id,id,salt,nextHash),
      db.prepare('DELETE FROM member_recovery WHERE user_id=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND salt=? AND password_hash=?)').bind(id,id,salt,nextHash),
      db.prepare("INSERT INTO member_audit(member_id,admin_id,changes) SELECT id,?,json_object('action','password_reset') FROM users WHERE id=? AND salt=? AND password_hash=?").bind(admin.id,id,salt,nextHash)
    ]);
    if(result[0].meta?.changes!==1)err('บัญชีเปลี่ยนระหว่างดำเนินการ กรุณาลองใหม่',409);
    return respond({ok:true});
  }
  if (method === 'GET') {
    if (tab === 'orders') {
      const page=Math.min(100000, Math.max(0,parseInt(url.searchParams.get('page'),10)||0));
      const orders=await db.prepare("SELECT id,created_at,json_extract(payload,'$.status') AS status,json_extract(payload,'$.total') AS total FROM orders WHERE user_id=? ORDER BY created_at DESC,id LIMIT 21 OFFSET ?")
        .bind(id,page*20).all();
      const totals=await db.prepare(`SELECT COUNT(*) AS total,COALESCE(SUM(${paidCents}),0) AS cents FROM orders o WHERE o.user_id=?`).bind(id).first();
      return respond({orders:orders.results.slice(0,20),hasNext:orders.results.length>20,totalPaid:totals.cents/100,orderCount:totals.total});
    }
    if (tab === 'points') {
      const legacy=await db.prepare('SELECT order_id,delta,kind,description,created_at FROM point_events WHERE user_id=? ORDER BY created_at DESC LIMIT 50').bind(id).all();
      return respond({card:await shop.v2View('member:'+id),legacy:legacy.results});
    }
    if (tab === 'audit') {
      const audit=await db.prepare('SELECT admin_id,changes,created_at FROM member_audit WHERE member_id=? ORDER BY id DESC LIMIT 50').bind(id).all();
      return respond({audit:audit.results.map(entry=>({...entry,changes:JSON.parse(entry.changes)}))});
    }
    return respond({member:memberView(row)});
  }
  if (method !== 'PATCH' || tab) err('ไม่พบรายการ',404);
  const body = await shop.body(r);
  const name = typeof body.name === 'string' ? body.name.trim() : null;
  const suspended = typeof body.suspended === 'boolean' ? Number(body.suspended) : null;
  if ((name!==null&&(!name||name.length>120)) || (name===null&&suspended===null)) err('ข้อมูลแก้ไขสมาชิกไม่ถูกต้อง');
  await db.batch([
    db.prepare(`INSERT INTO member_audit(member_id,admin_id,changes)
      SELECT u.id,?,json_object('nameBefore',u.name,'nameAfter',COALESCE(?,u.name),'suspendedBefore',COALESCE(p.suspended,0),'suspendedAfter',COALESCE(?,p.suspended,0))
      FROM users u LEFT JOIN member_profiles p ON p.user_id=u.id
      WHERE u.id=? AND (u.name<>COALESCE(?,u.name) OR COALESCE(p.suspended,0)<>COALESCE(?,p.suspended,0))`).bind(admin.id,name,suspended,id,name,suspended),
    db.prepare('UPDATE users SET name=? WHERE id=? AND ? IS NOT NULL').bind(name,id,name),
    db.prepare('INSERT INTO member_profiles(user_id,suspended) SELECT ?,? WHERE ? IS NOT NULL ON CONFLICT(user_id) DO UPDATE SET suspended=excluded.suspended')
      .bind(id,suspended,suspended),
    db.prepare('DELETE FROM sessions WHERE user_id=? AND ?=1').bind(id,suspended)
  ]);
  const updated=await db.prepare('SELECT '+memberFields+' '+memberSource+' AND u.id=?').bind(id).first();
  return respond({member:memberView(updated)});
}
