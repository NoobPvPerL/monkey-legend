import {describe,expect,it} from 'vitest';
import {P4_G2_RULE_VERSION as V2,P4_G1_RULE_VERSION as V1,P4_G0_RULE_VERSION as V0,enabledGodIdsForVersion,isP4G2God,runtimeForVersion,mapForVersion} from '../../packages/game-data/src/index';
import type {CharacterId} from '../../packages/game-data/src/index';
import {createGame,dispatch,publicView,validateState} from '../../packages/game-core/src/index';
import type {Command,GameState} from '../../packages/game-core/src/types';
import {g2State,g2StartOpportunity,g2EndOpportunity,g2Immune,g2Protected,g2BlockShield,g2SkillSource} from '../../packages/game-core/src/p4-g2-state';
import {g2DeathTasks,g2LifecycleTask,g2StrongHurt} from '../../packages/game-core/src/p4-g2-lifecycle';
import {g0RecordLoss} from '../../packages/game-core/src/p4-g0';
import {finalizeDeathResources,reviveResourcePlayer,revivalCells,useBread} from '../../packages/game-core/src/stage3-resources';
import type {ResourceState} from '../../packages/game-core/src/stage3-resources';
import {hActiveAllowed} from '../../packages/game-core/src/p3-h-active';
import {classicEnvironmentHits} from '../../packages/game-core/src/classic';
import {fTask,fDamage} from '../../packages/game-core/src/p3-f';
import type {Stage3Ports} from '../../packages/game-core/src/stage3-engine';
import {commandSchema} from '../../packages/online/src/protocol';

function run(s:GameState,input:Record<string,unknown>,ok=true,at=s.time+1){
 const cmd={id:'r'+s.revision,revision:s.revision,actor:s.choice?.actor??s.active,...input} as Command;
 const r=dispatch(s,cmd,at);expect(r.ok,r.error).toBe(ok);if(!ok)expect(r.state).toBe(s);validateState(r.state);return r.state;
}
const mixed=['god-013','god-005','god-003','god-014'] as CharacterId[];
const fixture=(characters=mixed,mode:'ffa'|'team'='team',first=0,ruleVersion=V2 as GameState['version'])=>
 createGame({mode,ruleVersion,seed:42,seats:[0,1,2,3],first,characters,teams:['A','B','A','B']},1000);
function born(s=fixture()){
 while(s.choice?.kind==='god-birth'||s.choice?.kind==='h-birth')s=run(s,{type:'choose',choice:s.choice.id,cell:s.choice.cells![0]});
 return s;
}
function forceDeath(s:GameState,a:number){
 const p=s.players[a],loss=p.hp;p.hp=0;s.batch++;g0RecordLoss(s,a,loss);finalizeDeathResources(s,a);
 return g2DeathTasks(s,a);
}
function port(n:number){const dice=Array<number>();const p={
 die:(_:GameState,_reason:string,a:number)=>{dice.push(a);return n;},
 emit:()=>{},completeDamage:()=>[],prepareDamage:(_:GameState,x:unknown)=>x,
 } as unknown as Stage3Ports;return {p,dice};}

describe('G2 strict compatibility',()=>{
 it('catalog preserves deck, neutral G2s, and frozen legacy pools; birth snapshot is private until complete',()=>{
  expect(enabledGodIdsForVersion(V0)).toHaveLength(0);expect(enabledGodIdsForVersion(V1)).toHaveLength(4);
  expect(enabledGodIdsForVersion(V2)).toHaveLength(8);
  expect(runtimeForVersion(V2).characterIds).toHaveLength(61);
  expect(runtimeForVersion(V2).allCards).toEqual(runtimeForVersion(V0).allCards);
  expect(new Set(runtimeForVersion(V2).allCards).size).toBe(191);
  for(const id of enabledGodIdsForVersion(V2).filter(isP4G2God))expect(runtimeForVersion(V2).characters[id]).toMatchObject({hp:3,faction:'中立'});
  let s=fixture();expect(s.p4!.g2!.births).toBeNull();s=born(s);
  expect(g2State(s).births).toEqual(s.players.map(p=>p.cell));
  expect(g2State(s).opportunities).toEqual([1,0,0,0]);
  expect(publicView(s,1)).toMatchObject({g2:{births:g2State(s).births,opportunities:[1,0,0,0]}});
  for(const key of ['echo','memory','used','passed','serial'])expect(publicView(s,1).g2).not.toHaveProperty(key);
  const old=born(fixture(['god-003','god-006','god-009','god-010'],'team',0,V1));
  expect(publicView(old,0)).not.toHaveProperty('g2');expect(old.p4).not.toHaveProperty('g2');
  expect(publicView(old,0).players[0]).not.toHaveProperty('fallShield');
 });
 it('only the declared new command fields cross the gateway',()=>{
  const request={op:'game',requestId:'new',matchId:'1580d587-7f17-4c78-bffd-fba502be7d56',revision:0};
  for(const i of [{type:'skill',kind:'g2-seal'},{type:'skill',kind:'g2-guard'},{type:'skill',kind:'g2-xi-contest',targets:[1,2,3]},{type:'choose',choice:1,targets:[]}])expect(commandSchema.safeParse({...request,intent:i}).success).toBe(true);
  for(const i of [{type:'skill',kind:'g2-seal',target:0},{type:'skill',kind:'g2-guard',cost:0},{type:'skill',kind:'g2-xi-contest',targets:[1,1]},{type:'skill',kind:'g2-xi-contest',targets:[]},{type:'skill',kind:'g2-xi-contest',roll:[6]}])expect(commandSchema.safeParse({...request,intent:i}).success).toBe(false);
 });
});

describe('G2 忘栗冻 authority',()=>{
 it('cost is HP, half HP survives, rejection leaves AP and all ledgers unchanged; operates once per personal turn',()=>{
  let s=born();s.players[0].hp=1;s.players[0].shield=2;
  run(s,{type:'skill',kind:'g2-seal'},false);
  s.players[0].hp=1.5;const ap=s.players[0].ap;
  const sealed=run(s,{type:'skill',kind:'g2-seal'});
  expect(sealed.players[0]).toMatchObject({hp:0.5,ap,shield:2});
  expect(g2State(sealed).skip).toMatchObject([null,{source:0,root:1,at:1},null,{source:0,root:1,at:1}]);
  expect(sealed.players[0].godState!.events).toEqual([]);
  sealed.players[0].hp=3;run(sealed,{type:'skill',kind:'g2-seal'},false);
 });
 it('complete skip consumes the next opportunity, not a real turn or G1 gains, and preserves H freeze & coffee',()=>{
  let s=born();s.stage3!.h!.frozenBy[1]=0;s.stage3!.coffeeUntilStart[1]=1;
  const initialMay=s.players[2].hand.length;
  s=run(s,{type:'skill',kind:'g2-seal'});s=run(s,{type:'end'});
  while(s.choice)s=run(s,{type:'tick'},true,s.choice.deadline);
  expect(s.active).toBe(2);
  expect(g2State(s).opportunities[1]).toBe(1);
  expect(s.stage3!.starts[1]).toBe(0);expect(s.stage3!.ends[1]).toBe(0);expect(g2State(s).skip[1]).toBeNull();
  expect(s.stage3!.h!.frozenBy[1]).toBe(0);expect(s.stage3!.coffeeUntilStart[1]).toBe(1);
  expect(s.players[2].hand.length).toBe(initialMay+1);
 });
 it('a skipped extra opportunity resumes its saved normal cursor and does not itself reset real turn counters',()=>{
  let s=run(born(),{type:'skill',kind:'g2-seal'});s.stage3!.h!.pendingTurns.push(3);
  s=run(s,{type:'end'});while(s.choice)s=run(s,{type:'tick'},true,s.choice.deadline);
  expect(s.active).toBe(2);expect(g2State(s).opportunities[3]).toBe(1);expect(s.stage3!.starts[3]).toBe(0);
  expect(s.stage3!.h!.extraReturn).toBeNull();expect(g2State(s).skip[3]).toBeNull();
 });
 it('guard protects a different teammate, not itself, expiry occurs even on a skipped source opportunity',()=>{
  const s=run(born(),{type:'skill',kind:'g2-guard'}),g=g2State(s);
  expect(g.guards[2]).toEqual([{source:0,root:1,until:2}]);expect(g2Protected(s,0,1,'card')).toBe(false);
  for(const channel of ['card','role-active','role-passive','role-locked','equipment'] as const)expect(g2Protected(s,2,1,channel)).toBe(true);
  for(const channel of ['course-active','course-locked','environment','location'] as const)expect(g2Protected(s,2,1,channel)).toBe(false);
  expect(g2Protected(s,2,2,'card')).toBe(false);
  g.skip[0]={source:1,root:'card:1',at:2};expect(g2StartOpportunity(s,0)).toBe(true);expect(g.guards[2]).toEqual([]);
 });
 it('short silence ends after next opportunity, including a full skip, independent of permanent seal',()=>{
  const s=born();const jobs=forceDeath(s,0);expect(jobs).toHaveLength(1);
  expect(g2State(s).silence[1]).toEqual([]);
  for(const t of jobs)g2LifecycleTask(s,t,port(1).p);
  const g=g2State(s),short=g.silence[1][0];
  expect(short).toEqual({source:0,root:'death:0:3',until:1});
  g.silence[1].push({source:2,root:'death:2:1',until:null});
  expect(hActiveAllowed(s,1)).toBe(false);g.skip[1]={source:0,root:1,at:1};
  expect(g2StartOpportunity(s,1)).toBe(true);expect(g.silence[1]).toEqual([{source:2,root:'death:2:1',until:null}]);
  g2EndOpportunity(s,1);expect(hActiveAllowed(s,1)).toBe(false);
  g.silence[2]=[{source:0,root:'death:0:3',until:g.opportunities[2]+1}];expect(g2StartOpportunity(s,2)).toBe(false);expect(hActiveAllowed(s,2)).toBe(false);
  g2EndOpportunity(s,2);expect(hActiveAllowed(s,2)).toBe(true);
 });
 it('guard prevents preexisting G1 inheritance on that seat, without blocking another target or retroactively washing',()=>{
  let s=born(fixture(['god-013','god-006','character-031','god-005']));
  s.p4!.g1!.banned[2]=['外星'];
  s=run(s,{type:'skill',kind:'g2-guard'});forceDeath(s,1);
  expect(s.p4!.g1!.banned[2]).toEqual(['外星']);
  expect(s.p4!.g1!.banned[0]).toEqual(['帝汶']);
 });
 it('Bath clears own pending full skip, not someone else’s; no Bath under active silence',()=>{
  let s=born();const g=g2State(s);s.p4!.courses[0]='course-008';
  g.skip[0]={source:1,root:1,at:2};g.skip[1]={source:0,root:2,at:1};
  g.silence[0]=[{source:1,root:'death:1:3',until:2}];run(s,{type:'course',kind:'bath'},false);
  g.silence[0]=[];g.fallShield[0]=5;
  s=run(s,{type:'course',kind:'bath'});expect(g2State(s).skip[0]).toBeNull();
  expect(g2State(s).skip[1]).not.toBeNull();expect(g2State(s).fallShield[0]).toBe(5);
 });
});

describe('G2 Strong damage and independent shield',()=>{
 it('fully absorbed hits do not roll, positive half damage does, environment has no imprint',()=>{
  const s=born();const {p,dice}=port(6);g2State(s).fallShield[1]=1;
  for(const amount of [1,0.5])fTask(s,fDamage(s,[{target:1,amount,category:'environment',source:null}],true)[0],2000,p);
  expect(dice).toEqual([1]);expect(s.players[1].hp).toBe(2.5);expect(g2State(s).memory[1]).toEqual([]);
 });
 it('imprints a type and the source root rather than actor/card instance, bypasses same root and stays through revival',()=>{
  const s=born();const {p}=port(5);
  const c={identity:'card:basic-006',root:'card:1',source:0,active:false} as const;
  g2StrongHurt(s,1,c,p);expect(g2Immune(s,1,c)).toBe(false);
  expect(g2Immune(s,1,{...c,root:'card:2',source:3})).toBe(true);
  expect(g2Immune(s,1,g2SkillSource(s,0,'test'))).toBe(false);
  forceDeath(s,1);const st=s as GameState&ResourceState;
  const cell=revivalCells(st,1,false)[0];expect(cell).toBeDefined();reviveResourcePlayer(st,1,cell,false);
  expect(g2Immune(s,1,{...c,root:'card:2'})).toBe(true);
 });
 it('Strong death from a real direct-elimination command gives a capped ordinary shield plus uncapped own final roll',()=>{
  let s=born(fixture(['god-013','god-005','god-003','character-048']));
  s.players[3].shield=2;s.players[1].hp=1;s.random.dice=[6];s.p4!.courses[0]='course-001';
  s=run(s,{type:'course',kind:'execute',target:1});
  expect(s.players[1].godState).toMatchObject({settled:[1],confirmedDeaths:1,firstZero:false});
  expect(publicView(s,0).players[3]).toMatchObject({shield:2,fallShield:6,effectiveShield:8});
  expect(g2BlockShield(s,3,2.5,false)).toBe(2.5);expect(g2State(s).fallShield[3]).toBe(3.5);
  expect(g2BlockShield(s,3,4,true)).toBe(0);
  expect(g2BlockShield(s,3,4,false)).toBe(4);expect(publicView(s,0).players[3]).toMatchObject({shield:1.5,fallShield:0,effectiveShield:1.5});
 });
 it('boundaries: each death is separately guarded and grants its own point; duplicates fail, ordinary revive has no old fall shield',()=>{
  const s=born();const {p}=port(1);const first=forceDeath(s,1);
  for(const t of first)g2LifecycleTask(s,t,p);
  expect(g2State(s).fallShield[3]).toBe(1);
  expect(()=>g2DeathTasks(s,1)).toThrow();
  const st=s as GameState&ResourceState;
  reviveResourcePlayer(st,1,revivalCells(st,1,false)[0],false);
  const second=forceDeath(s,1);for(const t of second)g2LifecycleTask(s,t,port(6).p);
  expect(g2State(s).fallShield[3]).toBe(7);
  expect(s.players[1].godState!.settled).toHaveLength(2);
 });
 it('Ever-poison preview respects fall shield for streak, environment AP land effects untouched',()=>{
  const s=born();const map=mapForVersion(V2).map;
  s.p4!.g1!.allPoison=true;s.safe=[];g2State(s).fallShield[1]=2;
  for(let i=0;i<3;i++)expect(classicEnvironmentHits(s).find(hit=>hit.target===1)!.amount).toBe(1);
  expect(s.classic!.exposure[1]).toEqual({region:null,streak:0});g2State(s).fallShield[1]=0;
  classicEnvironmentHits(s);expect(s.classic!.exposure[1]).toEqual({region:map[s.players[1].cell].region,streak:1});
 });
});

for(const mode of ['ffa','team'] as const)it(mode+' v27 naturally completes with saved states and 191 cards',()=>{
 let s=fixture(['god-005','god-007','god-013','god-014'],mode);
 for(let i=0;i<500&&!s.result;i++){
  s=JSON.parse(JSON.stringify(s));validateState(s);
  s=s.choice?run(s,{type:'tick'},true,s.choice.deadline):run(s,{type:'end'});
 }
 expect(s.result).not.toBeNull();expect(s.phase).toBe('over');
});

it('F source damage keeps HP loss while guardian prevents incoming lock-wound only',()=>{
 const s=born(fixture(['god-013','character-017','god-005','god-014']));
 const {p}=port(4);
 const guarded=run(s,{type:'skill',kind:'g2-guard'});
 fTask(guarded,fDamage(guarded,[{target:2,amount:1,category:'attack',source:1}])[0],2000,p);
 expect(guarded.players[2].hp).toBe(2);expect(guarded.stage3!.f!.wounds[2]).toBe(0);
 fTask(guarded,fDamage(guarded,[{target:0,amount:1,category:'attack',source:1}])[0],2000,p);
 expect(guarded.players[0].hp).toBe(1);expect(guarded.stage3!.f!.wounds[0]).toBe(1);
});
it('B guard blocks incoming weaponized bread but does not unwind a pre-existing block',()=>{
 const s=run(born(),{type:'skill',kind:'g2-guard'});
 const deck=s.deck.find(c=>c.startsWith('basic-054#'))!;
 expect(deck).toBeDefined(); // acquire a real entity from its existing zone for an isolated fixture
 s.deck.splice(s.deck.indexOf(deck),1);s.stage3!.equipment[1].push(deck);
 s.stage3!.equipmentSources[deck]={origin:'card',actor:1,faction:s.players[1].faction,roleModifiers:[]};
 const u=()=>{const q=s as GameState&ResourceState;useBread(q,1,2,deck);};
 u();expect(s.stage3!.breadPending[2]).toBe(false);
 s.stage3!.breadPending[2]=true;s.stage3!.g!.gearBreadReadyAt[deck]=0;u();
 expect(s.stage3!.breadPending[2]).toBe(true);
});

it('same-batch Strong die owner resolves before a later enemy silence task',()=>{
 const s=born(fixture(['god-005','god-013','character-015','god-014']));
 const first=forceDeath(s,0),second=forceDeath(s,1);
 expect(first.map(t=>t.action)).toEqual(['g2-strong-fall']);
 expect(second.map(t=>t.action)).toEqual(['g2-silence-fall']);
 const {p}=port(3);
 p.die=(state,reason,actor)=>{
  expect(reason).toBe('空调的力量');expect(actor).toBe(2);expect(hActiveAllowed(state,2)).toBe(true);
  return 3;
 };
 for(const job of [...first,...second])g2LifecycleTask(s,job,p);
 expect(g2State(s).fallShield[2]).toBe(3);expect(hActiveAllowed(s,2)).toBe(false);
});
it('medicine restores Strong across a real pause, then Looking my eyes runs exactly once before frame continuation',()=>{
 let s=born(fixture(['god-013','god-005','god-003','character-048'],'team',3));
 const map=mapForVersion(V2).map;s.classic!.poison=[map[s.players[1].cell].region];
 s.players[1].hp=1;s.p4!.courses[3]='course-006';s.random.dice=[4];
 s.cursor=3;s.active=s.order[3];
 s=run(s,{type:'end'});
 for(let i=0;i<10&&s.choice&&s.choice.kind!=='course-rescue';i++)s=run(s,{type:'tick'},true,s.choice.deadline);
 expect(s.choice).toMatchObject({kind:'course-rescue',source:1,actor:3});expect(s.players[1].godState).toMatchObject({dying:true,confirmedDeaths:0});
 expect(s.events.filter(e=>e.text.startsWith('Looking my eyes'))).toHaveLength(0);
 s=run(JSON.parse(JSON.stringify(s)),{type:'choose',choice:s.choice!.id,accept:true});
 expect(s.players[1].godState).toMatchObject({dying:false,confirmedDeaths:0});expect(s.players[1].hp).toBeGreaterThan(0);
 expect(s.events.filter(e=>e.text.startsWith('Looking my eyes'))).toHaveLength(1);expect(s.players[1].shield).toBe(1);
});
it('typed Strong memory is checked at the actual hit sibling, preconditions not inferred from adjacent metadata',()=>{
 const s=born(),{p,dice}=port(5);const source={identity:'card:basic-006',root:'card:1',source:0,active:false} as const;
 const hit=(src:typeof source|{identity:'card:basic-006';root:'card:2';source:0;active:false}|undefined)=>{
  fTask(s,fDamage(s,[{target:1,amount:0.5,source:0,category:'attack',g2Source:src}])[0],2000,p);
 };
 hit(source);hit({...source,root:'card:2'});expect(dice).toEqual([1]);expect(s.players[1].hp).toBe(2.5);
 hit(source);hit(undefined);expect(dice).toEqual([1,1,1]);expect(s.players[1].hp).toBe(1.5);
});
