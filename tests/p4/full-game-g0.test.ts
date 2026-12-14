// Ordinary factory only: no database fixture writes, god setup, forced hands or state edits.
// Different from the live, randomly drafted anon rooms in rpc-g0.test.ts.
import {deepStrictEqual} from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {afterAll,expect,it} from 'vitest';
import {createGame,dispatch,validateState} from '../../packages/game-core/src/index';
import {p4DActions} from '../../packages/game-core/src/p4-d';
import type {Command,GameState,Setup,DispatchResult} from '../../packages/game-core/src/types';
import {database} from '../p2/database';

const db=await database(undefined,36);
afterAll(()=>db.close());
const root=process.env.P4_G0_FULLGAME_ARTIFACTS??join('artifacts/p4','g0-games-'+Date.now());
await mkdir(root,{recursive:true});
const version='web-v0.1.25';
const reload=(state:GameState):GameState=>JSON.parse(JSON.stringify(state));

function next(s:GameState,serial:number){
 const actor=s.choice?.actor??s.active;
 const fields={actor,revision:s.revision,id:'g0-'+serial};
 const at=s.time+1;
 if(s.choice){
  const {id,kind,count,deadline}=s.choice;
  if(kind==='discard')return {at,cmd:{...fields,type:'choose',choice:id,cards:[...s.players[actor].hand].sort().slice(0,count)} as const};
  // Drive other windows through the normal authoritative timeout at the exact deadline.
  return {at:deadline,cmd:{...fields,type:'tick'} as const};
 }
 const actions=p4DActions(s,actor);
 if(actions.commute.available)return {at,cmd:{...fields,type:'course',kind:'commute',cell:actions.commute.cells[0]} as const};
 if(actions.bath.available)return {at,cmd:{...fields,type:'course',kind:'bath'} as const};
 return {at,cmd:{...fields,type:'end'} as const};
}

for(const mode of ['ffa','team'] as const)for(const seed of [42,1201]){
 it('G0 normal '+mode+' seed '+seed+' through settlement: independent SQL/TS histories and 191 cards',async()=>{
  const setup:Setup={mode,seed,ruleVersion:version,seats:[0,1,2,3],first:seed%4,
   characters:['character-001','character-015','character-039','character-021'],
   courses:['course-007','course-008','course-004',null]};
  const steps:{at:number;cmd:Command}[]=[];
  let ts=reload(createGame(setup,1000));
  let pg=(await db.query<{v:GameState}>('select ml_private.create_game($1::jsonb,1000) v',[JSON.stringify(setup)])).rows[0].v;
  function verify(){
   deepStrictEqual(pg,ts,'diverged after '+JSON.stringify(steps.at(-1)));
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
  for(const kind of ['commute','bath'])expect(steps.some(({cmd})=>cmd.type==='course'&&cmd.kind===kind)).toBe(true);
  expect(steps.some(({cmd})=>cmd.type==='choose')).toBe(true);
  await writeFile(join(root,mode+'-'+seed+'.json'),JSON.stringify({
   scope:'G0 ordinary v25 normal factory, isolated 036, no arranged state, no live users',
   setup,result:ts.result,round:ts.round,comparedStates:steps.length+1,steps
  },null,2)+'\n',{flag:'wx'});
 },120000);
}
