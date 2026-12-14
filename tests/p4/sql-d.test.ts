import {stage4Actions} from '../../packages/game-core/src/stage4-view';
import {isDeepStrictEqual} from 'node:util';
import {afterAll,expect,it} from 'vitest';
import {database} from '../p2/database';
import {fixture as base,give,equip} from '../p2/p3-fixture';
import {dispatch,validateState,publicView} from '../../packages/game-core/src/index';
import {p4Initialize} from '../../packages/game-core/src/p4-policy';
import type {Command,GameState} from '../../packages/game-core/src/types';
import {writeFile} from 'node:fs/promises';
const db=await database(undefined,35);afterAll(()=>db.close());
const q=async(sql:string,args:unknown[]=[])=>{try{return(await db.query<{v:any}>(sql,args)).rows[0].v;}catch(e:any){throw Error(e.message+' '+e.where);}};
const runStamp=new Date().toISOString().replaceAll(/[:.]/g,'-');let serial=0;
function fixture(courses:(string|null)[]=['course-007',null,null,null],ids=['character-022','character-048','character-025','character-031']){const s=base('web-v0.1.24',ids);p4Initialize(s,courses);s.players.forEach((p,a)=>p.cell=['r4c6','r4c8','r1c2','r3c5'][a]);validateState(s);return s;}
async function go(s:GameState,body:any,ok=true,at=s.time+1){const cmd={id:'d-sql'+(++serial),revision:s.revision,actor:s.choice?.actor??s.active,...body} as Command,r=dispatch(s,cmd,at),sql=await q('select ml_private.dispatch($1::jsonb,$2::jsonb,$3) v',[JSON.stringify(s),JSON.stringify(cmd),at]);if(r.ok!==ok||sql.ok!==ok|| !isDeepStrictEqual(sql.state,JSON.parse(JSON.stringify(r.state)))){await writeFile(`artifacts/p4/d/sql-comparison-${runStamp}-${serial}.json`,JSON.stringify({s,cmd,at,r,sql},null,2));}expect(r.ok,r.error).toBe(ok);expect(sql.ok,sql.error).toBe(ok);expect(sql.state).toEqual(r.state);if(ok)validateState(r.state);else expect(r.state).toEqual(s);return r.state;}
it('D SQL candidate loads eight courses separately from53/76/191 and keeps C profile immutable',async()=>{const h=await q('select public.ml_health() v');expect(h).toMatchObject({engineRevision:35,courseDefinitions:8,ruleVersion:'web-v0.1.24'});for(const [v,n] of [['web-v0.1.23',6],['web-v0.1.24',8]] as const){const p=await q('select ml_private.version_catalog($1) v',[v]);expect(Object.keys(p.p4.courses)).toHaveLength(n);expect(p.runtimeData.characterIds).toHaveLength(53);expect(p.runtimeData.allCards).toHaveLength(191);}});
it('D SQL bath intent matches full TS state, fees, approved clear list and public action projection',async()=>{let s=fixture(['course-008',null,null,null]);s.stage3!.breadBlocked[0]=true;s.stage3!.breadPending[0]=true;s.stage3!.c!.blocked[0]=true;s.stage3!.f!.wounds[0]=1;s.stage4!.downPending[0]=true;s.stage4!.drawBlocked[0]=true;s.stage3!.jjExposed[0]=true;s=await go(s,{type:'course',kind:'bath',refund:2},false);s=await go(s,{type:'course',kind:'bath'});s=await go(s,{type:'course',kind:'bath'},false);const v=await q('select ml_private.public_view($1::jsonb,0) v',[JSON.stringify(s)]);expect(v.p4).toEqual(publicView(s,0).p4);});
it('D SQL 0AP commute enforces strict empty academy cell, one use and no basic move',async()=>{let s=fixture();s.players[1].cell='r1c3';s.players[0].ap=0;s=await go(s,{type:'course',kind:'commute',cell:'r1c2'},false);s=await go(s,{type:'course',kind:'commute',cell:'r4c8'});expect(s.players[0]).toMatchObject({cell:'r4c8',ap:0,moved:false});s=await go(s,{type:'course',kind:'commute',cell:'r4c8'},false);});
for(const accept of [true,false])it(`D SQL actual push private consent ${accept} matches saved TS continuation`,async()=>{let s=fixture([null,'course-007',null,null]);s=await go(s,{type:'skill',kind:'dog',target:1,direction:'left'});expect(s.choice?.kind).toBe('course-leave');for(const a of [0,1,2,3]){const v=await q('select ml_private.public_view($1::jsonb,$2) v',[JSON.stringify(s),a]);expect(v.p4).toEqual(publicView(s,a).p4);expect(v.choice?.data??{}).not.toHaveProperty('resume');}s=JSON.parse(JSON.stringify(s));s=await go(s,{type:'choose',choice:s.choice!.id,accept});expect(s.players[1].cell).toBe(accept?'r4c7':'r4c8');});

it('D SQL exact single distance and card loss provenance match actual TS card play',async()=>{for(const [cell,ok] of [['r4c6',true],['r4c7',false],['r4c5',false]] as const){let s=fixture([null,'course-007',null,null]);s.players[0].cell=cell;s.players[1].hp=s.players[1].maxHp=10;give(s,0,'basic-007#01');s=await go(s,{type:'play',card:'basic-007#01',targets:[1]},ok);expect(s.players[1].hp).toBe(ok?8:10);}});
it('D SQL group card keeps group identity even with one selected target',async()=>{let s=fixture([null,'course-007',null,null]);give(s,0,'basic-010#01');s=await go(s,{type:'play',card:'basic-010#01',targets:[1]},false);});
it('D SQL actual magma plus Small sharing academy is immune before shield/guard consumption',async()=>{let s=fixture([null,'course-007',null,null],['character-052','character-041','character-025','character-031']);s.players[0].cell='r4c8';s.players[1].hp=s.players[1].maxHp=10;s.players[1].shield=2;equip(s,1,'basic-070#01');s.stage4!.durability['basic-070#01']=2;s=await go(s,{type:'skill',kind:'magma'});expect(s.players[1]).toMatchObject({hp:10,shield:2});expect(s.stage4!.durability['basic-070#01']).toBe(2);});
it('D SQL consent timeout and merged monkey18 permission persist exactly across JSON save',async()=>{for(const accept of [true,false]){let s=fixture([null,'course-007',null,null],['character-022','character-016','character-025','character-031']);s=await go(s,{type:'skill',kind:'dog',target:1,direction:'left'});const choice=s.choice!.id,deadline=s.choice!.deadline;s=JSON.parse(JSON.stringify(s));s=accept?await go(s,{type:'choose',choice,accept:true}):await go(s,{type:'tick'},true,deadline);expect(s.choice).toBeNull();expect(Object.values(s.stage3!.e!.permissions)).toContain(accept);expect(s.events.filter(e=>e.type==='choice'&&e.text.endsWith('course-leave'))).toHaveLength(1);}});
it('D migration preserves saved v23 dispatch and does not attach D courses/state',async()=>{let s=base('web-v0.1.23',['character-048','character-008','character-025','character-031']);p4Initialize(s,['course-004',null,null,null]);s=await go(s,{type:'course',kind:'run',cell:'r3c4'});expect(s.version).toBe('web-v0.1.23');expect(s.p4).not.toHaveProperty('d');});

for(const [kind,hasCourse] of [['teleport',false],['teleport',true],['move',false]] as const){
 it(`D SQL west carry ${kind} with passenger commute=${hasCourse} matches TS at every command`,async()=>{
  let s=fixture([null,hasCourse?'course-007':null,null,null],['character-040','character-048','character-025','character-031']);
  s.players[0].cell='r3c7';
  s.players[1].cell='r2c7';
  const flight=kind==='teleport',allowed=!flight||hasCourse;
  if(flight)equip(s,0,'basic-074#01');
  else s.random.dice=[2,2];
  validateState(s);
  if(flight)s=await go(s,{type:'skill',kind:'flight',cell:'r3c8'});
  else {
   s=await go(s,{type:'move',direction:'right'});
   s=await go(s,{type:'step',path:['r3c8']});
  }
  expect(s.choice).toMatchObject({kind:'west-carry',actor:0,data:{kind}});
  const saved=JSON.stringify(s);
  s=JSON.parse(saved);
  for(const seat of [0,1,2,3]){
   const view=await q('select ml_private.public_view($1::jsonb,$2) v',[saved,seat]);
   expect(view.choice).toEqual(JSON.parse(JSON.stringify(publicView(s,seat).choice)));
   expect(view.p4).not.toHaveProperty('d');
   if(seat===0)expect(view.choice.options['1'].includes('r4c8')).toBe(allowed);
   else for(const key of ['data','options','targets'])expect(view.choice).not.toHaveProperty(key);
  }
  const choose={type:'choose',choice:s.choice!.id,target:1,cell:'r4c8'};
  if(!allowed)s=await go(s,choose,false);
  const cell=allowed?'r4c8':'r3c7';
  s=await go(s,{...choose,cell});
  expect(s.players[1].cell).toBe(cell);
  expect(s.choice).toBeNull();
 });
}

for(const scenario of ['wrong actor','stale choice','skip','timeout'] as const){
 it(`D SQL west carry after reload: ${scenario}`,async()=>{
  let s=fixture([null,null,null,null],['character-040','character-048','character-025','character-031']);
  s.players[0].cell='r3c7';
  s.players[1].cell='r2c7';
  equip(s,0,'basic-074#01');
  s=JSON.parse(JSON.stringify(await go(s,{type:'skill',kind:'flight',cell:'r3c8'})));
  expect(s.choice).toMatchObject({kind:'west-carry',actor:0});
  const {id,deadline}=s.choice!;
  const valid={type:'choose',choice:id,target:1,cell:'r3c7'};
  const budget=s.clock.remaining;
  if(scenario==='wrong actor'||scenario==='stale choice'){
   const invalid=scenario==='wrong actor'?{...valid,actor:2}:{...valid,choice:id+1};
   s=await go(s,invalid,false);
   expect(s.choice?.id).toBe(id);
   s=await go(s,valid);
   expect(s.players[1].cell).toBe('r3c7');
  }else{
   s=scenario==='timeout'?await go(s,{type:'tick'},true,deadline):await go(s,{type:'choose',choice:id});
   expect(s.players[1].cell).toBe('r2c7');
  }
  expect(s.choice).toBeNull();
  expect(s.queue).toEqual([]);
  expect(s.phase).toBe('action');
  expect(s.clock).toMatchObject({remaining:budget,since:s.time});
  expect(s.players[0].ap).toBe(18);
 });
}

const swapCard='basic-016#01',academy='r4c8',farm='r1c1';
function restore(s:GameState):GameState{
 const copy=JSON.parse(JSON.stringify(s));validateState(copy);return copy;
}
for(const entrant of [0,1])for(const allowed of [false,true]){
 it(`D SQL exchange checks entrant ${entrant} commute=${allowed} in preview, play and repeat`,async()=>{
  const s=fixture([0,1,2,3].map(a=>allowed&&a===entrant?'course-007':null));
  s.players[entrant].cell='r4c6';s.players[1-entrant].cell=academy;
  give(s,0,swapCard);
  const args=[JSON.stringify(s)],actions=(await q('select ml_private.public_view($1::jsonb,0) v',args)).actions.stage4;
  expect(actions.cards[swapCard].targets).toEqual(stage4Actions(s,0).cards[swapCard].targets);
  expect(actions.cards[swapCard].targets.includes(1)).toBe(allowed);
  const repeat={actor:0,definition:'basic-016',responseTo:null};
  expect(await q('select ml_p4d.p3g_repeat_legal($1::jsonb,$2::jsonb,1) v',[...args,JSON.stringify(repeat)])).toBe(allowed);
  const before=restore(s),end=await go(s,{type:'play',card:swapCard,targets:[1]},allowed);
  if(!allowed){expect(end).toEqual(before);return;}
  expect(end.players.slice(0,2).map(p=>p.cell)).toEqual([before.players[1].cell,before.players[0].cell]);
  expect(end.players[0].ap).toBe(before.players[0].ap-1);
  expect(end.discard.filter(c=>c===swapCard)).toHaveLength(1);
  expect(end.choice).toBeNull();
 });
}
for(const result of ['accept','reject','timeout','stale'] as const){
 it(`D SQL exchange reload ${result}: both land or neither, never spend twice`,async()=>{
  const s=fixture(['course-007','course-007',null,null]);give(s,0,swapCard);
  const cells=s.players.map(p=>p.cell),pending=restore(await go(s,{type:'play',card:swapCard,targets:[1]}));
  expect(pending.choice).toMatchObject({kind:'course-leave',actor:1});
  expect(pending.players.map(p=>p.cell)).toEqual(cells);
  // Simulate a saved continuation whose entrant is no longer eligible.
  if(result==='stale'){pending.p4!.courses[0]=null;validateState(pending);}
  const {id,deadline}=pending.choice!;
  const end=result==='timeout'?await go(pending,{type:'tick'},true,deadline)
   :await go(pending,{type:'choose',choice:id,accept:result!=='reject'});
  expect(end.players.map(p=>p.cell)).toEqual(result==='accept'?[cells[1],cells[0],cells[2],cells[3]]:cells);
  expect(end.players[0].ap).toBe(s.players[0].ap-1);
  expect(end.discard.filter(c=>c===swapCard)).toHaveLength(1);
  expect(end.choice).toBeNull();expect(end.queue).toEqual([]);expect(end.phase).toBe('action');
 });
}
async function plantWindow(eligible:boolean,victim='character-048',cell='r4c7',closed=false){
 const s=fixture([eligible?null:'course-007',eligible?'course-007':null,null,null],['character-022',victim,'character-025','character-031']);
 s.players[1].cell=cell;s.players[1].maxHp=s.players[1].hp=10;s.classic!.farmClosed=closed;
 equip(s,0,'basic-061#01');give(s,0,'basic-007#01');
 return restore(await go(s,{type:'play',card:'basic-007#01',targets:[1]}));
}
for(const eligible of [true,false]){
 it(`D SQL plant checks the victim, not the owner, at offer and reload: eligible=${eligible}`,async()=>{
  const s=await plantWindow(eligible),choose={type:'choose',choice:s.choice!.id,cell:academy};
  expect(s.choice).toMatchObject({kind:'gear-plant',actor:0,source:1,cells:eligible?[farm,academy]:[farm]});
  if(!eligible){
   await go(s,choose,false);
   const stale=restore(s);stale.choice!.cells=[farm,academy];await go(restore(stale),choose,false);
  }
  const cell=eligible?academy:farm,end=await go(s,{...choose,cell});
  expect(end.players[1]).toMatchObject({cell,hp:8});expect(end.choice).toBeNull();
 });
}
it('D SQL plant with no eligible cell skips the window',async()=>{
 const s=await plantWindow(false,'character-048','r4c7',true);
 expect(s.players[1].cell).toBe('r4c7');expect(s.phase).toBe('action');expect(s.choice).toBeNull();
});
it('D SQL plant teleport propagates its kind through west carry',async()=>{
 const s=await plantWindow(false,'character-040');
 const carry=restore(await go(s,{type:'choose',choice:s.choice!.id,cell:farm}));
 expect(carry.choice).toMatchObject({kind:'west-carry',actor:1,data:{kind:'teleport'}});
 const end=await go(carry,{type:'choose',choice:carry.choice!.id});
 expect(end.choice).toBeNull();expect(end.players[1].cell).toBe(farm);
});
for(const accept of [true,false]){
 it(`D SQL plant consent=${accept} keeps the forced teleport and its original source after reload`,async()=>{
  const s=await plantWindow(true,'character-048',academy);
  const pending=restore(await go(s,{type:'choose',choice:s.choice!.id,cell:farm}));
  expect(pending.choice).toMatchObject({kind:'course-leave',actor:1});
  expect(pending.p4!.d!.pendingConsent?.resume[0]).toMatchObject({action:'e-relocate',actor:1,data:{source:0,kind:'teleport',cell:farm,voluntary:false}});
  const end=await go(pending,{type:'choose',choice:pending.choice!.id,accept});
  expect(end.players[1].cell).toBe(accept?farm:academy);
  expect(end.choice).toBeNull();expect(end.p4!.d!.pendingConsent).toBeNull();
 });
}

it('D SQL migration leaves saved v23 exchange and plant academy entry unchanged',async()=>{
 const old=()=>{
  const s=base('web-v0.1.23',['character-022','character-048','character-025','character-031']);
  p4Initialize(s,[null,null,null,null]);
  s.players[0].cell='r4c6';s.players[1].cell=academy;
  return s;
 };
 const swap=old();give(swap,0,swapCard);
 const swapView=await q('select ml_private.public_view($1::jsonb,0) v',[JSON.stringify(swap)]);
 expect(swapView.actions.stage4.cards[swapCard].targets).toContain(1);
 const swapped=await go(swap,{type:'play',card:swapCard,targets:[1]});
 expect(swapped.players[0].cell).toBe(academy);expect(swapped.players[1].cell).toBe('r4c6');
 const plant=old();plant.players[1].cell='r4c7';plant.classic!.farmClosed=true;
 equip(plant,0,'basic-061#01');give(plant,0,'basic-007#01');
 const open=restore(await go(plant,{type:'play',card:'basic-007#01',targets:[1]}));
 expect(open.choice).toMatchObject({kind:'gear-plant',cells:[academy]});
 const end=await go(open,{type:'choose',choice:open.choice!.id,cell:academy});
 expect(end.players[1].cell).toBe(academy);expect(end.p4).not.toHaveProperty('d');
});
