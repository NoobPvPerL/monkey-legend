// Run node tools/prepare-assets.mjs first. This program owns its temporary
// loopback server and PGlite instance; do not start the manual review alongside it.
import {mkdir,writeFile} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {review} from './review-p4-d.mjs';

const {chromium}=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const out=process.argv[2]??'artifacts/p4/d3-browser-'+Date.now();
await mkdir(dirname(out),{recursive:true});await mkdir(out);
const server=await review(),report={scope:server.scope,sha035:server.sha035,flows:[],screenshots:[],errors:[]};
const views=[[1200,900],[390,844],[320,740],[844,390]];
const names=['大逼兜','红温','军训','跑饭','十佳学子','树兰医学','通校','洗澡','不修'];
const ids=names.map((_,i)=>i===8?'none':'course-00'+(i+1));
let browser;
function measure(){
  const failures=[],badges=[];
  function check(node,container,label,text=false){
    const box=container.getBoundingClientRect();
    const range=document.createRange();range.selectNodeContents(node);
    const rect=text?range.getBoundingClientRect():node.getBoundingClientRect();
    if(!rect.width||!rect.height||rect.left<box.left-1||rect.top<box.top-1||rect.right>box.right+1||rect.bottom>box.bottom+1)
      failures.push({label,rect:rect.toJSON(),box:box.toJSON()});
  }
  for(const card of document.querySelectorAll('.compact-roster .compact-player')){
    const badge=card.querySelector('.p4-course-badge');
    if(!badge)continue;
    badges.push(badge.textContent);
    for(const node of card.querySelectorAll('p > *')){
      if(node.getClientRects().length)check(node,card,node.textContent,true);
    }
  }
  const map=document.querySelector('.compact-map');
  const cells=document.querySelectorAll('.compact-map .compact-grid .cell');
  for(const cell of cells){
    check(cell,map,'cell');
    for(const node of cell.querySelectorAll('.piece,.region-name,.hazard-badge,.terrain-badge')){
      if(node.getClientRects().length)check(node,cell,node.className);
    }
  }
  return {badges,cells:cells.length,failures};
}
async function exercise(viewport,index){
  const {width,height}=viewport;
  const page=await browser.newPage({viewport,isMobile:width!==1200,hasTouch:width!==1200});
  page.setDefaultTimeout(30000);
  const errors=[];
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.route('**/*',r=>{
    if(new URL(r.request().url()).origin===server.origin)return r.continue();
    errors.push('external request');return r.abort();
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  const clean=async()=>{
    const close=button('关闭动作提示');
    if(await close.count())await close.click();
  };
  let label;
  async function visible(locator){
    await locator.scrollIntoViewIfNeeded();const r=await locator.boundingBox();
    assert(r&&r.width>0&&r.height>0&&r.x>=-1&&r.x+r.width<=width+1&&r.y>=-1&&r.y+r.height<=height+1,
      label+' control outside viewport '+JSON.stringify(r));
    await locator.click({trial:true});
  }
  async function shot(suffix){
    const file=label+'-'+suffix+'.png';
    const metrics=await page.evaluate(()=>({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth}));
    assert.equal(metrics.width,width,label+' viewport scaling');
    assert(metrics.scrollWidth<=width+1,label+' overflow');
    const layout=await page.evaluate(measure);
    if(!['rules','selected'].includes(suffix)){
      assert.equal(layout.cells,32,label+' 32 cells');
      if(!label.includes('-watch'))assert.equal(layout.badges.length,4);
      if(suffix==='ready')for(const name of ['课程：不修','课程：树兰医学'])assert(layout.badges.includes(name));
      assert.deepEqual(layout.failures,[],label+' clipped player stats or map');
    }
    const png=await page.screenshot({path:join(out,file),fullPage:true});
    report.screenshots.push({file,...metrics,layout,bytes:png.length,sha256:createHash('sha256').update(png).digest('hex')});
  }
  async function rpc(op,action){
    const [response]=await Promise.all([page.waitForResponse(r=>r.url()===server.origin+'/rpc'&&r.request().postDataJSON()?.op===op),action()]);
    const result=await response.json();
    assert(response.ok(),label+': '+result.error);
    if(op!=='leave')await page.locator('main[aria-busy=false]').waitFor();
    return result.snapshot;
  }
  async function open(scene,viewer,tag=viewer){
    label=width+'x'+height+'-'+scene+'-'+tag;
    return rpc('open',()=>page.goto(server.origin+'/review?scene='+scene+'&viewer='+viewer+'&case='+label));
  }
  async function reload(previous){
    const resumed=await rpc('resume',()=>page.reload());
    assert.equal(resumed.memberId,previous.memberId);assert.equal(resumed.matchId,previous.matchId);
    assert(resumed.epoch>previous.epoch);assert.deepEqual(resumed.game?.choice,previous.game?.choice);
    assert.deepEqual(resumed.draft?.offer,previous.draft?.offer);
    return resumed;
  }
  function passed(details){
    assert.deepEqual(errors,[],label);
    const trace=server.traces.at(-1);
    report.flows.push({label,...details,...trace});console.log(label,'OK');
  }
  // Cover every draft alternative at least once and render the whole catalog at all four sizes.
  for(const n of [[6,0,1],[7,2],[8,3],[4,5]][index]){
    const frame=await open('draft','actor',ids[n]);
    assert.deepEqual(frame.draft.offer.candidates,ids);
    assert.equal(await page.locator('.draft-candidate').count(),9);
    assert.equal(await page.locator('.draft-confirm [role=status]').innerText(),'请选择一门课程或不修');
    assert(await page.locator('.draft-confirm button').isDisabled());
    await reload(frame);
    for(const name of names)assert.equal(await button('选择'+name).count(),1);
    await button('选择'+names[(n+1)%9]).click();
    await button('选择'+names[n]).click();
    assert.equal(await page.locator('.draft-candidate[aria-pressed=true]').count(),1);
    const confirm=button('确认课程 · '+names[n]);
    await visible(confirm);await shot('selected');
    const after=await rpc('send',()=>confirm.click());
    assert.equal(after.status,'playing');assert.equal(after.game.p4.courses.length,4);
    assert.equal(after.game.p4.courses[after.seat],n===8?null:ids[n]);
    assert.equal(after.game.p4.courses.filter(Boolean).length,n===8?0:1);
    await page.locator('.p4-course-controls').waitFor();await clean();
    assert((await page.locator('.p4-course-controls').innerText()).includes('课程：'+names[n]));
    await shot('playing');
    passed({selection:ids[n],courses:after.game.p4.courses,resumed:true});
  }
  for(const scene of ['commute','bath']){
    const frame=await open(scene,'actor');
    await clean();
    const commute=scene==='commute',action=button(commute?'通校 · 0 AP':'洗澡 · 2 AP');
    await visible(action);await shot('ready');
    if(commute)await action.click();
    const target=commute?page.getByRole('gridcell',{name:/^r4c8 .*可通校传送/}):action;
    await visible(target);
    const after=await rpc('send',()=>target.click());
    assert.equal(after.game.players[0].ap,frame.game.players[0].ap-(commute?0:2));
    if(commute)assert.equal(after.game.players[0].cell,'r4c8');
    const blocked=button(commute?'通校 · 本个人回合已用':'洗澡 · 冷却至下次自己开始');
    await blocked.waitFor();assert(await blocked.isDisabled());
    await clean();await blocked.scrollIntoViewIfNeeded();await shot('spent');
    if(commute){
      await button('规则').click();const rules=await page.getByRole('dialog').innerText();
      for(const text of ['P4 D · 八门课程','通校','洗澡'])assert(rules.includes(text));
      const images=page.getByRole('dialog').locator('img[src^="/references/course-"]');
      assert.equal(await images.count(),8);
      await images.evaluateAll(elements=>Promise.all(elements.map(image=>image.decode())));
      await shot('rules');
    }
    passed({ap:after.game.players[0].ap,cell:after.game.players[0].cell});
  }
  for(const [scene,viewer,decision] of [
    ['leave0','actor',true],['leave','actor',false],
    ['leave0','1'],['leave','0'],['leave','2'],['leave0','3'],
    ['leave0','watch'],['leave','watch']
  ]){
    const frame=await open(scene,viewer),choice=frame.game.choice;
    const actor=viewer==='actor',watch=viewer==='watch';
    assert.equal(choice.kind,'course-leave');assert.equal(choice.actor,scene==='leave0'?0:1);
    assert.equal(choice.deadline-frame.serverTime,30000);
    assert.equal(Object.hasOwn(choice,'data'),actor);
    const controls=async()=>{
      for(const name of ['同意移出','拒绝移出','放弃','确认发动']){
        const expected=actor&&name.endsWith('移出');
        assert.equal(await button(name).count(),expected?1:0,label+' '+name);
        if(expected)await visible(button(name));
      }
    };
    await clean();await controls();await reload(frame);await clean();await controls();
    await shot('resumed');
    if(actor){
      const after=await rpc('send',()=>button(decision?'同意移出':'拒绝移出').click());
      assert.equal(after.game.choice,null);assert.equal(after.game.players[choice.actor].cell,decision?'r4c7':'r4c8');
      for(const name of ['同意移出','拒绝移出'])assert.equal(await button(name).count(),0);
      await clean();await shot(decision?'accepted':'refused');
    }
    if(watch){
      const exit=button('离开观战');await visible(exit);
      await rpc('leave',()=>exit.click());await page.getByRole('status').filter({hasText:'已退出观战'}).waitFor();
    }
    passed({actor:choice.actor,choiceKeys:Object.keys(choice),resumed:true,decision,left:watch});
  }
  await page.close();
}
try{
  browser=await chromium.launch({headless:true,executablePath:process.env.P4_REVIEW_BROWSER});
  report.browser=browser.version();
  for(const [i,[width,height]] of views.entries())await exercise({width,height},i);
  assert.equal(report.flows.length,49);
  console.log('D browser RPC verified: 49/49');
}catch(e){report.errors.push(e.stack);console.error(e);process.exitCode=1;}
finally{
  await browser?.close();await server.stop();
  await writeFile(join(out,'browser-review.json'),JSON.stringify(report,null,2)+'\n');
}
