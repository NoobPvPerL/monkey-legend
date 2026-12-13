import {hasDadiwenRules} from '../../game-data/src/index';
import {hActiveAllowed} from './p3-h-active';
import {gainAp} from './stage3-resources';
import type {ResourceState} from './stage3-resources';
import type {GameState,DamageHit,Task,Command} from './types';
import type {Stage3Ports} from './stage3-engine';
export function dadiwenStrong(s:{version?:string;players:{character:string;hp:number}[]},target:number,source:number){return source!==target&&hasDadiwenRules(s.version)&&s.players[target]?.character==='character-008'&&s.players[target].hp>0;}
export function dadiwenInjuries(s:GameState,hits:(DamageHit&{loss:number})[]):Task[]{
 if(!hasDadiwenRules(s.version))return [];
 return hits.filter(h=>h.loss>0&&s.players[h.target].hp>0&&s.players[h.target].character==='character-008').map(h=>({kind:'stage3',action:'dadiwen-ap',actor:h.target}));
}
export function dadiwenTask(s:GameState,t:Task,now:number,p:Stage3Ports):boolean {
 if(!hasDadiwenRules(s.version)||t.action!=='dadiwen-ap')return false;
 const a=t.actor!;if(s.players[a].hp>0&&s.players[a].character==='character-008'&&hActiveAllowed(s,a))p.select(s,'dadiwen-ap',a,now);return true;
}
export function dadiwenChoose(s:GameState,cmd:Extract<Command,{type:'choose'}>,p:Stage3Ports,timeout:boolean){
 const a=s.choice!.actor;if(timeout||!cmd.accept||s.players[a].hp<=0||!hActiveAllowed(s,a))return;
 const gain=gainAp(s as GameState&ResourceState,a,2);p.emit(s,'skill',`S${a+1} 语汶：获得${gain.gained}AP，晓虫收取${gain.taken}AP`);
}
