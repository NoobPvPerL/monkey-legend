import {readFile} from 'node:fs/promises';
import {expect,it} from 'vitest';
import {database} from '../p2/database';
import {databaseReady} from '../../packages/online/src/version';
import {validateState} from '../../packages/game-core/src/index';

// Pin both ends of this historical transition, independently of the gateway's current default.
const C={ruleVersion:'web-v0.1.23',engineRevision:34,stage4:true} as const;
const D={ruleVersion:'web-v0.1.24',engineRevision:35,stage4:true} as const;
const six=['course-001','course-002','course-003','course-004','course-005','course-006'];
const eight=[...six,'course-007','course-008'];
const migration=await readFile('database/migrations/035_p4_courses_d.sql','utf8');
type Db=Awaited<ReturnType<typeof database>>;

async function value(db:Db,sql:string,args:unknown[]=[]){
  return (await db.query<{v:any}>(sql,args)).rows[0].v;
}
async function clock(db:Db,at:number){
  expect(Number.isSafeInteger(at)).toBe(true);
  await db.exec(`create or replace function ml_private.now_ms() returns bigint language sql as 'select ${at}::bigint'`);
}

// Only the clock is fixed. All players, saved picks, matches and spectators come from public RPCs.
async function rpc(db:Db,name:'ml_room'|'ml_watch',packet:object){
  await db.exec('set role anon');
  try{return await value(db,`select public.${name}($1::jsonb) v`,[JSON.stringify(packet)]);}
  finally{await db.exec('reset role');}
}
function snapshot(reply:any){
  expect(reply.ok,reply.error).toBe(true);
  return reply.snapshot;
}
async function start(db:Db,index:number,version:string){
  const people=Array.from({length:5},(_,i)=>({
    name:'Upgrade'+index+i,token:(index*5+i+1).toString(16).padStart(64,'0'),epoch:1
  }));
  const call=(seat:number,op:string,fields={})=>rpc(db,'ml_room',{...people[seat],op,...fields});
  const {roomId,code}=snapshot(await call(0,'create',{requestId:'create'}));
  const view=async(seat:number)=>snapshot(await call(seat,'view',{roomId}));
  for(let seat=1;seat<4;seat++)snapshot(await call(seat,'join',{code,requestId:'join'}));
  for(let seat=0;seat<4;seat++){
    const {roomRevision}=await view(seat);
    snapshot(await call(seat,'ready',{roomId,roomRevision,ready:true,requestId:'ready'}));
  }
  const {matchId,draft}=snapshot(await call(0,'start',{roomId,roomRevision:(await view(0)).roomRevision,requestId:'start'}));
  expect(draft.catalogVersion).toBe(version);
  const resume=async(seat:number)=>{
    const before=await view(seat);
    const result=snapshot(await call(seat,'resume',{roomId}));
    expect(result.memberId).toBe(before.memberId);
    expect(result.epoch).toBeGreaterThan(before.epoch);
    people[seat].epoch=result.epoch;
    expect(result.matchId).toBe(matchId);
    return result;
  };
  const watch=async(op:string)=>snapshot(await rpc(db,'ml_watch',{
    ...people[4],op,...(op==='join'?{code,requestId:'watch'}:{roomId})
  }));
  const stored=()=>value(db,'select game v from ml_private.rooms where id=$1',[roomId]);
  return {roomId,matchId,version,call,view,resume,watch,stored};
}
type Room=Awaited<ReturnType<typeof start>>;

async function picks(room:Room,from:number,to:number){
  const {roomId,matchId,version,view,call}=room;
  const courses=version===C.ruleVersion?six:eight;
  const choices=version===C.ruleVersion?['course-004','course-006','course-005','none']:['course-007','course-008','none','course-004'];
  const selected:(string|null)[]=[null,null,null,null];
  for(let i=from;i<to;i++){
    const actor=(await view(0)).draft.offer.actor;
    const {draft}=await view(actor);
    expect(draft.catalogVersion).toBe(version);
    expect((await view((actor+1)%4)).draft.offer).not.toHaveProperty('candidates');
    const character=i<4?draft.offer.candidates[0]:choices[i-4];
    const body={roomId,matchId,offer:draft.offer.id,revision:draft.revision,requestId:'pick-'+i,character};
    if(i>=4){
      expect(draft.offer.candidates).toEqual([...courses,'none']);
      selected[actor]=character==='none'?null:character;
      if(i===4&&version===C.ruleVersion){
        expect((await call(actor,'draft-pick',{...body,character:'course-008',requestId:'not-in-c'})).ok).toBe(false);
        expect((await view(actor)).draft).toEqual(draft);
      }
    }
    snapshot(await call(actor,'draft-pick',body));
    expect((await call(actor,'draft-pick',body)).duplicate).toBe(true);
  }
  if(to===8){
    const {status,game}=await view(0);
    expect(status).toBe('playing');
    expect(game.version).toBe(version);
    expect(game.p4.courses).toEqual(selected);
    const stored=await room.stored();
    expect(stored.p4.courses).toEqual(selected);
    expect(Object.hasOwn(stored.p4,'d')).toBe(version===D.ruleVersion);
    validateState(stored);
  }
}

// Compare saved rooms, identities and deduplication receipts.
// Keep historical definitions and public call signatures independent from new v24 entries.
async function retained(db:Db){
  return value(db,`select jsonb_build_object(
    'rooms',(select jsonb_agg(r order by r.id) from ml_private.rooms r),
    'spectators',(select jsonb_agg(w order by w.id) from ml_private.spectators w),
    'intakes',(select jsonb_agg(i order by i.token_hash,i.request_id) from ml_private.intakes i),
    'receipts',(select jsonb_agg(r order by to_jsonb(r)::text) from ml_private.receipts r),
    'catalog',(select jsonb_object_agg(key,md5(value::text)) from ml_private.catalog where key<>'ruleset:web-v0.1.24'),
    'historical',(select jsonb_object_agg(p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid))) from pg_proc p
      join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('ml_p4a','ml_p4b','ml_p4c')),
    'abi',(select jsonb_object_agg(p.oid::regprocedure::text,pg_get_function_result(p.oid)) from pg_proc p
      where p.pronamespace='public'::regnamespace and p.proname like 'ml_%')
  ) v`);
}
async function checkD(db:Db){
  const h=await value(db,'select public.ml_health() v');
  expect(h).toMatchObject({ok:true,p4DReady:true,p4CReady:true,engineRevision:35,courseDefinitions:8,godDefinitions:0});
  expect(databaseReady(h,D)).toBe(true);
  expect(databaseReady(h,C)).toBe(false); // Not a claim that the v23 gateway accepts a v24 database.
  for(const [version,courses] of [[C.ruleVersion,six],[D.ruleVersion,eight]] as const){
    const catalog=await value(db,"select value#>'{p4,courses}' v from ml_private.catalog where key=$1",['ruleset:'+version]);
    expect(Object.keys(catalog).sort()).toEqual(courses);
  }
}

it('034 → 035: late fault rolls back; upgrade retains public ABI, C draft, playing room and spectator',async()=>{
  const db=await database(undefined,34);
  try{
    await clock(db,1000);
    const h=await value(db,'select public.ml_health() v');
    expect(databaseReady(h,C)).toBe(true);
    expect(h.engineRevision).toBe(34);
    const draft=await start(db,0,C.ruleVersion);
    await picks(draft,0,3); // First C course offer must still be generated using C after 035.
    const saved=(await draft.view(0)).draft;
    const playing=await start(db,1,C.ruleVersion);
    await picks(playing,0,8);
    const game=await playing.stored();
    const observer=await playing.watch('join');
    const before=await retained(db);
    await expect(db.transaction(async tx=>{
      await tx.exec(migration);
      expect((await tx.query<{rev:string}>("select public.ml_health()->>'engineRevision' rev")).rows[0].rev).toBe('35');
      await tx.query('select 1/0');
    })).rejects.toThrow('division by zero');
    expect(await value(db,'select public.ml_health() v')).toEqual(h);
    expect(await value(db,"select to_regnamespace('ml_p4d') v")).toBeNull();
    expect(await value(db,"select count(*)::int v from ml_private.catalog where key='ruleset:web-v0.1.24'")).toBe(0);
    expect(await retained(db)).toEqual(before);

    await db.transaction(async tx=>{await tx.exec(migration);});
    await checkD(db);
    expect(await retained(db)).toEqual(before);
    // Reapply with both generations present. Existing C picks must not be rerouted to D.
    const candidate=await start(db,2,D.ruleVersion);
    await picks(candidate,0,4);
    const mixed=await retained(db);
    await db.transaction(async tx=>{await tx.exec(migration);});
    await checkD(db);
    expect(await retained(db)).toEqual(mixed);
    await picks(candidate,4,8);
    expect((await draft.resume(0)).draft).toEqual(saved);
    await picks(draft,3,8);
    const resumed=await playing.resume(0);
    expect(resumed.game.version).toBe(C.ruleVersion);
    expect(resumed.game.p4.courses).toEqual(game.p4.courses);
    expect(await playing.stored()).toEqual(game);
    const watched=await playing.watch('resume');
    expect(watched.memberId).toBe(observer.memberId);
    expect(watched.game.version).toBe(C.ruleVersion);
    for(let i=0;i<4;i++)expect(watched.game.players[i].hand).toEqual(game.players[i].hand);

    // Random starts can open a choice. Exercise the authoritative C timeout path in either case.
    await clock(db,game.choice?.deadline??game.clock.since+game.clock.remaining);
    const next=snapshot(await playing.call(0,'heartbeat',{roomId:playing.roomId})).game;
    expect(next.revision).toBeGreaterThan(game.revision);
    expect(next.version).toBe(C.ruleVersion);
    expect(next.p4.courses).toEqual(game.p4.courses);
    validateState(await playing.stored());
  }finally{await db.close();}
},60000);

it('clean install through 035 and reapply retain eight + none, one slot per player and the same live game',async()=>{
  const db=await database(undefined,35);
  try{
    await clock(db,1000);
    await checkD(db);
    const fresh=await start(db,2,D.ruleVersion);
    await picks(fresh,0,8);
    const before=await retained(db);
    const game=await fresh.stored();
    await db.transaction(async tx=>{await tx.exec(migration);});
    await checkD(db);
    expect(await retained(db)).toEqual(before);
    expect((await fresh.resume(0)).game.version).toBe(D.ruleVersion);
    expect(await fresh.stored()).toEqual(game);
  }finally{await db.close();}
},60000);
