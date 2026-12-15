const evidenceRoot=process.env.P4_RECHECK_ARTIFACTS??'artifacts/p4/a';
import {afterAll,expect,it} from 'vitest';
import {database} from '../p2/database';
import {fixture as oldFixture,give,equip} from '../p2/p3-fixture';
import {createGame,dispatch,validateState,publicView} from '../../packages/game-core/src/index';
import {createStage3Draft,dispatchDraft,draftView} from '../../packages/game-core/src/draft';
import {p4Initialize,p4EnvironmentAmount,p4HandLimit,halfCeil,p4Deaths,p4Restore} from '../../packages/game-core/src/p4-policy';
import {p4Actions} from '../../packages/game-core/src/p4-courses';
import {runtimeForVersion} from '../../packages/game-data/src/index';
import type {GameState,Command,Setup} from '../../packages/game-core/src/types';
import {writeFile} from 'node:fs/promises';
const db=await database(undefined,32);afterAll(()=>db.close());
const q=async(sql:string,args:unknown[]=[])=>{try{return (await db.query<{v:any}>(sql,args)).rows[0].v;}catch(e:any){throw Error(e.message+' '+e.where);}};
let serial=0;
function fixture(ids=['character-048','character-008','character-025','character-031'],courses:(string|null)[]=['course-001','course-005',null,null]){const s=oldFixture('web-v0.1.21',ids);p4Initialize(s,courses);validateState(s);return s;}
async function go(s:GameState,body:any,ok=true,at=s.time+1){const cmd={id:'p4a-'+(++serial),revision:s.revision,actor:s.choice?.actor??s.active,...body} as Command,ts=dispatch(s,cmd,at),sql=await q('select ml_private.dispatch($1::jsonb,$2::jsonb,$3) v',[JSON.stringify(s),JSON.stringify(cmd),at]);
 const differences:string[]=[];function diff(a:any,b:any,p=''){if(JSON.stringify(a)===JSON.stringify(b))return;if(a&&b&&typeof a==='object'&&typeof b==='object'){for(const k of new Set([...Object.keys(a),...Object.keys(b)]))diff(a[k],b[k],p+'.'+k);}else differences.push(p+': TS='+JSON.stringify(a)+' SQL='+JSON.stringify(b));}diff(JSON.parse(JSON.stringify(ts.state)),sql.state);
 if(ts.ok!==ok||sql.ok!==ok||differences.length){await writeFile(evidenceRoot+'/last-contract-failure.json',JSON.stringify({state:s,cmd,at,ts,sql,differences},null,2));throw Error('TS '+ts.ok+' '+ts.error+' / SQL '+sql.ok+' '+sql.error+'\n'+differences.slice(0,20).join('\n'));}if(ok)validateState(ts.state);else expect(ts.state).toEqual(s);return ts.state;
}
it('v21 ordinary factory applies two nonphysical courses with53 roles and exact191 basic entities',async()=>{
 expect(runtimeForVersion('web-v0.1.21').allCards).toEqual(runtimeForVersion('web-v0.1.20').allCards);expect(runtimeForVersion('web-v0.1.21').characterIds).toHaveLength(53);
 for(const mode of ['ffa','team'] as const)for(const special of ['character-048','character-035','character-019']){const setup:Setup={mode,ruleVersion:'web-v0.1.21',seed:42,seats:[0,1,2,3],first:0,characters:['character-008',special as any,'character-025','character-031'],courses:['course-001','course-005','course-005',null]},ts=createGame(setup,1000),sql=await q('select ml_private.create_game($1::jsonb,1000) v',[JSON.stringify(setup)]);expect(sql).toEqual(ts);expect(ts.players[2].maxHp).toBe(runtimeForVersion(ts.version).characters['character-025'].hp+1);}
});
it('all eight role/course picks, private views, timeoutnone and no extra RNG consumption matchSQL',async()=>{
 const rng={seed:42,dice:[],bombs:[],reshuffles:[],sortedReshuffles:false};for(const mode of ['ffa','team'] as const){let s=createStage3Draft(mode,rng,1000,'web-v0.1.21');expect(await q('select ml_private.stage4_create_draft($1,$2::jsonb,1000) v',[mode,JSON.stringify(rng)])).toEqual(s);
 for(let i=0;i<8;i++){const cmd={id:'coursepick'+i,revision:s.revision,actor:s.offer!.actor,type:'pick' as const,offer:s.offer!.id,character:i<4?s.offer!.candidates[0]:['course-001','course-005','none','course-005'][i-4]},ts=dispatchDraft(s,cmd,1001+i);const sql=await q('select ml_private.dispatch_draft($1::jsonb,$2::jsonb,$3) v',[JSON.stringify(s),JSON.stringify(cmd),1001+i]);expect(ts.ok,ts.error).toBe(true);expect(sql).toEqual(ts);s=ts.state;for(const v of [null,0,1,2,3])expect(await q('select ml_private.draft_view($1::jsonb,$2) v',[JSON.stringify(s),v])).toEqual(draftView(s,v));if(i===3){expect(s.status).toBe('courses');const before=structuredClone(s.random),c={id:'timeout-course',revision:s.revision,actor:0,type:'tick' as const},at=s.offer!.deadline;const t=dispatchDraft(s,c,at);expect(await q('select ml_private.dispatch_draft($1::jsonb,$2::jsonb,$3) v',[JSON.stringify(s),JSON.stringify(c),at])).toEqual(t);expect(t.state.random).toEqual(before);}}
 expect(s.status).toBe('complete');expect(s.courses!.selected.filter(Boolean)).toHaveLength(3);}
});
it('execute pays2 bypasses shield, permanently eliminates, supports teammate, then decline/cooldown and refresh',async()=>{
 let s=fixture();s.players[1].hp=3;s.players[1].shield=2;const ap=s.players[0].ap;s.random.dice=[1];s=await go(s,{type:'course',kind:'execute',target:1});expect(s.players[0].ap).toBe(ap-2);expect(s.players[1]).toMatchObject({hp:0,ap:0,shield:0});expect(s.stage3!.deathTurns[1]).toBe(-1);expect(s.choice?.kind).toBe('course-refresh');expect(s.choice!.deadline-s.time).toBe(30000);expect(s.players[1].maxHp).toBe(5);const paused=s.clock.remaining;
 const declined=await go(s,{type:'choose',choice:s.choice!.id,accept:false});expect(declined.clock.remaining).toBe(paused);expect(p4Actions(declined,0).execute.remaining).toBe(2);
 s=await go(s,{type:'choose',choice:s.choice!.id,accept:true});expect(s.p4!.executeReadyAt[0]).toBe(0);expect(s.clock.remaining).toBe(paused);s.players[2].hp=1;s=await go(s,{type:'course',kind:'execute',target:2});expect(s.players[0].ap).toBe(ap-4);
});
it('execute forbids infinite monkey5, Mei, Xiebro, fullHP, self and active seal; reject is atomic',async()=>{
 for(const id of ['character-019','character-026','character-044']){const s=fixture(['character-048',id,'character-025','character-031']);s.players[1].hp=1;await go(s,{type:'course',kind:'execute',target:1},false);}
 const s=fixture();await go(s,{type:'course',kind:'execute',target:1},false);await go(s,{type:'course',kind:'execute',target:0},false);s.players[1].hp=1;await go(s,{type:'course',kind:'execute',target:1,cost:0},false);await go(s,{type:'course',kind:'execute',target:1.5},false);
 const sealed=fixture(['character-048','character-008','character-011','character-031']);sealed.players[1].hp=1;sealed.players[2].cell=sealed.players[0].cell;await go(sealed,{type:'course',kind:'execute',target:1},false);
});
it('half HP/max/shield publicviews and handfloor preserve oldversions; merit halfceil exact',async()=>{
 let s=fixture();s.players[1].hp=2.5;s.players[1].shield=0.5;validateState(s);expect(p4HandLimit(s,1)).toBe(3);expect(p4EnvironmentAmount(s,1,1)).toBe(0.5);expect(halfCeil(0.5,1,2)).toBe(0.5);
 s=await go(s,{type:'tick'});for(const a of [0,1,2,3]){const {actions,...view}=await q('select ml_private.public_view($1::jsonb,$2) v',[JSON.stringify(s),a]);expect(view).toEqual(JSON.parse(JSON.stringify(publicView(s,a))));}
 for(let n=1;n<=20;n++){const old=createGame({mode:'ffa',ruleVersion:`web-v0.1.${n}` as any,seed:42,seats:[0,1,2,3],first:0},1000);await go(old,{type:'tick'});}
});
it('merit removes/restores max bonus once across ordinary death/revival without cooldown reset',async()=>{const s=fixture();const max=s.players[1].maxHp;s.p4!.executeReadyAt[1]=9;s.players[1].hp=0;p4Deaths(s);expect(s.players[1].maxHp).toBe(max-1);p4Deaths(s);expect(s.players[1].maxHp).toBe(max-1);s.players[1].hp=1;p4Restore(s,1);p4Restore(s,1);expect(s.players[1].maxHp).toBe(max);expect(s.p4!.executeReadyAt[1]).toBe(9);expect(await q('select ml_p4a.p4a_restore($1::jsonb,1) v',[JSON.stringify(s)])).toEqual(s);});
import {fDamage} from '../../packages/game-core/src/p3-f';
import {classicEnvironmentHits} from '../../packages/game-core/src/classic';
import {gainAp,revivalCells,reviveResourcePlayer} from '../../packages/game-core/src/stage3-resources';
async function hit(s:GameState,target:number,amount:number,source:number|null=null,environment=false){s.queue=fDamage(s,[{target,amount,source,category:environment?'environment':'response'}],environment);s.phase='choice';s.choice={id:++s.choiceSerial,actor:0,kind:'draw-start',deadline:s.time+30000,paused:true};return go(s,{type:'choose',choice:s.choice.id,accept:false});}
async function drain(s:GameState){for(let i=0;s.choice&&i<40;i++)s=await go(s,{type:'choose',choice:s.choice.id,accept:false,...(s.choice.count?{cards:s.players[s.choice.actor].hand.slice(0,s.choice.count)}:{}),...(s.choice.kind==='f-tenacity'?{option:'0'}:{})});return s;}
it('half environment generated after exposure, shield0.5, tenacity0.5 and no zero leakage',async()=>{
 let s=fixture(['character-048','character-051','character-025','character-031']);s.players[1].hp=2.5;s=await hit(s,1,0.5,null,true);expect(s.choice).toMatchObject({kind:'f-tenacity',count:0.5});s=await go(s,{type:'choose',choice:s.choice!.id,option:'0.5'});expect(s.players[1]).toMatchObject({hp:2.5,maxHp:4.5});
 s=fixture();s.players[1].shield=0.5;s=await hit(s,1,0.5,null,true);expect(s.players[1]).toMatchObject({hp:5,shield:0});expect(s.choice).toBeNull();
 s=fixture();s.classic!.poison=['教师办公区'];const ts=structuredClone(s),hits=classicEnvironmentHits(ts);const sql=await q('select ml_p4a.classic_environment($1::jsonb) v',[JSON.stringify(s)]);expect(sql._hits).toEqual(hits);delete sql._hits;expect(sql).toEqual(ts);
});
it('half jelly HP/max loss, monkey16 wounds, uncapped5 and actual loss stats remain exact',async()=>{
 let s=fixture(['character-036','character-008','character-025','character-031']);s.players[1].shield=2;const before=s.players[1].hp,max=s.players[1].maxHp;s=await hit(s,1,0.5,0);expect(s.players[1]).toMatchObject({hp:before-0.5,maxHp:max-0.5,shield:2});expect(s.players[0].damage).toBe(0.5);s=await drain(s);
 s=fixture(['character-017','character-019','character-025','character-031']);s.players[1].hp=3.5;s=await hit(s,1,0.5,0);expect(s.stage3!.f!.wounds[1]).toBe(0.5);expect(s.stage3!.f!.unlimitedCeil[1]).toBe(3);expect(s.players[1].maxHp).toBe(2);
 s=fixture(['character-048','character-032','character-025','character-031']);const ap=s.players[1].ap;s=await hit(s,1,0.5,0);expect(s.players[1].ap).toBe(ap+1);expect(Number.isInteger(s.players[1].ap)).toBe(true);
});
it('half actual loss mirrors through cooperation and discard uses floorHP plus course',async()=>{
 let s=fixture(['character-030','character-048','character-025','character-031'],[null,'course-005',null,null]);s.stage3!.h!.cooperation={used:[true,false,false,false],serial:1,muted:false,pending:null,links:[{actor:0,target:1,untilEnd:2}]};s=await hit(s,1,0.5,2);expect(s.players[0].hp).toBe(runtimeForVersion(s.version).characters['character-030'].hp-0.5);expect(s.players[1].hp).toBe(runtimeForVersion(s.version).characters['character-048'].hp-0.5);
 s=fixture(['character-048','character-008','character-025','character-031'],['course-005',null,null,null]);s.players[0].hp=2.5;for(const c of s.deck.slice(0,5))give(s,0,c);s=await go(s,{type:'end'});expect(s.choice).toMatchObject({kind:'discard',actor:0,count:2});
});
it('course costJJ, teammate elimination, expired refresh, personal-start cooldown and ordinary revival eligibility',async()=>{
 let s=fixture();s.mode='team';s.players.forEach((p,a)=>p.team=a<2?'A':'B');s.players[1].hp=1;s.stage3!.jjFree[0]=true;const ap=s.players[0].ap;s=await go(s,{type:'course',kind:'execute',target:1});expect(s.players[0].ap).toBe(ap);expect(s.players[0].kills).toBe(0);expect(revivalCells(s as any,1,false)).toEqual([]);s=await go(s,{type:'tick'},true,s.choice!.deadline);expect(s.p4!.executeReadyAt[0]).toBe(s.stage3!.starts[0]+2);s.stage3!.starts[0]++;expect(p4Actions(s,0).execute.remaining).toBe(1);s.stage3!.starts[0]++;expect(p4Actions(s,0).execute.remaining).toBe(0);
 s=fixture();s.players[1].hp=0.5;s=await hit(s,1,1,0);s=await drain(s);expect(s.players[1].maxHp).toBe(5);s.stage3!.turn+=8;const cells=revivalCells(s as any,1,true);expect(cells.length).toBeGreaterThan(0);const ts=structuredClone(s);reviveResourcePlayer(ts as any,1,cells[0],true);expect(await q('select ml_p4a.stage3_revive($1::jsonb,1,$2,true) v',[JSON.stringify(s),cells[0]])).toEqual(ts);expect(ts.players[1].maxHp).toBe(6);
});
it('merit AP collectionline8, integral AP, public private split and 0.25 health rejects',async()=>{
 const s=fixture(['character-048','character-008','character-043','character-031']);s.players[1].ap=7;const ts=structuredClone(s),gain=gainAp(ts as any,1,2);const sql=await q('select ml_p4a.stage3_gain_ap($1::jsonb,1,2) v',[JSON.stringify(s)]);expect(sql._gain).toEqual(gain);delete sql._gain;expect(sql).toEqual(ts);expect(ts.players[1].ap).toBe(8);expect(ts.players[2].ap).toBe(21);
 const bad=structuredClone(s);bad.players[1].hp=0.25;expect(()=>validateState(bad)).toThrow();expect(await q('select ml_p4a.p4a_valid($1::jsonb) v',[JSON.stringify(bad)])).toBe(false);
});
it('P4 inherited mount replacement carries both Huangchong pieces through the frozen delegate',async()=>{let s=fixture(['character-021','character-003','character-025','character-024']);give(s,0,'basic-064#01');give(s,0,'basic-071#02');s=await go(s,{type:'play',card:'basic-064#01',targets:[]});s=await drain(s);const pieces=[...s.stage3!.equipment[0]];expect(pieces).toHaveLength(2);s=await go(s,{type:'play',card:'basic-071#02',targets:[],replacements:pieces});s=await drain(s);expect(s.stage3!.equipment[0]).toEqual(['basic-071#02~g1','basic-071#02~g2']);expect(s.discard).toContain('basic-064#01');});
