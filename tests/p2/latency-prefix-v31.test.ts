import {readFile} from 'node:fs/promises';
import {expect,it} from 'vitest';
import {hObserveHp} from '../../packages/game-core/src/p3-h-state';
import type {GameState} from '../../packages/game-core/src/index';
import {database} from './database';
import {localPostgres} from './latency-local-postgres';
import {dwFixture} from './p3-dadiwen-fixture';
import {give} from './p3-fixture';
const prefix=(s:GameState,n:number)=>{
 for(let i=s.events.length;i<n;i++)s.events.push({seq:++s.eventSerial,type:'turn',text:'history '+i,data:{entry:i}});
 expect(s.events).toHaveLength(n);
 return s;
};
it('isolated replay, result, history, errors and rollback',async()=>{
 const db=process.env.P310_PG_BIN?await localPostgres(process.env.P310_PG_BIN):await database(undefined,31);
 const overlay=(s:string)=>readFile('database/performance/v31/'+s+'.sql','utf8');
 try{
  // A new history reader in the core/validator or a finish path that edits
  // an old result would require re-evaluating the prefix optimization.
  const bodies=await db.query<{proname:string,prosrc:string}>(`
   select proname,prosrc from pg_proc where pronamespace='ml_private'::regnamespace
   and proname in ('p3g_dispatch_core','validate','finish_before_stage3')`);
  expect(bodies.rows).toHaveLength(3);
  for(const {prosrc} of bodies.rows)expect(prosrc).not.toMatch(/events/i);
  expect(bodies.rows.find(r=>r.proname==='finish_before_stage3')?.prosrc).toContain("return ml_private.emit(s,'result'");
  const play=(card:string,targets:number[]=[])=>({type:'play',card,targets});
  const read=async()=>{
   const records:string[]=[];
   const run=async(s:GameState,body:Record<string,unknown>,pass=true,at=s.time+1)=>{
    const cmd={id:'test-prefix-'+records.length,revision:s.revision,actor:s.choice?.actor??s.active,...body};
    const v=(await db.query<{result:string}>('select ml_private.dispatch($1::jsonb,$2::jsonb,$3)::text result',
      [JSON.stringify(s),JSON.stringify(cmd),at])).rows[0].result;
    records.push(v);
    const r=JSON.parse(v);expect(r.ok,r.error).toBe(pass);
    if(!pass)expect(r.state).toEqual(s);
    return r.state as GameState;
   };
   for(const n of [63,64,65,512,1024]){
    const s=prefix(dwFixture(['character-048','character-033','character-025','character-031']),n);
    give(s,0,'basic-048#01');s.random.dice=[1,6];
    const pending=await run(s,play('basic-048#01'));
    expect(pending.choice?.kind).toBe('g-program');
    expect(pending.stage3!.g!.dice?.driver.base.events).toEqual(s.events);
    const done=await run(pending,{type:'choose',choice:pending.choice!.id,accept:true});
    expect(done.stage3!.g!.dice).toBeUndefined();
    expect(done.events.slice(0,s.events.length)).toEqual(s.events);
    await run(s,{...play('basic-048#01'),revision:-1},false);
    if(n===64){
     const duplicate=structuredClone(s);duplicate.seen.push('prior-command');
     await run(duplicate,{...play('basic-048#01'),id:'prior-command'},false);
     await run(pending,{type:'tick'},true,pending.choice!.deadline);
    }
   }
   const a=prefix(dwFixture(['character-048','character-021','character-025','character-031']),330);
   give(a,0,'basic-003#01');give(a,1,'basic-004#01');
   const response=await run(a,play('basic-003#01',[1]));
   expect(response.choice?.kind).toBe('response');
   await run(response,{type:'choose',choice:response.choice!.id,card:'basic-004#01'});
   const b=prefix(dwFixture(['character-048','character-021','character-025','character-031']),330);
   give(b,0,'basic-007#01');b.players[1].hp=1;b.players[1].shield=0;
   b.players.forEach((p,i)=>{if(i>=2)Object.assign(p,{hp:0,ap:0,shield:0,eliminated:0})});hObserveHp(b,true);
   const over=await run(b,play('basic-007#01',[1]));
   expect(over.phase).toBe('over');expect(over.events.at(-1)?.type).toBe('result');
   expect(over.events.slice(0,b.events.length)).toEqual(b.events);
   const bad=structuredClone(b);Object.assign(bad,{eventSerial:'9223372036854775807'});
   await run(bad,play('basic-007#01',[1]),false);
   return records;
  };
  const original=await read();
  await db.exec(await overlay('apply'));await db.exec(await overlay('verify'));
  expect(await read()).toEqual(original);
  await db.exec(await overlay('rollback'));
  expect(await read()).toEqual(original);
  expect(original).toHaveLength(21);
 }finally{await db.close()}
},180000);
