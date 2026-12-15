import {g4ActionTurn} from './p4-g4-state';
import {p4DInAcademy} from './p4-d';
import {hasP4G3Rules,mapForVersion,runtimeForVersion} from '../../game-data/src/index';
import {roleEffectAllowed} from './character-effects';
import {g0Settle,g0Subject} from './p4-g0';
import {g2SkillSource,type G2Source} from './p4-g2-state';
import {g2Recipients,g2RecipientAllowed,g2RecipientClear} from './p4-g2-recipient';
import {g3Cross,g3Enemy,g3Flooded,g3MountSuspended} from './p4-g3-state';
import {g3ReserveDeath} from './p4-g3-cards';
import {boardWater,onBoard} from './stage4-board';
import {hActiveAllowed} from './p3-h-active';
import {discardCards} from './exercise';
import {refreshP4Faction} from './stage4-factions';
import type {Stage3Ports} from './stage3-engine';
import type {GameState,Command,Task} from './types';
const task=(action:string,actor:number,data?:unknown):Task=>({kind:'stage3',action,actor,...(data===undefined?{}:{data})});
const allowed=(s:GameState,a:number,t:number,active:boolean)=>roleEffectAllowed({origin:active?'role-active':'role-locked',actor:a,roleModifiers:[]},s.players[t]);
export function g3BadLuckActions(s:GameState,a:number){
 const q=s.players[a],g=s.p4?.g3;
 const targets=hasP4G3Rules(s.version)&&q.character==='god-002'&&onBoard(s,a)?s.order.filter(t=>onBoard(s,t)&&g3Enemy(s,a,t)&&g3Cross(s,a,t)&&
  allowed(s,a,t,true)&&!p4DInAcademy(s,t)&&!(s.players[t].character==='character-027'&&s.players[t].hand.length===1)):[],
 cards=g&&q.character==='god-002'?[...q.hand]:[];
 return {available:Boolean(g&&s.phase==='action'&&!s.choice&&s.active===a&&hActiveAllowed(s,a)&&g.jerryUsed[a]!==g4ActionTurn(s)&&targets.length&&cards.length),cards,targets,cost:0};
}
export function g3BadLuck(s:GameState,cmd:Extract<Command,{type:'skill'}>,p:Stage3Ports){
 const a=cmd.actor,act=g3BadLuckActions(s,a),card=cmd.card;
 if(!act.available||typeof card!=='string'||!act.cards.includes(card))throw Error('霉运次数、牌或十字线目标无效');
 const g=s.p4!.g3!,src=g2SkillSource(s,a,'g3-bad-luck');
 g.jerryUsed[a]=g4ActionTurn(s);s.players[a].hand=s.players[a].hand.filter(c=>c!==card);discardCards(s,[card]);
 s.phase='resolving';
 p.emit(s,'skill',`S${a+1} 霉运：弃1张手牌`);
 s.queue.push(...g2Recipients(s,src,act.targets,[task('g3-bad-luck',a,{src,targets:act.targets})]),task('p4c-end',a));
}
export function g3DeathJobs(s:GameState,a:number):Task[]{
 if(!hasP4G3Rules(s.version)||!['god-001','god-002','god-012','god-015'].includes(s.players[a].character))return [];
 const q=g0Subject(s,a)!,snapshot=q.godState.snapshots.at(-1)!;
 g0Settle(q.godState,snapshot.id);
 if(q.character==='god-002')return [task('g3-backdrop',a)];
 if(q.character==='god-015'){
  const targets=s.order.filter(t=>g3Enemy(s,a,t)&&onBoard(s,t)&&allowed(s,a,t,false)&&!p4DInAcademy(s,t)&&boardWater(s,s.players[t].cell,t)&&
    !(s.players[t].character==='character-027'&&s.players[t].hand.length===1));
  const src:G2Source={identity:'skill:g3-windstorm',root:`death:${a}:${snapshot.id}`,source:a,active:false};
  return [task('g3-storm',a,{src,targets})];
 }
 return g3ReserveDeath(s,a,snapshot);
}
export function g3LifecycleTask(s:GameState,t:Task,p:Stage3Ports):boolean{
 const g=s.p4?.g3,a=t.actor!;
 if(!g)return false;
 if(t.action==='g3-backdrop'){g.jerryBackdrop=true;p.emit(s,'effect','不玩了：洪流背景保留，不改变棋盘规则');return true;}
 if(t.action==='g3-flood'){
  g.flooded=true;
  for(const q of s.players)if(onBoard(s,q.seat))refreshP4Faction(s,q.seat);
  p.emit(s,'environment','风暴：全图叠加永久水层');return true;
 }
 if(t.action!=='g3-bad-luck'&&t.action!=='g3-storm')return false;
 const {src,targets}=t.data as {src:G2Source;targets:number[]},storm=t.action==='g3-storm';
 const legal=targets.filter(target=>onBoard(s,target)&&allowed(s,a,target,!storm)&&g2RecipientAllowed(s,target,src)&&
   (storm||onBoard(s,a)&&g3Cross(s,a,target)&&g3Enemy(s,a,target)));
 g2RecipientClear(s,src);
 const jobs=legal.length?p.damage(s,legal.map(target=>({target,amount:storm?2:1,source:a,category:'response',trueDamage:true,group:true,g2Source:src}))):[];
 s.queue.unshift(...jobs,...(storm?[task('g3-flood',a)]:[]));return true;
}
export function g3Public(s:GameState){
 const {flooded,jerryBackdrop}=s.p4!.g3!;
 const suspendedMounts=s.stage3!.equipment.map(items=>items.filter(c=>g3MountSuspended(s,s.stage4?.copies[c]??c.split('#')[0])));
 return {flooded,jerryBackdrop,suspendedMounts};
}
export function g3Validate(s:GameState){
 const g=s.p4?.g3;
 if(!hasP4G3Rules(s.version)){if(g!==undefined)throw Error('该版本不含G3状态');return;}
 const count=(v:unknown):v is number=>Number.isSafeInteger(v)&&Number(v)>=0;
 const mark=(x:unknown)=>x===-1||count(x)&&x<=g4ActionTurn(s);
 const four=(v:unknown):v is number[]=>Array.isArray(v)&&v.length===4&&v.every(mark);
 const seat=(v:unknown):v is number=>count(v)&&v<4;
 const map=mapForVersion(s.version).map,cards=runtimeForVersion(s.version).allCards;
 if(!(g&&Object.keys(g).length===8&&typeof g.flooded==='boolean'&&typeof g.jerryBackdrop==='boolean'&&four(g.jerryUsed)&&
  mark(g.octopusTurn)&&four(g.dodgeFirst)&&Array.isArray(g.swingRoots)&&g.swingRoots.every(x=>typeof x==='string')&&
  new Set(g.swingRoots).size===g.swingRoots.length&&Array.isArray(g.barrage)&&g.barrage.every(b=>
    seat(b.actor)&&s.players[b.actor].hp===0&&s.players[b.actor].character==='god-012'&&Boolean(map[b.origin])&&
    count(b.death)&&b.death>0&&count(b.ap)&&count(b.sent)&&Array.isArray(b.cards)&&b.cards.every(x=>cards.includes(x))&&
    Array.isArray(b.candidates)&&new Set(b.candidates).size===b.candidates.length&&b.candidates.every(seat)&&
    (b.targets===null||Array.isArray(b.targets)&&new Set(b.targets).size===b.targets.length&&b.targets.every(x=>b.candidates.includes(x))))&&
  (g.redirect===null||s.choice?.kind==='g3-octopus'&&seat(g.redirect.mover)&&Boolean(map[g.redirect.from])&&typeof g.redirect.root==='string')))
  throw Error('G3对局字段无效');
}
