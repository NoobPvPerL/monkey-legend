import {distanceForVersion,hasP4G3Rules,mapForVersion,runtimeForVersion} from '../../game-data/src/index';
import {roleEffectAllowed} from './character-effects';
import {hActiveAllowed} from './p3-h-active';
import {hObserveHp} from './p3-h-state';
import {hCooperateHeal} from './p3-h-links';
import {g3EffectiveDraw} from './p4-g3-state';
import {g4ActionTurn} from './p4-g4-state';
import {g1Banned} from './p4-g1';
import {g2RecipientAllowed} from './p4-g2-recipient';
import {g2Protected,type G2Source} from './p4-g2-state';
import {p4DDamageAllowed,p4DTeleportAllowed} from './p4-d';
import {gCardTargetAllowed} from './p3-g-observer';
import {dBallAllowed} from './p3-d';
import {discardCards} from './exercise';
import {relocationCell} from './playtest';
import {canEnterWithMount,mountMovementBlocked,type ResourceState} from './stage3-resources';
import {beginCard,type CardStackState,type PendingCard} from './stage3-card-stack';
import {stage3AttackTargets,type Stage3Ports} from './stage3-engine';
import {boardEmptyEntry,boardSingleProtected,onBoard} from './stage4-board';
import type {Command,GameState,Task} from './types';

export interface G3Card {force?:'six-ba'|'first-ball';copy?:1|2;root?:number;move?:true;death?:number;virtual?:true;recheck?:true;origin?:string}
export interface G3Barrage {actor:number;death:number;origin:string;team:string;cards:string[];ap:number;candidates:number[];targets:number[]|null;sent:number}
interface Swing{from:string;path:string[];kind:'move'|'teleport';root:string}
type State=GameState&ResourceState;
const task=(action:string,extra:Partial<Task>={}):Task=>({kind:'stage3',action,...extra});
const need=(value:unknown,message:string):void=>{if(!value)throw Error(message);};
const enemy=(s:GameState,a:number,t:number)=>t!==a&&(s.mode==='ffa'||s.players[t].team!==s.players[a].team);
const role=(s:GameState,a:number,t:number)=>roleEffectAllowed({origin:'role-locked',actor:a,roleModifiers:[]},s.players[t]);
const ground=(s:GameState)=>mapForVersion(s.version);
const exact=(cmd:Command,key:string)=>Object.keys(cmd).every(k=>['type','actor','id','revision','choice',key].includes(k));
const chooseTargets=(x:unknown,candidates:number[]):x is number[]=>Array.isArray(x)&&x.length<=3&&new Set(x).size===x.length&&x.every(t=>Number.isInteger(t)&&candidates.includes(t));
const g3=(s:GameState)=>s.p4?.g3;
export const g3Enabled=(s:{version?:string})=>hasP4G3Rules(s.version);
export const g3IsAncestor=(s:GameState,a:number)=>g3Enabled(s)&&s.players[a].character==='god-012';
export const g3Force=(c:PendingCard)=>c.g3?.force;
export const g3Part=(c:PendingCard)=>c.g3?.copy??c.g?.copy;
export const g3Virtual=(c:PendingCard)=>c.g1Power!==undefined||c.g3?.virtual===true;
export const g3FirstBall=(s:GameState,a:number)=>g3IsAncestor(s,a)&&s.active===a&&g3(s)?.dodgeFirst[a]!==g4ActionTurn(s);
export function g3CardActions(s:GameState,a:number){
 const sixBA=g3Enabled(s)&&s.players[a].character==='god-001'&&onBoard(s,a)&&hActiveAllowed(s,a);
 const ancestor=g3IsAncestor(s,a)&&onBoard(s,a)&&!g1Banned(s,a,'basic-009');
 const ballTargets=ancestor?stage3AttackTargets(s,a,'basic-009').filter(t=>role(s,a,t)):[];
 return {sixBA,firstBall:ancestor&&g3FirstBall(s,a),ballTargets};
}
/** All callers finish validating authority, identity, target and base fee before this draw. */
export function g3SixRoll(s:GameState,a:number,definition:string,opt:unknown,p:Stage3Ports):number {
 if(g3Enabled(s))need(!g1Banned(s,a,definition),'传承：不能提交此身份牌');
 if(opt===undefined||opt===false)return 0;
 need(opt===true&&g3CardActions(s,a).sixBA,'当前不能发动比较强势的技能');
 return p.die(s,'比较强势的技能',a,'judgment');
}
export function g3HitFlag(s:GameState,a:number,definition:string,opt:unknown):boolean {
 if(opt!==undefined&&opt!==false)need(opt===true&&definition==='basic-009'&&g3FirstBall(s,a),'本次不是始祖奶龙本个人回合首次躲避球');
 return opt===true;
}
export function g3CommitCard(s:GameState,c:PendingCard,result:number,highest:boolean,p:Stage3Ports){
 const g=g3(s),a=c.actor,q=s.players[a];
 if(!g)return;
 if(c.definition==='basic-009'&&g3FirstBall(s,a))g.dodgeFirst[a]=g4ActionTurn(s);
 const equipment=runtimeForVersion(s.version).cards[c.definition as import('../../game-data/src/index').CardId].type==='equipment';
 if(!equipment&&(highest||result===1||result===4||result===2))c.effect.roleModifiers=[...c.effect.roleModifiers,{actor:a,kind:highest?'other':result===2?'cost':'active'}];
 if(highest||result===1){
  c.g3={force:highest?'first-ball':'six-ba'};c.counter=null;
  p.emit(s,'skill',highest?'躲避球的王者：首球最高命中':'比较强势的技能：原直接牌效强制');
 }else if(result===3){
  c.g3={move:true};s.queue.unshift(task('g3-six-move',{actor:a,serial:c.serial}));
 }else if(result===4&&!equipment){
  c.g3={copy:1,root:c.serial};
 }else if(result===5){if(!g3EffectiveDraw(s,a))p.draw(s,a,1);}
 else if(result===6){
  q.maxHp++;
  const gain=Math.max(0,Math.min(1,q.maxHp-(s.stage3?.f?.wounds[a]??0)-q.hp));q.hp+=gain;
  hCooperateHeal(s,a,gain);hObserveHp(s);
 }
}
function stepLegal(s:GameState,a:number,from:string,to:string,kind:Swing['kind'],voluntary=false){
 if(!onBoard(s,a)||mountMovementBlocked(s as State,a)&&voluntary||kind==='move'&&distanceForVersion(s.version,from,to)!==1||
    !p4DTeleportAllowed(s,a,to,kind)||!boardEmptyEntry(s,a,to,[a])||!canEnterWithMount(s as State,a,to))return false;
 return relocationCell(s,a,from,to)===to;
}
function moveCells(s:GameState,a:number){return onBoard(s,a)?ground(s).cells.filter(x=>stepLegal(s,a,s.players[a].cell,x.id,'move',true)).map(x=>x.id):[];}
export function g3SwingTasks(s:GameState,a:number,from:string,path:string[],kind:Swing['kind'],root:string):Task[]{
 const g=g3(s);if(!g||!g3IsAncestor(s,a)||!onBoard(s,a)||!path.length||path.at(-1)===from||!ground(s).map[from]||
   path.at(-1)!==s.players[a].cell||g.swingRoots.includes(root))return [];
 g.swingRoots.push(root);
 return [task('g3-swing',{actor:a,data:{from,path:[...path],kind,root}})];
}
function swingTargets(s:GameState,a:number){return s.order.filter(t=>t!==a&&onBoard(s,t)&&role(s,a,t)&&!g2Protected(s,t,a,'role-locked'));}
function passengerPath(s:GameState,t:number,data:Swing):string[]{
 const m=ground(s).map,out:string[]=[];let from=data.from,at=s.players[t].cell;
 for(const next of data.path){
  const src=m[from],n=m[next],p=m[at];
  if(!src||!n||!p)return [];
  const target=m[`r${p.row+n.row-src.row}c${p.col+n.col-src.col}`];
  if(!target||target.id===at)return [];
  const probe={...s,players:s.players.map(q=>q.seat===t?{...q,cell:at}:q)};
  if(!stepLegal(probe,t,at,target.id,data.kind)||data.kind==='move'&&m[target.id].region==='山洞'&&out.length+1<data.path.length)return [];
  out.push(target.id);from=next;at=target.id;
 }
 return out;
}
export function g3BarrageOwned(s:GameState):string[]{return g3(s)?.barrage.flatMap(x=>x.cards)??[];}
export function g3DeathResolving(s:GameState):boolean{
 return Boolean(g3(s)?.barrage.length||g3(s)&&(s.choice?.kind==='g3-abandon'||s.queue.some(t=>t.action==='g3-abandon'||t.action==='g3-abandon-hit')));
}
const deathSource=(a:number,death:number):G2Source=>({identity:'skill:g3-abandon',root:`death:${a}:${death}`,source:a,active:false});
export function g3ReserveDeath(s:GameState,a:number,snapshot:{id:number;ap:number;hand:string[]}):Task[]{
 const g=g3(s);if(!g)return [];
 const q=s.players[a],targets=s.order.filter(t=>onBoard(s,t)&&enemy(s,a,t)&&role(s,a,t));const death=snapshot.id;
 if(q.character==='god-001')return snapshot.hand.length?targets.map(target=>task('g3-abandon',{actor:a,target,data:{death,x:snapshot.hand.length}})):[];
 if(q.character!=='god-012'||snapshot.ap+snapshot.hand.length===0)return [];
 need(Number.isSafeInteger(snapshot.ap)&&snapshot.ap>=0&&new Set(snapshot.hand).size===snapshot.hand.length&&snapshot.hand.every(c=>q.hand.includes(c))&&!g.barrage.some(x=>x.actor===a&&x.death===death),'陨落实体预留无效');
 if(!targets.length)return [];
 q.hand=q.hand.filter(c=>!snapshot.hand.includes(c));q.ap=0;
 g.barrage.push({actor:a,death,origin:q.cell,team:q.team,cards:[...snapshot.hand],ap:snapshot.ap,candidates:targets,targets:null,sent:0});
 return [task('g3-barrage',{actor:a,data:{death}})];
}
function barrage(s:GameState,a:number,id:number){return g3(s)?.barrage.find(x=>x.actor===a&&x.death===id);}
function volleyChoices(s:GameState,b:G3Barrage){
 if(g1Banned(s,b.actor,'basic-009'))return [];
 const src:G2Source={identity:'card:basic-009',root:`card:${s.cardStack!.serial+1}`,source:b.actor,active:false};
 return (b.targets??b.candidates).filter(t=>g2RecipientAllowed(s,t,src)&&onBoard(s,t)&&(s.mode==='ffa'||s.players[t].team!==b.team)&&
 role(s,b.actor,t)&&dBallAllowed(s,b.actor,t)&&gCardTargetAllowed(s,b.actor,t,'basic-009')&&!boardSingleProtected(s,b.actor,t)&&
 p4DDamageAllowed(s,{target:t,amount:1,source:b.actor,category:'attack',g3OriginCell:b.origin}));}
function volleyDone(s:GameState,b:G3Barrage){
 discardCards(s,b.cards);const g=g3(s)!;g.barrage.splice(g.barrage.indexOf(b),1);
}
export function g3CardTask(s:GameState,t:Task,now:number,p:Stage3Ports):boolean{
 const g=g3(s);if(!g)return false;const a=t.actor!,target=t.target!,c=s.cardStack?.stack.at(-1);
 if(t.action==='g3-six-move'){
  if(c&&c.serial===t.serial&&c.g3?.move){const cells=moveCells(s,a);if(cells.length)p.select(s,'g3-six-move',a,now,{cells,data:{serial:c.serial}});}return true;
 }
 if(t.action==='g3-swing'){
  const targets=swingTargets(s,a);if(onBoard(s,a)&&targets.length)p.select(s,'g3-swing',a,now,{targets,data:t.data});return true;
 }
 if(t.action==='g3-swing-seat'){
  const d=t.data as Swing;if(!swingTargets(s,a).includes(target))return true;
  let from=s.players[target].cell;
  const jobs=passengerPath(s,target,d).map(to=>{const t=task('g3-swing-step',{actor:a,target,data:{from,to,kind:d.kind,root:d.root}});from=to;return t;});
  s.queue.unshift(...jobs);return true;
 }
 if(t.action==='g3-swing-step'){
  const d=t.data as {from:string;to:string;kind:Swing['kind'];root:string};
  if(s.players[target].cell===d.from&&swingTargets(s,a).includes(target)&&stepLegal(s,target,d.from,d.to,d.kind)){
   s.queue.unshift(...p.relocate(s,target,d.to,false,false,true,{actor:a,root:d.root,kind:d.kind,g2Origin:'role-locked',g3NoRedirect:true}));
  }return true;
 }
 if(t.action==='g3-abandon'){
  const {death,x}=t.data as {death:number;x:number};
  const src=deathSource(a,death);if(!onBoard(s,target)||!role(s,a,target)||!p4DDamageAllowed(s,{target,amount:1,source:a,category:'response'})||!g2RecipientAllowed(s,target,src))return true;
  const hand=s.players[target].hand,short=Math.max(0,x-hand.length),n=Math.min(x,hand.length);
  const hit=short>0?task('g3-abandon-hit',{actor:a,target,data:{death,short}}):null;
  if(hit)s.queue.unshift(hit);
  if(n&&!g2Protected(s,target,a,'role-locked'))p.select(s,'g3-abandon',target,now,{source:a,count:n,cards:[...hand],data:{death,x}});
  return true;
 }
 if(t.action==='g3-abandon-hit'){
  const {death,short}=t.data as {death:number;short:number};
  if(onBoard(s,target))s.queue.unshift(...p.damage(s,[{target,amount:short,source:a,category:'response',trueDamage:true,directHp:true,g2Source:deathSource(a,death)}]));
  return true;
 }
 if(t.action==='g3-barrage'){
  const {death,continued}=t.data as {death:number;continued?:boolean},b=barrage(s,a,death);if(!b)return true;
  const choices=volleyChoices(s,b);
  if(!choices.length||(!b.ap&&!b.cards.length)){volleyDone(s,b);return true;}
  if(b.targets===null){p.select(s,'g3-barrage',a,now,{targets:choices,data:{death}});return true;}
  if(b.sent&&b.sent%8===0&&!continued){p.select(s,'g3-barrage-continue',a,now,{data:{death}});return true;}
  const physical=b.cards.shift();if(!physical)b.ap--;if(physical)s.resolving.push(physical);b.sent++;
  const effect={origin:'role-locked' as const,actor:a,faction:s.players[a].faction,roleModifiers:[]};
  const pending=beginCard(s as State&CardStackState,a,physical??'','basic-009',[choices[0]],effect,now,null,1,undefined,{death,origin:b.origin,...(!physical?{virtual:true}:{})});
  pending.stage4={officeExempt:[]};
  p.emit(s,'play',`S${a+1} 始祖奶龙的陨落：第${b.sent}枚躲避球`);
  s.phase='resolving';s.queue.unshift(task('counter',{serial:pending.serial}),task('continue',{serial:pending.serial}),task('g3-barrage',{actor:a,data:{death}}));
  return true;
 }
 return false;
}
export function g3CardChoose(s:GameState,cmd:Extract<Command,{type:'choose'}>,_now:number,p:Stage3Ports,timeout:boolean):boolean{
 const c=s.choice,g=g3(s);if(!c||!g)return false;const a=c.actor;
 if(c.kind==='g3-six-move'){
  if(!timeout)need(exact(cmd,'cell')&&(cmd.cell===undefined||cmd.cell===null||typeof cmd.cell==='string'),'只接受单格移动意图');
  if(!timeout&&cmd.cell){
   const pending=s.cardStack!.stack.at(-1);need(pending?.serial===(c.data as {serial:number}).serial&&pending?.g3?.move&&c.cells?.includes(cmd.cell)&&moveCells(s,a).includes(cmd.cell),'单格移动选择已失效');
   pending!.g3!.recheck=true;
   s.queue.unshift(...p.relocate(s,a,cmd.cell,true,false,true,{actor:a,root:`g3-six-${pending!.serial}`,kind:'move'}));
  }return true;
 }
 if(c.kind==='g3-swing'){
  const targets=timeout||cmd.targets===undefined?[]:cmd.targets;
  need((timeout||exact(cmd,'targets'))&&chooseTargets(targets,c.targets??[]),'摇摆目标无效');
  s.queue.unshift(...s.order.filter(t=>targets.includes(t)).map(target=>task('g3-swing-seat',{actor:a,target,data:c.data})));return true;
 }
 if(c.kind==='g3-abandon'){
  const cards=timeout?[...s.players[a].hand].sort().slice(0,c.count):cmd.cards??[];
  need((timeout||exact(cmd,'cards'))&&Array.isArray(cards)&&cards.length===c.count&&new Set(cards).size===cards.length&&cards.every(x=>c.cards?.includes(x)&&s.players[a].hand.includes(x)),'自暴自弃弃牌输入无效');
  s.players[a].hand=s.players[a].hand.filter(x=>!cards.includes(x));discardCards(s,cards);
  p.emit(s,'discard',`S${a+1} 自暴自弃：弃置${cards.length}张牌`);return true;
 }
 if(c.kind==='g3-barrage'||c.kind==='g3-barrage-continue'){
  const {death}=c.data as {death:number};const b=barrage(s,a,death);need(b&&s.players[a].hp===0,'陨落待发记录已失效');
  if(c.kind==='g3-barrage'){
   const targets=timeout?c.targets??[]:cmd.targets===undefined?[]:cmd.targets;
   need((timeout||exact(cmd,'targets'))&&chooseTargets(targets,c.targets??[]),'陨落目标或顺序无效');
   if(!targets.length){volleyDone(s,b!);return true;}
   b!.targets=[...targets];
  }else{
   if(!timeout)need(exact(cmd,'accept')&&(cmd.accept===undefined||typeof cmd.accept==='boolean'),'陨落续发输入无效');
   if(!timeout&&cmd.accept===false){volleyDone(s,b!);return true;}
  }
  s.queue.unshift(task('g3-barrage',{actor:a,data:{death,...(c.kind==='g3-barrage-continue'?{continued:true}:{})}}));return true;
 }
 return false;
}
