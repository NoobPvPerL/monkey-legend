import {hasP4G4Rules} from '../../../packages/game-data/src/index';
import type {Intent,OnlineGame} from '../../../packages/online/src/protocol';

export const g4ChoiceLabels={
 'g4-awaken':'觉醒：恢复 1 生命',
 'g4-reload':'绝对蒙的：选择是否重装',
 'g4-howl-rescue':'howl：临危恢复',
 'g4-howl-push':'howl：选一个离对方更远的格子',
 'g4-elbow-first':'牢：选择临危连肘目标',
 'g4-elbow-next':'连肘：选择下一位目标',
 'g4-elbow-push':'连肘：选一个格子，把对方撞过去',
 'g4-token-place':'生活委员：放置棋子',
 'g4-token-move':'生活委员：移动棋子',
 'g4-token-replace':'生活委员：补放棋子'
} as const;
type Kind=keyof typeof g4ChoiceLabels;
export const g4ChoiceKind=(kind:string|undefined):kind is Kind=>!!kind&&Object.hasOwn(g4ChoiceLabels,kind);
export const g4CellChoice=(kind:string):boolean=>['g4-howl-push','g4-elbow-push','g4-token-place','g4-token-move','g4-token-replace'].includes(kind);
export const g4TargetChoice=(kind:string):boolean=>kind==='g4-elbow-first'||kind==='g4-elbow-next';
export const isDying=(game:OnlineGame,seat:number)=>game.p4?.dying===seat||hasP4G4Rules(game.version)&&Boolean(game.g4?.dying.includes(seat));
export const g4FallenChoice=(game:OnlineGame,seat:number)=>hasP4G4Rules(game.version)&&game.choice?.actor===seat&&
 isDying(game,seat)&&['g4-awaken','g4-howl-rescue','g4-elbow-first'].includes(game.choice.kind);
const just=(data:object,keys:string[])=>Object.keys(data).every(k=>keys.includes(k));
export function g4ActionReason(game:OnlineGame,seat:number,intent:Intent):string|null {
 if(intent.type==='choose'&&g4ChoiceKind(game.choice?.kind)){
  const c=game.choice!,kind=c.kind;
  if(!hasP4G4Rules(game.version)||c.actor!==seat)return '现在不用你选';
  if(g4CellChoice(kind)){
   if(intent.accept===false&&just(intent,['type','choice','accept']))return null;
   return typeof intent.cell==='string'&&c.cells?.includes(intent.cell)&&just(intent,['type','choice','cell'])?null:'点一个亮起的格子，或放弃这次选择';
  }
  if(g4TargetChoice(kind)){
   if(intent.accept===false&&just(intent,['type','choice','accept']))return null;
   return intent.target!==undefined&&c.targets?.includes(intent.target)&&just(intent,['type','choice','target'])?null:'选一名连肘目标，或放弃这次选择';
  }
  return typeof intent.accept==='boolean'&&just(intent,['type','choice','accept'])?null:'请选确认或放弃';
 }
 if(intent.type!=='skill'||!['g4-howl','g4-howl-heal','g4-man'].includes(intent.kind))return null;
 if(!hasP4G4Rules(game.version)||game.active!==seat||game.phase!=='action'||game.choice)return '你现在不能发动这个主动技能';
 const a=game.actions.stage4?.g4;
 if(intent.kind==='g4-man')
  return a?.man.available&&game.players[seat].character==='god-016'&&intent.target!==undefined&&a.man.targets.includes(intent.target)&&just(intent,['type','kind','target'])?null:'情况变了，请重新查看能不能连肘';
 if(game.players[seat].character!=='god-008')return '只有嚎可使用 howl';
 if(intent.kind==='g4-howl-heal')return a?.howl.healAvailable&&just(intent,['type','kind'])?null:'现在不能用 howl 回血';
 const targets=intent.targets??[],seal=intent.target;
 return a?.howl.available&&Array.isArray(intent.targets)&&targets.length<=3&&new Set(targets).size===targets.length&&
  targets.every(t=>a.howl.targets.includes(t))&&(seal===undefined||a.howl.sealTargets.includes(seal))&&
  (targets.length>0||seal!==undefined)&&just(intent,['type','kind','target','targets'])?null:'请选择要推开或封技的人，不要重复选推开的目标';
}
