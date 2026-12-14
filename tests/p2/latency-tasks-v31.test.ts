import {readFile} from 'node:fs/promises';
import {it,expect} from 'vitest';
import {dispatch,type Command,type GameState} from '../../packages/game-core/src/index';
import {hObserveHp} from '../../packages/game-core/src/p3-h-state';
import {database} from './database';
import {give} from './p3-fixture';
import {hFixture} from './p3-h-fixture';
import {dwFixture} from './p3-dadiwen-fixture';

const file=async(name:string)=>(await readFile('database/'+name+'.sql','utf8')).replaceAll('\r\n','\n');
function definition(source:string,name:string){
 const i=source.indexOf('create or replace function ml_private.'+name+'(');
 expect(i).toBeGreaterThan(-1);
 return source.slice(i,source.indexOf('$$;',i)+3);
}
it('pins all seven H rejection predicates and leaves G and later handlers unchanged',async()=>{
 const h=await file('migrations/030_p3_batch_h');
 const original=definition(await file('migrations/031_p3_dadiwen'),'stage3_handle_task');
 const candidate=definition(await file('performance/v31/fragments/targets'),'stage3_handle_task');
 const handlers=['gear','small','leap','ren','cooperate','circle',''].map(x=>'p3h_'+(x?x+'_':'')+'task');
 const literals=handlers.map(name=>{
  const predicate=definition(h,name).split("then return s||jsonb_build_object('_hHandled',false);")[0];
  expect(predicate).toContain('if not ml_private.p3h_enabled(s) or ');
  return [...predicate.matchAll(/'(h-[a-z-]+)'/g)].map(m=>m[1]);
 });
 expect(literals).toEqual([['h-equip-draw'],['h-small'],['h-respect'],
  ['h-ren-duel','h-ren-gear','h-ren-retreat','h-ren-back','h-ren-expel'],
  ['h-link-mirror','h-link-done'],['h-circle-boundary'],['h-attract']]);
 const guard=`if (s->>'version' in ('web-v0.1.19','web-v0.1.20')) is not true
    or t->>'action' is null or t->>'action' like 'h-%' or s ? '_hHandled'
    or coalesce(t->>'actor','0') not in ('0','1','2','3')
    or coalesce(t->>'target','0') not in ('0','1','2','3') then`;
 const expected=original.replace(' s:=ml_private.p3h_gear_task(', '\n '+guard+'\n  s:=ml_private.p3h_gear_task(')
  .replace(' s:=ml_private.p3g_dual_task(', '\n end if;\n s:=ml_private.p3g_dual_task(');
 expect(candidate).toBe(expected);
});

it('preserves whole dispatch, H pending turns, ties, typed flags, handler markers and rollback',async()=>{
 const db=await database(undefined,31);
 try{
  const hp:GameState[]=[],actions:{state:GameState;cmd:Command;at:number;expected:GameState}[]=[];
  const direct:unknown[]=[];
  function act(state:GameState,body:Record<string,unknown>){
   const at=state.time+1;
   const cmd={...body,actor:state.choice?.actor??state.active,id:'task-'+actions.length,revision:state.revision} as Command;
   const r=dispatch(state,cmd,at);expect(r.ok,r.error).toBe(true);
   actions.push({state,cmd,at,expected:r.state});return r.state;
  }
  for(const init of [hFixture,dwFixture]){
   const ids=['character-048','character-015','character-025','character-031'];
   const s=init(ids);
   s.players[1].hp=3;s.players[2].hp=2;hObserveHp(s,true);
   for(const value of [3,2,1,0]){
    const x=structuredClone(s);x.players[1].hp=value;hp.push(x);
    const y=structuredClone(x);hObserveHp(y);hp.push(y);
   }
   const self=structuredClone(s);self.active=1;self.players[1].hp=1;hp.push(self);
   const typed=structuredClone(s);Object.assign(typed.stage3!.h!.lowest,{0:'false',1:null});hp.push(typed);
   const food=init(ids);give(food,0,'basic-042#01');act(food,{type:'play',card:'basic-042#01',targets:[]});
   const hit=structuredClone(s);hit.players[1].ap=0;give(hit,0,'basic-003#01');
   act(hit,{type:'play',card:'basic-003#01',targets:[1]});
   const counter=init(ids);give(counter,0,'basic-003#01');give(counter,1,'basic-004#01');
   const next=act(counter,{type:'play',card:'basic-003#01',targets:[1]});
   expect(next.choice?.kind).toBe('response');
   act(next,{type:'choose',choice:next.choice!.id,card:'basic-004#01'});
   const gear=init(['character-050',...ids.slice(1)]);
   for(const action of [null,'h-equip-draw','primitive-food']){
    for(const marker of [{},{_hHandled:null},{_hHandled:false},{_hHandled:true}]){
     direct.push({s:{...gear,...marker},t:{kind:'stage3',actor:0,action}});
    }
   }
  }
  const ddl=async()=> (await db.query(`select pg_get_functiondef(oid) def from pg_proc
   where pronamespace='ml_private'::regnamespace and proname in ('stage3_handle_task','p3h_observe_hp') order by proname`)).rows;
  const read=async(sql:string,items:unknown[])=>(await db.query<{v:GameState}>(
   'select ml_private.'+sql+' v from jsonb_array_elements($1::jsonb) with ordinality t(x,n) order by n',
   [JSON.stringify(items)])).rows.map(r=>r.v);
  const probe=async()=>({
   hp:await read('p3h_observe_hp(x)',hp),initial:await read('p3h_observe_hp(x,true)',hp),
   direct:await read("stage3_handle_task(x->'s',x->'t',1001)",direct),
   actions:await read("dispatch(x->'state',x->'cmd',(x->>'at')::double precision)->'state'",actions),
  });
  const before=await probe(),original=await ddl();
  expect(original).toHaveLength(2);
  expect(before.actions).toEqual(actions.map(a=>a.expected));
  expect(before.hp[2].stage3!.h!.pendingTurns).toEqual([1]);
  expect(before.hp[3].stage3!.h!.pendingTurns).toEqual([1]);
  expect(before.initial[2].stage3!.h!.pendingTurns).toEqual([]);
  await db.exec(await file('performance/v31/apply'));
  await db.exec(await file('performance/v31/verify'));
  expect(await probe()).toEqual(before);
  await db.exec(await file('performance/v31/rollback'));
  expect(await ddl()).toEqual(original);
  expect(await probe()).toEqual(before);
 }finally{await db.close();}
},180000);
