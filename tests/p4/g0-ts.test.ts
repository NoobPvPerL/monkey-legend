import {expect,it} from 'vitest';
import {readFile} from 'node:fs/promises';
import {fixture,give,equip} from '../p2/p3-fixture';
import {
 P4_G0_RULE_VERSION as V,P4_D_RULE_VERSION as D,P4_G0_GODS,enabledGodIdsForVersion,godCatalogForVersion,
 hasInteractionRules,unlimitedAttacks,courseIdsForVersion,runtimeForVersion,mapForVersion,ruleManifest,
 sourceCatalogForVersion,hasP4DRules
} from '../../packages/game-data/src/index';
import {createGame,dispatch,publicView,validateState} from '../../packages/game-core/src/index';
import {createStage3Draft,dispatchDraft,draftView,validateDraft} from '../../packages/game-core/src/draft';
import {commandSchema,attachSchema} from '../../packages/online/src/protocol';
import {CURRENT_DATABASE_REQUIREMENT,databaseReady} from '../../packages/online/src/version';
import type {GameState,Setup,DamageHit} from '../../packages/game-core/src/types';
import type {Stage3Ports} from '../../packages/game-core/src/stage3-engine';
import {fDamage,fTask} from '../../packages/game-core/src/p3-f';
import {p4CChoose,p4CFinalizeKills} from '../../packages/game-core/src/p4-c';
import {p4Initialize} from '../../packages/game-core/src/p4-policy';
import {finalizeDeathResources,resourceHealing,revivalCells,reviveResourcePlayer} from '../../packages/game-core/src/stage3-resources';
import type {ResourceState} from '../../packages/game-core/src/stage3-resources';
import {admitG0Fixture,g0Awaken,g0Settle,g0Subject,initialGodState} from '../../packages/game-core/src/p4-g0';
import {g0SpawnBegin,g0SpawnCells,g0SpawnPick} from '../../packages/game-core/src/p4-g0-spawn';
import type {G0SpawnState} from '../../packages/game-core/src/p4-g0-spawn';
import {integer} from '../../packages/game-core/src/random';
import {boardWater} from '../../packages/game-core/src/stage4-board';

it('G0 reference catalog matches all printed names/HP, without a pool, inherited skills or physical cards',async()=>{
 const file=await readFile('docs/cards/神牌.md','utf8');
 const cards=Array.from(file.matchAll(/^## (god-\d{3}) · (.+)\r?\n[\s\S]*?\| 牌面血量 \| (\d+) \|/gm));
 expect(cards).toHaveLength(16);
 expect(godCatalogForVersion(V)).toEqual(Object.fromEntries(cards.map(([,id,name,hp])=>
  [id,{id,name:name.trim(),hp:Number(hp),maxHp:Number(hp),enabled:false,faction:'中立'}])));
 expect(Object.isFrozen(P4_G0_GODS)).toBe(true);
 expect(Object.values(P4_G0_GODS).map(g=>g.hp)).toEqual([3,4,4,3,3,4,3,3,4,4,2,3,3,3,3,2]);
 expect(godCatalogForVersion(D)).toEqual({});
 for(const version of [D,V]){
  expect(enabledGodIdsForVersion(version)).toEqual([]);
  expect(ruleManifest(version).version).toBe(version);
  expect([hasP4DRules(version),hasInteractionRules(version),unlimitedAttacks(version)]).toEqual([true,true,true]);
  const data=runtimeForVersion(version);
  expect([data.characterIds.length,Object.keys(data.cards).length,new Set(data.allCards).size,courseIdsForVersion(version).length]).toEqual([53,76,191,8]);
  expect(JSON.stringify([data,sourceCatalogForVersion(version)])).not.toContain('god-');
 }
 expect(runtimeForVersion(V)).toEqual(runtimeForVersion(D));
});

it('G0 readiness requires the entire D chain plus 16 references and zero enabled',()=>{
 const g0Requirement={ruleVersion:V,engineRevision:36,stage4:true};
 const health={...g0Requirement,ok:true,schemaVersion:2,courseDefinitions:8,godDefinitions:0,godCatalogDefinitions:16,characterDefinitions:53,cardDefinitions:76,cardInstances:191,
  p4G0Ready:true,p4DReady:true,p4CReady:true,p4BReady:true,p4AReady:true,potatoRulesReady:true,p3CharactersReady:true,yinghaoRulesReady:true,dadiwenReady:true,batchHReady:true,batchGReady:true,batchFReady:true,batchEReady:true,batchDReady:true,batchCReady:true,feedbackRulesReady:true,versionedDataReady:true,locationDataReady:true,locationRulesReady:true,waterRulesReady:true,environmentRulesReady:true,classicPlayable:true,classicPatchReady:true,draftReady:true,characterSkillsReady:true,stage3Ready:true,stage4Ready:true};
 expect(CURRENT_DATABASE_REQUIREMENT).toEqual({ruleVersion:'web-v0.1.29',engineRevision:40,stage4:true});
 expect(databaseReady(health)).toBe(false);
 expect(databaseReady(health,g0Requirement)).toBe(true);
 for(const k of Object.keys(health).filter(k=>k!=='stage4'))expect(databaseReady({...health,[k]:undefined},g0Requirement),k).toBe(false);
 for(const bad of [{godDefinitions:16},{godCatalogDefinitions:0},{ruleVersion:D},{engineRevision:35}])expect(databaseReady({...health,...bad},g0Requirement)).toBe(false);
});

it('G0 accepts only strict configuration for database authorization, not god setup, birth or game data',()=>{
 const conf={op:'configure-gods',requestId:'cfg',roomRevision:0,enabled:false};
 for(const enabled of [true,false])expect(commandSchema.safeParse({...conf,enabled}).success).toBe(true);
 for(const bad of [{enabled:'false'},{enabled:1},{enabled:null},{enabled:undefined},{roomRevision:-1},{requestId:''},{actor:0},{godState:{}},{host:true},{god:'god-001'},{cell:'r1c1'}])
  expect(commandSchema.safeParse({...conf,...bad}).success).toBe(false);
 expect(attachSchema.safeParse({op:'create',requestId:'cfg',token:'a'.repeat(64),name:'S1',enabled:true}).success).toBe(false);
 const game={op:'game',requestId:'x',matchId:'1580d587-7f17-4c78-bffd-fba502be7d56',revision:1};
 for(const intent of [{type:'god-spawn',cell:'r1c1'},{type:'end',godState:{}},{type:'skill',kind:'awaken'}])
  expect(commandSchema.safeParse({...game,intent}).success).toBe(false);
 for(const id of ['god-004','synthetic-001']){
  // The current stateless wire admits the real v29 ID; the v25 factory below still rejects both.
  expect(commandSchema.safeParse({...game,op:'draft-pick',offer:1,character:id}).success).toBe(id==='god-004');
  const setup={ruleVersion:V,seed:2,seats:[0,1,2,3],mode:'ffa',characters:[id,'character-013','character-025','character-026']};
  expect(()=>createGame(setup as Setup,0)).toThrow();
 }
});

for(const version of [D,V])for(const mode of ['ffa','team'] as const)it(version+' '+mode+' resumes ordinary draft and game without god fields or an automatic upgrade',()=>{
 let s=createStage3Draft(mode,{seed:42,dice:[],bombs:[],reshuffles:[],sortedReshuffles:false},1000,version);
 for(let i=0;i<8;i++){
  s=JSON.parse(JSON.stringify(s));
  validateDraft(s);
  const offer=s.offer!,actor=offer.actor;
  expect(s.catalogVersion).toBe(version);
  expect(JSON.stringify(s)).not.toMatch(/god|synthetic/i);
  expect(draftView(s,(actor+1)%4).offer).not.toHaveProperty('candidates');
  if(i<4)expect(offer.candidates.every(c=>/^character-\d{3}$/.test(c))).toBe(true);
  else expect(offer.candidates).toEqual([...courseIdsForVersion(version),'none']);
  const cmd={type:'pick' as const,offer:offer.id,id:'g0-'+i,revision:s.revision,actor,character:i<4?offer.candidates[0]:'course-008'};
  const rejected=dispatchDraft(s,{...cmd,character:'god-001'},s.time+1);
  expect(rejected.ok).toBe(false);expect(rejected.state).toEqual(s);
  const r=dispatchDraft(s,cmd,s.time+1);expect(r.ok,r.error).toBe(true);s=r.state;
 }
 expect(s.status).toBe('complete');
 const ordinary=fixture(version,['character-048','character-008','character-025','character-031'],mode);
 p4Initialize(ordinary,['course-008',null,null,null]);
 const saved=JSON.parse(JSON.stringify(ordinary));
 const r=dispatch(saved,{type:'course',kind:'bath',actor:0,id:'g0-bath',revision:saved.revision},saved.time+1);
 expect(r.ok,r.error).toBe(true);validateState(r.state);expect(r.state.version).toBe(version);
 expect(JSON.stringify([r.state,publicView(r.state,0)])).not.toMatch(/god|synthetic/i);
});

type State=G0SpawnState & ResourceState;
function synthetic(healer=false):State{
 const s=fixture(V,['character-013','character-048','character-025','character-026'],'team') as State;
 p4Initialize(s,[null,null,healer?'course-006':null,null]);
 give(s,0,'basic-006#01');equip(s,0,'basic-058#01');
 for(const a of [0,2]){
  const hp=a===0?3:4;
  Object.assign(s.players[a],{character:a===0?'synthetic-001':'synthetic-002',cell:'',hp,maxHp:hp,faction:'中立',godState:initialGodState()});
  admitG0Fixture(s.players[a]);
 }
 return s;
}
function withBirth(healer=false){
 const s=synthetic(healer);
 g0SpawnBegin(s,s.time);
 g0SpawnPick(s,0,'r1c2',s.time+1);
 g0SpawnPick(s,2,'r2c4',s.time+2);
 return s;
}
function ledger(s:State){return g0Subject(s,0)!.godState;}
function assertPhysical(s:State){
 const zones=[...s.deck,...s.discard,...s.resolving,...s.players.flatMap(p=>p.hand),...s.stage3.equipment.flat()];
 expect(zones.sort()).toEqual([...runtimeForVersion(V).allCards].sort());
}
it('isolated spawn follows action order; validates current land and vacancy, actor and 30s authority',()=>{
 const s=synthetic();
 s.order=[1,2,3,0];
 g0SpawnBegin(s,2000);
 expect(s.godSpawn).toEqual({actor:2,deadline:32000});
 const cells=g0SpawnCells(s,2);
 expect(cells.every(id=>!boardWater(s,id,2))).toBe(true);
 expect(cells).not.toContain(s.players[1].cell);
 const water=mapForVersion(V).cells.find(c=>c.terrain==='water')!.id;
 const before=structuredClone(s);
 for(const [actor,cell,now] of [[0,'r1c2',2100],[2,s.players[1].cell,2100],[2,water,2100],[2,'r1c2',32000],[2,null,31000]] as const){
  expect(()=>g0SpawnPick(s,actor,cell,now)).toThrow();expect(s).toEqual(before);
 }
 g0SpawnPick(s,2,'r1c2',2300);
 expect(s.godSpawn).toEqual({actor:0,deadline:32300});
 expect(g0SpawnCells(s,0)).not.toContain('r1c2');
 const rng=structuredClone(s.random),eligible=g0SpawnCells(s,0);
 const expected=eligible[integer(rng,eligible.length)];
 g0SpawnPick(s,0,null,32300);
 expect(s.random).toEqual(rng);
 expect(g0Subject(s,0)).toMatchObject({cell:expected,godBirth:expected,faction:'中立',team:'A'});
 expect(s).not.toHaveProperty('godSpawn');
 expect(()=>g0SpawnBegin(s,33000)).toThrow();
 expect(()=>g0SpawnPick(s,0,null,33000)).toThrow();
 assertPhysical(s);
});
it('G0 fixture capability cannot be serialized, inherited by an ordinary role or smuggled into a draft',()=>{
 const s=synthetic();
 expect(()=>validateState(s)).toThrow();
 expect(()=>admitG0Fixture(s.players[1])).toThrow();
 const raw=JSON.parse(JSON.stringify(s));
 expect(g0Subject(raw,0)).toBeUndefined();
 expect(()=>g0SpawnBegin(raw,1000)).toThrow();
 Object.assign(s.players[2],{character:s.players[0].character});
 expect(()=>g0SpawnBegin(s,1000)).toThrow();
});

// Isolate the damage stage from unrelated card/turn UI. fTask, rescue choice,
// healing, death finalization and ordinary revival are the engine functions,
// not reconstructed state transitions. No skill is assigned to a printed god.
function ports(awakenHp?:number):Stage3Ports {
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
   if(awakenHp!==undefined)g0Awaken(s as State,0,awakenHp);
   p4CFinalizeKills(s);
   for(const p of s.players)if(p.hp===0&&p.eliminated===null)finalizeDeathResources(s,p.seat);
   return [];
  }
 };
}
function hit(s:State,amount:number,awakenHp?:number){
 const h:DamageHit={target:0,amount,category:'response',source:1};
 const [task]=fDamage(s,[h]);
 expect(fTask(s,task,s.time+3,ports(awakenHp))).toBe(true);
 assertPhysical(s);
}
function resolveMedicine(s:State,accept:boolean,timeout=false){
 const choice=s.choice!;
 p4CChoose(s,{type:'choose',id:'rescue',actor:choice.actor,choice:choice.id,accept,revision:s.revision},ports(),timeout);
 s.choice=null;
 expect(fTask(s,s.queue.shift()!,timeout?choice.deadline:s.time+4,ports())).toBe(true);
 assertPhysical(s);
}
it('synthetic G0: actual loss versus block, ordinary medical intervention, no early death or kill',()=>{
 const s=withBirth(true);
 s.players[0].shield=1;
 hit(s,1);
 expect(ledger(s)).toEqual(initialGodState());
 hit(s,0.5);
 expect(ledger(s).events).toEqual([{id:1,kind:'loss'}]);
 hit(s,3);
 expect(s.choice).toMatchObject({kind:'course-rescue',actor:2,source:0});
 expect(ledger(s)).toMatchObject({dying:true,confirmedDeaths:0,eliminated:false,firstZero:true,snapshots:[]});
 expect(ledger(s).events).toEqual([{id:1,kind:'loss'},{id:2,kind:'loss'},{id:3,kind:'first-zero'}]);
 expect(()=>finalizeDeathResources(s,0)).toThrow();
 expect(s.players[0]).toMatchObject({hp:0,hand:['basic-006#01'],ap:20,eliminated:null});
 expect(s.stage3.equipment[0]).toEqual(['basic-058#01']);
 resolveMedicine(s,true);
 expect(s.players[0]).toMatchObject({hp:1.5,ap:20,hand:['basic-006#01'],eliminated:null});
 expect(s.players[2].ap).toBe(18);expect(s.players[1].kills).toBe(0);
 expect(ledger(s)).toMatchObject({dying:false,awakenings:0,confirmedDeaths:0,firstZero:true,snapshots:[]});
 expect(()=>g0Awaken(s,0,1)).toThrow();
});
it('synthetic G0: independent awakening before cleanup, later death preserves an audit snapshot, ordinary revival never resets triggers',()=>{
 const s=withBirth();
 hit(s,3,2);
 expect(s.players[0]).toMatchObject({hp:2,hand:['basic-006#01'],ap:20,eliminated:null});
 expect(s.players[1].kills).toBe(0);
 expect(ledger(s)).toMatchObject({dying:false,awakenings:1,firstZero:true,confirmedDeaths:0,eliminated:false,snapshots:[]});
 g0Settle(ledger(s),2);
 hit(s,2);
 expect(ledger(s)).toMatchObject({confirmedDeaths:1,eliminated:false,dying:false,awakenings:1,firstZero:true,settled:[2]});
 expect(ledger(s).events.map(e=>e.kind)).toEqual(['loss','first-zero','loss','death']);
 expect(ledger(s).snapshots).toEqual([{id:4,ap:20,shield:0,hand:['basic-006#01'],equipment:['basic-058#01']}]);
 expect(s.players[1].kills).toBe(1);
 expect(s.players[0]).toMatchObject({hp:0,ap:0,hand:[],eliminated:s.batch});
 expect(s.stage3.equipment[0]).toEqual([]);
 expect(s.discard).toEqual(expect.arrayContaining(['basic-006#01','basic-058#01']));
 expect(()=>finalizeDeathResources(s,0)).toThrow();
 g0Settle(ledger(s),4);
 const saved=JSON.parse(JSON.stringify(s)) as State;
 admitG0Fixture(saved.players[0]);
 for(const id of [-1,0,1.5,2,4,5])expect(()=>g0Settle(ledger(saved),id)).toThrow();
 const cells=revivalCells(saved,0,false);
 expect(cells).toContain('r1c2');
 reviveResourcePlayer(saved,0,cells[0],false);
 expect(saved.players[0]).toMatchObject({hp:1,ap:0,shield:0,hand:[],eliminated:null});
 expect(ledger(saved)).toEqual(ledger(s));
 hit(saved,1);
 expect(ledger(saved)).toMatchObject({confirmedDeaths:2,awakenings:1,settled:[2,4]});
 expect(ledger(saved).events.slice(-2)).toEqual([{id:5,kind:'loss'},{id:6,kind:'death'}]);
 expect(ledger(saved).snapshots[1]).toEqual({id:6,ap:0,shield:0,hand:[],equipment:[]});
 assertPhysical(saved);
});
for(const timeout of [false,true])it('synthetic G0: medical '+(timeout?'timeout':'decline')+' resumes the damage frame and only then confirms death',()=>{
 const s=withBirth(true);
 hit(s,3);
 expect(ledger(s).confirmedDeaths).toBe(0);
 resolveMedicine(s,false,timeout);
 expect(ledger(s)).toMatchObject({confirmedDeaths:1,dying:false,eliminated:false,awakenings:0});
 expect(ledger(s).events.map(e=>e.kind)).toEqual(['loss','first-zero','death']);
 expect(s.players[1].kills).toBe(1);
});
it('synthetic G0: off-map is not death, permanent elimination and zero ceiling do not allow revival',()=>{
 for(const direct of [false,true]){
  const s=withBirth(true);
  s.stage4!.offMap[0]=true;
  hit(s,9);
  expect(ledger(s)).toEqual(initialGodState());
  s.stage4!.offMap[0]=false;
  s.players[0].hp=0;
  if(direct)s.stage3.deathTurns[0]=-1;else s.players[0].maxHp=0;
  finalizeDeathResources(s,0);
  expect(ledger(s)).toMatchObject({confirmedDeaths:1,eliminated:true,dying:false});
  expect(revivalCells(s,0,false)).toEqual([]);
  expect(()=>reviveResourcePlayer(s,0,'r1c2',false)).toThrow();
  expect(()=>g0Awaken(s,0,1)).toThrow();
  assertPhysical(s);
 }
});

it('v25 ordinary validation rejects internal markers and saved pool injection',()=>{
 const s=fixture(V);
 const d=createStage3Draft('ffa',{seed:42,dice:[],bombs:[],reshuffles:[],sortedReshuffles:false},0,V);
 expect(()=>validateState({...s,...{godSpawn:{actor:0,deadline:30000}}})).toThrow('G0');
 for(const marker of [{godState:initialGodState()},{godBirth:'r1c1'}]){
  const altered=structuredClone(s);
  Object.assign(altered.players[0],marker);
  expect(()=>validateState(altered)).toThrow('G0');
 }
 d.pools.S1.push('god-001');
 expect(()=>validateDraft(d)).toThrow('G0');
});
it('G0 same-frame re-hit after successful medicine books two losses, one first-zero, one confirmed death',()=>{
 const s=withBirth(true);
 const h:DamageHit={target:0,amount:3,category:'response',source:1};
 const [task]=fDamage(s,[h,h]);
 fTask(s,task,s.time+3,ports());
 expect(s.choice?.kind).toBe('course-rescue');
 expect(ledger(s).dying).toBe(true);
 resolveMedicine(s,true);
 expect(s.choice).toBeNull();
 expect(ledger(s).events.map(e=>e.kind)).toEqual(['loss','first-zero','loss','death']);
 expect(ledger(s).confirmedDeaths).toBe(1);
 expect(s.players[1].kills).toBe(1);
 expect(s.players[2].ap).toBe(18);
});
it('G0 placement cannot advance with a malformed order, a closed location or no legal next land',()=>{
 const s=synthetic();
 s.order=[0,2,3,3];
 expect(()=>g0SpawnBegin(s,s.time)).toThrow();
 s.order=[0,2,1,3];
 s.classic!.farmClosed=true;
 expect(g0SpawnCells(s,0)).not.toContain('r1c1');
 g0SpawnBegin(s,s.time);
 const before=structuredClone(s);
 expect(()=>g0SpawnPick(s,0,'r1c1',s.time+1)).toThrow();
 expect(s).toEqual(before);
 // Reject even a legal first pick if a later seat is now unplaceable.
 s.players[2].hp=0;
 const stale=structuredClone(s);
 expect(()=>g0SpawnPick(s,0,null,s.godSpawn!.deadline)).toThrow();
 expect(s).toEqual(stale);
});
it('G0 live dispatch replays ordinary rescue after save/load and never exposes a synthetic ledger',()=>{
 const s=fixture(V,['character-048','character-008','character-025','character-031'],'team');
 p4Initialize(s,['course-006',null,null,null]);
 s.players[2].hp=0.5;
 give(s,2,'basic-006#01');
 s.queue=fDamage(s,[{target:2,source:1,amount:1,category:'response'}]);
 s.phase='choice';s.choice={id:++s.choiceSerial,actor:0,kind:'draw-start',deadline:s.time+30000,paused:true};
 const first=dispatch(s,{type:'choose',id:'go',revision:s.revision,actor:0,choice:s.choice.id,accept:false},s.time+1);
 expect(first.ok,first.error).toBe(true);
 expect(first.state.choice).toMatchObject({kind:'course-rescue',actor:0,source:2});
 expect(first.state.players[2]).toMatchObject({hp:0,hand:['basic-006#01'],eliminated:null});
 for(const accept of [true,false]){
  const saved=JSON.parse(JSON.stringify(first.state)) as GameState;
  const result=dispatch(saved,{type:'choose',actor:0,id:'decision',revision:saved.revision,choice:saved.choice!.id,accept},saved.time+1);
  expect(result.ok,result.error).toBe(true);
  expect(result.state.players[2]).toMatchObject({hp:accept?1.5:0,hand:accept?['basic-006#01']:[]});
  expect(result.state.players[1].kills).toBe(accept?0:1);
  expect(JSON.stringify([result.state,publicView(result.state,1)])).not.toMatch(/godState|godBirth|godSpawn/);
  validateState(result.state);
 }
});
it('synthetic G0: water added after opening is excluded on revalidation',()=>{
 const s=synthetic();
 g0SpawnBegin(s,s.time);
 expect(g0SpawnCells(s,0)).toContain('r1c2');
 s.stage4!.water['教学楼']={owner:0,effect:s.stage3.equipmentSources['basic-058#01']};
 expect(g0SpawnCells(s,0)).not.toContain('r1c2');
 expect(()=>g0SpawnPick(s,0,'r1c2',s.time+1)).toThrow();
 expect(s.godSpawn?.actor).toBe(0);
});
