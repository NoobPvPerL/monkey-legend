import {readFile} from 'node:fs/promises';
import {expect,it} from 'vitest';
import {createGame,dispatch,type GameState} from '../../packages/game-core/src/index';
import {database} from './database';
import {dwFixture} from './p3-dadiwen-fixture';
import {hEquipmentCards} from '../../packages/game-core/src/p3-h-equipment';
import {hFixture} from './p3-h-fixture';
import {equip,give} from './p3-fixture';

const fragment='database/performance/v31/fragments/projector.sql';

// Pin the two private action helpers to the rule implementation. Keep the
// handoff between views explicit; standalone action entry points stay intact.
it('changes only the source of same-view intermediate values from revision 31',async()=>{
 const source=(await readFile('database/migrations/031_p3_dadiwen.sql','utf8')).replaceAll('\r\n','\n');
 const sql=(await readFile(fragment,'utf8')).replaceAll('\r\n','\n');
 const original=(name:string)=>{
  const start=source.indexOf('create or replace function ml_private.'+name+'(');
  expect(start).toBeGreaterThan(-1);
  return source.slice(start,source.indexOf('$$;',start)+3);
 };
 const expected=[
  original('stage3_actions')
   .replace('stage3_actions(s jsonb,a integer)','lat31_stage3_from_targets(s jsonb,a integer,legal jsonb)')
   .replace('target integer;begin','target integer;blocker integer:=ml_private.p3h_active_blocker(s,a);begin')
   .replaceAll('ml_private.p3h_active_allowed(s,a)','(blocker is null)')
   .replace("'activeBlocker',ml_private.p3h_active_blocker(s,a)","'activeBlocker',blocker")
   .replace('targets:=ml_private.targets(s,a,card);','targets:=legal->card;'),
  original('public_view_before_stage4')
   .replace('ml_private.stage3_actions(s,viewer)',"ml_private.lat31_stage3_from_targets(s,viewer,v#>'{actions,targets}')"),
  original('stage4_actions')
   .replace('stage4_actions(s jsonb,a integer)','lat31_stage4_from_base(s jsonb,a integer,base jsonb)')
   .replace('base jsonb:=ml_private.stage3_actions(s,a);',''),
  original('public_view')
   .replace('ml_private.stage4_actions(s,viewer)',"ml_private.lat31_stage4_from_base(s,viewer,v#>'{actions,stage3}')"),
 ];
 expect(sql.slice(sql.indexOf('create or replace')).trim()).toBe(expected.join('\n\n'));
 expect(sql).not.toMatch(/ml_private\.stage[34]_actions\(/);
 expect(sql.match(/ml_private\.lat31_stage3_from_targets\(s,viewer/g)).toHaveLength(1);
});

it('v31 reuses actions once per viewer without altering player or spectator snapshots',async()=>{
 const db=await database(undefined,31);
 try{
  const setup={mode:'ffa',seed:42,seats:[0,1,2,3],first:0,
   characters:['character-001','character-015','character-039','character-021']} as const;
  const start=(ruleVersion:'web-v0.1.19'|'web-v0.1.20')=>createGame({
   ...setup,seats:[0,1,2,3],characters:[...setup.characters],ruleVersion,
  },1000);
  const s=dwFixture();
  s.players.forEach((p,a)=>p.cell=['r1c2','r1c3','r2c2','r2c3'][a]);
  const choice=dispatch(s,{id:'proj-choice',revision:s.revision,actor:0,type:'skill',kind:'magma'},1001).state;
  expect(choice.choice?.kind).toBe('dadiwen-ap');
  const action=dwFixture();
  give(action,0,'basic-005#01');
  expect(action.phase).toBe('action');
  const team=dwFixture(['character-052','character-011','character-050','character-025']);
  team.players[0].cell='r4c4';team.players[1].cell='r4c5';
  equip(team,0,'basic-054#01');equip(team,2,'basic-071#01');
  team.mode='team';for(const p of team.players)p.team=p.seat%2?'B':'A';
  const cases=[start('web-v0.1.20'),action,choice,start('web-v0.1.19'),team];

  // The same gear must not become shared in FFA, or after the sharing role dies.
  const gearCases:GameState[]=[];
  for(const init of [hFixture,dwFixture]){
   const ffa=init(['character-050','character-011','character-048','character-025']);
   equip(ffa,0,'basic-054#01');equip(ffa,2,'basic-071#01');
   const shared=structuredClone(ffa);
   shared.mode='team';for(const p of shared.players)p.team=p.seat%2?'B':'A';
   const dead=structuredClone(shared);dead.players[0].hp=0;
   gearCases.push(ffa,shared,dead);
  }
  const gear=async()=> (await db.query<{cards:string[],blocker:number|null}>(`
   select ml_private.p3h_gear_cards(s,a) cards,ml_private.p3h_active_blocker(s,a) blocker
   from jsonb_array_elements($1::jsonb) with ordinality t(s,n)
   cross join generate_series(0,3) a order by n,a`,[JSON.stringify([...gearCases,team,
    {...team,version:'web-v0.1.18'},{}])])).rows;
  const beforeGear=await gear();
  expect(beforeGear.slice(0,24).map(r=>r.cards)).toEqual(gearCases.flatMap(s=>[0,1,2,3].map(a=>hEquipmentCards(s,a))));
  expect(beforeGear[24].blocker).toBe(1);
  expect(beforeGear[28].cards).toEqual(['basic-054#01']);

  const snapshot=async(state:GameState)=>{
   const args=[JSON.stringify(state)];
   const started=performance.now();
   const players=(await db.query<{v:GameState}>(`
    select ml_private.public_view($1::jsonb,i) v from generate_series(0,3) i order by i`,args)).rows.map(r=>r.v);
   const ms=performance.now()-started;
   const watcher=(await db.query<{v:{game:GameState}}>(`
    select ml_private.watch_view(
     jsonb_populate_record(null::ml_private.rooms,jsonb_build_object('game',$1::jsonb,'status','playing','members', '[]'::jsonb)),
     null::ml_private.spectators,1000::bigint) v`,args)).rows[0].v;
   return {players,watcher,ms};
  };
  // Capture revision 31 first. CI checks equality, not machine-dependent timings.
  // Optionally exercise the full installer instead of only the isolated fragment.
  const original=[];
  for(const state of cases) original.push(await snapshot(state));
  await db.exec(await readFile(process.env.CHECK_PROJECTOR_OVERLAY==='1'
   ? 'database/performance/v31/apply.sql' : fragment,'utf8'));
  if(process.env.CHECK_PROJECTOR_OVERLAY!=='1'){
   const cache=await readFile('database/performance/v31/fragments/cache.sql','utf8');
   await db.exec(cache.slice(cache.indexOf('create or replace function ml_private.p3h_gear_cards(')));
  }
  expect(await gear()).toEqual(beforeGear);
  for(const [i,state] of cases.entries()){
   const current=await snapshot(state);
   expect(current.players).toEqual(original[i].players);
   expect(current.watcher).toEqual(original[i].watcher);
   for(const [viewer,view] of current.players.entries()){
    expect(view).not.toHaveProperty('exercise');
    expect(view.players[viewer].hand).toEqual(state.players[viewer].hand);
    for(const [seat,p] of view.players.entries()) if(seat!==viewer) expect(p).not.toHaveProperty('hand');
   }
   expect(current.watcher.game.players.map(p=>p.hand)).toEqual(state.players.map(p=>p.hand));
   if(process.env.CHECK_LATENCY) process.stdout.write(JSON.stringify({version:state.version,phase:state.phase,
    metric:'pglite-4-views-ms',before:original[i].ms,after:current.ms})+'\n');
  }
 }finally{await db.close();}
},120000);
