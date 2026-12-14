import {afterAll,beforeAll,expect,it} from 'vitest';
import {readFile} from 'node:fs/promises';
import {database} from './database';
import {dwFixture} from './p3-dadiwen-fixture';
import {hFixture} from './p3-h-fixture';
import {equip} from './p3-fixture';
import {legalTargets,teleportCells,type GameState} from '../../packages/game-core/src/index';
import {mapForVersion,runtimeForVersion} from '../../packages/game-data/src/index';
import {stage4CardRange} from '../../packages/game-core/src/stage4-combat';

const versions=['web-v0.1.19','web-v0.1.20'] as const;
const sample=(v:typeof versions[number])=>{
 const ids=['character-037','character-048','character-041','character-025'];
 const s=v==='web-v0.1.19'?hFixture(ids):dwFixture(ids);
 s.players.forEach((p,i)=>p.cell=['r1c1','r1c2','r1c5','r4c7'][i]);
 return s;
};
const db=await database(undefined,31);
afterAll(()=>db.close());
const probe=async(s:GameState)=>(await db.query(
 "select ml_private.teleport_cells($1::jsonb,0) cells, ml_private.targets($1::jsonb,0,'basic-009#08') targets",
 [JSON.stringify(s)])).rows[0];
const original=new Map<string,unknown>();
beforeAll(async()=>{
 for(const v of versions)original.set(v,await probe(sample(v)));
 await db.exec(await readFile('database/performance/v31/apply.sql','utf8'));
},60000);

it.each(versions)('%s: ordered attack and teleport candidates agree with unpatched SQL and game core',async v=>{
 const s=sample(v);
 const expected=()=>({cells:teleportCells(s,0),targets:legalTargets(s,0,'basic-009#08')});
 expect(await probe(s)).toEqual(original.get(v));
 expect(await probe(s)).toEqual(expected());
 s.stage4!.offMap[1]=true;
 expect(await probe(s)).toEqual(expected());
 s.stage4!.offMap[1]=false;
 s.round=5;s.classic!.farmClosed=true;
 s.players[0].cell='r2c1';
 expect(await probe(s)).toEqual(expected());
 expect(teleportCells(s,0)).not.toContain('r1c1');
 const effect={actor:1,faction:s.players[1].faction,origin:'card' as const,roleModifiers:[]};
 s.stage4!.blocks=[{region:'云上学府',owner:1,until:10,exempt:[],effect}];
 s.stage4!.water['教学楼']={owner:1,effect};
 equip(s,0,'basic-063#01');
 expect(await probe(s)).toEqual(expected());
},60000);

it.each(versions)('%s: all 32 cells agree with game core for unarmed and extended attack range',async v=>{
 const s=sample(v);
 const cells=mapForVersion(v).cells;
 const def=runtimeForVersion(v).cards['basic-009'];
 for(const gear of [false,true]){
  if(gear)equip(s,0,'basic-058#01');
  const {rows}=await db.query<{id:string;ok:boolean}>(
   "select id,ml_private.p3g_card_range($1::jsonb,0,$2::jsonb,id) ok from jsonb_array_elements_text($3::jsonb) id",
   [JSON.stringify(s),JSON.stringify(def),JSON.stringify(cells.map(c=>c.id))]);
  expect(rows).toEqual(cells.map(({id})=>({id,ok:stage4CardRange(s,0,def,id)})));
 }
},60000);

it('refresh and fallback retain map, policy and distance semantics independently of runtime data',async()=>{
 await db.exec('begin');
 try{
  const query=async()=>(await db.query(`select
   ml_private.region_at('web-v0.1.20','r1c1') region,
   ml_private.distance_for_version('web-v0.1.20','r1c1','r2c3') distance,
   ml_private.location_card_allowed('web-v0.1.20','r1c1','basic-009#08') allowed`)).rows[0];
  expect(await query()).toEqual({region:'高唐农场',distance:3,allowed:true});
  await db.exec(`update ml_private.catalog set value=jsonb_set(value,'{mapDefinition,map,r1c1,region}','"教学楼"')
   where key='ruleset:web-v0.1.20'`);
  const changed={region:'教学楼',distance:3,allowed:false};
  expect(await query()).toEqual(changed);
  await db.exec("delete from ml_private.lat31_cache where version='web-v0.1.20'");
  expect(await query()).toEqual(changed);
 }finally{await db.exec('rollback');}
 await expect(db.query("select ml_private.distance_for_version('web-v0.1.20','r1c1','invalid')")).rejects.toThrow('位置无效');
});
