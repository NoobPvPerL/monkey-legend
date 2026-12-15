import {readFile} from 'node:fs/promises';
import {expect,it} from 'vitest';
import {database} from '../p2/database';
import {APPLICATION_VERSION,CURRENT_DATABASE_REQUIREMENT,databaseReady} from '../../packages/online/src/version';

const C={ruleVersion:'web-v0.1.23',engineRevision:34,stage4:true};
const D={ruleVersion:'web-v0.1.24',engineRevision:35,stage4:true};

it('isolated default is G4; root lock and catalog scripts retain prior candidates',async()=>{
 const pkg=JSON.parse(await readFile('package.json','utf8'));
 const lock=JSON.parse(await readFile('package-lock.json','utf8'));
 expect(APPLICATION_VERSION).toBe('0.4.8-p4.9');
 expect([pkg.version,lock.version,lock.packages[''].version]).toEqual(Array(3).fill(APPLICATION_VERSION));
 expect(CURRENT_DATABASE_REQUIREMENT).toEqual({ruleVersion:'web-v0.1.29',engineRevision:40,stage4:true});
 expect(pkg.description).toContain('显式神牌房16个神角色');
 expect(pkg.description).toContain('v29／修订40待验收');
 expect(pkg.scripts['catalog:generate'].split(' && ').at(-1)).toBe('node tools/generate-p4-g4.mjs');
 expect(pkg.scripts['verify:catalog'].split(' && ').at(-1)).toBe('node tools/generate-p4-g4.mjs --check');
 expect(pkg.scripts['catalog:generate']).toContain('node tools/generate-p4-g3.mjs');
 expect(pkg.scripts['verify:catalog']).toContain('node tools/generate-p4-g3.mjs --check');
 expect(pkg.scripts['catalog:generate']).toContain('node tools/generate-p4-g2.mjs');
 expect(pkg.scripts['verify:catalog']).toContain('node tools/generate-p4-g2.mjs --check');
 expect(pkg.scripts['catalog:generate']).toContain('node tools/generate-p4-g1.mjs');
 expect(pkg.scripts['verify:catalog']).toContain('node tools/generate-p4-g1.mjs --check');
 expect(pkg.scripts['catalog:generate']).toContain('node tools/generate-p4-g0.mjs');
 expect(pkg.scripts['verify:catalog']).toContain('node tools/generate-p4-g0.mjs --check');
 expect(pkg.scripts['catalog:generate']).toContain('node tools/generate-p4-d.mjs');
 expect(pkg.scripts['verify:catalog']).toContain('node tools/generate-p4-d.mjs --check');
});

it('D refuses C and incomplete D, explicit C still accepts 034; read-only 035 checks include private privileges',async()=>{
 const db=await database(undefined,34);
 const health=async()=>(await db.query<{h:Record<string,unknown>}>('select public.ml_health() h')).rows[0].h;
 try{
  const old=await health();
  expect(databaseReady(old,C)).toBe(true);
  expect(databaseReady(old)).toBe(false);
  expect(databaseReady(old,D)).toBe(false);
  await db.transaction(async tx=>{await tx.exec(await readFile('database/migrations/035_p4_courses_d.sql','utf8'));});
  const current=await health();
  expect(databaseReady(current,D)).toBe(true);
  expect(databaseReady(current)).toBe(false);
  expect(databaseReady(current,C)).toBe(false);
  for(const flag of ['p4DReady','p4CReady','p4BReady','p4AReady','dadiwenReady','batchHReady','stage4Ready']){
   expect(databaseReady({...current,[flag]:false},D),flag).toBe(false);
  }
  await db.exec('begin read only');
  try{
   const results=await db.exec(await readFile('database/verify-p4-d.sql','utf8'));
   expect(results).toHaveLength(3);
   const checks=results.flatMap(r=>r.rows.flatMap(row=>Object.entries(row).filter(([k])=>k.endsWith('_must_be_true'))));
   expect(checks).toHaveLength(7);
   for(const [key,value] of checks)expect(value,key).toBe(true);
  }finally{await db.exec('rollback');}
  for(const helper of ['p4d_bath(jsonb,integer)','p4d_carry_choose(jsonb,jsonb)','p4d_payment_root(jsonb,jsonb)','p4d_teleport_allowed(jsonb,integer,text,text)']){
   await db.exec('begin');
   try{
    await db.exec('drop function ml_p4d.'+helper);
    const partial=await health();
    expect(partial,helper).toMatchObject({ok:false,p4DReady:false,p4CReady:true});
    expect(databaseReady(partial,D),helper).toBe(false);
   }finally{await db.exec('rollback');}
  }
  expect(await health()).toEqual(current);
 }finally{await db.close();}
},60000);
