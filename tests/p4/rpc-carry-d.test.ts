import {afterAll,expect,it} from 'vitest';
import {database} from '../p2/database';
import {fixture,equip,give} from '../p2/p3-fixture';
import {p4Initialize} from '../../packages/game-core/src/p4-policy';
import {createGame,dispatch,validateState,type Command} from '../../packages/game-core/src/index';
import {commandSchema} from '../../packages/online/src/protocol';

const db=await database(undefined,35);
afterAll(()=>db.close());
async function q(sql:string,...args:unknown[]){
 return (await db.query<{v:any}>(sql,args)).rows[0].v;
}
async function clock(at:number){
 await db.exec(`create or replace function ml_private.now_ms() returns bigint language sql as 'select ${at}::bigint'`);
}
async function rpc(name:'ml_room'|'ml_watch',packet:object){
 await db.exec('set role anon');
 try{return await q(`select public.${name}($1::jsonb) v`,JSON.stringify(packet));}
 finally{await db.exec('reset role');}
}
function snapshot(reply:any){
 expect(reply.ok,reply.error).toBe(true);
 return reply.snapshot;
}

async function start(index:number){
 const people=Array.from({length:5},(_,seat)=>({
  name:'Carry'+index+seat,token:(index*5+seat+1).toString(16).padStart(64,'0'),epoch:1
 }));
 const call=(seat:number,op:string,body={})=>rpc('ml_room',{...people[seat],op,...body});
 const {roomId,code}=snapshot(await call(0,'create',{requestId:'create'}));
 for(let seat=1;seat<4;seat++)snapshot(await call(seat,'join',{requestId:'join',code}));
 const view=async(seat:number)=>snapshot(await call(seat,'view',{roomId}));
 for(let seat=0;seat<4;seat++){
  const {roomRevision}=await view(seat);
  snapshot(await call(seat,'ready',{roomId,roomRevision,ready:true,requestId:'ready'}));
 }
 const {matchId}=snapshot(await call(0,'start',{roomId,roomRevision:(await view(0)).roomRevision,requestId:'start'}));
 for(let i=0;i<8;i++){
  const draft=await q('select draft v from ml_private.rooms where id=$1',roomId);
  expect(draft.catalogVersion).toBe('web-v0.1.24');
  const {offer,revision}=draft;
  snapshot(await call(offer.actor,'draft-pick',{roomId,matchId,revision,offer:offer.id,
   requestId:'pick-'+i,character:i<4?offer.candidates[0]:'none'}));
 }
 return {people,call,view,roomId,matchId,code};
}

const scenarios=[['flight',false],['flight',true],['walk',false]] as const;
async function openCarry(index:number,mode:'flight'|'walk',course:boolean){
  let now=1000;
  await clock(now);
  const {people,call,view,roomId,matchId,code}=await start(index);
  // Arrange only the starting position. All movement and choices go through public.ml_room.
  const state=fixture('web-v0.1.24',['character-040','character-048','character-025','character-031']);
  p4Initialize(state,[null,course?'course-007':null,null,null]);
  state.players[0].cell='r3c7';
  state.players[1].cell='r2c7';
  if(mode==='flight')equip(state,0,'basic-074#01');
  else state.random.dice=[2,2];
  for(let i=0;i<4;i++)give(state,i,state.deck[0]);
  validateState(state);
  await db.query('update ml_private.rooms set game=$2::jsonb where id=$1',[roomId,JSON.stringify(state)]);
  const stored=()=>q('select game v from ml_private.rooms where id=$1',roomId);
  async function play(intent:object,requestId:string){
   await clock(++now);
   const before=await stored();
   const body={roomId,matchId,revision:before.revision,requestId,intent};
   const packet=commandSchema.parse({op:'game',matchId,revision:before.revision,requestId,intent});
   if(packet.op!=='game')throw Error('expected game command');
   snapshot(await call(0,'game',body));
   const after=await stored();
   const ts=dispatch(before,{...packet.intent,id:after.seen.at(-1),actor:0,revision:before.revision} as Command,now);
   expect(ts.ok,ts.error).toBe(true);
   validateState(ts.state);
   expect(after).toEqual(JSON.parse(JSON.stringify(ts.state)));
   return {after,body};
  }
  if(mode==='flight')await play({type:'skill',kind:'flight',cell:'r3c8'},'flight');
  else{
   await play({type:'move',direction:'right'},'move');
   await play({type:'step',path:['r3c8']},'step');
  }
  const open=await stored();
  expect(open.choice).toMatchObject({kind:'west-carry',actor:0});
  return {people,call,view,roomId,matchId,code,open,stored,play};
}

for(const [index,[mode,course]] of scenarios.entries()){
 it(`D public RPC west carry ${mode} commute=${course}: identity, views, resume and replay`,async()=>{
  const {people,call,view,roomId,matchId,open,stored,play}=await openCarry(index,mode,course);
  const allowed=mode==='walk'||course;
  const original=(await view(0)).game.choice;
  expect(original).toMatchObject({id:open.choice.id,deadline:open.choice.deadline,options:open.choice.options});
  expect(original.targets).toEqual([1]);
  for(const seat of [0,1,2,3]){
   const game=(await view(seat)).game;
   expect(game.choice.kind).toBe('west-carry');
   expect(game).not.toHaveProperty('random');
   expect(game).not.toHaveProperty('queue');
   expect(game.p4).not.toHaveProperty('d');
   if(seat===0)expect(game.choice.options['1'].includes('r4c8')).toBe(allowed);
   else for(const key of ['options','targets','data'])expect(game.choice).not.toHaveProperty(key);
   for(let i=0;i<4;i++){
    if(seat===i)expect(game.players[i].hand).toEqual(open.players[i].hand);
    else expect(game.players[i]).not.toHaveProperty('hand');
   }
  }
  const resumed=snapshot(await call(0,'resume',{roomId}));
  expect(resumed.game.choice).toEqual(original);
  const oldEpoch=people[0].epoch;
  people[0].epoch=resumed.epoch;
  expect(resumed.epoch).toBeGreaterThan(oldEpoch);
  const intent={type:'choose',choice:open.choice.id,target:1,cell:allowed?'r4c8':'r3c7'};
  const packet={roomId,matchId,revision:open.revision,intent};
  async function reject(seat:number,requestId:string,extra={}){
   expect((await call(seat,'game',{...packet,requestId,...extra})).ok).toBe(false);
   expect(await stored()).toEqual(open);
  }
  await reject(1,'other-seat');
  await reject(0,'old-session',{epoch:oldEpoch});
  await reject(0,'old-choice',{intent:{...intent,choice:intent.choice+1}});
  if(!allowed)await reject(0,'blocked',{intent:{...intent,cell:'r4c8'}});
  const {after,body}=await play(intent,'carry');
  expect(after.players[1].cell).toBe(intent.cell);
  expect(after).toMatchObject({phase:'action',choice:null,queue:[],clock:{since:open.time+1}});
  expect((await call(0,'game',body)).duplicate).toBe(true);
  expect((await call(0,'game',{...body,requestId:'stale'})).ok).toBe(false);
  expect(await stored()).toEqual(after);
 });

 it(`D public ml_watch west carry ${mode} commute=${course}: spectator privacy`,async()=>{
  const {people,code,open,roomId,stored,play,view}=await openCarry(index+3,mode,course);
  const watch=snapshot(await rpc('ml_watch',{...people[4],op:'join',requestId:'watch',code}));
  expect(watch.role).toBe('spectator');
  const {game}=watch;
  expect(game.choice.kind).toBe('west-carry');
  expect(game).not.toHaveProperty('random');
  expect(game).not.toHaveProperty('queue');
  expect(game.p4).not.toHaveProperty('d');
  for(let i=0;i<4;i++)expect(game.players[i].hand).toEqual(open.players[i].hand);
  for(const key of ['options','targets','data'])expect.soft(game.choice).not.toHaveProperty(key);
  const {id,kind,actor,deadline}=open.choice;
  const publicChoice={id,kind,actor,deadline};
  expect(game.choice).toEqual(publicChoice);
  for(const seat of [1,2,3])expect((await view(seat)).game.choice).toEqual(publicChoice);
  const watcher={...people[4],roomId,epoch:watch.epoch};
  const offline=snapshot(await rpc('ml_watch',{...watcher,op:'offline'}));
  expect(offline.game.choice).toEqual(publicChoice);
  const resumed=snapshot(await rpc('ml_watch',{...watcher,op:'resume'}));
  expect(resumed.memberId).toBe(watch.memberId);
  expect(resumed.epoch).toBeGreaterThan(watch.epoch);
  expect(resumed.game.choice).toEqual(publicChoice);
  const peer=snapshot(await rpc('ml_room',{...people[1],roomId,op:'resume'}));
  expect(peer.game.choice).toEqual(publicChoice);
  expect(await stored()).toEqual(open);

  const cell=mode==='walk'||course?'r4c8':'r3c7';
  const chooser=(await view(0)).game.choice;
  expect(chooser.targets).toContain(1);
  expect(chooser.options['1']).toContain(cell);
  const {after}=await play({type:'choose',choice:id,target:1,cell},'carry-after-watch');
  const normal=snapshot(await rpc('ml_watch',{...watcher,epoch:resumed.epoch,op:'view'}));
  expect(normal.role).toBe('spectator');
  expect(normal.game).toMatchObject({phase:'action',choice:null,actions:{targets:{},steps:[]}});
  expect(normal.game.players[1].cell).toBe(cell);
  for(let i=0;i<4;i++)expect(normal.game.players[i].hand).toEqual(after.players[i].hand);
  expect(normal.game).not.toHaveProperty('random');
  expect(normal.game).not.toHaveProperty('queue');
  expect(normal.game.p4).not.toHaveProperty('d');
 });
}

it('D public ml_watch does not inherit seat 0 private course-leave destination on join or reconnect',async()=>{
 await clock(1000);
 const {people,call,view,roomId,matchId,code}=await start(6);
 const state=createGame({mode:'ffa',ruleVersion:'web-v0.1.24',seed:42,seats:[0,1,2,3],first:1,
  characters:['character-048','character-022','character-025','character-031'],courses:['course-007',null,null,null]},1000);
 for(const player of state.players){
  player.cell=['r4c8','r4c6','r1c2','r3c5'][player.seat];
  player.ap=6;
  state.deck.push(...player.hand.splice(1));
 }
 state.choice=null;state.queue=[];state.phase='action';state.clock={remaining:60000,since:1000};
 validateState(state);
 await db.query('update ml_private.rooms set game=$2::jsonb where id=$1',[roomId,JSON.stringify(state)]);
 await clock(1001);
 snapshot(await call(1,'game',{roomId,matchId,requestId:'leave-push',revision:state.revision,
  intent:{type:'skill',kind:'dog',target:0,direction:'left'}}));
 const open=await q('select game v from ml_private.rooms where id=$1',roomId);
 const visible={id:open.choice.id,kind:'course-leave',actor:0,source:1,deadline:31001};
 expect((await view(0)).game.choice).toEqual({...visible,data:{cell:'r4c7'}});
 for(const seat of [1,2,3])expect((await view(seat)).game.choice).toEqual(visible);
 const joined=snapshot(await rpc('ml_watch',{...people[4],op:'join',requestId:'leave-watch',code}));
 const watcher={...people[4],roomId,epoch:joined.epoch};
 const offline=snapshot(await rpc('ml_watch',{...watcher,op:'offline'}));
 const resumed=snapshot(await rpc('ml_watch',{...watcher,op:'resume'}));
 expect(resumed.epoch).toBeGreaterThan(joined.epoch);
 for(const observation of [joined,offline,resumed]){
  expect(observation.game.choice).toEqual(visible);
  expect(observation.game.p4).not.toHaveProperty('d');
  for(let i=0;i<4;i++)expect(observation.game.players[i].hand).toEqual(open.players[i].hand);
 }
 expect(await q('select game v from ml_private.rooms where id=$1',roomId)).toEqual(open);
});
