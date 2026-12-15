// Deterministic whole games, not preset mid-game snapshots. The v29 authority
// is invoked in isolated PGlite, independently of the TypeScript factory.
import {deepStrictEqual} from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {createGame,dispatch,validateState} from '../../packages/game-core/src/index';
import type {Command,DispatchResult,GameState,Mode,Setup} from '../../packages/game-core/src/types';
import {enabledGodIdsForVersion,runtimeForVersion} from '../../packages/game-data/src/index';
import {database} from '../p2/database';

const version='web-v0.1.29';
const catalog=runtimeForVersion(version);
const actualCards=catalog.allCards.slice().sort();
const slates=[
 ['god-003','god-006','god-009','god-010'],
 ['god-005','god-007','god-013','god-014'],
 ['god-001','god-002','god-012','god-015'],
 ['god-004','god-008','god-011','god-016'],
] as const;
const accepted=new Map<number,{actors:string[];states:number;mode:Mode}>();
const root=process.env.P4_G4_MATRIX_PROOFS??join('artifacts/p4','g4-release-games-'+Date.now());
const migration='database/migrations/040_p4_g4.sql';
let sql:Awaited<ReturnType<typeof database>>;
let sha:string;
const json=<T>(v:T):T=>JSON.parse(JSON.stringify(v));
beforeAll(async()=>{
 await mkdir(root,{recursive:true});
 sha=createHash('sha256').update(await readFile(migration)).digest('hex');
 sql=await database(undefined,40);
},90000);
afterAll(async()=>{await sql?.close();});

/** Reconstruct the physical ledger independently, counting G3 escrow and
 * collapsed G equipment pairs without counting their shadow pieces as cards. */
function assertPhysical(s:GameState){
 const equipment=s.stage3!.equipment.flat(),pairs=s.stage3!.g!.pairs;
 const pieces=new Set(Object.values(pairs).flatMap(p=>p.parts));
 const table=[...s.deck,...s.discard,...s.resolving,...equipment,...s.players.flatMap(p=>p.hand)].filter(c=>!pieces.has(c));
 for(const [physical,pair] of Object.entries(pairs))if(!pair.open)table.push(physical);
 for(const batch of s.p4!.g3!.barrage)table.push(...batch.cards);
 expect(table.length).toBe(191);expect(new Set(table).size).toBe(191);
 expect(table.sort()).toEqual(actualCards);
 const tokens=s.p4!.g4!.board.tokens,committee=s.players.find(p=>p.character==='god-011');
 expect(tokens.length).toBe(committee?3:0);
 expect(new Set(tokens.map(t=>t.id)).size).toBe(tokens.length);
 expect(tokens.every(t=>t.actor===committee?.seat&&Number.isSafeInteger(t.id)&&!table.includes(String(t.id)))).toBe(true);
}
function command(s:GameState,i:number):{at:number;cmd:Command}{
 const fields={id:'g4-release-'+i,revision:s.revision,actor:s.choice?.actor??s.active},at=s.time+1;
 const c=s.choice;if(!c)return {at,cmd:{...fields,type:'end'}};
 const choose={...fields,type:'choose' as const,choice:c.id};
 if(['god-birth','g4-token-place','g4-token-replace','g4-token-move','g4-elbow-push'].includes(c.kind)&&c.cells?.length)
  return {at,cmd:{...choose,cell:c.cells[0]}};
 if(c.kind==='discard')return {at,cmd:{...choose,cards:[...s.players[c.actor].hand].sort().slice(0,c.count)}};
 if(['g4-awaken','g4-reload','g4-howl-rescue','course-rescue'].includes(c.kind))return {at,cmd:{...choose,accept:true}};
 if(['g4-elbow-first','g4-elbow-next'].includes(c.kind)&&c.targets?.length)return {at,cmd:{...choose,target:c.targets[0]}};
 return {at:c.deadline,cmd:{...fields,type:'tick'}};
}
async function runSlate(batch:number,mode:Mode,seed:number){
 const setup:Setup={mode,ruleVersion:version,seed,first:seed%4,seats:[0,1,2,3],
  characters:[...slates[batch]],courses:[null,null,null,null]};
 const key=`batch-${batch+1}-${mode}`,steps:{at:number;cmd:Command}[]=[];
 const starts=new Set<string>(),births=new Set<string>();
 let ts=json(createGame(setup,1000));
 let pg=(await sql.query<{state:GameState}>('select ml_p4g4.create_game($1::jsonb,1000) state',[JSON.stringify(setup)])).rows[0].state;
 const inspect=async()=>{
  try{deepStrictEqual(pg,ts);}catch(e){
   await writeFile(join(root,key+'-state-mismatch.json'),JSON.stringify({setup,steps,ts,pg},null,2)+'\n');
   throw e;
  }
  expect(ts.version).toBe(version);expect(ts.mode).toBe(mode);
  expect(ts.players.map(p=>p.character)).toEqual(setup.characters);
  validateState(ts);assertPhysical(ts);assertPhysical(pg);
  for(const p of ts.players){
   if(p.godState&&p.godBirth)births.add(p.character);
   if(ts.stage3!.starts[p.seat]>0)starts.add(p.character);
  }
 };
 await inspect();
 while(!ts.result&&steps.length<700){
  const p=command(ts,steps.length+1);steps.push(p);
  const local=dispatch(ts,p.cmd,p.at);
  const db=(await sql.query<{r:DispatchResult}>('select ml_p4g4.dispatch($1::jsonb,$2::jsonb,$3) r',
   [JSON.stringify(pg),JSON.stringify(p.cmd),p.at])).rows[0].r;
  if(!local.ok||!db.ok){
   await writeFile(join(root,key+'-command-failure.json'),JSON.stringify({setup,steps,ts,pg,localError:local.error,sqlError:db.error},null,2)+'\n');
  }
  expect(local.ok,local.error).toBe(true);expect(db.ok,db.error).toBe(true);
  ts=json(local.state);pg=json(db.state);await inspect();
 }
 expect(ts.result).not.toBeNull();expect(ts.phase).toBe('over');expect(ts.choice).toBeNull();
 expect(ts.queue).toEqual([]);expect(ts.resolving).toEqual([]);expect(ts.cardStack!.stack).toEqual([]);
 expect(ts.p4!.g4!.zeros).toEqual([]);expect(ts.p4!.g3!.barrage).toEqual([]);
 expect(ts.players.some(p=>p.godState!.confirmedDeaths>0)).toBe(true);
 expect([...births].sort()).toEqual([...slates[batch]].sort());expect([...starts].sort()).toEqual([...slates[batch]].sort());
 expect(ts.players.map(p=>p.team).sort()).toEqual(mode==='team'?['A','A','B','B']:['S1','S2','S3','S4']);
 expect(ts.result!.ranking.length).toBe(mode==='team'?2:4);
 const evidence={actors:[...starts].sort(),states:steps.length+1,mode};
 accepted.set(batch,evidence);
 await writeFile(join(root,key+'.json'),JSON.stringify({migration:sha,setup,...evidence,births:[...births].sort(),result:ts.result,round:ts.round,steps},null,2)+'\n');
}
describe('v29 release games matrix',{concurrent:false},()=>{
 it('ffa completes G1 roles with four individual rankings',()=>runSlate(0,'ffa',42),180000);
 it('team completes G2 roles with two side rankings',()=>runSlate(1,'team',42),180000);
 it('physical-191 stays exact in every independent G3 authority frame',()=>runSlate(2,'ffa',42),180000);
 it('all-16-gods take actual personal turns across four finished slates',async()=>{
  await runSlate(3,'team',42);
  expect([...accepted.keys()].sort()).toEqual([0,1,2,3]);
  const union=[...accepted.values()].flatMap(e=>e.actors).sort();
  expect(union).toHaveLength(16);expect(new Set(union).size).toBe(16);
  expect(union).toEqual([...enabledGodIdsForVersion(version)].sort());
  expect(new Set([...accepted.values()].map(e=>e.mode))).toEqual(new Set(['ffa','team']));
  expect(createHash('sha256').update(await readFile(migration)).digest('hex')).toBe(sha);
  await writeFile(join(root,'matrix.json'),JSON.stringify({migration:sha,slates:[...accepted.values()],distinctObservedGods:union,
   exactAuthorityStates:[...accepted.values()].reduce((n,e)=>n+e.states,0),legitimatePhysicalCards:actualCards.length},null,2)+'\n');
 },180000);
});
