// Run with ML_PLAYWRIGHT and ML_CHROMIUM set: node tools/verify-offline.mjs ./game.html ./new-evidence
// A real browser, real rules, normal UI controls. Inspect worker replies but never inject a state.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {resolve,join} from 'node:path';
import {mkdir,writeFile} from 'node:fs/promises';
const {chromium}=await import(process.env.ML_PLAYWRIGHT??'playwright');
const dir=resolve(process.argv[3]),url=pathToFileURL(resolve(process.argv[2])).href;
await mkdir(dir,{recursive:false});
const browser=await chromium.launch({executablePath:process.env.ML_CHROMIUM,args:['--disable-dev-shm-usage']});
const result={rooms:[],errors:[],network:[],fileOffline:true};
const context=await browser.newContext({offline:true,viewport:{width:1440,height:920}});
context.on('request',r=>{if(!r.url().startsWith('blob:')&&r.url()!==url)result.network.push(r.url().slice(0,120));});
await context.addInitScript(()=>{
 const original=Worker;
 window.observed={messages:0,violations:[],reply:{}};
 window.Worker=class extends original{
  constructor(...args){
   super(...args);
   this.addEventListener('message',({data})=>{
    const s=data.snapshot,d=s?.draft,g=s?.game,c=g?.choice;
    if(data.type==='gate'&&Object.keys(data).some(k=>!['type','ticket','seat','name','deadline','stage'].includes(k)))window.observed.violations.push('handover');
    if(g&&g.players.some(p=>p.seat!==s.seat&&Object.hasOwn(p,'hand')))window.observed.violations.push('hand');
    if(g&&['random','queue','deck','cardStack'].some(k=>Object.hasOwn(g,k)))window.observed.violations.push('private');
    if(s?.status==='drafting'&&d.offer.actor!==s.seat)window.observed.violations.push('draft');
    window.observed.messages++;
    const ids=d?.offer?.candidates??[],course=d?.status==='courses';
    const preferred=ids.findIndex(id=>id.startsWith('god-'));
    window.observed.reply={type:data.type,error:data.error??data.message,seat:s?.seat??data.seat,phase:g?.phase,actor:c?.actor??g?.active,choice:c?.kind,count:c?.count,revision:g?.revision,version:g?.version,mode:s?.mode,stage:s?.status,round:g?.round,result:g?.result?.reason,ranks:g?.result?.ranking?.flatMap(r=>r.players),course,offers:ids.length,god:preferred>=0,pick:course?0:preferred>=0?preferred:Math.max(0,ids.findIndex(id=>!['character-035','character-020','character-040','character-028','character-012'].includes(id))),courses:g?.p4?.courses?.length,cell:g?.players[s.seat]?.cell};
   });
  }
 };
});
const p=await context.newPage();
p.on('pageerror',e=>result.errors.push(e.message.slice(0,250)));
p.on('websocket',()=>result.network.push('websocket'));
p.setDefaultTimeout(9500);
const button=(scope,name)=>scope.getByRole('button',{name}).first();
const obs=()=>p.evaluate(()=>window.observed);
async function perform(b){
 const before=(await obs()).messages;
 await b.click();
 await p.waitForFunction(old=>window.observed.messages>old,before);
 await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const {reply,violations}=await obs();
 assert.deepEqual(violations,[]);
 assert(!reply.error,reply.error);
 return reply;
}
async function openGame(){
 const now=performance.now();await p.goto(url);
 await p.locator('.local-setup').waitFor();
 await button(p,'开始对局').waitFor({timeout:120000});
 assert.deepEqual(result.errors,[]);assert.deepEqual(result.network,[]);
 return Math.round(performance.now()-now);
}
async function room(n,team=false,gods=false,full=false){
 const r={n,team,gods,actions:[],handoffs:0,godsPicked:0};result.rooms.push(r);
 const tag=(team?'team':'ffa')+n+(gods?'-god':'');
 await p.getByText(n+' 人',{exact:true}).click();
 if(n<4){assert.equal(await p.getByRole('switch').count(),0);assert.equal(await p.getByRole('combobox').count(),0);}
 if(n===4){
  await p.getByRole('combobox').selectOption(team?'team':'ffa');
  const toggle=p.getByRole('switch');
  if(await toggle.getAttribute('aria-checked')!==String(gods))await toggle.click();
 }
 await perform(button(p,'开始对局'));
 async function reveal(){
  let {reply}=await obs();
  if(reply.type==='gate'){
   await p.locator('.local-gate').waitFor();
   assert.equal(await p.locator('.online-board,.draft-candidate,.compact-card,.compact-hand,.c-dialog').count(),0,'no mounted private views during handover');
   const seat=reply.seat;r.handoffs++;
   if(r.handoffs===1)await p.screenshot({path:join(dir,tag+'-gate.png')});
   reply=await perform(p.locator('.local-gate button'));
   assert.equal(reply.seat,seat);
  }
  assert.equal(reply.type,'show');return reply;
 }
 for(let i=0;i<2*n;i++){
  const s=await reveal();
  assert.equal(s.stage,'drafting');assert.equal(s.course,i>=n);
  assert.equal(s.offers,s.course?9:3);assert.equal(await p.locator('.draft-candidate').count(),s.offers);
  if(s.god)r.godsPicked++;
  await p.locator('.draft-candidate').nth(s.pick).click();
  await perform(p.locator('.draft-confirm button'));
 }
 const first=await reveal();
 assert.equal(first.version,gods?'web-v0.1.29':'web-v0.1.25');
 assert.equal(first.courses,n);assert.equal(first.mode,team?'team':'ffa');
 assert.equal(await p.locator('#c-battle .compact-map .cell').count(),32);
 assert.equal(await p.locator('.compact-roster article').count(),n);
 await p.locator('.deal-effect').waitFor({state:'hidden'});
 await p.screenshot({path:join(dir,tag+'-board.png')});
 if(n===2){
  await p.locator('.compact-character').first().click();
  await p.waitForFunction(()=>document.querySelector('.online-reference img')?.naturalWidth>0);
  await p.keyboard.press('Escape');
  await button(p,'换手').click();
  const to=(first.seat+1)%n;
  await perform(p.locator('.local-pass button').nth(to));assert.equal((await reveal()).seat,to);
  await button(p,'换手').click();
  await perform(p.locator('.local-pass button').nth(first.seat));assert.equal((await reveal()).seat,first.seat);
  r.manualPass=true;
 }
 if(n===3){
  for(const [width,height] of [[390,844],[844,390]]){
   await p.setViewportSize({width,height});await p.waitForTimeout(250);
   assert(await p.evaluate(()=>document.body.scrollWidth<=innerWidth+1));
   await p.screenshot({path:join(dir,tag+'-'+width+'.png')});
  }
  await p.setViewportSize({width:1440,height:920});
 }
 let moved=false;
 for(let i=0;i<(full?250:40);i++){
  const s=await reveal();
  if(s.result){
   assert.deepEqual(s.ranks.sort(),Array.from({length:n},(_,j)=>j));
   r.result=s.result;r.round=s.round;
   await p.locator('.settlement-dialog').waitFor();
   await p.screenshot({path:join(dir,tag+'-result.png')});
   await button(p.locator('.settlement-dialog'),'再来一局').click();break;
  }
  const c=s.choice,actions=p.locator('.compact-actions');
  const close=button(p,'关闭动作提示');if(await close.isVisible())await close.click({timeout:900}).catch(()=>{});
  let b,action=c??'end';
  if(['god-birth','h-birth','board-return','native-shore'].includes(c))b=button(p,/选择首个出生格|使用首个合法落点|选择首个合法格/);
  else if(c==='f-tenacity'){await p.getByLabel('坚韧抵挡点数').selectOption('0');b=button(p,'确认坚韧');}
  else if(['discard','water-discard','f-discard','g-discard','encourage-discard','xiao-overflow'].includes(c)){
   for(let k=0;k<s.count;k++)await p.locator('.compact-hand .compact-card').nth(k).click();
   b=button(p,/确认弃置|确认转交/);
  }else if(c){
   b=button(actions,/^(放弃|跳过|不拿牌|不用|不发动|不重掷|不使用|不带人|保持原|不改|不响应|不进行|使用首个|取消|保留这次地形|保留当前骰|不反制|拒绝)/);
   if(!(await b.count()))b=p.locator('button.cell.reachable').first();
  }else if(s.phase==='moving'){
   const walk=p.locator('button.cell.reachable.land:not(.water)').first();
   if(!moved&&await walk.count()){b=walk;action='step';}
   else{b=button(p,/^结束移动|^取消移动/);action='stop';}
  }else{
   const move=button(p,/^移动 ·/);
   if(n===2&&!moved&&await move.count()&&await move.isEnabled()){b=move;action='move';}
   else b=button(p,/^结束行动/);
  }
  if(!(await b.count()))throw Error('unhandled '+c+': '+(await actions.locator('button:enabled').allTextContents()).join(',').slice(0,220));
  const ack=await perform(b);
  if(ack.type==='show')assert(ack.revision>s.revision,'game command did not advance');
  if(action==='step'&&ack.seat===s.seat&&ack.cell!==s.cell)moved=true;
  r.actions.push(action);
  if(!full&&action==='end'){
   await button(p,'重开').click();
   await button(p.locator('.c-dialog'),'结束对局').click();break;
  }
 }
 if(full){assert(r.result);assert(moved);}
 await p.locator('.local-setup').waitFor();
 console.log(tag,JSON.stringify(r));
}
try{
 result.startupMs=await openGame();
 await p.screenshot({path:join(dir,'setup.png')});
 await room(2,false,false,true);
 await room(3);
 await room(4);
 await room(4,true);
 await room(4,false,true);
 result.reopenMs=await openGame();
 await room(4,true,true);
 const fallback=await context.newPage();
 await fallback.addInitScript(()=>{window.Worker=undefined;});
 await fallback.goto(url);
 await fallback.getByText(/无法启动离线桌/).waitFor();result.unsupported=true;
 assert.deepEqual(result.errors,[]);assert.deepEqual(result.network,[]);
 result.pass=true;
}finally{
 await writeFile(join(dir,'report.json'),JSON.stringify(result,null,2));
 await browser.close();
}
