import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {expect,it} from 'vitest';
import {dispatch,type GameState} from '../../packages/game-core/src/index';
import type {RoomReply} from '../../packages/online/src/protocol';
import {database} from './database';
import {dwFixture} from './p3-dadiwen-fixture';
import {hFixture} from './p3-h-fixture';
import {gFixture} from './p3-g-fixture';

const sql=async(name:string)=>(await readFile('database/'+name+'.sql','utf8')).replaceAll('\r\n','\n');
it('the 006 watcher changes only by guarding its last tick/write with the room_v1 gate',async()=>{
 const room=await sql('performance/v31/fragments/room');
 const watcher=(s:string)=>s.match(/create or replace function public\.ml_watch\(p_request jsonb\)[\s\S]*?end \$\$;/i)![0];
 const original=watcher(await sql('migrations/006_social'));
 const gate=room.match(/ if (r\.status='playing' and r\.game->>'version'[\s\S]*?)\n then before_r:=r;/)![1];
 const pair='r:=ml_private.refresh_room(r,at); perform ml_private.save_room(r);';
 expect(watcher(room)).toBe(original.replace('\n '+pair+' ',"\n if (op='view' and "+gate+") is not true then\n  "+pair+"\n end if;\n "));
});

it('only a pre-deadline spectator observation of an intact v19/v20 game skips the room tick and write',async()=>{
 const db=await database(undefined,31);
 try{
  const clock=async(at:number)=>db.exec(`create or replace function ml_private.now_ms() returns bigint language sql as 'select ${at}::bigint';`);
  const definition=async(sig:string)=>(await db.query<{ddl:string}>('select pg_get_functiondef($1::regprocedure) ddl',[sig])).rows[0].ddl;
  const original=await definition('public.ml_watch(jsonb)');
  const grants=async()=>(await db.query("select proacl::text,proowner,prosecdef,proconfig from pg_proc where oid='public.ml_watch(jsonb)'::regprocedure")).rows;
  const permissions=await grants();
  await clock(1000);
  const call=async(fn:'ml_room'|'ml_watch',input:object)=>(await db.query<{r:RoomReply}>(
   `select public.${fn}($1::jsonb) r`,[JSON.stringify(input)])).rows[0].r;
  const room=(await call('ml_room',{op:'create',requestId:'create',name:'host',token:'a'.repeat(64)})).snapshot!;
  const roomId=room.roomId,matchId=randomUUID();
  const who={name:'watcher',token:'b'.repeat(64)};
  const join={...who,op:'join',requestId:'watch',code:room.code};
  const viewer=(await call('ml_watch',join)).snapshot!;
  const watch=(op='view',epoch=viewer.epoch)=>call('ml_watch',op==='join'?join:{...who,roomId,op,epoch});
  const game=dwFixture();game.players.forEach((p,i)=>p.cell=['r1c2','r1c3','r2c2','r2c3'][i]);
  const choice=dispatch(game,{id:'prepare',revision:game.revision,actor:0,type:'skill',kind:'magma'},1001).state;
  expect(choice.choice?.kind).toBe('dadiwen-ap');
  const seed=async(state:GameState,at:number,marker='')=>{
   await clock(at);
   await db.query(`update ml_private.rooms set status='playing',match_id=$1,revision=42,game=$2::jsonb,
    host=case when $3='host' then null else (members->0->>'id')::uuid end,
    empty_since=case when $3='empty' then 1 else null end where id=$4`,[matchId,JSON.stringify(state),marker,roomId]);
  };
  await db.exec(await sql('performance/v31/apply'));
  expect(await grants()).toEqual(permissions);
  const optimized=await definition('public.ml_watch(jsonb)');
  expect(optimized).not.toBe(original);
  const run=async(ddl:string)=>{
   await db.exec('begin');
   try{
    await db.exec(ddl);
    await seed(game,1002);
    if(process.env.CHECK_LATENCY){
     expect((await watch()).ok).toBe(true);
     const start=performance.now();
     for(let i=0;i<10;i++)expect((await watch()).ok).toBe(true);
     console.log('PGlite public.ml_watch mean ms (10)',ddl===original?'previous':'optimized',(performance.now()-start)/10);
    }
    // Count invocations separately from timings, retaining the original functions' behavior.
    await db.exec('create temp table observed(step text);');
    const refresh=await definition('ml_private.refresh_room(ml_private.rooms,bigint)');
    const save=await definition('ml_private.save_room(ml_private.rooms)');
    await db.exec(refresh.replace(/\bbegin\b/i,"begin insert into pg_temp.observed values ('refresh');"));
    await db.exec(save.replace('update ml_private.rooms',"insert into pg_temp.observed values ('save'); update ml_private.rooms"));
    const results:unknown[]=[];
    const check=async(op='view',skip=false,ok=true,epoch=1)=>{
     await db.exec('truncate pg_temp.observed');
     const reply=await watch(op,epoch);
     expect(reply.ok,reply.error).toBe(ok);
     const calls=(await db.query<{step:string}>('select step from pg_temp.observed')).rows.map(r=>r.step);
     expect(calls).toEqual(!ok||skip&&ddl===optimized?[]:['refresh','save']);
     const persisted=await db.query(`select to_jsonb(r) room,to_jsonb(w) spectator,to_jsonb(l) throttle
      from ml_private.rooms r join ml_private.spectators w on w.room_id=r.id
      join ml_private.rate_limits l on l.scope='watcher:'||w.id where w.id=$1`,[viewer.memberId]);
     expect(persisted.rows).toHaveLength(1);
     results.push({reply,rows:persisted.rows});
     return reply;
    };
    await check('join');
    for(const state of [game,choice]){
     const deadline=state.choice?.deadline??state.clock.since!+state.clock.remaining;
     for(const delta of [-1,0,1]){
      await seed(state,deadline+delta);
      const reply=await check('view',delta<0);
      expect(reply.snapshot!.roomRevision>42).toBe(delta>=0);
     }
    }
    await seed(gFixture(),1002);await check();
    await seed(hFixture(),1002);await check('view',true);
    for(const marker of ['host','empty']){await seed(game,1002,marker);await check();}
    await seed(game,1002);await check('offline');
    await clock(1003);await check('view',true);
    expect((await check('resume')).snapshot?.epoch).toBe(2);
    await check('view',false,false,1);
    await check('view',true,true,2);
    await check('offline',false,true,2);
    await clock(121003);await check('view',false,false,2);
    return results;
   }finally{await db.exec('rollback');}
  };
  expect(await run(optimized)).toEqual(await run(original));
  await db.exec(await sql('performance/v31/rollback'));
  expect(await definition('public.ml_watch(jsonb)')).toBe(original);
  expect(await grants()).toEqual(permissions);
 }finally{await db.close();}
},120000);
