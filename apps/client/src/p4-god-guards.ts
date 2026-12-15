import {hasP4G1Rules} from '../../../packages/game-data/src/index';
import type {OnlineGame} from '../../../packages/online/src/protocol';

// Use the current seat's public action projection, never infer targets from the roster.
export function imagineBlockReason(game:OnlineGame,seat:number,cards:string[],targets:number[]){
 const me=game.players[seat],action=game.actions.stage4?.imagine;
 if(!hasP4G1Rules(game.version)||game.choice||game.phase!=='action'||game.active!==seat||
    me?.character!=='god-010'||!action?.available)return '当前不能发动想象一下';
 if(me.ap<2)return '发动需要2 AP';
 if(!cards.length)return '请至少选择一张手牌';
 if(cards.length>191||new Set(cards).size!==cards.length||cards.some(id=>!me.hand?.includes(id)))
  return '手牌已变化，请重新选择';
 if(!targets.length)return '请选择一至三名其他角色';
 if(targets.length>3||new Set(targets).size!==targets.length||targets.some(i=>i===seat||!action.targets.includes(i)))
  return '目标已变化，请重新选择';
 return null;
}
