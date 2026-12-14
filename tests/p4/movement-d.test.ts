import {expect,it} from 'vitest';
import {fixture as base,give,equip} from '../p2/p3-fixture';
import {p4Initialize} from '../../packages/game-core/src/p4-policy';
import {dispatch,validateState,publicView} from '../../packages/game-core/src/index';
import {stage4Actions} from '../../packages/game-core/src/stage4-view';
import {mapForVersion} from '../../packages/game-data/src/index';
import type {GameState,Command} from '../../packages/game-core/src/types';
let serial=0;
function fixture(target='character-048'){const s=base('web-v0.1.24',['character-022',target,'character-025','character-031']);p4Initialize(s,[null,'course-007',null,null]);s.players.forEach((p,a)=>p.cell=['r4c6','r4c8','r1c2','r3c5'][a]);validateState(s);return s;}
function go(s:GameState,body:any,ok=true,at=s.time+1){const cmd={id:'d-move'+(++serial),revision:s.revision,actor:s.choice?.actor??s.active,...body} as Command,r=dispatch(s,cmd,at);expect(r.ok,r.error).toBe(ok);if(ok)validateState(r.state);else expect(r.state).toEqual(s);return r.state;}
for(const action of ['accept','reject','timeout'])it(`D actual dog push ${action} saves private frame, pays once and resumes without clock refresh`,()=>{let s=fixture(),ap=s.players[0].ap;s=go(s,{type:'skill',kind:'dog',target:1,direction:'left'});expect(s.choice).toMatchObject({kind:'course-leave',actor:1});expect(s.choice!.deadline-s.time).toBe(30000);expect(s.players[1].cell).toBe('r4c8');expect(s.players[0].ap).toBe(ap-1);expect(s.p4!.d!.pendingConsent?.resume.length).toBeGreaterThan(0);for(const a of [0,1,2,3]){const v=publicView(s,a);expect(v.p4).not.toHaveProperty('d');expect(v.choice?.data??{}).not.toHaveProperty('resume');}go(s,{type:'choose',choice:s.choice!.id,accept:true,cell:'r4c7'},false);go(s,{type:'choose',choice:s.choice!.id,accept:true,actor:0},false);const budget=s.clock.remaining;s=JSON.parse(JSON.stringify(s));s=action==='timeout'?go(s,{type:'tick'},true,s.choice!.deadline):go(s,{type:'choose',choice:s.choice!.id,accept:action==='accept'});expect(s.players[1].cell).toBe(action==='accept'?'r4c7':'r4c8');expect(s.players[0].ap).toBe(ap-1);expect(s.choice).toBeNull();expect(s.p4!.d!.pendingConsent).toBeNull();expect(s.clock.remaining).toBe(budget);expect(s.phase).toBe('action');});
it('D monkey18 and commute share one private consent and do not reopen the old window',()=>{let s=fixture('character-016');s=go(s,{type:'skill',kind:'dog',target:1,direction:'left'});expect(s.choice?.kind).toBe('course-leave');s=go(s,{type:'choose',choice:s.choice!.id,accept:true});expect(s.choice).toBeNull();expect(s.players[1].cell).toBe('r4c7');expect(Object.values(s.stage3!.e!.permissions)).toContain(true);expect(s.events.filter(e=>e.type==='choice'&&/course-leave|move-consent/.test(e.text))).toHaveLength(1);});
it('D self-declared off-map remains voluntary and does not ask the other holder for consent',()=>{let s=fixture();give(s,0,'basic-034#01');s.random.dice=[1];s=go(s,{type:'skill',kind:'quote-cost',card:'basic-034#01'});s=go(s,{type:'play',card:'basic-034#01',targets:[]});expect(s.choice).toBeNull();expect(s.stage4!.offMap[0]).toBe(true);expect(s.stage4!.offMap[1]).toBe(false);expect(s.players[1].cell).toBe('r4c8');expect(s.discard).toContain('basic-034#01');});

for(const [kind,hasCourse] of [['teleport',false],['teleport',true],['move',false]] as const){
 it(`D west carry ${kind} with passenger commute=${hasCourse} survives reload`,()=>{
  const s=base('web-v0.1.24',['character-040','character-048','character-025','character-031']);
  p4Initialize(s,[null,hasCourse?'course-007':null,null,null]);
  s.players[0].cell='r3c7';
  s.players[1].cell='r2c7';
  const flight=kind==='teleport',allowed=!flight||hasCourse;
  if(flight)equip(s,0,'basic-074#01');
  else s.random.dice=[2,2];
  validateState(s);
  const open=flight?go(s,{type:'skill',kind:'flight',cell:'r3c8'})
   :go(go(s,{type:'move',direction:'right'}),{type:'step',path:['r3c8']});
  expect(open.players[0].cell).toBe('r3c8');
  expect(open.players[1].cell).toBe('r2c7');
  expect(open.choice).toMatchObject({kind:'west-carry',actor:0,targets:[1],data:{kind,snapshots:[{actor:1,origin:'r2c7'}]}});
  const saved:GameState=JSON.parse(JSON.stringify(open));
  validateState(saved);
  expect(saved.choice).toEqual(open.choice);
  const options=publicView(saved,0).choice!.options!['1'];
  expect(options).toContain('r3c7');
  expect(options.includes('r4c8')).toBe(allowed);
  for(const seat of [1,2,3]){
   const view=publicView(saved,seat);
   expect(view.choice?.kind).toBe('west-carry');
   for(const key of ['data','options','targets'])expect(view.choice).not.toHaveProperty(key);
   expect(view.p4).not.toHaveProperty('d');
  }
  const choose={type:'choose',choice:saved.choice!.id,target:1,cell:'r4c8'};
  if(!allowed){
   go(saved,choose,false);
   expect(saved).toEqual(open);
  }
  const cell=allowed?'r4c8':'r3c7';
  const end=go(saved,{...choose,cell});
  expect(end.players[0].cell).toBe('r3c8');
  expect(end.players[1].cell).toBe(cell);
  expect(end.players[0].ap).toBe(s.players[0].ap-(flight?2:1));
  expect(end.players[1].ap).toBe(s.players[1].ap);
  expect(end.stage3!.basicUsed[0]).toBe(1);
  expect(end.stage3!.equipment).toEqual(s.stage3!.equipment);
  expect(end.choice).toBeNull();
  expect(end.phase).toBe('action');
 });
}

const plant='basic-061#01',hit='basic-007#01',swap='basic-016#01',farm='r1c1',academy='r4c8';
function plantHit(commute:boolean,cell='r4c7',target='character-048',closed=false,version:GameState['version']='web-v0.1.24'){
 const s=base(version,['character-022',target,'character-025','character-031']);
 p4Initialize(s,[null,commute?'course-007':null,null,null]);
 s.players.forEach((p,i)=>{p.cell=['r4c6',cell,'r1c2','r3c5'][i];p.maxHp=p.hp=10;});
 s.classic!.farmClosed=closed;
 equip(s,0,plant);give(s,0,hit);
 const open=go(s,{type:'play',card:hit,targets:[1]});
 expect(open.players[1].hp).toBe(8);
 return open;
}
function reload(s:GameState):GameState{
 const copy=JSON.parse(JSON.stringify(s));validateState(copy);return copy;
}
for(const commute of [false,true])it(`D plant checks the victim's commute=${commute} on offer and landing, with no extra payment`,()=>{
 const open=plantHit(commute);
 expect(open.choice).toMatchObject({kind:'gear-plant',actor:0,source:1,cells:commute?[farm,academy]:[farm]});
 const s=reload(open),choose={type:'choose',choice:s.choice!.id,cell:academy};
 if(!commute){
  go(s,choose,false);
  // A saved pre-fix D window can still advertise the academy. Recheck on submission.
  const old=reload(open);old.choice!.cells=[farm,academy];go(reload(old),choose,false);
 }
 const cell=commute?academy:farm,end=go(s,{...choose,cell});
 expect(end.players[1].cell).toBe(cell);
 expect(end.players.map(p=>[p.ap,p.hp,p.hand])).toEqual(open.players.map(p=>[p.ap,p.hp,p.hand]));
 expect(end.stage3!.equipment).toEqual(open.stage3!.equipment);
 expect(end.stage3!.basicUsed).toEqual(open.stage3!.basicUsed);
 expect(end.discard.filter(card=>card===hit)).toHaveLength(1);
 expect(end.choice).toBeNull();expect(end.phase).toBe('action');
});
it('D plant with a closed farm and no eligible academy skips the window; C keeps its old academy entry',()=>{
 const d=plantHit(false,'r4c7','character-048',true);
 expect(d.choice).toBeNull();expect(d.phase).toBe('action');expect(d.players[1].cell).toBe('r4c7');
 const c=plantHit(false,'r4c7','character-048',true,'web-v0.1.23');
 expect(c.choice).toMatchObject({kind:'gear-plant',cells:[academy]});
 expect(go(c,{type:'choose',choice:c.choice!.id,cell:academy}).players[1].cell).toBe(academy);
});
it('D plant is a teleport for a forcibly moved west leader and the optional passenger',()=>{
 const open=plantHit(false,'r4c7','character-040');
 const carry=go(open,{type:'choose',choice:open.choice!.id,cell:farm});
 expect(carry.players[1].cell).toBe(farm);
 expect(carry.choice).toMatchObject({kind:'west-carry',actor:1,targets:[0],data:{kind:'teleport'}});
 const end=go(reload(carry),{type:'choose',choice:carry.choice!.id});
 expect(end.choice).toBeNull();expect(end.phase).toBe('action');
});
it('C plant keeps the original west carry snapshot format without a movement kind',()=>{
 const open=plantHit(false,'r4c7','character-040',false,'web-v0.1.23');
 expect(open.choice?.cells).toEqual([farm,academy]);
 const carry=go(reload(open),{type:'choose',choice:open.choice!.id,cell:farm});
 expect(carry.choice).toMatchObject({kind:'west-carry',actor:1,targets:[0],data:[{actor:0,origin:'r4c6'}]});
});
for(const accept of [true,false])it(`D plant leaving the academy resumes the forced teleport after consent=${accept}`,()=>{
 const open=plantHit(true,academy);
 const pending=go(open,{type:'choose',choice:open.choice!.id,cell:farm});
 expect(pending.choice).toMatchObject({kind:'course-leave',actor:1});
 expect(pending.p4!.d!.pendingConsent?.resume[0]).toMatchObject({action:'e-relocate',actor:1,data:{cell:farm,source:0,voluntary:false,kind:'teleport'}});
 const end=go(reload(pending),{type:'choose',choice:pending.choice!.id,accept});
 expect(end.players[1].cell).toBe(accept?farm:academy);
 expect(end.players[1].hp).toBe(8);
 expect(end.p4!.d!.pendingConsent).toBeNull();
 expect(end.choice).toBeNull();expect(end.phase).toBe('action');
});
for(const entrant of [0,1])for(const allowed of [false,true])it(`D exchange checks entrant ${entrant} commute=${allowed} before spending, then swaps both or neither`,()=>{
 const s=fixture();
 p4Initialize(s,[0,1,2,3].map(a=>allowed&&a===entrant?'course-007':null));
 s.players[entrant].cell='r4c6';s.players[1-entrant].cell=academy;
 give(s,0,swap);
 expect(stage4Actions(s,0).cards[swap].targets.includes(1)).toBe(allowed);
 const before=reload(s),end=go(s,{type:'play',card:swap,targets:[1]},allowed);
 if(!allowed){expect(end).toEqual(before);return;}
 expect(end.players.slice(0,2).map(p=>p.cell)).toEqual([before.players[1].cell,before.players[0].cell]);
 expect(end.players[0].ap).toBe(before.players[0].ap-1);
 expect(end.players[1].ap).toBe(before.players[1].ap);
 expect(end.discard.filter(c=>c===swap)).toHaveLength(1);
 expect(end.choice).toBeNull();expect(end.phase).toBe('action');
});
for(const accept of [true,false])it(`D exchange with two commuters after reload, consent=${accept}: no partial swap or double charge`,()=>{
 const s=fixture();
 p4Initialize(s,['course-007','course-007',null,null]);give(s,0,swap);
 const pending=go(s,{type:'play',card:swap,targets:[1]});
 expect(pending.choice).toMatchObject({kind:'course-leave',actor:1});
 expect(pending.players.slice(0,2).map(p=>p.cell)).toEqual(['r4c6',academy]);
 expect(pending.players[0].ap).toBe(s.players[0].ap-1);
 const end=go(reload(pending),{type:'choose',choice:pending.choice!.id,accept});
 expect(end.players.slice(0,2).map(p=>p.cell)).toEqual(accept?[academy,'r4c6']:['r4c6',academy]);
 expect(end.players.map(p=>p.ap)).toEqual(pending.players.map(p=>p.ap));
 expect(end.discard.filter(c=>c===swap)).toHaveLength(1);
 expect(end.choice).toBeNull();expect(end.phase).toBe('action');
});
