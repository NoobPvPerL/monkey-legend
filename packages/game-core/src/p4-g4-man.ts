import {distanceForVersion,hasP4G4Rules,mapForVersion,neighboringForVersion} from '../../game-data/src/index';
import {roleEffectAllowed} from './character-effects';
import {discardCards} from './exercise';
import {dPay} from './p3-d';
import {hActiveAllowed} from './p3-h-active';
import {p4DDamageAllowed,p4DTeleportAllowed} from './p4-d';
import {g2RecipientAllowed,g2RecipientClear,g2Recipients} from './p4-g2-recipient';
import {g2Protected,g2SkillSource,type G2Source} from './p4-g2-state';
import {g4CriticalHeal} from './p4-g4-lifecycle';
import {g4ActionTurn,type G4Zero} from './p4-g4-state';
import {relocationCell} from './playtest';
import type {Stage3Ports} from './stage3-engine';
import {elbowPushCells} from './stage3-roles';
import {boardEmptyEntry,boardSingleProtected,onBoard} from './stage4-board';
import type {Command,DamageHit,GameState,Task} from './types';

type Chain={id:number;actor:number;zero:number|null;src:G2Source;visited:number[];stage:'hit'|'steer'|'pushing'|'next';loss:number|null;moved:boolean};
export interface G4ManState {used:number[];chains:Chain[]}
type Choose=Extract<Command,{type:'choose'}>;
type Skill=Extract<Command,{type:'skill'}>;
const state=(s:GameState)=>hasP4G4Rules(s.version)?s.p4?.g4?.man:undefined;
const job=(action:string,c:Chain):Task=>({kind:'stage3',action,actor:c.actor,data:{id:c.id}});
const need=(v:unknown,m:string)=>{if(!v)throw Error(m);};
const commandKeys=['type','id','revision','actor'];
const current=(c:Chain)=>c.visited.at(-1)!;
const isMan=(s:GameState,a:number)=>s.players[a]?.character==='god-016';
const critical=(s:GameState,a:number,id:number)=>s.p4?.g4?.zeros.some(z=>z.id===id&&z.actor===a&&z.first&&z.stage==='response');
const canAct=(s:GameState,a:number,id:number|null)=>isMan(s,a)&&(onBoard(s,a)||id!==null&&critical(s,a,id)&&
 s.players[a].hp===0&&s.players[a].eliminated===null&&!s.players[a].godState?.eliminated&&s.players[a].maxHp>0&&s.stage3!.deathTurns[a]!==-1&&!s.stage4!.offMap[a]);
const funded=(s:GameState,a:number)=>s.players[a].ap>=1&&s.players[a].hand.length>=1;
const origin=(src:G2Source)=>src.active?'role-active' as const:'role-locked' as const;
const srcPreview=(s:GameState,a:number,active:boolean):G2Source=>({identity:'skill:g4-man',source:a,root:s.p4!.g2!.serial+1,active});
export const g4ManInitial=():G4ManState=>({used:[-1,-1,-1,-1],chains:[]});
export const g4ManPending=(s:GameState)=>Boolean(state(s)?.chains.length);
const find=(s:GameState,a:number,id:number)=>state(s)?.chains.find(c=>c.actor===a&&c.id===id);
function ranges(s:GameState,a:number,t:number){
 const m=mapForVersion(s.version).map,from=m[s.players[a].cell]?.region,to=m[s.players[t].cell]?.region;
 return from!==undefined&&to!==undefined&&(from===to||neighboringForVersion(s.version,from,to));
}
function fits(s:GameState,a:number,t:number,src:G2Source,checkLimits=true){
 return t!==a&&onBoard(s,t)&&ranges(s,a,t)&&roleEffectAllowed({origin:origin(src),actor:a,roleModifiers:[]},s.players[t])&&
  !boardSingleProtected(s,a,t)&&p4DDamageAllowed(s,{target:t,amount:1,source:a,category:'response'})&&
  (!checkLimits||g2RecipientAllowed(s,t,src));
}
function targets(s:GameState,a:number,src:G2Source,visited:readonly number[]=[]){
 return s.order.filter(t=>!visited.includes(t)&&fits(s,a,t,src));
}
export function g4ManAction(s:GameState,a:number){
 const g=state(s);
 const ok=g&&s.phase==='action'&&!s.choice&&s.active===a&&canAct(s,a,null)&&hActiveAllowed(s,a)&&g.used[a]!==g4ActionTurn(s)&&funded(s,a);
 const choices=ok?targets(s,a,srcPreview(s,a,true)):[];
 return {available:choices.length>0,targets:choices};
}
function start(s:GameState,a:number,target:number,zero:number|null,p:Stage3Ports){
 const g=state(s)!,gs=s.p4!.g4!,player=s.players[a];
 need(canAct(s,a,zero)&&funded(s,a)&&Number.isSafeInteger(gs.serial+1),'连肘缺少有效角色、费用或事件');
 const src=g2SkillSource(s,a,'g4-man',zero===null);
 const chain:Chain={id:++gs.serial,actor:a,zero,src,visited:[target],stage:'hit',loss:null,moved:false};
 g.chains.push(chain);
 const cards=[...player.hand],ap=player.ap;player.hand=[];discardCards(s,cards);dPay(s,a,ap);
 p.emit(s,'skill',`S${a+1} ${zero===null?'连肘':'牢'}：支付${ap}AP与${cards.length}张手牌`);
 s.queue.unshift(...g2Recipients(s,src,[target],[job('g4-man-hit',chain)]));
}
export function g4ManStart(s:GameState,cmd:Skill,_now:number,p:Stage3Ports){
 const a=cmd.actor,target=cmd.target,g=state(s),act=g4ManAction(s,a);
 need(g&&Object.keys(cmd).every(k=>commandKeys.includes(k)||k==='kind'||k==='target')&&
  typeof target==='number'&&act.available&&act.targets.includes(target),'连肘目标、费用或次数无效');
 g!.used[a]=g4ActionTurn(s);
 s.phase='resolving';s.queue.push({kind:'stage3',action:'p4c-end'});
 start(s,a,target!,null,p);
}
export function g4ManCritical(s:GameState,z:G4Zero,now:number,p:Stage3Ports):boolean{
 const a=z.actor;
 if(!state(s)||!z.first||!critical(s,a,z.id)||!canAct(s,a,z.id)||!funded(s,a))return false;
 const choices=targets(s,a,srcPreview(s,a,false));
 if(!choices.length)return false;
 p.select(s,'g4-elbow-first',a,now,{targets:choices,data:{id:z.id}});return true;
}
/** Called only for the original prepared hit, including a fully shielded hit. */
export function g4ManDamage(s:GameState,h:DamageHit,loss:number){
 if(h.g4Man===undefined||h.source===null)return;
 const c=find(s,h.source,h.g4Man);
 if(c?.stage==='hit'&&current(c)===h.target&&c.loss===null&&h.g2Source?.root===c.src.root)c.loss=loss;
}
const moveRoot=(c:Chain)=>`g4-man:${c.id}:${current(c)}`;
/** Consent or another nested window may suspend a push. Re-check the same
 * one-cell legal landing on resumed application, not the stale choice list. */
export function g4ManAllowsMove(s:GameState,actor:number,cell:string,root:string,source:number|null,requested=cell):boolean{
 const g=state(s);if(!g||!root.startsWith('g4-man:'))return true;
 const c=g.chains.find(c=>current(c)===actor&&root===moveRoot(c));
 return Boolean(c?.stage==='pushing'&&(source!==c.actor||cell===requested&&pushCells(s,c).includes(cell)));
}
/** Only an actual legal position commit can record the chain's push, never a
 * proposed move, consent request or an unrelated movement during callbacks. */
export function g4ManMoved(s:GameState,actor:number,from:string,to:string,root:string,source:number|null){
 const c=state(s)?.chains.find(c=>c.actor===source&&current(c)===actor&&c.stage==='pushing'&&root===moveRoot(c));
 if(c&&from!==to)c.moved=true;
}
function close(s:GameState,c:Chain){
 g2RecipientClear(s,c.src);
 const g=state(s)!;g.chains=g.chains.filter(x=>x.id!==c.id);
}
function pushCells(s:GameState,c:Chain):string[]{
 const a=c.actor,target=current(c),from=s.players[target].cell,owner=s.players[a].cell;
 if(!canAct(s,a,c.zero)||!onBoard(s,target)||!roleEffectAllowed({origin:origin(c.src),actor:a,roleModifiers:[]},s.players[target])||
  g2Protected(s,target,a,origin(c.src)))return [];
 const d=distanceForVersion(s.version,owner,from);
 const st={...s,stage3:s.stage3!,farmClosed:s.classic?.farmClosed??false};
 return elbowPushCells(st,a,target).filter(to=>distanceForVersion(s.version,from,to)===1&&
  (d===0||distanceForVersion(s.version,owner,to)>d)&&p4DTeleportAllowed(s,target,to,'move')&&
  relocationCell(s,target,from,to)===to&&boardEmptyEntry(s,target,to,[target])&&!s.players.some(q=>q.seat!==target&&q.cell===to&&onBoard(s,q.seat)));
}
function reward(s:GameState,c:Chain,p:Stage3Ports){
 if(!c.loss||!canAct(s,c.actor,c.zero))return;
 const a=c.actor,q=s.players[a],before=q.hp;
 if(before===0){if(c.zero!==null&&c.loss>=0.5)g4CriticalHeal(s,a,1,p);return;}
 const naturalOverflow=Math.max(0,1-Math.max(0,q.maxHp-before));
 p.heal(s,a,1);
 const shield=Math.min(Math.max(0,2-q.shield),naturalOverflow);
 if(shield>0){q.shield+=shield;p.emit(s,'shield',`S${a+1} 连肘自然溢出：获得${shield}护盾 → ${q.shield}`);}
}
export function g4ManTask(s:GameState,t:Task,now:number,p:Stage3Ports):boolean{
 const action=t.action;if(!state(s)||!action?.startsWith('g4-man-'))return false;
 const c=find(s,t.actor!,(t.data as {id:number}).id);
 if(!c)return true;
 const a=c.actor,target=current(c);
 if(action==='g4-man-hit'){
  if(c.stage!=='hit'||!canAct(s,a,c.zero)||!fits(s,a,target,c.src)){close(s,c);return true;}
  const hit:DamageHit={target,amount:1,source:a,category:'response',g2Source:c.src,g4Man:c.id};
  s.queue.unshift(...p.damage(s,[hit]),job('g4-man-steer',c));return true;
 }
 if(action==='g4-man-steer'){
  if(c.stage!=='hit')return true;
  c.stage='steer';reward(s,c,p);
  if(c.loss===null||!onBoard(s,a)){close(s,c);return true;}
  const cells=pushCells(s,c);
  if(cells.length)p.select(s,'g4-elbow-push',a,now,{source:target,cells,data:{id:c.id}});
  else close(s,c);
  return true;
 }
 if(action==='g4-man-next'){
  if(c.stage!=='pushing')return true;
  if(!c.loss||!c.moved||!onBoard(s,a)||c.visited.length>=3){close(s,c);return true;}
  c.stage='next';const legal=targets(s,a,c.src,c.visited);
  if(legal.length)p.select(s,'g4-elbow-next',a,now,{targets:legal,data:{id:c.id}});else close(s,c);
  return true;
 }
 throw Error('未知连肘任务');
}
function answer(cmd:Choose,k:'target'|'cell',timeout:boolean){
 if(timeout)return null;
 const v=cmd[k],keys=Object.keys(cmd);
 need(keys.every(f=>commandKeys.includes(f)||f==='choice'||f===k||f==='accept')&&
  (v===undefined||v===null||(k==='cell'?typeof v==='string':typeof v==='number'&&Number.isInteger(v)))&&
  (cmd.accept===undefined||cmd.accept===false&&(v===undefined||v===null)),'连肘选择只接受合法目标、落格或放弃');
 return v??null;
}
export function g4ManChoose(s:GameState,cmd:Choose,_now:number,p:Stage3Ports,timeout:boolean):boolean{
 const c=s.choice;if(!state(s)||!c||!['g4-elbow-first','g4-elbow-push','g4-elbow-next'].includes(c.kind))return false;
 const a=c.actor,{id}=c.data as {id:number};
 if(c.kind==='g4-elbow-first'){
  const target=answer(cmd,'target',timeout);
  if(target!==null){need(typeof target==='number'&&critical(s,a,id)&&canAct(s,a,id)&&funded(s,a)&&
   c.targets?.includes(target)&&targets(s,a,srcPreview(s,a,false)).includes(target),'牢的目标或资源已失效');
   start(s,a,target as number,id,p);
  }return true;
 }
 const chain=find(s,a,id);need(chain,'连肘事件已失效');
 if(c.kind==='g4-elbow-push'){
  const cell=answer(cmd,'cell',timeout),t=current(chain!);
  need(chain!.stage==='steer','连肘撞位状态无效');
  if(cell===null){close(s,chain!);return true;}
  need(typeof cell==='string'&&c.source===t&&c.cells?.includes(cell)&&pushCells(s,chain!).includes(cell),'连肘撞位无效');
  chain!.stage='pushing';
  s.queue.unshift(...p.relocate(s,t,cell as string,false,false,true,{actor:a,kind:'move',root:moveRoot(chain!),g2Origin:origin(chain!.src)}),
   job('g4-man-next',chain!));
  return true;
 }
 const target=answer(cmd,'target',timeout);need(c.kind==='g4-elbow-next'&&chain!.stage==='next','连肘续击状态无效');
 if(target===null){close(s,chain!);return true;}
 need(typeof target==='number'&&onBoard(s,a)&&chain!.visited.length<3&&c.targets?.includes(target)&&
  targets(s,a,chain!.src,chain!.visited).includes(target),'连肘续击目标无效');
 chain!.visited.push(target as number);chain!.stage='hit';chain!.loss=null;chain!.moved=false;
 s.queue.unshift(...g2Recipients(s,chain!.src,[target as number],[job('g4-man-hit',chain!)]));return true;
}
export function g4ManValidate(s:GameState){
 const g=state(s);if(!g)return;
 const count=(x:unknown):x is number=>Number.isSafeInteger(x)&&Number(x)>=0;
 const choice=(c:Chain,k:string)=>s.choice?.actor===c.actor&&s.choice.kind===k&&(s.choice.data as {id?:number})?.id===c.id;
 const job=(c:Chain,actions:readonly string[])=>s.queue.some(t=>t.kind==='stage3'&&t.actor===c.actor&&actions.includes(t.action??'')&&(t.data as {id?:number})?.id===c.id);
 const seat=(x:unknown)=>count(x)&&x<4;
 need(Object.keys(g).length===2&&Array.isArray(g.used)&&g.used.length===4&&g.used.every((n,a)=>n===-1||count(n)&&n<=s.stage3!.turn&&isMan(s,a))&&
  Array.isArray(g.chains)&&new Set(g.chains.map(c=>c.id)).size===g.chains.length&&g.chains.every(c=>
   Object.keys(c).length===8&&count(c.id)&&c.id>0&&c.id<=s.p4!.g4!.serial&&seat(c.actor)&&isMan(s,c.actor)&&
   (c.zero===null||count(c.zero)&&c.zero>0&&critical(s,c.actor,c.zero))&&
   c.src?.identity==='skill:g4-man'&&count(c.src.root)&&c.src.root>0&&c.src.root<=s.p4!.g2!.serial&&c.src.source===c.actor&&c.src.active===(c.zero===null)&&
   Array.isArray(c.visited)&&c.visited.length>=1&&c.visited.length<=3&&new Set(c.visited).size===c.visited.length&&
   c.visited.every(t=>seat(t)&&t!==c.actor)&&['hit','steer','pushing','next'].includes(c.stage)&&
   (c.loss===null||Number.isSafeInteger(2*c.loss)&&c.loss>=0)&&typeof c.moved==='boolean'&&
   (c.stage==='hit'&&job(c,['g4-man-hit','g4-man-steer'])||c.stage==='steer'&&choice(c,'g4-elbow-push')||
    c.stage==='pushing'&&job(c,['g4-man-next'])||c.stage==='next'&&choice(c,'g4-elbow-next'))),
  '真正的man连肘账本无效');
}
