import {afterAll,expect,it} from 'vitest';
import {createGame,dispatch,legalSteps,publicView,validateState} from '../../packages/game-core/src/index';
import type {Command,GameState,Setup} from '../../packages/game-core/src/types';
import {database} from '../p2/database';
const db=await database(undefined,39);afterAll(()=>db.close());
const query=async<T=any>(exp:string,...args:unknown[])=>(await db.query<{v:T}>('select '+exp+' v',args)).rows[0].v;
let serial=0;
async function run(s:GameState,fields:Record<string,unknown>,at=s.time+1,ok=true){
 const cmd={id:'g3-proof-'+(++serial),revision:s.revision,actor:s.choice?.actor??s.active,...fields} as Command;
 const ts=dispatch(s,cmd,at),sql=await query<ReturnType<typeof dispatch>>('ml_private.dispatch($1::jsonb,$2::jsonb,$3)',JSON.stringify(s),JSON.stringify(cmd),at);
 expect(ts.ok,ts.error).toBe(ok);expect(sql.ok,sql.error).toBe(ok);
 expect(sql.state).toEqual(JSON.parse(JSON.stringify(ts.state)));
 validateState(ts.state);return ts.state;
}
async function born(characters:Setup['characters'],first=0){
 const setup={characters,first,mode:'ffa',ruleVersion:'web-v0.1.28',seats:[0,1,2,3],seed:42} as const as Setup;
 let s=createGame(setup,1000);expect(await query('ml_private.create_game($1::jsonb,1000)',JSON.stringify(setup))).toEqual(JSON.parse(JSON.stringify(s)));
 while(s.choice?.kind==='god-birth'||s.choice?.kind==='h-birth')s=await run(s,{type:'choose',choice:s.choice.id,cell:s.choice.cells![0]});
 while(s.choice)s=await run(s,{type:'tick'},s.choice.deadline);
 return s;
}
function cells(s:GameState,positions:string[]){s.players.forEach((q,i)=>{q.cell=positions[i];});return s;}
it('Jerry hidden before owned judgment, pinned final exactly once, basic movement still consumes its own RNG',async()=>{
 let s=cells(await born(['god-002','character-046','character-048','god-015'],1),['r2c5','r2c2','r1c8','r4c7']);s.random.dice=[1,6];
 s=await run(s,{type:'move'});expect(s.choice).toMatchObject({kind:'g3-jerry',actor:0});
 expect(publicView(s,0).choice!.data).not.toHaveProperty('raw');expect(s.random.dice).toEqual([6]);
 s=await run(s,{type:'choose',choice:s.choice!.id,option:'5'});
 expect(s.events.filter(e=>e.type==='dice').slice(-2).map(e=>e.text)).toEqual(['脚短：d6 = 5','基础移动：d6 = 6']);
});
it('Storm verifies old water targets and two layers through real command, then independently floods',async()=>{
 let s=cells(await born(['character-048','god-015','character-036','god-003']),['r1c1','r1c5','r4c6','r2c3']);
 s.players[1].hp=1;s.players[2].shield=2;s.p4!.g2!.fallShield[2]=3;s.p4!.courses[0]='course-001';
 const hp=s.players[2].hp;s=await run(s,{type:'course',kind:'execute',target:1});
 expect(s.p4!.g3!.flooded).toBe(true);expect(s.players[2]).toMatchObject({hp:hp-2,shield:2});
});
it('Octopus redirect uses actual opted path and original one-AP budget',async()=>{
 let s=cells(await born(['god-015','character-048','god-002','character-025'],1),['r4c2','r2c3','r4c8','r1c8']);
 const ap=s.players[1].ap;s.random.dice=[6];s=await run(s,{type:'move'});
 s=await run(s,{type:'step',path:[legalSteps(s)[0]]});expect(s.choice?.kind).toBe('g3-octopus');
 const option=Object.keys(s.choice!.options!)[0];s=await run(s,{type:'choose',choice:s.choice!.id,option});
 while(s.choice)s=await run(s,{type:'tick'},s.choice.deadline);
 if(s.movement&&s.phase==='moving')s=await run(s,{type:'stop'});
 expect(s.players[1].ap).toBe(ap-1);
});
