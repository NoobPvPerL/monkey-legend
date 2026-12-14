import {readFile} from 'node:fs/promises';
import {afterAll,expect,it} from 'vitest';
import {database} from '../p2/database';
import {fixture,equip,give} from '../p2/p3-fixture';
import {p4Initialize} from '../../packages/game-core/src/p4-policy';
import {P4_G0_GODS,P4_G0_RULE_VERSION} from '../../packages/game-data/src/index';

// Owner-only synthetic fixtures. No GodState enters an enabled roster or a public request.
const db=await database(undefined,36);
afterAll(()=>db.close());
async function q(sql:string,args:unknown[]=[]){
 try{return (await db.query<{v:any}>('select '+sql+' as v',args)).rows[0].v;}
 catch(e:any){throw Error(e.message+' '+(e.where??''));}
}
const run=(s:any,expr:string,args:unknown[]=[])=>q('ml_p4g0.'+expr,[JSON.stringify(s),...args]);
async function synthetic(){
 const s:any=fixture(P4_G0_RULE_VERSION,['character-013','character-048','character-025','character-026'],'team');
 p4Initialize(s,[null,null,'course-006',null]);
 give(s,0,'basic-006#01');equip(s,0,'basic-058#01');
 Object.assign(s.players[0],{character:'synthetic-001',hp:3,maxHp:3,faction:'中立',
  godBirth:s.players[0].cell,godState:await q('ml_p4g0.g0_initial()')});
 return s;
}
function ledger(s:any){
 const cards=[...s.deck,...s.discard,...s.resolving,...s.players.flatMap((p:any)=>p.hand),...s.stage3.equipment.flat()];
 expect(cards).toHaveLength(191);
 expect(new Set(cards).size).toBe(191);
 return cards.sort();
}
async function hit(s:any,amount=3){
 const frame={index:0,hits:[{target:0,amount,source:1,category:'response'}],environment:false,
  suppressPursuit:false,token:1,injured:[]};
 return run(s,'p3f_damage_frame($1::jsonb,$2::jsonb,1001)',[JSON.stringify(frame)]);
}
async function rescue(s:any,accept:boolean){
 expect(s.choice).toMatchObject({kind:'course-rescue',actor:2,source:0});
 const picked=await run(s,'p4c_choose($1::jsonb,$2::jsonb,1002,false)',[JSON.stringify({accept})]);
 // Resume the saved damage frame through the existing engine, not a mock cleanup.
 const frame=picked.queue.shift().data;
 picked.choice=null;picked.phase='resolving';
 return {picked,frame};
}
const resume=(s:any,f:any)=>run(s,'p3f_damage_frame($1::jsonb,$2::jsonb,1002)',[JSON.stringify(f)]);

it('G0 isolated graph: read-only verifier, immutable 16 references, zero enabled gods, 191 physical cards',async()=>{
 const results=await db.exec(await readFile('database/verify-p4-g0.sql','utf8'));
 for(const result of results)for(const [key,v] of Object.entries(result.rows[0]!))if(key.endsWith('_must_be_true'))expect(v,key).toBe(true);
 const c=await q("ml_private.version_catalog('web-v0.1.25')");
 expect(c.p4.gods).toEqual(P4_G0_GODS);expect(c.p4.enabledGodIds).toEqual([]);
 expect(Object.keys(c.p4.gods).some(id=>c.runtimeData.characterIds.includes(id)||c.runtimeData.allCards.includes(id))).toBe(false);
 expect(await q("not exists(select 1 from pg_proc p where p.pronamespace='ml_p4g0'::regnamespace and p.prosrc ~ 'ml_p4[abcd][.]')")).toBe(true);
 await db.exec('begin');
 try{
  await db.exec("update ml_private.catalog set value=jsonb_set(value,'{p4,gods,god-001,enabled}','true') where key='ruleset:web-v0.1.25'");
  expect(await q('public.ml_health()')).toMatchObject({ok:false,p4G0Ready:false,godDefinitions:1});
  await expect(q('ml_p4g0.g0_require_off(false)')).rejects.toThrow(/目录无效/);
 }finally{await db.exec('rollback');}
});

it('G0 synthetic: action order, distinct, empty and legal land only, server timeout at 30s',async()=>{
 let s=await synthetic();
 Object.assign(s.players[2],{character:'synthetic-002',hp:4,maxHp:4,faction:'中立',godState:await q('ml_p4g0.g0_initial()')});
 s.order=[2,3,0,1];
 for(const a of [0,2]){s.players[a].cell='';delete s.players[a].godBirth;}
 const teams=s.players.map((p:any)=>p.team);
 const duplicate=structuredClone(s);duplicate.players[2].character=duplicate.players[0].character;
 await expect(run(duplicate,'g0_spawn_begin($1::jsonb,1000)')).rejects.toThrow(/顺序无效/);
 s=await run(s,'g0_spawn_begin($1::jsonb,1000)');
 expect(s.godSpawn).toEqual({actor:2,deadline:31000});
 const cells=await run(s,'g0_spawn_cells($1::jsonb,2)');
 expect(cells.length).toBeGreaterThan(1);
 expect(cells).not.toContain(s.players[1].cell);
 expect(cells).not.toContain('r4c7');
 await expect(run(s,"g0_spawn_pick($1::jsonb,0,'r1c1',1300)")).rejects.toThrow(/窗口/);
 await expect(run(s,"g0_spawn_pick($1::jsonb,2,'r4c7',30999)")).rejects.toThrow(/空陆地/);
 await expect(run(s,"g0_spawn_pick($1::jsonb,2,null,30999)")).rejects.toThrow(/空陆地/);
 const blocked=structuredClone(s);blocked.players[3].cell=cells[0];
 await expect(run(blocked,'g0_spawn_pick($1::jsonb,2,$2,30999)',[cells[0]])).rejects.toThrow(/空陆地/);
 s=await run(s,'g0_spawn_pick($1::jsonb,2,$2,30999)',[cells[0]]);
 expect(s.godSpawn).toEqual({actor:0,deadline:60999});
 expect(s.players[2].godBirth).toBe(cells[0]);
 const left=await run(s,'g0_spawn_cells($1::jsonb,0)');
 expect(left).not.toContain(cells[0]);
 await expect(run(s,"g0_spawn_pick($1::jsonb,0,'invalid',60999)")).rejects.toThrow();
 s=await run(s,"g0_spawn_pick($1::jsonb,0,null,60999)");
 expect(s).not.toHaveProperty('godSpawn');
 expect(left).toContain(s.players[0].cell);
 expect(s.players[0].godBirth).toBe(s.players[0].cell);
 expect(s.players.map((p:any)=>p.team)).toEqual(teams);
 await expect(run(s,"g0_spawn_pick($1::jsonb,0,null,70000)")).rejects.toThrow(/窗口/);
});

it('G0 synthetic: an actual medicine choice precedes cleanup and cancels provisional kills',async()=>{
 const initial=await synthetic(),cards=ledger(initial);
 const pending=await hit(initial);
 expect(pending.players[0].godState).toMatchObject({dying:true,confirmedDeaths:0,snapshots:[],
  events:[{id:1,kind:'loss'},{id:2,kind:'first-zero'}]});
 await expect(run(pending,'g0_before_death($1::jsonb,0)')).rejects.toThrow(/救援/);
 const {picked,frame}=await rescue(pending,true);
 const saved=await resume(picked,frame);
 expect(saved.players[0].hp).toBeGreaterThan(0);
 expect(saved.players[0].godState).toMatchObject({dying:false,awakenings:0,confirmedDeaths:0,eliminated:false,snapshots:[]});
 expect(saved.players[1].kills).toBe(0);
 expect(saved.players[0].hand).toEqual(initial.players[0].hand);
 expect(saved.stage3.equipment[0]).toEqual(initial.stage3.equipment[0]);
 expect(ledger(saved)).toEqual(cards);
});

it('G0 synthetic: authorized awakening, subsequent death snapshots before cleanup; reload, settle once, ordinary revive',async()=>{
 const initial=await synthetic(),cards=ledger(initial);
 let s=await hit(initial,1);
 expect(s.players[0].godState.events).toEqual([{id:1,kind:'loss'}]);
 const {picked,frame}=await rescue(await hit(s,2),false);
 await expect(run(picked,'g0_awaken($1::jsonb,0,4)')).rejects.toThrow(/觉醒/);
 s=await run(picked,'g0_awaken($1::jsonb,0,1)');
 await expect(run(s,'g0_awaken($1::jsonb,0,1)')).rejects.toThrow(/觉醒/);
 s=await resume(s,frame);
 expect(s.players[0].godState).toMatchObject({awakenings:1,dying:false,confirmedDeaths:0,snapshots:[]});
 expect(s.players[1].kills).toBe(0);
 s=await run(s,'g0_settle($1::jsonb,0,3)');
 const second=await rescue(await hit(s,1),false);
 s=await resume(second.picked,second.frame);
 expect(s.players[0]).toMatchObject({hp:0,ap:0,shield:0,hand:[]});
 expect(s.stage3.equipment[0]).toEqual([]);
 expect(s.players[1].kills).toBe(1);
 expect(ledger(s)).toEqual(cards);
 const g=s.players[0].godState;
 expect(g).toMatchObject({dying:false,awakenings:1,firstZero:true,confirmedDeaths:1,eliminated:false,
  snapshots:[{id:5,ap:20,shield:0,hand:['basic-006#01'],equipment:['basic-058#01']}]});
 expect(g.events.map((e:any)=>e.kind)).toEqual(['loss','loss','first-zero','loss','death']);
 await expect(run(s,'g0_settle($1::jsonb,0,3)')).rejects.toThrow(/已经结算/);
 await expect(run(s,'g0_settle($1::jsonb,0,6)')).rejects.toThrow(/不存在/);
 s=await run(s,'g0_settle($1::jsonb,0,5)');
 const cells=await run(s,'stage3_revival_cells($1::jsonb,0,false)');
 expect(cells).toContain(s.players[0].godBirth);
 s=await run(s,'stage3_revive($1::jsonb,0,$2,false)',[s.players[0].godBirth]);
 expect(s.players[0]).toMatchObject({hp:1,ap:0,shield:0,hand:[],eliminated:null,godState:{...g,settled:[3,5]}});
 expect(ledger(s)).toEqual(cards);
 await expect(run(s,'g0_settle($1::jsonb,0,5)')).rejects.toThrow(/已经结算/);
});

it('G0 synthetic: off-map is not death, direct elimination and zero maximum are permanent',async()=>{
 const initial=await synthetic();initial.stage4.offMap[0]=true;
 const away=await hit(initial);
 expect(away.players[0]).toEqual(initial.players[0]);
 for(const direct of [true,false]){
  const s=await synthetic();s.players[0].hp=0;
  if(direct)s.stage3.deathTurns[0]=-1;
  else s.players[0].maxHp=0;
  const result=await run(s,"p3f_complete_damage($1::jsonb,'[]',false,false)");
  expect(result.players[0].godState).toMatchObject({eliminated:true,confirmedDeaths:1,awakenings:0});
  expect(await run(result,'stage3_revival_cells($1::jsonb,0,false)')).toEqual([]);
  expect(ledger(result)).toEqual(ledger(s));
 }
});

it('G0 synthetic: no spawn fallback on a fully flooded map; a late tick keeps the original next deadline',async()=>{
 const s=await synthetic();
 Object.assign(s.players[2],{character:'synthetic-002',hp:4,maxHp:4,faction:'中立',godState:await q('ml_p4g0.g0_initial()')});
 for(const a of [0,2]){s.players[a].cell='';delete s.players[a].godBirth;}
 const closed=structuredClone(s);
 const cells=await q("ml_p4g0.runtime_data('web-v0.1.25','cells')");
 for(const c of cells)closed.stage4.water[c.region]={effect:{origin:'environment'}};
 expect(await run(closed,'g0_spawn_cells($1::jsonb,0)')).toEqual([]);
 await expect(run(closed,'g0_spawn_begin($1::jsonb,1000)')).rejects.toThrow(/空陆地/);
 const pending=await run(s,'g0_spawn_begin($1::jsonb,1000)');
 const timed=await run(pending,'g0_spawn_pick($1::jsonb,0,null,32000)');
 expect(timed.godSpawn).toEqual({actor:2,deadline:61000});
});

it('G0 synthetic: shielding is not HP loss; a second hit after a rescue is a new event, not another first zero',async()=>{
 const s=await synthetic();s.players[0].shield=1;
 const blocked=await hit(s,1);
 expect(blocked.players[0].godState.events).toEqual([]);
 const {picked,frame}=await rescue(await hit(blocked),true);
 frame.hits.push({target:0,amount:3,source:1,category:'response'});
 const result=await resume(picked,frame);
 expect(result.players[0].godState.events.map((e:any)=>e.kind)).toEqual(['loss','first-zero','loss','death']);
 expect(result.players[1].kills).toBe(1);
 expect(ledger(result)).toEqual(ledger(s));
});

it('G0 real course execution on a synthetic target: no rescue, no ordinary revival, no phantom loss',async()=>{
 const s=await synthetic();s.players[0].hp=1;s.active=1;
 p4Initialize(s,[null,'course-001','course-006',null]);
 const result=await run(s,`p4a_execute($1::jsonb,'{"actor":1,"kind":"execute","target":0}',1001)`);
 expect(result.players[0].godState).toMatchObject({dying:false,confirmedDeaths:1,eliminated:true,events:[{id:1,kind:'death'}]});
 expect(result.stage3.deathTurns[0]).toBe(-1);
 expect(result.p4.c.rescue).toBeNull();
 expect(ledger(result)).toEqual(ledger(s));
});
