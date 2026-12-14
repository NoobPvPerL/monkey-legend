import {g3OctopusWet} from './p4-g3-state';
import type {GameState} from './types';
import {refreshSharedEquipment} from './stage3-resources';
import type {ResourceState} from './stage3-resources';
export function changeStage4Faction(s:GameState,target:number,kind:'monkey'|'dimon'|null):void {
 if(!s.stage4||!s.players[target]||s.players[target].hp<=0)throw Error('阵营变更目标无效');
 s.stage4.conversion[target]=kind;refreshP4Faction(s,target,true);
}
export function refreshP4Faction(s:GameState,target:number,force=false){
 const p=s.players[target],r=s.stage4;if(!r||!p||(!force&&p.character!=='god-015'))return;
 const kind=g3OctopusWet(s,target)?null:r.conversion[target];
 p.faction=kind===null?r.baseFactions[target]:kind==='monkey'?'机械猴子':'帝汶家族';
 if(s.mode==='team')p.team=kind===null?r.baseTeams[target]:kind==='monkey'?'A':'B';
 if(s.stage3)refreshSharedEquipment(s as GameState&ResourceState);
}
