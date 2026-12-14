// Simulate real, independent TS/SQL dispatch histories. Never patch a snapshot
// or use artificial draws; leave the server in charge of all timeout choices.
import {deepStrictEqual} from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {afterAll,expect,it} from 'vitest';
import {createGame,dispatch,validateState} from '../../packages/game-core/src/index';
import type {Command,GameState,Setup,DispatchResult} from '../../packages/game-core/src/types';
import {database} from '../p2/database';

const db=await database(undefined,39);
const root=process.env.P4_G3_FULLGAME_ARTIFACTS??join('artifacts/p4','g3-games-'+Date.now());
await mkdir(root,{recursive:true});
afterAll(()=>db.close());
const version='web-v0.1.28';
const reload=(state:GameState):GameState=>JSON.parse(JSON.stringify(state));

function next(s:GameState,serial:number):{at:number;cmd:Command}{
 const actor=s.choice?.actor??s.active;
 const fields={actor,revision:s.revision,id:'g3-'+serial};
 if(s.choice){
  const {id,kind,count,deadline,cells}=s.choice;
  if(kind==='discard')return {at:s.time+1,cmd:{...fields,type:'choose',choice:id,cards:[...s.players[actor].hand].sort().slice(0,count)}};
  if(kind==='god-birth'&&actor%2===0)return {at:s.time+1,cmd:{...fields,type:'choose',choice:id,cell:cells![0]}};
  return {at:deadline,cmd:{...fields,type:'tick'}};
 }
 return {at:s.time+1,cmd:{...fields,type:'end'}};
}
for(const mode of ['ffa','team'] as const)for(const seed of [42,1201]){
 it('G3 '+mode+' seed '+seed+' through settlement: independent SQL/TS histories and 191 cards',async()=>{
  const setup:Setup={mode,seed,ruleVersion:version,seats:[0,1,2,3],first:seed%4,
   characters:seed===42?['god-001','god-002','god-012','god-015']:['character-035','god-015','god-002','god-003'],
   courses:[null,null,null,null]};
  const steps:{at:number;cmd:Command}[]=[];
  let ts=reload(createGame(setup,1000));
  let pg=(await db.query<{v:GameState}>('select ml_private.create_game($1::jsonb,1000) v',[JSON.stringify(setup)])).rows[0].v;
  function verify(){
   try{deepStrictEqual(pg,ts);}catch(e:any){
    const step=steps.at(-1);throw Error(`${JSON.stringify({step,phase:ts.phase,round:ts.round,active:ts.active})}\n${e.message.slice(0,3000)}`);
   }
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
   if(!sql.ok){
    const tsValid=(await db.query<{v:boolean}>('select ml_p4g3.g3_valid($1::jsonb) v',[JSON.stringify(response.state)])).rows[0].v;
    await writeFile(join(root,mode+'-'+seed+'-failure.json'),JSON.stringify({step,sqlError:sql.error,tsValid,pgBefore:pg,tsBefore:ts,tsAfter:response.state},null,2)+'\n');
    throw Error(JSON.stringify({step,round:ts.round,priorChoice:ts.choice?.kind,nextChoice:response.state.choice?.kind,sqlError:sql.error,tsValid,g3:response.state.p4?.g3}));
   }
   ts=reload(response.state);pg=reload(sql.state);
   verify();
  }
  expect(ts.result).not.toBeNull();
  expect(ts).toMatchObject({phase:'over',choice:null,queue:[],resolving:[],cardStack:{stack:[]}});
  expect(steps.some(({cmd})=>cmd.type==='choose')).toBe(true);
  expect(steps.some(({cmd})=>cmd.type==='tick')).toBe(true);
  expect(ts.players.some(q=>q.godState?.confirmedDeaths)).toBe(true);
  await writeFile(join(root,mode+'-'+seed+'.json'),JSON.stringify({
   scope:'G3 v28 normal factory, isolated 039, no arranged state, no live users',
   setup,result:ts.result,round:ts.round,comparedStates:steps.length+1,steps
  },null,2)+'\n',{flag:'wx'});
 },120000);
}
