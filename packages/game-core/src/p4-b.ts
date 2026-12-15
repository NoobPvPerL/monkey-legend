import {hasP4BRules} from '../../game-data/src/p4-courses';
import {halfCeil} from './p4-policy';
import {onBoard} from './stage4-board';
import {hActiveAllowed} from './p3-h-active';
import {dPay} from './p3-d';
import {roleEffectAllowed} from './character-effects';
import {stage4CardRange} from './stage4-combat';
import type {CardDefinition} from '../../game-data/src/legacy';
import type {GameState,DamageHit,Command} from './types';
import type {Stage3Ports} from './stage3-engine';
export type P4Buff='rage'|'military';
/** Owner-defined regional aura; this is not the range of any printed card. */
export function p4BWeakened(s:GameState,h:DamageHit){const source=h.source;if(!hasP4BRules(s.version)||source===null)return false;return s.order.some(a=>a!==source&&p4BActive(s,a,'military')&&(s.mode==='ffa'||s.players[a].team!==s.players[source].team)&&roleEffectAllowed({origin:'course-active',actor:a,roleModifiers:[]},s.players[source])&&stage4CardRange(s,a,{type:'attack',range:'same'} as CardDefinition,s.players[source].cell));}
export function p4BRageAllowed(s:GameState,h:DamageHit){return h.source===null||h.source===h.target||h.reflected||!p4BActive(s,h.source,'rage')||roleEffectAllowed({origin:'course-active',actor:h.source,roleModifiers:[]},s.players[h.target]);}
export function p4BActive(s:GameState,a:number,kind:P4Buff){return hasP4BRules(s.version)&&onBoard(s,a)&&s.p4?.courses[a]===(kind==='rage'?'course-002':'course-003')&&(s.p4.b?.[kind==='rage'?'rageUntil':'militaryUntil'][a]??0)>(s.stage3?.starts[a]??0);}
export function p4BActions(s:GameState,a:number){
 const action=(kind:P4Buff)=>{const course=kind==='rage'?'course-002':'course-003',name=kind==='rage'?'红温':'军训',remaining=Math.max(0,(s.p4?.b?.[kind==='rage'?'rageReadyAt':'militaryReadyAt'][a]??0)-(s.stage3?.starts[a]??0)),cost=s.stage3?.jjFree[a]?0:2,active=p4BActive(s,a,kind);
 const reason=!hasP4BRules(s.version)||s.p4?.courses[a]!==course?'未修'+name:!onBoard(s,a)?'已淘汰或离场':s.phase!=='action'||s.choice||s.active!==a?'等待自己的自由行动':!hActiveAllowed(s,a)?'主动技能被封禁':remaining?'课程冷却中':s.players[a].ap<cost?'行动点不足':'';
 return {available:!reason,cost,remaining,active,reason};};return {rage:action('rage'),military:action('military')};
}
export function p4BActivate(s:GameState,cmd:Extract<Command,{type:'course',kind:P4Buff}>,p:Stage3Ports){const a=cmd.actor,kind=cmd.kind,act=p4BActions(s,a)[kind];if(!act.available)throw Error(act.reason||'课程暂不可用');dPay(s,a,act.cost);const b=s.p4!.b!,starts=s.stage3!.starts[a];b[kind==='rage'?'rageUntil':'militaryUntil'][a]=starts+1;b[kind==='rage'?'rageReadyAt':'militaryReadyAt'][a]=starts+2;p.emit(s,'skill',`S${a+1} ${kind==='rage'?'红温':'军训'}：支付${act.cost}AP，持续至自己下次个人开始，冷却至第二次个人开始`);}
/** Multiply exact rational course factors once, before shields and existing caps. */
export function p4BAmount(s:GameState,h:DamageHit,rangeWeakened:boolean){if(!hasP4BRules(s.version)||h.amount<=0)return h.amount;let numerator=1,denominator=1;
 if(h.source!==null&&h.source!==h.target&&!h.reflected&&p4BActive(s,h.source,'rage')){numerator*=3;denominator*=2;}
 if(rangeWeakened)denominator*=2;
 if(p4BActive(s,h.target,'military'))denominator*=2;
 return halfCeil(h.amount,numerator,denominator);
}
export function p4BLifesteal(s:GameState,h:DamageHit,loss:number,p:Stage3Ports){const a=h.source;if(a!==null&&a!==h.target&&!h.reflected&&loss>0&&p4BActive(s,a,'rage'))p.heal(s,a,loss*2);}
export function p4BPublic(s:GameState){return {rageActive:s.players.map((_,a)=>p4BActive(s,a,'rage')),militaryActive:s.players.map((_,a)=>p4BActive(s,a,'military')),rageRemaining:s.p4!.b!.rageReadyAt.map((n,a)=>Math.max(0,n-s.stage3!.starts[a])),militaryRemaining:s.p4!.b!.militaryReadyAt.map((n,a)=>Math.max(0,n-s.stage3!.starts[a]))};}
