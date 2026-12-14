// Independent deterministic full-game histories via the still-isolated v29
// authority. Direct internal entry does not make 040 ready or public.
import {deepStrictEqual} from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {afterAll,expect,it} from 'vitest';
import {createGame,dispatch,validateState} from '../../packages/game-core/src/index';
import type {Command,GameState,Setup,DispatchResult} from '../../packages/game-core/src/types';
import {database} from '../p2/database';

const db=await database(undefined,40);
const root=process.env.P4_G4_FULLGAME_ARTIFACTS??join('artifacts/p4','g4-games-'+Date.now());
await mkdir(root,{recursive:true});
afterAll(()=>db.close());
const version='web-v0.1.29';
const reload=(state:GameState):GameState=>JSON.parse(JSON.stringify(state));
function next(s:GameState,serial:number):{at:number;cmd:Command}{
 const actor=s.choice?.actor??s.active,fields={actor,revision:s.revision,id:'g4-'+serial};
 if(s.choice){
  const {id,kind,count,deadline,cells,targets}=s.choice,base={...fields,type:'choose' as const,choice:id};
  let option:Partial<Extract<Command,{type:'choose'}>>|undefined;
  if(kind==='discard')option={cards:[...s.players[actor].hand].sort().slice(0,count)};
  else if(['god-birth','h-birth','g4-token-place','g4-token-replace','g4-token-move','g4-elbow-push'].includes(kind)&&cells?.length)option={cell:cells[0]};
  else if(['g4-awaken','g4-reload','g4-howl-rescue','course-rescue'].includes(kind))option={accept:true};
  else if(['g4-elbow-first','g4-elbow-next'].includes(kind)&&targets?.length)option={target:targets[0]};
  if(option)return {at:s.time+1,cmd:{...base,...option}};
  return {at:deadline,cmd:{...fields,type:'tick'}};
 }
 return {at:s.time+1,cmd:{...fields,type:'end'}};
}
for(const mode of ['ffa','team'] as const)for(const seed of [42,1201]){
 it('G4 '+mode+' seed '+seed+' through settlements: independent SQL/TS histories',async()=>{
  const setup:Setup={mode,seed,ruleVersion:version,seats:[0,1,2,3],first:seed%4,
   characters:seed===42?['god-004','god-008','god-011','god-016']:['character-035','god-002','god-004','god-008'],
   courses:[null,null,null,null]};
  const steps:{at:number;cmd:Command}[]=[];
  let ts=reload(createGame(setup,1000));
  let pg=(await db.query<{v:GameState}>('select ml_p4g4.create_game($1::jsonb,1000) v',[JSON.stringify(setup)])).rows[0].v;
  async function verify(){
   try{deepStrictEqual(pg,ts);}catch(e:any){
    const step=steps.at(-1);
    await writeFile(join(root,mode+'-'+seed+'-diff.json'),JSON.stringify({steps,pg,ts},null,2)+'\n');
    throw Error(`${JSON.stringify({step,phase:ts.phase,round:ts.round,active:ts.active})}\n${e.message.slice(0,2400)}`);
   }
   expect(ts.version).toBe(version);
   expect(ts.mode).toBe(mode);
   expect(ts.players.map(p=>p.team).sort()).toEqual(mode==='team'?['A','A','B','B']:['S1','S2','S3','S4']);
   expect(ts.players.map(p=>p.character)).toEqual(setup.characters);
   validateState(ts);
  }
  await verify();
  while(!ts.result&&steps.length<800){
   const step=next(ts,steps.length+1);steps.push(step);
   const response=dispatch(ts,step.cmd,step.at);
   const sql=(await db.query<{v:DispatchResult}>('select ml_p4g4.dispatch($1::jsonb,$2::jsonb,$3) v',
    [JSON.stringify(pg),JSON.stringify(step.cmd),step.at])).rows[0].v;
   expect(response.ok,response.error).toBe(true);
   if(!sql.ok){
    const tsValid=(await db.query<{v:boolean}>('select ml_p4g4.g4_valid($1::jsonb) v',[JSON.stringify(response.state)])).rows[0].v;
    await writeFile(join(root,mode+'-'+seed+'-failure.json'),JSON.stringify({steps,sqlError:sql.error,tsValid,pgBefore:pg,tsBefore:ts,tsAfter:response.state},null,2)+'\n');
    throw Error(JSON.stringify({step,round:ts.round,priorChoice:ts.choice?.kind,nextChoice:response.state.choice?.kind,sqlError:sql.error,tsValid}));
   }
   ts=reload(response.state);pg=reload(sql.state);await verify();
  }
  expect(ts.result).not.toBeNull();expect(ts).toMatchObject({phase:'over',choice:null,queue:[],resolving:[],cardStack:{stack:[]}});
  expect(ts.players.some(q=>q.godState?.confirmedDeaths)).toBe(true);
  await writeFile(join(root,mode+'-'+seed+'.json'),JSON.stringify({
   scope:'G4 v29 normal factory, isolated 040 authority, no arranged state or live users',
   setup,result:ts.result,round:ts.round,comparedStates:steps.length+1,steps
  },null,2)+'\n',{flag:'wx'});
 },120000);
}
