import {describe,expect,it} from 'vitest';
import {fixture,give,equip} from '../p2/p3-fixture';
import {dispatch,publicView,validateState} from '../../packages/game-core/src/index';
import {p4Initialize} from '../../packages/game-core/src/p4-policy';
import {p4DActions,p4DLegacyLossRoot} from '../../packages/game-core/src/p4-d';
import {stage4MapTask} from '../../packages/game-core/src/stage4-map-engine';
import {stage4EquipmentTask,transferEquipmentTasks} from '../../packages/game-core/src/stage4-equipment';
import type {Command,GameState,DamageHit} from '../../packages/game-core/src/types';
import type {Stage3Ports} from '../../packages/game-core/src/stage3-engine';

function game(first='character-022',version:GameState['version']='web-v0.1.24'){
 const s=fixture(version,[first,'character-048','character-025','character-003']);
 p4Initialize(s,version==='web-v0.1.24'?['course-008','course-008',null,null]:undefined);
 s.players.forEach((p,i)=>p.cell=['r1c4','r1c3','r2c4','r2c5'][i]);
 validateState(s);return s;
}
let seq=0;
function go(s:GameState,body:Record<string,unknown>,ok=true,at=s.time+1){
 const cmd={id:'d2-ts-'+(++seq),revision:s.revision,actor:s.choice?.actor??s.active,...body} as Command;
 const r=dispatch(s,cmd,at);
 expect(r.ok,r.error).toBe(ok);
 if(!ok)expect(r.state).toEqual(s);
 validateState(r.state);return r.state;
}
function reload(s:GameState):GameState {
 const restored=JSON.parse(JSON.stringify(s));validateState(restored);return restored;
}
const choose=(s:GameState,body:Record<string,unknown>={})=>go(s,{type:'choose',choice:s.choice!.id,...body});
const bath={type:'course',kind:'bath'};
const food='basic-039#01',other='basic-045#01';
function taxStart(card='basic-026#01',s=game()){
 give(s,0,card);give(s,1,food);give(s,2,other);s.random.dice=[1];
 s=go(s,{type:'skill',kind:'quote-cost',card});
 s=go(s,{type:'play',card,targets:[]});
 for(let i=0;i<4&&s.choice?.kind==='board-path';i++)s=choose(s,{option:Object.keys(s.choice.options!)[0]});
 expect(s.choice).toMatchObject({kind:'board-tax',actor:1});
 return reload(s);
}
describe('D2 dispatch: bath remains an own free action, not a response',()=>{
 it('cannot interrupt a live payment; settled costs are not reclaimed and later cards still resolve',()=>{
  let s=taxStart();
  expect(p4DActions(s,0).bath.available).toBe(false);
  go(s,{...bath,actor:0},false);go(s,{...bath,actor:1},false);
  s=choose(s,{card:food});s=choose(s,{card:other});
  expect(s.choice).toBeNull();expect(s.phase).toBe('action');expect(s.queue).toEqual([]);
  expect(s.cardStack!.stack).toEqual([]);expect(s.players[0].hand).toContain(food);
  const before=s.players[0].ap;
  go(s,{...bath,actor:1},false);s=go(s,bath);
  expect(s.players[0].ap).toBe(before-2);expect(s.p4!.d!.washThroughSerial[0]).toBe(1);
  expect(s.stage4!.lmmUntil[0]).not.toBeNull();
  give(s,0,'basic-011#01');give(s,0,'basic-007#01');
  s=go(s,{type:'play',card:'basic-011#01',targets:[]});
  expect(s.choice).toMatchObject({kind:'forced-card',actor:0});
  s=choose(s,{card:'basic-007#01'});expect(s.discard).toContain('basic-007#01');
 });
 it('only the paying seat sees the tax window data, including when seat zero pays',()=>{
  for(const source of [0,1]){
   let s=game();const payer=1-source,card='basic-026#01';
   s.active=s.cursor=source;give(s,source,card);give(s,payer,food);s.random.dice=[1];
   s=go(s,{type:'skill',kind:'quote-cost',card});s=go(s,{type:'play',card,targets:[]});
   expect(s.choice).toMatchObject({kind:'board-tax',actor:payer});
   for(const viewer of s.order){
    const view=publicView(s,viewer);
    if(viewer===payer)expect(view.choice?.data).toEqual({mode:'lmm',cardSerial:1});
    else{
     expect(view.choice).not.toHaveProperty('data');expect(view.choice).not.toHaveProperty('cards');
     expect(JSON.stringify(view)).not.toContain('cardSerial');
    }
   }
   go(s,{type:'choose',actor:source,choice:s.choice!.id,card:food},false);
   go(s,{type:'choose',choice:s.choice!.id+1,card:food},false);
   s=choose(s,{card:food});expect(s.players[source].hand).toContain(food);
  }
 });
 it('v23 keeps legacy tax payload and cannot use bath',()=>{
  let s=taxStart('basic-026#01',game('character-022','web-v0.1.23'));
  expect(s.choice!.data).toEqual({mode:'lmm'});
  expect(s.queue.find(t=>t.action==='board-pay')?.data).toEqual({mode:'lmm'});
  s=choose(s,{card:food});s=choose(s,{card:other});go(s,bath,false);
 });
});

// Inject only the watermark after a real window has opened. Not a legal mid-chain bath command.
describe('D2 synthetic pending-loss replay',()=>{
 for(const [mode,card] of [['lmm','basic-026#01'],['tribute','basic-031#01']] as const){
  it(mode+' saves provenance on the window and checks the payer again before card/AP deduction',()=>{
   let s=taxStart(card);const before=structuredClone(s.players[1]),ownerAp=s.players[0].ap;
   expect(s.choice!.data).toEqual({mode,cardSerial:1});
   s.p4!.d!.washThroughSerial[1]=1;
   s=choose(reload(s),{card:food});
   expect(s.players[1]).toMatchObject({ap:before.ap,hp:before.hp,hand:[food]});
   expect(s.players[0].hand).not.toContain(food);expect(s.players[0].ap).toBe(ownerAp);
   expect(s.choice).toMatchObject({kind:'board-tax',actor:2});
   s=choose(s,{card:other});expect(s.players[0].hand).toContain(other);
   expect(s.events.filter(e=>e.type==='tax'&&e.text.startsWith('S2 '))).toEqual([]);
  });
  it(mode+' skips a queued payer only, including missing-resource fallback damage',()=>{
   let s=taxStart(card);
   const t=s.queue.find(q=>q.action==='board-pay'&&q.actor===2)!;
   expect(t.data).toEqual({mode,cardSerial:1});
   const hp=s.players[2].hp,ap=s.players[2].ap;
   s.players[2].hand=[];s.deck.push(other);
   s.p4!.d!.washThroughSerial[2]=1;s=choose(reload(s),{card:food});
   expect(s.players[0].hand).toContain(food);
   expect(s.players[2]).toMatchObject({hp,ap});expect(s.choice).toBeNull();
  });
  it(mode+' accepts an older v24 save with no extra metadata and rechecks on timeout',()=>{
   let s=taxStart(card);s.choice!.data={mode};
   s.p4!.d!.washThroughSerial[1]=1;
   s=go(reload(s),{type:'tick'},true,s.choice!.deadline);
   expect(s.players[1].hand).toContain(food);expect(s.players[0].hand).not.toContain(food);
  });
 }
 it('old saves cannot borrow another source, target, or card as the root',()=>{
  const s=taxStart();
  expect(p4DLegacyLossRoot(s,'basic-026',0,1)).toBe(1);
  expect(p4DLegacyLossRoot(s,'basic-026',2,1)).toBeUndefined();
  expect(p4DLegacyLossRoot(s,'basic-026',0,0)).toBeUndefined();
  expect(p4DLegacyLossRoot(s,'basic-031',0,1)).toBeUndefined();
  s.cardStack!.stack=[];expect(p4DLegacyLossRoot(s,'basic-026',0,1)).toBeUndefined();
 });
 it('Huangchong logical copies use the first root, not the newer stack serial',()=>{
  let s=taxStart('basic-026#01',game('character-021'));
  give(s,1,'basic-007#01');s=choose(s,{card:food});s=choose(s,{card:other});
  expect(s.cardStack!.stack.at(-1)).toMatchObject({serial:2,p4d:{root:1}});
  expect(s.choice).toMatchObject({actor:1,data:{mode:'lmm',cardSerial:1}});
  s.p4!.d!.washThroughSerial[1]=1;s=choose(reload(s),{card:'basic-007#01'});
  expect(s.players[1].hand).toEqual(['basic-007#01']);expect(s.players[0].hand).toContain(food);
  expect(s.discard.filter(x=>x==='basic-026#01')).toHaveLength(1);
 });
 it('forced-card handoff or HP fallback cannot bypass the already-cleared recipient',()=>{
  let s=game();give(s,0,'basic-011#01');give(s,1,'basic-007#01');give(s,2,'basic-005#01');
  s=go(s,{type:'play',card:'basic-011#01',targets:[]});
  expect(s.choice).toMatchObject({kind:'forced-card',actor:1});
  const stale=reload(s);stale.choice!.data={serial:99};
  go(stale,{type:'choose',choice:stale.choice!.id,card:'basic-007#01'},false);
  const hp=s.players[1].hp;s.p4!.d!.washThroughSerial[1]=1;
  for(const input of [{card:'basic-007#01'},{}]){
   const result=choose(reload(s),input);expect(result.players[1]).toMatchObject({hp,hand:['basic-007#01']});
   expect(result.choice).toMatchObject({kind:'forced-card',actor:2});
  }
 });
 it('steal cancellation is victim-specific and does not consume hand RNG or detach equipment',()=>{
  for(const take of ['hand','equipment']){
   let s=fixture('web-v0.1.24',['character-022','character-048','character-002','character-031']);
   p4Initialize(s,[null,'course-008',null,null]);give(s,0,'basic-024#01');give(s,1,food);equip(s,1,'basic-054#01');
   s=go(s,{type:'play',card:'basic-024#01',targets:[1],take,...(take==='equipment'?{item:'basic-054#01'}:{})});
   expect(s.choice?.kind).toBe('easy');
   const ownerHand=structuredClone(s.players[0].hand);
   const random=structuredClone(s.random);s.p4!.d!.washThroughSerial[1]=1;
   s=choose(reload(s),{accept:false});
   expect(s.players[1].hand).toEqual([food]);expect(s.stage3!.equipment[1]).toEqual(['basic-054#01']);
   expect(s.players[0].hand).toEqual(ownerHand);expect(s.stage3!.equipment[0]).toEqual([]);
   expect(s.random).toEqual(random);expect(s.choice).toBeNull();
  }
 });
 it('detachment is final: a late watermark does not strand an already stolen item',()=>{
  let s=game();give(s,0,'basic-024#01');equip(s,1,'basic-054#01');
  s=go(s,{type:'play',card:'basic-024#01',targets:[1],take:'equipment',item:'basic-054#01'});
  expect(s.choice?.kind).toBe('gear-loss');s.p4!.d!.washThroughSerial[1]=1;
  s=choose(reload(s),{accept:false});expect(s.stage3!.equipment[0]).toEqual(['basic-054#01']);expect(s.resolving).toEqual([]);
 });
});

function pair(){
 let s=game('character-021');give(s,0,'basic-054#01');
 s=go(s,{type:'play',card:'basic-054#01',targets:[]});
 expect(s.stage3!.equipment[0]).toHaveLength(2);
 return s;
}
describe('D2 synthetic settlement boundaries',()=>{
 it('checks the original equipment owner after a replacement choice; no replacement refund',()=>{
  let s=pair();const item=s.stage3!.equipment[0][0];
  equip(s,1,'basic-052#01');equip(s,1,'basic-053#01');give(s,1,'basic-024#01');
  s.active=s.cursor=1;
  s=go(s,{type:'play',card:'basic-024#01',targets:[0],take:'equipment',item,replacement:'basic-052#01'});
  expect(s.choice).toMatchObject({kind:'gear-loss',actor:1});
  const task=s.queue.find(t=>t.action==='g-paired-transfer')!;
  expect(task.data).toMatchObject({source:0,replaced:true,cardSerial:3});
  expect(p4DLegacyLossRoot(s,'basic-024',1,0,item)).toBe(3);
  expect(p4DLegacyLossRoot(s,'basic-024',1,0,s.stage3!.equipment[0][1])).toBeUndefined();
  for(const legacy of [false,true]){
   const copy=reload(s);
   if(legacy)delete (copy.queue.find(t=>t.action==='g-paired-transfer')!.data as {cardSerial?:number}).cardSerial;
   copy.p4!.d!.washThroughSerial[0]=3;
   const result=choose(copy,{accept:false});
   expect(result.stage3!.equipment[0]).toContain(item);expect(result.stage3!.equipment[1]).toEqual(['basic-053#01']);
   expect(result.discard).toContain('basic-052#01');expect(result.resolving).toEqual([]);
  }
  s.p4!.d!.washThroughSerial[1]=3;
  s=choose(s,{accept:false});expect(s.stage3!.equipment[1]).toContain(item);
 });
 it('does not cancel a skill transfer of the same kind of paired item',()=>{
  const s=pair(),item=s.stage3!.equipment[0][0];
  s.p4!.d!.washThroughSerial[0]=2;
  const [t]=transferEquipmentTasks(s,1,0,item);
  expect(t.data).not.toHaveProperty('cardSerial');
  expect(stage4EquipmentTask(s,t,s.time,{emit:()=>{}} as unknown as Stage3Ports)).toBe(true);
  expect(s.stage3!.equipment[1]).toContain(item);validateState(s);
 });
 it('propagates the card root to fallback HP, but not a new desert event',()=>{
  const s=game(),hits:DamageHit[]=[];
  const ports={emit:()=>{},damage:(_:GameState,h:DamageHit[])=>{hits.push(...h);return [];}} as unknown as Stage3Ports;
  s.p4!.d!.washThroughSerial[1]=1;
  for(const cardSerial of [1,2])stage4MapTask(s,{kind:'stage3',action:'board-pay',source:0,actor:1,data:{mode:'lmm',cardSerial}},s.time,ports);
  expect(hits).toEqual([{target:1,amount:1,source:0,category:'attack',directHp:true,cardSerial:2}]);
  s.stage4!.deserts['教学楼']={owner:0,effect:{origin:'card',actor:0,faction:s.players[0].faction,roleModifiers:[]}};
  s.players[1].ap=0;stage4MapTask(s,{kind:'stage3',action:'board-desert',actor:1},s.time,ports);
  expect(hits).toHaveLength(2);expect(hits[1]).not.toHaveProperty('cardSerial');
 });
});
