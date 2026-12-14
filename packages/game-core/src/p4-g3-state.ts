import {hasP4G3Rules,mapForVersion} from '../../game-data/src/index';
import {boardWater,onBoard} from './stage4-board';
import type {Stage4State} from './stage4-state';
import type {BoardState} from './stage4-board';
import {roleEffectAllowed,type EffectOrigin} from './character-effects';
import type {G3Barrage} from './p4-g3-cards';
import type {Task} from './types';

export type G3RollClass='judgment'|'movement'|'price'|'contest'|'other';
export interface G3Redirect {
 kind:'walk'|'teleport'|'step';
 mover:number;
 root:string;
 from:string;
 original:Task;
 options:Record<string,string[]>;
}
export interface G3State {
 flooded:boolean;
 jerryBackdrop:boolean;
 jerryUsed:number[];
 octopusTurn:number;
 redirect:G3Redirect|null;
 dodgeFirst:number[];
 barrage:G3Barrage[];
 swingRoots:string[];
}
export const g3Initialize=():G3State=>({flooded:false,jerryBackdrop:false,jerryUsed:[-1,-1,-1,-1],octopusTurn:-1,redirect:null,dodgeFirst:[-1,-1,-1,-1],barrage:[],swingRoots:[]});
export const g3Flooded=(s:{version?:string;p4?:{g3?:{flooded:boolean}}})=>hasP4G3Rules(s.version)&&s.p4?.g3?.flooded===true;
export const g3MountSuspended=(s:{version?:string;p4?:{g3?:{flooded:boolean}}},definition:string)=>g3Flooded(s)&&(definition==='basic-063'||definition==='basic-064');
export type G3WetBoard={version?:string;p4?:{g3?:{flooded:boolean}};players?:BoardState['players'];stage4?:Partial<Pick<Stage4State,'offMap'|'water'>>};
export function g3OctopusWet(s:G3WetBoard,a:number){
 if(!hasP4G3Rules(s.version))return false;
 const p=s.players?.[a];
 return Boolean(p?.character==='god-015'&&p.hp>0&&!s.stage4?.offMap?.[a]&&boardWater(s as BoardState,p.cell,a));
}
/** New, externally imposed harmful components only; the HP/equipment ownership event is not rewritten. */
export const g3WaterImmune=(s:G3WetBoard,target:number,source:number|null,origin:EffectOrigin)=>
 source!==null&&source!==target&&origin!=='environment'&&origin!=='location'&&g3OctopusWet(s,target);
export const g3EffectiveDraw=(s:Partial<BoardState>,a:number)=>Boolean(s.stage4?.drawBlocked[a])&&!g3OctopusWet(s,a);
export const g3EffectiveBread=(s:Partial<BoardState>&{stage3?:{breadBlocked?:boolean[]}},a:number)=>
 Boolean(s.stage3?.breadBlocked?.[a])&&!g3OctopusWet(s,a);
export const g3Cross=(s:BoardState,a:number,b:number)=>{
 const map=mapForVersion(s.version!).map,one=map[s.players[a].cell],two=map[s.players[b].cell];
 return Boolean(one&&two&&(one.row===two.row||one.col===two.col));
};
export const g3Enemy=(s:BoardState,a:number,b:number)=>a!==b&&(s.mode!=='team'||s.players[a].team!==s.players[b].team);
export function g3JerryAt(s:BoardState&{order:number[]},owner:number|null,kind:G3RollClass):number|null {
 if(!hasP4G3Rules(s.version)||kind!=='judgment'||owner===null||!onBoard(s,owner))return null;
 return s.order.find(a=>s.players[a].character==='god-002'&&onBoard(s,a)&&g3Enemy(s,a,owner)&&g3Cross(s,a,owner)&&roleEffectAllowed({origin:'role-locked',actor:a,roleModifiers:[]},s.players[owner]))??null;
}
