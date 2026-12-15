// This regression exercises the real engine routing in a disposable 040 database.
// Prepare only fixture hands/dice; let the card stack, choice, RNG and events
// advance exclusively through the real SQL and TS engines.
import {readFile} from 'node:fs/promises';
import {expect,it} from 'vitest';
import {database} from '../p2/database';
import {fixture,give,run} from '../p2/p3-fixture';
import {dispatch,publicView} from '../../packages/game-core/src/index';
import type {Command,GameState} from '../../packages/game-core/src/types';

const sqlFile=(name:string)=>readFile('database/performance/v40/'+name+'.sql','utf8');
const versions=['web-v0.1.28','web-v0.1.29'] as const;
const card='basic-021#01',rawEvent='卫汶找你：d6 = 3';

it('041 repairs the existing v28/v29 hidden board die without another draw or event',async()=>{
 const db=await database(undefined,40);
 const assertBroken=async(s:GameState,cmd:Command,at:number)=>{
  const query=db.query<{v:ReturnType<typeof dispatch>}>(
   'select ml_private.dispatch($1::jsonb,$2::jsonb,$3) v',[JSON.stringify(s),JSON.stringify(cmd),at]);
  let error:string|undefined;
  try {const {rows}=await query; expect(rows[0].v.ok).toBe(false);error=rows[0].v.error;}
  catch(e){error=e instanceof Error?e.message:String(e);}
  expect(error).toMatch(/p3g_after_die\(jsonb, unknown, integer, integer\) does not exist/);
 };
 try{
  async function hidden(version:typeof versions[number],programmer=false){
   // Character 033 opens the normal P3-G programming continuation; the
   // other case exercises a simple hidden roll without a continuation.
   let s=fixture(version,['character-013','character-048','character-025',programmer?'character-033':'character-026']);
   give(s,0,card);s.random.dice=[3,6,4];
   s=await run(db,s,{type:'play',card,targets:[1]});
   expect(s.choice).toMatchObject({kind:'board-guess',actor:1});
   expect(s.random.dice).toEqual([6,4]);
   for(let viewer=0;viewer<4;viewer++){
    const view=publicView(s,viewer);
    expect(JSON.stringify(view)).not.toContain('guessDie');
    expect(view.events.some(e=>e.text===rawEvent)).toBe(false);
   }
   return s;
  }
  const originals=[];
  for(const version of versions){
   const state=await hidden(version),at=state.time+1;
   const command={type:'choose',revision:state.revision,actor:1,id:'board-guess-check',choice:state.choice!.id,guess:3} as const;
   expect(dispatch(state,command,at).ok).toBe(true);
   await assertBroken(state,command,at);
   originals.push({state,command,at});
  }

  await db.exec(await sqlFile('041_p4_performance'));
  await db.exec(await sqlFile('verify'));
  for(const version of versions){
   for(const mode of ['correct','wrong','timeout','reroll'] as const){
    let s=await hidden(version,mode==='reroll');
    const pos=s.players[1].cell;
    if(mode==='timeout')s=await run(db,s,{type:'tick'},true,s.choice!.deadline);
    else s=await run(db,s,{type:'choose',choice:s.choice!.id,guess:mode==='wrong'?1:3});
    expect(s.events.filter(e=>e.type==='dice'&&e.text===rawEvent)).toHaveLength(1);
    expect(s.random.dice).toEqual([6,4]);
    if(mode==='reroll'){
     expect(s.choice).toMatchObject({kind:'g-program',actor:3});
     // Round-trip the captured continuation before consuming the reroll.
     s=await run(db,JSON.parse(JSON.stringify(s)),{type:'choose',choice:s.choice!.id,accept:true});
     expect(s.random.dice).toEqual([4]);
     expect(s.events.filter(e=>e.type==='dice'&&e.text===rawEvent)).toHaveLength(1);
    }
    if(mode==='correct'){
     expect(s.choice).toBeNull();expect(s.players[1].cell).toBe(pos);
    }else{
     expect(s.choice).toMatchObject({kind:'board-cell',actor:0,source:1});
     const cell=s.choice!.cells!.find(c=>c!==pos)!;
     s=await run(db,s,{type:'choose',choice:s.choice!.id,cell});
     expect(s.players[1].cell).toBe(cell);
    }
    expect(s.events.filter(e=>e.type==='dice'&&e.text===rawEvent)).toHaveLength(1);
    expect(s.random.dice).toEqual(mode==='reroll'?[4]:[6,4]);
   }
  }
  await db.exec(await sqlFile('rollback'));
  for(const {state,command,at} of originals)await assertBroken(state,command,at);
 }finally{await db.close();}
},180000);
