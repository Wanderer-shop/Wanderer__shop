import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {resolve} from 'node:path';

const executable=process.argv[2];
assert(executable,'Pass the path to Chrome or Edge, or use webkit');
const checkoutOnly=process.env.WANDERER_CHECKOUT_ONLY==='1';
const artifacts=resolve('.wrangler/phase1-browser');
await mkdir(artifacts,{recursive:true});
const tailwind=await readFile('.wrangler/phase1-tailwind.js');
const source=await readFile(new URL('../index.html',import.meta.url),'utf8');
const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jZwQAAAAASUVORK5CYII=';
const logoFixture=image+'" data-audit-marker="unexpected';
const catalog={
  categories:[{id:'fixture-category',name:'หมวดทดสอบ'}],
  apps:[{id:'fixture-app',categoryId:'fixture-category',name:'แอปทดสอบ',iconUrl:image}],
  packages:[{id:'fixture-package',appId:'fixture-app',name:'แพ็กเกจทดสอบ',price:42,inStock:true}],
  settings:{manualStatus:'ONLINE',autoSchedule:false,workerNotifyUrl:'',sheetBackupUrl:'',sheetAppsScriptUrl:''}
};
const member={id:'fixture-member',$id:'fixture-member',name:'สมาชิกทดสอบ',role:'customer'};
const responses={
  '/api/catalog':{payload:catalog},
  '/api/app-terms':{terms:{text:'ข้อตกลงทดสอบ'}},
  '/api/chat/status':{enabled:true,online:true},
  '/api/chat/room':{id:'fixture-room'},
  '/api/admin/members':{members:[],total:0,overview:{total:0,active:0,suspended:0,ordered:0}},
  '/api/orders':{orders:[]},
  '/api/orders/fixture-order':{order:{id:'fixture-order',slipImg:image,slipExtraImages:[image,image]}},
  '/api/faq':{items:[]},
  '/api/reviews':{reviews:[]},
  '/api/customer/orders':{orders:[]},
  '/api/auth/login':{user:member,session:'fixture-member-session'},
  '/api/auth/logout':{ok:true},
  '/api/visits':{count:0}
};
const orders=new Map();
let directBackupCalls=0;
let messages=[];
const server=createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  if(pathname==='/unexpected-browser-backup')directBackupCalls++;
  if(pathname==='/'){
    res.writeHead(200,{
      'Content-Type':'text/html; charset=utf-8',
      'Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-src 'none'; form-action 'none'"
    });
    return res.end(source.replace('https://cdn.tailwindcss.com','/tailwind.js')
      .replace(/const CENTRAL_API_URL\s*=\s*'[^']+';/,"const CENTRAL_API_URL = location.origin+'/api';"));
  }
  if(pathname==='/tailwind.js'){
    res.writeHead(200,{'Content-Type':'text/javascript'});
    return res.end(tailwind);
  }
  let body=responses[pathname];
  if(pathname==='/api/auth/me'){
    if(req.headers.authorization==='Bearer fixture-admin')body={user:{id:'fixture-admin',name:'Fixture Admin',role:'admin'}};
    if(req.headers['x-customer-jwt']==='fixture-member-session')body={user:member};
  }
  if(pathname==='/api/chat/room'&&req.method==='POST')messages=[];
  if(pathname==='/api/chat/rooms/fixture-room/messages'){
    if(req.method==='POST'){
      const chunks=[];
      for await(const chunk of req)chunks.push(chunk);
      const {text}=JSON.parse(Buffer.concat(chunks));
      messages.push({id:messages.length+1,body:text,sender:'customer',created_at:new Date().toISOString()});
    }
    body={room:{closed:0},messages,unread:0,enabled:true,online:true};
  }
  if(pathname==='/api/orders'&&req.method==='POST'){
    const chunks=[];
    for await(const chunk of req)chunks.push(chunk);
    const {order,token}=JSON.parse(Buffer.concat(chunks));
    const lineOrder=order.paymentMethod==='LINE OA';
    if(order.total!==42||(!lineOrder&&(!order.slipImg||order.slipExtraImages.length!==2))||!/^[a-f0-9]{64}$/.test(token)){
      res.writeHead(400,{'Content-Type':'application/json'});
      return res.end(JSON.stringify({error:'Mock checkout payload rejected'}));
    }
    const {slipImg,slipExtraImages,customerRequirements,...customerView}=order;
    body={order:customerView,created:true};
    orders.set('/api/orders/'+order.id,body);
  }
  body??=orders.get(pathname);
  res.writeHead(body?200:404,{'Content-Type':'application/json'});
  res.end(JSON.stringify(body||{error:'Fixture route unavailable'}));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const profile=resolve(artifacts,'chrome-'+process.pid);
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let socket;
let chrome;
let webkitBrowser;
async function openChromium(){
  chrome=spawn(executable,['--headless=new','--disable-background-networking','--disable-extensions',
    '--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
  let port;
  for(let attempt=0;attempt<100&&!port;attempt++){
    await pause(100);
    port=await readFile(resolve(profile,'DevToolsActivePort'),'utf8').then(s=>s.split('\n')[0],()=>null);
  }
  assert(port,'Could not start Chromium DevTools');
  const [target]=await fetch('http://127.0.0.1:'+port+'/json/list').then(r=>r.json());
  socket=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{
    socket.addEventListener('open',resolve,{once:true});
    socket.addEventListener('error',reject,{once:true});
  });
  let sequence=0;
  const replies=new Map();
  socket.addEventListener('message',event=>{
    const reply=JSON.parse(event.data);
    replies.get(reply.id)?.(reply);
  });
  const call=(method,params={})=>new Promise((resolve,reject)=>{
    const id=++sequence;
    const timer=setTimeout(()=>{replies.delete(id);reject(new Error(method+' timed out'));},10000);
    replies.set(id,reply=>{
      clearTimeout(timer);
      replies.delete(id);
      if(reply.error)reject(new Error(JSON.stringify(reply.error)));
      else resolve(reply.result);
    });
    socket.send(JSON.stringify({id,method,params}));
  });
  return {
    async evaluate(expression){
      const result=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
      if(result.exceptionDetails)throw new Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
      return result.result.value;
    },
    async resize(width,height,touch){
      await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      await call('Emulation.setTouchEmulationEnabled',{enabled:touch});
    },
    navigate:url=>call('Page.navigate',{url}),
    escape:()=>call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27}),
    screenshot:async()=>Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64')
  };
}
async function openWebKit(){
  const {webkit}=await import('../.wrangler/phase1-browser/node_modules/playwright/index.mjs');
  webkitBrowser=await webkit.launch();
  const page=await webkitBrowser.newPage({hasTouch:true});
  return {
    evaluate:expression=>page.evaluate(expression),
    resize:(width,height)=>page.setViewportSize({width,height}),
    navigate:url=>page.goto(url),
    escape:()=>page.keyboard.press('Escape'),
    screenshot:()=>page.screenshot()
  };
}
try {
  const browser=await (executable==='webkit'?openWebKit():openChromium());
  const {evaluate}=browser;
  const ready=async condition=>{
    for(let attempt=0;attempt<20;attempt++){
      if(await evaluate(condition))return;
      await pause(100);
    }
    throw new Error('Timed out: '+condition);
  };
  const visible=id=>`Boolean(document.getElementById('${id}')?.getClientRects().length)`;
  const sizes=[[1280,800],[1440,900],[1920,1080],[768,1024],[820,1180],[1024,1366],
    [320,568],[375,667],[390,844],[430,932]].filter(([width])=>!process.argv[3]||width===Number(process.argv[3]));
  assert(sizes.length,'Unknown viewport width');
  const failures=[];
  let passed=0;
  for(const [designWidth,designHeight] of sizes){
    for(const landscape of [false,true]){
      const width=designWidth;
      const height=landscape?Math.min(designHeight,Math.round(width*0.7)):Math.max(designHeight,Math.round(width*1.3));
      const label=`${designWidth} ${landscape?'landscape':'portrait'} ${width}x${height}`;
      await browser.resize(width,height,designWidth<=1024);
      await browser.navigate(base+'/?viewport='+encodeURIComponent(label));
      await ready("typeof navigateTo==='function' && document.readyState==='complete' && appState.apps.some(a=>a.id==='fixture-app')");
      if(checkoutOnly)await evaluate('appState.cart=[]; appState.pendingCustomerRequirements={}; updateCartBadge()');
      const check=async(id,condition='true')=>{
        await ready(visible(id)+' && ('+condition+')');
        const geometry=await evaluate(`(() => {
          const box=document.getElementById('${id}').getBoundingClientRect();
          return {left:box.left,right:box.right,viewport:innerWidth,page:document.documentElement.scrollWidth};
        })()`);
        assert(geometry.left>=-1&&geometry.right<=geometry.viewport+1&&geometry.page<=geometry.viewport+1,JSON.stringify(geometry));
        if(designWidth===390&&!landscape){
          await writeFile(resolve(artifacts,(executable==='webkit'?'webkit-':'')+id+'.png'),await browser.screenshot());
        }
      };
      const steps=[
        ['home',async()=>check('viewHome')],
        ['packages',async()=>{
          await evaluate(`appState.apps.find(a=>a.id==='fixture-app').iconUrl=${JSON.stringify(logoFixture)}; navigateTo('app-detail','fixture-app')`);
          await check('viewAppDetail',"document.querySelector('#packagesListGrid button') && !document.querySelector('#appDetailLogo [data-audit-marker]')");
        }],
        ['terms',async()=>{
          await evaluate("document.getElementById('ws446TermsButton').click()");
          await check('ws446TermsDialog',"document.getElementById('ws446TermsContent').textContent.includes('ข้อตกลงทดสอบ')");
          await browser.escape();
          await ready("!document.getElementById('ws446TermsDialog').open");
        }],
        ['cart',async()=>{
          await evaluate("addToCart('fixture-package'); openCartDrawer()");
          await check('cartDrawer',"document.getElementById('cartDrawerTotal').textContent.includes('42')");
        }],
        ['payment',async()=>{
          await evaluate("appState.settings.sheetBackupUrl=location.origin+'/unexpected-browser-backup'");
          await evaluate('proceedToPaymentModal()');
          await check('paymentModal',"document.getElementById('slipFileInput3').type==='file'");
          await evaluate(`(async()=>{
            const bytes=Uint8Array.from(atob(${JSON.stringify(image.split(',')[1])}),ch=>ch.charCodeAt(0));
            const transfer=new DataTransfer();
            transfer.items.add(new File([bytes],'fixture.png',{type:'image/png'}));
            for(const id of ['slipFileInput','slipFileInput2','slipFileInput3'])document.getElementById(id).files=transfer.files;
            await handleSlipSubmit({preventDefault(){},target:document.getElementById('slipFileInput').form});
          })()`);
          await check('viewOrderTracking',"document.getElementById('trackOrderIdInput').value.length>0");
          assert.equal(directBackupCalls,0);
        }],
        ...(checkoutOnly?[['line-order',async()=>{
          await evaluate("addToCart('fixture-package'); copyToClipboard=async()=>true; createLineOrderFromCart()");
          await check('lineOrderCopiedPopup',"appState.orders[0].source==='LINE_OA'");
          assert.equal(directBackupCalls,0);
        }]]:[]),
        ['member-login',async()=>{
          await evaluate('openLoginModal()');
          await check('loginModal',visible('customerLoginForm'));
          await evaluate(`(async()=>{
            document.getElementById('custLoginUser').value='fixture-member';
            document.getElementById('custLoginPass').value='synthetic-password';
            await handleCustomerLogin({preventDefault(){}});
          })()`);
          await check('viewCustomerProfile',"document.getElementById('customerProfileName').textContent==='สมาชิกทดสอบ'");
        }],
        ['live-chat',async()=>{
          await evaluate("document.getElementById('shopChatLauncher').click()");
          await check('shopChatPanel',"document.querySelector('#shopChatRoom textarea')");
          await evaluate(`(() => {
            const field=document.querySelector('#shopChatRoom textarea');
            field.value='ข้อความทดสอบ';
            field.dispatchEvent(new Event('input',{bubbles:true}));
            field.form.requestSubmit();
          })()`);
          await ready("document.getElementById('shopChatRoom').textContent.includes('ข้อความทดสอบ')");
          await evaluate("document.getElementById('shopChatClose').click(); customerLogout()");
        }],
        ['admin-sidebar',async()=>{
          await evaluate("appState.isAdminLoggedIn=true; sessionStorage.setItem('wanderer_admin_session','fixture-admin'); navigateTo('admin')");
          await check('ws429Sidebar');
        }],
        ['admin-members',async()=>{
          await evaluate("document.getElementById('adminTabBtn-members').click()");
          await check('adminTab-members',visible('memberSearch'));
        }],
        ['admin-slip',async()=>{
          await evaluate("openAdminSlipModal('fixture-order')");
          await check('adminSlipScroll',"document.querySelectorAll('#adminSlipGallery img').length===3 && document.getElementById('adminSlipScroll').scrollHeight>0");
        }]
      ];
      for(const [name,step] of steps){
        if(checkoutOnly&&!['cart','payment','line-order'].includes(name))continue;
        try {await step(); passed++;}
        catch(error){
          const failure=label+' '+name+' '+error.message;
          failures.push(failure);
          console.error(failure);
        }
      }
      console.log(label+' completed');
    }
  }
  console.log(`${passed} browser checks passed, ${failures.length} failed`);
  assert.equal(failures.length,0);
} finally {
  socket?.close();
  chrome?.kill();
  await webkitBrowser?.close();
  server.close();
}
