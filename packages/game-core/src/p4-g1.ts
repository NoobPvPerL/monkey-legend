import {hasP4G4Rules} from '../../game-data/src/p4-gods';
import {g3OctopusWet,g3EffectiveDraw} from './p4-g3-state';
import type {BoardState} from './stage4-board';
import {g2Protected} from './p4-g2-state';
import {hasP4G1Rules,isP4G1God,isP4PlayableGod} from '../../game-data/src/p4-gods';
import {runtimeForVersion,mapForVersion} from '../../game-data/src/index';
import type {P4AState} from './p4-policy';

import {g0SpawnBegin,g0SpawnCells,g0SpawnPick} from './p4-g0-spawn';
import type {G0SpawnState} from './p4-g0-spawn';
import {g0Settle,g0Subject} from './p4-g0';
import {onBoard} from './stage4-board';
import {gainAp} from './stage3-resources';
import type {ResourceState} from './stage3-resources';
import type {GameState,Command} from './types';
import type {Stage3Ports} from './stage3-engine';
import {roleEffectAllowed} from './character-effects';

// Tags belong to the submitted identity, not a translated title, owner or discarded cost.
export function g1Banned(s:{version?:string;p4?:P4AState}&Partial<BoardState>,actor:number,definition:string):boolean {
 if(!hasP4G1Rules(s.version)||g3OctopusWet(s,actor))return false;
 const tags=runtimeForVersion(s.version!).cardTags[definition.split('#')[0]]??[];
 return s.p4!.g1!.banned[actor].some(tag=>tags.includes(tag));
}

const inheritance={'god-006':'帝汶','god-009':'外星','god-010':'搏击操'} as const;
const tagNames:string[]=Object.values(inheritance);
const need=(v:unknown,m:string)=>{if(!v)throw Error(m);};

// G0's isolated placement helper owns eligibility, map ordering and the RNG.
// Persist just the normal choice; never store two independently ticking windows.
export function g1BirthBegin(s:GameState,now:number,p:Stage3Ports):boolean {
 if(!hasP4G1Rules(s.version)||!s.players.some(q=>q.godState&&q.cell===''))return false;
 const placement:G0SpawnState={...s};
 g0SpawnBegin(placement,now);
 const a=placement.godSpawn!.actor;
 p.select(s,'god-birth',a,now,{cells:g0SpawnCells(s,a)});
 return true;
}
export function g1BirthFinish(s:GameState,cmd:Extract<Command,{type:'choose'}>,now:number,timeout:boolean){
 const c=s.choice!,a=c.actor;
 need(c.kind==='god-birth'&&(timeout||cmd.cell&&c.cells?.includes(cmd.cell)),'请选择有效神牌出生格');
 const placement:G0SpawnState={...s,godSpawn:{actor:a,deadline:c.deadline}};
 g0SpawnPick(placement,a,timeout?null:cmd.cell!,now);
 s.random=placement.random;
 s.stage4!.offMap[a]=false;
}

// Queue after the ordinary draw (including White Eye), once per actual turn.
export function g1Start(s:GameState,actor:number,startGain:boolean,ports:Pick<Stage3Ports,'draw'>){
 if(!hasP4G1Rules(s.version)||!onBoard(s,actor))return;
 for(const a of s.order){
  const q=s.players[a];
  if(!onBoard(s,a))continue;
  const family=q.character==='god-006'?'帝汶家族':q.character==='god-009'?'机械猴子':null;
  const bonus=q.character==='god-003'?1:a===actor&&family?
    s.players.filter(other=>onBoard(s,other.seat)&&other.faction===family).length:0;
  if(!bonus)continue;
  if(!g3EffectiveDraw(s,a))ports.draw(s,a,bonus);
  if(a!==actor||startGain)gainAp(s as GameState&ResourceState,a,bonus);
 }
}

// Only called from the shared death finalizer, after rescue and before cleanup.
export function g1Death(s:GameState,a:number){
 if(!hasP4G1Rules(s.version))return;
 const p=g0Subject(s,a);
 if(!p||!isP4G1God(p.character))return;
 const g=s.p4!.g1!,event=p.godState.events.at(-1);
 need(event?.kind==='death','陨落必须由已确认的死亡触发');
 g0Settle(p.godState,event!.id);
 if(p.character==='god-003'){
  g.allPoison=true;s.safe=[];
  return;
 }
 const label=inheritance[p.character as keyof typeof inheritance];
 need(label,'未启用的神牌传承');
 for(const target of s.players){
  if(target.seat===a||s.mode==='team'&&target.team===p.team||
    !roleEffectAllowed({origin:'role-locked',actor:a,roleModifiers:[]},target)||g2Protected(s,target.seat,a,'role-locked'))continue;
  const bans=g.banned[target.seat];
  if(!bans.includes(label))bans.push(label);
 }
}

export function g1Validate(s:GameState){
 const g=s.p4?.g1,physical=runtimeForVersion(s.version).allCards;
 const lists=(v:string[][],allowed:string[])=>Array.isArray(v)&&v.length===4&&v.every(list=>
  Array.isArray(list)&&new Set(list).size===list.length&&list.every(x=>allowed.includes(x)));
 need(g&&!Object.hasOwn(s,'godSpawn')&&Object.keys(g).length===5&&typeof g.allPoison==='boolean'&&
  (!g.allPoison||s.safe.length===0)&&Number.isSafeInteger(g.imagineTurn)&&g.imagineTurn>=-1&&g.imagineTurn<=s.stage3!.turn&&
  lists(g.banned,tagNames)&&lists(g.selfReclaims,physical)&&Array.isArray(g.declarations)&&g.declarations.every(d=>
   Number.isSafeInteger(d.serial)&&typeof d.card==='string'&&s.order.includes(d.actor)&&Array.isArray(d.accepted)&&
   d.accepted.every(a=>s.order.includes(a))&&new Set(d.accepted).size===d.accepted.length),'G1对局字段无效');
 for(const p of s.players){
  if(!isP4PlayableGod(s.version,p.character)){
   need(!Object.hasOwn(p,'godState')&&!Object.hasOwn(p,'godBirth'),'普通角色不能具有神牌状态');
   continue;
  }
  const ledger=g0Subject(s,p.seat)!.godState;
  need(ledger&&typeof ledger.dying==='boolean'&&(hasP4G4Rules(s.version)&&p.character==='god-004'?Number.isSafeInteger(ledger.awakenings)&&ledger.awakenings>=0&&ledger.awakenings<=2:ledger.awakenings===0)&&typeof ledger.firstZero==='boolean'&&
   typeof ledger.eliminated==='boolean'&&Array.isArray(ledger.events)&&ledger.events.every((e,j)=>
    e.id===j+1&&['loss','first-zero','death'].includes(e.kind)),'神角色事件无效');
  const deaths=ledger.events.filter(e=>e.kind==='death');
  need(ledger.confirmedDeaths===deaths.length&&ledger.snapshots.length===deaths.length&&ledger.settled.length===deaths.length&&
   deaths.every((e,j)=>ledger.snapshots[j].id===e.id&&ledger.settled[j]===e.id)&&
   ledger.events.filter(e=>e.kind==='first-zero').length===Number(ledger.firstZero),'神角色陨落账本无效');
  if(p.godBirth!==undefined)need(mapForVersion(s.version).map[p.godBirth]?.terrain==='land','神角色出生格无效');
  else need(s.stage4!.offMap[p.seat]&&p.cell===''&&p.hp>0&&s.stage3!.starts.every(n=>n===0)&&
   s.players.every(q=>!q.hand.length)&&(s.choice?.kind==='h-birth'||s.choice?.kind==='god-birth'),'神角色未完成出生');
 }
 if(s.choice?.kind==='god-birth'){
  const a=s.choice.actor,cells=g0SpawnCells(s,a);
  need(a===s.order.find(i=>s.players[i].godState&&!s.players[i].godBirth)&&cells.length&&s.choice.paused&&
   JSON.stringify(cells)===JSON.stringify(s.choice.cells),'神牌出生窗口无效');
 }
}
