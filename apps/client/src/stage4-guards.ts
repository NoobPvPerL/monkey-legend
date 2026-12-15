import {hasP3DRules,hasP3GRules,hasPlaytestRules,hasP4G3Rules} from '../../../packages/game-data/src/index';
import {northTargets} from '../../../packages/game-core/src/playtest';
import {cardForVersion,definitionId} from '../../../packages/game-data/src/index';
import type {Intent,OnlineGame} from '../../../packages/online/src/protocol';
export type PlayOptions=Partial<Omit<Extract<Intent,{type:'play'}>,'type'|'card'|'targets'>>;
export const primeSkillActive=(game:OnlineGame,seat:number)=>hasP3GRules(game.version)&&game.players[seat].character==='character-021'&&game.actions.stage3?.activeBlocker==null;
export function anytimeReason(game:OnlineGame,seat:number,busy:boolean,now:number){
 if(game.result)return '本局已结束';if(game.players[seat].hp<=0)return '你已淘汰';if(busy)return '正在等待操作确认或恢复连接，请稍等。';
 const until=game.choice?.deadline??(game.clock.since===null?Infinity:game.clock.since+game.clock.remaining);return now>=until?'操作时间已结束，正在更新战场。':null;
}
export function stage4PlayReason(game:OnlineGame,seat:number,card:string,targets:number[],options:PlayOptions={}):string|null {
 const player=game.players[seat],a=game.actions.stage4;
 if(options.as==='g3-ball'){
  if(!hasP4G3Rules(game.version)||game.choice||!player.hand?.includes(card)||player.character!=='god-012'||game.stage4?.offMap[seat])return '现在不能把这张牌当躲避球打出';
  return targets.length===1&&a?.g3Cards?.ballTargets.includes(targets[0])?null:'点一名高亮玩家作为躲避球的目标';
 }
 const info=a?.cards[card],def=cardForVersion(definitionId(card),game.version),dodge=options.as==='dodge',converted=options.as==='elbow'||dodge;
 if(!player.hand?.includes(card)||!info)return '没找到这张手牌。等手牌更新后再试。';
 if(game.stage4?.offMap[seat])return '你不在地图上，现在只能结束行动。';
 if(def.id==='basic-017'&&!converted)return targets.length?'插队不需要目标':a!.canInterrupt?null:'现在不能插队。先留够移动要花的 AP，再看剩下的 AP 够不够，以及建民是否限制了你。';
 if(info.blocked)return '这回合你不能主动出牌。';
 if(dodge&&(!hasP3DRules(game.version)||player.character!=='character-029'))return '只有会「变」的奶龙大帝能把手牌当躲避球打出。';
 if(dodge&&!game.actions.stage3?.cards[card]?.convertTargets.length)return '你在这里没有能用躲避球攻击的目标。';
 if(converted&&!dodge&&player.character!=='character-023')return '只有牢大能把这张牌当肘击打出';
 if(!converted&&!info.playable)return info.counter?'只有出现对应的反制提示时，才能出这张牌。':'这张牌只能用来响应，或当肘击打出。';
 if(!converted&&!info.allowed&&!(player.character==='character-045'&&def.id==='basic-010'))return '在这里不能用这张牌';
 if(!converted&&info.needsQuote)return '先锁定这张牌的随机费用。';
 const prime=primeSkillActive(game,seat);
 const cost=converted?2:info.costKind==='variable'&&options.x!==undefined?options.x+(prime?1:0):info.cost;
 if(!converted&&info.costKind==='variable'&&(!Number.isInteger(options.x)||options.x!<1||options.x!>player.ap))return 'X必须是正整数，不能超过你剩下的 AP。';
 if(cost===null||cost===undefined)return '正在确认这张牌要花多少 AP。';if(player.ap<Math.max(0,cost))return `AP不足：要 ${cost} AP，你只有 ${player.ap} AP`;
 if(hasPlaytestRules(game.version)&&!converted&&['basic-011','basic-012','basic-014','basic-013','basic-031','basic-026','basic-040','basic-041'].includes(def.id)&&game.players.some(q=>q.hp>0&&q.character==='character-006')&&!options.northGroup)return '先选这次群攻要不要包括北帝汶。';
 const targeted=converted||info.targeted,legal=converted?info.convertTargets:info.targets;
 if(targeted){const max=!converted&&!info.elbow&&def.group?3:1;if(!targets.length)return '请先选择目标';if(targets.length>max||new Set(targets).size!==targets.length||targets.some(t=>!legal.includes(t)))return '这个目标现在不可选，请重新选择';}
 else if(targets.length)return '这张牌不用选别人';
 if(!dodge&&(converted||info.elbow)){const directions=converted?game.actions.stage3?.elbowPush[targets[0]]:info.pushes[targets[0]];if(directions&&Object.keys(directions).length&&(!options.direction||!directions[options.direction]))return '请先选择撞飞方向';}
 if(!converted&&info.equipment){if(!info.equipment.allowed)return '你已经装了同名装备。';if(prime){const selected=options.replacements??(options.replacement?[options.replacement]:[]);if(selected.length<info.equipment.cards.length||selected.length>2||new Set(selected).size!==selected.length||selected.some(c=>!info.equipment!.cards.includes(c)))return `先选出要换下的 ${info.equipment.cards.length} 件装备。`;}else{if(info.equipment.required&&!options.replacement)return '请先选择要替换的装备';if(options.replacement&&!info.equipment.cards.includes(options.replacement))return '可以换下的装备变了';}}
 try{northTargets(game,targets);}catch{return '选了北帝汶，就只能再选机械猴子。';}
 if(!converted&&info.region&&(!options.region||!a!.regions.includes(options.region)))return '选择要让这张牌生效的地区。';
 if(!converted&&def.id==='basic-073'&&!a!.copyMounts.some(g=>g.card===options.copy))return '选别人的坐骑，不能选 Bob。';
 if(!converted&&def.id==='basic-024'){
  if(options.take!=='hand'&&options.take!=='equipment')return '要拿手牌还是装备？先选一种。';
  if(options.take==='equipment'){const gear=options.item?a!.stealEquipment[targets[0]]?.[options.item]:null;if(!gear)return '请选择目标的一件公开装备';if(options.item?.includes('~g')&&!gear.allowed)return '成对装备拿来就要装上。你装不了，也不能拿进手里。';if(gear.allowed&&gear.required&&!options.replacement)return '请先选出要换下的装备。';if(options.replacement&&!gear.cards.includes(options.replacement))return '可换下的装备变了，请重新选择。';}
 }
 return null;
}
