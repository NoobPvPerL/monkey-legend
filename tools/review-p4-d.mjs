// Isolated manual review and browser test fixture. No gateway, cloud or account.
import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {PGlite} from '@electric-sql/pglite';
import {readdir,readFile} from 'node:fs/promises';

const version='web-v0.1.24';
const offers=['course-001','course-002','course-003','course-004','course-005','course-006','course-007','course-008','none'];
const scenes=['draft','leave','leave0','commute','bath'];
const fixtureScope='Local PGlite 035; anon public.ml_room/ml_watch. Real draft; controlled midgame and clock for course actions. No production, Socket.IO or physical devices.';

async function dependencies(){
  const result=await build({bundle:true,write:false,platform:'node',format:'esm',
    stdin:{resolveDir:process.cwd(),contents:
      "export {createGame,dispatch,validateState} from './packages/game-core/src/index.ts';"+
      "export {commandSchema} from './packages/online/src/protocol.ts';"}});
  return import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].contents).toString('base64'));
}

export async function fixture(){
  const {createGame,dispatch,validateState,commandSchema}=await dependencies();
  const db=new PGlite();
  await db.waitReady;
  await db.exec('create role anon; create role authenticated;');
  const files=(await readdir('database/migrations')).filter(f=>f.endsWith('.sql')&&Number(f.slice(0,3))<=35).sort();
  let sha035;
  for(const file of files){
    const sql=await readFile('database/migrations/'+file,'utf8');
    if(file.startsWith('035_'))sha035=createHash('sha256').update(sql).digest('hex');
    await db.exec(sql);
  }
  assert(sha035);
  const q=async(sql,...args)=>(await db.query(sql,args)).rows[0].v;
  const health=await q('select public.ml_health() v');
  assert(health.ok&&health.p4DReady&&health.engineRevision===35&&health.courseDefinitions===8&&health.godDefinitions===0);
  let at=1000;
  async function clock(){
    await db.exec("create or replace function ml_private.now_ms() returns bigint language sql as 'select "+(++at)+"::bigint'");
  }
  async function init(scene,viewer='actor'){
    assert(scenes.includes(scene));
    assert(['actor','0','1','2','3','watch'].includes(viewer));
    await clock();
    const people=Array.from({length:5},(_,i)=>({name:'D审核'+(i+1),token:randomBytes(32).toString('hex'),epoch:1}));
    let roomId,matchId,code,seat,frame;
    const history=[];
    async function rpc(i,op,body={},reject=false){
      const fn=i===4?'ml_watch':'ml_room';
      const packet={...people[i],op,roomId,requestId:randomUUID(),...body};
      await db.exec('set role anon');
      let response;
      try{response=await q('select public.'+fn+'($1::jsonb) v',JSON.stringify(packet));}
      finally{await db.exec('reset role');}
      assert.equal(response.ok,!reject,fn+' '+op+': '+response.error);
      history.push({rpc:'public.'+fn,op,seat:i,ok:response.ok,epoch:response.snapshot?.epoch,at});
      return response.snapshot;
    }
    const stored=()=>q('select game v from ml_private.rooms where id=$1',roomId);
    const view=i=>rpc(i,'view');
    async function play(i,intent,revision){
      const before=await stored();
      await clock();
      const msg=commandSchema.parse({op:'game',requestId:randomUUID(),matchId,revision,intent});
      const snapshot=await rpc(i,'game',msg);
      const after=await stored();
      const ts=dispatch(before,{...msg.intent,id:after.seen.at(-1),actor:i,revision},at);
      assert(ts.ok,ts.error);
      validateState(ts.state);
      assert.deepEqual(after,JSON.parse(JSON.stringify(ts.state)),'TS/SQL complete game state');
      Object.assign(history.at(-1),{intent:msg.intent,revision,fullStateCompared:true});
      return snapshot;
    }
    async function pick(i,d,character){
      const msg=commandSchema.parse({op:'draft-pick',requestId:randomUUID(),matchId,revision:d.revision,offer:d.offer.id,character});
      const snapshot=await rpc(i,'draft-pick',msg);
      history.at(-1).character=character;
      return snapshot;
    }
    ({roomId,code}=await rpc(0,'create'));
    for(let i=1;i<4;i++)await rpc(i,'join',{code});
    for(let i=0;i<4;i++)await rpc(i,'ready',{roomRevision:(await view(i)).roomRevision,ready:true});
    const start=await rpc(0,'start',{roomRevision:(await view(0)).roomRevision});
    assert.equal(start.draft.catalogVersion,version);matchId=start.matchId;
    async function draft(){
      const i=(await view(0)).draft.offer.actor,d=(await view(i)).draft;
      assert.equal(d.offer.actor,i);
      assert(!Object.hasOwn((await view((i+1)%4)).draft.offer,'candidates'));
      if(d.status==='courses')assert.deepEqual(d.offer.candidates,offers);
      return {i,d};
    }
    for(let k=0;k<4;k++){
      const {i,d}=await draft();await pick(i,d,d.offer.candidates[0]);
    }
    const proposed=(await draft()).i;
    const leave=scene==='leave'||scene==='leave0';
    const target=scene==='leave'?1:0,source=1-target;
    if(scene!=='draft'){
      for(let k=0;k<4;k++){
        const {i,d}=await draft();await pick(i,d,i===target?(scene==='bath'?'course-008':'course-007'):i===3?'course-006':'none');
      }
      const courses=(await stored()).p4.courses;
      const characters=['character-048','character-048','character-025','character-031'];
      characters[source]='character-022';
      const state=createGame({mode:'ffa',ruleVersion:version,seed:42,seats:[0,1,2,3],first:leave?source:target,
        characters,courses},at);
      for(const p of state.players){
        p.cell=p.seat===target?(leave?'r4c8':'r1c3'):p.seat===source?'r4c6':p.seat===2?'r1c2':'r3c5';
        // Leave the pushed player empty to keep an unrelated water-discard window out of this scenario.
        p.ap=6;state.deck.push(...p.hand.splice(leave&&p.seat===target?0:1));
      }
      if(scene==='bath')state.stage3.breadBlocked[0]=true;
      state.choice=null;state.queue=[];state.active=leave?source:target;state.phase='action';state.clock={remaining:60000,since:at};
      validateState(state);
      await db.query('update ml_private.rooms set game=$2::jsonb where id=$1',[roomId,JSON.stringify(state)]);
      if(leave){
        await play(source,{type:'skill',kind:'dog',target,direction:'left'},state.revision);
        const open=await stored();
        assert.equal(open.choice.kind,'course-leave');assert.equal(open.choice.actor,target);
        assert.equal(open.choice.deadline-at,30000);
        await rpc(source,'game',{matchId,revision:open.revision,intent:{type:'choose',choice:open.choice.id,accept:true}},true);
        assert.deepEqual(await stored(),open);
      }
    }
    seat=viewer==='watch'?4:viewer==='actor'?(scene==='draft'?proposed:target):Number(viewer);
    if(seat===4)people[4].epoch=(await rpc(4,'join',{code})).epoch;
    frame=await view(seat);
    async function verify(){
      const g=frame.game;
      if(!g)return;
      const saved=await stored();
      assert.equal(g.version,version);
      assert.deepEqual(g.p4.courses,saved.p4.courses);
      assert(!('d' in g.p4||'random' in g||'queue' in g||'cardStack' in g||'deck' in g));
      for(let i=0;i<4;i++){
        if(seat===4||seat===i)assert.deepEqual(g.players[i].hand,saved.players[i].hand);
        else assert(!('hand' in g.players[i]));
      }
      if(seat===4){assert.equal(g.p4.action,null);assert.deepEqual(g.actions,{targets:{},steps:[]});}
      if(g.choice?.kind==='course-leave'){
        const {id,kind,actor,deadline,source}=saved.choice;
        assert.deepEqual(g.choice,{id,kind,actor,deadline,source,...(seat===actor?{data:saved.choice.data}:{})},'leave projection seat='+seat);
        assert(!JSON.stringify(g).includes('"pendingConsent"'));
      }
    }
    await verify();
    async function resume(){
      const before=frame,previous=people[seat].epoch;
      frame=await rpc(seat,'resume');people[seat].epoch=frame.epoch;
      assert(frame.epoch>previous);assert.equal(frame.memberId,before.memberId);assert.equal(frame.matchId,matchId);
      assert.deepEqual(frame.game?.choice,before.game?.choice);
      assert.deepEqual(frame.draft?.offer,before.draft?.offer);
      await verify();return frame;
    }
    async function send(intent){
      assert(seat!==4);
      if(scene==='draft'){
        const d=frame.draft;
        assert(d?.status==='courses'&&d.offer.actor===seat&&d.offer.id===intent.offer&&intent.type==='draft-pick');
        assert(offers.includes(intent.character));
        frame=await pick(seat,d,intent.character);
        const first=frame.draft;
        assert(!Object.hasOwn(first.offer,'candidates'));
        assert.notEqual(first.offer.actor,seat);
        await rpc(seat,'draft-pick',{matchId,revision:first.revision,offer:first.offer.id,character:'course-001'},true);
        assert.deepEqual((await view(seat)).draft,first);
        for(let k=0;k<3;k++){
          const {i,d:next}=await draft();await pick(i,next,'none');
        }
        frame=await view(seat);
        const expected=Array(4).fill(null);expected[seat]=intent.character==='none'?null:intent.character;
        assert.deepEqual(frame.game.p4.courses,expected);
        validateState(await stored());
      }else{
        const g=frame.game;
        if(leave)assert(seat===target&&intent.type==='choose'&&intent.choice===g.choice?.id&&typeof intent.accept==='boolean');
        else assert(seat===target&&intent.type==='course'&&intent.kind===scene);
        frame=await play(seat,intent,g.revision);
        const after=await stored();
        if(leave){
          assert.equal(after.players[target].cell,intent.accept?'r4c7':'r4c8');
          assert.equal(after.choice,null);assert.equal(after.p4.d.pendingConsent,null);
          assert.equal(after.players[source].ap,5);assert.equal(after.clock.remaining,g.clock.remaining);
        }else if(scene==='commute'){
          assert.equal(after.players[0].cell,'r4c8');assert.equal(after.players[0].ap,6);assert.equal(after.players[0].moved,false);
          assert.equal(after.stage3.basicUsed[0],0);
        }else{
          assert.equal(after.players[0].ap,4);assert.equal(after.stage3.breadBlocked[0],false);
        }
      }
      await verify();return frame;
    }
    async function exit(){assert.equal(seat,4);await rpc(4,'leave');}
    return {frame,send,exit,resume,history};
  }
  return {init,close:()=>db.close(),sha035};
}

// Local-only fixed allowlist, one unguessable review handle per viewer. The browser
// receives its own RPC projection only, never a database state, logs or player tokens.
export async function review(port=5484){
  const origin='http://127.0.0.1:'+port;
  const bundle=await build({entryPoints:['tests/browser/p4-d-review.tsx'],bundle:true,write:false,
    outfile:'review.js',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'}});
  const html='<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<title>P4 D · 隔离 RPC 审核</title><link rel="stylesheet" href="/review.css"></head>'+
    '<body><div id="root"></div><script src="/review.js"></script></body></html>';
  const files=new Map([['/review',['text/html',html]],['/favicon.ico',['image/x-icon','']]]);
  for(const f of bundle.outputFiles){
    const css=f.path.endsWith('.css');files.set(css?'/review.css':'/review.js',[css?'text/css':'text/javascript',f.text]);
  }
  const assets=await readFile('public/references/index.json','utf8');
  files.set('/references/index.json',['application/json',assets]);
  const images=new Set(Object.values(JSON.parse(assets)).filter(p=>/^\/references\/[\w-]+\.(png|jpg|jpeg)$/i.test(p)));
  for(const course of offers.slice(0,-1))assert(images.has('/references/'+course+'.jpg'),'Missing '+course+'; prepare D assets before review');
  const {init,close,sha035}=await fixture(),contexts=new Map(),traces=[];
  let queue=Promise.resolve();
  const server=createServer((req,res)=>{
    const fail=(code,message)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify({error:message}));};
    if(req.headers.host!=='127.0.0.1:'+port)return fail(403,'Loopback only');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'");
    const path=req.url.split('?')[0];
    if(req.method==='GET'&&files.has(path)){
      const [type,content]=files.get(path);res.writeHead(200,{'Content-Type':type+'; charset=utf-8'});res.end(content);return;
    }
    if(req.method==='GET'&&images.has(path)){
      readFile('public'+path).then(content=>{
        res.writeHead(200,{'Content-Type':path.endsWith('.png')?'image/png':'image/jpeg'});res.end(content);
      },()=>fail(404,'Reference not found'));return;
    }
    if(path!=='/rpc'||req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return fail(403,'Review only');
    const run=async()=>{
      try{
        let raw='';for await(const chunk of req){raw+=chunk;assert(raw.length<4096);}
        const {op,scene,viewer,id,intent}=JSON.parse(raw);
        let result;
        if(op==='open'){
          const context=await init(scene,viewer);
          const handle=randomUUID();contexts.set(handle,context);
          traces.push({scene,viewer,history:context.history});
          result={id:handle,snapshot:context.frame};
        }else{
          const c=contexts.get(id);assert(c,'Unknown review session');
          if(op==='leave'){await c.exit();contexts.delete(id);result={left:true};}
          else{
            assert(op==='resume'||op==='send');
            result={id,snapshot:op==='resume'?await c.resume():await c.send(intent)};
          }
        }
        res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(result));
      }catch(e){
        console.error(e.stack.slice(0,1500));fail(500,'审核失败，详见本机终端');
      }
    };
    queue=queue.then(run,run);
  });
  try{
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
  }catch(error){await close();throw error;}
  return {origin,traces,scope:fixtureScope,sha035,async stop(){
    await new Promise(done=>server.close(done));await queue;await close();
  }};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const {origin}=await review();
  console.log(fixtureScope);
  for(const scene of scenes)console.log(origin+'/review?scene='+scene);
  console.log('追加 &viewer=0、1、2、3 或 watch 查看其它身份。刷新为同席重连；新开链接为独立房间。');
}
