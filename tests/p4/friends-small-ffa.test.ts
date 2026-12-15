import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {expect,it} from 'vitest';
import type {PGlite} from '@electric-sql/pglite';
import {database} from '../p2/database';

const base='database/performance/v40/';
const install=(db:PGlite,file:string)=>readFile(base+file+'.sql','utf8').then(sql=>db.exec(sql));
async function q(db:PGlite,statement:string,...args:unknown[]){
 return (await db.query<{v:any}>(statement,args)).rows[0].v;
}
async function testRoom(db:PGlite,n:2|3){
 const players=Array.from({length:n+1},(_,a)=>({name:'player'+a,token:randomBytes(32).toString('hex'),epoch:1}));
 let s:any,req=0;
 const packet=(seat:number,op:string,data:object={})=>({...players[seat],op,...(s?{roomId:s.roomId}:{}),requestId:'ffa-'+req++,...data});
 const send=async(value:object,ok=true,rpc='ml_room')=>{
  const reply=await db.transaction(async tx=>{
   await tx.exec('set local role anon');
   const sql=rpc==='ml_watch'?'select public.ml_watch($1::jsonb) v':'select public.ml_room($1::jsonb) v';
   return (await tx.query<{v:any}>(sql,[value])).rows[0].v;
  });
  expect(reply.ok,JSON.stringify({error:reply.error,phase:s?.game?.phase,choice:s?.game?.choice?.kind})).toBe(ok);
  return reply;
 };
 const room=async(seat:number,op:string,data:object={},ok=true)=>(await send(packet(seat,op,data),ok)).snapshot;
 const game=async(seat:number,intent:object,ok=true)=>room(seat,'game',{matchId:s.matchId,revision:s.game.revision,intent},ok);
 await room(0,'create',{playerCount:1},false);
 await room(0,'create',{playerCount:'2'},false);
 const create=packet(0,'create',{playerCount:n});
 s=(await send(create)).snapshot;
 expect((await send(create)).duplicate).toBe(true);
 expect(s.playerCount).toBe(n);
 await room(0,'start',{roomRevision:s.roomRevision},false);
 for(let seat=1;seat<n;seat++)s=await room(seat,'join',{code:s.code});
 await room(n,'join',{code:s.code},false);
 await room(0,'configure-gods',{enabled:true,roomRevision:s.roomRevision},false);
 await room(0,'mode',{mode:'team',roomRevision:s.roomRevision},false);
 const watching=(await send(packet(n,'join',{code:s.code}),true,'ml_watch')).snapshot;
 expect(watching.playerCount).toBe(n);
 expect(watching.seat).toBeNull();
 expect(s.members.map((m:any)=>m.seat)).toEqual(Array.from({length:n},(_,i)=>i));
 for(let seat=0;seat<n;seat++)s=await room(seat,'ready',{ready:true,roomRevision:s.roomRevision});
 s=await room(0,'start',{roomRevision:s.roomRevision});
 expect(s.draft.order.slice().sort()).toEqual(Array.from({length:n},(_,i)=>i));
 for(let i=0;i<2*n;i++){
  const {actor,id}=s.draft.offer;
  const actorView=await room(actor,'view');
  expect(actorView.draft.status).toBe(i<n?'choosing':'courses');
  const otherView=await room((actor+1)%n,'view');
  expect(otherView.draft.offer.candidates).toBeUndefined();
  // Prefer a neutral spawn so ordinary turns run without a special setting.
  const selectable:string[]=actorView.draft.offer.candidates;
  const character=i<n?selectable.find(c=>!['character-035','character-020','character-040'].includes(c))??selectable[0]:'none';
  s=await room(actor,'draft-pick',{matchId:s.matchId,revision:actorView.draft.revision,offer:id,character});
 }
 expect(s.status).toBe('playing');
 expect(s.game.version).toBe('web-v0.1.25');
 expect(s.game.players).toHaveLength(n);
 const token0={...players[0]};
 s=await room(0,'offline');
 s=await room(0,'resume');
 expect(s.epoch).toBeGreaterThan(token0.epoch);
 players[0].epoch=s.epoch;
 expect(s.seat).toBe(0);
 expect(s.playerCount).toBe(n);
 let moves=0,ends=0,choices=0,iterations=0;
 const triedMove=new Set<string>();
 const turns=new Set<number>();
 while(s.status==='playing'){
  expect(++iterations).toBeLessThan(256);
  const actor=s.game.choice?.actor??s.game.active;
  expect(actor).toBeGreaterThanOrEqual(0);expect(actor).toBeLessThan(n);
  s=await room(actor,'view');
  const c=s.game.choice;
  if(c){
   const choice={type:'choose',choice:c.id};
   if(['discard','water-discard','g-discard','f-discard','h-cooperate','encourage-discard','xiao-overflow'].includes(c.kind)){
    const hand=s.game.players[actor].hand;
    expect(Number.isInteger(c.count),JSON.stringify({choice:c,actor,handLength:hand?.length})).toBe(true);
    s=await game(actor,{...choice,cards:(c.cards??hand).slice(0,c.count)});
   }else if(c.kind==='f-tenacity')s=await game(actor,{...choice,option:'0'});
   else if(c.kind==='f-target')s=await game(actor,{...choice,target:c.targets[0]});
   else if(c.cells?.length)s=await game(actor,{...choice,cell:c.cells[0]});
   else s=await game(actor,{...choice,accept:false});
   choices++;continue;
  }
  if(s.game.phase==='moving'){
   const step=s.game.actions.steps[0];
   if(!moves&&step){s=await game(actor,{type:'step',path:[step]});moves++;}
   else s=await game(actor,{type:'stop'});
   continue;
  }
  const turnKey=s.game.round+':'+actor;
  if(!moves&&!triedMove.has(turnKey)&&s.game.players[actor].ap>=1&&!s.game.actions.stage3?.directionRequired){
   triedMove.add(turnKey);s=await game(actor,{type:'move'});continue;
  }
  turns.add(actor);
  s=await game(actor,{type:'end'});ends++;
 }
 expect(ends).toBeGreaterThan(n);
 expect(moves).toBeGreaterThan(0);
 expect(turns.size).toBe(n);
 expect(s.status).toBe('finished');
 expect(s.game.result.ranking).toHaveLength(n);
 expect(s.game.result.ranking.flatMap((r:any)=>r.players).sort()).toEqual(Array.from({length:n},(_,i)=>i));
 const watched=(await send(packet(n,'view'),true,'ml_watch')).snapshot;
 expect(watched.game.players).toHaveLength(n);
 expect(watched.game.revision).toBe(s.game.revision);
 console.log(n+' seats: '+ends+' finished turns, '+choices+' choices, '+moves+' move(s), '+s.game.result.reason);
}

// Recovered board state from the browser three-seat run. Removed old event
// history and identifiers, normalized the clock and seeded RNG before replay.
async function suspendedDamageRegression(db:PGlite){
 const previous=JSON.parse(await readFile('tests/p4/fixtures/friends-small-ffa-round3-discard.json','utf8'));
 const dispatch=(state:object,cmd:object,at:number)=>q(db,'select ml_p4g0.dispatch($1::jsonb,$2::jsonb,$3::double precision) v',state,cmd,at);
 const discard=await dispatch(previous,{type:'choose',actor:2,id:'finish-third-seat',revision:18,choice:7,cards:previous.choice.cards.slice(0,3)},1001);
 expect(discard.ok,discard.error).toBe(true);
 expect(discard.state.choice).toMatchObject({kind:'f-tenacity',actor:1,count:1});
 expect(discard.state.players[0]).toMatchObject({hp:0,ap:7,eliminated:null});
 expect(discard.state.choice.data.injured).toContainEqual(expect.objectContaining({target:0,loss:1}));
 const correct=await dispatch(discard.state,{type:'choose',actor:1,id:'resolve-tenacity',revision:19,choice:discard.state.choice.id,option:'0'},1002);
 expect(correct.ok,correct.error).toBe(true);
 expect(correct.state.result).toMatchObject({reason:'natural',winners:[1]});
 expect(correct.state.result.ranking.map((r:any)=>r.rank)).toEqual([1,2,2]);
 for(const seat of [0,2]){
  expect(correct.state.players[seat]).toMatchObject({hp:0,ap:0,shield:0,hand:[],eliminated:12});
  expect(correct.state.stage3.equipment[seat]).toEqual([]);
 }
 const wrongFrame=structuredClone(discard.state);
 wrongFrame.choice.data.injured=[];
 await expect(q(db,'select ml_p4g0.validate($1::jsonb) v',wrongFrame)).rejects.toThrow('淘汰清理无效');
}

it('keeps 041 verifiable and completes consecutive public 2/3-seat P4 matches',async()=>{
 const db=await database(undefined,40);
 try{
  await install(db,'041_p4_performance');
  const setup={mode:'ffa',seats:[0,1,2,3],ruleVersion:'web-v0.1.25',seed:17,characters:['character-001','character-003','character-007','character-008']};
  const sql='select ml_p4g0.create_game($1::jsonb,0) v';
  const golden=await q(db,sql,setup);
  await install(db,'042_friends_small_ffa');
  await install(db,'verify');
  await install(db,'verify-friends-small-ffa');
  expect(await q(db,sql,setup)).toEqual(golden);
  await suspendedDamageRegression(db);
  // Make the long play-throughs reproducible without changing their RPCs or
  // placing a fixture in a live room. Only this disposable test DB is seeded.
  await db.exec("select setseed(0.31); create or replace function ml_p4g0.entropy(n bigint) returns bigint language sql volatile set search_path=pg_catalog as $$select floor(random()*n)::bigint$$;");
  for(const n of [2,3] as const)await testRoom(db,n);
 }finally{await db.close();}
},240000);
