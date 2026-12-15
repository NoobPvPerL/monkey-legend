import {g4HasZero,g4Uncapped} from './p4-g4-state';
import {hasP4G2Rules} from '../../game-data/src/p4-gods';
import {g2SkillSource,type G2Source} from './p4-g2-state';
import {g2Recipients,g2RecipientAllowed,g2RecipientClear} from './p4-g2-recipient';
import {g3Part} from './p4-g3-cards';
import {g0Rescued} from './p4-g0';
import {p4DTeleportAllowed} from './p4-d';
import {hasP4CRules} from '../../game-data/src/p4-courses';
import {mapForVersion,runtimeForVersion} from '../../game-data/src/index';
import {onBoard,boardEmptyEntry} from './stage4-board';
import {stage4CardRange} from './stage4-combat';
import {classicPrepareEnvironment,classicEnvironmentHits} from './classic';
import {hActiveAllowed} from './p3-h-active';
import {dPay} from './p3-d';
import {roleEffectAllowed} from './character-effects';
import {mountMovementBlocked,canEnterWithMount,resourceHealing} from './stage3-resources';
import type {ResourceState} from './stage3-resources';
import type {GameState,Task,Command} from './types';
import type {PendingCard} from './stage3-card-stack';
import type {Stage3Ports} from './stage3-engine';
import type {CardDefinition} from '../../game-data/src/legacy';
const task=(action:string,extra:Partial<Task>={}):Task=>({kind:'stage3',action,...extra});
const need=(v:unknown,message:string):void=>{if(!v)throw Error(message);};
const state=(s:GameState)=>s.p4!.c!;
const cost=(s:GameState,a:number)=>s.stage3!.jjFree[a]?0:2;
const ally=(s:GameState,a:number,t:number)=>a===t||s.mode==='team'&&s.players[a].team===s.players[t].team;
const allowed=(s:GameState,a:number,t:number)=>roleEffectAllowed({origin:'course-active',actor:a,roleModifiers:[]},s.players[t]);
export const p4CDying=(s:GameState,a:number)=>hasP4CRules(s.version)&&s.p4?.c?.rescue?.target===a;
export const p4CRescuing=(s:GameState,a:number)=>hasP4CRules(s.version)&&s.p4?.c?.rescueTarget===a;
export function p4CRunCells(s:GameState,a:number){if(!hasP4CRules(s.version)||!onBoard(s,a)||mountMovementBlocked(s as GameState&ResourceState,a))return [];
 return mapForVersion(s.version).cells.filter(c=>p4DTeleportAllowed(s,a,c.id)&&!s.players.some(p=>onBoard(s,p.seat)&&p.cell===c.id)&&boardEmptyEntry(s,a,c.id,[a])&&canEnterWithMount(s as GameState&ResourceState,a,c.id)&&stage4CardRange(s,a,{type:'attack',range:'same'} as CardDefinition,c.id)).map(c=>c.id);
}
function ready(s:GameState,a:number,kind:'run'|'medicine'){const c=s.p4?.c,course=kind==='run'?'course-004':'course-006',remaining=Math.max(0,(c?.[kind==='run'?'runReadyAt':'medicineReadyAt'][a]??0)-(s.stage3?.starts[a]??0));
 const reason=!hasP4CRules(s.version)||s.p4?.courses[a]!==course?'未修本课程':!onBoard(s,a)?'已淘汰或离场':!hActiveAllowed(s,a)?'主动技能被封禁':remaining?'课程冷却中':s.players[a].ap<cost(s,a)?'行动点不足':'';return {cost:cost(s,a),remaining,reason};
}
export function p4CActions(s:GameState,a:number){const run=ready(s,a,'run'),medicine=ready(s,a,'medicine'),free=s.active===a&&s.phase==='action'&&!s.choice,cells=p4CRunCells(s,a),targets=s.order.filter(t=>t!==a&&ally(s,a,t)&&onBoard(s,t)&&allowed(s,a,t));
 const runReason=run.reason||(!free?'等待自己的自由行动':!cells.length?'没有合法闪现空格':''),medReason=medicine.reason||(!free?'等待自己的自由行动':'');
 return {run:{...run,cells,available:!runReason,reason:runReason},medicine:{...medicine,targets,available:!medReason,reason:medReason}};
}
export function p4CCardPaid(s:GameState,c:PendingCard,paid:number){if(!hasP4CRules(s.version)||c.responseTo!==null||!(runtimeForVersion(s.version).cards[c.definition as keyof ReturnType<typeof runtimeForVersion>['cards']].type==='attack'||c.definition==='basic-002'))return;c.p4c={root:c.serial,scanned:false};state(s).cards[c.serial]={cost:paid,offered:[],ran:false,kept:false};}
export function p4CCardStart(s:GameState,c:PendingCard){if(!hasP4CRules(s.version)||!c.p4c||c.p4c.scanned||c.countered)return false;c.p4c.scanned=true;s.queue.unshift(...s.order.filter(a=>c.targets.includes(a)&&!c.cancelled.includes(a)).map(actor=>task('p4c-run-offer',{actor,data:{context:'attack',serial:c.serial,root:c.p4c!.root,source:c.actor}})),task('p4c-run-evaluate',{serial:c.serial}),task('continue',{serial:c.serial}));return true;}
function inRange(s:GameState,c:PendingCard,t:number){if(c.g3?.death)return true;if(c.definition==='basic-002')return mapForVersion(s.version).map[s.players[c.actor].cell].region===mapForVersion(s.version).map[s.players[t].cell].region;return stage4CardRange(s,c.actor,runtimeForVersion(s.version).cards[c.definition as keyof ReturnType<typeof runtimeForVersion>['cards']],s.players[t].cell);}
export function p4CCardCleanup(s:GameState,c:PendingCard,p:Stage3Ports,force=false){if(!hasP4CRules(s.version)||!c.p4c)return;const r=state(s).cards[c.p4c.root];if(r&&c.countered)r.kept=true;if(g3Part(c)===1&&!force)return;if(r&&r.ran&&!r.kept&&r.cost>0&&s.players[c.actor].hp>0){s.players[c.actor].ap+=r.cost;p.emit(s,'refund',`S${c.actor+1} 跑饭使整张原牌失效，返还实付${r.cost}AP`);}delete state(s).cards[c.p4c.root];}
interface RunContext {context:'attack'|'chase'|'environment'|'free';serial?:number;root?:number;source?:number}
function run(s:GameState,a:number,cell:string,context:RunContext,p:Stage3Ports){const r=ready(s,a,'run');need(!r.reason,r.reason);need(p4CRunCells(s,a).includes(cell),'跑饭闪现落点不合法');dPay(s,a,r.cost);state(s).runReadyAt[a]=s.stage3!.starts[a]+2;if(context.root!==undefined){const record=state(s).cards[context.root];need(record,'跑饭原牌已失效');record.ran=true;}
 p.emit(s,'skill',`S${a+1} 跑饭：支付${r.cost}AP，闪现至${cell}`);s.phase='resolving';s.queue.unshift(...p.relocate(s,a,cell,true,true,true,{actor:a,kind:'teleport'}),task('p4c-run-after',{actor:a,data:context}));
}
function medicine(s:GameState,a:number,extra:number|undefined,p:Stage3Ports,dying:number|null=null){const r=ready(s,a,'medicine');need(!r.reason,r.reason);const targets=s.order.filter(t=>ally(s,a,t)&&(onBoard(s,t)||t===dying)&&allowed(s,a,t)),extras=targets.filter(t=>t!==a);need(extra===undefined?extras.length===0:extras.includes(extra),'医学额外治疗须选择队友');dPay(s,a,r.cost);state(s).medicineReadyAt[a]=s.stage3!.starts[a]+2;
 if(hasP4G2Rules(s.version)){
  const src=g2SkillSource(s,a,'course-006-medicine');
  s.queue.unshift(...g2Recipients(s,src,targets,[task('p4c-g2-medicine',{actor:a,data:{src,targets,extra:extra??null,dying,cost:r.cost}})]));
  return;
 }
 medicineApply(s,a,targets,extra??null,dying,r.cost,p);
}
function medicineApply(s:GameState,a:number,targets:number[],extra:number|null,dying:number|null,cost:number,p:Stage3Ports){
 state(s).rescueTarget=dying;
 const healed:{target:number;amount:number}[]=[];for(const target of targets){const before=s.players[target].hp;p.heal(s,target,0.5+(target===extra?1:0));healed.push({target,amount:s.players[target].hp-before});}state(s).rescueTarget=null;p.emit(s,'skill',`S${a+1} 树兰医学：支付${cost}AP${dying===null?'':'，濒死救援'}`,{actor:a,healed,rescue:dying!==null});
}
export function p4CCourse(s:GameState,cmd:Extract<Command,{type:'course',kind:'run'|'medicine'}>,p:Stage3Ports){const a=cmd.actor,action=p4CActions(s,a)[cmd.kind];need(action.available,action.reason);if(cmd.kind==='run')run(s,a,cmd.cell,{context:'free'},p);else{medicine(s,a,cmd.target,p);s.phase='resolving';s.queue.push(task('p4c-end'));}}
export function p4CRescueBegin(s:GameState,target:number,frame:unknown,now:number,p:Stage3Ports){if(!hasP4CRules(s.version)||state(s).rescue||s.players[target].hp!==0||s.players[target].maxHp<=0&&!g4Uncapped(s,target)||s.players[target].eliminated!==null)return false;
 const healer=s.order.find(a=>a!==target&&ally(s,a,target)&&!ready(s,a,'medicine').reason&&allowed(s,a,target));if(healer===undefined)return false;const preview=structuredClone(s);state(preview).rescueTarget=target;if(resourceHealing(preview as GameState&ResourceState,target,1.5)<=0)return false;
 state(s).rescue={target,healer,frame:structuredClone(frame)};p.select(s,'course-rescue',healer,now,{source:target,targets:[target],data:{target,cost:cost(s,healer)}});return true;
}
export function p4CFinalizeKills(s:GameState){if(!hasP4CRules(s.version))return;state(s).pendingKills.forEach((source,target)=>{if(g4HasZero(s,target))return;if(source!==null&&s.players[target].hp===0)s.players[source].kills++;state(s).pendingKills[target]=null;});}
export function p4CChoose(s:GameState,cmd:Extract<Command,{type:'choose'}>,p:Stage3Ports,timeout:boolean){const c=s.choice!,a=c.actor;if(!timeout){need(cmd.accept===undefined||typeof cmd.accept==='boolean','课程确认输入无效');need(c.kind==='course-run'?cmd.cell===undefined||cmd.cell===null||typeof cmd.cell==='string':cmd.target===undefined||Number.isInteger(cmd.target)&&cmd.target>=0&&cmd.target<4,'课程选择输入无效');need(Object.keys(cmd).every(k=>['id','revision','actor','type','choice','accept',...(c.kind==='course-run'?['cell']:['target'])].includes(k)),'课程选择含不允许的字段');}if(c.kind==='course-run'){if(!timeout&&cmd.cell)run(s,a,cmd.cell,c.data as RunContext,p);return;}
 const rescue=state(s).rescue;need(rescue&&rescue.healer===a,'医学救援事件已失效');if(!timeout&&cmd.accept){medicine(s,a,cmd.target??rescue!.target,p,rescue!.target);if(hasP4G2Rules(s.version))return;}finishRescue(s,p);
}
function finishRescue(s:GameState,_p:Stage3Ports){
 const rescue=state(s).rescue!;
 state(s).rescue=null;if(s.players[rescue.target].hp>0){g0Rescued(s,rescue.target);state(s).pendingKills[rescue.target]=null;}s.queue.unshift(task('f-damage',{data:rescue.frame}));
}
export function p4CTask(s:GameState,t:Task,now:number,p:Stage3Ports){if(!hasP4CRules(s.version)||!t.action?.startsWith('p4c-'))return false;
 if(t.action==='p4c-g2-medicine'&&hasP4G2Rules(s.version)){
  const {src,targets,extra,dying,cost}=t.data as {src:G2Source;targets:number[];extra:number|null;dying:number|null;cost:number},a=t.actor!;
  medicineApply(s,a,targets.filter(t=>(onBoard(s,t)||t===dying)&&allowed(s,a,t)&&g2RecipientAllowed(s,t,src)),extra,dying,cost,p);
  g2RecipientClear(s,src);
  if(dying!==null)finishRescue(s,p);
  return true;
 }
 if(t.action==='p4c-env-settle'){const hits=classicEnvironmentHits(s);s.queue.unshift(...p.damage(s,hits,true));return true;}
 if(t.action==='p4c-end'){if(!p.finish(s,false,now)){if(onBoard(s,s.active)){s.phase='action';if(s.clock.since===null)s.clock.since=now;}else s.queue.unshift({kind:'next'});}return true;}
 if(t.action==='p4c-run-offer'){const a=t.actor!,context=t.data as RunContext,r=ready(s,a,'run');if(r.reason||!p4CRunCells(s,a).length)return true;if(context.root!==undefined){const record=state(s).cards[context.root];if(!record||record.offered.includes(a))return true;record.offered.push(a);}p.select(s,'course-run',a,now,{cells:p4CRunCells(s,a),source:context.source,data:{...context,cost:r.cost}});return true;}
 if(t.action==='p4c-run-after'){const context=t.data as RunContext;if(context.context==='free')s.queue.push(task('p4c-end'));else if(context.context==='attack'&&context.source!==undefined&&context.source!==t.actor)s.queue.unshift(task('p4c-run-offer',{actor:context.source,data:{...context,context:'chase'}}));return true;}
 if(t.action==='p4c-run-evaluate'){const c=s.cardStack!.stack.at(-1);if(!c||c.serial!==t.serial||!c.p4c)return true;const record=state(s).cards[c.p4c.root];if(!record)return true;if(record.ran)for(const target of c.targets)if(!inRange(s,c,target)&&!c.cancelled.includes(target))c.cancelled.push(target);if(c.targets.some(target=>!c.cancelled.includes(target)))record.kept=true;return true;}
 throw Error('未知C批课程任务');
}
export function p4CPublic(s:GameState){return {runRemaining:state(s).runReadyAt.map((n,a)=>Math.max(0,n-s.stage3!.starts[a])),medicineRemaining:state(s).medicineReadyAt.map((n,a)=>Math.max(0,n-s.stage3!.starts[a])),dying:state(s).rescue?.target??null};}

export function p4CEnvironmentBegin(s:GameState,p:Stage3Ports){classicPrepareEnvironment(s);state(s).environmentPrepared=true;p.emit(s,'environment',`第${s.round}轮末，轰炸：${s.classic!.bombs.join('、')}`);const map=mapForVersion(s.version).map;s.queue.push(...s.order.filter(a=>onBoard(s,a)&&(s.p4?.g1?.allPoison||s.classic!.poison.includes(map[s.players[a].cell].region)||s.classic!.bombs.includes(map[s.players[a].cell].region))).map(actor=>task('p4c-run-offer',{actor,data:{context:'environment'}})),task('p4c-env-settle'),{kind:'round-next'});}
