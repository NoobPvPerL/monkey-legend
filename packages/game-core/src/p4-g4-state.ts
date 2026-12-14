import {hasP4G4Rules,isP4G4God} from '../../game-data/src/p4-gods';
import {g3OctopusWet,type G3WetBoard} from './p4-g3-state';
import type {GameState} from './types';
import {g4BoardInitial,g4BoardPublic,g4BoardValidate,type G4BoardState} from './p4-g4-board';
import {g4ManInitial,g4ManValidate,type G4ManState} from './p4-g4-man';
export interface G4Role {uncapped:boolean;howl:number;howlTurn:number;healTurn:number;loss:{frame:number;hit:number}|null;zero:number;death:number}
export interface G4Zero {id:number;actor:number;frame:number;hit:number;source:number|null;first:boolean;recovered:boolean;stage:'medicine'|'response'|'followup'|'finalize'}
export interface G4TurnScope {
 turn:number;
 stage3Costs:import('./stage3-resources').Stage3Resources['costLocks'];
 stage4Costs:import('./stage4-costs').Stage4Costs;
 gearMarks:NonNullable<GameState['stage4']>['gearMarks'];
 program:boolean[];counter:boolean[];selfReclaims:string[][];
 octopusTurn:number;
}
export interface G4State {
 serial:number;
 roles:(G4Role|null)[];
 zeros:G4Zero[];
 vulnerability:(number|null)[];
 silence:({remaining:number;at:number}|null)[];
 extra:number[];
 extraReturn:{active:number;cursor:number;clock:{remaining:number;since:number|null};scope:G4TurnScope}|null;
 actionTurn:number|null;
 board:G4BoardState;
 man:G4ManState;
}
type RoleState={version?:string;p4?:{g4?:G4State};players:{character:string}[]};
const fresh=():G4Role=>({uncapped:false,howl:0,howlTurn:-1,healTurn:-1,loss:null,zero:0,death:0});
export const g4Initial=(s:RoleState):G4State=>({serial:0,roles:s.players.map(p=>isP4G4God(p.character)?fresh():null),
 zeros:[],vulnerability:[null,null,null,null],silence:[null,null,null,null],extra:[],extraReturn:null,actionTurn:null,board:g4BoardInitial(s),man:g4ManInitial()});
export const g4ActionTurn=(s:{stage3?:{turn:number};p4?:{g4?:{actionTurn:number|null}}})=>s.p4?.g4?.actionTurn??s.stage3!.turn;
export const g4State=(s:Pick<GameState,'p4'>)=>s.p4!.g4!;
export const g4Role=(s:RoleState,a:number)=>hasP4G4Rules(s.version)?s.p4?.g4?.roles[a]??null:null;
export const g4Uncapped=(s:RoleState,a:number)=>s.players[a]?.character==='god-004'&&g4Role(s,a)?.uncapped===true;
export const g4HasZero=(s:Pick<GameState,'version'|'p4'>,a:number)=>hasP4G4Rules(s.version)&&Boolean(s.p4?.g4?.zeros.some(z=>z.actor===a&&!z.recovered));
export const g4ProtectedPending=(s:Pick<GameState,'version'|'p4'>,a:number)=>g4HasZero(s,a);
export const g4Silenced=(s:G3WetBoard&{p4?:{g3?:{flooded:boolean};g4?:{silence:G4State['silence']}}},a:number)=>
 hasP4G4Rules(s.version)&&Boolean(s.p4?.g4?.silence[a])&&!g3OctopusWet(s,a);
export function g4EndOpportunity(s:GameState,a:number){
 if(!hasP4G4Rules(s.version))return;
 const g=g4State(s),at=s.p4!.g2!.opportunities[a],silence=g.silence[a];
 if(g.vulnerability[a]!==null&&g.vulnerability[a]!<=at)g.vulnerability[a]=null;
 if(silence&&silence.at<=at)g.silence[a]=silence.remaining<=1?null:{remaining:silence.remaining-1,at:at+1};
}
export function g4Wash(s:GameState,a:number){
 if(!hasP4G4Rules(s.version))return;g4State(s).vulnerability[a]=null;g4State(s).silence[a]=null;
}
export function g4Public(s:GameState){
 const g=g4State(s);return {dying:g.zeros.filter(z=>!z.recovered&&s.players[z.actor].hp===0).map(z=>z.actor),
  vulnerability:g.vulnerability.map(n=>n!==null),silence:g.silence.map((x,a)=>g4Silenced(s,a)?x!.remaining:0),
  howl:g.roles.map((r,a)=>s.players[a].character==='god-008'?r!.howl:null),board:g4BoardPublic(s)};
}
const record=(x:unknown):x is Record<string,unknown>=>Boolean(x&&typeof x==='object'&&!Array.isArray(x));
const integer=(x:unknown,min=0):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=min;
const seat=(x:unknown):x is number=>integer(x)&&x<4;
const four=(x:unknown,f:(x:unknown,a:number)=>boolean)=>Array.isArray(x)&&x.length===4&&x.every(f);
const need=(ok:unknown)=>{if(!ok)throw Error('G4生命结算状态无效');};
export function g4Validate(s:GameState){
 const g=s.p4?.g4;if(!hasP4G4Rules(s.version)){need(g===undefined);return;}
 need(g&&record(g)&&Object.keys(g).length===10&&integer(g.serial)&&
  four(g.roles,(r,a)=>!isP4G4God(s.players[a].character)?r===null:record(r)&&Object.keys(r).length===7&&
   typeof r.uncapped==='boolean'&&r.uncapped===(s.players[a].character==='god-004'&&s.players[a].godState!.awakenings>0)&&
   integer(r.howl)&&integer(r.howlTurn,-1)&&integer(r.healTurn,-1)&&r.howlTurn<=s.stage3!.turn&&r.healTurn<=s.stage3!.turn&&
   (s.players[a].character==='god-008'||r.howl===0&&r.howlTurn===-1&&r.healTurn===-1)&&
   (r.loss===null||record(r.loss)&&Object.keys(r.loss).length===2&&integer(r.loss.frame,1)&&r.loss.frame<=s.stage3!.f!.hitSerial&&integer(r.loss.hit))&&
   integer(r.zero)&&r.zero<=g.serial&&integer(r.death)&&r.death===s.players[a].godState!.confirmedDeaths)&&
  Array.isArray(g.zeros)&&g.zeros.every((z,i)=>record(z)&&Object.keys(z).length===8&&
   integer(z.id,1)&&z.id<=g.serial&&(i===0||z.id>g.zeros[i-1].id)&&seat(z.actor)&&
   integer(z.frame,1)&&z.frame<=s.stage3!.f!.hitSerial&&integer(z.hit)&&(z.source===null||seat(z.source))&&
   typeof z.first==='boolean'&&typeof z.recovered==='boolean'&&g.zeros.slice(0,i).every(prior=>prior.actor!==z.actor||prior.recovered)&&['medicine','response','followup','finalize'].includes(z.stage)&&(z.recovered||s.players[z.actor].eliminated===null)&&
   (z.stage==='finalize'||z.recovered||s.players[z.actor].hp>0||s.players[z.actor].maxHp>0||g4Uncapped(s,z.actor))&&
   (!g.roles[z.actor]||g.roles[z.actor]!.zero>=z.id))&&
  four(g.vulnerability,(n,a)=>n===null||integer(n,1)&&n>=s.p4!.g2!.opportunities[a]&&n<=s.p4!.g2!.opportunities[a]+1)&&
  four(g.silence,(x,a)=>x===null||record(x)&&Object.keys(x).length===2&&integer(x.remaining,1)&&integer(x.at,1)&&x.at>=s.p4!.g2!.opportunities[a]&&x.at<=s.p4!.g2!.opportunities[a]+1)&&
  Array.isArray(g.extra)&&g.extra.length<=1&&g.extra.every(a=>seat(a)&&s.players[a].character==='god-004')&&
  (g.actionTurn===null||integer(g.actionTurn,1)&&g.actionTurn<=s.stage3!.turn&&g.extraReturn===null)&&
  (g.extraReturn===null||record(g.extraReturn)&&Object.keys(g.extraReturn).length===4&&seat(g.extraReturn.active)&&
   integer(g.extraReturn.cursor)&&g.extraReturn.cursor<=4&&record(g.extraReturn.scope)&&Object.keys(g.extraReturn.scope).length===8&&
   integer(g.extraReturn.scope.turn,1)&&g.extraReturn.scope.turn<=s.stage3!.turn&&record(g.extraReturn.scope.stage3Costs)&&
   record(g.extraReturn.scope.stage4Costs)&&g.extraReturn.scope.stage4Costs.turn===g.extraReturn.scope.turn&&record(g.extraReturn.scope.stage4Costs.locks)&&
   record(g.extraReturn.scope.gearMarks)&&['program','counter'].every(k=>four((g.extraReturn!.scope as unknown as Record<string,unknown>)[k],x=>typeof x==='boolean'))&&
   four(g.extraReturn.scope.selfReclaims,x=>Array.isArray(x)&&x.every(c=>typeof c==='string'))&&integer(g.extraReturn.scope.octopusTurn,-1)&&record(g.extraReturn.clock)&&
   Object.keys(g.extraReturn.clock).length===2&&typeof g.extraReturn.clock.remaining==='number'&&Number.isFinite(g.extraReturn.clock.remaining)&&g.extraReturn.clock.remaining>=0&&g.extraReturn.clock.remaining<=60000&&g.extraReturn.clock.since===null));
 // A persisted attempt requires its exact authoritative resume anchor. A
 // parent can be suspended underneath a child, but cannot be reconstructed
 // from player health or a choice payload supplied by a client.
 for(const z of g!.zeros){
  if(z.stage==='medicine'){
   const rescue=s.p4?.c?.rescue,frame=rescue?.frame as {g4Resume?:number}|undefined;
   need(rescue?.target===z.actor&&frame?.g4Resume===z.id);
  }else if(z.stage==='finalize'){
   const frame=(x:unknown)=>(x as {token?:number}|undefined)?.token===z.frame;
   const pending=s.queue.some(t=>t.kind==='stage3'&&t.action==='f-damage'&&frame(t.data))||
    frame(s.p4?.c?.rescue?.frame)||s.choice?.kind==='f-tenacity'&&frame(s.choice.data);
   need(pending&&s.players[z.actor].hp===0&&!z.recovered);
  }else{
   const anchor=s.queue.filter(t=>t.kind==='stage3'&&t.action==='g4-zero-finish'&&t.actor===z.actor&&(t.data as {id?:number}|undefined)?.id===z.id);
   need(anchor.length===1);
  }
 }
 g4BoardValidate(s);g4ManValidate(s);
}
