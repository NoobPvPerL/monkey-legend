import {g4ActionTurn} from './p4-g4-state';
import {mapForVersion} from '../../game-data/src/index';
import {roleEffectAllowed} from './character-effects';
import {onBoard,boardEmptyEntry} from './stage4-board';
import {canEnterWithMount,gainAp,fixedApCost,type ResourceState} from './stage3-resources';
import {hActiveAllowed} from './p3-h-active';
import {g2Protected,g2SkillSource,type G2Source} from './p4-g2-state';
import {g2RecipientAllowed,g2Recipients,g2RecipientClear} from './p4-g2-recipient';
import {p4DTeleportAllowed,p4DDamageAllowed} from './p4-d';
import {dPay} from './p3-d';
import {relocationCell} from './playtest';
import type {Stage3Ports} from './stage3-engine';
import type {GameState,Task,Command} from './types';

type State=GameState&ResourceState;
const task=(action:string,extra:Partial<Task>={}):Task=>({kind:'stage3',action,...extra});
const enemy=(s:GameState,a:number,b:number)=>b!==a&&(s.mode!=='team'||s.players[b].team!==s.players[a].team);
const canAffect=(s:GameState,a:number,b:number,origin:'role-active'|'role-locked')=>roleEffectAllowed({origin,actor:a,roleModifiers:[]},s.players[b]);
const xi='god-014';
const need=(v:unknown,m:string):void=>{if(!v)throw Error(m);};
const seats=(x:unknown,max:number):x is number[]=>Array.isArray(x)&&x.length<=max&&x.every(a=>Number.isInteger(a)&&a>=0&&a<4)&&new Set(x).size===x.length;
export function g2XiAction(s:GameState,a:number){
 const g=s.p4?.g2;if(!g||s.players[a]?.character!==xi)return {available:false,targets:[],cost:2};
 const cost=fixedApCost(s as State,a,2),targets=s.order.filter(t=>t!==a&&onBoard(s,t)&&canAffect(s,a,t,'role-active'));
 return {available:s.phase==='action'&&!s.choice&&s.active===a&&onBoard(s,a)&&hActiveAllowed(s,a)&&s.players[a].ap>=cost&&g.used[a].contest!==g4ActionTurn(s)&&targets.length>0,targets,cost};
}
export function g2XiContest(s:GameState,cmd:Extract<Command,{type:'skill'}>,p:Stage3Ports){
 const a=cmd.actor,act=g2XiAction(s,a),targets=cmd.targets;
 need(cmd.kind==='g2-xi-contest'&&Object.keys(cmd).every(k=>['type','kind','id','revision','actor','targets'].includes(k))&&act.available&&seats(targets,3)&&targets.length>0&&targets.every(t=>act.targets.includes(t)),'物化生年一目标、费用或次数不合法');
 dPay(s,a,act.cost);s.p4!.g2!.used[a].contest=g4ActionTurn(s);
 const src=g2SkillSource(s,a,'g2-xi-contest');
 s.phase='resolving';s.queue.push(...g2Recipients(s,src,targets!,[task('g2-xi-contest',{actor:a,data:{src,targets}}),task('p4c-end')]));
 p.emit(s,'skill',`S${a+1} 物化生年一：支付${act.cost}AP`);
}
/** Preserve earlier order across ties. Reroll outcomes are rankings only
 * within their tied group, never compared against another group's rolls. */
export function g2XiRanks(order:number[],roll:(a:number,layer:number)=>number):number[][] {
 const split=(group:number[],layer:number)=>{
  const values=new Map<number,number[]>();for(const a of group){const n=roll(a,layer),bucket=values.get(n)??[];bucket.push(a);values.set(n,bucket);}
  return [...values].sort(([a],[b])=>b-a).map(([,v])=>v);
 };
 let groups=split(order,0);
 for(let i=1;i<=3&&groups.some(g=>g.length>1);i++)groups=groups.flatMap(g=>g.length>1?split(g,i):[g]);
 return groups;
}
function contest(s:GameState,a:number,src:G2Source,targets:number[],p:Stage3Ports){
 const order=s.order.filter(b=>b===a?onBoard(s,a):targets.includes(b)&&onBoard(s,b)&&canAffect(s,a,b,'role-active')&&g2RecipientAllowed(s,b,src));
 g2RecipientClear(s,src);if(!order.includes(a)||order.length<2)return;
 const groups=g2XiRanks(order,(b,l)=>{
  const reason=l?'物化生年一重掷':'物化生年一';let value=p.die(s,reason,b,'contest');
  if(b===a){value=Math.max(value,p.die(s,reason,b,'contest'));value=Math.max(value,p.die(s,reason,b,'contest'));}
  return value;
 });
 const highest=groups[0],lowest=groups.at(-1)!;
 if(highest.length!==1||lowest.length!==1){p.emit(s,'skill','物化生年一：最高或最低仍并列，不转移资源');return;}
 const [high]=highest,[low]=lowest;
 if(!onBoard(s,high)||!onBoard(s,low)||!g2RecipientAllowed(s,low,src)||g2Protected(s,low,a,'role-active'))return;
 const from=s.players[low],to=s.players[high],ap=from.ap,cards=from.hand.length;
 to.hand.push(...from.hand);from.hand=[];from.ap=0;gainAp(s as State,high,ap);
 p.emit(s,'transfer',`物化生年一：S${low+1} 向 S${high+1} 转移${cards}张手牌及${ap}AP`);
}
export function g2XiEndTasks(s:GameState,target:number):Task[]{
 return !s.p4?.g2||!onBoard(s,target)?[]:s.order.filter(a=>melancholyAllowed(s,a,target)).map(actor=>task('g2-xi-melancholy',{actor,target}));
}
function melancholyAllowed(s:GameState,a:number,target:number){
 if(!onBoard(s,a)||!onBoard(s,target)||s.players[a].character!==xi||s.players[a].hp>=s.players[a].maxHp||!enemy(s,a,target)||!canAffect(s,a,target,'role-locked'))return false;
 const m=mapForVersion(s.version).map;
 return m[s.players[a].cell]?.region===m[s.players[target].cell]?.region&&p4DDamageAllowed(s,{target,amount:1,source:a,category:'response'});
}
export function g2XiDeathTasks(s:GameState,a:number,_cell:string):Task[]{
 if(!s.p4?.g2||s.players[a].character!==xi)return [];
 const targets=s.order.filter(t=>enemy(s,a,t)&&onBoard(s,t)&&canAffect(s,a,t,'role-locked'));
 return targets.length?[task('g2-xi-return',{actor:a,data:targets})]:[];
}
export function g2XiTask(s:GameState,t:Task,now:number,p:Stage3Ports):boolean{
 if(!s.p4?.g2)return false;const a=t.actor!,target=t.target!;
 if(t.action==='g2-xi-contest'){const {src,targets}=t.data as {src:G2Source;targets:number[]};contest(s,a,src,targets,p);return true;}
 if(t.action==='g2-xi-melancholy'){
  if(!melancholyAllowed(s,a,target))return true;
  const src=g2SkillSource(s,a,'g2-xi-melancholy',false);
  if(g2RecipientAllowed(s,target,src))s.queue.unshift(...p.damage(s,[{target,amount:1,source:a,category:'response',trueDamage:true,directHp:true,g2Source:src}]));
  return true;
 }
 if(t.action==='g2-xi-return'){
  const targets=(t.data as number[]).filter(q=>onBoard(s,q)&&canAffect(s,a,q,'role-locked'));
  if(s.players[a].character===xi&&s.players[a].hp===0&&targets.length)p.select(s,'g2-xi-return',a,now,{targets});return true;
 }
 if(t.action==='g2-xi-relocate'){
  const to=s.p4.g2.births?.[target];
  if(to&&onBoard(s,target)&&s.players[target].cell!==to&&canAffect(s,a,target,'role-locked')&&!g2Protected(s,target,a,'role-locked')&&
     p4DTeleportAllowed(s,target,to)&&!s.players.some(q=>q.seat!==target&&onBoard(s,q.seat)&&q.cell===to)&&
     boardEmptyEntry(s,target,to,[target])&&canEnterWithMount(s as State,target,to)&&relocationCell(s,target,s.players[target].cell,to)===to){
   s.queue.unshift(...p.relocate(s,target,to,false,false,true,{actor:a,root:(t.data as {root:string}).root,kind:'teleport'}));
  }
  return true;
 }
 return false;
}
export function g2XiChoose(s:GameState,cmd:Extract<Command,{type:'choose'}>,_now:number,_p:Stage3Ports,timeout:boolean){
 const c=s.choice;if(!s.p4?.g2||c?.kind!=='g2-xi-return')return false;
 const a=c.actor,targets=timeout||cmd.targets===undefined?[]:cmd.targets;
 need(s.players[a].character===xi&&s.players[a].hp===0&&seats(targets,3)&&targets.every(t=>c.targets?.includes(t))&&
  (timeout||Object.keys(cmd).every(k=>['type','id','revision','actor','choice','targets'].includes(k))),'陨落传送目标无效');
 s.queue.unshift(...targets.map(target=>task('g2-xi-relocate',{actor:a,target,data:{root:`g2-xi-return-${c.id}`}})));return true;
}
