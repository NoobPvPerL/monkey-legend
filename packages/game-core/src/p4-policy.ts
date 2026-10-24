import {hasP4ARules,hasP4BRules,isCourseId} from '../../game-data/src/p4-courses';
import type {CourseId} from '../../game-data/src/p4-courses';
export interface P4AState {courses:(CourseId|null)[];applied:boolean[];executeReadyAt:number[];b?:{rageUntil:number[];militaryUntil:number[];rageReadyAt:number[];militaryReadyAt:number[]}}
export interface P4PolicyState {version?:string;players:{character:string;hp:number;maxHp:number}[];p4?:P4AState}
export const halfNumber=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n*2)&&n>=0;
/** Exact integer half-units. No display rounding participates in authority. */
export function halfCeil(n:number,numerator=1,denominator=1):number {
 if(!halfNumber(n)||!Number.isSafeInteger(numerator)||numerator<0||!Number.isSafeInteger(denominator)||denominator<=0)throw Error('半血运算输入无效');
 const units=n*2*numerator;if(!Number.isSafeInteger(units))throw Error('半血运算超出安全范围');return Math.ceil(units/denominator)/2;
}
export function p4Merit(s:P4PolicyState,a:number){return hasP4ARules(s.version)&&s.p4?.courses[a]==='course-005'&&s.players[a]?.hp>0;}
export function p4HandLimit(s:P4PolicyState,a:number){return Math.max(0,Math.floor(s.players[a].hp))+(p4Merit(s,a)?1:0);}
export function p4ApBonus(s:P4PolicyState,a:number){return p4Merit(s,a)?1:0;}
export function p4EnvironmentAmount(s:P4PolicyState,a:number,amount:number){return p4Merit(s,a)?halfCeil(amount,1,2):amount;}
export function p4Initialize(s:P4PolicyState,courses:unknown){
 if(!hasP4ARules(s.version))return;
 const selected=courses===undefined?[null,null,null,null]:courses;
 if(!Array.isArray(selected)||selected.length!==4||!selected.every(v=>v===null||isCourseId(v,s.version)))throw Error('课程开局选择无效');
 s.p4={courses:[...selected],applied:[false,false,false,false],executeReadyAt:[0,0,0,0]};
 if(hasP4BRules(s.version))s.p4.b={rageUntil:[0,0,0,0],militaryUntil:[0,0,0,0],rageReadyAt:[0,0,0,0],militaryReadyAt:[0,0,0,0]};
 s.players.forEach((_,a)=>p4Restore(s,a));
}
export function p4Restore(s:P4PolicyState,a:number){if(p4Merit(s,a)&&!s.p4!.applied[a]){if(s.players[a].character!=='character-019')s.players[a].maxHp++;s.p4!.applied[a]=true;}}
export function p4Deaths(s:P4PolicyState){if(!hasP4ARules(s.version)||!s.p4)return;s.players.forEach((p,a)=>{if(p.hp===0&&s.p4!.applied[a]){if(p.character!=='character-019')p.maxHp=Math.max(0,p.maxHp-1);s.p4!.applied[a]=false;}});}
export function p4Valid(s:P4PolicyState){if(!hasP4ARules(s.version))return s.p4===undefined;const p=s.p4,b=p?.b,validB=hasP4BRules(s.version)?Boolean(b&&Object.keys(b).length===4&&['rageUntil','militaryUntil','rageReadyAt','militaryReadyAt'].every(k=>{const v=b[k as keyof typeof b];return Array.isArray(v)&&v.length===4&&v.every(n=>Number.isSafeInteger(n)&&n>=0);})):b===undefined;return Boolean(validB&&p&&p.courses.length===4&&p.courses.every(v=>v===null||isCourseId(v,s.version))&&p.applied.length===4&&p.applied.every((v,a)=>typeof v==='boolean'&&v===p4Merit(s,a))&&p.executeReadyAt.length===4&&p.executeReadyAt.every(n=>Number.isSafeInteger(n)&&n>=0));}
