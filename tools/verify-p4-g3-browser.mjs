// npm run build first. Exercise the real dist, gateway and anon SQL RPCs, never the cloud SDK.
// Four independent in-memory databases, separate from G1. Five fresh, nonpersistent browser contexts per room.
// G3 entropy is deterministic; time comes from the normal gateway database clock.
// No room/game fixture writes or production access.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {mkdir,mkdtemp,readFile,writeFile,unlink,rmdir} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setImmediate as yieldToBrowser,setTimeout as wait} from 'node:timers/promises';
import {build} from 'esbuild';

const playwright=await import(process.env.PLAYWRIGHT_MODULE??pathToFileURL(createRequire(import.meta.url).resolve('playwright')).href);
const chromium=playwright.chromium??playwright.default.chromium;
const out=process.argv[2]??'artifacts/p4/g3-browser-'+Date.now();
await mkdir(dirname(out),{recursive:true});await mkdir(out);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const report={
 scope:'Chromium emulation; built web UI → localhost Socket.IO gateway → public RPC as anon on isolated PGlite 039. Real server clock and native gameplay entropy. Role selection entropy alone is controlled in the isolated public RPC draft; original SQL entropy is reinstated before any course picks or game setup. No production or physical device claims.',
 migration:hash(await readFile('database/migrations/039_p4_g3.sql')),
 index:hash(await readFile('dist/index.html')),
 flows:[],errors:[]
};
const rule='web-v0.1.28',views=[[1200,900],[390,844],[320,740],[844,390]];
const courseNames=['通校','洗澡','不修','十佳学子'],courseIds=['course-007','course-008',null,'course-005'];
async function dependencies(){
 await mkdir('.cache',{recursive:true});
 const temp=await mkdtemp('.cache/g3-browser-'),file=join(temp,'review.mjs');
 try{
  await build({bundle:true,platform:'node',packages:'external',format:'esm',outfile:file,stdin:{resolveDir:process.cwd(),
   contents:"export {createGateway} from './apps/server/src/gateway.ts';export {database} from './tests/p2/database.ts';"}});
  return await import(pathToFileURL(file).href);
 }finally{await unlink(file).catch(e=>{if(e.code!=='ENOENT')throw e;});await rmdir(temp);}
}
const {createGateway,database}=await dependencies();
const button=(page,name)=>page.getByRole('button',{name,exact:true});
// On narrow screens the status text is intentionally hidden; the class still records transport state.
const connected=page=>page.locator('.connection-status.connected').waitFor({state:'attached'});
function geometry(){
 const failures=[];
 function contained(node,parent,asText=false){
  const range=document.createRange();range.selectNodeContents(node);
  const a=asText?range.getBoundingClientRect():node.getBoundingClientRect(),b=parent.getBoundingClientRect();
  if(!a.width||!a.height||a.left<b.left-1||a.right>b.right+1||a.top<b.top-1||a.bottom>b.bottom+1)
   failures.push({name:node.className,text:node.textContent.slice(0,40),child:a.toJSON(),parent:b.toJSON()});
 }
 for(const mark of document.querySelectorAll('.compact-roster .g2-status'))contained(mark,mark.closest('.compact-player'));
 for(const control of document.querySelectorAll('.g1-lobby [role=switch],.g1-imagine footer button'))
  contained(control,control.closest('.g1-lobby,.online-dialog-body'));
 const cells=document.querySelectorAll('.compact-map .compact-grid .cell');
 for(const cell of cells){
  contained(cell,cell.closest('.compact-map'));
  for(const node of cell.querySelectorAll('.piece,.region-name,.hazard-badge,.terrain-badge')){
   if(node.getClientRects().length)contained(node,cell);
  }
 }
 for(const card of document.querySelectorAll('.compact-roster .compact-player')){
  for(const node of card.querySelectorAll('p > *'))if(node.getClientRects().length)contained(node,card,true);
 }
 const badges=[...document.querySelectorAll('.compact-roster .p4-course-badge')].map(b=>b.textContent);
 return {width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,cells:cells.length,badges,failures};
}
async function exercise(browser,index){
 const [width,height]=views[index],mode=index%2===0?'ffa':'team',tag=width+'x'+height+'-'+mode;
 const flow={tag,mode,rpc:[],websockets:0,errors:[],screens:[],accepted:false};
 report.flows.push(flow);
 const port=5950+index,origin='http://127.0.0.1:'+port;
 const db=await database(undefined,39),pages=[],frames=new Map();
 let gateway;
 try{
  console.log(tag,'database ready');
  // Do not freeze serverTime: each real client advances its display clock locally.
  // Keep the approved draft and real selection path; choose the last pool member
  // in the disposable DB's entropy source so the four enabled gods are offered in turn.
  const entropySource=(await db.query("select pg_get_functiondef('ml_p4g3.entropy(bigint)'::regprocedure) as source")).rows[0].source;
  await db.exec('create or replace function ml_p4g3.entropy(n bigint) returns bigint language sql volatile set search_path=pg_catalog as $$ select n - 1 $$');
  // role is transaction-local even across concurrent Socket.IO clients; record no tokens or private views.
  async function rpc(name,args){
   // Keep the in-process WASM database from starving the Playwright and gateway timers.
   await yieldToBrowser();
   assert(['ml_room','ml_watch','ml_maintenance','ml_health','ml_chat'].includes(name));
   const req=args.p_request;
   if(req&&req.op==='draft-pick')console.log(tag,'pick',req.character);
   const result=await db.transaction(async tx=>{
    await tx.exec('set local role anon');
    const arg=req?'$1::jsonb':name==='ml_maintenance'?'$1::integer':'';
    return (await tx.query('select public.'+name+'('+arg+') as v',req?[JSON.stringify(req)]:arg?[args.p_limit]:[])).rows[0].v;
   });
   if(req&&name!=='ml_chat'){
    const snap=result.snapshot;
    if(snap)frames.set(req.name,snap);
    if(!result.ok||req.op!=='view')flow.rpc.push({name,op:req.op,seat:snap?.seat,ok:result.ok,status:snap?.status,epoch:snap?.epoch,
     version:snap?.game?.version??snap?.draft?.catalogVersion,pick:req.character,skill:req.intent?.kind,kind:req.intent?.type,as:req.intent?.as,highest:req.intent?.highest});
    if(!result.ok)console.log('RPC failure',name,req.op,result.error);
    if(!result.ok&&req.op!=='offline')flow.errors.push(req.op+' '+result.error);
   }
   if(req&&req.op==='draft-pick')console.log(tag,'pick result',result.ok,result.snapshot?.status);
   return result;
  }
  gateway=createGateway({origin,rpc});
  await new Promise((resolve,reject)=>{gateway.http.once('error',reject);gateway.http.listen(port,'127.0.0.1',resolve);});
  const health=await (await fetch(origin+'/health')).json();
  assert.deepEqual(health,{ok:true,version:'0.4.7-p4.8',ruleVersion:rule,requiredEngineRevision:39});
  const ready=await fetch(origin+'/ready');assert.equal(ready.status,200);assert.equal((await ready.json()).ok,true);
  flow.health=health;
  const name=i=>'G3Review'+i;
  const enterName=async(i)=>{
   const page=pages[i];
   await page.getByLabel('本次玩家名').fill(name(i));
   await button(page,'确认玩家名 →').click();
  };
  async function shot(page,suffix,board=false){
   const file=tag+'-'+suffix+'.png';
   const stats=await page.evaluate(geometry);
   const png=await page.screenshot({path:join(out,file),fullPage:true,animations:'disabled'});
   flow.screens.push({file,sha256:hash(png),...stats});
   assert.equal(stats.width,width,file+' viewport');
   assert(stats.scrollWidth<=width+1,file+' horizontal overflow '+stats.scrollWidth);
   assert.deepEqual(stats.failures,[],file+' clipped game pieces or stats');
   if(board)assert.equal(stats.cells,32,file+' map');
  }
  for(let i=0;i<5;i++){
   const page=await browser.newPage({viewport:{width,height},isMobile:index!==0,hasTouch:index!==0});
   pages.push(page);page.setDefaultTimeout(30000);
   await page.route('**/*',route=>{
    if(new URL(route.request().url()).origin===origin)return route.continue();
    flow.errors.push('external request');return route.abort();
   });
   page.on('websocket',socket=>{if(socket.url().startsWith('ws://127.0.0.1:'+port+'/socket.io/'))flow.websockets++;else flow.errors.push('unexpected WebSocket');});
   page.on('response',r=>{if(r.status()>=400)flow.errors.push('HTTP '+r.status()+' '+new URL(r.url()).pathname);});
   page.on('pageerror',e=>{console.error(e.message);flow.errors.push(e.message)});
   page.on('console',m=>{if(m.type()==='error')flow.errors.push(m.text().slice(0,200));});
   await page.goto(origin);await enterName(i);
  }
  const host=pages[0],watch=pages[4];
  await button(host,'创建房间 · 自动生成4位码').click();await connected(host);
  const code=await host.locator('.room-code').innerText();
  assert.match(code,/^\d{4}$/);
  const toggle=host.getByRole('switch',{name:'神牌混选'});
  assert.equal(await toggle.getAttribute('aria-checked'),'false');
  await shot(host,'lobby-default');
  if(mode==='team'){
   await host.locator('.lobby-actions select').selectOption('team');
   await host.waitForFunction(()=>document.querySelector('.lobby-actions select').value==='team');
  }
  for(let i=1;i<=4;i++){
   const page=pages[i];
   await page.getByLabel('4位房间码').fill(code);
   await button(page,i===4?'观战 · 可看全部手牌':'加入房间 →').click();
   await connected(page);
  }
  for(const page of pages.slice(1)){
   await page.locator('.g1-lobby[data-enabled=false]').waitFor();
   assert.equal(await page.getByRole('switch').count(),0);
  }
  await host.waitForFunction(()=>document.querySelector(".spectator-count")?.textContent==="观众 1");
  await button(host,'准备').click();await button(host,'取消准备').waitFor();
  await toggle.click();await button(host,'准备').waitFor();
  await host.locator('.g1-lobby[data-enabled=true]').waitFor();
  assert.match(await host.locator('.g1-lobby').innerText(),/十二张神牌/);
  await toggle.click();await host.locator('.g1-lobby[data-enabled=false]').waitFor();
  await toggle.click();await host.locator('.g1-lobby[data-enabled=true]').waitFor();
  for(let i=0;i<4;i++){
   const page=pages[i];
   await page.waitForFunction(i=>{
    const cards=[...document.querySelectorAll('.lobby-members article')];
    return cards.length===4&&cards.every((c,j)=>c.textContent.includes('G3Review'+j)&&(j>=i||c.textContent.includes('已准备')));
   },i);
   const lobby=page.locator('.room-lobby');
   await lobby.locator('.g1-lobby[data-enabled=true]').waitFor();
   assert.equal(await lobby.getByRole('switch').count(),i===0?1:0);
   assert.equal(await lobby.locator('select').inputValue(),mode);
   assert.equal(await lobby.locator('select').isEnabled(),i===0);
   await button(page,'准备').click();await button(page,'取消准备').waitFor();
  }
  await host.waitForFunction(()=>{const seats=[...document.querySelectorAll('.lobby-members article')];return seats.length===4&&seats.every(a=>a.textContent.includes('已准备'));});
  await shot(host,'lobby');await button(host,'开始对局').click();
  await host.locator('.draft-board').waitFor();
  const order=frames.get(name(0)).draft.order;
  for(let i=0;i<8;i++){
   if(i===4){
    await db.exec(entropySource);
    const restored=(await db.query("select pg_get_functiondef('ml_p4g3.entropy(bigint)'::regprocedure) as source")).rows[0].source;
    assert.equal(restored,entropySource);flow.nativeEntropyRestored=true;
   }
   const course=i>=4,selector=course?'课程选择':'角色选择';
   await watch.waitForFunction(({i,actor})=>document.querySelector('.draft-progress li.current strong')?.textContent==='G3Review'+actor&&
    document.querySelector('.draft-board')?.getAttribute('aria-label')===(i<4?'观战选角':'观战选课'),{i,actor:order[i%4]});
   const current=flow.rpc.filter(r=>r.op==='draft-pick'&&r.ok);
   assert.equal(current.length,i);
   const starts=flow.rpc.filter(r=>r.op==='start'&&r.ok);
   assert.equal(starts.length,1);
   const actor=order[i%4],page=pages[actor];
   const board=page.locator('.draft-board[aria-label="'+selector+'"]');
   await board.locator('.draft-confirm').waitFor();
   const actorFrame=frames.get(name(actor));
   assert.equal(actorFrame.draft.catalogVersion,rule);
   assert.equal(actorFrame.draft.offer.actor,actor);
   const candidates=actorFrame.draft.offer.candidates;
   assert.equal(candidates.length,course?9:3);
   assert(candidates.every(id=>course?/^(course-00[1-8]|none)$/.test(id):/^(character-\d{3}|god-0(?:01|02|03|05|06|07|09|10|12|13|14|15))$/.test(id)));
   if(!course)assert.equal(candidates[0],['god-015','god-012','god-002','god-001'][i]);
   assert.equal(await board.locator('.draft-candidate').count(),candidates.length);
   assert(await board.locator('.draft-confirm button').isDisabled());
   for(let k=0;k<5;k++)if(k!==actor){
    await pages[k].waitForFunction(({actor,label})=>document.querySelector('.draft-progress li.current strong')?.textContent==='G3Review'+actor&&
     document.querySelector('.draft-board')?.getAttribute('aria-label')===label,{actor,label:k===4?(course?'观战选课':'观战选角'):selector});
    assert.equal(await pages[k].locator('.draft-candidate').count(),0);
    assert.equal(Object.hasOwn(frames.get(name(k)).draft.offer,'candidates'),false);
   }
   if(course)await button(page,'选择'+courseNames[actor]).click();
   else await board.locator('.draft-candidate').first().click();
   assert.equal(await board.locator('.draft-candidate[aria-pressed=true]').count(),1);
   if(i===0||i===4)await shot(page,course?'courses':'roles');
   const confirm=board.locator('.draft-confirm button');
   await confirm.click();await board.locator('.draft-confirm').waitFor({state:'hidden'});
  }
  for(let i=0;i<5;i++){
   const page=pages[i];
   await page.locator('.compact-map .cell').first().waitFor();
   const snap=frames.get(name(i));
   assert.equal(snap.game.version,rule);assert.equal(snap.mode,mode);
   assert.deepEqual(snap.game.p4.courses,courseIds);
   for(let k=0;k<4;k++)assert.equal(Object.hasOwn(snap.game.players[k],'hand'),i===4||i===k);
   if(i<4)assert.equal(await page.locator('.compact-roster .p4-course-badge').count(),4);
  }
  console.log(tag,'playing');
  const dismiss=async page=>{
   const toast=button(page,'关闭动作提示');
   if(await toast.isVisible())await toast.click({timeout:1500}).catch(()=>{});
  };
  for(const actor of order){
   const page=pages[actor];
   await button(page,'选择首个出生格').waitFor();
   const own=frames.get(name(actor)).game.choice;
   assert.equal(own.kind,'god-birth');assert.equal(own.actor,actor);assert(own.cells.length>0);
   const high=page.locator('.compact-grid [aria-label*="可选出生"]');
   assert.equal(await high.count(),own.cells.length);
   for(let i=0;i<5;i++)if(i!==actor){
    await pages[i].waitForFunction(a=>document.querySelector(".match-status strong")?.textContent?.includes("G3Review"+a),actor);
    assert.equal(await pages[i].getByRole('button',{name:'选择首个出生格'}).count(),0);
    const c=frames.get(name(i)).game.choice;
    assert.equal(c?.actor,actor);assert.equal(c?.kind,'god-birth');
    for(const key of ['source','cells','data','cards','targets','options'])assert(!Object.hasOwn(c,key),key);
   }
   await dismiss(page);
   assert.equal(await page.locator('.deal-effect').count(),0,'dealing before all births');
   if(actor===order[0])await shot(page,'birth',true);
   const preferred=['r1c4','r1c5','r2c5','r2c6'][order.indexOf(actor)];
   assert(own.cells.includes(preferred),'school-campus test should choose four legal non-classroom land spawns');
   await high.filter({hasText:/秀松苑/}).and(page.getByRole('gridcell',{name:new RegExp('^'+preferred+' ')})).click();
   await button(page,'选择首个出生格').waitFor({state:'hidden'});
  }
  console.log(tag,'births complete');
  const tabs=watch.locator('.spectator-tabs [role=tab]');
  assert.equal(await tabs.count(),4);
  for(let i=0;i<4;i++){await tabs.nth(i).click();assert.equal(await tabs.nth(i).getAttribute('aria-selected'),'true');}
  for(const i of [order[0],4]){
   const page=pages[i],previous=frames.get(name(i));
   console.log(tag,'resume',i);
   await page.reload();await enterName(i);
   await button(page,(i!==4?'恢复房间 ':'恢复观战 ')+code).click();
   await connected(page);await page.locator('.compact-map .cell').first().waitFor();
   const resumed=frames.get(name(i));
   assert.equal(resumed.memberId,previous.memberId);assert.equal(resumed.matchId,previous.matchId);
   assert(resumed.epoch>previous.epoch);
   await dismiss(page);
   await shot(page,i!==4?'player-resumed':'spectator-resumed',true);
  }
  // The four selected cards are Octopus, Ancestor, Jerry and 6-BA in
  // action order. Begin with the next real turn, not a mocked form.
  const octopus=pages[order[0]],ancestorSeat=order[1],ancestor=pages[ancestorSeat],jerry=pages[order[2]];
  await dismiss(octopus);await button(octopus,'结束行动 →').click();
  const convert=button(ancestor,'将手牌当作躲避球 · 0 AP');
  await convert.waitFor();await dismiss(ancestor);
  const beforeBall=frames.get(name(ancestorSeat)).game;
  const a=beforeBall.actions.stage4.g3Cards;
  assert(a.firstBall&&a.ballTargets.length>0);
  for(let i=0;i<5;i++)if(i!==ancestorSeat)assert.equal(await button(pages[i],'将手牌当作躲避球 · 0 AP').count(),0);
  await convert.click();
  const held=beforeBall.players[ancestorSeat].hand;
  const ordinary=held.findIndex(id=>!/^basic-00[345]#/.test(id));
  await ancestor.locator('.compact-cards .compact-card').nth(Math.max(0,ordinary)).click();
  const target=a.ballTargets.includes(order[3])?order[3]:a.ballTargets[0];
  await ancestor.locator('.compact-roster .compact-player').nth(target).getByRole('button',{name:'选择目标',exact:true}).click();
  const highest=ancestor.getByRole('checkbox',{name:/首球采用最高等级/});
  await highest.check();
  const sendBall=button(ancestor,'确认转换躲避球 · 0 AP');
  assert(await sendBall.isEnabled());
  await shot(ancestor,'highest-ball',true);
  await sendBall.click();
  const converted=()=>flow.rpc.filter(r=>r.op==='game'&&r.ok&&r.kind==='play'&&r.as==='g3-ball'&&r.highest===true);
  for(let i=0;i<300&&!converted().length;i++)await wait(100);
  assert.equal(converted().length,1);
  const ballAfter=frames.get(name(ancestorSeat)).game;
  const paid=ballAfter.events.find(e=>e.seq>(beforeBall.events.at(-1)?.seq??-1)&&e.type==='play'&&e.text.includes('使用躲避球，支付0AP'));
  assert(paid,'the authority must explicitly charge 0 AP for the conversion');
  flow.firstBall={paid:0,exerciseMaterial:ordinary<0,apBefore:beforeBall.players[ancestorSeat].ap,apAfter:ballAfter.players[ancestorSeat].ap,targetHpBefore:beforeBall.players[target].hp,targetHpAfter:ballAfter.players[target].hp};
  if(ordinary>=0)assert.equal(flow.firstBall.apAfter,flow.firstBall.apBefore);
  else assert(flow.firstBall.apAfter>=flow.firstBall.apBefore,'no extra debit if physical exercise ownership refunds AP');
  assert(flow.firstBall.targetHpAfter<flow.firstBall.targetHpBefore,'highest legal ball should remove HP from this unshielded opponent');
  // Highest omits the qualifying hit roll; do not claim separate downstream
  // damage or defense behavior from this front-end acceptance.
  assert.notEqual(frames.get(name(4)).game.choice?.kind,'g3-jerry');
  const watchGame=frames.get(name(4)).game;
  assert.equal(Object.hasOwn(watchGame,'random'),false);
  assert.equal(Object.hasOwn(watchGame,'queue'),false);
  assert(watchGame.g3);
  for(const key of ['barrage','redirect','swingRoots','dodgeFirst','jerryUsed','octopusTurn'])assert(!Object.hasOwn(watchGame.g3,key),key);
  assert.equal(await jerry.getByRole('group',{name:'Jerry 最终点数'}).count(),0);
  assert(flow.websockets>=5);
  flow.transports=[...gateway.io.sockets.sockets.values()].map(s=>s.conn.transport.name);
  assert.deepEqual(flow.transports,Array(5).fill('websocket'));
  await button(watch,'离开观战').click();
  await watch.locator('.online-entry').waitFor();
  assert(flow.rpc.some(r=>r.name==='ml_watch'&&r.op==='leave'&&r.ok));
  assert.equal(hash(await readFile('database/migrations/039_p4_g3.sql')),report.migration,'migration changed during review');
  assert.equal(flow.rpc.filter(r=>r.op==='draft-pick'&&r.ok).length,8);
  assert.deepEqual(flow.errors,[]);
  flow.accepted=true;
  console.log(tag,'OK');
  await writeFile(join(out,tag+'-flow.json'),JSON.stringify(flow,null,2)+'\n');
 }catch(error){
  await Promise.allSettled(pages.map((page,i)=>page.screenshot({path:join(out,tag+'-failure-'+i+'.png'),timeout:4000})));
  throw error;
 }finally{
  await Promise.allSettled(pages.map(page=>page.close()));
  await gateway?.close();await db.close();
 }
}
let browser;
try{
 browser=await chromium.launch({headless:true,executablePath:process.env.P4_REVIEW_BROWSER});
 report.browser=browser.version();
 const requested=process.env.P4_G3_REVIEW_VIEW;
 const indices=(requested?views.map((xy,i)=>xy.join('x')===requested?i:-1).filter(i=>i>=0):views.map((_,i)=>i));
 assert(indices.length>0,'unknown P4_G3_REVIEW_VIEW: '+requested);
 for(const i of indices)await exercise(browser,i);
 assert.equal(report.flows.filter(f=>f.accepted).length,indices.length);
}catch(error){report.errors.push(error.stack);console.error(error);process.exitCode=1;}
finally{await browser?.close();await writeFile(join(out,'browser-review.json'),JSON.stringify(report,null,2)+'\n');}
