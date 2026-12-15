import {afterAll,expect,it} from 'vitest';
import {createGame,dispatch,validateState,publicView} from '../../packages/game-core/src/index';
import {g1SubmissionTasks,g1CloseCard,imagineAction,reclaim} from '../../packages/game-core/src/p4-g1-cards';
import {gPhysicalEquipment} from '../../packages/game-core/src/p3-g-equipment';
import type {GameState,Command,Setup} from '../../packages/game-core/src/types';
import {give} from '../p2/p3-fixture';

import {database,scalar,literal} from '../p2/database';

// Run the same finite commands against the candidate graph, including invalid
// submissions and restored windows. No public room or external DB is used.
const db=await database(undefined,37);
afterAll(()=>db.close());
const query=<T=GameState>(expression:string)=>scalar<T>(db,'select '+expression);
const persisted=(state:GameState)=>JSON.parse(JSON.stringify(state));
let seq=0;
function go(s:GameState,body:Record<string,unknown>,ok=true,at=s.time+1) {
 const cmd={id:'g1-cards-'+ ++seq,revision:s.revision,actor:s.choice?.actor??s.active,...body} as Command;
 const result=dispatch(s,cmd,at);
 const sql=query<ReturnType<typeof dispatch>>(`ml_private.dispatch(${literal(s)},${literal(cmd)},${at})`);
 expect(sql.ok,sql.error).toBe(ok);
 expect(sql.state).toEqual(persisted(result.state));
 expect(result.ok,result.error).toBe(ok);
 if(!ok)expect(result.state).toEqual(s);
 else validateState(result.state);
 return result.state;
}
function choose(s:GameState,values:Record<string,unknown>) {
 return go(s,{type:'choose',choice:s.choice!.id,...values});
}
function fixture(characters:string[],mode:GameState['mode']='ffa') {
 let s=createGame({mode,seed:42,seats:[0,1,2,3],first:0,ruleVersion:'web-v0.1.26',characters:characters as Setup['characters'],
  ...(mode==='team'?{teams:['A','B','A','B']}: {})},1000);
 while(s.choice?.kind==='god-birth')s=choose(s,{cell:s.choice.cells![0]});
 for(const p of s.players){
  s.deck.push(...p.hand);p.hand=[];p.cell=['r2c4','r1c3','r2c2','r2c6'][p.seat];p.ap=20;
 }
 s.choice=null;s.queue=[];s.phase='action';s.clock={remaining:60000,since:s.time};
 validateState(s);
 return s;
}
function play(s:GameState,card:string,targets:number[]=[]) {
 give(s,0,card);
 return go(s,{type:'play',card,targets});
}
function conserved(s:GameState) {
 validateState(s);
 const all=[...s.deck,...s.discard,...s.resolving,...s.players.flatMap(p=>p.hand),
  ...s.stage3!.equipment.flat().filter(c=>!c.includes('~g')),...gPhysicalEquipment(s)];
 expect(all.length).toBe(191);
 expect(new Set(all).size).toBe(191);
 expect(s.p4!.g1!.declarations).toEqual([]);
}
const stable=['character-013','god-010','character-025','character-048'];

it('G1 locks an offer to its owner, survives reload, ignores one part and transfers after close',()=>{
 const card='basic-004#01';
 let s=play(fixture(stable),card,[1,2]);
 expect(s.choice).toMatchObject({kind:'god-reclaim',actor:1,source:0,data:{card}});
 expect(s.choice!.deadline-s.time).toBe(30000);
 expect(s.resolving).toContain(card);
 expect(publicView(s,1).choice?.data).toEqual({card});
 expect(publicView(s,0).choice).not.toHaveProperty('data');
 go(s,{type:'choose',choice:s.choice!.id,actor:2,accept:true},false);
 go(s,{type:'choose',choice:s.choice!.id-1,accept:true},false);
 go(s,{type:'choose',choice:s.choice!.id,accept:true,card},false);
 s=choose(JSON.parse(JSON.stringify(s)),{accept:true});
 expect(s.players[1].ap).toBe(20);expect(s.players[2].ap).toBe(18);
 expect(s.players[1].hand).toEqual([card]);expect(s.phase).toBe('action');
 conserved(s);
});

for(const timeout of [false,true])it('G1 decline or timeout leaves normal damage and discard: timeout='+timeout,()=>{
 const card='basic-004#01';
 let s=play(fixture(stable),card,[1]);
 s=timeout?go(s,{type:'tick'},true,s.choice!.deadline):choose(s,{accept:false});
 expect(s.discard).toContain(card);expect(s.players[1].ap).toBe(18);conserved(s);
});

it('G1 non-target reclaim still waits for counter and survives a successful counter',()=>{
 const card='basic-004#01';
 let s=play(fixture(['character-013','god-010','character-002','character-048']),card,[3]);
 s=choose(s,{accept:true});expect(s.choice?.kind).toBe('easy');
 expect(s.resolving).toContain(card);expect(s.players[1].hand).toEqual([]);
 s.random.dice=[6];s=choose(s,{accept:true});
 expect(s.players[3].ap).toBe(20);expect(s.players[1].hand).toEqual([card]);conserved(s);
});

it('G1 self-reclaim never loops an equipment or keeps its attachment',()=>{
 const card='basic-056#01';
 let s=play(fixture(['god-009','character-013','character-025','character-048']),card);
 s=choose(s,{accept:true});expect(s.players[0].hand).toEqual([card]);expect(s.stage3!.equipment[0]).toEqual([]);
 expect(s.p4!.g1!.selfReclaims[0]).toEqual([card]);
 s=go(s,{type:'play',card,targets:[]});
 expect(s.choice).toBeNull();expect(s.stage3!.equipment[0]).toEqual([card]);conserved(s);
});

it('G1 takes a resolved equipment from its actual location and schedules normal loss',()=>{
 const card='basic-054#01';
 let s=play(fixture(['character-013','god-009','character-025','character-048']),card);
 s=choose(s,{accept:true});expect(s.players[1].hand).toEqual([card]);expect(s.stage3!.equipment[0]).toEqual([]);
 expect(s.stage3!.equipmentSources).not.toHaveProperty(card);expect(s.stage3!.g!.gearBreadReadyAt).not.toHaveProperty(card);
 expect(s.choice?.kind).toBe('gear-loss');
 s=choose(s,{accept:false});conserved(s);
});

it('G1 Huangchong resolves both attacks, retaining ignore and giving back only one physical',()=>{
 const card='basic-004#01';
 let s=play(fixture(['character-021','god-010','character-025','character-048']),card,[1,2]);
 s=choose(s,{accept:true});expect(s.choice).toBeNull();expect(s.players[1].hand).toEqual([card]);
 expect(s.players[1].ap).toBe(20);expect(s.players[2].ap).toBe(16);conserved(s);
});

it('G1 Huangchong equipment fragments are reunited once and metadata is removed',()=>{
 const card='basic-056#01';
 let s=play(fixture(['character-021','god-009','character-025','character-048']),card);
 s=choose(s,{accept:true});expect(s.choice).toBeNull();expect(s.players[1].hand).toEqual([card]);
 expect(s.stage3!.g!.pairs).toEqual({});expect(s.stage3!.equipmentSources).toEqual({});conserved(s);
});

it('G1 food and its nested counter get separate declarations; parent waits for child',()=>{
 const food='basic-045#01',counter='basic-038#01';
 let s=fixture(['character-013','god-009','god-006','character-048']);give(s,3,counter);
 s=play(s,food);s=choose(s,{accept:true});expect(s.choice?.kind).toBe('card-counter');
 s=choose(s,{card:counter});expect(s.choice).toMatchObject({kind:'god-reclaim',actor:2});
 expect(s.resolving).toEqual([food,counter]);expect(s.players[1].hand).toEqual([]);
 s=choose(s,{accept:true});expect(s.players[0].shield).toBe(0);
 expect(s.players[1].hand).toEqual([food]);expect(s.players[2].hand).toEqual([counter]);conserved(s);
});

it('G1 virtual exercise >III applies AP then deficit, uses exactly two AP and obeys response/guard',()=>{
 const cards=['basic-015#01','basic-045#01','basic-056#01','basic-049#01'];
 let s=fixture(['god-010','character-013','character-025','character-048'],'team');
 for(const card of cards)give(s,0,card);
 give(s,1,'basic-001#01');s.stage4!.exerciseGuard[2]=true;s.players[3].ap=4;
 const before=s.players[3].hp,body={type:'skill',kind:'imagine',cards,targets:[1,2,3]};
 expect(imagineAction(s,0).available).toBe(true);
 for(const changed of [{cards:[]},{cards:[cards[0],cards[0]]},{cards:['basic-001#01']},{targets:[1,1]},{targets:[0]},{targets:[]}])go(s,{...body,...changed},false);
 s=go(s,body);expect(s.choice?.kind).toBe('response');expect(s.resolving).toEqual([]);
 expect(s.cardStack!.stack[0]).toMatchObject({g1Power:5,card:'',effect:{origin:'role-active'}});
 s=choose(s,{card:'basic-001#01'});
 expect(s.players.map(p=>p.ap)).toEqual([18,19,20,0]);expect(s.players[3].hp).toBe(before-1);
 expect(s.stage4!.exerciseGuard[2]).toBe(false);
 give(s,0,'basic-045#01');go(s,{...body,cards:['basic-045#01']},false);conserved(s);
});

it('G1 imagine preserves immunity for Mei and Xie and available exercise answer for N=2',()=>{
 let s=fixture(['god-010','character-026','character-044','character-048']);
 give(s,0,'basic-015#01');give(s,3,'basic-005#01');
 s=go(s,{type:'skill',kind:'imagine',cards:['basic-015#01'],targets:[1,2,3]});
 expect(s.choice).toMatchObject({kind:'response',actor:3,cards:['basic-005#01']});
 s=choose(s,{card:'basic-005#01'});expect(s.choice?.kind).toBe('god-reclaim');
 s=choose(s,{accept:false});expect(s.players[1].ap).toBe(20);expect(s.players[2].ap).toBe(20);
 expect(s.players[3].ap).toBeGreaterThanOrEqual(20);conserved(s);
});

it('G1 actual submitted identity, not material: dodge from a banned exercise still matches Alien',()=>{
 const card='basic-004#01';
 let s=fixture(['character-029','god-009','god-010','character-048']);
 s.p4!.g1!.banned[0]=['搏击操'];give(s,0,card);
 go(s,{type:'play',card,targets:[1]},false);
 s=go(s,{type:'play',card,targets:[1],as:'dodge'});
 expect(s.choice).toMatchObject({kind:'god-reclaim',actor:1});
 const before=s.players[1].hp;
 s=choose(s,{accept:true});expect(s.players[1].hp).toBe(before);
 expect(s.players[1].hand).toEqual([card]);conserved(s);
 s.p4!.g1!.banned[0]=['外星'];give(s,0,'basic-015#01');
 go(s,{type:'play',card:'basic-015#01',targets:[1],as:'dodge'},false);
});

it('G1 inherited ban prevents new counter, higher exercise answer and virtual submission, not an already submitted attack',()=>{
 let s=fixture(stable);
 give(s,3,'basic-005#01');s.p4!.g1!.banned[3]=['搏击操'];
 s=play(s,'basic-004#01',[3]);s.p4!.g1!.banned[0]=['搏击操'];
 s=choose(s,{accept:false});expect(s.choice).toBeNull();expect(s.players[3].ap).toBe(18);conserved(s);
 s=fixture(['god-010','character-013','character-025','character-048']);
 give(s,3,'basic-038#01');s.p4!.g1!.banned[3]=['帝汶'];
 s=play(s,'basic-045#01');expect(s.choice).toBeNull();expect(s.players[0].shield).toBe(1);
 give(s,0,'basic-049#01');s.p4!.g1!.banned[0]=['搏击操'];
 go(s,{type:'skill',kind:'imagine',cards:['basic-049#01'],targets:[1]},false);
});

it('G1 silence blocks active imagine, not the optional locked declaration',()=>{
 let s=fixture(['god-010','character-011','character-025','character-048']);
 s.players[0].cell='r1c2';s.players[1].cell='r1c3';
 give(s,0,'basic-015#01');
 go(s,{type:'skill',kind:'imagine',cards:['basic-015#01'],targets:[1]},false);
 s=play(s,'basic-004#01',[2]);expect(s.choice?.kind).toBe('god-reclaim');
 s=choose(s,{accept:true});expect(s.players[0].hand).toContain('basic-004#01');conserved(s);
});

it('G1 virtual exercise without guard is uncapped and not available for reclaim',()=>{
 let s=fixture(['god-010','character-013','character-025','character-048']);
 const cards=['basic-015#01','basic-045#01','basic-056#01','basic-049#01','basic-038#01'];
 for(const card of cards)give(s,0,card);
 s=go(s,{type:'skill',kind:'imagine',cards,targets:[1,2,3]});
 expect(s.players.map(p=>p.ap)).toEqual([18,14,14,14]);expect(s.choice).toBeNull();
 expect(s.discard).toEqual(cards);conserved(s);
});

it('G1 AP and materials remain paid when a virtual attack is countered',()=>{
 let s=fixture(['god-010','character-013','character-002','character-048']);
 give(s,0,'basic-015#01');s.random.dice=[6];
 s=go(s,{type:'skill',kind:'imagine',cards:['basic-015#01'],targets:[1,3]});
 expect(s.choice?.kind).toBe('easy');
 s=choose(s,{accept:true});expect(s.players.map(p=>p.ap)).toEqual([18,20,19,20]);
 expect(s.discard).toEqual(['basic-015#01']);conserved(s);
});

it('G1 non-target tactic retains original consequences after declaration',()=>{
 const card='basic-015#01';let s=play(fixture(['character-013','god-006','character-025','character-048']),card);
 expect(s.choice?.kind).toBe('god-reclaim');const paid=s.players[0].ap;
 s=choose(s,{accept:true});expect(s.players[0].ap).toBeGreaterThan(paid);
 expect(s.players[1].hand).toEqual([card]);conserved(s);
});

for(const unavailable of ['death','offmap','hand'] as const)it('G1 resolves current ownership at final close: '+unavailable,()=>{
 const card='basic-004#01',s=play(fixture(stable),card,[3]),c=s.cardStack!.stack.at(-1)!;
 reclaim(s,{type:'choose',choice:s.choice!.id,id:'accept',revision:s.revision,actor:1,accept:true});
 s.cardStack!.stack.pop();s.resolving=[];s.choice=null;
 if(unavailable==='hand')s.players[2].hand.push(card);
 else {s.discard.push(card);if(unavailable==='death')s.players[1].hp=0;else s.stage4!.offMap[1]=true;}
 const closed=query(`ml_p4g1.g1_close(${literal(s)},${literal(c)})`);
 g1CloseCard(s,c);
 expect(closed).toEqual(persisted(s));
 expect(s.players[2].hand).toEqual([]);expect(s.players[1].hand).toEqual(unavailable==='hand'?[card]:[]);
 expect(s.discard).toEqual(unavailable==='hand'?[]:[card]);expect(s.p4!.g1!.declarations).toEqual([]);
});

it('G1 synthetic multi-claimer arbitration follows action order, all ignore, first accepted gains once',()=>{
 // No current catalog card has two G1 labels. Exercise arbitration without
 // altering the real roster validator or adding any playable character.
 const card='basic-004#01',s=play(fixture(stable),card,[1,2]),c=s.cardStack!.stack.at(-1)!;
 s.players[2].character='god-010';s.order=[0,2,1,3];s.p4!.g1!.declarations=[];
 const { _g1Jobs,...submitted }=query<GameState & {_g1Jobs:unknown[]}>(`ml_p4g1.g1_submission(${literal(s)},${literal(c)})`);
 const jobs=g1SubmissionTasks(s,c);
 expect(_g1Jobs).toEqual(jobs);expect(submitted).toEqual(persisted(s));
 expect(jobs.map(t=>t.actor)).toEqual([2,1]);
 for(const {actor} of jobs){
  s.choice!.actor=actor!;
  const accepted=query(`ml_p4g1.g1_accept(${literal(s)},${actor})`);
  reclaim(s,{type:'choose',choice:s.choice!.id,id:'accept',revision:s.revision,actor:actor!,accept:true});
  expect(accepted).toEqual(persisted(s));
 }
 expect(c.cancelled).toEqual([2,1]);
 s.cardStack!.stack.pop();s.resolving=[];s.discard.push(card);
 const closed=query(`ml_p4g1.g1_close(${literal(s)},${literal(c)})`);
 g1CloseCard(s,c);g1CloseCard(s,c);expect(closed).toEqual(persisted(s));
 expect(s.players[2].hand).toEqual([card]);expect(s.players[1].hand).toEqual([]);expect(s.discard).toEqual([]);
});
