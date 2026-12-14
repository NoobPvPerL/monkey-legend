import {g4HasZero,g4Initial,type G4State} from './p4-g4-state';
import {g3Initialize,type G3State} from './p4-g3-state';
import {g2Initial} from './p4-g2-state';
import type {G2State} from './p4-g2-state';
import {hasP4G1Rules,hasP4G2Rules,hasP4G3Rules,hasP4G4Rules} from '../../game-data/src/p4-gods';
import {hasP4ARules,hasP4BRules,hasP4CRules,hasP4DRules,isCourseId} from '../../game-data/src/p4-courses';
import type {CourseId} from '../../game-data/src/p4-courses';
export interface P4CState {runReadyAt:number[];medicineReadyAt:number[];pendingKills:(number|null)[];environmentPrepared:boolean;rescueTarget:number|null;rescue:{target:number;healer:number;frame:unknown}|null;cards:Record<string,{cost:number;offered:number[];ran:boolean;kept:boolean}>}
export interface P4DState {commuteUsedAt:number[];bathReadyAt:number[];washThroughSerial:number[];consents:Record<string,boolean>;pendingConsent:{key:string;actor:number;source:number|null;cell:string|null;resume:import('./types').Task[]}|null}
export interface P4G1State {
 allPoison:boolean;
 banned:string[][];
 imagineTurn:number;
 selfReclaims:string[][];
 declarations:{serial:number;card:string;actor:number;accepted:number[]}[];
}
export interface P4AState {g4?:G4State;g3?:G3State;g2?:G2State;g1?:P4G1State;courses:(CourseId|null)[];applied:boolean[];executeReadyAt:number[];b?:{rageUntil:number[];militaryUntil:number[];rageReadyAt:number[];militaryReadyAt:number[]};c?:P4CState;d?:P4DState}
export interface P4PolicyState {version?:string;players:{character:string;hp:number;maxHp:number}[];p4?:P4AState}
export const halfNumber=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n*2)&&n>=0;
/** Exact integer half-units. No display rounding participates in authority. */
export function halfCeil(n:number,numerator=1,denominator=1):number {
 if(!halfNumber(n)||!Number.isSafeInteger(numerator)||numerator<0||!Number.isSafeInteger(denominator)||denominator<=0)throw Error('半血运算输入无效');
 const units=n*2*numerator;if(!Number.isSafeInteger(units))throw Error('半血运算超出安全范围');return Math.ceil(units/denominator)/2;
}
export function p4Merit(s:P4PolicyState,a:number){return hasP4ARules(s.version)&&s.p4?.courses[a]==='course-005'&&(s.players[a]?.hp>0||hasP4CRules(s.version)&&s.p4?.c?.rescue?.target===a);}
export function p4HandLimit(s:P4PolicyState,a:number){if(hasP4G1Rules(s.version)&&s.players[a].character==='god-003')return 191;return Math.max(0,Math.floor(s.players[a].hp))+(p4Merit(s,a)?1:0);}
export function p4ApBonus(s:P4PolicyState,a:number){return p4Merit(s,a)?1:0;}
export function p4EnvironmentAmount(s:P4PolicyState,a:number,amount:number){return p4Merit(s,a)?halfCeil(amount,1,2):amount;}
export function p4Initialize(s:P4PolicyState,courses:unknown){
 if(!hasP4ARules(s.version))return;
 const selected=courses===undefined?[null,null,null,null]:courses;
 if(!Array.isArray(selected)||selected.length!==4||!selected.every(v=>v===null||isCourseId(v,s.version)))throw Error('课程开局选择无效');
 s.p4={courses:[...selected],applied:[false,false,false,false],executeReadyAt:[0,0,0,0]};
 if(hasP4BRules(s.version))s.p4.b={rageUntil:[0,0,0,0],militaryUntil:[0,0,0,0],rageReadyAt:[0,0,0,0],militaryReadyAt:[0,0,0,0]};
 if(hasP4CRules(s.version))s.p4.c={runReadyAt:[0,0,0,0],medicineReadyAt:[0,0,0,0],pendingKills:[null,null,null,null],environmentPrepared:false,rescueTarget:null,rescue:null,cards:{}};
 if(hasP4DRules(s.version))s.p4.d={commuteUsedAt:[-1,-1,-1,-1],bathReadyAt:[0,0,0,0],washThroughSerial:[0,0,0,0],consents:{},pendingConsent:null};
 if(hasP4G1Rules(s.version))s.p4.g1={allPoison:false,banned:[[],[],[],[]],imagineTurn:-1,selfReclaims:[[],[],[],[]],declarations:[]};
 if(hasP4G2Rules(s.version))s.p4.g2=g2Initial();
 if(hasP4G3Rules(s.version))s.p4.g3=g3Initialize();
 if(hasP4G4Rules(s.version))s.p4.g4=g4Initial(s);
 s.players.forEach((_,a)=>p4Restore(s,a));
}
export function p4Restore(s:P4PolicyState,a:number){if(p4Merit(s,a)&&!s.p4!.applied[a]){if(s.players[a].character!=='character-019')s.players[a].maxHp++;s.p4!.applied[a]=true;}}
export function p4Deaths(s:P4PolicyState){if(!hasP4ARules(s.version)||!s.p4)return;s.players.forEach((p,a)=>{if(p.hp===0&&s.p4!.applied[a]&&!g4HasZero(s as import('./types').GameState,a)){if(p.character!=='character-019')p.maxHp=Math.max(0,p.maxHp-1);s.p4!.applied[a]=false;}});}
export function p4Valid(s:P4PolicyState){if(!hasP4ARules(s.version))return s.p4===undefined;const p=s.p4,b=p?.b,validB=hasP4BRules(s.version)?Boolean(b&&Object.keys(b).length===4&&['rageUntil','militaryUntil','rageReadyAt','militaryReadyAt'].every(k=>{const v=b[k as keyof typeof b];return Array.isArray(v)&&v.length===4&&v.every(n=>Number.isSafeInteger(n)&&n>=0);})):b===undefined;const c=p?.c,validC=hasP4CRules(s.version)?Boolean(c&&Object.keys(c).length===7&&[c.runReadyAt,c.medicineReadyAt].every(v=>Array.isArray(v)&&v.length===4&&v.every(n=>Number.isSafeInteger(n)&&n>=0))&&Array.isArray(c.pendingKills)&&c.pendingKills.length===4&&c.pendingKills.every(n=>n===null||Number.isInteger(n)&&n>=0&&n<4)&&typeof c.environmentPrepared==='boolean'&&(c.rescueTarget===null||Number.isInteger(c.rescueTarget)&&c.rescueTarget>=0&&c.rescueTarget<4)&&c.cards&&typeof c.cards==='object'&&!Array.isArray(c.cards)&&Object.entries(c.cards).every(([key,r])=>/^[1-9][0-9]*$/.test(key)&&Number.isSafeInteger(Number(key))&&r&&typeof r==='object'&&Object.keys(r).length===4&&Number.isSafeInteger(r.cost)&&r.cost>=0&&Array.isArray(r.offered)&&new Set(r.offered).size===r.offered.length&&r.offered.every(a=>Number.isInteger(a)&&a>=0&&a<4)&&typeof r.ran==='boolean'&&typeof r.kept==='boolean')&&(c.rescue===null||c.rescue&&Number.isInteger(c.rescue.target)&&c.rescue.target>=0&&c.rescue.target<4&&Number.isInteger(c.rescue.healer)&&c.rescue.healer>=0&&c.rescue.healer<4&&c.rescue.target!==c.rescue.healer&&c.rescue.frame&&typeof c.rescue.frame==='object'&&!Array.isArray(c.rescue.frame))):c===undefined;const d=p?.d,validD=hasP4DRules(s.version)?Boolean(d&&Object.keys(d).length===5&&[d.commuteUsedAt,d.bathReadyAt,d.washThroughSerial].every((v,i)=>Array.isArray(v)&&v.length===4&&v.every(n=>Number.isSafeInteger(n)&&n>=(i===0?-1:0)))&&d.consents&&typeof d.consents==='object'&&!Array.isArray(d.consents)&&Object.values(d.consents).every(v=>typeof v==='boolean')&&(d.pendingConsent===null||d.pendingConsent&&Object.keys(d.pendingConsent).length===5&&['key','actor','source','cell','resume'].every(k=>k in d.pendingConsent!)&&typeof d.pendingConsent.key==='string'&&Number.isInteger(d.pendingConsent.actor)&&d.pendingConsent.actor>=0&&d.pendingConsent.actor<4&&(d.pendingConsent.source===null||Number.isInteger(d.pendingConsent.source)&&d.pendingConsent.source>=0&&d.pendingConsent.source<4)&&(d.pendingConsent.cell===null||typeof d.pendingConsent.cell==='string')&&Array.isArray(d.pendingConsent.resume)&&d.pendingConsent.resume.every(t=>t&&typeof t==='object'&&typeof t.kind==='string'))):d===undefined;return Boolean((hasP4G1Rules(s.version)?p?.g1:!p?.g1)&&validD&&validC&&validB&&p&&p.courses.length===4&&p.courses.every(v=>v===null||isCourseId(v,s.version))&&p.applied.length===4&&p.applied.every((v,a)=>typeof v==='boolean'&&(g4HasZero(s as import('./types').GameState,a)?v===(p.courses[a]==='course-005'):v===p4Merit(s,a)))&&p.executeReadyAt.length===4&&p.executeReadyAt.every(n=>Number.isSafeInteger(n)&&n>=0));}
