// Component review only: real TS state, intercepted browser requests, no SQL or online server.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {build} from 'esbuild';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE??'playwright');
const out=process.argv[2]??'artifacts/p4/d1-ui-browser-'+Date.now();
await mkdir(out,{recursive:true});
const bundle=await build({bundle:true,write:false,outfile:'ui.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},
 stdin:{loader:'tsx',resolveDir:process.cwd(),contents:`
 import {createRoot} from 'react-dom/client';
 import OnlineBoard from './apps/client/src/OnlineBoard';
 import SpectatorBoard from './apps/client/src/SpectatorBoard';
 import DraftBoard from './apps/client/src/DraftBoard';
 import './apps/client/src/style.css';
 import './apps/client/src/online.css';
 import {draftFixture,leaveFixture} from './tests/p4/ui-d1-fixture';
 const scene=location.search.slice(1);
 const noop=()=>{},send=intent=>window.intents.push(intent);
 window.intents=[];
 const props={busy:false,animations:false,onToggleAnimations:noop};
 const snapshot=scene==='role'||scene==='course'?draftFixture(scene==='course'):leaveFixture(scene==='watch'?null:Number(scene));
 window.choice=snapshot.game?.choice?.id;
 window.offer=snapshot.draft?.offer?.id;
 createRoot(document.getElementById('root')).render(<main className="online-app">
 {snapshot.draft?<DraftBoard {...snapshot} busy={false} send={send}/>:snapshot.role==='spectator'?
 <SpectatorBoard snapshot={snapshot} {...props} onLeave={noop}/>:
 <OnlineBoard snapshot={snapshot} send={send} {...props} onRematch={noop}/>}
 </main>);
 `}});
const html='<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/ui.css"><div id="root"></div><script src="/ui.js"></script></html>';
const browser=await chromium.launch({headless:true,executablePath:process.env.P4_REVIEW_BROWSER});
const evidence=[];
try{
 for(const [width,height] of [[1200,900],[390,844],[320,740],[844,390]]){
  const page=await browser.newPage({viewport:{width,height},isMobile:width!==1200,hasTouch:width!==1200});
  page.setDefaultTimeout(5000);
  const errors=[];
  page.on('pageerror',error=>errors.push(String(error)));
  await page.route('**/*',route=>{
   const {pathname}=new URL(route.request().url());
   if(pathname==='/')return route.fulfill({contentType:'text/html',body:html});
   const file=bundle.outputFiles.find(f=>f.path.endsWith(pathname.slice(1)));
   return file?route.fulfill({contentType:pathname.endsWith('.js')?'application/javascript':'text/css',body:file.text}):route.abort();
  });
  for(const scene of ['1','0','2','3','watch','course','role']){
   const label=width+'x'+height+'-'+scene;
   await page.goto('http://127.0.0.1/?'+scene);
   await page.locator('main').waitFor();
   const button=name=>page.getByRole('button',{name,exact:true});
   for(const name of ['放弃','确认发动','同意移出','拒绝移出']){
    assert.equal(await button(name).count(),scene==='1'&&name.endsWith('移出')?1:0,label+' '+name);
   }
   if(scene==='1'){
    await button('同意移出').scrollIntoViewIfNeeded();
    for(const name of ['同意移出','拒绝移出'])await button(name).click();
    const choice=await page.evaluate(()=>window.choice);
    assert.deepEqual(await page.evaluate(()=>window.intents),[true,false].map(accept=>({type:'choose',choice,accept})));
   }
   if(scene==='course'||scene==='role'){
    const course=scene==='course',status=page.locator('.draft-confirm [role=status]');
    assert.equal(await status.innerText(),course?'请选择一门课程或不修':'请选择一个候选角色');
    await status.scrollIntoViewIfNeeded();
    await page.screenshot({path:out+'/'+label+'-initial.png',fullPage:true});
    assert.equal(await page.locator('.draft-candidate').count(),course?9:3);
    const pick=course?button('选择不修'):page.locator('.draft-candidate').first();
    await pick.click();
    if(course)assert.equal(await status.innerText(),'已选：不修');
    await page.locator('.draft-confirm button').click();
    const intents=await page.evaluate(()=>window.intents);
    assert.equal(intents.length,1);
    assert.equal(intents[0].offer,await page.evaluate(()=>window.offer));
    assert.equal(intents[0].type,'draft-pick');
    if(course)assert.equal(intents[0].character,'none');
    else assert.match(intents[0].character,/^character-/);
   }
   assert.deepEqual(errors,[],label);
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   assert.ok(overflow<=1,label+' overflow '+overflow);
   await page.screenshot({path:out+'/'+label+'.png',fullPage:true});
   evidence.push({width,height,scene,overflow,intents:await page.evaluate(()=>window.intents)});
   console.log(label,'OK');
  }
  await page.close();
 }
} finally {
 await browser.close();
 await writeFile(out+'/review.json',JSON.stringify(evidence,null,2));
}
assert.equal(evidence.length,28);
console.log('D1 UI 28/28');
