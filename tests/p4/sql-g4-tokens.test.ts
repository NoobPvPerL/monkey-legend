import {afterAll,expect,it} from 'vitest';
import {createGame,dispatch,validateState} from '../../packages/game-core/src/index';
import type {Command,GameState,Setup} from '../../packages/game-core/src/types';
import {database} from '../p2/database';
import {give,equip} from '../p2/p3-fixture';

const db=await database(undefined,40);
afterAll(()=>db.close());
const q=async(exp:string,s:unknown,...args:unknown[])=>(await db.query<{v:any}>('select ml_p4g4.'+exp+' v',[JSON.stringify(s),...args])).rows[0].v;
let seq=0;
const cast=['god-016','character-013','character-025','character-048'];
const places=['r2c3','r1c3','r2c4','r3c4'];
function ready(characters=cast,cells=places,extra:Partial<Setup>={}){
 let s=createGame({mode:'ffa',seed:42,first:0,seats:[0,1,2,3],ruleVersion:'web-v0.1.29',characters:characters as Setup['characters'],...extra},1000);
 for(let n=0;s.choice&&n<10;n++){
  const c=s.choice;
  const r=dispatch(s,{type:'choose',actor:c.actor,choice:c.id,id:'tok-init-'+ ++seq,revision:s.revision,
   ...(['god-birth','h-birth'].includes(c.kind)?{cell:c.cells![0]}:{})} as Command,s.time+1);
  expect(r.ok,r.error).toBe(true);s=r.state;
 }
 expect(s.choice).toBeNull();
 for(const p of s.players){s.deck.push(...p.hand);p.hand=[];p.hp=p.maxHp=4;p.ap=20;p.cell=cells[p.seat];}
 s.random.dice=[6,6,6,6,6,6];validateState(s);return s;
}
function ledger(s:GameState){
 const cards=[...s.deck,...s.discard,...s.resolving,...s.players.flatMap(x=>x.hand),...s.stage3!.equipment.flat()];
 expect(cards).toHaveLength(191);expect(new Set(cards).size).toBe(191);
 const tokens=s.p4!.g4!.board.tokens;
 expect(tokens.map(v=>[v.actor,v.id])).toEqual(s.players.flatMap(p=>p.character==='god-011'?[1,2,3].map(n=>[p.seat,n]):[]));
}
async function step(s:GameState,body:object,ok=true,at=s.time+1){
 const cmd={id:'tok-action-'+ ++seq,revision:s.revision,actor:s.choice?.actor??s.active,...body} as Command;
 const ts=dispatch(s,cmd,at);
 const sql=(await db.query<{v:ReturnType<typeof dispatch>}>('select ml_private.dispatch($1::jsonb,$2::jsonb,$3) v',[JSON.stringify(s),JSON.stringify(cmd),at])).rows[0].v;
 expect(ts.ok,ts.error).toBe(ok);expect(sql.ok,sql.error).toBe(ok);expect(sql.state).toEqual(JSON.parse(JSON.stringify(ts.state)));
 validateState(ts.state);ledger(ts.state);return ts.state;
}
const pick=(s:GameState,body:object={},ok=true)=>step(s,{type:'choose',choice:s.choice!.id,...body},ok);
const action={type:'skill',kind:'g4-man',target:1};
const boardCast=['character-013','god-011','character-025','character-048'];
const boardCells=['r1c4','r2c3','r1c6','r2c6'];

it('040 independent ledger: ordered unique generations, stale actions ignored, no resurrection of a consumed piece',async()=>{
 const s=ready(boardCast,boardCells),g=s.p4!.g4!.board;
 expect(await q('g4_board_initial($1::jsonb)',s)).toEqual({...g,turned:-1});
 expect(await q('g4_board_valid($1::jsonb)',s)).toBe(true);ledger(s);
 g.tokens[1].id=1;expect(await q('g4_board_valid($1::jsonb)',s)).toBe(false);g.tokens[1].id=2;
 Object.assign(g.tokens[0],{stage:'board',generation:2,cell:'r2c4'});
 Object.assign(g.tokens[1],{stage:'board',generation:4,cell:'r2c4'});
 expect(await q('g4_board_valid($1::jsonb)',s)).toBe(false);
 g.tokens[1].cell='r2c5';expect(await q('g4_board_valid($1::jsonb)',s)).toBe(true);
 expect(await q('g4_board_projection($1::jsonb)',s)).toEqual({tokens:[{actor:1,id:1,generation:2,cell:'r2c4'},{actor:1,id:2,generation:4,cell:'r2c5'}]});
 const old={kind:'stage3',action:'g4-token-reward',actor:1,data:{id:1,generation:1,cell:'r2c4',mode:'contact',turn:s.stage3!.turn,root:'old'}};
 expect(await q('g4_board_task($1::jsonb,$2::jsonb,1100)',s,JSON.stringify(old))).toEqual(JSON.parse(JSON.stringify(s)));
 g.tokens[0].generation=Number.MAX_SAFE_INTEGER+1;expect(await q('g4_board_valid($1::jsonb)',s)).toBe(false);
});
it('040 separate board claims: idempotent arrival, independent per-cell water relation, owner-only death receipts',async()=>{
 const s=ready(boardCast,['r3c4','r3c3','r2c4','r4c6']);
 expect(await q('g4_board_cells($1::jsonb,1)',s)).toEqual(['r3c3']);
 const water=await q("g4_board_hits($1::jsonb,1,'{\"mode\":\"water\",\"id\":1,\"generation\":1}',ml_p4g4.g2_skill_source($1::jsonb,1,'g4-token',false)->'_g2Source')",s);
 expect(water.map((h:{target:number})=>h.target)).toEqual([0,3]);
 expect(Number(await q("g4_board_vulnerability($1::jsonb,'{\"target\":1,\"amount\":0}')",s))).toBe(0);
 expect(Number(await q("g4_board_vulnerability($1::jsonb,'{\"target\":1,\"amount\":1}')",s))).toBe(2);
 const g=s.p4!.g4!.board;
 for(const [i,cell]of ['r3c4','r1c3','r1c2'].entries())Object.assign(g.tokens[i],{stage:'board',generation:2,cell});
 const once=await q("g4_board_arrival($1::jsonb,0,'walk')",s);
 expect(once._g4BoardTasks).toHaveLength(1);
 expect((await q("g4_board_arrival($1::jsonb,0,'walk')",once))._g4BoardTasks).toEqual([]);
 once.players[1].hp=0;once.players[1].godState.snapshots.push({id:1});
 const dead=await q('g4_board_death($1::jsonb,1,1)',once);
 expect(dead._g4BoardTasks.map((t:any)=>[t.data.id,t.data.generation,t.data.mode])).toEqual([[2,2,'death'],[3,2,'death']]);
 expect((await q('g4_board_death($1::jsonb,1,1)',dead))._g4BoardTasks).toEqual([]);
});
it('040 chain guard: real AP + hand only, exact hit and relocation receipts, once-per-action-turn and zero-stage scope',async()=>{
 const s=ready();
 expect(await q('g4_man_actions($1::jsonb,0)',s)).toEqual({available:false,targets:[]});
 give(s,0,'basic-045#01');equip(s,0,'basic-052#01');
 s.players[0].ap=0;expect((await q('g4_man_actions($1::jsonb,0)',s)).available).toBe(false);
 s.players[0].ap=20;
 const paid=await q('g4_man_skill($1::jsonb,$2::jsonb,1001)',s,JSON.stringify({...action,actor:0}));
 expect(paid.players[0]).toMatchObject({ap:0,hand:[]});expect(paid.stage3.equipment[0]).toEqual(['basic-052#01']);ledger(paid);
 expect(await q('g4_man_valid($1::jsonb)',paid)).toBe(true);
 const c=paid.p4.g4.man.chains[0];
 const hit={target:1,source:0,g4Man:c.id,g2Source:c.src};
 expect(await q('g4_man_loss($1::jsonb,$2::jsonb,1)',paid,JSON.stringify({...hit,target:2}))).toEqual(paid);
 const zeroLoss=await q('g4_man_loss($1::jsonb,$2::jsonb,0)',paid,JSON.stringify(hit));
 expect(zeroLoss.p4.g4.man.chains[0].loss).toBe(0);
 expect(await q('g4_man_loss($1::jsonb,$2::jsonb,1)',zeroLoss,JSON.stringify(hit))).toEqual(zeroLoss);
 const root='g4-man:'+c.id+':1';
 expect(await q("g4_man_allows_move($1::jsonb,1,'r1c4',$2,0,'r1c4')",paid,root)).toBe(false);
 c.stage='pushing';
 expect(await q("g4_man_allows_move($1::jsonb,1,'r1c4',$2,0,'r1c4')",paid,root)).toBe(true);
 expect(await q("g4_man_allows_move($1::jsonb,1,'r1c4',$2,0,'r1c5')",paid,root)).toBe(false);
 expect(await q("g4_man_allows_move($1::jsonb,1,'r1c5',$2,0,'r1c5')",paid,root)).toBe(false);
 expect(await q("g4_man_allows_move($1::jsonb,1,'r1c4',$2,0,'r1c4')",paid,root+'x')).toBe(false);
 expect(await q("g4_man_moved($1::jsonb,1,'r1c3','r1c4',$2,2)",paid,root)).toEqual(paid);
 expect(await q("g4_man_moved($1::jsonb,1,'r1c3','r1c4','irrelevant',0)",paid)).toEqual(paid);
 expect((await q("g4_man_moved($1::jsonb,1,'r1c3','r1c4',$2,0)",paid,'g4-man:'+c.id+':1')).p4.g4.man.chains[0].moved).toBe(true);
 c.visited=[1,2,1];expect(await q('g4_man_valid($1::jsonb)',paid)).toBe(false);
 const z={id:1,actor:0,frame:1,hit:0,source:1,first:true,recovered:false,stage:'medicine' as const};
 s.players[0].hp=0;s.p4!.g4!.zeros=[z];s.p4!.g4!.serial=1;
 expect((await q('g4_man_zero($1::jsonb,$2::jsonb,1100)',s,JSON.stringify(z))).choice).toBeNull();
 const responding={...z,stage:'response' as const};s.p4!.g4!.zeros=[responding];
 expect((await q('g4_man_zero($1::jsonb,$2::jsonb,1100)',s,JSON.stringify(responding))).choice?.kind).toBe('g4-elbow-first');
 s.stage3!.deathTurns[0]=-1;
 expect((await q('g4_man_zero($1::jsonb,$2::jsonb,1100)',s,JSON.stringify(responding))).choice).toBeNull();
});

it('040 dispatch: real board opportunities, collision, replacement, stale/replayed commands and privacy',async()=>{
 let s=ready(boardCast,boardCells);s.players[1].hp=1;
 s=await step(s,{type:'end'});expect(s.choice?.kind).toBe('g4-token-place');
 const old=s.choice!.id;
 await pick(s,{actor:0,cell:'r2c4'},false);await pick(s,{cell:'r4c4'},false);
 expect((await q('public_view($1::jsonb,0)',s)).choice.cells).toBeUndefined();
 s=await pick(s,{cell:'r2c4'});s=await step(s,{type:'end'});
 expect(s.choice?.kind).toBe('g4-token-move');await pick(s,{choice:old,cell:'r2c5'},false);
 s=await pick(s,{cell:'r2c5'});s=await step(s,{type:'end'});s=await pick(s,{cell:'r2c6'});
 expect(s.choice?.kind).toBe('g4-token-replace');expect(s.players.map(p=>p.hp)).toEqual([3,2,4,3]);
 s=await pick(s,{cell:'r2c4'});expect(s.p4!.g4!.board.tokens[0]).toMatchObject({generation:2,cell:'r2c4',stage:'board'});
},60000);
it('040 dispatch: one root crosses two tokens and offers at most one replacement',async()=>{
 let s=ready(['god-011','character-013','character-025','character-048'],['r1c4','r2c2','r1c6','r2c6']);
 for(const [i,cell]of ['r1c3','r1c2'].entries())Object.assign(s.p4!.g4!.board.tokens[i],{cell,generation:1,stage:'board',turn:-1});
 s.players[0].hp=1;s.random.dice=[4];s=await step(s,{type:'move'});s=await step(s,{type:'step',path:['r1c3','r1c2']});
 expect(s.choice?.kind).toBe('g4-token-replace');s=await pick(s,{accept:false});
 expect(s.choice).toBeNull();expect(s.players[0]).toMatchObject({hp:3,cell:'r1c2'});expect(s.players[1].hp).toBe(2);
 expect(s.p4!.g4!.board.replacements).toHaveLength(1);
},60000);
it('040 dispatch: literal paid chain through three unique real relocations, half-point overflow and no repeated target',async()=>{
 let s=ready();s.players[0].hp=.5;s.players[0].maxHp=2;give(s,0,'basic-040#01');give(s,0,'basic-045#01');equip(s,0,'basic-052#01');
 s=await step(s,action);expect(s.players[0]).toMatchObject({ap:0,hand:[],hp:1.5,shield:0});expect(s.choice?.kind).toBe('g4-elbow-push');
 s=await pick(s,{cell:'r1c4'});await pick(s,{target:1},false);s=await pick(s,{target:2});s=await pick(s,{cell:'r2c5'});
 s=await pick(s,{target:3});s=await pick(s,{cell:'r4c4'});expect(s.choice).toBeNull();
 expect(s.players[0]).toMatchObject({hp:2,shield:1.5});expect(s.players.slice(1).map(p=>p.hp)).toEqual([3,3,3]);
 expect(s.p4!.g4!.man.chains).toEqual([]);expect(s.stage3!.equipment[0]).toEqual(['basic-052#01']);
},60000);
it('040 dispatch: shield covers loss; academy refusal blocks actual relocation and subsequent chain',async()=>{
 let s=ready();s.players[0].hp=2;s.players[1].shield=1;give(s,0,'basic-045#01');
 s=await step(s,action);s=await pick(s,{cell:'r1c4'});expect(s.players[1]).toMatchObject({hp:4,cell:'r1c4',shield:0});
 expect(s.players[0]).toMatchObject({hp:2,shield:0});expect(s.choice).toBeNull();
 s=ready(cast,['r4c6','r4c8','r3c6','r2c6'],{courses:[null,'course-007',null,null]});give(s,0,'basic-045#01');
 s=await step(s,action);s=await pick(s,{cell:'r3c8'});expect(s.choice?.kind).toBe('course-leave');s=await pick(s,{accept:false});
 expect(s.players[1]).toMatchObject({hp:3,cell:'r4c8'});expect(s.choice).toBeNull();expect(s.p4!.g4!.man.chains).toEqual([]);
},60000);
it('040 dispatch: a nested zero does not prematurely dispose its waiting parent, blocked child cannot rescue',async()=>{
 for(const shielded of [false,true]){
  let s=ready(['character-013','god-016','character-025','character-048'],['r1c3','r2c3','r2c4','r3c4']);
  s.players[1].hp=1;s.players[2].hp=1;s.players[2].shield=shielded?2:0;give(s,1,'basic-045#01');give(s,0,'basic-006#01');
  s=await step(s,{type:'play',card:'basic-006#01',targets:[1]});expect(s.choice?.kind).toBe('g4-elbow-first');
  expect(s.players[1].eliminated).toBeNull();s=await pick(s,{target:2});
  expect(s.players[1]).toMatchObject({hp:shielded?0:1,ap:0,hand:[]});expect(s.players[2].hp).toBe(shielded?1:0);
  expect(s.players[0].kills).toBe(shielded?1:0);expect(s.players[1].kills).toBe(shielded?0:1);
  expect(s.p4!.g4!.zeros).toEqual([]);expect(s.p4!.g4!.man.chains).toEqual([]);expect(s.choice).toBeNull();
 }
},60000);
it('040 dispatch: previously learned G2 identity still excludes a distinct token root; water event stays one-use',async()=>{
 let s=ready(['god-011','god-005','character-025','character-048'],['r1c4','r2c2','r1c6','r2c6']);
 for(const [i,cell]of ['r1c3','r1c2'].entries())Object.assign(s.p4!.g4!.board.tokens[i],{cell,generation:1,stage:'board',turn:-1});
 const before=s.p4!.g2!.serial;s.random.dice=[4,6];
 s=await step(s,{type:'move'});s=await step(s,{type:'step',path:['r1c3','r1c2']});s=await pick(s,{accept:false});
 expect(s.players[1].hp).toBe(3);expect(s.p4!.g2!.memory[1]).toEqual([{identity:'skill:g4-token',root:before+1}]);
 expect(s.p4!.g2!.serial).toBe(before+2);
 s=ready(boardCast,['r3c4','r3c3','r2c4','r4c6']);s.players[1].hp=1;
 s=await step(s,{type:'end'});expect(s.choice?.cells).toEqual(['r3c3']);s=await pick(s,{cell:'r3c3'});
 expect(s.players.map(q=>q.hp)).toEqual([3,1,4,3]);expect(s.choice).toBeNull();
 expect(s.p4!.g4!.board.tokens[0]).toMatchObject({stage:'ready',generation:1});
},60000);
it('040 dispatch: confirmed death consumes each held piece exactly once and never offers replacement',async()=>{
 let s=ready(boardCast,['r2c2','r2c3','r1c5','r2c6']);
 for(const [i,cell]of ['r1c2','r1c3'].entries())Object.assign(s.p4!.g4!.board.tokens[i],{cell,generation:1,stage:'board',turn:-1});
 s.players[1].hp=1;give(s,0,'basic-006#01');
 s=await step(s,{type:'play',card:'basic-006#01',targets:[1]});
 expect(s.players[1]).toMatchObject({hp:0,ap:0,hand:[]});expect(s.p4!.g4!.board.tokens.every(x=>x.stage==='ready'&&x.cell===null)).toBe(true);
 expect(s.events.filter(e=>e.text.includes('生活委员棋子：陨落'))).toHaveLength(2);expect(s.choice).toBeNull();
},60000);
it('040 dispatch: an actual nested Q rescue choice holds the parent and its source until resumed',async()=>{
 let s=ready(['character-013','god-016','god-004','character-048'],['r1c3','r2c3','r2c4','r3c4']);
 s.players[1].hp=1;s.players[2].hp=1;give(s,1,'basic-045#01');give(s,0,'basic-006#01');
 s=await step(s,{type:'play',card:'basic-006#01',targets:[1]});s=await pick(s,{target:2});
 expect(s.choice?.kind).toBe('g4-awaken');expect(s.p4!.g4!.zeros.map(z=>z.actor)).toEqual([1,2]);
 expect(s.players[1]).toMatchObject({hp:0,eliminated:null});s=await pick(s,{accept:true});
 expect(s.choice?.kind).toBe('g4-reload');s=await pick(s,{accept:false});
 if(s.choice?.kind==='g4-elbow-push')s=await pick(s,{accept:false});
 expect(s.players[1].hp).toBe(1);expect(s.players[2].hp).toBe(1);expect(s.p4!.g4!.zeros).toEqual([]);
},60000);
