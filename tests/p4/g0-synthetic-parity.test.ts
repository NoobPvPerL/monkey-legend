import {afterAll,expect,it} from 'vitest';
import {database} from '../p2/database';
import {fixture,equip,give} from '../p2/p3-fixture';
import {P4_G0_RULE_VERSION as V,runtimeForVersion} from '../../packages/game-data/src/index';
import {admitG0Fixture,g0Awaken,g0Settle,g0Subject,initialGodState} from '../../packages/game-core/src/p4-g0';
import {g0SpawnBegin,g0SpawnCells,g0SpawnPick,type G0SpawnState} from '../../packages/game-core/src/p4-g0-spawn';
import {p4Initialize} from '../../packages/game-core/src/p4-policy';
import {p4CChoose,p4CFinalizeKills} from '../../packages/game-core/src/p4-c';
import {fDamage,fTask} from '../../packages/game-core/src/p3-f';
import {finalizeDeathResources,resourceHealing,revivalCells,reviveResourcePlayer,type ResourceState} from '../../packages/game-core/src/stage3-resources';
import type {Stage3Ports} from '../../packages/game-core/src/stage3-engine';

type State=G0SpawnState & ResourceState;
const db=await database(undefined,36);
afterAll(()=>db.close());
function fixturePair(healer:boolean){
 const s=fixture(V,['character-013','character-048','character-025','character-026'],'team') as State;
 p4Initialize(s,[null,null,healer?'course-006':null,null]);
 give(s,0,'basic-006#01');equip(s,0,'basic-058#01');
 for(const a of [0,2]){
  const hp=a===0?3:4;
  Object.assign(s.players[a],{character:'synthetic-00'+(a===0?'1':'2'),cell:'',hp,maxHp:hp,faction:'中立',godState:initialGodState()});
  admitG0Fixture(s.players[a]);
 }
 return {ts:s,sql:structuredClone(s)};
}
async function sql<T=State>(s:State,call:string,args:unknown[]=[]){
 return (await db.query<{v:T}>('select ml_p4g0.'+call+' v',[JSON.stringify(s),...args])).rows[0].v;
}
function ownership(s:State){
 const entries=(parts:string[][],prefix:string)=>parts.flatMap((zone,i)=>zone.map(c=>[c,prefix+i] as const));
 const result=[...entries([s.deck,s.discard,s.resolving],'base-'),...entries(s.players.map(p=>p.hand),'hand-'),...entries(s.stage3.equipment,'equip-')].sort(([a],[b])=>a.localeCompare(b));
 expect(result.map(([card])=>card)).toEqual([...runtimeForVersion(V).allCards].sort((a,b)=>a.localeCompare(b)));
 return result;
}
function compare(ts:State,dbState:State,step:string){
 expect(dbState.players,step+' players, including complete GodState and resources').toEqual(ts.players);
 expect(dbState.godSpawn,step+' current birth actor and deadline').toEqual(ts.godSpawn);
 expect(ownership(dbState),step+' unique physical-card ownership').toEqual(ownership(ts));
 expect(dbState.random,step+' random state').toEqual(ts.random);
 expect(dbState.stage3.deathTurns,step+' death/ordinary-revival timing').toEqual(ts.stage3.deathTurns);
 expect(dbState.p4?.c?.pendingKills,step+' provisional kills').toEqual(ts.p4?.c?.pendingKills);
}
async function start(pair:ReturnType<typeof fixturePair>,manual=true){
 const {ts}=pair;
 g0SpawnBegin(ts,1000);pair.sql=await sql(pair.sql,'g0_spawn_begin($1,1000)');
 compare(ts,pair.sql,'open birth');
 const first=await sql<string[]>(pair.sql,'g0_spawn_cells($1,0)');
 expect(first).toEqual(g0SpawnCells(ts,0));
 await expect(sql(pair.sql,'g0_spawn_pick($1,0,$2,1001)',[ts.players[1].cell])).rejects.toThrow();
 g0SpawnPick(ts,0,'r1c2',1001);pair.sql=await sql(pair.sql,"g0_spawn_pick($1,0,'r1c2',1001)");
 compare(ts,pair.sql,'choose first birth');
 const second=await sql<string[]>(pair.sql,'g0_spawn_cells($1,2)');
 expect(second).toEqual(g0SpawnCells(ts,2));
 if(manual){
  g0SpawnPick(ts,2,'r2c4',1002);pair.sql=await sql(pair.sql,"g0_spawn_pick($1,2,'r2c4',1002)");
  compare(ts,pair.sql,'choose second birth');
 }
}
it('G0 synthetic TS/SQL parity: legal candidates, order and timeout from identical random state',async()=>{
 const pair=fixturePair(false);
 await start(pair,false);
 const rng=structuredClone(pair.ts.random);
 const deadline=pair.ts.godSpawn!.deadline;
 await expect(sql(pair.sql,'g0_spawn_pick($1,2,null,$2)',[deadline-1])).rejects.toThrow();
 g0SpawnPick(pair.ts,2,null,deadline);
 const saved=structuredClone(pair.sql);
 pair.sql=await sql(pair.sql,'g0_spawn_pick($1,2,null,$2)',[deadline]);
 expect(await sql(saved,'g0_spawn_pick($1,2,null,$2)',[deadline])).toEqual(pair.sql);
 expect(pair.ts.random.seed).not.toBe(rng.seed);
 expect(pair.sql.random,'authoritative deterministic fixture RNG').toEqual(pair.ts.random);
 compare(pair.ts,pair.sql,'server timeout');
});

it('G0 synthetic SQL secure timeout draws from database entropy without advancing the fixture seed',async()=>{
 const pair=fixturePair(false);
 await start(pair,false);
 const pending={...pair.sql,random:{...pair.sql.random,secure:true}};
 const cells=await sql<string[]>(pending,'g0_spawn_cells($1,2)');
 const picks=new Set<string>();
 for(let i=0;i<12;i++){
  const next=await sql(pending,'g0_spawn_pick($1,2,null,$2)',[pending.godSpawn!.deadline]);
  expect(next.random).toEqual(pending.random);
  expect(cells).toContain(next.players[2].cell);
  expect(next).not.toHaveProperty('godSpawn');
  expect(next).not.toHaveProperty('_int');
  expect(ownership(next)).toEqual(ownership(pending));
  picks.add(next.players[2].cell);
 }
 // More than one result from the exact same input proves a secure draw did
 // not silently fall back to the deterministic fixture seed.
 expect(picks.size).toBeGreaterThan(1);
});

// Real TS damage frame/healing/cleanup with only the unrelated turn and UI ports
// isolated. SQL calls its paired private engine functions, not a model fixture.
function ports():Stage3Ports {
 const unexpected=():never=>{throw Error('unexpected unrelated port');};
 return {
  emit:()=>{},draw:unexpected,die:unexpected,damage:unexpected,relocate:unexpected,finish:unexpected,
  prepareDamage:(_,hit)=>hit,
  select(s,kind,actor,now,extra){
   expect(kind).toBe('course-rescue');
   s.choice={id:++s.choiceSerial,actor,deadline:now+30000,kind,paused:true,...extra};
  },
  heal(s,a,n){s.players[a].hp+=resourceHealing(s as State,a,n);},
  completeDamage(s){
   p4CFinalizeKills(s);
   for(const p of s.players)if(p.hp===0&&p.eliminated===null)finalizeDeathResources(s,p.seat);
   return [];
  }
 };
}
it('G0 synthetic TS/SQL parity: shield, rescue, awakening, death, replay and ordinary revival',async()=>{
 const pair=fixturePair(true);
 await start(pair);
 let {ts,sql:dbState}=pair;
 const at=1003;
 async function hit(amount:number,step:string){
  const t=fDamage(ts,[{target:0,amount,source:1,category:'response'}])[0];
  const d=structuredClone(t.data);
  expect(fTask(ts,t,at,ports())).toBe(true);
  dbState=await sql(dbState,'p3f_damage_frame($1,$2,$3)',[JSON.stringify(d),at]);
  // fDamage allocates hitSerial before the SQL entry point used here.
  dbState.stage3.f!.hitSerial=ts.stage3.f!.hitSerial;
  compare(ts,dbState,step);
 }
 async function resolve(accept:boolean,awakening?:number){
  const choice=ts.choice!;
  expect(dbState.choice).toMatchObject({actor:choice.actor,kind:'course-rescue',source:0});
  expect(dbState.choice!.deadline).toBe(choice.deadline);
  expect(g0Subject(ts,0)!.godState.dying).toBe(true);
  p4CChoose(ts,{type:'choose',id:'rescue',actor:choice.actor,choice:choice.id,accept,revision:ts.revision},ports(),false);
  dbState=await sql(dbState,'p4c_choose($1,$2,$3,false)',[JSON.stringify({accept}),at+1]);
  compare(ts,dbState,'medicine reply before continuation');
  if(awakening!==undefined){
   g0Awaken(ts,0,awakening);
   dbState=await sql(dbState,'g0_awaken($1,0,$2)',[awakening]);
   compare(ts,dbState,'authorized synthetic awakening');
  }
  const t=ts.queue.shift()!,d=dbState.queue.shift()!.data;
  expect(d).toEqual(t.data);
  ts.choice=null;dbState.choice=null;
  expect(fTask(ts,t,at+1,ports())).toBe(true);
  dbState=await sql(dbState,'p3f_damage_frame($1,$2,$3)',[JSON.stringify(d),at+1]);
  compare(ts,dbState,'medicine continuation');
 }
 ts.players[0].shield=dbState.players[0].shield=1;
 await hit(1,'shield absorbs hit');
 await hit(3,'first zero before rescue');
 await resolve(true);
 // Another synthetic fixture transition restores course availability to exercise
 // a second medical window, without giving any skill to a printed god.
 ts.p4!.c!.medicineReadyAt[2]=dbState.p4!.c!.medicineReadyAt[2]=0;
 await hit(2,'second zero');
 await resolve(false,1);
 await hit(1,'third zero and pending rescue');
 await resolve(false);
 // Explicitly deny replay; a serialized event ledger is required for both runners.
 const events=g0Subject(ts,0)!.godState.events;
 const last=events.at(-1)!;
 expect(events.map(e=>e.kind)).toEqual(['loss','first-zero','loss','loss','death']);
 expect(last.kind).toBe('death');
 for(const id of [2,last.id]){
  g0Settle(g0Subject(ts,0)!.godState,id);
  dbState=await sql(dbState,'g0_settle($1,0,$2)',[id]);
  compare(ts,dbState,'settle '+id);
 }
 ts=JSON.parse(JSON.stringify(ts));
 admitG0Fixture(ts.players[0]);admitG0Fixture(ts.players[2]);
 dbState=JSON.parse(JSON.stringify(dbState));
 expect(()=>g0Settle(g0Subject(ts,0)!.godState,last.id)).toThrow();
 await expect(sql(dbState,'g0_settle($1,0,$2)',[last.id])).rejects.toThrow();
 const cells=revivalCells(ts,0,false);
 expect(await sql(dbState,'stage3_revival_cells($1,0,false)')).toEqual(cells);
 expect(cells).toContain('r1c2');
 reviveResourcePlayer(ts,0,'r1c2',false);
 dbState=await sql(dbState,"stage3_revive($1,0,'r1c2',false)");
 compare(ts,dbState,'ordinary revival');
 expect(g0Subject(ts,0)!.godState).toMatchObject({awakenings:1,confirmedDeaths:1,settled:[2,last.id],eliminated:false});
});
