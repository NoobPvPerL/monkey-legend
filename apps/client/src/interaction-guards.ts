import {g4ActionReason,g4FallenChoice,isDying} from './p4-g4-controls';
import {g3ActionReason,g3FallenChoice} from './p4-g3-controls';
import {g2ActionReason,g2FallenChoice} from './p4-g2-controls';
import {imagineBlockReason} from './p4-god-guards';
import {anytimeReason,stage4PlayReason} from './stage4-guards';
import type {PlayOptions} from './stage4-guards';
import {cardForVersion,definitionId,hasInteractionRules,unlimitedAttacks,hasStage3} from '../../../packages/game-data/src/index';
import type {DraftPickIntent} from '../../../packages/online/src/draft-protocol';
import type {Direction} from '../../../packages/game-core/src/stage3-roles';
import {locationCardAllowed} from '../../../packages/game-core/src/locations';
import type {Intent,OnlineCommand,OnlineGame,RoomReply,RoomSnapshot} from '../../../packages/online/src/protocol';

export function actionBlockReason(game:OnlineGame,seat:number,busy:boolean,now:number):string|null {
 if(game.result)return '本局已结束';
 if(game.players[seat].hp<=0&&!g2FallenChoice(game,seat)&&!g3FallenChoice(game,seat)&&!g4FallenChoice(game,seat))return isDying(game,seat)?'你正处于濒死状态，还能继续看战场。':'你已淘汰，还能继续看战场。';
 if(busy)return '正在等待操作确认或恢复连接，请稍等。';
 if((game.choice?.actor??game.active)!==seat)return `现在轮到 S${(game.choice?.actor??game.active)+1} ${game.choice?'选择':'行动'}，你可以先看手牌。`;
 const deadline=game.choice?.deadline??(game.clock.since===null?Infinity:game.clock.since+game.clock.remaining);
 if(now>=deadline)return game.choice?'选择时间已结束，正在更新战场。':'行动时间已结束，正在更新战场。';
 return null;
}
export function playBlockReason(game:OnlineGame,seat:number,card:string,targets:number[],busy:boolean,now:number,options:PlayOptions={}):string|null {
 const interrupt=Boolean(game.stage4&&definitionId(card)==='basic-017'&&options.as!=='elbow'&&options.as!=='g3-ball');
 const blocked=interrupt?anytimeReason(game,seat,busy,now):actionBlockReason(game,seat,busy,now);if(blocked)return blocked;
 if(interrupt)return stage4PlayReason(game,seat,card,targets,options);
 if(game.choice)return '请先完成当前选择';
 if(game.phase!=='action')return '请先结束移动';
 const player=game.players[seat],def=cardForVersion(definitionId(card),game.version);
 if(!player.hand?.includes(card)||!def)return '这张牌已不在手中';
 if(game.stage4)return stage4PlayReason(game,seat,card,targets,options);
 if(hasStage3(game.version)){
  const info=game.actions.stage3?.cards[card];if(!info)return '正在确认这张牌能不能出。';
  if(info.blocked)return '受面包影响，这回合你不能主动出牌。';
  const elbow=options.as==='elbow'||def.id==='basic-002'&&player.character==='character-023',converted=options.as==='elbow';
  if(converted&&player.character!=='character-023')return '只有牢大能把这张牌当肘击打出';
  if(def.type==='response'&&!elbow)return player.character==='character-023'?'请先选择“当作肘击”':'被攻击时才能用这张牌响应。';
  if(!converted&&!(player.character==='character-045'&&def.id==='basic-010')&&!locationCardAllowed(game.version,player.cell,def.id))return '在这里不能用这张牌';
  const cost=converted?2:info.cost;if(cost===null)return '先锁定这张紫檀木的费用';if(player.ap<cost)return `AP不足：要 ${cost} AP，你只有 ${player.ap} AP`;
  const targeted=elbow||def.type==='attack'||def.id==='basic-016'||def.id==='basic-037',legal=converted?info.convertTargets:info.targets;
  if(targeted){const max=!elbow&&def.group?3:1;if(!targets.length)return '请先选择目标';if(targets.length>max||new Set(targets).size!==targets.length||targets.some(t=>!legal.includes(t)))return '这个目标现在不可选，请重新选择';}
  else if(targets.length)return '这张牌不用选别人';
  if(elbow){const directions=game.actions.stage3?.elbowPush[targets[0]]??{};if(Object.keys(directions).length&&(!options.direction||!directions[options.direction]))return '请先选择撞飞方向';}
  if(!converted&&info.equipment){if(!info.equipment.allowed)return '你已经装了同名装备。';if(info.equipment.required&&!options.replacement)return '请先选择要替换的装备';if(options.replacement&&!info.equipment.cards.includes(options.replacement))return '可以换下的装备变了，请重新选择';}
  return null;
 }
 if(def.type==='response')return '被攻击时才能用这张牌响应。';
 if(def.type==='attack'&&!unlimitedAttacks(game.version)&&player.attacks>=2)return '本回合攻击次数已用完（2/2，旧版规则）';
 if(!locationCardAllowed(game.version,player.cell,def.id))return '在这里不能用这张牌';
 if(player.ap<def.cost)return `AP不足：要 ${def.cost} AP，你只有 ${player.ap} AP`;
 if(def.type==='attack'){
  if(!targets.length)return '请先选择目标';
  const max=def.group?(hasInteractionRules(game.version)?3:2):1,legal=game.actions.targets[card]??[];
  if(targets.length>max||new Set(targets).size!==targets.length||targets.some(target=>!legal.includes(target)))return '这个目标现在不可选，请重新选择';
 }else if(targets.length)return '补给牌仅对自己使用';
 return null;
}
// A stale UI intent must never be silently re-targeted or re-submitted.
export function prepareGameCommand(rendered:RoomSnapshot,latest:RoomSnapshot,intent:Intent,requestId:string,now:number):{command?:OnlineCommand;error?:string}{
 if(latest.role==='spectator'||!latest.game||!latest.matchId)return {error:'现在不能以玩家身份操作。'};
 if(rendered.roomId!==latest.roomId||rendered.memberId!==latest.memberId||rendered.epoch!==latest.epoch||rendered.matchId!==latest.matchId)return {error:'对局或座位变了，请重新确认。'};
 if(rendered.game?.revision!==latest.game.revision)return {error:'战场有变化，本次操作未发送。请重新确认。'};
 const anytime=Boolean(latest.game.stage4&&(intent.type==='play'&&intent.card.startsWith('basic-017#')&&!intent.as||intent.type==='skill'&&intent.kind==='terrain'));
 const quote=Boolean(intent.type==='skill'&&intent.kind==='quote-cost'&&latest.game.choice?.kind==='card-counter'&&latest.game.choice.actor===latest.seat);
 const blocked=anytime?anytimeReason(latest.game,latest.seat,false,now):actionBlockReason(latest.game,latest.seat,false,now);if(blocked)return {error:blocked};
 if(intent.type==='choose'){
  if(latest.game.choice?.id!==intent.choice)return {error:'这次选择已结束，本次操作未发送。'};
 }else if(latest.game.choice&&!anytime&&!quote)return {error:'请先完成当前选择'};
 if(intent.type==='skill'&&intent.kind==='imagine'){
  const reason=imagineBlockReason(latest.game,latest.seat,intent.cards??[],intent.targets??[]);
  if(reason)return {error:reason};
 }
 const newError=g2ActionReason(latest.game,latest.seat,intent)??g3ActionReason(latest.game,latest.seat,intent)??g4ActionReason(latest.game,latest.seat,intent);if(newError)return {error:newError};
 if(intent.type==='play'){
  const reason=playBlockReason(latest.game,latest.seat,intent.card,intent.targets,false,now,intent);if(reason)return {error:reason};
 }
 return {command:{op:'game',requestId,matchId:latest.matchId,revision:latest.game.revision,intent}};
}
export function prepareDraftCommand(rendered:RoomSnapshot,latest:RoomSnapshot,intent:DraftPickIntent,requestId:string,now:number):{command?:OnlineCommand;error?:string}{
 if(latest.role==='spectator'||latest.status!=='drafting'||!latest.draft?.offer||!latest.matchId)return {error:'当前不能选择角色'};
 if(rendered.roomId!==latest.roomId||rendered.memberId!==latest.memberId||rendered.epoch!==latest.epoch||rendered.matchId!==latest.matchId||rendered.draft?.revision!==latest.draft.revision)return {error:'选角有变化，请重新确认。'};
 const offer=latest.draft.offer;if(offer.actor!==latest.seat||offer.id!==intent.offer||now>=offer.deadline||!offer.candidates?.includes(intent.character))return {error:'选角时间已到，或可选角色已经变了。'};
 return {command:{op:'draft-pick',requestId,matchId:latest.matchId,revision:latest.draft.revision,offer:offer.id,character:intent.character}};
}
export function commandError(command:OnlineCommand,reply:RoomReply):string {
 if(reply.ok)return '';
 if(command.op==='game'&&/命令版本过期|命令已超时/.test(reply.error??'')){
  const intent=command.intent,next=reply.snapshot;
  if(intent.type==='choose'&&next&&(next.matchId!==command.matchId||next.game?.choice?.id!==intent.choice))return '这次选择已结束，操作没有执行。战场已更新。';
  return '战场有变化，操作没有执行。请查看后重新确认。';
 }
 return reply.error??'操作未成功';
}
