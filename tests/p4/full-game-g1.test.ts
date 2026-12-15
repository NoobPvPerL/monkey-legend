// Simulate real, independent TS/SQL dispatch histories. Never patch a snapshot
// or use artificial draws; leave the server in charge of all timeout choices.
import {deepStrictEqual} from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {afterAll,expect,it} from 'vitest';
import {createGame,dispatch,validateState} from '../../packages/game-core/src/index';
import type {Command,GameState,Setup,DispatchResult} from '../../packages/game-core/src/types';
import {database} from '../p2/database';

const db=await database(undefined,37);
const root=process.env.P4_G1_FULLGAME_ARTIFACTS??join('artifacts/p4','g1-games-'+Date.now());
await mkdir(root,{recursive:true});
afterAll(()=>db.close());
const version='web-v0.1.26';
const reload=(state:GameState):GameState=>JSON.parse(JSON.stringify(state));

function next(s:GameState,serial:number):{at:number;cmd:Command}{
 const actor=s.choice?.actor??s.active;
 const fields={actor,revision:s.revision,id:'g1-'+serial};
 if(s.choice){
  const {id,kind,count,deadline,cells}=s.choice;
  if(kind==='discard')return {at:s.time+1,cmd:{...fields,type:'choose',choice:id,cards:[...s.players[actor].hand].sort().slice(0,count)}};
  if(kind==='god-birth'&&actor%2===0)return {at:s.time+1,cmd:{...fields,type:'choose',choice:id,cell:cells![0]}};
  return {at:deadline,cmd:{...fields,type:'tick'}};
 }
 return {at:s.time+1,cmd:{...fields,type:'end'}};
}
for(const mode of ['ffa','team'] as const)for(const seed of [42,1201]){
 it('G1 '+mode+' seed '+seed+' through settlement: independent SQL/TS histories and 191 cards',async()=>{
  const setup:Setup={mode,seed,ruleVersion:version,seats:[0,1,2,3],first:seed%4,
   characters:seed===42?['god-003','god-006','god-009','god-010']:['character-035','god-006','character-048','god-003'],
   courses:[null,null,null,null]};
  const steps:{at:number;cmd:Command}[]=[];
  let ts=reload(createGame(setup,1000));
  let pg=(await db.query<{v:GameState}>('select ml_private.create_game($1::jsonb,1000) v',[JSON.stringify(setup)])).rows[0].v;
  function verify(){
   deepStrictEqual(pg,ts);
   expect(ts.version).toBe(version);
   expect(ts.mode).toBe(mode);
   expect(ts.players.map(p=>p.team).sort()).toEqual(mode==='team'?['A','A','B','B']:['S1','S2','S3','S4']);
   expect(ts.players.map(p=>p.character)).toEqual(setup.characters);
   validateState(ts);
  }
  verify();
  while(!ts.result&&steps.length<500){
   const step=next(ts,steps.length+1);
   steps.push(step);
   const response=dispatch(ts,step.cmd,step.at);
   const sql=(await db.query<{v:DispatchResult}>('select ml_private.dispatch($1::jsonb,$2::jsonb,$3) v',
    [JSON.stringify(pg),JSON.stringify(step.cmd),step.at])).rows[0].v;
   expect(response.ok,response.error).toBe(true);
   expect(sql.ok,sql.error).toBe(true);
   ts=reload(response.state);pg=reload(sql.state);
   verify();
  }
  expect(ts.result).not.toBeNull();
  expect(ts).toMatchObject({phase:'over',choice:null,queue:[],resolving:[],cardStack:{stack:[]}});
  expect(steps.some(({cmd})=>cmd.type==='choose')).toBe(true);
  expect(steps.some(({cmd})=>cmd.type==='tick')).toBe(true);
  expect(ts.players.some(q=>q.godState?.confirmedDeaths)).toBe(true);
  await writeFile(join(root,mode+'-'+seed+'.json'),JSON.stringify({
   scope:'G1 v26 normal factory, isolated 037, no arranged state, no live users',
   setup,result:ts.result,round:ts.round,comparedStates:steps.length+1,steps
  },null,2)+'\n',{flag:'wx'});
 },120000);
}
