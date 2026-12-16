const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {generateKeyPairSync,sign,createHash,webcrypto}=require('node:crypto');
const src=fs.readFileSync(require('node:path').join(__dirname,'../js/app.js'),'utf8');
const code=src.slice(src.indexOf('  function samePaidPass('),src.indexOf('  /* ════════ EMAIL MODAL'));
const demo=src.slice(src.indexOf('  async function redeemCode()'),src.indexOf('  /* ════════ SHARE',src.indexOf('  async function redeemCode()')));
const policy=src.slice(src.indexOf('  function checkAccess()'),src.indexOf('  function getFreeUsed()'));
const now=Math.floor(Date.now()/1000),expires=new Date((now+86400*20)*1000).toISOString(),token='b'.repeat(24),email='ada@example.test',secret='a'.repeat(64);
const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
function signed(app,identity,patch={}){
 const h=Buffer.from(JSON.stringify({alg:'ES256',typ:'JWT',kid:'pass-v1'})).toString('base64url');
 const p=Buffer.from(JSON.stringify({iss:'editoby-api',aud:app,tier:'plus',iat:now-1,exp:now+86400*20,offlineUntil:now+86400*6,sub:createHash('sha256').update(JSON.stringify(identity)).digest('hex'),...(app==='demo'?{scope:'mea'}:{}),...patch})).toString('base64url');
 return h+'.'+p+'.'+sign('sha256',Buffer.from(h+'.'+p),{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
}
function fixture({answers=[],strict=false,fail=''}={}){
 const store=new Map(),calls=[];
 const cx={Date,TextEncoder,TextDecoder,Uint8Array,atob,crypto:webcrypto,AbortSignal,API_BASE:'https://api.test',SK:{access:'access',tier:'tier',class:'class'},SK_SNAP_TOKEN:'snap',SK_SNAPS:'balance',S:{currentUser:'Ada'},E:{accessCodeInput:{value:'TEST'}},renderPlanBadge(){},refreshUpgradeBar(){},alert(){},showInfoToast(){},window:{prompt:()=> 'MEA-receipt'},getEmailViaModal:async()=>email,showConfirmModal:async()=>true,
 loadSafe:(k,d=null)=>store.get(k)??d,saveSafe:(k,v)=>{if(k!==fail)store.set(k,v)},snapToken:()=>store.get('snap'),setSnapPass:(t,n)=>{if(fail!=='snap')store.set('snap',t);store.set('balance',{n});},
 fetch:async(url,o)=>{calls.push(JSON.parse(o.body));let a=answers.shift();if(typeof a==='function')a=await a();if(!a)throw Error('offline');return {ok:a.ok??true,status:a.status??200,json:async()=>a.data};}};
 vm.createContext(cx);vm.runInContext('const PASS_PUBLIC_KEY_JWK='+JSON.stringify(publicKey.export({format:'jwk'}))+'; const SIGNED_MEA_ACCESS_REQUIRED='+strict+'; let verifiedOfflinePass=null,passStatusGeneration=0,meaLinkBusy=false,meaCheckoutBusy=false,meaDemoBusy=false;\n'+code+'\n'+demo+'\n'+policy,cx);
 return {cx,store,calls};
}
const grant={expires,tier:'plus',snapToken:token,snapsLeft:50};
test('paid access uses exact server date and token, not browser duration; retry does not extend',()=>{
 const x=fixture();assert.equal(x.cx.applyMeaEntitlement(grant,'paid',email),true);assert.equal(x.cx.applyMeaEntitlement(grant,'paid',email),true);
 assert.equal(x.store.get('access').expires,expires);assert.equal(x.store.get('balance').n,50);assert.equal(x.cx.meaPassForApi().email,email);
 assert.equal(x.cx.applyMeaEntitlement({...grant,expires:undefined},'paid',email),false);
 assert.equal(x.cx.applyMeaEntitlement({...grant,tier:'jamb'},'paid',email),false);
});
test('school rejoin cannot extend expiry; school credentials never include PIN',()=>{
 const x=fixture(),seat={classCode:'C-TEST',name:'Ada'};x.store.set('class',{...seat,pin:'1234'});
 assert.equal(x.cx.applyMeaEntitlement(grant,'school',seat),true);assert.equal(x.cx.applyMeaEntitlement(grant,'school',seat),true);
 assert.equal(x.store.get('access').expires,expires);assert.equal(x.cx.meaPassForApi().app,'school');assert.equal(x.cx.meaPassForApi().pin,undefined);
 x.store.set('class',{classCode:'C-OTHER',name:'Ada'});assert.equal(x.cx.meaPassForApi(),undefined);assert.equal(x.cx.checkAccess(),false);
});
test('active paid pass survives school or demo and failed credential writes do not grant access',()=>{
 const x=fixture();x.cx.applyMeaEntitlement(grant,'paid',email);x.cx.applyMeaEntitlement({...grant,snapToken:'z'.repeat(24)},'demo',secret);assert.equal(x.cx.meaPassForApi().snapToken,token);
 const y=fixture({fail:'mea-paid-pass-credentials-v1'});assert.equal(y.cx.applyMeaEntitlement(grant,'paid',email),false);assert.equal(y.store.get('access')??null,null);
});
test('demo retry reuses secret and rejects a legacy days-only result',async()=>{
 const x=fixture({answers:[null,{data:{...grant,ok:true,demoEntitlement:true}}]});await x.cx.redeemCode();await x.cx.redeemCode();
 assert.equal(x.calls[0].demoCredential,x.calls[1].demoCredential);assert.equal(x.calls[1].app,'mea');assert.equal(x.cx.meaPassForApi().app,'demo');
 const y=fixture({answers:[{data:{ok:true,days:7,tier:'plus'}}]});await y.cx.redeemCode();assert.equal(y.store.get('access'),undefined);
});
test('strict pilot validates MEA signature, rejects JAMB demo and token swaps',async()=>{
 const x=fixture({strict:true});x.cx.applyMeaEntitlement(grant,'paid',email);assert.equal(x.cx.checkAccess(),false);
 x.store.set('mea-offline-pass-v1',signed('mea',['mea',email,token]));await x.cx.restoreCachedMeaPass();assert.equal(x.cx.checkAccess(),true);
 x.store.set('snap','z'.repeat(24));assert.equal(x.cx.checkAccess(),false);
 const d=fixture({strict:true});d.cx.applyMeaEntitlement(grant,'demo',secret);d.store.set('mea-offline-pass-v1',signed('demo',['demo','jamb',secret,token],{scope:'jamb'}));await d.cx.restoreCachedMeaPass();assert.equal(d.cx.checkAccess(),false);
 d.store.set('mea-offline-pass-v1',signed('demo',['demo','mea',secret,token]));await d.cx.restoreCachedMeaPass();assert.equal(d.cx.checkAccess(),true);
});
test('payment callback refuses mismatched server payer proof and accepts confirmed binding',async()=>{
 const x=fixture({answers:[{data:{...grant,verified:true}},{ok:false,status:401,data:{active:false}}]});assert.equal(await x.cx.verifyAndGrant('MEA-test',email,'Ada'),false);
 const y=fixture({answers:[{data:{...grant,verified:true}},{data:{active:true,tier:'plus',expires}}]});assert.equal(await y.cx.verifyAndGrant('MEA-test',email,'Ada'),true);assert.equal(y.cx.meaPassForApi().email,email);
});
test('preview flags remain off',()=>{assert.match(src,/const SIGNED_MEA_ACCESS_REQUIRED = false;/);assert.match(src,/const MEA_CHECKOUT_ENABLED = false;/);assert.match(src,/const PASS_PUBLIC_KEY_JWK = null;/);});

test('MEA restore keeps retry id on interruption, validates application and exact payer proof',async()=>{
 const data={...grant,app:'mea',restored:true,paidAt:new Date(Date.now()-1000).toISOString()};
 const status={active:true,tier:'plus',expires};
 const x=fixture({answers:[null,{data},{data:status}]});await x.cx.restoreMeaPurchase();await x.cx.restoreMeaPurchase();
 assert.equal(x.calls[0].restoreId,x.calls[1].restoreId);assert.equal(x.calls[1].app,'mea');assert.equal(x.cx.meaPassForApi().email,email);
 const y=fixture({answers:[{data:{...data,app:'jamb'}}]});await y.cx.restoreMeaPurchase();assert.equal(y.store.has('access'),false);assert.equal(y.calls.length,1);
});
test('MEA rejects future retry timestamps and storage/profile changes before granting',async()=>{
 const data={...grant,app:'mea',restored:true,paidAt:new Date(Date.now()-1000).toISOString()};
 let x;x=fixture({answers:[()=>{x.cx.S.currentUser='Other';return {data}}]});
 x.store.set('mea-pending-restore-v1',{email,reference:'MEA-receipt',createdAt:Date.now()+60000,id:secret});
 await x.cx.restoreMeaPurchase();assert.notEqual(x.calls[0].restoreId,secret);assert.equal(x.store.has('access'),false);
 const y=fixture({fail:'mea-pending-restore-v1'});await y.cx.restoreMeaPurchase();assert.equal(y.calls.length,0);
});
