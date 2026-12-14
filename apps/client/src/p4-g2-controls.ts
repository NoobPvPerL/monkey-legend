import {hasP4G2Rules} from '../../../packages/game-data/src/index';
import type {Intent,OnlineGame} from '../../../packages/online/src/protocol';

const uniqueFrom=<T,>(selection:T[],legal:T[],lower:number,upper:number)=>selection.length>=lower&&selection.length<=upper&&new Set(selection).size===selection.length&&selection.every(k=>legal.includes(k));
export function g2FallenChoice(game:OnlineGame,seat:number){
 return hasP4G2Rules(game.version)&&game.choice?.kind==='g2-xi-return'&&game.choice.actor===seat&&game.players[seat]?.character==='god-014';
}
export function g2ActionReason(game:OnlineGame,seat:number,intent:Intent):string|null {
 if(!hasP4G2Rules(game.version))return null;
 const choice=game.choice;
 if(intent.type==='choose'&&choice?.actor===seat){
  if(choice.kind==='g2-echo'&&(typeof intent.accept!=='boolean'||!Object.keys(intent).every(k=>['type','choice','accept'].includes(k))))return '请选择是否发动你说';
  if(choice.kind==='g2-echo-move'){
   if(!Object.keys(intent).every(k=>['type','choice','option'].includes(k)))return '请选择一条完整路径或放弃';
   if(intent.option!==undefined&&!Object.hasOwn(choice.options??{},intent.option))return '原路径已不可用';
  }
  if(choice.kind==='g2-xi-return'){
   if(!Object.keys(intent).every(k=>['type','choice','targets'].includes(k))||
      !intent.targets||!uniqueFrom(intent.targets,choice.targets??[],0,3))return '原陨落目标已更新，请重新选择';
  }
 }
 if(intent.type==='skill'){
  const actions=game.actions.stage4;
  if(intent.kind==='g2-seal'&&!actions?.g2Seal?.available)return '封印时间当前不可用';
  if(intent.kind==='g2-guard'&&!actions?.g2Guard?.available)return '高唐守护神当前不可用';
  if(intent.kind==='g2-xi-contest'){
   const a=actions?.g2Contest;
   if(!a?.available||!uniqueFrom(intent.targets??[],a.targets,1,3))return '请选择一至三名当前可拼点的其他角色';
  }
 }
 return null;
}
