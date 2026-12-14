import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {expect,it} from 'vitest';
import {dispatch,type GameState} from '../../packages/game-core/src/index';
import type {Reply} from '../../packages/online/src/protocol';
import {database} from './database';
import {dwFixture} from './p3-dadiwen-fixture';
import {hFixture} from './p3-h-fixture';

const sql=(name:string)=>readFile('database/'+name+'.sql','utf8');
it.each(['clean','upgraded'])('v31 %s room fast path preserves authoritative command and deadline results',async(mode)=>{
 const db=await database(undefined,30);
 try{
  if(mode==='upgraded')await db.exec(await sql('performance/apply'));
  await db.exec(await sql('migrations/031_p3_dadiwen'));
  const definition=async()=> (await db.query<{ddl:string}>("select pg_get_functiondef('ml_private.room_v1(jsonb)'::regprocedure) ddl")).rows[0].ddl;
  const old=await definition();
  await db.exec(await sql('performance/v31/apply'));
  const optimized=await definition();
  const clock=async(at:number)=>db.exec(`create or replace function ml_private.now_ms() returns bigint language sql as 'select ${at}::bigint';`);
  await clock(1000);
  const call=async(seat:number,op:string,extra:object={})=>(await db.query<{reply:Reply&{reuseGame?:boolean;appliedRevision?:number}}>(
   'select public.ml_room($1::jsonb) reply',[JSON.stringify({op,name:'seat'+seat,token:String(seat+1).repeat(64),epoch:1,...extra})])).rows[0].reply;
  const room=(await call(0,'create',{requestId:'create'})).snapshot!;
  const roomId=room.roomId,matchId=randomUUID();
  for(let i=1;i<4;i++)expect((await call(i,'join',{code:room.code,requestId:'join'})).ok).toBe(true);
  const seed=async(game:GameState)=>{
   await db.query("update ml_private.rooms set game=$1::jsonb,status='playing',match_id=$2,revision=42 where id=$3",
    [JSON.stringify(game),matchId,roomId]);
   return {roomId,matchId,revision:game.revision,roomRevision:42};
  };
  const state=dwFixture();
  state.players.forEach((p,a)=>p.cell=['r1c2','r1c3','r2c2','r2c3'][a]);
  const choice=dispatch(state,{id:'prepare',revision:state.revision,actor:0,type:'skill',kind:'magma'},1001).state;
  expect(choice.choice?.kind).toBe('dadiwen-ap');
  // A/B isolates the room function from all other optimizations, keeping
  // identical room IDs, authoritative timestamps, command IDs and fixtures.
  const run=async(ddl:string)=>{
   await db.exec('begin');
   try{
    await db.exec(ddl);
    const known=await seed(state);
    await clock(1002);
    const t=performance.now();
    const idle=await call(0,'view',known);
    const elapsed=performance.now()-t;
    const full=await call(0,'view',{roomId});
    const mismatch=await call(0,'view',{...known,revision:known.revision+1});
    expect(mismatch.snapshot).toEqual(full.snapshot);
    const body={roomId,matchId,revision:state.revision,requestId:'regular',intent:{type:'end'}};
    const ack=await call(0,'game',body);
    expect(ack.ok,ack.error).toBe(true);
    const duplicate=await call(0,'game',body);
    expect(duplicate.duplicate).toBe(true);
    const viewAt=async(game:GameState,at:number)=>{
     const key=await seed(game);await clock(at);
     const reply=await call(0,'view',key);
     expect(reply.ok,reply.error).toBe(true);
     return reply;
    };
    const turnDeadline=state.clock.since!+state.clock.remaining;
    const beforeTurn=await viewAt(state,turnDeadline-1);
    const turn=await viewAt(state,turnDeadline);
    const beforeChoice=await viewAt(choice,choice.choice!.deadline-1);
    const expiredChoice=await viewAt(choice,choice.choice!.deadline);
    const legacy=await viewAt(hFixture(),3000);
    const resume=await call(0,'resume',{roomId});
    expect(resume.snapshot?.epoch).toBe(2);
    const stale=await call(0,'view',known);
    expect(stale.ok).toBe(false);expect(stale.error).toContain('接管');
    return {elapsed,idle,legacy,beforeTurn,beforeChoice,canonical:{full,ack,duplicate,turn,expiredChoice,resume,stale}};
   }finally{await db.exec('rollback');}
  };
  const before=await run(old),after=await run(optimized);
  expect(before.idle.reuseGame).not.toBe(true);
  expect(after.canonical).toEqual(before.canonical);
  for(const r of [after.idle,after.beforeTurn,after.beforeChoice,after.legacy]){
   expect(r.reuseGame).toBe(true);expect(r.snapshot?.game).toBeNull();
  }
  expect({...after.idle.snapshot,game:before.idle.snapshot?.game}).toEqual(before.idle.snapshot);
  expect(after.canonical.turn.snapshot!.roomRevision).toBeGreaterThan(42);
  expect(after.canonical.expiredChoice.snapshot!.roomRevision).toBeGreaterThan(42);
  if(process.env.CHECK_LATENCY)console.log('v31 room idle, PGlite (ms), single sample',mode,{before:before.elapsed,after:after.elapsed});
  await db.exec(await sql('performance/v31/rollback'));
  expect(await definition()).toBe(old);
 }finally{await db.close();}
},120000);
