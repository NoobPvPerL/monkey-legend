import {dwFixture} from './p3-dadiwen-fixture';
import {afterAll,expect,it} from 'vitest';
import {readFile} from 'node:fs/promises';
import {database} from './database';
import {hFixture} from './p3-h-fixture';
import {give,equip} from './p3-fixture';
import {hObserveHp} from '../../packages/game-core/src/p3-h-state';
import {createGame,dispatch,validateState,legalSteps} from '../../packages/game-core/src/index';
import {createStage3Draft,dispatchDraft} from '../../packages/game-core/src/draft';
import {runtimeForVersion,sourceCatalogForVersion} from '../../packages/game-data/src/index';
import type {GameState,Command,Setup} from '../../packages/game-core/src/types';
import {elbowPushCells,collisionPath} from '../../packages/game-core/src/stage3-roles';
import {landingPush,stage4MovementTask} from '../../packages/game-core/src/stage4-movement';
import {stage3Task} from '../../packages/game-core/src/stage3-engine';
import {fDamage} from '../../packages/game-core/src/p3-f';
const db=await database(undefined,31);afterAll(()=>db.close());
const q=async(sql:string,args:unknown[]=[])=>((await db.query<{v:any}>(sql,args)).rows[0].v);
let serial=0;
async function go(s:GameState,body:any,ok=true,at=s.time+1){
 const cmd={id:'dw-'+(++serial),revision:s.revision,actor:s.choice?.actor??s.active,...body} as Command,ts=dispatch(s,cmd,at),sql=await q('select ml_private.dispatch($1::jsonb,$2::jsonb,$3) v',[JSON.stringify(s),JSON.stringify(cmd),at]);
 expect(ts.ok,ts.error).toBe(ok);expect(sql.ok,sql.error).toBe(ok);const diffs:string[]=[];function diff(a:any,b:any,p=''){if(a===null||b===null||typeof a!=='object'||typeof b!=='object'){if(JSON.stringify(a)!==JSON.stringify(b))diffs.push(p+': TS='+JSON.stringify(a)+' SQL='+JSON.stringify(b));return;}for(const k of new Set([...Object.keys(a),...Object.keys(b)]))diff(a[k],b[k],p+'.'+k);}diff(JSON.parse(JSON.stringify(ts.state)),sql.state);if(diffs.length)throw Error(diffs.join("\n"));if(ok)validateState(ts.state);else expect(ts.state).toEqual(s);return ts.state;
}
const together=(s:GameState)=>{s.players.forEach((p,a)=>p.cell=['r1c2','r1c3','r2c2','r2c3'][a]);return s;};
async function pass(s:GameState){for(let i=0;s.choice&&i<40;i++)s=await go(s,{type:'choose',choice:s.choice.id,accept:false,...(s.choice.count?{cards:s.players[s.choice.actor].hand.slice(0,s.choice.count)}:{})});return s;}
it('v20 adds exactly Dadiwen with unchanged191 cards, original5HP/office/family/water and new health31',async()=>{
 const d=runtimeForVersion('web-v0.1.20');expect(d.characterIds).toHaveLength(53);expect(runtimeForVersion('web-v0.1.19').characterIds).toHaveLength(52);expect(d.allCards).toEqual(runtimeForVersion('web-v0.1.19').allCards);expect(d.characters['character-008']).toMatchObject({hp:5,spawnRegion:'办公室',faction:'帝汶家族',waterNative:true});expect(await q('select public.ml_health() v')).toMatchObject({engineRevision:31,ruleVersion:'web-v0.1.20',characterDefinitions:53,dadiwenReady:true});
});
it('ordinary v20 factory and inherited H035 pre-draw birth are identical in TS/SQL',async()=>{
 for(const mode of ['ffa','team'] as const)for(const extra of ['character-048','character-035']){const setup:Setup={mode,ruleVersion:'web-v0.1.20',seed:42,seats:[0,1,2,3],first:0,characters:['character-008',extra,'character-025','character-031'] as any};expect(await q('select ml_private.create_game($1::jsonb,1000) v',[JSON.stringify(setup)])).toEqual(createGame(setup,1000));}
});
it('each survived damage event offers one optional2AP independent of points, once per paid occurrence',async()=>{
 let s=together(dwFixture());const old=s.players[1].ap;s=await go(s,{type:'skill',kind:'magma'});expect(s.choice).toMatchObject({kind:'dadiwen-ap',actor:1,paused:true});expect(s.choice!.deadline-s.time).toBe(30000);const clock=s.clock.remaining;s=await go(JSON.parse(JSON.stringify(s)),{type:'choose',choice:s.choice!.id,accept:true});expect(s.players[1].ap).toBe(old+2);expect(s.clock.remaining).toBe(clock);
 s=await go(s,{type:'skill',kind:'magma'});expect(s.choice?.kind).toBe('dadiwen-ap');s=await go(s,{type:'choose',choice:s.choice!.id,accept:true});expect(s.players[1].ap).toBe(old+4);
});
it('a single three-point loss grants2AP rather than6; shield-only and fatal damage grant none',async()=>{
 let s=dwFixture(['character-048','character-008','character-025','character-031']);s.players[1].ap=0;s.players[0].cell='r2c2';s.players[1].cell='r2c3';give(s,0,'basic-005#01');s=await go(s,{type:'play',card:'basic-005#01',targets:[1]});expect(s.players[1].hp).toBe(2);expect(s.choice?.kind).toBe('dadiwen-ap');s=await go(s,{type:'choose',choice:s.choice!.id,accept:true});expect(s.players[1].ap).toBe(2);
 s=together(dwFixture());s.players[1].shield=1;s=await go(s,{type:'skill',kind:'magma'});expect(s.choice).toBeNull();s.players[1].hp=1;s=await go(s,{type:'skill',kind:'magma'});expect(s.players[1].hp).toBe(0);expect(s.choice?.kind).not.toBe('dadiwen-ap');
});
it('decline and30-second timeout retain AP and paused clock; wrong actor/stale choice are atomic rejects',async()=>{
 let s=together(dwFixture());s=await go(s,{type:'skill',kind:'magma'});const ap=s.players[1].ap,clock=s.clock.remaining;
 await go(s,{type:'choose',actor:0,choice:s.choice!.id,accept:true},false);await go(s,{type:'choose',choice:s.choice!.id+1,accept:true},false);
 let declined=await go(s,{type:'choose',choice:s.choice!.id,accept:false});expect(declined.players[1].ap).toBe(ap);expect(declined.clock.remaining).toBe(clock);
 s=await go(s,{type:'tick'},true,s.choice!.deadline);expect(s.players[1].ap).toBe(ap);expect(s.clock.remaining).toBe(clock);
});
it('jelly true damage still offers once after HP/max loss, while the shield remains',async()=>{
 let s=dwFixture(['character-036','character-008','character-025','character-048']);s.players[0].cell='r2c2';s.players[1].cell='r2c3';s.players[1].ap=0;s.players[1].shield=2;give(s,0,'basic-004#01');s=await go(s,{type:'play',card:'basic-004#01',targets:[1]});expect(s.players[1]).toMatchObject({hp:3,maxHp:3,shield:2});expect(s.choice?.kind).toBe('dadiwen-ap');s=await go(s,{type:'choose',choice:s.choice!.id,accept:true});expect(s.players[1].ap).toBe(2);
});
it('Xiaochong intercepts gains above7 and the active seal suppresses Yuwen without suppressing strong',async()=>{
 let s=together(dwFixture(['character-052','character-008','character-043','character-025']));s.players[1].ap=6;const old=s.players[2].ap;s=await go(s,{type:'skill',kind:'magma'});s=await go(s,{type:'choose',choice:s.choice!.id,accept:true});expect(s.players[1].ap).toBe(7);expect(s.players[2].ap).toBe(old+1);
 s=together(dwFixture(['character-052','character-008','character-011','character-025']));s.players[2].cell='r1c2';s.players[0].cell='r2c4';s.players[1].cell='r1c3';give(s,0,'basic-003#01');s.players[1].ap=0;s=await go(s,{type:'play',card:'basic-003#01',targets:[1]});expect(s.choice).toBeNull();expect(elbowPushCells(s as any,0,1)).toEqual([]);
});
it('strong blocks collision and elbows even for allies, while legal non-push relocation is unaffected',async()=>{
 let s=dwFixture(['character-045','character-008','character-025','character-048']);s.players[0].cell='r2c4';s.players[1].cell='r2c5';s.players[2].cell='r4c8';s.players[3].cell='r1c1';expect(collisionPath(s as any,0,1,'right')).toEqual([]);expect(await q("select ml_private.stage3_collision_path($1::jsonb,0,1,'right') v",[JSON.stringify(s)])).toEqual([]);s.random.dice=[6];s=await go(s,{type:'move'});expect(legalSteps(s)).not.toContain('r2c5');await go(s,{type:'step',path:['r2c5']},false);
 s=dwFixture(['character-023','character-008','character-025','character-048']);s.players[0].cell='r1c2';s.players[1].cell='r1c3';s.players[1].ap=0;give(s,0,'basic-002#01');s.random.dice=[6];const from=s.players[1].cell;s=await go(s,{type:'play',card:'basic-002#01',targets:[1]});s=await pass(s);expect(s.players[1].cell).toBe(from);expect(s.players[1].hp).toBeLessThan(5);
 for(const mode of ['ffa','team'] as const){const t=dwFixture();t.mode=mode;t.players.forEach(p=>p.team='A');expect(elbowPushCells(t as any,0,1)).toEqual([]);expect(await q('select ml_private.stage3_elbow_cells($1::jsonb,0,1) v',[JSON.stringify(t)])).toEqual([]);}
});
it('Linweiye gear excludes Dadiwen without disabling other targets',async()=>{
 const s=together(dwFixture(['character-048','character-008','character-025','character-031']));equip(s,0,'basic-076#01');const tasks=landingPush(s,0);expect(tasks).toHaveLength(1);const clone=structuredClone(s);stage4MovementTask(clone,tasks[0],1001,{select:(s:any,kind:any,a:any,at:any,extra:any)=>{s.choice={kind,actor:a,...extra};}} as any);const sql=await q('select ml_private.stage4_movement_task($1::jsonb,$2::jsonb,1001) v',[JSON.stringify(s),JSON.stringify(tasks[0])]);expect(Object.keys(clone.choice!.options!)).not.toContain('1:left');expect(sql.choice.options).toEqual(clone.choice!.options!);expect(Object.keys(sql.choice.options).length).toBeGreaterThan(0);
});
it('v20 normal drafts preserve faction pools and office capacity while saved v19 drafts remain v19',async()=>{
 const rng={seed:42,dice:[],bombs:[],reshuffles:[],sortedReshuffles:false};
 for(const mode of ['ffa','team'] as const){let s=createStage3Draft(mode,rng,1000,'web-v0.1.20');expect(await q('select ml_private.stage4_create_draft($1,$2::jsonb,1000) v',[mode,JSON.stringify(rng)])).toEqual(s);for(let i=0;i<4;i++){const cmd={id:'dw-pick-'+i,revision:s.revision,actor:s.offer!.actor,type:'pick' as const,offer:s.offer!.id,character:s.offer!.candidates[0]},ts=dispatchDraft(s,cmd,1001+i);expect(await q('select ml_private.dispatch_draft($1::jsonb,$2::jsonb,$3) v',[JSON.stringify(s),JSON.stringify(cmd),1001+i])).toEqual(ts);s=ts.state;}}
 const s=createStage3Draft('ffa',rng,1000,'web-v0.1.20');const office=runtimeForVersion(s.catalogVersion).characterIds.filter(id=>sourceCatalogForVersion(s.catalogVersion).characters[id].spawnRegion==='办公室');const selected=office.filter(id=>id!=='character-008').slice(0,2);expect(await q('select ml_private.p3d_spawn_pool($1::jsonb,$2::jsonb) v',[JSON.stringify({...s,selected}),JSON.stringify(['character-008','character-035'])])).toEqual(['character-035']);
 expect(()=>createGame({mode:'ffa',ruleVersion:'web-v0.1.20',seed:42,seats:[0,1,2,3],characters:['character-008',...selected,'character-048'] as any},1000)).toThrow('出生地区空格不足');
 for(let n=1;n<=19;n++){const old=createGame({mode:'ffa',ruleVersion:`web-v0.1.${n}` as any,seed:42,seats:[0,1,2,3],first:0},1000);await go(old,{type:'tick'});}
});
for(const origin of ['environment','self','two-events'] as const)it(`Yuwen actual damage chain ${origin} with saved mid-choice continuation`,async()=>{
 let s=dwFixture(['character-008','character-048','character-025','character-031']);
 const hit={target:0,amount:1,source:origin==='environment'?null:0,category:origin==='environment'?'environment' as const:'response' as const};
 s.queue=fDamage(s,origin==='two-events'?[hit,hit]:[hit],origin==='environment');s.phase='choice';s.choice={id:++s.choiceSerial,actor:0,kind:'draw-start',paused:true,deadline:s.time+30000};
 s=await go(s,{type:'choose',choice:s.choice.id,accept:false});const before=s.players[0].ap;let count=0;
 while(s.choice?.kind==='dadiwen-ap'){s=await go(JSON.parse(JSON.stringify(s)),{type:'choose',choice:s.choice.id,accept:true});count++;}
 expect(count).toBe(origin==='two-events'?2:1);expect(s.players[0].ap).toBe(before+count*2);
});
it('strong permits position exchange and other forced movement rather than freezing every relocation',async()=>{
 let s=dwFixture(['character-048','character-008','character-025','character-031']);give(s,0,'basic-016#01');const cells=s.players.slice(0,2).map(p=>p.cell);s=await go(s,{type:'play',card:'basic-016#01',targets:[1]});s=await pass(s);expect(s.players[0].cell).toBe(cells[1]);expect(s.players[1].cell).toBe(cells[0]);
 s=dwFixture(['character-022','character-008','character-025','character-031']);const from=s.players[1].cell;s=await go(s,{type:'skill',kind:'dog',target:1,direction:'up'});expect(s.players[1].cell).not.toBe(from);
});
