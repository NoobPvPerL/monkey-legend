import {definitionId,hasP4G3Rules} from '../../../packages/game-data/src/index';
import type {Intent,OnlineGame} from '../../../packages/online/src/protocol';
import {g3ChoiceKind} from './P4GodsG3';
export function g3FallenChoice(game:OnlineGame,seat:number){
 return hasP4G3Rules(game.version)&&game.choice?.actor===seat&&game.players[seat]?.character==='god-012'&&
  (game.choice.kind==='g3-barrage'||game.choice.kind==='g3-barrage-continue');
}
export function g3ActionReason(game:OnlineGame,seat:number,intent:Intent):string|null{
 const a=game.actions.stage4,c=game.choice,me=game.players[seat];
 if(!hasP4G3Rules(game.version))return null;
 const set=(values:readonly (string|number)[],legal:readonly (string|number)[],min:number,max:number)=>values.length>=min&&values.length<=max&&new Set(values).size===values.length&&values.every(v=>legal.includes(v));
 const fields=(...keys:string[])=>Object.keys(intent).every(k=>keys.includes(k));
 if(intent.type==='choose'&&c?.actor===seat&&g3ChoiceKind(c.kind)){
  let ok=true;
  if(c.kind==='g3-jerry'||c.kind==='g3-octopus')ok=fields('type','choice','option')&&(intent.option===undefined||Object.hasOwn(c.options??{},intent.option));
  if(c.kind==='g3-six-move')ok=fields('type','choice','cell')&&(intent.cell==null||!!c.cells?.includes(intent.cell));
  if(c.kind==='g3-swing'||c.kind==='g3-barrage')ok=fields('type','choice','targets')&&set(intent.targets??[],c.targets??[],0,3);
  if(c.kind==='g3-barrage-continue')ok=fields('type','choice','accept');
  if(c.kind==='g3-abandon')ok=fields('type','choice','cards')&&!!intent.cards&&c.count!==undefined&&set(intent.cards,c.cards??[],c.count,c.count);
  if(!ok)return '原神牌选择内容已更新，请重新选择';
 }
 if(intent.type==='skill'&&intent.kind==='g3-bad-luck'&&(!a?.g3BadLuck?.available||!intent.card||!a.g3BadLuck.cards.includes(intent.card)))return '霉运当前不可用或该实体手牌已变化';
 if(intent.type==='move'&&intent.waterOnly&&!a?.g3WaterWalk)return '当前不能发动全程留水移动';
 if(intent.type==='play'){
  if(intent.sixBA&&!a?.g3Cards?.sixBA)return '本次不能发动比较强势的技能';
  if(intent.highest&&(!a?.g3Cards?.firstBall||intent.as!=='g3-ball'&&definitionId(intent.card)!=='basic-009'))return '本次不符合首颗躲避球最高等级条件';
 }
 if(intent.type==='choose'&&intent.sixBA&&(!a?.g3Cards?.sixBA||c?.kind!=='response'&&c?.kind!=='card-counter'||!intent.card||!me.hand?.includes(intent.card)))return '本次应答不能发动比较强势的技能';
 return null;
}
