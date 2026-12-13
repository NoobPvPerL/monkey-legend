import {expect,it} from 'vitest';
import {fixture as base,give,equip} from '../p2/p3-fixture';
import {p4Initialize} from '../../packages/game-core/src/p4-policy';
import {dispatch,validateState,publicView} from '../../packages/game-core/src/index';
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
