import {g4Wash} from './p4-g4-state';
import {g2Wash} from './p4-g2-state';
import {hasP4DRules} from '../../game-data/src/p4-courses';
import {mapForVersion,distanceForVersion,runtimeForVersion} from '../../game-data/src/index';
import {onBoard,boardEmptyEntry} from './stage4-board';
import {mountMovementBlocked,canEnterWithMount} from './stage3-resources';
import type {ResourceState} from './stage3-resources';
import {hActiveAllowed} from './p3-h-active';
import {dPay} from './p3-d';
import {changeStage4Faction} from './stage4-factions';
import {halfCeil} from './p4-policy';
import type {PendingCard} from './stage3-card-stack';
import type {GameState,DamageHit,Task,Command} from './types';
import type {Stage3Ports} from './stage3-engine';
export type P4DMovementKind='move'|'teleport'|'placement';
const academy='云上学府';
const need=(v:unknown,m:string)=>{if(!v)throw Error(m);};
const state=(s:GameState)=>s.p4!.d!;
export function p4DTeleportAllowed(s:GameState,a:number,cell:string,kind:P4DMovementKind='teleport'){return !hasP4DRules(s.version)||kind!=='teleport'||mapForVersion(s.version).map[cell]?.region!==academy||s.p4?.courses[a]==='course-007';}
export function p4DInAcademy(s:GameState,a:number){return hasP4DRules(s.version)&&s.p4?.courses[a]==='course-007'&&onBoard(s,a)&&mapForVersion(s.version).map[s.players[a].cell]?.region===academy;}
export function p4DCommuteCells(s:GameState,a:number){if(!hasP4DRules(s.version)||!onBoard(s,a)||mountMovementBlocked(s as GameState&ResourceState,a))return [];return mapForVersion(s.version).cells.filter(c=>c.region===academy&&!s.players.some(p=>onBoard(s,p.seat)&&p.cell===c.id)&&boardEmptyEntry(s,a,c.id,[a])&&canEnterWithMount(s as GameState&ResourceState,a,c.id)).map(c=>c.id);}
export function p4DActions(s:GameState,a:number){const d=s.p4?.d,starts=s.stage3?.starts[a]??0,free=s.active===a&&s.phase==='action'&&!s.choice,common=!onBoard(s,a)?'已淘汰或离场':!free?'等待自己的自由行动':!hActiveAllowed(s,a)?'主动技能被封禁':'';const cells=p4DCommuteCells(s,a),used=d?.commuteUsedAt[a]===starts,remaining=Math.max(0,(d?.bathReadyAt[a]??0)-starts),cost=s.stage3?.jjFree[a]?0:2;
 const cr=!hasP4DRules(s.version)||s.p4?.courses[a]!=='course-007'?'未修通校':common|| (used?'本个人回合已使用':!cells.length?'没有合法学府空格':''),br=!hasP4DRules(s.version)||s.p4?.courses[a]!=='course-008'?'未修洗澡':common||(remaining?'课程冷却中':s.players[a].ap<cost?'行动点不足':'');return {commute:{available:!cr,reason:cr,cost:0,used,cells},bath:{available:!br,reason:br,cost,remaining}};}
/** Metadata is supplied by the actual card/skill; a group card stays group with one target. */
export const p4DGroup=(s:GameState)=>hasP4DRules(s.version)?{group:true}:{};
export function p4DDamageAllowed(s:GameState,h:DamageHit&{group?:boolean}){if(!p4DInAcademy(s,h.target))return true;if(h.group&&h.category!=='environment')return false;if(h.source===null||h.source===h.target)return true;return distanceForVersion(s.version,h.g3OriginCell??s.players[h.source].cell,s.players[h.target].cell)===2;}
/** Poison/bomb only; cave events and already-settled HP are unchanged. */
export function p4DEnvironmentAmount(s:GameState,a:number,amount:number){return p4DInAcademy(s,a)?halfCeil(amount,1,2):amount;}
export function p4DBath(s:GameState,a:number,p:Stage3Ports){const action=p4DActions(s,a).bath;need(action.available,action.reason);dPay(s,a,action.cost);state(s).bathReadyAt[a]=s.stage3!.starts[a]+1;state(s).washThroughSerial[a]=s.cardStack?.serial??0;
 if(s.p4?.g1)s.p4.g1.banned[a]=[];g2Wash(s,a);g4Wash(s,a);
 const r=s.stage3!,v=s.stage4!;r.breadPending[a]=false;r.breadBlocked[a]=false;v.downPending[a]=false;v.drawBlocked[a]=false;delete v.tongPending[a];delete v.tongBlocked[a];if(r.c)r.c.blocked[a]=false;if(r.h)r.h.frozenBy[a]=null;if(r.g)r.g.marks[a]=null;if(r.f){r.f.wounds[a]=0;r.f.unlimitedCeil[a]=null;}r.jjExposed[a]=false;if(v.conversion[a]!==null)changeStage4Faction(s,a,null);
 p.emit(s,'skill',`S${a+1} 洗澡：支付${action.cost}AP，清除当前及已安排的非课程负面；已结算HP与资源不追回`);
}
export function p4DCardLossCleared(s:GameState,a:number,serial:number){return hasP4DRules(s.version)&&serial>0&&serial<=state(s).washThroughSerial[a];}
/** Keep the original root across Huangchong copies; never tag a role or terrain task. */
export function p4DLossToken(s:GameState,c:PendingCard):{cardSerial?:number}{
 return hasP4DRules(s.version)?{cardSerial:c.p4d?.root??c.serial}:{};
}
/** Old v24 frames had no token. Only the still-active, precisely matching card
 * can supply one; never use the global serial or infer from unrelated effects. */
export function p4DLegacyLossRoot(s:GameState,definition:'basic-024'|'basic-026'|'basic-031',source:number,victim:number,item?:string){
 if(!hasP4DRules(s.version))return;
 const c=s.cardStack?.stack.at(-1);
 if(!c||c.definition!==definition||c.actor!==source||!c.targets.includes(victim))return;
 if(definition==='basic-024'&&(c.stage4?.take!=='equipment'||!item||c.stage4.item!==item))return;
 return c.p4d?.root??c.serial;
}
/** Only committed card descendants carry this token; role/environment hits never inherit it. */
export function p4DCardHits(s:GameState,c:PendingCard,hits:DamageHit[]):DamageHit[]{return !hasP4DRules(s.version)?hits:hits.map(h=>({...h,...(c.g2?.source&&!h.g2Source&&h.source===c.actor&&!h.reflected&&!h.extra?{g2Source:c.g2.source}:{}),cardSerial:c.p4d?.root??c.serial,...(c.g3?.death&&h.source===c.actor&&!h.reflected&&!h.extra?{g3OriginCell:c.g3.origin}:{}),...(c.g3?.force==='six-ba'&&h.source===c.actor&&!h.reflected&&!h.extra?{trueDamage:true}:{}),group:h.group??Boolean(runtimeForVersion(s.version).cards[c.definition as import('../../game-data/src/index').CardId].group)}));}
export function p4DCardRecipientAllowed(s:GameState,c:PendingCard,a:number){if(!p4DCardLossCleared(s,a,c.p4d?.root??c.serial))return true;const def=runtimeForVersion(s.version).cards[c.definition as import('../../game-data/src/index').CardId];return def?.type!=='attack'&&!['basic-002','basic-007','basic-011','basic-012','basic-013','basic-014','basic-018','basic-019','basic-022','basic-024','basic-026','basic-029','basic-030','basic-031'].includes(c.definition);}
export function p4DPublic(s:GameState){return {commuteUsed:state(s).commuteUsedAt.map((n,a)=>n===s.stage3!.starts[a]),bathRemaining:state(s).bathReadyAt.map((n,a)=>Math.max(0,n-s.stage3!.starts[a]))};}

export function p4DCardAttackAllowed(s:GameState,actor:number,target:number,definition:string){if(!hasP4DRules(s.version))return true;const def=runtimeForVersion(s.version).cards[definition as import('../../game-data/src/index').CardId];if(def?.type!=='attack'&&definition!=='basic-002'&&definition!=='basic-007')return true;return p4DDamageAllowed(s,{target,source:actor,amount:0,category:'attack',group:Boolean(def?.group)});}
export function p4DPendingAttackAllowed(s:GameState,c:PendingCard,target:number){return p4DCardRecipientAllowed(s,c,target)&&(c.responseTo!==null||(c.g3?.death?p4DDamageAllowed(s,{target,source:c.actor,amount:0,category:'attack',g3OriginCell:c.g3.origin}):p4DCardAttackAllowed(s,c.actor,target,c.definition)));}
export function p4DCourse(s:GameState,a:number,kind:'commute'|'bath',cell:string|undefined,p:Stage3Ports){if(kind==='bath'){p4DBath(s,a,p);s.phase='resolving';s.queue.push({kind:'stage3',action:'p4c-end'});return;}const act=p4DActions(s,a).commute;need(act.available,act.reason);need(typeof cell==='string'&&act.cells.includes(cell),'通校落点不合法');state(s).commuteUsedAt[a]=s.stage3!.starts[a];p.emit(s,'skill',`S${a+1} 通校：0AP传送至${cell}`);s.phase='resolving';s.queue.unshift(...p.relocate(s,a,cell!,true,true,true,{actor:a,kind:'teleport'}),{kind:'stage3',action:'p4c-end'});}

const consentKey=(target:number,source:number|null,root:string)=>`${root}:${source??'environment'}:${target}`;
export function p4DConsentDenied(s:GameState,target:number,source:number|null,root:string){return hasP4DRules(s.version)&&state(s).consents[consentKey(target,source,root)]===false;}
/** One consent per existing movement chain. Resume tasks stay private, including across JSON saves. */
export function p4DConsentGate(s:GameState,target:number,source:number|null,resume:Task[],root:string,placement=false,cell:string|null=null,voluntary=false):Task[]|null {if(!hasP4DRules(s.version)||placement||voluntary||!p4DInAcademy(s,target)||cell!==null&&mapForVersion(s.version).map[cell]?.region===academy)return null;const key=consentKey(target,source,root),known=state(s).consents[key];return known===true?null:known===false?[]:[{kind:'stage3',action:'p4d-consent',actor:target,data:{key,actor:target,source,cell,resume:structuredClone(resume)}}];}
export function p4DTask(s:GameState,t:Task,now:number,p:Stage3Ports){if(!hasP4DRules(s.version)||t.action!=='p4d-consent')return false;const data=t.data as NonNullable<NonNullable<GameState['p4']>['d']>['pendingConsent'];need(data&&onBoard(s,data.actor),'通校同意角色已失效');need(state(s).pendingConsent===null,'通校同意窗口重叠');state(s).pendingConsent=structuredClone(data!);p.select(s,'course-leave',data!.actor,now,{...(data!.source===null?{}:{source:data!.source}),data:{cell:data!.cell}});return true;}
export function p4DChoose(s:GameState,cmd:Extract<Command,{type:'choose'}>,p:Stage3Ports,timeout:boolean){const frame=state(s).pendingConsent;need(frame&&frame.actor===s.choice!.actor,'通校同意事件已失效');if(!timeout)need((cmd.accept===undefined||typeof cmd.accept==='boolean')&&Object.keys(cmd).every(k=>['id','revision','actor','type','choice','accept'].includes(k)),'通校同意输入无效');const accept=!timeout&&cmd.accept===true&&onBoard(s,frame!.actor);state(s).consents[frame!.key]=accept;if(s.players[frame!.actor].character==='character-016'&&frame!.source!==frame!.actor)s.stage3!.e!.permissions[frame!.key]=accept;state(s).pendingConsent=null;p.emit(s,'skill',`S${frame!.actor+1} 通校：${accept?'同意':'拒绝'}本次移出学府位移链`);s.queue.unshift(...frame!.resume);}
