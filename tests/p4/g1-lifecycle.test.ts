import {it,expect} from 'vitest';
import {readFile} from 'node:fs/promises';
import {P4_G1_RULE_VERSION as V,P4_G0_RULE_VERSION as OLD,P4_G1_GODS,isP4G2God,isP4G3God,isP4G4God,
 runtimeForVersion,sourceCatalogForVersion,enabledGodIdsForVersion,mapForVersion,
 characterTraitsForVersion,godCatalogForVersion} from '../../packages/game-data/src/index';
import type {CharacterId} from '../../packages/game-data/src/index';
import {createGame,dispatch,validateState,publicView} from '../../packages/game-core/src/index';
import type {GameState,Command} from '../../packages/game-core/src/index';
import {createStage3Draft,dispatchDraft,draftView,validateDraft} from '../../packages/game-core/src/draft';
import {integer} from '../../packages/game-core/src/random';
import {stage4Actions} from '../../packages/game-core/src/stage4-view';
import {commandSchema} from '../../packages/online/src/protocol';
import {g1Start,g1Death,g1Banned} from '../../packages/game-core/src/p4-g1';
import {g0RecordLoss} from '../../packages/game-core/src/p4-g0';
import {p4HandLimit} from '../../packages/game-core/src/p4-policy';
import {classicEnvironmentHits,refreshClassicRound} from '../../packages/game-core/src/classic';
import {finalizeDeathResources,revivalCells,reviveResourcePlayer} from '../../packages/game-core/src/stage3-resources';
import type {ResourceState} from '../../packages/game-core/src/stage3-resources';

const gods=Object.keys(P4_G1_GODS) as CharacterId[];
const open=(characters:CharacterId[]=gods,mode:'ffa'|'team'='ffa',first=0)=>
 createGame({mode,ruleVersion:V,seed:2026,seats:[0,1,2,3],first,characters,teams:['A','B','A','B']},1000);
function run(s:GameState,input:Record<string,unknown>,ok=true,at=s.time+1){
 const cmd={id:'r'+s.revision,revision:s.revision,actor:s.choice?.actor??s.active,...input} as Command;
 const r=dispatch(s,cmd,at);
 expect(r.ok,r.error).toBe(ok);
 if(!ok)expect(r.state).toBe(s);
 validateState(r.state);return r.state;
}
function born(s=open()){
 for(let i=0;s.choice&&(s.choice.kind==='god-birth'||s.choice.kind==='h-birth')&&i<5;i++)
  s=run(s,{type:'choose',choice:s.choice.id,cell:s.choice.cells![0]});
 return s as GameState&ResourceState;
}
function eliminate(s:GameState,a:number){
 const p=s.players[a],loss=p.hp;
 p.hp=0;s.batch++;g0RecordLoss(s,a,loss);finalizeDeathResources(s,a);
}

it('v26 enables only the four approved definitions; no new physical zone or handwritten transcript drift',async()=>{
 const original=await readFile('docs/cards/神牌.md','utf8');
 expect(enabledGodIdsForVersion(V)).toEqual(['god-003','god-006','god-009','god-010']);
 expect(Object.keys(godCatalogForVersion(V))).toHaveLength(16);
 expect(Object.values(godCatalogForVersion(V)).filter(v=>v.enabled)).toEqual(Object.values(P4_G1_GODS));
 const current=runtimeForVersion(V),old=runtimeForVersion(OLD);
 expect(current.characterIds).toEqual([...old.characterIds,...gods]);
 expect(current.allCards).toEqual(old.allCards);
 expect(new Set(current.allCards).size).toBe(191);
 for(const id of gods){
  expect(characterTraitsForVersion(V,id).faction).toBe('中立');
  expect(sourceCatalogForVersion(V).characters[id].text).toEqual(original.split('## '+id+' · ')[1].split('### 能力文本（牌面）')[1].split('### 用户补充')[0].trim().replaceAll('\r',''));
  expect(sourceCatalogForVersion(OLD).characters[id]).toBeUndefined();
 }
});
for(const mode of ['ffa','team'] as const)it(mode+' v26 drafts mix neutral gods and ordinary roles exactly once, then eight courses plus none',()=>{
 let s=createStage3Draft(mode,{seed:1,dice:[],bombs:[],reshuffles:[],sortedReshuffles:false},1000,V);
 for(const pool of Object.values(s.pools))expect(pool.slice(-4)).toEqual(gods);
 for(let i=0;i<8;i++){
  s=JSON.parse(JSON.stringify(s));validateDraft(s);
  const o=s.offer!;
  expect(o.candidates.length).toBe(i<4?3:9);
  expect(draftView(s,null).offer).not.toHaveProperty('candidates');
  expect(draftView(s,(o.actor+1)%4).offer).not.toHaveProperty('candidates');
  expect(draftView(s,o.actor).offer!.candidates).toEqual(o.candidates);
  const chosen=i<4?o.candidates.find(id=>id.startsWith('god-'))??o.candidates[0]:'none';
  const result=dispatchDraft(s,{id:'d'+i,type:'pick',actor:o.actor,revision:s.revision,offer:o.id,character:chosen},s.time+1);
  expect(result.ok,result.error).toBe(true);s=result.state;
  if(i<4)for(const pool of Object.values(s.pools))expect(pool).not.toContain(chosen);
 }
 expect(new Set(s.selected).size).toBe(4);
 expect(s.status).toBe('complete');
});
it('shared wire accepts registered god IDs while imagine lists stay strict, nonempty and distinct',()=>{
 const base={op:'draft-pick',requestId:'a',matchId:'1580d587-7f17-4c78-bffd-fba502be7d56',revision:1,offer:1};
 for(const character of Object.keys(godCatalogForVersion(V)))expect(commandSchema.safeParse({...base,character}).success).toBe(gods.includes(character as CharacterId)||isP4G2God(character)||isP4G3God(character)||isP4G4God(character));
 const game={op:'game',matchId:base.matchId,requestId:'a',revision:1},intent={type:'skill',kind:'imagine',cards:['x'],targets:[1,2,3]};
 expect(commandSchema.safeParse({...game,intent}).success).toBe(true);
 for(const bad of [{cards:[]},{targets:[]},{targets:[1,1]},{cards:['x','x']},{target:1},{kind:'clan'}])
  expect(commandSchema.safeParse({...game,intent:{...intent,...bad}}).success).toBe(false);
});
it('G1 custom birth in action order pauses 30 seconds, validates ownership, uses RNG on timeout and keeps hidden information private',()=>{
 let s=open(gods,'team',2);
 for(const actor of [2,3,0,1]){
  s=JSON.parse(JSON.stringify(s));validateState(s);
  const o=s.choice!;
  expect(o).toMatchObject({actor,kind:'god-birth',paused:true,deadline:s.time+30000});
  expect(s.players.every(q=>!q.hand.length)).toBe(true);
  expect(o.cells!.every(cell=>mapForVersion(V).map[cell].terrain==='land'&&!s.players.some(q=>q.cell===cell))).toBe(true);
  for(const i of s.order){
   const v=publicView(s,i);
   expect(v.choice!.cells).toEqual(i===actor?o.cells:undefined);
   expect(v.players.some(q=>'godState' in q)).toBe(false);
   expect(()=>stage4Actions(s,i)).not.toThrow();
  }
  run(s,{type:'choose',choice:o.id,cell:o.cells![0],actor:(actor+1)%4},false);
  run(s,{type:'choose',choice:o.id,cell:'r0c0'},false);
  run(s,{type:'choose',choice:o.id,cell:o.cells![0],accept:true},false);
  const expected=actor===3?o.cells![integer(structuredClone(s.random),o.cells!.length)]:o.cells![0];
  s=actor===3?run(s,{type:'tick'},true,o.deadline):run(s,{type:'choose',choice:o.id,cell:expected});
  expect(s.players[actor]).toMatchObject({cell:expected,godBirth:expected,faction:'中立'});
 }
 expect(s.phase).toBe('action');
 expect(s.players.map(q=>q.hand.length)).toEqual([5,4,4,4]);
 expect(s.players.map(q=>q.ap)).toEqual([6,5,5,5]);
 expect(p4HandLimit(s,0)).toBeGreaterThanOrEqual(191);
});
it('h-birth precedes god-birth and occupied cells are excluded',()=>{
 let s=open(['god-003','character-035','character-048','character-025']);
 expect(s.choice?.kind).toBe('h-birth');
 const cell=s.choice!.cells![0];
 s=run(s,{type:'choose',choice:s.choice!.id,cell});
 expect(s.choice!.cells).not.toContain(cell);
 expect(born(s).players[0].hand.length).toBe(5);
});
it('each real turn grants May exactly one draw and AP, with no discard limit, and honours blocked gains',()=>{
 let s:GameState=born();
 expect(s.players[0].hand.length).toBe(5);
 s=run(s,{type:'end'});
 expect(s.active).toBe(1);
 expect(s.players[0]).toMatchObject({ap:7});
 expect(s.players[0].hand.length).toBe(6);
 s.stage4!.drawBlocked[0]=true;
 g1Start(s,0,false,{draw:()=>{throw Error('blocked draw');}});
 expect(s.players[0].ap).toBe(7);
});
for(const [actor,family] of [[1,'帝汶家族'],[2,'机械猴子']] as const)it(family+' counts current on-board affiliations on both teams, never names or teams',()=>{
 const s=born(open(gods,'team')),calls:number[]=[];
 for(const p of s.players)p.faction=family;
 s.stage4!.offMap[0]=true;s.players[3].hp=0;
 const before=s.players[actor].ap;
 g1Start(s,actor,true,{draw:(_,a,n)=>{expect(a).toBe(actor);calls.push(n);}});
 expect(calls).toEqual([2]);expect(s.players[actor].ap).toBe(before+2);
 s.players[actor].faction='中立';g1Start(s,actor,true,{draw:(_,a,n)=>calls.push(n)});
 expect(calls).toEqual([2,1]);
});
it('May death marks all cells once, without immediate extra damage or modifying the normal region cap',()=>{
 const s=born(),old=s.classic!.poison.slice(),others=s.players.slice(1).map(p=>p.hp);
 eliminate(s,0);
 expect(()=>g1Death(s,0)).toThrow();
 expect(s.players.slice(1).map(p=>p.hp)).toEqual(others);
 expect(s.safe).toEqual([]);expect(s.classic!.poison).toEqual(old);
 expect(s.players[0].godState!.settled).toEqual([3]);
 s.players[1].cell=mapForVersion(V).cells.find(c=>c.region==='山洞')!.id;
 for(let n=0;n<2;n++){
  expect(classicEnvironmentHits(s).map(h=>h.amount)).toEqual(Array(3).fill(n+1));
  s.round++;refreshClassicRound(s);expect(s.safe).toEqual([]);
 }
 validateState(s);
});
for(const [id,tag] of [['god-006','帝汶'],['god-009','外星'],['god-010','搏击操']] as const)
 it(id+' death restrictions use exact card tags, protect Mei, survive revival and settle once per death',()=>{
  const s=born(open([id,'character-025','character-026','character-048']));
  eliminate(s,0);
  expect(s.p4!.g1!.banned).toEqual([[],[tag],[],[tag]]);
  for(const [def,tags] of Object.entries(runtimeForVersion(V).cardTags))expect(g1Banned(s,1,def)).toBe(tags.includes(tag));
  const cells=revivalCells(s,0,false);expect(cells.length).toBeGreaterThan(0);
  reviveResourcePlayer(s,0,cells[0],false);validateState(s);
  expect(s.p4!.g1!.banned[1]).toEqual([tag]);
  eliminate(s,0);expect(s.players[0].godState!.settled).toEqual([3,5]);
  expect(s.p4!.g1!.banned[1]).toEqual([tag]);
  expect(JSON.stringify(publicView(s,1))).not.toContain('snapshots');
  validateState(s);
 });
it('team inheritance includes dead opponents, bath only removes personal restrictions',()=>{
 const s=born(open(gods,'team',1));
 s.p4!.courses[1]='course-008';eliminate(s,3);eliminate(s,2);eliminate(s,0);
 expect(s.p4!.g1!.banned).toEqual([['搏击操'],['外星'],['搏击操'],['外星']]);
 const b=run(s,{type:'course',kind:'bath',actor:1});
 expect(b.p4!.g1!.banned).toEqual([['搏击操'],[],['搏击操'],['外星']]);
 expect(b.p4!.g1!.allPoison).toBe(true);
});

it('direct elimination never invokes ordinary rescue, is permanent and starts poison',()=>{
 const s=born(open(gods,'ffa',1));s.p4!.courses[1]='course-001';s.players[0].hp=2;
 const next=run(s,{type:'course',kind:'execute',actor:1,target:0});
 expect(next.players[0].godState).toMatchObject({confirmedDeaths:1,firstZero:false,eliminated:true,settled:[1],events:[{id:1,kind:'death'}]});
 expect(next.p4!.g1!.allPoison).toBe(true);
 expect(revivalCells(next as GameState&ResourceState,0,false)).toEqual([]);
});

it('rescue before confirmation prevents a permanent May trigger, including a replayed choice',()=>{
 const s=born(open(gods,'team',3));
 // At an ordinary round boundary May is in a poisoned region, with an ally who can save her.
 const region=mapForVersion(V).map[s.players[0].cell].region;
 s.classic!.poison=[region];s.players[0].hp=1;s.p4!.courses[2]='course-006';
 s.cursor=3;s.active=s.order[3];
 let next=run(s,{type:'end'});
 for(let i=0;i<10&&next.choice&&next.choice.kind!=='course-rescue';i++)
  next=run(next,{type:'tick'},true,next.choice.deadline);
 expect(next.choice?.kind).toBe('course-rescue');
 expect(next.players[0].godState).toMatchObject({dying:true,confirmedDeaths:0,firstZero:true,settled:[]});
 expect(next.p4!.g1!.allPoison).toBe(false);
 const saved=JSON.parse(JSON.stringify(next));
 next=run(saved,{type:'choose',choice:next.choice!.id,accept:true});
 expect(next.players[0].godState).toMatchObject({dying:false,confirmedDeaths:0,firstZero:true,settled:[]});
 expect(next.players[0].hp).toBeGreaterThan(0);
 expect(next.p4!.g1!.allPoison).toBe(false);
});

it('extra personal starts grant May once more; a skipped seat does not',()=>{
 const s=born();s.stage3!.h!.pendingTurns.push(3);eliminate(s,1);
 let next=run(s,{type:'end'});
 expect(next.active).toBe(3);
 expect(next.players[0].hand.length).toBe(6);
 next=run(next,{type:'end'});
 expect(next.active).toBe(2);
 expect(next.players[0].hand.length).toBe(7);
});

for(const mode of ['ffa','team'] as const)it(mode+' complete G1 game via factory, real timeout and end intents; checks each saved state and all 191 cards',()=>{
 let s=open(gods,mode);
 for(let i=0;i<450&&!s.result;i++){
  const saved:GameState=JSON.parse(JSON.stringify(s));
  validateState(saved);
  s=saved.choice?run(saved,{type:'tick'},true,saved.choice.deadline):run(saved,{type:'end'});
 }
 expect(s.result).not.toBeNull();
 expect(s.phase).toBe('over');
 expect(s.players.some(q=>q.godState?.confirmedDeaths)).toBe(true);
});
