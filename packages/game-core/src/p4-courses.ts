import {g4Uncapped} from './p4-g4-state';
import {hasP4G2Rules} from '../../game-data/src/p4-gods';
import {g2SkillSource,type G2Source} from './p4-g2-state';
import {g2Recipients,g2RecipientAllowed,g2RecipientClear} from './p4-g2-recipient';
import {p4DActions,p4DPublic} from './p4-d';
import {p4CActions,p4CPublic} from './p4-c';
import {p4BActions,p4BPublic} from './p4-b';
import {hasP4DRules,hasP4CRules,hasP4BRules,hasP4ARules} from '../../game-data/src/p4-courses';
import {p4ApBonus,p4HandLimit} from './p4-policy';
import {hActiveAllowed} from './p3-h-active';
import {onBoard} from './stage4-board';
import {roleEffectAllowed} from './character-effects';
import {dPay} from './p3-d';
import type {GameState,Task,Command} from './types';
import type {Stage3Ports} from './stage3-engine';
const need=(v:unknown,m:string):void=>{if(!v)throw Error(m);};
export function p4ExecuteTargets(s:GameState,a:number){return !hasP4ARules(s.version)?[]:s.order.filter(t=>t!==a&&onBoard(s,t)&&s.players[t].character!=='character-019'&&!g4Uncapped(s,t)&&s.players[t].maxHp>0&&s.players[t].hp*2<=s.players[t].maxHp&&roleEffectAllowed({origin:'course-active',actor:a,roleModifiers:[]},s.players[t]));}
export function p4Actions(s:GameState,a:number){
 const held=hasP4ARules(s.version)&&s.p4?.courses[a],starts=s.stage3?.starts[a]??0,remaining=Math.max(0,(s.p4?.executeReadyAt[a]??0)-starts),cost=s.stage3?.jjFree[a]?0:2,targets=p4ExecuteTargets(s,a);
 const free=s.phase==='action'&&!s.choice&&s.active===a&&onBoard(s,a),allowed=hActiveAllowed(s,a);
 const reason=held!=='course-001'?'未修大逼兜':!onBoard(s,a)?'已淘汰或离场':!free?'等待自己的自由行动':!allowed?'主动技能被封禁':remaining?'课程冷却中':s.players[a].ap<cost?'行动点不足':!targets.length?'没有可斩杀目标':'';
 return {course:held||null,execute:{available:!reason,cost,remaining,targets,reason},...(hasP4BRules(s.version)?p4BActions(s,a):{}),...(hasP4CRules(s.version)?p4CActions(s,a):{}),...(hasP4DRules(s.version)?p4DActions(s,a):{})};
}
export function p4Execute(s:GameState,cmd:Extract<Command,{type:'course',kind:'execute'}>,now:number,p:Stage3Ports){
 const a=cmd.actor,action=p4Actions(s,a).execute;
 need(hasP4ARules(s.version)&&cmd.kind==='execute'&&action.available,action.reason||'课程暂不可用');need(Number.isInteger(cmd.target)&&action.targets.includes(cmd.target),'课程目标不合法');
 dPay(s,a,action.cost);s.p4!.executeReadyAt[a]=s.stage3!.starts[a]+2;
 if(hasP4G2Rules(s.version)){
  const src=g2SkillSource(s,a,'course-001-execute');
  s.queue.push(...g2Recipients(s,src,[cmd.target],[{kind:'stage3',action:'p4a-g2-execute',actor:a,target:cmd.target,data:src}]),{kind:'stage3',action:'p4a-refresh',actor:a},{kind:'cleanup'});
  s.phase='resolving';return;
 }
 executeApply(s,a,cmd.target,p,false);
 s.queue.push({kind:'stage3',action:'p4a-refresh',actor:a},{kind:'cleanup'});s.phase='resolving';
}
function executeApply(s:GameState,a:number,t:number,p:Stage3Ports,prepend:boolean){
 const target=s.players[t];s.batch++;target.hp=0;s.stage3!.f!.wounds[t]=0;s.stage3!.f!.unlimitedCeil[t]=null;s.stage3!.deathTurns[t]=-1;
 if(s.mode==='ffa'||s.players[a].team!==target.team)s.players[a].kills++;
 const jobs=p.completeDamage!(s,[],false,false);if(prepend)s.queue.unshift(...jobs);else s.queue.push(...jobs);s.stage3!.deathTurns[t]=-1;
 p.emit(s,'skill',`S${a+1} 大逼兜：S${t+1} 直接淘汰，不能普通复活`);
}
export function p4Task(s:GameState,t:Task,now:number,p:Stage3Ports){
 if(hasP4G2Rules(s.version)&&t.action==='p4a-g2-execute'){
  const src=t.data as G2Source,target=t.target!,a=t.actor!;
  if(p4ExecuteTargets(s,a).includes(target)&&g2RecipientAllowed(s,target,src))executeApply(s,a,target,p,true);
  g2RecipientClear(s,src);return true;
 }
 if(!hasP4ARules(s.version)||t.action!=='p4a-refresh')return false;
 if(onBoard(s,t.actor!)&&(!hasP4G2Rules(s.version)||hActiveAllowed(s,t.actor!)))p.select(s,'course-refresh',t.actor!,now);
 return true;
}
export function p4Choose(s:GameState,cmd:Extract<Command,{type:'choose'}>,p:Stage3Ports,timeout:boolean){const a=s.choice!.actor;if(timeout||!cmd.accept||!onBoard(s,a))return;const roll=p.die(s,'大逼兜刷新',a,'judgment');if(roll<=3)s.p4!.executeReadyAt[a]=0;p.emit(s,'skill',`S${a+1} 大逼兜${roll<=3?'已刷新':'进入冷却'}`);}
export function p4Public(s:GameState,viewer:number){if(!hasP4ARules(s.version))return undefined;return {...(hasP4BRules(s.version)?p4BPublic(s):{}),...(hasP4CRules(s.version)?p4CPublic(s):{}),...(hasP4DRules(s.version)?p4DPublic(s):{}),courses:s.p4!.courses,executeRemaining:s.p4!.executeReadyAt.map((n,a)=>Math.max(0,n-s.stage3!.starts[a])),handLimits:s.players.map((_,a)=>p4HandLimit(s,a)),apBonuses:s.players.map((_,a)=>p4ApBonus(s,a)),action:viewer>=0&&viewer<4?p4Actions(s,viewer):null};}
