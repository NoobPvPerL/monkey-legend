import {g4ActionTurn} from './p4-g4-state';
import {hasP4G2Rules,isP4G2God,mapForVersion,neighboringForVersion} from '../../game-data/src/index';
import {roleEffectAllowed} from './character-effects';
import {g0Settle,g0Subject} from './p4-g0';
import {g2SkillSource,g2State,g2Protected,g2Immune} from './p4-g2-state';
import type {G2Source} from './p4-g2-state';
import {hObserveHp} from './p3-h-state';
import {hActiveAllowed} from './p3-h-active';
import {onBoard} from './stage4-board';
import {g2Recipients,g2RecipientClear,g2RecipientAllowed} from './p4-g2-recipient';
import {g2XiDeathTasks} from './p4-g2-xi';
import type {Stage3Ports} from './stage3-engine';
import type {Task,GameState,Command} from './types';
const task=(action:string,actor:number,data?:unknown):Task=>({kind:'stage3',action,actor,...(data===undefined?{}:{data})});
const enemy=(s:GameState,a:number,t:number)=>a!==t&&(s.mode==='ffa'||s.players[a].team!==s.players[t].team);
export function g2StrongHurt(s:GameState,target:number,src:G2Source|undefined,p:Stage3Ports){
 if(!hasP4G2Rules(s.version)||s.players[target].character!=='god-005'||!onBoard(s,target))return;
 const n=p.die(s,'Looking my eyes',target,'judgment');
 if(n<=4){s.players[target].shield=Math.min(2,s.players[target].shield+1);return;}
 const m=g2State(s).memory[target];
 if(src&&!m.some(x=>x.identity===src.identity))m.push({identity:src.identity,root:src.root});
}
export function g2DeathTasks(s:GameState,a:number):Task[]{
 if(!hasP4G2Rules(s.version)||!isP4G2God(s.players[a].character))return [];
 const p=g0Subject(s,a)!,event=p.godState.events.at(-1)!;
 if(event.kind!=='death')throw Error('G2陨落须先确认死亡');
 g0Settle(p.godState,event.id);
 if(p.character==='god-014')return g2XiDeathTasks(s,a,p.cell);
 const opponents=p.character!=='god-005',targets=s.order.filter(t=>t!==a&&onBoard(s,t)&&enemy(s,a,t)===opponents&&
  roleEffectAllowed({origin:'role-locked',actor:a,roleModifiers:[]},s.players[t]));
 const root=`death:${a}:${event.id}`;
 if(p.character==='god-005')return targets.map(t=>task('g2-strong-fall',t,{source:a,root}));
 const map=mapForVersion(s.version).map,region=map[p.cell]?.region,permanent=p.character==='god-007';
 const local=permanent?targets.filter(t=>{
  const other=map[s.players[t].cell].region;
  return region&&(region===other||neighboringForVersion(s.version,region,other));
 }):targets;
 return local.length?[task('g2-silence-fall',a,{root,permanent,targets:local})]:[];
}
const targetsFor=(s:GameState,a:number,seal:boolean)=>s.order.filter(t=>t!==a&&onBoard(s,t)&&enemy(s,a,t)===seal&&
 roleEffectAllowed({origin:'role-active',actor:a,roleModifiers:[]},s.players[t])&&(!seal||!g2Protected(s,t,a,'role-active')));
export function g2FreezerActions(s:GameState,a:number){
 const g=s.p4?.g2,ready=hasP4G2Rules(s.version)&&s.players[a].character==='god-013'&&s.phase==='action'&&s.active===a&&!s.choice&&
  onBoard(s,a)&&s.players[a].hp>1&&hActiveAllowed(s,a);
 const get=(seal:boolean)=>{
  const targets=hasP4G2Rules(s.version)?targetsFor(s,a,seal):[],kind=seal?'seal':'guard';
  const identity=seal?'skill:g2-seal':'skill:g2-guard';
  const eligible=targets.filter(t=>!g?.memory[t].some(x=>x.identity===identity));
  return {cost:1,targets:eligible,available:ready&&Boolean(eligible.length)&&g!.used[a][kind]!==g4ActionTurn(s)};
 };
 return {g2Seal:get(true),g2Guard:get(false)};
}
export function g2FreezerSkill(s:GameState,cmd:Extract<Command,{type:'skill'}>,p:Stage3Ports){
 const a=cmd.actor,seal=cmd.kind==='g2-seal',action=g2FreezerActions(s,a)[seal?'g2Seal':'g2Guard'];
 if(!action.available)throw Error('忘栗冻技能已用、生命不足、技能封禁或无适格目标');
 const src=g2SkillSource(s,a,seal?'g2-seal':'g2-guard'),g=g2State(s);
 s.players[a].hp-=1;hObserveHp(s);g.used[a][seal?'seal':'guard']=g4ActionTurn(s);
 p.emit(s,'skill',`S${a+1} ${seal?'封印时间':'高唐守护神'}：支付1生命`);
 s.phase='resolving';
 s.queue.push(...g2Recipients(s,src,action.targets,[task('g2-freezer-apply',a,{src,targets:action.targets,seal})]),task('p4c-end',a));
}
export function g2LifecycleTask(s:GameState,t:Task,p:Stage3Ports):boolean {
 if(!hasP4G2Rules(s.version))return false;
 const a=t.actor!,g=g2State(s);
 if(t.action==='g2-strong-fall'){
  if(!onBoard(s,a))return true;
  const n=p.die(s,'空调的力量',a,'judgment');g.fallShield[a]+=n;p.emit(s,'shield',`S${a+1} 空调的力量：判定${n}，获得${n}陨落盾`);return true;
 }
 if(t.action==='g2-lemon-support'){
  const {src,targets}=t.data as {src:G2Source;targets:number[]};
  for(const target of targets)if(onBoard(s,target)&&roleEffectAllowed({origin:'role-active',actor:a,roleModifiers:[]},s.players[target])&&g2RecipientAllowed(s,target,src))p.draw(s,target,1);
  g2RecipientClear(s,src);p.emit(s,'skill',`S${a+1} 支援，支付1AP`);return true;
 }
 if(t.action==='g2-silence-fall'){
  const {root,permanent,targets}=t.data as {root:string;permanent:boolean;targets:number[]};
  for(const target of targets){
   if(!onBoard(s,target)||!roleEffectAllowed({origin:'role-locked',actor:a,roleModifiers:[]},s.players[target])||g2Protected(s,target,a,'role-locked'))continue;
   const list=g.silence[target],until=permanent?null:g.opportunities[target]+1,prior=list.find(x=>x.source===a&&(x.until===null)===permanent);
   if(prior){prior.until=until;prior.root=root;}
   else list.push({source:a,root,until});
  }
  return true;
 }
 if(t.action!=='g2-freezer-apply')return false;
 const {src,targets,seal}=t.data as {src:G2Source;targets:number[];seal:boolean};
 for(const target of targets){
  if(!onBoard(s,target)||g2Immune(s,target,src)||!g2RecipientAllowed(s,target,src))continue;
  if(seal){
   if(!g2Protected(s,target,a,'role-active')&&g.skip[target]===null)g.skip[target]={source:a,root:src.root,at:g.opportunities[target]+1};
  }else if(onBoard(s,a)){
   const list=g.guards[target],prior=list.find(x=>x.source===a);
   if(prior)prior.root=src.root;
   else list.push({source:a,root:src.root,until:g.opportunities[a]+1});
  }
 }
 g2RecipientClear(s,src);
 return true;
}
