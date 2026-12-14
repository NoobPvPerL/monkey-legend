import {readFile} from 'node:fs/promises';
import {expect,it} from 'vitest';
import {legalSteps,type GameState} from '../../packages/game-core/src/index';
import {mapForVersion} from '../../packages/game-data/src/index';
import {database} from './database';
import {localPostgres} from './latency-local-postgres';
import {dwFixture} from './p3-dadiwen-fixture';
import {hFixture} from './p3-h-fixture';
import {gFixture} from './p3-g-fixture';
import {equip} from './p3-fixture';

function moving(s:GameState,origin:string,remaining=3){
 s.phase='moving';s.active=0;
 s.players[0].cell=origin;
 s.movement={remaining,origin,lastEmpty:origin,path:[origin],gearRoot:42};
 return s;
}

// Compare the revision-31 body with the fast path over identical dependencies.
// Also compare representative states with pristine 031, before applying any overlay.
it('keeps ordered legal steps for native landings, blocks, direction, gear and legacy turns',async()=>{
 const db=process.env.P310_PG_BIN?await localPostgres(process.env.P310_PG_BIN):await database(undefined,31);
 try{
  const states:GameState[]=[moving(gFixture(),'r2c3'),dwFixture()];
  for(const init of [hFixture,dwFixture]){
   const ids=['character-048','character-016','character-050','character-025'];
   const team=init(ids);
   equip(team,2,'basic-063#01');
   team.mode='team';for(const p of team.players)p.team=p.seat%2?'B':'A';
   const effect={actor:1,faction:team.players[1].faction,origin:'card' as const,roleModifiers:[]};
   team.stage4!.water['教学楼']={owner:1,effect};
   team.stage4!.blocks=[{region:'秀松苑',owner:1,until:10,exempt:[],effect}];
   states.push(moving(team,'r2c3'));
   const mount=init(ids);equip(mount,0,'basic-063#01');
   states.push(moving(mount,'r2c1',2));
   for(const role of ['040','045','049','036','041','030']){
    const s=moving(init(['character-'+role,...ids.slice(1)]),'r2c2');
    s.players[1].cell='r2c3';
    if(role==='040')s.movement!.direction='right';
    if(role==='049')s.movement!.haki=[];
    if(role==='030')s.classic!.farmClosed=true;
    states.push(s);
   }
   const absent=init(ids);absent.phase='moving';absent.movement=null;states.push(absent);
  }
  const probe=async(samples:GameState[])=> (await db.query<{steps:string[]}>(`
   select ml_private.legal_steps(s) steps from jsonb_array_elements($1::jsonb) with ordinality t(s,i)
   order by i`,[JSON.stringify(samples)])).rows;
  const original=await probe(states);
  const migration=await readFile('database/migrations/031_p3_dadiwen.sql','utf8');
  const start=migration.indexOf('create or replace function ml_private.legal_steps(');
  expect(start).toBeGreaterThan(-1);
  await db.exec(migration.slice(start,migration.indexOf('$$;',start)+3)
   .replace('ml_private.legal_steps(','ml_private.reference_legal_steps('));
  await db.exec(await readFile('database/performance/v31/apply.sql','utf8'));
  expect(await probe(states)).toEqual(original);

  // Bound the default WASM workload; native PG or the explicit flag checks
  // every coordinate for all movement budgets and both kinds of terrain rules.
  const full=process.env.P310_PG_BIN||process.env.P310_ALL_STEPS;
  for(const init of [hFixture,dwFixture]){
   for(const role of ['048','041']){
    const s=init(['character-'+role,'character-016','character-050','character-025']);
    const origins=mapForVersion(s.version).cells.map(c=>c.id);
    for(const remaining of full?[0,1,2,3]:[2]){
     const batch=(full?origins:origins.slice(0,4)).map(cell=>moving(structuredClone(s),cell,remaining));
     const {rows}=await db.query<{steps:string[],reference:string[]}>(`
      select ml_private.legal_steps(s) steps,ml_private.reference_legal_steps(s) reference
      from jsonb_array_elements($1::jsonb) with ordinality t(s,i) order by i`,[JSON.stringify(batch)]);
     expect(rows.map(r=>r.steps)).toEqual(rows.map(r=>r.reference));
     expect(rows.map(r=>r.steps)).toEqual(batch.map(legalSteps));
    }
   }
  }
 }finally{await db.close();}
},300000);
