import {distanceForVersion,hasP4G4Rules,mapForVersion} from '../../game-data/src/index';
import {roleEffectAllowed} from './character-effects';
import {g0Subject} from './p4-g0';
import {g2RecipientAllowed} from './p4-g2-recipient';
import {g2SkillSource} from './p4-g2-state';
import type {Stage3Ports} from './stage3-engine';
import {boardEmptyEntry,boardWater,onBoard} from './stage4-board';
import type {Command,DamageHit,GameState,Task} from './types';

interface Token {actor:number;id:number;generation:number;cell:string|null;stage:'ready'|'board'|'resolve';turn:number}
interface Scope {id:number;generation:number;turn:number;root?:string}
interface Resolution extends Scope {cell:string;mode:'contact'|'water'|'death'}
export interface G4BoardState {tokens:Token[];turned:number;placements:number[];replacements:string[];deaths:number[]}
type Choice=Extract<Command,{type:'choose'}>;
const need=(x:unknown,message:string)=>{if(!x)throw Error(message);};
const game=(s:GameState)=>hasP4G4Rules(s.version)?s.p4?.g4?.board:undefined;
const map=(s:GameState)=>mapForVersion(s.version);
const job=(action:string,actor:number,data:unknown):Task=>({kind:'stage3',action,actor,data});
const isCommittee=(s:GameState,a:number)=>s.players[a]?.character==='god-011';
const tokenAt=(s:GameState,a:number,id:number)=>game(s)?.tokens.find(t=>t.actor===a&&t.id===id);
const owned=(s:GameState,a:number)=>game(s)?.tokens.filter(t=>t.actor===a)??[];
const current=(s:GameState,t:Token|undefined,d:Scope)=>Boolean(t&&t.generation===d.generation&&d.turn===s.stage3!.turn);
const coordinates=(s:GameState,t:Token)=>game(s)!.tokens.some(x=>x!==t&&x.stage==='board'&&x.cell===t.cell);
const ally=(s:GameState,a:number,t:number)=>s.mode==='team'&&s.players[a].team===s.players[t].team;
const allowed=(s:GameState,a:number,t:number)=>roleEffectAllowed({origin:'role-locked',actor:a,roleModifiers:[]},s.players[t]);

export const g4BoardInitial=(s:{players:readonly {character:string}[]}):G4BoardState=>({
 tokens:s.players.flatMap((p,actor)=>p.character==='god-011'?[1,2,3].map(id=>({actor,id,generation:0,cell:null,stage:'ready' as const,turn:-1})):[]),
 turned:-1,placements:[-1,-1,-1,-1],replacements:[],deaths:[0,0,0,0],
});
export const g4BoardPublic=(s:GameState)=>({tokens:(game(s)?.tokens??[]).filter(t=>t.stage==='board').map(({actor,id,generation,cell})=>({actor,id,generation,cell:cell!}))});
export const g4BoardPending=(s:GameState)=>Boolean(game(s)?.tokens.some(t=>t.stage==='resolve')||game(s)&&s.queue.some(t=>t.action==='g4-token-reward'));
export function g4BoardValidate(s:GameState){
 const g=game(s);if(!g)return;
 const count=(x:unknown):x is number=>Number.isSafeInteger(x)&&Number(x)>=0;
 const turn=(x:unknown)=>x===-1||count(x)&&x<=s.stage3!.turn;
 const four=(x:unknown,p:(v:unknown)=>boolean)=>Array.isArray(x)&&x.length===4&&x.every(p);
 const seats=s.players.filter(q=>isCommittee(s,q.seat)).map(q=>q.seat);
 need(Object.keys(g).length===5&&turn(g.turned)&&four(g.placements,turn)&&four(g.deaths,count)&&
  g.deaths.every((n,a)=>n===(seats.includes(a)?s.players[a].godState?.snapshots.at(-1)?.id??0:0))&&
  Array.isArray(g.replacements)&&g.replacements.every(x=>typeof x==='string')&&new Set(g.replacements).size===g.replacements.length&&
  Array.isArray(g.tokens)&&g.tokens.length===seats.length*3&&seats.every(a=>[1,2,3].every(id=>g.tokens.filter(t=>t.actor===a&&t.id===id).length===1))&&
  g.tokens.every(t=>Object.keys(t).length===6&&count(t.generation)&&turn(t.turn)&&(
   t.stage==='ready'&&t.cell===null||t.stage==='board'&&t.generation>0&&t.cell!==null&&Boolean(map(s).map[t.cell])&&
   !coordinates(s,t)||t.stage==='resolve'&&t.generation>0&&t.cell!==null&&Boolean(map(s).map[t.cell])&&s.queue.some(j=>
    ['g4-token-resolve','g4-token-reward'].includes(j.action??'')&&j.actor===t.actor&&(j.data as Scope)?.id===t.id&&(j.data as Scope)?.generation===t.generation))),
 '生活委员棋子账本无效');
}
function placeCells(s:GameState,a:number):string[]{
 if(!onBoard(s,a))return [];
 const origin=s.players[a].cell;
 if(boardWater(s,origin,a))return [origin]; // an instant board event; no token resides here.
 return map(s).cells.filter(c=>distanceForVersion(s.version,origin,c.id)===1&&!boardWater(s,c.id,a)&&
  !s.players.some(q=>onBoard(s,q.seat)&&q.cell===c.id)&&
  !game(s)!.tokens.some(t=>t.stage==='board'&&t.cell===c.id)&&boardEmptyEntry(s,a,c.id,[a],true)).map(c=>c.id);
}
function moveCells(s:GameState,t:Token):string[]{
 if(!onBoard(s,t.actor)||t.stage!=='board'||t.turn===s.stage3!.turn||!t.cell)return [];
 const from=t.cell;
 return map(s).cells.filter(c=>distanceForVersion(s.version,from,c.id)===1&&
  !(s.classic?.farmClosed&&c.region==='高唐农场')&&
  !game(s)!.tokens.some(other=>other.stage==='board'&&other.cell===c.id)).map(c=>c.id);
}
const scope=(t:Token,turn:number,root?:string):Scope=>({id:t.id,generation:t.generation,turn,...(root===undefined?{}:{root})});
export function g4BoardStart(s:GameState,a:number):Task[]{
 const g=game(s),turn=s.stage3?.turn;if(!g||turn===undefined||!onBoard(s,a)||g.turned===turn)return [];
 // There is exactly one board opportunity queue for each actual (not skipped) personal turn.
 g.turned=turn;g.replacements=[];
 const jobs:Task[]=[];
 for(const q of s.players){if(!isCommittee(s,q.seat)||!onBoard(s,q.seat))continue;const a0=q.seat;
  if(a0===a){const free=owned(s,a0).find(t=>t.stage==='ready');if(free&&g.placements[a0]!==turn)jobs.push(job('g4-token-place',a0,scope(free,turn)));continue;}
  for(const t of owned(s,a0))if(t.stage==='board'&&t.turn!==turn)jobs.push(job('g4-token-move',a0,scope(t,turn)));
 }
 return jobs;
}
function consume(s:GameState,t:Token,mode:Resolution['mode'],root:string):Task{
 t.stage='resolve';
 return job('g4-token-resolve',t.actor,{...scope(t,s.stage3!.turn,root),cell:t.cell!,mode} satisfies Resolution);
}
export function g4BoardArrival(s:GameState,mover:number,cell:string,root:string):Task[]{
 const g=game(s);if(!g||!onBoard(s,mover)||s.players[mover].cell!==cell)return [];
 return g.tokens.filter(t=>t.stage==='board'&&t.cell===cell).map(t=>consume(s,t,'contact',root));
}
export function g4BoardDeath(s:GameState,a:number):Task[]{
 const g=game(s),d=isCommittee(s,a)?g0Subject(s,a)?.godState.snapshots.at(-1):null;
 if(!g||!d||g.deaths[a]>=d.id)return [];
 g.deaths[a]=d.id;
 return owned(s,a).filter(t=>t.stage==='board').map(t=>consume(s,t,'death',`death:${a}:${d.id}`));
}
export function g4BoardVulnerability(s:GameState,hit:DamageHit):number{
 return game(s)&&hit.amount>0&&isCommittee(s,hit.target)&&onBoard(s,hit.target)&&boardWater(s,s.players[hit.target].cell,hit.target)?hit.amount+1:hit.amount;
}
function affected(s:GameState,a:number,d:Resolution){
 const m=map(s);
 return s.order.filter(t=>t!==a&&onBoard(s,t)&&!ally(s,a,t)&&allowed(s,a,t)&&
  (d.mode==='water'?boardWater(s,s.players[t].cell,t)||m.cells.some(w=>boardWater(s,w.id,t)&&distanceForVersion(s.version,w.id,s.players[t].cell)===1):
   m.map[s.players[t].cell].region===m.map[d.cell].region));
}
function release(t:Token){t.cell=null;t.stage='ready';}
function spawn(s:GameState,t:Token,cell:string,root:string){
 need(Number.isSafeInteger(t.generation+1),'棋子代际无效');t.generation++;t.cell=cell;t.turn=s.stage3!.turn;
 if(boardWater(s,s.players[t.actor].cell,t.actor)){s.queue.unshift(consume(s,t,'water',root));return;}
 t.stage='board';
}
function replacementKey(a:number,root:string){return `${a}:${root}`;}
export function g4BoardTask(s:GameState,t:Task,now:number,p:Stage3Ports):boolean{
 const g=game(s),action=t.action;if(!g||!action?.startsWith('g4-token-'))return false;
 const a=t.actor!,d=t.data as Resolution,q=tokenAt(s,a,d.id);
 if(action==='g4-token-resolve'){
  if(q?.stage!=='resolve'||q.generation!==d.generation||q.cell!==d.cell)return true;
  const src=g2SkillSource(s,a,'g4-token',false);
  const hits:DamageHit[]=affected(s,a,d).filter(target=>g2RecipientAllowed(s,target,src)).map(target=>({target,amount:1,source:a,category:'response',group:true,g2Source:src}));
  p.emit(s,'skill',`S${a+1} 生活委员棋子：${d.mode==='death'?'陨落':d.mode==='water'?'水域':'区域'}结算`);
  s.queue.unshift(...(hits.length?p.damage(s,hits):[]),job('g4-token-reward',a,d));return true;
 }
 if(action==='g4-token-reward'){
  if(q?.stage!=='resolve'||q.generation!==d.generation||q.cell!==d.cell)return true;
  release(q);
  if(d.mode!=='contact'||!onBoard(s,a))return true;
  p.heal(s,a,1);
  const key=replacementKey(a,d.root!);if(g.replacements.includes(key))return true;
  g.replacements.push(key);
  const cells=placeCells(s,a);if(cells.length)p.select(s,'g4-token-replace',a,now,{cells,data:scope(q,s.stage3!.turn,d.root)});
  return true;
 }
 if(!q||!current(s,q,d)||!onBoard(s,a))return true;
 if(action==='g4-token-place'){
  if(q.stage==='ready'&&g.placements[a]!==d.turn&&s.active===a){
   g.placements[a]=d.turn;const cells=placeCells(s,a);
   if(cells.length)p.select(s,'g4-token-place',a,now,{cells,data:d});
  }return true;
 }
 if(action==='g4-token-move'){
  const cells=moveCells(s,q);
  if(s.active!==a&&q.stage==='board'&&q.turn!==d.turn&&cells.length){
   // A decline/timeout consumes the opportunity, not the token.
   q.turn=d.turn;p.select(s,'g4-token-move',a,now,{cells,data:d});
  }return true;
 }
 throw Error('未知棋子任务');
}
function selected(cmd:Choice,timeout:boolean){
 if(timeout)return null;
 const keys=Object.keys(cmd),generic=['type','id','revision','actor','choice'];
 need(keys.every(k=>generic.includes(k)||k==='cell'||k==='accept')&&
  (cmd.cell===undefined||cmd.cell===null||typeof cmd.cell==='string')&&
  (cmd.accept===undefined||cmd.accept===false&&!cmd.cell),'棋子选择只接受落格或放弃');
 return cmd.cell??null;
}
export function g4BoardChoose(s:GameState,cmd:Choice,_now:number,_p:Stage3Ports,timeout:boolean):boolean{
 const g=game(s),c=s.choice;if(!g||!c||!['g4-token-place','g4-token-move','g4-token-replace'].includes(c.kind))return false;
 const a=c.actor,d=c.data as Scope,q=tokenAt(s,a,d.id),cell=selected(cmd,timeout);
 if(cell===null)return true;
 need(q&&current(s,q,d)&&onBoard(s,a)&&c.cells?.includes(cell),'棋子选择窗口已失效');
 if(c.kind==='g4-token-move'){
  const probe={...q!,turn:-1};
  need(s.active!==a&&q!.turn===d.turn&&moveCells(s,probe).includes(cell),'棋子移动落格无效');
  q!.cell=cell;
  if(s.players.some(target=>onBoard(s,target.seat)&&target.cell===cell))s.queue.unshift(consume(s,q!,'contact',`token-move:${c.id}`));
 }else{
  need(q!.stage==='ready'&&placeCells(s,a).includes(cell)&&
   (c.kind==='g4-token-place'?s.active===a&&g.placements[a]===d.turn:
    d.root!==undefined&&g.replacements.includes(replacementKey(a,d.root))),'棋子放置落格无效');
  spawn(s,q!,cell,d.root??`turn:${d.turn}`);
 }
 return true;
}
