// Run from a clean extraction of the actual deploy ZIP. No direct SQL or game fixtures.
// Set ML_FFA_234=1 to verify the small-FFA extension. A built source checkout can be used with ML_FRIENDS_SOURCE=1.
// Usage: ML_PLAYWRIGHT=/.../playwright/index.mjs ML_CHROMIUM=/.../chromium node /.../verify-p4-friends.mjs /.../new-output-dir
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import {setTimeout as sleep} from 'node:timers/promises';
import {writeFile,mkdir,readFile,stat} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createRequire} from 'node:module';
const {chromium}=await import(process.env.ML_PLAYWRIGHT??'playwright');
const cwd=process.cwd(),dir=resolve(process.argv[2]);
await mkdir(dir,{recursive:false});
const source=process.env.ML_FRIENDS_SOURCE==='1',smallFfa=process.env.ML_FFA_234==='1';
const onlyFour=process.env.ML_FFA_FOUR_ONLY==='1',skipTwo=onlyFour||smallFfa&&process.env.ML_FFA_SKIP_TWO==='1';
const product=source?{variant:'friends-pglite',appVersion:JSON.parse(await readFile('package.json')).version,sourceCheckout:true}:JSON.parse(await readFile('FRIENDS.json'));
assert.equal(product.variant,'friends-pglite');
const require=createRequire(resolve(cwd,'package.json'));
const {io}=require('socket.io-client');
const reserved=createServer().listen(0,'127.0.0.1');await once(reserved,'listening');
const port=reserved.address().port;await new Promise((res,rej)=>reserved.close(e=>e?rej(e):res()));
const origin='http://127.0.0.1:'+port;
let task,closed,browser,serverLog='',old,restarting=false;
const result={product,network:'loopback, Chromium via actual Socket.IO, no fixtures or patched clocks',startup:[],rooms:[],errors:[]};
const until=async(fn,label,limit=20000)=>{const then=performance.now();while(performance.now()-then<limit){if(await fn())return;await sleep(75);}throw Error('Timeout: '+label);};
async function launch(data,phase){
 const start=performance.now(),args=source?['run','start:friends']:['start'];
 task=spawn('npm',args,{cwd,env:{PATH:process.env.PATH,HOME:dir,ML_FRIENDS_DATA:join(dir,data),PORT:String(port),ML_LOOPBACK:'1'},detached:true,stdio:['ignore','pipe','pipe']});
 closed=once(task,'close');task.stdout.on('data',s=>serverLog+=s);task.stderr.on('data',s=>serverLog+=s);
 const started={phase,readyMs:null,health:null};result.startup.push(started);
 await until(async()=>{if(task.exitCode!==null)throw Error('Gateway exited: '+task.exitCode);try{const ready=await fetch(origin+'/ready',{signal:AbortSignal.timeout(2000)});return ready.ok&&(await ready.json()).ok;}catch{return false;}},'ready',120000);
 started.readyMs=Math.round(performance.now()-start);
 started.health=await fetch(origin+'/health').then(r=>r.json());assert.equal(started.health.requiredEngineRevision,40);
 if(smallFfa)assert.equal(started.health.friendsSmallFfa,true);
 assert.equal(started.health.ruleVersion,'web-v0.1.29');assert.equal(started.health.version,product.appVersion);
 console.log(phase,'ready',started.readyMs,'ms');
}
async function shutdown(){
 if(!task)return;
 if(task.exitCode===null&&task.signalCode===null)process.kill(-task.pid,'SIGTERM');
 const timeout=setTimeout(()=>{try{process.kill(-task.pid,'SIGKILL');}catch{}},25000);
 await closed;clearTimeout(timeout);task=null;
}
const button=(page,name)=>page.getByRole('button',{name,exact:typeof name==='string'});
const connected=page=>page.locator('.connection-status.connected').waitFor({state:'attached'});
const getAcks=(events,op)=>events.filter(x=>x.op===op);
const capture=(p,who,stage)=>{
 const t={ws:0,snapshot:null,events:[]};
 const read=(payload,tx,pending)=>{
  if(typeof payload!=='string')return;
  for(const frame of payload.split('\x1e')){
   const m=/^4([23])(\d*)(\[.*\])$/s.exec(frame);if(!m)continue;
   const [ev,payload]=JSON.parse(m[3]);
   if(tx&&ev==='command'&&m[2])pending.set(m[2],{op:payload.op,kind:payload.intent?.type,then:performance.now()});
   if(tx)continue;
   if(ev==='snapshot')t.snapshot=payload;
   if(m[1]==='3'&&ev?.snapshot)t.snapshot=ev.snapshot;
   if(m[1]==='3'&&pending.has(m[2])){
    const {then,...rec}=pending.get(m[2]);pending.delete(m[2]);
    t.events.push({...rec,ok:ev.ok,ms:Math.round((performance.now()-then)*10)/10});
    if(!ev.ok)result.errors.push(stage+' seat '+who+': '+rec.op+' rejected '+ev.error);
   }
  }
 };
 p.on('websocket',ws=>{
  if(!ws.url().startsWith('ws://127.0.0.1:'+port+'/socket.io/'))result.errors.push('Unexpected WS endpoint');
  const pending=new Map();
  ws.on('framereceived',({payload})=>{if(payload==='3probe')t.ws++;read(payload,false,pending);});
  ws.on('framesent',({payload})=>read(payload,true,pending));
 });
 p.on('response',async r=>{
  if(restarting&&[400,503].includes(r.status())&&new URL(r.url()).pathname==='/socket.io/'){result.unavailableDuringIntentionalRestart=(result.unavailableDuringIntentionalRestart??0)+1;return;}
  if(r.status()>=400)result.errors.push(stage+' HTTP '+r.status()+' '+new URL(r.url()).pathname);
  if(r.url().startsWith(origin+'/socket.io/')&&r.request().method()==='GET'&&!t.ws) {
   try{const body=await r.text();if(!t.ws||!t.snapshot)read(body,false,new Map());}catch{}
  }
 });
 p.on('pageerror',e=>result.errors.push('Page error: '+e.message.slice(0,180)));
 return t;
};
async function room(god,team,tag,seats=4){
 console.log('Testing',tag);
 const rule=god?'web-v0.1.29':'web-v0.1.25';
 const r={tag,rule,mode:team?'team':'ffa',seats,spectators:1,stage:'enter',actions:[]};
 result.rooms.push(r);
 const names=['小蓝','小红','小绿','小紫','小黄'].map(n=>tag+n);
 const pages=[],frames=[],snap=i=>frames[i].snapshot,phone=seats-1;
 const startNamed=async(i,p)=>{
  await p.goto(origin,{waitUntil:'domcontentloaded'});
  if(smallFfa&&i===0&&!frames[i].ws){
   await p.getByLabel('本次玩家名').waitFor();
   assert(!(await p.locator('.entry-paper').innerText()).includes('web-v'),'stats start collapsed');
   await p.locator('.ml-about summary').click();
   await p.locator('.ml-about').getByText(/web-v/).waitFor();
   await p.locator('.ml-about summary').click();
   assert(await button(p,'离线试玩').isEnabled(),'local play does not require a nickname');
   if(tag==='普通'){
    const confirm=button(p,'确认玩家名 →');
    await p.getByLabel('本次玩家名').focus();await p.keyboard.press('Tab');
    assert(await confirm.evaluate(el=>el.matches(':focus-visible')&&getComputedStyle(el).outlineStyle==='solid'),'keyboard focus visibly outlined');
    await confirm.hover();await p.mouse.down();
    assert.equal(await confirm.evaluate(el=>getComputedStyle(el).transform),'none','reduced motion avoids press movement');
    await p.mouse.move(2,2);await p.mouse.up();
    await p.emulateMedia({reducedMotion:'no-preference'});
    await confirm.hover();await p.mouse.down();
    await p.waitForFunction(el=>new DOMMatrix(getComputedStyle(el).transform==='none'?undefined:getComputedStyle(el).transform).f>0,await confirm.elementHandle());
    await p.mouse.move(2,2);await p.mouse.up();
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.screenshot({path:join(dir,'入口-精简.png')});r.controlsKeyboardAndMotion=true;
   }
  }
  await p.getByLabel('本次玩家名').fill(names[i]);await button(p,'确认玩家名 →').click();
 };
 try{
  for(let i=0;i<=seats;i++){
   const p=await browser.newPage({viewport:i===phone?{width:390,height:844}:smallFfa&&i===seats?{width:844,height:390}:{width:1380,height:900},hasTouch:i===phone||smallFfa&&i===seats,isMobile:i===phone||smallFfa&&i===seats,reducedMotion:'reduce'});
   pages.push(p);frames.push(capture(p,i,tag));p.setDefaultTimeout(13000);
   await p.route('**/*',route=>{if(new URL(route.request().url()).origin===origin)return route.continue();result.errors.push('external request');return route.abort();});
  }
  await Promise.all(pages.map((p,i)=>startNamed(i,p)));
  const host=pages[0],watch=pages[seats];
  if(smallFfa){
   const defaultCapacity=host.getByRole('radio',{name:'4 人'});
   await defaultCapacity.waitFor();
   assert(await defaultCapacity.isChecked(),'capacity defaults to four');
   if(seats<4){
    await host.getByRole('radio',{name:seats+' 人'}).check();
    await host.getByText('仅各自为战。双人同盟和神牌混选需 4 人。').waitFor();
   }
  }
  await button(host,'创建房间').click();await connected(host);
  const code=await host.locator('.room-code').innerText();assert.match(code,/^\d{4}$/);
  await until(()=>frames[0].ws>0,'host WebSocket');
  if(tag==='普通')await host.screenshot({path:join(dir,'四人大厅-精简.png')});
  if(smallFfa){
   assert.equal(await host.locator('.lobby-members>article').count(),seats,'only actual seats rendered');
   assert.equal(await host.locator('.entry-ready').innerText(),'0 / '+seats+' 已准备');
   assert(await button(host,'开始对局').isDisabled(),'empty seats cannot start');
   assert.equal(await host.locator('#start-reason').innerText(),`还差 ${seats-1} 人`);
   assert.equal(await host.locator('.room-lobby > p, .room-lobby > small').count(),0,'no standing lobby instructions');
   await button(host,'准备').click();await button(host,'取消准备').waitFor();
   assert(await button(host,'开始对局').isDisabled(),'ready host cannot start before capacity is filled');
   await button(host,'取消准备').click();await button(host,'准备').waitFor();
  }
  r.stage='mode';
  if(team){await host.locator('.lobby-actions select').selectOption('team');await host.waitForFunction(()=>document.querySelector('.lobby-actions select').value==='team');}
  const toggle=host.getByRole('switch',{name:'神牌混选'});
  if(seats<4){
   assert.equal(await toggle.count(),0,'no god switch in a small room');
   assert.equal(await host.locator('.lobby-actions select').count(),0,'no team switch in a small room');
   await host.locator('.lobby-actions').getByText('各自为战',{exact:true}).waitFor();
   assert.equal(await host.locator('.g1-lobby').count(),0,'unavailable god pool not advertised in a small lobby');
  }else{
   assert.equal(await toggle.getAttribute('aria-checked'),'false');
   if(god){await toggle.click();await host.locator('.g1-lobby[data-enabled=true]').waitFor();}
  }
  r.stage='join';
  for(let i=1;i<=seats;i++){
   const p=pages[i];await p.getByLabel('4位房间码').fill(code);
   if(smallFfa&&i===seats){
    await button(p,'加入房间 →').click();
    await button(p,'改为观战 · 可看全部手牌').waitFor();frames[i].ws=0;
    await button(p,'改为观战 · 可看全部手牌').click();
    r.fullRoomCanSpectate=true;
   }else await button(p,i===seats?'观战 · 可看全部手牌':'加入房间 →').click();
   await connected(p);
  }
  await until(()=>frames.every(f=>f.ws>0),'all browsers upgraded');
  r.webSockets=frames.length;
  await host.waitForFunction(()=>document.querySelector('.spectator-count')?.textContent==='观众 1');
  if(smallFfa){
   await host.locator('.spectator-count').click();
   const observers=host.getByRole('dialog',{name:'观战席'});
   await observers.getByText(/所有人的手牌/).waitFor();
   await observers.getByText(names[seats],{exact:false}).waitFor();
   await button(host,'关闭观战席').click();
  }
  r.stage='ready';
  for(let i=0;i<seats;i++){
   const p=pages[i];await p.waitForFunction(n=>document.querySelectorAll('.lobby-members article.ready').length===n,i);
   if(seats===4)assert.equal(await p.locator('.lobby-actions select').inputValue(),r.mode);
   if(smallFfa)assert(await button(host,'开始对局').isDisabled(),'no start until everyone prepared');
   await button(p,'准备').click();await button(p,'取消准备').waitFor();
  }
  await host.waitForFunction(n=>document.querySelectorAll('.lobby-members article.ready').length===n,seats);
  if(smallFfa)assert.equal(await host.locator('#start-reason').count(),0,'ready lobby has no blocker');
  await host.screenshot({path:join(dir,tag+'-lobby.png')});
  await button(host,'开始对局').click();
  let pickedGod=0;
  for(let i=0;i<2*seats;i++){
   r.stage='draft-'+i;
   await until(()=>frames.every(f=>f.snapshot?.draft?.offer?.id===i+1),'all see offer '+i);
   const actor=snap(0).draft.offer.actor,actorPage=pages[actor],course=i>=seats;
   assert(actor>=0&&actor<seats,'draft actor is a real seat');
   const draft=snap(actor).draft;assert.equal(draft.catalogVersion,rule);
   assert.equal(draft.status,course?'courses':'choosing');
   const ids=draft.offer.candidates;assert.equal(ids.length,course?9:3);
   for(let k=0;k<=seats;k++){
    assert.equal(Object.hasOwn(snap(k).draft.offer,'candidates'),k===actor||(!god&&k===seats),'private candidate projection');
   }
   const choices=actorPage.locator('.draft-candidate');
   await actorPage.locator('.draft-confirm').waitFor();
   await until(async()=>await choices.count()===ids.length,'rendered offer');
   const gi=course?-1:ids.findIndex(id=>id.startsWith('god-'));
   if(gi>=0)pickedGod++;
   const index=course?actor:Math.max(0,gi);
   await choices.nth(index).click();await actorPage.locator('.draft-confirm button').click();
  }
  await until(()=>frames.every(f=>f.snapshot?.status==='playing'),'all clients playing');
  r.stage='board';
  await until(()=>frames.flatMap(f=>getAcks(f.events,'draft-pick')).filter(x=>x.ok).length===2*seats,'all selections ACKed');
  r.draft={rolePicks:seats,godsPicked:pickedGod,coursePicks:seats,privateCandidates:true};
  for(let i=0;i<=seats;i++){
   const p=pages[i];await p.locator('.compact-map .cell').first().waitFor();
   assert.equal(await p.locator('.compact-map .cell').count(),32);
   assert.equal(snap(i).game.version,rule);assert.equal(snap(i).mode,r.mode);assert.equal(snap(i).seat,i===seats?null:i);
   if(smallFfa){
    assert.equal(snap(i).playerCount,seats,'server-authored capacity on all views');
    const indices=Array.from({length:seats},(_,j)=>j);
    assert.deepEqual(snap(i).members.map(m=>m.seat),indices);
    assert.deepEqual(snap(i).game.players.map(m=>m.seat),indices);
    assert.equal(await p.locator('.compact-roster article').count(),seats);
   }
   assert.equal(snap(i).game.p4.courses.filter(x=>x?.startsWith('course-')).length,seats);
   for(let k=0;k<seats;k++)assert.equal(Object.hasOwn(snap(i).game.players[k],'hand'),i===seats||i===k,'private hand projected to wrong seat');
   assert(!['deck','queue','random','cardStack'].some(k=>k in snap(i).game));
  }
  r.handIsolation=true;r.observerSeesAllHands=true;r.mapCells=32;
  await Promise.all(pages.map(p=>p.locator('.deal-effect').waitFor({state:'hidden',timeout:6000})));
  await host.screenshot({path:join(dir,tag+'-host.png')});await pages[phone].screenshot({path:join(dir,tag+'-phone.png')});
  await watch.screenshot({path:join(dir,tag+'-watch.png')});
  if(smallFfa){
   const tabs=watch.getByRole('tablist',{name:'选择查看手牌的玩家'}).getByRole('tab');
   assert.equal(await tabs.count(),seats);
   await tabs.last().click();
   assert(await watch.locator('.spectator-hands header').getByText(names[seats-1]+'的手牌',{exact:false}).isVisible());
   for(const p of [pages[phone],watch]){
    const view=await p.evaluate(()=>({viewport:document.documentElement.clientWidth,body:document.documentElement.scrollWidth,board:document.querySelector('.compact-map').getBoundingClientRect().width}));
    assert(view.board<=view.viewport+1&&view.body<=view.viewport+1,'mobile body or board overflows horizontally: '+JSON.stringify(view));
   }
   r.mobileLayouts=['390x844 player','844x390 observer'];
  }
  const verifyMovement=smallFfa&&seats<4,playToEnd=verifyMovement&&process.env.ML_FFA_PLAY_TO_END==='1';
  let changedCell=false;
  for(let step=0;step<(playToEnd?360:verifyMovement?40:26);step++){
   if(snap(0).game.result)break;
   const g=snap(0).game,actor=g.choice?.actor??g.active,c=snap(actor).game.choice,p=pages[actor];
   r.stage='action '+(c?.kind??g.phase);const events=frames[actor].events;const n=getAcks(events,'game').length;
   const close=button(p,'关闭动作提示');if(await close.isVisible())await close.click({timeout:1000}).catch(()=>{});
   let b;
   if(c&&['god-birth','h-birth','board-return','native-shore'].includes(c.kind))b=button(p,/选择首个出生格|使用首个合法落点|选择首个合法格/);
   else if(c&&c.cells?.length&&['h-ren-back','h-ren-expel','h-attract','h-respect','g3-six-move','g4-token-place','g4-token-move','g4-token-replace','g4-howl-push','g4-elbow-push'].includes(c.kind))b=p.locator('button.cell.reachable');
   else if(c?.kind==='f-tenacity'){
    await p.getByLabel('坚韧抵挡点数').selectOption('0');
    b=button(p,'确认坚韧');
   }
   else if(c&&['g-discard','f-discard','encourage-discard','discard','water-discard','xiao-overflow'].includes(c.kind)){
    const hand=p.locator('.compact-hand .compact-card');
    for(let i=0;i<c.count;i++)await hand.nth(i).click();
    b=button(p,/确认弃置|确认转交/);
   }
   else if(c)b=button(p.locator('.compact-actions'),/^(放弃|跳过|不拿牌|不用|不发动|不重掷|不使用|不带人|保持原|不改|不响应|不进行|使用首个|取消|保留这次地形|保留当前骰|不反制|拒绝)/);
   else if(verifyMovement&&g.phase==='moving'){
    const reach=p.locator('button.cell.reachable.land:not(.water)');
    if(!changedCell&&await reach.count())b=reach;
    else b=button(p,/^结束移动|^取消移动/);
   }
   else {
    const move=button(p,/^移动 ·/);
    const teleport=button(p,/^Leap传送|^魔方传送/);
    if(verifyMovement&&!changedCell&&await move.count()&&await move.first().isEnabled())b=move;
    else if(verifyMovement&&!changedCell&&await teleport.count()&&await teleport.first().isEnabled()){
     await teleport.first().click();b=p.locator('button.cell.reachable');
    }else b=button(p,/^结束行动/);
   }
   if(c&&!(await b.count())){await sleep(600);if(!(await b.count()))throw Error('unhandled '+c.kind+': '+(await p.locator('.compact-actions button:enabled').allTextContents()).join(',').slice(0,250));}
   const pressed=await b.first().getAttribute('aria-label')??await b.first().textContent();
   await b.first().click();
   try{await until(()=>getAcks(events,'game').length>n,'game command ACK');}catch(e){
    r.noAck={control:pressed,seat:actor,before:g.revision,after:snap(actor).game.revision,choice:snap(actor).game.choice?.kind,alert:await p.locator('.online-notices [role=alert]').allTextContents()};
    await p.screenshot({path:join(dir,tag+'-no-ack.png')});
    throw e;
   }
   const ack=getAcks(events,'game').at(-1);
   assert(ack.ok);await until(()=>frames.every(f=>f.snapshot.game.revision>g.revision),'all clients synced');
   const revision=snap(0).game.revision;assert(frames.every(f=>f.snapshot.game.revision===revision));
   r.actions.push({kind:c?.kind??ack.kind,ackMs:ack.ms,revision});
   if(playToEnd&&(step+1)%40===0)console.log(tag,'progress',step+1,'ACKs, round',snap(0).game.round);
   if(['move','step'].includes(ack.kind)&&snap(0).game.players[actor].cell!==g.players[actor].cell){
    changedCell=true;r.authoritativeMove=true;
   }
   if(!playToEnd&&ack.kind==='end'&&(!verifyMovement||changedCell))break;
  }
  assert(r.actions.some(a=>a.kind==='end'));
  if(verifyMovement)assert(changedCell,'a browser-issued move changed an actual player position');
  if(playToEnd){
   r.stage='settlement at round '+snap(0).game.round+' after '+r.actions.length+' ACKs';
   await until(()=>frames.every(f=>f.snapshot?.status==='finished'&&f.snapshot?.game?.result),'all clients receive settlement');
   await host.getByRole('dialog',{name:/本局结算|本局平局/}).waitFor();
   await watch.getByRole('dialog',{name:'观战结算'}).waitFor();
   r.settlement={round:snap(0).game.round,reason:snap(0).game.result.reason,ranking:snap(0).game.result.ranking.map(x=>x.players)};
   await button(host,'查看战场').click();await button(watch,'继续查看战场').click();
  }
  console.log(tag,JSON.stringify(r.actions));
  r.stage='chat';const text='准备好了，一起来玩吧';
  await button(host,'聊天').click();await host.getByLabel('聊天消息').fill(text);await button(host,'发送').click();await host.locator('.chat-history').getByText(text).waitFor();
  await button(watch,'聊天').click();await watch.locator('.chat-history').getByText(text).waitFor();
  await button(host,'关闭房间聊天').click();await button(watch,'关闭房间聊天').click();r.chat=true;
  r.stage='reconnect';
  const i=1,before=snap(i);frames[i].snapshot=null;
  await startNamed(i,pages[i]);await pages[i].locator('.restore-room').click();await connected(pages[i]);
  await pages[i].locator('.compact-map .cell').first().waitFor();
  await until(()=>snap(i)?.roomId===before.roomId&&snap(i).epoch>before.epoch,'seat resumed');
  assert.equal(snap(i).seat,i);assert.equal(snap(i).game.revision,before.game.revision);r.browserResume=true;
  if(smallFfa){
   assert.equal(snap(i).playerCount,seats);
   const observer=snap(seats);frames[seats].snapshot=null;
   await startNamed(seats,watch);await watch.locator('.restore-room').click();await connected(watch);
   await until(()=>snap(seats)?.role==='spectator'&&snap(seats).epoch>observer.epoch,'observer resumed');
   assert.equal(snap(seats).playerCount,seats);
   assert.equal(snap(seats).roomId,observer.roomId);
   r.observerResume=true;
  }
  if(tag===(smallFfa&&!skipTwo?'两人':'普通')){
   r.stage='server restart';
   const credentials=await pages[1].evaluate(()=>JSON.parse(localStorage.getItem('monkey-legend-p2-credentials'))[0]);
   old={name:credentials.name,token:credentials.token,roomId:credentials.roomId,op:'resume'};
   const epochs=frames.map(f=>f.snapshot.epoch),last=snap(1).game.revision;
   restarting=true;await shutdown();await launch('friends','restart');restarting=false;
   await until(()=>frames.every((f,j)=>f.snapshot?.epoch>epochs[j]&&f.snapshot.roomId===before.roomId),'resume after restart',30000);
   await Promise.all(pages.map(connected));
   assert(frames.every(f=>f.snapshot.game.revision===last));r.sameDataRestart=true;
  }
  if(playToEnd){
   r.stage='rematch lobby';
   await button(host,/^再来一局/).click();
   assert.equal(await host.locator('.lobby-members>article').count(),seats);
   assert.equal(await host.locator('.entry-ready').innerText(),'0 / '+seats+' 已准备');
   assert(await button(host,'开始对局').isDisabled());
   r.rematchCapacity=seats;
  }
  r.stage='passed';console.log(tag,'passed');
 }finally{r.ackCountBySeat=frames.map(f=>getAcks(f.events,'draft-pick').length);await Promise.allSettled(pages.map(p=>p.close()));}
}
try{
 await launch('friends','cold');
 for(const extraHeaders of [{Origin:'https://wrong.example'}]){
  const s=io(origin,{transports:['websocket'],reconnection:false,timeout:2500,extraHeaders});
  try{await new Promise((res,rej)=>{s.once('connect',()=>rej(Error('Wrong origin connected')));s.once('connect_error',res);});}finally{s.close();}
 }
 result.crossOriginRefused=true;
 browser=await chromium.launch({executablePath:process.env.ML_CHROMIUM||undefined,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--disable-gpu']});
 if(smallFfa&&!onlyFour){if(!skipTwo)await room(false,false,'两人',2);await room(false,false,'三人',3);}
 await room(false,false,'普通');await room(true,false,'神牌');await room(false,true,'同盟');
 await shutdown();await launch('fresh','separate-fresh-data');
 const s=io(origin,{transports:['websocket'],reconnection:false,timeout:5000,extraHeaders:{Origin:origin}});
 try{await until(()=>s.connected,'fresh socket',6000);const reply=await s.timeout(15000).emitWithAck('attach',old);assert(!reply.ok&&!reply.snapshot);result.freshDataRejectsPreviousSeat=true;}finally{s.close();}
}catch(e){result.errors.push(String(e.stack??e).replace(/[a-f0-9]{64}/ig,'[redacted]'));process.exitCode=1;}
finally{
 if(browser)await browser.close();await shutdown();
 if(result.errors.length)process.exitCode=1;
 await writeFile(join(dir,'server.log'),serverLog);await writeFile(join(dir,'acceptance.json'),JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify(result));
}
