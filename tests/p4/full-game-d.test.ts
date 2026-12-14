import {p4DActions} from '../../packages/game-core/src/p4-d';
import {runtimeForVersion} from '../../packages/game-data/src/index';
import {P4_D_RULE_VERSION as ruleVersion} from '../../packages/game-data/src/p4-courses';
import {mkdir,writeFile} from 'node:fs/promises';
import {deepStrictEqual} from 'node:assert/strict';
import {join} from 'node:path';
import {afterAll,describe,expect,it} from 'vitest';
import {database} from '../p2/database';
import {createGame,dispatch,validateState,legalSteps} from '../../packages/game-core/src/index';
import type {Command,GameState,Setup} from '../../packages/game-core/src/types';
import {p4CActions} from '../../packages/game-core/src/p4-c';
import {p4BActions} from '../../packages/game-core/src/p4-b';
import {p4Actions} from '../../packages/game-core/src/p4-courses';
import {boardWater} from '../../packages/game-core/src/stage4-board';
import {gPrimeActive} from '../../packages/game-core/src/p3-g-cards';
import {stage3Actions} from '../../packages/game-core/src/stage3-engine';
import {stage4Actions} from '../../packages/game-core/src/stage4-view';

const db=await database(undefined,35);
afterAll(()=>db.close());
const evidenceRoot=process.env.P4_D_FULLGAME_ARTIFACTS??join('artifacts/p4/d','full-games-'+new Date().toISOString().replaceAll(/[:.]/g,'-'));
await mkdir(evidenceRoot,{recursive:true});
const reload=(s:GameState):GameState=>JSON.parse(JSON.stringify(s));
const cases:{seed:number;characters:Setup['characters'];others:NonNullable<Setup['courses']>}[]=[
 {seed:42,characters:['character-001','character-015','character-039','character-021'],others:['course-004','course-006']},
 {seed:1201,characters:['character-011','character-015','character-039','character-021'],others:['course-003','course-002']},
 {seed:1202,characters:['character-030','character-019','character-025','character-042'],others:['course-005','course-001']},
 {seed:1204,characters:['character-034','character-030','character-011','character-039'],others:['course-004','course-006']},
 {seed:1206,characters:['character-035','character-036','character-016','character-024'],others:['course-003','course-002']},
 {seed:1210,characters:['character-050','character-011','character-021','character-034'],others:['course-005','course-001']},
];

// Keep the C runner's deterministic choices and deck policy, never edit a live state.
function choice(s:GameState):Record<string,unknown>{
 const c=s.choice!,p=s.players[c.actor],base={type:'choose',choice:c.id};
 if(c.kind==='course-leave')return {...base,accept:true};
 if(c.kind==='course-run')return {...base,cell:c.cells?.at(-1)??null};
 if(c.kind==='course-rescue')return {...base,accept:true,target:c.source};
 if(c.kind==='course-refresh')return {...base,accept:true};
 if(c.kind==='dadiwen-ap')return {...base,accept:true};
 if(c.kind==='h-equip-draw')return {...base,accept:true};
 if(c.kind==='h-small')return {...base,accept:true};
 if(c.kind==='h-ren-retreat')return {...base,option:(c.data as {options:string[]}).options.includes('both')?'both':'pass'};
 if(c.kind==='h-birth'||c.kind==='h-respect')return {...base,cell:c.cells?.[0]??null};
 if(c.kind==='h-ren-back'||c.kind==='h-ren-expel')return {...base,cell:c.cells?.[0]??null};
 if(c.kind==='h-ren-gear')return {...base,card:c.cards![0]};
 if(c.kind==='h-cooperate')return {...base,cards:[...p.hand].sort().slice(0,c.count)};
 if(c.kind==='h-circle-pay')return {...base,accept:p.ap>=1};
 if(c.kind==='h-reroll'||c.kind==='h-six')return {...base,accept:true};
 if(c.kind==='h-attract')return {...base,cell:c.cells![0]};
 if(c.kind==='g-program')return {...base,accept:true};
 if(c.kind==='g-math')return {...base,option:'6'};
 if(c.kind==='g-white-eye')return {...base,targets:c.targets!.slice(0,2)};
 if(['g-counter','g-invisible','g-haki'].includes(c.kind))return {...base,accept:true};
 if(c.kind==='g-food')return {...base,accept:p.hp<p.maxHp};
 if(['g-discard','f-discard','encourage-discard','discard','water-discard','xiao-overflow'].includes(c.kind))return {...base,cards:[...p.hand].sort().slice(0,c.count)};
 if(['response','forced-card','board-tax'].includes(c.kind))return {...base,...(c.kind==='board-tax'&&(c.data as {mode:string}).mode==='desert'&&p.ap>0?{action:'ap'}:{card:c.cards?.[0]??null})};
 if(c.kind==='move-consent'||c.kind==='primitive-food'||c.kind==='encourage')return {...base,accept:true};
 if(c.kind==='f-tenacity')return {...base,option:String(Math.min(1,c.count??0))};
 if(c.kind==='f-target')return {...base,target:c.targets![0]};
 if(['f-self-harm','f-bccb','f-sting'].includes(c.kind))return {...base,accept:true};
 if(c.kind==='card-counter')return base;
 if(c.kind==='board-guess')return {...base,guess:(s.round%6)+1};
 if(c.kind==='board-path'||c.kind==='gear-push')return {...base,option:Object.keys(c.options!)[0]};
 if(['egg-move','force-step','teleport','board-cell','board-return','native-shore','gear-plant','gear-react','elbow-push'].includes(c.kind))return {...base,cell:c.cells?.[0]??null};
 if(c.kind==='west-carry')return base;
 if(c.kind==='gear-loss')return {...base,...(c.targets?.length?{target:c.targets[0]}:c.cells?.length?{cell:c.cells[0]}:{accept:true})};
 if(c.kind==='east-start')return {...base,action:'draw',target:c.targets![0]};
 if(c.kind==='xie-ledger')return {...base,target:c.targets![0]};
 if(c.kind==='revival-confirm')return {...base,accept:p.ap>=((c.data as {cost?:number}).cost??0)};
 if(['gear-cloak','gear-reflect','gear-terrain','draw-start','draw-end'].includes(c.kind))return {...base,accept:true};
 if(c.kind==='gear-chalk')return {...base,accept:p.ap>=1};
 return {...base,accept:false};
}


for(const mode of ['ffa','team'] as const)describe(`P4 D ${mode} coverage`,()=>{
 const games:{seed:number;commute:number;bath:number}[]=[];
 afterAll(async()=>{
  const commute=games.reduce((n,g)=>n+g.commute,0),bath=games.reduce((n,g)=>n+g.bath,0);
  await writeFile(join(evidenceRoot,`matrix-${mode}.json`),JSON.stringify({mode,games,commute,bath},null,2)+'\n');
  // A holder may die before their first turn or find no legal academy cell.
  // Gate actual use across the mode, never force a setup or replace a seed.
  expect(commute).toBeGreaterThan(0);
  expect(bath).toBeGreaterThan(0);
 });
 for(const {seed,characters,others} of cases)it(`D normal factory ${mode} seed${seed}: reload and compare every command through settlement`,async()=>{
  const setup:Setup={mode,ruleVersion,seed,seats:[0,1,2,3],first:seed%4,courses:['course-007','course-008',...others],characters};
  expect(ruleVersion).toBe('web-v0.1.24');
  const data=runtimeForVersion(ruleVersion);
  expect(Object.keys(data.cards)).toHaveLength(76);
  expect(data.allCards).toHaveLength(191);
  expect(new Set(data.allCards).size).toBe(191);
  expect(data.characterIds).toHaveLength(53);
  const file=join(evidenceRoot,`full-game-${mode}-${seed}`);
  const coverage:Record<string,number>={};
  const count=(key:string)=>{coverage[key]=(coverage[key]??0)+1;};
  const blockers:{seat:number;revision:number;kind:string;ap:number;cell:string;reason:string}[]=[];
  const steps:{cmd:Command;at:number}[]=[];
  let tsState=reload(createGame(setup,1000));
  let dbState=(await db.query<{v:GameState}>('select ml_private.create_game($1::jsonb,1000) v',[JSON.stringify(setup)])).rows[0].v;
  let last:unknown;
  function verify(){
   deepStrictEqual(tsState,dbState);
   expect(tsState.version).toBe(ruleVersion);
   // validateState compares deck, discard, resolving cards, hands and physical
   // equipment (including G split pieces) against the exact runtime entity set.
   validateState(tsState);
  }
  async function step(before:GameState,body:Record<string,unknown>){
   const at=before.time+1;
   const cmd={id:`d-${mode}-${seed}-${steps.length+1}`,revision:before.revision,actor:before.choice?.actor??before.active,...body} as Command;
   steps.push({cmd,at});
   const ts=dispatch(before,cmd,at);
   last={before,cmd,at,ts};
   // Keep two independent save histories. Never substitute TS output as the next SQL input.
   const sql=(await db.query<{v:{ok:boolean;error?:string;state:GameState}}>('select ml_private.dispatch($1::jsonb,$2::jsonb,$3) v',[JSON.stringify(dbState),JSON.stringify(cmd),at])).rows[0].v;
   last={before,cmd,at,ts,sql};
   expect(ts.ok,JSON.stringify(cmd)+': TS '+ts.error+' SQL '+sql.error).toBe(true);
   expect(sql.ok,JSON.stringify(cmd)+': SQL '+sql.error).toBe(true);
   tsState=reload(ts.state);
   dbState=reload(sql.state);
   verify();
   count('command:'+cmd.type);
   if(before.choice)count(before.choice.kind);
   if(cmd.type==='course'||cmd.type==='skill')count(cmd.type+':'+cmd.kind);
   return tsState;
  }
  try{
   verify();
   expect(tsState.p4?.courses).toEqual(setup.courses);
   let s=tsState;
   let currentTurn=-1,plays=0,commands=0;
   while(!s.result&&commands++<1200){
    if(s.stage3!.turn!==currentTurn){currentTurn=s.stage3!.turn;plays=0;}
    if(s.choice){s=await step(s,choice(s));continue;}
    if(s.phase==='moving'){
     const cells=legalSteps(s);
     const occupied=s.players.some(p=>p.seat!==s.active&&p.hp>0&&!s.stage4!.offMap[p.seat]&&p.cell===s.players[s.active].cell);
     s=await step(s,cells.length&&(occupied||s.movement!.path.length<3)?{type:'step',path:[cells[(seed+commands)%cells.length]]}:{type:'stop'});
     continue;
    }
    if(s.stage4!.offMap[s.active]){s=await step(s,{type:'end'});continue;}
    const da=p4DActions(s,s.active);
    if(s.active===0||s.active===1){
     const kind=s.active===0?'commute':'bath';
     if(!da[kind].available)blockers.push({seat:s.active,revision:s.revision,kind,ap:s.players[s.active].ap,cell:s.players[s.active].cell,reason:da[kind].reason});
    }
    if(da.commute.available){s=await step(s,{type:'course',kind:'commute',cell:da.commute.cells[0]});continue;}
    if(da.bath.available){s=await step(s,{type:'course',kind:'bath'});continue;}
    const ca=p4CActions(s,s.active);
    if(ca.medicine.available){s=await step(s,{type:'course',kind:'medicine',...(ca.medicine.targets.length?{target:ca.medicine.targets[0]}:{})});continue;}
    const buffs=p4BActions(s,s.active);
    if(buffs.rage.available){s=await step(s,{type:'course',kind:'rage'});continue;}
    if(buffs.military.available){s=await step(s,{type:'course',kind:'military'});continue;}
    const course=p4Actions(s,s.active).execute;
    if(course.available){s=await step(s,{type:'course',kind:'execute',target:course.targets[0]});continue;}
    const a=stage4Actions(s,s.active),p=s.players[s.active];
    let chosen:Record<string,unknown>|null=null;
    const f=stage3Actions(s,s.active);
    if(f.ren?.available){s=await step(s,{type:'skill',kind:'ren',target:f.ren.targets[0]});continue;}
    if(f.cooperate?.available){s=await step(s,{type:'skill',kind:'cooperate',target:f.cooperate.targets[0],cards:[p.hand[0]]});continue;}
    if(f.circle?.available){s=await step(s,{type:'skill',kind:'circle'});continue;}
    if(f.freeze?.available){s=await step(s,{type:'skill',kind:'freeze',target:f.freeze.targets[0]});continue;}
    if(f.execute?.available&&f.execute.targets.length&&p.hand.length){s=await step(s,{type:'skill',kind:'execute',card:p.hand[0],target:f.execute.targets[0]});continue;}
    if(p.character==='character-025'&&p.hp<p.maxHp&&p.ap>=3){s=await step(s,{type:'skill',kind:'mayi'});continue;}
    if(plays<4){const rotated=[...p.hand].sort().map((_,i,all)=>all[(i+seed+commands)%all.length]);
     for(const card of rotated){
      const info=a.cards[card],id=card.split('#')[0];
      if(['basic-063','basic-064'].includes(id)&&boardWater(s,p.cell,p.seat))continue;
      if(!info.playable||!info.allowed||info.blocked||id==='basic-017'||info.targeted&&info.targets.length===0||info.equipment&&!info.equipment.allowed)continue;
      if(info.needsQuote){chosen={type:'skill',kind:'quote-cost',card};break;}
      const cost=info.costKind==='variable'?Math.min(2,p.ap-(gPrimeActive(s,p.seat)?1:0)):info.cost!;
      if(info.costKind==='variable'&&cost<1||p.ap<Math.max(0,cost+(info.costKind==='variable'&&gPrimeActive(s,p.seat)?1:0)))continue;
      const targets=info.targeted?info.targets.slice(0,1):[],body:Record<string,unknown>={type:'play',card,targets,northGroup:'others'};
      if(info.region)body.region=a.regions[(seed+commands)%a.regions.length];if(info.costKind==='variable')body.x=cost;
      if(info.equipment&&gPrimeActive(s,p.seat))body.replacements=info.equipment.cards;else if(info.equipment?.required)body.replacement=info.equipment.cards[0];
      if(id==='basic-073'){if(!a.copyMounts.length)continue;body.copy=a.copyMounts[(seed+commands)%a.copyMounts.length].card;}
      if(id==='basic-024'){
       const items=Object.keys(a.stealEquipment[targets[0]]??{}).filter(c=>!c.includes('~g')||a.stealEquipment[targets[0]][c].allowed);
       if(items.length&&commands%2===0){
        body.take='equipment';body.item=items[0];
        const options=a.stealEquipment[targets[0]][items[0]];
        if(options.allowed&&options.required)body.replacement=options.cards[0];
       }else body.take='hand';
      }
      if(info.elbow){const directions=Object.keys(info.pushes[targets[0]]??{});if(directions.length)body.direction=directions[0];}
      chosen=body;plays++;break;
     }
    }
    if(chosen){s=await step(s,chosen);continue;}
    if(!f.movementBlocked&&!p.moved&&commands%3===0&&!s.stage4!.tongBlocked[p.seat]&&!s.stage3!.horseLocks.length&&p.ap>=1){
     s=await step(s,{type:'move',...(p.character==='character-035'?{cell:f.leap!.cells[0]}:f.cube?.face===6?{cell:f.cube.teleportCells[0]}:{})});
     continue;
    }
    s=await step(s,{type:'end'});
   }
   expect(commands).toBeLessThan(1200);expect(s.result).not.toBeNull();expect(s.resolving).toEqual([]);expect(s.choice).toBeNull();expect(s.cardStack!.stack).toEqual([]);validateState(s);

   expect(s.phase).toBe('over');
   expect(s.queue).toEqual([]);
   expect(commands).toBe(steps.length);
   const commute=coverage['course:commute']??0,bath=coverage['course:bath']??0;
   games.push({seed,commute,bath});
   const holders=s.players.slice(0,2).map(p=>({seat:p.seat,starts:s.stage3!.starts[p.seat],eliminated:p.eliminated}));
   await writeFile(file+'.json',JSON.stringify({
    scope:'D v24/035 isolated PGlite, normal createGame, no arranged state',
    setup,commands,rounds:s.round,result:s.result,events:s.events.length,
    cardDefinitions:76,entities:191,comparedIncludingInitial:steps.length+1,coverage,holders,blockers,steps
   },null,2)+'\n');
  }catch(error){
  await writeFile(file+'-failure.json',JSON.stringify({setup,steps,last,tsState,dbState,error:String(error)},null,2)+'\n');
  throw error;
  }
 },120000);
});
