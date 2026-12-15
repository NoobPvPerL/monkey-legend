import {g3OctopusWet,g3WaterImmune,type G3WetBoard} from './p4-g3-state';
import type {BoardState} from './stage4-board';
import {hasP4G2Rules,mapForVersion} from '../../game-data/src/index';
import type {EffectOrigin} from './character-effects';
import type {GameState} from './types';

export type G2Root=number|string;
export type G2Identity=`card:${string}`|`skill:${string}`;
export interface G2Source {identity:G2Identity;root:G2Root;source:number;active:boolean}
interface G2Stamp {source:number;root:G2Root}
export interface G2State {
 opportunities:number[];
 births:string[]|null;
 fallShield:number[];
 memory:{identity:G2Identity;root:G2Root}[][];
 skip:({at:number}&G2Stamp|null)[];
 guards:({until:number}&G2Stamp)[][];
 silence:({until:number|null}&G2Stamp)[][];
 used:{seal:number;guard:number;contest:number}[];
 serial:number;
 passed:Record<string,'offered'|'cancelled'>;
 echo:G2Source|null;
}
type G2Board=Pick<GameState,'version'|'p4'>&Partial<BoardState>;
export const g2State=(s:G2Board)=>s.p4!.g2!;
export const g2Initial=():G2State=>({
 opportunities:[0,0,0,0],births:null,fallShield:[0,0,0,0],memory:[[],[],[],[]],skip:[null,null,null,null],
 guards:[[],[],[],[]],silence:[[],[],[],[]],used:Array.from({length:4},()=>({seal:-1,guard:-1,contest:-1})),
 serial:0,passed:{},echo:null,
});
export function g2SkillSource(s:GameState,source:number,id:string,active=true):G2Source {
 if(!hasP4G2Rules(s.version)||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id))throw Error('无效的G2技能身份');
 return {identity:`skill:${id}`,root:++g2State(s).serial,source,active};
}
export const g2Immune=(s:G2Board,target:number,src:G2Source):boolean=>hasP4G2Rules(s.version)&&
 g2State(s).memory[target].some(m=>m.identity===src.identity&&m.root!==src.root);
export const g2Silenced=(s:{version?:string;p4?:{g2?:G2State;g3?:{flooded:boolean}}}&G3WetBoard,target:number):boolean=>
 hasP4G2Rules(s.version)&&Boolean(s.p4?.g2?.silence[target].length)&&!g3OctopusWet(s,target);
/** The caller has already identified a new harmful component. Do not call for HP, self/voluntary costs, or maintenance. */
export function g2Protected(s:G2Board,target:number,source:number|null,origin:EffectOrigin){
 return g3WaterImmune(s,target,source,origin)||hasP4G2Rules(s.version)&&source!==null&&source!==target&&
 ['card','role-active','role-passive','role-locked','equipment'].includes(origin)&&g2State(s).guards[target].length>0;
}
export const g2EffectiveShield=(s:Pick<GameState,'version'|'p4'|'players'>,target:number)=>
 s.players[target].shield+(hasP4G2Rules(s.version)?g2State(s).fallShield[target]:0);
export function g2BlockShield(s:GameState,target:number,amount:number,trueDamage:boolean) {
 if(trueDamage)return 0;
 const g=s.p4?.g2,extra=g?Math.min(amount,g.fallShield[target]):0,p=s.players[target];
 if(g)g.fallShield[target]-=extra;
 const regular=Math.min(p.shield,amount-extra);
 p.shield-=regular;
 return extra+regular;
}
export function g2EndOpportunity(s:GameState,a:number){
 if(!hasP4G2Rules(s.version))return;
 const g=g2State(s);g.silence[a]=g.silence[a].filter(x=>x.until===null||x.until>g.opportunities[a]);
}
export function g2StartOpportunity(s:GameState,a:number):boolean {
 if(!hasP4G2Rules(s.version))return false;
 const g=g2State(s);++g.opportunities[a];
 g.guards=g.guards.map(list=>list.filter(x=>x.source!==a||x.until>g.opportunities[a]));
 const skip=g.skip[a];if(!skip||skip.at>g.opportunities[a])return false;
 g.skip[a]=null;if(g3OctopusWet(s,a))return false;g2EndOpportunity(s,a);return true;
}
export function g2FreezeBirths(s:GameState){
 if(hasP4G2Rules(s.version)&&g2State(s).births===null)g2State(s).births=s.players.map(p=>p.cell);
}
export function g2Wash(s:GameState,a:number){
 if(!hasP4G2Rules(s.version))return;
 const g=g2State(s);g.skip[a]=null;g.silence[a]=[];
}
export function g2DeathCleanup(s:GameState,a:number){
 if(!hasP4G2Rules(s.version))return;
 const g=g2State(s);g.fallShield[a]=0;g.guards=g.guards.map(list=>list.filter(x=>x.source!==a));
}
const record=(x:unknown):x is Record<string,unknown>=>Boolean(x&&typeof x==='object'&&!Array.isArray(x));
const number=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n);
const nonnegative=(n:unknown):n is number=>number(n)&&n>=0;
const seat=(n:unknown):n is number=>nonnegative(n)&&n<4;
const root=(x:unknown)=>nonnegative(x)&&x>0||typeof x==='string'&&/^(?:card:[1-9]\d*|death:[0-3]:[1-9]\d*)$/.test(x);
const identity=(x:unknown)=>typeof x==='string'&&/^(?:card:basic-\d{3}|skill:[a-z0-9]+(?:-[a-z0-9]+)*)$/.test(x);
const stamp=(x:unknown)=>record(x)&&seat(x.source)&&root(x.root);
export const g2ValidSource=(x:unknown)=>record(x)&&Object.keys(x).length===4&&stamp(x)&&identity(x.identity)&&typeof x.active==='boolean';
export function g2Validate(s:GameState){
 const g=s.p4?.g2;
 if(!hasP4G2Rules(s.version)){if(g!==undefined)throw Error('该版本不含G2状态');return;}
 const four=(v:unknown,f:(x:unknown,a:number)=>boolean)=>Array.isArray(v)&&v.length===4&&v.every(f);
 if(!(g&&Object.keys(g).length===11&&four(g.opportunities,nonnegative)&&
  (g.births===null?s.stage3!.starts.every(n=>n===0)&&['h-birth','god-birth'].includes(s.choice?.kind??''):
  four(g.births,(x,a)=>typeof x==='string'&&Boolean(mapForVersion(s.version).map[x])&&(!s.players[a].godBirth||s.players[a].godBirth===x))&&new Set(g.births).size===4)&&
  four(g.fallShield,(n,a)=>typeof n==='number'&&nonnegative(n*2)&&(s.players[a].eliminated===null||n===0))&&
  four(g.memory,v=>Array.isArray(v)&&v.every(x=>record(x)&&Object.keys(x).length===2&&identity(x.identity)&&root(x.root))&&new Set(v.map(x=>x.identity)).size===v.length)&&
  four(g.skip,(x,a)=>x===null||record(x)&&stamp(x)&&Object.keys(x).length===3&&x.at===g.opportunities[a]+1)&&
  four(g.guards,(v,a)=>Array.isArray(v)&&v.every(x=>record(x)&&stamp(x)&&Object.keys(x).length===3&&seat(x.source)&&x.source!==a&&x.until===g.opportunities[x.source]+1)&&new Set(v.map(x=>x.source)).size===v.length)&&
  four(g.silence,(v,a)=>Array.isArray(v)&&v.every(x=>record(x)&&stamp(x)&&Object.keys(x).length===3&&x.source!==a&&
    (x.until===null||x.until===g.opportunities[a]||x.until===g.opportunities[a]+1))&&new Set(v.map(x=>[x.source,x.until===null].join(':'))).size===v.length)&&
  four(g.used,v=>record(v)&&Object.keys(v).length===3&&[v.seal,v.guard,v.contest].every(n=>number(n)&&n>=-1&&n<=s.stage3!.turn))&&
  nonnegative(g.serial)&&record(g.passed)&&Object.entries(g.passed).every(([k,v])=>/^(?:card:)?[1-9]\d*:[0-3]$/.test(k)&&['offered','cancelled'].includes(v))&&
  (g.echo===null||g2ValidSource(g.echo)&&s.choice?.kind==='g2-echo')))throw Error('G2对局字段无效');
}
export function g2Public(s:GameState){
 const {opportunities,births,skip,guards,silence}=g2State(s);return {opportunities,births,skip,guards,silence};
}
