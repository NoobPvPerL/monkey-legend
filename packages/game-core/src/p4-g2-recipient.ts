import {g3EffectiveDraw} from './p4-g3-state';
import {g3Part} from './p4-g3-cards';
import {distanceForVersion,mapForVersion,runtimeForVersion,neighboringForVersion} from '../../game-data/src/index';
import {roleEffectAllowed} from './character-effects';
import {hActiveAllowed} from './p3-h-active';
import {hCooperateHeal} from './p3-h-links';
import {hObserveHp} from './p3-h-state';
import {p4DPendingAttackAllowed} from './p4-d';
import {g2Immune,g2SkillSource,type G2Source} from './p4-g2-state';
import {relocationCell} from './playtest';
import {canEnterWithMount,gainAp,mountMovementBlocked,type ResourceState} from './stage3-resources';
import {cardEffectAllowed} from './stage3-roles';
import {stage4CardRange} from './stage4-combat';
import {boardEmptyEntry,onBoard} from './stage4-board';
import type {PendingCard} from './stage3-card-stack';
import type {Stage3Ports} from './stage3-engine';
import type {Command,GameState,Task} from './types';

type State=GameState&ResourceState;
const key=(src:G2Source,a:number)=>`${src.root}:${a}`;
const task=(action:string,extra:Partial<Task>={}):Task=>({kind:'stage3',action,...extra});
const fields=['id','revision','actor','type','choice'];
const exact=(cmd:Command,field:string)=>Object.keys(cmd).every(k=>fields.includes(k)||k===field);
export function g2RecipientAllowed(s:GameState,a:number,src:G2Source):boolean {
 return !g2Immune(s,a,src)&&s.p4?.g2?.passed[key(src,a)]!=='cancelled';
}
export function g2RecipientClear(s:GameState,src:G2Source){
 const g=s.p4?.g2;if(g)for(const a of s.order)delete g.passed[key(src,a)];
}
const canEcho=(s:GameState,a:number,src:G2Source)=>a!==src.source&&onBoard(s,a)&&s.players[a].character==='god-007'&&
 (src.identity.startsWith('card:')||src.active)&&hActiveAllowed(s,a)&&g2RecipientAllowed(s,a,src);
/** Builds data-only queued continuations. Paid commands need not be replayed
 * to resume a recipient choice; queue/state survive serialisation. */
export function g2Recipients(s:GameState,src:G2Source,targets:readonly number[],after:Task[]):Task[]{
 return [...s.order.filter(a=>targets.includes(a)&&canEcho(s,a,src)).map(actor=>task('g2-echo',{actor,data:src})),...after];
}
export function g2ActiveJobs(s:GameState,a:number,id:string,targets:readonly number[],jobs:Task[]):Task[]{
 if(!s.p4?.g2)return jobs;
 const src=g2SkillSource(s,a,id);
 return g2Recipients(s,src,targets,[...jobs.map(t=>({...t,data:{...(t.data as object|undefined),src}})),task('g2-clear-recipients',{data:src})]);
}
const map=(s:GameState)=>mapForVersion(s.version);
function stepLegal(s:GameState,a:number,cell:string){
 return onBoard(s,a)&&!mountMovementBlocked(s as State,a)&&distanceForVersion(s.version,s.players[a].cell,cell)===1&&
  boardEmptyEntry(s,a,cell,[a])&&canEnterWithMount(s as State,a,cell)&&relocationCell(s,a,s.players[a].cell,cell)===cell;
}
export function g2EchoPaths(s:GameState,a:number):Record<string,string[]>{
 const cells=map(s).cells.map(x=>x.id),origin=s.players[a].cell,options:Record<string,string[]>={};
 for(const first of cells){
  if(!stepLegal(s,a,first)||map(s).map[first].region==='山洞')continue;
  const projected={...s,players:s.players.map((q,i)=>i===a?{...q,cell:first}:q)};
  for(const second of cells)if(second!==origin&&stepLegal(projected,a,second))options[`${first}:${second}`]=[first,second];
 }
 return options;
}
export function g2CardSource(c:PendingCard):G2Source {
 return {identity:`card:${c.definition}`,root:`card:${c.serial}`,source:c.actor,active:false};
}
function cardActual(s:GameState,c:PendingCard,a:number){
 return onBoard(s,a)&&!c.cancelled.includes(a)&&cardEffectAllowed(s as State,a,c.definition,c.effect)&&
  p4DPendingAttackAllowed(s,c,a)&&!c.stage4?.officeExempt?.includes(a);
}
function actual(s:GameState,a:number,src:G2Source){
 if(src.identity.startsWith('skill:'))return roleEffectAllowed({origin:'role-active',actor:src.source,roleModifiers:[]},s.players[a]);
 const c=s.cardStack?.stack.at(-1);return Boolean(c&&c.g2?.source.root===src.root&&!c.countered&&g2CardTargets(c).includes(a)&&cardActual(s,c,a));
}
function g2CardTargets(c:PendingCard):number[]{
 // Response modifications are normally not recipient effects. An elbow
 // response also applies actual AP/HP loss to the original attacker.
 return c.responseTo!==null?['basic-002','basic-028'].includes(c.definition)&&c.g2?.responseTarget!==undefined?[c.g2.responseTarget]:[]:c.targets;
}
/** Card-side entry after cancellation and run/range gates; cancellations
 * remove one recipient, never the whole pending card or its ownership. */
function denyPortion(c:PendingCard,a:number){
 if(c.cancelled.includes(a))return;
 c.cancelled.push(a);
 if(c.g2)(c.g2.denied??=[]).push(a);
}
export function g2CardRecipients(s:GameState,c:PendingCard,after:Task[]):boolean {
 const info=c.g2;if(!info||info.checked)return false;info.checked=true;
 const actualTargets=g2CardTargets(c).filter(a=>cardActual(s,c,a));
 for(const a of actualTargets)if(!g2RecipientAllowed(s,a,info.source))denyPortion(c,a);
 const tasks=g2Recipients(s,info.source,actualTargets,[]);
 if(!tasks.length)return false;s.queue.unshift(...tasks,...after);return true;
}
export function g2RecheckCardRange(s:GameState,c:PendingCard){
 if((!c.g2?.recheck?.length&&!c.g3?.recheck)||!onBoard(s,c.actor)||c.g3?.death)return;
 const m=map(s).map,origin=m[s.players[c.actor].cell].region;
 const def=runtimeForVersion(s.version).cards[c.definition as keyof ReturnType<typeof runtimeForVersion>['cards']];
 for(const a of c.targets){
  if(c.cancelled.includes(a))continue;
  const cell=s.players[a].cell,region=m[cell]?.region;
  const inRange=onBoard(s,a)&&(c.definition==='basic-002'?region===origin:def.type==='attack'||c.definition==='basic-007'?stage4CardRange(s,c.actor,def,cell):
   c.definition==='basic-019'?region===origin||neighboringForVersion(s.version,origin,region):true);
  if(!inRange)c.cancelled.push(a);
 }
}
export function g2CloseCard(s:GameState,c:PendingCard,abortedRepeat=false){
 if(c.g2&&(g3Part(c)!==1||abortedRepeat))g2RecipientClear(s,c.g2.source);
}
export function g2RecipientTask(s:GameState,t:Task,now:number,p:Stage3Ports):boolean {
 const g=s.p4?.g2;if(!g)return false;
 const a=t.actor!;
 if(t.action==='g2-clear-recipients'){g2RecipientClear(s,t.data as G2Source);return true;}
 if(t.action==='g2-echo'){
  const src=t.data as G2Source;
  if(!canEcho(s,a,src)||!actual(s,a,src)||g.passed[key(src,a)])return true;
  g.passed[key(src,a)]='offered';g.echo=src;
  p.select(s,'g2-echo',a,now,{source:src.source,data:{identity:src.identity}});return true;
 }
 if(t.action==='g2-echo-step'){
  const {from,to,root}=t.data as {from:string;to:string;root:string};
  if(s.players[a].cell===from&&stepLegal(s,a,to))s.queue.unshift(...p.relocate(s,a,to,true,false,true,{actor:a,root,kind:'move'}));
  return true;
 }
 return false;
}
export function g2RecipientChoose(s:GameState,cmd:Extract<Command,{type:'choose'}>,now:number,p:Stage3Ports,timeout:boolean):boolean {
 const g=s.p4?.g2,c=s.choice;if(!g||!c)return false;const a=c.actor;
 if(c.kind==='g2-echo'){
  if(!timeout&&(!exact(cmd,'accept')||cmd.accept!==undefined&&typeof cmd.accept!=='boolean'))throw Error('你说只接受发动确认');
  const src=g.echo;if(!src||g.passed[key(src,a)]!=='offered')throw Error('你说来源已失效');
  g.echo=null;if(timeout||!cmd.accept||!canEcho(s,a,src)||!actual(s,a,src))return true;
  const die=p.die(s,'你说',a,'judgment'),q=s.players[a];
  if(die<=2){
   g.passed[key(src,a)]='cancelled';const card=s.cardStack?.stack.at(-1);
   if(src.identity.startsWith('card:')&&card?.g2?.source.root===src.root)denyPortion(card,a);
  }else if(die===3){if(!g3EffectiveDraw(s,a))p.draw(s,a,2);}
  else if(die===4){const options=g2EchoPaths(s,a);if(Object.keys(options).length){p.select(s,'g2-echo-move',a,now,{options});}}
  else if(die===5)gainAp(s as State,a,2);
  else {
   q.maxHp++;
   // +1 ceiling and at most +1 HP are not a food or a request for the
   // equipped heal-to-full effect. Existing wound caps still constrain HP.
   const ceiling=q.maxHp-(s.stage3?.f?.wounds[a]??0),gain=Math.max(0,Math.min(1,ceiling-q.hp));q.hp+=gain;hCooperateHeal(s,a,gain);hObserveHp(s);
  }
  p.emit(s,'skill',`S${a+1} 你说：${die<=2?'本次对我无效':die===3?'尝试摸2张牌':die===4?'可选两步移动':die===5?'尝试获得2AP':'生命上限+1'}`);
  return true;
 }
 if(c.kind==='g2-echo-move'){
  if(!timeout&&(!exact(cmd,'option')||cmd.option!==undefined&&typeof cmd.option!=='string'))throw Error('你说移动只接受路径选项');
  if(timeout||cmd.option===undefined)return true;
  const path=c.options?.[cmd.option],legal=g2EchoPaths(s,a)[cmd.option];
  if(!path||!legal||path[0]!==legal[0]||path[1]!==legal[1])throw Error('你说移动路径已失效');
  const root=`g2-echo-${c.id}`,from=s.players[a].cell;
  const parent=s.cardStack?.stack.at(-1);if(parent?.g2)(parent.g2.recheck??=[]).push(a);
  s.queue.unshift(task('g2-echo-step',{actor:a,data:{from,to:path[0],root}}),task('g2-echo-step',{actor:a,data:{from:path[0],to:path[1],root}}));
  return true;
 }
 return false;
}
