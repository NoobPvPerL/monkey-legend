import {distanceForVersion,hasP4G4Rules,mapForVersion} from '../../game-data/src/index';
import {g0Awaken,g0Rescued} from './p4-g0';
import {g4ActionTurn,g4HasZero,g4Role,g4State,g4Uncapped,type G4Zero} from './p4-g4-state';
import {g2Protected,g2SkillSource,type G2Source} from './p4-g2-state';
import {g2RecipientAllowed,g2RecipientClear,g2Recipients} from './p4-g2-recipient';
import {g3EffectiveDraw} from './p4-g3-state';
import {discardCards} from './exercise';
import {p4ApBonus} from './p4-policy';
import {onBoard,boardEmptyEntry} from './stage4-board';
import {roleEffectAllowed} from './character-effects';
import {gainAp,resourceHealing,type ResourceState} from './stage3-resources';
import {hActiveAllowed} from './p3-h-active';
import {hCooperateHeal} from './p3-h-links';
import {hObserveHp,hState} from './p3-h-state';
import {p4DTeleportAllowed} from './p4-d';
import {g4ManCritical} from './p4-g4-man';
import type {Command,DamageHit,GameState,Task} from './types';
import type {Stage3Ports} from './stage3-engine';

const need=(ok:unknown,m:string)=>{if(!ok)throw Error(m);};
const task=(action:string,extra:Partial<Task>={}):Task=>({kind:'stage3',action,...extra});
const state=(s:GameState)=>s as GameState&ResourceState;
const isHowl=(s:GameState,a:number)=>s.players[a]?.character==='god-008'&&Boolean(g4Role(s,a));
const isQ=(s:GameState,a:number)=>s.players[a]?.character==='god-004'&&Boolean(g4Role(s,a));
const effect=(a:number)=>({origin:'role-active' as const,actor:a,roleModifiers:[]});

/** Keep the exact prepared hit's authority; never infer source from a card stack/log. */
export function g4InjuryBase(s:GameState,h:DamageHit):number{
 if(!hasP4G4Rules(s.version)||h.amount<=0||h.source===null||h.category==='environment'||g4State(s).vulnerability[h.target]===null)return h.amount;
 return h.amount+1;
}
function rewardHowl(s:GameState,a:number,p:Stage3Ports){
 if(!isHowl(s,a)||!onBoard(s,a))return;
 g4Role(s,a)!.howl++;if(!g3EffectiveDraw(s,a))p.draw(s,a,1);gainAp(state(s),a,1);
 p.emit(s,'skill',`S${a+1} 开机：howl+1`);
}
export function g4HowlFood(s:GameState,a:number,p:Stage3Ports){
 if(!isHowl(s,a)||!onBoard(s,a))return;g4Role(s,a)!.howl++;p.emit(s,'skill',`S${a+1} 使用食物：howl+1`);
}
export function g4Loss(s:GameState,h:DamageHit,loss:number,frame:number,hit:number,first:boolean,p:Stage3Ports):G4Zero|undefined{
 if(!hasP4G4Rules(s.version)||loss<=0)return;
 const a=h.target,role=g4Role(s,a),victim=s.players[a],g=g4State(s);
 if(role){need(role.loss?.frame!==frame||role.loss.hit!==hit,'真实失血已经登记');role.loss={frame,hit};}
 // A shielded or rejected hit does not reach this path. Self damage qualifies once.
 if(victim.hp>0)rewardHowl(s,a,p);
 if(h.source!==null&&h.source!==a)rewardHowl(s,h.source,p);
 if(victim.hp>0)return;
 const id=g.serial+1;need(Number.isSafeInteger(id)&&!g4HasZero(s,a),'归零事件已经登记');g.serial=id;
 if(role)role.zero=id;
 if(first&&isHowl(s,a)){role!.howl+=3;p.emit(s,'skill',`S${a+1} 振奋人心：howl+3`);}
 const permanent=s.stage3!.deathTurns[a]===-1||victim.maxHp===0&&!g4Uncapped(s,a);
 const z:G4Zero={id,actor:a,frame,hit,source:h.source,first,recovered:false,stage:permanent?'finalize':'medicine'};
 g.zeros.push(z);return permanent?undefined:z;
}
function zero(s:GameState,id:number):G4Zero{
 const zs=g4State(s).zeros,z=zs.slice().reverse().find(z=>z.stage!=='finalize');
 need(z?.id===id,'临危选择已失效');return z!;
}
/** A closed fatal hit still belongs to its own frame, not the next
 * recipient’s rescue or a nested damage frame. Release only when that
 * exact frame is ready for the existing ordered death/kill finalizer. */
export function g4ReleaseFrame(s:GameState,frame:number){
 if(!hasP4G4Rules(s.version))return;
 const g=g4State(s);g.zeros=g.zeros.filter(z=>z.stage!=='finalize'||z.frame!==frame);
}
function canRecover(s:GameState,a:number){const q=s.players[a];return q.hp===0&&q.eliminated===null&&!q.godState?.eliminated&&s.stage3!.deathTurns[a]!==-1&&(q.maxHp>0||g4Uncapped(s,a));}
function recovery(s:GameState,a:number,amount:number){
 if(!canRecover(s,a))return 0;
 const c=s.p4!.c!,prev=c.rescueTarget;c.rescueTarget=a;
 try{return Math.min(amount,resourceHealing(state(s),a,amount));}finally{c.rescueTarget=prev;}
}
/** Dedicated locked lifesaving permission; ordinary healing excludes 0HP. */
export function g4CriticalHeal(s:GameState,a:number,amount:number,p:Stage3Ports):number{
 const z=g4State(s).zeros.findLast(z=>z.actor===a&&!z.recovered);
 if(!z||z.stage!=='response')return 0;
 const n=recovery(s,a,amount);
 if(n>0){z.recovered=true;s.players[a].hp=n;g0Rescued(s,a);s.p4!.c!.pendingKills[a]=null;hCooperateHeal(s,a,n);hObserveHp(s);p.emit(s,'heal',`S${a+1} 临危回复${n}生命`);}
 return n;
}
export function g4AfterMedicine(s:GameState,id:number,continuation:Task,now:number,p:Stage3Ports){
 const z=zero(s,id),a=z.actor,q=s.players[a];
 need(z.stage==='medicine'&&!s.p4!.c!.rescue,'料理顺序错误');
 z.stage='response';z.recovered=q.hp>0;s.queue.unshift(task('g4-zero-finish',{actor:a,data:{id}}),continuation);
 if(isQ(s,a)){
  if(q.hp>0&&onBoard(s,a)){z.stage='followup';p.select(s,'g4-reload',a,now,{data:{id}});}
  else if(canRecover(s,a)&&q.godState!.awakenings<2)p.select(s,'g4-awaken',a,now,{data:{id}});
 }else if(isHowl(s,a)&&z.first&&canRecover(s,a)&&g4Role(s,a)!.howl>=3&&recovery(s,a,1)>0)
  p.select(s,'g4-howl-rescue',a,now,{data:{id}});
 else if(q.character==='god-016'&&z.first&&(q.hp>0||canRecover(s,a)))g4ManCritical(s,z,now,p);
}
function howlNeighbors(s:GameState,a:number,b:number){
 const m=mapForVersion(s.version),from=s.players[b].cell,origin=s.players[a].cell,dist=distanceForVersion(s.version,origin,from);
 return m.cells.filter(c=>distanceForVersion(s.version,from,c.id)===1&&distanceForVersion(s.version,origin,c.id)>dist&&
  !s.players.some(p=>onBoard(s,p.seat)&&p.cell===c.id)&&boardEmptyEntry(state(s),b,c.id,[b])&&p4DTeleportAllowed(s,b,c.id,'move')).map(c=>c.id);
}
function allowed(s:GameState,a:number,b:number){return a!==b&&onBoard(s,b)&&roleEffectAllowed(effect(a),s.players[b])&&!g2Protected(s,b,a,'role-active');}
export function g4HowlActions(s:GameState,a:number){
 const role=g4Role(s,a),turn=g4ActionTurn(s),free=isHowl(s,a)&&onBoard(s,a)&&s.active===a&&s.phase==='action'&&!s.choice&&hActiveAllowed(s,a);
 const sealTargets=free?s.order.filter(t=>allowed(s,a,t)):[],targets=sealTargets.filter(t=>howlNeighbors(s,a,t).length>0);
 return {available:free&&role!.howlTurn!==turn&&s.players[a].ap>=2&&sealTargets.length>0,targets,sealTargets,cost:2,
  healAvailable:free&&role!.healTurn!==turn&&role!.howl>=3&&resourceHealing(state(s),a,1)>0};
}
export function g4HowlSkill(s:GameState,cmd:Extract<Command,{type:'skill'}>,p:Stage3Ports){
 const a=cmd.actor,r=g4Role(s,a),actions=g4HowlActions(s,a);need(r,'该角色不能发动 howl');
 if(cmd.kind==='g4-howl-heal'){
  need(actions.healAvailable,'当前无法消耗howl恢复');r!.howl-=3;r!.healTurn=g4ActionTurn(s);p.heal(s,a,1);return;
 }
 const targets=cmd.targets!,seal=cmd.target??null;
 need(actions.available&&targets.every(t=>actions.targets.includes(t))&&(seal===null||actions.sealTargets.includes(seal))&&(targets.length||seal!==null),'howl目标或次数无效');
 s.players[a].ap-=2;r!.howlTurn=g4ActionTurn(s);s.phase='resolving';
 const src=g2SkillSource(s,a,'g4-howl'),ordered=s.order.filter(t=>targets.includes(t));
 s.queue.unshift(...g2Recipients(s,src,s.order.filter(t=>targets.includes(t)||t===seal),[
  task('g4-howl-seal',{actor:a,data:{src,seal}}),
  ...ordered.map(target=>task('g4-howl-push',{actor:a,target,data:{src}})),
  task('g2-clear-recipients',{data:src}),{kind:'action'}
 ]));
 p.emit(s,'skill',`S${a+1} howl：支付2AP`);
}
export function g4LifecycleTask(s:GameState,t:Task,now:number,p:Stage3Ports):boolean{
 if(!hasP4G4Rules(s.version))return false;
 if(t.action==='g4-zero-finish'){
  const {id}=t.data as {id:number},z=zero(s,id),a=z.actor;need(t.actor===a&&z.stage!=='medicine','无法清理归零事件');
  if(s.players[a].hp>0){
   const g=g4State(s);g.zeros=g.zeros.filter(attempt=>attempt.id!==id);
   s.p4!.c!.pendingKills[a]=null;g0Rescued(s,a);rewardHowl(s,a,p);
  }else if(s.players[a].eliminated!==null){
   const g=g4State(s);g.zeros=g.zeros.filter(attempt=>attempt.id!==id);
  }else{z.stage='finalize';z.recovered=false;}
  return true;
 }
 if(t.action==='g4-howl-seal'){
  const a=t.actor!,{src,seal}=t.data as {src:G2Source;seal:number|null};
  if(seal!==null&&allowed(s,a,seal)&&g2RecipientAllowed(s,seal,src)){
   const g=g4State(s),old=g.silence[seal];
   g.silence[seal]={remaining:(old?.remaining??0)+1,at:old?.at??s.p4!.g2!.opportunities[seal]+1};
   p.emit(s,'skill',`S${seal+1} 主动技能受到 howl 封禁`);
  }
  return true;
 }
 if(t.action==='g4-howl-push'){
  const a=t.actor!,b=t.target!,{src}=t.data as {src:G2Source};
  if(onBoard(s,a)&&allowed(s,a,b)&&g2RecipientAllowed(s,b,src)){
   const cells=howlNeighbors(s,a,b);if(cells.length)p.select(s,'g4-howl-push',b,now,{source:a,cells,data:{src}});
  }
  return true;
 }
 return false;
}
export function g4LifecycleChoose(s:GameState,cmd:Extract<Command,{type:'choose'}>,now:number,p:Stage3Ports,timeout:boolean):boolean{
 const c=s.choice!,a=c.actor,g=g4State(s);
 if(c.kind==='g4-howl-push'){
  if(!timeout&&cmd.cell){
   const source=c.source!,{src}=c.data as {src:G2Source};
   need(c.cells?.includes(cmd.cell)&&allowed(s,source,a)&&g2RecipientAllowed(s,a,src)&&howlNeighbors(s,source,a).includes(cmd.cell),'howl位移格无效');
   s.queue.unshift(...p.relocate(s,a,cmd.cell!,false,false,true,{actor:source,kind:'move',root:`g4-howl:${src.root}:${a}`,g2Origin:'role-active',g3NoRedirect:true}));
  }
  return true;
 }
 if(!['g4-awaken','g4-reload','g4-howl-rescue'].includes(c.kind))return false;
 const z=zero(s,(c.data as {id:number}).id),q=s.players[a],accept=!timeout&&cmd.accept===true;
 need(z.actor===a&&z.stage===(c.kind==='g4-reload'?'followup':'response'),'临危阶段已变化');
 if(!accept)return true;
 if(c.kind==='g4-awaken'){
  need(isQ(s,a)&&canRecover(s,a)&&q.godState!.awakenings<2,'觉醒次数或当前生命无效');
  g0Awaken(state(s),a,1);z.recovered=true;g4Role(s,a)!.uncapped=true;hObserveHp(s);
  const b=z.source;
  if(b!==null&&b!==a&&onBoard(s,b)&&!g2Protected(s,b,a,'role-locked')&&roleEffectAllowed({origin:'role-locked',actor:a,roleModifiers:[]},s.players[b]))
   g.vulnerability[b]=s.p4!.g2!.opportunities[b]+1;
  p.emit(s,'skill',`S${a+1} 觉醒：恢复1生命，解除有限上限`);
  z.stage='followup';p.select(s,'g4-reload',a,now,{data:{id:z.id}});
 }else if(c.kind==='g4-reload'){
  need(isQ(s,a)&&onBoard(s,a),'仍未脱离濒死');
  discardCards(s,q.hand);q.hand=[];
  if(!g3EffectiveDraw(s,a))p.draw(s,a,5);
  gainAp(state(s),a,Math.max(0,5+p4ApBonus(s,a)-q.ap));
  if(a!==s.active&&!g.extra.includes(a))g.extra.push(a);
  p.emit(s,'skill',`S${a+1} 绝对蒙的：重装资源`);
 }else{
  const r=g4Role(s,a)!;need(isHowl(s,a)&&z.first&&r.howl>=3&&recovery(s,a,1)>0,'临危恢复当前不可用');
  r.howl-=3;g4CriticalHeal(s,a,1,p);
 }
 return true;
}
/** Wait for a clean command boundary, keeping the interrupted player's spent
 * AP, committed effects and remaining clock; their turn is never ended here. */
export function g4InsertAction(s:GameState,p:Stage3Ports,remaining:number):boolean{
 if(!hasP4G4Rules(s.version))return false;
 const g=g4State(s),r=s.stage3!,st=s.stage4!;
 if(g.extraReturn||st.interruptTurn!==null||s.phase!=='action'||s.queue.length||s.movement||s.cardStack!.stack.length||g.zeros.length||!onBoard(s,s.active))return false;
 const a=g.extra.shift();if(a===undefined||a===s.active||!onBoard(s,a))return false;
 // Only counters/caches allocated to this actual personal turn are parked.
 // Never copy actor/board state, labels with a future opportunity, RNG, or HP.
 const turn=g4ActionTurn(s);
 g.extraReturn={active:s.active,cursor:s.cursor,clock:{remaining,since:null},scope:{
  turn,stage3Costs:r.costLocks,stage4Costs:structuredClone(st.costs),gearMarks:st.gearMarks,
  program:[...r.g!.programUsed],counter:[...r.g!.counterUsed],selfReclaims:s.p4!.g1!.selfReclaims,octopusTurn:s.p4!.g3!.octopusTurn,
 }};
 g.actionTurn=null;s.clock.since=null;s.phase='resolving';
 s.queue.push({kind:'turn-start',actor:a});p.emit(s,'skill',`S${a+1} 绝对蒙的：插入个人回合`);return true;
}
/** Between turns use existing append/resume (the queued interim actor is no
 * longer free to act). Preserve ordering by preferring G4 requests. */
export function g4QueueAtTurnBoundary(s:GameState){
 if(!hasP4G4Rules(s.version)||g4State(s).extraReturn)return;
 const g=g4State(s),h=hState(s);
 for(const a of g.extra.splice(0).reverse())if(onBoard(s,a)&&!h.pendingTurns.includes(a))h.pendingTurns.unshift(a);
}
export function g4ReturnAction(s:GameState):boolean{
 if(!hasP4G4Rules(s.version))return false;
 const g=g4State(s),saved=g.extraReturn;if(!saved)return false;
 const {scope}=saved,r=s.stage3!,st=s.stage4!;
 g.extraReturn=null;g.actionTurn=scope.turn;s.active=saved.active;s.cursor=saved.cursor;
 r.costLocks=scope.stage3Costs;st.costs=scope.stage4Costs;st.gearMarks=scope.gearMarks;
 r.g!.programUsed=scope.program;r.g!.counterUsed=scope.counter;
 s.p4!.g1!.selfReclaims=scope.selfReclaims;if(scope.octopusTurn===scope.turn)s.p4!.g3!.octopusTurn=scope.octopusTurn;
 s.clock={remaining:saved.clock.remaining,since:null};s.phase='resolving';
 // A committed queue-jump card may already have ended the round. It belongs
 // to the real board history, so drain the original turn rather than erase it.
 s.queue.unshift({kind:onBoard(s,s.active)&&st.interruptTurn===null?'action':'next',actor:s.active});return true;
}
