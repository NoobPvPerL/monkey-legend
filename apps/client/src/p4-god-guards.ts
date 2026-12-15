import {hasP4G1Rules} from '../../../packages/game-data/src/index';
import type {OnlineGame} from '../../../packages/online/src/protocol';

// Use the current seat's public action projection, never infer targets from the roster.
export function imagineBlockReason(game:OnlineGame,seat:number,cards:string[],targets:number[]){
 const me=game.players[seat],action=game.actions.stage4?.imagine;
 if(!hasP4G1Rules(game.version)||game.choice||game.phase!=='action'||game.active!==seat||
    me?.character!=='god-010'||!action?.available)return '现在不能用「想象一下」';
 if(me.ap<2)return '你需要 2 AP 才能发动';
 if(!cards.length)return '请至少选 1 张手牌弃掉';
 if(cards.length>191||new Set(cards).size!==cards.length||cards.some(id=>!me.hand?.includes(id)))
  return '手牌变了，请重新选';
 if(!targets.length)return '选 1 到 3 个其他人';
 if(targets.length>3||new Set(targets).size!==targets.length||targets.some(i=>i===seat||!action.targets.includes(i)))
  return '能选的人变了，请重新选';
 return null;
}
