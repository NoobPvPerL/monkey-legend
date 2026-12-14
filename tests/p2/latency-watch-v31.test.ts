import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {expect,it} from 'vitest';
import {database} from './database';
import {dwFixture} from './p3-dadiwen-fixture';
import {hFixture} from './p3-h-fixture';
import {gFixture} from './p3-g-fixture';
import {createGame,dispatch} from '../../packages/game-core/src/index';
import {createStage3Draft} from '../../packages/game-core/src/draft';
import type {GameState} from '../../packages/game-core/src/types';
import type {RoomReply,WatchSnapshot} from '../../packages/online/src/protocol';

it('v31 watch projection matches the installed 031 view in all phases, including old games',async()=>{
 const current=createGame({mode:'ffa',ruleVersion:'web-v0.1.20',seed:42,first:0,seats:[0,1,2,3],
  characters:['character-019','character-053','character-048','character-025']},1000);
 const legacyH=hFixture();
 legacyH.players[0].hand.push(legacyH.deck.pop()!);
 const s=dwFixture();
 s.players.forEach((p,a)=>p.cell=['r1c2','r1c3','r2c2','r2c3'][a]);
 const choice=dispatch(s,{id:'magma',revision:s.revision,actor:0,type:'skill',kind:'magma'},1001).state;
 expect(choice.choice?.kind).toBe('dadiwen-ap');
 // Projection-only variation: actor other than seat zero, with optional
 // fields and both public dice rolls and private non-dice event payloads.
 const other=structuredClone(choice);
 other.choice={...choice.choice!,actor:1,source:0,cards:['sample'],cells:['r1c2'],count:1,data:{sample:1}};
 other.events.push({seq:++other.eventSerial,type:'dice',text:'dice',data:3},
  {seq:++other.eventSerial,type:'draw',text:'draw',data:{sample:1}});
 const moving=dispatch(s,{id:'movement',revision:s.revision,actor:0,type:'move'},1001).state;
 expect(moving.phase).toBe('moving');
 const finished=dispatch(current,{id:'expiry',revision:current.revision,actor:0,type:'tick'},86400000).state;
 expect(finished.phase).toBe('over');
 const draft=createStage3Draft('ffa',{seed:42,dice:[],bombs:[],reshuffles:[],sortedReshuffles:false},1000,'web-v0.1.20');
 const db=await database(undefined,31);
 try{
  await db.exec("create or replace function ml_private.now_ms() returns bigint language sql as 'select 1000::bigint';");
  const call=async(method:'ml_room'|'ml_watch',input:object)=>(await db.query<{r:RoomReply}>(
   `select public.${method}($1::jsonb) r`,[JSON.stringify(input)])).rows[0].r;
  const room=(await call('ml_room',{op:'create',name:'host',token:'a'.repeat(64),requestId:'new'})).snapshot!;
  const watcher={name:'watcher',token:'b'.repeat(64)};
  const w=(await call('ml_watch',{op:'join',...watcher,code:room.code,requestId:'watch'})).snapshot!;
  const matchId=randomUUID();
  const definition=async()=> (await db.query<{ddl:string}>("select pg_get_functiondef('ml_private.watch_view(ml_private.rooms,ml_private.spectators,bigint)'::regprocedure) ddl")).rows[0].ddl;
  const original=await definition();
  const watch=async()=>(await db.query<{v:WatchSnapshot}>(
   'select ml_private.watch_view(r,w,1002) v from ml_private.rooms r join ml_private.spectators w on w.room_id=r.id where r.id=$1 and w.id=$2',
   [room.roomId,w.memberId])).rows[0].v;
  const seed=async(status:string,state?:GameState)=>db.query(
   'update ml_private.rooms set status=$1,game=$2::jsonb,draft=$3::jsonb,match_id=$4 where id=$5',
   [status,state?JSON.stringify(state):null,status==='drafting'?JSON.stringify(draft):null,matchId,room.roomId]);
  const run=async()=>{
   const outputs:WatchSnapshot[]=[];
   for(const game of [gFixture(),legacyH,current,choice,moving,finished,other]){
    await seed(game.result?'finished':'playing',game);
    const view=await watch();
    expect(view.role).toBe('spectator');expect(view.seat).toBeNull();
    expect(view.game?.players.map(p=>p.hand)).toEqual(game.players.map(p=>p.hand));
    expect(view.game?.actions).toEqual({targets:{},steps:[]});
    expect(view.game).not.toHaveProperty('exercise');
    outputs.push(view);
   }
   await seed('drafting');outputs.push(await watch());
   return outputs;
  };
  const before=await run();
  await db.exec(await readFile('database/performance/v31/apply.sql','utf8'));
  expect(await definition()).not.toBe(original);
  expect(await run()).toEqual(before);
  await seed('playing',current);
  const live=await call('ml_watch',{op:'view',...watcher,roomId:room.roomId,epoch:w.epoch});
  expect(live.ok,live.error).toBe(true);
  expect(live.snapshot?.game).toEqual(before[2].game);
  // Fail if the watcher computes any discarded seat-zero legal actions.
  // Keep these sentinels local to this transaction and test both versions.
  await db.exec('begin');
  try{
   await db.exec(`
    create or replace function ml_private.targets(s jsonb,a integer,card text) returns jsonb language plpgsql stable
     as $$ begin raise exception 'unexpected targets'; end $$;
    create or replace function ml_private.legal_steps(s jsonb) returns jsonb language plpgsql stable
     as $$ begin raise exception 'unexpected legal_steps'; end $$;
   `);
   for(const [i,game] of [legacyH,current].entries()){
    expect(game.active).toBe(0);
    expect(game.players[0].hand.length).toBeGreaterThan(0);
    await seed('playing',game);
    expect(await watch()).toEqual(before[i+1]);
   }
  }finally{await db.exec('rollback');}
  if(process.env.CHECK_LATENCY){
   const timing=async()=>{
    await watch();
    const start=performance.now();
    for(let i=0;i<5;i++)await watch();
    return (performance.now()-start)/5;
   };
   const fast=await timing();
   await db.exec('begin');
   try{await db.exec(original);console.log('PGlite watch projection mean ms (5 each)',{original:await timing(),fast});}
   finally{await db.exec('rollback');}
  }
  await db.exec(await readFile('database/performance/v31/rollback.sql','utf8'));
  expect(await definition()).toBe(original);
 }finally{await db.close();}
},120000);
