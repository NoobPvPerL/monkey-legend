import {cardForVersion,definitionId,hasExerciseRules,hasP4G0Rules} from '../../../packages/game-data/src/index';
import {cardCopy} from './card-copy';
import {primeSkillActive} from './stage4-guards';
import type {OnlineGame} from '../../../packages/online/src/protocol';

export const elbowEffect='对选中的人造成 1 点伤害。如果能撞开，就按你选的方向把对方推 1 格，你站到对方原来的位置。';
export function cardEffectDescription(game:OnlineGame,seat:number,card:string,asElbow=false,x=1){
 const def=cardForVersion(definitionId(card),game.version),info=game.actions.stage4?.cards[card]??game.actions.stage3?.cards[card];
 if(asElbow&&game.players[seat].character==='character-029'){const ball=cardForVersion('basic-009',game.version);return {name:'躲避球',originalName:def.name,cost:'2 AP',text:hasP4G0Rules(game.version)?'用这张牌打躲避球，原来的效果不会触发。你不用掷骰就能命中，造成 1 点伤害。防御姿态挡不住，斗篷、护盾和免疫仍有效。':ball.text+'；变：以躲避球身份使用，保留主动技能来源。准：不掷命中骰；斗篷、护盾、装备及角色免疫照常。'};}
 const freeExercise=hasExerciseRules(game.version)&&game.choice?.actor===seat&&game.choice.kind==='response'&&game.choice.cards?.includes(card)&&['basic-003','basic-004','basic-005'].includes(def.id);
 const special=game.actions.stage4?.cards[card],converted=game.choice?.kind!=='response'&&(asElbow||Boolean(special?.elbow)||def.id==='basic-002'&&game.players[seat].character==='character-023');
 const cost=asElbow?2:freeExercise?0:special?.costKind==='variable'?x+(primeSkillActive(game,seat)?1:0):info?.cost??(!info?def.cost:null);
 return {name:converted?'肘击':def.name,originalName:converted?def.name:null,
  cost:cost===null?'费用尚未锁定':cost<0?`获得${-cost} AP`:`${cost} AP`,
  text:freeExercise?'免费挡下这次搏击操，你不会扣 AP，也不会因此掉血。不反击、不影响其他目标。这张牌进弃牌堆时，最初获得者若还活着，就回 1 AP。':converted?elbowEffect+(hasExerciseRules(game.version)&&['basic-003','basic-004','basic-005'].includes(def.id)?(hasP4G0Rules(game.version)?' 这张搏击操进弃牌堆时，最早拿到它的人若还活着，就回 1 AP。':' 原搏击操实体入弃时，仍按规则给存活的最初获得者回复1AP。'):''):cardCopy(def,game.version)};
}
