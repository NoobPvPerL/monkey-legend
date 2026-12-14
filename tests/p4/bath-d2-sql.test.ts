import {afterAll,describe,expect,it} from 'vitest';
import {database} from '../p2/database';
import {fixture,give,equip,run} from '../p2/p3-fixture';
import {p4Initialize} from '../../packages/game-core/src/p4-policy';
import {validateState} from '../../packages/game-core/src/index';
import type {GameState} from '../../packages/game-core/src/types';

const db=await database(undefined,35);
afterAll(()=>db.close());
function setup(version:'web-v0.1.23'|'web-v0.1.24'='web-v0.1.24',actor='character-048'){
 const s=fixture(version,[actor,'character-003','character-025','character-024']);
 s.order=[0,1,2,3];s.cursor=0;
 p4Initialize(s,version==='web-v0.1.24'?['course-008',null,null,null]:[null,null,null,null]);
 s.players.forEach((p,i)=>{p.cell=['r1c2','r1c3','r2c4','r2c5'][i];});
 validateState(s);return s;
}
const saved=(s:GameState):GameState=>JSON.parse(JSON.stringify(s));
const choose=(s:GameState,card:string|null)=>run(db,saved(s),{type:'choose',choice:s.choice!.id,card});
async function lmm(s:GameState){
 give(s,0,'basic-026#01');give(s,1,'basic-039#01');give(s,2,'basic-045#01');
 s.random.dice=[1];s=await run(db,s,{type:'skill',kind:'quote-cost',card:'basic-026#01'});
 return run(db,s,{type:'play',card:'basic-026#01',targets:[]});
}
async function force(){
 const s=setup();give(s,0,'basic-011#01');give(s,1,'basic-003#01');give(s,2,'basic-004#01');
 return run(db,s,{type:'play',card:'basic-011#01',targets:[]});
}
describe('D2 legal commands on controlled deals, TS vs dispatch through 035',()=>{
 it('LMM after Bath is new, paid once on reload; no Bath during the tax window',async()=>{
  let s=await lmm(await run(db,setup(),{type:'course',kind:'bath'}));
  expect(s.choice).toMatchObject({kind:'board-tax',actor:1,data:{mode:'lmm',cardSerial:1}});
  expect(s.queue).toContainEqual(expect.objectContaining({action:'board-pay',actor:2,data:{mode:'lmm',cardSerial:1}}));
  s=await run(db,s,{type:'course',kind:'bath',actor:0},false);
  s=await choose(s,'basic-039#01');expect(s.players[0].hand).toContain('basic-039#01');
  s=await choose(s,'basic-045#01');expect(s.players[2].hand).not.toContain('basic-045#01');
  expect(s.choice).toBeNull();
 });
 it('v23 retains its original task and tax choice payload',async()=>{
  let s=await lmm(setup('web-v0.1.23'));expect(s.choice?.data).toEqual({mode:'lmm'});
  s=await choose(s,'basic-039#01');s=await choose(s,'basic-045#01');expect(s.choice).toBeNull();
 });
 it('forced-card preserves valid payment and fallback HP across reload',async()=>{
  let s=await force();expect(s.choice).toMatchObject({kind:'forced-card',actor:1});
  s=await choose(s,'basic-003#01');expect(s.discard).toContain('basic-003#01');
  const hp=s.players[2].hp;s=await choose(s,null);expect(s.players[2].hp).toBe(hp-1);
 });
 it('Huangchong second logical LMM retains first root and resolves both choices',async()=>{
  let s=setup('web-v0.1.24','character-021');give(s,1,'basic-007#01');s=await lmm(s);
  const root=s.cardStack!.stack.at(-1)!.serial;
  s=await choose(s,'basic-039#01');s=await choose(s,'basic-045#01');
  expect(s.cardStack!.stack.at(-1)).toMatchObject({p4d:{root},g:{copy:2},serial:root+1});
  expect(s.choice).toMatchObject({actor:1,data:{mode:'lmm',cardSerial:root}});
  s=await choose(s,'basic-007#01');expect(s.discard.filter(v=>v==='basic-026#01')).toHaveLength(1);
 });
});

// These tests inject a watermark or a queued job into a controlled state. They do not
// claim that a player can invoke Bath in the middle of a card or open a new window.
describe('D2 synthetic pending-loss contracts, isolated SQL',()=>{
 async function q(expr:string,s:GameState,t:object){
  return (await db.query<{v:GameState}>('select ml_p4d.'+expr+' v',[JSON.stringify(s),JSON.stringify(t)])).rows[0].v;
 }
 function washed(){const s=setup();s.cardStack!.serial=9;s.p4!.d!.washThroughSerial[1]=4;return s;}
 function pending(s:GameState,definition:string){
  const c={actor:0,serial:9,p4d:{root:4},definition,card:definition+'#01',targets:[1,2],cancelled:[],effect:{origin:'card'}};
  s.cardStack!.stack.push(c as any);return c;
 }
 const map=(s:GameState,t:object)=>q('stage4_map_task($1::jsonb,$2::jsonb,1001)',s,t);
 for(const mode of ['lmm','tribute'])it(mode+' rechecks before opening, debiting or dealing fallback HP',async()=>{
  const s=washed(),job={action:'board-pay',actor:1,source:0,data:{mode,cardSerial:4}};
  const noCards=await map(s,job);expect(noCards.players).toEqual(s.players);expect(noCards.queue).toEqual([]);
  expect(noCards.events).toEqual(s.events);
  give(s,1,'basic-039#01');expect((await map(s,job)).choice).toBeNull();
  const future=await map(s,{...job,data:{mode,cardSerial:5}});
  expect(future.choice).toMatchObject({actor:1,data:{mode,cardSerial:5}});
  const other=await map(s,{...job,actor:2});expect(other.events.some(e=>e.type==='tax')).toBe(true);
  expect(other.queue[0].data).toMatchObject({hits:[{target:2,source:0,cardSerial:4}]});
 });
 it('terrain payment and independent hits do not inherit the active card watermark',async()=>{
  const s=washed();pending(s,'basic-026');
  const paid=(await db.query<{v:GameState}>("select ml_p4d.stage4_pay($1::jsonb,1,0,'desert',null,false) v",[JSON.stringify(s)])).rows[0].v;
  expect(paid.queue[0].data).toMatchObject({hits:[{target:1,source:0}]});
  expect((paid.queue[0].data as {hits:object[]}).hits[0]).not.toHaveProperty('cardSerial');
  for(const category of ['skill','environment']){
   const hit={target:1,amount:1,source:category==='skill'?0:null,category};
   const ok=(await db.query<{v:boolean}>('select ml_p4d.p4d_damage_allowed($1::jsonb,$2::jsonb) v',[JSON.stringify(s),JSON.stringify(hit)])).rows[0].v;
   expect(ok).toBe(true);
  }
 });
 it('theft: resolve by actual target; never consume a random draw for a cancelled target',async()=>{
  const s=washed();give(s,1,'basic-039#01');const c=pending(s,'basic-024');
  Object.assign(c,{stage4:{take:'hand'},targets:[1]});
  const r=await q('stage4_equipment_task($1::jsonb,$2::jsonb,1001)',s,{action:'effect',serial:9});
  expect(r.players).toEqual(s.players);expect(r.random).toEqual(s.random);
  expect(r.events.some(e=>e.type==='transfer')).toBe(false);
  expect(r.queue).toContainEqual({kind:'stage3',action:'cleanup',serial:9});
 });
 it('saved forced-card job will not request a card or deal HP to a washed victim',async()=>{
  const s=washed();give(s,1,'basic-003#01');pending(s,'basic-011');
  const r=await q('stage4_counter_task($1::jsonb,$2::jsonb,1001)',s,{action:'stage4-deliver',actor:1,serial:9});
  expect(r.choice).toBeNull();expect(r.players).toEqual(s.players);
 });
 it('board-pay without metadata: infer only matching source, victim and card, never desert or another root',async()=>{
  const s=washed();give(s,1,'basic-039#01');const c=pending(s,'basic-026');
  const t={action:'board-pay',actor:1,source:0,data:{mode:'lmm'}};
  expect((await map(s,t)).choice).toBeNull();
  expect((await map(s,{...t,source:3})).choice?.kind).toBe('board-tax');
  c.targets=[2];expect((await map(s,t)).choice?.kind).toBe('board-tax');
  c.targets=[1];c.definition='basic-031';expect((await map(s,t)).choice?.kind).toBe('board-tax');
 });
 for(const [kind,key] of [['board-tax','cardSerial'],['forced-card','serial']] as const)
 it(kind+' keeps seat 0 private data out of other and spectator views',async()=>{
  const s=kind==='board-tax'?await lmm(setup()):await force();
  // Synthetic seat 0 window: watch_view starts with seat 0's projection.
  const ch=s.choice!;ch.actor=0;ch.source=1;
  const projection=(await db.query<{v:any}>(`with r as (
   select jsonb_populate_record(null::ml_private.rooms,jsonb_build_object('game',$1::jsonb,'members','[]'::jsonb,'status','playing')) as row
  ) select jsonb_build_object('actor',ml_p4d.public_view($1::jsonb,0)->'choice',
      'other',ml_p4d.public_view($1::jsonb,1)->'choice',
      'watch',ml_p4d.watch_view(r.row,null::ml_private.spectators,1002)->'game') v from r`,[JSON.stringify(s)])).rows[0].v;
  expect(projection.actor.data[key]).toBe(1);
  expect(projection.actor.cards).toEqual(ch.cards);
  const expected={id:ch.id,kind,actor:0,deadline:ch.deadline,source:1};
  expect(projection.other).toEqual(expected);expect(projection.watch.choice).toEqual(expected);
  expect(projection.watch.players.map((p:{hand:string[]})=>p.hand)).toEqual(s.players.map(p=>p.hand));
 });
 it('forced card rechecks active serial and payer before resuming or timing out',async()=>{
  const state=await force(),stale=saved(state);
  stale.choice!.data={serial:99};await run(db,stale,{type:'choose',choice:stale.choice!.id,card:'basic-003#01'},false);
  state.p4!.d!.washThroughSerial[1]=1;
  for(const body of [{type:'choose',choice:state.choice!.id,card:'basic-003#01'},{type:'choose',choice:state.choice!.id},{type:'tick'}]){
   const after=await run(db,saved(state),body,true,body.type==='tick'?state.choice!.deadline:state.time+1);
   expect(after.players[1]).toEqual(state.players[1]);expect(after.choice).toMatchObject({kind:'forced-card',actor:2});
  }
 });
 for(const mode of ['lmm','tribute'])it(mode+' root recheck on old and new saved choices, including timeout',async()=>{
  let s=fixture('web-v0.1.24',['character-022','character-048','character-025','character-003']);
  p4Initialize(s,['course-008','course-008',null,null]);s.players.forEach((p,i)=>p.cell=['r1c4','r1c3','r2c4','r2c5'][i]);
  const card=mode==='lmm'?'basic-026#01':'basic-031#01';
  give(s,0,card);give(s,1,'basic-039#01');give(s,2,'basic-045#01');s.random.dice=[1];
  s=await run(db,s,{type:'skill',kind:'quote-cost',card});s=await run(db,s,{type:'play',card,targets:[]});
  for(let i=0;i<4&&s.choice?.kind==='board-path';i++)s=await run(db,s,{type:'choose',choice:s.choice.id,option:Object.keys(s.choice.options!)[0]});
  expect(s.choice).toMatchObject({kind:'board-tax',actor:1,data:{mode,cardSerial:1}});
  for(const legacy of [false,true]){
   const t=saved(s);if(legacy)t.choice!.data={mode};
   t.p4!.d!.washThroughSerial[1]=1;
   const after=legacy?await run(db,t,{type:'tick'},true,t.choice!.deadline):await choose(t,'basic-039#01');
   expect(after.players[1]).toEqual(t.players[1]);expect(after.players[0]).toEqual(t.players[0]);
   expect(after.choice).toMatchObject({actor:2,data:{mode,cardSerial:1}});
  }
 });
 it('paired equipment checks the owner after replacement; detached cost stays paid even if transfer is washed',async()=>{
  let s=fixture('web-v0.1.24',['character-021','character-048','character-025','character-003']);
  p4Initialize(s,['course-008','course-008',null,null]);s.players.forEach((p,i)=>p.cell=['r1c4','r1c3','r2c4','r2c5'][i]);
  give(s,0,'basic-054#01');s=await run(db,s,{type:'play',card:'basic-054#01',targets:[]});
  const item=s.stage3!.equipment[0][0];
  const skill=saved(s);skill.p4!.d!.washThroughSerial[0]=2;
  const gear=(await db.query<{v:object}>('select ml_p4d.stage4_gear_snapshot($1::jsonb,0,$2) v',[JSON.stringify(s),item])).rows[0].v;
  const independent=await q('p3g_equipment_task($1::jsonb,$2::jsonb,1005)',skill,{actor:1,action:'g-paired-transfer',data:{source:0,gear}});
  expect(independent.stage3!.equipment[1]).toContain(item);
  equip(s,1,'basic-052#01');equip(s,1,'basic-053#01');give(s,1,'basic-024#01');s.active=s.cursor=1;
  s=await run(db,s,{type:'play',card:'basic-024#01',targets:[0],take:'equipment',item,replacement:'basic-052#01'});
  expect(s.choice).toMatchObject({kind:'gear-loss',actor:1});
  for(const legacy of [false,true]){
   const copy=saved(s);const transfer=copy.queue.find(t=>t.action==='g-paired-transfer')!;
   expect(transfer.data).toMatchObject({source:0,replaced:true,cardSerial:3});
   if(legacy)delete (transfer.data as {cardSerial?:number}).cardSerial;
   copy.p4!.d!.washThroughSerial[0]=3;
   const after=await run(db,copy,{type:'choose',choice:copy.choice!.id,accept:false});
   expect(after.stage3!.equipment[0]).toContain(item);expect(after.stage3!.equipment[1]).toEqual(['basic-053#01']);
   expect(after.discard).toContain('basic-052#01');expect(after.resolving).toEqual([]);
  }
  s.p4!.d!.washThroughSerial[1]=3;
  const success=await run(db,saved(s),{type:'choose',choice:s.choice!.id,accept:false});
  expect(success.stage3!.equipment[1]).toContain(item);
 });
});
