import {g4ActionTurn} from './p4-g4-state';
import {relocationCell} from './playtest';
import {hasP4G3Rules,mapForVersion,distanceForVersion} from '../../game-data/src/index';
import {roleEffectAllowed} from './character-effects';
import {g2Protected,g2SkillSource,type G2Source} from './p4-g2-state';
import {g2Recipients,g2RecipientAllowed,g2RecipientClear} from './p4-g2-recipient';
import {g3OctopusWet,type G3Redirect} from './p4-g3-state';
import {hActiveAllowed} from './p3-h-active';
import {onBoard,boardWater,boardEmptyEntry} from './stage4-board';
import {canEnterWithMount,type ResourceState} from './stage3-resources';
import {stepCost} from './classic';
import {terrainStops} from './stage4-terrain';
import {p4DTeleportAllowed} from './p4-d';
import type {GameState,Task,Command} from './types';
import type {Stage3Ports} from './stage3-engine';
import type {ERelocationCause} from './p3-e';
type Steps=(s:GameState)=>string[];
const need=(what:unknown,msg:string):void=>{if(!what)throw Error(msg);};
export function g3OctopusActor(s:GameState,mover:number):number|null{
 if(!hasP4G3Rules(s.version)||!onBoard(s,mover)||s.p4!.g3!.octopusTurn===g4ActionTurn(s)||s.p4!.g3!.redirect)return null;
 return s.order.find(a=>a!==mover&&s.players[a].character==='god-015'&&onBoard(s,a)&&hActiveAllowed(s,a)&&
  roleEffectAllowed({origin:'role-active',actor:a,roleModifiers:[]},s.players[mover])&&!g2Protected(s,mover,a,'role-active'))??null;
}
const pathId=(cells:string[])=>cells.join(':');
/** Simulate only legal single-agent board hops, with a real cloned step budget.
 * No costs, reactions, random choices or world mutations here. */
export function g3WalkOptions(s:GameState,path:string[],legal:Steps):Record<string,string[]>{
 const actor=s.active,m=s.movement;if(!m||path.length<1||path.length>6)return {};
 const st=structuredClone(s),origin=st.players[actor].cell;
 const adjacent=(p:string,c:string)=>distanceForVersion(s.version,p,c)===1;
 const vacant=(cell:string)=>!s.players.some(q=>q.seat!==actor&&onBoard(s,q.seat)&&q.cell===cell);
 let from=origin;
 for(const cell of path){if(!adjacent(from,cell)||!vacant(cell))return {};from=cell;}
 const options:Record<string,string[]>={};
 function explore(prefix:string[]){
  if(prefix.length===path.length){const key=pathId(prefix);if(key!==pathId(path))options[key]=prefix;return;}
  for(const cell of legal(st)){
   const from=st.players[actor].cell;if(!adjacent(from,cell)||!vacant(cell))continue;
   const remaining=st.movement!.remaining,cost=stepCost(st,actor,cell);
   if(cost===null||cost>remaining)continue;
   st.players[actor].cell=cell;st.movement!.remaining=terrainStops(st,actor,cell)?0:remaining-cost;
   explore([...prefix,cell]);
   st.players[actor].cell=from;st.movement!.remaining=remaining;
  }
 }
 explore([]);return options;
}
export function g3WalkOffer(s:GameState,path:string[],legal:Steps,now:number,p:Stage3Ports):boolean{
 const mover=s.active,a=g3OctopusActor(s,mover);if(a===null||!s.movement||s.movement.g3Offered)return false;
 const options=g3WalkOptions(s,path,legal);if(!Object.keys(options).length)return false;
 const data:G3Redirect={kind:'walk',mover,root:`move${s.movement.gearRoot}`,from:s.players[mover].cell,
  original:{kind:'walk',path:[...path],data:{g3NoRedirect:true}},options};
 s.movement.g3Offered=true;s.p4!.g3!.redirect=data;p.select(s,'g3-octopus',a,now,{source:mover,options,data:{kind:'walk'}});
 return true;
}
type RedirectCause=ERelocationCause&{g3NoRedirect?:boolean};
export function g3SingleOptions(s:GameState,mover:number,from:string,to:string,kind:'move'|'teleport'){
 const distance=distanceForVersion(s.version,from,to),board=s as GameState&ResourceState;
 return Object.fromEntries(mapForVersion(s.version).cells.filter(c=>c.id!==to&&distanceForVersion(s.version,from,c.id)===distance&&
  p4DTeleportAllowed(s,mover,c.id,kind)&&relocationCell(s,mover,from,c.id)===c.id&&boardEmptyEntry(s,mover,c.id,[mover])&&canEnterWithMount(board,mover,c.id)).map(c=>[c.id,[c.id]]));
}
/** Caller has already passed position/region, consent, elevation and source gates for the original. */
export function g3RelocationOffer(s:GameState,mover:number,cell:string,voluntary:boolean,carry:boolean,reactive:boolean,cause:RedirectCause|undefined,root:string):Task[]|null{
 if(!cause||cause.placement||cause.preview||cause.g3NoRedirect||cause.kind==='placement'||(!voluntary&&!cause.g2Origin))return null;
 const a=g3OctopusActor(s,mover);if(a===null)return null;
 const from=s.players[mover].cell,kind=cause.kind==='teleport'?'teleport':'move',options=g3SingleOptions(s,mover,from,cell,kind);
 if(!Object.keys(options).length)return null;
 const original:Task={kind:'stage3',action:'e-relocate',actor:mover,data:{cell,voluntary,carry,reactive,source:cause.actor,root,kind,g3NoRedirect:true,...(cause.g2Origin?{g2Origin:cause.g2Origin}:{})}};
 const data:G3Redirect={kind:kind==='teleport'?'teleport':'step',mover,root,from,original,options};
 return [{kind:'stage3',action:'g3-redirect-offer',actor:a,data}];
}
export function g3RedirectTask(s:GameState,t:Task,now:number,p:Stage3Ports):boolean{
 if(t.action==='g3-redirect-apply'&&hasP4G3Rules(s.version)){
  const {src,mover,original,follow}=t.data as {src:G2Source;mover:number;original:Task;follow:Task};
  const allowed=onBoard(s,mover)&&g2RecipientAllowed(s,mover,src)&&!g2Protected(s,mover,src.source,'role-active');
  g2RecipientClear(s,src);s.queue.unshift(allowed?follow:original);
  return true;
 }

 if(t.action!=='g3-redirect-offer'||!hasP4G3Rules(s.version))return false;
 const a=t.actor!,data=t.data as G3Redirect;
 if(g3OctopusActor(s,data.mover)!==a||s.players[data.mover].cell!==data.from){s.queue.unshift(data.original);return true;}
 s.p4!.g3!.redirect=data;p.select(s,'g3-octopus',a,now,{source:data.mover,options:data.options,data:{kind:data.kind}});
 return true;
}
export function g3RedirectChoose(s:GameState,cmd:Extract<Command,{type:'choose'}>,p:Stage3Ports,timeout:boolean,legal:Steps):boolean{
 const choice=s.choice;if(choice?.kind!=='g3-octopus'||!hasP4G3Rules(s.version))return false;
 const g=s.p4!.g3!,data=g.redirect,a=choice.actor;
 need(data&&s.players[data.mover].cell===data.from,'八爪原始位移已失效');
 const {original,mover,kind,from}=data!;
 let follow=original;
 g.redirect=null;
 if(!timeout&&cmd.option!==undefined){
  need(g3OctopusActor(s,mover)===a&&data!.options[cmd.option]?.length,'八爪替代路径无效');
  // The legal query uses the pre-window move phase. The committed follow-up does
  // not get another redirect offer, nor does it re-pay the original action.
  if(kind==='walk'){
   const preview={...s,phase:'moving' as const,choice:null},paths=g3WalkOptions(preview,original.path!,legal);
   need(paths[cmd.option],'八爪替代路已失效');
   follow={...original,path:paths[cmd.option],data:{...original.data as object,g3MoverSource:a}};
  }else{
   const w=original.data as {cell:string;source:number|null;voluntary:boolean;carry:boolean;reactive:boolean;root:string;kind:'move'|'teleport'};
   const options=g3SingleOptions(s,mover,from,w.cell,w.kind);
   need(options[cmd.option],'八爪替代格已失效');
   // Keep the original fee/primary causal root, but the enforced redirect
   // comes from Octopus and must meet its own role/consent guards.
   follow={...original,data:{...w,cell:options[cmd.option][0],source:a,voluntary:false,carry:false,g2Origin:'role-active',g3NoRedirect:true}};
  }
  g.octopusTurn=g4ActionTurn(s);
  p.emit(s,'skill',`S${a+1} 八爪：S${mover+1} 选择改向`);
  const src=g2SkillSource(s,a,'g3-octopus');
  s.queue.unshift(...g2Recipients(s,src,[mover],[{kind:'stage3',action:'g3-redirect-apply',actor:a,data:{src,mover,original,follow}}]));
 }else s.queue.unshift(follow);
 return true;
}
export const g3WaterWalk=(s:GameState,a:number)=>g3OctopusWet(s,a)&&!s.players[a].moved;
export const g3WaterStep=(s:GameState,a:number,cell:string)=>!s.movement?.waterOnly||boardWater(s,s.players[a].cell,a)&&boardWater(s,cell,a);
