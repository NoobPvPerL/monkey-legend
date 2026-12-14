// npm run build first. Exercise the real dist, gateway and anon SQL RPCs, never the cloud SDK.
// Four independent in-memory databases. Five fresh, nonpersistent browser contexts per room.
// Ordinary gameplay only: no fixture writes, gods, production data or physical-device claims.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {mkdir,mkdtemp,readFile,writeFile,unlink,rmdir} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setImmediate as yieldToBrowser} from 'node:timers/promises';
import {build} from 'esbuild';

const playwright=await import(process.env.PLAYWRIGHT_MODULE??pathToFileURL(createRequire(import.meta.url).resolve('playwright')).href);
const chromium=playwright.chromium??playwright.default.chromium;
const out=process.argv[2]??'artifacts/p4/g0-browser-'+Date.now();
await mkdir(dirname(out),{recursive:true});await mkdir(out);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const report={
 scope:'Chromium emulation; built web UI → localhost Socket.IO gateway → public RPC as anon on isolated PGlite 036. Fixed clock. Not production, human play or god gameplay.',
 migration:hash(await readFile('database/migrations/036_p4_g0.sql')),
 index:hash(await readFile('dist/index.html')),
 flows:[],errors:[]
};
const rule='web-v0.1.25',views=[[1200,900],[390,844],[320,740],[844,390]];
const courseNames=['通校','洗澡','不修','十佳学子'],courseIds=['course-007','course-008',null,'course-005'];
async function dependencies(){
 await mkdir('.cache',{recursive:true});
 const temp=await mkdtemp('.cache/g0-browser-'),file=join(temp,'review.mjs');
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
 const port=5650+index,origin='http://127.0.0.1:'+port;
 const db=await database(undefined,36),pages=[],frames=new Map();
 let gateway;
 try{
  console.log(tag,'database ready');
  await db.exec("create or replace function ml_private.now_ms() returns bigint language sql as 'select 1000::bigint'");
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
     version:snap?.game?.version??snap?.draft?.catalogVersion,pick:req.character});
    if(!result.ok&&req.op!=='offline')flow.errors.push(req.op+' '+result.error);
   }
   if(req&&req.op==='draft-pick')console.log(tag,'pick result',result.ok,result.snapshot?.status);
   return result;
  }
  gateway=createGateway({origin,rpc});
  await new Promise((resolve,reject)=>{gateway.http.once('error',reject);gateway.http.listen(port,'127.0.0.1',resolve);});
  const health=await (await fetch(origin+'/health')).json();
  assert.equal(health.ruleVersion,rule);assert.equal(health.requiredEngineRevision,36);
  assert.equal((await fetch(origin+'/ready')).status,200);
  const name=i=>'G0Review'+i;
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
   page.on('pageerror',e=>flow.errors.push(e.message));
   page.on('console',m=>{if(m.type()==='error')flow.errors.push(m.text().slice(0,200));});
   await page.goto(origin);await enterName(i);
  }
  const host=pages[0],watch=pages[4];
  await button(host,'创建房间 · 自动生成4位码').click();await connected(host);
  const code=await host.locator('.room-code').innerText();
  assert.match(code,/^\d{4}$/);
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
  for(let i=0;i<4;i++){
   const page=pages[i];
   await page.waitForFunction(i=>{
    const cards=[...document.querySelectorAll('.lobby-members article')];
    return cards.length===4&&cards.every((c,j)=>c.textContent.includes('G0Review'+j)&&(j>=i||c.textContent.includes('已准备')));
   },i);
   const lobby=page.locator('.room-lobby');
   assert(!/神牌|神角色|god-\d/i.test(await lobby.innerText()));
   assert.equal(await lobby.locator('select').inputValue(),mode);
   assert.equal(await lobby.locator('select').isEnabled(),i===0);
   await button(page,'准备').click();await button(page,'取消准备').waitFor();
  }
  await shot(host,'lobby');await button(host,'开始对局').click();
  await host.locator('.draft-board').waitFor();
  const order=frames.get(name(0)).draft.order;
  for(let i=0;i<8;i++){
   const course=i>=4,selector=course?'课程选择':'角色选择';
   await watch.waitForFunction(({i,actor})=>document.querySelector('.draft-progress li.current strong')?.textContent==='G0Review'+actor&&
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
   assert(candidates.every(id=>course?/^(course-00[1-8]|none)$/.test(id):/^character-\d{3}$/.test(id)));
   assert.equal(await board.locator('.draft-candidate').count(),candidates.length);
   assert(await board.locator('.draft-confirm button').isDisabled());
   if(i===0||i===4){
    await watch.locator('.draft-candidate').first().waitFor();
    assert.equal(await watch.locator('.draft-candidate:enabled').count(),0);
    assert.equal(await watch.locator('.draft-candidate').count(),candidates.length);
    for(let k=0;k<4;k++)if(k!==actor){
     await pages[k].locator('.draft-board[aria-label="'+selector+'"]').waitFor();
     assert.equal(await pages[k].locator('.draft-candidate').count(),0);
    }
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
  const tabs=watch.locator('.spectator-tabs [role=tab]');
  assert.equal(await tabs.count(),4);
  for(let i=0;i<4;i++){await tabs.nth(i).click();assert.equal(await tabs.nth(i).getAttribute('aria-selected'),'true');}
  for(const i of [0,4]){
   const page=pages[i],previous=frames.get(name(i));
   console.log(tag,'resume',i);
   await page.reload();await enterName(i);
   await button(page,(i===0?'恢复房间 ':'恢复观战 ')+code).click();
   await connected(page);await page.locator('.compact-map .cell').first().waitFor();
   const resumed=frames.get(name(i));
   assert.equal(resumed.memberId,previous.memberId);assert.equal(resumed.matchId,previous.matchId);
   assert(resumed.epoch>previous.epoch);
   await shot(page,i===0?'player-resumed':'spectator-resumed',true);
  }
  assert(flow.websockets>=5);
  flow.transports=[...gateway.io.sockets.sockets.values()].map(s=>s.conn.transport.name);
  assert.deepEqual(flow.transports,Array(5).fill('websocket'));
  await button(watch,'离开观战').click();
  await watch.locator('.online-entry').waitFor();
  assert(flow.rpc.some(r=>r.name==='ml_watch'&&r.op==='leave'&&r.ok));
  assert.equal(hash(await readFile('database/migrations/036_p4_g0.sql')),report.migration,'migration changed during review');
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
 for(let i=0;i<views.length;i++)await exercise(browser,i);
 assert.equal(report.flows.filter(f=>f.accepted).length,4);
}catch(error){report.errors.push(error.stack);console.error(error);process.exitCode=1;}
finally{await browser?.close();await writeFile(join(out,'browser-review.json'),JSON.stringify(report,null,2)+'\n');}
